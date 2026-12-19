import { BookmarkPlus, Calendar, ChevronDown, ListPlus, Plus } from 'lucide-react';
import { statusDaSerie } from '../../lib/statusSerie';
import { useStatusDaSerie } from '../../hooks/useStatusDaSerie';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
import { MoreMenu, type MoreMenuItem } from '../../../../components/ui/MoreMenu';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { DesktopPageHeader } from '../../../../layouts/page/DesktopPageHeader';
import { PAGE_SECTION } from '../../../../layouts/navigation/navConfig';
import { useAppContext } from '../../../../context/AppContext';
import type { Serie, SerieTipoAgrupamento, Temporada } from '../../../../lib/databaseTypes';
import { limiteRegraDeOuro } from '../../../editorial/lib/avisosEditoriais';
import { situacaoEfetiva } from '../../../editorial/lib/estadoEditorial';
import { TIPO_AGRUPAMENTO_LABEL } from '../../lib/serieAgrupamento';
import { textoDaCadencia, type TotaisDoCabecalho } from '../../lib/serieCabecalho';

function capaHttp(value: string | null | undefined) {
  const trimmed = value?.trim() ?? '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function formatarDataPausaCurta(dia: string | null | undefined): string | null {
  if (!dia) return null;
  const partes = dia.slice(0, 10).split('-');
  if (partes.length !== 3) return null;
  return `${partes[2]}/${partes[1]}`;
}

/** Selo discreto da situação operacional da série. */
function seloDaSerie(serie: Serie): { rotulo: string; variant: 'success' | 'warning' | 'neutral'; dotClass: string } {
  const situacao = situacaoEfetiva(serie);
  if (situacao === 'pausada') {
    const ate = formatarDataPausaCurta(serie.retomarEm);
    return {
      rotulo: ate ? `Pausada até ${ate}` : 'Pausada',
      variant: 'warning',
      dotClass: 'bg-[var(--warning)]',
    };
  }
  if (situacao === 'arquivada') {
    return { rotulo: 'Arquivada', variant: 'neutral', dotClass: 'bg-[var(--text-tertiary)]' };
  }
  const status = statusDaSerie(serie);
  if (status === 'rascunho') {
    return { rotulo: 'Rascunho', variant: 'warning', dotClass: 'bg-[var(--warning)]' };
  }
  return { rotulo: 'Ativa', variant: 'success', dotClass: 'bg-[var(--brand-accent-strong)]' };
}

