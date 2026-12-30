import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, Gauge, Layers, PackageCheck, Zap } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { SelectField } from '../../../components/ui/SelectField';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import type { Content, Pilar, Platform, Serie } from '../../../lib/databaseTypes';
import type { PausaEditorial } from '../../editorial/lib/pausas';
import { analisarEstoque, type GrupoEstoque } from '../../editorial/lib/estoque';
import {
  calcularCapacidadeProducao,
  type CapacidadeSettings,
  type ModoDisponibilidadeSemana,
} from '../lib/capacidadeProducao';
import type { PlanejamentoPostIt } from '../lib/postIt';
import { cn } from '../../../lib/utils';

export const DISPONIBILIDADE_OPTIONS: Array<{
  value: ModoDisponibilidadeSemana;
  label: string;
}> = [
  { value: 'normal', label: 'Desejado (100%)' },
  { value: 'reduzida', label: 'Mínimo / Reduzida (60%)' },
  { value: 'recuperacao', label: 'Recuperação (45%)' },
  { value: 'ampliada', label: 'Ampliado (130%)' },
  { value: 'pausa-gravacao', label: 'Pausa de gravação' },
];

type BreakdownKey =
  | 'porFuncao'
  | 'porPilar'
  | 'porSerie'
  | 'porFormato'
  | 'porEnergia'
  | 'porPlataforma';

const BREAKDOWN_OPTIONS: Array<{ value: BreakdownKey; label: string }> = [
  { value: 'porFuncao', label: 'Função editorial' },
  { value: 'porPilar', label: 'Pilar' },
  { value: 'porSerie', label: 'Série' },
  { value: 'porFormato', label: 'Formato visual' },
  { value: 'porEnergia', label: 'Energia' },
  { value: 'porPlataforma', label: 'Plataforma' },
];

interface EstoqueECapacidadePanelProps {
  semana: { inicio: string; fim: string };
  contents: readonly Content[];
  series: readonly Serie[];
  pilares: readonly Pilar[];
  platforms: readonly Platform[];
  postIts: readonly PlanejamentoPostIt[];
  settings?: (CapacidadeSettings & {
    redeReferenciaId?: string | null;
    limiteSemanal?: number | null;
    preferencias?: (CapacidadeSettings['preferencias'] & {
      redeReferenciaId?: string | null;
      limiteSemanal?: number | null;
    }) | null;
  }) | null;
  pausas?: readonly PausaEditorial[];
  disponibilidade: ModoDisponibilidadeSemana;
  onDisponibilidadeChange: (next: ModoDisponibilidadeSemana) => void;
  defaultOpen?: boolean;
}

