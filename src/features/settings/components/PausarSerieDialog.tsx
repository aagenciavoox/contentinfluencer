import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { AlertTriangle } from 'lucide-react';
import { OverlayRoot } from '../../../components/overlays/OverlayRoot';
import {
  DESKTOP_DIALOG_ANIMATE,
  DESKTOP_DIALOG_EXIT,
  DESKTOP_DIALOG_INITIAL,
  DESKTOP_PANEL_TRANSITION,
  Z_INDEX_CONFIRM,
} from '../../../components/overlays/overlayConstants';
import { AppButton } from '../../../components/ui/AppButton';
import { ChoiceChips } from '../../../components/ui/ChoiceChips';
import { Text } from '../../../components/ui/Text';
import { useAppContext } from '../../../context/AppContext';
import { useIsMobile } from '../../../hooks/useIsMobile';
import type { Serie } from '../../../lib/databaseTypes';
import {
  conflitosDePausa,
  type ConteudoParaConflitoPausa,
} from '../../editorial/lib/estadoEditorial';

type ModoPausa = 'indeterminado' | 'ate-data';

export interface PausarSerieDialogProps {
  serie: Serie | null;
  onConfirm: (retomarEm: string | null) => void;
  onCancel: () => void;
}

/**
 * Dialogo compacto para pausar uma série por tempo indeterminado ou até uma data
 * com retomada automática, exibindo aviso de conflitos sem cancelar itens automaticamente.
 */
export function PausarSerieDialog({
  serie,
  onConfirm,
  onCancel,
}: PausarSerieDialogProps) {
  const { state } = useAppContext();
  const isMobile = useIsMobile();
  const hoje = format(new Date(), 'yyyy-MM-dd');

  const [modo, setModo] = useState<ModoPausa>('indeterminado');
  const [retomarEm, setRetomarEm] = useState('');

  useEffect(() => {
    if (serie) {
      setModo(serie.retomarEm ? 'ate-data' : 'indeterminado');
      setRetomarEm(serie.retomarEm?.slice(0, 10) ?? '');
    }
  }, [serie]);

  const conflitos = useMemo(() => {
    if (!serie) return [];
    const conteudos: ConteudoParaConflitoPausa[] = state.contents
      .filter(c => !c.deletedAt && !c.archivedAt)
      .map(c => ({
        id: c.id,
        title: c.title,
        seriesId: c.seriesId,
        scheduledDate: c.publishDate,
        status: c.status,
        publications: c.plataformas?.map(pub => ({
          platformId: pub.platformId,
          scheduledDate: pub.publishDate,
          publishedAt: pub.realizadaManualEm ?? pub.realizadaApiEm ?? null,
          status: pub.status ?? null,
        })) ?? null,
      }));
    const fim = modo === 'ate-data' && retomarEm ? retomarEm : null;
    return conflitosDePausa(serie.id, hoje, fim, conteudos);
  }, [serie, state.contents, hoje, modo, retomarEm]);

  const dataInvalida = modo === 'ate-data' && (!retomarEm || retomarEm <= hoje);

  return (
    <OverlayRoot
      open={Boolean(serie)}
      onClose={onCancel}
      placement="center"
      zIndex={Z_INDEX_CONFIRM}
      mobileEdgePadding={isMobile}
      ariaLabel="Pausar série"
      panelInitial={DESKTOP_DIALOG_INITIAL}
      panelAnimate={DESKTOP_DIALOG_ANIMATE}
      panelExit={DESKTOP_DIALOG_EXIT}
      panelTransition={DESKTOP_PANEL_TRANSITION}
      panelClassName="absolute top-1/2 left-1/2 w-[92%] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[var(--radius-overlay)] border border-[var(--border-color)] bg-[var(--bg-secondary)] p-6"
    >
      <div className="stack-md">
        <div className="stack-xs">
          <Text variant="itemTitle" as="h3">
            Pausar {serie?.name?.trim() || 'série'}
          </Text>
          <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
            A série sai das sugestões e da cobrança, mas continua aceitando novas ideias e preserva todo o histórico.
          </Text>
        </div>

        <div className="stack-sm">
          <ChoiceChips
            label="Duração da pausa"
            value={modo}
            onChange={v => {
              if (v === 'indeterminado' || v === 'ate-data') setModo(v);
            }}
            options={[
              { value: 'indeterminado', label: 'Por tempo indeterminado' },
              { value: 'ate-data', label: 'Até uma data' },
            ]}
          />

          {modo === 'ate-data' ? (
            <div className="stack-xs">
              <label htmlFor="pausar-serie-retomar-em" className="t-label text-[var(--text-primary)]">
                Retomar automaticamente em
              </label>
              <input
                id="pausar-serie-retomar-em"
                type="date"
                min={hoje}
                value={retomarEm}
                onChange={e => setRetomarEm(e.target.value)}
                className="input w-full"
              />
              {dataInvalida ? (
                <Text variant="meta" as="p" className="text-[var(--danger)]">
                  Escolha uma data futura para a retomada automática.
                </Text>
              ) : null}
            </div>
          ) : null}
        </div>

        {conflitos.length > 0 ? (
          <div
            role="status"
            className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3 stack-xs"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden />
              <Text variant="label" as="p" className="text-[var(--text-primary)]">
                {conflitos.length === 1
                  ? '1 item agendado cai durante esta pausa'
                  : `${conflitos.length} itens agendados caem durante esta pausa`}
              </Text>
            </div>
            <ul className="stack-xs pl-6 list-disc">
              {conflitos.slice(0, 4).map(c => (
                <li key={`${c.tipo}-${c.id}-${c.data}`} className="t-meta text-[var(--text-secondary)]">
                  {c.mensagem}
                </li>
              ))}
              {conflitos.length > 4 ? (
                <li className="t-meta text-[var(--text-tertiary)]">
                  +{conflitos.length - 4} outros itens mantidos sem cancelamento automático.
                </li>
              ) : null}
            </ul>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-2">
          <AppButton variant="secondary" onClick={onCancel}>
            Cancelar
          </AppButton>
          <AppButton
            variant="primary"
            disabled={dataInvalida}
            onClick={() => onConfirm(modo === 'ate-data' && retomarEm ? retomarEm : null)}
          >
            Pausar série
          </AppButton>
        </div>
      </div>
    </OverlayRoot>
  );
}
