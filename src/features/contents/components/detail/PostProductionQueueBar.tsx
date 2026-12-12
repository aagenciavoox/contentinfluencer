import {Check, Video} from 'lucide-react';
import {AppButton, Badge, Surface, Text} from '../../../../components/ui';
import type {Content} from '../../../../lib/databaseTypes';
import {dia} from '../../../../lib/dates';
import {cn} from '../../../../lib/utils';
import {isCarouselContent} from '../../lib/carouselSlides';
import {
  getCurrentPostProductionStep,
  getPostProductionSteps,
  type PostProductionStepId,
} from '../../lib/postProductionFlow';

export interface PostProductionQueueBarProps {
  content: Pick<
    Content,
    'status' | 'edicaoConcluidaEm' | 'edicaoDispensada' | 'postedAt' | 'recordedAt' | 'publishDate'
  > &
    Partial<Pick<Content, 'writingMode' | 'plataformas'>>;
  activeArea?: 'gestao' | 'publicacao';
  onFinishEdit?: () => void;
  onSkipEdit?: () => void;
  onReopenEdit?: () => void;
  onGoToPublishing?: () => void;
  onMarkPosted?: () => void;
  busy?: boolean;
}

function formatRecordedDate(recordedAt: string | null | undefined): string | null {
  if (!recordedAt) return null;
  const parsed = new Date(recordedAt);
  if (Number.isNaN(parsed.getTime())) return null;
  return dia(recordedAt);
}

/**
 * Fila de pós-produção no topo (passos numerados conectados por linha,
 * data de gravação discreta e ações contextuais da etapa atual).
 */
export function PostProductionQueueBar({
  content,
  activeArea,
  onFinishEdit,
  onSkipEdit,
  onReopenEdit,
  onGoToPublishing,
  onMarkPosted,
  busy = false,
}: PostProductionQueueBarProps) {
  const carousel = isCarouselContent(content);
  const currentStep = getCurrentPostProductionStep(content);
  const steps = getPostProductionSteps(content);
  const recordedLabel = formatRecordedDate(content.recordedAt);
  const allDone = currentStep === 'publicado';

  const getStepAction = (stepId: PostProductionStepId): (() => void) | undefined => {
    if (stepId === 'em_edicao' && currentStep === 'editado' && !carousel) {
      return onReopenEdit;
    }
    if (stepId === 'editado' && currentStep === 'em_edicao') {
      return onFinishEdit;
    }
    if (stepId === 'programado' && currentStep === 'editado') {
      return onGoToPublishing;
    }
    if (stepId === 'publicado' && currentStep !== 'publicado') {
      return onMarkPosted;
    }
    return undefined;
  };

  return (
    <Surface variant="outlined" padding="md" className="bg-[var(--bg-elevated)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <nav aria-label="Fila de pós-produção" className="min-w-0">
            <ol className="flex flex-wrap items-center gap-1.5">
              {steps.map((step, index) => {
                const action = getStepAction(step.id);
                const isDone = allDone || step.state === 'done';
                const isCurrent = !allDone && step.state === 'current';
                const clickable = Boolean(action) && !busy;

                const stepBadge = (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full t-label tabular-nums transition-colors',
                      isDone && 'bg-[var(--success-soft,var(--bg-hover))] text-[var(--success)]',
                      isCurrent && 'bg-[var(--brand-accent-strong)] text-[var(--brand-on-accent)]',
                      !isDone && !isCurrent && 'bg-[var(--bg-hover)] text-[var(--text-tertiary)]',
                    )}
                  >
                    {isDone ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : index + 1}
                  </span>
                );

                const itemClasses = cn(
                  'inline-flex min-h-8 items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 transition-colors',
                  isCurrent && 'text-[var(--brand-accent-strong)]',
                  isDone && 'text-[var(--success)]',
                  !isDone && !isCurrent && 'text-[var(--text-tertiary)]',
                  clickable &&
                    'cursor-pointer hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                );

                return (
                  <li key={step.id} className="inline-flex items-center gap-1.5">
                    {index > 0 ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          'h-px w-4 shrink-0 sm:w-5',
                          isDone || isCurrent ? 'bg-[var(--success)]/40' : 'bg-[var(--border-color)]',
                        )}
                      />
                    ) : null}
                    {clickable ? (
                      <button
                        type="button"
                        onClick={action}
                        disabled={busy}
                        className={itemClasses}
                        aria-current={isCurrent ? 'step' : undefined}
                      >
                        {stepBadge}
                        <Text
                          variant={isCurrent ? 'bodyStrong' : 'secondary'}
                          as="span"
                          className="whitespace-nowrap text-current"
                        >
                          {step.label}
                        </Text>
                      </button>
                    ) : (
                      <span className={itemClasses} aria-current={isCurrent ? 'step' : undefined}>
                        {stepBadge}
                        <Text
                          variant={isCurrent ? 'bodyStrong' : 'secondary'}
                          as="span"
                          className="whitespace-nowrap text-current"
                        >
                          {step.label}
                        </Text>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          {!carousel && currentStep === 'em_edicao' && recordedLabel ? (
            <span className="inline-flex items-center gap-1.5 border-l border-[var(--border-color)] pl-3 t-meta text-[var(--text-tertiary)]">
              <Video className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Gravado em {recordedLabel}</span>
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {currentStep === 'em_edicao' ? (
            <>
              {onSkipEdit ? (
                <AppButton
                  variant="secondary"
                  size="sm"
                  onClick={onSkipEdit}
                  disabled={busy}
                >
                  Dispensar edição
                </AppButton>
              ) : null}
              {onFinishEdit ? (
                <AppButton
                  variant="primary"
                  size="sm"
                  leftIcon={<Check className="h-4 w-4" />}
                  onClick={onFinishEdit}
                  disabled={busy}
                >
                  Marcar como editado
                </AppButton>
              ) : null}
            </>
          ) : null}

          {currentStep === 'editado' ? (
            <>
              {!carousel && onReopenEdit ? (
                <AppButton
                  variant="ghost"
                  size="sm"
                  onClick={onReopenEdit}
                  disabled={busy}
                >
                  Reabrir edição
                </AppButton>
              ) : carousel ? (
                <Badge variant="neutral">Pronto para agendar</Badge>
              ) : null}
              {activeArea === 'gestao' && onGoToPublishing ? (
                <AppButton
                  variant="primary"
                  size="sm"
                  onClick={onGoToPublishing}
                  disabled={busy}
                >
                  Ir para Publicação
                </AppButton>
              ) : null}
            </>
          ) : null}

          {currentStep === 'programado' ? (
            <>
              {onMarkPosted ? (
                <AppButton
                  variant="secondary"
                  size="sm"
                  leftIcon={<Check className="h-4 w-4" />}
                  onClick={onMarkPosted}
                  disabled={busy}
                >
                  Registrar publicação
                </AppButton>
              ) : null}
              {activeArea === 'gestao' && onGoToPublishing ? (
                <AppButton
                  variant="primary"
                  size="sm"
                  onClick={onGoToPublishing}
                  disabled={busy}
                >
                  Ir para Publicação
                </AppButton>
              ) : null}
            </>
          ) : null}

          {currentStep === 'publicado' ? (
            <Badge variant="success">Publicado</Badge>
          ) : null}
        </div>
      </div>
    </Surface>
  );
}
