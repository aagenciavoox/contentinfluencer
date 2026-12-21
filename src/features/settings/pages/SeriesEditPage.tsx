import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ConfirmModal } from '../../../components/feedback/modals/ConfirmModal';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { MoreMenu, type MoreMenuItem } from '../../../components/ui/MoreMenu';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { useAppContext } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { DesktopPageHeader } from '../../../layouts/page/DesktopPageHeader';
import { returnTo } from '../../../lib/navigation/goBack';
import { PageLayout } from '../../../layouts/page/PageLayout';
import { PAGE_SECTION } from '../../../layouts/navigation/navConfig';
import type { Serie, SerieTipoAgrupamento } from '../../../lib/databaseTypes';
import { cn } from '../../../lib/utils';
import { CONFIRM } from '../../../lib/uiCopy';
import { MobileStickyActionBar } from '../../../mobile/components/MobileStickyActionBar';
import {
  aplicarFuncaoPublicada,
  conteudosParaAplicarFuncao,
  devePerguntarAplicarFuncao,
} from '../../editorial/lib/aplicarFuncao';
import { FUNCAO_LABELS, isFuncaoEditorial } from '../../editorial/lib/funcoes';
import {
  SerieEditForm,
  type SerieEditChromeState,
} from '../components/SerieEditForm';
import { SerieAvancadoSection } from '../components/SerieAvancadoSection';
import {nextFreeSerieColor, takenSerieColorKeys} from '../lib/serieColors';
import {tipoDaSerie} from '../lib/serieAgrupamento';

const TITULO_CRIAR: Record<SerieTipoAgrupamento, string> = {
  familia: 'Criar família',
  serie: 'Criar série',
  quadro: 'Criar quadro',
};

const TITULO_EDITAR: Record<SerieTipoAgrupamento, string> = {
  familia: 'Editar família',
  serie: 'Editar série',
  quadro: 'Editar quadro',
};
import {ordenarContas} from '../../contas/lib/contas';
import {FamiliaColetivaCard} from '../../editorial/components/FamiliaColetivaCard';
import {situacaoEfetiva, type SituacaoSerie} from '../../editorial/lib/estadoEditorial';
import {roteirosQueSeguemASerie, type AlteracaoDeRoteiro} from '../../editorial/lib/legendaSerie';
import {familiaTemFrequenciaColetiva} from '../../editorial/lib/regraDeOuro';
import {useStatusDaSerie} from '../hooks/useStatusDaSerie';
import {podeSerRascunho, statusDaSerie, type StatusSerie} from '../lib/statusSerie';

function formatarDataCurtaPausa(dia: string | null | undefined): string | null {
  if (!dia) return null;
  const partes = dia.slice(0, 10).split('-');
  if (partes.length !== 3) return null;
  return `${partes[2]}/${partes[1]}`;
}

function SerieEditHeaderActions({
  isCreate,
  status,
  situacao,
  rotuloSalvar,
  onPausar,
  onRetomar,
  onArquivar,
  onRestaurar,
  onRascunho,
  onDelete,
  chrome,
  apenasMenu = false,
}: {
  isCreate: boolean;
  status?: StatusSerie;
  situacao?: SituacaoSerie;
  rotuloSalvar: string;
  onPausar?: () => void;
  onRetomar?: () => void;
  onArquivar?: () => void;
  onRestaurar?: () => void;
  /** Ativa que pode voltar a rascunho (série ou quadro). */
  onRascunho?: () => void;
  onDelete?: () => void;
  chrome: SerieEditChromeState | null;
  /** Série usa Cancelar e Salvar no rodapé da ficha. O cabeçalho fica só com o menu. */
  apenasMenu?: boolean;
}) {
  const menuItems: MoreMenuItem[] = [];
  if (situacao === 'ativa') {
    if (onPausar) menuItems.push({ label: 'Pausar série', onClick: onPausar });
    if (onArquivar) menuItems.push({ label: 'Arquivar série', onClick: onArquivar });
    if (onRascunho && status === 'ativa') menuItems.push({ label: 'Voltar para rascunho', onClick: onRascunho });
  } else if (situacao === 'pausada') {
    if (onRetomar) menuItems.push({ label: 'Retomar série', onClick: onRetomar });
    if (onArquivar) menuItems.push({ label: 'Arquivar série', onClick: onArquivar });
  } else if (situacao === 'arquivada') {
    if (onRestaurar) menuItems.push({ label: 'Restaurar série', onClick: onRestaurar });
  }
  if (onDelete) {
    menuItems.push({
      label: CONFIRM.excluirSerie.confirmLabel,
      tone: 'danger' as const,
      onClick: onDelete,
    });
  }

  const menu = !isCreate && menuItems.length > 0 ? (
    <MoreMenu items={menuItems} />
  ) : null;

  if (apenasMenu) return menu;
  if (!chrome) return null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <AppButton variant="secondary" size="sm" onClick={chrome.handleCancel}>
        Cancelar
      </AppButton>
      <AppButton
        variant="primary"
        size="sm"
        onClick={chrome.handleSave}
        disabled={!chrome.canSave}
      >
        {rotuloSalvar}
      </AppButton>
      {menu}
    </div>
  );
}

