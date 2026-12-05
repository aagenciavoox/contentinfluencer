import { MoreMenu, type MoreMenuItem } from '../../../components/ui/MoreMenu';

interface CreationOverflowMenuProps {
  exportLabel: string;
  exportEnabled: boolean;
  exportMode: boolean;
  onToggleExport: () => void;
  cancelLabel?: string;
  extraItems?: MoreMenuItem[];
  navigationItems?: MoreMenuItem[];
  className?: string;
}

/** Ações de página, incluindo navegação para Arquivados e Lixeira no desktop. */
export function CreationOverflowMenu({
  exportLabel,
  exportEnabled,
  exportMode,
  onToggleExport,
  cancelLabel = 'Cancelar exportação',
  extraItems = [],
  navigationItems = [],
  className,
}: CreationOverflowMenuProps) {
  const selectionItems = exportEnabled || exportMode
    ? [
        { id: 'export', label: exportMode ? cancelLabel : exportLabel, onClick: onToggleExport },
        ...(exportMode ? [] : extraItems),
      ]
    : [];

  return (
    <MoreMenu
      label="Mais opções da página"
      className={className}
      size="md"
      items={[...navigationItems, ...selectionItems]}
    />
  );
}
