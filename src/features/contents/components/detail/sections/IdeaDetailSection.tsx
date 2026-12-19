import {ArrowRight, Layers, Palette} from 'lucide-react';
import {RichTextEditor} from '../../../../../components/editors/RichTextEditor';
import {AppButton} from '../../../../../components/ui/AppButton';
import {Skeleton} from '../../../../../components/ui/Skeleton';
import {Surface} from '../../../../../components/ui/Surface';
import {TagSelect} from '../../../../../components/ui/TagSelect';
import {Text} from '../../../../../components/ui/Text';
import type {BibliotecaItem, Pilar, Serie} from '../../../../../lib/databaseTypes';
import {aplicarEscolhasDaSerie, marcarEscolhaManual} from '../../../../editorial/lib/escolhasSerie';
import {useAppContext} from '../../../../../context/AppContext';
import {DestinationChips} from '../../../../editorial/components/DestinationChips';
import {LivroMultiSelect} from '../LivroMultiSelect';
import {TemaField} from '../TemaField';
import {DraftSaveBar} from '../DraftSaveBar';
import type {ScriptDraft} from './RoteiroSection';
import {contasAtivas} from '../../../../contas/lib/contas';
import {seriesParaFiltro} from '../../../../settings/lib/serieAgrupamento';
import {isScriptReferenceNote} from '../../../lib/youtubeReferencias';

type IdeaDraft = Pick<
  ScriptDraft,
  'title' | 'notes' | 'scriptNotes' | 'pilarId' | 'seriesId' | 'temaIds' | 'bibliotecaItemId' | 'livroIds' | 'plataformas'
>;

interface IdeaOrganizationPanelProps {
  draft: IdeaDraft;
  series: Serie[];
  pilares: Pilar[];
  bibliotecaItems: BibliotecaItem[];
  contentId: string;
  onChange: (updates: Partial<ScriptDraft>) => void;
  /** No computador, classificação e referências ficam lado a lado. No celular, uma coluna. */
  layout?: 'stack' | 'split';
}

export function IdeaOrganizationPanel({
  draft,
  series,
  pilares,
  bibliotecaItems,
  contentId,
  onChange,
  layout = 'stack',
}: IdeaOrganizationPanelProps) {
  const {state} = useAppContext();
  const plataformasAtivas = contasAtivas(state.platforms);
  const classificacao = (
    <div className="stack-md">
      {layout === 'split' ? <Text variant="eyebrow">Classificação</Text> : null}
      <div className="stack-sm">
        <Text variant="label" as="span" className="inline-flex items-center gap-2">
          <Palette className="h-3.5 w-3.5" aria-hidden />
          Pilar
        </Text>
        <TagSelect
          label="Pilar"
          hideLabel
          id={`idea-${contentId}-pilar`}
          maxSelections={1}
          placeholder="Sem pilar"
          values={draft.pilarId ? [draft.pilarId] : []}
          onChange={values => onChange(marcarEscolhaManual(draft, 'pilar', values[0] ?? null))}
          options={pilares
            .filter(pilar => pilar.ativo || pilar.id === draft.pilarId)
            .map(pilar => ({value: pilar.id, label: pilar.nome}))}
        />
      </div>

      <div className="stack-sm">
        <Text variant="label" as="span" className="inline-flex items-center gap-2">
          <Layers className="h-3.5 w-3.5" aria-hidden />
          Série
        </Text>
        <TagSelect
          label="Série"
          hideLabel
          id={`idea-${contentId}-serie`}
          maxSelections={1}
          placeholder="Sem série"
          values={draft.seriesId ? [draft.seriesId] : []}
          onChange={values => onChange(aplicarEscolhasDaSerie(
            draft,
            series.find(serie => serie.id === values[0]) ?? null,
            series,
          ))}
          options={seriesParaFiltro(series, draft.seriesId).map(serie => ({value: serie.id, label: serie.name}))}
        />
      </div>

      <TemaField
        temaIds={draft.temaIds}
        onChange={temaIds => onChange({temaIds})}
      />
    </div>
  );
  const referencias = (
    <div className="stack-md">
      <Text variant="eyebrow">Referências e destino</Text>
      <LivroMultiSelect
        livroIds={draft.livroIds}
        bibliotecaItemId={draft.bibliotecaItemId}
        bibliotecaItems={bibliotecaItems}
        onChange={onChange}
      />
      <DestinationChips
        platforms={plataformasAtivas}
        publications={draft.plataformas}
        contentId={contentId}
        onChange={plataformas => onChange({plataformas})}
      />
    </div>
  );

  return (
    <Surface variant="outlined" padding="md" className="stack-lg">
      <div className="stack-sm">
        <Text variant="sectionTitle">Organização</Text>
        <Text variant="secondary">
          Só o essencial enquanto a ideia ainda está tomando forma.
        </Text>
      </div>

      {layout === 'split' ? (
        <div className="grid items-start gap-[var(--space-xl)] lg:grid-cols-2">
          {classificacao}
          <div className="stack-md border-t border-[var(--border-subtle)] pt-[var(--space-lg)] lg:border-l lg:border-t-0 lg:pl-[var(--space-xl)] lg:pt-0">
            {referencias}
          </div>
        </div>
      ) : (
        <>
          {classificacao}
          <div className="stack-md border-t border-[var(--border-subtle)] pt-[var(--space-lg)]">
            {referencias}
          </div>
        </>
      )}
    </Surface>
  );
}

