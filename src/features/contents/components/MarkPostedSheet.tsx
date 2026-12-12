import { Text } from '../../../components/ui/Text';
import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { BottomSheet } from '../../../components/overlays/BottomSheet';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { AppButton } from '../../../components/ui/AppButton';
import { PropertyDatePicker } from '../../../components/ui/PropertyDatePicker';
import { TimeField } from '../../../components/ui/TimeField';
import { ToggleRow } from '../../../components/ui/ToggleSwitch';
import type {
  Content,
  ContentPlataforma,
  Pilar,
  Platform,
  PostingTimeEntry,
  Serie,
} from '../../../lib/databaseTypes';
import {
  markPublished,
  type EntradaPublicacao,
} from '../../editorial/lib/markPublished';
import { PostingTimeSuggestions } from '../../settings/components/PostingTimeSuggestions';
import {
  applyDatetimeToAllRows,
  fromDatetimeLocal,
  joinDatetimeLocal,
  nowLocalDateTime,
  resolveSharedDatetime,
  rowsShareSameDatetime,
  seedMarkPostedRows,
  type MarkPostedRow,
} from '../lib/markPostedForm';

type Marked = {
  content: Content;
  publicacoes: ContentPlataforma[];
};

interface MarkPostedSheetProps {
  open: boolean;
  content: Content;
  serie?: Pick<Serie, 'funcaoPadrao'> | null;
  /** Rede de referência das preferências, congelada na primeira publicação. */
  redeReferenciaId?: string | null;
  platformName?: (platformId: string) => string;
  /** Quando verdadeiro, o formulário entra no diálogo que já está aberto. */
  embedded?: boolean;
  initialRealizadaEm?: string | null;
  postingTimeEntries?: PostingTimeEntry[];
  platforms?: Platform[];
  pilar?: Pick<Pilar, 'plataformas'> | null;
  onClose: () => void;
  onConfirm: (result: Marked) => void | Promise<void>;
}

