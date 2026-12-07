import { Text } from './Text';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useVisualViewportKeyboard } from '../../hooks/useVisualViewportKeyboard';
import { cn } from '../../lib/utils';
import { AppButton } from './AppButton';
import {
  clearSaveFeedback,
  getSaveFeedbackState,
  pauseSaveFeedbackHide,
  resumeSaveFeedbackHide,
  subscribeSaveFeedback,
  type SaveFeedbackState,
} from '../../lib/saveFeedback';

export function SaveFeedbackToast() {
  const [feedback, setFeedback] = useState<SaveFeedbackState>(() => getSaveFeedbackState());
  const isMobile = useIsMobile();
  const keyboard = useVisualViewportKeyboard();

  useEffect(() => subscribeSaveFeedback(() => setFeedback(getSaveFeedbackState())), []);

  if (feedback.status === 'idle') return null;

  const tone =
    feedback.status === 'error'
      ? 'border-[color-mix(in_srgb,var(--danger)_40%,var(--border-color))] bg-[color-mix(in_srgb,var(--danger)_12%,var(--bg-elevated))] text-[var(--text-primary)]'
      : feedback.status === 'success'
        ? 'border-[color-mix(in_srgb,var(--success)_40%,var(--border-color))] bg-[color-mix(in_srgb,var(--success)_12%,var(--bg-elevated))] text-[var(--text-primary)]'
        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)]';

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-[210] flex justify-center px-4 lg:bottom-6 lg:justify-end lg:pr-6"
      style={isMobile && keyboard.open ? { bottom: keyboard.inset + 12 } : undefined}
      role="status"
      aria-live="polite"
      onMouseEnter={pauseSaveFeedbackHide}
      onMouseLeave={resumeSaveFeedbackHide}
      onFocusCapture={pauseSaveFeedbackHide}
      onBlurCapture={resumeSaveFeedbackHide}
    >
      <div
        className={cn(
          'pointer-events-auto flex max-w-md items-start gap-3 rounded-[var(--radius-card-mobile)] md:rounded-[var(--radius-card)] border px-4 py-3 shadow-none backdrop-blur-md',
          tone,
        )}
      >
        {feedback.status === 'saving' ? (
          <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin" />
        ) : feedback.status === 'success' ? (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success)]" />
        ) : feedback.status === 'info' ? (
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-[var(--text-secondary)]" aria-hidden />
        ) : (
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger)]" />
        )}
        <div className="min-w-0 flex-1">
          <Text variant="itemTitle" as="p" className="text-inherit">{feedback.message}</Text>
          {feedback.detail ? (
            <Text variant="label" as="p" className={cn("mt-1 opacity-80 text-inherit", feedback.status === 'info' && 'max-h-[40vh] overflow-y-auto')}>{feedback.detail}</Text>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {feedback.href ? (
              <Link
                to={feedback.href}
                className="inline-block t-label underline underline-offset-2 opacity-90 hover:opacity-100"
              >
                {feedback.actionLabel ?? 'Abrir'}
              </Link>
            ) : null}
            {feedback.onUndo ? (
              <AppButton
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  const undo = feedback.onUndo;
                  clearSaveFeedback();
                  undo?.();
                }}
              >
                {feedback.undoLabel ?? 'Desfazer'}
              </AppButton>
            ) : null}
          </div>
        </div>
        {feedback.status === 'info' ? (
          <AppButton variant="ghost" size="xs" iconOnly aria-label="Dispensar aviso" onClick={clearSaveFeedback}>
            <X className="h-4 w-4" />
          </AppButton>
        ) : null}
      </div>
    </div>
  );
}
