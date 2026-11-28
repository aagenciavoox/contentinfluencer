import { useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { BottomSheetModal } from '../../../../components/feedback/modals/BottomSheetModal';
import { OverlayBody } from '../../../../components/overlays/OverlayBody';
import { OverlayFooter } from '../../../../components/overlays/OverlayFooter';
import { OverlayHeader } from '../../../../components/overlays/OverlayHeader';
import { AppButton } from '../../../../components/ui/AppButton';
import { SelectField } from '../../../../components/ui/SelectField';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { ToolbarSearchInput } from '../../../../components/ui/ToolbarSearchInput';
import { MobileSearchBar } from '../../../../mobile/components/MobileSearchBar';
import type { EstadoMarcacao } from '../../lib/selecaoEpisodios';
import {
  ETAPAS_DO_FILTRO,
  ROTULO_AGRUPAR,
  ROTULO_ORDEM,
  filtrosListaAtivos,
  textoExibindo,
  type AgruparLista,
  type FiltrosLista,
  type OrdemLista,
} from '../../lib/seriesLista';
import { CaixaMarcacao } from './SeriesAcoesEmMassa';

type Opcao = { id: string; label: string };

type Props = {
  filtros: FiltrosLista;
  onFiltros: (patch: Partial<FiltrosLista>) => void;
  onLimpar: () => void;
  agrupar: AgruparLista;
  opcoesAgrupar: readonly AgruparLista[];
  onAgrupar: (valor: AgruparLista) => void;
  ordem: OrdemLista;
  opcoesOrdem: readonly OrdemLista[];
  onOrdem: (valor: OrdemLista) => void;
  quadros: readonly Opcao[];
  contas: readonly Opcao[];
  /** Null quando a série não usa temporadas (o filtro some). */
  temporadas: readonly Opcao[] | null;
  visiveis: number;
  total: number;
  celular: boolean;
  /** Aviso curto sobre a ordem manual (ex.: indisponível ou sem setas nesta visualização). */
  avisoOrdem: string | null;
  /** Seleção em massa integrada na barra no desktop. */
  selecaoTodos?: {
    estado: EstadoMarcacao;
    rotulo: string;
    onToggle: () => void;
  } | null;
  acoes?: ReactNode;
};

function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="stack-xs min-w-0">
      <Text variant="label" as="p">{rotulo}</Text>
      {children}
    </div>
  );
}

