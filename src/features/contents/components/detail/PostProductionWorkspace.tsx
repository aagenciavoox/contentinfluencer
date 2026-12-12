import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  Check,
  Clock,
  ExternalLink,
  Info,
  RefreshCw,
} from 'lucide-react';
import {ConfirmModal} from '../../../../components/feedback/modals/ConfirmModal';
import {BottomSheet} from '../../../../components/overlays/BottomSheet';
import {OverlayBody} from '../../../../components/overlays/OverlayBody';
import {OverlayHeader} from '../../../../components/overlays/OverlayHeader';
import {AppButton} from '../../../../components/ui/AppButton';
import {Badge} from '../../../../components/ui/Badge';
import {MoreMenu} from '../../../../components/ui/MoreMenu';
import {PropertyDatePicker} from '../../../../components/ui/PropertyDatePicker';
import {Surface} from '../../../../components/ui/Surface';
import {Text} from '../../../../components/ui/Text';
import {TimeField} from '../../../../components/ui/TimeField';
import {useAppContext} from '../../../../context/AppContext';
import type {ContentPlataforma, Pilar, Serie} from '../../../../lib/databaseTypes';
import {dia} from '../../../../lib/dates';
import {contaDaRef, redeDaRef, rotuloConta, rotuloCurtoConta} from '../../../contas/lib/contas';
import {legendaComHashtags} from '../../../editorial/lib/captions';
import {cicloDaPublicacao, criarCicloDeRepost} from '../../../editorial/lib/cicloPublicacao';
import {retirarPrevisao} from '../../../editorial/lib/dataVencida';
import {setPublicacaoStatus} from '../../../editorial/lib/markPublished';
import {limiteDeCaracteres} from '../../../editorial/lib/platformFields';
import {
  confirmarProgramado,
  normalizePublicacaoStatus,
  rotuloSituacaoPublicacao,
  seloDaPublicacao,
  type SeloDaPublicacao,
} from '../../../editorial/lib/publicacaoSituacao';
import {formatoNoYoutube} from '../../../editorial/lib/publicacoes';
import {CONTENT_STATUS, DISPLAY_STATUS} from '../../lib/contentPipeline';
import type {PostingAlert} from '../../lib/contentPipeline';
import {mudarDataPrincipal, mudarHoraPrincipal} from '../../lib/dataPrincipal';
import {getCurrentPostProductionStep} from '../../lib/postProductionFlow';
import {PlatformCopyEditor} from './PlatformCopyEditor';
import {PublishScheduleField} from './PublishScheduleField';
import {MetricasDaPublicacao} from './sections/MetricasDaPublicacao';
import type {ScriptDraft} from './sections/RoteiroSection';

export interface PostProductionWorkspaceProps {
  contentId: string;
  draft: ScriptDraft;
  pilar: Pilar | null;
  serie: Serie | null;
  alerts: PostingAlert[];
  onChange: (updates: Partial<ScriptDraft>) => void;
  onMarkPosted?: () => void;
}

type SaidaDaConta = {id: string; status: 'nao_publicada' | 'removida'; rotulo: string};

function emDestino(publicacao: Pick<ContentPlataforma, 'status'>): boolean {
  return publicacao.status !== 'nao_publicada' && publicacao.status !== 'removida';
}

function hojeLocal(): string {
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const diaNum = String(agora.getDate()).padStart(2, '0');
  return `${agora.getFullYear()}-${mes}-${diaNum}`;
}

function normalizeTime(value: string | null | undefined): string {
  if (!value) return '';
  const match = /^(\d{2}:\d{2})/.exec(value.trim());
  return match ? match[1] : '';
}

function formatDateShort(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoOrDate.trim());
  if (match) return `${match[3]}/${match[2]}`;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return dia(isoOrDate);
}

