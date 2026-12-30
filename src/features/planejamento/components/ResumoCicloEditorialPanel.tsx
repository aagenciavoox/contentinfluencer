import { Badge } from '../../../components/ui/Badge';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import type { ResumoDistribuicaoCiclo } from '../../editorial/lib/distribuicaoCiclo';
import type { ResumoProducaoEDistribuicao } from '../../editorial/lib/exclusividadeProducao';
import type { VagaVirtualCompromisso } from '../../editorial/lib/compromissosFixos';
import type { ResultadoCapacidadeProducao } from '../lib/capacidadeProducao';
import type { CenarioCapacidadeConfig } from '../../editorial/lib/cenariosCapacidade';

export interface ResumoCicloDrawerData {
  producaoDistribuicao: ResumoProducaoEDistribuicao;
  avaliacaoCiclo: ResumoDistribuicaoCiclo | null;
  compromissosTotal: number;
  compromissosPendentes: readonly VagaVirtualCompromisso[];
  capacidade: ResultadoCapacidadeProducao;
  cenario: CenarioCapacidadeConfig;
}

export function ResumoCicloEditorialPanel({ data }: { data: ResumoCicloDrawerData }) {
  const { producaoDistribuicao, avaliacaoCiclo, compromissosTotal, compromissosPendentes, capacidade, cenario } = data;
  const prod = producaoDistribuicao.producoesOriginais;
  const dist = producaoDistribuicao.distribuicao;
  const cumpridosComp = Math.max(0, compromissosTotal - compromissosPendentes.length);

  return (
    <div className="stack-md">
      {/* 1. Cenário & Capacidade */}
      <Surface variant="info" padding="sm" className="stack-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Text variant="label" as="h3">Cenário e esforço de produção</Text>
          <Badge variant={capacidade.sobrecarga ? 'warning' : 'neutral'}>
            {cenario.nome} · {capacidade.esforcoProducaoPontos} pts
            {capacidade.capacidadePontosEnergia != null ? ` / ${capacidade.capacidadePontosEnergia} pts` : ''}
          </Badge>
        </div>
        <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
          {prod.total} {prod.total === 1 ? 'produção original' : 'produções originais'} geram {dist.totalPublicacoes}{' '}
          {dist.totalPublicacoes === 1 ? 'publicação' : 'publicações'} no período
          {dist.totalTestes > 0 ? ` (+ ${dist.totalTestes} teste${dist.totalTestes > 1 ? 's' : ''} fora da meta)` : ''}.
        </Text>
        {capacidade.semEstimativa.quantidade > 0 ? (
          <Text variant="meta" as="p" className="text-[var(--accent-orange)]">
            {capacidade.semEstimativa.quantidade} item(ns) sem energia explícita usando estimativa conservadora.
          </Text>
        ) : null}
      </Surface>

      {/* 2. Produção vs Distribuição por Plataforma */}
      <Surface variant="outlined" padding="sm" className="stack-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Text variant="label" as="h3">Distribuição por plataforma</Text>
          <Badge variant="neutral">
            {dist.totalExclusivas} excl. · {dist.totalRepublicacoes} repub.
          </Badge>
        </div>
        <div className="stack-xs">
          {dist.porPlataforma.map(plat => (
            <div
              key={plat.platformId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-subtle)] px-3 py-2"
            >
              <div className="min-w-0">
                <Text variant="label" as="span" className="text-[var(--text-primary)]">
                  {plat.nome}
                </Text>
                <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                  {plat.exclusivas} excl. · {plat.originaisMultiplataforma} orig. · {plat.republicacoes} repub.
                  {plat.testes > 0 ? ` · ${plat.testes} teste` : ''}
                </Text>
              </div>
              <Badge variant={plat.metaTotal != null && plat.total >= plat.metaTotal ? 'success' : 'neutral'}>
                {plat.total}{plat.metaTotal != null ? ` / ${plat.metaTotal}` : ''}
              </Badge>
            </div>
          ))}
        </div>
      </Surface>

      {/* 3. Compromissos fixos */}
      {compromissosTotal > 0 ? (
        <Surface variant="outlined" padding="sm" className="stack-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Text variant="label" as="h3">Compromissos no período</Text>
            <Badge variant={compromissosPendentes.length === 0 ? 'success' : 'warning'}>
              {cumpridosComp}/{compromissosTotal} cumpridos
            </Badge>
          </div>
          {compromissosPendentes.length > 0 ? (
            <div className="stack-xs">
              {compromissosPendentes.map(vaga => (
                <div
                  key={vaga.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-subtle)] px-3 py-1.5"
                >
                  <Text variant="meta" as="span" className="text-[var(--text-primary)]">
                    {vaga.nome}{vaga.data ? ` · ${vaga.data}` : ''}
                  </Text>
                  <Badge variant={vaga.obrigatoriedade === 'obrigatorio' ? 'warning' : 'neutral'}>
                    {vaga.tipoVaga === 'adicional' ? 'Adicional' : vaga.obrigatoriedade}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
              Todos os compromissos previstos neste período estão cobertos.
            </Text>
          )}
        </Surface>
      ) : null}

      {/* 4. Progresso do Ciclo de 28 dias */}
      {avaliacaoCiclo && avaliacaoCiclo.regras.length > 0 ? (
        <Surface variant="outlined" padding="sm" className="stack-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Text variant="label" as="h3">
              Ciclo de 28 dias
              {avaliacaoCiclo.janelaPrincipal
                ? ` · Sem ${avaliacaoCiclo.janelaPrincipal.semanaNoCiclo}/${avaliacaoCiclo.janelaPrincipal.totalSemanas}`
                : ''}
            </Text>
            <Badge variant="neutral">
              {avaliacaoCiclo.totais.regularesCumprido}/{avaliacaoCiclo.totais.regularesMeta} reg.
              {avaliacaoCiclo.totais.adicionaisMeta > 0
                ? ` + ${avaliacaoCiclo.totais.adicionaisCumprido}/${avaliacaoCiclo.totais.adicionaisMeta} adic.`
                : ''}
            </Badge>
          </div>
          <div className="stack-xs">
            {avaliacaoCiclo.regras.map(regra => (
              <div
                key={regra.regraId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-subtle)] px-3 py-2"
              >
                <div className="min-w-0">
                  <Text variant="label" as="span" className="text-[var(--text-primary)]">
                    {regra.nome}
                  </Text>
                  <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                    {regra.transversal
                      ? 'Presença transversal (sem vaga extra)'
                      : regra.tipoVaga === 'adicional'
                        ? 'Vaga adicional'
                        : `Alvo desta semana: ${regra.alvoSemanaAtual}`}
                  </Text>
                </div>
                <Badge
                  variant={
                    regra.status === 'atingido'
                      ? 'success'
                      : regra.status === 'abaixo-minimo' || regra.status === 'acima-maximo'
                        ? 'warning'
                        : 'neutral'
                  }
                >
                  {regra.cumprido}
                  {regra.desejadoAjustado != null ? ` / ${regra.desejadoAjustado}` : regra.minimo != null ? ` / mín ${regra.minimo}` : ''}
                </Badge>
              </div>
            ))}
          </div>
        </Surface>
      ) : null}

      {/* 5. Legenda visual de estados */}
      <Surface variant="info" padding="sm" className="stack-xs">
        <Text variant="label" as="p" className="text-[var(--text-secondary)]">
          Estados na grade
        </Text>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="success">Publicado</Badge>
          <Badge variant="neutral">Confirmado</Badge>
          <Badge variant="neutral">Planejado</Badge>
          <Badge variant="neutral">Sugerido</Badge>
          <Badge variant="warning">Vaga reservada</Badge>
          <Badge variant="warning">Lacuna editorial</Badge>
          <Badge variant="neutral">Oportunidade</Badge>
        </div>
      </Surface>
    </div>
  );
}
