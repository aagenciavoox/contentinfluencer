import type { ReactNode, RefObject } from 'react';
import { BookOpen, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppButton } from '../../../components/ui/AppButton';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { unidadeProgressoDoItem, type AgendaItem, type BibliotecaItem, type Content, type Serie } from '../../../lib/databaseTypes';
import type { DetailBackState } from '../../../lib/navigation/detailBack';
import type { AppState } from '../../../app/providers/appState';
import { formatarProgressoUnidade } from '../../library/lib/libraryStatus';
import { IdeaQuickCapture } from '../../ideas/components/IdeaQuickCapture';
import { buildContentDetailRoute } from '../../contents/lib/contentDetailRoute';
import { LeiturasLista } from '../../editorial/components/LeiturasLista';
import type { Leitura } from '../../editorial/lib/editorialReadings';
import { TodayDesktopWorkspace } from './TodayDesktopWorkspace';
import { TodayLoadError } from './TodayLoadError';
import type { TodayMetrics } from './TodayMetricsSummary';
import { TodayWork } from './TodayWork';
import type { TodayWorkItem } from '../lib/todayWork';
import type {
  EditorialFocusItem,
  UpcomingPublicationGroup,
  WeeklyPaceSummary,
} from '../lib/todayOperational';
import type { ItemPendenciaDoDia } from '../../planejamento/lib/avisosPendencia';

const EMPTY_WEEKLY_PACE: WeeklyPaceSummary = {
  weekCount: 0,
  postedCount: 0,
  target: null,
  summaryText: 'Nenhuma publicação planejada esta semana',
  days: [],
};

function readingProgress(book: BibliotecaItem): number | null {
  if (!book.totalPaginas || book.paginasLidas == null || book.totalPaginas <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((book.paginasLidas / book.totalPaginas) * 100)));
}

/** Mesmo formato do card do livro (capa + 2 linhas), sem texto de vazio nem botão. */
function CurrentBookSkeleton() {
  return (
    <Surface variant="outlined" padding="md" className="h-full" aria-busy="true">
      <div className="flex gap-4">
        <Skeleton className="h-44 w-32 shrink-0 rounded-[var(--radius-card)]" />
        <div className="min-w-0 flex-1 stack-sm">
          <Text variant="eyebrow">Obra atual</Text>
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
    </Surface>
  );
}

/** Lista de roteiros em carregamento, no lugar de "Nada pronto para gravar agora". */
function ScriptListSkeleton() {
  return (
    <>
      <ul className="stack-sm" aria-busy="true">
        {[0, 1, 2].map(index => (
          <li key={index} className="stack-xs">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-1/3" />
          </li>
        ))}
      </ul>
      <div className="mt-auto">
        <Skeleton className="h-10 w-full rounded-[var(--radius-input)]" />
      </div>
    </>
  );
}

