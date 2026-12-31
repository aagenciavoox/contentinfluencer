import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, ChevronLeft, ChevronRight, ImagePlus, Loader2, NotebookPen, Pin, Plus, SearchCheck } from 'lucide-react';
import type { BibliotecaItem, BibliotecaItemMeta } from '../../../lib/database';
import { MobileReadingSummary } from './MobileReadingSummary';
import { normalizarProgressoLivro } from '../../../features/library/lib/readingGoal';
import { rotuloContinuar } from '../../../features/library/lib/libraryStatus';
import { resolveLibrarySearchScope } from '../../../features/library/lib/librarySearchScope';
import { cn } from '../../../lib/utils';
import { ExpandSearchAction } from '../../../components/ui/ExpandSearchAction';
import { EmptyState } from '../../../components/ui/EmptyState';
import { QueryViewState, type QueryViewStatus } from '../../../components/ui/QueryViewState';
import { MobileFilterSelect, MobileFilterSheet } from '../../components/MobileFilterSheet';
import { FilterChips } from '../../../components/ui/FilterChips';
import { MobileSearchBar } from '../../components/MobileSearchBar';
import { AppButton } from '../../../components/ui/AppButton';
import { EMPTY } from '../../../lib/uiCopy';
import { Text } from '../../../components/ui/Text';
import { Surface } from '../../../components/ui/Surface';
import { CoverFallback } from '../../../features/library/components/CoverFallback';
import { LibrarySectionTabs } from '../../../features/library/components/LibrarySectionTabs';
import type { BibliotecaCapaFilter } from '../../../features/library/components/LibraryToolbar';
import { useAuth } from '../../../context/AuthContext';
import { causaDoErro, mensagemDeErro, notifySaveFeedback } from '../../../lib/saveFeedback';
import {
  LIBRARY_COVER_UPLOAD_ERROR,
  uploadLibraryCover,
  validateLibraryCoverFile,
} from '../../../features/library/lib/uploadLibraryCover';

type BibliotecaTipo = BibliotecaItem['tipo'];
type StatusLeitura = BibliotecaItem['status'];
type LibraryMobileTab = 'all' | 'current' | 'wishlist' | 'done';

interface LibraryMobileScreenProps {
  items: BibliotecaItem[];
  libraryTotal?: number;
  mobilePrimaryBookId: string | null;
  getItemMeta: (itemId: string) => BibliotecaItemMeta;
  countContents: (itemId: string) => number;
  queryStatus?: QueryViewStatus;
  errorMessage?: string | null;
  onRetry?: () => void;
  onOpenItem: (itemId: string) => void;
  onOpenCreate: () => void;
  onTogglePrimary: (itemId: string) => void;
  onCoverChange: (item: BibliotecaItem, capaUrl: string) => void;
  filtroCapa: BibliotecaCapaFilter;
  onFiltroCapaChange: (value: BibliotecaCapaFilter) => void;
}

const TYPE_LABELS: Record<BibliotecaTipo, string> = {
  livro: 'Livro',
  filme: 'Filme',
  'série': 'Série',
  anime: 'Anime',
  manga: 'Mangá',
  quadrinho: 'Quadrinho',
  outro: 'Outro',
};

const TAB_LABELS: Record<Exclude<LibraryMobileTab, 'all'>, string> = {
  current: 'Em andamento',
  wishlist: 'Próximas',
  done: 'Concluídas',
};

function isWishlistStatus(status: StatusLeitura) {
  return status === 'Quero consumir' || status === 'Quero ler' || status === 'Quero ver';
}

function isCurrentStatus(status: StatusLeitura) {
  return status === 'Consumindo' || status === 'Lendo' || status === 'Assistindo' || status === 'Pausado';
}

function isDoneStatus(status: StatusLeitura) {
  return status === 'Concluído' || status === 'Lido' || status === 'Assistido' || status === 'Abandonado';
}