function formatWeeks(value: number | null): string {
  if (value == null) return '—';
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} sem.`;
}

export function EstoqueECapacidadePanel({
  semana,
  contents,
  series,
  pilares,
  platforms,
  postIts,
  settings,
  pausas,
  disponibilidade,
  onDisponibilidadeChange,
  defaultOpen = false,
}: EstoqueECapacidadePanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [breakdown, setBreakdown] = useState<BreakdownKey>('porFuncao');

  const estoque = useMemo(
    () =>
      analisarEstoque({
        contents,
        series,
        pilares,
        postIts,
        settings,
      }),
    [contents, series, pilares, postIts, settings],
  );

  const capacidade = useMemo(
    () =>
      calcularCapacidadeProducao({
        semana,
        contents,
        series,
        settings,
        disponibilidade,
        pausas,
      }),
    [semana, contents, series, settings, disponibilidade, pausas],
  );

  const platformNameById = useMemo(
    () => new Map(platforms.map(p => [p.id, p.nome])),
    [platforms],
  );

  const gruposVisiveis = useMemo<GrupoEstoque[]>(() => {
    const mapa = estoque[breakdown];
    return Object.values(mapa)
      .map(grupo =>
        breakdown === 'porPlataforma' && platformNameById.has(grupo.id)
          ? { ...grupo, rotulo: platformNameById.get(grupo.id)! }
          : grupo,
      )
      .filter(g => g.buckets.totalAtivos > 0)
      .sort(
        (a, b) =>
          b.buckets.prontosLivres - a.buckets.prontosLivres
          || b.buckets.roteiros - a.buckets.roteiros
          || a.rotulo.localeCompare(b.rotulo, 'pt-BR'),
      );
  }, [estoque, breakdown, platformNameById]);

  return (
    <Surface variant="outlined" padding="none" className="bg-[var(--bg-elevated)]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(prev => !prev)}
        className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <PackageCheck className="h-4 w-4 shrink-0 text-[var(--brand-accent-text)]" aria-hidden />
          <Text variant="bodyStrong" as="span">
            Estoque &amp; Capacidade
          </Text>
          <Badge variant="success">
            {estoque.resumo.prontosLivres} {estoque.resumo.prontosLivres === 1 ? 'pronto livre' : 'prontos livres'}
          </Badge>
          {estoque.coberturaRealSemanas != null ? (
            <Badge variant="neutral">
              Cobertura real: {formatWeeks(estoque.coberturaRealSemanas)}
            </Badge>
          ) : null}
          {capacidade.sobrecarga ? (
            <Badge variant="warning" className="gap-1">
              <AlertTriangle className="h-3 w-3" aria-hidden />
              Sobrecarga na semana
            </Badge>
          ) : null}
        </div>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform',
            open && 'rotate-180',
          )}
          aria-hidden
        />
      </button>

      {open ? (
        <div className="grid gap-4 border-t border-[var(--border-subtle)] p-4 lg:grid-cols-2">
          {/* Bloco 1: Estoque & Cobertura */}
          <Surface variant="info" padding="md" className="stack-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden />
                <Text variant="bodyStrong" as="h3">Estoque editorial</Text>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Text variant="meta" as="span" className="text-[var(--text-secondary)]">
                  Cobertura real: <strong>{formatWeeks(estoque.coberturaRealSemanas)}</strong>
                </Text>
                <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">
                  · Potencial: <strong>{formatWeeks(estoque.coberturaPotencialSemanas)}</strong>
                </Text>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">Prontos livres</Text>
                <Text variant="sectionTitle" as="p" className="tabular-nums text-[var(--success)]">
                  {estoque.resumo.prontosLivres}
                </Text>
              </div>
              <div className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">Comprometidos</Text>
                <Text variant="sectionTitle" as="p" className="tabular-nums">
                  {estoque.resumo.comprometidos}
                </Text>
              </div>
              <div className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">Post-its</Text>
                <Text variant="sectionTitle" as="p" className="tabular-nums">
                  {estoque.resumo.reservadosPostIt}
                </Text>
              </div>
              <div className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">Roteiros</Text>
                <Text variant="sectionTitle" as="p" className="tabular-nums">
                  {estoque.resumo.roteiros}
                </Text>
              </div>
              <div className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">Ideias</Text>
                <Text variant="sectionTitle" as="p" className="tabular-nums">
                  {estoque.resumo.ideias}
                </Text>
              </div>
            </div>

            <div className="stack-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="estoque-breakdown" className="t-label text-[var(--text-secondary)]">
                  Detalhar estoque por
                </label>
                <div className="w-44">
                  <SelectField
                    id="estoque-breakdown"
                    block
                    ariaLabel="Detalhar estoque por"
                    value={breakdown}
                    onChange={val => setBreakdown(val as BreakdownKey)}
                    options={BREAKDOWN_OPTIONS}
                  />
                </div>
              </div>

              {gruposVisiveis.length === 0 ? (
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                  Sem itens ativos para detalhar.
                </Text>
              ) : (
                <div className="max-h-44 overflow-y-auto stack-xs custom-scrollbar">
                  {gruposVisiveis.map(grupo => (
                    <div
                      key={grupo.id}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5"
                    >
                      <Text variant="meta" as="span" truncate className="min-w-0 flex-1 text-[var(--text-primary)]">
                        {grupo.rotulo}
                      </Text>
                      <div className="flex shrink-0 items-center gap-2 tabular-nums t-meta">
                        <span className="text-[var(--success)]">{grupo.buckets.prontosLivres} pr.</span>
                        <span className="text-[var(--text-secondary)]">{grupo.buckets.roteiros} rot.</span>
                        <span className="text-[var(--text-tertiary)]">{grupo.buckets.comprometidos} ag.</span>
                        {grupo.coberturaRealSemanas != null ? (
                          <Badge variant="neutral">
                            {formatWeeks(grupo.coberturaRealSemanas)}
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Surface>

          {/* Bloco 2: Capacidade de Produção da Semana */}
          <Surface variant="info" padding="md" className="stack-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gauge className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden />
                <Text variant="bodyStrong" as="h3">Capacidade da semana</Text>
              </div>
              <div className="w-48">
                <SelectField
                  id="semana-disponibilidade"
                  block
                  ariaLabel="Disponibilidade da semana"
                  value={disponibilidade}
                  onChange={val => onDisponibilidadeChange(val as ModoDisponibilidadeSemana)}
                  options={DISPONIBILIDADE_OPTIONS}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">Produção</Text>
                <Text variant="sectionTitle" as="p" className="tabular-nums">
                  {capacidade.totalItensProducao}
                  {capacidade.capacidadeAjustadaItens != null ? (
                    <span className="t-meta text-[var(--text-tertiary)]">
                      {' '}/ {capacidade.capacidadeAjustadaItens}
                    </span>
                  ) : null}
                </Text>
              </div>

              <div className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                <Text variant="meta" as="p" className="inline-flex items-center gap-1 text-[var(--text-tertiary)]">
                  <Zap className="h-3 w-3" aria-hidden />
                  Energia (1/2/3)
                </Text>
                <Text variant="sectionTitle" as="p" className="tabular-nums">
                  {capacidade.esforcoProducaoPontos} pts
                  {capacidade.capacidadePontosEnergia != null ? (
                    <span className="t-meta text-[var(--text-tertiary)]">
                      {' '}/ {capacidade.capacidadePontosEnergia}
                    </span>
                  ) : null}
                </Text>
              </div>

              <div className="col-span-2 rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 sm:col-span-1">
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">Distribuição</Text>
                <Text variant="sectionTitle" as="p" className="tabular-nums">
                  {capacidade.totalPublicacoesDistribuicao}
                </Text>
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                  0 esforço extra
                </Text>
              </div>
            </div>

            {capacidade.semEstimativa.quantidade > 0 ? (
              <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2">
                <Text variant="meta" as="span" className="text-[var(--text-secondary)]">
                  Itens em produção sem estimativa de energia
                </Text>
                <Badge variant="neutral">{capacidade.semEstimativa.quantidade}</Badge>
              </div>
            ) : null}

            {capacidade.sobrecarga ? (
              <div className="flex items-start gap-2 rounded-[var(--radius-sm)] bg-[var(--warning-surface)] px-3 py-2 text-[var(--warning)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <div className="stack-xs">
                  <Text variant="bodyStrong" as="p" className="text-inherit">
                    Alerta de sobrecarga na produção
                  </Text>
                  {capacidade.motivos.map((motivo, idx) => (
                    <Text key={idx} variant="meta" as="p" className="text-inherit">
                      • {motivo}
                    </Text>
                  ))}
                </div>
              </div>
            ) : capacidade.motivos.length > 0 ? (
              <div className="stack-xs">
                {capacidade.motivos.map((motivo, idx) => (
                  <Text key={idx} variant="meta" as="p" className="text-[var(--text-secondary)]">
                    • {motivo}
                  </Text>
                ))}
              </div>
            ) : (
              <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                Carga de produção equilibrada para a semana selecionada.
              </Text>
            )}
          </Surface>
        </div>
      ) : null}
    </Surface>
  );
}