export function MarkPostedSheet({
  open,
  content,
  serie = null,
  redeReferenciaId = null,
  platformName = platformId => platformId,
  embedded = false,
  initialRealizadaEm = null,
  postingTimeEntries,
  platforms = [],
  pilar = null,
  onClose,
  onConfirm,
}: MarkPostedSheetProps) {
  const baseId = useId();
  const sameDatetimeId = `${baseId}-same-datetime`;
  const sharedTimeId = `${baseId}-shared-time`;
  const [rows, setRows] = useState<MarkPostedRow[]>([]);
  const [sameDatetime, setSameDatetime] = useState(false);
  const wasOpen = useRef(false);
  const hasMultipleAccounts = rows.length > 1;
  const useSharedDatetime = hasMultipleAccounts && sameDatetime;
  const sharedDatetime = resolveSharedDatetime(rows);
  const hasPrefilledSchedule = rows.some(row => row.origem === 'previsto');
  const canConfirm = rows.length > 0 && rows.every(row => Boolean(joinDatetimeLocal(row.realizadaData, row.realizadaHora)));

  useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }
    if (wasOpen.current) return;
    wasOpen.current = true;
    const initialRows = seedMarkPostedRows(content, platformName, { initialRealizadaEm });
    setRows(initialRows);
    setSameDatetime(rowsShareSameDatetime(initialRows));
  }, [open, content, platformName, initialRealizadaEm]);

  const updateRow = (index: number, patch: Partial<MarkPostedRow>) => {
    setRows(current => current.map((row, rowIndex) => (
      rowIndex === index ? { ...row, ...patch } : row
    )));
  };

  const updateAllRowsDatetime = (patch: Partial<Pick<MarkPostedRow, 'realizadaData' | 'realizadaHora'>>) => {
    setRows(current => applyDatetimeToAllRows(current, patch));
  };

  const toggleSameDatetime = () => {
    setSameDatetime(current => {
      const next = !current;
      if (next) {
        setRows(existing => applyDatetimeToAllRows(existing, resolveSharedDatetime(existing)));
      }
      return next;
    });
  };

  const confirm = () => {
    if (!canConfirm) return;
    const entradas: EntradaPublicacao[] = rows.map(row => ({
      id: row.id,
      realizadaEm: fromDatetimeLocal(joinDatetimeLocal(row.realizadaData, row.realizadaHora)) || new Date().toISOString(),
      postUrl: row.postUrl,
    }));
    const marked = markPublished(content, content.plataformas, entradas, { serie, redeReferenciaId });
    void Promise.resolve(onConfirm({
      content: { ...content, ...marked.content },
      publicacoes: marked.publicacoes,
    }));
  };

  if (!open && embedded) return null;

  const body = (
    <div className="stack-lg p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Text variant="itemTitle" as="p" className="text-[var(--text-secondary)]">Marcar como publicado</Text>
          <Text variant="bodyStrong" as="p" className="mt-1 text-[var(--text-primary)]">
            {content.title.trim() || 'Roteiro sem título'}
          </Text>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          aria-label={embedded ? 'Voltar' : 'Fechar'}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="stack-xs">
        <Text variant="secondary" as="p" className="text-[var(--text-tertiary)]">
          {rows.some(row => row.id === '' && rows.length === 1)
            ? 'Nenhuma conta escolhida. A data fica no roteiro, e o link é opcional.'
            : useSharedDatetime
              ? 'A mesma data e horário valem para todas as contas. O link de cada uma é opcional.'
              : 'Para cada conta, confirme quando foi ao ar. O link é opcional.'}
        </Text>
        {hasPrefilledSchedule && (
          <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
            Pré-preenchido com o horário previsto. Ajuste se saiu em outro momento.
          </Text>
        )}
      </div>

      {hasMultipleAccounts && (
        <section className="stack-sm rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4">
          <ToggleRow
            id={sameDatetimeId}
            enabled={sameDatetime}
            onToggle={toggleSameDatetime}
            title="Mesma data e horário para todas as contas"
            size="sm"
          >
            <Text variant="itemTitle" as="span" className="block text-[var(--text-primary)]">
              Mesma data e horário para todas as contas
            </Text>
            <Text variant="secondary" as="span" className="block text-[var(--text-tertiary)]">
              Aplica o mesmo dia e hora em todas as redes deste roteiro.
            </Text>
          </ToggleRow>

          {useSharedDatetime && (
            <div className="stack-xs">
              <div className="flex items-center justify-between gap-2">
                <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">
                  Data e horário compartilhados
                </Text>
                <AppButton
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => updateAllRowsDatetime(nowLocalDateTime())}
                >
                  Usar agora
                </AppButton>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="block">
                  <Text variant="secondary" as="span" className="mb-2 block text-[var(--text-secondary)]">Data</Text>
                  <PropertyDatePicker
                    variant="field"
                    ariaLabel="Data de todas as contas"
                    value={sharedDatetime.realizadaData || null}
                    onChange={value => updateAllRowsDatetime({ realizadaData: value ?? '' })}
                  />
                </div>
                <div className="block">
                  <label htmlFor={sharedTimeId} className="mb-2 block">
                    <Text variant="secondary" as="span" className="text-[var(--text-secondary)]">Hora</Text>
                  </label>
                  <TimeField
                    id={sharedTimeId}
                    ariaLabel="Hora de todas as contas"
                    value={sharedDatetime.realizadaHora}
                    onChange={value => updateAllRowsDatetime({ realizadaHora: value })}
                  />
                </div>
              </div>
              {postingTimeEntries && sharedDatetime.realizadaData && (
                <PostingTimeSuggestions
                  date={sharedDatetime.realizadaData}
                  selectedTime={sharedDatetime.realizadaHora}
                  onSelect={time => updateAllRowsDatetime({ realizadaHora: time })}
                  postingTimeEntries={postingTimeEntries}
                  platforms={platforms}
                  platformId={null}
                  pilar={pilar}
                />
              )}
            </div>
          )}
        </section>
      )}

      <div className="stack-sm">
        {rows.map((row, index) => {
          const rowTimeId = `${baseId}-time-${index}`;
          const rowLinkId = `${baseId}-link-${index}`;
          return (
            <article
              key={row.id || 'roteiro'}
              className="stack-sm rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <Text variant="itemTitle" as="p" className="text-[var(--text-primary)]">{row.label}</Text>
                {!useSharedDatetime && (
                  <AppButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => updateRow(index, nowLocalDateTime())}
                  >
                    Usar agora
                  </AppButton>
                )}
              </div>
              {!useSharedDatetime && (
                <div className="stack-xs">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="block">
                      <Text variant="secondary" as="span" className="mb-2 block text-[var(--text-secondary)]">Data</Text>
                      <PropertyDatePicker
                        variant="field"
                        ariaLabel={`Data de ${row.label}`}
                        value={row.realizadaData || null}
                        onChange={value => updateRow(index, { realizadaData: value ?? '' })}
                      />
                    </div>
                    <div className="block">
                      <label htmlFor={rowTimeId} className="mb-2 block">
                        <Text variant="secondary" as="span" className="text-[var(--text-secondary)]">Hora</Text>
                      </label>
                      <TimeField
                        id={rowTimeId}
                        ariaLabel={`Hora de ${row.label}`}
                        value={row.realizadaHora}
                        onChange={value => updateRow(index, { realizadaHora: value })}
                      />
                    </div>
                  </div>
                  {postingTimeEntries && row.realizadaData && (
                    <PostingTimeSuggestions
                      date={row.realizadaData}
                      selectedTime={row.realizadaHora}
                      onSelect={time => updateRow(index, { realizadaHora: time })}
                      postingTimeEntries={postingTimeEntries}
                      platforms={platforms}
                      platformId={row.platformId ?? null}
                      pilar={pilar}
                    />
                  )}
                </div>
              )}
              <div className="block">
                <label htmlFor={rowLinkId} className="mb-2 block">
                  <Text variant="secondary" as="span" className="text-[var(--text-secondary)]">Link (opcional)</Text>
                </label>
                <input
                  id={rowLinkId}
                  type="url"
                  value={row.postUrl}
                  onChange={event => updateRow(index, { postUrl: event.target.value })}
                  placeholder="https://"
                  className="ds-input min-h-[var(--control-height-mobile)] w-full rounded-[var(--radius-input)] border border-[var(--border-input)] bg-[var(--bg-secondary)] px-3 py-2 t-body text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-blue)] md:min-h-[var(--control-height)]"
                />
              </div>
            </article>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <AppButton variant="secondary" fullWidth onClick={onClose}>
          {embedded ? 'Voltar' : 'Agora não'}
        </AppButton>
        <AppButton variant="primary" fullWidth disabled={!canConfirm} onClick={confirm}>
          Marcar como publicado
        </AppButton>
      </div>
    </div>
  );

  if (embedded) return body;

  return (
    <BottomSheet open={open} onClose={onClose} desktopMaxW="max-w-lg" zIndex="z-[130]" ariaLabel="Marcar como publicado">
      <OverlayBody>{body}</OverlayBody>
    </BottomSheet>
  );
}
