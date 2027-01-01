import { useId, useMemo, useState, type ReactNode } from 'react';
import { Clapperboard, Palette, Plus, Type } from 'lucide-react';
import { ConfirmModal } from '../../../components/feedback/modals/ConfirmModal';
import { CollapsibleSectionHeader } from '../../../components/ui/CollapsibleSectionHeader';
import { AppButton } from '../../../components/ui/AppButton';
import { MoreMenu, type MoreMenuItem } from '../../../components/ui/MoreMenu';
import { QueryViewState } from '../../../components/ui/QueryViewState';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { useAppContext } from '../../../context/AppContext';
import { generateUUID } from '../../../utils/uuid';
import { BrandGuideItemForm } from './BrandGuideItemForm';
import {
  chaveDoItem,
  criarItemDoGuia,
  lerItensDoGuia,
  linhasDeReferencia,
  opcoesDeVinculo,
  tituloDoItem,
  type FichaDoGuia,
  type ItemDoGuia,
  type ItemVisualDoGuia,
  type TipoDeItemDoGuia,
} from '../lib/brandGuide';

export function BrandGuidePanel() {
  const { state, dispatch, domainStatus, isDomainReady, ensureDataDomains } = useAppContext();
  const [dialogo, setDialogo] = useState<{ modo: 'criar' | 'editar' | 'excluir'; item: ItemDoGuia } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const opcoesDeSerie = useMemo(() => opcoesDeVinculo(state.series), [state.series]);
  const nomesDasSeries = useMemo(() => new Map(state.series.map(serie => [serie.id, serie.name.trim()])), [state.series]);
  const itens = useMemo(() => lerItensDoGuia(state.preferences, nomesDasSeries), [state.preferences, nomesDasSeries]);
  const fichas = itens.filter(item => item.tipo === 'ficha');
  const pronto = isDomainReady('bootstrap') && isDomainReady('production');
  const comErro = domainStatus.bootstrap === 'error' || domainStatus.production === 'error';

  const editar = (item: ItemDoGuia) => setDialogo({ modo: 'editar', item });
  const criar = (tipo: TipoDeItemDoGuia) => setDialogo({ modo: 'criar', item: criarItemDoGuia(generateUUID(), tipo) });
  const fechar = () => { if (!salvando) setDialogo(null); };

  const gravar = async (item: ItemDoGuia, excluir = false) => {
    if (salvando) return;
    setSalvando(true);
    const key = chaveDoItem(item.id);
    try {
      if (excluir) {
        await dispatch({ type: 'DELETE_PREFERENCE', payload: key });
      } else {
        const value = item.tipo === 'ficha'
          ? { ...item, serieNome: nomesDasSeries.get(item.serieId) || item.serieNome }
          : item;
        await dispatch({ type: 'SET_PREFERENCE', payload: { key, value } });
      }
      setDialogo(null);
    } catch {
      // O AppContext avisa da falha. O diálogo mantém os dados para tentar de novo.
    } finally {
      setSalvando(false);
    }
  };

  const opcoesDoItem = (item: ItemDoGuia): MoreMenuItem[] => [
    { label: 'Editar', onClick: () => editar(item) },
    { label: 'Excluir', tone: 'danger', onClick: () => setDialogo({ modo: 'excluir', item }) },
  ];

  return (
    <section aria-label="Guia de Marca" className="stack-xl">
      <QueryViewState
        status={pronto ? 'ready' : comErro ? 'error' : 'loading'}
        emptyTitle="Guia de Marca"
        emptyDescription="Cadastre as referências que você usa nos seus conteúdos."
        errorMessage="Não foi possível carregar o guia de marca."
        onRetry={() => { void ensureDataDomains(['bootstrap', 'production'], { force: true }).catch(() => undefined); }}
        skeletonCount={3}
      >
        <div className="grid-form items-start">
          <GuiaRecolhivel
            title="Cores"
            count={itens.filter(item => item.tipo === 'cor').length}
            icon={<Palette className="h-4 w-4" />}
            actions={<AppButton size="sm" onClick={() => criar('cor')} leftIcon={<Plus className="h-4 w-4" />}>Nova cor</AppButton>}
          >
            <ListaVisual items={itens.filter(item => item.tipo === 'cor')} vazio="Sua paleta ainda está vazia." opcoesDoItem={opcoesDoItem} />
          </GuiaRecolhivel>
          <GuiaRecolhivel
            title="Fontes"
            count={itens.filter(item => item.tipo === 'fonte').length}
            icon={<Type className="h-4 w-4" />}
            actions={<AppButton size="sm" onClick={() => criar('fonte')} leftIcon={<Plus className="h-4 w-4" />}>Nova fonte</AppButton>}
          >
            <ListaVisual items={itens.filter(item => item.tipo === 'fonte')} vazio="Nenhuma fonte cadastrada." opcoesDoItem={opcoesDoItem} />
          </GuiaRecolhivel>
        </div>

        <GuiaRecolhivel title="Fichário de edição" icon={<Clapperboard className="h-4 w-4" />} count={fichas.length} actions={<AppButton variant="primary" onClick={() => criar('ficha')} leftIcon={<Plus className="h-4 w-4" />}>Nova ficha</AppButton>}>
          {fichas.length === 0 ? (
            <Surface variant="info" padding="lg">
              <Text variant="secondary">Crie uma ficha geral ou vincule a ficha a uma série ou quadro.</Text>
            </Surface>
          ) : (
            <div className="grid-form items-start">
              {fichas.map(ficha => {
                const titulo = tituloDoItem(ficha, nomesDasSeries);
                return (
                  <FichaCard
                    key={ficha.id}
                    ficha={ficha}
                    titulo={titulo}
                    menu={<MoreMenu size="sm" label={`Opções de ${titulo}`} items={opcoesDoItem(ficha)} />}
                  />
                );
              })}
            </div>
          )}
        </GuiaRecolhivel>
      </QueryViewState>

      {dialogo && dialogo.modo !== 'excluir' ? (
        <BrandGuideItemForm
          key={dialogo.item.id}
          item={dialogo.item}
          criando={dialogo.modo === 'criar'}
          opcoesDeSerie={opcoesDeSerie}
          salvando={salvando}
          onClose={fechar}
          onSave={item => { void gravar(item); }}
        />
      ) : null}
      {dialogo?.modo === 'excluir' ? (
        <ConfirmModal
          open
          message={`Excluir ${dialogo.item.tipo} “${tituloDoItem(dialogo.item, nomesDasSeries)}” do Guia de Marca?`}
          confirmLabel={salvando ? 'Excluindo…' : 'Excluir'}
          confirmDisabled={salvando}
          cancelDisabled={salvando}
          onCancel={fechar}
          onConfirm={() => { void gravar(dialogo.item, true); }}
        />
      ) : null}
    </section>
  );
}

