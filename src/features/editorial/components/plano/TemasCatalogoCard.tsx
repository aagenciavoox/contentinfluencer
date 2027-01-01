import { useEffect, useMemo, useState } from 'react';
import { CollapsibleSectionHeader } from '../../../../components/ui/CollapsibleSectionHeader';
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
import { EditorialDrawer } from './EditorialDrawer';
import { carregarMetasTemas, categoriasTema, categoriaTemaLabel, chaveBuscaTema, type MetaTema, EVENTO_TEMA_ABRIR, EVENTO_TEMA_ATUALIZAR } from '../../lib/temasCatalogoUI';
import { TemaDetalhesRelacionados } from './TemasRelacoesCard';
import type { Tema } from '../../../../lib/databaseTypes';

/**
 * Catálogo de temas dentro de Direção Editorial (Identidade).
 * Permite buscar, filtrar temas sem uso, renomear inline, mesclar A -> B com confirmação,
 * excluir temas sem uso e abrir os conteúdos filtrados em /criacao?tab=todos&temas=<id>.
 */
export function TemasCatalogoCard() {
  const { state, dispatch } = useAppContext();
  const navigate = useNavigate();

  const [expandido, setExpandido] = useState(false);
  const [busca, setBusca] = useState('');
  const [uso, setUso] = useState('todos');
  const [categoria, setCategoria] = useState('todos');
  const [ordem, setOrdem] = useState('uso');
  const [pagina, setPagina] = useState(1);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [painelLateral, setPainelLateral] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1280px)').matches);
  useEffect(() => {
    const consulta = window.matchMedia('(min-width: 1280px)');
    const atualizar = () => setPainelLateral(consulta.matches);
    consulta.addEventListener('change', atualizar);
    return () => consulta.removeEventListener('change', atualizar);
  }, []);
  const [metas, setMetas] = useState<Record<string, MetaTema>>({});
  const [erroMeta, setErroMeta] = useState(false);
  useEffect(() => {
    let ativo = true;
    const atualizar = () => void carregarMetasTemas().then(m => { if (ativo) { setMetas(m); setErroMeta(false); } }).catch(() => { if (ativo) setErroMeta(true); });
    atualizar();
    window.addEventListener(EVENTO_TEMA_ATUALIZAR, atualizar);
    return () => { ativo = false; window.removeEventListener(EVENTO_TEMA_ATUALIZAR, atualizar); };
  }, [state.temas.length]);

  // Estado de renomeação inline
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nomeRascunho, setNomeRascunho] = useState('');

  // Estado de mesclagem A -> B
  const [mesclandoOrigem, setMesclandoOrigem] = useState<EstatisticaTema<Tema> | null>(null);
  const [destinoId, setDestinoId] = useState<string>('');
  const [confirmarMescla, setConfirmarMescla] = useState(false);

  // Estado de exclusão segura (somente sem uso)
  const [excluindoTema, setExcluindoTema] = useState<EstatisticaTema<Tema> | null>(null);
  useEffect(() => {
    const abrir = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (!state.temas.some(t => t.id === id)) return;
      setExpandido(true);
      setSelecionado(id);
      setEditandoId(null);
      setMesclandoOrigem(null);
      document.getElementById('temas-catalogo')?.scrollIntoView({ block: 'start' });
    };
    window.addEventListener(EVENTO_TEMA_ABRIR, abrir);
    return () => window.removeEventListener(EVENTO_TEMA_ABRIR, abrir);
  }, [state.temas]);

  const estatisticas = useMemo(
    () => estatisticasDeTemas(state.temas, state.contents, 'uso'),
    [state.temas, state.contents],
  );

  const totalSemUso = useMemo(
    () => estatisticas.filter(item => item.semUso).length,
    [estatisticas],
  );

  const filtrados = useMemo(() => {
    const termo = chaveBuscaTema(busca);
    return estatisticas.filter(item => {
      const meta = metas[item.temaId];
      if (uso === 'com_uso' && item.semUso || uso === 'sem_uso' && !item.semUso) return false;
      if (categoria !== 'todos' && (meta?.categoria ?? 'sem_categoria') !== categoria) return false;
      return !termo || [item.nome, ...(meta?.sinonimos ?? [])].some(nome => chaveBuscaTema(nome).includes(termo));
    }).sort((a, b) => {
      const nome = a.nome.localeCompare(b.nome, 'pt-BR');
      if (ordem === 'nome') return nome;
      if (ordem === 'nome_desc') return -nome;
      if (ordem === 'menos_uso') return a.contagem - b.contagem || nome;
      if (ordem === 'categoria') return categoriaTemaLabel(metas[a.temaId]?.categoria).localeCompare(categoriaTemaLabel(metas[b.temaId]?.categoria), 'pt-BR') || nome;
      return b.contagem - a.contagem || nome;
    });
  }, [estatisticas, busca, uso, categoria, ordem, metas]);

  const tamanhoPagina = 12;
  const paginas = Math.max(1, Math.ceil(filtrados.length / tamanhoPagina));
  const paginaAtual = Math.min(pagina, paginas);
  const itensPagina = filtrados.slice((paginaAtual - 1) * tamanhoPagina, paginaAtual * tamanhoPagina);
  const maxUso = Math.max(1, ...estatisticas.map(t => t.contagem));
  const item = estatisticas.find(t => t.temaId === selecionado);
  const fechar = () => { setSelecionado(null); cancelarRenomear(); cancelarMescla(); };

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

  const painel = item ? (
          <div className="stack-md">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <Badge variant={item.semUso ? 'warning' : 'neutral'}>{item.contagem} conteúdos</Badge>
              <AppButton variant="secondary" size="sm" leftIcon={<ExternalLink className="h-4 w-4" />} onClick={() => navigate(creationUrlForTema(item.temaId))}>Ver na Criação</AppButton>
            </div>
            {editandoId === item.temaId ? (
              <div className="stack-sm">
                <label className="t-label" htmlFor="tema-rename">Novo nome</label>
                <input id="tema-rename" type="text" className="input w-full" value={nomeRascunho} onChange={e => setNomeRascunho(e.target.value)} onKeyDown={e => { if (e.key==='Enter') salvarRenomear(item); if (e.key==='Escape') cancelarRenomear(); }} autoFocus />
                {conflitoExatoNoRename ? <Text variant="meta" as="p" className="text-[var(--danger-text)]">Já existe um tema com esse nome. Use Mesclar.</Text> : semelhantesNoRename.length > 0 ? <Text variant="meta" as="p">Temas parecidos: {semelhantesNoRename.map(t=>t.tema.nome).join(', ')}.</Text> : null}
                <div className="flex flex-wrap gap-2"><AppButton variant="secondary" size="sm" leftIcon={<X className="h-4 w-4"/>} onClick={cancelarRenomear}>Cancelar</AppButton><AppButton variant="primary" size="sm" leftIcon={<Check className="h-4 w-4"/>} disabled={!normalizarNomeTema(nomeRascunho)||conflitoExatoNoRename} onClick={() => salvarRenomear(item)}>Salvar</AppButton></div>
              </div>
            ) : mesclandoOrigem?.temaId === item.temaId ? (
              <div className="stack-sm">
                <label className="t-label" htmlFor="tema-merge">Mesclar em</label>
                <SelectField id="tema-merge" value={destinoId} onChange={setDestinoId} options={opcoesDestino} block/>
                <div className="flex gap-2"><AppButton variant="secondary" size="sm" onClick={cancelarMescla}>Cancelar</AppButton><AppButton variant="primary" size="sm" disabled={!destinoId} onClick={() => setConfirmarMescla(true)}>Mesclar temas</AppButton></div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <AppButton variant="secondary" size="sm" leftIcon={<Pencil className="h-4 w-4"/>} onClick={() => iniciarRenomear(item)}>Renomear</AppButton>
                {estatisticas.length>1 && <AppButton variant="secondary" size="sm" leftIcon={<GitMerge className="h-4 w-4"/>} onClick={() => iniciarMescla(item)}>Mesclar</AppButton>}
                {item.semUso && <AppButton variant="ghost" size="sm" leftIcon={<Trash2 className="h-4 w-4"/>} onClick={() => setExcluindoTema(item)}>Excluir</AppButton>}
              </div>
            )}
            <TemaDetalhesRelacionados key={item.temaId} temaId={item.temaId} meta={metas[item.temaId]} metaIndisponivel={erroMeta} />
          </div>
  ) : null;

  return (
    <div id="temas-catalogo" className="scroll-mt-28">
      <div className={expandido && painelLateral && item ? "grid grid-cols-[minmax(0,1fr)_minmax(15rem,0.6fr)] items-start gap-3" : ""}>
      <Surface padding="lg" className="stack-md min-w-0">
        <CollapsibleSectionHeader title="Catálogo de temas" titleVariant="itemTitle" icon={<Tag className="h-4 w-4" />} count={estatisticas.length} open={expandido} onToggle={() => setExpandido(v => !v)} controls="temas-catalogo-corpo" />
        <div id="temas-catalogo-corpo" hidden={!expandido} className="stack-md">
        <Text variant="meta" as="p" className="text-[var(--text-secondary)] tabular-nums">{totalSemUso} sem uso</Text>
        {erroMeta && <Text variant="meta" as="p" role="alert">Não foi possível carregar categorias e sinônimos.</Text>}
        {!estatisticas.length ? (
          <EmptyState icon={<Tag className="h-8 w-8" />} title="Nenhum tema no catálogo" description="Os temas dos seus conteúdos aparecem aqui." />
        ) : (
          <div className="stack-sm">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[10rem]">
                <label htmlFor="temas-catalogo-busca" className="sr-only">Buscar tema ou sinônimo</label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" aria-hidden />
                <input id="temas-catalogo-busca" className="input w-full pl-9" type="search" value={busca} onChange={e => { setBusca(e.target.value); setPagina(1); }} placeholder="Buscar tema ou sinônimo" />
              </div>
              <SelectField ariaLabel="Filtrar categoria" value={categoria} onChange={v => { setCategoria(v); setPagina(1); }} options={[{value:'todos', label:'Todas as categorias'}, {value:'sem_categoria',label:'Sem categoria'}, ...categoriasTema]} />
              <SelectField ariaLabel="Filtrar uso" value={uso} onChange={v => {setUso(v); setPagina(1);}} options={[{value:'todos',label:'Todos os usos'},{value:'com_uso',label:'Com uso'},{value:'sem_uso',label:'Sem uso'}]} />
              <SelectField ariaLabel="Ordenar temas" value={ordem} onChange={v => {setOrdem(v); setPagina(1);}} options={[{value:'uso',label:'Mais usados'},{value:'nome',label:'Nome A–Z'},{value:'menos_uso',label:'Menos usados'},{value:'nome_desc',label:'Nome Z–A'},{value:'categoria',label:'Categoria'}]} />
            </div>
            {filtrados.length === 0 ? <div className="py-4 text-center stack-sm"><Text variant="secondary" as="p">Nenhum tema encontrado.</Text><AppButton variant="ghost" size="sm" onClick={() => {setBusca(''); setUso('todos'); setCategoria('todos'); setPagina(1);}}>Limpar filtros</AppButton></div> : (
              <>
                <table className="w-full table-fixed text-left">
                  <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    <tr><th scope="col" className="t-label w-[47%] py-2">Tema</th><th scope="col" className="t-label w-[29%] py-2 px-2">Categoria</th><th scope="col" className="t-label w-[24%] py-2">Uso</th></tr>
                  </thead>
                  <tbody>
                    {itensPagina.map(t => (
                      <tr key={t.temaId} className="border-b border-[var(--border-subtle)]">
                        <td className="py-1 pr-2">
                          <button type="button" onClick={() => setSelecionado(t.temaId)} className="w-full min-h-11 text-left break-words rounded-[var(--radius-input)] hover:underline focus-visible:shadow-[var(--focus-ring)]">
                            <Text variant="bodyStrong" as="span">{t.nome}</Text>
                          </button>
                        </td>
                        <td className="px-2 break-words"><Text variant="meta" as="span">{categoriaTemaLabel(metas[t.temaId]?.categoria)}</Text></td>
                        <td><div className="stack-xs py-1"><button type="button" className="min-h-11 w-full text-left rounded-[var(--radius-input)] hover:underline focus-visible:shadow-[var(--focus-ring)]" aria-label={`Ver ${t.contagem} conteúdos de ${t.nome} na Criação`} onClick={() => navigate(creationUrlForTema(t.temaId))}><Text variant="meta" as="span" className="tabular-nums">{t.contagem}</Text></button><div className="h-1 rounded-[var(--radius-sm)] bg-[var(--bg-hover)]" aria-hidden><div className="h-full rounded-[var(--radius-sm)] bg-[var(--brand-accent-text)]" style={{ width: (t.contagem / maxUso * 100) + '%' }} /></div></div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Text variant="meta" as="span" className="tabular-nums">{(paginaAtual - 1)*tamanhoPagina+1}–{Math.min(paginaAtual*tamanhoPagina,filtrados.length)} de {filtrados.length}</Text>
                  <div className="flex gap-2">
                    <AppButton variant="secondary" size="sm" disabled={paginaAtual<=1} onClick={() => setPagina(paginaAtual-1)}>Anterior</AppButton>
                    <AppButton variant="secondary" size="sm" disabled={paginaAtual>=paginas} onClick={() => setPagina(paginaAtual+1)}>Próxima</AppButton>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
        </div>
      </Surface>
      {expandido && painelLateral && item && <aside className="min-w-0"><Surface padding="lg" className="stack-md"><div className="flex items-center justify-between gap-2"><Text variant="sectionTitle" as="h4" className="break-words min-w-0">{item.nome}</Text><AppButton variant="ghost" size="sm" aria-label="Fechar detalhes" onClick={fechar}><X className="h-4 w-4"/></AppButton></div>{painel}</Surface></aside>}
      </div>

      {!painelLateral && <EditorialDrawer open={Boolean(item)} title={item?.nome ?? 'Tema'} secao="Catálogo de temas" onClose={fechar} dirty={Boolean(editandoId || mesclandoOrigem)} hideFooter>{painel}</EditorialDrawer>}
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
          setSelecionado(null);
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
          setSelecionado(null);
        }}
        onCancel={() => setExcluindoTema(null)}
      />
    </div>
  );
}
