import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sidebar } from '../navigation/Sidebar';
import { CommandPalette } from '../../components/overlays/CommandPalette';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { useHideOnScroll } from '../../hooks/useHideOnScroll';
import { MobileAppShell } from '../../mobile/components/shell';
import { MobileActionMenu } from '../../mobile/components/shell';
import { MobileBottomNav } from '../../mobile/components/shell';
import { MobileHeaderIOS } from '../../mobile/components/shell';
import type { MobileChromeOutletContext } from '../../mobile/components/shell';
import { MobileScrollLockProvider } from '../../context/MobileScrollLockContext';
import { resolveMobileRouteMeta } from '../../mobile/config/mobileRouteMeta';
import { resolveRouteBack } from '../../lib/navigation/detailBack';
import { returnTo } from '../../lib/navigation/goBack';
import { SaveFeedbackToast } from '../../components/ui/SaveFeedbackToast';
import { AppUpdateToast } from '../../components/ui/AppUpdateToast';
import { Text } from '../../components/ui/Text';
import { useAppContext } from '../../context/AppContext';
import { forceMobileRefresh } from '../../lib/pwaRefresh';
import { LOADING } from '../../lib/uiCopy';
import { getModuleFlags } from '../../features/settings/lib/moduleFlags';
import { NAV_IDLE_DATA_DOMAINS } from '../../app/router/routeDataDomains';
import { prefetchPrimaryRoutes, warmRoute } from '../../app/router/routePrefetch';
import { seriesNeedingUniqueColors } from '../../features/settings/lib/serieColors';

function AppDataLoadingScreen() {
  return (
    <div className="flex h-dvh w-full flex-col items-center justify-center gap-3 bg-[var(--bg-primary)]">
      <Loader2 className="h-8 w-8 animate-spin text-[var(--text-primary)]" aria-hidden="true" />
      <Text variant="meta">{LOADING.dados}</Text>
    </div>
  );
}

