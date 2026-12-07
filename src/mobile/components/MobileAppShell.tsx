import type { ReactNode, UIEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { usePullToRefresh } from '../../hooks/usePullToRefresh';
import { useMobileScrollLock } from '../../context/MobileScrollLockContext';

interface MobileAppShellProps {
  header: ReactNode;
  bottomNav: ReactNode;
  overlay?: ReactNode;
  children: ReactNode;
  className?: string;
  compactHeader?: boolean;
  hideHeader?: boolean;
  hideBottomNav?: boolean;
  onScroll?: (event: UIEvent<HTMLElement>) => void;
  onPullRefresh?: () => Promise<void>;
}

export function MobileAppShell({
  header,
  bottomNav,
  overlay,
  children,
  className,
  compactHeader: _compactHeader = false,
  hideHeader = false,
  hideBottomNav = false,
  onScroll,
  onPullRefresh,
}: MobileAppShellProps) {
  const { registerMainElement } = useMobileScrollLock() ?? {};
  const { pathname } = useLocation();
  const { containerRef, pullDistance, isRefreshing, progress, isActive } = usePullToRefresh(
    hideBottomNav ? undefined : onPullRefresh,
  );

  const setMainRef = useCallback(
    (node: HTMLElement | null) => {
      containerRef.current = node;
      registerMainElement?.(node);
    },
    [containerRef, registerMainElement],
  );

  useLayoutEffect(() => {
    const scroller = containerRef.current;
    if (scroller) scroller.scrollTop = 0;
  }, [containerRef, pathname]);

  // Só o <main> rola. Ao focar um campo, o iOS ainda empurra a página inteira para cima e,
  // no iOS 26, às vezes não a devolve quando o teclado fecha: o cabeçalho e a barra inferior
  // ficam desenhados num lugar e respondendo ao toque em outro. Depois que o teclado fecha,
  // a página volta para o topo. Não roda durante a digitação.
  useEffect(() => {
    const viewport = window.visualViewport;
    let timer = 0;
    const isEditing = () => {
      const active = document.activeElement;
      return active instanceof HTMLElement
        && (active.isContentEditable || active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');
    };
    const resetPageScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (isEditing()) return;
        if (window.scrollY !== 0 || (viewport && viewport.offsetTop !== 0)) window.scrollTo(0, 0);
      }, 120);
    };
    document.addEventListener('focusout', resetPageScroll);
    viewport?.addEventListener('resize', resetPageScroll);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('focusout', resetPageScroll);
      viewport?.removeEventListener('resize', resetPageScroll);
    };
  }, []);

  return (
    <div className={cn('relative flex h-full flex-col overflow-hidden bg-[var(--bg-primary)]', className)}>
      {/* Sem o cabeçalho global, a faixa da área segura do topo fica coberta: o conteúdo que rola
          não passa por baixo do relógio. Sem área segura (barra de status opaca), mede 0. */}
      {hideHeader ? <div aria-hidden className="mobile-status-bar-backdrop" /> : header}

      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-x-0 z-20 flex justify-center transition-opacity duration-150',
          isActive ? 'opacity-100' : 'opacity-0',
        )}
        style={{
          top: hideHeader
            ? 'calc(env(safe-area-inset-top, 0px) + 1rem)'
            : 'calc(env(safe-area-inset-top, 0px) + 3.5rem + 1px)',
          transform: `translateY(${Math.max(pullDistance - 28, 0)}px)`,
        }}
      >
        <div
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-elevated)] shadow-[var(--shadow-dropdown)]',
            isRefreshing && 'border-[var(--border-strong)]',
          )}
        >
          <Loader2
            className={cn(
              'h-4 w-4 text-[var(--text-secondary)]',
              isRefreshing && 'animate-spin text-[var(--text-primary)]',
            )}
            style={!isRefreshing ? { transform: `rotate(${progress * 360}deg)` } : undefined}
          />
        </div>
      </div>

      <main
        ref={setMainRef}
        onScroll={onScroll}
        className={cn(
          // overflow-x explícito: com overflow-y auto o eixo x viraria auto e um filho largo
          // criaria rolagem lateral em 360px.
          // mobile-shell-scroll: sem a barra de rolagem global de 8px, que no Android aparecia
          // como uma alça "||" na borda direita e roubava largura (conteúdo parecia descentralizado).
          'mobile-shell-scroll flex-1 min-h-0 overflow-x-hidden overflow-y-auto overscroll-y-contain',
          // Com header: o espaço do topo (área segura + header + borda + respiro) vem de
          // .mobile-shell-scroll--header no index.css, junto com o scroll-padding-top.
          hideHeader ? 'px-0 pt-0' : 'mobile-shell-scroll--header px-4',
        )}
      >
        {/* O deslocamento do puxar-para-atualizar fica no filho, não no <main>: transform no <main>
            tirava do lugar tudo o que é fixed lá dentro (botão flutuante, barra de ações). */}
        <div
          className="min-h-full"
          style={{
            transform: isActive ? `translateY(${pullDistance}px)` : undefined,
            transition: isActive && !isRefreshing ? 'none' : 'transform 180ms ease-out',
          }}
        >
          {children}
        </div>
        {/* Espaço real para a barra inferior não cobrir o último item da tela. */}
        {hideBottomNav ? null : <div aria-hidden className="mobile-shell-bottom-spacer" />}
      </main>

      {hideBottomNav ? null : bottomNav}
      {overlay}
    </div>
  );
}
