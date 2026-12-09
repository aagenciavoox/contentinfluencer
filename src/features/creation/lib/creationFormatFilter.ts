import type { Content, ContentPlataforma, RedeSocial } from '../../../lib/databaseTypes.ts';
import { redeDaRef, type ContaRef, type RedeDoFiltro } from '../../contas/lib/contas.ts';
import { normalizarFormato } from '../../editorial/lib/funcoes.ts';
import { formatoDaPublicacao, type FormatoPublicacao } from '../../editorial/lib/publicacoes.ts';
import { normalizarRedesPostIt } from '../../planejamento/lib/redesPostIt.ts';

export const CREATION_FORMAT_PARAM = 'formato';
export const CREATION_FORMAT_PLATFORM_PARAM = 'plataforma';

export const CREATION_FORMAT_OPTIONS = [
  { id: 'todos', label: 'Todos os formatos' },
  { id: 'curtos', label: 'Curtos' },
  { id: 'youtube-longo', label: 'YouTube longo' },
  { id: 'carrosseis', label: 'Carrosséis' },
] as const;

export type CreationFormat = (typeof CREATION_FORMAT_OPTIONS)[number]['id'];

interface CreationFormatFilter {
  formato: CreationFormat;
  plataforma: RedeDoFiltro | '';
}

export const PLATAFORMAS_POR_FORMATO: Record<CreationFormat, readonly { value: RedeDoFiltro; label: string }[]> = {
  todos: [],
  curtos: [
    { value: 'instagram-video', label: 'Reels' },
    { value: 'tiktok-video', label: 'TikTok' },
    { value: 'youtube-shorts', label: 'Shorts' },
  ],
  'youtube-longo': [],
  carrosseis: [
    { value: 'instagram-carrossel', label: 'Instagram' },
    { value: 'tiktok-carrossel', label: 'TikTok' },
  ],
};

type ConteudoComFormato = Pick<Content, 'id' | 'formatoVisual' | 'writingMode'> & {
  plataformas?: readonly Pick<ContentPlataforma, 'platformId' | 'formatoPublicacao'>[] | null;
};
type PostItComRedes = { contentId: string | null; redes?: readonly RedeDoFiltro[] | null };

export function lerFormatoDaCriacao(params: URLSearchParams): CreationFormatFilter {
  const formato = CREATION_FORMAT_OPTIONS.find(option => option.id === params.get(CREATION_FORMAT_PARAM))?.id ?? 'todos';
  const plataforma = PLATAFORMAS_POR_FORMATO[formato]
    .find(option => option.value === params.get(CREATION_FORMAT_PLATFORM_PARAM))?.value ?? '';
  return { formato, plataforma };
}

function destinoDaPublicacao(rede: RedeSocial | null, formato: FormatoPublicacao): RedeDoFiltro | null {
  if (rede === 'youtube') {
    if (formato === 'video-longo') return 'youtube';
    if (formato === 'short') return 'youtube-shorts';
    return null;
  }
  if (rede !== 'instagram' && rede !== 'tiktok') return null;
  if (formato === 'carrossel') return `${rede}-carrossel`;
  if (formato === 'reels' || formato === 'short' || formato === 'sem-classificacao') return `${rede}-video`;
  return null;
}

function classificarFormato(
  content: ConteudoComFormato,
  contas: readonly ContaRef[],
  redesPlanejadas: readonly RedeDoFiltro[],
) {
  // O foco de temporadas antigas grava o rótulo "YouTube" para vídeo longo.
  const ficha = normalizarFormato(content.formatoVisual) === 'youtube'
    ? { ...content, formatoVisual: 'Vídeo longo' }
    : content;
  const formatoBase = formatoDaPublicacao(ficha, null);
  const publicacoes = content.plataformas ?? [];
  const destinos = publicacoes.length > 0
    ? publicacoes.map(publicacao => {
        const rede = redeDaRef(publicacao.platformId, contas);
        return destinoDaPublicacao(rede, formatoDaPublicacao(ficha, rede, publicacao));
      })
    : redesPlanejadas.map(rede => (
        rede === 'instagram' || rede === 'tiktok'
          ? destinoDaPublicacao(rede, formatoBase)
          : rede
      ));

  if (destinos.includes('youtube')) return { formato: 'youtube-longo', destinos };
  const temCurto = PLATAFORMAS_POR_FORMATO.curtos.some(option => destinos.includes(option.value));
  const temCarrossel = PLATAFORMAS_POR_FORMATO.carrosseis.some(option => destinos.includes(option.value));
  if (temCarrossel && (formatoBase === 'carrossel' || !temCurto)) return { formato: 'carrosseis', destinos };
  if (temCurto) return { formato: 'curtos', destinos };

  // Um roteiro pode ter formato definido antes de receber qualquer destino.
  if (publicacoes.length === 0 && redesPlanejadas.length === 0) {
    if (formatoBase === 'video-longo') return { formato: 'youtube-longo', destinos };
    if (formatoBase === 'carrossel') return { formato: 'carrosseis', destinos };
    if (formatoBase === 'reels' || formatoBase === 'short') return { formato: 'curtos', destinos };
  }
  return { formato: null, destinos };
}

export function filtrarConteudosPorFormato<T extends ConteudoComFormato>(
  contents: readonly T[],
  filtro: CreationFormatFilter,
  contas: readonly ContaRef[],
  postIts: readonly PostItComRedes[],
): readonly T[] {
  if (filtro.formato === 'todos') return contents;

  const redesPorConteudo = new Map<string, RedeDoFiltro[]>();
  for (const postIt of postIts) {
    if (!postIt.contentId) continue;
    const redes = normalizarRedesPostIt(postIt.redes);
    if (redes.length === 0) continue;
    const existentes = redesPorConteudo.get(postIt.contentId);
    if (existentes) existentes.push(...redes);
    else redesPorConteudo.set(postIt.contentId, redes);
  }

  return contents.filter(content => {
    const item = classificarFormato(content, contas, redesPorConteudo.get(content.id) ?? []);
    return item.formato === filtro.formato && (!filtro.plataforma || item.destinos.includes(filtro.plataforma));
  });
}
