import {useEffect, useMemo, useState} from 'react';
import {ChevronDown} from 'lucide-react';
import type {ContentPlataforma} from '../../../lib/databaseTypes';
import {DestinationChips} from '../../editorial/components/DestinationChips';
import {destinosPadraoAtivos, publicacoesIniciais} from '../../editorial/lib/destinations';
import type {AppState} from '../../../app/providers/appState';
import {Dialog} from '../../../components/overlays/Dialog';
import {OverlayBody} from '../../../components/overlays/OverlayBody';
import {OverlayFooter} from '../../../components/overlays/OverlayFooter';
import {OverlayHeader} from '../../../components/overlays/OverlayHeader';
import {AppButton} from '../../../components/ui/AppButton';
import {SelectField} from '../../../components/ui/SelectField';
import {Text} from '../../../components/ui/Text';
import {useIsMobile} from '../../../hooks/useIsMobile';
import {cn} from '../../../lib/utils';
import {IdeaQuickCapture} from '../../ideas/components/IdeaQuickCapture';
import {contasAtivas} from '../../contas/lib/contas';
import {getActivePilares} from '../../settings/lib/activePilares';
import {seriesParaFiltro} from '../../settings/lib/serieAgrupamento';
import {aceitaNovasIdeias} from '../../editorial/lib/estadoEditorial';

export interface CreationIdeaInput {
  title: string;
  notes: string | null;
  pilarId: string | null;
  seriesId: string | null;
  bibliotecaItemId: string | null;
  plataformas: ContentPlataforma[];
  /** Sem título e sem texto: abre a ideia para preencher o resto. */
  abrirDetalhe?: boolean;
}

interface CreationComposerProps {
  open: boolean;
  state: AppState;
  initialOriginId?: string;
  onClose: () => void;
  onSave: (input: CreationIdeaInput) => void | Promise<void>;
}

