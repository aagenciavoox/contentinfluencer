import {useState} from 'react';
import {format, parseISO} from 'date-fns';
import {ptBR} from 'date-fns/locale';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderKanban,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {AppButton} from '../../../components/ui/AppButton';
import {Badge} from '../../../components/ui/Badge';
import {Surface} from '../../../components/ui/Surface';
import {Text} from '../../../components/ui/Text';
import {OverlayBody} from '../../../components/overlays/OverlayBody';
import {OverlayFooter} from '../../../components/overlays/OverlayFooter';
import {OverlayHeader} from '../../../components/overlays/OverlayHeader';
import type {AgendaItem, BibliotecaItem, Projeto} from '../../../lib/databaseTypes';
import {normalizarProgressoLivro} from '../../library/lib/readingGoal';
import {
  diaChave,
  isPeriodoLeitura,
  nomeDoLivro,
  rotuloPeriodoLeitura,
} from '../../projects/lib/agendaEventos';
import {AgendaTipoIcon} from '../../projects/components/AgendaTipoIcon';
import {describeSpanProgress, isMultiDayAgendaItem} from '../lib/calendarMultiDay';

interface AgendaEventViewDrawerProps {
  item: AgendaItem;
  selectedDateKey?: string;
  projetos: Projeto[];
  bibliotecaItems: BibliotecaItem[];
  onClose: () => void;
  onEdit: (item: AgendaItem) => void;
  onToggleComplete: (item: AgendaItem, completed: boolean) => void;
  onMarkBookAsRead?: (book: BibliotecaItem) => void;
  onDelete: (item: AgendaItem) => void;
  onOpenProjeto?: (projetoId: string) => void;
  onOpenBook?: (bookId: string) => void;
}