export function AppShell() {
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);

  const isMobile = useIsMobile();
  const location = useLocation();
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);
  const { state, syncFromServer, dispatch, ensureDataDomains } = useAppContext();
  const { isHidden, handleScroll } = useHideOnScroll(isMobile, location.pathname);
  const moduleFlags = getModuleFlags(state.preferences);

  const routeMeta = useMemo(() => {
    const contentId = location.pathname.startsWith('/conteudos/')
      ? location.pathname.split('/')[2]
      : null;
    const bibliotecaMatch = location.pathname.match(/^\/biblioteca\/([^/]+)/);
    const bibliotecaId = bibliotecaMatch?.[1];
    const recordingId = location.pathname.startsWith('/gravacao/')
      ? location.pathname.split('/')[2]
      : null;

    const base = resolveMobileRouteMeta(location.pathname, {
      contentTitle: contentId
        ? state.contents.find(item => item.id === contentId)?.title
        : null,
      bibliotecaTitle: bibliotecaId && bibliotecaId !== 'analise'
        ? state.bibliotecaItems.find(item => item.id === bibliotecaId)?.titulo
        : null,
      recordingBlockName: recordingId
        ? state.recordingBlocks.find(block => block.id === recordingId)?.name
        : null,
    }, location.search);
    if (location.pathname === '/hoje' && !base.subtitle) {
      const formatted = new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date());
      return {
        ...base,
        subtitle: formatted.charAt(0).toUpperCase() + formatted.slice(1),
      };
    }
    return base;
  }, [location.pathname, location.search, state.bibliotecaItems, state.contents, state.recordingBlocks]);

  const handleOpenCreateMenu = useCallback(() => {
    setIsActionMenuOpen(true);
  }, []);

  const handlePullRefresh = useCallback(async () => {
    await forceMobileRefresh(() => syncFromServer({ silent: true, force: true }));
  }, [syncFromServer]);

  useEffect(() => {
    if (!state.isLoaded) return;
    const fixes = seriesNeedingUniqueColors(state.series);
    for (const serie of fixes) {
      dispatch({type: 'UPDATE_SERIE', payload: serie});
    }
  }, [dispatch, state.isLoaded, state.series]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
        event.preventDefault();
        setIsCommandPaletteOpen((previous) => !previous);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!state.isLoaded) return;

    let lastHref = '';
    const warmIntent = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest('a[href]');
      if (!(link instanceof HTMLAnchorElement)) return;
      const href = link.getAttribute('href');
      if (!href || !href.startsWith('/') || href.startsWith('//')) return;
      if (href === lastHref) return;
      lastHref = href;
      warmRoute(href, ensureDataDomains);
    };

    document.addEventListener('pointerdown', warmIntent, true);
    document.addEventListener('mouseover', warmIntent, true);
    document.addEventListener('focusin', warmIntent, true);

    const warmIdle = () => {
      prefetchPrimaryRoutes();
      void ensureDataDomains(NAV_IDLE_DATA_DOMAINS).catch(() => undefined);
    };
    const idleId = window.requestIdleCallback?.(warmIdle);
    const timer = idleId === undefined ? window.setTimeout(warmIdle, 250) : undefined;

    return () => {
      document.removeEventListener('pointerdown', warmIntent, true);
      document.removeEventListener('mouseover', warmIntent, true);
      document.removeEventListener('focusin', warmIntent, true);
      if (idleId !== undefined) window.cancelIdleCallback?.(idleId);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [ensureDataDomains, state.isLoaded]);

  // A coluna que rola é o shell, não a janela. Sem isto a próxima página abre
  // no ponto em que a anterior parou. Séries devolve a própria posição depois.
  useLayoutEffect(() => {
    if (isMobile) return;
    const scroller = mainRef.current;
    if (scroller) scroller.scrollTop = 0;
  }, [isMobile, location.pathname]);

  useLayoutEffect(() => {
    if (!isMobile) return;

    document.documentElement.classList.add('mobile-app-shell');
    return () => {
      document.documentElement.classList.remove('mobile-app-shell');
    };
  }, [isMobile]);

  // A barra de status do PWA segue o tema escolhido no app, não só o do sistema.
  // Mesmas cores das meta tags theme-color de index.html.
  const resolvedTheme = useResolvedTheme(state.theme);
  useEffect(() => {
    const color = resolvedTheme === 'dark' ? '#0F0F0E' : '#F6F5F3';
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach(meta => {
      meta.setAttribute('content', color);
    });
  }, [resolvedTheme]);

  const chromeActions: MobileChromeOutletContext = {
    openSearch: () => setIsCommandPaletteOpen(true),
  };

  if (!state.isLoaded) {
    return <AppDataLoadingScreen />;
  }

  if (isMobile) {
    return (
      <MobileScrollLockProvider>
        <div
          className="h-full overflow-hidden bg-[var(--bg-primary)]"
          data-mobile-header-hidden={isHidden && !routeMeta.hideHeader ? '' : undefined}
        >
        <CommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
        />
        <MobileAppShell
          hideHeader={Boolean(routeMeta.hideHeader)}
          hideBottomNav={Boolean(routeMeta.hideBottomNav)}
          compactHeader={routeMeta.titleVariant === 'compact-center'}
          header={routeMeta.hideHeader ? null : (
            <MobileHeaderIOS
              title={routeMeta.title}
              subtitle={routeMeta.subtitle}
              titleVariant={routeMeta.titleVariant}
              mode={routeMeta.mode}
              isHidden={isHidden}
              onLeftAction={() => {
                const target = resolveRouteBack(
                  location.pathname,
                  location.state as { from?: string } | null,
                  routeMeta.backTo ?? '/criacao',
                );
                returnTo(navigate, target);
              }}
              onRightAction={() => setIsCommandPaletteOpen(true)}
              rightActionIcon={<Search className="h-4 w-4" />}
            />
          )}
          bottomNav={routeMeta.hideBottomNav ? null : (
            <MobileBottomNav
              onOpenCreateMenu={handleOpenCreateMenu}
              moduleFlags={moduleFlags}
            />
          )}
          onScroll={handleScroll}
          onPullRefresh={handlePullRefresh}
        >
          <Outlet context={chromeActions} />
        </MobileAppShell>
        <MobileActionMenu
          open={isActionMenuOpen}
          onClose={() => setIsActionMenuOpen(false)}
        />
        <SaveFeedbackToast />
        <AppUpdateToast />
        </div>
      </MobileScrollLockProvider>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden flex-col md:flex-row bg-transparent">
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
      />
      <Sidebar />
      <main
        ref={mainRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-y-auto bg-transparent pb-24 transition-transform duration-300 ease-in-out md:pb-0 md:pt-0 [scrollbar-gutter:stable]"
      >
        <div className="min-h-full">
          <Outlet />
        </div>
      </main>

      <SaveFeedbackToast />

      <AppUpdateToast />
    </div>
  );
}
