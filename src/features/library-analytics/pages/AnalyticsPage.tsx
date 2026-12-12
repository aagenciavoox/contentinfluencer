import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CalendarDays, NotebookPen, Plus, SlidersHorizontal, X } from 'lucide-react';
import { useAppContext } from '../../../context/AppContext';
import { useDomainsReady } from '../../../hooks/useDomainsReady';
import { PAGE_SECTION } from '../../../layouts/navigation/navConfig';
import { DesktopPageHeader } from '../../../layouts/page/DesktopPageHeader';
import { PageLayout } from '../../../layouts/page/PageLayout';
import { AppButton } from '../../../components/ui/AppButton';
import { PageToolbar } from '../../../components/ui/PageToolbar';
import { SegmentTabs } from '../../../components/ui/SegmentTabs';
import { SelectField } from '../../../components/ui/SelectField';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { BottomSheet } from '../../../components/overlays/BottomSheet';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayFooter } from '../../../components/overlays/OverlayFooter';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import { LibrarySectionTabs } from '../../library/components/LibrarySectionTabs';
import {
  LIBRARY_FORMATS,
  availableFormatFilters,
  buildLibraryPeriodAnalysis,
  currentPeriodLabel,
  findPeriod,
  libraryPeriodOptions,
  periodRangeText,
  type LibraryAnalysisFilters,
  type LibraryFormatFilter,
} from '../lib/libraryPeriodAnalysis';
import { buildIdeaFromAnnotation } from '../../library/lib/transformAnnotationToIdea';
import {
  buildLibraryContentMaterial,
  buildLibraryRepertoire,
  type ContentMaterialCandidate,
} from '../lib/libraryContentAndRepertoire';
import { LibraryContentMaterialCard } from '../components/LibraryContentMaterialCard';
import { LibraryRepertoireCard } from '../components/LibraryRepertoireCard';
import {
  buildLibraryTimelineAnalysis,
  buildLibraryWorldAnalysis,
} from '../lib/libraryWorldAndTimeline';
import { LibraryTimelineCard } from '../components/LibraryTimelineCard';
import { LibraryWorldMapCard } from '../components/LibraryWorldMapCard';
import {
  FormatIcon,
  IconTile,
  LibraryActiveCard,
  LibraryAuthorshipCard,
  LibraryConsumptionTable,
  LibraryFormatChips,
  LibraryGenresCard,
  LibraryKpis,
  LibraryRatingsCard,
  buildLibraryFilterLink,
} from '../components/LibraryAnalysisSections';

const VALID_FORMATS = new Set<string>(['todos', ...LIBRARY_FORMATS.map(entry => entry.id)]);

function parseFormatParam(value: string | null): LibraryFormatFilter {
  return value && VALID_FORMATS.has(value) ? (value as LibraryFormatFilter) : 'todos';
}

function parseRatingFilter(value: string | null): NonNullable<LibraryAnalysisFilters['avaliacao']> {
  if (value === 'avaliadas' || value === 'sem_avaliacao') return value;
  return 'todas';
}

