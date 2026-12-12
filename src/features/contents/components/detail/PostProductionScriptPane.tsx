import {useEffect} from 'react';
import {EditorContent, useEditor} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import {Check, Copy, FileText, X} from 'lucide-react';
import type {Content} from '../../../../lib/databaseTypes';
import {cn, htmlToReadableText} from '../../../../lib/utils';
import {AppButton} from '../../../../components/ui/AppButton';
import {Surface} from '../../../../components/ui/Surface';
import {Text} from '../../../../components/ui/Text';
import '../../../../styles/editor.css';

export interface PostProductionScriptPaneProps {
  title: string;
  script: string;
  writingMode?: Content['writingMode'];
  carouselSlides?: Content['carouselSlides'];
  onClose: () => void;
  onOpenFullEditor?: () => void;
  onCopyScript?: () => void;
  copied?: boolean;
  copyDisabled?: boolean;
  copyLabel?: string;
  className?: string;
}

export function PostProductionScriptPane({
  title,
  script,
  writingMode,
  carouselSlides,
  onClose,
  onOpenFullEditor,
  onCopyScript,
  copied = false,
  copyDisabled = false,
  copyLabel = 'Copiar roteiro',
  className,
}: PostProductionScriptPaneProps) {
  const isCarousel = writingMode === 'carrossel' && Array.isArray(carouselSlides) && carouselSlides.length > 0;
  const hasScriptText = htmlToReadableText(script).trim().length > 0;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        underline: false,
        link: {openOnClick: false},
        heading: {levels: [1, 2, 3]},
      }),
      Underline,
    ],
    content: isCarousel ? '' : script || '',
    editable: false,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: 'tiptap max-w-none select-text text-base text-[var(--text-primary)] focus:outline-none',
      },
    },
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed || isCarousel) return;
    editor.commands.setContent(script || '', {emitUpdate: false});
  }, [editor, isCarousel, script]);

  return (
    <aside
      aria-label="Roteiro"
      className={cn(
        'flex h-full min-h-0 flex-col overflow-hidden bg-[var(--bg-primary)]',
        className,
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-color)] px-4 py-3 md:px-6">
        <span className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
          <Text variant="itemTitle" as="h2" className="truncate">
            Roteiro
          </Text>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {onCopyScript ? (
            <AppButton
              type="button"
              variant="ghost"
              size="xs"
              iconOnly
              disabled={copyDisabled}
              onClick={onCopyScript}
              aria-label={copyLabel}
              title={copyLabel}
            >
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            </AppButton>
          ) : null}
          {onOpenFullEditor ? (
            <AppButton
              type="button"
              variant="ghost"
              size="xs"
              onClick={onOpenFullEditor}
            >
              Abrir editor
            </AppButton>
          ) : null}
          <AppButton
            type="button"
            variant="ghost"
            size="xs"
            iconOnly
            onClick={onClose}
            aria-label="Fechar roteiro"
            title="Fechar roteiro"
          >
            <X className="h-4 w-4" aria-hidden />
          </AppButton>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar px-4 py-4 md:px-6">
        {title.trim() ? (
          <Text variant="itemTitle" as="h3" className="mb-4 text-[var(--text-primary)]">
            {title.trim()}
          </Text>
        ) : null}

        {isCarousel ? (
          <ol className="stack-md">
            {carouselSlides.map((slide, index) => {
              const slideText = htmlToReadableText(slide.html).trim();
              return (
                <li key={slide.id || `slide-${index}`}>
                  <Surface variant="info" padding="md" className="stack-xs">
                    <Text variant="label" as="span" className="text-[var(--text-tertiary)]">
                      Tela {index + 1}
                    </Text>
                    <Text
                      variant="body"
                      as="p"
                      className={cn(
                        'whitespace-pre-line',
                        slideText ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]',
                      )}
                    >
                      {slideText || 'Sem texto nesta tela.'}
                    </Text>
                  </Surface>
                </li>
              );
            })}
          </ol>
        ) : hasScriptText ? (
          <EditorContent
            editor={editor}
            className="script-sheet block max-w-none"
          />
        ) : (
          <Text variant="secondary" as="p" className="text-[var(--text-tertiary)]">
            Este roteiro ainda não tem texto.
          </Text>
        )}
      </div>
    </aside>
  );
}
