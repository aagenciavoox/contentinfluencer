import { TextCount } from '../../../../components/ui/TextCount';
import { useId, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAppContext } from '../../../../context/AppContext';
import { useAuth } from '../../../../context/AuthContext';
import { useIsMobile } from '../../../../hooks/useIsMobile';
import { Dialog } from '../../../../components/overlays/Dialog';
import { OverlayBody } from '../../../../components/overlays/OverlayBody';
import { OverlayFooter } from '../../../../components/overlays/OverlayFooter';
import { OverlayHeader } from '../../../../components/overlays/OverlayHeader';
import { AppButton } from '../../../../components/ui/AppButton';
import { SelectField } from '../../../../components/ui/SelectField';
import { Surface } from '../../../../components/ui/Surface';
import { FilterChips } from '../../../../components/ui/FilterChips';
import { Text } from '../../../../components/ui/Text';
import type { BibliotecaItem } from '../../../../lib/database';
import { cn } from '../../../../lib/utils';
import { causaDoErro } from '../../../../lib/saveFeedback';
import { ERRORS } from '../../../../lib/uiCopy';
import { EDITING_LANG } from '../../../../lib/portugueseEditing';
import { ANNOTATION_TYPES, createAnnotationDraft, persistAnnotationDraft, readAnnotationDraft, writeAnnotationDraft, type AnnotationDraft } from '../../lib/annotationDraft';
import { ANNOTATION_MAX_LENGTH, ENTER_HINT } from '../BookAnnotationCard';

interface BookAnnotationComposerProps {
  book: BibliotecaItem;
  referencePlaceholder?: string;
  framed?: boolean;
  onSubmitted?: () => void;
}

interface BookAnnotationComposerSheetProps {
  book: BibliotecaItem;
  open: boolean;
  onClose: () => void;
  referencePlaceholder?: string;
}

const fieldClass =
  'w-full rounded-[var(--radius-input)] border border-[var(--border-input)] bg-[var(--bg-elevated)] px-3 py-2.5 t-body text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] hover:border-[var(--text-tertiary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]';

const labelClass = 't-secondary block text-[var(--text-primary)]';

export function BookAnnotationComposer(props: BookAnnotationComposerProps) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  return <AnnotationComposerForm key={`${userId}:${props.book.id}`} {...props} userId={userId} />;
}