interface IdeaDetailSectionProps extends IdeaOrganizationPanelProps {
  bodyLoading?: boolean;
  bodyError?: string | null;
  onRetryBody?: () => void;
  mobile?: boolean;
  onPromote: () => void;
  authorName: string;
  saveState?: 'idle' | 'saving' | 'saved' | 'error';
  onSave?: () => void;
  hasUnsavedChanges?: boolean;
}

export function IdeaDetailSection({
  draft,
  series,
  pilares,
  bibliotecaItems,
  contentId,
  onChange,
  bodyLoading = false,
  bodyError = null,
  onRetryBody,
  mobile = false,
  onPromote,
  authorName,
  saveState = 'idle',
  onSave,
  hasUnsavedChanges = false,
}: IdeaDetailSectionProps) {
  const annotationHandlers = {
    onAddAnnotation: (text: string, selection: {from: number; to: number}, comment: string) =>
      onChange({
        scriptNotes: [
          ...(draft.scriptNotes || []),
          {
            id: Math.random().toString(36).slice(2, 11),
            text,
            selection,
            comment,
            color: 'color-mix(in srgb, var(--warning), transparent 50%)',
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    onRemoveAnnotation: (id: string) =>
      onChange({scriptNotes: (draft.scriptNotes || []).filter(note => note.id !== id)}),
    onUpdateAnnotation: (id: string, comment: string, color?: string) =>
      onChange({
        scriptNotes: (draft.scriptNotes || []).map(note =>
          note.id === id ? {...note, comment, color} : note
        ),
      }),
  };

  const editor = (
    <Surface
      as="section"
      variant="outlined"
      padding="none"
      className="flex flex-col overflow-visible"
    >
      <div className="stack-sm border-b border-[var(--border-color)] px-4 py-4 md:px-6">
        <Text variant="sectionTitle">Texto da ideia</Text>
        <Text variant="secondary">
          Desenvolva o argumento, guarde exemplos e rascunhe o caminho que o roteiro pode seguir.
        </Text>
      </div>

      {bodyLoading ? (
        <div className="stack-sm flex-1 p-4 md:p-6" aria-busy="true" aria-label="Carregando ideia">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      ) : bodyError ? (
        <div className="stack-md flex-1 items-center justify-center p-6 text-center">
          <Text variant="sectionTitle">Não foi possível carregar a ideia</Text>
          <Text variant="secondary">{bodyError}</Text>
          {onRetryBody ? (
            <AppButton type="button" variant="secondary" size="sm" onClick={onRetryBody}>
              Tentar novamente
            </AppButton>
          ) : null}
        </div>
      ) : (
        <RichTextEditor
          variant="workspace"
          content={draft.notes ?? ''}
          onChange={html => onChange({notes: html})}
          placeholder="Escreva livremente. Este texto vai junto quando a ideia for transformada em roteiro."
          documentTitle={draft.title?.trim() || 'Nova ideia'}
          authorName={authorName}
          annotations={(draft.scriptNotes || []).filter(note => !isScriptReferenceNote(note))}
          saveState={saveState}
          saveAction={
            onSave ? (
              <DraftSaveBar
                onSave={onSave}
                saveState={saveState}
                hasUnsavedChanges={hasUnsavedChanges}
              />
            ) : null
          }
          editorCanvasClassName={mobile ? 'min-h-[18rem] px-4 pt-4' : 'min-h-[18rem]'}
          editorViewportClassName="overflow-visible"
          className={mobile ? 'idea-mobile-sheet rounded-none border-0' : 'rounded-none border-0'}
          compactMobileComposer={mobile}
          {...annotationHandlers}
        />
      )}
    </Surface>
  );

  if (mobile) {
    return (
      <div className="stack-md">
        <Text variant="pageTitle" as="div">
          <input
            value={draft.title === 'Ideia sem título' ? '' : draft.title}
            onChange={event => onChange({title: event.target.value})}
            className="w-full border-0 bg-transparent py-1 font-[inherit] leading-[inherit] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)]"
            placeholder="Título da ideia"
            aria-label="Título da ideia"
          />
        </Text>
        {editor}
        <IdeaOrganizationPanel
          draft={draft}
          series={series}
          pilares={pilares}
          bibliotecaItems={bibliotecaItems}
          contentId={contentId}
          onChange={onChange}
        />
        <AppButton
          type="button"
          variant="primary"
          size="lg"
          fullWidth
          rightIcon={<ArrowRight className="h-4 w-4" />}
          onClick={onPromote}
        >
          Transformar em roteiro
        </AppButton>
      </div>
    );
  }

  return (
    <div className="stack-md">
      {editor}
      <IdeaOrganizationPanel
        layout="split"
        draft={draft}
        series={series}
        pilares={pilares}
        bibliotecaItems={bibliotecaItems}
        contentId={contentId}
        onChange={onChange}
      />
    </div>
  );
}
