/**
 * Paletas do editor de roteiro.
 * Destaque: tons pastel; o texto destacado sempre usa tinta escura (ver ReadableHighlight),
 * então continua legível no tema escuro.
 * Cor do texto: tons médios com contraste >= 3,5:1 no fundo claro (#FFFFFF) e no escuro (#1B1B19).
 */
export type EditorColor = { name: string; value: string };

export const HIGHLIGHT_COLORS: EditorColor[] = [
  { name: 'Amarelo', value: '#FFF3A3' },
  { name: 'Verde', value: '#C9F2C7' },
  { name: 'Azul', value: '#C7E0FF' },
  { name: 'Rosa', value: '#FFD1E8' },
  { name: 'Laranja', value: '#FFDDB0' },
  { name: 'Roxo', value: '#E3D4FF' },
  { name: 'Cinza', value: '#E4E4E0' },
];

export const TEXT_COLORS: EditorColor[] = [
  { name: 'Vermelho', value: '#D2453B' },
  { name: 'Laranja', value: '#C76A12' },
  { name: 'Verde', value: '#2E8B4E' },
  { name: 'Azul', value: '#3A73C9' },
  { name: 'Roxo', value: '#8A5CD1' },
  { name: 'Rosa', value: '#C2477F' },
  { name: 'Cinza', value: '#7A7A75' },
];

/** Tinta escura usada sobre qualquer destaque (pastel), nos dois temas. */
export const HIGHLIGHT_INK = '#111111';

/** Fundos de referência dos temas (--bg-elevated claro e escuro). */
export const THEME_SURFACES = { light: '#FFFFFF', dark: '#1B1B19' } as const;

const UNSAFE_TEXT_COLOR_KEYWORDS = new Set([
  'black',
  'white',
  'windowtext',
  'canvastext',
  'inherit',
  'initial',
  'unset',
  'revert',
  'currentcolor',
  'transparent',
]);

function hexToRgb(hex: string): [number, number, number] | null {
  const raw = hex.trim().replace('#', '');
  const full = raw.length === 3 ? [...raw].map(d => d + d).join('') : raw;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function parseColorToRgb(raw: string): [number, number, number] | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.startsWith('#')) return hexToRgb(trimmed);
  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(trimmed);
  if (!rgbMatch) return null;
  if (rgbMatch[4] !== undefined) {
    const alpha = rgbMatch[4].endsWith('%') ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
    if (Number.isNaN(alpha) || alpha <= 0.1) return null;
  }
  const channels = [rgbMatch[1], rgbMatch[2], rgbMatch[3]].map(n => Math.round(Number(n)));
  if (channels.some(c => Number.isNaN(c) || c < 0 || c > 255)) return null;
  return channels as [number, number, number];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const [lr, lg, lb] = [r, g, b].map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrastBetween(a: [number, number, number], b: [number, number, number]): number {
  const [la, lb] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const LIGHT_SURFACE_RGB = hexToRgb(THEME_SURFACES.light)!;
const DARK_SURFACE_RGB = hexToRgb(THEME_SURFACES.dark)!;

/**
 * Filtra cores de texto coladas ou salvas no editor que somem no tema claro ou escuro
 * (ex.: preto `#000` / `rgb(0,0,0)` / `#111111` colado do Google Docs, Word ou do próprio
 * app no modo claro, ou branco colado do modo escuro). Retorna `null` para cair na cor padrão
 * do tema (`var(--text-primary)`).
 */
export function sanitizeEditorTextColor(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/['"]+/g, '').trim();
  if (!cleaned) return null;
  if (UNSAFE_TEXT_COLOR_KEYWORDS.has(cleaned.toLowerCase())) return null;
  const rgb = parseColorToRgb(cleaned);
  if (!rgb) return null;
  if (contrastBetween(rgb, DARK_SURFACE_RGB) < 2.5) return null;
  if (contrastBetween(rgb, LIGHT_SURFACE_RGB) < 2.0) return null;
  return cleaned;
}