function AnnotationComposerForm({
  book,
  referencePlaceholder = 'Cap. / página',
  framed = true,
  onSubmitted,
  userId,
}: BookAnnotationComposerProps & { userId: string | null }) {
  const { dispatch } = useAppContext();
  const isMobile = useIsMobile();
  const fieldId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(() => readAnnotationDraft(userId, book.id) ?? createAnnotationDraft());
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draftStored, setDraftStored] = useState(() => Boolean(readAnnotationDraft(userId, book.id)));
  const { texto: novaAnotacao, tipo: novoTipo, capituloRef: novoCapitulo } = draft;

  const updateDraft = (changes: Partial<AnnotationDraft>) => {
    const next = { ...draft, ...changes };
    setDraft(next);
    // Grava no próprio evento: suspender/fechar o PWA não depende de um efeito posterior.
    setDraftStored(writeAnnotationDraft(userId, book.id, next));
  };

  const keepWriting = () => {
    // Enter salva a anotação e o cursor permanece no campo para a próxima.
    requestAnimationFrame(() => {
      const field = textareaRef.current;
      if (!field?.isConnected) return;
      field.focus({ preventScroll: true });
    });
  };

  const handleAddAnotacao = async () => {
    if (savingRef.current) return;
    // Sem texto, o botão leva ao campo em vez de ficar apagado.
    if (!novaAnotacao.trim()) {
      textareaRef.current?.focus({ preventScroll: true });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      await persistAnnotationDraft({
        userId,
        itemId: book.id,
        draft,
        save: anotacao => dispatch({ type: 'ADD_ANNOTATION', payload: anotacao }),
      });
      setDraft({ ...createAnnotationDraft(), tipo: draft.tipo });
      setDraftStored(false);
    } catch (error) {
      setSaveError(userId
        ? `Não foi possível salvar a anotação. Seu texto foi mantido. ${ERRORS.porCausa[causaDoErro(error)]}`
        : 'Entre novamente na sua conta para salvar. Seu texto foi mantido.');
      keepWriting();
      return;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    // No painel da obra o campo continua aberto. No celular, onSubmitted fecha a folha.
    if (!onSubmitted) keepWriting();
    onSubmitted?.();
  };

  const isSheetMode = !framed;

  if (isSheetMode) {
    return (
      <>
        <OverlayBody className="stack-md px-4 py-3">
          <div className="stack-xs">
            <label htmlFor={`${fieldId}-texto`} className="t-body-strong text-[var(--text-primary)]">
              Texto
            </label>
            <textarea
              ref={textareaRef}
              id={`${fieldId}-texto`}
              lang={EDITING_LANG}
              value={novaAnotacao}
              readOnly={saving}
              aria-busy={saving}
              onChange={event => updateDraft({ texto: event.target.value })}
              placeholder="Escreva aqui..."
              rows={4}
              maxLength={ANNOTATION_MAX_LENGTH}
              aria-describedby={`${fieldId}-contador`}
              onKeyDown={event => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                if (event.metaKey || event.ctrlKey || (!isMobile && !event.shiftKey)) {
                  event.preventDefault();
                  handleAddAnotacao();
                }
              }}
              className={cn(fieldClass, 'min-h-28 resize-y leading-relaxed')}
            />
            <TextCount id={`${fieldId}-contador`} value={novaAnotacao} limit={ANNOTATION_MAX_LENGTH} className="ml-auto" />
          </div>

          <SelectField
            block
            prefix="Tipo:"
            ariaLabel="Tipo da anotação"
            value={novoTipo}
            onChange={tipo => updateDraft({ tipo: tipo as AnnotationDraft['tipo'] })}
            options={ANNOTATION_TYPES.map(tipo => ({ value: tipo, label: tipo }))}
          />

          <input
            id={`${fieldId}-ref`}
            type="text"
            aria-label="Capítulo ou página (opcional)"
            lang={EDITING_LANG}
            value={novoCapitulo}
            readOnly={saving}
            onChange={event => updateDraft({ capituloRef: event.target.value })}
            onKeyDown={event => {
              if (event.key === 'Enter' && !isMobile && !event.nativeEvent.isComposing) {
                event.preventDefault();
                handleAddAnotacao();
              }
            }}
            placeholder="Capítulo ou página (opcional)"
            className={fieldClass}
          />

          {saveError ? <Text variant="secondary" role="alert" className="text-[var(--text-primary)]">{saveError}</Text> : null}
          {novaAnotacao || novoCapitulo ? (
            <Text variant="meta" role="status">
              {draftStored ? 'Rascunho guardado neste aparelho.' : 'Não foi possível guardar o rascunho neste aparelho. Mantenha esta tela aberta até salvar.'}
            </Text>
          ) : null}
        </OverlayBody>
        <OverlayFooter className="pb-safe">
          <AppButton
            variant="primary"
            size="lg"
            fullWidth
            onClick={handleAddAnotacao}
            disabled={saving || !novaAnotacao.trim()}
            aria-busy={saving}
          >
            {saving ? 'Salvando…' : saveError ? 'Tentar novamente' : 'Adicionar anotação'}
          </AppButton>
        </OverlayFooter>
      </>
    );
  }

  const form = (
    <div className="stack-lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Text variant="sectionTitle">Nova anotação</Text>
      </div>

      {/* O texto vem primeiro: quem anota no meio da leitura escreve antes de classificar. */}
      <div className="stack-sm">
        <label htmlFor={`${fieldId}-texto`} className={labelClass}>Sua anotação</label>
        <textarea
          ref={textareaRef}
          id={`${fieldId}-texto`}
          lang={EDITING_LANG}
          value={novaAnotacao}
          readOnly={saving}
          aria-busy={saving}
          onChange={event => updateDraft({ texto: event.target.value })}
          placeholder="Escreva uma nova anotação…"
          rows={5}
          maxLength={ANNOTATION_MAX_LENGTH}
          aria-describedby={`${fieldId}-contador`}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            // No desktop, Enter salva e Shift+Enter quebra a linha; no celular, Enter só quebra a linha.
            if (event.metaKey || event.ctrlKey || (!isMobile && !event.shiftKey)) {
              event.preventDefault();
              handleAddAnotacao();
            }
          }}
          className={cn(fieldClass, 'min-h-32 resize-y leading-relaxed')}
        />
        <div className="flex items-baseline gap-3">
          {isMobile ? null : <Text variant="meta">{ENTER_HINT}</Text>}
          <TextCount id={`${fieldId}-contador`} value={novaAnotacao} limit={ANNOTATION_MAX_LENGTH} className="ml-auto" />
        </div>
      </div>

      <div className="stack-sm">
        <Text variant="secondary" as="span" className="text-[var(--text-primary)]" aria-hidden>Categoria</Text>
        <FilterChips
          ariaLabel="Categoria da anotação"
          size="sm"
          value={novoTipo}
          onChange={tipo => updateDraft({ tipo })}
          options={ANNOTATION_TYPES.map(tipo => ({ id: tipo, label: tipo }))}
        />
      </div>

      <div className="stack-sm">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={`${fieldId}-ref`} className={labelClass}>Referência</label>
          <Text variant="meta">Opcional</Text>
        </div>
        <input
          id={`${fieldId}-ref`}
          type="text"
          lang={EDITING_LANG}
          value={novoCapitulo}
          readOnly={saving}
          onChange={event => updateDraft({ capituloRef: event.target.value })}
          onKeyDown={event => {
            // Enter na referência também salva (sem texto, leva ao campo da anotação).
            if (event.key === 'Enter' && !isMobile && !event.nativeEvent.isComposing) {
              event.preventDefault();
              handleAddAnotacao();
            }
          }}
          placeholder={referencePlaceholder}
          className={fieldClass}
        />
      </div>

      {saveError ? <Text variant="secondary" role="alert" className="text-[var(--text-primary)]">{saveError}</Text> : null}
      {novaAnotacao || novoCapitulo ? (
        <Text variant="meta" role="status">
          {draftStored ? 'Rascunho guardado neste aparelho.' : 'Não foi possível guardar o rascunho neste aparelho. Mantenha esta tela aberta até salvar.'}
        </Text>
      ) : null}

      <AppButton
        variant="primary"
        size="lg"
        fullWidth
        leftIcon={<Plus className="h-4 w-4" />}
        onClick={handleAddAnotacao}
        disabled={saving}
        aria-busy={saving}
      >
        {saving ? 'Salvando…' : saveError ? 'Tentar novamente' : 'Adicionar anotação'}
      </AppButton>
    </div>
  );

  if (!framed) return form;

  return (
    <Surface variant="outlined" padding="lg">
      {form}
    </Surface>
  );
}

export function BookAnnotationComposerSheet({
  book,
  open,
  onClose,
  referencePlaceholder,
}: BookAnnotationComposerSheetProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      desktopMaxW="max-w-md"
      ariaLabel="Nova anotação"
      fitVisualViewport
    >
      <OverlayHeader
        title="Nova anotação"
        subtitle={book.titulo}
        onClose={onClose}
      />
      <BookAnnotationComposer
        key={book.id}
        book={book}
        framed={false}
        referencePlaceholder={referencePlaceholder}
        onSubmitted={onClose}
      />
    </Dialog>
  );
}
