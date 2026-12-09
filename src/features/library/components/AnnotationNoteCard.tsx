import { Text } from '../../../components/ui/Text';
import type { ReactNode } from 'react';
import { Bookmark, CheckCircle2, Film, Lightbulb, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { MoreMenu, type MoreMenuItem } from '../../../components/ui/MoreMenu';
import type { Anotacao } from '../../../lib/databaseTypes';
import { cn } from '../../../lib/utils';
import { formatAnnotationReference } from './BookAnnotationCard';

const TIPO_CORES: Record<string, string> = {
  'Anotação': 'bg-[var(--text-tertiary)]/10 text-[var(--text-tertiary)]',
  Trecho: 'bg-[var(--accent-blue)]/10 text-[var(--accent-blue)]',
  'Reação': 'bg-[var(--accent-pink)]/10 text-[var(--accent-pink)]',
  'Análise': 'bg-[var(--accent-purple)]/10 text-[var(--accent-purple)]',
  'Ideia de conteúdo': 'bg-[var(--accent-green)]/10 text-[var(--accent-green)]',
  Pergunta: 'bg-[var(--accent-orange)]/10 text-[var(--accent-orange)]',
};

export function AnnotationCardActions({
  anotacao,
  onToggleHighlight,
  onTransformIdea,
  onTransformContent,
  onDelete,
  className = '',
  showHighlight = true,
  showTransformContent = true,
  showTransformIdea = true,
}: {
  anotacao: Anotacao;
  onToggleHighlight: () => void;
  onTransformIdea: () => void;
  onTransformContent: () => void;
  onDelete: () => void;
  className?: string;
  showHighlight?: boolean;
  showTransformContent?: boolean;
  showTransformIdea?: boolean;
}) {
  return (
    <div className={cn('flex shrink-0 items-center gap-0.5', className)}>
      {showHighlight ? (
        <button
          type="button"
          onClick={onToggleHighlight}
          title={anotacao.contentPotential ? 'Remover destaque' : 'Destacar'}
          aria-label={anotacao.contentPotential ? 'Remover destaque' : 'Destacar anotação'}
          className={cn(
            'inline-flex min-h-9 min-w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11 items-center justify-center rounded-[var(--radius-sm)] transition-colors',
            anotacao.contentPotential ? 'text-[var(--accent-orange)]' : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
          )}
        >
          <Bookmark className={cn('h-3.5 w-3.5', anotacao.contentPotential && 'fill-[var(--accent-orange)] text-[var(--accent-orange)]')} />
        </button>
      ) : null}
      {showTransformIdea && !anotacao.destilada ? (
        <button
          type="button"
          onClick={onTransformIdea}
          title="Transformar em ideia"
          aria-label="Transformar em ideia"
          className="inline-flex min-h-9 min-w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11 items-center justify-center rounded-[var(--radius-sm)] text-[var(--accent-green)] transition-colors hover:bg-[var(--accent-green)]/10"
        >
          <Lightbulb className="h-3.5 w-3.5" />
        </button>
      ) : null}
      {showTransformContent ? (
        <button
          type="button"
          onClick={onTransformContent}
          title="Criar roteiro"
          aria-label="Criar roteiro a partir da anotação"
          className="inline-flex min-h-9 min-w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11 items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--bg-hover)]"
        >
          <Film className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        onClick={onDelete}
        title="Excluir"
        aria-label="Excluir anotação"
        className="inline-flex min-h-9 min-w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11 items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--danger)]/10"
      >
        <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden />
      </button>
    </div>
  );
}

interface AnnotationNoteCardProps {
  anotacao: Anotacao;
  onToggleHighlight?: () => void;
  onTransformIdea?: () => void;
  onTransformContent?: () => void;
  onDelete: () => void;
  actionsClassName?: string;
  footer?: ReactNode;
  layout?: boolean;
  showHighlight?: boolean;
  showTransformContent?: boolean;
  /** No mobile, condensa ações secundárias num menu ⋯ para não espremer os metadados. */
  compactActions?: boolean;
  /** Oculta o selo de tipo no canto superior esquerdo (usado no detalhe mobile limpo). */
  hideTypeBadge?: boolean;
  className?: string;
}

export function AnnotationNoteCard({
  anotacao,
  onToggleHighlight,
  onTransformIdea,
  onTransformContent,
  onDelete,
  actionsClassName,
  footer,
  layout = true,
  showHighlight = true,
  showTransformContent = true,
  compactActions = false,
  hideTypeBadge = false,
  className,
}: AnnotationNoteCardProps) {
  const tipoClass = TIPO_CORES[anotacao.tipo] || TIPO_CORES['Anotação'];

  const compactMenuItems: MoreMenuItem[] = compactActions
    ? [
        ...(onTransformIdea && !anotacao.destilada
          ? [{ id: 'ideia', label: 'Transformar em ideia', onClick: onTransformIdea }]
          : []),
        ...(showTransformContent && onTransformContent
          ? [{ id: 'roteiro', label: 'Criar roteiro', onClick: onTransformContent }]
          : []),
        { id: 'excluir', label: 'Excluir', tone: 'danger' as const, onClick: onDelete },
      ]
    : [];

  const body = (
    <div className="p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {!hideTypeBadge ? (
            <Text variant="label" as="span" className={cn('rounded-full px-2.5 py-1 t-label-uppercase', tipoClass)}>
              {anotacao.tipo}
            </Text>
          ) : null}
          {anotacao.capituloRef ? (
            <Text variant="label" as="span" className="text-[var(--text-secondary)] opacity-70">{formatAnnotationReference(anotacao.capituloRef)}</Text>
          ) : null}
          {anotacao.contentPotential ? (
            <Text variant="label" as="span" className="text-[var(--accent-orange)]">Destaque</Text>
          ) : null}
          {anotacao.destilada ? (
            <Text variant="label" as="span" className="flex items-center gap-1 text-[var(--accent-green)]">
              <CheckCircle2 className="h-3 w-3" />
              Destilada
            </Text>
          ) : null}
        </div>
        {compactActions ? (
          <div className={cn('flex shrink-0 items-center gap-0.5', actionsClassName)}>
            {showHighlight && onToggleHighlight ? (
              <button
                type="button"
                onClick={onToggleHighlight}
                title={anotacao.contentPotential ? 'Remover destaque' : 'Destacar'}
                aria-label={anotacao.contentPotential ? 'Remover destaque' : 'Destacar anotação'}
                className={cn(
                  'inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                  anotacao.contentPotential ? 'text-[var(--accent-orange)]' : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]',
                )}
              >
                <Bookmark className={cn('h-4 w-4', anotacao.contentPotential && 'fill-[var(--accent-orange)] text-[var(--accent-orange)]')} />
              </button>
            ) : null}
            <MoreMenu size="sm" label="Mais opções da anotação" items={compactMenuItems} />
          </div>
        ) : (showHighlight || onTransformIdea || (showTransformContent && onTransformContent)) ? (
          <AnnotationCardActions
            anotacao={anotacao}
            onToggleHighlight={onToggleHighlight ?? (() => {})}
            onTransformIdea={onTransformIdea ?? (() => {})}
            onTransformContent={onTransformContent ?? (() => {})}
            onDelete={onDelete}
            className={cn('card-actions', actionsClassName)}
            showHighlight={showHighlight}
            showTransformContent={showTransformContent && Boolean(onTransformContent)}
            showTransformIdea={Boolean(onTransformIdea)}
          />
        ) : (
          <button
            type="button"
            onClick={onDelete}
            title="Excluir"
            aria-label="Excluir anotação"
            className="card-actions inline-flex min-h-9 min-w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11 items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--danger)]/10"
          >
            <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden />
          </button>
        )}
      </div>
      <Text variant="meta" as="p" className="mt-2 w-full leading-relaxed text-[var(--text-primary)]">{anotacao.texto}</Text>
      {footer}
    </div>
  );

  if (!layout) {
    return (
      <div className="rounded-[var(--radius-card-mobile)] border border-[var(--border-color)] bg-[var(--bg-elevated)] md:rounded-[var(--radius-card)]">
        {body}
      </div>
    );
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn('group rounded-[var(--radius-card-mobile)] border border-[var(--border-color)] bg-[var(--bg-elevated)] md:rounded-[var(--radius-card)]', className)}
    >
      {body}
    </motion.div>
  );
}
