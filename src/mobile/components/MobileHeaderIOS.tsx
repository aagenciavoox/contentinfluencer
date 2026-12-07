import type { ReactNode } from 'react';
import { ChevronLeft, Search } from 'lucide-react';
import { Text } from '../../components/ui/Text';
import { cn } from '../../lib/utils';

interface MobileHeaderIOSProps {
  title: string;
  subtitle?: string;
  /** `root`: aba da barra inferior, sem botão à esquerda (o menu é a aba ☰). `back`: Voltar. */
  mode?: 'root' | 'back';
  titleVariant?: 'default' | 'compact-center';
  showBrandLogo?: boolean;
  isHidden?: boolean;
  leftActionLabel?: string;
  rightActionLabel?: string;
  onLeftAction?: () => void;
  onRightAction?: () => void;
  rightActionIcon?: ReactNode;
  /** Substitui o botão padrão da direita quando a tela precisa de 2 ícones (ex.: Filtros + Saúde). */
  rightActions?: ReactNode;
  /** Mídia compacta à esquerda do título centralizado (ex.: capa da obra). */
  leadingMedia?: ReactNode;
}

/** Botão de ação do cabeçalho mobile (44px, limpo e consistente com o padrão unificado). */
export const MOBILE_HEADER_ACTION_CLASS = cn(
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-input)]',
  'bg-transparent text-[var(--text-primary)] touch-manipulation active:scale-95 active:bg-[var(--bg-hover)]',
  'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
);

export function MobileHeaderIOS({
  title,
  subtitle,
  mode = 'root',
  titleVariant = 'default',
  showBrandLogo = false,
  isHidden = false,
  leftActionLabel,
  rightActionLabel,
  onLeftAction,
  onRightAction,
  rightActionIcon,
  rightActions,
  leadingMedia,
}: MobileHeaderIOSProps) {
  const isCompactCenter = titleVariant === 'compact-center';
  const hasDoubleRight = Boolean(rightActions);

  return (
    <header
      aria-hidden={isHidden || undefined}
      className={cn(
        'fixed inset-x-0 top-0 z-[70] transition-transform duration-300 ease-out motion-reduce:transition-none',
        isHidden && 'pointer-events-none',
      )}
      style={{
        // Escondido, o header deixa a faixa da área segura: com a barra de status translúcida
        // do iOS, o conteúdo não passa por baixo do relógio.
        transform: isHidden ? 'translateY(calc(-100% + env(safe-area-inset-top, 0px)))' : 'translateY(0)',
      }}
    >
      <div
        className="border-b border-[var(--border-color)] bg-[color-mix(in_srgb,var(--bg-primary)_94%,transparent)] px-3 backdrop-blur-xl"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        {/* Grade simétrica de 3 colunas: mantém o título sempre centralizado mesmo com 1 ou 2 ícones. */}
        <div
          className={cn(
            'grid h-14 max-h-14 items-center transition-opacity duration-200 motion-reduce:transition-none',
            hasDoubleRight ? 'grid-cols-[88px_minmax(0,1fr)_88px]' : 'grid-cols-[44px_minmax(0,1fr)_44px]',
            isHidden && 'pointer-events-none opacity-0',
          )}
          inert={isHidden}
        >
          <div className="flex h-11 min-w-0 items-center justify-start">
            {mode === 'back' ? (
              <button
                type="button"
                aria-label={leftActionLabel ?? 'Voltar'}
                tabIndex={isHidden ? -1 : undefined}
                onClick={onLeftAction}
                className={MOBILE_HEADER_ACTION_CLASS}
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            ) : null}
          </div>

          {showBrandLogo ? (
            <div className="flex min-w-0 items-center justify-center">
              <img
                src="/brand/criaki-logo-dark.png"
                alt="Criaki"
                className="mx-auto h-7 w-auto max-w-[7rem] object-contain object-center [[data-theme=dark]_&]:hidden"
              />
              <img
                src="/brand/criaki-logo-light.png"
                alt="Criaki"
                className="mx-auto hidden h-7 w-auto max-w-[7rem] object-contain object-center [[data-theme=dark]_&]:block"
              />
            </div>
          ) : (
            <div className={cn('flex min-w-0 items-center gap-2', isCompactCenter ? 'justify-center text-center' : 'justify-start text-left')}>
              {leadingMedia}
              <div className={cn('flex min-w-0 flex-col justify-center', isCompactCenter ? 'items-center text-center' : 'items-start text-left')}>
                <Text
                  variant="pageTitle"
                  truncate
                  className="w-full tracking-tight text-[var(--text-primary)]"
                >
                  {title}
                </Text>
                {subtitle ? (
                  <Text variant="meta" truncate className="w-full leading-tight">
                    {subtitle}
                  </Text>
                ) : null}
              </div>
            </div>
          )}

          <div className="flex h-11 min-w-0 items-center justify-end">
            {rightActions ?? (
              <button
                type="button"
                aria-label={rightActionLabel ?? 'Buscar'}
                tabIndex={isHidden ? -1 : undefined}
                onClick={onRightAction}
                className={MOBILE_HEADER_ACTION_CLASS}
              >
                {rightActionIcon ?? <Search className="h-4 w-4" />}
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
