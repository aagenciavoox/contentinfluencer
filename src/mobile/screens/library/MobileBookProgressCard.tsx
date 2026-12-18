import { MobileReadingProgress } from './MobileReadingProgress';
import { useId, useMemo, useState } from 'react';
import { Calendar, ChevronDown, FolderKanban, Target } from 'lucide-react';
import type { BibliotecaItem, BookProgress, Projeto } from '../../../lib/database';
import { BottomSheet } from '../../../components/overlays/BottomSheet';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { PropertyDatePicker } from '../../../components/ui/PropertyDatePicker';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { dia } from '../../../lib/dates';
import { cn } from '../../../lib/utils';
import {
  calcularLidoHoje,
  calcularMetaLeitura,
  dataFimParaDias,
  formatarUnidadeMeta,
  hojeIso,
  normalizarProgressoLivro,
  resolverMetaAtivaDoLivro,
} from '../../../features/library/lib/readingGoal';

interface MobileBookProgressCardProps {
  livro: BibliotecaItem;
  projetos: Projeto[];
  onProgressSaved: (patch: BookProgress) => void;
  onUpdateGoal: (goal: {
    metaDataInicio: string | null;
    metaDataFim: string | null;
    metaProgressoInicial: number | null;
  }) => void;
  onOpenProject?: (projetoId: string) => void;
  className?: string;
}

function badgeDoEstado(estado: NonNullable<ReturnType<typeof calcularMetaLeitura>>['estado']) {
  if (estado === 'concluido') return { label: 'Concluído', variant: 'success' as const };
  if (estado === 'agendado') return { label: 'Agendado', variant: 'neutral' as const };
  if (estado === 'adiantado') return { label: 'Adiantado', variant: 'success' as const };
  if (estado === 'no_prazo') return { label: 'No ritmo', variant: 'neutral' as const };
  if (estado === 'ritmo_ajustado') return { label: 'Ritmo ajustado', variant: 'warning' as const };
  if (estado === 'vencido') return { label: 'Prazo vencido', variant: 'warning' as const };
  return null;
}

