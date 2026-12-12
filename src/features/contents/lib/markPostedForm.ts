import type { Content } from '../../../lib/databaseTypes';

export type MarkPostedOrigem = 'real' | 'previsto' | 'agora';

export type MarkPostedRow = {
  id: string;
  label: string;
  platformId?: string;
  origem?: MarkPostedOrigem;
  /** Dia e hora ficam separados no formulário; juntos voltam ao valor completo ao salvar. */
  realizadaData: string;
  realizadaHora: string;
  postUrl: string;
};

type RowDatetime = Pick<MarkPostedRow, 'realizadaData' | 'realizadaHora'>;

type SeedContentInput = Pick<Content, 'plataformas' | 'publishDate' | 'publishTime' | 'link'>;

export interface SeedMarkPostedOptions {
  initialRealizadaEm?: string | null;
  now?: string;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function toDatetimeLocal(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return [
    date.getFullYear(),
    '-',
    pad(date.getMonth() + 1),
    '-',
    pad(date.getDate()),
    'T',
    pad(date.getHours()),
    ':',
    pad(date.getMinutes()),
  ].join('');
}

export function splitDatetimeLocal(value: string): { data: string; hora: string } {
  const [data = '', hora = ''] = value.split('T');
  return { data, hora: hora.slice(0, 5) };
}

export function joinDatetimeLocal(data: string, hora: string): string {
  return data && hora ? `${data}T${hora}` : '';
}

export function fromDatetimeLocal(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function nowLocalDateTime(now: Date = new Date()): {
  realizadaData: string;
  realizadaHora: string;
} {
  const { data, hora } = splitDatetimeLocal(toDatetimeLocal(now.toISOString()));
  return { realizadaData: data, realizadaHora: hora };
}

function extractDateOnly(value: string | null | undefined): string {
  if (!value) return '';
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match ? match[1] : '';
}

function extractTimeOnly(value: string | null | undefined): string {
  if (!value) return '';
  const match = /^(\d{2}:\d{2})/.exec(value.trim());
  return match ? match[1] : '';
}

/**
 * Monta as linhas iniciais do formulário de "Marcar como publicado".
 * Prioridade por conta:
 * 1. Data/hora já realizada (`realizadaManualEm` ou `realizadaApiEm`) -> `origem: 'real'`
 * 2. Data/hora prevista da conta ou do conteúdo -> `origem: 'previsto'`
 * 3. `initialRealizadaEm` ou `now` -> `origem: 'agora'`
 */
export function seedMarkPostedRows(
  content: SeedContentInput,
  platformName: (platformId: string) => string = platformId => platformId,
  options: SeedMarkPostedOptions = {},
): MarkPostedRow[] {
  const fallbackIso = options.initialRealizadaEm || options.now || new Date().toISOString();
  const fallback = splitDatetimeLocal(toDatetimeLocal(fallbackIso));
  const contentDate = extractDateOnly(content.publishDate);
  const contentTime = extractTimeOnly(content.publishTime);

  const destinos = content.plataformas.filter(
    plataforma => plataforma.status !== 'removida' && plataforma.status !== 'nao_publicada',
  );
  const rows = destinos.length > 0 ? destinos : content.plataformas;

  if (rows.length === 0) {
    if (contentDate) {
      return [{
        id: '',
        label: 'Este roteiro',
        origem: 'previsto',
        realizadaData: contentDate,
        realizadaHora: contentTime || fallback.hora,
        postUrl: content.link ?? '',
      }];
    }
    return [{
      id: '',
      label: 'Este roteiro',
      origem: 'agora',
      realizadaData: fallback.data,
      realizadaHora: fallback.hora,
      postUrl: content.link ?? '',
    }];
  }

  return rows.map(plataforma => {
    const realIso = plataforma.realizadaManualEm || plataforma.realizadaApiEm;
    if (realIso) {
      const local = toDatetimeLocal(realIso);
      if (local) {
        const quando = splitDatetimeLocal(local);
        return {
          id: plataforma.id,
          platformId: plataforma.platformId,
          label: platformName(plataforma.platformId),
          origem: 'real',
          realizadaData: quando.data,
          realizadaHora: quando.hora,
          postUrl: plataforma.postUrl ?? '',
        };
      }
    }

    const plannedDate = extractDateOnly(plataforma.publishDate) || contentDate;
    if (plannedDate) {
      const plannedTime = extractTimeOnly(plataforma.publishTime) || contentTime || fallback.hora;
      return {
        id: plataforma.id,
        platformId: plataforma.platformId,
        label: platformName(plataforma.platformId),
        origem: 'previsto',
        realizadaData: plannedDate,
        realizadaHora: plannedTime,
        postUrl: plataforma.postUrl ?? '',
      };
    }

    return {
      id: plataforma.id,
      platformId: plataforma.platformId,
      label: platformName(plataforma.platformId),
      origem: 'agora',
      realizadaData: fallback.data,
      realizadaHora: fallback.hora,
      postUrl: plataforma.postUrl ?? '',
    };
  });
}

/** Indica se todas as contas começam com exatamente a mesma data e horário. */
export function rowsShareSameDatetime(rows: readonly RowDatetime[]): boolean {
  if (rows.length <= 1) return false;
  const first = rows[0];
  return rows.every(
    row => row.realizadaData === first.realizadaData && row.realizadaHora === first.realizadaHora,
  );
}

/** Escolhe a data e o horário base ao vincular todas as contas. */
export function resolveSharedDatetime(rows: readonly RowDatetime[]): RowDatetime {
  const filled = rows.find(row => Boolean(row.realizadaData && row.realizadaHora));
  const fallback = filled ?? rows[0];
  return {
    realizadaData: fallback?.realizadaData ?? '',
    realizadaHora: fallback?.realizadaHora ?? '',
  };
}

/** Aplica a mesma data e/ou horário em todas as contas, preservando os demais campos. */
export function applyDatetimeToAllRows<T extends RowDatetime>(
  rows: readonly T[],
  patch: Partial<RowDatetime>,
): T[] {
  return rows.map(row => ({
    ...row,
    ...patch,
  }));
}
