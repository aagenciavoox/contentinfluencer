import { Text } from '../../../../components/ui/Text';
import {Check, Plus, X} from 'lucide-react';
import {useState} from 'react';
import {TagSelect} from '../../../../components/ui/TagSelect';
import {cn} from '../../../../lib/utils';
import type {RecordingBlock} from '../../../../lib/databaseTypes';

interface RecordingSelectionBarProps {
  selectedCount: number;
  blockName: string;
  blockTags: string[];
  availableTags: string[];
  existingBlocks: RecordingBlock[];
  showBlockForm: boolean;
  canCreate: boolean;
  onBlockNameChange: (value: string) => void;
  onBlockTagsChange: (tags: string[]) => void;
  onShowForm: () => void;
  onHideForm: () => void;
  onCreate: () => void;
  onAddToBlock: (blockId: string) => void;
  onClearSelection: () => void;
}

export function RecordingSelectionBar({
  selectedCount,
  blockName,
  blockTags,
  availableTags,
  existingBlocks,
  showBlockForm,
  canCreate,
  onBlockNameChange,
  onBlockTagsChange,
  onShowForm,
  onHideForm,
  onCreate,
  onAddToBlock,
  onClearSelection,
}: RecordingSelectionBarProps) {
  const [blockMode, setBlockMode] = useState<'novo' | 'existente'>('novo');
  const [targetBlockId, setTargetBlockId] = useState('');

  const handleHide = () => {
    setBlockMode('novo');
    setTargetBlockId('');
    onHideForm();
  };

  if (selectedCount === 0 && !showBlockForm) return null;

  if (selectedCount === 0) {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 px-4 md:px-8">
        <div className="pointer-events-auto mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-3 shadow-[var(--shadow-dropdown)]">
          <Text variant="secondary" as="p" className="text-[var(--text-secondary)]">
            Selecione roteiros para criar o bloco.
          </Text>
          <button
            type="button"
            onClick={handleHide}
            className="rounded-[var(--radius-input)] border border-[var(--border-color)] px-4 py-2.5 t-secondary text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 px-4 md:px-8">
      <div className="pointer-events-auto mx-auto max-w-3xl">
        {showBlockForm ? (
          <div className="stack-md rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 shadow-[var(--shadow-dropdown)]">

            <div className="flex items-center justify-between gap-3">
              <Text variant="itemTitle" as="p" className="text-[var(--text-primary)]">
                {selectedCount} {selectedCount === 1 ? 'roteiro selecionado' : 'roteiros selecionados'}
              </Text>
              <button
                type="button"
                onClick={handleHide}
                className="rounded-full p-2 text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)]"
                aria-label="Fechar formulário"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {existingBlocks.length > 0 && (
              <div className="flex rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-hover)] p-0.5 w-fit">
                {(['novo', 'existente'] as const).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setBlockMode(mode)}
                    className={cn(
                      'rounded-[var(--radius-input)] px-4 py-1.5 t-label transition-all',
                      blockMode === mode
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {mode === 'novo' ? 'Novo bloco' : 'Bloco existente'}
                  </button>
                ))}
              </div>
            )}

            {blockMode === 'novo' ? (
              <div className="stack-md">
                <input
                  autoFocus
                  value={blockName}
                  onChange={event => onBlockNameChange(event.target.value)}
                  onKeyDown={event => event.key === 'Enter' && canCreate && onCreate()}
                  placeholder="Nome do bloco"
                  className="w-full rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-3 t-body-strong text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                />

                <TagSelect
                  label="Marcadores de gravação"
                  hint="Opcional — look, cenário ou props."
                  values={blockTags}
                  onChange={onBlockTagsChange}
                  options={availableTags.map(tag => ({value: tag, label: tag}))}
                  creatable
                  placeholder="Ex.: roupa preta, estante"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onCreate}
                    disabled={!canCreate}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-[var(--radius-input)] bg-[var(--text-primary)] px-6 py-3 t-body-strong text-[var(--bg-primary)] disabled:opacity-30 sm:flex-none"
                  >
                    <Plus className="h-4 w-4" />
                    Criar bloco
                  </button>
                  <button
                    type="button"
                    onClick={handleHide}
                    className="rounded-[var(--radius-input)] border border-[var(--border-color)] px-4 py-3 t-secondary text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div className="stack-md">
                <div className="space-y-1.5">
                  <Text variant="label" as="p" className="text-[var(--text-secondary)]">Escolher bloco existente</Text>
                  <div className="grid gap-2 max-h-48 overflow-y-auto">
                    {existingBlocks.map(block => (
                      <button
                        key={block.id}
                        type="button"
                        onClick={() => setTargetBlockId(block.id)}
                        className={cn(
                          'flex items-center justify-between rounded-[var(--radius-input)] border px-4 py-3 text-left t-body transition-colors',
                          targetBlockId === block.id
                            ? 'border-[var(--text-primary)] bg-[var(--text-primary)]/5 text-[var(--text-primary)]'
                            : 'border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                        )}
                      >
                        <span className="truncate">{block.name}</span>
                        <Text variant="meta" as="span" className="ml-2 shrink-0 text-[var(--text-tertiary)]">
                          {block.contents.length} {block.contents.length === 1 ? 'roteiro' : 'roteiros'}
                        </Text>
                        {targetBlockId === block.id && <Check className="ml-2 h-4 w-4 shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => { onAddToBlock(targetBlockId); setTargetBlockId(''); }}
                    disabled={!targetBlockId}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-[var(--radius-input)] bg-[var(--text-primary)] px-6 py-3 t-body-strong text-[var(--bg-primary)] disabled:opacity-30 sm:flex-none"
                  >
                    <Check className="h-4 w-4" />
                    Adicionar ao bloco
                  </button>
                  <button
                    type="button"
                    onClick={handleHide}
                    className="rounded-[var(--radius-input)] border border-[var(--border-color)] px-4 py-3 t-secondary text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-3 shadow-[var(--shadow-dropdown)]">
            <Text variant="itemTitle" as="p" className="text-[var(--text-primary)]">
              {selectedCount} {selectedCount === 1 ? 'roteiro selecionado' : 'roteiros selecionados'}
            </Text>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onClearSelection}
                className="rounded-[var(--radius-input)] border border-[var(--border-color)] px-4 py-2.5 t-secondary text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Limpar seleção
              </button>
              <button
                type="button"
                onClick={onShowForm}
                className="inline-flex items-center gap-2 rounded-[var(--radius-input)] bg-[var(--text-primary)] px-6 py-2.5 t-body-strong text-[var(--bg-primary)]"
              >
                <Plus className="h-4 w-4" />
                {existingBlocks.length > 0 ? 'Criar / adicionar ao bloco' : 'Criar bloco'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
