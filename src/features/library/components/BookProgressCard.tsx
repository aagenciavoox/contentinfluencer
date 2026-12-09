import { useId, useMemo, useState } from 'react';
import { Calendar, Check, FolderKanban, Target } from 'lucide-react';
import type { BibliotecaItem, Projeto } from '../../../lib/databaseTypes';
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
} from '../lib/readingGoal';

interface BookProgressCardProps {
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

export function BookProgressCard({
  livro,
  projetos,
  onUpdateProgress,
  onUpdateGoal,
  onOpenProject,
  className,
}: BookProgressCardProps) {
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

  const [editandoProgresso, setEditandoProgresso] = useState(false);
  const [modoEntrada, setModoEntrada] = useState<ModoProgressoLeitura>(() =>
    livro.totalPaginas && livro.totalPaginas > 0 ? 'paginas' : progresso.modo === 'percentual' ? 'percentual' : 'paginas',
  );
  const [valorInput, setValorInput] = useState<string>('');
  const [totalInput, setTotalInput] = useState<string>('');

  const [editandoMeta, setEditandoMeta] = useState(false);
  const [modoPrazo, setModoPrazo] = useState<'dias' | 'data'>('dias');
  const [diasMetaInput, setDiasMetaInput] = useState<string>('14');
  const [dataInicioInput, setDataInicioInput] = useState<string>('');
  const [dataFimInput, setDataFimInput] = useState<string>('');

  const abrirEditorProgresso = () => {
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
    setEditandoMeta(false);
    setEditandoProgresso(true);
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
    setEditandoProgresso(false);
  };

  const abrirEditorMeta = () => {
    const inicioAtual = metaAtiva?.dataInicio?.slice(0, 10) ?? livro.metaDataInicio?.slice(0, 10) ?? hoje;
    const fimAtual = metaAtiva?.dataFim?.slice(0, 10) ?? livro.metaDataFim?.slice(0, 10) ?? '';
    setDataInicioInput(inicioAtual);
    setDataFimInput(fimAtual || dataFimParaDias(14, hoje));
    setDiasMetaInput('14');
    setModoPrazo(fimAtual ? 'data' : 'dias');
    setEditandoProgresso(false);
    setEditandoMeta(true);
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
    setEditandoMeta(false);
  };

  const removerMetaPessoal = () => {
    onUpdateGoal({
      metaDataInicio: null,
      metaDataFim: null,
      metaProgressoInicial: null,
    });
    setEditandoMeta(false);
  };

  const badge = metaCalculada ? badgeDoEstado(metaCalculada.estado) : null;
  const resumoPrincipal =
    progresso.modo === 'paginas'
      ? `${progresso.atual} de ${progresso.total} págs · ${progresso.percentual}%`
      : progresso.modo === 'percentual'
        ? `${progresso.percentual}% lido`
        : progresso.atual > 0
          ? `Página ${progresso.atual}`
          : 'Sem progresso ainda';

  return (
    <Surface variant="outlined" padding="md" className={cn('stack-md', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 stack-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Text variant="bodyStrong" as="h3">Progresso de leitura</Text>
            {badge ? <Badge variant={badge.variant}>{badge.label}</Badge> : null}
          </div>
          <Text variant="secondary" className="tabular-nums text-[var(--text-primary)]">
            {resumoPrincipal}
          </Text>
        </div>
        {!editandoProgresso && (
          <AppButton variant="secondary" size="sm" onClick={abrirEditorProgresso}>
            Atualizar
          </AppButton>
        )}
      </div>

      {/* Barra de progresso padronizada */}
      {progresso.percentual !== null && (
        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
          <div
            className="h-full rounded-full bg-[var(--brand-accent)] transition-all duration-300"
            style={{ width: `${progresso.percentual}%` }}
            aria-label={`Progresso de leitura: ${progresso.percentual}%`}
          />
        </div>
      )}

      {/* Editor rápido de progresso (Páginas ou %) */}
      {editandoProgresso && (
        <div className="stack-md border-t border-[var(--border-color)] pt-4">
          <div className="flex items-center gap-2">
            <AppButton
              variant={modoEntrada === 'paginas' ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => alternarModoEntrada('paginas')}
              aria-pressed={modoEntrada === 'paginas'}
            >
              Páginas
            </AppButton>
            <AppButton
              variant={modoEntrada === 'percentual' ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => alternarModoEntrada('percentual')}
              aria-pressed={modoEntrada === 'percentual'}
            >
              Porcentagem (%)
            </AppButton>
          </div>

          <div className="grid-form">
            <div>
              <label htmlFor={inputValorId} className="t-label text-[var(--text-tertiary)] block mb-1.5">
                {modoEntrada === 'percentual' ? 'Percentual lido (%)' : 'Página atual'}
              </label>
              <input
                id={inputValorId}
                type="number"
                min={0}
                max={modoEntrada === 'percentual' ? 100 : undefined}
                value={valorInput}
                onChange={e => setValorInput(e.target.value)}
                className="input"
                placeholder={modoEntrada === 'percentual' ? 'Ex.: 45' : 'Ex.: 120'}
              />
            </div>
            {modoEntrada === 'paginas' && (
              <div>
                <label htmlFor={inputTotalId} className="t-label text-[var(--text-tertiary)] block mb-1.5">
                  Total de páginas
                </label>
                <input
                  id={inputTotalId}
                  type="number"
                  min={1}
                  value={totalInput}
                  onChange={e => setTotalInput(e.target.value)}
                  className="input"
                  placeholder="Ex.: 320"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(modoEntrada === 'percentual' ? [5, 10, 20] : [10, 25, 50]).map(inc => (
              <AppButton
                key={inc}
                variant="ghost"
                size="xs"
                onClick={() => aplicarAtalho(inc)}
              >
                +{inc}{modoEntrada === 'percentual' ? '%' : ' págs'}
              </AppButton>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2">
            <AppButton variant="secondary" size="sm" onClick={() => setEditandoProgresso(false)}>
              Cancelar
            </AppButton>
            <AppButton variant="primary" size="sm" onClick={salvarProgresso} leftIcon={<Check className="h-4 w-4" />}>
              Salvar
            </AppButton>
          </div>
        </div>
      )}

      {/* Bloco de Meta Dinâmica */}
      {metaAtiva && metaCalculada && !editandoMeta && (
        <div className="stack-sm border-t border-[var(--border-color)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {metaAtiva.origem === 'projeto' ? (
                <FolderKanban className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden />
              ) : (
                <Target className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden />
              )}
              {metaAtiva.origem === 'projeto' && metaAtiva.projetoId && onOpenProject ? (
                <button
                  type="button"
                  onClick={() => onOpenProject(metaAtiva.projetoId!)}
                  className="t-label text-[var(--text-primary)] underline-offset-2 hover:underline truncate"
                >
                  Projeto: {metaAtiva.projetoNome}
                </button>
              ) : (
                <Text variant="label" className="text-[var(--text-secondary)]">
                  Meta até {dia(metaCalculada.dataFim)}
                </Text>
              )}
            </div>
            <AppButton variant="ghost" size="xs" onClick={abrirEditorMeta}>
              {metaCalculada.estado === 'vencido' ? 'Reagendar' : 'Editar meta'}
            </AppButton>
          </div>

          {metaCalculada.estado === 'concluido' ? (
            <Text variant="secondary" className="text-[var(--text-secondary)]">
              Leitura concluída! Meta encerrada com 100%.
            </Text>
          ) : metaCalculada.estado === 'agendado' ? (
            <div className="stack-xs">
              <Text variant="secondary" className="text-[var(--text-primary)] tabular-nums">
                Começa em {dia(metaCalculada.dataInicio)} (em {metaCalculada.diasParaIniciar}{' '}
                {metaCalculada.diasParaIniciar === 1 ? 'dia' : 'dias'}) · até {dia(metaCalculada.dataFim)}
              </Text>
              <Text variant="meta" className="tabular-nums">
                Meta planejada: <strong>{formatarUnidadeMeta(metaCalculada.novaMetaPorDia, metaCalculada.unidade)}/dia</strong> ({metaCalculada.diasTotais} {metaCalculada.diasTotais === 1 ? 'dia' : 'dias'})
              </Text>
            </div>
          ) : metaCalculada.estado === 'vencido' ? (
            <div className="stack-xs">
              <Text variant="secondary" className="text-[var(--text-primary)] tabular-nums">
                Prazo venceu há {metaCalculada.diasAtraso} {metaCalculada.diasAtraso === 1 ? 'dia' : 'dias'} · faltam{' '}
                <strong>{formatarUnidadeMeta(metaCalculada.faltam, metaCalculada.unidade)}</strong>
              </Text>
            </div>
          ) : (
            <div className="stack-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Text variant="secondary" className="text-[var(--text-primary)] tabular-nums">
                  Nova meta:{' '}
                  <strong>{formatarUnidadeMeta(metaCalculada.novaMetaPorDia, metaCalculada.unidade)}/dia</strong>
                </Text>
                {metaCalculada.metaOriginalPorDia > 0 && metaCalculada.deltaMetaPorDia !== 0 && (
                  <Text variant="meta" className="tabular-nums">
                    antes {formatarUnidadeMeta(metaCalculada.metaOriginalPorDia, metaCalculada.unidade)}/dia
                  </Text>
                )}
              </div>

              <Text variant="meta" className="tabular-nums">
                Faltam {formatarUnidadeMeta(metaCalculada.faltam, metaCalculada.unidade)} em{' '}
                {metaCalculada.diasRestantes} {metaCalculada.diasRestantes === 1 ? 'dia' : 'dias'} (prazo{' '}
                {dia(metaCalculada.dataFim)})
              </Text>

              <Text variant="meta" className="tabular-nums">
                {metaCalculada.faltaHoje === 0
                  ? `Meta de hoje batida (${formatarUnidadeMeta(metaCalculada.lidoHoje, metaCalculada.unidade)} hoje)`
                  : `Hoje: ${formatarUnidadeMeta(metaCalculada.lidoHoje, metaCalculada.unidade)} de ${formatarUnidadeMeta(metaCalculada.novaMetaPorDia, metaCalculada.unidade)} (faltam ${formatarUnidadeMeta(metaCalculada.faltaHoje, metaCalculada.unidade)})`}
              </Text>

              {metaCalculada.previsaoTermino && (
                <Text variant="meta" className="tabular-nums">
                  No ritmo atual: termina em {dia(metaCalculada.previsaoTermino)}
                </Text>
              )}
            </div>
          )}
        </div>
      )}

      {/* Botão para criar meta pessoal quando ainda não há meta */}
      {!metaAtiva && !editandoMeta && !progresso.concluido && (
        <div className="border-t border-[var(--border-color)] pt-3">
          <AppButton
            variant="ghost"
            size="sm"
            leftIcon={<Calendar className="h-4 w-4" />}
            onClick={abrirEditorMeta}
          >
            Definir prazo e meta diária
          </AppButton>
        </div>
      )}

      {/* Editor de meta pessoal */}
      {editandoMeta && (
        <div className="stack-md border-t border-[var(--border-color)] pt-4">
          <div className="flex items-center gap-2">
            <AppButton
              variant={modoPrazo === 'dias' ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => setModoPrazo('dias')}
              aria-pressed={modoPrazo === 'dias'}
            >
              Ler em X dias
            </AppButton>
            <AppButton
              variant={modoPrazo === 'data' ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => setModoPrazo('data')}
              aria-pressed={modoPrazo === 'data'}
            >
              Escolher data final
            </AppButton>
          </div>

          {modoPrazo === 'dias' ? (
            <div className="stack-xs">
              <label htmlFor={inputDiasId} className="t-label text-[var(--text-tertiary)] block">
                Quero terminar em quantos dias?
              </label>
              <input
                id={inputDiasId}
                type="number"
                min={1}
                max={365}
                value={diasMetaInput}
                onChange={e => setDiasMetaInput(e.target.value)}
                className="input"
                placeholder="Ex.: 14"
              />
              {Number(diasMetaInput) >= 1 && (
                <Text variant="meta">
                  Prazo calculado: {dia(dataFimParaDias(Number(diasMetaInput), hoje))}
                </Text>
              )}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="stack-xs">
                <label className="t-label text-[var(--text-tertiary)] block">Início da leitura</label>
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
                <label className="t-label text-[var(--text-tertiary)] block">Data final da leitura</label>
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

          <div className="flex flex-wrap items-center justify-between gap-2">
            {(metaAtiva?.dataFim || livro.metaDataFim) ? (
              <AppButton variant="ghost" size="sm" onClick={removerMetaPessoal}>
                Remover prazo
              </AppButton>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <AppButton variant="secondary" size="sm" onClick={() => setEditandoMeta(false)}>
                Cancelar
              </AppButton>
              <AppButton variant="primary" size="sm" onClick={salvarMetaPessoal}>
                Salvar meta
              </AppButton>
            </div>
          </div>
        </div>
      )}
    </Surface>
  );
}
