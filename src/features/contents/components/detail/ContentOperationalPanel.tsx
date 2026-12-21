import { TextCount } from '../../../../components/ui/TextCount';
import {useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {useNavigate} from 'react-router-dom';
import {getDay, parseISO} from 'date-fns';
import {CalendarClock, Check, ChevronDown, Clock, ExternalLink, ImageIcon, Layers, ListChecks, Palette, Plus, SlidersHorizontal, Sun, Target, Video, Zap} from 'lucide-react';
import type {Content, EnergiaNivel, Pilar, Serie, Temporada} from '../../../../lib/databaseTypes';
import {escopoTemporadas, temporadaNoEscopo, temporadasDoEscopo} from '../../../editorial/lib/temporadas';
import {caminhoDaSerie, filhosDaSerie} from '../../../editorial/lib/serieArvore';
import {tipoDaSerie} from '../../../settings/lib/serieAgrupamento';
import {AvisoTrocaSerieModal} from './DerivarConteudoDialog';
import {VISUAL_FORMATS, getVisualFormatLabel} from '../../../../constants';
import {
  FUNCAO_LABELS,
  FUNCOES,
  funcaoHerdavelDaSerie,
  isFuncaoEditorial,
  resolveFuncao,
  rotuloDaSerie,
} from '../../../editorial/lib/funcoes';
import { aplicarEscolhasDaSerie, marcarEscolhaManual } from '../../../editorial/lib/escolhasSerie';
import { pilarDoConteudo } from '../../../editorial/lib/herancaSerie';
import { herancaNaFicha } from '../../lib/herancaNaFicha';
import type {Weekday} from '../../../settings/lib/postingTimes';
import {cn} from '../../../../lib/utils';
import {useAppContext} from '../../../../context/AppContext';
import {
  PropertyInput,
  PropertyRow,
  PropertySection,
  PropertySelect,
  PropertyTextarea,
} from '../../../../components/ui/PropertyRow';
import {PropertyDatePicker} from '../../../../components/ui/PropertyDatePicker';
import {Surface} from '../../../../components/ui/Surface';
import {Badge} from '../../../../components/ui/Badge';
import {ContentEditorialAvancadoSection} from './ContentEditorialAvancadoSection';
import {Text} from '../../../../components/ui/Text';
import {PostingTimeSuggestions} from '../../../settings/components/PostingTimeSuggestions';
import {mudarDataPrincipal} from '../../lib/dataPrincipal';
import {getCrossedPostingTimesForPilar} from '../../../settings/lib/pilarPostingSchedule';
import {
  getPostingWindowFromTime,
  POSTING_WINDOWS,
  type PostingWindowId,
} from '../../lib/postingWindow';
import {CONTENT_STATUS, getAllowedStatuses, getDisplayStatus, getStatusOptions, statusWithReviewStage} from '../../lib/contentPipeline';
import {isReviewStageEnabled} from '../../../settings/lib/reviewStage';
import {LivroMultiSelect} from './LivroMultiSelect';
import {SelectField} from '../../../../components/ui/SelectField';
import {SelectMenu, selectChangeEvent, selectOptionsFromChildren} from '../../../../components/ui/SelectMenu';
import {TagSelect} from '../../../../components/ui/TagSelect';
import {TemaField} from './TemaField';
import {FORMATOS_VISUAIS_PADRAO} from '../../../editorial/lib/formatosVisuais';
import {objetivoDoConteudo} from '../../../editorial/lib/herancaSerie';
import {
  HerancaOrigemBadge,
  ProntoParaPublicarToggle,
  resolverOrigemFuncaoBadge,
  resolverOrigemPilarBadge,
} from './EditorialStatusControls';
import {RelacionadosSection} from './RelacionadosSection';

const NOTES_MAX = 500;
type AsideSectionId = 'properties' | 'schedule' | 'notes';

const quietFieldClass =
  'w-full rounded-[var(--radius-input)] border border-transparent bg-transparent px-3 py-2 t-body text-[var(--text-primary)] outline-none transition-colors hover:bg-[var(--bg-hover)] focus:border-[var(--border-color)] focus:bg-[var(--bg-elevated)] focus-visible:shadow-[var(--focus-ring)]';

function toIsoDate(dateOnly: string | null) {
  return dateOnly ? `${dateOnly}T12:00:00.000Z` : null;
}

type OperationalDraft = Pick<
  Content,
  | 'title'
  | 'seriesId'
  | 'temaIds'
  | 'temporadaId'
  | 'pilarId'
  | 'bibliotecaItemId'
  | 'livroIds'
  | 'slotType'
  | 'formatoVisual'
  | 'funcao'
  | 'funcaoOrigem'
  | 'classificacaoCongeladaEm'
  | 'contaNaGrade'
  | 'contaNaGradeOrigem'
  | 'pilarOrigem'
  | 'notes'
  | 'recordingDate'
  | 'publishDate'
  | 'publishTime'
  | 'status'
> & Partial<Pick<
  Content,
  | 'postedAt'
  | 'recordedAt'
  | 'edicaoConcluidaEm'
  | 'edicaoDispensada'
  | 'writingMode'
  | 'energiaNecessaria'
  | 'origemConteudoId'
  | 'tipoDerivacao'
  | 'dependeDaOrigem'
  | 'versaoVigente'
  | 'plataformas'
  | 'publishDateEnabled'
  | 'fluxoProducao'
  | 'oticaIds'
  | 'oticasOrigem'
>>;

interface ContentOperationalPanelProps {
  contentId?: string;
  draft: OperationalDraft;
  series: Serie[];
  pilares: Pilar[];
  onChange: (updates: Partial<OperationalDraft>) => void;
  density?: 'default' | 'compact';
  layout?: 'property' | 'form';
  variant?: 'default' | 'cards' | 'inspector';
  showTitle?: boolean;
  className?: string;
  authorName?: string;
  /** Cards variant only: render every section expanded in a responsive grid. */
  sectionsOpen?: boolean;
  /** Aba Publicação: data, hora e horários sugeridos já estão no bloco "Quando e onde". */
  hidePublishSchedule?: boolean;
  /**
   * Sheet do celular: etapa, série e data ficam à vista.
   * O restante entra recolhido em "Organização".
   */
  mobileSummary?: boolean;
  /** Aba ativa dentro do sheet "Detalhes editoriais" no celular. */
  mobileTab?: 'all' | 'roteiro' | 'publicacao';
  /** Linha de rascunho de apoio no grupo "Fluxo de trabalho" do celular. */
  mobileDraftRow?: ReactNode;
  /** Controles de modo de escrita / tipografia no recolhível "Formatação do texto". */
  mobileTextFormatting?: ReactNode;
}

function InspectorGroup({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group border-b border-[var(--border-color)] last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3.5 select-none transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] [&::-webkit-details-marker]:hidden">
        <Text variant="bodyStrong" as="span" className="text-[var(--text-primary)]">
          {title}
        </Text>
        <ChevronDown
          className="h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform duration-150 -rotate-90 group-open:rotate-0"
          aria-hidden
        />
      </summary>
      <div className="stack-sm px-4 pb-4 pt-1">
        {children}
      </div>
    </details>
  );
}

function InspectorRow({
  label,
  icon,
  children,
}: {
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-9 grid-cols-[7.25rem_minmax(0,1fr)] items-center gap-2">
      <span className="inline-flex min-w-0 items-center gap-2 t-meta text-[var(--text-secondary)]">
        <span className="shrink-0 text-[var(--text-tertiary)] [&>svg]:h-3.5 [&>svg]:w-3.5" aria-hidden>
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function InspectorSelect({
  value,
  onChange,
  ariaLabel,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  children: ReactNode;
}) {
  const options = selectOptionsFromChildren(children);
  const currentLabel = options.find(option => option.value === value)?.label ?? value;
  return (
    <div className="relative min-w-0">
      <SelectMenu
        value={value}
        onChange={onChange}
        options={options}
        ariaLabel={ariaLabel}
        triggerClassName="flex min-h-9 w-full items-center rounded-[var(--radius-input)] border border-transparent bg-[var(--bg-hover)] px-3 py-1.5 pr-8 text-left t-secondary text-[var(--text-primary)] transition-colors hover:border-[var(--border-color)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
      >
        <span className="min-w-0 flex-1 truncate">{currentLabel}</span>
      </SelectMenu>
      <ChevronDown
        className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)]"
        aria-hidden
      />
    </div>
  );
}