/** Busca, filtros, agrupamento e ordem da lista da série. Só muda a apresentação. */
export function SeriesListaToolbar(props: Props) {
  const { filtros, onFiltros, onLimpar, celular, visiveis, total } = props;
  const [painel, setPainel] = useState(false);
  const ativos = filtrosListaAtivos(filtros);

  const nomeDe = (lista: readonly Opcao[] | null, id: string) => lista?.find(item => item.id === id)?.label ?? id;
  const chips: Array<{ id: string; label: string; limpar: () => void }> = [
    ...(filtros.busca.trim() ? [{ id: 'busca', label: `Busca: ${filtros.busca.trim()}`, limpar: () => onFiltros({ busca: '' }) }] : []),
    ...(filtros.etapa !== 'todas' ? [{ id: 'etapa', label: `Etapa: ${ETAPAS_DO_FILTRO.find(item => item.value === filtros.etapa)?.label}`, limpar: () => onFiltros({ etapa: 'todas' }) }] : []),
    ...(filtros.quadro !== 'todos' ? [{ id: 'quadro', label: filtros.quadro === 'sem' ? 'Sem quadro' : `Quadro: ${nomeDe(props.quadros, filtros.quadro)}`, limpar: () => onFiltros({ quadro: 'todos' }) }] : []),
    ...(filtros.conta !== 'todas' ? [{ id: 'conta', label: `Conta: ${nomeDe(props.contas, filtros.conta)}`, limpar: () => onFiltros({ conta: 'todas' }) }] : []),
    ...(filtros.temporada !== 'todas' ? [{ id: 'temporada', label: filtros.temporada === 'sem' ? 'Sem temporada' : `Temporada: ${nomeDe(props.temporadas, filtros.temporada)}`, limpar: () => onFiltros({ temporada: 'todas' }) }] : []),
  ];

  const etapa = (
    <SelectField
      ariaLabel="Etapa"
      prefix={celular ? undefined : 'Etapa:'}
      value={filtros.etapa}
      onChange={valor => onFiltros({ etapa: valor as FiltrosLista['etapa'] })}
      options={ETAPAS_DO_FILTRO.map(item => ({
        value: item.value,
        label: item.value === 'todas' ? (celular ? 'Todas as etapas' : 'Todas') : item.label,
      }))}
      selected={filtros.etapa !== 'todas'}
      block={celular}
    />
  );
  const quadro = props.quadros.length > 0 ? (
    <SelectField
      ariaLabel="Quadro"
      prefix="Quadro:"
      value={filtros.quadro}
      onChange={valor => onFiltros({ quadro: valor })}
      options={[{ value: 'todos', label: 'Todos' }, { value: 'sem', label: 'Sem quadro' }, ...props.quadros.map(item => ({ value: item.id, label: item.label }))]}
      selected={filtros.quadro !== 'todos'}
      block={celular}
    />
  ) : null;
  const conta = props.contas.length > 0 ? (
    <SelectField
      ariaLabel="Conta"
      prefix="Conta:"
      value={filtros.conta}
      onChange={valor => onFiltros({ conta: valor })}
      options={[{ value: 'todas', label: 'Todas' }, ...props.contas.map(item => ({ value: item.id, label: item.label }))]}
      selected={filtros.conta !== 'todas'}
      block={celular}
    />
  ) : null;
  const temporada = props.temporadas ? (
    <SelectField
      ariaLabel="Temporada"
      prefix="Temporada:"
      value={filtros.temporada}
      onChange={valor => onFiltros({ temporada: valor })}
      options={[{ value: 'todas', label: 'Todas' }, { value: 'sem', label: 'Sem temporada' }, ...props.temporadas.map(item => ({ value: item.id, label: item.label }))]}
      selected={filtros.temporada !== 'todas'}
      block={celular}
    />
  ) : null;
  const agrupar = props.opcoesAgrupar.length > 1 ? (
    <SelectField
      ariaLabel="Agrupar por"
      prefix={celular ? undefined : 'Agrupar:'}
      value={props.agrupar}
      onChange={valor => props.onAgrupar(valor as AgruparLista)}
      options={props.opcoesAgrupar.map(item => ({ value: item, label: ROTULO_AGRUPAR[item] }))}
      block={celular}
    />
  ) : null;
  const ordenar = (
    <SelectField
      ariaLabel="Ordenar"
      prefix={celular ? undefined : 'Ordem:'}
      value={props.ordem}
      onChange={valor => props.onOrdem(valor as OrdemLista)}
      options={props.opcoesOrdem.map(item => ({ value: item, label: ROTULO_ORDEM[item] }))}
      block={celular}
    />
  );

  const resumoMobile = (
    <div className="flex flex-wrap items-center gap-2">
      <Text variant="meta" as="span" aria-live="polite">{textoExibindo(visiveis, total)}</Text>
      {chips.map(chip => (
        <button
          key={chip.id}
          type="button"
          onClick={chip.limpar}
          className="inline-flex max-w-full items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--surface-subtle)] px-2 py-1 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] pointer-coarse:min-h-11"
          aria-label={`Remover filtro ${chip.label}`}
        >
          <Text variant="meta" as="span" className="truncate">{chip.label}</Text>
          <X className="h-3 w-3 shrink-0" aria-hidden />
        </button>
      ))}
      {ativos ? (
        <AppButton variant="ghost" size="sm" onClick={onLimpar}>Limpar filtros</AppButton>
      ) : null}
      {props.avisoOrdem ? <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">{props.avisoOrdem}</Text> : null}
    </div>
  );

  if (celular) {
    const filtrosPainelAtivos =
      (filtros.etapa !== 'todas' ? 1 : 0)
      + (filtros.quadro !== 'todos' ? 1 : 0)
      + (filtros.conta !== 'todas' ? 1 : 0)
      + (filtros.temporada !== 'todas' ? 1 : 0);

    return (
      <div className="stack-sm py-2">
        <MobileSearchBar
          value={filtros.busca}
          onChange={valor => onFiltros({ busca: valor })}
          placeholder="Buscar episódio"
          onFilterClick={() => setPainel(true)}
          filterLabel="Filtrar e organizar"
          activeFilterCount={filtrosPainelAtivos}
          rounded="tight"
        />
        {resumoMobile}
        <BottomSheetModal open={painel} onClose={() => setPainel(false)} desktopMaxW="max-w-md" ariaLabel="Filtrar e organizar">
          <OverlayHeader title="Filtrar e organizar" onClose={() => setPainel(false)} />
          <OverlayBody className="stack-md">
            <Campo rotulo="Etapa">{etapa}</Campo>
            {quadro ? <Campo rotulo="Quadro">{quadro}</Campo> : null}
            {conta ? <Campo rotulo="Conta">{conta}</Campo> : null}
            {temporada ? <Campo rotulo="Temporada">{temporada}</Campo> : null}
            {agrupar ? <Campo rotulo="Agrupar por">{agrupar}</Campo> : null}
            <Campo rotulo="Ordenar">{ordenar}</Campo>
          </OverlayBody>
          <OverlayFooter>
            {ativos ? <AppButton variant="secondary" onClick={onLimpar}>Limpar filtros</AppButton> : null}
            <AppButton variant="primary" onClick={() => setPainel(false)}>{textoExibindo(visiveis, total)}</AppButton>
          </OverlayFooter>
        </BottomSheetModal>
      </div>
    );
  }

  return (
    <Surface variant="outlined" padding="md" className="stack-md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ToolbarSearchInput
          value={filtros.busca}
          onChange={valor => onFiltros({ busca: valor })}
          placeholder="Buscar episódio por título..."
          className="min-w-56 flex-1 max-w-md"
        />

        <div className="flex flex-wrap items-center gap-2">
          {quadro}
          {temporada}
          {etapa}
          {conta}
          {props.selecaoTodos ? (
            <>
              <span className="hidden h-5 w-px bg-[var(--border-color)] xl:block" aria-hidden />
              <div className="inline-flex items-center gap-1 pl-1">
                <CaixaMarcacao
                  estado={props.selecaoTodos.estado}
                  rotulo={props.selecaoTodos.rotulo}
                  onToggle={props.selecaoTodos.onToggle}
                />
                <button
                  type="button"
                  onClick={props.selecaoTodos.onToggle}
                  className="t-meta text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] rounded-[var(--radius-sm)] px-1 py-0.5"
                >
                  Selecionar todos
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-color)] pt-3">
        <div className="flex flex-wrap items-center gap-2">
          {chips.map(chip => (
            <button
              key={chip.id}
              type="button"
              onClick={chip.limpar}
              className="inline-flex max-w-full items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--surface-subtle)] px-2 py-1 text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              aria-label={`Remover filtro ${chip.label}`}
            >
              <Text variant="meta" as="span" className="truncate">{chip.label}</Text>
              <X className="h-3 w-3 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
            </button>
          ))}
          {ativos ? (
            <button
              type="button"
              onClick={onLimpar}
              className="t-meta rounded-[var(--radius-sm)] px-2 py-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] hover:underline focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              Limpar filtros
            </button>
          ) : null}
          {props.avisoOrdem ? (
            <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">{props.avisoOrdem}</Text>
          ) : null}
          <Text variant="meta" as="span" aria-live="polite" className="tabular-nums text-[var(--text-secondary)]">
            {textoExibindo(visiveis, total)}
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {agrupar}
          {ordenar}
          {props.acoes}
        </div>
      </div>
    </Surface>
  );
}
