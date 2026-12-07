import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  Download,
  PenLine,
  Pencil,
  Plus,
  Star,
  X,
} from 'lucide-react';
import type { Anotacao, BibliotecaItem, Projeto } from '../../../lib/database';
import { Dialog } from '../../../components/overlays/Dialog';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayFooter } from '../../../components/overlays/OverlayFooter';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { MoreMenu, type MoreMenuItem } from '../../../components/ui/MoreMenu';
import { SelectField } from '../../../components/ui/SelectField';
import { TagSelect } from '../../../components/ui/TagSelect';
import { Text } from '../../../components/ui/Text';
import { ValorVazio } from '../../../components/ui/ValorVazio';
import { Surface } from '../../../components/ui/Surface';
import { cn } from '../../../lib/utils';
import { AnnotationNoteCard } from '../../../features/library/components/AnnotationNoteCard';
import { CoverFallback } from '../../../features/library/components/CoverFallback';
import { CoverUploadField } from '../../../features/library/components/CoverUploadField';
import { BookReadingPanel } from '../../../features/library/components/BookReadingPanel';
import { MobileBookProgressCard } from './MobileBookProgressCard';
import type { AvaliacaoCriterios, CriterioAvaliacao } from '../../../features/library/lib/avaliacaoCriterios';
import { EmptyState } from '../../../components/ui/EmptyState';
import { MobileFilterSelect, MobileFilterSheet } from '../../components/MobileFilterSheet';
import { MobileSectionHeader } from '../../components/MobileSectionHeader';
import { MobileSearchBar } from '../../components/MobileSearchBar';

export type BookDetailTab = 'info' | 'anotacoes' | 'conteudos';
type TipoAnotacao = Anotacao['tipo'];
type StatusLeitura = BibliotecaItem['status'];
type AnotacaoFiltro = TipoAnotacao | 'Todos' | 'Destaques';

export interface BookInfoLocal {
  titulo: string;
  autor: string;
  statusLeitura: StatusLeitura;
  capaUrl: string;
  generos: string[];
  tagsPersonalizadas: string[];
  avaliacao?: 1 | 2 | 3 | 4 | 5;
  paginasLidas: number | '';
  totalPaginas: number | '';
  avaliacaoCriterios?: AvaliacaoCriterios;
}

interface BookDetailMobileScreenProps {
  livro: BibliotecaItem;
  avisoDeLeitura?: ReactNode;
  tab: BookDetailTab;
  onTabChange: (tab: BookDetailTab) => void;
  itemTypeLabel: string;
  creatorLabel: string;
  progressLabels: { current: string; total: string; unit: string };
  statusLeituraOptions: StatusLeitura[];
  /** Livros trocam o status e dão nota por critério na aba Anotações, e não na Info. */
  leituraNasAnotacoes: boolean;
  /** Troca o status e grava na hora. */
  onStatusChange: (status: StatusLeitura) => void;
  onCriterioChange: (criterio: CriterioAvaliacao, nota: number | null) => void;
  /** Baixa as anotações em Word, com a ficha e a avaliação. */
  onDownloadWord: () => void;
  baixandoWord: boolean;
  generoOptions: string[];
  tagOptions: string[];
  infoLocal: BookInfoLocal;
  onInfoLocalPatch: (patch: Partial<BookInfoLocal>) => void;
  onResetInfoLocal: () => void;
  onSaveInfo: () => void;
  infoSalvo: boolean;
  projetos: Projeto[];
  onUpdateProgress: (patch: {
    paginasLidas: number | null;
    totalPaginas: number | null;
    percentualLido: number | null;
  }) => void;
  onUpdateGoal: (goal: {
    metaDataInicio: string | null;
    metaDataFim: string | null;
    metaProgressoInicial: number | null;
  }) => void;
  onOpenProject: (projetoId: string) => void;
  onRequestDelete: () => void;
  filtroTipo: AnotacaoFiltro;
  onFiltroTipoChange: (filtro: AnotacaoFiltro) => void;
  tipoAnotacaoOptions: TipoAnotacao[];
  anotacoesFiltradas: Anotacao[];
  onOpenAnnotationComposer: () => void;
  onToggleContentPotential: (anotacao: Anotacao) => void;
  onTransformIdea: (anotacao: Anotacao) => void;
  onTransformContent: (anotacao: Anotacao) => void;
  onDeleteAnotacao: (anotacaoId: string) => void;
  roteirosCount: number;
  /** Aba Roteiros pronta, o mesmo bloco do computador. */
  roteirosContent: ReactNode;
}