function splitIsoLocal(iso: string | null | undefined): {dateOnly: string; time: string} {
  if (!iso) return {dateOnly: '', time: ''};
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return {dateOnly: '', time: ''};
  const yyyy = parsed.getFullYear();
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getDate()).padStart(2, '0');
  const hh = String(parsed.getHours()).padStart(2, '0');
  const min = String(parsed.getMinutes()).padStart(2, '0');
  return {dateOnly: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}`};
}

function combineLocalToIso(dateOnly: string | null, time: string | null): string | null {
  if (!dateOnly) return null;
  const hhmm = normalizeTime(time) || '12:00';
  const parsed = new Date(`${dateOnly}T${hhmm}:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function formatIsoDisplay(iso: string | null | undefined): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  const hh = String(parsed.getHours()).padStart(2, '0');
  const min = String(parsed.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} às ${hh}:${min}`;
}

function formatIsoShortDisplay(iso: string | null | undefined): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const hh = String(parsed.getHours()).padStart(2, '0');
  const min = String(parsed.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} às ${hh}:${min}`;
}

function updatePlatform(
  plataformas: ContentPlataforma[],
  publicationId: string,
  patch: Partial<ContentPlataforma>,
): ContentPlataforma[] {
  return plataformas.map(plataforma =>
    plataforma.id === publicationId ? {...plataforma, ...patch} : plataforma,
  );
}

function SeloDoTopo({selo}: {selo: SeloDaPublicacao}) {
  if (selo.tom === 'publicado') return <Badge variant="status" status={CONTENT_STATUS.POSTADO}>{selo.texto}</Badge>;
  if (selo.tom === 'programado') return <Badge variant="status" status={DISPLAY_STATUS.PROGRAMADO}>{selo.texto}</Badge>;
  if (selo.tom === 'parcial') return <Badge variant="status" status={CONTENT_STATUS.EDICAO}>{selo.texto}</Badge>;
  return <Badge variant="neutral">{selo.texto}</Badge>;
}

function SeloDaConta({status}: {status: ContentPlataforma['status']}) {
  const situacao = normalizePublicacaoStatus(status);
  const texto = rotuloSituacaoPublicacao(situacao);
  if (situacao === 'publicada') return <Badge variant="success">{texto}</Badge>;
  if (situacao === 'programada') return <Badge variant="status" status={DISPLAY_STATUS.PROGRAMADO}>{texto}</Badge>;
  return <Badge variant="neutral">{texto}</Badge>;
}

/**
 * Coluna principal do pós-produção (padrão .grid-editor do app):
 * - Previsão de publicação / Publicado em (com Programar e Marcar como já publicada junto da data)
 * - Contas e legendas (editor em abas, sem repetição)
 * - Métricas (quando publicado)
 * A Organização vive na lateral de propriedades (ContentOperationalPanel), e Roteiro / Referências nos pills do topo.
 */