function MobileCoverCard({
  item,
  isPrimary,
  onOpen,
  onTogglePrimary,
  onCoverChange,
}: {
  item: BibliotecaItem;
  isPrimary: boolean;
  onOpen: () => void;
  onTogglePrimary: () => void;
  onCoverChange: (capaUrl: string) => void;
}) {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [broken, setBroken] = useState(false);
  const [uploading, setUploading] = useState(false);
  const typeLabel = TYPE_LABELS[item.tipo];
  const hasCover = Boolean(item.capaUrl && !broken);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    const validationError = validateLibraryCoverFile(file);
    if (validationError) {
      notifySaveFeedback({ status: 'error', message: validationError });
      return;
    }
    if (!user?.id) {
      notifySaveFeedback({ status: 'error', message: 'Entre na conta para enviar a capa.' });
      return;
    }

    setUploading(true);
    try {
      const publicUrl = await uploadLibraryCover({
        file,
        userId: user.id,
        itemId: item.id,
        previousUrl: item.capaUrl,
      });
      onCoverChange(publicUrl);
      setBroken(false);
      notifySaveFeedback({ status: 'success', message: 'Capa atualizada' });
    } catch (error) {
      // Rede ou sessão têm frase própria; o resto pode ser o arquivo (formato, tamanho) ou o servidor.
      notifySaveFeedback({ status: 'error', message: causaDoErro(error) === 'servidor' ? LIBRARY_COVER_UPLOAD_ERROR : mensagemDeErro('enviar a capa', error) });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const progressPct = normalizarProgressoLivro(item).percentual;

  return (
    <article className="min-w-0 stack-xs">
      <div className="relative aspect-[2/3] overflow-hidden rounded-[var(--radius-card-mobile)] border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xs">
        <button
          type="button"
          onClick={onOpen}
          aria-label={item.titulo}
          className="block h-full w-full text-left active:opacity-95 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        >
          {hasCover ? (
            <img
              src={item.capaUrl}
              alt={item.titulo}
              className="h-full w-full object-cover"
              onError={() => setBroken(true)}
            />
          ) : (
            <div className="h-full w-full overflow-hidden">
              <CoverFallback title={item.titulo} typeLabel={typeLabel} />
            </div>
          )}
        </button>

        <button
          type="button"
          aria-pressed={isPrimary}
          aria-label={isPrimary ? `${item.titulo} é a obra atual` : `Fixar ${item.titulo} como obra atual`}
          onClick={event => {
            event.stopPropagation();
            onTogglePrimary();
          }}
          className="absolute right-1.5 top-1.5 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        >
          <span
            className={cn(
              'inline-flex h-9 w-9 items-center justify-center rounded-full backdrop-blur-xs transition-colors',
              isPrimary ? 'bg-[var(--overlay-scrim)]' : 'bg-[var(--overlay-scrim)]',
            )}
          >
            <Pin
              className={cn(
                'h-4 w-4 transition-colors',
                isPrimary
                  ? 'fill-[var(--brand-accent-strong)] text-[var(--brand-accent-strong)]'
                  : 'text-white',
              )}
              aria-hidden
            />
          </span>
        </button>

        {!hasCover ? (
          <>
            <button
              type="button"
              onClick={event => {
                event.stopPropagation();
                fileInputRef.current?.click();
              }}
              disabled={uploading}
              className="absolute bottom-1.5 right-1.5 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--overlay-scrim)] text-white focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              aria-label={`Enviar capa de ${item.titulo}`}
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ImagePlus className="h-4 w-4" aria-hidden />}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={event => void handleUpload(event.target.files?.[0])}
            />
          </>
        ) : null}
      </div>

      <button
        type="button"
        onClick={onOpen}
        className="block w-full min-w-0 text-left focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
      >
        <Text variant="bodyStrong" truncate className="leading-snug">
          {item.titulo}
        </Text>
        <Text variant="meta" truncate>
          {item.autorDiretor
            ? progressPct !== null
              ? `${item.autorDiretor} · ${progressPct}%`
              : item.autorDiretor
            : progressPct !== null
              ? `${progressPct}% concluído`
              : item.status}
        </Text>
      </button>

      {progressPct !== null ? (
        <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
          <div
            className="h-full rounded-full bg-[var(--brand-accent)]"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      ) : null}
    </article>
  );
}