export function BookDetailMobileScreen({
  livro,
  avisoDeLeitura,
  tab,
  onTabChange,
  itemTypeLabel,
  creatorLabel,
  progressLabels,
  statusLeituraOptions,
  leituraNasAnotacoes,
  onStatusChange,
  onCriterioChange,
  onDownloadWord,
  baixandoWord,
  generoOptions,
  tagOptions,
  infoLocal,
  onInfoLocalPatch,
  onResetInfoLocal,
  onSaveInfo,
  infoSalvo,
  projetos,
  onUpdateProgress,
  onUpdateGoal,
  onOpenProject,
  onRequestDelete,
  filtroTipo,
  onFiltroTipoChange,
  tipoAnotacaoOptions,
  anotacoesFiltradas,
  onOpenAnnotationComposer,
  onToggleContentPotential,
  onTransformIdea,
  onTransformContent,
  onDeleteAnotacao,
  roteirosCount,
  roteirosContent,
}: BookDetailMobileScreenProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [editInfoOpen, setEditInfoOpen] = useState(false);
  const [readingOpen, setReadingOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [buscaAnotacao, setBuscaAnotacao] = useState('');

  const handleBack = () => {
    const from = (location.state as { from?: string } | null)?.from;
    if (from) {
      navigate(from);
      return;
    }
    navigate('/biblioteca');
  };

  const bookMenuItems: MoreMenuItem[] = [
    { id: 'edit', label: 'Editar obra', onClick: () => setEditInfoOpen(true) },
    ...(tab !== 'anotacoes' ? [{ id: 'anotacoes', label: `Anotações (${livro.anotacoes.length})`, onClick: () => onTabChange('anotacoes') }] : []),
    ...(tab !== 'info' ? [{ id: 'info', label: 'Ficha e progresso', onClick: () => onTabChange('info') }] : []),
    ...(tab !== 'conteudos' ? [{ id: 'conteudos', label: `Roteiros (${roteirosCount})`, onClick: () => onTabChange('conteudos') }] : []),
    { id: 'word', label: baixandoWord ? 'Gerando Word…' : 'Baixar anotações em Word', onClick: onDownloadWord, disabled: baixandoWord },
    { id: 'delete', label: 'Excluir da biblioteca', onClick: onRequestDelete, tone: 'danger' },
  ];

  const subtitleParts = [livro.autorDiretor?.trim(), infoLocal.statusLeitura].filter(Boolean);

  const termoAnotacao = buscaAnotacao.trim().toLocaleLowerCase('pt-BR');
  const anotacoesVisiveis = termoAnotacao
    ? anotacoesFiltradas.filter(anotacao => (
        anotacao.texto.toLocaleLowerCase('pt-BR').includes(termoAnotacao)
        || (anotacao.capituloRef ?? '').toLocaleLowerCase('pt-BR').includes(termoAnotacao)
      ))
    : anotacoesFiltradas;

  const notasResumo = anotacoesVisiveis.length === livro.anotacoes.length
    ? `${livro.anotacoes.length} ${livro.anotacoes.length === 1 ? 'nota' : 'notas'}`
    : `${anotacoesVisiveis.length} de ${livro.anotacoes.length} notas`;

  const progressPercent =
    typeof infoLocal.totalPaginas === 'number' && infoLocal.totalPaginas > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(
              ((typeof infoLocal.paginasLidas === 'number' ? infoLocal.paginasLidas : 0) /
                infoLocal.totalPaginas) *
                100
            )
          )
        )
      : null;

  const filterOptions: AnotacaoFiltro[] = ['Todos', 'Destaques', ...tipoAnotacaoOptions];

  const handleSaveInfo = () => {
    onSaveInfo();
    setEditInfoOpen(false);
  };

  return (
    <div className="stack-md px-4">
      {/* Cabeçalho compacto da obra (substitui MobileHeaderIOS via hideHeader) */}
      <header
        className="sticky top-0 z-20 -mx-4 flex items-center gap-2.5 border-b border-[var(--border-color)] bg-[color-mix(in_srgb,var(--bg-primary)_92%,transparent)] px-4 pb-2.5 backdrop-blur-xl"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.5rem)' }}
      >
        <button
          type="button"
          onClick={handleBack}
          aria-label="Voltar para biblioteca"
          className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>

        <div className="h-12 w-8 shrink-0 overflow-hidden rounded-[var(--radius-sm)] bg-[var(--bg-hover)] shadow-xs">
          {infoLocal.capaUrl ? (
            <img
              src={infoLocal.capaUrl}
              alt=""
              className="h-full w-full object-cover"
              onError={(event) => {
                const target = event.currentTarget;
                target.style.display = 'none';
                const fallback = target.nextElementSibling;
                if (fallback instanceof HTMLElement) fallback.hidden = false;
              }}
            />
          ) : null}
          <div hidden={Boolean(infoLocal.capaUrl)} className="h-full w-full">
            <CoverFallback title={infoLocal.titulo || livro.titulo} typeLabel={itemTypeLabel} compact />
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <Text variant="sectionTitle" as="h1" className="truncate">
            {infoLocal.titulo || livro.titulo}
          </Text>
          {subtitleParts.length > 0 ? (
            <Text variant="meta" as="p" className="truncate text-[var(--text-secondary)]">
              {subtitleParts.join(' · ')}
            </Text>
          ) : null}
        </div>

        <MoreMenu align="right" label="Opções da obra" items={bookMenuItems} />
      </header>

      {avisoDeLeitura}

      {tab !== 'anotacoes' ? (
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => onTabChange('anotacoes')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-pill)] bg-[var(--surface-subtle)] px-3.5 py-2 t-label text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
          >
            <ChevronLeft className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden />
            <span>Voltar para anotações</span>
          </button>
        </div>
      ) : null}

      {tab === 'info' ? (
        <div className="stack-md">
          <Surface variant="outlined" padding="sm" className="bg-[var(--bg-secondary)]">
            <MobileSectionHeader
              icon={BookOpen}
              tone="neutral"
              title="Leitura"
              action={
                <AppButton
                  variant="secondary"
                  size="xs"
                  onClick={() => setEditInfoOpen(true)}
                  leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden />}
                >
                  Editar
                </AppButton>
              }
            />

            <dl className="stack-md t-body">
              {leituraNasAnotacoes ? null : (
                <div>
                  <dt>
                    <Text variant="label" uppercase className="">
                      Status
                    </Text>
                  </dt>
                  <dd className="mt-1 text-[var(--text-primary)]">{infoLocal.statusLeitura}</dd>
                </div>
              )}
              <div>
                <dt>
                  <Text variant="label" uppercase className="">
                    Gêneros
                  </Text>
                </dt>
                <dd className="mt-1">
                  {infoLocal.generos.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {infoLocal.generos.map((genero) => (
                        <Badge key={genero} variant="neutral">{genero}</Badge>
                      ))}
                    </div>
                  ) : (
                    <ValorVazio />
                  )}
                </dd>
              </div>
              <div>
                <dt>
                  <Text variant="label" uppercase className="">
                    Tags personalizadas
                  </Text>
                </dt>
                <dd className="mt-1">
                  {infoLocal.tagsPersonalizadas.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {infoLocal.tagsPersonalizadas.map((tag) => (
                        <Badge key={tag} variant="neutral">{tag}</Badge>
                      ))}
                    </div>
                  ) : (
                    <ValorVazio />
                  )}
                </dd>
              </div>
              {progressPercent !== null ? (
                <div>
                  <dt>
                    <Text variant="label" uppercase className="">
                      Progresso
                    </Text>
                  </dt>
                  <dd className="mt-1 space-y-1.5">
                    <p className="text-[var(--text-primary)]">
                      {typeof infoLocal.paginasLidas === 'number' ? infoLocal.paginasLidas : 0}/
                      {infoLocal.totalPaginas} {progressLabels.unit} · {progressPercent}%
                    </p>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-hover)]">
                      <div
                        className="h-full rounded-full bg-[var(--brand-accent)] transition-all"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </dd>
                </div>
              ) : null}
            </dl>
          </Surface>

          <AppButton
            variant="secondary"
            fullWidth
            onClick={onDownloadWord}
            disabled={baixandoWord}
            leftIcon={<Download className="h-4 w-4" aria-hidden />}
          >
            {baixandoWord ? 'Gerando Word…' : 'Baixar anotações em Word'}
          </AppButton>

          {/* Ação destrutiva com moldura (antes era texto rosa a 70% de opacidade, quase invisível).
              A confirmação continua no ConfirmModal. */}
          <AppButton variant="secondary" fullWidth onClick={onRequestDelete} className="text-[var(--danger)]">
            Excluir da biblioteca
          </AppButton>
        </div>
      ) : null}

      {tab === 'anotacoes' ? (
        <div className="stack-md">
          {/* Progresso e meta dinâmica no topo da aba principal dos livros */}
          {leituraNasAnotacoes ? (
            <MobileBookProgressCard
              livro={livro}
              projetos={projetos}
              onUpdateProgress={onUpdateProgress}
              onUpdateGoal={onUpdateGoal}
              onOpenProject={onOpenProject}
            />
          ) : null}

          {/* Card recolhível Leitura e avaliação */}
          {leituraNasAnotacoes ? (
            <Surface variant="outlined" padding="none" className="overflow-hidden bg-[var(--bg-secondary)]">
              <button
                type="button"
                aria-expanded={readingOpen}
                onClick={() => setReadingOpen(open => !open)}
                className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-2 t-body-strong text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              >
                <span className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden />
                  <span>Leitura e avaliação</span>
                </span>
                <ChevronDown
                  className={cn('h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform', readingOpen && 'rotate-180')}
                  aria-hidden
                />
              </button>
              {readingOpen ? (
                <div className="border-t border-[var(--border-color)] p-4">
                  <BookReadingPanel
                    status={infoLocal.statusLeitura}
                    statusOptions={statusLeituraOptions}
                    onStatusChange={onStatusChange}
                    criterios={infoLocal.avaliacaoCriterios}
                    onCriterioChange={onCriterioChange}
                    className="border-0 bg-transparent p-0"
                  />
                </div>
              ) : null}
            </Surface>
          ) : null}

          {/* Título da seção + CTA Nova nota */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <Text variant="sectionTitle" as="h2">Anotações</Text>
              <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                {notasResumo}
              </Text>
            </div>
            <AppButton
              variant="primary"
              size="sm"
              onClick={onOpenAnnotationComposer}
              leftIcon={<PenLine className="h-4 w-4" aria-hidden />}
              className="min-h-11 shrink-0"
            >
              Nova nota
            </AppButton>
          </div>

          {livro.anotacoes.length > 0 ? (
            <MobileSearchBar
              value={buscaAnotacao}
              onChange={setBuscaAnotacao}
              placeholder="Buscar nas anotações"
              onFilterClick={() => setFilterSheetOpen(true)}
              filterLabel="Filtrar anotações"
              activeFilterCount={filtroTipo !== 'Todos' ? 1 : 0}
              filterIndicator="dot"
              rounded="tight"
            />
          ) : null}

          {filtroTipo !== 'Todos' ? (
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => onFiltroTipoChange('Todos')}
                aria-label={`Remover filtro ${filtroTipo}`}
                className="inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-1.5 rounded-[var(--radius-pill)] bg-[var(--surface-subtle)] px-3 py-1.5 t-label text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              >
                <span>{filtroTipo}</span>
                <X className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" aria-hidden />
              </button>
            </div>
          ) : null}

          {anotacoesVisiveis.length === 0 && livro.anotacoes.length > 0 ? (
            <EmptyState compact
              title="Nenhuma anotação encontrada"
              description="Troque a busca ou o filtro acima para ver as outras anotações."
              action={
                <AppButton
                  variant="secondary"
                  onClick={() => {
                    setBuscaAnotacao('');
                    onFiltroTipoChange('Todos');
                  }}
                >
                  Ver todas
                </AppButton>
              }
              icon={<BookOpen className="h-8 w-8" />}
            />
          ) : anotacoesVisiveis.length === 0 ? (
            <EmptyState compact
              title="Nenhuma anotação ainda"
              description="Registre trechos, reações ou ideias."
              action={
                <AppButton variant="secondary" fullWidth onClick={onOpenAnnotationComposer} leftIcon={<Plus className="h-4 w-4" />}>
                  Nova anotação
                </AppButton>
              }
              icon={<BookOpen className="h-8 w-8" />}
            />
          ) : (
            <div className="stack-sm">
              {anotacoesVisiveis.map((anotacao) => (
                <AnnotationNoteCard
                  key={anotacao.id}
                  anotacao={anotacao}
                  onToggleHighlight={() => onToggleContentPotential(anotacao)}
                  onTransformIdea={() => onTransformIdea(anotacao)}
                  onTransformContent={() => onTransformContent(anotacao)}
                  onDelete={() => onDeleteAnotacao(anotacao.id)}
                  actionsClassName="opacity-100"
                  compactActions
                  hideTypeBadge
                />
              ))}
            </div>
          )}

          <MobileFilterSheet
            open={filterSheetOpen}
            title="Filtrar anotações"
            onClose={() => setFilterSheetOpen(false)}
            resultCount={anotacoesVisiveis.length}
            onClear={filtroTipo !== 'Todos' ? () => {
              onFiltroTipoChange('Todos');
              setFilterSheetOpen(false);
            } : undefined}
            clearLabel="Limpar filtro"
          >
            <MobileFilterSelect
              label="Tipo"
              value={filtroTipo}
              onChange={value => onFiltroTipoChange(value as AnotacaoFiltro)}
              options={filterOptions.map(option => ({ value: option, label: option }))}
            />
          </MobileFilterSheet>
        </div>
      ) : null}

      {tab === 'conteudos' ? roteirosContent : null}

      <Dialog
        open={editInfoOpen}
        onClose={() => setEditInfoOpen(false)}
        ariaLabel="Editar obra"
        fitVisualViewport
      >
        <OverlayHeader title="Editar obra" onClose={() => setEditInfoOpen(false)} />
        <OverlayBody className="stack-md p-4 pb-safe">

          <label className="block stack-sm">
            <Text variant="label" as="span" className="text-[var(--text-tertiary)]">Título</Text>
            <input
              type="text"
              value={infoLocal.titulo}
              onChange={(event) => onInfoLocalPatch({ titulo: event.target.value })}
              className="min-h-11 w-full"
            />
          </label>

          <label className="block stack-sm">
            <Text variant="label" as="span" className="text-[var(--text-tertiary)]">{creatorLabel}</Text>
            <input
              type="text"
              value={infoLocal.autor}
              onChange={(event) => onInfoLocalPatch({ autor: event.target.value })}
              className="min-h-11 w-full"
            />
          </label>

          {leituraNasAnotacoes ? null : (
            <label className="block stack-sm">
              <Text variant="label" as="span" className="text-[var(--text-tertiary)]">Status de leitura</Text>
              <SelectField
                block
                ariaLabel="Status de leitura"
                value={infoLocal.statusLeitura}
                onChange={(value) => onInfoLocalPatch({ statusLeitura: value as StatusLeitura })}
                options={statusLeituraOptions.map((status) => ({ value: status, label: status }))}
              />
            </label>
          )}

          <CoverUploadField
            value={infoLocal.capaUrl}
            onChange={(capaUrl) => onInfoLocalPatch({ capaUrl })}
            itemId={livro.id}
            title={infoLocal.titulo || livro.titulo}
            typeLabel={itemTypeLabel}
            compact
          />

          <TagSelect
            label="Gêneros"
            values={infoLocal.generos}
            onChange={(generos) => onInfoLocalPatch({ generos })}
            options={generoOptions.map((genero) => ({ value: genero, label: genero }))}
            creatable
            searchable
            placeholder="Selecione ou digite gêneros"
          />

          <TagSelect
            label="Tags personalizadas"
            values={infoLocal.tagsPersonalizadas}
            onChange={(tagsPersonalizadas) => onInfoLocalPatch({ tagsPersonalizadas })}
            options={tagOptions.map((tag) => ({ value: tag, label: tag }))}
            creatable
            searchable
            placeholder="Ex.: comfort read, favorito de infância…"
          />

          {/* Livros avaliam por critério na aba Anotações. */}
          {leituraNasAnotacoes ? null : (
            <div className="stack-sm" role="group" aria-label="Avaliação">
              <Text variant="label" as="span" className="text-[var(--text-tertiary)]" aria-hidden>Avaliação</Text>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((rating) => (
                  <button
                    key={rating}
                    type="button"
                    aria-label={`${rating} de 5`}
                    aria-pressed={rating <= (infoLocal.avaliacao || 0)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-input)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                    onClick={() => onInfoLocalPatch({ avaliacao: rating as 1 | 2 | 3 | 4 | 5 })}
                  >
                    <Star
                      className={cn(
                        'h-6 w-6',
                        rating <= (infoLocal.avaliacao || 0)
                          ? 'fill-[var(--warning)] text-[var(--warning)]'
                          : 'text-[var(--border-strong)]'
                      )}
                      aria-hidden
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid-metrics">
            <label className="block stack-sm">
              <Text variant="label" as="span" className="text-[var(--text-tertiary)]">{progressLabels.current}</Text>
              <input
                type="number"
                min={0}
                value={infoLocal.paginasLidas}
                onChange={(event) =>
                  onInfoLocalPatch({
                    paginasLidas: event.target.value === '' ? '' : Number(event.target.value),
                  })
                }
                className="input min-h-11 w-full"
              />
            </label>
            <label className="block stack-sm">
              <Text variant="label" as="span" className="text-[var(--text-tertiary)]">{progressLabels.total}</Text>
              <input
                type="number"
                min={1}
                value={infoLocal.totalPaginas}
                onChange={(event) =>
                  onInfoLocalPatch({
                    totalPaginas: event.target.value === '' ? '' : Number(event.target.value),
                  })
                }
                className="input min-h-11 w-full"
              />
            </label>
          </div>
        </OverlayBody>
        <OverlayFooter className="px-4 pb-safe">
          <AppButton
            variant="secondary"
            className="flex-1"
            onClick={() => {
              onResetInfoLocal();
              setEditInfoOpen(false);
            }}
          >
            Cancelar
          </AppButton>
          <AppButton variant="primary" className="flex-1" onClick={handleSaveInfo} leftIcon={<Check className="h-4 w-4" />}>
            {infoSalvo ? 'Salvo' : 'Salvar'}
          </AppButton>
        </OverlayFooter>
      </Dialog>
    </div>
  );
}
