import type { Pilar, PilarPlataforma, Platform, PostingTimeEntry } from '../../../lib/databaseTypes';
import {
  getPostingTimesForPlatform,
  getTimesForDay,
  getTimesForDayFromEntries,
  WEEKDAY_SHORT,
  type Weekday,
} from './postingTimes.ts';

export type PilarPlatformSchedule = Pick<
  PilarPlataforma,
  'melhoresDias' | 'janelaHorarioInicio' | 'janelaHorarioFim'
>;

export function createEmptyPilarPlataforma(pilarId: string, platformId: string): PilarPlataforma {
  return {
    pilarId,
    platformId,
    hashtags: '',
    melhoresDias: [],
    janelaHorarioInicio: null,
    janelaHorarioFim: null,
  };
}

export function hasPilarPlatformSchedule(config: PilarPlatformSchedule): boolean {
  return (
    config.melhoresDias.length > 0 ||
    Boolean(config.janelaHorarioInicio) ||
    Boolean(config.janelaHorarioFim)
  );
}

export function shouldPersistPilarPlataforma(config: PilarPlataforma): boolean {
  return Boolean(config.hashtags.trim()) || hasPilarPlatformSchedule(config);
}

export function resolvePlatformUuid(platforms: Platform[], platformRef: string): string | null {
  const match = platforms.find(
    platform => platform.id === platformRef || platform.nome === platformRef,
  );
  return match?.id ?? null;
}

function timeToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
}

export function isTimeWithinWindow(
  time: string,
  start: string | null,
  end: string | null,
): boolean {
  if (!start && !end) return true;
  const minutes = timeToMinutes(time);
  const startMinutes = start ? timeToMinutes(start) : null;
  const endMinutes = end ? timeToMinutes(end) : null;
  if (minutes == null) return false;
  if (startMinutes != null && minutes < startMinutes) return false;
  if (endMinutes != null && minutes > endMinutes) return false;
  return true;
}

export function isWeekdayAllowed(weekday: Weekday, melhoresDias: Weekday[]): boolean {
  if (melhoresDias.length === 0) return true;
  return melhoresDias.includes(weekday);
}

export function getCrossedPostingTimesForPilarPlatform(
  schedule: PilarPlatformSchedule,
  postingTimeEntries: PostingTimeEntry[],
  platformUuid: string | null,
  weekday: Weekday,
): string[] {
  if (!isWeekdayAllowed(weekday, schedule.melhoresDias)) return [];

  return getTimesForDayFromEntries(postingTimeEntries, platformUuid, weekday).filter(time =>
    isTimeWithinWindow(time, schedule.janelaHorarioInicio, schedule.janelaHorarioFim),
  );
}

export function getCrossedPostingTimesForPilar(
  pilar: Pick<Pilar, 'plataformas'>,
  postingTimeEntries: PostingTimeEntry[],
  platforms: Platform[],
  weekday: Weekday,
): string[] {
  const merged = new Set<string>();

  for (const plataforma of pilar.plataformas) {
    if (!hasPilarPlatformSchedule(plataforma)) continue;
    const platformUuid = resolvePlatformUuid(platforms, plataforma.platformId);
    getCrossedPostingTimesForPilarPlatform(
      plataforma,
      postingTimeEntries,
      platformUuid,
      weekday,
    ).forEach(time => merged.add(time));
  }

  if (merged.size > 0) {
    return [...merged].sort();
  }

  return getTimesForDayFromEntries(postingTimeEntries, null, weekday);
}

/**
 * Horários da programação numa conta: primeiro os do pilar naquela conta (dias e janela do pilar
 * cruzados com os horários da conta); sem nada do pilar ali, os horários gerais da conta.
 * Sem conta escolhida, vale o cruzamento do pilar em todas as contas.
 */
export function horariosDaProgramacao(input: {
  pilar: Pick<Pilar, 'plataformas'> | null;
  postingTimeEntries: PostingTimeEntry[];
  platforms: Platform[];
  platformId: string | null;
  weekday: Weekday;
}): { horarios: string[]; origem: 'pilar' | 'conta' | 'geral' } {
  const { pilar, postingTimeEntries, platforms, platformId, weekday } = input;
  if (!platformId) {
    if (pilar) return { horarios: getCrossedPostingTimesForPilar(pilar, postingTimeEntries, platforms, weekday), origem: 'pilar' };
    return { horarios: getTimesForDayFromEntries(postingTimeEntries, null, weekday), origem: 'geral' };
  }
  const daConta = pilar?.plataformas.find(item => resolvePlatformUuid(platforms, item.platformId) === platformId);
  if (daConta && hasPilarPlatformSchedule(daConta)) {
    const cruzados = getCrossedPostingTimesForPilarPlatform(daConta, postingTimeEntries, platformId, weekday);
    if (cruzados.length > 0) return { horarios: cruzados, origem: 'pilar' };
  }
  return { horarios: getTimesForDay(getPostingTimesForPlatform(postingTimeEntries, platformId), weekday), origem: 'conta' };
}

export function formatCrossedPostingPreview(
  times: string[],
  weekday: Weekday,
): string {
  if (times.length === 0) {
    return `Nenhum horário de ${WEEKDAY_SHORT[weekday]} cruza com esta janela.`;
  }
  return `${WEEKDAY_SHORT[weekday]}: ${times.join(', ')}`;
}

/** One-line summary across several weekdays (avoids one alert per day). */
export function formatCrossedPostingSummary(
  schedule: PilarPlatformSchedule,
  postingTimeEntries: PostingTimeEntry[],
  platformUuid: string | null,
  weekdays: Weekday[],
): string {
  const withTimes: { weekday: Weekday; times: string[] }[] = [];
  const withoutTimes: Weekday[] = [];

  for (const weekday of weekdays) {
    const times = getCrossedPostingTimesForPilarPlatform(
      schedule,
      postingTimeEntries,
      platformUuid,
      weekday,
    );
    if (times.length === 0) withoutTimes.push(weekday);
    else withTimes.push({ weekday, times });
  }

  if (withTimes.length === 0) {
    return 'Nenhum horário cruza com esta janela nos dias selecionados.';
  }

  const byKey = new Map<string, Weekday[]>();
  for (const item of withTimes) {
    const key = item.times.join(', ');
    const group = byKey.get(key) ?? [];
    group.push(item.weekday);
    byKey.set(key, group);
  }

  const matched = [...byKey.entries()]
    .map(([times, days]) => `${days.map(day => WEEKDAY_SHORT[day]).join(', ')}: ${times}`)
    .join(' · ');

  if (withoutTimes.length === 0) return matched;

  return `${matched}. Sem cruzamento: ${withoutTimes.map(day => WEEKDAY_SHORT[day]).join(', ')}.`;
}