export function SeriesEditPage() {
  const { state, dispatch } = useAppContext();
  const { user } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { serieId } = useParams<{ serieId: string }>();
  const [searchParams] = useSearchParams();
  const [chrome, setChrome] = useState<SerieEditChromeState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingApply, setPendingApply] = useState<Serie | null>(null);
  const [legendaPendente, setLegendaPendente] = useState<{
    serie: Serie;
    alvos: AlteracaoDeRoteiro[];
    aplicarFuncao: boolean;
  } | null>(null);

  const { pathname, search, hash } = useLocation();
  // Quadro só nasce dentro de uma série: /series/:serieId/quadros/novo.
  const criandoQuadro = pathname.endsWith('/quadros/novo');
  const isCreate = criandoQuadro || !serieId || serieId === 'nova';
  const editingSerie = useMemo(
    () => (isCreate ? null : state.series.find(serie => serie.id === serieId) ?? null),
    [isCreate, serieId, state.series],
  );
  const serieDoQuadro = criandoQuadro ? state.series.find(serie => serie.id === serieId) ?? null : null;
  const familiaPedida = searchParams.get('familia');
  const familiaInicial = !criandoQuadro && familiaPedida
    && state.series.some(serie => serie.id === familiaPedida && tipoDaSerie(serie.id, state.series) === 'familia')
    ? familiaPedida
    : null;
  const [tipoCriacao, setTipoCriacao] = useState<SerieTipoAgrupamento>(
    searchParams.get('tipo') === 'familia' ? 'familia' : 'serie',
  );
  const tipo: SerieTipoAgrupamento = editingSerie
    ? tipoDaSerie(editingSerie.id, state.series)
    : criandoQuadro
      ? 'quadro'
      : tipoCriacao;
  const quadroSemSerie = criandoQuadro
    && (!serieDoQuadro || tipoDaSerie(serieDoQuadro.id, state.series) !== 'serie');

  const atalhos = useMemo<ReadonlyArray<{ id: string; label: string }>>(() => {
    if (tipo === 'familia') return [];
    if (tipo === 'quadro') {
      return [
        { id: 'serie-identidade', label: 'Identidade' },
        { id: 'serie-contas', label: 'Contas e legendas' },
      ];
    }
    return [
      { id: 'serie-identidade', label: 'Identidade' },
      { id: 'serie-ritmo', label: 'Ritmo e metas' },
      { id: 'serie-contas', label: 'Contas e legendas' },
      { id: 'serie-quadros', label: 'Quadros e temporadas' },
    ];
  }, [tipo]);

  const [secaoAtiva, setSecaoAtiva] = useState<string>('serie-identidade');

  useEffect(() => {
    const ancora = hash.replace(/^#/, '');
    if (ancora && atalhos.some(item => item.id === ancora)) {
      setSecaoAtiva(ancora);
      window.setTimeout(() => {
        document.getElementById(ancora)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 0);
      return;
    }
    if (atalhos.length > 0) {
      setSecaoAtiva(atual => (atalhos.some(item => item.id === atual) ? atual : atalhos[0].id));
    }
  }, [atalhos, hash]);

  const rolarParaSecao = (id: string) => {
    setSecaoAtiva(id);
    const alvo = document.getElementById(id);
    if (alvo) {
      alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (window.location.hash !== `#${id}`) {
      window.history.replaceState(null, '', `${pathname}${search}#${id}`);
    }
  };

  const atalhosSecoes = atalhos.length > 1 ? (
    <nav
      aria-label="Atalhos das seções"
      className="mobile-h-scroll scrollbar-none flex items-center gap-6 pt-1"
    >
      {atalhos.map(secao => {
        const ativa = secaoAtiva === secao.id;
        return (
          <a
            key={secao.id}
            href={`#${secao.id}`}
            aria-current={ativa ? 'location' : undefined}
            onClick={event => {
              event.preventDefault();
              rolarParaSecao(secao.id);
            }}
            className={ativa
              ? 'inline-flex shrink-0 items-center py-1 pointer-coarse:min-h-11 t-label text-[var(--brand-accent-text)] transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]'
              : 'inline-flex shrink-0 items-center py-1 pointer-coarse:min-h-11 t-label text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]'}
          >
            {secao.label}
          </a>
        );
      })}
    </nav>
  ) : null;

  const contas = useMemo(() => {
    const ligadas = new Set((editingSerie?.plataformas ?? []).map(item => item.platformId));
    return ordenarContas(state.platforms.filter(platform => platform.ativo || ligadas.has(platform.id)));
  }, [editingSerie?.plataformas, state.platforms]);

  const editorialSettings = state.editorial;
  const voltarLista = () => returnTo(navigate, '/series');
  const destinoDeVolta = criandoQuadro && serieId
    ? `/series/${serieId}?aba=quadros`
    : familiaInicial || isCreate || !serieId
      ? '/series'
      : `/series/${serieId}`;
  const voltar = () => returnTo(navigate, destinoDeVolta);

  const alteracoesDeLegenda = (serie: Serie) => {
    const anterior = state.series.find(item => item.id === serie.id);
    if (!anterior) return [];
    return roteirosQueSeguemASerie({
      serieId: serie.id,
      anterior,
      nova: serie,
      contents: state.contents,
    });
  };

  const persistSerie = async (serie: Serie, aplicar: boolean, alvosLegenda: AlteracaoDeRoteiro[] = []) => {
    const payload = {...serie, userId: serie.userId || user?.id || ''};
    const exists = state.series.find(item => item.id === payload.id);

    try {
      if (exists) {
        await dispatch({type: 'UPDATE_SERIE', payload});
      } else {
        await dispatch({type: 'ADD_SERIE', payload});
      }

      if (aplicar && isFuncaoEditorial(payload.funcaoPadrao)) {
        const funcao = payload.funcaoPadrao;
        for (const content of conteudosParaAplicarFuncao(state.contents, payload.id)) {
          await dispatch({
            type: 'UPDATE_CONTENT',
            payload: aplicarFuncaoPublicada(content, funcao),
          });
        }
      }

      for (const alvo of alvosLegenda) {
        const content = state.contents.find(item => item.id === alvo.contentId);
        if (!content) continue;
        await dispatch({
          type: 'UPDATE_CONTENT',
          payload: { ...content, legendaBase: alvo.legendaBase, plataformas: alvo.publicacoes },
        });
      }
    } catch {
      // O aviso de erro já saiu. A página fica aberta com a edição.
      return;
    }

    setPendingApply(null);
    setLegendaPendente(null);
    // Quadro novo volta para a série. Família volta para a lista: ela agrupa séries, não episódios.
    // Substitui o formulário: o voltar do mouse não reabre a tela que acabou de ser salva.
    if (!exists && tipo === 'quadro' && payload.parentId) navigate(`/series/${payload.parentId}?aba=quadros`, { replace: true });
    else if (tipo === 'familia') navigate('/series', { replace: true });
    else navigate(`/series/${payload.id}`, { replace: true });
  };

  const seguirParaLegenda = (serie: Serie, aplicarFuncao: boolean) => {
    const alvos = alteracoesDeLegenda(serie);
    if (alvos.length > 0) {
      setPendingApply(null);
      setLegendaPendente({ serie, alvos, aplicarFuncao });
      return;
    }
    persistSerie(serie, aplicarFuncao);
  };

  const handleSave = (serie: Serie) => {
    const anterior = state.series.find(item => item.id === serie.id);
    const alvos = conteudosParaAplicarFuncao(state.contents, serie.id);
    if (devePerguntarAplicarFuncao(anterior?.funcaoPadrao, serie.funcaoPadrao, alvos.length)) {
      setPendingApply(serie);
      return;
    }
    seguirParaLegenda(serie, false);
  };

  const aplicarQuantidade = pendingApply
    ? conteudosParaAplicarFuncao(state.contents, pendingApply.id).length
    : 0;
  const aplicarMensagem = pendingApply && isFuncaoEditorial(pendingApply.funcaoPadrao)
    ? `${aplicarQuantidade === 1 ? '1 roteiro já publicado ainda usa' : `${aplicarQuantidade} roteiros já publicados ainda usam`} o objetivo herdado. Aplicar ${FUNCAO_LABELS[pendingApply.funcaoPadrao]} a ${aplicarQuantidade === 1 ? 'ele' : 'eles'}?`
    : '';

  const handleDelete = async () => {
    if (!editingSerie) return;
    try {
      await dispatch({type: 'DELETE_SERIE', payload: editingSerie.id});
    } catch {
      return;
    }
    navigate('/series', { replace: true });
  };

  const {
    mudarStatus,
    pausarSerie,
    retomarSerie,
    arquivarSerie,
    restaurarSerie,
    modalAtivacao,
  } = useStatusDaSerie();
  const situacaoAtual = editingSerie ? situacaoEfetiva(editingSerie) : undefined;
  const dataPausa = editingSerie && situacaoAtual === 'pausada'
    ? formatarDataCurtaPausa(editingSerie.retomarEm)
    : null;
  const badgeSituacao = situacaoAtual === 'pausada' ? (
    <Badge variant="warning" className="tabular-nums">
      {dataPausa ? `Pausada até ${dataPausa}` : 'Pausada'}
    </Badge>
  ) : situacaoAtual === 'arquivada' ? (
    <Badge variant="neutral">Arquivada</Badge>
  ) : null;
  const handleRascunho = editingSerie && podeSerRascunho(editingSerie)
    ? () => mudarStatus(editingSerie.id, 'rascunho')
    : undefined;

  const lastEditLabel = editingSerie?.updatedAt
    ? `Última edição ${formatDistanceToNow(new Date(editingSerie.updatedAt), {addSuffix: true, locale: ptBR})} por você.`
    : null;

  const pageTitle = isCreate ? TITULO_CRIAR[tipo] : TITULO_EDITAR[tipo];
  const pageMeta = isCreate
    ? criandoQuadro && serieDoQuadro
      ? `Dentro de ${serieDoQuadro.name}. Só o nome é necessário agora.`
      : 'Só o nome é necessário agora. O resto pode ficar para depois.'
    : editingSerie?.name || '';
  const rotuloVolta = criandoQuadro ? serieDoQuadro?.name || 'Série' : isCreate ? 'Séries e quadros' : editingSerie?.name || 'Série';

  const handleChromeChange = useCallback((next: SerieEditChromeState) => {
    setChrome(next);
  }, []);

  if ((!isCreate && !editingSerie) || (quadroSemSerie && state.isLoaded)) {
    return (
      <PageLayout>
        <div className="mx-auto max-w-3xl text-center">
          <Text variant="body" className="text-[var(--text-tertiary)]">
            {quadroSemSerie
              ? 'Quadros são criados dentro de uma série. Abra a série e use Criar quadro.'
              : 'Esta série não existe mais.'}
          </Text>
          <AppButton variant="secondary" className="mt-4" onClick={voltarLista}>
            Voltar para séries
          </AppButton>
        </div>
      </PageLayout>
    );
  }

  const formKey = editingSerie?.id || `novo:${tipo}:${criandoQuadro ? serieId : familiaInicial ?? ''}`;

  const formElement = (
    <SerieEditForm
      key={formKey}
      tipo={tipo}
      initial={editingSerie ?? {
        cor: tipo === 'quadro' && serieDoQuadro?.cor ? serieDoQuadro.cor : nextFreeSerieColor(state.series),
        tipoAgrupamento: tipo,
        // Quadro já chega dentro da série; série criada pela família já chega nela.
        parentId: criandoQuadro ? serieId ?? null : familiaInicial,
        // Quadro acompanha a meta da série até ganhar uma própria.
        ...(tipo === 'quadro' ? { frequenciaRecomendada: 'Sob demanda' } : {}),
      }}
      takenColors={[...takenSerieColorKeys(state.series, editingSerie?.id)]}
      contas={contas}
      pilares={state.pilares}
      series={state.series}
      contents={state.contents}
      usedFormatoValues={state.series.flatMap(serie => serie.formatoVisualPadrao ?? [])}
      showOpenInfoNotice={editorialSettings.openInfoNotices}
      onSave={handleSave}
      onCancel={voltar}
      onChromeChange={handleChromeChange}
      lastEditLabel={lastEditLabel}
    />
  );

  return (
    <>
      <PageLayout
        contentStack="dense"
        header={
          <DesktopPageHeader
            section={PAGE_SECTION.producao}
            backLabel={tipo === 'serie' && !isCreate ? 'Série' : rotuloVolta}
            backTo={destinoDeVolta}
            title={pageTitle}
            subtitle={tipo === 'serie' || isCreate ? pageMeta : undefined}
            titleContent={badgeSituacao ? (
              <div className="stack-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Text variant="pageTitle" as="h1">{pageTitle}</Text>
                  {badgeSituacao}
                </div>
                {(tipo === 'serie' || isCreate) && pageMeta ? (
                  <Text variant="secondary" as="p">{pageMeta}</Text>
                ) : null}
              </div>
            ) : undefined}
            rowAlign={tipo === 'serie' || isCreate ? 'start' : 'center'}
            actions={
              <SerieEditHeaderActions
                isCreate={isCreate}
                status={editingSerie ? statusDaSerie(editingSerie) : undefined}
                situacao={situacaoAtual}
                rotuloSalvar={isCreate ? TITULO_CRIAR[tipo] : 'Salvar alterações'}
                onPausar={editingSerie ? () => pausarSerie(editingSerie.id) : undefined}
                onRetomar={editingSerie ? () => retomarSerie(editingSerie.id) : undefined}
                onArquivar={editingSerie ? () => arquivarSerie(editingSerie.id) : undefined}
                onRestaurar={editingSerie ? () => restaurarSerie(editingSerie.id) : undefined}
                onRascunho={handleRascunho}
                onDelete={() => setConfirmDelete(true)}
                chrome={chrome}
                apenasMenu={tipo === 'serie'}
              />
            }
          />
        }
        navigation={atalhosSecoes}
        mobileHeader={pageMeta || !isCreate ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {pageMeta ? (
                <Text variant="meta" className="min-w-0 truncate text-[var(--text-secondary)]">
                  {pageMeta}
                </Text>
              ) : null}
              {badgeSituacao}
            </div>
            <SerieEditHeaderActions
              isCreate={isCreate}
              status={editingSerie ? statusDaSerie(editingSerie) : undefined}
              situacao={situacaoAtual}
              rotuloSalvar={isCreate ? 'Criar' : 'Salvar'}
              onPausar={editingSerie ? () => pausarSerie(editingSerie.id) : undefined}
              onRetomar={editingSerie ? () => retomarSerie(editingSerie.id) : undefined}
              onArquivar={editingSerie ? () => arquivarSerie(editingSerie.id) : undefined}
              onRestaurar={editingSerie ? () => restaurarSerie(editingSerie.id) : undefined}
              onRascunho={handleRascunho}
              onDelete={() => setConfirmDelete(true)}
              chrome={chrome}
              apenasMenu
            />
          </div>
        ) : undefined}
        mobileToolbar={atalhosSecoes}
      >
        <div className={cn('w-full stack-lg', isMobile && 'pb-24')}>
          {isCreate && !criandoQuadro ? (
            <Surface variant="outlined" padding="lg" className="stack-sm">
              <Text variant="label" as="div" className="text-[var(--text-secondary)] uppercase">
                Tipo de Agrupamento
              </Text>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  {
                    id: 'serie' as const,
                    label: 'Série',
                    desc: 'Estrutura padrão com episódios, temporadas e cadência.',
                  },
                  {
                    id: 'familia' as const,
                    label: 'Família',
                    desc: 'Grupo conceitual macro para organizar múltiplas séries.',
                  },
                ].map(item => {
                  const selecionado = tipo === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTipoCriacao(item.id)}
                      className={cn(
                        'flex flex-col gap-1 rounded-[var(--radius-input)] border p-3.5 text-left transition-all',
                        selecionado
                          ? 'border-[var(--text-primary)] bg-[var(--surface-subtle)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-primary)] hover:border-[var(--border-strong)]',
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <Text
                          variant="itemTitle"
                          as="span"
                          className="text-[var(--text-primary)]"
                        >
                          {item.label}
                        </Text>
                        <span
                          className={cn(
                            'flex h-4 w-4 items-center justify-center rounded-full border transition-colors',
                            selecionado
                              ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-primary)]'
                              : 'border-[var(--border-strong)] bg-transparent',
                          )}
                        >
                          {selecionado ? <span className="h-1.5 w-1.5 rounded-full bg-[var(--bg-primary)]" /> : null}
                        </span>
                      </div>
                      <Text variant="meta" as="span" className="text-[var(--text-secondary)]">
                        {item.desc}
                      </Text>
                    </button>
                  );
                })}
              </div>
            </Surface>
          ) : null}
          {editingSerie && tipo === 'familia' && familiaTemFrequenciaColetiva(editingSerie) ? (
            <FamiliaColetivaCard familia={editingSerie} />
          ) : null}
          {formElement}
          {editingSerie ? (
            <SerieAvancadoSection
              serie={editingSerie}
              series={state.series}
              onFluxoChange={fluxo => {
                dispatch({
                  type: 'UPDATE_SERIE',
                  payload: { ...editingSerie, fluxoProducaoPadrao: fluxo },
                });
              }}
              onConverted={() => {
                navigate('/series');
              }}
            />
          ) : null}
        </div>
      </PageLayout>
      {isMobile && chrome ? (
        <MobileStickyActionBar
          aboveBottomNav={false}
          ariaLabel="Ações da série"
          secondaryAction={{
            label: 'Cancelar',
            onClick: chrome.handleCancel,
          }}
          primaryAction={{
            label: isCreate ? 'Criar' : 'Salvar',
            onClick: chrome.handleSave,
            disabled: !chrome.canSave,
          }}
        />
      ) : null}
      {modalAtivacao}

      <ConfirmModal
        open={confirmDelete}
        message={CONFIRM.excluirSerie.message}
        confirmLabel={CONFIRM.excluirSerie.confirmLabel}
        cancelLabel={CONFIRM.excluirSerie.cancelLabel}
        onConfirm={() => {
          handleDelete();
          setConfirmDelete(false);
        }}
        onCancel={() => setConfirmDelete(false)}
      />
      <ConfirmModal
        open={Boolean(pendingApply)}
        message={aplicarMensagem}
        confirmLabel="Aplicar aos publicados"
        cancelLabel="Manter os publicados"
        onConfirm={() => pendingApply && seguirParaLegenda(pendingApply, true)}
        onCancel={() => pendingApply && seguirParaLegenda(pendingApply, false)}
      />
      <ConfirmModal
        open={Boolean(legendaPendente)}
        message={legendaPendente
          ? `${legendaPendente.alvos.length === 1 ? '1 roteiro ainda segue a legenda desta série e não foi publicado. Atualizar esse texto?' : `${legendaPendente.alvos.length} roteiros ainda seguem a legenda desta série e não foram publicados. Atualizar esses textos?`} Versões editadas à mão e publicações já feitas ficam como estão.`
          : ''}
        confirmLabel="Atualizar esses roteiros"
        cancelLabel="Só salvar a série"
        onConfirm={() => legendaPendente && persistSerie(legendaPendente.serie, legendaPendente.aplicarFuncao, legendaPendente.alvos)}
        onCancel={() => legendaPendente && persistSerie(legendaPendente.serie, legendaPendente.aplicarFuncao)}
      />
    </>
  );
}