export function LibraryMobileScreen({
  items,
  libraryTotal = 0,
  mobilePrimaryBookId,
  getItemMeta,
  onOpenItem,
  onOpenCreate,
  onTogglePrimary,
  onCoverChange,
  filtroCapa,
  onFiltroCapaChange,
  queryStatus = 'ready',
  errorMessage = null,
  onRetry,
}: LibraryMobileScreenProps) {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<LibraryMobileTab>('current');
  const [typeFilter, setTypeFilter] = useState<'all' | BibliotecaTipo>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StatusLeitura>('all');
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);

  const tabCounts = useMemo(
    () => ({
      current: items.filter((item) => isCurrentStatus(item.status)).length,
      wishlist: items.filter((item) => isWishlistStatus(item.status)).length,
      done: items.filter((item) => isDoneStatus(item.status)).length,
    }),
    [items]
  );

  const filteredItems = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return items
      .filter((item) => {
        if (activeTab === 'all') return true;
        if (activeTab === 'current') return isCurrentStatus(item.status);
        if (activeTab === 'wishlist') return isWishlistStatus(item.status);
        return isDoneStatus(item.status);
      })
      .filter((item) => (typeFilter === 'all' ? true : item.tipo === typeFilter))
      .filter((item) => (statusFilter === 'all' ? true : item.status === statusFilter))
      .filter((item) => {
        if (filtroCapa === 'sem') return !item.capaUrl;
        if (filtroCapa === 'com') return Boolean(item.capaUrl);
        return true;
      })
      .filter((item) => {
        if (!normalizedSearch) return true;
        const metadata = getItemMeta(item.id);
        return [
          item.titulo,
          item.autorDiretor,
          ...item.generoIds,
          ...(metadata.tagsPersonalizadas || []),
        ]
          .join(' ')
          .toLowerCase()
          .includes(normalizedSearch);
      })
      .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime());
  }, [activeTab, filtroCapa, getItemMeta, items, search, statusFilter, typeFilter]);

  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [search, activeTab, typeFilter, statusFilter, filtroCapa]);
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / 24));
  const pageSafe = Math.min(page, totalPages);
  const visibleItems = filteredItems.slice((pageSafe - 1) * 24, pageSafe * 24);

  const statusOptions = useMemo(
    () => Array.from(new Set(items.map((item) => item.status))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [items]
  );

  // O "+" ao lado da busca já é a ação principal; no estado vazio o mesmo atalho fica secundário.
  const focusAction = (
    <AppButton variant="secondary" fullWidth onClick={onOpenCreate} leftIcon={<Plus className="h-4 w-4" />}>
      Nova obra
    </AppButton>
  );

  const tabAntesDaBuscaRef = useRef<LibraryMobileTab | null>(null);
  const handleSearchChange = (value: string) => {
    const { nextScope, nextRestoreScope } = resolveLibrarySearchScope<LibraryMobileTab>({
      previousQuery: search,
      nextQuery: value,
      currentScope: activeTab,
      defaultScope: 'current',
      allScope: 'all',
      restoreScope: tabAntesDaBuscaRef.current,
      canAutoExpand: statusFilter === 'all',
    });
    tabAntesDaBuscaRef.current = nextRestoreScope;
    setSearch(value);
    if (nextScope !== activeTab) {
      setActiveTab(nextScope);
    }
  };

  const hasActiveFilters =
    Boolean(search.trim()) || typeFilter !== 'all' || statusFilter !== 'all' || filtroCapa !== 'Todos';
  const clearSearchAndFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setStatusFilter('all');
    onFiltroCapaChange('Todos');
    if (tabAntesDaBuscaRef.current !== null) {
      setActiveTab(tabAntesDaBuscaRef.current);
      tabAntesDaBuscaRef.current = null;
    }
  };

  const currentHeroBook = useMemo(() => {
    const currentItems = items.filter(item => isCurrentStatus(item.status));
    if (currentItems.length === 0) return null;
    if (mobilePrimaryBookId) {
      const pinned = currentItems.find(item => item.id === mobilePrimaryBookId);
      if (pinned) return pinned;
    }
    return [...currentItems].sort(
      (left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime(),
    )[0];
  }, [items, mobilePrimaryBookId]);

  return (
    <div className="stack-md pt-2">
      <div className="stack-sm">
        <LibrarySectionTabs />

        <MobileSearchBar
          value={search}
          onChange={handleSearchChange}
          placeholder="Buscar título, autoria ou tag"
          onFilterClick={() => setIsFilterSheetOpen(true)}
          filterLabel="Abrir filtros da biblioteca"
          activeFilterCount={
            (typeFilter !== 'all' ? 1 : 0)
            + (statusFilter !== 'all' ? 1 : 0)
            + (filtroCapa !== 'Todos' ? 1 : 0)
          }
          filterIndicator="dot"
          rounded="tight"
        />

        <div className="flex justify-end">
          <Link
            to="/biblioteca/anotacoes"
            className="inline-flex min-h-11 items-center gap-1.5 t-body-strong text-[var(--brand-accent-text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
          >
            <NotebookPen className="h-4 w-4" aria-hidden />
            Buscar anotações
          </Link>
        </div>
      </div>

      {/* Destaque da obra ativa no topo do Acervo */}
      {currentHeroBook && !hasActiveFilters ? (() => {
        const heroHeading = rotuloContinuar(currentHeroBook.tipo);
        return (
        <section className="stack-xs" aria-label={heroHeading}>
          <div className="flex items-center justify-between gap-2">
            <Text variant="sectionTitle" as="h2">{heroHeading}</Text>
            <button
              type="button"
              onClick={() => onOpenItem(currentHeroBook.id)}
              className="inline-flex min-h-11 items-center t-label text-[var(--brand-accent-text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              Abrir ›
            </button>
          </div>
          <Surface variant="outlined" padding="sm" className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenItem(currentHeroBook.id)}
              aria-label={`Abrir ${currentHeroBook.titulo}`}
              className="h-24 w-16 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              {currentHeroBook.capaUrl ? (
                <img src={currentHeroBook.capaUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <CoverFallback title={currentHeroBook.titulo} typeLabel={TYPE_LABELS[currentHeroBook.tipo]} compact />
              )}
            </button>
            <div className="min-w-0 flex-1 stack-xs">
              <Text variant="itemTitle" truncate>{currentHeroBook.titulo}</Text>
              {currentHeroBook.autorDiretor ? (
                <Text variant="meta" truncate>{currentHeroBook.autorDiretor}</Text>
              ) : null}
              <MobileReadingSummary livro={currentHeroBook} onOpen={() => onOpenItem(currentHeroBook.id)} />
            </div>
          </Surface>
        </section>
        );
      })() : null}

      <FilterChips<LibraryMobileTab>
        ariaLabel="Filtrar por momento"
        size="sm"
        layout="scroll"
        options={[
          { id: 'all', label: 'Todas', count: items.length },
          { id: 'current', label: 'Em andamento', count: tabCounts.current },
          { id: 'wishlist', label: 'Próximas', count: tabCounts.wishlist },
          { id: 'done', label: 'Concluídas', count: tabCounts.done },
        ]}
        value={activeTab}
        onChange={setActiveTab}
      />

      <QueryViewState
        status={queryStatus}
        skeletonCount={6}
        skeletonVariant="card"
        emptyIcon={<BookOpen className="h-8 w-8" />}
        emptyTitle={libraryTotal === 0 ? EMPTY.biblioteca.title : EMPTY.bibliotecaSemResultado.title}
        emptyDescription={
          libraryTotal === 0
            ? EMPTY.biblioteca.description
            : EMPTY.bibliotecaSemResultado.description
        }
        emptyAction={focusAction}
        errorMessage={errorMessage}
        onRetry={onRetry}
      >
        {filteredItems.length === 0 ? (() => {
          const tabLabel = activeTab !== 'all' ? TAB_LABELS[activeTab] : null;
          const statusRestrito = search.trim() && (activeTab !== 'all' || statusFilter !== 'all')
            ? statusFilter !== 'all' && tabLabel
              ? `${tabLabel} · ${statusFilter}`
              : statusFilter !== 'all'
                ? statusFilter
                : tabLabel
            : null;
          const filtrosRestritos = [
            tabLabel,
            statusFilter !== 'all' ? statusFilter : null,
            typeFilter !== 'all' ? TYPE_LABELS[typeFilter] : null,
            filtroCapa === 'sem' ? 'Sem capa' : filtroCapa === 'com' ? 'Com capa' : null,
          ].filter((label): label is string => Boolean(label));

          const emptyTitle = statusRestrito
            ? `Nenhum resultado no filtro “${statusRestrito}”`
            : hasActiveFilters
              ? filtrosRestritos.length > 0
                ? `Nenhum resultado no filtro “${filtrosRestritos.join(' · ')}”`
                : EMPTY.bibliotecaSemResultado.title
              : tabLabel
                ? `Nenhuma obra em “${tabLabel}”`
                : 'Nada nessa visão da biblioteca';

          const emptyDescription = statusRestrito
            ? 'Mantenha a busca e os outros filtros ao consultar todos os status.'
            : hasActiveFilters
              ? EMPTY.bibliotecaSemResultado.description
              : 'Troque o momento acima ou adicione uma nova obra.';

          return (
            <EmptyState compact
              title={emptyTitle}
              description={emptyDescription}
              action={
                statusRestrito ? (
                  <ExpandSearchAction
                    label="Buscar em todos os status"
                    onExpand={() => { setActiveTab('all'); setStatusFilter('all'); }}
                  />
                ) : hasActiveFilters ? (
                  <AppButton variant="secondary" onClick={clearSearchAndFilters}>
                    Limpar busca e filtros
                  </AppButton>
                ) : focusAction
              }
              icon={<SearchCheck className="h-8 w-8" />}
            />
          );
        })() : (
        <>
          <div className="grid grid-cols-2 gap-3">
            {visibleItems.map((item) => (
              <MobileCoverCard
                key={item.id}
                item={item}
                isPrimary={mobilePrimaryBookId === item.id}
                onOpen={() => onOpenItem(item.id)}
                onTogglePrimary={() => onTogglePrimary(item.id)}
                onCoverChange={capaUrl => onCoverChange(item, capaUrl)}
              />
            ))}
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2">
              <AppButton
                variant="secondary"
                size="sm"
                disabled={pageSafe <= 1}
                leftIcon={<ChevronLeft className="h-4 w-4" />}
                onClick={() => setPage(Math.max(1, pageSafe - 1))}
              >
                Anterior
              </AppButton>
              <Text variant="meta">
                Página {pageSafe} de {totalPages}
              </Text>
              <AppButton
                variant="secondary"
                size="sm"
                disabled={pageSafe >= totalPages}
                rightIcon={<ChevronRight className="h-4 w-4" />}
                onClick={() => setPage(Math.min(totalPages, pageSafe + 1))}
              >
                Próxima
              </AppButton>
            </div>
          ) : null}
        </>
        )}
      </QueryViewState>

      <MobileFilterSheet
        open={isFilterSheetOpen}
        title="Filtrar biblioteca"
        onClose={() => setIsFilterSheetOpen(false)}
        resultCount={filteredItems.length}
        onClear={() => {
          setTypeFilter('all');
          setStatusFilter('all');
          onFiltroCapaChange('Todos');
          setIsFilterSheetOpen(false);
        }}
      >
        <MobileFilterSelect
          label="Formato"
          value={typeFilter}
          onChange={value => setTypeFilter(value as 'all' | BibliotecaTipo)}
          options={[
            { value: 'all', label: 'Todos' },
            ...(Object.entries(TYPE_LABELS) as Array<[BibliotecaTipo, string]>).map(([value, label]) => ({ value, label })),
          ]}
        />
        <MobileFilterSelect
          label="Status"
          value={statusFilter}
          onChange={value => setStatusFilter(value as 'all' | StatusLeitura)}
          options={[{ value: 'all', label: 'Todos' }, ...statusOptions.map(status => ({ value: status, label: status }))]}
        />
        <MobileFilterSelect
          label="Capa"
          value={filtroCapa}
          onChange={value => onFiltroCapaChange(value as BibliotecaCapaFilter)}
          options={[
            { value: 'Todos', label: 'Todas' },
            { value: 'sem', label: 'Sem capa' },
            { value: 'com', label: 'Com capa' },
          ]}
        />
      </MobileFilterSheet>
    </div>
  );
}
