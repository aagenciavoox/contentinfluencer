import { createContext, useContext, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Text } from '../../../components/ui/Text';
import { useAppContext } from '../../../context/AppContext';
import { inteiroNaoNegativo } from '../../../lib/inteiro';
import { CamposDaMeta } from '../../editorial/components/plano/CamposDaMeta';
import { EditorialDrawer } from '../../editorial/components/plano/EditorialDrawer';
import { useFrequenciaDaSerie } from '../../editorial/hooks/useFrequenciaDaSerie';
import { limiteRegraDeOuro } from '../../editorial/lib/avisosEditoriais';
import { errosDaMeta, ID_META } from '../../editorial/lib/errosDaMeta';
import { rascunhoDaFrequencia, type RascunhoDaFrequencia } from '../../editorial/lib/frequenciaChip';
import { fraseDaFrequencia } from '../../editorial/lib/metaDaOnda';
import { unidadesDaRegraDeOuro } from '../../editorial/lib/regraDeOuro';

const SerieRitmoOpenerContext = createContext<((serieId: string) => void) | null>(null);

/** Disponibiliza o abridor do drawer de ritmo para os cards da lista de séries. */
export function SerieRitmoProvider({
  onOpen,
  children,
}: {
  onOpen: (serieId: string) => void;
  children: ReactNode;
}) {
  return (
    <SerieRitmoOpenerContext.Provider value={onOpen}>
      {children}
    </SerieRitmoOpenerContext.Provider>
  );
}

export function useAbrirRitmoDaSerie(): ((serieId: string) => void) | null {
  return useContext(SerieRitmoOpenerContext);
}

/**
 * Drawer lateral dedicado para editar o ritmo (frequência) de uma série
 * sem precisar abrir o formulário completo de edição.
 */
