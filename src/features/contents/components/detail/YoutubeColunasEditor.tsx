import { useId, useMemo, useRef, useState } from 'react';
import { FileText, GripVertical, Plus } from 'lucide-react';
import { RichTextEditor } from '../../../../components/editors/RichTextEditor';
import { ConfirmModal } from '../../../../components/feedback/modals/ConfirmModal';
import { AppButton } from '../../../../components/ui/AppButton';
import { MoreMenu } from '../../../../components/ui/MoreMenu';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { useAppContext } from '../../../../context/AppContext';
import { useAuth } from '../../../../context/AuthContext';
import { cn } from '../../../../lib/utils';
import {
  anexarBlocos,
  atualizarBloco,
  blocoTemConteudo,
  moverBloco,
  removerBloco,
  reordenarBloco,
  type YoutubeBloco,
} from '../../lib/youtubeBlocos';
import { countSpokenWords, YOUTUBE_SECTION_MODEL } from '../../lib/youtubeScript';
import { roteiroTypographyStyle } from '../../lib/roteiroTypography';
import { useRoteiroTypography } from '../../lib/useRoteiroTypography';
import './YoutubeColunasEditor.css';

interface YoutubeColunasEditorProps {
  blocos: readonly YoutubeBloco[];
  onChange: (blocos: YoutubeBloco[]) => void;
  documentTitle: string;
  authorName: string;
  saveState?: 'idle' | 'saving' | 'saved' | 'error';
}

