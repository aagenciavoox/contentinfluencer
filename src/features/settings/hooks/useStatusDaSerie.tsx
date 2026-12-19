import { useCallback, useState } from 'react';
import { ConfirmModal } from '../../../components/feedback/modals/ConfirmModal';
import { useAppContext } from '../../../context/AppContext';
import type { EstadoEditorial, Serie } from '../../../lib/databaseTypes';
import { comStatus, statusDaSerie, textoDaAtivacao, type StatusSerie } from '../lib/statusSerie';
import { modoDaSerie } from '../../editorial/lib/estadoEditorial';
import { ehQuadroNaArvore, unidadesDaRegraDeOuro } from '../../editorial/lib/regraDeOuro';
import { limiteRegraDeOuro } from '../../editorial/lib/avisosEditoriais';
import { PausarSerieDialog } from '../components/PausarSerieDialog';

function estadoAtivoDoModo(serie: Serie): EstadoEditorial {
  const modo = modoDaSerie(serie);
  if (modo === 'alternada') return 'alternada';
  if (modo === 'sob-demanda') return 'sob-demanda';
  return 'fixa';
}

/**
 * Troca o status/situação da série (ativa, pausada, arquivada, rascunho) mantendo `ativa` e `estadoEditorial` coerentes.
 * Antes de ativar, avisa quanto a série vai pedir por semana neste mês.
 * Para pausar, abre o diálogo compacto com opção por tempo indeterminado ou até uma data + aviso de conflitos.
 */
export function useStatusDaSerie() {
  const { state, dispatch } = useAppContext();
  const [ativando, setAtivando] = useState<Serie | null>(null);
  const [pausando, setPausando] = useState<Serie | null>(null);

  const gravar = useCallback((serie: Serie, status: StatusSerie) => {
    const patch = comStatus(serie, status);
    const estadoEditorial: EstadoEditorial = status === 'ativa'
      ? estadoAtivoDoModo(serie)
      : status === 'pausada'
        ? 'pausada'
        : status === 'arquivada'
          ? 'encerrada'
          : 'experimental';
    void dispatch({
      type: 'UPDATE_SERIE',
      payload: {
        ...patch,
        estadoEditorial,
        retomarEm: status === 'pausada' ? (serie.retomarEm ?? null) : null,
        updatedAt: new Date().toISOString(),
      },
    }).catch(() => undefined);
  }, [dispatch]);

  const mudarStatus = useCallback((serieId: string, status: StatusSerie) => {
    const serie = state.series.find(item => item.id === serieId);
    if (!serie || statusDaSerie(serie) === status) return;
    if (status === 'ativa') {
      setAtivando(serie);
      return;
    }
    if (status === 'pausada') {
      setPausando(serie);
      return;
    }
    gravar(serie, status);
  }, [gravar, state.series]);

  /** Ativa vira arquivada; rascunho, pausada e arquivada viram ativa (com o aviso). */
  const alternarAtiva = useCallback((serieId: string) => {
    const serie = state.series.find(item => item.id === serieId);
    if (!serie) return;
    mudarStatus(serieId, statusDaSerie(serie) === 'ativa' ? 'arquivada' : 'ativa');
  }, [mudarStatus, state.series]);

  const pausarSerie = useCallback((serieId: string) => {
    const serie = state.series.find(item => item.id === serieId);
    if (!serie) return;
    setPausando(serie);
  }, [state.series]);

  const confirmarPausa = useCallback((serie: Serie, retomarEm: string | null) => {
    void dispatch({
      type: 'UPDATE_SERIE',
      payload: {
        ...serie,
        ativa: false,
        status: 'pausada',
        estadoEditorial: 'pausada',
        retomarEm,
        updatedAt: new Date().toISOString(),
      },
    }).catch(() => undefined);
  }, [dispatch]);

  const retomarSerie = useCallback((serieId: string) => {
    const serie = state.series.find(item => item.id === serieId);
    if (!serie) return;
    gravar(serie, 'ativa');
  }, [gravar, state.series]);

  const arquivarSerie = useCallback((serieId: string) => {
    const serie = state.series.find(item => item.id === serieId);
    if (!serie) return;
    gravar(serie, 'arquivada');
  }, [gravar, state.series]);

  const restaurarSerie = useCallback((serieId: string) => {
    const serie = state.series.find(item => item.id === serieId);
    if (!serie) return;
    setAtivando(serie);
  }, [state.series]);

  const modalAtivacao = (
    <>
      <ConfirmModal
        open={Boolean(ativando)}
        message={ativando
          ? textoDaAtivacao(ativando, {
            quadro: ehQuadroNaArvore(ativando.id, state.series),
            unidades: unidadesDaRegraDeOuro(ativando.id, state.series, limiteRegraDeOuro(state.editorial.avisos)),
          })
          : ''}
        confirmLabel="Ativar"
        cancelLabel="Agora não"
        onConfirm={() => {
          if (ativando) gravar(ativando, 'ativa');
          setAtivando(null);
        }}
        onCancel={() => setAtivando(null)}
      />
      <PausarSerieDialog
        serie={pausando}
        onConfirm={retomarEm => {
          if (pausando) confirmarPausa(pausando, retomarEm);
          setPausando(null);
        }}
        onCancel={() => setPausando(null)}
      />
    </>
  );

  return {
    mudarStatus,
    alternarAtiva,
    pausarSerie,
    retomarSerie,
    arquivarSerie,
    restaurarSerie,
    modalAtivacao,
  };
}