export function AnalyticsPage() {
  const { state, dispatch, ensureDataDomains } = useAppContext();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const libraryReady = useDomainsReady(['library']);
  const loading = !libraryReady;

  useEffect(() => {
    void ensureDataDomains(['library-generos']).catch(() => undefined);
  }, [ensureDataDomains]);

  const periodOptions = useMemo(() => libraryPeriodOptions(state.bibliotecaItems), [state.bibliotecaItems]);
  const defaultPeriodId = 'ano:' + new Date().getFullYear();

  const periodId = searchParams.get('periodo') || defaultPeriodId;
  const format = parseFormatParam(searchParams.get('formato'));
  const viewTab = searchParams.get('visao') === 'trajetoria' ? 'trajetoria' : 'resumo';
  const generoFilter = searchParams.get('genero') || '';
  const avaliacaoFilter = parseRatingFilter(searchParams.get('avaliacao'));
  const generoAutorFilter = searchParams.get('generoAutor') || '';
  const plataformaFilter = searchParams.get('plataforma') || '';

  const period = findPeriod(periodOptions, periodId);

  const paramsRef = useRef(searchParams);
  paramsRef.current = searchParams;

  const updateParams = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(paramsRef.current);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    paramsRef.current = next;
    setSearchParams(next, { replace: true });
  }, [setSearchParams]);

  const setPeriodId = (nextId: string) => updateParams({ periodo: nextId === defaultPeriodId ? null : nextId });
  const setViewTab = (nextTab: 'resumo' | 'trajetoria') => updateParams({ visao: nextTab === 'resumo' ? null : nextTab });

  const setFormat = (nextFormat: LibraryFormatFilter) => {
    const isBookish = nextFormat === 'livro' || nextFormat === 'manga' || nextFormat === 'quadrinho';
    const isAudiovisual = nextFormat === 'filme' || nextFormat === 'série' || nextFormat === 'anime';
    updateParams({
      formato: nextFormat === 'todos' ? null : nextFormat,
      generoAutor: isBookish ? (generoAutorFilter || null) : null,
      plataforma: isAudiovisual ? (plataformaFilter || null) : null,
    });
  };

  const setGeneroFilter = (value: string) => updateParams({ genero: value || null });
  const setAvaliacaoFilter = (value: string) => updateParams({ avaliacao: value === 'todas' ? null : value });
  const setGeneroAutorFilter = (value: string) => updateParams({ generoAutor: value || null });
  const setPlataformaFilter = (value: string) => updateParams({ plataforma: value || null });

  const clearSecondaryFilters = () => updateParams({
    genero: null,
    avaliacao: null,
    generoAutor: null,
    plataforma: null,
  });

  const filterCatalog = useMemo(
    () => availableFormatFilters(state.bibliotecaItems, format, state.bibliotecaGeneros),
    [state.bibliotecaItems, format, state.bibliotecaGeneros],
  );

  const activeFilters: LibraryAnalysisFilters = useMemo(() => ({
    genero: generoFilter || null,
    avaliacao: avaliacaoFilter,
    generoAutor: filterCatalog.showAuthorGender && generoAutorFilter ? generoAutorFilter : null,
    plataforma: filterCatalog.showPlatform && plataformaFilter ? plataformaFilter : null,
  }), [avaliacaoFilter, filterCatalog.showAuthorGender, filterCatalog.showPlatform, generoAutorFilter, generoFilter, plataformaFilter]);

  const activeSecondaryFilterCount =
    (activeFilters.genero ? 1 : 0)
    + (activeFilters.avaliacao && activeFilters.avaliacao !== 'todas' ? 1 : 0)
    + (activeFilters.generoAutor ? 1 : 0)
    + (activeFilters.plataforma ? 1 : 0);

  const analysis = useMemo(
    () => buildLibraryPeriodAnalysis(state.bibliotecaItems, period, format, state.bibliotecaGeneros, activeFilters),
    [state.bibliotecaItems, state.bibliotecaGeneros, period, format, activeFilters],
  );

  const worldAnalysis = useMemo(
    () => buildLibraryWorldAnalysis(state.bibliotecaItems, period, format, state.bibliotecaGeneros, activeFilters),
    [state.bibliotecaItems, state.bibliotecaGeneros, period, format, activeFilters],
  );

  const timelineAnalysis = useMemo(
    () => buildLibraryTimelineAnalysis(state.bibliotecaItems, period, format, state.bibliotecaGeneros, activeFilters),
    [state.bibliotecaItems, state.bibliotecaGeneros, period, format, activeFilters],
  );

  const contentMaterial = useMemo(
    () => buildLibraryContentMaterial(state.bibliotecaItems, period, format, state.bibliotecaGeneros, activeFilters),
    [state.bibliotecaItems, state.bibliotecaGeneros, period, format, activeFilters],
  );

  const repertoire = useMemo(
    () => buildLibraryRepertoire(state.bibliotecaItems, format, state.bibliotecaGeneros, activeFilters),
    [state.bibliotecaItems, state.bibliotecaGeneros, format, activeFilters],
  );

  const handleTransformIdeaFromPanorama = useCallback((candidate: ContentMaterialCandidate) => {
    if (!candidate.annotation) return;
    const result = buildIdeaFromAnnotation({
      itemId: candidate.itemId,
      anotacao: candidate.annotation,
      pilares: state.pilares,
    });
    if (!result) return;
    dispatch({ type: 'ADD_CONTENT', payload: result.idea });
    dispatch({ type: 'DISTILL_ANNOTATION', payload: result.distillPayload });
  }, [dispatch, state.pilares]);

  const selectOptions = periodOptions.map(option => ({
    value: option.id,
    label: option.current
      ? currentPeriodLabel(option)
      : option.grouping === 'ano' ? `Ano de ${option.label}` : option.label,
  }));

  const formatEntry = format === 'todos' ? null : LIBRARY_FORMATS.find(entry => entry.id === format) ?? null;
  const formatLabel = formatEntry?.label ?? '';
  const rangeText = periodRangeText(period);

  const hasProgressiveFilters =
    filterCatalog.genres.length > 0
    || analysis.inCollection > 0
    || (filterCatalog.showAuthorGender && filterCatalog.authorGenders.length > 0)
    || (filterCatalog.showPlatform && filterCatalog.platforms.length > 0);

  const periodSelect = (
    <SelectField
      value={period.id}
      onChange={setPeriodId}
      options={selectOptions}
      ariaLabel="Período"
      leadingIcon={<CalendarDays className="h-4 w-4" aria-hidden />}
    />
  );

  const genreSelect = filterCatalog.genres.length > 0 ? (
    <SelectField
      value={generoFilter}
      onChange={setGeneroFilter}
      ariaLabel="Filtrar por gênero"
      options={[
        { value: '', label: 'Todos os gêneros' },
        ...filterCatalog.genres.map(entry => ({ value: entry.label, label: entry.label })),
      ]}
    />
  ) : null;

  const ratingSelect = (
    <SelectField
      value={avaliacaoFilter}
      onChange={setAvaliacaoFilter}
      ariaLabel="Filtrar por avaliação"
      options={[
        { value: 'todas', label: 'Todas as avaliações' },
        { value: 'avaliadas', label: 'Apenas avaliadas' },
        { value: 'sem_avaliacao', label: 'Sem avaliação' },
      ]}
    />
  );

  const authorGenderSelect = filterCatalog.showAuthorGender && filterCatalog.authorGenders.length > 0 ? (
    <SelectField
      value={generoAutorFilter}
      onChange={setGeneroAutorFilter}
      ariaLabel="Filtrar por gênero da autoria"
      options={[
        { value: '', label: 'Toda autoria' },
        ...filterCatalog.authorGenders.map(value => ({ value, label: value })),
      ]}
    />
  ) : null;

  const platformSelect = filterCatalog.showPlatform && filterCatalog.platforms.length > 0 ? (
    <SelectField
      value={plataformaFilter}
      onChange={setPlataformaFilter}
      ariaLabel="Filtrar por plataforma"
      options={[
        { value: '', label: 'Todas as plataformas' },
        ...filterCatalog.platforms.map(value => ({ value, label: value })),
      ]}
    />
  ) : null;

  const desktopFilters = hasProgressiveFilters ? (
    <div className="flex flex-wrap items-center gap-2">
      {genreSelect}
      {ratingSelect}
      {authorGenderSelect}
      {platformSelect}
      {activeSecondaryFilterCount > 0 ? (
        <AppButton variant="ghost" size="sm" leftIcon={<X className="h-3.5 w-3.5" />} onClick={clearSecondaryFilters}>
          Limpar
        </AppButton>
      ) : null}
    </div>
  ) : undefined;

  const newItem = () => navigate('/biblioteca?compose=novo');

  const noItemsInSlice = !loading && analysis.inCollection === 0;
  const noActivityInPeriod =
    !loading
    && analysis.inCollection > 0
    && analysis.completed === 0
    && analysis.notes === 0
    && analysis.consumptionByUnit.length === 0;

  return (
    <PageLayout
      contentWidth="wide"
      header={(
        <DesktopPageHeader
          section={PAGE_SECTION.biblioteca}
          title="Panorama"
          backLabel="Biblioteca"
          backTo="/biblioteca"
          rowAlign="center"
          actions={(
            <div className="flex items-center gap-2">
              <AppButton variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={newItem}>
                Nova obra
              </AppButton>
              <AppButton
                variant="secondary"
                leftIcon={<NotebookPen className="h-4 w-4" />}
                onClick={() => navigate('/biblioteca/anotacoes')}
              >
                Buscar anotações
              </AppButton>
            </div>
          )}
        />
      )}
      navigation={<LibrarySectionTabs />}
      toolbar={(
        <PageToolbar
          leading={periodSelect}
          chips={<LibraryFormatChips value={format} onChange={setFormat} />}
          filters={desktopFilters}
        />
      )}
      mobileHeader={(
        <div className="stack-sm">
          <LibrarySectionTabs />
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">{periodSelect}</div>
            {hasProgressiveFilters ? (
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(true)}
                aria-label="Abrir filtros do panorama"
                className="relative inline-flex h-[var(--control-height-mobile)] w-[var(--control-height-mobile)] shrink-0 items-center justify-center rounded-[var(--radius-input)] border border-[var(--border-input)] bg-[var(--bg-elevated)] text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden />
                {activeSecondaryFilterCount > 0 ? (
                  <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--brand-accent)] px-1 t-label text-[var(--brand-on-accent)]">
                    {activeSecondaryFilterCount}
                  </span>
                ) : null}
              </button>
            ) : null}
          </div>
          <LibraryFormatChips value={format} onChange={setFormat} layout="scroll" />
          {activeSecondaryFilterCount > 0 ? (
            <div className="mobile-h-scroll scrollbar-none flex items-center gap-2">
              {activeFilters.genero ? (
                <button
                  type="button"
                  onClick={() => setGeneroFilter('')}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-subtle)] px-3 t-meta text-[var(--text-primary)]"
                >
                  {activeFilters.genero}
                  <X className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden />
                </button>
              ) : null}
              {activeFilters.avaliacao && activeFilters.avaliacao !== 'todas' ? (
                <button
                  type="button"
                  onClick={() => setAvaliacaoFilter('todas')}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-subtle)] px-3 t-meta text-[var(--text-primary)]"
                >
                  {activeFilters.avaliacao === 'avaliadas' ? 'Avaliadas' : 'Sem avaliação'}
                  <X className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden />
                </button>
              ) : null}
              {activeFilters.generoAutor ? (
                <button
                  type="button"
                  onClick={() => setGeneroAutorFilter('')}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-subtle)] px-3 t-meta text-[var(--text-primary)]"
                >
                  {activeFilters.generoAutor}
                  <X className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden />
                </button>
              ) : null}
              {activeFilters.plataforma ? (
                <button
                  type="button"
                  onClick={() => setPlataformaFilter('')}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-subtle)] px-3 t-meta text-[var(--text-primary)]"
                >
                  {activeFilters.plataforma}
                  <X className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    >
      {noItemsInSlice ? (
        <Surface variant="outlined" padding="lg" className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <IconTile tipo={format !== 'todos' ? format : undefined}>
              <FormatIcon tipo={format} />
            </IconTile>
            <div className="min-w-0">
              <Text variant="sectionTitle" as="h2">
                {activeSecondaryFilterCount > 0
                  ? 'Nenhuma obra corresponde a estes filtros'
                  : formatEntry
                    ? `Nenhuma obra em ${formatEntry.label} ainda`
                    : 'Sua biblioteca ainda está vazia'}
              </Text>
              <Text variant="meta" className="mt-1 block">
                {activeSecondaryFilterCount > 0
                  ? 'Limpe os filtros secundários para voltar a ver o recorte completo.'
                  : formatEntry
                    ? `Quando você cadastrar ${formatEntry.label.toLowerCase()}, os indicadores e gráficos deste recorte aparecem aqui.`
                    : 'Cadastre livros, filmes, séries ou outras obras para acompanhar atividade e repertório.'}
              </Text>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeSecondaryFilterCount > 0 ? (
              <AppButton variant="secondary" onClick={clearSecondaryFilters}>
                Limpar filtros
              </AppButton>
            ) : (
              <AppButton variant="secondary" leftIcon={<Plus className="h-4 w-4" />} onClick={newItem}>
                Adicionar obra
              </AppButton>
            )}
          </div>
        </Surface>
      ) : (
        <div className="stack-lg">
          <div className="mobile-h-scroll scrollbar-none w-full md:w-fit">
            <SegmentTabs<'resumo' | 'trajetoria'>
              ariaLabel="Visualização do panorama"
              value={viewTab}
              onChange={setViewTab}
              className="w-full md:w-fit [&_.segment-tabs-item]:flex-1 md:[&_.segment-tabs-item]:flex-none"
              options={[
                { id: 'resumo', label: 'Visão geral' },
                { id: 'trajetoria', label: 'Trajetória' },
              ]}
            />
          </div>

          {viewTab === 'trajetoria' ? (
            <LibraryTimelineCard
              timeline={timelineAnalysis}
              format={format}
              periodLabel={period.label}
              loading={loading}
            />
          ) : (
            <>
              <LibraryKpis
                analysis={analysis}
                format={format}
                formatLabel={formatLabel}
                rangeText={rangeText}
                loading={loading}
              />

              {noActivityInPeriod ? (
                <Surface variant="info" padding="md" className="flex flex-wrap items-center justify-between gap-3">
                  <Text variant="meta">Sem atividade registrada neste período ({rangeText}).</Text>
                  {analysis.completedUndated > 0 ? (
                    <Link
                      to={buildLibraryFilterLink({ tipo: format, status: 'concluidos', semData: true })}
                      className="inline-flex items-center gap-1.5 t-body-strong text-[var(--brand-accent-text)] hover:opacity-80 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                    >
                      Revisar {analysis.completedUndated.toLocaleString('pt-BR')} sem data
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                  ) : null}
                </Surface>
              ) : null}

              <LibraryConsumptionTable analysis={analysis} loading={loading} showAllFormats={format === 'todos'} />

              <LibraryWorldMapCard
                world={worldAnalysis}
                format={format}
                loading={loading}
              />

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <LibraryActiveCard analysis={analysis} format={format} loading={loading} />
                <LibraryContentMaterialCard
                  material={contentMaterial}
                  loading={loading}
                  onTransformIdea={handleTransformIdeaFromPanorama}
                />
                <LibraryGenresCard analysis={analysis} format={format} loading={loading} />
                <LibraryRatingsCard
                  analysis={analysis}
                  format={format}
                  loading={loading}
                  onRate={targetUrl => navigate(targetUrl)}
                />
              </div>

              <LibraryRepertoireCard repertoire={repertoire} loading={loading} />

              {analysis.authorship.applicable ? (
                <LibraryAuthorshipCard
                  analysis={analysis}
                  format={format}
                  loading={loading}
                  showFormatScope={format === 'todos'}
                />
              ) : null}
            </>
          )}
        </div>
      )}

      <BottomSheet
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        ariaLabel="Filtros do panorama"
      >
        <OverlayHeader
          title="Filtros do panorama"
          subtitle={formatLabel || 'Todos os formatos'}
          onClose={() => setMobileFiltersOpen(false)}
        />
        <OverlayBody className="stack-md py-4">
          {genreSelect ? (
            <div className="stack-xs">
              <Text variant="label" as="p">Gênero</Text>
              {genreSelect}
            </div>
          ) : null}
          <div className="stack-xs">
            <Text variant="label" as="p">Avaliação</Text>
            {ratingSelect}
          </div>
          {authorGenderSelect ? (
            <div className="stack-xs">
              <Text variant="label" as="p">Gênero da autoria</Text>
              {authorGenderSelect}
            </div>
          ) : null}
          {platformSelect ? (
            <div className="stack-xs">
              <Text variant="label" as="p">Plataforma</Text>
              {platformSelect}
            </div>
          ) : null}
          <div className="border-t border-[var(--border-subtle)] pt-3">
            <Link
              to="/biblioteca/anotacoes"
              onClick={() => setMobileFiltersOpen(false)}
              className="inline-flex min-h-11 items-center gap-2 t-body-strong text-[var(--brand-accent-text)]"
            >
              <NotebookPen className="h-4 w-4" aria-hidden />
              Buscar anotações
            </Link>
          </div>
        </OverlayBody>
        <OverlayFooter className="pb-safe">
          <AppButton
            variant="secondary"
            onClick={() => {
              clearSecondaryFilters();
              setMobileFiltersOpen(false);
            }}
            className="flex-1"
          >
            Limpar
          </AppButton>
          <AppButton
            variant="primary"
            onClick={() => setMobileFiltersOpen(false)}
            className="flex-1"
          >
            Aplicar
          </AppButton>
        </OverlayFooter>
      </BottomSheet>
    </PageLayout>
  );
}
