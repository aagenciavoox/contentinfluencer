import type { Serie, Temporada } from '../../lib/databaseTypes.ts';
import { tiposDasSeries, TIPO_AGRUPAMENTO_LABEL } from '../../features/settings/lib/serieAgrupamento.ts';

export function normalizeCommand(value: string) {
  return value.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
}

/** Mantém a ordem original nos empates, inclusive obra antes do roteiro de mesmo nome. */
export function findCommands<T extends { title: string; category: string }>(items: T[], query: string, limit: number) {
  const key = normalizeCommand(query);
  if (!key) return items.slice(0, limit);
  const matches: T[][] = [[], [], [], []];
  for (const item of items) {
    const title = normalizeCommand(item.title);
    if (title === key) matches[0].push(item);
    else if (title.startsWith(key)) matches[1].push(item);
    else if (title.includes(key)) matches[2].push(item);
    else if (normalizeCommand(item.category).includes(key)) matches[3].push(item);
  }
  return matches.flat().slice(0, limit);
}

export function seriesCommands(
  series: Pick<Serie, 'id' | 'name' | 'tipoAgrupamento' | 'parentId' | 'usaTemporadas'>[],
  seasons: Pick<Temporada, 'id' | 'serieId' | 'nome'>[],
) {
  const types = tiposDasSeries(series);
  const names = new Map(series.map(s => [s.id, s.name]));
  const entries = series.map(s => {
    const type = types.get(s.id) ?? 'serie';
    return {
      id: 'serie-' + s.id,
      title: s.name.trim() || 'Sem nome',
      category: TIPO_AGRUPAMENTO_LABEL[type],
      path: '/series/' + encodeURIComponent(s.id) + (type === 'familia' ? '/editar' : ''),
    };
  });
  for (const season of seasons) {
    if (!names.has(season.serieId)) continue;
    entries.push({
      id: 'temporada-' + season.id,
      title: season.nome.trim() || 'Sem nome',
      category: 'Temporada · ' + names.get(season.serieId),
      path: '/series/' + encodeURIComponent(season.serieId) + '/temporadas/' + encodeURIComponent(season.id),
    });
  }
  return entries;
}
