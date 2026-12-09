import React from 'react';
import {createPortal} from 'react-dom';
import {Link, NavLink, useLocation, useNavigate} from 'react-router-dom';
import {
  ChevronRight,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  User,
} from 'lucide-react';
import {motion} from 'motion/react';
import {Z_INDEX_NAV} from '../../components/overlays/overlayConstants';
import {Tooltip} from '../../components/ui/Tooltip';
import {Text} from '../../components/ui/Text';
import {useAppActions, useAppSelector} from '../../context/AppContext';
import {useAuth} from '../../context/AuthContext';
import {getModuleFlags} from '../../features/settings/lib/moduleFlags';
import {useIsMobile} from '../../hooks/useIsMobile';
import {useResolvedTheme} from '../../hooks/useResolvedTheme';
import {useNavCounts} from '../../hooks/useNavCounts';
import {readStoredJson, writeStoredJson} from '../../lib/browserStorage';
import {cn} from '../../lib/utils';
import {BrandLockup} from './BrandLockup';
import {getUserInitials} from './userInitials';
import {
  buildSidebarSections,
  isNavItemActive,
  isNavItemHidden,
  isSettingsNavActive,
  navBadgeHint,
  resolveNavBadge,
  type NavItemDefinition,
} from './navConfig';

const SIDEBAR_COLLAPSED_KEY = 'sidebar_collapsed';
const SIDEBAR_WIDTH_EXPANDED = 240;
const SIDEBAR_WIDTH_COLLAPSED = 72;

function NavSectionLabel({children, collapsed}: {children: string; collapsed: boolean}) {
  if (collapsed) return null;
  return (
    <Text variant="label" uppercase className="app-sidebar__section-label mb-1 mt-4 px-3 first:mt-0">
      {children}
    </Text>
  );
}

function RailDivider() {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      className="mx-3 my-2 h-px shrink-0 bg-[var(--border-color)]"
    />
  );
}

function ActiveRailMark() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute left-1 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-[var(--brand-accent)]"
    />
  );
}

function NavUpdateDot() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute right-0 top-0 h-2 w-2 rounded-full bg-[var(--accent-blue)] ring-2 ring-[var(--bg-secondary)]"
    />
  );
}

function collapsedRailClass(active: boolean) {
  return cn(
    'group relative flex h-11 w-11 items-center justify-center rounded-[var(--radius-input)] transition-colors duration-150',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]',
    active
      ? 'bg-[var(--brand-accent-soft)] text-[var(--brand-accent-text)]'
      : 'text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
  );
}

