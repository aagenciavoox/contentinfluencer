import { useMemo } from 'react';
import { endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns';
import { AlertTriangle, Layers } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { useAppContext } from '../../../context/AppContext';
import type { Content, Serie } from '../../../lib/databaseTypes';
import {
  apurarFamiliaColetiva,
  type ConteudoColetivo,
  type PostItColetivo,
  type StatusFaixaFrequencia,
} from '../lib/apuracaoSerie';
import {
  ROTULO_MODO_PARTICIPACAO,
  ROTULO_SITUACAO_SERIE,
} from '../lib/estadoEditorial';
import { complementoDoPeriodo } from '../lib/metaDaOnda';
import {
  diagnosticarConflitosFrequencia,
  faixaColetivaDaFamilia,
} from '../lib/regraDeOuro';
import { idsDaSubarvore } from '../lib/serieArvore';

const STATUS_FAIXA_BADGE: Record<StatusFaixaFrequencia, { label: string; variant: 'success' | 'warning' | 'neutral' }> = {
  'abaixo-minimo': { label: 'Abaixo do mínimo', variant: 'warning' },
  aceitavel: { label: 'Aceitável', variant: 'warning' },
  atingido: { label: 'Meta atingida', variant: 'success' },
  permitido: { label: 'Permitido', variant: 'success' },
  excesso: { label: 'Acima do máximo', variant: 'warning' },
  'sem-meta': { label: 'Sem faixa', variant: 'neutral' },
};

function intervaloDaUnidade(unidade: string | null | undefined, hoje: Date): { inicio: string; fim: string; rotulo: string } {
  const u = (unidade ?? 'semana').toLowerCase();
  if (u === 'semana') {
    const ini = startOfWeek(hoje, { weekStartsOn: 1 });
    const fim = endOfWeek(hoje, { weekStartsOn: 1 });
    return {
      inicio: format(ini, 'yyyy-MM-dd'),
      fim: format(fim, 'yyyy-MM-dd'),
      rotulo: 'Semana atual',
    };
  }
  const ini = startOfMonth(hoje);
  const fim = endOfMonth(hoje);
  return {
    inicio: format(ini, 'yyyy-MM-dd'),
    fim: format(fim, 'yyyy-MM-dd'),
    rotulo: 'Mês atual',
  };
}

function formatarFaixaConfigurada(
  minimo: number | null,
  meta: number | null,
  maximo: number | null,
  unidade: string,
): string {
  const partes: string[] = [];
  if (minimo != null) partes.push(`Mín. ${minimo}`);
  if (meta != null) partes.push(`Meta ${meta}`);
  if (maximo != null) partes.push(`Máx. ${maximo}`);
  const periodo = complementoDoPeriodo(unidade);
  return `${partes.join(' · ')} ${periodo}`;
}

function mapConteudosParaColetivo(contents: readonly Content[]): ConteudoColetivo[] {
  const resultado: ConteudoColetivo[] = [];
  for (const c of contents) {
    if (c.deletedAt || c.archivedAt) continue;
    resultado.push({
      id: c.id,
      contentId: c.id,
      seriesId: c.seriesId,
      scheduledDate: c.publishDate,
      publishedAt: c.postedAt ?? null,
      status: c.status,
      realizada: Boolean(c.postedAt),
      publications: c.plataformas?.map(pub => ({
        scheduledDate: pub.publishDate,
        publishedAt: pub.realizadaManualEm ?? pub.realizadaApiEm ?? null,
        status: pub.status ?? null,
      })) ?? null,
    });
  }
  return resultado;
}

export interface FamiliaColetivaCardProps {
  familia: Serie;
  intervalo?: { inicio: string; fim: string };
  compact?: boolean;
}

/**
 * Cartão compacto de acompanhamento da frequência coletiva de uma Família:
 * mostra faixa configurada, Planejados, Confirmados, Publicados, Restantes,
 * contribuições por série, pendências individuais separadas e alertas de conflito.
 */
export function FamiliaColetivaCard({
  familia,
  intervalo: intervaloProp,
  compact = false,
}: FamiliaColetivaCardProps) {
  const { state } = useAppContext();

  const faixaConfig = useMemo(() => faixaColetivaDaFamilia(familia), [familia]);

  const { intervalo, rotuloPeriodo, hojeIso } = useMemo(() => {
    const agora = new Date();
    const padrao = intervaloDaUnidade(faixaConfig?.unidade, agora);
    return {
      intervalo: intervaloProp ?? { inicio: padrao.inicio, fim: padrao.fim },
      rotuloPeriodo: intervaloProp ? `${intervaloProp.inicio} – ${intervaloProp.fim}` : padrao.rotulo,
      hojeIso: format(agora, 'yyyy-MM-dd'),
    };
  }, [faixaConfig?.unidade, intervaloProp]);

  const apuracao = useMemo(() => {
    if (!faixaConfig) return null;
    const conteudos = mapConteudosParaColetivo(state.contents);
    const postIts: PostItColetivo[] = state.postIts.map(p => ({
      id: p.id,
      serieId: p.serieId ?? null,
      date: p.date,
      contentId: p.contentId,
    }));
    return apurarFamiliaColetiva(
      familia,
      state.series,
      conteudos,
      postIts,
      intervalo,
      state.editorial.pausas,
    );
  }, [faixaConfig, familia, state.series, state.contents, state.postIts, intervalo, state.editorial.pausas]);

  const conflitos = useMemo(() => {
    if (!faixaConfig) return [];
    const capacidadeSemanal = state.editorial.preferencias.limiteSemanal ?? 0;
    const todos = diagnosticarConflitosFrequencia(
      state.series,
      capacidadeSemanal,
      state.temporadas,
      state.editorial.pausas,
      intervalo,
      hojeIso,
    );
    const subarvore = idsDaSubarvore(familia.id, state.series);
    subarvore.add(familia.id);
    return todos.filter(
      c => c.familiaId === familia.id || (c.serieId != null && subarvore.has(c.serieId)),
    );
  }, [
    faixaConfig,
    state.series,
    state.editorial.preferencias.limiteSemanal,
    state.temporadas,
    state.editorial.pausas,
    intervalo,
    hojeIso,
    familia.id,
  ]);

  if (!faixaConfig || !apuracao) return null;

  const statusBadge = STATUS_FAIXA_BADGE[apuracao.statusFaixa];

  return (
    <Surface variant="outlined" padding={compact ? 'md' : 'lg'} className="stack-md">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 stack-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden />
            <Text variant="itemTitle" as="h3" className="truncate">
              {familia.name}
            </Text>
            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
          </div>
          <Text variant="meta" as="p" className="text-[var(--text-secondary)] tabular-nums">
            {formatarFaixaConfigurada(faixaConfig.minimo, faixaConfig.meta, faixaConfig.maximo, faixaConfig.unidade)}
            {' · '}
            {rotuloPeriodo}
          </Text>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2">
          <Text variant="meta" as="p" className="text-[var(--text-secondary)]">Planejados</Text>
          <Text variant="bodyStrong" as="p" className="tabular-nums text-[var(--text-primary)]">
            {apuracao.planejados}
          </Text>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2">
          <Text variant="meta" as="p" className="text-[var(--text-secondary)]">Confirmados</Text>
          <Text variant="bodyStrong" as="p" className="tabular-nums text-[var(--text-primary)]">
            {apuracao.confirmados}
          </Text>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2">
          <Text variant="meta" as="p" className="text-[var(--text-secondary)]">Publicados</Text>
          <Text variant="bodyStrong" as="p" className="tabular-nums text-[var(--text-primary)]">
            {apuracao.publicados}
          </Text>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2">
          <Text variant="meta" as="p" className="text-[var(--text-secondary)]">Restantes</Text>
          <Text variant="bodyStrong" as="p" className="tabular-nums text-[var(--text-primary)]">
            {apuracao.restantesParaMeta}
          </Text>
        </div>
      </div>

      {apuracao.contribuicoesPorSerie.length > 0 ? (
        <div className="stack-xs">
          <Text variant="label" as="p" className="text-[var(--text-secondary)]">
            Contribuições por série
          </Text>
          <div className="stack-xs">
            {apuracao.contribuicoesPorSerie.map(contrib => (
              <div
                key={contrib.serieId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Text variant="body" as="span" className="truncate text-[var(--text-primary)]">
                    {contrib.nome}
                  </Text>
                  <Badge variant="neutral">
                    {ROTULO_MODO_PARTICIPACAO[contrib.modo]}
                  </Badge>
                  {contrib.situacao !== 'ativa' ? (
                    <Badge variant={contrib.situacao === 'pausada' ? 'warning' : 'neutral'}>
                      {ROTULO_SITUACAO_SERIE[contrib.situacao]}
                    </Badge>
                  ) : null}
                </div>
                <Text variant="meta" as="span" className="shrink-0 tabular-nums text-[var(--text-secondary)]">
                  {contrib.publicados} pub. · {contrib.confirmados} conf. · {contrib.planejados} plan.
                </Text>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {apuracao.pendenciasIndividuais.length > 0 ? (
        <div className="stack-xs border-t border-[var(--border-subtle)] pt-3">
          <Text variant="label" as="p" className="text-[var(--text-secondary)]">
            Pendências individuais das séries
          </Text>
          <div className="stack-xs">
            {apuracao.pendenciasIndividuais.map(pend => (
              <div
                key={pend.serieId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-1.5"
              >
                <Text variant="bodyStrong" as="span" className="text-[var(--text-primary)]">
                  {pend.nome}
                </Text>
                <Text variant="meta" as="span" className="tabular-nums text-[var(--text-secondary)]">
                  {pend.faltamParaMinimo > 0
                    ? `Faltam ${pend.faltamParaMinimo} para o mínimo (${pend.realizado}/${pend.minimo})`
                    : `Faltam ${pend.faltamParaMeta} para a meta (${pend.realizado}/${pend.meta})`}
                </Text>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {conflitos.length > 0 ? (
        <div className="stack-xs border-t border-[var(--border-subtle)] pt-3">
          {conflitos.map((conflito, idx) => (
            <div
              key={`${conflito.tipo}-${conflito.serieId ?? conflito.familiaId ?? idx}`}
              className="flex items-start gap-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]"
                aria-hidden
              />
              <Text variant="meta" as="p" className="text-[var(--text-primary)]">
                {conflito.mensagem}
              </Text>
            </div>
          ))}
        </div>
      ) : null}
    </Surface>
  );
}
