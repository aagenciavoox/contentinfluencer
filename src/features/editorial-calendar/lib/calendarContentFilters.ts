import type {Platform} from '../../../lib/databaseTypes';
import {rotuloConta} from '../../contas/lib/contas.ts';
import {CONTENT_STATUS, DISPLAY_STATUS, isWritingStatus} from '../../contents/lib/contentPipeline';
import {STATUS_EDITADO} from '../../contents/lib/esteiraDisplay';

export const ALL_PLATFORMS = 'todas';
export const ALL_STATUSES = 'todos';

export const CONTENT_STATUS_FILTER_OPTIONS = [
  {label: 'Todos os status', value: ALL_STATUSES},
  {label: CONTENT_STATUS.IDEIA, value: CONTENT_STATUS.IDEIA},
  {label: CONTENT_STATUS.ROTEIRO, value: CONTENT_STATUS.ROTEIRO},
  {label: CONTENT_STATUS.PRODUCAO, value: CONTENT_STATUS.PRODUCAO},
  {label: CONTENT_STATUS.EDICAO, value: CONTENT_STATUS.EDICAO},
  {label: STATUS_EDITADO, value: STATUS_EDITADO},
  {label: DISPLAY_STATUS.PROGRAMADO, value: DISPLAY_STATUS.PROGRAMADO},
  {label: CONTENT_STATUS.POSTADO, value: CONTENT_STATUS.POSTADO},
];

export function collectPlatformNames(platforms: Platform[], usedNames: Iterable<string> = []) {
  const names = new Set<string>();
  // Cada conta aparece com plataforma e @, para separar duas contas da mesma rede.
  platforms.filter(platform => platform.ativo).forEach(platform => names.add(rotuloConta(platform)));
  for (const name of usedNames) {
    const trimmed = name.trim();
    if (trimmed) names.add(trimmed);
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function platformFilterOptions(names: string[]) {
  return [
    {label: 'Todas', value: ALL_PLATFORMS},
    ...names.map(name => ({label: name, value: name})),
  ];
}

export function matchesContentFilters(input: {
  platformNames: string[];
  status: string;
  platformFilter: string;
  statusFilter: string;
  /** Roteiro editado (ou design pronto): entra só no filtro Editado, não em Edição nem Produção. */
  editado?: boolean;
}) {
  const statusDoFiltro = input.editado
    ? STATUS_EDITADO
    : isWritingStatus(input.status) ? CONTENT_STATUS.ROTEIRO : input.status;
  if (input.statusFilter !== ALL_STATUSES && statusDoFiltro !== input.statusFilter) return false;
  if (input.platformFilter !== ALL_PLATFORMS && !input.platformNames.includes(input.platformFilter)) return false;
  return true;
}
