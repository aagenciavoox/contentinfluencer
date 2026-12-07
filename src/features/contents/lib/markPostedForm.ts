export type MarkPostedRow = {
  id: string;
  label: string;
  /** Dia e hora ficam separados no formulário; juntos voltam ao valor completo ao salvar. */
  realizadaData: string;
  realizadaHora: string;
  postUrl: string;
};

type RowDatetime = Pick<MarkPostedRow, 'realizadaData' | 'realizadaHora'>;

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
