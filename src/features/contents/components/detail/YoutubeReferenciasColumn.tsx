import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ExternalLink, Link2, Play, Plus, X } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { MoreMenu } from '../../../../components/ui/MoreMenu';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { cn } from '../../../../lib/utils';
import {
  orderReferencesByHtml,
  parseReferenceLinks,
  resolveReferencePreview,
  type YoutubeReferencia,
} from '../../lib/youtubeReferencias';

export interface PendingReferenceSelection {
  text: string;
  from: number;
  to: number;
}

interface YoutubeReferenciasColumnProps {
  referenciasItens: readonly YoutubeReferencia[];
  roteiroHtml: string;
  notasGerais: string;
  pendingSelection: PendingReferenceSelection | null;
  activeRefId: string | null;
  onSaveNew: (selection: PendingReferenceSelection, links: string[], nota?: string) => void;
  onCancelNew: () => void;
  onUpdateItem: (id: string, patch: { links: string[]; nota?: string }) => void;
  onRemoveItem: (id: string) => void;
  onSelectItem: (id: string) => void;
  onNotasChange: (notas: string) => void;
  onFocusEditor?: () => void;
}

interface LightboxEntry {
  refId: string;
  trecho: string;
  nota?: string;
  url: string;
  previewUrl: string;
  domain: string;
  kind: 'image' | 'youtube';
}

/** Painel lateral de referências visuais ancoradas no roteiro. */
export function ScriptReferencesPanel({
  className,
  onClose,
  ...props
}: YoutubeReferenciasColumnProps & {
  className?: string;
  onClose: () => void;
}) {
  return (
    <aside aria-label="Referências do roteiro" className={cn('flex min-h-0 flex-col', className)}>
      <div className="flex shrink-0 items-start justify-between gap-2 px-4 pb-2 pt-4">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <Text variant="itemTitle" as="h2">Referências</Text>
            {props.referenciasItens.length > 0 ? (
              <Text variant="meta" as="span" className="tabular-nums text-[var(--text-tertiary)]">
                {props.referenciasItens.length}
              </Text>
            ) : null}
          </div>
          <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
            Imagens e links por trecho
          </Text>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar referências"
          title="Fechar referências"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-1 custom-scrollbar">
        <YoutubeReferenciasColumn {...props} />
      </div>
    </aside>
  );
}