function GuiaRecolhivel({ title, icon, count, actions, children }: { title: string; icon: ReactNode; count?: number; actions: ReactNode; children: ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  return (
    <Surface padding="none" variant="outlined">
      <CollapsibleSectionHeader variant="card" title={title} titleVariant="itemTitle" icon={icon} count={count} open={aberto} onToggle={() => setAberto(v => !v)} controls={id} actions={actions} />
      <div id={id} hidden={!aberto} className="p-4">{children}</div>
    </Surface>
  );
}

function ListaVisual({ items, vazio, opcoesDoItem }: {
  items: ItemVisualDoGuia[];
  vazio: string;
  opcoesDoItem: (item: ItemDoGuia) => MoreMenuItem[];
}) {
  if (!items.length) return <Text variant="secondary">{vazio}</Text>;

  return (
    <ul className="divide-y divide-[var(--border-subtle)]">
      {items.map(item => (
        <li key={item.id} className="flex items-start gap-2 py-2 first:pt-0 last:pb-0">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            {item.tipo === 'cor' ? (
              <span aria-hidden className="h-8 w-8 shrink-0 rounded-[var(--radius-input)] border border-[var(--border-color)]" style={{ backgroundColor: item.hex }} />
            ) : null}
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <Text variant="bodyStrong">{item.nome}</Text>
              {item.tipo === 'cor' ? <Text variant="meta" className="font-mono">{item.hex}</Text> : null}
              {item.notas ? <Text variant="secondary" className="whitespace-pre-wrap">{item.notas}</Text> : null}
            </div>
          </div>
          <MoreMenu size="sm" label={`Opções de ${item.nome}`} items={opcoesDoItem(item)} />
        </li>
      ))}
    </ul>
  );
}

function FichaCard({ ficha, titulo, menu }: { ficha: FichaDoGuia; titulo: string; menu: ReactNode }) {
  const referencias = [
    { titulo: 'Músicas', linhas: linhasDeReferencia(ficha.musicas) },
    { titulo: 'Efeitos', linhas: linhasDeReferencia(ficha.efeitos) },
  ];
  return (
    <Surface as="article" variant="outlined" className="min-w-0 stack-md">
      <div className="flex items-start justify-between gap-2">
        <Text variant="itemTitle" className="min-w-0 flex-1 [overflow-wrap:anywhere]">{titulo}</Text>
        {menu}
      </div>
      {referencias.map(({ titulo, linhas }) => linhas.length > 0 ? (
        <div key={titulo} className="stack-xs">
          <Text variant="label" as="h4">{titulo}</Text>
          <ul className="list-disc pl-4 [overflow-wrap:anywhere]">
            {linhas.map((linha, index) => <Text as="li" variant="secondary" key={index}>{linha}</Text>)}
          </ul>
        </div>
      ) : null)}
      {ficha.notas ? (
        <div className="stack-xs">
          <Text variant="label" as="h4">Notas de edição</Text>
          <Text variant="secondary" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{ficha.notas}</Text>
        </div>
      ) : null}
    </Surface>
  );
}