function contagem(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

/**
 * Topo da série: capa, título, descrição, cadência e atalhos principais.
 * No celular mantém o cabeçalho compacto atual; no desktop usa DesktopPageHeader.
 */
export function SeriesDetailHeader({
  serie,
  tipo,
  ancestrais,
  temporada,
  totais,
  pilarNome,
  celular,
  onConfigure,
  onCreate,
  onBulk,
  adicionar,
}: {
  serie: Serie;
  tipo: SerieTipoAgrupamento;
  /** Do mais distante ao mais próximo. */
  ancestrais: readonly Pick<Serie, 'id' | 'name'>[];
  temporada: Temporada | null;
  totais: TotaisDoCabecalho;
  pilarNome?: string | null;
  celular: boolean;
  onConfigure: () => void;
  onCreate: () => void;
  onBulk: () => void;
  /** Na série e no quadro, temporada e quadro entram nas ações ao lado de Novo episódio. */
  adicionar?: { onEpisodio: () => void; onTemporada?: () => void; onQuadro?: () => void } | null;
}) {
  const { state } = useAppContext();
  const { pausarSerie, retomarSerie, arquivarSerie, restaurarSerie, modalAtivacao } = useStatusDaSerie();
  const descricao = (temporada?.descricao?.trim() || serie.notes?.trim()) || '';
  const selo = seloDaSerie(serie);
  const situacao = situacaoEfetiva(serie);
  const pai = ancestrais.at(-1) ?? null;
  const nome = serie.name.trim() || 'Sem nome';
  const titulo = temporada ? temporada.nome : nome;
  const capa = capaHttp(serie.capaUrl);
  const iniciais = nome.slice(0, 2).toUpperCase();
  const cadencia = textoDaCadencia(serie, tipo, limiteRegraDeOuro(state.editorial.avisos)).replace(/^Cadência: /, '');
  const depoisDaVolta = temporada ? nome : pai?.name?.trim() || '';
  const acoesSituacao: MoreMenuItem[] = situacao === 'ativa'
    ? [
      { label: 'Pausar série', onClick: () => pausarSerie(serie.id) },
      { label: 'Arquivar série', onClick: () => arquivarSerie(serie.id) },
    ]
    : situacao === 'pausada'
      ? [
        { label: 'Retomar série', onClick: () => retomarSerie(serie.id) },
        { label: 'Arquivar série', onClick: () => arquivarSerie(serie.id) },
      ]
      : [{ label: 'Restaurar série', onClick: () => restaurarSerie(serie.id) }];

  const menuMobile: MoreMenuItem[] = [
    { label: tipo === 'quadro' ? 'Editar quadro' : 'Editar série', onClick: onConfigure },
    { label: 'Criar em massa', onClick: onBulk },
    ...(adicionar?.onTemporada ? [{ label: 'Nova temporada', onClick: adicionar.onTemporada }] : []),
    ...(adicionar?.onQuadro ? [{ label: 'Novo quadro', onClick: adicionar.onQuadro }] : []),
    ...acoesSituacao,
  ];

  if (celular) {
    return (
      <div className="w-full stack-md">
        <Surface variant="outlined" padding="md" className="stack-sm">
          <div className="flex min-w-0 items-center gap-3">
            {capa ? (
              <img src={capa} alt="" className="h-12 w-12 shrink-0 rounded-[var(--radius-input)] object-cover" />
            ) : (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-input)]"
                style={{ backgroundColor: `${serie.cor || '#e11d48'}18`, color: serie.cor || '#e11d48' }}
                aria-hidden="true"
              >
                <Text variant="sectionTitle" as="span">{iniciais}</Text>
              </div>
            )}
            <div className="min-w-0 flex-1 stack-xs">
              {depoisDaVolta ? (
                <Text variant="meta" as="p" truncate className="text-[var(--text-secondary)]">
                  {depoisDaVolta}
                </Text>
              ) : null}
              <Text variant="sectionTitle" as="h1" className="text-[var(--text-primary)] leading-tight">
                {titulo}
              </Text>
              <div className="flex flex-wrap items-center gap-1.5">
                {tipo !== 'serie' ? <Badge variant="neutral">{TIPO_AGRUPAMENTO_LABEL[tipo]}</Badge> : null}
                <Badge variant={selo.variant}>{selo.rotulo}</Badge>
              </div>
            </div>
            <MoreMenu items={menuMobile} label={`Mais ações de ${titulo}`} />
          </div>

          {descricao ? (
            <details className="group border-t border-[var(--border-color)] pt-1">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 t-label text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]">
                <span>Sobre a série</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <Text variant="secondary" as="p" className="pb-2">
                {descricao}
              </Text>
            </details>
          ) : null}

          <span className="flex items-center gap-2 text-[var(--text-secondary)]">
            <Calendar className="h-4 w-4 shrink-0" aria-hidden />
            <Text variant="meta" as="span">{cadencia}</Text>
          </span>

          <AppButton
            variant="primary"
            fullWidth
            onClick={adicionar ? adicionar.onEpisodio : onCreate}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Novo episódio
          </AppButton>
        </Surface>

        <div className="stack-xs">
          <div className="flex items-baseline gap-2">
            <Text variant="sectionTitle" as="h2">Episódios</Text>
            <Text variant="meta" as="span" className="tabular-nums">· {totais.total}</Text>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={totais.ideias > 0 ? 'warning' : 'neutral'}>
              {contagem(totais.ideias, 'ideia', 'ideias')}
            </Badge>
            <Badge variant="neutral">
              {contagem(totais.roteiros, 'roteiro', 'roteiros')}
            </Badge>
            <Badge variant="neutral">
              {contagem(totais.producao, 'em produção', 'em produção')}
            </Badge>
            <Badge variant={totais.postados > 0 ? 'success' : 'neutral'}>
              {contagem(totais.postados, 'postado', 'postados')}
            </Badge>
          </div>
        </div>
        {modalAtivacao}
      </div>
    );
  }

  const menuDesktop: MoreMenuItem[] = [
    { label: tipo === 'quadro' ? 'Editar quadro' : 'Editar série', onClick: onConfigure },
    ...(adicionar?.onQuadro ? [{ label: 'Novo quadro derivado', onClick: adicionar.onQuadro }] : []),
    ...acoesSituacao,
  ];

  const identidade = (
    <div className="flex min-w-0 flex-1 items-start gap-4">
      {capa ? (
        <img src={capa} alt="" className="h-28 w-44 shrink-0 rounded-[var(--radius-card)] object-cover" />
      ) : (
        <div
          className="flex h-28 w-44 shrink-0 items-center justify-center rounded-[var(--radius-card)]"
          style={{ backgroundColor: `${serie.cor || '#e11d48'}18`, color: serie.cor || '#e11d48' }}
          aria-hidden="true"
        >
          <Text variant="sectionTitle" as="span">{iniciais}</Text>
        </div>
      )}
      <div className="min-w-0 flex-1 stack-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Text variant="pageTitle" as="h1" className="min-w-0 break-words text-[var(--text-primary)]">{titulo}</Text>
          {tipo !== 'serie' ? <Badge variant="neutral">{TIPO_AGRUPAMENTO_LABEL[tipo]}</Badge> : null}
          <Badge variant={selo.variant}>{selo.rotulo}</Badge>
          {pilarNome ? <Badge variant="neutral">{pilarNome}</Badge> : null}
        </div>
        {descricao ? (
          <Text variant="secondary" as="p" className="max-w-3xl break-words">{descricao}</Text>
        ) : null}
        <span className="flex items-center gap-2 text-[var(--text-secondary)]">
          <Calendar className="h-4 w-4 shrink-0" aria-hidden />
          <Text variant="secondary" as="span">{cadencia}</Text>
        </span>
      </div>
    </div>
  );

  const acoes = (
    <>
      <AppButton
        variant="primary"
        onClick={adicionar ? adicionar.onEpisodio : onCreate}
        leftIcon={<Plus className="h-4 w-4" />}
      >
        Novo episódio
      </AppButton>
      <AppButton
        variant="secondary"
        onClick={onBulk}
        leftIcon={<ListPlus className="h-4 w-4" />}
      >
        Criar em massa
      </AppButton>
      {adicionar?.onTemporada ? (
        <AppButton
          variant="secondary"
          onClick={adicionar.onTemporada}
          leftIcon={<BookmarkPlus className="h-4 w-4" />}
        >
          Nova temporada
        </AppButton>
      ) : null}
      <MoreMenu items={menuDesktop} label={`Mais ações de ${titulo}`} />
    </>
  );

  return (
    <div className="w-full stack-lg">
      <DesktopPageHeader
        section={PAGE_SECTION.producao}
        title={titulo}
        backLabel="Séries e quadros"
        backTo="/series"
        titleContent={identidade}
        actions={acoes}
        wrapActions
      />
      <div className="flex flex-wrap items-baseline gap-3 border-t border-[var(--border-color)] pt-[var(--space-md)]">
        <Text variant="sectionTitle" as="h2">Episódios</Text>
        <Text variant="sectionTitle" as="span" className="tabular-nums">{totais.total}</Text>
        <span className="hidden h-5 self-center border-l border-[var(--border-color)] sm:block" aria-hidden />
        <Text variant="secondary" as="p">
          {[
            contagem(totais.ideias, 'ideia', 'ideias'),
            contagem(totais.roteiros, 'roteiro', 'roteiros'),
            contagem(totais.producao, 'em produção', 'em produção'),
            contagem(totais.postados, 'postado', 'postados'),
          ].join(' · ')}
        </Text>
      </div>
      {modalAtivacao}
    </div>
  );
}
