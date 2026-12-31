import { findCommands, normalizeCommand, seriesCommands } from './commandSearch';
import { Text } from '../ui/Text';
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Search, FileText, Sparkles, Handshake, ChevronRight, Command, X, Library, Settings, Layers } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { useIsMobile } from '../../hooks/useIsMobile';
import { usePointerCoarse } from '../../hooks/usePointerCoarse';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useVisualViewportBounds } from '../../hooks/useVisualViewportBounds';
import { CONTENT_STATUS } from '../../features/contents/lib/contentPipeline';
import { buildContentDetailRoute } from '../../features/contents/lib/contentDetailRoute';
import { buildDetailBackState } from '../../lib/navigation/detailBack';
import { getModuleFlags } from '../../features/settings/lib/moduleFlags';
import { buildSidebarSections, isNavItemHidden, type NavItemDefinition } from '../../layouts/navigation/navConfig';
import { warmRoute } from '../../app/router/routePrefetch';

/** Os mesmos destinos do menu lateral, na mesma ordem, sem os módulos desligados. */
function paletteDestinations(moduleFlags: ReturnType<typeof getModuleFlags>): NavItemDefinition[] {
  const items = buildSidebarSections(moduleFlags)
    .flatMap(section => section.items)
    .flatMap(item => [item, ...(item.nested ?? [])])
    .filter(item => !isNavItemHidden(item, moduleFlags));
  return [...items, { to: '/configuracoes', label: 'Configurações', icon: Settings }];
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CommandPalette({ isOpen, onClose }: CommandPaletteProps) {
  const { state, ensureDataDomains } = useAppContext();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const isPointerCoarse = usePointerCoarse();
  const showKeyboardHints = !isMobile && !isPointerCoarse;
  const [search, setSearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useBodyScrollLock(isOpen);
  const viewport = useVisualViewportBounds(isOpen && isMobile);

  const navigation = paletteDestinations(getModuleFlags(state.preferences)).map(item => {
    const Icon = item.icon;
    return { id: `nav-${item.to}`, title: item.label, path: item.to, icon: <Icon className="w-4 h-4" />, category: 'Navegação' };
  });

  const libraryResults = state.bibliotecaItems
    .filter(item => !item.deletedAt)
    .map(item => ({
      id: item.id,
      title: item.titulo,
      path: `/biblioteca/${item.id}`,
      icon: <Library className="w-4 h-4" />,
      category: 'Biblioteca',
      data: item,
    }));
  // Com busca, a obra vem antes dos roteiros sobre ela para não sumir no corte de 10 resultados.
  const hasSearch = search.trim().length > 0;

  const key = normalizeCommand(search);
  const matches = (item: { title: string; category: string }) =>
    normalizeCommand(item.title).includes(key) || normalizeCommand(item.category).includes(key);
  const catalog = React.useMemo(
    () => isOpen && hasSearch ? seriesCommands(state.series, state.temporadas ?? []) : [],
    [isOpen, hasSearch, state.series, state.temporadas],
  );

  const itemResults = findCommands([
    ...(hasSearch ? libraryResults : []),
    ...catalog.map(item => ({ ...item, icon: <Layers className="w-4 h-4" /> })),
    ...state.contents.map(c => ({
      id: c.id,
      title: c.title,
      path: buildContentDetailRoute(c.id),
      icon: c.status === CONTENT_STATUS.IDEIA
        ? <Sparkles className="w-4 h-4" />
        : <FileText className="w-4 h-4" />,
      category: c.status === CONTENT_STATUS.IDEIA ? 'Ideia' : 'Roteiro',
      data: c,
    })),
    ...(state.projetos || []).map(p => ({ id: p.id, title: p.brand ? `${p.brand}: ${p.nome}` : p.nome, path: `/projetos/${p.id}`, icon: <Handshake className="w-4 h-4" />, category: 'Projetos', data: p })),
    ...(hasSearch ? [] : libraryResults),
  ], search, hasSearch ? 10 : 5);

  // Destinos aparecem inteiros (são poucos); o corte vale apenas para os registros.
  const filteredResults = [...navigation.filter(matches), ...itemResults];

  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => {
    if (isOpen) optionRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, selectedIndex, search]);
  useEffect(() => {
    if (isOpen && hasSearch) void ensureDataDomains(['production']).catch(() => undefined);
  }, [isOpen, hasSearch, ensureDataDomains]);

  const selectedPath = filteredResults[selectedIndex]?.path;

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !selectedPath) return;
    warmRoute(selectedPath, ensureDataDomains);
  }, [ensureDataDomains, isOpen, selectedPath]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen || e.isComposing) return;
      if (e.key !== 'Escape' && (filteredResults.length === 0 || e.target !== inputRef.current)) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(prev => (prev + 1) % filteredResults.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(prev => (prev - 1 + filteredResults.length) % filteredResults.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSelect(filteredResults[selectedIndex]);
      } else if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filteredResults, selectedIndex]);

  const handleSelect = (item: { path: string } | undefined) => {
    if (!item) return;
    const from = `${location.pathname}${location.search}`;
    navigate(
      item.path,
      item.path.startsWith('/conteudos/') ? buildDetailBackState(from) : undefined,
    );
    onClose();
  };

  if (!isOpen) return null;

  const content = (
    <AnimatePresence>
      <div
        className={`fixed inset-0 z-[120] flex ${isMobile ? 'items-stretch' : 'items-start justify-center pt-[15vh] px-4'}`}
        style={
          isMobile && viewport
            ? { top: viewport.offsetTop, height: viewport.height, bottom: 'auto' }
            : undefined
        }
      >
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-[var(--backdrop-strong)] backdrop-blur-md"
        />
        
        <motion.div 
          initial={isMobile ? { y: '100%' } : { opacity: 0, scale: 0.95, y: -20 }}
          animate={isMobile ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
          exit={isMobile ? { y: '100%' } : { opacity: 0, scale: 0.95, y: -10 }}
          transition={{ type: 'spring', damping: 30, stiffness: 300 }}
          role="dialog"
          aria-modal="true"
          aria-label="Buscar no app"
          className={`relative w-full ${isMobile ? 'h-full bg-[var(--bg-primary)] flex flex-col' : 'max-w-xl bg-[var(--bg-secondary)] rounded-[var(--radius-card-mobile)] md:rounded-[var(--radius-card)] border border-[var(--border-color)] overflow-hidden shadow-none'}`}
        >
          {/* Header */}
          <div
            className={`flex items-center px-4 border-b border-[var(--border-color)] ${isMobile ? 'pb-4' : ''}`}
            style={isMobile ? { paddingTop: 'calc(env(safe-area-inset-top) + 1rem)' } : undefined}
          >
            <Search className="w-5 h-5 text-[var(--text-tertiary)]" />
            <input 
              ref={inputRef}
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setSelectedIndex(0); }}
              aria-label="Buscar telas, roteiros, ideias, obras, séries, quadros, famílias, temporadas e projetos"
              placeholder={isMobile ? "Buscar…" : "Buscar telas, obras, séries, conteúdos e projetos…"}
              className="input-plain flex-1 h-14 bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] px-3"
            />
            {!showKeyboardHints ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar busca"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-card)] bg-[var(--bg-hover)] touch-manipulation active:scale-95"
              >
                <X className="w-5 h-5" />
              </button>
            ) : (
              <div className="flex items-center gap-1 px-1.5 py-0.5 bg-[var(--bg-hover)] border border-[var(--border-color)] rounded-[var(--radius-input)] t-meta text-[var(--text-tertiary)] font-mono">
                <Text variant="meta" as="span" className="text-inherit">ESC</Text>
              </div>
            )}
          </div>

          {/* Results */}
          <div
            className="flex-1 min-h-0 overflow-y-auto p-2 custom-scrollbar"
            style={
              isMobile
                ? { paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }
                : undefined
            }
          >
            {filteredResults.length > 0 ? (
              <div className="space-y-1">
                {filteredResults.map((item, index) => (
                  <button
                    key={`${item.category}-${item.id}`}
                    ref={node => { optionRefs.current[index] = node; }}
                    onClick={() => handleSelect(item)}
                    onPointerDown={() => warmRoute(item.path, ensureDataDomains)}
                    onMouseEnter={() => {
                      if (!isMobile) setSelectedIndex(index);
                      warmRoute(item.path, ensureDataDomains);
                    }}
                    className={`w-full flex items-center gap-4 px-4 py-4 rounded-[var(--radius-card-mobile)] md:rounded-[var(--radius-card)] transition-all text-left group ${
                      index === selectedIndex ? 'bg-[var(--bg-hover)] shadow-sm' : ''
                    } ${isMobile ? 'active:bg-[var(--bg-hover)]' : ''}`}
                  >
                    <div className={`p-3 rounded-[var(--radius-card)] ${
                      index === selectedIndex ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)]' : 'bg-[var(--bg-hover)] text-[var(--text-tertiary)]'
                    }`}>
                      {item.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Text variant="bodyStrong" as="span" className="text-[var(--text-primary)] truncate">{item.title}</Text>
                      </div>
                      <Text variant="label" as="span" className="text-[var(--text-tertiary)] t-label-uppercase ">
                        {item.category}
                      </Text>
                    </div>
                    {!isMobile && index === selectedIndex && (
                      <ChevronRight className="w-4 h-4 text-[var(--text-tertiary)]" />
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-20 text-center">
                <Search className="mx-auto mb-4 h-12 w-12 text-[var(--text-tertiary)]" />
                <Text variant="secondary" as="p" className="text-[var(--text-tertiary)]">Nenhum resultado para "{search}"</Text>
              </div>
            )}
          </div>

          {/* Footer - only with a fine pointer (mouse/trackpad + keyboard) */}
          {showKeyboardHints && (
            <div className="px-4 py-3 bg-[var(--bg-primary)] border-t border-[var(--border-color)] flex items-center justify-between t-label text-[var(--text-tertiary)] ">
              <div className="flex gap-4">
                <span className="flex items-center gap-1"><Command className="w-3 h-3" /> + K para buscar</span>
                <span className="flex items-center gap-1">↑↓ para navegar</span>
                <span className="flex items-center gap-1">↵ para selecionar</span>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );

  return createPortal(content, document.body);
}
