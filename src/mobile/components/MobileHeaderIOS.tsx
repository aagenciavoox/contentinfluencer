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
}

/** Botão redondo do cabeçalho mobile (voltar, busca). 44px, com moldura. */
export const MOBILE_HEADER_ACTION_CLASS = cn(
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)]',
  'bg-[var(--bg-secondary)] text-[var(--text-primary)] touch-manipulation active:scale-95',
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
}: MobileHeaderIOSProps) {
  const isCompactCenter = titleVariant === 'compact-center';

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
        className="border-b border-[var(--border-color)] bg-[color-mix(in_srgb,var(--bg-primary)_92%,transparent)] px-4 backdrop-blur-xl"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        {/* Escondido, só a faixa da área segura continua na tela. A fileira some e sai do toque:
            antes a metade de baixo dos botões ficava visível sob o relógio e não respondia. */}
        <div
          className={cn(
            'flex h-14 max-h-14 items-center gap-2 transition-opacity duration-200 motion-reduce:transition-none',
            isHidden && 'pointer-events-none opacity-0',
          )}
          inert={isHidden}
        >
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
          ) : (
            // Vaga do mesmo tamanho do botão da direita, para o título continuar no centro.
            <span aria-hidden className="h-11 w-11 shrink-0" />
          )}

          {showBrandLogo ? (
            <>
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
            </>
          ) : (
            <div className={cn('flex min-w-0 flex-1 flex-col justify-center', isCompactCenter ? 'items-center text-center' : 'items-start text-left')}>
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
          )}

          <button
            type="button"
            aria-label={rightActionLabel ?? 'Buscar'}
            tabIndex={isHidden ? -1 : undefined}
            onClick={onRightAction}
            className={MOBILE_HEADER_ACTION_CLASS}
          >
            {rightActionIcon ?? <Search className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
