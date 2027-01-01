import { useId, useState } from 'react';
import { Layers, Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { PlatformIcon } from '../../../components/ui/PlatformIcon';
import { Surface } from '../../../components/ui/Surface';
import { CollapsibleSectionHeader } from '../../../components/ui/CollapsibleSectionHeader';
import { FilterChips } from '../../../components/ui/FilterChips';
import { PaginationBar } from '../../../components/ui/PaginationBar';
import { ToolbarSearchInput } from '../../../components/ui/ToolbarSearchInput';
import { Text } from '../../../components/ui/Text';
import { useAppContext } from '../../../context/AppContext';
import type { Platform } from '../../../lib/databaseTypes';
import { iconeDaConta, rotuloConta } from '../../contas/lib/contas';
import { PostingTimesOverview } from '../../settings/components/PostingTimesOverview';
import { TIPO_AGRUPAMENTO_LABEL } from '../../settings/lib/serieAgrupamento';
import { limiteRegraDeOuro } from '../lib/avisosEditoriais';
import { seriesVinculadas, filtrarSeriesVinculadas, type FiltroFrequencia, type SerieVinculada } from '../lib/seriesDaContaResumo';
import { MetaDaContaEmbutida } from './plano/ContasEFormatosCard';
import { PausasDoPeriodo } from './plano/PausasDoPeriodo';

/** Aba de uma conta ativa: cabeçalho da conta, meta/formatos, horários, pausas e séries vinculadas. */
export function ContaEditorialPanel({
  conta,
  onEditarConta,
}: {
  conta: Platform;
  onEditarConta: () => void;
}) {
  const { state } = useAppContext();
  const series = seriesVinculadas(state.series, conta.id, limiteRegraDeOuro(state.editorial.avisos));

  return (
    <div className="stack-lg">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="stack-xs min-w-0">
          <div className="flex min-w-0 items-center gap-2.5">
            <PlatformIcon platform={iconeDaConta(conta)} colored className="h-5 w-5 shrink-0" />
            <Text variant="sectionTitle" as="h2" className="min-w-0 truncate">
              {rotuloConta(conta)}
            </Text>
          </div>
        </div>
        <AppButton variant="secondary" size="sm" onClick={onEditarConta}>
          Editar conta
        </AppButton>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <div className="min-w-0"><MetaDaContaEmbutida conta={conta} /></div>
        <div className="min-w-0"><PostingTimesOverview somenteContaId={conta.id} compactaEditorial /></div>
      </div>

      <PausasDoPeriodo armazenadas variante="cartao-conta" escopos={['conta']} platformId={conta.id} />

      <SeriesDaConta key={conta.id} series={series} />
    </div>
  );
}

const PAGINA_SERIES = 8;
const FILTROS = [
  { id: 'todos', label: 'Todos' },
  { id: 'com-meta', label: 'Com meta' },
  { id: 'sob-demanda', label: 'Sob demanda' },
  { id: 'sem-meta', label: 'Sem meta' },
] as const;

function SeriesDaConta({ series }: { series: SerieVinculada[] }) {
  const id = useId();
  const tituloId = `${id}-titulo`;
  const conteudoId = `${id}-conteudo`;
  const [aberta, setAberta] = useState(false);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroFrequencia>('todos');
  const [pagina, setPagina] = useState(1);
  const filtradas = filtrarSeriesVinculadas(series, busca, filtro);
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / PAGINA_SERIES));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtradas.slice((paginaAtual - 1) * PAGINA_SERIES, paginaAtual * PAGINA_SERIES);

  return (
    <Surface as="section" padding="none" aria-labelledby={tituloId}>
      <CollapsibleSectionHeader
        variant="card"
        title="Séries e quadros"
        titleId={tituloId}
        titleVariant="itemTitle"
        icon={<Layers className="h-4 w-4" />}
        count={series.length}
        open={aberta}
        onToggle={() => setAberta(valor => !valor)}
        controls={conteudoId}
      />
      <div id={conteudoId} hidden={!aberta}>
        {series.length === 0 ? (
          <Text variant="meta" as="p" className="px-4 py-4 text-[var(--text-secondary)]">
            Nenhuma série ou quadro vinculado a esta conta.
          </Text>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 px-4 py-3">
              <ToolbarSearchInput
                placeholder="Buscar série ou quadro"
                value={busca}
                onChange={valor => { setBusca(valor); setPagina(1); }}
                className="min-w-0 w-full sm:w-auto sm:flex-1"
              />
              <FilterChips
                value={filtro}
                options={FILTROS}
                onChange={valor => { setFiltro(valor); setPagina(1); }}
                ariaLabel="Filtrar frequência"
                size="sm"
              />
            </div>
            {visiveis.length === 0 ? (
              <Text variant="meta" as="p" className="px-4 py-4 text-[var(--text-secondary)]" role="status">
                Nenhuma série ou quadro encontrado.
              </Text>
            ) : (
              <ul className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                {visiveis.map(({ serie, tipo, grupo, frequencia }) => (
                  <li key={serie.id}>
                    <Link
                      to={`/series/${serie.id}/editar`}
                      aria-label={`Editar ${serie.name}`}
                      className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] md:grid-cols-[minmax(0,1fr)_minmax(5rem,22%)_minmax(0,22%)_auto]"
                    >
                      <Text variant="bodyStrong" as="span" className="min-w-0 break-words">{serie.name}</Text>
                      <Text variant="meta" as="span" className="col-start-1 row-start-2 text-[var(--text-secondary)] md:col-start-auto md:row-start-auto">
                        {TIPO_AGRUPAMENTO_LABEL[tipo]}
                      </Text>
                      <span className="col-start-1 flex flex-wrap items-center gap-1 md:col-start-auto">
                        <Badge variant={grupo === 'com-meta' ? 'success' : 'neutral'}>{frequencia}</Badge>
                        {serie.ativa === false ? <Badge variant="neutral">Inativa</Badge> : null}
                      </span>
                      <Pencil className="col-start-2 row-start-1 h-4 w-4 text-[var(--text-tertiary)] md:col-start-auto md:row-start-auto" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <PaginationBar
              variant="simple"
              currentPage={paginaAtual}
              totalPages={totalPaginas}
              totalItems={filtradas.length}
              pageSize={PAGINA_SERIES}
              onPageChange={setPagina}
              itemLabel="agrupamentos"
              showSummary={false}
              className="mx-4 mb-3"
            />
          </>
        )}
      </div>
    </Surface>
  );
}
