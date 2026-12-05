import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Columns3, LayoutGrid, List } from 'lucide-react';
import { createPortal } from 'react-dom';
import { AppButton } from '../../../components/ui/AppButton';
import { FilterChips } from '../../../components/ui/FilterChips';
import { Text } from '../../../components/ui/Text';
import { FLOATING_MENU_HIDDEN_STYLE, FLOATING_MENU_Z_INDEX, useAnchoredPosition } from '../../../components/ui/anchoredPosition';
import type { CreationSort, CreationViewMode } from '../../contents/lib/creationContent';
import { CREATION_SORT_OPTIONS, CREATION_VIEW_MODE_LABELS, CREATION_VIEW_MODE_VALUES } from '../lib/creationFilterOptions';

const VIEW_ICONS = { grid: LayoutGrid, list: List, kanban: Columns3 };
const VIEW_OPTIONS = CREATION_VIEW_MODE_VALUES.map(id => ({ id, label: CREATION_VIEW_MODE_LABELS[id] }));
const SORT_OPTIONS = CREATION_SORT_OPTIONS.map(({ value, label }) => ({ id: value, label }));

interface CreationDisplayMenuProps {
  viewMode: CreationViewMode;
  onViewModeChange: (value: CreationViewMode) => void;
  sort: CreationSort;
  onSortChange: (value: CreationSort) => void;
}

export function CreationDisplayMenu({ viewMode, onViewModeChange, sort, onSortChange }: CreationDisplayMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const position = useAnchoredPosition(open, triggerRef, panelRef, { align: 'end', matchWidth: false });
  const hasPosition = Boolean(position);
  const ViewIcon = VIEW_ICONS[viewMode];

  const closeWithFocus = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (open && hasPosition) panelRef.current?.focus({ preventScroll: true });
  }, [open, hasPosition]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (triggerRef.current?.contains(target) || panelRef.current?.contains(target))) return;
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeWithFocus();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, closeWithFocus]);

  return (
    <>
      <AppButton
        ref={triggerRef}
        variant="secondary"
        size="sm"
        leftIcon={<ViewIcon className="h-4 w-4" />}
        rightIcon={<ChevronDown className="h-3.5 w-3.5" />}
        aria-label={`Visualização: ${CREATION_VIEW_MODE_LABELS[viewMode]}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(previous => !previous)}
      >
        {CREATION_VIEW_MODE_LABELS[viewMode]}
      </AppButton>

      {open ? createPortal(
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label="Visualização e ordenação"
          tabIndex={-1}
          style={position?.style ?? FLOATING_MENU_HIDDEN_STYLE}
          className={`fixed ${FLOATING_MENU_Z_INDEX} stack-md w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 shadow-[var(--shadow-dropdown)] focus:outline-none`}
        >
          <div className="stack-sm">
            <Text variant="label" as="p">Visualização</Text>
            <FilterChips
              ariaLabel="Visualização"
              size="sm"
              options={VIEW_OPTIONS}
              value={viewMode}
              onChange={value => {
                onViewModeChange(value);
                closeWithFocus();
              }}
            />
          </div>
          <div className="stack-sm">
            <Text variant="label" as="p">Ordenar por</Text>
            <FilterChips
              ariaLabel="Ordenar por"
              size="sm"
              options={SORT_OPTIONS}
              value={sort}
              onChange={value => {
                onSortChange(value);
                closeWithFocus();
              }}
            />
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
