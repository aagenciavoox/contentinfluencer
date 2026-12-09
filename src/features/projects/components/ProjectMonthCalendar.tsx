import {useMemo, useState} from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import {ptBR} from 'date-fns/locale';
import {ChevronLeft, ChevronRight, Plus} from 'lucide-react';
import {CalendarEventPill, CalendarMonthGrid, CalendarPeriodNav} from '../../../components/calendar';
import {editorialPillStyle} from '../../../components/calendar/calendarPillStyles';
import {AppButton} from '../../../components/ui/AppButton';
import {Surface} from '../../../components/ui/Surface';
import {Text} from '../../../components/ui/Text';
import {useIsMobile} from '../../../hooks/useIsMobile';
import {INICIO_DA_SEMANA} from '../../../lib/semana';
import {cn, tintedTextColor} from '../../../lib/utils';
import type {AgendaItem, ProjetoLivro} from '../../../lib/databaseTypes';
import {
  eventoCobreDia,
  isPeriodoLeitura,
  nomeDoLivro,
  papelNoIntervalo,
  rotuloPeriodoLeitura,
} from '../lib/agendaEventos';
import {AgendaTipoIcon} from './AgendaTipoIcon';

export function ProjectMonthCalendar({
  eventos,
  livros,
  cor,
  onCreate,
  onOpen,
}: {
  eventos: AgendaItem[];
  livros: ProjetoLivro[];
  cor: string | null;
  onCreate: (date: string) => void;
  onOpen: (item: AgendaItem) => void;
}) {
  const isMobile = useIsMobile();
  const [anchor, setAnchor] = useState(() => new Date());
  const [selected, setSelected] = useState(() => new Date());
  const selectedKey = format(selected, 'yyyy-MM-dd');
  const doDia = eventos
    .filter(item => eventoCobreDia(item, selectedKey))
    .sort((left, right) => `${left.time || '99'}${left.title}`.localeCompare(`${right.time || '99'}${right.title}`));

  const rotulo = (item: AgendaItem) => {
    const livro = nomeDoLivro(item, livros);
    if (isPeriodoLeitura(item.tipo) && livro && item.dateEnd) {
      return rotuloPeriodoLeitura(livro, item.date, item.dateEnd);
    }
    return item.title;
  };

  const mobileDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(anchor), {weekStartsOn: INICIO_DA_SEMANA});
    const end = endOfWeek(endOfMonth(anchor), {weekStartsOn: INICIO_DA_SEMANA});
    return eachDayOfInterval({start, end});
  }, [anchor]);

  if (isMobile) {
    const dotColor = cor || 'var(--brand-accent)';
    const weekdays = INICIO_DA_SEMANA === 1
      ? ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
      : ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    return (
      <div className="stack-md">
        <Surface variant="outlined" padding="sm" className="stack-sm">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setAnchor(current => subMonths(current, 1))}
              aria-label="Mês anterior"
              className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-input)] text-[var(--text-secondary)] active:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
            <Text variant="itemTitle" as="span" className="capitalize">
              {format(anchor, "MMMM 'de' yyyy", {locale: ptBR})}
            </Text>
            <button
              type="button"
              onClick={() => setAnchor(current => addMonths(current, 1))}
              aria-label="Mês seguinte"
              className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-input)] text-[var(--text-secondary)] active:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center">
            {weekdays.map(day => (
              <Text key={day} variant="label" as="span" className="py-1 text-[var(--text-tertiary)]">
                {day}
              </Text>
            ))}
            {mobileDays.map(day => {
              const key = format(day, 'yyyy-MM-dd');
              const inMonth = isSameMonth(day, anchor);
              const isSelected = isSameDay(day, selected);
              const itens = inMonth ? eventos.filter(item => eventoCobreDia(item, key)) : [];
              return (
                <button
                  key={key}
                  type="button"
                  disabled={!inMonth}
                  aria-label={format(day, "d 'de' MMMM", {locale: ptBR})}
                  aria-pressed={isSelected}
                  onClick={() => setSelected(day)}
                  className={cn(
                    'flex min-h-11 flex-col items-center justify-center gap-1 rounded-[var(--radius-input)] t-body-strong tabular-nums transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                    !inMonth && 'text-[var(--text-tertiary)] opacity-45',
                    inMonth && !isSelected && 'text-[var(--text-primary)] active:bg-[var(--bg-hover)]',
                    isSelected && 'bg-[var(--brand-accent-strong)] text-[var(--brand-on-accent)]',
                  )}
                >
                  <span>{format(day, 'd')}</span>
                  <span className="flex h-1.5 items-center gap-0.5" aria-hidden>
                    {itens.slice(0, 3).map(item => (
                      <span
                        key={item.id}
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: isSelected ? 'var(--brand-on-accent)' : dotColor,
                        }}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 px-1 pt-1">
            <span className="inline-flex items-center gap-1.5 t-meta text-[var(--text-secondary)]">
              <span className="h-2 w-2 rounded-full" style={{backgroundColor: dotColor}} aria-hidden />
              Compromissos do projeto
            </span>
          </div>
        </Surface>

        <div className="stack-sm">
          <div className="flex items-center justify-between gap-2">
            <Text variant="itemTitle" as="h3" className="capitalize">
              {format(parseISO(selectedKey), "d 'de' MMMM", {locale: ptBR})}
            </Text>
            <button
              type="button"
              onClick={() => onCreate(selectedKey)}
              className="inline-flex min-h-11 items-center gap-1 t-label text-[var(--brand-accent-text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <Plus className="h-4 w-4" aria-hidden />
              Evento
            </button>
          </div>

          {doDia.length === 0 ? (
            <Text variant="meta" className="py-2 text-center">
              Nenhum evento neste dia.
            </Text>
          ) : (
            <div className="stack-sm">
              {doDia.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpen(item)}
                  className="flex w-full items-start gap-3 rounded-[var(--radius-card-mobile)] border border-[var(--border-color)] border-l-4 bg-[var(--bg-elevated)] px-3 py-2.5 text-left active:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                  style={{borderLeftColor: dotColor}}
                >
                  <span className="mt-0.5 shrink-0" style={{color: cor ? tintedTextColor(cor) : 'var(--text-secondary)'}}>
                    <AgendaTipoIcon tipo={item.tipo} className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <Text variant="bodyStrong" as="span" className="block">{rotulo(item)}</Text>
                    <Text variant="meta" as="span" className="mt-0.5 block">
                      {item.tipo}{item.time ? ` · ${item.time}` : ''}
                    </Text>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <AppButton
          variant="primary"
          fullWidth
          onClick={() => onCreate(selectedKey)}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Novo evento
        </AppButton>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CalendarPeriodNav
          anchorDate={anchor}
          onAnchorDateChange={setAnchor}
          viewMode="mes"
          onViewModeChange={() => undefined}
          views={[]}
        />
        <AppButton
          variant="primary"
          onClick={() => onCreate(selectedKey)}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Novo evento
        </AppButton>
      </div>

      <CalendarMonthGrid
        anchorDate={anchor}
        selectedDate={selected}
        onSelectDate={setSelected}
        minCellHeight={isMobile ? 76 : 112}
        onDayClick={dayProps => {
          const itens = eventos.filter(item => eventoCobreDia(item, dayProps.dateKey));
          if (itens.length === 0) onCreate(dayProps.dateKey);
        }}
        renderDayContent={dayProps => {
          const itens = eventos.filter(item => eventoCobreDia(item, dayProps.dateKey));
          const visiveis = itens.slice(0, isMobile ? 2 : 3);
          const resto = itens.length - visiveis.length;
          return (
            <>
              {visiveis.map(item => {
                const papel = papelNoIntervalo(dayProps.dateKey, item.date, item.dateEnd || item.date);
                return (
                  <CalendarEventPill
                    key={item.id}
                    label={isPeriodoLeitura(item.tipo) ? (nomeDoLivro(item, livros) ? `Leitura de ${nomeDoLivro(item, livros)}` : item.title) : item.title}
                    time={papel === 'start' || papel === 'single' ? item.time : null}
                    icon={<AgendaTipoIcon tipo={item.tipo} />}
                    style={editorialPillStyle(cor)}
                    className={
                      papel === 'start' ? 'rounded-r-none' : papel === 'end' ? 'rounded-l-none' : papel === 'middle' ? 'rounded-none' : undefined
                    }
                    onClick={event => {
                      event.stopPropagation();
                      onOpen(item);
                    }}
                  />
                );
              })}
              {resto > 0 ? (
                <Text variant="meta">+{resto}</Text>
              ) : null}
            </>
          );
        }}
      />

      <Surface variant="info" padding="md" className="stack-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Text variant="label">
            {format(parseISO(selectedKey), "EEEE, d 'de' MMMM", {locale: ptBR})}
          </Text>
          <AppButton
            variant="secondary"
            size="sm"
            onClick={() => onCreate(selectedKey)}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Novo evento neste dia
          </AppButton>
        </div>
        {doDia.length === 0 ? (
          <Text variant="secondary">Nenhum evento neste dia.</Text>
        ) : (
          <div className="stack-sm">
            {doDia.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpen(item)}
                className="flex w-full items-start gap-3 rounded-[var(--radius-input)] px-2 py-2 text-left hover:bg-[var(--bg-hover)]"
              >
                <span className="mt-0.5" style={{color: cor ? tintedTextColor(cor) : 'var(--text-secondary)'}}>
                  <AgendaTipoIcon tipo={item.tipo} className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <Text variant="itemTitle" as="span" className="block">{rotulo(item)}</Text>
                  <Text variant="meta" className="mt-0.5 block">
                    {item.tipo}{item.time ? ` · ${item.time}` : ''}
                  </Text>
                </span>
              </button>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}
