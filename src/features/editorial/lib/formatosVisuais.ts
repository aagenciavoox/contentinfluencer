/**
 * Separação entre Formato Visual (como o conteúdo é filmado/apresentado) e
 * Formato de Publicação (onde/como a plataforma entrega: reels, short, carrossel, etc.).
 *
 * Lista padrão é extensível: qualquer valor livre que não seja um formato de publicação legado
 * é aceito como formato visual personalizado.
 */

export const FORMATOS_VISUAIS_PADRAO = [
  'Talking Head',
  'Esquete',
  'Vlog',
  'POV',
  'Tela verde',
  'React',
  'Narrado',
  'Misto',
] as const;

export type FormatoVisualPadrao = (typeof FORMATOS_VISUAIS_PADRAO)[number];

export const FORMATOS_PUBLICACAO = [
  'reels',
  'short',
  'video-longo',
  'carrossel',
  'stories',
] as const;

export type FormatoPublicacao = (typeof FORMATOS_PUBLICACAO)[number];

export type ClassificacaoFormatoVisual =
  | { tipo: 'vazio'; normalizado: null }
  | { tipo: 'padrao'; normalizado: FormatoVisualPadrao; padrao: FormatoVisualPadrao }
  | { tipo: 'personalizado'; normalizado: string }
  | { tipo: 'legado-publicacao'; normalizado: FormatoPublicacao; formatoPublicacao: FormatoPublicacao };

function normalizarChave(valor: string): string {
  return valor
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

const MAPA_VISUAL_PADRAO = new Map<string, FormatoVisualPadrao>(
  FORMATOS_VISUAIS_PADRAO.map(item => [normalizarChave(item), item]),
);

const MAPA_PUBLICACAO_LEGADO = new Map<string, FormatoPublicacao>([
  ['reels', 'reels'],
  ['reel', 'reels'],
  ['short', 'short'],
  ['shorts', 'short'],
  ['youtube shorts', 'short'],
  ['yt shorts', 'short'],
  ['video longo', 'video-longo'],
  ['longo', 'video-longo'],
  ['carrossel', 'carrossel'],
  ['carousel', 'carrossel'],
  ['stories', 'stories'],
  ['story', 'stories'],
]);

/**
 * Retorna true quando o valor corresponde a um formato de publicação legado
 * (ex.: 'reels', 'short', 'video-longo', 'carrossel', 'stories') em vez de um formato visual.
 */
export function ehFormatoDePublicacaoLegado(valor: string | null | undefined): boolean {
  if (!valor?.trim()) return false;
  return MAPA_PUBLICACAO_LEGADO.has(normalizarChave(valor));
}

/**
 * Classifica um valor de formato visual:
 * - `'vazio'`: nulo ou em branco
 * - `'padrao'`: corresponde a um dos `FORMATOS_VISUAIS_PADRAO` (normalizado para a grafia canônica)
 * - `'legado-publicacao'`: valor antigo de formato de publicação (ex.: `'Reels'`, `'Carrossel'`)
 * - `'personalizado'`: formato visual livre definido pela pessoa criadora
 */
export function classificarFormatoVisual(valor: string | null | undefined): ClassificacaoFormatoVisual {
  const limpo = valor?.trim() ?? '';
  if (!limpo) return { tipo: 'vazio', normalizado: null };

  const chave = normalizarChave(limpo);
  const padrao = MAPA_VISUAL_PADRAO.get(chave);
  if (padrao) {
    return { tipo: 'padrao', normalizado: padrao, padrao };
  }

  const pub = MAPA_PUBLICACAO_LEGADO.get(chave);
  if (pub) {
    return { tipo: 'legado-publicacao', normalizado: pub, formatoPublicacao: pub };
  }

  return { tipo: 'personalizado', normalizado: limpo };
}
