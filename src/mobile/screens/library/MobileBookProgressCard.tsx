import { useId, useMemo, useState } from 'react';
import { Calendar, ChevronDown, FolderKanban, Target } from 'lucide-react';
import type { BibliotecaItem, Projeto } from '../../../lib/database';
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
  aplicarAtualizacaoProgresso,
  calcularLidoHoje,
  calcularMetaLeitura,
  dataFimParaDias,
  formatarUnidadeMeta,
  hojeIso,
  normalizarProgressoLivro,
  resolverMetaAtivaDoLivro,
  type ModoProgressoLeitura,
} from '../../../features/library/lib/readingGoal';

interface MobileBookProgressCardProps {
  livro: BibliotecaItem;
  projetos: Projeto[];
  onUpdateProgress: (patch: {
    paginasLidas: number | null;
    totalPaginas: number | null;
    percentualLido: number | null;
  }) => void;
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
  onUpdateProgress,
  onUpdateGoal,
  onOpenProject,
  className,
}: MobileBookProgressCardProps) {
  const inputValorId = useId();
  const inputTotalId = useId();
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

  const [updateSheetOpen, setUpdateSheetOpen] = useState(false);
  const [modoEntrada, setModoEntrada] = useState<ModoProgressoLeitura>(() =>
    livro.totalPaginas && livro.totalPaginas > 0 ? 'paginas' : progresso.modo === 'percentual' ? 'percentual' : 'paginas',
  );
  const [valorInput, setValorInput] = useState<string>('');
  const [totalInput, setTotalInput] = useState<string>('');

  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [modoPrazo, setModoPrazo] = useState<'dias' | 'data'>('dias');
  const [diasMetaInput, setDiasMetaInput] = useState<string>('14');
  const [dataInicioInput, setDataInicioInput] = useState<string>('');
  const [dataFimInput, setDataFimInput] = useState<string>('');

  const abrirSheetProgresso = () => {
    const modoInicial: ModoProgressoLeitura =
      livro.totalPaginas && livro.totalPaginas > 0
        ? 'paginas'
        : progresso.modo === 'percentual'
          ? 'percentual'
          : 'paginas';
    setModoEntrada(modoInicial);
    setValorInput(
      modoInicial === 'percentual'
        ? String(progresso.percentual ?? 0)
        : String(progresso.modo === 'paginas' ? progresso.atual : (livro.paginasLidas ?? 0)),
    );
    setTotalInput(livro.totalPaginas ? String(livro.totalPaginas) : '');
    setGoalSheetOpen(false);
    setUpdateSheetOpen(true);
  };

  const alternarModoEntrada = (novoModo: ModoProgressoLeitura) => {
    setModoEntrada(novoModo);
    const totalAtual = totalInput.trim() ? Number(totalInput) : (livro.totalPaginas ?? null);
    if (novoModo === 'percentual') {
      const paginas = Number(valorInput);
      if (totalAtual && totalAtual > 0 && Number.isFinite(paginas)) {
        setValorInput(String(Math.min(100, Math.max(0, Math.round((paginas / totalAtual) * 100)))));
      } else {
        setValorInput(String(progresso.percentual ?? 0));
      }
    } else {
      const pct = Number(valorInput);
      if (totalAtual && totalAtual > 0 && Number.isFinite(pct)) {
        setValorInput(String(Math.min(totalAtual, Math.max(0, Math.round((pct / 100) * totalAtual)))));
      } else {
        setValorInput(String(livro.paginasLidas ?? 0));
      }
    }
  };

  const aplicarAtalho = (incremento: number) => {
    const atual = Number(valorInput) || 0;
    const totalAtual = totalInput.trim() ? Number(totalInput) : (livro.totalPaginas ?? null);
    const max = modoEntrada === 'percentual' ? 100 : (totalAtual && totalAtual > 0 ? totalAtual : Infinity);
    const proximo = Math.min(max, Math.max(0, atual + incremento));
    setValorInput(String(proximo));
  };

  const salvarProgresso = () => {
    const totalParsed = totalInput.trim() === '' ? (livro.totalPaginas ?? null) : Math.max(1, Math.round(Number(totalInput) || 0));
    const totalSeguro = totalParsed && totalParsed > 0 ? totalParsed : null;
    const valorNum = Number(valorInput);
    const patch = aplicarAtualizacaoProgresso({
      modoEntrada,
      valor: Number.isFinite(valorNum) ? valorNum : 0,
      totalPaginas: totalSeguro,
    });
    onUpdateProgress({
      paginasLidas: patch.paginasLidas,
      totalPaginas: totalSeguro,
      percentualLido: patch.percentualLido,
    });
    setUpdateSheetOpen(false);
  };

  const abrirSheetMeta = () => {
    const inicioAtual = metaAtiva?.dataInicio?.slice(0, 10) ?? livro.metaDataInicio?.slice(0, 10) ?? hoje;
    const fimAtual = metaAtiva?.dataFim?.slice(0, 10) ?? livro.metaDataFim?.slice(0, 10) ?? '';
    setDataInicioInput(inicioAtual);
    setDataFimInput(fimAtual || dataFimParaDias(14, hoje));
    setDiasMetaInput('14');
    setModoPrazo(fimAtual ? 'data' : 'dias');
    setUpdateSheetOpen(false);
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

  const totalEfetivo = totalInput.trim()
    ? Math.max(1, Math.round(Number(totalInput) || 0))
    : (livro.totalPaginas ?? null);

  const deltaPreview = useMemo(() => {
    const valorNum = Number(valorInput);
    if (!Number.isFinite(valorNum)) return null;
    if (modoEntrada === 'paginas') {
      const atualPaginas = progresso.modo === 'paginas' ? progresso.atual : (livro.paginasLidas ?? 0);
      const clamped = totalEfetivo ? Math.min(totalEfetivo, Math.max(0, Math.round(valorNum))) : Math.max(0, Math.round(valorNum));
      const diff = clamped - atualPaginas;
      return `${diff >= 0 ? '+' : ''}${diff} págs`;
    }
    const clampedPct = Math.min(100, Math.max(0, Math.round(valorNum)));
    if (totalEfetivo && totalEfetivo > 0) {
      const paginasEstimadas = Math.round((clampedPct / 100) * totalEfetivo);
      const atualPaginas = progresso.modo === 'paginas' ? progresso.atual : (livro.paginasLidas ?? 0);
      const diff = paginasEstimadas - atualPaginas;
      return `${diff >= 0 ? '+' : ''}${diff} págs`;
    }
    const atualPct = progresso.percentual ?? 0;
    const diff = clampedPct - atualPct;
    return `${diff >= 0 ? '+' : ''}${diff}%`;
  }, [valorInput, modoEntrada, totalEfetivo, progresso, livro.paginasLidas]);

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
          <AppButton variant="primary" size="sm" onClick={abrirSheetProgresso} className="min-h-11 shrink-0">
            Atualizar
          </AppButton>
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

      {/* BottomSheet: Atualizar leitura */}
      <BottomSheet
        open={updateSheetOpen}
        onClose={() => setUpdateSheetOpen(false)}
        ariaLabel="Atualizar leitura"
        desktopMaxW="max-w-md"
        zIndex="z-[120]"
      >
        <OverlayHeader
          title="Atualizar leitura"
          subtitle={livro.titulo}
          onClose={() => setUpdateSheetOpen(false)}
          className="px-4 py-3"
        />
        <OverlayBody className="stack-md p-4 pb-safe">
          {/* Segmento Páginas / Porcentagem */}
          <div className="flex gap-1 rounded-[var(--radius-input)] bg-[var(--surface-subtle)] p-1" role="tablist" aria-label="Modo de atualização">
            <button
              type="button"
              role="tab"
              aria-selected={modoEntrada === 'paginas'}
              onClick={() => alternarModoEntrada('paginas')}
              className={cn(
                'min-h-11 flex-1 rounded-[var(--radius-sm)] t-button transition-colors',
                'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                modoEntrada === 'paginas'
                  ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]',
              )}
            >
              Páginas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modoEntrada === 'percentual'}
              onClick={() => alternarModoEntrada('percentual')}
              className={cn(
                'min-h-11 flex-1 rounded-[var(--radius-sm)] t-button transition-colors',
                'focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                modoEntrada === 'percentual'
                  ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]',
              )}
            >
              Porcentagem
            </button>
          </div>

          <div className="stack-xs">
            <label htmlFor={inputValorId} className="t-meta text-[var(--text-secondary)]">
              {modoEntrada === 'percentual' ? 'Progresso atual' : 'Página atual'}
            </label>
            <div className="flex items-center gap-2 rounded-[var(--radius-input)] border border-[var(--border-input)] bg-[var(--surface-subtle)] px-3.5 py-2.5 focus-within:border-[var(--brand-accent)]">
              <input
                id={inputValorId}
                type="number"
                inputMode="numeric"
                min={0}
                max={modoEntrada === 'percentual' ? 100 : (totalEfetivo ?? undefined)}
                value={valorInput}
                onChange={e => setValorInput(e.target.value)}
                className="w-full min-w-0 border-0 bg-transparent text-[length:var(--font-size-section-title-mobile)] leading-none tabular-nums text-[var(--text-primary)] outline-none"
                style={{ fontWeight: 600 }}
                placeholder={modoEntrada === 'percentual' ? '0' : '0'}
              />
              <span className="shrink-0 whitespace-nowrap t-secondary text-[var(--text-secondary)]">
                {modoEntrada === 'percentual'
                  ? '%'
                  : totalEfetivo
                    ? `de ${totalEfetivo} páginas`
                    : 'páginas'}
              </span>
            </div>
          </div>

          {/* Atalhos rápidos */}
          <div className="flex gap-2">
            {(modoEntrada === 'percentual' ? [5, 10, 25] : [10, 25, 50]).map(inc => (
              <AppButton
                key={inc}
                variant="secondary"
                size="sm"
                onClick={() => aplicarAtalho(inc)}
                className="min-h-11 flex-1 justify-center"
              >
                +{inc}{modoEntrada === 'percentual' ? '%' : ' págs'}
              </AppButton>
            ))}
          </div>

          {/* Delta nesta atualização */}
          {deltaPreview !== null ? (
            <div className="flex items-center justify-between gap-2">
              <Text variant="meta" className="text-[var(--text-secondary)]">
                Progresso nesta atualização
              </Text>
              <Text variant="bodyStrong" className="tabular-nums text-[var(--brand-accent)]">
                {deltaPreview}
              </Text>
            </div>
          ) : null}

          {/* Editar total de páginas recolhível */}
          <details className="group border-t border-[var(--border-color)] pt-1">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 t-body-strong text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]">
              <span>Editar total de páginas</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="pt-2">
              <label htmlFor={inputTotalId} className="sr-only">
                Total de páginas
              </label>
              <input
                id={inputTotalId}
                type="number"
                inputMode="numeric"
                min={1}
                value={totalInput}
                onChange={e => setTotalInput(e.target.value)}
                className="input min-h-11 w-full tabular-nums"
                placeholder="Ex.: 320"
              />
            </div>
          </details>

          <AppButton
            variant="primary"
            fullWidth
            onClick={salvarProgresso}
            className="min-h-12 justify-center"
          >
            Salvar progresso
          </AppButton>
        </OverlayBody>
      </BottomSheet>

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