/** Visão em colunas do YouTube longo no computador. */
export function YoutubeColunasEditor({
  blocos,
  onChange,
  documentTitle,
  authorName,
  saveState,
}: YoutubeColunasEditorProps) {
  const { state } = useAppContext();
  const { user } = useAuth();
  const { typography } = useRoteiroTypography(user?.id);
  const [apagarId, setApagarId] = useState<string | null>(null);
  const [modeloAberto, setModeloAberto] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const listaId = useId();

  const modelos = state.templates.filter(
    template => template.ativo && (template.type ?? 'roteiro') === 'roteiro' && template.estrutura.length > 0,
  );
  const palavras = useMemo(
    () => blocos.reduce((total, bloco) => total + countSpokenWords(bloco.roteiro), 0),
    [blocos],
  );
  const typographyStyle = roteiroTypographyStyle(typography);
  const apagar = blocos.find(bloco => bloco.id === apagarId) ?? null;

  const aplicar = (secoes: { nome: string; texto?: string | null }[]) => {
    setModeloAberto(false);
    onChange(anexarBlocos(blocos, secoes));
  };

  const finalizarDrag = () => {
    setDraggingId(null);
    setDragOverId(null);
  };

  const soltarSobre = (destinoId: string) => {
    if (draggingId && draggingId !== destinoId) {
      onChange(reordenarBloco(blocos, draggingId, destinoId));
    }
    finalizarDrag();
  };

  return (
    <section className="youtube-colunas stack-md" aria-labelledby={listaId}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <Text id={listaId} variant="sectionTitle" as="h2">
            Blocos
          </Text>
          <Text variant="meta" as="span" className="text-[var(--text-tertiary)] tabular-nums">
            {blocos.length}
          </Text>
        </div>

        <Text variant="meta" as="p" className="tabular-nums text-[var(--text-secondary)]">
          {palavras} {palavras === 1 ? 'palavra' : 'palavras'}
        </Text>
      </div>

      {blocos.length > 0 ? (
        <Surface variant="outlined" padding="none">
          <div
            className="youtube-colunas-grid youtube-colunas-header sticky top-0 z-20 rounded-t-[var(--radius-card)] border-b border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-2"
            aria-hidden
          >
            <Text variant="label" as="span">Bloco</Text>
            <Text variant="label" as="span">Narração</Text>
            <Text variant="label" as="span">Referências e notas</Text>
          </div>
          <ol className="divide-y divide-[var(--border-subtle)]">
            {blocos.map((bloco, index) => (
              <li key={bloco.id}>
                <BlocoLinha
                  bloco={bloco}
                  index={index}
                  total={blocos.length}
                  documentTitle={documentTitle}
                  authorName={authorName}
                  saveState={saveState}
                  typographyStyle={typographyStyle}
                  canDrop={draggingId !== null && draggingId !== bloco.id}
                  isDragging={draggingId === bloco.id}
                  isDragOver={dragOverId === bloco.id && draggingId !== bloco.id}
                  onDragStart={() => setDraggingId(bloco.id)}
                  onDragOver={() => setDragOverId(bloco.id)}
                  onDragLeave={() => setDragOverId(atual => (atual === bloco.id ? null : atual))}
                  onDrop={() => soltarSobre(bloco.id)}
                  onDragEnd={finalizarDrag}
                  onChange={patch => onChange(atualizarBloco(blocos, bloco.id, patch))}
                  onMove={delta => onChange(moverBloco(blocos, bloco.id, delta))}
                  onDelete={() => {
                    if (blocoTemConteudo(bloco)) setApagarId(bloco.id);
                    else onChange(removerBloco(blocos, bloco.id));
                  }}
                />
              </li>
            ))}
          </ol>
        </Surface>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <AppButton
          type="button"
          variant="secondary"
          size="sm"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => onChange(anexarBlocos(blocos, [{ nome: '' }]))}
        >
          Adicionar bloco
        </AppButton>

        <div className="relative">
          <AppButton
            type="button"
            variant="secondary"
            size="sm"
            aria-expanded={modeloAberto}
            aria-haspopup="menu"
            leftIcon={<FileText className="h-4 w-4" />}
            onClick={() => setModeloAberto(aberto => !aberto)}
          >
            Usar modelo
          </AppButton>
          {modeloAberto ? (
            <div
              role="menu"
              aria-label="Modelos de estrutura"
              className="absolute left-0 z-30 mt-1 w-[min(18rem,calc(100vw-2rem))] rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-dropdown)]"
            >
              <Text variant="meta" as="p" className="px-2.5 pb-1 pt-1.5 text-[var(--text-tertiary)]">
                Entra no fim
              </Text>
              <ModeloOpcao
                titulo="Vídeo do YouTube"
                detalhe={YOUTUBE_SECTION_MODEL.join(' · ')}
                onSelect={() => aplicar(YOUTUBE_SECTION_MODEL.map(nome => ({ nome })))}
              />
              {modelos.map(modelo => (
                <ModeloOpcao
                  key={modelo.id}
                  titulo={modelo.nome}
                  detalhe={modelo.estrutura.map(bloco => bloco.label).join(' · ')}
                  onSelect={() =>
                    aplicar(
                      modelo.estrutura.map(bloco => ({
                        nome: bloco.label,
                        texto: bloco.conteudo || bloco.placeholder || '',
                      })),
                    )
                  }
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmModal
        open={apagar !== null}
        message={
          apagar?.nome.trim()
            ? `Excluir o bloco “${apagar.nome.trim()}”? O roteiro e as referências dele saem.`
            : 'Excluir este bloco? O roteiro e as referências dele saem.'
        }
        confirmLabel="Excluir bloco"
        cancelLabel="Manter"
        onConfirm={() => {
          if (apagarId) onChange(removerBloco(blocos, apagarId));
          setApagarId(null);
        }}
        onCancel={() => setApagarId(null)}
      />
    </section>
  );
}

function BlocoLinha({
  bloco,
  index,
  total,
  documentTitle,
  authorName,
  saveState,
  typographyStyle,
  canDrop,
  isDragging,
  isDragOver,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onChange,
  onMove,
  onDelete,
}: {
  bloco: YoutubeBloco;
  index: number;
  total: number;
  documentTitle: string;
  authorName: string;
  saveState?: 'idle' | 'saving' | 'saved' | 'error';
  typographyStyle: ReturnType<typeof roteiroTypographyStyle>;
  canDrop: boolean;
  isDragging: boolean;
  isDragOver: boolean;
  onDragStart: () => void;
  onDragOver: () => void;
  onDragLeave: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
  onChange: (patch: Partial<Pick<YoutubeBloco, 'nome' | 'roteiro' | 'referencias'>>) => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}) {
  const nomeId = useId();
  const referenciasId = useId();
  const roteiroWrapRef = useRef<HTMLDivElement | null>(null);
  const rotulo = bloco.nome.trim() || `Bloco ${index + 1}`;

  const focarRoteiro = () => {
    roteiroWrapRef.current?.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]')?.focus();
  };

  return (
    <article
      onDragOver={event => {
        if (!canDrop) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        onDragOver();
      }}
      onDragLeave={event => {
        if (!canDrop) return;
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        onDragLeave();
      }}
      onDrop={event => {
        if (!canDrop) return;
        event.preventDefault();
        onDrop();
      }}
      className={cn(
        'youtube-colunas-grid items-start px-4 py-4 transition-colors',
        isDragging && 'opacity-50',
        isDragOver && 'bg-[var(--bg-hover)] outline outline-1 -outline-offset-1 outline-[var(--brand-accent-strong)]',
      )}
      aria-label={rotulo}
    >
      <div className="min-w-0 stack-xs">
        <label htmlFor={nomeId} className="youtube-colunas-field-label">
          <Text variant="label" as="span">Bloco</Text>
        </label>
        <div className="flex min-w-0 items-start gap-1">
          <span
            draggable
            aria-hidden
            title="Arraste para reordenar"
            onDragStart={event => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', bloco.id);
              const linha = event.currentTarget.closest('article');
              if (linha) event.dataTransfer.setDragImage(linha, 16, 16);
              onDragStart();
            }}
            onDragEnd={onDragEnd}
            className="inline-flex h-8 w-5 shrink-0 cursor-grab items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </span>
          <textarea
            id={nomeId}
            value={bloco.nome}
            onChange={event => onChange({ nome: event.target.value.replace(/\r?\n/g, ' ') })}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              focarRoteiro();
            }}
            placeholder="Nome do bloco"
            rows={2}
            className="input min-w-0 flex-1 resize-none field-sizing-content"
          />
          <MoreMenu
            label={`Opções de ${rotulo}`}
            size="sm"
            className="shrink-0"
            items={[
              { label: 'Mover para cima', onClick: () => onMove(-1), disabled: index === 0 },
              { label: 'Mover para baixo', onClick: () => onMove(1), disabled: index === total - 1 },
              { label: 'Excluir bloco', tone: 'danger', onClick: onDelete },
            ]}
          />
        </div>
      </div>

      <div ref={roteiroWrapRef} className="min-w-0 stack-xs">
        <Text variant="label" as="p" className="youtube-colunas-field-label">Narração</Text>
        <div className="roteiro-typography" style={typographyStyle}>
          <RichTextEditor
            documentId={bloco.id}
            variant="embedded"
            formatBar="writing"
            meter="none"
            content={bloco.roteiro}
            onChange={roteiro => onChange({ roteiro })}
            placeholder="Tópicos ou o que vai ser falado…"
            authorName={authorName}
            documentTitle={`${documentTitle} · ${rotulo}`}
            editorLabel={`Narração — ${rotulo}`}
            saveState={saveState}
          />
        </div>
      </div>

      <div className="youtube-colunas-notes min-w-0 stack-xs">
        <label htmlFor={referenciasId} className="youtube-colunas-field-label">
          <Text variant="label" as="span">Referências e notas</Text>
        </label>
        <textarea
          id={referenciasId}
          value={bloco.referencias}
          onChange={event => onChange({ referencias: event.target.value })}
          placeholder="Links de imagem, som, música, b-roll…"
          rows={3}
          className="input w-full resize-y field-sizing-content"
        />
      </div>
    </article>
  );
}

function ModeloOpcao({ titulo, detalhe, onSelect }: { titulo: string; detalhe: string; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className="flex w-full flex-col items-start gap-0.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline-none"
    >
      <Text as="span" variant="body">
        {titulo}
      </Text>
      <Text as="span" variant="meta" className="line-clamp-2 text-[var(--text-tertiary)]">
        {detalhe}
      </Text>
    </button>
  );
}
