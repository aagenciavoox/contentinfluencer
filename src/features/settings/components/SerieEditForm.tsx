import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
} from 'lucide-react';
import { Ajuda } from '../../../components/ui/Ajuda';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { ChoiceChips } from '../../../components/ui/ChoiceChips';
import { MultiFilterChips } from '../../../components/ui/MultiFilterChips';
import { Surface } from '../../../components/ui/Surface';
import { SelectField } from '../../../components/ui/SelectField';
import { Text } from '../../../components/ui/Text';
import { ToggleRow } from '../../../components/ui/ToggleSwitch';
import { ConfirmModal } from '../../../components/feedback/modals/ConfirmModal';
import type { EstadoEditorial } from '../../../lib/databaseTypes';
import { CoverUploadField } from '../../library/components/CoverUploadField';
import {
  normalizeFormatoList,
  type Content,
  type FuncaoPadraoSerie,
  type Pilar,
  type Platform,
  type Serie,
  type SerieTipoAgrupamento,
  type ModoSequenciaSerie,
} from '../../../lib/database';
import { inteiroNaoNegativo } from '../../../lib/inteiro';
import { SerieProductionMetricsPanel } from './SerieProductionMetricsPanel';
import { templateToHtml } from '../../contents/lib/seriesScriptTemplate';
import { cn } from '../../../lib/utils';
import { RedeChips } from '../../planejamento/components/RedeChips';
import { normalizarRedesPostIt } from '../../planejamento/lib/redesPostIt';
import { useUnsavedChangesRegistration } from '../../../hooks/useUnsavedChangesRegistration';
import { useNavigationBlocker } from '../../../lib/navigation/NavigationBlockerContext';
import { generateUUID } from '../../../utils/uuid';
import { EntityColorPicker } from './EntityColorPicker';
import { isSerieColorTaken } from '../lib/serieColors';
import {
  AJUDA_MODO_SEQUENCIA,
  lerModoSequencia,
  ROTULO_MODO_SEQUENCIA,
} from '../lib/modoSequencia';
import {
  acompanhaNoGeral,
  acompanhamentosDosEscopos,
  comAcompanhamentoGeral,
  linhasDeEscopo,
  linhasDeEscopoIguais,
  metasDosEscopos,
} from '../../editorial/lib/acompanhamento';
import { errosDaMeta, ID_META } from '../../editorial/lib/errosDaMeta';
import { PausasDaSerie } from '../../editorial/components/PausasDaSerie';
import { RegrasPorContaEFormato, rotuloDoEscopo } from '../../editorial/components/EditorDeRitmo';
import { CamposDaMeta } from '../../editorial/components/plano/CamposDaMeta';
import { OpenInfoNotice } from '../../editorial/components/OpenInfoNotice';
import { LegendaBaseField } from '../../editorial/components/legendas/LegendaBaseField';
import { LegendaVersaoField } from '../../editorial/components/legendas/LegendaVersaoField';
import { complementoDoRotulo, iconeDaConta, redeDaConta, rotuloConta } from '../../contas/lib/contas';
import { FORMATOS_DE_DESTINO, rotuloDoFormato } from '../../editorial/lib/publicacoes';
import type { FormatoEscolhidoNaPublicacao } from '../../../lib/databaseTypes';
import { PlatformIcon } from '../../../components/ui/PlatformIcon';
import {
  ENERGIA_LABELS,
  ENERGIA_NIVEIS,
} from '../../editorial/lib/editorialOptions';
import {
  DESCRICAO_MODO_PARTICIPACAO,
  MODOS_PARTICIPACAO,
  ROTULO_MODO_PARTICIPACAO,
  ROTULO_SITUACAO_SERIE,
  modoDaSerie,
  situacaoDaSerie,
  type ModoParticipacao,
} from '../../editorial/lib/estadoEditorial';
import { FORMATOS_VISUAIS_PADRAO } from '../../editorial/lib/formatosVisuais';
import { lerFrequencia } from '../../editorial/lib/frequenciaSerie';
import { fraseDaFrequencia, unidadeDaMeta } from '../../editorial/lib/metaDaOnda';
import { pilarPrincipalDaSerie } from '../../editorial/lib/pilarDaSerie';
import { getSerieOpenItems, type SerieOpenItemKey } from '../../editorial/lib/serieCompleteness';
import { filhosDaSerie } from '../../editorial/lib/serieArvore';
import { pilarEfetivoDaSerie } from '../lib/serieAgrupamento';
import { erroDoVinculo, opcoesDePai } from '../lib/serieHierarquia';
import { familiaTemFrequenciaColetiva, unidadesDaRegraDeOuro } from '../../editorial/lib/regraDeOuro';
import { AjudaDaRegraDeOuro } from '../../editorial/components/AjudaDaRegraDeOuro';
import { limiteRegraDeOuro } from '../../editorial/lib/avisosEditoriais';
import { FUNCAO_DESCRICOES, FUNCAO_LABELS, FUNCOES } from '../../editorial/lib/funcoes';
import { useAppContext } from '../../../context/AppContext';
import { QuadrosETemporadasSection } from './series-detail/QuadrosETemporadasSection';

const SERIE_DEFAULT_COR = '#6366f1';

const AJUDA_HIERARQUIA =
  'Família agrupa séries relacionadas; Série tem episódios e participação no planejamento; Quadro é um recorte sob demanda dentro de uma série.';

const NOME_DO_TIPO: Record<SerieTipoAgrupamento, { artigo: string; exemplo: string }> = {
  familia: { artigo: 'a família', exemplo: 'Ex.: Descomplicando' },
  serie: { artigo: 'a série', exemplo: 'Ex.: Descomplicando Branbran' },
  quadro: { artigo: 'o quadro', exemplo: 'Ex.: Cosmere sem TCC' },
};

function diaFrequencia(value: string | null | undefined): string {
  const candidato = value?.trim().slice(0, 10) ?? '';
  return /^\d{4}-\d{2}-\d{2}$/.test(candidato) ? candidato : '';
}

function unirOrientacoesIniciais(motivoSalvar?: string | null, motivoEnviar?: string | null): string {
  return [motivoSalvar?.trim(), motivoEnviar?.trim()].filter(Boolean).join('\n');
}

function formatarFrequenciaRecomendada(vezes: number | null, unidade: string): string | null {
  return fraseDaFrequencia(vezes, unidade);
}

function fraseLegendaDasContas(total: number, proprias: number): string {
  if (total === 0) return 'Cadastre uma conta para configurar legendas e hashtags.';
  const base = total - proprias;
  if (proprias === 0) {
    return total === 1 ? 'A conta usa a legenda-base.' : `As ${total} contas usam a legenda-base.`;
  }
  if (base === 0) {
    return total === 1 ? 'A conta tem legenda própria.' : `As ${total} contas têm legenda própria.`;
  }
  const baseFrase = base === 1 ? '1 conta usa a legenda-base' : `${base} contas usam a legenda-base`;
  const propriaFrase = proprias === 1 ? '1 tem legenda própria' : `${proprias} têm legenda própria`;
  return `${baseFrase}; ${propriaFrase}.`;
}

function limparHtmlModelo(html: string): string {
  return html
    .replace(/<\/p>\s*<p>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .trim();
}

type SecaoSerie = 'identidade' | 'direcao' | 'modelo' | 'estrutura' | 'ritmo' | 'destinos' | 'textos';

function CabecalhoSecao({ id, titulo, subtitulo }: { id: string; titulo: string; subtitulo: string }) {
  return (
    <div className="stack-xs">
      <Text variant="sectionTitle" as="h2">
        <span id={id}>{titulo}</span>
      </Text>
      <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
        {subtitulo}
      </Text>
    </div>
  );
}

const CAMPO_DA_PENDENCIA: Record<SerieOpenItemKey, { secao: SecaoSerie; id: string }> = {
  frequencia: { secao: 'ritmo', id: 'serie-freq-quantidade' },
  formato: { secao: 'destinos', id: 'serie-formatos' },
  pilar: { secao: 'identidade', id: 'serie-pilar' },
  funcao: { secao: 'identidade', id: 'serie-objetivo' },
  energia: { secao: 'modelo', id: 'serie-esforco' },
};

function focarElemento(elementId: string) {
  window.requestAnimationFrame(() => {
    const node = document.getElementById(elementId);
    if (!node) return;
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (node instanceof HTMLElement) node.focus({ preventScroll: true });
  });
}

const FUNCAO_OPTIONS: Array<{ value: FuncaoPadraoSerie; label: string; description: string }> = [
  ...FUNCOES.map(value => ({
    value,
    label: FUNCAO_LABELS[value],
    description: FUNCAO_DESCRICOES[value],
  })),
  { value: 'varia', label: 'Varia por roteiro', description: 'Cada roteiro escolhe o seu.' },
];

export type SerieEditChromeState = {
  isDirty: boolean;
  canSave: boolean;
  handleSave: () => void;
  handleCancel: () => void;
};

function FieldLabel({
  children,
  required,
  optional,
}: {
  children: React.ReactNode;
  required?: boolean;
  optional?: boolean;
}) {
  return (
    <Text variant="label" className="mb-1.5 block text-[var(--text-primary)]">
      {children}
      {required ? <span className="text-[var(--brand-accent-text)]"> *</span> : null}
      {optional ? <span className="font-normal text-[var(--text-tertiary)]"> · opcional</span> : null}
    </Text>
  );
}

function CollapsibleSection({
  id,
  title,
  description,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  children: React.ReactNode;
}) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const toggle = () => {
    const next = !open;
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  return (
    <Surface id={id} variant="outlined" padding="lg" className="scroll-mt-28">
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="flex w-full items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
      >
        <div className="min-w-0 stack-xs">
          <Text variant="itemTitle">{title}</Text>
          {description ? (
            <Text variant="meta" className="text-[var(--text-secondary)]">
              {description}
            </Text>
          ) : null}
        </div>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform',
            open && 'rotate-180',
          )}
          aria-hidden
        />
      </button>
      {open ? (
        <div className="mt-4 border-t border-[var(--border-color)] pt-4 stack-lg">
          {children}
        </div>
      ) : null}
    </Surface>
  );
}

/** Várias escolhas em chips, mais um campo para um valor próprio. */
function MultiChoiceField({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = 'Outro formato…',
}: {
  id: string;
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  options: readonly string[];
  placeholder?: string;
}) {
  const [draft, setDraft] = useState('');
  const chips = normalizeFormatoList([...options, ...value]);
  const addDraft = () => {
    const next = draft.trim();
    if (!next) return;
    onChange(normalizeFormatoList([...value, next]));
    setDraft('');
  };
  return (
    <div className="stack-sm">
      <MultiFilterChips
        value={value}
        onChange={next => onChange(normalizeFormatoList(next))}
        options={chips.map(item => ({ id: item, label: item }))}
        ariaLabel={label}
      />
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={draft}
          placeholder={placeholder}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addDraft();
            }
          }}
          className={cn(inputClass, 'min-w-0 flex-1')}
        />
        <AppButton variant="secondary" size="sm" onClick={addDraft} disabled={!draft.trim()}>
          Adicionar
        </AppButton>
      </div>
    </div>
  );
}

