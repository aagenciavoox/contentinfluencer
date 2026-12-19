import { useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, ChevronDown, ChevronLeft, Settings2, SlidersHorizontal, Trash2 } from 'lucide-react';
import { BottomSheetModal } from '../../../components/feedback/modals/BottomSheetModal';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { Text } from '../../../components/ui/Text';
import type { Content } from '../../../lib/database';
import { resolveContentDetailBack } from '../../../lib/navigation/detailBack';
import { returnTo } from '../../../lib/navigation/goBack';
import { useVisualViewportKeyboard } from '../../../hooks/useVisualViewportKeyboard';
import { MobileSegmentTabs } from '../../components/MobileSegmentTabs';
import type { ContentDetailTab, ContentPrimaryAction, ContentPrimaryActionId, PostingAlert } from '../../../features/contents/lib/contentPipeline';
import { RelacionadosSection } from '../../../features/contents/components/detail/RelacionadosSection';
import { estaProntoParaPublicar } from '../../../features/editorial/lib/estoque';
import { cn } from '../../../lib/utils';

const TAB_LABELS: Record<ContentDetailTab, string> = {
  roteiro: 'Roteiro',
  gravacao: 'Gravação',
  publicacao: 'Publicação',
};

interface ContentDetailMobileScreenProps {
  content: Content;
  activeTab: ContentDetailTab;
  visibleTabs: ContentDetailTab[];
  onTabChange: (tab: ContentDetailTab) => void;
  primaryAction: ContentPrimaryAction;
  onPrimaryAction: (actionId?: ContentPrimaryActionId) => void;
  isSaving: boolean;
  postingAlerts: PostingAlert[];
  stageLabel: string;
  blockName?: string | null;
  blockOrder?: number | null;
  section: ReactNode;
  operationalPanel: ReactNode;
  /** Conteúdo por aba do sheet "Detalhes editoriais" (Roteiro / Publicação). */
  editorialTabContent?: (tab: 'roteiro' | 'publicacao', openDraft: () => void) => ReactNode;
  /** Modo de escrita e tipografia, no menu do cabeçalho. */
  scriptMenu?: ReactNode;
  /** Rascunho de apoio, aberto a partir desse menu. */
  draftPane?: ReactNode;
  draftOpen?: boolean;
  onDraftOpenChange?: (open: boolean) => void;
  onRetrySave: () => void;
  onDelete: () => void;
  saveHint?: string;
  saveState?: 'idle' | 'saving' | 'saved' | 'error';
  onBack?: () => void;
  contentKind?: 'idea' | 'script';
}