export function CreationComposer({
  open,
  state,
  initialOriginId = '',
  onClose,
  onSave,
}: CreationComposerProps) {
  const isMobile = useIsMobile();
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [pilarId, setPilarId] = useState('');
  const [seriesId, setSeriesId] = useState('');
  const [originId, setOriginId] = useState('');
  const [plataformas, setPlataformas] = useState<ContentPlataforma[]>([]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const catalogo = useMemo(
    () => contasAtivas(state.platforms),
    [state.platforms],
  );
  const pilaresAtivos = useMemo(() => getActivePilares(state.pilares), [state.pilares]);
  const seriesDisponiveis = useMemo(
    () => seriesParaFiltro(state.series, seriesId).filter(serie => serie.id === seriesId || aceitaNovasIdeias(serie)),
    [state.series, seriesId],
  );
  const obrasDisponiveis = useMemo(
    () =>
      state.bibliotecaItems
        .filter(item => !item.deletedAt)
        .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR')),
    [state.bibliotecaItems],
  );

  useEffect(() => {
    if (!open) return;
    setOriginId(initialOriginId);
    setDetailsOpen(Boolean(initialOriginId));
    const destinos = destinosPadraoAtivos(state.editorial.destinosPadrao, catalogo);
    setPlataformas(publicacoesIniciais({destinos, contentId: ''}));
  }, [catalogo, initialOriginId, open, state.preferences]);

  const reset = () => {
    setTitle('');
    setNotes('');
    setPilarId('');
    setSeriesId('');
    setOriginId('');
    setPlataformas([]);
    setDetailsOpen(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const save = () => {
    const normalizedTitle = title.trim();
    const normalizedNotes = notes.trim();
    const temTexto = Boolean(normalizedTitle || normalizedNotes);
    if (!temTexto && plataformas.length === 0) return;

    const input: CreationIdeaInput = {
      title: normalizedTitle || 'Ideia sem título',
      notes: normalizedNotes || null,
      pilarId: pilarId || null,
      seriesId: seriesId || null,
      bibliotecaItemId: originId || null,
      plataformas,
      abrirDetalhe: !temTexto,
    };
    reset();
    onClose();
    void Promise.resolve(onSave(input)).catch(() => {
      // O aviso de sucesso ou erro aparece sem segurar o formulário.
    });
  };

  const canSaveMobile = title.trim().length > 0 || notes.trim().length > 0;

  if (isMobile) {
    return (
      <Dialog
        open={open}
        onClose={close}
        fitVisualViewport
        ariaLabel="Nova ideia"
      >
        <OverlayHeader
          title="Nova ideia"
          subtitle="Anote agora. Organize depois."
          onClose={close}
        />
        <OverlayBody className="stack-md px-4 py-3">
          <div className="stack-xs">
            <label htmlFor="mobile-idea-title" className="t-body-strong text-[var(--text-primary)]">
              Título da ideia
            </label>
            <input
              id="mobile-idea-title"
              type="text"
              value={title}
              onChange={event => setTitle(event.target.value)}
              placeholder="Qual é a ideia?"
              className="input w-full"
            />
          </div>

          <div className="stack-xs">
            <label htmlFor="mobile-idea-notes" className="t-body-strong text-[var(--text-primary)]">
              Descrição (opcional)
            </label>
            <textarea
              id="mobile-idea-notes"
              rows={3}
              value={notes}
              onChange={event => setNotes(event.target.value)}
              placeholder="O que você não quer esquecer?"
              className="input min-h-[6rem] w-full resize-y py-3"
            />
          </div>

          <div className="overflow-hidden rounded-[var(--radius-card-mobile)] border border-[var(--border-color)] bg-[var(--bg-secondary)]">
            <button
              type="button"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen(current => !current)}
              className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <div className="min-w-0 flex-1">
                <Text variant="bodyStrong" as="p">Detalhes opcionais</Text>
                <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                  Plataformas · Pilar · Série · Origem
                </Text>
              </div>
              <ChevronDown
                className={cn(
                  'h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform',
                  detailsOpen && 'rotate-180',
                )}
                aria-hidden
              />
            </button>

            {detailsOpen ? (
              <div className="stack-md border-t border-[var(--border-color)] px-4 py-3">
                <DestinationChips
                  platforms={catalogo}
                  publications={plataformas}
                  contentId=""
                  onChange={setPlataformas}
                />

                {pilaresAtivos.length > 0 ? (
                  <div className="stack-xs">
                    <label htmlFor="mobile-idea-pilar" className="t-label text-[var(--text-secondary)]">
                      Pilar
                    </label>
                    <SelectField
                      id="mobile-idea-pilar"
                      block
                      ariaLabel="Pilar"
                      value={pilarId || 'nenhum'}
                      onChange={value => setPilarId(value === 'nenhum' ? '' : value)}
                      options={[
                        {value: 'nenhum', label: 'Sem pilar'},
                        ...pilaresAtivos.map(pilar => ({value: pilar.id, label: pilar.nome})),
                      ]}
                    />
                  </div>
                ) : null}

                {seriesDisponiveis.length > 0 ? (
                  <div className="stack-xs">
                    <label htmlFor="mobile-idea-serie" className="t-label text-[var(--text-secondary)]">
                      Série
                    </label>
                    <SelectField
                      id="mobile-idea-serie"
                      block
                      ariaLabel="Série"
                      value={seriesId || 'nenhuma'}
                      onChange={value => setSeriesId(value === 'nenhuma' ? '' : value)}
                      options={[
                        {value: 'nenhuma', label: 'Sem série'},
                        ...seriesDisponiveis.map(serie => ({value: serie.id, label: serie.name})),
                      ]}
                    />
                  </div>
                ) : null}

                {obrasDisponiveis.length > 0 ? (
                  <div className="stack-xs">
                    <label htmlFor="mobile-idea-origem" className="t-label text-[var(--text-secondary)]">
                      Origem
                    </label>
                    <SelectField
                      id="mobile-idea-origem"
                      block
                      ariaLabel="Origem"
                      value={originId || 'nenhuma'}
                      onChange={value => setOriginId(value === 'nenhuma' ? '' : value)}
                      options={[
                        {value: 'nenhuma', label: 'Sem origem'},
                        ...obrasDisponiveis.map(item => ({value: item.id, label: item.titulo})),
                      ]}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </OverlayBody>
        <OverlayFooter className="pb-safe">
          <AppButton
            variant="primary"
            fullWidth
            disabled={!canSaveMobile}
            onClick={() => void save()}
          >
            Salvar ideia
          </AppButton>
        </OverlayFooter>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      desktopMaxW="md:max-w-2xl"
      ariaLabel="Capturar nova ideia"
    >
      <OverlayHeader
        title="Nova ideia"
        subtitle="Capture agora e transforme em roteiro depois."
        onClose={close}
      />
      <OverlayBody className="bg-[var(--bg-hover)]/30">
        <div className="mb-4 rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-primary)] p-4">
          <DestinationChips
            platforms={catalogo}
            publications={plataformas}
            contentId=""
            onChange={setPlataformas}
          />
        </div>
        <IdeaQuickCapture
          title={title}
          notes={notes}
          selectedPilarId={pilarId}
          selectedSeries={seriesId}
          selectedBibliotecaId={originId}
          state={state}
          onTitleChange={setTitle}
          onNotesChange={setNotes}
          onSelectedPilarIdChange={setPilarId}
          onSelectedSeriesChange={setSeriesId}
          onSelectedBibliotecaIdChange={setOriginId}
          onSave={() => void save()}
          variant="default"
          allowEmptyText={plataformas.length > 0}
          disabledReason="Escreva um título ou escolha uma plataforma."
        />
      </OverlayBody>
    </Dialog>
  );
}
