import type { Serie } from '../../../lib/databaseTypes';
import { tipoDaSerie } from '../../settings/lib/serieAgrupamento';
import { caminhoDaSerie } from './serieArvore';

const PREFIXO = 'guia-de-marca:';

type DadosDoItem = { id: string; nome: string; notas: string };

export type ItemDoGuia = DadosDoItem & (
  | { tipo: 'cor'; hex: string }
  | { tipo: 'fonte' }
  | { tipo: 'ficha'; serieId: string; serieNome: string; musicas: string; efeitos: string }
);

export type TipoDeItemDoGuia = ItemDoGuia['tipo'];
export type FichaDoGuia = Extract<ItemDoGuia, { tipo: 'ficha' }>;
export type ItemVisualDoGuia = Exclude<ItemDoGuia, FichaDoGuia>;

export function chaveDoItem(id: string) {
  return `${PREFIXO}${id}`;
}

export function criarItemDoGuia(id: string, tipo: TipoDeItemDoGuia): ItemDoGuia {
  const base = { id, nome: '', notas: '' };
  switch (tipo) {
    case 'cor': return { ...base, tipo, hex: '' };
    case 'fonte': return { ...base, tipo };
    case 'ficha': return { ...base, tipo, serieId: '', serieNome: '', musicas: '', efeitos: '' };
  }
}

export function normalizarHex(value: string): string | null {
  const digits = value.trim().replace(/^#/, '').toUpperCase();
  return /^[0-9A-F]{6}$/.test(digits) ? `#${digits}` : null;
}

export function linhasDeReferencia(texto: string): string[] {
  return texto.split(/\r?\n/).map(linha => linha.trim()).filter(Boolean);
}

export function tituloDoItem(item: ItemDoGuia, nomesDasSeries?: ReadonlyMap<string, string>): string {
  if (item.tipo === 'ficha' && item.serieId) {
    return nomesDasSeries?.get(item.serieId) || item.serieNome || item.nome || 'Ficha de edição';
  }
  return item.nome;
}

export function lerItensDoGuia(preferences: Record<string, unknown>, nomesDasSeries?: ReadonlyMap<string, string>): ItemDoGuia[] {
  const itens: ItemDoGuia[] = [];
  for (const [key, value] of Object.entries(preferences)) {
    if (!key.startsWith(PREFIXO) || !value || typeof value !== 'object') continue;
    const { nome, notas, tipo, hex, serieId, serieNome, musicas, efeitos } = value as Record<string, unknown>;
    if (typeof nome !== 'string' || typeof notas !== 'string') continue;

    const base = { id: key.slice(PREFIXO.length), nome, notas };
    if (tipo === 'cor' && nome.trim() && typeof hex === 'string') {
      const cor = normalizarHex(hex);
      if (cor) itens.push({ ...base, tipo, hex: cor });
    } else if (tipo === 'fonte' && nome.trim()) {
      itens.push({ ...base, tipo });
    } else if (tipo === 'ficha' && typeof serieId === 'string' && (serieId.trim() || nome.trim()) && typeof serieNome === 'string'
      && typeof musicas === 'string' && typeof efeitos === 'string') {
      itens.push({ ...base, tipo, serieId, serieNome, musicas, efeitos });
    }
  }

  return itens.sort((a, b) => tituloDoItem(a, nomesDasSeries).localeCompare(tituloDoItem(b, nomesDasSeries), 'pt-BR'));
}

export function opcoesDeVinculo(series: readonly Serie[]) {
  const nomes = series
    .map(serie => ({ value: serie.id, label: serie.name.trim() }))
    .filter(option => option.label && tipoDaSerie(option.value, series) !== 'familia');
  const contagem = new Map<string, number>();
  for (const { label } of nomes) contagem.set(label, (contagem.get(label) ?? 0) + 1);

  return nomes
    .map(option => ({
      ...option,
      label: contagem.get(option.label) === 1
        ? option.label
        : caminhoDaSerie(option.value, series).map(serie => serie.name?.trim()).filter(Boolean).join(' / '),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}
