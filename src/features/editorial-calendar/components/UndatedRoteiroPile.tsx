import {GripVertical, X} from 'lucide-react';
import {AppButton} from '../../../components/ui/AppButton';
import {Badge} from '../../../components/ui/Badge';
import {Surface} from '../../../components/ui/Surface';
import {Text} from '../../../components/ui/Text';
import type {Content} from '../../../lib/databaseTypes';
import {statusNaTela} from '../../contents/lib/esteiraDisplay';

/** Status do banco, ou "✓ Editado" com a cor própria quando a edição já foi concluída. */
function SeloDoRoteiro({content}: {content: Content}) {
  const selo = statusNaTela(content, [], content.status);
  return <Badge variant="status" status={selo.status}>{selo.rotulo}</Badge>;
}

export const UNDATED_ROTEIRO_MIME = 'application/x-calendario-roteiro';
/** Aberta ou fechada fica guardada neste navegador. Começa fechada. */
export const UNDATED_PILE_STORAGE_KEY = 'content-os:calendar-undated-pile';

export function UndatedRoteiroPile({
  contents,
  onPlace,
  onClose,
  placeLabel = 'Colocar no dia',
}: {
  contents: Content[];
  onPlace?: (content: Content) => void;
  onClose?: () => void;
  placeLabel?: string;
}) {
  return (
    <Surface variant="outlined" padding="sm" className="stack-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Text variant="sectionTitle">Roteiros sem data</Text>
          <Text variant="meta" className="mt-1 block text-[var(--text-secondary)]">
            Arraste para um dia para marcar a publicação.
          </Text>
        </div>
        {onClose ? (
          <AppButton
            variant="ghost"
            size="xs"
            iconOnly
            aria-label="Fechar roteiros sem data"
            leftIcon={<X className="h-4 w-4" />}
            onClick={onClose}
          />
        ) : null}
      </div>
      {contents.length === 0 ? (
        <Text variant="meta" className="rounded-[var(--radius-input)] bg-[var(--surface-subtle)] px-3 py-3 text-[var(--text-secondary)]">
          Nenhum roteiro esperando data.
        </Text>
      ) : (
        <ul className="stack-sm">
          {contents.map(content => (
            <li key={content.id}>
              <div
                draggable
                onDragStart={event => {
                  event.dataTransfer.setData(UNDATED_ROTEIRO_MIME, content.id);
                  event.dataTransfer.setData('text/plain', content.id);
                  event.dataTransfer.effectAllowed = 'move';
                }}
                className="flex items-start gap-2 rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-2"
              >
                <GripVertical className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                <div className="min-w-0 flex-1 stack-sm">
                  <Text variant="itemTitle" as="p" className="truncate text-[var(--text-primary)]">
                    {content.title || 'Sem título'}
                  </Text>
                  <SeloDoRoteiro content={content} />
                  {onPlace ? (
                    <AppButton variant="ghost" size="xs" onClick={() => onPlace(content)}>
                      {placeLabel}
                    </AppButton>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Surface>
  );
}