function AsideAccordion({
  id,
  title,
  openId,
  onToggle,
  alwaysOpen = false,
  children,
}: {
  id: AsideSectionId;
  title: string;
  openId: AsideSectionId | null;
  onToggle: (id: AsideSectionId) => void;
  alwaysOpen?: boolean;
  children: React.ReactNode;
}) {
  const open = openId === id;

  if (alwaysOpen) {
    return (
      <Surface variant="outlined" padding="md" className="stack-md overflow-visible">
        <span className="panel-section-title">{title}</span>
        {children}
      </Surface>
    );
  }

  return (
    <Surface variant="outlined" padding="none" className="overflow-visible">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onToggle(id)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
      >
        <span className="panel-section-title">{title}</span>
        <ChevronDown className={cn('h-4 w-4 text-[var(--text-tertiary)] transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <div className="stack-md border-t border-[var(--border-subtle)] p-4">{children}</div>
      ) : null}
    </Surface>
  );
}

function RoteiroField({
  label,
  icon,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <Text variant="label" as="span" className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
        {icon}
        {label}
      </Text>
      {children}
    </label>
  );
}

function RoteiroSelect({
  value,
  onChange,
  dotColor,
  children,
}: {
  value: string;
  onChange: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  dotColor?: string | null;
  children: React.ReactNode;
}) {
  const options = selectOptionsFromChildren(children);
  const currentLabel = options.find(option => option.value === value)?.label ?? value;
  return (
    <div className="relative">
      {dotColor ? (
        <span
          className="pointer-events-none absolute left-3 top-1/2 z-10 h-2 w-2 -translate-y-1/2 rounded-full"
          style={{backgroundColor: dotColor}}
          aria-hidden
        />
      ) : null}
      {/* Lista do design system (flutuante no mouse, folha no toque) com a mesma moldura discreta. */}
      <SelectMenu
        value={value}
        onChange={next => onChange(selectChangeEvent(next))}
        options={options}
        triggerClassName={cn(
          quietFieldClass,
          'flex items-center py-2 pr-8 text-left',
          dotColor ? 'pl-7' : 'pl-3',
        )}
      >
        <span className="min-w-0 flex-1 truncate">{currentLabel}</span>
      </SelectMenu>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)]" />
    </div>
  );
}

function ColorDot({color}: {color: string}) {
  return (
    <span
      className="inline-block h-2 w-2 shrink-0 rounded-full"
      style={{backgroundColor: color}}
      aria-hidden
    />
  );
}

function ColoredSelect({
  value,
  onChange,
  empty,
  dotColor,
  children,
}: {
  value: string;
  onChange: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  empty: boolean;
  dotColor?: string | null;
  children: React.ReactNode;
}) {
  return (
    <span className="relative inline-flex w-full min-w-0 items-center">
      {dotColor ? (
        <span className="pointer-events-none absolute left-3 z-10">
          <ColorDot color={dotColor} />
        </span>
      ) : null}
      <PropertySelect
        value={value}
        onChange={onChange}
        className={cn(empty && 'property-row-value--empty', dotColor && 'pl-7')}
      >
        {children}
      </PropertySelect>
    </span>
  );
}

