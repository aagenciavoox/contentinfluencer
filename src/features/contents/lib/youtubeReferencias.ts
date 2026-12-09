import type { ScriptNote } from '../../../lib/databaseTypes.ts';
import type { YoutubeBloco } from './youtubeBlocos.ts';

/**
 * Referências visuais ancoradas a trechos da narração no modo Colunas do YouTube.
 * Ficam dentro de `youtube_blocos` e nunca entram no HTML exportado do roteiro.
 */
export interface YoutubeReferencia {
  id: string;
  trecho: string;
  links: string[];
  nota?: string;
}

export interface ReferencePreview {
  kind: 'image' | 'youtube' | 'link';
  previewUrl: string | null;
  domain: string;
  label: string;
}

const IMAGE_EXTENSION_RE = /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)(?:$|[?#])/i;

const IMAGE_CDN_HOSTS = [
  'i.pinimg.com',
  'images.unsplash.com',
  'm.media-amazon.com',
  'images-na.ssl-images-amazon.com',
  'i.imgur.com',
  'pbs.twimg.com',
  'lh3.googleusercontent.com',
  'upload.wikimedia.org',
  'cdn.pixabay.com',
  'images.pexels.com',
];

const PAGE_ONLY_RULES: Array<{ host: string; pathPrefix?: string }> = [
  { host: 'tiktok.com' },
  { host: 'open.spotify.com' },
  { host: 'docs.google.com' },
  { host: 'drive.google.com', pathPrefix: '/file/' },
  { host: 'instagram.com', pathPrefix: '/p/' },
  { host: 'instagram.com', pathPrefix: '/reel/' },
  { host: 'x.com' },
  { host: 'twitter.com' },
  { host: 'goodreads.com', pathPrefix: '/book/' },
  { host: 'amazon.com', pathPrefix: '/dp/' },
  { host: 'amazon.com.br', pathPrefix: '/dp/' },
];

const TRAILING_PUNCTUATION_RE = /[),.;!?]+$/;
const LEADING_PUNCTUATION_RE = /^[([<"'`]+/;
const HAS_SCHEME_RE = /^[a-z][a-z\d+.-]*:/i;

function normalizeSingleLink(token: string): string | null {
  const trimmed = token
    .trim()
    .replace(LEADING_PUNCTUATION_RE, '')
    .replace(TRAILING_PUNCTUATION_RE, '')
    .replace(/["'`>]+$/, '');

  if (!trimmed) return null;

  if (HAS_SCHEME_RE.test(trimmed)) {
    if (!/^https?:/i.test(trimmed)) return null;
  }

  if (trimmed.startsWith('//')) return null;

  const candidate = HAS_SCHEME_RE.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!host) return null;
    if (host !== 'localhost' && !host.includes('.')) return null;
    // Reject obvious typos like trailing dot only ("foo.")
    if (host.endsWith('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Extrai e normaliza uma ou mais URLs válidas de texto colado (linhas ou espaços).
 * Rejeita esquemas inseguros e texto comum, preservando a ordem sem duplicatas.
 */
export function parseReferenceLinks(raw: string): string[] {
  if (!raw || !raw.trim()) return [];
  const tokens = raw.split(/[\s\r\n]+/).filter(Boolean);
  const result: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    const normalized = normalizeSingleLink(token);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }

  return result;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** Extrai o ID de 11 caracteres de links padrão do YouTube (watch, youtu.be, shorts, embed). */
export function extractYoutubeVideoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

    if (host === 'youtu.be') {
      const segment = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      return YOUTUBE_ID_RE.test(segment) ? segment : null;
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v') ?? '';
        return YOUTUBE_ID_RE.test(v) ? v : null;
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return YOUTUBE_ID_RE.test(parts[1]) ? parts[1] : null;
      }
    }

    return null;
  } catch {
    return null;
  }
}

function hostMatches(hostname: string, target: string): boolean {
  return hostname === target || hostname.endsWith(`.${target}`);
}

function buildShortLabel(parsed: URL, domain: string): string {
  const path = parsed.pathname.replace(/\/+$/, '');
  if (!path || path === '/') return domain;
  const combined = `${domain}${path}`;
  return combined.length > 42 ? `${combined.slice(0, 39)}…` : combined;
}

/**
 * Classifica uma URL para pré-visualização: thumbnail do YouTube, imagem (com fallback
 * automático via onError no componente) ou card clicável para páginas comuns.
 */
export function resolveReferencePreview(url: string): ReferencePreview {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: 'link', previewUrl: null, domain: url, label: url };
  }

  const hostname = parsed.hostname.toLowerCase();
  const domain = hostname.replace(/^www\./, '');
  const label = buildShortLabel(parsed, domain);

  const ytId = extractYoutubeVideoId(url);
  if (ytId) {
    return {
      kind: 'youtube',
      previewUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      domain: 'youtube.com',
      label,
    };
  }

  if (IMAGE_EXTENSION_RE.test(parsed.pathname + parsed.search) || IMAGE_CDN_HOSTS.some(cdn => hostMatches(hostname, cdn))) {
    return {
      kind: 'image',
      previewUrl: url,
      domain,
      label,
    };
  }

  const isPageOnly = PAGE_ONLY_RULES.some(rule => {
    if (!hostMatches(hostname, rule.host)) return false;
    if (!rule.pathPrefix) return true;
    return parsed.pathname.startsWith(rule.pathPrefix);
  });

  if (isPageOnly) {
    return {
      kind: 'link',
      previewUrl: null,
      domain,
      label,
    };
  }

  return {
    kind: 'image',
    previewUrl: url,
    domain,
    label,
  };
}

const DATA_REF_ID_RE = /\bdata-ref-id\s*=\s*["']([^"']+)["']/gi;

/** Extrai IDs únicos de `data-ref-id="..."` na ordem em que aparecem no HTML. */
export function extractOrderedReferenceIdsFromHtml(html: string): string[] {
  if (!html) return [];
  const ids: string[] = [];
  const seen = new Set<string>();

  for (const match of html.matchAll(DATA_REF_ID_RE)) {
    const id = (match[1] ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }

  return ids;
}

/** Ordena as referências pela posição da âncora no HTML; órfãs ficam por último. */
export function orderReferencesByHtml(
  items: readonly YoutubeReferencia[],
  html: string,
): YoutubeReferencia[] {
  if (items.length <= 1) return [...items];
  const orderedIds = extractOrderedReferenceIdsFromHtml(html);
  const rank = new Map<string, number>();
  orderedIds.forEach((id, index) => rank.set(id, index));

  return items
    .map((item, originalIndex) => ({
      item,
      order: rank.get(item.id) ?? Number.MAX_SAFE_INTEGER,
      originalIndex,
    }))
    .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.originalIndex - b.originalIndex))
    .map(entry => entry.item);
}

/** Sanitiza `referenciasItens` vindos do JSON de `youtube_blocos`. */
export function readYoutubeReferencias(
  value: unknown,
  createId: () => string,
): YoutubeReferencia[] {
  if (!Array.isArray(value)) return [];
  const out: YoutubeReferencia[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    const rawLinks = Array.isArray(raw.links) ? raw.links : [];
    const seenLinks = new Set<string>();
    const links: string[] = [];

    for (const item of rawLinks) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!trimmed || seenLinks.has(trimmed)) continue;
      seenLinks.add(trimmed);
      links.push(trimmed);
    }

    const nota = typeof raw.nota === 'string' && raw.nota.trim() ? raw.nota.trim() : undefined;
    if (links.length === 0 && !nota) continue;

    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createId();
    const trecho = typeof raw.trecho === 'string' ? raw.trecho : '';

    out.push({
      id,
      trecho,
      links,
      ...(nota ? { nota } : {}),
    });
  }

  return out;
}