export function TodayHome({
  state,
  book,
  bookLoading = false,
  bookError = false,
  libraryEnabled = true,
  onRetryBook,
  scripts,
  scriptsLoading = false,
  scriptsError = false,
  onRetryScripts,
  ideaSaving = false,
  series,
  suggestionText,
  pendencias = [],
  recordingEnabled,
  isBusy,
  errorMessage,
  detailBack,
  ideaTitle,
  ideaNotes,
  ideaPilarId,
  ideaSeriesId,
  ideaOriginId,
  onIdeaTitle,
  onIdeaNotes,
  onIdeaPilar,
  onIdeaSeries,
  onIdeaOrigin,
  onSaveIdea,
  onOpenBook,
  onOpenLibrary,
  onStartSession,
  onOpenQueue,
  onCreateScript,
  agenda = [],
  agendaLoading = false,
  agendaError = false,
  calendarEnabled = true,
  onRetryAgenda,
  onOpenCalendar,
  density = 'desktop',
  leituras = [],
  workItems,
  metrics,
  publicationsSlot,
  focusItems = [],
  upcomingPublications = [],
  publicationsLoading = false,
  publicationsError = false,
  onRetryPublications = () => {},
  weeklyPace = EMPTY_WEEKLY_PACE,
  ideasAwaitingTriage = 0,
  toneReminder = null,
  showCounts = true,
  quickCaptureInputRef,
}: {
  state: AppState;
  book: BibliotecaItem | null;
  /** Biblioteca ainda carregando: mostra skeleton em vez de "Nenhum livro em leitura". */
  bookLoading?: boolean;
  bookError?: boolean;
  libraryEnabled?: boolean;
  onRetryBook: () => void;
  scripts: Content[];
  /** Roteiros ainda carregando: mostra skeleton em vez de "Nada pronto para gravar agora". */
  scriptsLoading?: boolean;
  scriptsError?: boolean;
  onRetryScripts: () => void;
  ideaSaving?: boolean;
  series: Serie[];
  suggestionText: string;
  pendencias?: ItemPendenciaDoDia[];
  recordingEnabled: boolean;
  isBusy: boolean;
  errorMessage: string | null;
  detailBack: DetailBackState;
  ideaTitle: string;
  ideaNotes: string;
  ideaPilarId: string;
  ideaSeriesId: string;
  ideaOriginId: string;
  onIdeaTitle: (value: string) => void;
  onIdeaNotes: (value: string) => void;
  onIdeaPilar: (value: string) => void;
  onIdeaSeries: (value: string) => void;
  onIdeaOrigin: (value: string) => void;
  onSaveIdea: () => void;
  onOpenBook: () => void;
  onOpenLibrary: () => void;
  onStartSession: () => void;
  onOpenQueue: () => void;
  onCreateScript: () => void;
  agenda?: AgendaItem[];
  /** Agenda ainda carregando: skeleton em vez de "Nada na agenda". */
  agendaLoading?: boolean;
  agendaError?: boolean;
  calendarEnabled?: boolean;
  onRetryAgenda: () => void;
  onOpenCalendar?: () => void;
  density?: 'desktop' | 'mobile';
  leituras?: Leitura[];
  workItems?: TodayWorkItem[];
  metrics?: TodayMetrics;
  publicationsSlot?: ReactNode;
  focusItems?: EditorialFocusItem[];
  upcomingPublications?: UpcomingPublicationGroup[];
  publicationsLoading?: boolean;
  publicationsError?: boolean;
  onRetryPublications?: () => void;
  weeklyPace?: WeeklyPaceSummary;
  ideasAwaitingTriage?: number;
  toneReminder?: string | null;
  showCounts?: boolean;
  quickCaptureInputRef?: RefObject<HTMLInputElement | null>;
}) {
  if (density === 'desktop') {
    return (
      <TodayDesktopWorkspace
        state={state}
        book={book}
        bookLoading={bookLoading}
        bookError={bookError}
        libraryEnabled={libraryEnabled}
        onRetryBook={onRetryBook}
        scripts={scripts}
        scriptsLoading={scriptsLoading}
        scriptsError={scriptsError}
        onRetryScripts={onRetryScripts}
        focusItems={focusItems}
        upcomingPublications={upcomingPublications}
        publicationsLoading={publicationsLoading}
        publicationsError={publicationsError}
        onRetryPublications={onRetryPublications}
        weeklyPace={weeklyPace}
        ideasAwaitingTriage={ideasAwaitingTriage}
        toneReminder={toneReminder}
        showCounts={showCounts}
        ideaSaving={ideaSaving}
        pendencias={pendencias}
        recordingEnabled={recordingEnabled}
        isBusy={isBusy}
        errorMessage={errorMessage}
        detailBack={detailBack}
        ideaTitle={ideaTitle}
        ideaNotes={ideaNotes}
        ideaPilarId={ideaPilarId}
        ideaSeriesId={ideaSeriesId}
        ideaOriginId={ideaOriginId}
        onIdeaTitle={onIdeaTitle}
        onIdeaNotes={onIdeaNotes}
        onIdeaPilar={onIdeaPilar}
        onIdeaSeries={onIdeaSeries}
        onIdeaOrigin={onIdeaOrigin}
        onSaveIdea={onSaveIdea}
        onOpenBook={onOpenBook}
        onOpenLibrary={onOpenLibrary}
        onStartSession={onStartSession}
        onOpenQueue={onOpenQueue}
        onCreateScript={onCreateScript}
        agenda={agenda}
        agendaLoading={agendaLoading}
        agendaError={agendaError}
        calendarEnabled={calendarEnabled}
        onRetryAgenda={onRetryAgenda}
        onOpenCalendar={onOpenCalendar}
        leituras={leituras}
        quickCaptureInputRef={quickCaptureInputRef}
      />
    );
  }

  const progress = book ? readingProgress(book) : null;
  const nextAgendaItem = calendarEnabled && agenda.length > 0 ? agenda[0] : null;
  const extraAgendaCount = Math.max(0, agenda.length - 1);

  return (
    <div className="stack-md">
      {/* 1. Hero de próximo compromisso (prioridade imediata do dia) */}
      {calendarEnabled && agendaError ? (
        <Surface variant="outlined" padding="md"><TodayLoadError label="a agenda" onRetry={onRetryAgenda} /></Surface>
      ) : nextAgendaItem ? (
        <section
          aria-label="Próximo compromisso"
          className="rounded-[var(--radius-card-mobile)] bg-[var(--text-primary)] p-4 text-[var(--bg-primary)] stack-sm"
        >
          <div className="flex items-center justify-between gap-2 opacity-80">
            <span className="t-label uppercase tracking-wider text-inherit">Próximo compromisso</span>
            <span className="t-meta text-inherit">
              {agenda.length === 1 ? '1 evento hoje' : `${agenda.length} eventos hoje`}
            </span>
          </div>
          <Text variant="pageTitle" as="p" className="text-inherit line-clamp-2">
            {[nextAgendaItem.time, nextAgendaItem.title.trim() || 'Compromisso'].filter(Boolean).join(' · ')}
          </Text>
          <div className="flex items-center justify-between gap-3 pt-1">
            {onOpenCalendar ? (
              <button
                type="button"
                onClick={onOpenCalendar}
                className="inline-flex min-h-11 items-center gap-1 rounded-[var(--radius-button)] bg-[var(--bg-elevated)] px-3.5 py-2 t-label text-[var(--text-primary)] transition-transform active:scale-95 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              >
                Ver agenda ›
              </button>
            ) : null}
            {extraAgendaCount > 0 ? (
              <span className="t-meta opacity-80 text-inherit">
                Mais {extraAgendaCount} {extraAgendaCount === 1 ? 'evento' : 'eventos'}
              </span>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* 2. Captura rápida de 1 linha */}
      <section className="stack-xs" aria-labelledby="today-quick-idea">
        <fieldset disabled={ideaSaving} className="min-w-0" aria-busy={ideaSaving}>
          <IdeaQuickCapture
            title={ideaTitle}
            notes={ideaNotes}
            selectedPilarId={ideaPilarId}
            selectedSeries={ideaSeriesId}
            selectedBibliotecaId={ideaOriginId}
            state={state}
            onTitleChange={onIdeaTitle}
            onNotesChange={onIdeaNotes}
            onSelectedPilarIdChange={onIdeaPilar}
            onSelectedSeriesChange={onIdeaSeries}
            onSelectedBibliotecaIdChange={onIdeaOrigin}
            onSave={onSaveIdea}
            variant="single-line"
            autoFocus={false}
          />
        </fieldset>
        {ideaSaving ? <Text variant="meta" role="status">Salvando ideia…</Text> : null}
      </section>

      {pendencias.length > 0 ? (
        <Surface variant="outlined" padding="md" className="stack-sm">
          <Text variant="eyebrow">O que falta para postar</Text>
          <ul className="stack-sm">
            {pendencias.map(item => (
              <li key={item.contentId + ':' + item.date}>
                <Link
                  to={buildContentDetailRoute(item.contentId)}
                  state={detailBack}
                  className="block rounded-[var(--radius-sm)] px-1 py-1 hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                >
                  <Text variant="bodyStrong" className="line-clamp-1">{item.titulo}</Text>
                  <Text variant="meta">{item.pendencias.join(' · ')}</Text>
                </Link>
              </li>
            ))}
          </ul>
        </Surface>
      ) : null}

      {/* 3. Continuar trabalho */}
      {workItems && workItems.length > 0 ? (
        <section className="stack-xs">
          <div className="flex items-center justify-between gap-2">
            <Text variant="sectionTitle" as="h2">Continuar trabalho</Text>
            <Link
              to="/criacao"
              className="inline-flex min-h-11 items-center t-label text-[var(--brand-accent-text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              Ver criação ›
            </Link>
          </div>
          <TodayWork items={workItems} detailBack={detailBack} />
        </section>
      ) : null}

      {/* 4. Obra atual (card compacto) */}
      {libraryEnabled ? (
        <section className="stack-xs">
          <div className="flex items-center justify-between gap-2">
            <Text variant="sectionTitle" as="h2">
              {book
                ? book.tipo === 'filme' || book.tipo === 'série' || book.tipo === 'anime'
                  ? 'Assistindo agora'
                  : book.tipo === 'outro'
                    ? 'Em andamento'
                    : 'Em leitura'
                : 'Em andamento'}
            </Text>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="inline-flex min-h-11 items-center t-label text-[var(--brand-accent-text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              Acervo ›
            </button>
          </div>
          {bookError ? (
            <Surface variant="outlined" padding="md"><TodayLoadError label="a obra atual" onRetry={onRetryBook} /></Surface>
          ) : book ? (() => {
            const unit = unidadeProgressoDoItem(book);
            return (
            <Surface variant="outlined" padding="sm" className="flex items-center gap-3">
              <button
                type="button"
                onClick={onOpenBook}
                aria-label={`Abrir ${book.titulo}`}
                className="h-24 w-16 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              >
                {book.capaUrl ? (
                  <img src={book.capaUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-[var(--text-tertiary)]">
                    <BookOpen className="h-6 w-6" aria-hidden />
                  </div>
                )}
              </button>
              <div className="min-w-0 flex-1 stack-xs">
                <Text variant="itemTitle" truncate>{book.titulo}</Text>
                <Text variant="meta" truncate>
                  {book.totalPaginas && book.totalPaginas > 0
                    ? `${formatarProgressoUnidade(book.paginasLidas ?? 0, book.totalPaginas, unit)}${unit !== 'percentual' ? ` · ${progress ?? 0}%` : ''}`
                    : book.autorDiretor || book.status}
                </Text>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
                  <div
                    className="h-full rounded-full bg-[var(--brand-accent)] transition-all"
                    style={{ width: `${progress ?? 0}%` }}
                    aria-label={`Progresso: ${progress ?? 0}%`}
                  />
                </div>
                <button
                  type="button"
                  onClick={onOpenBook}
                  className="inline-flex min-h-11 items-center t-label text-[var(--brand-accent-text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                >
                  Atualizar progresso ›
                </button>
              </div>
            </Surface>
            );
          })() : bookLoading ? (
            <CurrentBookSkeleton />
          ) : (
            <Surface variant="outlined" padding="md" className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Text variant="bodyStrong">Nenhuma obra em andamento</Text>
                <Text variant="meta">Marque uma obra em andamento na biblioteca para acompanhar aqui.</Text>
              </div>
              <AppButton variant="secondary" size="sm" onClick={onOpenLibrary}>
                Biblioteca
              </AppButton>
            </Surface>
          )}
        </section>
      ) : null}

      {/* 5. Resumo do dia (faixa compacta de 3 indicadores) */}
      {metrics ? (
        <section className="stack-xs">
          <div className="flex items-center justify-between gap-2">
            <Text variant="sectionTitle" as="h2">Resumo do dia</Text>
            <Link
              to="/planejamento"
              className="inline-flex min-h-11 items-center t-label text-[var(--brand-accent-text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              Planejar ›
            </Link>
          </div>
          <div className="grid grid-cols-3 divide-x divide-[var(--border-color)] overflow-hidden rounded-[var(--radius-card-mobile)] border border-[var(--border-color)] bg-[var(--bg-elevated)]">
            <Link
              to="/gravacao?tab=queue"
              className="flex flex-col gap-0.5 px-3 py-2.5 active:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <Text variant="sectionTitle" as="span" className="tabular-nums">{metrics.readyScriptsCount}</Text>
              <Text variant="meta" as="span" truncate>Para gravar</Text>
            </Link>
            <Link
              to="/calendario"
              className="flex flex-col gap-0.5 px-3 py-2.5 active:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <Text variant="sectionTitle" as="span" className="tabular-nums">{metrics.publicationsCount}</Text>
              <Text variant="meta" as="span" truncate>Publicações</Text>
            </Link>
            <Link
              to="/projetos"
              className="flex flex-col gap-0.5 px-3 py-2.5 active:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <Text variant="sectionTitle" as="span" className="tabular-nums">{metrics.urgentDeadlinesCount}</Text>
              <Text variant="meta" as="span" truncate>Prazos</Text>
            </Link>
          </div>
        </section>
      ) : null}

      {/* 6. Publicações de hoje */}
      {publicationsSlot}

      {/* 7. Para gravar (quando há roteiros prontos ou sessão) */}
      {recordingEnabled && (scripts.length > 0 || scriptsError || errorMessage) ? (
        <Surface variant="outlined" padding="md" className="stack-md">
          <div className="stack-xs">
            <Text variant="eyebrow">Para gravar</Text>
            {isBusy ? <Text variant="meta" role="status">Preparando sessão…</Text> : null}
          </div>
          {errorMessage ? (
            <div className="stack-sm" role="alert">
              <Text variant="secondary">{errorMessage}</Text>
              <AppButton variant="secondary" disabled={isBusy} onClick={onStartSession}>Tentar preparar sessão novamente</AppButton>
            </div>
          ) : null}
          {scriptsError ? (
            <TodayLoadError label="os roteiros" onRetry={onRetryScripts} />
          ) : scriptsLoading || isBusy ? (
            <ScriptListSkeleton />
          ) : (
            <>
              <ul className="stack-sm">
                {scripts.map(script => {
                  const serieName = series.find(serie => serie.id === script.seriesId)?.name;
                  return (
                    <li
                      key={script.id}
                      className="group flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--surface-subtle)] p-2.5 transition-colors hover:bg-[var(--bg-hover)]"
                    >
                      <Link
                        to={buildContentDetailRoute(script.id)}
                        state={detailBack}
                        className="min-w-0 flex-1 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                      >
                        <Text variant="bodyStrong" className="line-clamp-1">
                          {script.title?.trim() || 'Sem título'}
                        </Text>
                        {serieName ? <Text variant="meta">{serieName}</Text> : null}
                      </Link>
                      <Link
                        to={buildContentDetailRoute(script.id, 'gravacao')}
                        state={detailBack}
                        aria-label={`Gravar ${script.title?.trim() || 'roteiro'}`}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--brand-accent-text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                      >
                        <Video className="h-4 w-4" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <div className="flex gap-2">
                <AppButton variant="secondary" fullWidth onClick={onOpenQueue}>
                  Ver fila
                </AppButton>
                <AppButton variant="primary" fullWidth disabled={isBusy} leftIcon={<Video className="h-4 w-4" />} onClick={onStartSession}>
                  Gravar agora
                </AppButton>
              </div>
            </>
          )}
        </Surface>
      ) : null}

      {/* 8. Leituras do dia */}
      <LeiturasLista leituras={leituras} />
    </div>
  );
}