export function MobileBookProgressCard({
  livro,
  projetos,
  onProgressSaved,
  onUpdateGoal,
  onOpenProject,
  className,
}: MobileBookProgressCardProps) {
  const inputDiasId = useId();

  const progresso = useMemo(
    () =>
      normalizarProgressoLivro({
        status: livro.status,
        paginasLidas: livro.paginasLidas,
        totalPaginas: livro.totalPaginas,
        percentualLido: livro.percentualLido,
      }),
    [livro.status, livro.paginasLidas, livro.totalPaginas, livro.percentualLido],
  );

  const metaAtiva = useMemo(
    () => resolverMetaAtivaDoLivro(livro, projetos),
    [livro, projetos],
  );

  const hoje = hojeIso();
  const lidoHoje = useMemo(
    () => calcularLidoHoje(livro.progressoEventos, progresso.unidadeMeta, hoje),
    [livro.progressoEventos, progresso.unidadeMeta, hoje],
  );

  const metaCalculada = useMemo(
    () =>
      metaAtiva
        ? calcularMetaLeitura({
            progresso,
            dataInicioMeta: metaAtiva.dataInicio,
            dataFimMeta: metaAtiva.dataFim,
            progressoInicial: metaAtiva.progressoInicial,
            lidoHoje,
            hoje,
          })
        : null,
    [metaAtiva, progresso, lidoHoje, hoje],
  );

  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [modoPrazo, setModoPrazo] = useState<'dias' | 'data'>('dias');
  const [diasMetaInput, setDiasMetaInput] = useState<string>('14');
  const [dataInicioInput, setDataInicioInput] = useState<string>('');
  const [dataFimInput, setDataFimInput] = useState<string>('');

  const abrirSheetMeta = () => {
    const inicioAtual = metaAtiva?.dataInicio?.slice(0, 10) ?? livro.metaDataInicio?.slice(0, 10) ?? hoje;
    const fimAtual = metaAtiva?.dataFim?.slice(0, 10) ?? livro.metaDataFim?.slice(0, 10) ?? '';
    setDataInicioInput(inicioAtual);
    setDataFimInput(fimAtual || dataFimParaDias(14, hoje));
    setDiasMetaInput('14');
    setModoPrazo(fimAtual ? 'data' : 'dias');
    setGoalSheetOpen(true);
  };

  const salvarMetaPessoal = () => {
    const dataInicio = modoPrazo === 'dias' ? hoje : (dataInicioInput || hoje);
    const dataFim =
      modoPrazo === 'dias'
        ? dataFimParaDias(Math.max(1, Number(diasMetaInput) || 1), hoje)
        : dataFimInput;
    if (!dataFim) return;
    const progressoAtual = progresso.modo === 'indefinido' ? 0 : progresso.atual;
    onUpdateGoal({
      metaDataInicio: dataInicio,
      metaDataFim: dataFim < dataInicio ? dataInicio : dataFim,
      metaProgressoInicial: metaAtiva?.progressoInicial ?? progressoAtual,
    });
    setGoalSheetOpen(false);
  };

  const removerMetaPessoal = () => {
    onUpdateGoal({
      metaDataInicio: null,
      metaDataFim: null,
      metaProgressoInicial: null,
    });
    setGoalSheetOpen(false);
  };

  const badge = metaCalculada ? badgeDoEstado(metaCalculada.estado) : null;

  const subtituloProgresso =
    progresso.modo === 'paginas'
      ? `${progresso.atual} de ${progresso.total} páginas`
      : progresso.modo === 'percentual'
        ? `${progresso.percentual}% lido`
        : progresso.atual > 0
          ? `Página ${progresso.atual}`
          : 'Sem progresso ainda';

  const unidadeCurta = metaCalculada?.unidade === 'percentual' ? '%' : 'págs';
  const dailyPct =
    metaCalculada && metaCalculada.novaMetaPorDia > 0
      ? Math.min(100, Math.round((metaCalculada.lidoHoje / metaCalculada.novaMetaPorDia) * 100))
      : 0;

  return (
    <>
      <Surface variant="outlined" padding="md" className={cn('stack-sm bg-[var(--bg-secondary)]', className)}>
        <div className="flex items-center justify-between gap-2">
          <Text variant="bodyStrong" as="h3">Progresso de leitura</Text>
          {badge ? <Badge variant={badge.variant}>{badge.label}</Badge> : null}
        </div>

        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            {progresso.percentual !== null ? (
              <Text variant="display" as="div" className="leading-none tabular-nums">
                {progresso.percentual}%
              </Text>
            ) : null}
            <Text variant="meta" as="p" className={cn('tabular-nums text-[var(--text-secondary)]', progresso.percentual !== null && 'mt-1')}>
              {subtituloProgresso}
            </Text>
          </div>
          <MobileReadingProgress livro={livro} onSaved={onProgressSaved} />
        </div>

        {progresso.percentual !== null ? (
          <div className="h-[7px] w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
            <div
              className="h-full rounded-full bg-[var(--brand-accent)] transition-all duration-300"
              style={{ width: `${progresso.percentual}%` }}
              aria-label={`Progresso de leitura: ${progresso.percentual}%`}
            />
          </div>
        ) : null}

        {metaAtiva && metaCalculada ? (
          <div className="stack-sm border-t border-[var(--border-color)] pt-3">
            {metaCalculada.estado === 'concluido' ? (
              <Text variant="secondary" className="text-[var(--text-secondary)]">
                Leitura concluída! Meta encerrada com 100%.
              </Text>
            ) : metaCalculada.estado === 'agendado' ? (
              <div className="stack-xs">
                <Text variant="secondary" className="tabular-nums text-[var(--text-primary)]">
                  Começa em {dia(metaCalculada.dataInicio)} (em {metaCalculada.diasParaIniciar}{' '}
                  {metaCalculada.diasParaIniciar === 1 ? 'dia' : 'dias'}) · até {dia(metaCalculada.dataFim)}
                </Text>
                <Text variant="meta" className="tabular-nums text-[var(--text-secondary)]">
                  Meta planejada: <strong>{formatarUnidadeMeta(metaCalculada.novaMetaPorDia, metaCalculada.unidade)}/dia</strong>
                </Text>
                <div className="flex items-center justify-end">
                  <AppButton variant="ghost" size="xs" onClick={abrirSheetMeta}>
                    Editar meta
                  </AppButton>
                </div>
              </div>
            ) : metaCalculada.estado === 'vencido' ? (
              <div className="flex items-center justify-between gap-2">
                <Text variant="secondary" className="tabular-nums text-[var(--text-primary)]">
                  Venceu há {metaCalculada.diasAtraso} {metaCalculada.diasAtraso === 1 ? 'dia' : 'dias'} · faltam{' '}
                  <strong>{formatarUnidadeMeta(metaCalculada.faltam, metaCalculada.unidade)}</strong>
                </Text>
                <AppButton variant="ghost" size="xs" onClick={abrirSheetMeta} className="shrink-0">
                  Reagendar
                </AppButton>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-input)] bg-[color-mix(in_srgb,var(--brand-accent)_12%,transparent)] text-[var(--brand-accent)]">
                    <Target className="h-4 w-4" aria-hidden />
                  </div>
                  <div className="min-w-0 flex-1">
                    <Text variant="meta" as="div" className="text-[var(--text-secondary)]">
                      Meta de hoje
                    </Text>
                    <div className="flex items-baseline gap-1 tabular-nums">
                      <Text variant="sectionTitle" as="span" className="leading-tight tabular-nums">
                        {metaCalculada.lidoHoje}
                      </Text>
                      <Text variant="meta" as="span" className="text-[var(--text-secondary)]">
                        / {metaCalculada.novaMetaPorDia} {unidadeCurta}
                      </Text>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Text variant="meta" as="div" className="text-[var(--text-secondary)]">
                      {metaCalculada.faltaHoje === 0 ? 'Meta batida' : 'Faltam hoje'}
                    </Text>
                    <Text variant="bodyStrong" as="div" className="tabular-nums text-[var(--text-primary)]">
                      {metaCalculada.faltaHoje === 0
                        ? `${metaCalculada.lidoHoje} ${unidadeCurta}`
                        : `${metaCalculada.faltaHoje} ${unidadeCurta}`}
                    </Text>
                  </div>
                </div>

                <div className="h-[7px] w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
                  <div
                    className="h-full rounded-full bg-[var(--brand-accent)] transition-all duration-300"
                    style={{ width: `${dailyPct}%` }}
                    aria-label={`Meta de hoje: ${dailyPct}%`}
                  />
                </div>

                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]">
                    <span className="flex min-w-0 items-center gap-1.5 t-body-strong">
                      {metaAtiva.origem === 'projeto' ? (
                        <FolderKanban className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" aria-hidden />
                      ) : null}
                      <span className="truncate">
                        {metaAtiva.origem === 'projeto'
                          ? `Projeto: ${metaAtiva.projetoNome} · até ${dia(metaCalculada.dataFim)}`
                          : `Meta · até ${dia(metaCalculada.dataFim)}`}
                      </span>
                    </span>
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <div className="stack-xs pt-1 text-[var(--text-secondary)]">
                    <Text variant="meta" as="p" className="tabular-nums">
                      Faltam {formatarUnidadeMeta(metaCalculada.faltam, metaCalculada.unidade)} em{' '}
                      {metaCalculada.diasRestantes} {metaCalculada.diasRestantes === 1 ? 'dia' : 'dias'}.
                    </Text>
                    {metaCalculada.metaOriginalPorDia > 0 && metaCalculada.deltaMetaPorDia !== 0 ? (
                      <Text variant="meta" as="p" className="tabular-nums">
                        Meta anterior: {formatarUnidadeMeta(metaCalculada.metaOriginalPorDia, metaCalculada.unidade)}/dia
                      </Text>
                    ) : null}
                    {metaCalculada.previsaoTermino ? (
                      <Text variant="meta" as="p" className="tabular-nums">
                        No ritmo registrado: termina em {dia(metaCalculada.previsaoTermino)}
                      </Text>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {metaAtiva.origem === 'projeto' && metaAtiva.projetoId && onOpenProject ? (
                        <AppButton
                          variant="ghost"
                          size="xs"
                          onClick={() => onOpenProject(metaAtiva.projetoId!)}
                        >
                          Abrir projeto
                        </AppButton>
                      ) : null}
                      <AppButton variant="ghost" size="xs" onClick={abrirSheetMeta}>
                        Editar meta
                      </AppButton>
                    </div>
                  </div>
                </details>
              </>
            )}
          </div>
        ) : !progresso.concluido ? (
          <div className="border-t border-[var(--border-color)] pt-2">
            <AppButton
              variant="ghost"
              size="sm"
              leftIcon={<Calendar className="h-4 w-4" aria-hidden />}
              onClick={abrirSheetMeta}
              className="px-0"
            >
              Definir prazo e meta diária
            </AppButton>
          </div>
        ) : null}
      </Surface>

      {/* BottomSheet: Editar/Definir meta de leitura */}
      <BottomSheet
        open={goalSheetOpen}
        onClose={() => setGoalSheetOpen(false)}
        ariaLabel="Meta de leitura"
        desktopMaxW="max-w-md"
        zIndex="z-[120]"
      >
        <OverlayHeader
          title="Meta de leitura"
          subtitle={livro.titulo}
          onClose={() => setGoalSheetOpen(false)}
          className="px-4 py-3"
        />
        <OverlayBody className="stack-md p-4 pb-safe">
          <div className="flex gap-1 rounded-[var(--radius-input)] bg-[var(--surface-subtle)] p-1" role="tablist" aria-label="Modo de prazo">
            <button
              type="button"
              role="tab"
              aria-selected={modoPrazo === 'dias'}
              onClick={() => setModoPrazo('dias')}
              className={cn(
                'min-h-11 flex-1 rounded-[var(--radius-sm)] t-button transition-colors',
                modoPrazo === 'dias'
                  ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]',
              )}
            >
              Ler em X dias
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modoPrazo === 'data'}
              onClick={() => setModoPrazo('data')}
              className={cn(
                'min-h-11 flex-1 rounded-[var(--radius-sm)] t-button transition-colors',
                modoPrazo === 'data'
                  ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]',
              )}
            >
              Escolher data final
            </button>
          </div>

          {modoPrazo === 'dias' ? (
            <div className="stack-xs">
              <label htmlFor={inputDiasId} className="t-label text-[var(--text-secondary)] block">
                Quero terminar em quantos dias?
              </label>
              <input
                id={inputDiasId}
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                value={diasMetaInput}
                onChange={e => setDiasMetaInput(e.target.value)}
                className="input min-h-11 w-full tabular-nums"
                placeholder="Ex.: 14"
              />
              {Number(diasMetaInput) >= 1 ? (
                <Text variant="meta" className="text-[var(--text-secondary)]">
                  Prazo calculado: {dia(dataFimParaDias(Number(diasMetaInput), hoje))}
                </Text>
              ) : null}
            </div>
          ) : (
            <div className="stack-sm">
              <div className="stack-xs">
                <Text variant="label" as="span" className="text-[var(--text-secondary)]">Início da leitura</Text>
                <PropertyDatePicker
                  ariaLabel="Início da leitura"
                  value={dataInicioInput || null}
                  onChange={value => {
                    const nextInicio = value ?? '';
                    setDataInicioInput(nextInicio);
                    if (nextInicio && dataFimInput && dataFimInput < nextInicio) {
                      setDataFimInput(nextInicio);
                    }
                  }}
                  placeholder="Selecionar início"
                  variant="field"
                />
              </div>
              <div className="stack-xs">
                <Text variant="label" as="span" className="text-[var(--text-secondary)]">Data final da leitura</Text>
                <PropertyDatePicker
                  ariaLabel="Data final da leitura"
                  value={dataFimInput || null}
                  onChange={value => setDataFimInput(value ?? '')}
                  placeholder="Selecionar prazo"
                  variant="field"
                />
              </div>
            </div>
          )}

          <AppButton variant="primary" fullWidth onClick={salvarMetaPessoal} className="min-h-12 justify-center">
            Salvar meta
          </AppButton>

          {(metaAtiva?.dataFim || livro.metaDataFim) ? (
            <AppButton variant="ghost" fullWidth onClick={removerMetaPessoal} className="min-h-11 justify-center text-[var(--danger)]">
              Remover prazo
            </AppButton>
          ) : null}
        </OverlayBody>
      </BottomSheet>
    </>
  );
}
