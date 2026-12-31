import { useState } from 'react';
import { Layers, Plus } from 'lucide-react';
import { FilterChips } from '../../../components/ui/FilterChips';
import { PageToolbar } from '../../../components/ui/PageToolbar';
import { AppButton } from '../../../components/ui/AppButton';
import { QueryViewState } from '../../../components/ui/QueryViewState';
import { SelectField } from '../../../components/ui/SelectField';
import { Text } from '../../../components/ui/Text';
import { ToolbarSearchInput } from '../../../components/ui/ToolbarSearchInput';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { useScrollMemory } from '../../../hooks/useSessionState';
import { PAGE_SECTION } from '../../../layouts/navigation/navConfig';
import { DesktopPageHeader } from '../../../layouts/page/DesktopPageHeader';
import { PageLayout } from '../../../layouts/page/PageLayout';
import { SeriesMobileScreen } from '../../../mobile/screens/settings/SeriesMobileScreen';
import { ClubesSecao } from '../../clubes/components/ClubesSecao';
import { PreferenciasSeries, ResultadoDaLista } from '../components/series-list/SeriesListResultado';
import { SerieCreateModal, type SerieCreateModalTarget } from '../components/SerieCreateModal';
import { SerieRitmoDrawer, SerieRitmoProvider } from '../components/SerieRitmoDrawer';
import { useSeriesLista, type SeriesListaModelo } from '../hooks/useSeriesLista';
import type { FiltroTipoLista } from '../lib/seriesListaView';

export function SeriesSettingsPage() {
  const isMobile = useIsMobile();
  const [modalTarget, setModalTarget] = useState<SerieCreateModalTarget | null>(null);
  const [ritmoSerieId, setRitmoSerieId] = useState<string | null>(null);
  const modelo = useSeriesLista(setModalTarget);

  const criarSerie = () => setModalTarget({ tipo: 'serie' });
  const criarFamilia = () => setModalTarget({ tipo: 'familia' });

  const drawers = (
    <>
      <SerieCreateModal
        target={modalTarget}
        onClose={() => setModalTarget(null)}
      />
      <SerieRitmoDrawer
        serieId={ritmoSerieId}
        onClose={() => setRitmoSerieId(null)}
      />
    </>
  );

  if (isMobile) {
    return (
      <SerieRitmoProvider onOpen={setRitmoSerieId}>
        <div className="min-h-full bg-[var(--bg-primary)]">
          <SeriesMobileScreen modelo={modelo} onCreate={criarSerie} onCreateFamilia={criarFamilia} />
        </div>
        {drawers}
      </SerieRitmoProvider>
    );
  }

  return (
    <SerieRitmoProvider onOpen={setRitmoSerieId}>
      <PageLayout
        header={
          <DesktopPageHeader
            section={PAGE_SECTION.producao}
            title="Séries e quadros"
            subtitle="As famílias agrupam séries e quadros. Os clubes reúnem roteiros."
            actions={[
              <AppButton key="nova-serie" variant="primary" onClick={criarSerie} leftIcon={<Plus className="h-4 w-4" />}>
                Nova série
              </AppButton>,
              <AppButton key="nova-familia" variant="secondary" onClick={criarFamilia} leftIcon={<Plus className="h-4 w-4" />}>
                Nova família
              </AppButton>,
            ]}
          />
        }
        toolbar={
          modelo.total > 0 ? (
            <div className="stack-sm">
              <PageToolbar
                search={(
                  <ToolbarSearchInput
                    value={modelo.filtros.busca}
                    onChange={valor => modelo.atualizarFiltro('busca', valor)}
                    placeholder="Buscar por nome ou descrição"
                    className="filter-bar-search--fluid"
                  />
                )}
                chips={(
                  <FilterChips<FiltroTipoLista>
                    ariaLabel="Filtrar por tipo"
                    value={modelo.filtros.tipo === 'quadro' ? 'quadro' : 'todos'}
                    onChange={valor => modelo.atualizarFiltro('tipo', valor)}
                    options={modelo.opcoesTipo.map(({ value, label }) => ({ id: value, label }))}
                  />
                )}
                filters={(
                  <SelectField
                    value={modelo.filtros.pilar}
                    onChange={valor => modelo.atualizarFiltro('pilar', valor)}
                    options={modelo.opcoesPilar}
                    prefix="Pilar:"
                    ariaLabel="Filtrar por pilar"
                    selected={modelo.filtros.pilar !== 'todos'}
                  />
                )}
              />
              {modelo.familias.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Text variant="meta" as="span" className="text-[var(--text-secondary)]">Família</Text>
                  <FilterChips
                    ariaLabel="Filtrar por família"
                    size="sm"
                    value={modelo.filtros.familia}
                    onChange={valor => modelo.atualizarFiltro('familia', valor)}
                    options={[
                      { id: 'todas', label: 'Todas' },
                      ...modelo.familias.map(item => ({ id: item.serie.id, label: item.serie.name.trim() || 'Sem nome' })),
                    ]}
                  />
                </div>
              ) : null}
            </div>
          ) : undefined
        }
      >
        <SeriesListaDesktop modelo={modelo} onCreate={criarSerie} />
        {drawers}
      </PageLayout>
    </SerieRitmoProvider>
  );
}

function SeriesListaDesktop({ modelo, onCreate }: { modelo: SeriesListaModelo; onCreate: () => void }) {
  const rolagem = useScrollMemory('criaki:series:lista', modelo.status === 'ready');

  return (
    <div ref={rolagem} className="stack-lg">
      {!modelo.filtros.busca.trim() && (
        <>
          <ClubesSecao grande colapsavel />
          <PreferenciasSeries preferencias={modelo.preferencias} />
        </>
      )}

      <QueryViewState
        status={modelo.status}
        onRetry={modelo.tentarDeNovo}
        skeletonCount={6}
        skeletonVariant="card"
        emptyIcon={<Layers className="h-8 w-8" />}
        emptyTitle="Nenhuma série criada"
        emptyDescription="Crie a primeira série para organizar conteúdos recorrentes."
        emptyAction={
          <AppButton variant="secondary" leftIcon={<Plus className="h-4 w-4" />} onClick={onCreate}>
            Criar série
          </AppButton>
        }
      >
        <ResultadoDaLista modelo={modelo} />
      </QueryViewState>
    </div>
  );
}
