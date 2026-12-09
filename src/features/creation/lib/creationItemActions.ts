import type { Content } from '../../../lib/databaseTypes';
import type { MoreMenuItem } from '../../../components/ui/MoreMenu';
import {
  creationTabForContent,
  getCreationKanbanTabs,
  isIdeaContent,
  type CreationKanbanTab,
} from '../lib/creationItemPresentation';

export interface CreationItemActionHandlers {
  reviewStageEnabled?: boolean;
  onPromote: (content: Content) => void;
  onArchive: (content: Content) => void;
  onRestore: (content: Content) => void;
  onPermanentDelete: (content: Content) => void;
  onDelete: (content: Content) => void;
  onMoveToTab?: (content: Content, tab: CreationKanbanTab) => void;
}

export function buildCreationItemMenuItems(
  content: Content,
  handlers: CreationItemActionHandlers,
  options?: { includeMoveActions?: boolean },
): MoreMenuItem[] {
  const deleted = Boolean(content.deletedAt);
  const archived = Boolean(content.archivedAt);
  const currentTab = creationTabForContent(content, handlers.reviewStageEnabled);
  const includeMove = Boolean(options?.includeMoveActions && handlers.onMoveToTab);

  if (deleted) {
    return [
      {
        id: 'restore',
        label: 'Restaurar',
        onClick: () => handlers.onRestore(content),
      },
      {
        id: 'delete',
        label: 'Excluir definitivamente',
        tone: 'danger',
        onClick: () => handlers.onPermanentDelete(content),
      },
    ];
  }

  const deleteItem: MoreMenuItem = {
    id: 'trash',
    label: isIdeaContent(content) ? 'Excluir ideia' : 'Excluir roteiro',
    tone: 'danger',
    onClick: () => handlers.onDelete(content),
  };

  if (archived) {
    return [
      { id: 'restore', label: 'Restaurar', onClick: () => handlers.onRestore(content) },
      deleteItem,
    ];
  }

  const items: MoreMenuItem[] = [];

  if (currentTab === 'Ideias') {
    items.push({
      id: 'promote',
      label: 'Transformar em roteiro',
      onClick: () => handlers.onPromote(content),
    });
  }

  if (includeMove && handlers.onMoveToTab) {
    getCreationKanbanTabs(handlers.reviewStageEnabled).filter(tab => tab !== currentTab).forEach(tab => {
      items.push({
        id: `move-${tab}`,
        label: `Mover para ${tab}`,
        onClick: () => handlers.onMoveToTab?.(content, tab),
      });
    });
  }

  items.push({
    id: 'archive',
    label: 'Arquivar',
    onClick: () => handlers.onArchive(content),
  });

  items.push(deleteItem);
  return items;
}
