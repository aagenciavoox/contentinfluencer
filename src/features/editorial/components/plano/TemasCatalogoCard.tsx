import { useMemo, useState } from 'react';
import { creationUrlForTema } from '../../../contents/lib/temaFilter';
import { useNavigate } from 'react-router-dom';
import { Check, ExternalLink, GitMerge, Pencil, Search, Tag, Trash2, X } from 'lucide-react';
import { ConfirmModal } from '../../../../components/feedback/modals/ConfirmModal';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { SelectField } from '../../../../components/ui/SelectField';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { useAppContext } from '../../../../context/AppContext';
import {
  chaveTema,
  estatisticasDeTemas,
  normalizarNomeTema,
  temasSemelhantes,
  type EstatisticaTema,
} from '../../../contents/lib/temas';
import type { Tema } from '../../../../lib/databaseTypes';

/**
 * Catálogo de temas dentro de Direção Editorial (Identidade).
 * Permite buscar, filtrar temas sem uso, renomear inline, mesclar A -> B com confirmação,
 * excluir temas sem uso e abrir os conteúdos filtrados em /criacao?tab=todos&temas=<id>.
 */
export function TemasCatalogoCard() {
  const { state, dispatch } = useAppContext();
  const navigate = useNavigate();

  const [busca, setBusca] = useState('');
  const [somenteSemUso, setSomenteSemUso] = useState(false);

  // Estado de renomeação inline
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nomeRascunho, setNomeRascunho] = useState('');

  // Estado de mesclagem A -> B
  const [mesclandoOrigem, setMesclandoOrigem] = useState<EstatisticaTema<Tema> | null>(null);
  const [destinoId, setDestinoId] = useState<string>('');
  const [confirmarMescla, setConfirmarMescla] = useState(false);

  // Estado de exclusão segura (somente sem uso)
  const [excluindoTema, setExcluindoTema] = useState<EstatisticaTema<Tema> | null>(null);

  const estatisticas = useMemo(
    () => estatisticasDeTemas(state.temas, state.contents, 'uso'),
    [state.temas, state.contents],
  );

  const totalSemUso = useMemo(
    () => estatisticas.filter(item => item.semUso).length,
    [estatisticas],
  );

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    return estatisticas.filter(item => {
      if (somenteSemUso && !item.semUso) return false;
      if (!termo) return true;
      return item.nome.toLocaleLowerCase('pt-BR').includes(termo);
    });
  }, [estatisticas, busca, somenteSemUso]);

  const semelhantesNoRename = useMemo(() => {
    if (!editandoId || !nomeRascunho.trim()) return [];
    const outros = state.temas.filter(t => t.id !== editandoId);
    return temasSemelhantes(nomeRascunho, outros).slice(0, 3);
  }, [editandoId, nomeRascunho, state.temas]);

  const conflitoExatoNoRename = useMemo(() => {
    if (!editandoId) return false;
    const chave = chaveTema(nomeRascunho);
    if (!chave) return false;
    return state.temas.some(t => t.id !== editandoId && chaveTema(t.nome) === chave);
  }, [editandoId, nomeRascunho, state.temas]);

  const iniciarRenomear = (item: EstatisticaTema<Tema>) => {
    setMesclandoOrigem(null);
    setDestinoId('');
    setEditandoId(item.temaId);
    setNomeRascunho(item.nome);
  };

  const cancelarRenomear = () => {
    setEditandoId(null);
    setNomeRascunho('');
  };

  const salvarRenomear = (item: EstatisticaTema<Tema>) => {
    const limpo = normalizarNomeTema(nomeRascunho);
    if (!limpo || conflitoExatoNoRename) return;
    if (limpo !== item.nome) {
      dispatch({
        type: 'UPDATE_TEMA',
        payload: { ...item.tema, nome: limpo },
      });
    }
    cancelarRenomear();
  };

  const iniciarMescla = (item: EstatisticaTema<Tema>) => {
    cancelarRenomear();
    const candidatos = estatisticas.filter(e => e.temaId !== item.temaId);
    const sugestoes = temasSemelhantes(item.nome, candidatos.map(c => c.tema));
    const padrao = sugestoes[0]?.tema.id ?? candidatos[0]?.temaId ?? '';
    setMesclandoOrigem(item);
    setDestinoId(padrao);
    setConfirmarMescla(false);
  };

  const cancelarMescla = () => {
    setMesclandoOrigem(null);
    setDestinoId('');
    setConfirmarMescla(false);
  };

  const destinoSelecionado = useMemo(
    () => estatisticas.find(e => e.temaId === destinoId) ?? null,
    [estatisticas, destinoId],
  );

  const opcoesDestino = useMemo(() => {
    if (!mesclandoOrigem) return [];
    return estatisticas
      .filter(e => e.temaId !== mesclandoOrigem.temaId)
      .map(e => ({
        value: e.temaId,
        label: `${e.nome} (${e.contagem})`,
      }));
  }, [estatisticas, mesclandoOrigem]);

  const mensagemConfirmacaoMescla = useMemo(() => {
    if (!mesclandoOrigem || !destinoSelecionado) return '';
    const qtd = mesclandoOrigem.contagem;
    const textoConteudos = qtd === 0
      ? 'Nenhum conteúdo ativo será alterado'
      : qtd === 1
        ? '1 conteúdo ativo será atualizado'
        : `${qtd} conteúdos ativos serão atualizados`;
    return `Mesclar "${mesclandoOrigem.nome}" em "${destinoSelecionado.nome}"? ${textoConteudos} e o tema de origem será removido.`;
  }, [mesclandoOrigem, destinoSelecionado]);

  return (
    <div id="temas-catalogo" className="scroll-mt-28">
      <Surface padding="lg" className="stack-md">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="stack-xs min-w-0">
            <Text variant="itemTitle" as="h3">Catálogo de temas</Text>
            <Text variant="meta" as="p" className="text-[var(--text-secondary)] tabular-nums">
              {estatisticas.length === 0
                ? 'Os temas aparecem aqui conforme você os usa nos conteúdos.'
                : `${estatisticas.length} ${estatisticas.length === 1 ? 'tema' : 'temas'} · ${totalSemUso} sem uso`}
            </Text>
          </div>
        </div>

        {estatisticas.length === 0 ? (
          <EmptyState
            icon={<Tag className="h-8 w-8" />}
            title="Nenhum tema no catálogo"
            description="Adicione temas nos seus roteiros e ideias para organizá-los e evitar duplicações aqui."
          />
        ) : (
          <div className="stack-md">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[12rem]">
                <label htmlFor="temas-catalogo-busca" className="sr-only">
                  Buscar tema
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]"
                  aria-hidden
                />
                <input
                  id="temas-catalogo-busca"
                  type="text"
                  value={busca}
                  onChange={e => setBusca(e.target.value)}
                  placeholder="Buscar tema..."
                  className="input w-full pl-9"
                />
              </div>

              <AppButton
                variant={somenteSemUso ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setSomenteSemUso(prev => !prev)}
                aria-pressed={somenteSemUso}
              >
                Sem uso ({totalSemUso})
              </AppButton>
            </div>

            {filtrados.length === 0 ? (
              <Text variant="secondary" as="p" className="py-4 text-center text-[var(--text-tertiary)]">
                Nenhum tema encontrado com esse filtro.
              </Text>
            ) : (
              <div className="stack-xs">
                {filtrados.map(item => {
                  const estaEditando = editandoId === item.temaId;
                  const estaMesclando = mesclandoOrigem?.temaId === item.temaId;

                  return (
                    <div
                      key={item.temaId}
                      className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2.5 stack-xs"
                    >
                      {estaEditando ? (
                        <div className="stack-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <label htmlFor={`tema-rename-${item.temaId}`} className="sr-only">
                              Novo nome do tema
                            </label>
                            <input
                              id={`tema-rename-${item.temaId}`}
                              type="text"
                              value={nomeRascunho}
                              onChange={e => setNomeRascunho(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') salvarRenomear(item);
                                if (e.key === 'Escape') cancelarRenomear();
                              }}
                              className="input flex-1 min-w-[10rem]"
                              autoFocus
                            />
                            <div className="flex items-center gap-1.5">
                              <AppButton
                                variant="secondary"
                                size="sm"
                                leftIcon={<X className="h-3.5 w-3.5" />}
                                onClick={cancelarRenomear}
                              >
                                Cancelar
                              </AppButton>
                              <AppButton
                                variant="primary"
                                size="sm"
                                leftIcon={<Check className="h-3.5 w-3.5" />}
                                disabled={!normalizarNomeTema(nomeRascunho) || conflitoExatoNoRename}
                                onClick={() => salvarRenomear(item)}
                              >
                                Salvar
                              </AppButton>
                            </div>
                          </div>

                          {conflitoExatoNoRename ? (
                            <Text variant="meta" as="p" className="text-[var(--accent-red)]">
                              Já existe um tema com esse nome. Use Mesclar para unificar os dois.
                            </Text>
                          ) : semelhantesNoRename.length > 0 ? (
                            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                              Temas parecidos: {semelhantesNoRename.map(s => s.tema.nome).join(', ')}.
                            </Text>
                          ) : null}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => navigate(creationUrlForTema(item.temaId))}
                              className="group inline-flex min-h-10 min-w-0 items-center gap-2 rounded-[var(--radius-input)] text-left focus-visible:shadow-[var(--focus-ring)] pointer-coarse:min-h-11"
                              title={`Ver conteúdos com o tema "${item.nome}"`}
                            >
                              <Text variant="bodyStrong" as="span" className="truncate text-[var(--text-primary)] group-hover:underline">
                                {item.nome}
                              </Text>
                              <ExternalLink
                                className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100"
                                aria-hidden
                              />
                              <Badge variant={item.semUso ? 'warning' : 'neutral'} className="shrink-0 tabular-nums">
                                {item.semUso
                                  ? 'Sem uso'
                                  : `${item.contagem} ${item.contagem === 1 ? 'conteúdo' : 'conteúdos'}`}
                              </Badge>
                            </button>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <AppButton
                              variant="ghost"
                              size="sm"
                              leftIcon={<Pencil className="h-3.5 w-3.5" />}
                              onClick={() => iniciarRenomear(item)}
                            >
                              Renomear
                            </AppButton>
                            {estatisticas.length > 1 ? (
                              <AppButton
                                variant="ghost"
                                size="sm"
                                leftIcon={<GitMerge className="h-3.5 w-3.5" />}
                                onClick={() => iniciarMescla(item)}
                              >
                                Mesclar
                              </AppButton>
                            ) : null}
                            {item.semUso ? (
                              <AppButton
                                variant="ghost"
                                size="sm"
                                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                                onClick={() => setExcluindoTema(item)}
                                aria-label={`Excluir tema ${item.nome}`}
                              >
                                Excluir
                              </AppButton>
                            ) : null}
                          </div>
                        </div>
                      )}

                      {estaMesclando ? (
                        <div className="border-t border-[var(--border-subtle)] pt-2.5 stack-xs">
                          <div className="flex flex-wrap items-end gap-2">
                            <div className="flex-1 min-w-[12rem] stack-xs">
                              <label htmlFor={`tema-merge-${item.temaId}`} className="t-label text-[var(--text-secondary)]">
                                Mesclar &ldquo;{item.nome}&rdquo; em:
                              </label>
                              <SelectField
                                id={`tema-merge-${item.temaId}`}
                                value={destinoId}
                                onChange={setDestinoId}
                                options={opcoesDestino}
                                block
                              />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <AppButton variant="secondary" size="sm" onClick={cancelarMescla}>
                                Cancelar
                              </AppButton>
                              <AppButton
                                variant="primary"
                                size="sm"
                                disabled={!destinoId}
                                onClick={() => setConfirmarMescla(true)}
                              >
                                Mesclar temas
                              </AppButton>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Surface>

      <ConfirmModal
        open={Boolean(confirmarMescla && mesclandoOrigem && destinoSelecionado)}
        message={mensagemConfirmacaoMescla}
        confirmLabel="Confirmar mescla"
        cancelLabel="Cancelar"
        onConfirm={() => {
          if (mesclandoOrigem && destinoSelecionado) {
            dispatch({
              type: 'MERGE_TEMA',
              payload: { origemId: mesclandoOrigem.temaId, destinoId: destinoSelecionado.temaId },
            });
          }
          cancelarMescla();
        }}
        onCancel={() => setConfirmarMescla(false)}
      />

      <ConfirmModal
        open={Boolean(excluindoTema)}
        message={excluindoTema ? `Excluir o tema "${excluindoTema.nome}"? Ele não está vinculado a nenhum conteúdo.` : ''}
        confirmLabel="Excluir tema"
        cancelLabel="Cancelar"
        onConfirm={() => {
          if (excluindoTema) {
            dispatch({ type: 'DELETE_TEMA', payload: excluindoTema.temaId });
          }
          setExcluindoTema(null);
        }}
        onCancel={() => setExcluindoTema(null)}
      />
    </div>
  );
}