export function AgendaEventViewDrawer({
  item,
  selectedDateKey,
  projetos,
  bibliotecaItems,
  onClose,
  onEdit,
  onToggleComplete,
  onMarkBookAsRead,
  onDelete,
  onOpenProjeto,
  onOpenBook,
}: AgendaEventViewDrawerProps) {
  const [suggestMarkBookRead, setSuggestMarkBookRead] = useState(false);

  const projeto = item.projetoId
    ? projetos.find(atual => atual.id === item.projetoId && !atual.deletedAt) ?? null
    : null;
  const periodo = isPeriodoLeitura(item.tipo);
  const multiDay = isMultiDayAgendaItem(item);
  const isCompleted = Boolean(item.completedAt);

  const projetoLivro = projeto && item.projetoLivroId
    ? projeto.livros.find(l => l.id === item.projetoLivroId) ?? null
    : null;
  const bibliotecaBookId = item.bibliotecaItemId || projetoLivro?.bibliotecaItemId || null;
  const livroBiblioteca = bibliotecaBookId
    ? bibliotecaItems.find(b => b.id === bibliotecaBookId && !b.deletedAt) ?? null
    : null;
  const bookTitle = livroBiblioteca?.titulo
    || (projeto ? nomeDoLivro(item, projeto.livros) : null)
    || null;

  const progress = livroBiblioteca
    ? normalizarProgressoLivro({
        status: livroBiblioteca.status,
        paginasLidas: livroBiblioteca.paginasLidas,
        totalPaginas: livroBiblioteca.totalPaginas ?? item.planoLeitura?.totalPaginas ?? null,
        percentualLido: livroBiblioteca.percentualLido,
      })
    : null;

  const startKey = diaChave(item.date);
  const endKey = diaChave(item.dateEnd) || startKey;
  const todayKey = format(new Date(), 'yyyy-MM-dd');
  const referenceKey = selectedDateKey && selectedDateKey >= startKey && selectedDateKey <= endKey
    ? selectedDateKey
    : todayKey >= startKey && todayKey <= endKey
      ? todayKey
      : startKey;
  const spanInfo = multiDay ? describeSpanProgress(referenceKey, startKey, endKey) : null;
  const isInProgressNow = multiDay && !isCompleted && todayKey >= startKey && todayKey <= endKey;

  const formattedDate = (() => {
    if (!startKey) return 'Sem data';
    if (multiDay) {
      if (periodo && bookTitle) {
        return rotuloPeriodoLeitura(bookTitle, startKey, endKey);
      }
      const start = parseISO(startKey);
      const end = parseISO(endKey);
      return `De ${format(start, "d 'de' MMMM", {locale: ptBR})} a ${format(end, "d 'de' MMMM", {locale: ptBR})}`;
    }
    return format(parseISO(startKey), "EEEE, d 'de' MMMM 'de' yyyy", {locale: ptBR});
  })();

  const handleToggleComplete = () => {
    const nextCompleted = !isCompleted;
    onToggleComplete(item, nextCompleted);
    if (nextCompleted && periodo && livroBiblioteca && livroBiblioteca.status !== 'Lido' && onMarkBookAsRead) {
      setSuggestMarkBookRead(true);
    } else {
      setSuggestMarkBookRead(false);
    }
  };

  return (
    <>
      <OverlayHeader
        title={item.title}
        subtitle={projeto ? `${item.tipo} · ${projeto.nome}` : item.tipo}
        onClose={onClose}
      />

      <OverlayBody className="stack-lg py-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isCompleted ? 'success' : isInProgressNow ? 'status' : 'neutral'}>
            {isCompleted ? 'Concluído' : isInProgressNow ? 'Em andamento' : 'Pendente'}
          </Badge>
          <Badge variant="neutral">
            <span className="inline-flex items-center gap-1.5">
              <AgendaTipoIcon tipo={item.tipo} className="h-3.5 w-3.5" />
              {item.tipo}
            </span>
          </Badge>
          {spanInfo ? (
            <Badge variant="neutral">
              {spanInfo.label} · {spanInfo.totalDays} dias
            </Badge>
          ) : null}
        </div>

        {suggestMarkBookRead && livroBiblioteca && livroBiblioteca.status !== 'Lido' && onMarkBookAsRead ? (
          <Surface variant="info" padding="sm" className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <Text variant="bodyStrong">Período concluído!</Text>
              <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                Deseja também marcar &ldquo;{livroBiblioteca.titulo}&rdquo; como Lido na Biblioteca?
              </Text>
            </div>
            <AppButton
              variant="primary"
              size="sm"
              onClick={() => {
                onMarkBookAsRead(livroBiblioteca);
                setSuggestMarkBookRead(false);
              }}
            >
              Marcar livro como lido
            </AppButton>
          </Surface>
        ) : null}

        <Surface variant="info" padding="md" className="stack-sm">
          <div className="flex items-start gap-2.5">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
            <div className="min-w-0">
              <Text variant="label" as="p" className="text-[var(--text-tertiary)]">
                {multiDay ? 'Período' : 'Data'}
              </Text>
              <Text variant="bodyStrong" as="p" className="capitalize">
                {formattedDate}
              </Text>
            </div>
          </div>

          {item.time ? (
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
              <div className="min-w-0">
                <Text variant="label" as="p" className="text-[var(--text-tertiary)]">
                  Horário
                </Text>
                <Text variant="bodyStrong" as="p" className="tabular-nums">
                  {item.time}
                </Text>
              </div>
            </div>
          ) : null}

          {item.completedAt ? (
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-posted)]" aria-hidden />
              <div className="min-w-0">
                <Text variant="label" as="p" className="text-[var(--text-tertiary)]">
                  Concluído em
                </Text>
                <Text variant="secondary" as="p">
                  {format(parseISO(item.completedAt), "d 'de' MMMM 'às' HH:mm", {locale: ptBR})}
                </Text>
              </div>
            </div>
          ) : null}
        </Surface>

        {periodo && (livroBiblioteca || bookTitle) ? (
          <Surface variant="outlined" padding="md" className="stack-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-blue)]" aria-hidden />
                <div className="min-w-0">
                  <Text variant="label" as="p" className="text-[var(--text-tertiary)]">
                    Livro vinculado
                  </Text>
                  <Text variant="itemTitle" as="p" truncate>
                    {livroBiblioteca?.titulo || bookTitle}
                  </Text>
                  {livroBiblioteca?.autorDiretor ? (
                    <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                      {livroBiblioteca.autorDiretor}
                    </Text>
                  ) : null}
                </div>
              </div>
              {livroBiblioteca && onOpenBook ? (
                <AppButton
                  variant="ghost"
                  size="xs"
                  rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                  onClick={() => onOpenBook(livroBiblioteca.id)}
                >
                  Abrir livro
                </AppButton>
              ) : null}
            </div>

            {progress && progress.percentual !== null ? (
              <div className="stack-xs">
                <div className="flex items-center justify-between gap-2">
                  <Text variant="meta" className="text-[var(--text-secondary)]">
                    {progress.modo === 'paginas' && progress.total
                      ? `${progress.atual} de ${progress.total} páginas`
                      : livroBiblioteca?.status || 'Progresso'}
                  </Text>
                  <Text variant="label" className="tabular-nums text-[var(--text-primary)]">
                    {progress.percentual}%
                  </Text>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent-blue)] transition-all"
                    style={{width: `${progress.percentual}%`}}
                  />
                </div>
              </div>
            ) : null}

            {item.planoLeitura?.metaPaginasDia ? (
              <Text variant="meta" className="text-[var(--text-secondary)]">
                Meta do período: {item.planoLeitura.metaPaginasDia} páginas/dia
              </Text>
            ) : null}
          </Surface>
        ) : null}

        {projeto ? (
          <Surface variant="outlined" padding="sm" className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <FolderKanban className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
              <div className="min-w-0">
                <Text variant="label" as="p" className="text-[var(--text-tertiary)]">
                  Projeto
                </Text>
                <Text variant="bodyStrong" as="p" truncate>
                  {projeto.nome}
                </Text>
              </div>
            </div>
            {onOpenProjeto ? (
              <AppButton
                variant="ghost"
                size="xs"
                rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                onClick={() => onOpenProjeto(projeto.id)}
              >
                Abrir projeto
              </AppButton>
            ) : null}
          </Surface>
        ) : null}

        {item.notes?.trim() ? (
          <div className="stack-xs">
            <Text variant="label" className="text-[var(--text-tertiary)]">
              Observações
            </Text>
            <Surface variant="info" padding="md">
              <Text variant="body" as="p" className="whitespace-pre-wrap">
                {item.notes}
              </Text>
            </Surface>
          </div>
        ) : null}
      </OverlayBody>

      <OverlayFooter className="flex-wrap">
        <AppButton
          variant="ghost"
          leftIcon={<Trash2 className="h-4 w-4" />}
          onClick={() => onDelete(item)}
        >
          Excluir
        </AppButton>
        <AppButton
          variant="secondary"
          leftIcon={<Pencil className="h-4 w-4" />}
          onClick={() => onEdit(item)}
        >
          Editar
        </AppButton>
        <AppButton
          variant={isCompleted ? 'secondary' : 'primary'}
          className="flex-1"
          leftIcon={isCompleted ? <RotateCcw className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          onClick={handleToggleComplete}
        >
          {isCompleted ? 'Reabrir' : 'Concluir evento'}
        </AppButton>
      </OverlayFooter>
    </>
  );
}
