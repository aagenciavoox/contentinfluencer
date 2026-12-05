import {CalendarCheck, Circle, Clapperboard, FileText, Scissors, Send} from 'lucide-react';
import {Text} from '../../../../../components/ui/Text';
import type {Content} from '../../../../../lib/database';
import {CONTENT_STATUS, getDisplayStatus, statusRank} from '../../../lib/contentPipeline';
import {cn} from '../../../../../lib/utils';

interface HistorySectionProps {
  content: Content;
  compact?: boolean;
}

function formatDateTime(value: string | null) {
  if (!value) return null;
  return new Date(value).toLocaleString('pt-BR');
}

function historyRank(status: string) {
  const rank = statusRank(status);
  return rank === -1 ? statusRank(CONTENT_STATUS.ROTEIRO) : rank;
}

export function HistorySection({content, compact = false}: HistorySectionProps) {
  const rank = historyRank(content.status);
  const reachedProduction = rank >= statusRank(CONTENT_STATUS.PRODUCAO);
  const reachedPublication = rank >= statusRank(CONTENT_STATUS.POSTADO);
  const displayStatus = getDisplayStatus(content);
  const isScheduled = displayStatus === 'Programado';

  const milestones = [
    {
      id: 'created',
      label: 'Criado',
      date: formatDateTime(content.createdAt),
      reached: true,
      icon: <Circle className="h-3.5 w-3.5" />,
    },
    {
      id: 'script',
      label: 'Roteiro',
      date: formatDateTime(content.createdAt),
      reached: rank >= statusRank(CONTENT_STATUS.ROTEIRO),
      icon: <FileText className="h-3.5 w-3.5" />,
    },
    {
      id: 'production',
      label: 'Produção',
      date: reachedProduction ? formatDateTime(content.updatedAt) : null,
      reached: reachedProduction,
      icon: <Clapperboard className="h-3.5 w-3.5" />,
    },
    {
      id: 'recorded',
      label: 'Gravado',
      date: formatDateTime(content.recordedAt ?? null),
      reached: Boolean(content.recordedAt),
      icon: <Clapperboard className="h-3.5 w-3.5" />,
    },
    {
      id: 'edited',
      label: content.edicaoDispensada ? 'Edição dispensada' : 'Edição concluída',
      date: formatDateTime(content.edicaoConcluidaEm ?? null),
      reached: Boolean(content.edicaoConcluidaEm) || reachedPublication,
      icon: <Scissors className="h-3.5 w-3.5" />,
    },
    {
      id: 'scheduled',
      label: 'Programado',
      date: isScheduled ? formatDateTime(content.publishDate) : null,
      reached: isScheduled,
      icon: <CalendarCheck className="h-3.5 w-3.5" />,
    },
    {
      id: 'posted',
      label: 'Publicado',
      date: formatDateTime(content.postedAt ?? null),
      reached: reachedPublication,
      icon: <Send className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <section
      className={cn(
        'rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-elevated)]',
        compact ? 'p-4' : 'p-6',
      )}
    >
      <Text variant="sectionTitle" className="mb-4">
        Histórico
      </Text>
      <ol className="stack-md">
        {milestones.map(milestone => (
          <li
            key={milestone.id}
            className={cn(
              'flex items-start gap-3 t-body',
              milestone.reached ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]',
            )}
          >
            <span
              className={cn(
                'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                milestone.reached
                  ? 'border-[var(--accent-blue)]/30 bg-[var(--accent-blue)]/10 text-[var(--accent-blue)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-hover)]',
              )}
            >
              {milestone.icon}
            </span>
            <div className="min-w-0 flex-1">
              <Text variant="bodyStrong" as="p" className="text-inherit">{milestone.label}</Text>
              {milestone.date ? (
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">{milestone.date}</Text>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