function LinhaAjusteConta({
  contaId,
  icone,
  rotulo,
  detalhe,
  aberta,
  onToggle,
  legendaBase,
  versao,
  hashtags,
  onLegenda,
  onHashtags,
  onCopiar,
}: {
  contaId: string;
  icone: string;
  rotulo: string;
  detalhe?: string | null;
  aberta: boolean;
  onToggle: () => void;
  legendaBase: string;
  versao: string;
  hashtags: string;
  onLegenda: (valor: string | null) => void;
  onHashtags: (valor: string) => void;
  onCopiar: (valor: string) => void;
}) {
  const propria = versao.trim().length > 0;
  const estado = propria ? 'Legenda própria' : hashtags.trim() ? 'Hashtags próprias' : 'Usa a legenda-base';
  return (
    <div className="border-b border-[var(--border-color)] py-3 last:border-b-0">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <PlatformIcon platform={icone} className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
          <div className="min-w-0 flex-1">
            <Text variant="bodyStrong" as="p" className="truncate">{rotulo}</Text>
            <Text variant="meta" as="p" className="truncate text-[var(--text-secondary)]">
              {detalhe ? `${detalhe} · ${estado}` : estado}
            </Text>
          </div>
        </div>
        <AppButton
          variant="ghost"
          size="sm"
          className="self-start sm:shrink-0"
          aria-expanded={aberta}
          aria-controls={`ajuste-conta-${contaId}`}
          onClick={onToggle}
        >
          {aberta ? 'Ocultar' : 'Personalizar'}
        </AppButton>
      </div>
      {aberta ? (
        <div id={`ajuste-conta-${contaId}`} className="mt-3 stack-md">
          <LegendaVersaoField
            id={`serie-legenda-${contaId}`}
            icone={icone}
            rotulo={rotulo}
            detalhe={detalhe}
            titulo="Legenda desta conta"
            estado={propria ? 'propria' : 'base'}
            texto={propria ? versao : legendaBase}
            baseVazia={!legendaBase.trim()}
            nomeDaBase="legenda-base da série"
            alcanceDaBase="Esta conta voltará a acompanhar a legenda-base da série."
            compact
            ocultarCabecalho
            onCriarPropria={() => onLegenda(legendaBase)}
            onEditar={valor => onLegenda(valor)}
            onVoltarParaBase={() => onLegenda(null)}
          />
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor={`serie-hashtags-${contaId}`}>
                <Text variant="meta" as="span" className="text-[var(--text-secondary)]">
                  {`Hashtags em ${rotulo}`}
                </Text>
              </label>
              <AppButton
                variant="secondary"
                size="xs"
                onClick={() => onCopiar(hashtags)}
                disabled={!hashtags.trim()}
                leftIcon={<Copy className="h-3.5 w-3.5" />}
                aria-label={`Copiar hashtags de ${rotulo}`}
              >
                Copiar
              </AppButton>
            </div>
            <textarea
              id={`serie-hashtags-${contaId}`}
              value={hashtags}
              onChange={event => onHashtags(event.target.value)}
              placeholder="#hashtag1 #hashtag2"
              rows={2}
              className={cn(inputClass, 'min-h-[60px] resize-y leading-relaxed')}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

const inputClass =
  'ds-input w-full rounded-[var(--radius-input)] border border-[var(--border-input)] bg-[var(--bg-secondary)] px-3 py-2 t-body text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]';

export function SerieEditForm({
  initial,
  tipo = 'serie',
  contas,
  pilares,
  series = [],
  contents = [],
  onSave,
  onCancel,
  onChromeChange,
  usedFormatoValues = [],
  showOpenInfoNotice = false,
  takenColors = [],
  lastEditLabel = null,
  inModal = false,
}: {
  initial: Partial<Serie>;
  /** Família, série ou quadro: define as seções e o vínculo aceito. */
  tipo?: SerieTipoAgrupamento;
  contas: Platform[];
  pilares: Pilar[];
  /** Catálogo para “Faz parte de”. */
  series?: readonly Serie[];
  contents?: Content[];
  onSave: (serie: Serie) => void;
  onCancel: () => void;
  onChromeChange?: (state: SerieEditChromeState) => void;
  usedFormatoValues?: Array<string | null | undefined>;
  showOpenInfoNotice?: boolean;
  takenColors?: readonly string[];
  lastEditLabel?: string | null;
  inModal?: boolean;
}) {
  const { state } = useAppContext();
  const [tentouSalvar, setTentouSalvar] = useState(false);
  const [avancadasAbertas, setAvancadasAbertas] = useState(false);
  const focoPendente = useRef<string | null>(null);
  const [contasAbertas, setContasAbertas] = useState<Record<string, boolean>>(() => {
    const aberto: Record<string, boolean> = {};
    for (const item of initial.plataformas ?? []) {
      if (item.legenda?.trim() || item.hashtags?.trim()) aberto[item.platformId] = true;
    }
    return aberto;
  });

  const frequenciaInicial = lerFrequencia({
    frequenciaRecomendada: initial.frequenciaRecomendada,
    minimo: initial.frequenciaMinimo,
    vezes: initial.frequenciaVezes,
    maximo: initial.frequenciaMaximo,
    unidade: initial.frequenciaUnidade,
    aPartirDe: initial.frequenciaAPartirDe,
  });
  const modoInicial: ModoParticipacao = tipo === 'quadro' ? 'sob-demanda' : modoDaSerie(initial);
  const familiaFreqInicial = tipo === 'familia' && familiaTemFrequenciaColetiva(initial);
  const estruturaInicial = (initial.estruturaRoteiro || initial.template || '').trim();
  const orientacoesIniciais = unirOrientacoesIniciais(initial.motivoSalvar, initial.motivoEnviar);

  const initialSnapshot = useRef({
    form: {
      id: initial.id || generateUUID(),
      userId: initial.userId || '',
      name: initial.name || '',
      template: initial.template || '',
      notes: initial.notes || '',
      slotPadrao: initial.slotPadrao || null,
      formatoVisualPadrao: normalizeFormatoList(initial.formatoVisualPadrao),
      estruturaRoteiro: estruturaInicial,
      cor: initial.cor || SERIE_DEFAULT_COR,
      capaUrl: initial.capaUrl || '',
      ativa: initial.ativa ?? true,
      modoParticipacao: modoInicial,
      familiaFrequenciaAtiva: familiaFreqInicial,
      frequenciaMinimo: initial.frequenciaMinimo != null ? String(initial.frequenciaMinimo) : '',
      frequenciaVezesStr: initial.frequenciaVezes != null
        ? String(initial.frequenciaVezes)
        : (frequenciaInicial.unidade !== 'sob-demanda' && frequenciaInicial.vezes != null ? String(frequenciaInicial.vezes) : ''),
      frequenciaMaximo: initial.frequenciaMaximo != null ? String(initial.frequenciaMaximo) : '',
      frequenciaUnidade: unidadeDaMeta(initial.frequenciaUnidade ?? (frequenciaInicial.unidade !== 'sob-demanda' ? frequenciaInicial.unidade : 'semana')),
      frequenciaAPartirDe: diaFrequencia(initial.frequenciaAPartirDe),
      funcaoPadrao: initial.funcaoPadrao || null,
      energiaPadrao: initial.energiaPadrao || null,
      pilarPrincipalId: pilarPrincipalDaSerie(initial),
      orientacoesEditoriais: orientacoesIniciais,
      legendaBase: initial.legendaBase || '',
      youtubeTituloBase: initial.youtubeTituloBase || '',
      youtubeDescricaoBase: initial.youtubeDescricaoBase || '',
      parentId: initial.parentId ?? null,
      usaTemporadas: initial.usaTemporadas === true,
      focoRedes: normalizarRedesPostIt(initial.focoRedes ?? []),
      modoSequencia: lerModoSequencia(initial.modoSequencia) ?? 'ordem_temporada',
      tipoAgrupamento: initial.tipoAgrupamento ?? null,
      semPilar: initial.semPilar === true,
      acompanharContinuidade: acompanhaNoGeral({ id: initial.id ?? '', acompanharContinuidade: initial.acompanharContinuidade, acompanhamentos: initial.acompanhamentos }),
      plataformas: initial.plataformas || [],
    },
  });

  const [form, setForm] = useState(initialSnapshot.current.form);
  const linhasIniciais = useRef(linhasDeEscopo({
    id: initial.id ?? '',
    acompanhamentos: initial.acompanhamentos,
    metasPorEscopo: initial.metasPorEscopo,
  }));
  const [linhasEscopo, setLinhasEscopo] = useState(linhasIniciais.current);

  const seriePai = useMemo(
    () => (form.parentId ? series.find(item => item.id === form.parentId) ?? null : null),
    [form.parentId, series],
  );

  // Modos explícitos de herança no Quadro ("Usar da série" vs "Definir outro")
  const [modoModelo, setModoModelo] = useState<'herdar' | 'nenhum' | 'proprio'>(() => {
    if (estruturaInicial) return 'proprio';
    return tipo === 'quadro' ? 'herdar' : 'nenhum';
  });
  const [templateEscolhidoId, setTemplateEscolhidoId] = useState<string>('');

  const [quadroIdentidadePropria, setQuadroIdentidadePropria] = useState<boolean>(() => {
    if (tipo !== 'quadro') return true;
    if (initial.usaCorDaSerie) return false;
    const temCapa = Boolean(initial.capaUrl?.trim());
    const corDiferente = Boolean(initial.cor && seriePai?.cor && initial.cor !== seriePai.cor);
    return temCapa || corDiferente;
  });
  const [quadroOrientacoesProprias, setQuadroOrientacoesProprias] = useState<boolean>(
    () => tipo !== 'quadro' || Boolean(orientacoesIniciais),
  );
  const [quadroFormatosProprios, setQuadroFormatosProprios] = useState<boolean>(
    () => tipo !== 'quadro' || normalizeFormatoList(initial.formatoVisualPadrao).length > 0,
  );
  const [quadroLegendaPropria, setQuadroLegendaPropria] = useState<boolean>(
    () => tipo !== 'quadro' || Boolean(initial.legendaBase?.trim()),
  );
  const [quadroYoutubeProprio, setQuadroYoutubeProprio] = useState<boolean>(
    () => tipo !== 'quadro' || Boolean(initial.youtubeTituloBase?.trim() || initial.youtubeDescricaoBase?.trim()),
  );
  const [quadroContasProprias, setQuadroContasProprias] = useState<boolean>(
    () => tipo !== 'quadro' || (initial.plataformas?.length ?? 0) > 0,
  );

  const roteiroTemplates = useMemo(
    () => state.templates.filter(tpl => tpl.ativo && (tpl.type ?? 'roteiro') === 'roteiro'),
    [state.templates],
  );

  const isDirty = useMemo(() => {
    const snap = initialSnapshot.current;
    if (form.name !== snap.form.name) return true;
    if (form.notes !== snap.form.notes) return true;
    if (form.tipoAgrupamento !== snap.form.tipoAgrupamento) return true;
    if (form.semPilar !== snap.form.semPilar) return true;
    if (form.acompanharContinuidade !== snap.form.acompanharContinuidade) return true;
    if (form.cor !== snap.form.cor) return true;
    if (form.capaUrl !== snap.form.capaUrl) return true;
    if (form.estruturaRoteiro !== snap.form.estruturaRoteiro) return true;
    if (form.modoParticipacao !== snap.form.modoParticipacao) return true;
    if (form.familiaFrequenciaAtiva !== snap.form.familiaFrequenciaAtiva) return true;
    if (form.frequenciaMinimo !== snap.form.frequenciaMinimo) return true;
    if (form.frequenciaVezesStr !== snap.form.frequenciaVezesStr) return true;
    if (form.frequenciaMaximo !== snap.form.frequenciaMaximo) return true;
    if (form.frequenciaUnidade !== snap.form.frequenciaUnidade) return true;
    if (form.frequenciaAPartirDe !== snap.form.frequenciaAPartirDe) return true;
    if (JSON.stringify(form.formatoVisualPadrao) !== JSON.stringify(snap.form.formatoVisualPadrao)) return true;
    if (form.funcaoPadrao !== snap.form.funcaoPadrao) return true;
    if (form.energiaPadrao !== snap.form.energiaPadrao) return true;
    if (form.pilarPrincipalId !== snap.form.pilarPrincipalId) return true;
    if (form.orientacoesEditoriais !== snap.form.orientacoesEditoriais) return true;
    if (form.legendaBase !== snap.form.legendaBase) return true;
    if (form.youtubeTituloBase !== snap.form.youtubeTituloBase) return true;
    if (form.youtubeDescricaoBase !== snap.form.youtubeDescricaoBase) return true;
    if (form.parentId !== snap.form.parentId) return true;
    if (form.usaTemporadas !== snap.form.usaTemporadas) return true;
    if (JSON.stringify(form.focoRedes) !== JSON.stringify(snap.form.focoRedes)) return true;
    if (form.modoSequencia !== snap.form.modoSequencia) return true;
    if (form.ativa !== snap.form.ativa) return true;
    if (JSON.stringify(form.plataformas) !== JSON.stringify(snap.form.plataformas)) return true;
    if (!linhasDeEscopoIguais(linhasEscopo, linhasIniciais.current)) return true;
    return false;
  }, [form, linhasEscopo]);

  const usandoCorPropria = tipo !== 'quadro' || quadroIdentidadePropria;
  const colorTaken = usandoCorPropria && isSerieColorTaken(
    takenColors.map((cor, index) => ({ id: `taken-${index}`, cor })),
    form.cor,
  );
  const erroVinculo = erroDoVinculo(tipo, form.parentId, form.id, series);
  const unidadesRegra = unidadesDaRegraDeOuro(form.id, series, limiteRegraDeOuro(state.editorial.avisos));

  const errosFrequencia = useMemo(() => {
    if (tipo === 'familia') {
      if (!form.familiaFrequenciaAtiva) return [];
      return errosDaMeta({
        minimo: form.frequenciaMinimo,
        vezes: form.frequenciaVezesStr,
        maximo: form.frequenciaMaximo,
        unidade: form.frequenciaUnidade,
        inicio: form.frequenciaAPartirDe,
        tipo: 'familia',
        exigirAoMenosUm: true,
        comEscopos: false,
      });
    }
    if (tipo === 'serie' && form.modoParticipacao === 'recorrente') {
      return errosDaMeta({
        minimo: form.frequenciaMinimo,
        vezes: form.frequenciaVezesStr,
        maximo: form.frequenciaMaximo,
        unidade: form.frequenciaUnidade,
        inicio: form.frequenciaAPartirDe,
        tipo: 'serie',
        unidadesDaRegra: unidadesRegra,
        comEscopos: false,
      });
    }
    return [];
  }, [
    tipo,
    form.familiaFrequenciaAtiva,
    form.modoParticipacao,
    form.frequenciaMinimo,
    form.frequenciaVezesStr,
    form.frequenciaMaximo,
    form.frequenciaUnidade,
    form.frequenciaAPartirDe,
    unidadesRegra,
  ]);

  const errosFrequenciaPorCampo = useMemo(() => {
    const mapa: { minimo?: string; quantidade?: string; maximo?: string; periodo?: string; inicio?: string } = {};
    for (const err of errosFrequencia) {
      if (err.id === ID_META.minimo && !mapa.minimo) mapa.minimo = err.mensagem;
      else if (err.id === ID_META.quantidade && !mapa.quantidade) mapa.quantidade = err.mensagem;
      else if (err.id === ID_META.maximo && !mapa.maximo) mapa.maximo = err.mensagem;
      else if (err.id === ID_META.periodo && !mapa.periodo) mapa.periodo = err.mensagem;
      else if (err.id === ID_META.inicio && !mapa.inicio) mapa.inicio = err.mensagem;
    }
    return mapa;
  }, [errosFrequencia]);

  const contasDoEscopo = useMemo(
    () => state.platforms.filter(conta => conta.ativo),
    [state.platforms],
  );
  const errosEscopo = useMemo(() => {
    if (tipo !== 'serie' || initial.acompanhamentos === undefined) return [];
    return errosDaMeta({
      vezes: '',
      unidade: 'semana',
      inicio: '',
      tipo: 'serie',
      unidadesDaRegra: unidadesRegra,
      comEscopos: true,
      linhas: linhasEscopo.flatMap(linha => (
        linha.escopo === 'conta' || linha.escopo === 'formato'
          ? [{ ...linha, escopo: linha.escopo, rotulo: rotuloDoEscopo(linha, contasDoEscopo) }]
          : []
      )),
    });
  }, [contasDoEscopo, initial.acompanhamentos, linhasEscopo, tipo, unidadesRegra]);
  const escopoInvalido = !linhasDeEscopoIguais(linhasEscopo, linhasIniciais.current) && errosEscopo.length > 0;
  const valido = Boolean(form.name.trim()) && !colorTaken && !erroVinculo && errosFrequencia.length === 0 && !escopoInvalido;
  const erroNome = tentouSalvar && !form.name.trim() ? `Dê um nome para identificar ${NOME_DO_TIPO[tipo].artigo}.` : null;
  const erroCor = colorTaken ? 'Esta cor já está em outra série. Escolha outra.' : null;

  const contasDestinoIds = useMemo(
    () => form.plataformas.map(item => item.platformId),
    [form.plataformas],
  );

  const toggleContasDestino = (nextIds: string[]) => {
    const wanted = new Set(nextIds);
    const updated = contas
      .filter(conta => wanted.has(conta.id))
      .map(conta => {
        const existing = form.plataformas.find(item => item.platformId === conta.id);
        return existing ?? { serieId: form.id, platformId: conta.id, hashtags: '', legenda: null };
      });
    setForm(previous => ({ ...previous, plataformas: updated }));
  };

  const updatePlatformFormato = (platformId: string, formato: FormatoEscolhidoNaPublicacao | null) => {
    setForm(previous => ({
      ...previous,
      plataformas: previous.plataformas.map(item => (
        item.platformId === platformId ? { ...item, formato } : item
      )),
    }));
  };

  /** Destino = conta + formato. Sem formato escolhido, o episódio novo usa o padrão da rede. */
  const renderFormatosDosDestinos = (prefixo: string) => {
    const selecionadas = contas.filter(conta => contasDestinoIds.includes(conta.id));
    if (selecionadas.length === 0) return null;
    return (
      <div className="stack-sm">
        <FieldLabel optional>Formato em cada conta</FieldLabel>
        {selecionadas.map(conta => {
          const rede = redeDaConta(conta);
          const opcoes = (rede ? FORMATOS_DE_DESTINO[rede] : undefined) ?? [];
          const atual = form.plataformas.find(item => item.platformId === conta.id)?.formato ?? '';
          return (
            <div key={conta.id} className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <PlatformIcon platform={iconeDaConta(conta)} className="h-4 w-4 shrink-0" />
                <Text variant="body" as="span" className="truncate">{rotuloConta(conta)}</Text>
              </div>
              {opcoes.length > 0 ? (
                <SelectField
                  id={`${prefixo}-formato-${conta.id}`}
                  ariaLabel={`Formato em ${rotuloConta(conta)}`}
                  value={atual}
                  onChange={valor => updatePlatformFormato(conta.id, (valor || null) as FormatoEscolhidoNaPublicacao | null)}
                  options={[
                    { value: '', label: 'Padrão da rede' },
                    ...opcoes.map(formato => ({
                      value: formato,
                      label: formato === 'stories' ? 'Stories (fora das metas)' : rotuloDoFormato(formato, rede),
                    })),
                  ]}
                />
              ) : (
                <Text variant="meta" className="text-[var(--text-tertiary)]">Sem formatos para esta rede</Text>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const updatePlatformHashtags = (platformId: string, hashtags: string) => {
    const current = [...form.plataformas];
    const index = current.findIndex(item => item.platformId === platformId);
    if (index >= 0) {
      current[index] = { ...current[index], hashtags };
    } else if (hashtags.trim()) {
      current.push({ serieId: form.id, platformId, hashtags, legenda: null });
    }
    setForm(previous => ({ ...previous, plataformas: current }));
  };

  const updatePlatformLegenda = (platformId: string, legenda: string | null) => {
    const current = [...form.plataformas];
    const index = current.findIndex(item => item.platformId === platformId);
    const texto = legenda?.trim() ?? '';
    if (index >= 0) {
      current[index] = { ...current[index], legenda: texto || null };
    } else if (texto) {
      current.push({ serieId: form.id, platformId, hashtags: '', legenda: texto });
    }
    setForm(previous => ({ ...previous, plataformas: current }));
  };

  const buildPayload = useCallback((): Serie => {
    const now = new Date().toISOString();
    const minimoNum = form.frequenciaMinimo.trim() ? inteiroNaoNegativo(form.frequenciaMinimo) : null;
    const vezesNum = form.frequenciaVezesStr.trim() ? inteiroNaoNegativo(form.frequenciaVezesStr) : null;
    const maximoNum = form.frequenciaMaximo.trim() ? inteiroNaoNegativo(form.frequenciaMaximo) : null;
    const temFaixaPreenchida = minimoNum != null || vezesNum != null || maximoNum != null;

    const acompanhamentoGeral = () => {
      const comGeral = comAcompanhamentoGeral({
        id: form.id,
        acompanharContinuidade: initial.acompanharContinuidade,
        acompanhamentos: (initial.acompanhamentos ?? []).map(item => ({ ...item, serieId: form.id })),
      }, form.acompanharContinuidade, generateUUID);
      const linhasMudaram = !linhasDeEscopoIguais(linhasEscopo, linhasIniciais.current);
      if (linhasMudaram && initial.acompanhamentos !== undefined) {
        const gerais = (comGeral.acompanhamentos ?? []).filter(item => item.escopo === 'geral');
        return {
          acompanharContinuidade: form.acompanharContinuidade,
          acompanhamentos: acompanhamentosDosEscopos(
            gerais,
            linhasEscopo.map(linha => ({ ...linha, serieId: form.id })),
          ),
          metasPorEscopo: metasDosEscopos(form.id, linhasEscopo),
        };
      }
      return {
        acompanharContinuidade: form.acompanharContinuidade,
        acompanhamentos: comGeral.acompanhamentos,
        metasPorEscopo: initial.metasPorEscopo,
      };
    };

    if (tipo === 'familia') {
      const famAtiva = form.familiaFrequenciaAtiva && temFaixaPreenchida;
      const famUnidade = famAtiva ? form.frequenciaUnidade : null;
      const famInicio = famAtiva ? (form.frequenciaAPartirDe || null) : null;
      const famRec = famAtiva && famUnidade
        ? formatarFrequenciaRecomendada(vezesNum ?? minimoNum ?? maximoNum, famUnidade)
        : null;
      return {
        id: form.id,
        userId: form.userId,
        name: form.name.trim(),
        template: '',
        notes: form.notes.trim(),
        slotPadrao: null,
        formatoVisualPadrao: [],
        estruturaRoteiro: null,
        cor: form.cor,
        capaUrl: form.capaUrl.trim() || null,
        ativa: form.ativa,
        frequenciaRecomendada: famRec,
        frequenciaMinimo: famAtiva ? minimoNum : null,
        frequenciaVezes: famAtiva ? vezesNum : null,
        frequenciaMaximo: famAtiva ? maximoNum : null,
        frequenciaUnidade: famUnidade,
        frequenciaAPartirDe: famInicio,
        ...(initial.status ? { status: initial.status } : {}),
        ...(initial.estadoEditorial ? { estadoEditorial: initial.estadoEditorial } : {}),
        ...(initial.retomarEm ? { retomarEm: initial.retomarEm } : {}),
        acompanharContinuidade: initial.acompanharContinuidade,
        acompanhamentos: initial.acompanhamentos,
        metasPorEscopo: initial.metasPorEscopo,
        funcaoPadrao: null,
        energiaPadrao: null,
        pilarPrincipalId: null,
        motivoSalvar: null,
        motivoEnviar: null,
        legendaBase: null,
        youtubeTituloBase: null,
        youtubeDescricaoBase: null,
        parentId: null,
        usaTemporadas: false,
        tipoAgrupamento: 'familia',
        semPilar: false,
        pilarIds: [],
        plataformas: [],
        createdAt: initial.createdAt || now,
        updatedAt: now,
      };
    }

    const usaFrequenciaSerie = tipo === 'serie' && form.modoParticipacao === 'recorrente' && temFaixaPreenchida;
    const unidade = usaFrequenciaSerie ? form.frequenciaUnidade : null;
    const aPartirDe = usaFrequenciaSerie ? (form.frequenciaAPartirDe || null) : null;
    const frequenciaRecomendada = usaFrequenciaSerie && unidade
      ? formatarFrequenciaRecomendada(vezesNum ?? minimoNum ?? maximoNum, unidade)
      : tipo === 'quadro' || form.modoParticipacao === 'sob-demanda'
        ? 'Sob demanda'
        : null;

    // Nova série nasce ativa; situação de pausada/arquivada é preservada e alterada apenas pelo menu contextual.
    const situacaoAtual = initial.id ? situacaoDaSerie(initial) : 'ativa';
    const estadoEditorialDoModo: EstadoEditorial = tipo === 'quadro'
      ? 'sob-demanda'
      : form.modoParticipacao === 'alternada'
        ? 'alternada'
        : form.modoParticipacao === 'sob-demanda'
          ? 'sob-demanda'
          : 'fixa';
    const estadoEditorialFinal: EstadoEditorial = situacaoAtual === 'pausada'
      ? 'pausada'
      : situacaoAtual === 'arquivada'
        ? 'encerrada'
        : estadoEditorialDoModo;
    const statusFinal = situacaoAtual === 'pausada'
      ? 'pausada'
      : situacaoAtual === 'arquivada'
        ? 'arquivada'
        : (initial.status === 'rascunho' ? 'rascunho' : 'ativa');
    const ativaFinal = situacaoAtual === 'ativa' && statusFinal === 'ativa';

    const estruturaFinal = modoModelo === 'proprio' ? form.estruturaRoteiro.trim() : '';
    const corFinal = tipo === 'quadro' && !quadroIdentidadePropria
      ? (seriePai?.cor || form.cor)
      : form.cor;
    const capaFinal = tipo === 'quadro' && !quadroIdentidadePropria
      ? null
      : (form.capaUrl.trim() || null);
    const orientacoesFinal = tipo === 'quadro' && !quadroOrientacoesProprias
      ? null
      : (form.orientacoesEditoriais.trim() || null);
    const formatosFinal = tipo === 'quadro' && !quadroFormatosProprios
      ? []
      : form.formatoVisualPadrao;
    const legendaFinal = tipo === 'quadro' && !quadroLegendaPropria
      ? null
      : (form.legendaBase.trim() || null);
    const youtubeProprio = tipo !== 'quadro' || quadroYoutubeProprio;
    const youtubeTituloFinal = youtubeProprio ? (form.youtubeTituloBase.trim() || null) : null;
    const youtubeDescricaoFinal = youtubeProprio ? (form.youtubeDescricaoBase.trim() || null) : null;
    const plataformasFinal = tipo === 'quadro' && !quadroContasProprias
      ? []
      : contas
        .map(conta => form.plataformas.find(item => item.platformId === conta.id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map(item => ({
          serieId: form.id,
          platformId: item.platformId,
          hashtags: item.hashtags.trim(),
          legenda: item.legenda?.trim() || null,
          formato: item.formato ?? null,
        }));

    return {
      id: form.id,
      userId: form.userId,
      name: form.name.trim(),
      template: estruturaFinal,
      notes: form.notes.trim(),
      slotPadrao: form.slotPadrao,
      formatoVisualPadrao: formatosFinal,
      estruturaRoteiro: estruturaFinal || null,
      cor: corFinal,
      capaUrl: capaFinal,
      ativa: ativaFinal,
      status: statusFinal,
      estadoEditorial: estadoEditorialFinal,
      ...(situacaoAtual === 'pausada' && initial.retomarEm ? { retomarEm: initial.retomarEm } : {}),
      frequenciaRecomendada,
      frequenciaMinimo: usaFrequenciaSerie ? minimoNum : null,
      frequenciaVezes: usaFrequenciaSerie ? vezesNum : null,
      frequenciaMaximo: usaFrequenciaSerie ? maximoNum : null,
      frequenciaUnidade: unidade,
      frequenciaAPartirDe: aPartirDe,
      funcaoPadrao: form.funcaoPadrao,
      energiaPadrao: form.energiaPadrao,
      pilarPrincipalId: form.pilarPrincipalId,
      motivoSalvar: orientacoesFinal,
      motivoEnviar: null,
      legendaBase: legendaFinal,
      youtubeTituloBase: youtubeTituloFinal,
      youtubeDescricaoBase: youtubeDescricaoFinal,
      parentId: form.parentId,
      usaTemporadas: form.usaTemporadas,
      focoRedes: tipo === 'quadro' ? normalizarRedesPostIt(form.focoRedes) : normalizarRedesPostIt(initial.focoRedes ?? []),
      modoSequencia: tipo === 'serie' ? lerModoSequencia(form.modoSequencia) : (initial.modoSequencia ?? null),
      tipoAgrupamento: tipo,
      semPilar: !form.pilarPrincipalId && form.semPilar,
      ...acompanhamentoGeral(),
      ...(tipo === 'quadro' ? { usaCorDaSerie: !quadroIdentidadePropria } : {}),
      pilarIds: form.pilarPrincipalId ? [form.pilarPrincipalId] : [],
      plataformas: plataformasFinal,
      createdAt: initial.createdAt || now,
      updatedAt: now,
    };
  }, [
    contas,
    form,
    initial,
    linhasEscopo,
    modoModelo,
    quadroContasProprias,
    quadroFormatosProprios,
    quadroIdentidadePropria,
    quadroLegendaPropria,
    quadroOrientacoesProprias,
    quadroYoutubeProprio,
    seriePai?.cor,
    tipo,
  ]);

  const irParaCampoSerie = useCallback((secao: SecaoSerie, elementId: string) => {
    const precisaAbrirAvancadas = secao !== 'identidade' && secao !== 'direcao';
    if (precisaAbrirAvancadas && !avancadasAbertas) {
      focoPendente.current = elementId;
      setAvancadasAbertas(true);
      return;
    }
    focarElemento(elementId);
  }, [avancadasAbertas]);

  const handleSave = useCallback(() => {
    if (!form.name.trim() || colorTaken || erroVinculo) {
      setTentouSalvar(true);
      if (tipo === 'serie') {
        if (!form.name.trim()) irParaCampoSerie('identidade', 'serie-nome');
        else if (erroVinculo) irParaCampoSerie('identidade', 'serie-familia');
        else irParaCampoSerie('identidade', 'serie-cor');
      } else {
        const alvo = !form.name.trim() ? 'serie-nome' : 'serie-principal';
        document.getElementById(alvo)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      return;
    }
    if (errosFrequencia.length > 0) {
      setTentouSalvar(true);
      const primeiro = errosFrequencia[0];
      const sufixo = primeiro.id === ID_META.minimo
        ? 'minimo'
        : primeiro.id === ID_META.maximo
          ? 'maximo'
          : primeiro.id === ID_META.periodo
            ? 'periodo'
            : primeiro.id === ID_META.inicio
              ? 'inicio'
              : 'quantidade';
      const alvoId = tipo === 'familia' ? `familia-freq-${sufixo}` : `serie-freq-${sufixo}`;
      if (tipo === 'serie') irParaCampoSerie('ritmo', alvoId);
      else focarElemento(alvoId);
      return;
    }
    if (escopoInvalido) {
      setTentouSalvar(true);
      irParaCampoSerie('ritmo', errosEscopo[0]?.id ?? 'serie-ritmo');
      return;
    }
    skipNavBlockRef.current = true;
    onSave(buildPayload());
  }, [buildPayload, colorTaken, erroVinculo, errosEscopo, errosFrequencia, escopoInvalido, form.name, irParaCampoSerie, onSave, tipo]);

  const skipNavBlockRef = useRef(false);

  useUnsavedChangesRegistration(!inModal && isDirty, () => {
    if (valido) handleSaveRef.current();
  });

  const blocker = useNavigationBlocker(() => !inModal && isDirty && !skipNavBlockRef.current);

  const onChromeChangeRef = useRef(onChromeChange);
  const handleSaveRef = useRef(handleSave);
  const onCancelRef = useRef(onCancel);
  onChromeChangeRef.current = onChromeChange;
  handleSaveRef.current = handleSave;
  onCancelRef.current = onCancel;

  useEffect(() => {
    onChromeChangeRef.current?.({
      isDirty,
      canSave: true,
      handleSave: () => handleSaveRef.current(),
      handleCancel: () => {
        skipNavBlockRef.current = true;
        onCancelRef.current();
      },
    });
  }, [isDirty]);

  useEffect(() => {
    const id = focoPendente.current;
    if (!id) return;
    focoPendente.current = null;
    focarElemento(id);
  }, [avancadasAbertas]);

  const copyHashtags = async (value: string) => {
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // ignore
    }
  };

  const selectedPilar = pilares.find(item => item.id === form.pilarPrincipalId) ?? null;
  const pilarChoices = pilares.filter(item => item.ativo || item.id === form.pilarPrincipalId);
  const funcaoDescription = FUNCAO_OPTIONS.find(option => option.value === form.funcaoPadrao)?.description ?? null;
  const formatoOptions = normalizeFormatoList([...FORMATOS_VISUAIS_PADRAO, ...usedFormatoValues, ...form.formatoVisualPadrao]);
  const serieForMetrics = useMemo(() => buildPayload(), [buildPayload]);
  const seriesVinculadasFamilia = useMemo(
    () => (tipo === 'familia'
      ? filhosDaSerie(form.id, series)
        .map(no => series.find(item => item.id === no.id))
        .filter((item): item is Serie => Boolean(item))
      : []),
    [form.id, series, tipo],
  );

  const [confirmParent, setConfirmParent] = useState<{ next: string | null; message: string } | null>(null);
  const existe = series.some(item => item.id === form.id);
  const serieSalva = series.find(item => item.id === form.id) ?? null;
  const opcoesDoPai = opcoesDePai(tipo, form.id, series);
  const paiForaDaOrdem = form.parentId && !opcoesDoPai.some(item => item.id === form.parentId)
    ? series.find(item => item.id === form.parentId) ?? null
    : null;
  const pilarDoPai = form.parentId ? pilarEfetivoDaSerie(form.parentId, series) : null;
  const nomePilarDoPai = pilarDoPai?.pilarId ? pilares.find(item => item.id === pilarDoPai.pilarId)?.nome ?? null : null;

  const selecionarModelo = (valor: string) => {
    if (valor === 'herdar' || valor === 'nenhum') {
      setModoModelo(valor);
      setTemplateEscolhidoId('');
      setForm(previous => ({ ...previous, estruturaRoteiro: '', template: '' }));
      return;
    }
    if (valor.startsWith('tpl:')) {
      const tplId = valor.slice(4);
      const tpl = roteiroTemplates.find(item => item.id === tplId);
      setModoModelo('proprio');
      setTemplateEscolhidoId(tplId);
      if (tpl) {
        const texto = limparHtmlModelo(templateToHtml(tpl));
        setForm(previous => ({ ...previous, estruturaRoteiro: texto, template: texto }));
      }
      return;
    }
    setModoModelo('proprio');
    setTemplateEscolhidoId('');
  };

  const valorSelectModelo = modoModelo === 'proprio'
    ? (templateEscolhidoId ? `tpl:${templateEscolhidoId}` : 'proprio')
    : (tipo === 'quadro' ? 'herdar' : 'nenhum');

  const modoSequencia = lerModoSequencia(form.modoSequencia) ?? 'ordem_temporada';
  const limiteSerieSemana = limiteRegraDeOuro(state.editorial.avisos);
  const metaGeralSemanal = state.editorial.preferencias?.limiteSemanal ?? null;
  const contasComLegendaPropria = contas.filter(conta => (
    form.plataformas.find(item => item.platformId === conta.id)?.legenda ?? ''
  ).trim().length > 0).length;

  const serieGravada = Boolean(initial.id && state.series.some(item => item.id === initial.id));

  const renderBlocoModeloRoteiro = (isQuadro: boolean) => (
    <div className="stack-sm">
      <FieldLabel optional>Modelo de roteiro</FieldLabel>
      <SelectField
        block
        ariaLabel="Modelo de roteiro"
        value={valorSelectModelo}
        onChange={selecionarModelo}
        options={[
          isQuadro
            ? { value: 'herdar', label: 'Usar modelo da série' }
            : { value: 'nenhum', label: 'Sem modelo definido' },
          { value: 'proprio', label: 'Escrever estrutura própria' },
          ...roteiroTemplates.map(tpl => ({
            value: `tpl:${tpl.id}`,
            label: `Modelo: ${tpl.nome}`,
          })),
        ]}
      />
      {modoModelo === 'proprio' ? (
        <div>
          <label htmlFor={isQuadro ? 'quadro-estrutura' : 'serie-estrutura'}>
            <FieldLabel optional>Estrutura do roteiro</FieldLabel>
          </label>
          <textarea
            id={isQuadro ? 'quadro-estrutura' : 'serie-estrutura'}
            value={form.estruturaRoteiro}
            onChange={event => setForm(previous => ({
              ...previous,
              estruturaRoteiro: event.target.value,
              template: event.target.value,
            }))}
            placeholder="Estrutura sugerida para os novos episódios (ex.: Gancho → Contexto → Virada → Fechamento)…"
            rows={isQuadro ? 6 : 8}
            className={cn(inputClass, isQuadro ? 'min-h-[120px]' : 'min-h-[180px]', 'resize-y leading-relaxed')}
          />
        </div>
      ) : null}
    </div>
  );

  const renderModeloYoutube = (idPrefix: string) => (
    <div className="stack-sm">
      <div className="stack-xs">
        <Text variant="label" as="p">YouTube longo</Text>
        <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
          Um modelo só, com título e descrição. Os episódios novos puxam estes textos. Shorts e as outras redes continuam na legenda.
        </Text>
      </div>
      <div className="stack-xs">
        <label htmlFor={`${idPrefix}-titulo`}>
          <FieldLabel optional>Título</FieldLabel>
        </label>
        <input
          id={`${idPrefix}-titulo`}
          type="text"
          value={form.youtubeTituloBase}
          onChange={event => setForm(previous => ({ ...previous, youtubeTituloBase: event.target.value }))}
          placeholder="Título que os vídeos longos já nascem usando"
          className={inputClass}
        />
      </div>
      <div className="stack-xs">
        <label htmlFor={`${idPrefix}-descricao`}>
          <FieldLabel optional>Descrição</FieldLabel>
        </label>
        <textarea
          id={`${idPrefix}-descricao`}
          value={form.youtubeDescricaoBase}
          onChange={event => setForm(previous => ({ ...previous, youtubeDescricaoBase: event.target.value }))}
          placeholder="Descrição que os vídeos longos já nascem usando"
          rows={6}
          className={cn(inputClass, 'min-h-[140px] resize-y leading-relaxed')}
        />
      </div>
    </div>
  );

  return (
    <div className="relative w-full">
      {tipo !== 'serie' && tentouSalvar && !valido ? (
        <div role="alert" className="mb-3 rounded-[var(--radius-card)] border border-[var(--danger)] bg-[var(--bg-elevated)] px-4 py-3">
          <Text variant="body" as="p">Corrija o que está marcado para salvar. O que você preencheu continua aqui.</Text>
        </div>
      ) : null}

      <div className={cn('grid w-full grid-cols-1 items-start gap-4', existe && !inModal && tipo !== 'serie' && 'lg:grid-cols-[minmax(0,1fr)_minmax(260px,300px)]')}>
        <div className="flex min-w-0 flex-col gap-3">
          {/* ==============================================================
              1. FAMÍLIA
             ============================================================== */}
          {tipo === 'familia' ? (
            <section id="serie-identidade" aria-labelledby="familia-identidade-titulo" className="scroll-mt-28 stack-md">
              <CabecalhoSecao
                id="familia-identidade-titulo"
                titulo="Identidade"
                subtitulo="Nome, descrição e aparência da família."
              />

              <Surface id="serie-principal" variant="outlined" padding="lg" className="scroll-mt-28 stack-lg">
                <div>
                  <label htmlFor="serie-nome">
                    <FieldLabel required>Nome</FieldLabel>
                  </label>
                  <input
                    id="serie-nome"
                    type="text"
                    value={form.name}
                    aria-invalid={erroNome ? true : undefined}
                    aria-describedby={erroNome ? 'serie-nome-erro' : undefined}
                    onChange={event => setForm(previous => ({ ...previous, name: event.target.value }))}
                    placeholder={NOME_DO_TIPO.familia.exemplo}
                    className={inputClass}
                    style={erroNome ? { borderColor: 'var(--danger)' } : undefined}
                  />
                  {erroNome ? (
                    <p id="serie-nome-erro" className="mt-1.5 t-meta" style={{ color: 'var(--danger)' }}>{erroNome}</p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="serie-descricao">
                    <FieldLabel optional>Descrição</FieldLabel>
                  </label>
                  <textarea
                    id="serie-descricao"
                    value={form.notes}
                    onChange={event => setForm(previous => ({ ...previous, notes: event.target.value }))}
                    placeholder="Conceito que conecta as séries desta família."
                    rows={3}
                    className={cn(inputClass, 'resize-y leading-relaxed')}
                  />
                  <Text variant="meta" as="p" className="mt-1.5 text-[var(--text-secondary)]">
                    {AJUDA_HIERARQUIA}
                  </Text>
                </div>
              </Surface>

              <Surface id="familia-frequencia" variant="outlined" padding="lg" className="scroll-mt-28 stack-md">
                <ToggleRow
                  id="familia-frequencia-toggle"
                  title="Definir frequência compartilhada"
                  enabled={form.familiaFrequenciaAtiva}
                  onToggle={() => setForm(previous => ({ ...previous, familiaFrequenciaAtiva: !previous.familiaFrequenciaAtiva }))}
                >
                  <div className="stack-xs">
                    <Text variant="bodyStrong" as="span">
                      Definir frequência compartilhada
                    </Text>
                    <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                      Quando ativada, as séries vinculadas contribuem juntas para uma faixa coletiva da família.
                    </Text>
                  </div>
                </ToggleRow>

                {form.familiaFrequenciaAtiva ? (
                  <div className="border-t border-[var(--border-subtle)] pt-4 stack-md">
                    <CamposDaMeta
                      idPrefix="familia-freq"
                      minimo={form.frequenciaMinimo}
                      vezes={form.frequenciaVezesStr}
                      maximo={form.frequenciaMaximo}
                      unidade={form.frequenciaUnidade}
                      inicio={form.frequenciaAPartirDe}
                      onMinimo={frequenciaMinimo => setForm(previous => ({ ...previous, frequenciaMinimo }))}
                      onVezes={frequenciaVezesStr => setForm(previous => ({ ...previous, frequenciaVezesStr }))}
                      onMaximo={frequenciaMaximo => setForm(previous => ({ ...previous, frequenciaMaximo }))}
                      onUnidade={frequenciaUnidade => setForm(previous => ({ ...previous, frequenciaUnidade }))}
                      onInicio={frequenciaAPartirDe => setForm(previous => ({ ...previous, frequenciaAPartirDe }))}
                      erros={errosFrequenciaPorCampo}
                    />

                    <div className="stack-xs border-t border-[var(--border-subtle)] pt-3">
                      <Text variant="label" as="p" className="text-[var(--text-secondary)]">
                        Séries vinculadas a esta família
                      </Text>
                      {seriesVinculadasFamilia.length === 0 ? (
                        <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                          Nenhuma série vinculada ainda. Vincule séries existentes escolhendo esta família no cadastro da série.
                        </Text>
                      ) : (
                        <div className="stack-xs">
                          {seriesVinculadasFamilia.map(filha => {
                            const modoFilha = modoDaSerie(filha);
                            const sitFilha = situacaoDaSerie(filha);
                            return (
                              <div
                                key={filha.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: filha.cor || 'var(--brand-accent)' }}
                                    aria-hidden
                                  />
                                  <Text variant="body" as="span" className="truncate text-[var(--text-primary)]">
                                    {filha.name}
                                  </Text>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <Badge variant="neutral">{ROTULO_MODO_PARTICIPACAO[modoFilha]}</Badge>
                                  {sitFilha !== 'ativa' ? (
                                    <Badge variant={sitFilha === 'pausada' ? 'warning' : 'neutral'}>
                                      {ROTULO_SITUACAO_SERIE[sitFilha]}
                                    </Badge>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}
              </Surface>

              <CollapsibleSection
                id="familia-aparencia"
                title="Personalizar aparência"
                description="Cor e capa da família."
                defaultOpen={Boolean(erroCor || form.capaUrl.trim())}
              >
                <div className="grid-form">
                  <div>
                    <FieldLabel>Cor</FieldLabel>
                    <EntityColorPicker
                      variant="inline"
                      value={form.cor}
                      unavailableColors={takenColors}
                      onChange={cor => setForm(previous => ({ ...previous, cor }))}
                    />
                    {erroCor ? <p className="mt-1.5 t-meta" style={{ color: 'var(--danger)' }}>{erroCor}</p> : null}
                  </div>
                  <div>
                    <FieldLabel optional>Capa</FieldLabel>
                    <CoverUploadField
                      appearance="series"
                      value={form.capaUrl}
                      onChange={capaUrl => setForm(previous => ({ ...previous, capaUrl }))}
                      itemId={form.id}
                      title={form.name.trim() || 'Família'}
                      plain
                    />
                  </div>
                </div>
              </CollapsibleSection>
            </section>
          ) : null}

          {/* ==============================================================
              2. SÉRIE
             ============================================================== */}
          {tipo === 'serie' ? (
            <div className="w-full stack-xl">
              {showOpenInfoNotice ? (
                <OpenInfoNotice
                  items={getSerieOpenItems(serieForMetrics, { series, contents })}
                  description="Escolha um item para ir ao campo."
                  onItemSelect={item => {
                    const destino = CAMPO_DA_PENDENCIA[item.key];
                    irParaCampoSerie(destino.secao, destino.id);
                  }}
                />
              ) : null}
              {tentouSalvar && !valido ? (
                <div role="alert" className="rounded-[var(--radius-card)] border border-[var(--danger)] bg-[var(--bg-elevated)] px-4 py-3">
                  <Text variant="body" as="p">Corrija o que está marcado para salvar. O que você preencheu continua aqui.</Text>
                </div>
              ) : null}

              {/* Camada principal (sempre visível) */}
              <section id="serie-identidade" aria-labelledby="serie-identidade-titulo" className="scroll-mt-28 stack-md">
                <CabecalhoSecao
                  id="serie-identidade-titulo"
                  titulo="Essencial da série"
                  subtitulo="Nome, descrição, vínculo, pilar, função e como esta série participa do planejamento."
                />

                <Surface variant="outlined" padding="lg" className="stack-lg">
                  <div className="scroll-mt-28">
                    <label htmlFor="serie-nome">
                      <FieldLabel required>Nome da série</FieldLabel>
                    </label>
                    <input
                      id="serie-nome"
                      type="text"
                      value={form.name}
                      aria-invalid={erroNome ? true : undefined}
                      aria-describedby={erroNome ? 'serie-nome-erro' : undefined}
                      onChange={event => setForm(previous => ({ ...previous, name: event.target.value }))}
                      placeholder={NOME_DO_TIPO.serie.exemplo}
                      className={inputClass}
                      style={erroNome ? { borderColor: 'var(--danger)' } : undefined}
                    />
                    {erroNome ? (
                      <p id="serie-nome-erro" className="mt-1.5 t-meta" style={{ color: 'var(--danger)' }}>{erroNome}</p>
                    ) : null}
                  </div>

                  <div>
                    <label htmlFor="serie-descricao">
                      <FieldLabel optional>Descrição</FieldLabel>
                    </label>
                    <textarea
                      id="serie-descricao"
                      value={form.notes}
                      onChange={event => setForm(previous => ({ ...previous, notes: event.target.value }))}
                      placeholder="Sobre o que é essa série?"
                      rows={3}
                      className={cn(inputClass, 'min-h-[84px] resize-y leading-relaxed')}
                    />
                  </div>

                  <div className="grid-form">
                    <div className="scroll-mt-28">
                      <label htmlFor="serie-familia">
                        <FieldLabel optional>Família ou série superior</FieldLabel>
                      </label>
                      <SelectField
                        id="serie-familia"
                        block
                        ariaLabel="Família ou série superior"
                        value={form.parentId ?? ''}
                        onChange={parentId => {
                          const next = parentId || null;
                          if (next === (form.parentId ?? null)) return;
                          if (existe && (form.parentId || next)) {
                            setConfirmParent({
                              next,
                              message: 'Mudar a família atualiza como esta série é agrupada. Os episódios e padrões desta série continuam aqui.',
                            });
                            return;
                          }
                          setForm(previous => ({ ...previous, parentId: next }));
                        }}
                        options={[
                          { value: '', label: 'Sem família' },
                          ...(paiForaDaOrdem ? [{ value: paiForaDaOrdem.id, label: paiForaDaOrdem.name }] : []),
                          ...opcoesDoPai.map(item => ({ value: item.id, label: item.name })),
                        ]}
                      />
                      <Text variant="meta" as="p" className="mt-1.5 text-[var(--text-tertiary)]">
                        {AJUDA_HIERARQUIA}
                      </Text>
                      {erroVinculo && (tentouSalvar || form.parentId) ? (
                        <p className="mt-1.5 t-meta" style={{ color: 'var(--danger)' }}>{erroVinculo}</p>
                      ) : null}
                    </div>

                    <div className="scroll-mt-28">
                      <label htmlFor="serie-pilar">
                        <FieldLabel optional>Pilar principal</FieldLabel>
                      </label>
                      <SelectField
                        id="serie-pilar"
                        block
                        ariaLabel="Pilar principal"
                        value={form.pilarPrincipalId ?? ''}
                        leadingIcon={selectedPilar ? (
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: selectedPilar.cor }} />
                        ) : undefined}
                        onChange={valor => setForm(previous => ({
                          ...previous,
                          pilarPrincipalId: valor || null,
                          semPilar: !valor,
                        }))}
                        options={[
                          { value: '', label: 'Sem pilar' },
                          ...pilarChoices.map(item => ({ value: item.id, label: item.nome })),
                        ]}
                      />
                    </div>
                  </div>

                  <div className="scroll-mt-28">
                    <label htmlFor="serie-objetivo">
                      <FieldLabel optional>Função padrão</FieldLabel>
                    </label>
                    <SelectField
                      id="serie-objetivo"
                      block
                      ariaLabel="Função padrão"
                      value={form.funcaoPadrao ?? ''}
                      onChange={value => setForm(previous => ({
                        ...previous,
                        funcaoPadrao: (value || null) as typeof previous.funcaoPadrao,
                      }))}
                      options={[
                        { value: '', label: 'Sem função definida' },
                        ...FUNCAO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
                      ]}
                    />
                    {funcaoDescription ? (
                      <Text variant="meta" className="mt-1.5 block text-[var(--text-tertiary)]">
                        {funcaoDescription}
                      </Text>
                    ) : null}
                  </div>

                  <div id="serie-participacao" className="scroll-mt-28 stack-xs">
                    <FieldLabel>Participação no planejamento</FieldLabel>
                    <ChoiceChips
                      label="Participação no planejamento"
                      value={form.modoParticipacao}
                      onChange={valor => {
                        if (!valor) return;
                        setForm(previous => ({ ...previous, modoParticipacao: valor }));
                      }}
                      options={MODOS_PARTICIPACAO.map(modo => ({
                        value: modo,
                        label: ROTULO_MODO_PARTICIPACAO[modo],
                      }))}
                    />
                    <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                      {DESCRICAO_MODO_PARTICIPACAO[form.modoParticipacao]}
                    </Text>
                  </div>

                  <div id="serie-cor" tabIndex={-1} className="scroll-mt-28 outline-none">
                    <FieldLabel>Cor da série</FieldLabel>
                    <EntityColorPicker
                      variant="inline"
                      value={form.cor}
                      unavailableColors={takenColors}
                      onChange={cor => setForm(previous => ({ ...previous, cor }))}
                    />
                    {erroCor ? <p className="mt-1.5 t-meta" style={{ color: 'var(--danger)' }}>{erroCor}</p> : null}
                  </div>
                </Surface>
              </section>

              {/* Camada avançada (recolhida por padrão) */}
              <CollapsibleSection
                id="serie-avancadas"
                title="Configurações avançadas"
                description="Frequência, continuidade, energia, formato visual, redes, roteiro, legendas, hashtags, YouTube e temporadas."
                open={avancadasAbertas}
                onOpenChange={setAvancadasAbertas}
              >
                {/* Frequência (somente quando Recorrente) */}
                {form.modoParticipacao === 'recorrente' ? (
                  <div id="serie-ritmo" className="scroll-mt-28 stack-md">
                    <Text variant="itemTitle" as="h3">Frequência</Text>
                    <Surface variant="info" padding="md" className="stack-xs">
                      <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
                        <div className="inline-flex flex-wrap items-center gap-1">
                          <Text variant="meta" as="span" className="text-[var(--text-secondary)]">
                            Limite por série (Regra de Ouro):
                          </Text>
                          <Text variant="bodyStrong" as="span" className="tabular-nums">
                            até {limiteSerieSemana} por semana
                          </Text>
                          <AjudaDaRegraDeOuro />
                        </div>
                        <div className="inline-flex flex-wrap items-center gap-1">
                          <Text variant="meta" as="span" className="text-[var(--text-secondary)]">
                            Meta geral semanal:
                          </Text>
                          <Text variant="bodyStrong" as="span" className="tabular-nums">
                            {metaGeralSemanal != null ? `${metaGeralSemanal} por semana` : 'não definida'}
                          </Text>
                        </div>
                      </div>
                    </Surface>

                    <CamposDaMeta
                      idPrefix="serie-freq"
                      minimo={form.frequenciaMinimo}
                      vezes={form.frequenciaVezesStr}
                      maximo={form.frequenciaMaximo}
                      unidade={form.frequenciaUnidade}
                      inicio={form.frequenciaAPartirDe}
                      onMinimo={frequenciaMinimo => setForm(previous => ({ ...previous, frequenciaMinimo }))}
                      onVezes={frequenciaVezesStr => setForm(previous => ({ ...previous, frequenciaVezesStr }))}
                      onMaximo={frequenciaMaximo => setForm(previous => ({ ...previous, frequenciaMaximo }))}
                      onUnidade={frequenciaUnidade => setForm(previous => ({ ...previous, frequenciaUnidade }))}
                      onInicio={frequenciaAPartirDe => setForm(previous => ({ ...previous, frequenciaAPartirDe }))}
                      linkDaRegraDeOuro
                      erros={errosFrequenciaPorCampo}
                    />
                  </div>
                ) : (
                  <div id="serie-ritmo" className="scroll-mt-28">
                    <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                      {form.modoParticipacao === 'alternada'
                        ? 'Série alternada contribui para a frequência coletiva da família. Altere para Recorrente acima se quiser definir frequência própria.'
                        : 'Série sob demanda não tem frequência obrigatória. Altere para Recorrente acima se quiser definir uma faixa de frequência.'}
                    </Text>
                  </div>
                )}

                {/* Continuidade e espaçamento */}
                <div className="border-t border-[var(--border-subtle)] pt-4 stack-md">
                  <Text variant="itemTitle" as="h3">Continuidade e espaçamento</Text>
                  <label className="flex items-center gap-2 w-fit cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.acompanharContinuidade}
                      onChange={event => setForm(previous => ({ ...previous, acompanharContinuidade: event.target.checked }))}
                      className="h-4 w-4 accent-[var(--brand-accent)]"
                    />
                    <Text variant="body" as="span">Acompanhar continuidade na Saúde</Text>
                  </label>

                  {initial.acompanhamentos !== undefined ? (
                    <RegrasPorContaEFormato
                      serieId={form.id}
                      linhas={linhasEscopo}
                      contas={contasDoEscopo}
                      erros={escopoInvalido ? errosEscopo : []}
                      onChange={setLinhasEscopo}
                    />
                  ) : null}

                  {serieGravada ? <PausasDaSerie serieId={form.id} /> : null}

                  <div className="scroll-mt-28">
                    <span className="inline-flex items-center">
                      <label htmlFor="serie-modo-sequencia">
                        <FieldLabel optional>Sequência dos episódios</FieldLabel>
                      </label>
                      <Ajuda
                        rotulo="Sobre a sequência dos episódios"
                        texto={AJUDA_MODO_SEQUENCIA[modoSequencia]}
                      />
                    </span>
                    <SelectField
                      id="serie-modo-sequencia"
                      block
                      ariaLabel="Modo de sequência"
                      value={form.modoSequencia}
                      onChange={valor => setForm(previous => ({
                        ...previous,
                        modoSequencia: (lerModoSequencia(valor) ?? 'ordem_temporada') as ModoSequenciaSerie,
                      }))}
                      options={[
                        { value: 'intercalar', label: ROTULO_MODO_SEQUENCIA.intercalar },
                        { value: 'seguir_um', label: ROTULO_MODO_SEQUENCIA.seguir_um },
                        { value: 'ordem_temporada', label: ROTULO_MODO_SEQUENCIA.ordem_temporada },
                      ]}
                    />
                  </div>
                </div>

                {/* Energia e Formato visual */}
                <div className="border-t border-[var(--border-subtle)] pt-4 stack-md">
                  <div id="serie-esforco" tabIndex={-1} className="scroll-mt-28 outline-none stack-sm">
                    <FieldLabel optional>Energia</FieldLabel>
                    <ChoiceChips
                      label="Energia"
                      value={form.energiaPadrao}
                      onChange={energiaPadrao => setForm(previous => ({ ...previous, energiaPadrao }))}
                      options={ENERGIA_NIVEIS.map(value => ({ value, label: ENERGIA_LABELS[value] }))}
                    />
                  </div>

                  <div id="serie-formatos" tabIndex={-1} className="scroll-mt-28 outline-none stack-sm">
                    <FieldLabel optional>Formato visual</FieldLabel>
                    <MultiChoiceField
                      id="serie-formato-publicacao"
                      label="Formato visual"
                      value={form.formatoVisualPadrao}
                      onChange={formatoVisualPadrao => setForm(previous => ({ ...previous, formatoVisualPadrao }))}
                      options={formatoOptions}
                      placeholder="Outro formato visual…"
                    />
                    <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                      {form.formatoVisualPadrao[0]
                        ? `Padrão dos novos episódios: ${form.formatoVisualPadrao[0]}.`
                        : 'O primeiro formato visual marcado é o padrão dos novos episódios.'}
                    </Text>
                  </div>
                </div>

                {/* Redes prioritárias e destinos */}
                <div id="serie-contas" className="border-t border-[var(--border-subtle)] pt-4 stack-md">
                  <Text variant="itemTitle" as="h3">Redes prioritárias e destinos</Text>
                  <div>
                    <FieldLabel optional>Contas de destino</FieldLabel>
                    {contas.length === 0 ? (
                      <Text variant="meta" className="text-[var(--text-tertiary)]">
                        Nenhuma conta ativa cadastrada.
                      </Text>
                    ) : (
                      <MultiFilterChips
                        value={contasDestinoIds}
                        onChange={toggleContasDestino}
                        options={contas.map(conta => ({ id: conta.id, label: rotuloConta(conta) }))}
                        ariaLabel="Contas de destino"
                      />
                    )}
                  </div>
                  {renderFormatosDosDestinos('serie')}
                </div>

                {/* Estrutura de roteiro e Motivos salvar/enviar */}
                <div className="border-t border-[var(--border-subtle)] pt-4 stack-md">
                  <Text variant="itemTitle" as="h3">Estrutura de roteiro e orientações</Text>
                  {renderBlocoModeloRoteiro(false)}
                  <div>
                    <label htmlFor="serie-orientacoes">
                      <FieldLabel optional>Motivos para salvar ou enviar</FieldLabel>
                    </label>
                    <textarea
                      id="serie-orientacoes"
                      value={form.orientacoesEditoriais}
                      onChange={event => setForm(previous => ({ ...previous, orientacoesEditoriais: event.target.value }))}
                      placeholder="Proposta da série, motivos para salvar ou compartilhar e outros direcionamentos…"
                      rows={5}
                      className={cn(inputClass, 'min-h-[120px] resize-y leading-relaxed')}
                    />
                  </div>
                </div>

                {/* Legendas, Hashtags e YouTube */}
                <div className="border-t border-[var(--border-subtle)] pt-4 stack-md">
                  <Text variant="itemTitle" as="h3">Legendas, hashtags e YouTube</Text>
                  <LegendaBaseField
                    id={`serie-legenda-base-${form.id}`}
                    label="Legenda-base"
                    value={form.legendaBase}
                    minRows={4}
                    placeholder="Texto padrão para os novos episódios desta série."
                    onChange={legendaBase => setForm(previous => ({ ...previous, legendaBase }))}
                  />
                  <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                    {fraseLegendaDasContas(contas.length, contasComLegendaPropria)}
                  </Text>
                  {renderModeloYoutube('serie-youtube')}
                  {contas.length === 0 ? null : (
                    <div>
                      {contas.map(conta => {
                        const item = form.plataformas.find(entry => entry.platformId === conta.id);
                        return (
                          <LinhaAjusteConta
                            key={conta.id}
                            contaId={conta.id}
                            icone={iconeDaConta(conta)}
                            rotulo={rotuloConta(conta)}
                            detalhe={complementoDoRotulo(conta)}
                            aberta={contasAbertas[conta.id] === true}
                            onToggle={() => setContasAbertas(previous => ({
                              ...previous,
                              [conta.id]: !previous[conta.id],
                            }))}
                            legendaBase={form.legendaBase}
                            versao={item?.legenda ?? ''}
                            hashtags={item?.hashtags ?? ''}
                            onLegenda={valor => updatePlatformLegenda(conta.id, valor)}
                            onHashtags={valor => updatePlatformHashtags(conta.id, valor)}
                            onCopiar={valor => { void copyHashtags(valor); }}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Capa */}
                <div className="border-t border-[var(--border-subtle)] pt-4 stack-sm">
                  <FieldLabel optional>Capa da série</FieldLabel>
                  <CoverUploadField
                    appearance="series"
                    value={form.capaUrl}
                    onChange={capaUrl => setForm(previous => ({ ...previous, capaUrl }))}
                    itemId={form.id}
                    title={form.name.trim() || 'Série'}
                    plain
                  />
                </div>

                {/* Temporadas e quadros */}
                <div id="serie-quadros" className="border-t border-[var(--border-subtle)] pt-4 stack-md">
                  <Text variant="itemTitle" as="h3">Temporadas e quadros</Text>
                  <label className="flex w-fit cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      checked={form.usaTemporadas}
                      onChange={event => setForm(previous => ({ ...previous, usaTemporadas: event.target.checked }))}
                      className="mt-1 h-4 w-4 accent-[var(--brand-accent)]"
                    />
                    <span>
                      <Text variant="body" as="span">Usa temporadas</Text>
                      <Text variant="meta" as="span" className="mt-0.5 block text-[var(--text-secondary)]">
                        Vale para a série e para os quadros. Cada temporada pode focar um grupo de redes. A criação usa o valor já salvo.
                      </Text>
                    </span>
                  </label>
                  {serieSalva && form.usaTemporadas !== (serieSalva.usaTemporadas === true) ? (
                    <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                      Essa escolha passa a valer quando você salvar a série.
                    </Text>
                  ) : null}
                  {serieSalva ? (
                    <QuadrosETemporadasSection
                      serie={serieSalva}
                      usaTemporadasMarcado={form.usaTemporadas}
                    />
                  ) : (
                    <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                      Quadros e temporadas ficam disponíveis depois de criar a série.
                    </Text>
                  )}
                </div>
              </CollapsibleSection>

              {!inModal ? (
                <div className="hidden flex-wrap items-center justify-end gap-2 lg:flex">
                  <AppButton variant="secondary" onClick={onCancel}>Cancelar</AppButton>
                  <AppButton variant="primary" onClick={handleSave}>
                    {existe ? 'Salvar alterações' : 'Criar série'}
                  </AppButton>
                </div>
              ) : null}
            </div>
          ) : null}


          {/* ==============================================================
              3. QUADRO
             ============================================================== */}
          {tipo === 'quadro' ? (
            <div className="w-full stack-xl">
              <section id="serie-identidade" aria-labelledby="quadro-identidade-titulo" className="scroll-mt-28 stack-md">
                <CabecalhoSecao
                  id="quadro-identidade-titulo"
                  titulo="Identidade"
                  subtitulo="Nome, proposta, redes, modelo de roteiro e ritmo sob demanda."
                />

                <Surface id="serie-principal" variant="outlined" padding="lg" className="scroll-mt-28 stack-lg">
                  <div>
                    <label htmlFor="serie-nome">
                      <FieldLabel required>Nome</FieldLabel>
                    </label>
                    <input
                      id="serie-nome"
                      type="text"
                      value={form.name}
                      aria-invalid={erroNome ? true : undefined}
                      aria-describedby={erroNome ? 'serie-nome-erro' : undefined}
                      onChange={event => setForm(previous => ({ ...previous, name: event.target.value }))}
                      placeholder={NOME_DO_TIPO.quadro.exemplo}
                      className={inputClass}
                      style={erroNome ? { borderColor: 'var(--danger)' } : undefined}
                    />
                    {erroNome ? (
                      <p id="serie-nome-erro" className="mt-1.5 t-meta" style={{ color: 'var(--danger)' }}>{erroNome}</p>
                    ) : null}
                  </div>

                  {!form.parentId || erroVinculo ? (
                    <div>
                      <FieldLabel required>Série superior</FieldLabel>
                      <SelectField
                        block
                        ariaLabel="Série superior"
                        value={form.parentId ?? ''}
                        onChange={parentId => setForm(previous => ({ ...previous, parentId: parentId || null }))}
                        options={[
                          { value: '', label: 'Escolher…' },
                          ...opcoesDoPai.map(item => ({ value: item.id, label: item.name })),
                        ]}
                      />
                      <Text variant="meta" as="p" className="mt-1.5 text-[var(--text-tertiary)]">
                        {AJUDA_HIERARQUIA}
                      </Text>
                      {erroVinculo ? (
                        <p className="mt-1.5 t-meta" style={{ color: 'var(--danger)' }}>{erroVinculo}</p>
                      ) : null}
                    </div>
                  ) : (
                    <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                      {AJUDA_HIERARQUIA}
                    </Text>
                  )}

                  <div>
                    <label htmlFor="serie-descricao">
                      <FieldLabel optional>Descrição da proposta</FieldLabel>
                    </label>
                    <textarea
                      id="serie-descricao"
                      value={form.notes}
                      onChange={event => setForm(previous => ({ ...previous, notes: event.target.value }))}
                      placeholder="Qual é o recorte ou dinâmica deste quadro dentro da série."
                      rows={2}
                      className={cn(inputClass, 'resize-y leading-relaxed')}
                    />
                  </div>

                  <div className="stack-xs">
                    <Text variant="label" as="p">
                      Redes <span className="font-normal text-[var(--text-tertiary)]">· opcional</span>
                    </Text>
                    <RedeChips
                      value={form.focoRedes}
                      onChange={focoRedes => setForm(previous => ({ ...previous, focoRedes }))}
                      platforms={contas}
                    />
                    <Text variant="meta" as="p">
                      Os episódios novos deste quadro já nascem nestas redes, quando a temporada não escolhe as suas.
                    </Text>
                  </div>

                  {renderBlocoModeloRoteiro(true)}

                  {/* Quadro é sob demanda: sem meta semanal e fora da meta da série. O teto é o aviso de saturação. */}
                  <div className="stack-xs">
                    <FieldLabel optional>Ritmo de episódios</FieldLabel>
                    <Text variant="body" as="p">Sob demanda</Text>
                    <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                      Quadro não tem meta semanal e não entra na conta da série nem no limite da semana. Para não cansar a audiência, o aviso “Mesmo quadro na semana” (Rotina de criação › Avisos) avisa quando o mesmo quadro passa do limite na semana.
                    </Text>
                  </div>
                </Surface>
              </section>

              <section id="serie-contas" aria-labelledby="quadro-contas-titulo" className="scroll-mt-28 stack-md">
                <CabecalhoSecao
                  id="quadro-contas-titulo"
                  titulo="Contas e legendas"
                  subtitulo="Personalize padrões herdados da série quando este quadro precisar de ajustes próprios."
                />

                <CollapsibleSection
                  id="quadro-personalizar"
                  title="Configurações avançadas"
                  description="Cada configuração começa em “Usar da série”. Altere apenas quando o quadro tiver uma necessidade própria."
                  defaultOpen={Boolean(erroCor)}
                >
                <div className="grid-form">
                  <div>
                    <FieldLabel>Pilar</FieldLabel>
                    <SelectField
                      block
                      ariaLabel="Pilar"
                      value={form.pilarPrincipalId ?? (form.semPilar ? '__sem' : '__herdar')}
                      leadingIcon={selectedPilar ? (
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: selectedPilar.cor }} />
                      ) : undefined}
                      onChange={valor => setForm(previous => ({
                        ...previous,
                        pilarPrincipalId: valor === '__sem' || valor === '__herdar' ? null : valor,
                        semPilar: valor === '__sem',
                      }))}
                      options={[
                        {
                          value: '__herdar',
                          label: `Usar da série${nomePilarDoPai ? ` (${nomePilarDoPai})` : ''}`,
                        },
                        ...pilarChoices.map(item => ({ value: item.id, label: item.nome })),
                        { value: '__sem', label: 'Sem pilar' },
                      ]}
                    />
                  </div>

                  <div>
                    <FieldLabel>Objetivo</FieldLabel>
                    <SelectField
                      block
                      ariaLabel="Objetivo"
                      value={form.funcaoPadrao ?? ''}
                      onChange={value => setForm(previous => ({
                        ...previous,
                        funcaoPadrao: (value || null) as typeof previous.funcaoPadrao,
                      }))}
                      options={[
                        { value: '', label: 'Usar da série' },
                        ...FUNCAO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
                      ]}
                    />
                  </div>
                </div>

                <div className="stack-sm">
                  <FieldLabel>Cor e capa</FieldLabel>
                  <SelectField
                    block
                    ariaLabel="Cor e capa"
                    value={quadroIdentidadePropria ? 'proprio' : 'herdar'}
                    onChange={valor => setQuadroIdentidadePropria(valor === 'proprio')}
                    options={[
                      { value: 'herdar', label: 'Usar da série' },
                      { value: 'proprio', label: 'Definir outro' },
                    ]}
                  />
                  {quadroIdentidadePropria ? (
                    <div className="stack-md pt-2">
                      <div className="grid-form">
                        <div>
                          <FieldLabel>Cor</FieldLabel>
                          <EntityColorPicker
                            variant="inline"
                            value={form.cor}
                            unavailableColors={takenColors}
                            onChange={cor => setForm(previous => ({ ...previous, cor }))}
                          />
                          {erroCor ? <p className="mt-1.5 t-meta" style={{ color: 'var(--danger)' }}>{erroCor}</p> : null}
                        </div>
                        <div>
                          <FieldLabel optional>Capa</FieldLabel>
                          <CoverUploadField
                            appearance="series"
                            value={form.capaUrl}
                            onChange={capaUrl => setForm(previous => ({ ...previous, capaUrl }))}
                            itemId={form.id}
                            title={form.name.trim() || 'Quadro'}
                            plain
                          />
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="grid-form">
                  <div>
                    <FieldLabel>Orientações editoriais</FieldLabel>
                    <SelectField
                      block
                      ariaLabel="Orientações editoriais"
                      value={quadroOrientacoesProprias ? 'proprio' : 'herdar'}
                      onChange={valor => setQuadroOrientacoesProprias(valor === 'proprio')}
                      options={[
                        { value: 'herdar', label: 'Usar da série' },
                        { value: 'proprio', label: 'Definir outro' },
                      ]}
                    />
                  </div>

                  <div>
                    <FieldLabel>Esforço de produção</FieldLabel>
                    <SelectField
                      block
                      ariaLabel="Esforço de produção"
                      value={form.energiaPadrao ?? ''}
                      onChange={valor => setForm(previous => ({
                        ...previous,
                        energiaPadrao: (valor || null) as typeof previous.energiaPadrao,
                      }))}
                      options={[
                        { value: '', label: 'Usar da série' },
                        ...ENERGIA_NIVEIS.map(nivel => ({ value: nivel, label: ENERGIA_LABELS[nivel] })),
                      ]}
                    />
                  </div>
                </div>

                {quadroOrientacoesProprias ? (
                  <div>
                    <label htmlFor="quadro-orientacoes">
                      <FieldLabel optional>Orientações editoriais do quadro</FieldLabel>
                    </label>
                    <textarea
                      id="quadro-orientacoes"
                      value={form.orientacoesEditoriais}
                      onChange={event => setForm(previous => ({ ...previous, orientacoesEditoriais: event.target.value }))}
                      placeholder="Direcionamentos específicos para este quadro…"
                      rows={3}
                      className={cn(inputClass, 'resize-y leading-relaxed')}
                    />
                  </div>
                ) : null}

                <div className="grid-form">
                  <div>
                    <FieldLabel>Formatos</FieldLabel>
                    <SelectField
                      block
                      ariaLabel="Formatos"
                      value={quadroFormatosProprios ? 'proprio' : 'herdar'}
                      onChange={valor => setQuadroFormatosProprios(valor === 'proprio')}
                      options={[
                        { value: 'herdar', label: 'Usar da série' },
                        { value: 'proprio', label: 'Definir outro' },
                      ]}
                    />
                  </div>

                  <div>
                    <FieldLabel>Legenda-base</FieldLabel>
                    <SelectField
                      block
                      ariaLabel="Legenda-base"
                      value={quadroLegendaPropria ? 'proprio' : 'herdar'}
                      onChange={valor => setQuadroLegendaPropria(valor === 'proprio')}
                      options={[
                        { value: 'herdar', label: 'Usar da série' },
                        { value: 'proprio', label: 'Definir outro' },
                      ]}
                    />
                  </div>

                  <div>
                    <FieldLabel>YouTube longo</FieldLabel>
                    <SelectField
                      block
                      ariaLabel="YouTube longo"
                      value={quadroYoutubeProprio ? 'proprio' : 'herdar'}
                      onChange={valor => setQuadroYoutubeProprio(valor === 'proprio')}
                      options={[
                        { value: 'herdar', label: 'Usar da série' },
                        { value: 'proprio', label: 'Definir outro' },
                      ]}
                    />
                  </div>

                  <div>
                    <FieldLabel>Contas e hashtags</FieldLabel>
                    <SelectField
                      block
                      ariaLabel="Contas e hashtags"
                      value={quadroContasProprias ? 'proprio' : 'herdar'}
                      onChange={valor => setQuadroContasProprias(valor === 'proprio')}
                      options={[
                        { value: 'herdar', label: 'Usar da série' },
                        { value: 'proprio', label: 'Definir outro' },
                      ]}
                    />
                  </div>
                </div>

                {quadroFormatosProprios ? (
                  <div>
                    <FieldLabel optional>Formato visual do quadro</FieldLabel>
                    <MultiChoiceField
                      id="quadro-formato-publicacao"
                      label="Formato visual do quadro"
                      value={form.formatoVisualPadrao}
                      onChange={formatoVisualPadrao => setForm(previous => ({ ...previous, formatoVisualPadrao }))}
                      options={formatoOptions}
                      placeholder="Outro formato visual…"
                    />
                  </div>
                ) : null}

                {quadroLegendaPropria ? (
                  <LegendaBaseField
                    id={`quadro-legenda-base-${form.id}`}
                    label="Legenda-base do quadro"
                    compact
                    value={form.legendaBase}
                    placeholder="Texto de legenda específico para os episódios deste quadro."
                    onChange={legendaBase => setForm(previous => ({ ...previous, legendaBase }))}
                  />
                ) : null}

                {quadroYoutubeProprio ? renderModeloYoutube('quadro-youtube') : null}

                {quadroContasProprias ? (
                  <div className="stack-md">
                    <div>
                      <FieldLabel optional>Contas de destino do quadro</FieldLabel>
                      {contas.length === 0 ? (
                        <Text variant="meta" className="text-[var(--text-tertiary)]">
                          Nenhuma conta ativa cadastrada.
                        </Text>
                      ) : (
                        <MultiFilterChips
                          value={contasDestinoIds}
                          onChange={toggleContasDestino}
                          options={contas.map(conta => ({ id: conta.id, label: rotuloConta(conta) }))}
                          ariaLabel="Contas de destino do quadro"
                        />
                      )}
                    </div>
                    {renderFormatosDosDestinos('quadro')}
                    {contas.map(conta => {
                      const hashtagsValue = form.plataformas.find(item => item.platformId === conta.id)?.hashtags || '';
                      return (
                        <div key={conta.id}>
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <PlatformIcon platform={iconeDaConta(conta)} className="h-4 w-4 shrink-0" />
                              <Text variant="meta" className="text-[var(--text-secondary)]">
                                Hashtags em {rotuloConta(conta)}
                              </Text>
                            </div>
                          </div>
                          <textarea
                            value={hashtagsValue}
                            onChange={event => updatePlatformHashtags(conta.id, event.target.value)}
                            placeholder="#hashtag1 #hashtag2"
                            rows={2}
                            className={cn(inputClass, 'min-h-[60px] resize-y leading-relaxed')}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                </CollapsibleSection>
              </section>
            </div>
          ) : null}
        </div>

        {existe && !inModal && tipo !== 'serie' ? (
          <aside className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-24 lg:self-start">
            <Surface variant="outlined" padding="lg">
              <SerieProductionMetricsPanel
                serie={serieForMetrics}
                contents={contents}
                series={state.series}
                lastEditLabel={lastEditLabel}
              />
            </Surface>
          </aside>
        ) : null}
      </div>

      <ConfirmModal
        open={Boolean(confirmParent)}
        message={confirmParent?.message ?? ''}
        confirmLabel="Continuar"
        cancelLabel="Cancelar"
        onConfirm={() => {
          if (!confirmParent) return;
          const next = confirmParent.next;
          setForm(previous => ({ ...previous, parentId: next }));
          setConfirmParent(null);
        }}
        onCancel={() => setConfirmParent(null)}
      />
      <ConfirmModal
        open={blocker.state === 'blocked'}
        message="Você tem alterações não salvas."
        confirmLabel="Salvar e sair"
        cancelLabel="Continuar editando"
        altLabel="Sair sem salvar"
        confirmDisabled={!valido}
        onConfirm={() => {
          skipNavBlockRef.current = true;
          handleSaveRef.current();
          blocker.proceed?.();
        }}
        onCancel={() => blocker.reset?.()}
        onAlt={() => {
          skipNavBlockRef.current = true;
          blocker.proceed?.();
        }}
      />
    </div>
  );
}
