import {useEffect, useRef, useState} from 'react';
import {addDays, format, parseISO} from 'date-fns';
import {BookOpen, CalendarDays, X} from 'lucide-react';
import {AppButton} from '../ui/AppButton';
import {Text} from '../ui/Text';
import {cn} from '../../lib/utils';

export interface QuickCreateEventPayload {
  title: string;
  date: string;
  dateEnd: string | null;
  time: string | null;
  isReadingPeriod: boolean;
}

interface CalendarQuickCreatePopoverProps {
  open: boolean;
  anchorDate: Date;
  onClose: () => void;
  onSave: (payload: QuickCreateEventPayload) => void;
  onMoreOptions: (payload: QuickCreateEventPayload) => void;
  anchorRect?: DOMRect | null;
}

export function CalendarQuickCreatePopover({
  open,
  anchorDate,
  onClose,
  onSave,
  onMoreOptions,
  anchorRect,
}: CalendarQuickCreatePopoverProps) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(format(anchorDate, 'yyyy-MM-dd'));
  const [dateEnd, setDateEnd] = useState(format(addDays(anchorDate, 6), 'yyyy-MM-dd'));
  const [time, setTime] = useState('');
  const [isReadingPeriod, setIsReadingPeriod] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      const startKey = format(anchorDate, 'yyyy-MM-dd');
      setDate(startKey);
      setDateEnd(format(addDays(anchorDate, 6), 'yyyy-MM-dd'));
      setTitle('');
      setTime('');
      setIsReadingPeriod(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open, anchorDate]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const handleClick = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClick);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClick);
    };
  }, [open, onClose]);

  if (!open) return null;

  const normalizedEnd = isReadingPeriod ? (dateEnd && dateEnd >= date ? dateEnd : date) : null;
  const payload: QuickCreateEventPayload = {
    title: title.trim(),
    date,
    dateEnd: normalizedEnd,
    time: isReadingPeriod ? null : (time || null),
    isReadingPeriod,
  };

  const handleStartDateChange = (nextDate: string) => {
    setDate(nextDate);
    if (nextDate && (!dateEnd || dateEnd < nextDate)) {
      setDateEnd(format(addDays(parseISO(nextDate), 6), 'yyyy-MM-dd'));
    }
  };

  const style: React.CSSProperties = anchorRect
    ? {
        position: 'fixed',
        top: Math.min(anchorRect.bottom + 8, window.innerHeight - 320),
        left: Math.min(Math.max(16, anchorRect.left), window.innerWidth - 340),
        zIndex: 60,
      }
    : {
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 60,
      };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-[var(--backdrop-soft)]" aria-hidden />
      <div
        ref={panelRef}
        style={style}
        className="w-[min(320px,calc(100vw-32px))] rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-elevated)] shadow-[var(--shadow-modal)]"
        role="dialog"
        aria-modal="true"
        aria-label="Criar evento rápido"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-color)] px-4 py-3">
          <Text variant="sectionTitle">Novo evento</Text>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--text-tertiary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="stack-md p-4">
          <div role="radiogroup" aria-label="Tipo rápido" className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              role="radio"
              aria-checked={!isReadingPeriod}
              onClick={() => setIsReadingPeriod(false)}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-[var(--radius-input)] border px-2 py-1.5 t-label transition-colors',
                !isReadingPeriod
                  ? 'border-[var(--text-primary)] bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'border-[var(--border-color)] text-[var(--text-secondary)]',
              )}
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden />
              Evento
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={isReadingPeriod}
              onClick={() => setIsReadingPeriod(true)}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-[var(--radius-input)] border px-2 py-1.5 t-label transition-colors',
                isReadingPeriod
                  ? 'border-[var(--text-primary)] bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'border-[var(--border-color)] text-[var(--text-secondary)]',
              )}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden />
              Leitura
            </button>
          </div>

          <input
            ref={inputRef}
            type="text"
            value={title}
            onChange={event => setTitle(event.target.value)}
            placeholder={isReadingPeriod ? 'Nome do livro ou leitura' : 'Adicionar título'}
            className="w-full border-0 border-b-2 border-[var(--accent-blue)] bg-transparent pb-2 t-body-strong text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
          />

          {isReadingPeriod ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="stack-xs">
                <Text variant="label" className="text-[var(--text-tertiary)]">Início</Text>
                <input
                  type="date"
                  value={date}
                  onChange={event => handleStartDateChange(event.target.value)}
                  className="input h-9 w-full px-2"
                />
              </label>
              <label className="stack-xs">
                <Text variant="label" className="text-[var(--text-tertiary)]">Fim</Text>
                <input
                  type="date"
                  value={dateEnd}
                  min={date || undefined}
                  onChange={event => setDateEnd(event.target.value)}
                  className="input h-9 w-full px-2"
                />
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                aria-label="Data"
                value={date}
                onChange={event => handleStartDateChange(event.target.value)}
                className="input h-9 w-full px-2"
              />
              <input
                type="time"
                aria-label="Horário"
                value={time}
                onChange={event => setTime(event.target.value)}
                className="input h-9 w-full px-2"
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-color)] px-4 py-3">
          <button
            type="button"
            onClick={() => onMoreOptions(payload)}
            className={cn(
              't-body-strong text-[var(--accent-blue)] hover:underline',
              'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
            )}
          >
            Mais opções
          </button>
          <AppButton
            variant="primary"
            size="sm"
            disabled={!title.trim() || !date}
            onClick={() => onSave(payload)}
          >
            Salvar
          </AppButton>
        </div>
      </div>
    </>
  );
}