function CollapsedFlyout({
  open,
  anchorRef,
  children,
}: {
  open: boolean;
  anchorRef: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}) {
  const [box, setBox] = React.useState<{top: number; left: number} | null>(null);

  React.useLayoutEffect(() => {
    if (!open) {
      setBox(null);
      return;
    }

    const place = () => {
      const node = anchorRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      setBox({top: rect.bottom, left: rect.right + 8});
    };

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchorRef, open]);

  if (!open || !box || typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={{
        position: 'fixed',
        top: box.top,
        left: box.left,
        width: 180,
        transform: 'translateY(-100%)',
        zIndex: 80,
      }}
      onClick={event => event.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
}

/** Menu lateral do desktop. No celular a navegação é a barra inferior e a tela Menu. */
export function Sidebar() {
  const {dispatch} = useAppActions();
  const theme = useAppSelector(s => s.theme);
  const preferences = useAppSelector(s => s.preferences);
  const bibliotecaCount = useAppSelector(s => s.bibliotecaItems.length);
  const {signOut, user} = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  // Com "Sistema" escolhido, o botão alterna a partir do tema que está na tela.
  const resolvedTheme = useResolvedTheme(theme);
  const moduleFlags = getModuleFlags(preferences);
  const navCounts = useNavCounts(bibliotecaCount);
  const [isCollapsed, setIsCollapsed] = React.useState(() =>
    readStoredJson(SIDEBAR_COLLAPSED_KEY, false)
  );
  const [userMenuOpen, setUserMenuOpen] = React.useState(false);
  const profileAnchorRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!userMenuOpen) return;

    const handleClickOutside = () => {
      setUserMenuOpen(false);
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [userMenuOpen]);

  const toggleCollapsed = () => {
    setIsCollapsed(previous => {
      const next = !previous;
      writeStoredJson(SIDEBAR_COLLAPSED_KEY, next);
      return next;
    });
  };

  const toggleTheme = () => {
    dispatch({type: 'SET_THEME', payload: resolvedTheme === 'light' ? 'dark' : 'light'});
  };

  const openCommandPalette = () => {
    window.dispatchEvent(new KeyboardEvent('keydown', {key: 'k', metaKey: true, ctrlKey: true}));
  };

  const navSections = buildSidebarSections(moduleFlags);

  const userName =
    user?.user_metadata?.full_name?.trim() ||
    user?.email?.split('@')[0] ||
    'Usuário';
  const userEmail = user?.email || 'user@exemplo.com';
  const userInitials = getUserInitials(userName);

  const renderNavItem = (item: NavItemDefinition, nested = false) => {
    const {to, label, icon: Icon, end = true} = item;
    const badge = resolveNavBadge(item, navCounts, bibliotecaCount);
    const badgeHint = badge ? navBadgeHint(item, badge) : undefined;
    const accessibleLabel = badgeHint ? `${label}, ${badgeHint}` : label;
    const isActive = isNavItemActive(to, location.pathname);
    const link = (
      <NavLink
        to={to}
        end={end}
        aria-current={isActive ? 'page' : undefined}
        aria-label={isCollapsed ? accessibleLabel : undefined}
        className={() =>
          cn(
            'group relative flex items-center transition-colors duration-150',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]',
            isCollapsed ? 'h-11 w-11 justify-center rounded-[var(--radius-input)]' : 'app-sidebar__item gap-3 rounded-[var(--radius-input)] px-3 py-1.5',
            nested && !isCollapsed && 'app-sidebar__item--nested py-1',
            isActive
              ? isCollapsed
                ? 'bg-[var(--brand-accent-soft)] text-[var(--brand-accent-text)]'
                : 'bg-[var(--bg-hover)] text-[var(--text-primary)] before:absolute before:bottom-1.5 before:left-0 before:top-1.5 before:w-0.5 before:rounded-full before:bg-[var(--brand-accent)]'
              : isCollapsed
                ? 'text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          )
        }
      >
        <>
            {isCollapsed && isActive ? <ActiveRailMark /> : null}
            <Icon
              aria-hidden
              className={cn(
                'shrink-0',
                nested && !isCollapsed ? 'h-4 w-4' : 'h-5 w-5',
                isCollapsed
                  ? isActive
                    ? 'stroke-[2.25]'
                    : 'stroke-[1.75]'
                  : cn(
                      'stroke-[1.75]',
                      isActive
                        ? 'text-[var(--brand-accent-text)]'
                        : 'text-[var(--text-tertiary)] group-hover:text-[var(--text-secondary)]'
                    )
              )}
            />
            {!isCollapsed ? (
              <>
                <span className={cn('flex-1 truncate', isActive ? 't-body-strong' : 't-body')}>
                  {label}
                </span>
                {badge ? (
                  <span
                    title={badgeHint}
                    aria-label={badgeHint}
                    className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--bg-primary)] px-1.5 t-label text-[var(--text-secondary)]"
                  >
                    {badge}
                  </span>
                ) : null}
              </>
            ) : badge ? (
              <NavUpdateDot />
            ) : null}
        </>
      </NavLink>
    );

    // Acordeão: os subitens (Legendas, Transcrição) só aparecem com o pai ou um deles ativo.
    const nestedOpen = isActive || (item.nested ?? []).some(child => isNavItemActive(child.to, location.pathname));
    const nestedItems = !isCollapsed && nestedOpen && item.nested?.length ? (
      <div className="ml-5 border-l border-[var(--border-color)] pl-1">
        {item.nested
          .filter(child => !isNavItemHidden(child, moduleFlags))
          .map(child => renderNavItem(child, true))}
      </div>
    ) : null;

    return (
      <div key={to}>
        {isCollapsed ? <Tooltip label={label}>{link}</Tooltip> : link}
        {nestedItems}
      </div>
    );
  };

  const themeLabel = resolvedTheme === 'light' ? 'Modo escuro' : 'Modo claro';
  const settingsNavCurrent = isSettingsNavActive(location.pathname);

  const userMenuPanel = (
    <div className="rounded-[var(--radius-overlay)] border border-[var(--border-color)] bg-[var(--bg-primary)] shadow-lg overflow-hidden py-1">
      <button
        onClick={() => { navigate('/configuracoes/perfil'); setUserMenuOpen(false); }}
        className="flex items-center gap-2.5 w-full px-3 py-2 t-body text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
      >
        <User className="h-4 w-4 shrink-0" />
        Meu perfil
      </button>
      <button
        onClick={() => { toggleTheme(); setUserMenuOpen(false); }}
        className="flex items-center gap-2.5 w-full px-3 py-2 t-body text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
      >
        {resolvedTheme === 'light' ? <Moon className="h-4 w-4 shrink-0" /> : <Sun className="h-4 w-4 shrink-0" />}
        {resolvedTheme === 'light' ? 'Modo escuro' : 'Modo claro'}
      </button>
      <button
        onClick={() => { signOut(); setUserMenuOpen(false); }}
        className="flex items-center gap-2.5 w-full px-3 py-2 t-body text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
      >
        <LogOut className="h-4 w-4 shrink-0" />
        Sair
      </button>
    </div>
  );

  const sidebarContent = (
    <div
      className={cn(
        'app-sidebar flex h-full w-full flex-col overflow-hidden border-r border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] transition-[padding] duration-200',
        isCollapsed ? 'px-2 py-3' : 'px-4 py-3'
      )}
    >
      <div className={cn('mb-3 flex shrink-0 items-center gap-2', isCollapsed ? 'flex-col' : 'justify-between')}>
        {isCollapsed ? (
          <Tooltip label="Criaki">
            <BrandLockup collapsed />
          </Tooltip>
        ) : (
          <BrandLockup className="min-w-0 flex-1" />
        )}

        {isCollapsed ? (
          <Tooltip label="Expandir menu">
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Expandir menu"
              className={collapsedRailClass(false)}
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </Tooltip>
        ) : (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Recolher menu"
            title="Recolher menu"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-input)] text-[var(--text-tertiary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {isCollapsed ? (
        <Tooltip label="Buscar (Ctrl K)" className="mb-1 w-full justify-center">
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Buscar"
            className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-tertiary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]"
          >
            <Search className="h-4 w-4" />
          </button>
        </Tooltip>
      ) : (
        <button
          onClick={openCommandPalette}
          className="group mb-3 flex w-full items-center gap-2 rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-left text-[var(--text-tertiary)] transition-colors hover:border-[var(--border-strong)]"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="flex-1 t-body">Buscar…</span>
          <span className="rounded-[var(--radius-sm)] border border-[var(--border-color)] px-1.5 py-0.5 t-label text-[var(--text-tertiary)]">
            Ctrl K
          </span>
        </button>
      )}

      <nav className="flex min-h-0 flex-1 flex-col" role="navigation" aria-label="Principal">
        {isCollapsed ? <RailDivider /> : null}
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
          {navSections.map(section => {
            const visibleItems = section.items.filter(item => !isNavItemHidden(item, moduleFlags));
            if (visibleItems.length === 0) return null;

            return (
              <React.Fragment key={section.label ?? 'today'}>
                {isCollapsed && section.label ? <RailDivider /> : null}
                {section.label ? (
                  <NavSectionLabel collapsed={isCollapsed}>{section.label}</NavSectionLabel>
                ) : null}
                <div className={cn(isCollapsed ? 'flex flex-col items-center gap-1' : 'space-y-0.5')}>
                  {visibleItems.flatMap(item => {
                    const nodes = [renderNavItem(item)];
                    if (isCollapsed && item.nested) {
                      for (const child of item.nested) {
                        if (!isNavItemHidden(child, moduleFlags)) nodes.push(renderNavItem(child));
                      }
                    }
                    return nodes;
                  })}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </nav>

      {isCollapsed ? <RailDivider /> : null}
      <div className={cn('shrink-0', isCollapsed ? 'flex flex-col items-center gap-1' : 'mt-3 space-y-0.5 border-t border-[var(--border-color)] pt-3')}>
        {isCollapsed ? (
          <Tooltip label={themeLabel} className="w-full justify-center">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={themeLabel}
              className={collapsedRailClass(false)}
            >
              {resolvedTheme === 'light' ? <Moon className="h-5 w-5 stroke-[1.75]" /> : <Sun className="h-5 w-5 stroke-[1.75]" />}
            </button>
          </Tooltip>
        ) : null}
        {isCollapsed ? (
          <Tooltip label="Configurações" className="w-full justify-center">
            <Link
              to="/configuracoes"
              aria-label="Configurações"
              aria-current={settingsNavCurrent ? 'page' : undefined}
              className={collapsedRailClass(settingsNavCurrent)}
            >
              {settingsNavCurrent ? <ActiveRailMark /> : null}
              <Settings className={cn('h-5 w-5', settingsNavCurrent ? 'stroke-[2.25]' : 'stroke-[1.75]')} />
            </Link>
          </Tooltip>
        ) : (
          <Link
            to="/configuracoes"
            aria-current={settingsNavCurrent ? 'page' : undefined}
            className={cn(
              'group flex items-center gap-3 rounded-[var(--radius-input)] px-3 py-2 transition-colors',
              settingsNavCurrent
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            )}
          >
            <Settings className={cn(
              'h-5 w-5',
              settingsNavCurrent ? 'text-[var(--brand-accent-text)]' : 'text-[var(--text-tertiary)]'
            )} />
            <span className="flex-1 t-body-strong">Configurações</span>
            <ChevronRight className="h-4 w-4 text-[var(--text-tertiary)]" />
          </Link>
        )}
        {isCollapsed ? (
          <div ref={profileAnchorRef} className="relative flex justify-center">
            <CollapsedFlyout open={userMenuOpen} anchorRef={profileAnchorRef}>
              {userMenuPanel}
            </CollapsedFlyout>
            <Tooltip label="Perfil" disabled={userMenuOpen} className="justify-center">
              <button
                type="button"
                onClick={event => {
                  event.stopPropagation();
                  setUserMenuOpen(previous => !previous);
                }}
                className={cn(
                  collapsedRailClass(false),
                  'rounded-full bg-[var(--bg-hover)] t-label text-[var(--text-secondary)] hover:bg-[var(--border-color)] hover:text-[var(--text-primary)]',
                  userMenuOpen && 'bg-[var(--border-color)] text-[var(--text-primary)]',
                )}
                aria-label="Perfil"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
              >
                {userInitials}
              </button>
            </Tooltip>
          </div>
        ) : null}
      </div>

      {!isCollapsed ? (
      <div className="mt-2 shrink-0">
          <div className="relative">
            {userMenuOpen && (
              <div style={{position: 'absolute', bottom: '100%', left: 0, right: 0, marginBottom: '4px', zIndex: 50}}>
                {userMenuPanel}
              </div>
            )}
            <button
              onClick={e => { e.stopPropagation(); setUserMenuOpen(prev => !prev); }}
              className="app-sidebar__profile flex w-full items-center gap-3 rounded-[var(--radius-input)] border border-transparent p-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
              aria-label="Abrir perfil"
            >
              <div className="app-sidebar__avatar flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--bg-hover)] t-body-strong text-[var(--text-secondary)]">
                {userInitials}
              </div>
              <div className="flex min-w-0 flex-1 flex-col items-start overflow-hidden">
                <span className="w-full truncate t-body-strong text-[var(--text-primary)]">{userName}</span>
                <span className="w-full truncate t-meta text-[var(--text-tertiary)]">{userEmail}</span>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
            </button>
          </div>
        </div>
      ) : null}

    </div>
  );

  if (isMobile) return null;

  return (
    <motion.div
      initial={false}
      animate={{width: isCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED}}
      transition={{type: 'spring', damping: 32, stiffness: 320}}
      className={cn('relative h-screen shrink-0 overflow-hidden', Z_INDEX_NAV)}
    >
      {sidebarContent}
    </motion.div>
  );
}
