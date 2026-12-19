import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {useNavigate} from 'react-router-dom';
import {Clapperboard, Search} from 'lucide-react';
import {PropertyDatePicker} from '../../../../components/ui/PropertyDatePicker';
import {AppButton} from '../../../../components/ui/AppButton';
import {SelectField} from '../../../../components/ui/SelectField';
import {selectOptionsFromChildren} from '../../../../components/ui/SelectMenu';
import {Surface} from '../../../../components/ui/Surface';
import {Text} from '../../../../components/ui/Text';
import {TimeField} from '../../../../components/ui/TimeField';
import {useAppContext} from '../../../../context/AppContext';
import type {Pilar, Serie} from '../../../../lib/databaseTypes';
import {dia} from '../../../../lib/dates';
import {cn} from '../../../../lib/utils';
import {CONTENT_STATUS, getContentBlockSummary, getStatusOptions, statusWithReviewStage} from '../../lib/contentPipeline';
import {mudarDataPrincipal, mudarHoraPrincipal} from '../../lib/dataPrincipal';
import {isPostProductionMode} from '../../lib/postProductionFlow';
import {
  isScriptReferenceNote,
  mergeScriptNotesWithReferences,
  splitScriptCommentsAndReferences,
  type YoutubeReferencia,
} from '../../lib/youtubeReferencias';
import {isReviewStageEnabled} from '../../../settings/lib/reviewStage';
import {aplicarEscolhasDaSerie, marcarEscolhaManual} from '../../../editorial/lib/escolhasSerie';
import {pilarDoConteudo} from '../../../editorial/lib/herancaSerie';
import {caminhoDaSerie, filhosDaSerie} from '../../../editorial/lib/serieArvore';
import {escopoTemporadas, temporadaNoEscopo, temporadasDoEscopo} from '../../../editorial/lib/temporadas';
import {tipoDaSerie} from '../../../settings/lib/serieAgrupamento';
import {FuncaoEditorialFields} from './ContentOperationalPanel';
import {AvisoTrocaSerieModal} from './DerivarConteudoDialog';
import {
  FormatoVisualField,
  HerancaOrigemBadge,
  ProntoParaPublicarToggle,
  resolverOrigemFuncaoBadge,
  resolverOrigemPilarBadge,
} from './EditorialStatusControls';
import {LivroMultiSelect} from './LivroMultiSelect';
import {PlatformCopyEditor} from './PlatformCopyEditor';
import {PublishScheduleField} from './PublishScheduleField';
import {RelacionadosSection} from './RelacionadosSection';
import {TemaField} from './TemaField';
import {YoutubeReferenciasColumn} from './YoutubeReferenciasColumn';
import {objetivoDoConteudo} from '../../../editorial/lib/herancaSerie';
import type {ScriptDraft} from './sections/RoteiroSection';

interface ContentManageWorkspaceProps {
  contentId: string;
  draft: ScriptDraft;
  disabled?: boolean;
  series: Serie[];
  pilares: Pilar[];
  authorName?: string;
  onChange: (updates: Partial<ScriptDraft>) => void;
  /** Abre a escolha de bloco. Usado ao entrar em Produção. */
  onAddToBlock?: () => void;
}

function toIsoDate(dateOnly: string | null) {
  return dateOnly ? `${dateOnly}T12:00:00.000Z` : null;
}

function clockInputValue(value: string | null | undefined) {
  const match = /^(\d{2}):(\d{2})/.exec(value?.trim() ?? '');
  return match ? `${match[1]}:${match[2]}` : '';
}

function FieldLabel({icon, children}: {icon?: ReactNode; children: string}) {
  return (
    <Text variant="secondary" as="span" className="mb-1.5 flex items-center gap-2 text-[var(--text-secondary)]">
      {icon}
      {children}
    </Text>
  );
}

function ManageSelect({
  value,
  onChange,
  children,
  ariaLabel,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  ariaLabel: string;
  disabled?: boolean;
}) {
  // Lista do design system (flutuante no mouse, folha no toque); as opções vêm dos `<option>` filhos.
  return (
    <SelectField
      block
      ariaLabel={ariaLabel}
      value={value}
      disabled={disabled}
      onChange={onChange}
      options={selectOptionsFromChildren(children)}
      className="min-h-11 md:min-h-11"
    />
  );
}