export function isScriptReferenceNote(note: { kind?: string } | null | undefined): boolean {
  return note?.kind === 'reference';
}

/**
 * Separa comentários de texto e referências visuais guardados em `script_notes`,
 * incorporando também referências legadas de `youtubeBlocos` sem duplicar IDs.
 */
export function splitScriptCommentsAndReferences(
  notes: readonly ScriptNote[] | null | undefined,
  legacyBlocos?: readonly YoutubeBloco[] | null,
): {
  comments: ScriptNote[];
  references: YoutubeReferencia[];
  legacyBlockNotes: string;
} {
  const comments: ScriptNote[] = [];
  const references: YoutubeReferencia[] = [];
  const seenIds = new Set<string>();

  for (const note of notes ?? []) {
    if (!isScriptReferenceNote(note)) {
      comments.push(note);
      continue;
    }
    const links = Array.isArray(note.links)
      ? note.links.filter((link): link is string => typeof link === 'string' && link.trim().length > 0)
      : [];
    const nota = note.comment?.trim() ? note.comment.trim() : undefined;
    seenIds.add(note.id);
    references.push({
      id: note.id,
      trecho: note.text ?? '',
      links,
      ...(nota ? { nota } : {}),
    });
  }

  const blockNotes: string[] = [];
  for (const bloco of legacyBlocos ?? []) {
    for (const item of bloco.referenciasItens ?? []) {
      if (!item?.id || seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      references.push({
        id: item.id,
        trecho: item.trecho ?? '',
        links: [...(item.links ?? [])],
        ...(item.nota?.trim() ? { nota: item.nota.trim() } : {}),
      });
    }
    const rawNote = bloco.referencias?.trim();
    if (rawNote) {
      const title = bloco.nome?.trim();
      blockNotes.push(title ? `${title}: ${rawNote}` : rawNote);
    }
  }

  return {
    comments,
    references,
    legacyBlockNotes: blockNotes.join('\n\n'),
  };
}

/** Mescla comentários existentes com a lista atualizada de referências visuais. */
export function mergeScriptNotesWithReferences(
  existingNotes: readonly ScriptNote[] | null | undefined,
  nextReferences: readonly YoutubeReferencia[],
  authorName?: string,
): ScriptNote[] {
  const existingComments: ScriptNote[] = [];
  const existingRefById = new Map<string, ScriptNote>();

  for (const note of existingNotes ?? []) {
    if (isScriptReferenceNote(note)) {
      existingRefById.set(note.id, note);
    } else {
      existingComments.push(note);
    }
  }

  const now = new Date().toISOString();
  const refNotes: ScriptNote[] = nextReferences.map(ref => {
    const prev = existingRefById.get(ref.id);
    const resolvedAuthor = prev?.authorName ?? authorName;
    return {
      id: ref.id,
      kind: 'reference',
      text: ref.trecho,
      selection: prev?.selection ?? { from: 0, to: 0 },
      comment: ref.nota?.trim() ?? '',
      links: [...ref.links],
      color: prev?.color ?? 'var(--brand-accent)',
      createdAt: prev?.createdAt ?? now,
      ...(resolvedAuthor ? { authorName: resolvedAuthor } : {}),
    };
  });

  return [...existingComments, ...refNotes];
}