export function ContentStatusField({
  status,
  publishDate,
  postedAt,
  allowedStatuses,
  onStatusChange,
  boxed = false,
}: {
  status: Content['status'];
  publishDate: string | null;
  postedAt: string | null;
  allowedStatuses: string[];
  onStatusChange: (status: string) => void;
  boxed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const reviewStageEnabled = allowedStatuses.includes(CONTENT_STATUS.REVISADO);
  const displayStatus = getDisplayStatus({status: statusWithReviewStage(status, reviewStageEnabled), publishDate, postedAt});

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        className={cn(
          'flex w-full items-center justify-between gap-2 text-left focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
          boxed
            ? 'h-11 rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-primary)] px-3'
            : 'property-input',
        )}
      >
        <Badge variant="status" status={displayStatus}>
          {displayStatus}
        </Badge>
        <ChevronDown className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
      </button>
      {open ? (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-dropdown)]">
          {/* Todas as etapas na ordem; as que a regra não permite agora ficam visíveis e travadas. */}
          {getStatusOptions(status, reviewStageEnabled).map(option => {
            const permitida = option.disponivel && allowedStatuses.includes(option.status);
            return (
              <button
                key={option.status}
                type="button"
                disabled={!permitida}
                title={option.motivo ?? undefined}
                aria-current={option.atual ? 'true' : undefined}
                onClick={() => {
                  if (!permitida) return;
                  onStatusChange(option.status);
                  setOpen(false);
                }}
                className={cn(
                  'w-full rounded-[var(--radius-sm)] px-3 py-2 text-left t-body transition-colors disabled:cursor-not-allowed',
                  option.atual
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : permitida
                      ? 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      : 'text-[var(--text-tertiary)]',
                )}
              >
                <span className="block">{option.status}{option.atual ? ' · atual' : ''}</span>
                {option.motivo ? <Text variant="meta" as="span" className="block text-inherit">{option.motivo}</Text> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function StatusPropertyRow({
  status,
  publishDate,
  postedAt,
  allowedStatuses,
  onStatusChange,
}: {
  status: Content['status'];
  publishDate: string | null;
  postedAt: string | null;
  allowedStatuses: string[];
  onStatusChange: (status: string) => void;
}) {
  return (
    <PropertyRow label="Status" icon={<ListChecks />}>
      <ContentStatusField
        status={status}
        publishDate={publishDate}
        postedAt={postedAt}
        allowedStatuses={allowedStatuses}
        onStatusChange={onStatusChange}
      />
    </PropertyRow>
  );
}


type FuncaoDraft = Pick<Content, 'funcao' | 'funcaoOrigem' | 'classificacaoCongeladaEm' | 'contaNaGrade' | 'contaNaGradeOrigem'>;

function funcaoChoiceValue(draft: Pick<Content, 'funcao' | 'funcaoOrigem'>): string {
  const origem = draft.funcaoOrigem ?? null;
  if (!origem) return 'indefinida';
  if (origem === 'herdada') return 'herdada';
  if (origem === 'nenhuma') return 'nenhuma';
  return draft.funcao ?? 'indefinida';
}

function updatesFromFuncaoChoice(value: string): Partial<Pick<Content, 'funcao' | 'funcaoOrigem'>> {
  if (value === 'herdada') return {funcao: null, funcaoOrigem: 'herdada'};
  if (value === 'nenhuma') return {funcao: null, funcaoOrigem: 'nenhuma'};
  if (value === 'indefinida') return {funcao: null, funcaoOrigem: null};
  if (isFuncaoEditorial(value)) return {funcao: value, funcaoOrigem: 'escolhida'};
  return {};
}

export function FuncaoEditorialFields({
  draft,
  serie,
  onChange,
  variant,
  formInputClass,
  formPart,
  formLabel,
}: {
  draft: FuncaoDraft;
  serie: Serie | null;
  onChange: (updates: Partial<Pick<Content, 'funcao' | 'funcaoOrigem' | 'contaNaGrade' | 'contaNaGradeOrigem'>>) => void;
  variant: 'property' | 'form' | 'cards';
  formInputClass?: string;
  /** Só no formulário: mostra apenas a função ou apenas a grade. */
  formPart?: 'funcao' | 'grade';
  formLabel?: ReactNode;
}) {
  const resolved = resolveFuncao(draft, serie);
  const daSerieFuncao = resolved.congelada && resolved.estado === 'herdada'
    ? resolved.funcao
    : funcaoHerdavelDaSerie(serie);
  const daSerieLabel = rotuloDaSerie(daSerieFuncao);
  const value = funcaoChoiceValue(draft);
  const handleFuncao = (next: string) => onChange(updatesFromFuncaoChoice(next));
  // Só decide a conta das metas. Desmarcado, continua no Planejamento e no Calendário.
  const grade = (
    <label
      className="flex items-center gap-2 t-label text-[var(--text-primary)]"
      title="Desmarcado, fica fora do limite e da distribuição, mas continua no Planejamento e no Calendário."
    >
      <input
        type="checkbox"
        checked={draft.contaNaGrade !== false}
        onChange={event => onChange({contaNaGrade: event.target.checked, contaNaGradeOrigem: 'manual'})}
      />
      Conta nas metas
    </label>
  );
  const options = (
    <>
      <option value="herdada">{daSerieLabel}</option>
      {FUNCOES.map(funcao => (
        <option key={funcao} value={funcao}>{FUNCAO_LABELS[funcao]}</option>
      ))}
      <option value="nenhuma">Nenhuma</option>
      <option value="indefinida">Ainda não escolhida</option>
    </>
  );

  if (variant === 'form') {
    if (formPart === 'grade') return grade;
    const funcaoField = (
      <label className={formLabel ? 'block' : 'flex flex-col gap-1'}>
        {formLabel ?? <Text variant="label" as="span" className="text-[var(--text-secondary)]">Objetivo</Text>}
        <SelectField
          block
          ariaLabel="Objetivo"
          value={value}
          onChange={handleFuncao}
          options={selectOptionsFromChildren(options)}
          className={formLabel ? 'min-h-11 md:min-h-11' : undefined}
        />
      </label>
    );
    if (formPart === 'funcao') return funcaoField;
    return (
      <div className="flex flex-col gap-3">
        {funcaoField}
        {grade}
      </div>
    );
  }

  if (variant === 'cards') {
    return (
      <>
        <RoteiroField label="Objetivo" icon={<ListChecks className="h-3.5 w-3.5" />}>
          <RoteiroSelect value={value} onChange={event => handleFuncao(event.target.value)}>
            {options}
          </RoteiroSelect>
        </RoteiroField>
        <RoteiroField label="Metas" icon={<ListChecks className="h-3.5 w-3.5" />}>
          {grade}
        </RoteiroField>
      </>
    );
  }

  return (
    <>
      <PropertyRow label="Objetivo" icon={<ListChecks />}>
        <PropertySelect
          value={value}
          onChange={event => handleFuncao(event.target.value)}
          className={value === 'indefinida' ? 'property-row-value--empty' : ''}
        >
          {options}
        </PropertySelect>
      </PropertyRow>
      <PropertyRow label="Metas" icon={<ListChecks />}>
        {grade}
      </PropertyRow>
    </>
  );
}

export function ContentOperationalPanel({
  contentId,
  draft,
  series,
  pilares,
  onChange,
  density = 'default',
  layout = 'property',
  variant = 'default',
  showTitle = true,
  className,
  sectionsOpen = false,
  hidePublishSchedule = false,
  mobileSummary = false,
  mobileTab = 'all',
  mobileDraftRow,
  mobileTextFormatting,
}: ContentOperationalPanelProps) {
  const {state, ensureDataDomains} = useAppContext();
  const navigate = useNavigate();
  useEffect(() => {
    void ensureDataDomains(['library', 'production']).catch(() => undefined);
  }, [ensureDataDomains]);
  const publishDateOnly = draft.publishDate ? draft.publishDate.slice(0, 10) : '';
  // Mesma data principal da aba Publicação: as contas previstas acompanham, como no Calendário.
  const mudarPublicacao = (date: string | null) => {
    const mudanca = draft.plataformas
      ? mudarDataPrincipal({...draft, plataformas: draft.plataformas}, date)
      : null;
    onChange(mudanca ?? {publishDate: toIsoDate(date)});
  };
  const linkedSerie = draft.seriesId ? series.find(serie => serie.id === draft.seriesId) ?? null : null;
  // Mesma regra da Saúde e do calendário: gravado vale; vazio sem escolha herda quadro → série.
  const pilarEfetivoId = pilarDoConteudo(draft, series);
  const linkedPilar = pilarEfetivoId ? pilares.find(pilar => pilar.id === pilarEfetivoId) ?? null : null;
  const pilarHerdado = !draft.pilarId && linkedPilar ? linkedPilar : null;
  const rotuloSemPilar = pilarHerdado
    ? `Da série: ${pilarHerdado.nome}`
    : draft.pilarOrigem === 'nenhuma' ? 'Nenhum pilar' : 'Selecionar pilar…';
  // Pilar inativo continua aparecendo para quem já usa; só não entra como escolha nova.
  const opcoesDePilar = pilares.filter(pilar => pilar.ativo || pilar.id === pilarEfetivoId);
  const temporadas = (state.temporadas ?? []) as readonly Temporada[];
  const escopoTemp = draft.seriesId ? escopoTemporadas(draft.seriesId, series) : null;
  const tempsDoEscopo = escopoTemp ? temporadasDoEscopo(escopoTemp.id, temporadas) : [];
  const temporadaFora = Boolean(
    draft.temporadaId
    && draft.seriesId
    && !temporadaNoEscopo(draft.temporadaId, draft.seriesId, series, temporadas),
  );
  const caminhoSerie = draft.seriesId
    ? caminhoDaSerie(draft.seriesId, series).map(n => n.name).filter(Boolean).join(' · ')
    : null;
  // Pilares ativos; o pilar já escolhido entra mesmo inativo, para a etiqueta mostrar o nome.
  const pilarTagOptions = pilares
    .filter(pilar => pilar.ativo || pilar.id === pilarEfetivoId)
    .map(pilar => ({value: pilar.id, label: pilar.nome}));
  const visualFormats = useMemo(
    () => Array.from(new Set([
      ...FORMATOS_VISUAIS_PADRAO,
      ...VISUAL_FORMATS,
      ...series.flatMap(serie => serie.formatoVisualPadrao ?? []).filter(Boolean),
      ...(draft.formatoVisual ? [draft.formatoVisual] : []),
    ])),
    [draft.formatoVisual, series],
  );
  const linkedObraIds = useMemo(
    () => Array.from(new Set([...(draft.bibliotecaItemId ? [draft.bibliotecaItemId] : []), ...(draft.livroIds ?? [])])),
    [draft.bibliotecaItemId, draft.livroIds],
  );
  const funcaoEfetiva = objetivoDoConteudo(draft, series);
  const pilarOrigemBadge = resolverOrigemPilarBadge(draft, pilarEfetivoId);
  const funcaoOrigemBadge = resolverOrigemFuncaoBadge(draft, funcaoEfetiva);
  const postingWindow = getPostingWindowFromTime(draft.publishTime);
  const allowedStatuses = getAllowedStatuses(draft.status, isReviewStageEnabled(state.preferences));
  const publishWeekday = useMemo(() => {
    if (!publishDateOnly) return null;
    try {
      return getDay(parseISO(publishDateOnly)) as Weekday;
    } catch {
      return null;
    }
  }, [publishDateOnly]);
  const pilarPostingPreview = useMemo(() => {
    if (!linkedPilar || publishWeekday == null) return [];
    return getCrossedPostingTimesForPilar(
      linkedPilar,
      state.postingTimeEntries,
      state.platforms,
      publishWeekday,
    );
  }, [linkedPilar, publishWeekday, state.platforms, state.postingTimeEntries]);
  const temasField = (
    <TemaField
      temaIds={draft.temaIds}
      linkedObraIds={linkedObraIds}
      onChange={temaIds => onChange({temaIds})}
    />
  );
  const livrosField = (
    <LivroMultiSelect
      livroIds={draft.livroIds}
      bibliotecaItemId={draft.bibliotecaItemId}
      bibliotecaItems={state.bibliotecaItems}
      onChange={onChange}
    />
  );
  const compact = density === 'compact';
  const emptySelect = (value: unknown) => (value ? '' : 'property-row-value--empty');
  const [openSection, setOpenSection] = useState<AsideSectionId | null>(null);
  const [seriePendenteId, setSeriePendenteId] = useState<string | null | undefined>(undefined);
  const toggleSection = (id: AsideSectionId) => {
    setOpenSection(current => (current === id ? null : id));
  };

  const tipoLinked = linkedSerie ? tipoDaSerie(linkedSerie.id, series) : null;
  const seriePrincipal = tipoLinked === 'quadro' && linkedSerie?.parentId
    ? series.find(item => item.id === linkedSerie.parentId) ?? linkedSerie
    : linkedSerie;
  const quadrosDaSerie = seriePrincipal
    ? filhosDaSerie(seriePrincipal.id, series)
        .map(no => series.find(item => item.id === no.id))
        .filter((item): item is Serie => Boolean(item && tipoDaSerie(item.id, series) === 'quadro'))
    : [];
  const seriesPrincipais = series.filter(item => {
    const t = tipoDaSerie(item.id, series);
    return t === 'serie' || item.id === seriePrincipal?.id;
  });

  const aplicarSerie = (serieId: string | null) => {
    const manterTemporada = Boolean(
      draft.temporadaId && serieId && temporadaNoEscopo(draft.temporadaId, serieId, series, temporadas),
    );
    onChange({
      ...aplicarEscolhasDaSerie(
        draft,
        serieId ? series.find(serie => serie.id === serieId) ?? null : null,
        series,
      ),
      temporadaId: manterTemporada ? draft.temporadaId : null,
    });
  };

  const pedirTrocaSerie = (serieId: string | null) => {
    const atual = seriePrincipal?.id ?? null;
    if (atual && atual !== serieId) {
      setSeriePendenteId(serieId);
      return;
    }
    aplicarSerie(serieId);
  };

  const formInputClass =
    'w-full rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 t-body text-[var(--text-primary)] outline-none focus:border-[var(--accent-blue)] transition-colors';

  const linhasDeHeranca = herancaNaFicha(draft, series, pilares);
  const herancaSection = linhasDeHeranca.length > 0 ? (
    <div className="stack-xs" aria-label="Herança da série">
      <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">Herança da série</Text>
      {linhasDeHeranca.map(linha => (
        <Text key={linha.campo} variant="meta" as="p" className="text-[var(--text-secondary)]">
          <span className="text-[var(--text-primary)]">{linha.rotulo}: {linha.valor}</span> · {linha.origem}
        </Text>
      ))}
    </div>
  ) : null;

  const propertiesSection = (
    <PropertySection label="Propriedades">
      {mobileSummary ? null : (
      <PropertyRow label="Série" icon={<Layers />}>
        <PropertySelect
          value={seriePrincipal?.id ?? ''}
          onChange={event => pedirTrocaSerie(event.target.value || null)}
          className={emptySelect(seriePrincipal?.id)}
        >
          <option value="">Selecionar série…</option>
          {seriesPrincipais.map(serie => (
            <option key={serie.id} value={serie.id}>
              {serie.name}
            </option>
          ))}
        </PropertySelect>
      </PropertyRow>
      )}

      {seriePrincipal && quadrosDaSerie.length > 0 ? (
        <PropertyRow label="Quadro" icon={<Layers />}>
          <PropertySelect
            value={tipoLinked === 'quadro' && linkedSerie ? linkedSerie.id : ''}
            onChange={event => aplicarSerie(event.target.value || seriePrincipal.id)}
            className={emptySelect(tipoLinked === 'quadro' ? linkedSerie?.id : null)}
          >
            <option value="">Sem quadro</option>
            {quadrosDaSerie.map(quadro => (
              <option key={quadro.id} value={quadro.id}>{quadro.name}</option>
            ))}
          </PropertySelect>
        </PropertyRow>
      ) : null}

      {caminhoSerie && caminhoSerie.includes(' · ') ? (
        <Text variant="meta" as="p" className="px-1 text-[var(--text-secondary)]">
          {caminhoSerie}
        </Text>
      ) : null}

      {escopoTemp ? (
        <PropertyRow label="Temporada" icon={<Layers />}>
          <PropertySelect
            value={draft.temporadaId ?? ''}
            onChange={event => onChange({ temporadaId: event.target.value || null })}
            className={emptySelect(draft.temporadaId)}
          >
            <option value="">Sem temporada</option>
            {tempsDoEscopo.map(temp => (
              <option key={temp.id} value={temp.id}>{temp.nome}</option>
            ))}
            {temporadaFora && draft.temporadaId ? (
              <option value={draft.temporadaId}>
                {temporadas.find(t => t.id === draft.temporadaId)?.nome ?? 'Outro escopo'} (reorganizar)
              </option>
            ) : null}
          </PropertySelect>
        </PropertyRow>
      ) : null}

      {temasField}

      <PropertyRow label="Pilar" icon={<Palette />}>
        <ColoredSelect
          value={pilarEfetivoId ?? ''}
          onChange={event => onChange(marcarEscolhaManual(draft, 'pilar', event.target.value || null))}
          empty={!pilarEfetivoId}
          dotColor={linkedPilar?.cor ?? null}
        >
          <option value="">{rotuloSemPilar}</option>
          {opcoesDePilar.map(pilar => (
            <option key={pilar.id} value={pilar.id}>
              {pilar.ativo ? pilar.nome : `${pilar.nome} (inativo)`}
            </option>
          ))}
        </ColoredSelect>
      </PropertyRow>

      {livrosField}

      <ContentEditorialAvancadoSection
        contentId={contentId}
        content={draft}
        series={series}
        temas={state.temas}
        onFluxoChange={fluxo => onChange({ fluxoProducao: fluxo })}
      />

      <PropertyRow label="Formato visual" icon={<ImageIcon />}>
        <PropertySelect
          value={draft.formatoVisual ?? ''}
          onChange={event => onChange({formatoVisual: event.target.value || null})}
          className={emptySelect(draft.formatoVisual)}
        >
          <option value="">Sem formato</option>
          {visualFormats.map(format => (
            <option key={format} value={format}>{getVisualFormatLabel(format)}</option>
          ))}
        </PropertySelect>
      </PropertyRow>

      <PropertyRow label="Energia" icon={<Zap />}>
        <PropertySelect
          value={draft.energiaNecessaria ?? ''}
          onChange={event => onChange({energiaNecessaria: (event.target.value || null) as EnergiaNivel | null})}
          className={emptySelect(draft.energiaNecessaria)}
        >
          <option value="">Não definida</option>
          <option value="baixa">Baixa</option>
          <option value="média">Média</option>
          <option value="alta">Alta</option>
        </PropertySelect>
      </PropertyRow>

      <FuncaoEditorialFields
        draft={draft}
        serie={linkedSerie}
        onChange={onChange}
        variant="property"
      />

      <PropertyRow label="Janela" icon={<Sun />}>
        <ColoredSelect
          value={postingWindow?.id ?? ''}
          onChange={event => {
            const windowId = event.target.value as PostingWindowId | '';
            const window = POSTING_WINDOWS.find(item => item.id === windowId);
            onChange({publishTime: window?.defaultTime ?? null});
          }}
          empty={!postingWindow}
          dotColor={postingWindow?.color ?? null}
        >
          <option value="">Selecionar janela…</option>
          {POSTING_WINDOWS.map(window => (
            <option key={window.id} value={window.id}>
              {window.label}
            </option>
          ))}
        </ColoredSelect>
      </PropertyRow>

      {mobileSummary ? null : (
      <StatusPropertyRow
        status={draft.status}
        publishDate={draft.publishDate}
        postedAt={draft.postedAt ?? null}
        allowedStatuses={allowedStatuses}
        onStatusChange={status => onChange({status})}
      />
      )}
    </PropertySection>
  );

  const scheduleSection = (
    <PropertySection label="Agendamento">
      <PropertyRow label="Gravação" icon={<Video />}>
        <PropertyDatePicker
          value={draft.recordingDate ? draft.recordingDate.slice(0, 10) : null}
          onChange={date => onChange({recordingDate: toIsoDate(date)})}
        />
      </PropertyRow>

      {hidePublishSchedule || mobileSummary ? null : (
        <PropertyRow label="Publicação" icon={<CalendarClock />}>
          <PropertyDatePicker
            value={publishDateOnly || null}
            onChange={mudarPublicacao}
          />
        </PropertyRow>
      )}

      {publishDateOnly && !hidePublishSchedule ? (
        <PropertyRow label="Hora" icon={<Clock />}>
          <PropertyInput
            type="time"
            value={draft.publishTime ?? ''}
            onChange={event => onChange({publishTime: event.target.value || null})}
            className={draft.publishTime ? '' : 'property-row-value--empty'}
          />
        </PropertyRow>
      ) : null}
    </PropertySection>
  );

  const notesSection = (
    <PropertySection label="Observações">
      <div className="stack-sm">
        <PropertyTextarea
          value={draft.notes ?? ''}
          onChange={event => onChange({notes: event.target.value.slice(0, NOTES_MAX)})}
          className="w-full"
          placeholder="Ex.: link dos arquivos, instruções de edição, capa, cortes"
        />
        <TextCount value={draft.notes ?? ''} limit={NOTES_MAX} />
      </div>
    </PropertySection>
  );

  const avisoTrocaSerie = (
    <AvisoTrocaSerieModal
      open={seriePendenteId !== undefined}
      onConfirm={() => {
        aplicarSerie(seriePendenteId ?? null);
        setSeriePendenteId(undefined);
      }}
      onCancel={() => setSeriePendenteId(undefined)}
    />
  );

  if (layout === 'form') {
    return (
      <>
      {avisoTrocaSerie}
      <aside className={cn('cms-panel flex flex-col gap-4 p-4', className)}>
        <div className="flex flex-col gap-1">
          <Text variant="label" as="span" className="text-[var(--text-secondary)]" aria-hidden>Pilar</Text>
          <TagSelect
            label="Pilar"
            hideLabel
            id="content-form-pilar"
            maxSelections={1}
            placeholder="Selecionar pilar…"
            values={pilarEfetivoId ? [pilarEfetivoId] : []}
            onChange={values => onChange(marcarEscolhaManual(draft, 'pilar', values[0] ?? null))}
            options={pilarTagOptions}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Text variant="label" as="span" className="text-[var(--text-secondary)]" aria-hidden>Série</Text>
          <TagSelect
            label="Série"
            hideLabel
            id="content-form-serie"
            maxSelections={1}
            placeholder="Selecionar série…"
            values={seriePrincipal ? [seriePrincipal.id] : []}
            onChange={values => pedirTrocaSerie(values[0] ?? null)}
            options={seriesPrincipais.map(serie => ({value: serie.id, label: serie.name}))}
          />
        </div>
        {seriePrincipal && quadrosDaSerie.length > 0 ? (
          <div className="flex flex-col gap-1">
            <Text variant="label" as="span" className="text-[var(--text-secondary)]" aria-hidden>Quadro</Text>
            <TagSelect
              label="Quadro"
              hideLabel
              id="content-form-quadro"
              maxSelections={1}
              placeholder="Sem quadro"
              values={tipoLinked === 'quadro' && linkedSerie ? [linkedSerie.id] : []}
              onChange={values => aplicarSerie(values[0] || seriePrincipal.id)}
              options={quadrosDaSerie.map(quadro => ({value: quadro.id, label: quadro.name}))}
            />
          </div>
        ) : null}

        {temasField}

        {livrosField}

      <ContentEditorialAvancadoSection
        contentId={contentId}
        content={draft}
        series={series}
        temas={state.temas}
        onFluxoChange={fluxo => onChange({ fluxoProducao: fluxo })}
      />

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Text variant="label" as="span" className="text-[var(--text-secondary)]" aria-hidden>Formato visual</Text>
            <SelectField
              block
              ariaLabel="Formato visual"
              value={draft.formatoVisual ?? ''}
              onChange={value => onChange({formatoVisual: value || null})}
              options={[
                {value: '', label: 'Sem formato'},
                ...visualFormats.map(format => ({value: format, label: getVisualFormatLabel(format)})),
              ]}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Text variant="label" as="span" className="text-[var(--text-secondary)]" aria-hidden>Energia</Text>
            <SelectField
              block
              ariaLabel="Energia"
              value={draft.energiaNecessaria ?? ''}
              onChange={value => onChange({energiaNecessaria: (value || null) as EnergiaNivel | null})}
              options={[
                {value: '', label: 'Não definida'},
                {value: 'baixa', label: 'Baixa'},
                {value: 'média', label: 'Média'},
                {value: 'alta', label: 'Alta'},
              ]}
            />
          </div>
        </div>

        <FuncaoEditorialFields
          draft={draft}
          serie={linkedSerie}
          onChange={onChange}
          variant="form"
          formInputClass={formInputClass}
        />

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <Text variant="label" as="span" className="text-[var(--text-secondary)]">Gravação</Text>
            <PropertyDatePicker
              variant="field"
              value={draft.recordingDate ? draft.recordingDate.slice(0, 10) : null}
              onChange={date => onChange({recordingDate: toIsoDate(date)})}
            />
          </div>
          {hidePublishSchedule ? null : (
            <div className="flex flex-col gap-1">
              <Text variant="label" as="span" className="text-[var(--text-secondary)]">Publicação</Text>
              <PropertyDatePicker
                variant="field"
                value={publishDateOnly || null}
                onChange={mudarPublicacao}
              />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <Text variant="label" as="span" className="text-[var(--text-secondary)]">Observações</Text>
          <textarea
            value={draft.notes ?? ''}
            onChange={event => onChange({notes: event.target.value.slice(0, NOTES_MAX)})}
            className={cn(formInputClass, 'min-h-[88px] resize-none')}
            placeholder="Ex.: link dos arquivos, instruções de edição, capa, cortes"
          />
        </div>

        {linkedSerie ? (
          <button
            type="button"
            onClick={() => navigate('/series/' + linkedSerie.id)}
            className="flex items-center justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-color)] px-3 py-2 text-left t-secondary text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            <span className="truncate">{linkedSerie.name}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" />
          </button>
        ) : null}
      </aside>
      </>
    );
  }

  if (variant === 'cards') {
    return (
      <>
      {avisoTrocaSerie}
      <aside
        className={cn(
          sectionsOpen
            ? 'grid items-start gap-3 md:grid-cols-2 xl:grid-cols-4'
            : 'flex flex-col gap-3',
          className,
        )}
      >
        <Surface variant="outlined" padding="md" className="stack-md">
          <RoteiroField label="Status" icon={<ListChecks className="h-3.5 w-3.5" />}>
            <ContentStatusField
              status={draft.status}
              publishDate={draft.publishDate}
              postedAt={draft.postedAt ?? null}
              allowedStatuses={allowedStatuses}
              onStatusChange={status => onChange({status})}
            />
          </RoteiroField>
          <div className="flex flex-wrap gap-2">
            <Badge variant="neutral">{linkedSerie?.name ?? 'Sem série'}</Badge>
            <Badge variant="tag">{linkedPilar?.nome ?? 'Sem pilar'}</Badge>
          </div>
          {temasField}
        </Surface>

        <AsideAccordion id="properties" title="Propriedades" openId={openSection} onToggle={toggleSection} alwaysOpen={sectionsOpen}>
          <RoteiroField label="Série" icon={<Layers className="h-3.5 w-3.5" />}>
            <RoteiroSelect
              value={draft.seriesId ?? ''}
              onChange={event => pedirTrocaSerie(event.target.value || null)}
            >
              <option value="">Selecionar série…</option>
              {series.map(serie => (
                <option key={serie.id} value={serie.id}>
                  {serie.name}
                </option>
              ))}
            </RoteiroSelect>
          </RoteiroField>

          <RoteiroField label="Pilar" icon={<Target className="h-3.5 w-3.5" />}>
            <RoteiroSelect
              value={pilarEfetivoId ?? ''}
              onChange={event => onChange(marcarEscolhaManual(draft, 'pilar', event.target.value || null))}
              dotColor={linkedPilar?.cor ?? null}
            >
              <option value="">{rotuloSemPilar}</option>
              {opcoesDePilar.map(pilar => (
                <option key={pilar.id} value={pilar.id}>
                  {pilar.ativo ? pilar.nome : `${pilar.nome} (inativo)`}
                </option>
              ))}
            </RoteiroSelect>
          </RoteiroField>

          {livrosField}

      <ContentEditorialAvancadoSection
        contentId={contentId}
        content={draft}
        series={series}
        temas={state.temas}
        onFluxoChange={fluxo => onChange({ fluxoProducao: fluxo })}
      />

          <RoteiroField label="Formato visual" icon={<ImageIcon className="h-3.5 w-3.5" />}>
            <RoteiroSelect
              value={draft.formatoVisual ?? ''}
              onChange={event => onChange({formatoVisual: event.target.value || null})}
            >
              <option value="">Sem formato</option>
              {visualFormats.map(format => (
                <option key={format} value={format}>{getVisualFormatLabel(format)}</option>
              ))}
            </RoteiroSelect>
          </RoteiroField>

          <RoteiroField label="Energia" icon={<Zap className="h-3.5 w-3.5" />}>
            <RoteiroSelect
              value={draft.energiaNecessaria ?? ''}
              onChange={event => onChange({energiaNecessaria: (event.target.value || null) as EnergiaNivel | null})}
            >
              <option value="">Não definida</option>
              <option value="baixa">Baixa</option>
              <option value="média">Média</option>
              <option value="alta">Alta</option>
            </RoteiroSelect>
          </RoteiroField>

          <FuncaoEditorialFields
            draft={draft}
            serie={linkedSerie}
            onChange={onChange}
            variant="cards"
          />

          <RoteiroField label="Janela" icon={<Sun className="h-3.5 w-3.5" />}>
            <RoteiroSelect
              value={postingWindow?.id ?? ''}
              onChange={event => {
                const windowId = event.target.value as PostingWindowId | '';
                const window = POSTING_WINDOWS.find(item => item.id === windowId);
                onChange({publishTime: window?.defaultTime ?? null});
              }}
              dotColor={postingWindow?.color ?? null}
            >
              <option value="">Selecionar janela…</option>
              {POSTING_WINDOWS.map(window => (
                <option key={window.id} value={window.id}>
                  {window.label}
                </option>
              ))}
            </RoteiroSelect>
          </RoteiroField>
          {herancaSection}
        </AsideAccordion>

        <AsideAccordion id="schedule" title="Agendamento" openId={openSection} onToggle={toggleSection} alwaysOpen={sectionsOpen}>
          <RoteiroField label="Gravação" icon={<Video className="h-3.5 w-3.5" />}>
            <PropertyDatePicker
              variant="field"
              className="border-transparent bg-transparent hover:bg-[var(--bg-hover)] focus:border-[var(--border-color)]"
              value={draft.recordingDate ? draft.recordingDate.slice(0, 10) : null}
              onChange={date => onChange({recordingDate: toIsoDate(date)})}
            />
          </RoteiroField>

          {hidePublishSchedule ? null : (
            <RoteiroField label="Publicação" icon={<CalendarClock className="h-3.5 w-3.5" />}>
              <PropertyDatePicker
                variant="field"
                className="border-transparent bg-transparent hover:bg-[var(--bg-hover)] focus:border-[var(--border-color)]"
                value={publishDateOnly || null}
                onChange={mudarPublicacao}
              />
            </RoteiroField>
          )}

          {publishDateOnly && !hidePublishSchedule ? (
            <>
              <RoteiroField label="Hora" icon={<Clock className="h-3.5 w-3.5" />}>
                <input
                  type="time"
                  value={draft.publishTime ?? ''}
                  onChange={event => onChange({publishTime: event.target.value || null})}
                  className={quietFieldClass}
                />
              </RoteiroField>
              <PostingTimeSuggestions
                date={publishDateOnly}
                selectedTime={draft.publishTime ?? ''}
                postingTimeEntries={state.postingTimeEntries}
                platforms={state.platforms}
                pilar={linkedPilar}
                onSelect={time => onChange({publishTime: time})}
              />
            </>
          ) : null}
        </AsideAccordion>

        <AsideAccordion id="notes" title="Observações" openId={openSection} onToggle={toggleSection} alwaysOpen={sectionsOpen}>
          <textarea
            value={draft.notes ?? ''}
            onChange={event => onChange({notes: event.target.value.slice(0, NOTES_MAX)})}
            className={cn(quietFieldClass, 'min-h-[100px] resize-none bg-[var(--bg-hover)]')}
            placeholder="Ex.: link dos arquivos, instruções de edição, capa, cortes"
          />
          <TextCount value={draft.notes ?? ''} limit={NOTES_MAX} />
        </AsideAccordion>
      </aside>
      </>
    );
  }

  const fichaRestante = (
    <>
      {propertiesSection}
      <ProntoParaPublicarToggle
        draft={{
          status: draft.status,
          recordedAt: draft.recordedAt ?? null,
          postedAt: draft.postedAt ?? null,
          edicaoConcluidaEm: draft.edicaoConcluidaEm ?? null,
          edicaoDispensada: draft.edicaoDispensada,
          writingMode: draft.writingMode,
          formatoVisual: draft.formatoVisual,
          versaoVigente: draft.versaoVigente,
        }}
        onChange={onChange}
      />
      {herancaSection}
      {contentId ? (
        <PropertySection label="Conteúdos relacionados">
          <RelacionadosSection
            contentId={contentId}
            draft={{
              title: draft.title,
              origemConteudoId: draft.origemConteudoId ?? null,
              tipoDerivacao: draft.tipoDerivacao ?? null,
              dependeDaOrigem: draft.dependeDaOrigem ?? false,
            }}
            onChange={onChange}
            compact
          />
        </PropertySection>
      ) : null}
      {scheduleSection}

      {publishDateOnly && !hidePublishSchedule ? (
        <>
          <PostingTimeSuggestions
            date={publishDateOnly}
            selectedTime={draft.publishTime ?? ''}
            postingTimeEntries={state.postingTimeEntries}
            platforms={state.platforms}
            pilar={linkedPilar}
            onSelect={time => onChange({publishTime: time})}
          />
          {linkedPilar && pilarPostingPreview.length === 0 ? (
            <Text variant="meta" className="text-[var(--text-tertiary)]">
              Nenhum horário do pilar cruza com os horários configurados neste dia.
            </Text>
          ) : null}
        </>
      ) : null}

      {notesSection}

      {linkedSerie ? (
        <PropertySection label="Vínculos">
          <PropertyRow
            label="Central da série"
            icon={<ExternalLink />}
            onClick={() => navigate('/series/' + linkedSerie.id)}
          >
            <span className="min-w-0 truncate">{linkedSerie.name}</span>
          </PropertyRow>
        </PropertySection>
      ) : null}
    </>
  );

  if (mobileSummary) {
    const showRoteiroTab = mobileTab === 'all' || mobileTab === 'roteiro';
    const showPublicacaoTab = mobileTab === 'all' || mobileTab === 'publicacao';
    const serieOptions = [
      {value: '', label: 'Selecionar série'},
      ...seriesPrincipais.map(serie => ({value: serie.id, label: serie.name})),
    ];

    return (
      <>
        {avisoTrocaSerie}
        <div className="stack-md">
          {showRoteiroTab ? (
            <>
              <div>
                <Text variant="eyebrow" as="p" className="mb-1 text-[var(--text-tertiary)]">
                  Fluxo de trabalho
                </Text>
                <div className="divide-y divide-[var(--border-color)]">
                  <div className="flex min-h-12 items-center justify-between gap-3 py-1">
                    <Text variant="secondary" as="span" className="text-[var(--text-primary)]">
                      Etapa
                    </Text>
                    <div className="w-[58%] max-w-[14rem]">
                      <ContentStatusField
                        boxed
                        status={draft.status}
                        publishDate={draft.publishDate}
                        postedAt={draft.postedAt ?? null}
                        allowedStatuses={allowedStatuses}
                        onStatusChange={status => onChange({status})}
                      />
                    </div>
                  </div>
                  {mobileDraftRow ? (
                    <div className="flex min-h-12 items-center justify-between gap-3 py-1">
                      {mobileDraftRow}
                    </div>
                  ) : null}
                </div>
              </div>

              <div>
                <Text variant="eyebrow" as="p" className="mb-1 text-[var(--text-tertiary)]">
                  Classificação
                </Text>
                <div className="flex min-h-12 items-center justify-between gap-3 py-1">
                  <Text variant="secondary" as="span" className="text-[var(--text-primary)]">
                    Série
                  </Text>
                  <div className="w-[58%] max-w-[14rem]">
                    <SelectField
                      block
                      ariaLabel="Série"
                      value={seriePrincipal?.id ?? ''}
                      onChange={value => pedirTrocaSerie(value || null)}
                      options={serieOptions}
                    />
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--border-color)] border-t border-[var(--border-color)]">
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-1 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]">
                    <Text variant="bodyStrong" as="span">
                      Organização
                    </Text>
                    <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="stack-md pb-3 pt-2">
                    {fichaRestante}
                  </div>
                </details>

                {mobileTextFormatting ? (
                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-1 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]">
                      <Text variant="bodyStrong" as="span">
                        Formatação do texto
                      </Text>
                      <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="stack-sm pb-3 pt-1">
                      {mobileTextFormatting}
                    </div>
                  </details>
                ) : null}
              </div>
            </>
          ) : null}

          {showPublicacaoTab && !hidePublishSchedule ? (
            <div className="stack-sm">
              <Text variant="eyebrow" as="p" className="text-[var(--text-tertiary)]">
                Planejamento
              </Text>
              <div className="flex min-h-12 items-center justify-between gap-3 py-1">
                <Text variant="secondary" as="span" className="text-[var(--text-primary)]">
                  Data de publicação
                </Text>
                <div className="w-[58%] max-w-[14rem]">
                  <PropertyDatePicker
                    variant="field"
                    ariaLabel="Data de publicação"
                    placeholder="Selecionar data"
                    className="h-11 bg-[var(--bg-primary)] py-0"
                    value={publishDateOnly || null}
                    onChange={mudarPublicacao}
                  />
                </div>
              </div>
              <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                A data é planejamento; não altera automaticamente a etapa.
              </Text>
            </div>
          ) : showPublicacaoTab && hidePublishSchedule ? (
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
              A data e os horários de publicação já estão disponíveis na aba Publicação.
            </Text>
          ) : null}
        </div>
      </>
    );
  }

  if (variant === 'inspector' && !mobileSummary) {
    const funcaoAtual = resolveFuncao(draft, linkedSerie);
    const contaNaGradeAtual = draft.contaNaGrade !== false;
    return (
      <>
        {avisoTrocaSerie}
        <Surface
          as="aside"
          variant="outlined"
          padding="none"
          aria-label="Propriedades do conteúdo"
          className={cn('min-w-0 bg-[var(--bg-elevated)]', className)}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-color)] px-4 py-3.5">
            <Text variant="sectionTitle" as="h2">Propriedades</Text>
            <SlidersHorizontal className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
          </div>

          <InspectorGroup title="Identidade editorial" defaultOpen={false}>
            <InspectorRow label="Série / Quadro" icon={<Layers />}>
              <div className="flex items-center gap-1.5">
                <div className="min-w-0 flex-1">
                  <InspectorSelect
                    ariaLabel="Série / Quadro"
                    value={seriePrincipal?.id ?? ''}
                    onChange={val => pedirTrocaSerie(val || null)}
                  >
                    <option value="">Sem série</option>
                    {seriesPrincipais.map(serie => (
                      <option key={serie.id} value={serie.id}>
                        {serie.name}
                      </option>
                    ))}
                  </InspectorSelect>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/series?nova=serie')}
                  aria-label="Criar nova série"
                  title="Criar nova série"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-tertiary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                >
                  <Plus className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </InspectorRow>

            {seriePrincipal && quadrosDaSerie.length > 0 ? (
              <InspectorRow label="Quadro" icon={<Layers />}>
                <InspectorSelect
                  ariaLabel="Quadro"
                  value={tipoLinked === 'quadro' && linkedSerie ? linkedSerie.id : ''}
                  onChange={val => aplicarSerie(val || seriePrincipal.id)}
                >
                  <option value="">Sem quadro</option>
                  {quadrosDaSerie.map(quadro => (
                    <option key={quadro.id} value={quadro.id}>{quadro.name}</option>
                  ))}
                </InspectorSelect>
              </InspectorRow>
            ) : null}

            {escopoTemp ? (
              <InspectorRow label="Temporada" icon={<Layers />}>
                <InspectorSelect
                  ariaLabel="Temporada"
                  value={draft.temporadaId ?? ''}
                  onChange={val => onChange({ temporadaId: val || null })}
                >
                  <option value="">Sem temporada</option>
                  {tempsDoEscopo.map(temp => (
                    <option key={temp.id} value={temp.id}>{temp.nome}</option>
                  ))}
                  {temporadaFora && draft.temporadaId ? (
                    <option value={draft.temporadaId}>
                      {temporadas.find(t => t.id === draft.temporadaId)?.nome ?? 'Outro escopo'} (reorganizar)
                    </option>
                  ) : null}
                </InspectorSelect>
              </InspectorRow>
            ) : null}

            <div className="pt-1 stack-sm">
              <div className="stack-xs">
                <Text variant="meta" as="span" className="text-[var(--text-secondary)]">Temas</Text>
                <TemaField
                  temaIds={draft.temaIds ?? []}
                  linkedObraIds={linkedObraIds}
                  onChange={temaIds => onChange({temaIds})}
                  selectProps={{
                    hideLabel: true,
                    placeholder: 'Adicionar tema...',
                  }}
                />
              </div>
              <div className="stack-xs">
                <Text variant="meta" as="span" className="text-[var(--text-secondary)]">Mídias citadas</Text>
                <LivroMultiSelect
                  livroIds={draft.livroIds}
                  bibliotecaItemId={draft.bibliotecaItemId}
                  bibliotecaItems={state.bibliotecaItems}
                  onChange={onChange}
                  selectProps={{
                    hideLabel: true,
                    searchable: true,
                    placeholder: 'Escolher na biblioteca...',
                  }}
                />
              </div>
            </div>
          </InspectorGroup>

          <InspectorGroup title="Estratégia de conteúdo" defaultOpen={false}>
            <div className="stack-xs">
              <InspectorRow label="Pilar" icon={<Palette />}>
                <InspectorSelect
                  ariaLabel="Pilar"
                  value={pilarEfetivoId ?? ''}
                  onChange={val => onChange(marcarEscolhaManual(draft, 'pilar', val || null))}
                >
                  <option value="">{rotuloSemPilar}</option>
                  {opcoesDePilar.map(pilar => (
                    <option key={pilar.id} value={pilar.id}>
                      {pilar.ativo ? pilar.nome : `${pilar.nome} (inativo)`}
                    </option>
                  ))}
                </InspectorSelect>
              </InspectorRow>
              {pilarOrigemBadge ? (
                <div className="pl-[7.75rem]">
                  <HerancaOrigemBadge
                    origem={pilarOrigemBadge}
                    canRestore={Boolean(draft.seriesId && !draft.classificacaoCongeladaEm)}
                    onRestore={() => onChange({pilarId: null, pilarOrigem: 'herdada'})}
                  />
                </div>
              ) : null}
            </div>

            <InspectorRow label="Formato visual" icon={<ImageIcon />}>
              <InspectorSelect
                ariaLabel="Formato visual"
                value={draft.formatoVisual ?? ''}
                onChange={val => onChange({formatoVisual: val || null})}
              >
                <option value="">Sem formato</option>
                {visualFormats.map(format => (
                  <option key={format} value={format}>{getVisualFormatLabel(format)}</option>
                ))}
              </InspectorSelect>
            </InspectorRow>

            <InspectorRow label="Energia" icon={<Zap />}>
              <InspectorSelect
                ariaLabel="Energia"
                value={draft.energiaNecessaria ?? ''}
                onChange={val => onChange({energiaNecessaria: (val || null) as EnergiaNivel | null})}
              >
                <option value="">Não definida</option>
                <option value="baixa">Baixa</option>
                <option value="média">Média</option>
                <option value="alta">Alta</option>
              </InspectorSelect>
            </InspectorRow>

            <div className="stack-xs">
              <InspectorRow label="Objetivo" icon={<Target />}>
                <InspectorSelect
                  ariaLabel="Objetivo"
                  value={funcaoAtual.funcao ?? ''}
                  onChange={val => {
                    const chosen = isFuncaoEditorial(val) ? val : null;
                    onChange({
                      funcao: chosen,
                      funcaoOrigem: chosen ? 'escolhida' : null,
                    });
                  }}
                >
                  <option value="">Não definido</option>
                  {FUNCOES.map(f => (
                    <option key={f} value={f}>{FUNCAO_LABELS[f]}</option>
                  ))}
                </InspectorSelect>
              </InspectorRow>
              {funcaoOrigemBadge ? (
                <div className="pl-[7.75rem]">
                  <HerancaOrigemBadge
                    origem={funcaoOrigemBadge}
                    canRestore={Boolean(draft.seriesId && !draft.classificacaoCongeladaEm)}
                    onRestore={() => onChange({funcao: null, funcaoOrigem: 'herdada'})}
                  />
                </div>
              ) : null}
            </div>

            <InspectorRow label="Metas" icon={<Check />}>
              <label className="inline-flex cursor-pointer items-center gap-2 t-secondary text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={contaNaGradeAtual}
                  onChange={event =>
                    onChange({
                      contaNaGrade: event.target.checked,
                      contaNaGradeOrigem: 'manual',
                    })
                  }
                  className="h-4 w-4 rounded-[var(--radius-sm)] accent-[var(--brand-accent-strong)]"
                />
                <span>Conta nas metas</span>
              </label>
            </InspectorRow>

            <InspectorRow label="Janela" icon={<Clock />}>
              <InspectorSelect
                ariaLabel="Janela"
                value={postingWindow?.id ?? ''}
                onChange={val => {
                  const windowId = val as PostingWindowId | '';
                  const window = POSTING_WINDOWS.find(item => item.id === windowId);
                  onChange({publishTime: window?.defaultTime ?? null});
                }}
              >
                <option value="">Selecionar janela...</option>
                {POSTING_WINDOWS.map(window => (
                  <option key={window.id} value={window.id}>
                    {window.label}
                  </option>
                ))}
              </InspectorSelect>
            </InspectorRow>
          </InspectorGroup>

          <InspectorGroup title="Herança da série" defaultOpen={false}>
            {linhasDeHeranca.length > 0 ? (
              <div className="stack-xs">
                {linhasDeHeranca.map(linha => (
                  <Text key={linha.campo} variant="meta" as="p" className="text-[var(--text-secondary)]">
                    <span className="text-[var(--text-primary)]">{linha.rotulo}: {linha.valor}</span> · {linha.origem}
                  </Text>
                ))}
              </div>
            ) : (
              <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                Nenhuma herança ativa neste conteúdo.
              </Text>
            )}
            {linkedSerie ? (
              <PropertyRow
                label="Central da série"
                icon={<ExternalLink />}
                onClick={() => navigate('/series/' + linkedSerie.id)}
              >
                <span className="min-w-0 truncate">{linkedSerie.name}</span>
              </PropertyRow>
            ) : null}
          </InspectorGroup>

          <InspectorGroup title="Agendamento e produção" defaultOpen={false}>
            <ProntoParaPublicarToggle
              draft={{
                status: draft.status,
                recordedAt: draft.recordedAt ?? null,
                postedAt: draft.postedAt ?? null,
                edicaoConcluidaEm: draft.edicaoConcluidaEm ?? null,
                edicaoDispensada: draft.edicaoDispensada,
                writingMode: draft.writingMode,
                formatoVisual: draft.formatoVisual,
                versaoVigente: draft.versaoVigente,
              }}
              onChange={onChange}
            />

            <InspectorRow label="Status" icon={<Check />}>
              <SelectMenu
                value={statusWithReviewStage(draft.status, isReviewStageEnabled(state.preferences))}
                onChange={status => onChange({status})}
                options={allowedStatuses.map(status => ({value: status, label: status}))}
                ariaLabel="Status"
                triggerClassName="inline-flex min-h-8 items-center rounded-[var(--radius-sm)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              >
                <Badge variant="status" status={getDisplayStatus({status: draft.status, publishDate: draft.publishDate, postedAt: draft.postedAt ?? null})}>
                  {getDisplayStatus({status: draft.status, publishDate: draft.publishDate, postedAt: draft.postedAt ?? null})}
                </Badge>
              </SelectMenu>
            </InspectorRow>

            <InspectorRow label="Gravação" icon={<Video />}>
              <PropertyDatePicker
                variant="field"
                ariaLabel="Data de gravação"
                placeholder="Selecionar..."
                className="min-h-9 border-transparent bg-[var(--bg-hover)] py-1.5"
                value={draft.recordingDate ? draft.recordingDate.slice(0, 10) : null}
                onChange={date => onChange({recordingDate: toIsoDate(date)})}
              />
            </InspectorRow>

            {!hidePublishSchedule ? (
              <InspectorRow label="Publicação" icon={<CalendarClock />}>
                <PropertyDatePicker
                  variant="field"
                  ariaLabel="Data de publicação"
                  placeholder="Selecionar..."
                  className="min-h-9 border-transparent bg-[var(--bg-hover)] py-1.5"
                  value={publishDateOnly || null}
                  onChange={mudarPublicacao}
                />
              </InspectorRow>
            ) : null}

            {publishDateOnly && !hidePublishSchedule ? (
              <>
                <InspectorRow label="Hora" icon={<Clock />}>
                  <PropertyInput
                    type="time"
                    value={draft.publishTime ?? ''}
                    onChange={event => onChange({publishTime: event.target.value || null})}
                    className={cn('min-h-9 rounded-[var(--radius-input)] bg-[var(--bg-hover)] px-3', !draft.publishTime && 'property-row-value--empty')}
                  />
                </InspectorRow>
                <PostingTimeSuggestions
                  date={publishDateOnly}
                  selectedTime={draft.publishTime ?? ''}
                  postingTimeEntries={state.postingTimeEntries}
                  platforms={state.platforms}
                  pilar={linkedPilar}
                  onSelect={time => onChange({publishTime: time})}
                />
              </>
            ) : null}

            <div className="pt-1 stack-xs">
              <Text variant="meta" as="label" className="text-[var(--text-secondary)]">
                Observações
              </Text>
              <PropertyTextarea
                value={draft.notes ?? ''}
                onChange={event => onChange({notes: event.target.value.slice(0, NOTES_MAX)})}
                className="w-full"
                placeholder="Links, instruções de edição, capa, cortes..."
              />
              <div className="flex justify-end">
                <TextCount value={draft.notes ?? ''} limit={NOTES_MAX} />
              </div>
            </div>
          </InspectorGroup>

          {contentId ? (
            <InspectorGroup title="Conteúdos relacionados" defaultOpen={false}>
              <RelacionadosSection
                contentId={contentId}
                draft={{
                  title: draft.title,
                  origemConteudoId: draft.origemConteudoId ?? null,
                  tipoDerivacao: draft.tipoDerivacao ?? null,
                  dependeDaOrigem: draft.dependeDaOrigem ?? false,
                }}
                onChange={onChange}
                compact
              />
            </InspectorGroup>
          ) : null}
        </Surface>
      </>
    );
  }

  return (
    <>
      {avisoTrocaSerie}
      <aside className={cn('flex flex-col', compact ? 'gap-[var(--space-lg)]' : 'gap-6', className)}>
        {showTitle ? (
          <input
            value={draft.title}
            onChange={event => onChange({title: event.target.value})}
            className="content-operational-title t-page-title w-full border-0 bg-transparent p-0 outline-none placeholder:text-[var(--text-tertiary)]"
            placeholder="Título do roteiro"
          />
        ) : null}

        {fichaRestante}
      </aside>
    </>
  );
}