export function PostProductionWorkspace({
  contentId,
  draft,
  pilar,
  serie,
  alerts,
  onChange,
  onMarkPosted,
}: PostProductionWorkspaceProps) {
  const {state} = useAppContext();

  const currentStep = getCurrentPostProductionStep(draft);
  const isPosted = draft.status === CONTENT_STATUS.POSTADO || Boolean(draft.postedAt);
  const editorial = state.editorial;
  const referencia = state.platforms.find(platform => platform.id === editorial.redeReferenciaId) ?? null;

  const [repostDate, setRepostDate] = useState<string | null>(null);
  const [saida, setSaida] = useState<SaidaDaConta | null>(null);
  const [editingPostedAt, setEditingPostedAt] = useState(false);
  const [expandedScheduleIds, setExpandedScheduleIds] = useState<Record<string, boolean>>({});
  const [editingActualIds, setEditingActualIds] = useState<Record<string, boolean>>({});
  const [programChecklist, setProgramChecklist] = useState<string[] | null>(null);

  const selo = seloDaPublicacao(draft, draft.plataformas);
  const confirmacao = confirmarProgramado(draft, draft.plataformas);
  const jaProgramado = !confirmacao.pode && confirmacao.motivo === 'ja-programado';
  const publishDateOnly = draft.publishDate ? draft.publishDate.slice(0, 10) : '';
  const mainTimeNorm = normalizeTime(draft.publishTime);
  const publicadaPrimeiro = Boolean(publishDateOnly) && publishDateOnly <= hojeLocal();
  const contasMarcadas = draft.plataformas.filter(emDestino);

  const postedLocal = splitIsoLocal(draft.postedAt);
  const plannedDiffersFromPosted = useMemo(() => {
    if (!isPosted || !publishDateOnly) return false;
    if (!postedLocal.dateOnly) return true;
    if (publishDateOnly !== postedLocal.dateOnly) return true;
    if (mainTimeNorm && postedLocal.time && mainTimeNorm !== postedLocal.time) return true;
    return false;
  }, [isPosted, publishDateOnly, postedLocal.dateOnly, postedLocal.time, mainTimeNorm]);

  const nomeDaConta = (plataforma: ContentPlataforma) => {
    const conta = contaDaRef(plataforma.platformId, state.platforms);
    const rotulo = conta ? rotuloCurtoConta(conta) : plataforma.platformId;
    const comRepost = plataforma.publicationKind === 'repost' ? `${rotulo} · repost` : rotulo;
    if (redeDaRef(plataforma.platformId, state.platforms) !== 'youtube') return comRepost;
    const noYoutube = formatoNoYoutube({formatoVisual: draft.formatoVisual ?? null, writingMode: draft.writingMode}, plataforma);
    return `${comRepost} · ${noYoutube.formato === 'short' ? 'Shorts' : 'Vídeo longo'}`;
  };

  const editorProps = {
    plataformas: draft.plataformas,
    pilar,
    serie,
    status: draft.status,
    formatoVisual: draft.formatoVisual,
    writingMode: draft.writingMode,
    contentId,
    legendaBase: draft.legendaBase ?? null,
    titulo: draft.title,
    onTituloChange: (title: string) => onChange({title}),
    youtubeTitulo: draft.youtubeTitulo,
    youtubeDescricao: draft.youtubeDescricao,
    onYoutubeCopyChange: (patch: {youtubeTitulo?: string; youtubeDescricao?: string}) => onChange(patch),
    onChange: (plataformas: ContentPlataforma[]) => onChange({plataformas}),
  };

  const showPublishActions = !isPosted && currentStep !== 'em_edicao';

  const customScheduleCount = useMemo(
    () =>
      contasMarcadas.filter(item => {
        if (normalizePublicacaoStatus(item.status) === 'publicada') return false;
        const itemDia = item.publishDate ? item.publishDate.slice(0, 10) : '';
        const itemHora = normalizeTime(item.publishTime);
        return (Boolean(itemDia) && itemDia !== publishDateOnly) || (Boolean(itemHora) && itemHora !== mainTimeNorm);
      }).length,
    [contasMarcadas, publishDateOnly, mainTimeNorm],
  );

  const scheduleHintText = useMemo(() => {
    if (!publishDateOnly) {
      return 'As contas seguem a previsão, exceto as que têm horário próprio.';
    }
    const baseStr = `${formatDateShort(publishDateOnly)}${mainTimeNorm ? ` às ${mainTimeNorm}` : ''}`;
    if (customScheduleCount > 0) {
      return `Previsão base definida para ${baseStr} (${customScheduleCount} ${customScheduleCount === 1 ? 'conta usa' : 'contas usam'} horário próprio).`;
    }
    return `Todas as contas vinculadas seguem a previsão base: ${baseStr}.`;
  }, [publishDateOnly, mainTimeNorm, customScheduleCount]);

  const computeProgramChecklist = (): string[] => {
    const issues: string[] = [];
    const emptyNames: string[] = [];
    const overLimitNames: string[] = [];

    contasMarcadas.forEach(item => {
      if (normalizePublicacaoStatus(item.status) === 'publicada') return;
      const rede = redeDaRef(item.platformId, state.platforms);
      const longo =
        rede === 'youtube'
        && formatoNoYoutube({formatoVisual: draft.formatoVisual ?? null, writingMode: draft.writingMode}, item).formato === 'video-longo';
      const texto = (longo ? (draft.youtubeDescricao ?? '') : legendaComHashtags(draft.legendaBase ?? null, item)).trim();
      const nome = nomeDaConta(item);
      if (!texto) {
        emptyNames.push(nome);
      } else {
        const chave = rede && rede !== 'outra' ? rede : nome;
        const lim = limiteDeCaracteres(chave);
        if (lim != null && texto.length > lim) {
          overLimitNames.push(`${nome} (${texto.length}/${lim})`);
        }
      }
    });

    if (emptyNames.length > 0) {
      issues.push(
        `Legenda vazia em ${emptyNames.length} ${emptyNames.length === 1 ? 'conta' : 'contas'}: ${emptyNames.join(', ')}.`,
      );
    }
    if (overLimitNames.length > 0) {
      issues.push(`Limite de caracteres excedido em: ${overLimitNames.join(', ')}.`);
    }
    return issues;
  };

  const handleProgramClick = () => {
    if (!confirmacao.pode) return;
    const issues = computeProgramChecklist();
    if (issues.length > 0) {
      setProgramChecklist(issues);
      return;
    }
    onChange({plataformas: confirmacao.publicacoes});
  };

  const botaoProgramar = (
    <AppButton
      key="programar"
      variant={publicadaPrimeiro ? 'secondary' : 'primary'}
      leftIcon={jaProgramado ? <Check className="h-4 w-4" /> : <CalendarCheck className="h-4 w-4" />}
      disabled={!confirmacao.pode}
      disabledReason={confirmacao.pode ? undefined : confirmacao.texto}
      onClick={handleProgramClick}
    >
      {jaProgramado ? 'Programado' : 'Programar'}
    </AppButton>
  );

  const botaoPublicada = onMarkPosted ? (
    <AppButton key="publicada" variant={publicadaPrimeiro ? 'primary' : 'secondary'} onClick={onMarkPosted}>
      Marcar como já publicada
    </AppButton>
  ) : null;

  return (
    <div className="stack-lg">
      {alerts.length > 0 ? (
        <section className="grid gap-3">
          {alerts.map(alert => (
            <article
              key={alert.id}
              className="stack-sm rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-4"
            >
              <div className="flex items-start gap-3">
                {alert.tone === 'warning' ? (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warning)]" />
                ) : (
                  <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-[var(--info)]" />
                )}
                <Text variant="itemTitle" as="p" className="text-[var(--text-primary)]">{alert.message}</Text>
              </div>
              {alert.id === 'overdue' ? (
                <div className="flex flex-wrap gap-2 pl-8">
                  {onMarkPosted ? (
                    <AppButton variant="secondary" size="sm" onClick={onMarkPosted}>
                      Registrar publicação
                    </AppButton>
                  ) : null}
                  <AppButton
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange(retirarPrevisao(draft))}
                  >
                    Retirar previsão
                  </AppButton>
                </div>
              ) : null}
            </article>
          ))}
        </section>
      ) : null}

      {/* 1. Previsão de publicação / Publicado em + ações de publicar no mesmo bloco */}
      <Surface as="section" variant="outlined" padding="lg" className="stack-md bg-[var(--bg-elevated)]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <Text variant="sectionTitle" as="h3">
              {isPosted ? 'Publicado em' : 'Previsão de publicação'}
            </Text>
            <Text variant="meta" as="p" className="mt-0.5 text-[var(--text-tertiary)]">
              {isPosted
                ? 'Registro real de publicação deste conteúdo.'
                : 'Defina uma data-base para as contas vinculadas.'}
            </Text>
          </div>
          {selo ? <SeloDoTopo selo={selo} /> : null}
        </div>

        {isPosted ? (
          <div className="stack-md">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-input)] border border-[var(--success)]/30 bg-[var(--success-soft,var(--bg-secondary))] px-4 py-3">
              <div className="inline-flex items-center gap-2 text-[var(--success)]">
                <Check className="h-4 w-4 shrink-0" aria-hidden />
                <Text variant="bodyStrong" as="p" className="text-[var(--success)]">
                  {draft.postedAt ? `Publicado em ${formatIsoDisplay(draft.postedAt)}` : 'Data de publicação não registrada'}
                </Text>
              </div>
              <AppButton
                variant="ghost"
                size="xs"
                leftIcon={<Clock className="h-3.5 w-3.5" />}
                className="text-[var(--brand-accent-strong)] hover:bg-[var(--brand-accent-soft,var(--bg-hover))] hover:text-[var(--brand-accent-strong)]"
                onClick={() => setEditingPostedAt(prev => !prev)}
              >
                {editingPostedAt ? 'Concluir' : 'Corrigir horário'}
              </AppButton>
            </div>

            {plannedDiffersFromPosted ? (
              <div className="inline-flex items-center gap-1.5 t-meta text-[var(--text-tertiary)]">
                <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>
                  Previsto inicialmente para {formatDateShort(publishDateOnly)}
                  {mainTimeNorm ? ` às ${mainTimeNorm}` : ''}
                </span>
              </div>
            ) : null}

            {editingPostedAt ? (
              <Surface variant="info" padding="md" className="stack-sm">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`pp-posted-date-${contentId}`}
                      className="mb-1.5 block t-label text-[var(--text-tertiary)]"
                    >
                      Data real da publicação
                    </label>
                    <PropertyDatePicker
                      variant="field"
                      ariaLabel="Data real da publicação"
                      placeholder="Selecionar data"
                      value={postedLocal.dateOnly || null}
                      onChange={nextDate => {
                        const iso = combineLocalToIso(nextDate, postedLocal.time || '12:00');
                        if (iso) onChange({postedAt: iso});
                      }}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`pp-posted-time-${contentId}`}
                      className="mb-1.5 block t-label text-[var(--text-tertiary)]"
                    >
                      Horário real
                    </label>
                    <TimeField
                      id={`pp-posted-time-${contentId}`}
                      ariaLabel="Horário real da publicação"
                      value={postedLocal.time}
                      onChange={nextTime => {
                        const dateBase = postedLocal.dateOnly || hojeLocal();
                        const iso = combineLocalToIso(dateBase, nextTime || '12:00');
                        if (iso) onChange({postedAt: iso});
                      }}
                    />
                  </div>
                </div>
              </Surface>
            ) : null}

            <div className="rounded-[var(--radius-input)] border border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 stack-sm">
              <div>
                <Text variant="bodyStrong" as="p" className="text-[var(--text-primary)]">Repostar conteúdo</Text>
                <Text variant="meta" as="p" className="mt-0.5 text-[var(--text-secondary)]">
                  Abre um ciclo novo no mesmo roteiro, sem desfazer a publicação anterior nem as métricas.
                  {referencia
                    ? ` Entra na grade pela conta de referência (${rotuloConta(referencia)}).`
                    : ' Escolha a conta de referência no Editorial para o ciclo entrar na grade.'}
                </Text>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="sm:min-w-[220px]">
                  <label
                    htmlFor={`pp-repost-date-${contentId}`}
                    className="mb-1.5 block t-label text-[var(--text-tertiary)]"
                  >
                    Data do repost
                  </label>
                  <PropertyDatePicker
                    variant="field"
                    ariaLabel="Data do repost"
                    placeholder="Selecionar data"
                    value={repostDate}
                    onChange={setRepostDate}
                  />
                </div>
                <AppButton
                  variant="secondary"
                  leftIcon={<RefreshCw className="h-4 w-4" />}
                  disabled={!referencia || !repostDate}
                  onClick={() => {
                    if (!referencia || !repostDate) return;
                    const ciclo1 = draft.plataformas.filter(
                      item => cicloDaPublicacao(item) === 1 && item.status !== 'nao_publicada' && item.status !== 'removida',
                    );
                    const platformIds = [...new Set(
                      (ciclo1.length > 0 ? ciclo1 : draft.plataformas).map(item => item.platformId),
                    )];
                    const ids = platformIds.includes(referencia.id)
                      ? platformIds
                      : [referencia.id, ...platformIds];
                    onChange({
                      plataformas: criarCicloDeRepost({
                        publicacoes: draft.plataformas,
                        contentId,
                        platformIds: ids.length > 0 ? ids : [referencia.id],
                        publishDate: `${repostDate}T12:00:00.000Z`,
                      }),
                    });
                    setRepostDate(null);
                  }}
                >
                  Repostar
                </AppButton>
              </div>
            </div>
          </div>
        ) : (
          <>
            <PublishScheduleField
              idPrefix={`pp-schedule-${contentId || 'novo'}`}
              dateLabel="Data prevista"
              timeLabel="Horário"
              date={publishDateOnly || null}
              time={draft.publishTime}
              postingTimeEntries={state.postingTimeEntries}
              platforms={state.platforms}
              pilar={pilar}
              onDateChange={nextDate => {
                const mudanca = mudarDataPrincipal(draft, nextDate, contentId);
                if (mudanca) onChange(mudanca);
              }}
              onTimeChange={nextTime => onChange(mudarHoraPrincipal(draft, nextTime, contentId))}
            />

            <div className="inline-flex items-center gap-1.5 t-meta text-[var(--text-tertiary)]">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{scheduleHintText}</span>
            </div>

            {showPublishActions ? (
              <div className="stack-xs border-t border-[var(--border-color)] pt-4">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {publicadaPrimeiro ? [botaoProgramar, botaoPublicada] : [botaoPublicada, botaoProgramar]}
                </div>
                {!confirmacao.pode ? (
                  <Text variant="meta" as="p" className="text-right text-[var(--text-tertiary)]">
                    {confirmacao.texto}
                  </Text>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </Surface>

      {/* 2. Contas e legendas (em abas, sem repetição) */}
      <PlatformCopyEditor
        {...editorProps}
        embedded
        mainPublishDate={draft.publishDate}
        mainPublishTime={draft.publishTime}
        renderActiveAccountExtra={plataforma => {
          const diaDaConta = plataforma.publishDate ? plataforma.publishDate.slice(0, 10) : '';
          const horaDaConta = normalizeTime(plataforma.publishTime);
          const conta = contaDaRef(plataforma.platformId, state.platforms);
          const nomeCompleto = conta ? rotuloConta(conta) : plataforma.platformId;
          const situacao = normalizePublicacaoStatus(plataforma.status);
          const contaPublicada = situacao === 'publicada';
          const podeSair = !isPosted || !contaPublicada;

          const outroDia = Boolean(diaDaConta) && diaDaConta !== publishDateOnly;
          const outraHora = Boolean(horaDaConta) && horaDaConta !== mainTimeNorm;
          const hasOverride = outroDia || outraHora;
          const scheduleExpanded = hasOverride || Boolean(expandedScheduleIds[plataforma.id]);

          const actualIso = plataforma.realizadaApiEm ?? plataforma.realizadaManualEm ?? (contaPublicada ? draft.postedAt : null);
          const actualLocal = splitIsoLocal(actualIso);
          const editingActual = Boolean(editingActualIds[plataforma.id]);
          const plannedDiffersAccount = Boolean(
            contaPublicada && diaDaConta && actualLocal.dateOnly && diaDaConta !== actualLocal.dateOnly,
          );

          const followSummary = publishDateOnly
            ? `Segue a previsão · ${formatDateShort(publishDateOnly)}${mainTimeNorm ? ` às ${mainTimeNorm}` : ''}`
            : 'Segue a previsão';

          return (
            <div className="stack-xs">
              <div className="flex flex-wrap items-center gap-2">
                <SeloDaConta status={plataforma.status} />
                {contaPublicada ? (
                  <>
                    <Text variant="meta" as="span" className="text-[var(--text-secondary)]">
                      {actualIso ? `Publicado em ${formatIsoShortDisplay(actualIso)}` : 'Publicado'}
                    </Text>
                    {plannedDiffersAccount ? (
                      <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">
                        · Previsto: {formatDateShort(diaDaConta)}
                      </Text>
                    ) : null}
                    {!plataforma.realizadaApiEm ? (
                      <AppButton
                        size="xs"
                        variant="ghost"
                        leftIcon={<Clock className="h-3.5 w-3.5" />}
                        className="text-[var(--brand-accent-strong)] hover:bg-[var(--brand-accent-soft,var(--bg-hover))] hover:text-[var(--brand-accent-strong)]"
                        onClick={() =>
                          setEditingActualIds(prev => ({
                            ...prev,
                            [plataforma.id]: !prev[plataforma.id],
                          }))
                        }
                      >
                        {editingActual ? 'Concluir' : 'Corrigir horário'}
                      </AppButton>
                    ) : null}
                  </>
                ) : !scheduleExpanded ? (
                  <>
                    <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">
                      {followSummary}
                    </Text>
                    <AppButton
                      size="xs"
                      variant="ghost"
                      leftIcon={<Clock className="h-3.5 w-3.5" />}
                      className="text-[var(--brand-accent-strong)] hover:bg-[var(--brand-accent-soft,var(--bg-hover))] hover:text-[var(--brand-accent-strong)]"
                      onClick={() =>
                        setExpandedScheduleIds(prev => ({...prev, [plataforma.id]: true}))
                      }
                    >
                      Horário próprio
                    </AppButton>
                  </>
                ) : null}
                {podeSair ? (
                  <div className="ml-auto">
                    <MoreMenu
                      size="sm"
                      label={`Mais opções de ${nomeCompleto}`}
                      items={[
                        {
                          id: 'nao-vai',
                          label: 'Não vai ao ar nesta conta',
                          onClick: () => setSaida({id: plataforma.id, status: 'nao_publicada', rotulo: nomeCompleto}),
                        },
                        {
                          id: 'removida',
                          label: 'Removida da rede',
                          tone: 'danger',
                          onClick: () => setSaida({id: plataforma.id, status: 'removida', rotulo: nomeCompleto}),
                        },
                      ]}
                    />
                  </div>
                ) : null}
              </div>

              {contaPublicada && editingActual && !plataforma.realizadaApiEm ? (
                <Surface variant="info" padding="sm" className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`pp-acc-actual-date-${plataforma.id}`}
                      className="mb-1 block t-meta text-[var(--text-tertiary)]"
                    >
                      Data real
                    </label>
                    <PropertyDatePicker
                      variant="field"
                      ariaLabel={`Data real em ${nomeCompleto}`}
                      placeholder="Selecionar data"
                      value={actualLocal.dateOnly || null}
                      onChange={nextDate => {
                        const iso = combineLocalToIso(nextDate, actualLocal.time || '12:00');
                        onChange({
                          plataformas: updatePlatform(draft.plataformas, plataforma.id, {
                            realizadaManualEm: iso,
                          }),
                        });
                      }}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`pp-acc-actual-time-${plataforma.id}`}
                      className="mb-1 block t-meta text-[var(--text-tertiary)]"
                    >
                      Horário real
                    </label>
                    <TimeField
                      id={`pp-acc-actual-time-${plataforma.id}`}
                      ariaLabel={`Horário real em ${nomeCompleto}`}
                      value={actualLocal.time}
                      onChange={nextTime => {
                        const dateBase = actualLocal.dateOnly || hojeLocal();
                        const iso = combineLocalToIso(dateBase, nextTime || '12:00');
                        onChange({
                          plataformas: updatePlatform(draft.plataformas, plataforma.id, {
                            realizadaManualEm: iso,
                          }),
                        });
                      }}
                    />
                  </div>
                </Surface>
              ) : null}

              {!contaPublicada && scheduleExpanded ? (
                <Surface variant="info" padding="sm" className="stack-xs">
                  <PublishScheduleField
                    idPrefix={`pp-acc-sched-${plataforma.id}`}
                    dateLabel="Data própria"
                    timeLabel="Horário próprio"
                    compact
                    date={diaDaConta || publishDateOnly || null}
                    time={horaDaConta || mainTimeNorm}
                    postingTimeEntries={state.postingTimeEntries}
                    platforms={state.platforms}
                    platformId={plataforma.platformId}
                    pilar={pilar}
                    onDateChange={nextDate => {
                      onChange({
                        plataformas: updatePlatform(draft.plataformas, plataforma.id, {
                          publishDate: nextDate ? `${nextDate}T12:00:00.000Z` : null,
                          publishDateEnabled: Boolean(nextDate),
                        }),
                      });
                    }}
                    onTimeChange={nextTime => {
                      onChange({
                        plataformas: updatePlatform(draft.plataformas, plataforma.id, {
                          publishTime: nextTime,
                        }),
                      });
                    }}
                  />
                  <div className="flex justify-end">
                    <AppButton
                      size="xs"
                      variant="ghost"
                      className="text-[var(--brand-accent-strong)] hover:bg-[var(--brand-accent-soft,var(--bg-hover))] hover:text-[var(--brand-accent-strong)]"
                      onClick={() => {
                        setExpandedScheduleIds(prev => ({...prev, [plataforma.id]: false}));
                        onChange({
                          plataformas: updatePlatform(draft.plataformas, plataforma.id, {
                            publishDate: draft.publishDate ?? null,
                            publishDateEnabled: Boolean(draft.publishDate),
                            publishTime: draft.publishTime ?? null,
                          }),
                        });
                      }}
                    >
                      Seguir previsão
                    </AppButton>
                  </div>
                </Surface>
              ) : null}

              {contaPublicada || Boolean(plataforma.postUrl) ? (
                <Surface variant="info" padding="sm" className="stack-xs">
                  <label
                    htmlFor={`pp-acc-link-${plataforma.id}`}
                    className="block t-meta text-[var(--text-tertiary)]"
                  >
                    Link da publicação
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id={`pp-acc-link-${plataforma.id}`}
                      type="url"
                      aria-label={`Link em ${nomeCompleto}`}
                      value={plataforma.postUrl ?? ''}
                      placeholder="https://"
                      onChange={event =>
                        onChange({
                          plataformas: updatePlatform(draft.plataformas, plataforma.id, {
                            postUrl: event.target.value.trim() || null,
                          }),
                        })
                      }
                      className="input min-w-0 flex-1 bg-[var(--bg-primary)] px-3"
                    />
                    <AppButton
                      size="sm"
                      variant="secondary"
                      disabled={!plataforma.postUrl?.trim()}
                      leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                      onClick={() => {
                        const raw = plataforma.postUrl?.trim();
                        if (!raw) return;
                        const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
                        window.open(href, '_blank', 'noopener,noreferrer');
                      }}
                    >
                      Abrir
                    </AppButton>
                  </div>
                  {plataforma.postCodigo ? (
                    <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                      Código {plataforma.postCodigo}
                    </Text>
                  ) : null}
                </Surface>
              ) : null}
            </div>
          );
        }}
      />

      {/* 3. Métricas (quando publicado e há contas) */}
      {isPosted && contasMarcadas.length > 0 ? (
        <MetricasDaPublicacao
          contentId={contentId}
          publicacoes={contasMarcadas}
          nomeDa={nomeDaConta}
        />
      ) : null}

      <BottomSheet
        open={programChecklist !== null}
        onClose={() => setProgramChecklist(null)}
        desktopMaxW="max-w-lg"
        ariaLabel="Programar mesmo assim?"
      >
        <OverlayHeader title="Programar mesmo assim?" onClose={() => setProgramChecklist(null)} />
        <OverlayBody className="stack-md p-6">
          <Text variant="secondary" as="p" className="text-[var(--text-secondary)]">
            Antes de <strong>Programar</strong>, confira estes pontos pendentes:
          </Text>
          <ul className="stack-xs">
            {(programChecklist ?? []).map(issue => (
              <li
                key={issue}
                className="flex items-start gap-2 rounded-[var(--radius-input)] bg-[var(--warning-soft,var(--bg-hover))] px-3 py-2.5 t-secondary text-[var(--text-primary)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden />
                <span>{issue}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <AppButton variant="secondary" onClick={() => setProgramChecklist(null)}>
              Voltar
            </AppButton>
            <AppButton
              variant="primary"
              onClick={() => {
                setProgramChecklist(null);
                if (confirmacao.pode) onChange({plataformas: confirmacao.publicacoes});
              }}
            >
              Programar agora
            </AppButton>
          </div>
        </OverlayBody>
      </BottomSheet>

      <ConfirmModal
        open={saida !== null}
        message={
          saida
            ? saida.status === 'nao_publicada'
              ? `${saida.rotulo} não vai ao ar neste roteiro? A conta sai das previstas e fica desmarcada.`
              : `Marcar ${saida.rotulo} como removida da rede? A conta sai das previstas e fica desmarcada.`
            : ''
        }
        confirmLabel={saida?.status === 'removida' ? 'Marcar como removida' : 'Não vai ao ar'}
        cancelLabel="Voltar"
        onConfirm={() => {
          const atual = saida;
          setSaida(null);
          if (atual) onChange({plataformas: setPublicacaoStatus(draft.plataformas, atual.id, atual.status)});
        }}
        onCancel={() => setSaida(null)}
      />
    </div>
  );
}