export function ContentDetailMobileScreen({
  content,
  activeTab,
  visibleTabs,
  onTabChange,
  primaryAction,
  onPrimaryAction,
  isSaving,
  postingAlerts,
  stageLabel,
  blockName,
  blockOrder,
  section,
  operationalPanel,
  editorialTabContent,
  scriptMenu,
  draftPane,
  draftOpen = false,
  onDraftOpenChange,
  onRetrySave,
  onDelete,
  saveHint,
  saveState = 'idle',
  onBack,
  contentKind = 'script',
}: ContentDetailMobileScreenProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const keyboard = useVisualViewportKeyboard();
  const [detailsSheetOpen, setDetailsSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<'roteiro' | 'publicacao'>('roteiro');
  const openDetailsSheet = () => {
    setSheetTab(activeTab === 'publicacao' ? 'publicacao' : 'roteiro');
    setDetailsSheetOpen(true);
  };
  const openDraftFromSheet = () => {
    setDetailsSheetOpen(false);
    onDraftOpenChange?.(true);
  };
  const hasPrimaryAction = primaryAction.id !== 'none';
  const secondaryAction = primaryAction.secondary;
  const isScriptTab = activeTab === 'roteiro';
  const isIdea = contentKind === 'idea';
  const tabOptions = visibleTabs.map(tab => ({ value: tab, label: TAB_LABELS[tab] }));
  const blockLabel = blockName
    ? blockOrder
      ? `${blockName} (${blockOrder})`
      : blockName
    : 'Sem bloco';

  const handleBack = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (detailsSheetOpen || draftOpen) {
      setDetailsSheetOpen(false);
      onDraftOpenChange?.(false);
      return;
    }
    if (onBack) {
      onBack();
      return;
    }
    returnTo(navigate, resolveContentDetailBack(location.state as { from?: string } | null));
  };

  const dismissKeyboard = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  /**
   * iOS + contenteditable: the first tap often only blurs the editor and never
   * delivers click. Run the action on pointerdown and preventDefault so the
   * gesture is not swallowed — do not also rely on onClick (preventDefault
   * suppresses click on WebKit).
   */
  const activateWhileEditing = (event: MouseEvent | PointerEvent, action: () => void) => {
    event.preventDefault();
    action();
  };

  const detailsSheet = (
    <BottomSheetModal
      open={detailsSheetOpen}
      onClose={() => setDetailsSheetOpen(false)}
      ariaLabel={isIdea ? 'Detalhes da ideia' : 'Detalhes editoriais'}
      desktopMaxW="max-w-md"
      zIndex="z-[120]"
    >
      <OverlayHeader
        title={isIdea ? 'Detalhes da ideia' : 'Detalhes editoriais'}
        subtitle={isIdea ? 'Organize sem precisar planejar a produção agora.' : `${stageLabel} · ${blockLabel}`}
        onClose={() => setDetailsSheetOpen(false)}
        className="px-4 py-3"
      />
      <OverlayBody className="stack-md p-4 pb-safe">
        {!isIdea && editorialTabContent ? (
          <>
            <div
              className="flex gap-4 border-b border-[var(--border-color)]"
              role="tablist"
              aria-label="Seções de detalhes editoriais"
            >
              <button
                type="button"
                role="tab"
                aria-selected={sheetTab === 'roteiro'}
                onClick={() => setSheetTab('roteiro')}
                className={cn(
                  'min-h-11 border-b-2 t-button transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                  sheetTab === 'roteiro'
                    ? 'border-[var(--brand-accent)] text-[var(--brand-accent)]'
                    : 'border-transparent text-[var(--text-secondary)]',
                )}
              >
                Roteiro
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sheetTab === 'publicacao'}
                onClick={() => setSheetTab('publicacao')}
                className={cn(
                  'min-h-11 border-b-2 t-button transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                  sheetTab === 'publicacao'
                    ? 'border-[var(--brand-accent)] text-[var(--brand-accent)]'
                    : 'border-transparent text-[var(--text-secondary)]',
                )}
              >
                Publicação
              </button>
            </div>

            {editorialTabContent(sheetTab, openDraftFromSheet)}

            {sheetTab === 'publicacao' && postingAlerts.length > 0 ? (
              <div className="stack-xs">
                {postingAlerts.map(alert => (
                  <Text key={alert.id} variant="meta" className="text-[var(--text-secondary)]">
                    {alert.message}
                  </Text>
                ))}
              </div>
            ) : null}

            {sheetTab === 'publicacao' ? (
              <div className="stack-xs border-t border-[var(--border-color)] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <Text variant="eyebrow" as="p" className="text-[var(--text-tertiary)]">
                    Conteúdos relacionados
                  </Text>
                  {estaProntoParaPublicar(content) ? (
                    <Badge variant="success">Pronto para publicar</Badge>
                  ) : null}
                </div>
                <RelacionadosSection
                  contentId={content.id}
                  draft={{
                    title: content.title,
                    origemConteudoId: content.origemConteudoId ?? null,
                    tipoDerivacao: content.tipoDerivacao ?? null,
                    dependeDaOrigem: content.dependeDaOrigem ?? false,
                  }}
                  compact
                />
              </div>
            ) : null}

            {sheetTab === 'publicacao' && isScriptTab && tabOptions.length > 1 ? (
              <div className="stack-xs border-t border-[var(--border-color)] pt-3">
                <Text variant="eyebrow" as="p" className="text-[var(--text-tertiary)]">
                  Ir para aba
                </Text>
                <MobileSegmentTabs
                  rounded="tight"
                  tabs={tabOptions}
                  value={activeTab}
                  onChange={tab => {
                    onTabChange(tab);
                    setDetailsSheetOpen(false);
                  }}
                />
              </div>
            ) : null}
          </>
        ) : (
          <>
            {scriptMenu}
            {draftPane ? (
              <AppButton
                variant="secondary"
                onClick={openDraftFromSheet}
                className="min-h-11 w-full justify-center"
              >
                Rascunho
              </AppButton>
            ) : null}
            {postingAlerts.length > 0 ? (
              <div className="stack-sm">
                {postingAlerts.map(alert => (
                  <Text key={alert.id} variant="secondary">
                    {alert.message}
                  </Text>
                ))}
              </div>
            ) : null}
            {operationalPanel}
            {isScriptTab && tabOptions.length > 1 ? (
              <MobileSegmentTabs
                rounded="tight"
                tabs={tabOptions}
                value={activeTab}
                onChange={tab => {
                  onTabChange(tab);
                  setDetailsSheetOpen(false);
                }}
              />
            ) : null}
          </>
        )}

        <div className="stack-xs pt-2">
          {hasPrimaryAction ? (
            <AppButton
              variant="primary"
              onClick={() => {
                setDetailsSheetOpen(false);
                onPrimaryAction();
              }}
              disabled={isSaving || primaryAction.disabled}
              className="min-h-12 w-full justify-center"
            >
              {primaryAction.label}
            </AppButton>
          ) : null}
          {hasPrimaryAction && secondaryAction ? (
            <AppButton
              variant="secondary"
              onClick={() => {
                setDetailsSheetOpen(false);
                onPrimaryAction(secondaryAction.id);
              }}
              disabled={isSaving}
              className="min-h-11 w-full justify-center"
            >
              {secondaryAction.label}
            </AppButton>
          ) : null}
          <AppButton
            variant="ghost"
            leftIcon={<Trash2 className="h-4 w-4" />}
            onClick={() => {
              setDetailsSheetOpen(false);
              onDelete();
            }}
            className="min-h-11 w-full justify-center text-[var(--danger)] hover:text-[var(--danger)]"
          >
            Mover para a lixeira
          </AppButton>
        </div>
      </OverlayBody>
    </BottomSheetModal>
  );

  const draftSheet = draftPane ? (
    <BottomSheetModal
      open={draftOpen}
      onClose={() => onDraftOpenChange?.(false)}
      desktopMaxW="max-w-md"
      zIndex="z-[130]"
    >
      <OverlayBody className="pb-safe">
        {draftPane}
      </OverlayBody>
    </BottomSheetModal>
  ) : null;

  if (isScriptTab) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--bg-primary)]">
        {/* z below overlays (100+) so details sheet is not trapped under the chrome */}
        <header
          className="fixed inset-x-0 top-0 z-[90] border-b border-[var(--border-color)] bg-[var(--bg-primary)] px-4"
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        >
          <div className="flex h-14 max-h-14 items-center gap-2">
            <button
              type="button"
              aria-label="Voltar"
              onPointerDown={event => activateWhileEditing(event, handleBack)}
              className={cn(
                'relative z-[1] flex h-11 w-11 shrink-0 items-center justify-center rounded-full',
                'text-[var(--text-primary)] touch-manipulation active:scale-95',
                'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
              )}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 flex-1 flex-col items-center justify-center text-center">
              <Text variant="pageTitle" as="h1" truncate className="w-full tracking-tight text-[var(--text-primary)]">
                {isIdea ? 'Ideia' : 'Editor'}
              </Text>
              {saveHint ? (
                <div className="flex max-w-full items-center justify-center gap-1.5">
                  <span
                    className={
                      saveState === 'error'
                        ? 'h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-red)]'
                        : saveState === 'saved'
                          ? 'h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--success)]'
                          : 'h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[var(--text-tertiary)]'
                    }
                    aria-hidden
                  />
                  <Text
                    variant="meta"
                    truncate
                    className={saveState === 'saved' ? 'text-[var(--success)]' : undefined}
                  >
                    {saveHint}
                  </Text>
                </div>
              ) : (
                <Text variant="meta" truncate className="w-full">
                  {stageLabel}
                </Text>
              )}
            </div>
            {keyboard.open ? (
              <button
                type="button"
                aria-label="Fechar o teclado"
                onPointerDown={event => activateWhileEditing(event, dismissKeyboard)}
                className={cn(
                  'relative z-[1] flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-input)]',
                  'border border-[var(--brand-accent-strong)] bg-[var(--brand-accent-strong)] text-[var(--brand-on-accent)]',
                  'touch-manipulation active:scale-95',
                  'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring-brand)]',
                )}
              >
                <Check className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="button"
                aria-label="Detalhes editoriais"
                onPointerDown={event => activateWhileEditing(event, openDetailsSheet)}
                className={cn(
                  'relative z-[1] flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-input)]',
                  'text-[var(--text-primary)] touch-manipulation active:scale-95 active:bg-[var(--bg-hover)]',
                  'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                )}
              >
                <SlidersHorizontal className="h-5 w-5" />
              </button>
            )}
          </div>
        </header>

        <div
          className="flex-1 px-4"
          style={{
            paddingTop: 'calc(env(safe-area-inset-top, 0px) + 3.5rem + 0.5rem)',
            // A pílula só fica na tela enquanto o texto está em foco (ou o teclado aberto).
            paddingBottom: keyboard.open
              ? keyboard.inset + 72
              : 'calc(max(0.75rem, env(safe-area-inset-bottom, 0px)) + 2.5rem)',
          }}
        >
          {section}
        </div>

        {detailsSheet}
        {draftSheet}
      </div>
    );
  }

  return (
    <div className="stack-md pb-8">
      <details className="group overflow-hidden rounded-[var(--radius-card-mobile)] border border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-1 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]">
          <div className="min-w-0">
            <Text variant="itemTitle" as="p" className="truncate text-[var(--text-primary)]">
              {content.title || (isIdea ? 'Ideia sem título' : 'Roteiro sem título')}
            </Text>
            <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">{stageLabel}</Text>
          </div>
          <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform group-open:rotate-180" aria-hidden />
        </summary>

        <div className="stack-sm border-t border-[var(--border-color)] p-3">
          <Text variant="meta" as="p" className="text-[var(--text-secondary)]">{blockLabel}</Text>
          {hasPrimaryAction ? (
            <AppButton
              variant="primary"
              onClick={() => onPrimaryAction()}
              disabled={isSaving || primaryAction.disabled}
              className="min-h-11 w-full justify-center"
            >
              {primaryAction.label}
            </AppButton>
          ) : null}
          {hasPrimaryAction && secondaryAction ? (
            <AppButton
              variant="secondary"
              onClick={() => onPrimaryAction(secondaryAction.id)}
              disabled={isSaving}
              className="min-h-11 w-full justify-center"
            >
              {secondaryAction.label}
            </AppButton>
          ) : null}
          <AppButton
            variant="secondary"
            onClick={openDetailsSheet}
            leftIcon={<Settings2 className="h-4 w-4" />}
            className="min-h-11 w-full justify-center"
          >
            Detalhes
          </AppButton>
        </div>
      </details>

      <MobileSegmentTabs rounded="tight" tabs={tabOptions} value={activeTab} onChange={onTabChange} />

      {section}

      {saveState === 'error' ? (
        <AppButton
          variant="secondary"
          onClick={onRetrySave}
          disabled={isSaving}
          className="min-h-11 w-full justify-center text-[var(--accent-red)]"
        >
          Tentar salvar novamente
        </AppButton>
      ) : null}

      {detailsSheet}
      {draftSheet}
    </div>
  );
}