function ScheduleMoment({
  idPrefix,
  label,
  date,
  time,
  disabled,
  onDate,
  onTime,
}: {
  idPrefix: string;
  label: string;
  date: string | null;
  time: string | null | undefined;
  disabled: boolean;
  onDate: (date: string | null) => void;
  onTime: (time: string | null) => void;
}) {
  const timeId = `${idPrefix}-time`;
  return (
    <div className="min-w-0">
      <FieldLabel>{label}</FieldLabel>
      <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-2">
        <PropertyDatePicker
          variant="field"
          ariaLabel={`Data de ${label.toLowerCase()}`}
          placeholder="Selecionar data"
          disabled={disabled}
          className={cn(
            'input flex h-11 items-center py-0',
            !date && 'text-[var(--text-tertiary)]',
          )}
          value={date}
          onChange={onDate}
        />
        <div className="min-w-0">
          <label htmlFor={timeId} className="sr-only">
            {`Horário de ${label.toLowerCase()}`}
          </label>
          <TimeField
            id={timeId}
            ariaLabel={`Horário de ${label.toLowerCase()}`}
            disabled={disabled}
            value={clockInputValue(time)}
            onChange={value => onTime(value || null)}
          />
        </div>
      </div>
    </div>
  );
}

export function ContentManageWorkspace({
  contentId,
  draft,
  disabled = false,
  series,
  pilares,
  authorName = 'Usuario',
  onChange,
  onAddToBlock,
}: ContentManageWorkspaceProps) {
  const {state, ensureDataDomains} = useAppContext();
  const navigate = useNavigate();
  const pilarEfetivoId = pilarDoConteudo(draft, series);
  const linkedPilar = pilarEfetivoId ? pilares.find(item => item.id === pilarEfetivoId) ?? null : null;
  const linkedSerie = draft.seriesId ? series.find(item => item.id === draft.seriesId) ?? null : null;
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
  const temporadas = state.temporadas ?? [];
  const escopo = draft.seriesId ? escopoTemporadas(draft.seriesId, series) : null;
  const temporadasDisponiveis = escopo ? temporadasDoEscopo(escopo.id, temporadas) : [];
  const temporadaFora = Boolean(draft.temporadaId && (
    !draft.seriesId || !temporadaNoEscopo(draft.temporadaId, draft.seriesId, series, temporadas)
  ));
  const temQuadros = Boolean(seriePrincipal && quadrosDaSerie.length > 0);
  const publishDateOnly = draft.publishDate ? draft.publishDate.slice(0, 10) : '';
  const reviewStageEnabled = isReviewStageEnabled(state.preferences);
  const currentStatus = statusWithReviewStage(draft.status, reviewStageEnabled);
  const pilarExibidoId = pilarDoConteudo(draft, series);
  const funcaoEfetiva = objetivoDoConteudo(draft, series);
  const pilarOrigemBadge = resolverOrigemPilarBadge(draft, pilarExibidoId);
  const funcaoOrigemBadge = resolverOrigemFuncaoBadge(draft, funcaoEfetiva);
  const linkedObraIds = useMemo(
    () => Array.from(new Set([...(draft.bibliotecaItemId ? [draft.bibliotecaItemId] : []), ...(draft.livroIds ?? [])])),
    [draft.bibliotecaItemId, draft.livroIds],
  );
  const seriesFormatosExtra = useMemo(
    () => series.flatMap(item => item.formatoVisualPadrao ?? []).filter(Boolean),
    [series],
  );
  const etapas = getStatusOptions(draft.status, reviewStageEnabled);
  const [seriePendenteId, setSeriePendenteId] = useState<string | null | undefined>(undefined);

  const aplicarSerie = (serieId: string | null) => {
    const manterTemporada = Boolean(
      draft.temporadaId && serieId && temporadaNoEscopo(draft.temporadaId, serieId, series, temporadas),
    );
    onChange({
      ...aplicarEscolhasDaSerie(draft, series.find(item => item.id === serieId) ?? null, series),
      seriesId: serieId,
      temporadaId: manterTemporada ? draft.temporadaId : null,
    });
  };

  // Publicado trava o resto da gestão. Série, quadro e pilar continuam editáveis.
  const pedirTrocaSerie = (serieId: string | null) => {
    if (serieId === (seriePrincipal?.id ?? null)) return;
    if (draft.seriesId) {
      setSeriePendenteId(serieId);
      return;
    }
    aplicarSerie(serieId);
  };

  useEffect(() => {
    void ensureDataDomains(['library', 'production', 'recording']).catch(() => undefined);
  }, [ensureDataDomains]);

  const bloco = contentId ? getContentBlockSummary(contentId, state.recordingBlocks) : null;
  const carrossel = draft.writingMode === 'carrossel';
  const emProducao = currentStatus === CONTENT_STATUS.PRODUCAO;
  const postProduction = isPostProductionMode(draft);
  const isPosted = currentStatus === CONTENT_STATUS.POSTADO || Boolean(draft.postedAt);
  const {references: visualReferences, legacyBlockNotes} = useMemo(
    () => splitScriptCommentsAndReferences(draft.scriptNotes, draft.youtubeBlocos),
    [draft.scriptNotes, draft.youtubeBlocos],
  );
  const notasGerais = draft.referencias ?? (legacyBlockNotes || '');
  const recordedLabel = draft.recordedAt && !Number.isNaN(new Date(draft.recordedAt).getTime())
    ? dia(draft.recordedAt)
    : null;
  const postedLabel = useMemo(() => {
    if (!draft.postedAt) return null;
    const parsed = new Date(draft.postedAt);
    if (Number.isNaN(parsed.getTime())) return null;
    const hh = String(parsed.getHours()).padStart(2, '0');
    const mm = String(parsed.getMinutes()).padStart(2, '0');
    return `${dia(draft.postedAt)} às ${hh}:${mm}`;
  }, [draft.postedAt]);

  const handleUpdateReference = (refId: string, patch: {links: string[]; nota?: string}) => {
    const nextRefs: YoutubeReferencia[] = visualReferences.map(item => (
      item.id === refId ? {...item, links: patch.links, nota: patch.nota} : item
    ));
    onChange({
      scriptNotes: mergeScriptNotesWithReferences(draft.scriptNotes, nextRefs, authorName),
      ...(!draft.referencias && legacyBlockNotes ? {referencias: legacyBlockNotes} : {}),
    });
  };

  const handleRemoveReference = (refId: string) => {
    const nextRefs = visualReferences.filter(item => item.id !== refId);
    onChange({
      scriptNotes: mergeScriptNotesWithReferences(draft.scriptNotes, nextRefs, authorName),
      ...(!draft.referencias && legacyBlockNotes ? {referencias: legacyBlockNotes} : {}),
    });
  };

  const handleNotasReferenciaChange = (value: string) => {
    onChange({
      referencias: value,
      ...(visualReferences.length > 0 && !(draft.scriptNotes ?? []).some(isScriptReferenceNote)
        ? {scriptNotes: mergeScriptNotesWithReferences(draft.scriptNotes, visualReferences, authorName)}
        : {}),
    });
  };

  const mudarEtapa = (status: string) => {
    onChange({status});
    if (
      status === CONTENT_STATUS.PRODUCAO
      && currentStatus !== CONTENT_STATUS.PRODUCAO
      && !carrossel
      && !bloco
    ) {
      onAddToBlock?.();
    }
  };

  return (
    <div className="stack-lg">
      <AvisoTrocaSerieModal
        open={seriePendenteId !== undefined}
        onConfirm={() => {
          aplicarSerie(seriePendenteId ?? null);
          setSeriePendenteId(undefined);
        }}
        onCancel={() => setSeriePendenteId(undefined)}
      />
      <Text variant="sectionTitle" as="h2" className="sr-only">Gestão do roteiro</Text>

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.85fr)]">
        <PlatformCopyEditor
          embedded
          plataformas={draft.plataformas}
          pilar={linkedPilar}
          serie={linkedSerie}
          disabled={disabled}
          contentId={contentId}
          status={draft.status}
          formatoVisual={draft.formatoVisual}
          writingMode={draft.writingMode}
          legendaBase={draft.legendaBase}
          titulo={draft.title}
          onTituloChange={title => onChange({title})}
          youtubeTitulo={draft.youtubeTitulo}
          youtubeDescricao={draft.youtubeDescricao}
          onYoutubeCopyChange={patch => onChange(patch)}
          onChange={plataformas => onChange({plataformas})}
        />

        <Surface variant="outlined" padding="lg" className="bg-[var(--bg-elevated)]">
          <Text variant="sectionTitle" as="h3">Organização</Text>
          <div className="mt-4 stack-md">
            <label className="block">
              <FieldLabel>Etapa</FieldLabel>
              <ManageSelect
                ariaLabel="Etapa"
                disabled={disabled}
                value={currentStatus}
                onChange={mudarEtapa}
              >
                {/* Todas as etapas, na ordem. Dá para pular ou voltar. */}
                {etapas.map(etapa => (
                  <option key={etapa.status} value={etapa.status} disabled={!etapa.disponivel}>
                    {etapa.atual ? `${etapa.status} (atual)` : etapa.status}
                  </option>
                ))}
              </ManageSelect>
            </label>

            <div className="border-t border-[var(--border-color)]" aria-hidden />

            <label className="block">
              <FieldLabel>Série</FieldLabel>
              <ManageSelect
                ariaLabel="Série"
                value={seriePrincipal?.id ?? ''}
                onChange={value => pedirTrocaSerie(value || null)}
              >
                <option value="">Sem série</option>
                {seriesPrincipais.map(item => (
                  <option key={item.id} value={item.id}>
                    {caminhoDaSerie(item.id, series).map(node => node.name).join(' · ')}
                  </option>
                ))}
              </ManageSelect>
            </label>

            <div className={cn(temQuadros ? 'grid gap-3 sm:grid-cols-2' : 'block')}>
              {temQuadros && seriePrincipal ? (
                <label className="block min-w-0">
                  <FieldLabel>Quadro</FieldLabel>
                  <ManageSelect
                    ariaLabel="Quadro"
                    value={tipoLinked === 'quadro' && linkedSerie ? linkedSerie.id : ''}
                    onChange={quadroId => aplicarSerie(quadroId || seriePrincipal.id)}
                  >
                    <option value="">Sem quadro</option>
                    {quadrosDaSerie.map(quadro => (
                      <option key={quadro.id} value={quadro.id}>{quadro.name}</option>
                    ))}
                  </ManageSelect>
                </label>
              ) : null}

              <div className="block min-w-0">
                <label className="block">
                  <FieldLabel>Temporada</FieldLabel>
                  <ManageSelect
                    ariaLabel="Temporada"
                    disabled={disabled || (!escopo && !draft.temporadaId)}
                    value={draft.temporadaId ?? ''}
                    onChange={temporadaId => onChange({temporadaId: temporadaId || null})}
                  >
                    <option value="">Sem temporada</option>
                    {temporadasDisponiveis.map(temporada => (
                      <option key={temporada.id} value={temporada.id}>{temporada.nome}</option>
                    ))}
                    {temporadaFora && draft.temporadaId ? (
                      <option value={draft.temporadaId}>
                        {temporadas.find(item => item.id === draft.temporadaId)?.nome ?? 'Temporada anterior'} (reorganizar)
                      </option>
                    ) : null}
                  </ManageSelect>
                </label>
                {linkedSerie && (!escopo || temporadasDisponiveis.length === 0) && !disabled ? (
                  <AppButton
                    variant="ghost"
                    size="xs"
                    className="mt-1"
                    onClick={() => navigate(`/series/${escopo?.id ?? linkedSerie.id}?nova=temporada`)}
                  >
                    Criar temporada
                  </AppButton>
                ) : null}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 stack-xs">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <FieldLabel>Pilar</FieldLabel>
                  <HerancaOrigemBadge
                    origem={pilarOrigemBadge}
                    canRestore={Boolean(draft.seriesId && !draft.classificacaoCongeladaEm)}
                    onRestore={() => onChange({pilarId: null, pilarOrigem: 'herdada'})}
                  />
                </div>
                <ManageSelect
                  ariaLabel="Pilar"
                  value={pilarExibidoId ?? ''}
                  onChange={value => onChange(marcarEscolhaManual(draft, 'pilar', value || null))}
                >
                  <option value="">Sem pilar</option>
                  {pilares
                    .filter(item => item.ativo || item.id === pilarExibidoId)
                    .map(item => (
                      <option key={item.id} value={item.id}>{item.nome}</option>
                    ))}
                </ManageSelect>
              </div>
              <div className="min-w-0 stack-xs">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <FieldLabel>Objetivo</FieldLabel>
                  <HerancaOrigemBadge
                    origem={funcaoOrigemBadge}
                    canRestore={Boolean(draft.seriesId && !draft.classificacaoCongeladaEm)}
                    onRestore={() => onChange({funcao: null, funcaoOrigem: 'herdada'})}
                  />
                </div>
                <FuncaoEditorialFields
                  draft={draft}
                  serie={linkedSerie}
                  onChange={onChange}
                  variant="form"
                  formPart="funcao"
                  formLabel={<span className="sr-only">Objetivo</span>}
                />
              </div>
            </div>

            <FormatoVisualField
              id={`manage-formato-visual-${contentId || 'novo'}`}
              value={draft.formatoVisual}
              extraOptions={seriesFormatosExtra}
              disabled={disabled}
              onChange={formatoVisual => onChange({formatoVisual})}
            />

            <ProntoParaPublicarToggle
              draft={draft}
              disabled={disabled}
              onChange={onChange}
            />

            <div>
              <FieldLabel>Temas</FieldLabel>
              <TemaField
                temaIds={draft.temaIds}
                linkedObraIds={linkedObraIds}
                onChange={temaIds => onChange({temaIds})}
                selectProps={{
                  hideLabel: true,
                  placeholder: 'Adicionar tema, ex.: Halloween',
                  controlClassName: 'min-h-11',
                }}
              />
            </div>

            <div className="border-t border-[var(--border-color)]" aria-hidden />

            <FuncaoEditorialFields
              draft={draft}
              serie={linkedSerie}
              onChange={onChange}
              variant="form"
              formPart="grade"
            />
          </div>
        </Surface>

        <Surface variant="outlined" padding="lg" className="bg-[var(--bg-elevated)]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <Text variant="sectionTitle" as="h3">
              {postProduction ? (isPosted ? 'Publicação' : 'Previsão de publicação') : 'Datas'}
            </Text>
            {postProduction && recordedLabel ? (
              <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">
                Gravado em {recordedLabel}
              </Text>
            ) : null}
          </div>
          {emProducao && !carrossel ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] pb-4">
              <div className="min-w-0">
                <Text variant="bodyStrong" as="p">Bloco de gravação</Text>
                <Text variant="meta" as="p" className="mt-1 text-[var(--text-secondary)]">
                  {bloco
                    ? `No bloco ${bloco.block.name}`
                    : 'Este roteiro ainda não está em um bloco.'}
                </Text>
              </div>
              {!bloco && onAddToBlock ? (
                <AppButton
                  type="button"
                  variant="secondary"
                  disabled={disabled}
                  leftIcon={<Clapperboard className="h-4 w-4" />}
                  onClick={onAddToBlock}
                >
                  Adicionar a um bloco
                </AppButton>
              ) : null}
            </div>
          ) : null}
          {postProduction ? (
            <div className="mt-3">
              {isPosted ? (
                <Text variant="body" as="p" className="text-[var(--text-secondary)]">
                  {postedLabel ? `Publicado em ${postedLabel}.` : 'Conteúdo publicado.'}
                </Text>
              ) : (
                <PublishScheduleField
                  idPrefix={`gestao-publicacao-${contentId || 'novo'}`}
                  dateLabel="Data prevista"
                  timeLabel="Horário"
                  date={publishDateOnly || null}
                  time={draft.publishTime}
                  disabled={disabled}
                  postingTimeEntries={state.postingTimeEntries}
                  platforms={state.platforms}
                  pilar={linkedPilar}
                  onDateChange={date => {
                    const mudanca = mudarDataPrincipal(draft, date, contentId);
                    if (mudanca) onChange(mudanca);
                  }}
                  onTimeChange={time => onChange(mudarHoraPrincipal(draft, time, contentId))}
                />
              )}
            </div>
          ) : (
            <div className="mt-3 grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] xl:gap-6">
              <ScheduleMoment
                idPrefix={`gravacao-${contentId || 'novo'}`}
                label="Gravação"
                date={draft.recordingDate ? draft.recordingDate.slice(0, 10) : null}
                time={draft.recordingTime}
                disabled={disabled}
                onDate={date => onChange({recordingDate: toIsoDate(date)})}
                onTime={recordingTime => onChange({recordingTime})}
              />
              <span className="hidden w-px bg-[var(--border-color)] xl:block" aria-hidden />
              <div className="min-w-0">
                <PublishScheduleField
                  idPrefix={`publicacao-${contentId || 'novo'}`}
                  dateLabel="Publicação"
                  timeLabel="Horário"
                  date={publishDateOnly || null}
                  time={draft.publishTime}
                  disabled={disabled}
                  postingTimeEntries={state.postingTimeEntries}
                  platforms={state.platforms}
                  pilar={linkedPilar}
                  onDateChange={date => {
                    const mudanca = mudarDataPrincipal(draft, date, contentId);
                    if (mudanca) onChange(mudanca);
                  }}
                  onTimeChange={time => onChange(mudarHoraPrincipal(draft, time, contentId))}
                />
              </div>
            </div>
          )}
        </Surface>

        <Surface variant="outlined" padding="lg" className="bg-[var(--bg-elevated)]">
          <Text variant="sectionTitle" as="h3">Mídias citadas</Text>
          <div className="mt-3">
            <LivroMultiSelect
              livroIds={draft.livroIds}
              bibliotecaItemId={draft.bibliotecaItemId}
              bibliotecaItems={state.bibliotecaItems}
              onChange={onChange}
              selectProps={{
                hideLabel: true,
                searchable: true,
                placeholder: 'Buscar na biblioteca…',
                leadingIcon: <Search className="h-4 w-4" />,
                controlClassName: 'min-h-11',
              }}
            />
          </div>
        </Surface>

        {contentId ? (
          <Surface variant="outlined" padding="lg" className="bg-[var(--bg-elevated)] lg:col-span-2">
            <Text variant="sectionTitle" as="h3">Conteúdos relacionados</Text>
            <div className="mt-3">
              <RelacionadosSection
                contentId={contentId}
                draft={draft}
                disabled={disabled}
                onChange={onChange}
              />
            </div>
          </Surface>
        ) : null}

        {postProduction && !carrossel ? (
          <Surface variant="outlined" padding="lg" className="bg-[var(--bg-elevated)] lg:col-span-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Text variant="sectionTitle" as="h3">Referências para edição</Text>
              {visualReferences.length > 0 ? (
                <Text variant="meta" as="span" className="tabular-nums text-[var(--text-tertiary)]">
                  {visualReferences.length} {visualReferences.length === 1 ? 'referência' : 'referências'}
                </Text>
              ) : null}
            </div>
            <div className="mt-3">
              <YoutubeReferenciasColumn
                referenciasItens={visualReferences}
                roteiroHtml={draft.script ?? ''}
                notasGerais={notasGerais}
                pendingSelection={null}
                activeRefId={null}
                onSaveNew={() => undefined}
                onCancelNew={() => undefined}
                onUpdateItem={handleUpdateReference}
                onRemoveItem={handleRemoveReference}
                onSelectItem={() => undefined}
                onNotasChange={handleNotasReferenciaChange}
              />
            </div>
          </Surface>
        ) : null}
      </div>
    </div>
  );
}
