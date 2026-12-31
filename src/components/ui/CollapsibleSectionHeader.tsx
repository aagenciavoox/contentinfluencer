import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Text } from './Text';

export interface CollapsibleSectionHeaderProps {
  /** Título exibido na barra recolhível (peso semibold via token tipográfico). */
  title: string;
  /** `id` aplicado ao título para `aria-labelledby` na `<section>`. */
  titleId?: string;
  /** Variante tipográfica: `sectionTitle` para seções principais, `itemTitle` para blocos internos. */
  titleVariant?: 'sectionTitle' | 'itemTitle';
  /** Ícone identificador da seção (renderizado na cor da marca). */
  icon?: ReactNode;
  /** Contador discreto exibido ao lado do título, quando aplicável. */
  count?: ReactNode;
  /** Estado atual da seção. */
  open: boolean;
  /** Alterna entre aberto e fechado ao clicar em qualquer ponto da barra. */
  onToggle: () => void;
  /** `id` da área controlada (`aria-controls`). */
  controls?: string;
  /** Ações independentes exibidas à direita, fora do botão de expandir/recolher. */
  actions?: ReactNode;
  className?: string;
}

/**
 * Cabeçalho padronizado para seções recolhíveis:
 * barra levemente contrastante com a superfície da página (46px), ícone na cor da marca,
 * título semibold, contador discreto ao lado do título e chevron à direita.
 * Toda a extensão da barra é clicável, preservando ações independentes fora do gatilho.
 */
export function CollapsibleSectionHeader({
  title,
  titleId,
  titleVariant = 'sectionTitle',
  icon,
  count,
  open,
  onToggle,
  controls,
  actions,
  className,
}: CollapsibleSectionHeaderProps) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={controls}
        className={cn(
          'group flex min-h-[46px] min-w-0 flex-1 items-center gap-2 sm:gap-2.5 rounded-[var(--radius-input)] border px-2.5 sm:px-3 py-2 text-left transition-colors',
          'hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)]',
          'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
          open
            ? 'border-[var(--border-strong)] bg-[color-mix(in_srgb,var(--bg-elevated)_58%,var(--bg-hover))]'
            : 'border-[var(--border-color)] bg-[var(--bg-elevated)]',
        )}
      >
        {icon ? (
          <span
            aria-hidden
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--brand-accent-text)] transition-colors',
              open ? 'bg-[color-mix(in_srgb,var(--brand-accent-soft)_55%,transparent)]' : 'bg-transparent',
            )}
          >
            {icon}
          </span>
        ) : null}
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <Text variant={titleVariant} as="span" id={titleId} truncate>
            {title}
          </Text>
          {count != null && count !== '' ? (
            <span className="shrink-0 rounded-full border border-[var(--border-color)] bg-[var(--bg-primary)] px-2 py-0.5 t-meta tabular-nums text-[var(--text-secondary)]">
              {count}
            </span>
          ) : null}
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            'ml-auto h-4 w-4 shrink-0 transition-transform duration-200',
            open ? 'rotate-180 text-[var(--text-primary)]' : 'text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]',
          )}
        />
      </button>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}
