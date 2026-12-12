import {Check, Circle} from 'lucide-react';
import {Surface} from '../../../../components/ui/Surface';
import {Text} from '../../../../components/ui/Text';
import type {Content, Platform} from '../../../../lib/databaseTypes';
import {cn} from '../../../../lib/utils';
import {redeDaRef} from '../../../contas/lib/contas';
import {legendaComHashtags} from '../../../editorial/lib/captions';
import {formatoNoYoutube} from '../../../editorial/lib/publicacoes';
import {normalizePublicacaoStatus} from '../../../editorial/lib/publicacaoSituacao';
import {isCarouselContent} from '../../lib/carouselSlides';
import {CONTENT_STATUS} from '../../lib/contentPipeline';

interface PostProductionProgressCardProps {
  content: Pick<
    Content,
    | 'status'
    | 'edicaoConcluidaEm'
    | 'postedAt'
    | 'publishDate'
    | 'plataformas'
    | 'legendaBase'
    | 'formatoVisual'
    | 'writingMode'
    | 'youtubeDescricao'
  >;
  platforms: Platform[];
}

interface ReadinessItem {
  id: string;
  label: string;
  done: boolean;
}

export function PostProductionProgressCard({
  content,
  platforms,
}: PostProductionProgressCardProps) {
  const isPosted = content.status === CONTENT_STATUS.POSTADO || Boolean(content.postedAt);
  const carousel = isCarouselContent(content);
  const ativas = (content.plataformas ?? []).filter(
    item => item.status !== 'nao_publicada' && item.status !== 'removida',
  );
  const hasAccounts = ativas.length > 0;
  const allCaptionsReady =
    hasAccounts
    && ativas.every(item => {
      const rede = redeDaRef(item.platformId, platforms);
      const longo =
        rede === 'youtube'
        && formatoNoYoutube({formatoVisual: content.formatoVisual ?? null, writingMode: content.writingMode}, item)
          .formato === 'video-longo';
      const texto = (longo ? (content.youtubeDescricao ?? '') : legendaComHashtags(content.legendaBase ?? null, item))
        .trim();
      return texto.length > 0;
    });
  const hasDate = Boolean(content.publishDate) || ativas.some(item => Boolean(item.publishDate));
  const publishedCount = ativas.filter(item => normalizePublicacaoStatus(item.status) === 'publicada').length;

  const items: ReadinessItem[] = isPosted
    ? [
        {id: 'material', label: carousel ? 'Design concluído' : 'Edição concluída', done: true},
        {
          id: 'contas',
          label: hasAccounts ? `${publishedCount} de ${ativas.length} contas no ar` : 'Publicado',
          done: true,
        },
      ]
    : [
        {
          id: 'material',
          label: carousel ? 'Design pronto' : 'Edição concluída',
          done: Boolean(content.edicaoConcluidaEm),
        },
        {
          id: 'contas',
          label: hasAccounts
            ? `${ativas.length} ${ativas.length === 1 ? 'conta escolhida' : 'contas escolhidas'}`
            : 'Escolher contas',
          done: hasAccounts,
        },
        {
          id: 'legendas',
          label: allCaptionsReady ? 'Legendas prontas' : 'Preencher legendas',
          done: allCaptionsReady,
        },
        {
          id: 'data',
          label: hasDate ? 'Data definida' : 'Definir data',
          done: hasDate,
        },
      ];

  const doneCount = items.filter(item => item.done).length;
  const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;
  const complete = doneCount === items.length;

  return (
    <Surface variant="outlined" padding="md" className="stack-sm bg-[var(--bg-elevated)]">
      <div className="flex items-baseline justify-between gap-2">
        <Text variant="bodyStrong" as="h3">
          {isPosted ? 'Publicação concluída' : 'Pronto para publicar'}
        </Text>
        <Text variant="meta" as="span" className="tabular-nums text-[var(--text-tertiary)]">
          {pct}% · {doneCount}/{items.length}
        </Text>
      </div>

      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={isPosted ? 'Publicação concluída' : 'Progresso para publicação'}
        className="h-1.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-hover)]"
      >
        <div
          style={{width: `${pct}%`}}
          className={cn(
            'h-full rounded-[var(--radius-pill)] transition-all duration-200',
            complete || isPosted ? 'bg-[var(--success)]' : 'bg-[var(--brand-accent-strong)]',
          )}
        />
      </div>

      <ul className="stack-xs pt-0.5">
        {items.map(item => (
          <li key={item.id} className="flex items-center gap-2">
            {item.done ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden />
            ) : (
              <Circle className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
            )}
            <Text
              variant="meta"
              as="span"
              className={item.done ? 'text-[var(--text-secondary)]' : 'text-[var(--text-tertiary)]'}
            >
              {item.label}
            </Text>
          </li>
        ))}
      </ul>
    </Surface>
  );
}
