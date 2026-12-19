import type {CSSProperties} from 'react';
import {BookOpen, GripVertical, Pin, Tag} from 'lucide-react';
import {Badge} from '../../../components/ui/Badge';
import {cn, tintedTextColor} from '../../../lib/utils';
import type {Content, RedeSocial} from '../../../lib/databaseTypes';
import type {RedeDoFiltro} from '../../contas/lib/contas';
import {PlatformIcons} from '../../../components/ui/PlatformIcons';
import {EtapaBadge} from './EtapaBadge';
import {postItKind, postItTitle, type PlanejamentoPostIt, type PostItKind} from '../lib/postIt';

export type PostItMark = {
  kind: 'serie' | 'funil' | 'pilar';
  nome: string;
  cor: string;
};

export const POST_IT_MIME = 'application/x-planejamento-postit';

export const KIND_LABEL: Record<PostItKind, string> = {
  vazio: 'Pauta',
  ideia: 'Ideia',
  roteiro: 'Roteiro',
  producao: 'Produção',
  edicao: 'Edição',
  postado: 'Publicado',
};

const TAGS_COMPACTAS = 2;

export function PostItNote({
  postIt,
  content,
  onOpen,
  onToggleSelect,
  selected = false,
  highlighted = false,
  dragIds,
  compact = false,
  seriesColor = null,
  marks = [],
  assuntos = [],
  obras = [],
  /** @deprecated Prefira `assuntos`. Mantido para chamadas antigas. */
  temas = [],
  redes = [],
  dimmed = false,
  draggable = true,
  selo = null,
  onToggleFixado,
  className,
}: {
  postIt: PlanejamentoPostIt;
  content: Content | null;
  onOpen: () => void;
  onToggleSelect?: () => void;
  selected?: boolean;
  highlighted?: boolean;
  dragIds?: readonly string[];
  compact?: boolean;
  seriesColor?: string | null;
  marks?: PostItMark[];
  assuntos?: readonly string[];
  obras?: readonly string[];
  temas?: readonly string[];
  redes?: readonly RedeDoFiltro[];
  dimmed?: boolean;
  draggable?: boolean;
  /** Selo opcional (ex.: "Só no plano"). */
  selo?: string | null;
  onToggleFixado?: () => void;
  className?: string;
}) {
  const kind = postItKind(postIt, content);
  const accent = seriesColor?.trim() || null;
  const reserva = kind === 'vazio';
  const quadro = marks.find(mark => mark.kind === 'serie')?.nome ?? null;
  const assuntosVisiveis = kind === 'vazio' ? [] : (assuntos.length > 0 ? assuntos : temas);
  const obrasVisiveis = kind === 'vazio' ? [] : obras;

  return (
    <div
      role="button"
      tabIndex={0}
      data-planejamento-post-it={postIt.id}
      draggable={draggable}
      aria-pressed={onToggleSelect ? selected : undefined}
      onPointerDown={event => {
        if (event.button !== 0) return;
        if (!(event.ctrlKey || event.metaKey) || !onToggleSelect) return;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onMouseDown={event => {
        if (event.button !== 0) return;
        if (!(event.ctrlKey || event.metaKey) || !onToggleSelect) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onMouseUp={event => {
        if (event.button !== 0) return;
        if (!(event.ctrlKey || event.metaKey) || !onToggleSelect) return;
        event.preventDefault();
        event.stopPropagation();
        onToggleSelect();
      }}
      onDragStart={event => {
        if (!draggable) return;
        if ((event.ctrlKey || event.metaKey) && onToggleSelect) {
          event.preventDefault();
          return;
        }
        const ids = dragIds && dragIds.length > 0 ? [...dragIds] : [postIt.id];
        if (!ids.includes(postIt.id)) ids.unshift(postIt.id);
        const payload = ids.join('\n');
        event.dataTransfer.setData(POST_IT_MIME, payload);
        event.dataTransfer.setData('text/plain', payload);
        event.dataTransfer.effectAllowed = 'move';
        event.stopPropagation();
      }}
      onClick={event => {
        event.stopPropagation();
        if ((event.ctrlKey || event.metaKey) && onToggleSelect) return;
        onOpen();
      }}
      onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onOpen();
      }}
      style={{
        ...(accent ? ({'--card-accent': accent} as CSSProperties) : {}),
        ...(selected
          ? reserva
            ? ({'--card-edge': 'var(--text-primary)'} as CSSProperties)
            : {boxShadow: 'inset 0 0 0 2px var(--text-primary)'}
          : {}),
      }}
      className={cn(
        // @container: na coluna estreita da semana o cartão esconde a alça e o título fica com a largura toda.
        '@container flex w-full items-start gap-1.5 px-2 py-2 text-left',
        reserva ? cn('post-it-card pb-3.5', accent && 'post-it-card--pilar') : cn('planner-card', accent && 'planner-card--pilar'),
        draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        highlighted &&
          (reserva
            ? 'post-it-card--active'
            : 'ring-2 ring-[var(--brand-accent)] ring-offset-1 ring-offset-[var(--bg-elevated)]'),
        dimmed && 'opacity-40',
        className,
      )}
    >
      {draggable ? (
        <GripVertical className="mt-0.5 hidden h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)] @[10rem]:block" aria-hidden />
      ) : null}
      <span className="min-w-0 flex-1 stack-xs">
        <span className="flex items-start justify-between gap-1">
          <span
            className={cn(
              'block min-w-0 flex-1 whitespace-normal break-words leading-snug text-[var(--text-primary)]',
              compact ? 't-label' : 't-body-strong',
            )}
          >
            {postItTitle(postIt, content)}
          </span>
          {onToggleFixado ? (
            <button
              type="button"
              aria-label={postIt.fixado ? 'Desafixar post-it do planejamento' : 'Fixar post-it no planejamento'}
              aria-pressed={Boolean(postIt.fixado)}
              title={postIt.fixado ? 'Fixado no planejamento (clique para desafixar)' : 'Fixar no planejamento'}
              onClick={event => {
                event.stopPropagation();
                onToggleFixado();
              }}
              className={cn(
                'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                postIt.fixado
                  ? 'text-[var(--brand-accent-text)] bg-[var(--brand-accent-soft)]'
                  : 'text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
              )}
            >
              <Pin className="h-3 w-3" aria-hidden />
            </button>
          ) : null}
        </span>
        {quadro ? (
          <span
            className={cn(
              'block min-w-0 truncate text-[var(--text-secondary)]',
              compact ? 'text-2xs' : 't-meta',
            )}
            title={quadro}
          >
            {quadro}
          </span>
        ) : null}
        <PostItAssuntosObras assuntos={assuntosVisiveis} obras={obrasVisiveis} compact={compact} />
        {/* Redes no rodapé, junto da etapa: na linha do título elas tomavam o espaço dele. */}
        <span className="flex flex-wrap items-center justify-between gap-1">
          {reserva ? (
            <span className="post-it-label">{selo ?? 'Reserva editorial'}</span>
          ) : (
            <>
              {selo ? <Badge variant="tag" className="px-1.5 py-0">{selo}</Badge> : null}
              <EtapaBadge etapa={kind} compact={compact} />
            </>
          )}
          {redes.length > 0 ? <PlatformIcons redes={redes} className="shrink-0" /> : null}
        </span>
      </span>
    </div>
  );
}

export function PostItAssuntosObras({
  assuntos,
  obras,
  compact = false,
}: {
  assuntos: readonly string[];
  obras?: readonly string[];
  compact?: boolean;
}) {
  const tags = [
    ...assuntos.map(nome => ({nome, kind: 'assunto' as const})),
    ...(obras ?? []).map(nome => ({nome, kind: 'obra' as const})),
  ];
  if (tags.length === 0) return null;
  const visiveis = compact ? tags.slice(0, TAGS_COMPACTAS) : tags;
  const resto = tags.length - visiveis.length;
  return (
    <span className="flex flex-wrap gap-1" title={compact && resto > 0 ? tags.map(tag => tag.nome).join(', ') : undefined}>
      {visiveis.map(tag => (
        <Badge
          key={`${tag.kind}:${tag.nome}`}
          variant="tag"
          className={cn('max-w-full gap-0.5 text-2xs', compact && 'px-1.5 py-0')}
        >
          {tag.kind === 'obra'
            ? <BookOpen className="h-2.5 w-2.5 shrink-0" aria-hidden />
            : <Tag className="h-2.5 w-2.5 shrink-0" aria-hidden />}
          <span className="truncate">{tag.nome}</span>
        </Badge>
      ))}
      {resto > 0 ? (
        <Badge variant="neutral" className="px-1.5 py-0 text-2xs">+{resto}</Badge>
      ) : null}
    </span>
  );
}

/** @deprecated Use PostItAssuntosObras. */
export function PostItTemas({temas, compact = false}: {temas: readonly string[]; compact?: boolean}) {
  return <PostItAssuntosObras assuntos={temas} compact={compact} />;
}

export function PostItIdentity({marks, className}: {marks: PostItMark[]; className?: string}) {
  if (marks.length === 0) return null;
  return (
    <span className={cn('mb-1 flex flex-wrap items-center gap-1.5', className)}>
      {marks.map(mark => (
        <span
          key={mark.kind}
          className="inline-flex max-w-full items-center gap-1 text-2xs text-[var(--text-secondary)]"
          title={mark.nome}
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{backgroundColor: mark.cor ? tintedTextColor(mark.cor) : 'var(--text-tertiary)'}}
            aria-hidden
          />
          <span className="truncate">{mark.nome}</span>
        </span>
      ))}
    </span>
  );
}