export function SerieRitmoDrawer({
  serieId,
  onClose,
}: {
  serieId: string | null;
  onClose: () => void;
}) {
  const { state, dispatch } = useAppContext();
  const { serie, editavel, texto } = useFrequenciaDaSerie(serieId);
  const open = Boolean(serieId && serie && editavel);

  const rascunhoInicial = useMemo(
    () => ({
      ...rascunhoDaFrequencia(serie ?? {}),
      minimo: serie?.frequenciaMinimo != null ? String(serie.frequenciaMinimo) : '',
      maximo: serie?.frequenciaMaximo != null ? String(serie.frequenciaMaximo) : '',
    }),
    [serie],
  );

  const [rascunho, setRascunho] = useState<RascunhoDaFrequencia & { minimo: string; maximo: string }>(rascunhoInicial);
  const [errosCampos, setErrosCampos] = useState<{
    minimo?: string;
    quantidade?: string;
    maximo?: string;
    periodo?: string;
    inicio?: string;
  } | null>(null);
  const [gravando, setGravando] = useState(false);
  const campoId = useId();

  useEffect(() => {
    if (open && serie) {
      setRascunho({
        ...rascunhoDaFrequencia(serie),
        minimo: serie.frequenciaMinimo != null ? String(serie.frequenciaMinimo) : '',
        maximo: serie.frequenciaMaximo != null ? String(serie.frequenciaMaximo) : '',
      });
      setErrosCampos(null);
    }
  }, [open, serie?.id]);

  const dirty = open && (
    rascunho.minimo !== rascunhoInicial.minimo
    || rascunho.vezes !== rascunhoInicial.vezes
    || rascunho.maximo !== rascunhoInicial.maximo
    || rascunho.unidade !== rascunhoInicial.unidade
    || rascunho.aPartirDe !== rascunhoInicial.aPartirDe
  );

  const settings = state.editorial;
  const limiteSerie = limiteRegraDeOuro(settings.avisos);
  const limiteSemanal = settings.preferencias.limiteSemanal;

  const handleSave = async () => {
    if (gravando || !serie) return;
    const unidades = unidadesDaRegraDeOuro(serie.id, state.series, limiteSerie);
    const erros = errosDaMeta({
      minimo: rascunho.minimo,
      vezes: rascunho.vezes,
      maximo: rascunho.maximo,
      unidade: rascunho.unidade,
      inicio: rascunho.aPartirDe,
      tipo: 'serie',
      unidadesDaRegra: unidades,
      comEscopos: false,
    });
    if (erros.length > 0) {
      const mapa: NonNullable<typeof errosCampos> = {};
      for (const err of erros) {
        if (err.id === ID_META.minimo && !mapa.minimo) mapa.minimo = err.mensagem;
        else if (err.id === ID_META.quantidade && !mapa.quantidade) mapa.quantidade = err.mensagem;
        else if (err.id === ID_META.maximo && !mapa.maximo) mapa.maximo = err.mensagem;
        else if (err.id === ID_META.periodo && !mapa.periodo) mapa.periodo = err.mensagem;
        else if (err.id === ID_META.inicio && !mapa.inicio) mapa.inicio = err.mensagem;
      }
      setErrosCampos(mapa);
      const primeiro = erros[0];
      const sufixo = primeiro.id === ID_META.minimo
        ? 'minimo'
        : primeiro.id === ID_META.maximo
          ? 'maximo'
          : primeiro.id === ID_META.periodo
            ? 'periodo'
            : primeiro.id === ID_META.inicio
              ? 'inicio'
              : 'quantidade';
      window.setTimeout(() => document.getElementById(`${campoId}-${sufixo}`)?.focus(), 0);
      return;
    }

    setGravando(true);
    try {
      const minimoNum = rascunho.minimo.trim() ? inteiroNaoNegativo(rascunho.minimo) : null;
      const vezesNum = rascunho.vezes.trim() ? inteiroNaoNegativo(rascunho.vezes) : null;
      const maximoNum = rascunho.maximo.trim() ? inteiroNaoNegativo(rascunho.maximo) : null;
      const temAlgum = minimoNum != null || vezesNum != null || maximoNum != null;
      await dispatch({
        type: 'UPDATE_SERIE',
        payload: {
          ...serie,
          frequenciaMinimo: minimoNum,
          frequenciaVezes: vezesNum,
          frequenciaMaximo: maximoNum,
          frequenciaUnidade: temAlgum ? rascunho.unidade : null,
          frequenciaAPartirDe: temAlgum ? (rascunho.aPartirDe || null) : null,
          frequenciaRecomendada: temAlgum
            ? fraseDaFrequencia(vezesNum ?? minimoNum ?? maximoNum, rascunho.unidade)
            : null,
          updatedAt: new Date().toISOString(),
        },
      });
      onClose();
    } catch {
      setErrosCampos({ quantidade: 'A meta não foi salva. O que você digitou continua aqui.' });
    } finally {
      setGravando(false);
    }
  };

  return (
    <EditorialDrawer
      open={open}
      escopoConta={serie?.name.trim() || 'Série'}
      secao="Ritmo"
      title="Editar ritmo da série"
      subtitle={texto ? `Ritmo atual: ${texto}` : undefined}
      dirty={dirty}
      onClose={onClose}
      onSave={() => void handleSave()}
      saveLabel="Salvar ritmo"
      canSave={!gravando}
      saving={gravando}
    >
      {open ? (
        <div className="stack-lg">
          <div className="stack-xs rounded-[var(--radius-card)] bg-[var(--surface-subtle)] p-3.5">
            <Text variant="eyebrow" as="p" className="text-[var(--text-secondary)]">
              Regras ativas da rotina
            </Text>
            <div className="stack-xs">
              <Text variant="meta" as="p" className="text-[var(--text-primary)]">
                Limite por série: até {limiteSerie} por semana
              </Text>
              <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                Meta geral: {limiteSemanal != null ? `${limiteSemanal} por semana` : 'não definida'}
              </Text>
            </div>
          </div>

          <CamposDaMeta
            idPrefix={campoId}
            minimo={rascunho.minimo}
            vezes={rascunho.vezes}
            maximo={rascunho.maximo}
            unidade={rascunho.unidade}
            inicio={rascunho.aPartirDe}
            onMinimo={minimo => {
              setErrosCampos(null);
              setRascunho(atual => ({ ...atual, minimo }));
            }}
            onVezes={vezes => {
              setErrosCampos(null);
              setRascunho(atual => ({ ...atual, vezes }));
            }}
            onMaximo={maximo => {
              setErrosCampos(null);
              setRascunho(atual => ({ ...atual, maximo }));
            }}
            onUnidade={unidade => {
              setErrosCampos(null);
              setRascunho(atual => ({ ...atual, unidade }));
            }}
            onInicio={aPartirDe => {
              setErrosCampos(null);
              setRascunho(atual => ({ ...atual, aPartirDe }));
            }}
            mostrarLegenda
            linkDaRegraDeOuro
            erros={errosCampos ?? undefined}
          />

          <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
            Quantidade vazia tira a meta e mantém a série sob demanda. Acompanhamento e regras ficam na Continuidade, no Plano do período.
          </Text>
        </div>
      ) : null}
    </EditorialDrawer>
  );
}
