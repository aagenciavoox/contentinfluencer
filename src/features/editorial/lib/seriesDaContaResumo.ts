import type { Serie, SerieTipoAgrupamento } from '../../../lib/databaseTypes.ts';
import { tipoDaSerie } from '../../settings/lib/serieAgrupamento.ts';
import { TEXTO_SEM_ANCORA } from './apuracaoSerie.ts';
import { textoDoChip } from './frequenciaChip.ts';

export type FiltroFrequencia = 'todos' | 'com-meta' | 'sob-demanda' | 'sem-meta';

export interface SerieVinculada {
  serie: Serie;
  tipo: SerieTipoAgrupamento;
  frequencia: string;
  grupo: Exclude<FiltroFrequencia, 'todos'>;
}

/** Reutiliza a mesma descrição de frequência já apresentada pela aba, sem recalcular metas. */
export function grupoDaFrequencia(frequencia: string): SerieVinculada['grupo'] {
  if (frequencia === 'Sob demanda') return 'sob-demanda';
  if (frequencia === 'Sem meta definida' || frequencia === 'Frequência incompleta' || frequencia === TEXTO_SEM_ANCORA) return 'sem-meta';
  return 'com-meta';
}

export function seriesVinculadas(series: readonly Serie[], platformId: string, unidades: number): SerieVinculada[] {
  return series
    .filter(serie => serie.plataformas.some(item => item.platformId === platformId))
    .sort((a, b) => Number(a.ativa === false) - Number(b.ativa === false) || a.name.localeCompare(b.name, 'pt-BR'))
    .map(serie => {
      const tipo = tipoDaSerie(serie.id, series);
      const frequencia = textoDoChip(serie, { quadro: tipo === 'quadro', unidades });
      return { serie, tipo, frequencia, grupo: grupoDaFrequencia(frequencia) };
    });
}

function normalizar(texto: string): string {
  return texto.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

export function filtrarSeriesVinculadas(series: readonly SerieVinculada[], busca: string, filtro: FiltroFrequencia): SerieVinculada[] {
  const termo = normalizar(busca);
  return series.filter(item => normalizar(item.serie.name).includes(termo) && (filtro === 'todos' || item.grupo === filtro));
}