/** Lista de referências visuais por trecho e notas gerais de um roteiro. */
export function YoutubeReferenciasColumn({
  referenciasItens,
  roteiroHtml,
  notasGerais,
  pendingSelection,
  activeRefId,
  onSaveNew,
  onCancelNew,
  onUpdateItem,
  onRemoveItem,
  onSelectItem,
  onNotasChange,
  onFocusEditor,
}: YoutubeReferenciasColumnProps) {
  const notesId = useId();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const columnRef = useRef<HTMLDivElement | null>(null);

  const orderedItems = useMemo(
    () => orderReferencesByHtml(referenciasItens, roteiroHtml),
    [referenciasItens, roteiroHtml],
  );

  const editingItem = useMemo(
    () => (editingId ? orderedItems.find(item => item.id === editingId) ?? null : null),
    [editingId, orderedItems],
  );

  useEffect(() => {
    if (pendingSelection) setEditingId(null);
  }, [pendingSelection]);

  useEffect(() => {
    if (!activeRefId || !columnRef.current) return;
    const card = columnRef.current.querySelector<HTMLElement>(`[data-ref-card="${CSS.escape(activeRefId)}"]`);
    card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeRefId]);

  const markFailed = (url: string) => {
    setFailedUrls(prev => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  };

  const lightboxEntries = useMemo<LightboxEntry[]>(() => {
    const entries: LightboxEntry[] = [];
    for (const item of orderedItems) {
      for (const url of item.links) {
        if (failedUrls.has(url)) continue;
        const preview = resolveReferencePreview(url);
        if ((preview.kind === 'image' || preview.kind === 'youtube') && preview.previewUrl) {
          entries.push({
            refId: item.id,
            trecho: item.trecho,
            nota: item.nota,
            url,
            previewUrl: preview.previewUrl,
            domain: preview.domain,
            kind: preview.kind,
          });
        }
      }
    }
    return entries;
  }, [failedUrls, orderedItems]);

  const openLightboxFor = (refId: string, url: string) => {
    const index = lightboxEntries.findIndex(entry => entry.refId === refId && entry.url === url);
    if (index >= 0) setLightboxIndex(index);
  };

  const composerOpen = pendingSelection !== null || editingItem !== null;
  const hasCards = orderedItems.length > 0;

  return (
    <div ref={columnRef} className="min-w-0 stack-sm">
      {pendingSelection ? (
        <YoutubeReferenciaComposer
          key={`new:${pendingSelection.from}:${pendingSelection.to}`}
          title="Nova referência"
          trecho={pendingSelection.text}
          initialLinks={[]}
          initialNota=""
          onSave={(links, nota) => onSaveNew(pendingSelection, links, nota)}
          onCancel={() => {
            onCancelNew();
            onFocusEditor?.();
          }}
        />
      ) : null}

      {hasCards ? (
        <ol className="stack-sm">
          {orderedItems.map((item, index) => (
            <li key={item.id} data-ref-card={item.id}>
              {editingItem?.id === item.id ? (
                <YoutubeReferenciaComposer
                  key={`edit:${item.id}`}
                  title={`Referência ${index + 1}`}
                  trecho={item.trecho}
                  initialLinks={item.links}
                  initialNota={item.nota ?? ''}
                  onSave={(links, nota) => {
                    onUpdateItem(item.id, { links, nota });
                    setEditingId(null);
                  }}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <YoutubeReferenciaCard
                  item={item}
                  index={index}
                  isActive={activeRefId === item.id}
                  failedUrls={failedUrls}
                  onImageError={markFailed}
                  onOpenImage={url => openLightboxFor(item.id, url)}
                  onSelect={() => onSelectItem(item.id)}
                  onEdit={() => setEditingId(item.id)}
                  onRemove={() => onRemoveItem(item.id)}
                />
              )}
            </li>
          ))}
        </ol>
      ) : null}

      <div className="stack-xs">
        <label htmlFor={notesId}>
          <Text variant="label" as="span">
            Notas gerais
          </Text>
        </label>
        <textarea
          id={notesId}
          value={notasGerais}
          onChange={event => onNotasChange(event.target.value)}
          placeholder="Trilha, ritmo, observações gerais…"
          rows={hasCards ? 2 : 3}
          className="input min-h-[4.5rem] w-full resize-y field-sizing-content"
        />
        {!hasCards && !composerOpen ? (
          <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
            Selecione um trecho no roteiro para anexar links de imagem.
          </Text>
        ) : null}
      </div>

      {lightboxIndex !== null && lightboxEntries[lightboxIndex] ? (
        <YoutubeRefLightbox
          entries={lightboxEntries}
          index={lightboxIndex}
          onChangeIndex={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      ) : null}
    </div>
  );
}

function YoutubeReferenciaComposer({
  title,
  trecho,
  initialLinks,
  initialNota,
  onSave,
  onCancel,
}: {
  title: string;
  trecho: string;
  initialLinks: readonly string[];
  initialNota: string;
  onSave: (links: string[], nota?: string) => void;
  onCancel: () => void;
}) {
  const linkInputId = useId();
  const notaInputId = useId();
  const errorId = useId();
  const [links, setLinks] = useState<string[]>(() => [...initialLinks]);
  const [linkDraft, setLinkDraft] = useState('');
  const [nota, setNota] = useState(initialNota);
  const [error, setError] = useState<string | null>(null);

  const appendParsedLinks = (raw: string): string[] | null => {
    const parsed = parseReferenceLinks(raw);
    if (parsed.length === 0) return null;
    const merged = [...links];
    const seen = new Set(merged);
    for (const url of parsed) {
      if (!seen.has(url)) {
        seen.add(url);
        merged.push(url);
      }
    }
    setLinks(merged);
    setLinkDraft('');
    setError(null);
    return merged;
  };

  const handleAddClick = () => {
    if (!linkDraft.trim()) return;
    const merged = appendParsedLinks(linkDraft);
    if (!merged) {
      setError('Cole um endereço http ou https válido.');
    }
  };

  const handleSave = () => {
    let finalLinks = links;
    if (linkDraft.trim()) {
      const merged = appendParsedLinks(linkDraft);
      if (!merged) {
        setError('Cole um endereço http ou https válido.');
        return;
      }
      finalLinks = merged;
    }

    const cleanNota = nota.trim() || undefined;
    if (finalLinks.length === 0 && !cleanNota) {
      setError('Adicione pelo menos um link ou uma nota.');
      return;
    }

    onSave(finalLinks, cleanNota);
  };

  const handleLinkKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (linkDraft.trim()) {
        handleAddClick();
      } else {
        handleSave();
      }
    }
  };

  const handleNotaKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      handleSave();
    }
  };

  return (
    <Surface variant="info" padding="sm" className="border border-[var(--brand-accent-strong)] stack-sm">
      <div className="stack-xs">
        <Text variant="label" as="p" className="text-[var(--text-secondary)]">
          {title}
        </Text>
        {trecho.trim() ? (
          <blockquote className="line-clamp-2 border-l-2 border-[var(--brand-accent-strong)] pl-2 italic text-[var(--text-secondary)]">
            <Text variant="meta" as="span" className="text-inherit">
              “{trecho.trim()}”
            </Text>
          </blockquote>
        ) : null}
      </div>

      <div className="stack-xs">
        <label htmlFor={linkInputId}>
          <Text variant="label" as="span">Links (cole um ou vários)</Text>
        </label>
        <div className="flex min-w-0 items-center gap-1.5">
          <input
            id={linkInputId}
            autoFocus
            type="text"
            inputMode="url"
            value={linkDraft}
            onChange={event => {
              setLinkDraft(event.target.value);
              if (error) setError(null);
            }}
            onPaste={event => {
              const pasted = event.clipboardData.getData('text/plain');
              const parsed = parseReferenceLinks(pasted);
              if (parsed.length === 0) return;
              event.preventDefault();
              appendParsedLinks(pasted);
            }}
            onKeyDown={handleLinkKeyDown}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            placeholder="Cole um link… (Enter para adicionar)"
            className="input min-w-0 flex-1"
          />
          <AppButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleAddClick}
            disabled={!linkDraft.trim()}
            aria-label="Adicionar link à lista"
            title="Adicionar link"
          >
            <Plus className="h-4 w-4" aria-hidden />
          </AppButton>
        </div>
      </div>

      {links.length > 0 ? (
        <ul className="stack-xs" aria-label="Links adicionados">
          {links.map((url, index) => (
            <ComposerLinkPill
              key={url}
              url={url}
              onRemove={() => setLinks(prev => prev.filter((_, i) => i !== index))}
            />
          ))}
        </ul>
      ) : null}

      <div className="stack-xs">
        <label htmlFor={notaInputId}>
          <Text variant="label" as="span">Nota (opcional)</Text>
        </label>
        <input
          id={notaInputId}
          type="text"
          value={nota}
          onChange={event => {
            setNota(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={handleNotaKeyDown}
          placeholder="Ex.: zoom lento, mostrar 2s…"
          className="input w-full"
        />
      </div>

      {error ? (
        <Text id={errorId} variant="meta" as="p" role="alert" className="text-[var(--accent-red)]">
          {error}
        </Text>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <AppButton type="button" variant="secondary" size="sm" onClick={onCancel}>
          Cancelar
        </AppButton>
        <AppButton type="button" variant="primary" size="sm" onClick={handleSave}>
          Salvar
        </AppButton>
      </div>
    </Surface>
  );
}

function ComposerLinkPill({ url, onRemove }: { url: string; onRemove: () => void }) {
  const [imgFailed, setImgFailed] = useState(false);
  const preview = resolveReferencePreview(url);
  const showThumb = (preview.kind === 'image' || preview.kind === 'youtube') && preview.previewUrl && !imgFailed;

  return (
    <li className="flex min-w-0 items-center gap-2 rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-1.5">
      {showThumb && preview.previewUrl ? (
        <img
          src={preview.previewUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-7 w-7 shrink-0 rounded-[var(--radius-sm)] object-cover"
        />
      ) : (
        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]">
          <Link2 className="h-3.5 w-3.5" aria-hidden />
        </span>
      )}
      <Text variant="meta" as="span" className="min-w-0 flex-1 truncate text-[var(--text-primary)]" title={url}>
        {preview.label}
      </Text>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remover ${preview.domain}`}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </li>
  );
}

function YoutubeReferenciaCard({
  item,
  index,
  isActive,
  failedUrls,
  onImageError,
  onOpenImage,
  onSelect,
  onEdit,
  onRemove,
}: {
  item: YoutubeReferencia;
  index: number;
  isActive: boolean;
  failedUrls: ReadonlySet<string>;
  onImageError: (url: string) => void;
  onOpenImage: (url: string) => void;
  onSelect: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { visualLinks, plainLinks } = useMemo(() => {
    const visual: Array<{ url: string; previewUrl: string; domain: string; kind: 'image' | 'youtube' }> = [];
    const plain: Array<{ url: string; label: string; domain: string }> = [];

    for (const url of item.links) {
      const preview = resolveReferencePreview(url);
      if (!failedUrls.has(url) && (preview.kind === 'image' || preview.kind === 'youtube') && preview.previewUrl) {
        visual.push({ url, previewUrl: preview.previewUrl, domain: preview.domain, kind: preview.kind });
      } else {
        plain.push({ url, label: preview.label, domain: preview.domain });
      }
    }

    return { visualLinks: visual, plainLinks: plain };
  }, [failedUrls, item.links]);

  return (
    <Surface
      variant="info"
      padding="sm"
      className={cn(
        'stack-xs transition-colors',
        isActive
          ? 'border-[var(--brand-accent-strong)] ring-1 ring-[var(--brand-accent-strong)]'
          : 'border-[var(--border-color)]',
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onSelect}
          title={item.trecho.trim() || `Referência ${index + 1}`}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[var(--radius-sm)] py-0.5 text-left hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        >
          <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand-accent-strong)] px-1.5 text-[var(--brand-on-accent)] tabular-nums">
            <Text variant="label" as="span" className="text-inherit">
              {index + 1}
            </Text>
          </span>
          <Text variant="meta" as="span" className="min-w-0 flex-1 truncate italic text-[var(--text-secondary)]">
            {item.trecho.trim() ? `“${item.trecho.trim()}”` : 'Trecho marcado'}
          </Text>
        </button>

        <AppButton
          type="button"
          variant="ghost"
          size="xs"
          iconOnly
          onClick={onEdit}
          aria-label={`Adicionar ou editar links da referência ${index + 1}`}
          title="Adicionar links"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
        </AppButton>

        <MoreMenu
          label={`Opções da referência ${index + 1}`}
          size="sm"
          items={[
            { label: 'Editar links e nota', onClick: onEdit },
            { label: 'Remover referência', tone: 'danger', onClick: onRemove },
          ]}
        />
      </div>

      {visualLinks.length > 0 ? (
        <div className={cn('grid gap-1.5', visualLinks.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
          {visualLinks.map(media => (
            <button
              key={media.url}
              type="button"
              onClick={() => onOpenImage(media.url)}
              aria-label={`Ampliar referência de ${media.domain}`}
              className={cn(
                'group relative w-full overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                visualLinks.length === 1 ? 'aspect-video' : 'aspect-[4/3]',
              )}
            >
              <img
                src={media.previewUrl}
                alt={item.trecho.trim() || `Referência de ${media.domain}`}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => onImageError(media.url)}
                className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-[1.03]"
              />
              {media.kind === 'youtube' ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--overlay-scrim)] text-white"
                >
                  <Play className="h-3 w-3 fill-current" />
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      {plainLinks.length > 0 ? (
        <ul className="stack-xs">
          {plainLinks.map(link => (
            <li key={link.url}>
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                title={link.url}
                className="flex min-w-0 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                <Text variant="meta" as="span" className="min-w-0 flex-1 truncate text-inherit">
                  {link.label}
                </Text>
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      {item.nota ? (
        <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
          {item.nota}
        </Text>
      ) : null}
    </Surface>
  );
}

function YoutubeRefLightbox({
  entries,
  index,
  onChangeIndex,
  onClose,
}: {
  entries: readonly LightboxEntry[];
  index: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}) {
  const current = entries[index];
  const hasPrev = entries.length > 1;
  const hasNext = entries.length > 1;

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft' && entries.length > 1) {
        event.preventDefault();
        onChangeIndex((index - 1 + entries.length) % entries.length);
      } else if (event.key === 'ArrowRight' && entries.length > 1) {
        event.preventDefault();
        onChangeIndex((index + 1) % entries.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entries.length, index, onChangeIndex, onClose]);

  if (typeof document === 'undefined' || !current) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Visualizar referência"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[240] flex flex-col items-center justify-center gap-4 bg-[var(--overlay-scrim)] p-4 sm:p-8"
    >
      <div className="flex w-full max-w-4xl items-center justify-between gap-3">
        <Text variant="meta" as="span" className="tabular-nums text-white">
          {index + 1} / {entries.length}
        </Text>
        <div className="flex items-center gap-2">
          <a
            href={current.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            <Text variant="label" as="span" className="text-inherit">
              Abrir link original
            </Text>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visualização"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>

      <div className="relative flex w-full max-w-4xl items-center justify-center gap-3">
        {hasPrev ? (
          <button
            type="button"
            onClick={() => onChangeIndex((index - 1 + entries.length) % entries.length)}
            aria-label="Referência anterior"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
        ) : null}

        <img
          src={current.previewUrl}
          alt={current.trecho.trim() || `Referência de ${current.domain}`}
          referrerPolicy="no-referrer"
          className="max-h-[75dvh] max-w-full rounded-[var(--radius-sm)] object-contain"
        />

        {hasNext ? (
          <button
            type="button"
            onClick={() => onChangeIndex((index + 1) % entries.length)}
            aria-label="Próxima referência"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        ) : null}
      </div>

      {(current.trecho.trim() || current.nota) ? (
        <div className="max-w-2xl rounded-[var(--radius-input)] bg-[var(--bg-elevated)] px-4 py-2 text-center shadow-[var(--shadow-card)] stack-xs">
          {current.trecho.trim() ? (
            <Text variant="body" as="p" className="italic text-[var(--text-primary)]">
              “{current.trecho.trim()}”
            </Text>
          ) : null}
          {current.nota ? (
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
              {current.nota}
            </Text>
          ) : null}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
