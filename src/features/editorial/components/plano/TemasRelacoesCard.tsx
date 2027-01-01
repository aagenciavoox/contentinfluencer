import { useEffect, useMemo, useState } from 'react';
import { GitBranch, Pencil, Plus, Trash2 } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { CollapsibleSectionHeader } from '../../../../components/ui/CollapsibleSectionHeader';
import { SelectField } from '../../../../components/ui/SelectField';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { useAppContext } from '../../../../context/AppContext';
import {
  deleteContinuidadeTematica, deleteTemaRelacao, listContinuidadeTematica,
  listTemaRelacoes, saveContinuidadeTematica, saveTemaRelacao, updateTemaMeta,
} from '../../../../lib/db/editorialAvancado';
import type { CategoriaTema, RegraContinuidadeTematica, RelacaoTema, TipoRelacaoTema } from '../../lib/diversidadeTematica';
import { abrirTemaEditorial, atualizarTemasEditorial, categoriasTema, categoriaTemaLabel, chaveBuscaTema, EVENTO_TEMA_ATUALIZAR, type MetaTema } from '../../lib/temasCatalogoUI';

const tipos: ReadonlyArray<{value: TipoRelacaoTema; label: string}> = [
  { value: 'pertence_a', label: 'Pertence a' },
  { value: 'criado_por', label: 'Criado por' },
  { value: 'adaptacao_de', label: 'Adaptação de' },
  { value: 'relacionado_a', label: 'Relacionado a' },
];
const rotuloRelacao = (tipo: TipoRelacaoTema) => tipos.find(t => t.value === tipo)?.label ?? tipo;
const inverso: Record<TipoRelacaoTema, string> = {
  pertence_a: 'Contém',
  criado_por: 'Criou',
  adaptacao_de: 'Adaptado em',
  relacionado_a: 'Relacionado a',
};

function useRelacoesTemas() {
  const [relacoes, setRelacoes] = useState<RelacaoTema[]>([]);
  const [continuidades, setContinuidades] = useState<RegraContinuidadeTematica[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    let ativo = true;
    const carregar = () => {
      void Promise.all([listTemaRelacoes(), listContinuidadeTematica()]).then(([rs, cs]) => {
        if (ativo) { setRelacoes(rs); setContinuidades(cs); }
      }).catch(e => { if (ativo) setErro(e instanceof Error ? e.message : 'Erro ao carregar relações temáticas'); });
    };
    carregar();
    window.addEventListener(EVENTO_TEMA_ATUALIZAR, carregar);
    return () => { ativo = false; window.removeEventListener(EVENTO_TEMA_ATUALIZAR, carregar); };
  }, []);
  const executar = async (fn: () => Promise<void>) => {
    setErro(null);
    setSalvando(true);
    try {
      await fn();
      atualizarTemasEditorial();
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
      return false;
    } finally { setSalvando(false); }
  };
  return { relacoes, continuidades, erro, salvando, executar };
}

function TemaLink({ id, nome }: {id: string; nome: string}) {
  return <button type="button" onClick={() => abrirTemaEditorial(id)} className="min-h-11 w-full text-left break-words hover:underline rounded-[var(--radius-input)] focus-visible:shadow-[var(--focus-ring)]">{nome}</button>;
}

function RelacaoForm({ origemInicial = '', salvar, cancelar, salvando }: {origemInicial?: string; salvar: (rel: Omit<RelacaoTema, 'id'>) => Promise<void>; cancelar: () => void; salvando: boolean}) {
  const { state } = useAppContext();
  const [origem, setOrigem] = useState(origemInicial);
  const [destino, setDestino] = useState('');
  const [tipo, setTipo] = useState<TipoRelacaoTema>('pertence_a');
  const opcoes = [{value:'',label:'Selecionar tema…'}, ...state.temas.map(t => ({value:t.id,label:t.nome}))];
  return (
    <div className="stack-sm border-y border-[var(--border-subtle)] py-3">
      <div className="grid-form">
        <div className="stack-xs"><label className="t-label" htmlFor={'rel-origem-'+origemInicial}>Origem</label><SelectField id={'rel-origem-'+origemInicial} value={origem} onChange={setOrigem} options={opcoes} block /></div>
        <div className="stack-xs"><label className="t-label" htmlFor={'rel-tipo-'+origemInicial}>Relação</label><SelectField id={'rel-tipo-'+origemInicial} value={tipo} onChange={v => setTipo(v as TipoRelacaoTema)} options={tipos} block /></div>
        <div className="stack-xs"><label className="t-label" htmlFor={'rel-destino-'+origemInicial}>Destino</label><SelectField id={'rel-destino-'+origemInicial} value={destino} onChange={setDestino} options={opcoes.filter(t => t.value !== origem)} block /></div>
      </div>
      <Text variant="meta" as="p" className="text-[var(--text-secondary)]">{tipo === 'relacionado_a' ? 'Não propaga concentração.' : 'Propaga concentração da origem para o destino.'}</Text>
      <div className="flex gap-2 flex-wrap"><AppButton size="sm" variant="secondary" disabled={salvando} onClick={cancelar}>Cancelar</AppButton><AppButton size="sm" variant="primary" disabled={salvando || !origem || !destino || origem === destino} onClick={() => void salvar({temaOrigemId:origem,temaDestinoId:destino,tipoRelacao:tipo})}>Vincular relação</AppButton></div>
    </div>
  );
}

function ContinuidadeForm({ regra, temaId, salvar, cancelar, salvando }: {regra?: RegraContinuidadeTematica; temaId?: string; salvar:(r: Omit<RegraContinuidadeTematica,'id'> & {id?:string})=>Promise<void>; cancelar:()=>void; salvando:boolean}) {
  const {state}=useAppContext();
  const [alvo, setAlvo]=useState(regra?.alvoId ?? temaId ?? '');
  const [min,setMin]=useState(regra ? String(regra.intervaloMinDias??'') : '7');
  const [desejado,setDesejado]=useState(regra ? String(regra.intervaloDesejadoDias??'') : '14');
  const [max,setMax]=useState(regra ? String(regra.intervaloMaxDias??'') : '30');
  const nums=[min,desejado,max].map(v=>v.trim()==='' ? null : Number(v));
  const invalidos=nums.some(v=>v!==null&&(!Number.isInteger(v)||v<0)) || (nums[1]!==null && nums[1]<1) || (nums[2]!==null&&nums[2]<1)
    || (nums[0]!==null&&nums[1]!==null&&nums[0]>nums[1]) || (nums[1]!==null&&nums[2]!==null&&nums[1]>nums[2]) || (nums[0]!==null&&nums[2]!==null&&nums[0]>nums[2]);
  return <div className="stack-sm border-y border-[var(--border-subtle)] py-3">
    {!temaId && !regra && <SelectField ariaLabel="Tema estratégico" value={alvo} onChange={setAlvo} options={[{value:'',label:'Selecionar tema…'},...state.temas.map(t=>({value:t.id,label:t.nome}))]} block/>}
    <div className="grid grid-cols-3 gap-2">
      {[{nome:'Mínimo',v:min,set:setMin},{nome:'Desejado',v:desejado,set:setDesejado},{nome:'Máximo',v:max,set:setMax}].map((f,i)=><label key={f.nome} className="stack-xs min-w-0"><Text variant="label" as="span">{f.nome} (dias)</Text><input className="input w-full" type="number" min={i===0?0:1} value={f.v} onChange={e=>f.set(e.target.value)}/></label>)}
    </div>
    {invalidos && <Text variant="meta" as="p" role="alert" className="text-[var(--danger-text)]">Confira os intervalos: mínimo ≤ desejado ≤ máximo.</Text>}
    <div className="flex gap-2"><AppButton variant="secondary" size="sm" disabled={salvando} onClick={cancelar}>Cancelar</AppButton><AppButton variant="primary" size="sm" disabled={salvando||!alvo||invalidos} onClick={()=>void salvar({ ...(regra ?? {escopoTipo:'tema' as const,ativo:true}), alvoId:alvo, intervaloMinDias:nums[0], intervaloDesejadoDias:nums[1], intervaloMaxDias:nums[2] })}>Salvar</AppButton></div>
  </div>;
}

function ResumoContinuidade({c}: {c: RegraContinuidadeTematica}) {
  return <div className="stack-xs min-w-0"><Text variant="bodyStrong" as="span">{c.intervaloDesejadoDias == null ? 'Sem intervalo desejado' : 'Retomar em '+c.intervaloDesejadoDias+' dias'}</Text><Text variant="meta" as="span" className="tabular-nums text-[var(--text-secondary)]">Mín. {c.intervaloMinDias ?? '—'} · Máx. {c.intervaloMaxDias ?? '—'} dias{c.ativo===false?' · Inativa':''}{c.formato?' · '+c.formato:''}</Text></div>;
}

function MetaForm({temaId, meta, cancelar, salvar, salvando}: {temaId:string; meta:MetaTema; cancelar:()=>void; salvar:(m:MetaTema)=>Promise<void>; salvando:boolean}) {
  const {state}=useAppContext();
  const [categoria,setCategoria]=useState<CategoriaTema|null>(meta.categoria);
  const [sinonimos,setSinonimos]=useState(meta.sinonimos.join(', '));
  const [obra,setObra]=useState(meta.bibliotecaItemId??'');
  const [busca,setBusca]=useState('');
  const [pag,setPag]=useState(1);
  const filtrados=useMemo(()=>state.bibliotecaItems.filter(b=>!b.deletedAt && chaveBuscaTema(b.titulo+' '+(b.autorDiretor??'')).includes(chaveBuscaTema(busca))).sort((a,b)=>a.titulo.localeCompare(b.titulo,'pt-BR')),[state.bibliotecaItems,busca]);
  const total=Math.max(1,Math.ceil(filtrados.length/12));
  const pagina=Math.min(pag,total);
  const selecionada=state.bibliotecaItems.find(b=>b.id===obra);
  return <div className="stack-sm py-3 border-y border-[var(--border-subtle)]">
    <label className="stack-xs"><Text variant="label" as="span">Categoria</Text><SelectField ariaLabel="Categoria" value={categoria??''} onChange={v=>setCategoria(v ? v as CategoriaTema : null)} options={[{value:'',label:'Não informada'},...categoriasTema]} block/></label>
    <label className="stack-xs"><Text variant="label" as="span">Sinônimos (separados por vírgulas)</Text><input value={sinonimos} className="input w-full" onChange={e=>setSinonimos(e.target.value)}/></label>
    <div className="stack-xs"><Text variant="label" as="span">Biblioteca</Text><Text variant="bodyStrong" as="p">{selecionada?.titulo??(obra?'Obra vinculada indisponível':'Sem vínculo')}</Text>
      {obra && <AppButton variant="ghost" size="sm" onClick={()=>setObra('')}>Remover vínculo</AppButton>}
      <label className="sr-only" htmlFor={'busca-obra-'+temaId}>Buscar obra</label><input id={'busca-obra-'+temaId} className="input w-full" type="search" placeholder="Buscar título ou autor" value={busca} onChange={e=>{setBusca(e.target.value);setPag(1);}}/>
      <div className="max-h-64 overflow-auto divide-y divide-[var(--border-subtle)]">
        {filtrados.slice((pagina-1)*12,pagina*12).map(b=><button type="button" key={b.id} aria-pressed={obra===b.id} className="min-h-11 w-full py-2 px-1 text-left break-words hover:bg-[var(--bg-hover)] aria-pressed:bg-[var(--bg-hover)] focus-visible:shadow-[var(--focus-ring)]" onClick={()=>setObra(b.id)}><Text variant="bodyStrong" as="span">{b.titulo}</Text>{b.autorDiretor&&<Text variant="meta" as="span" className="block">{b.autorDiretor}</Text>}{obra===b.id&&<Text variant="meta" as="span" className="block">Selecionada</Text>}</button>)}
      </div>
      {!filtrados.length&&<Text variant="meta" as="p">Nenhuma obra encontrada.</Text>}
      <div className="flex flex-wrap justify-between items-center gap-2"><Text variant="meta" as="span">{pagina} / {total} · {filtrados.length} obras</Text><div className="flex gap-2"><AppButton variant="secondary" size="sm" disabled={pagina<=1} onClick={()=>setPag(pagina-1)}>Anterior</AppButton><AppButton variant="secondary" size="sm" disabled={pagina>=total} onClick={()=>setPag(pagina+1)}>Próxima</AppButton></div></div>
    </div>
    <div className="flex gap-2"><AppButton variant="secondary" size="sm" disabled={salvando} onClick={cancelar}>Cancelar</AppButton><AppButton variant="primary" size="sm" disabled={salvando} onClick={()=>void salvar({categoria,sinonimos:sinonimos.split(',').map(x=>x.trim()).filter(Boolean),bibliotecaItemId:obra||null})}>Salvar</AppButton></div>
  </div>;
}

export function TemaDetalhesRelacionados({temaId,meta,metaIndisponivel}: {temaId:string;meta?:MetaTema;metaIndisponivel:boolean}) {
  const {state}=useAppContext();
  const {relacoes,continuidades,erro,salvando,executar}=useRelacoesTemas();
  const [editMeta,setEditMeta]=useState(false);
  const [novaRel,setNovaRel]=useState(false);
  const [regraEdit,setRegraEdit]=useState<RegraContinuidadeTematica|'nova'|null>(null);
  const nome=(id:string)=>state.temas.find(t=>t.id===id)?.nome??'Tema indisponível';
  const rels=relacoes.filter(r=>r.temaOrigemId===temaId||r.temaDestinoId===temaId);
  const regras=continuidades.filter(c=>c.escopoTipo==='tema'&&c.alvoId===temaId);
  const obra=state.bibliotecaItems.find(b=>b.id===meta?.bibliotecaItemId);
  return <div className="stack-md">
    {erro&&<Text variant="meta" as="p" role="alert" className="text-[var(--danger-text)]">{erro}</Text>}
    <section className="stack-xs border-t border-[var(--border-subtle)] pt-3">
      <div className="flex justify-between items-center"><Text variant="itemTitle" as="h4">Dados do tema</Text><AppButton variant="ghost" size="sm" disabled={metaIndisponivel||!meta} aria-label="Editar metadados" onClick={()=>setEditMeta(true)}><Pencil className="h-4 w-4"/></AppButton></div>
      {editMeta&&meta ? <MetaForm temaId={temaId} meta={meta} cancelar={()=>setEditMeta(false)} salvando={salvando} salvar={async m=>{if(await executar(()=>updateTemaMeta(temaId,m)))setEditMeta(false);}}/> : <dl className="stack-sm"><div><dt className="t-label">Categoria</dt><dd>{categoriaTemaLabel(meta?.categoria)}</dd></div><div><dt className="t-label">Sinônimos</dt><dd className="break-words">{meta?.sinonimos.join(', ')||'Nenhum informado'}</dd></div><div><dt className="t-label">Biblioteca</dt><dd>{obra?.titulo??(meta?.bibliotecaItemId?'Obra indisponível':'Sem vínculo')}</dd></div></dl>}
    </section>
    <section className="stack-xs border-t border-[var(--border-subtle)] pt-3">
      <div className="flex justify-between items-center"><Text variant="itemTitle" as="h4">Relações · {rels.length}</Text><AppButton variant="ghost" size="sm" aria-label="Adicionar relação" onClick={()=>setNovaRel(true)}><Plus className="h-4 w-4"/></AppButton></div>
      {novaRel&&<RelacaoForm origemInicial={temaId} cancelar={()=>setNovaRel(false)} salvando={salvando} salvar={async r=>{if(await executar(()=>saveTemaRelacao(r)))setNovaRel(false);}}/>}
      {rels.length===0?<Text variant="meta" as="p">Nenhum vínculo entre temas.</Text>:rels.map(r=>{const direta=r.temaOrigemId===temaId;const outro=direta?r.temaDestinoId:r.temaOrigemId;return <div key={r.id??r.temaOrigemId+r.tipoRelacao+r.temaDestinoId} className="flex items-center gap-2 border-b border-[var(--border-subtle)]"><div className="min-w-0 flex-1"><Text variant="meta" as="p">{direta?rotuloRelacao(r.tipoRelacao):inverso[r.tipoRelacao]}</Text><TemaLink id={outro} nome={nome(outro)}/></div>{r.id&&<AppButton variant="ghost" size="sm" aria-label="Remover relação" disabled={salvando} onClick={()=>void executar(()=>deleteTemaRelacao(r.id!))}><Trash2 className="h-4 w-4"/></AppButton>}</div>;})}
    </section>
    <section className="stack-xs border-t border-[var(--border-subtle)] pt-3">
      <div className="flex justify-between items-center"><Text variant="itemTitle" as="h4">Continuidade</Text><AppButton variant="ghost" size="sm" aria-label="Adicionar continuidade" onClick={()=>setRegraEdit('nova')}><Plus className="h-4 w-4"/></AppButton></div>
      {regraEdit&&<ContinuidadeForm key={regraEdit==='nova'?'nova':regraEdit.id} temaId={temaId} regra={regraEdit==='nova'?undefined:regraEdit} cancelar={()=>setRegraEdit(null)} salvando={salvando} salvar={async r=>{if(await executar(()=>saveContinuidadeTematica(r)))setRegraEdit(null);}}/>}
      {regras.length===0?<Text variant="meta" as="p">Nenhum intervalo de retomada definido.</Text>:regras.map(c=><div key={c.id} className="flex justify-between items-center gap-2 border-b border-[var(--border-subtle)] py-2"><ResumoContinuidade c={c}/><div className="flex gap-1"><AppButton variant="ghost" size="sm" aria-label="Editar continuidade" onClick={()=>setRegraEdit(c)}><Pencil className="h-4 w-4"/></AppButton><AppButton variant="ghost" size="sm" disabled={salvando} aria-label="Remover continuidade" onClick={()=>void executar(()=>deleteContinuidadeTematica(c.id))}><Trash2 className="h-4 w-4"/></AppButton></div></div>)}
    </section>
  </div>;
}

export function TemasRelacoesCard() {
  const {state}=useAppContext();
  const {relacoes,continuidades,erro,salvando,executar}=useRelacoesTemas();
  const [aberto,setAberto]=useState(false);
  const [novaRel,setNovaRel]=useState(false);
  const [regraEdit,setRegraEdit]=useState<RegraContinuidadeTematica|'nova'|null>(null);
  const [busca,setBusca]=useState('');
  const [tipo,setTipo]=useState('todos');
  const nome=(id:string)=>state.temas.find(t=>t.id===id)?.nome??'Tema indisponível';
  const filtradas=relacoes.filter(r=>(tipo==='todos'||r.tipoRelacao===tipo)&&[nome(r.temaOrigemId),nome(r.temaDestinoId)].some(n=>chaveBuscaTema(n).includes(chaveBuscaTema(busca))));
  return <Surface variant="outlined" className="p-4 stack-md">
    <CollapsibleSectionHeader title="Relações temáticas e continuidade" titleId="temas-relacoes-titulo" controls="temas-relacoes-corpo" icon={<GitBranch className="h-4 w-4"/>} count={relacoes.length} open={aberto} onToggle={()=>setAberto(v=>!v)} variant="card"/>
    {aberto&&<div id="temas-relacoes-corpo" className="stack-md">
      {erro&&<Text variant="meta" as="p" role="alert" className="text-[var(--danger-text)]">{erro}</Text>}
      <div className="flex flex-wrap justify-between items-center gap-2"><Text variant="itemTitle" as="h4">Relações entre temas</Text><AppButton variant="secondary" size="sm" leftIcon={<Plus className="h-4 w-4"/>} onClick={()=>setNovaRel(true)}>Nova relação</AppButton></div>
      {novaRel&&<RelacaoForm salvar={async r=>{if(await executar(()=>saveTemaRelacao(r)))setNovaRel(false);}} cancelar={()=>setNovaRel(false)} salvando={salvando}/>}
      {relacoes.length>0&&<div className="flex flex-wrap gap-2"><input aria-label="Buscar origem ou destino" placeholder="Buscar origem ou destino" className="input flex-1 min-w-[10rem]" type="search" value={busca} onChange={e=>setBusca(e.target.value)}/><SelectField ariaLabel="Tipo de relação" value={tipo} onChange={setTipo} options={[{value:'todos',label:'Todas as relações'},...tipos]}/></div>}
      {filtradas.length===0?<Text variant="meta" as="p">{relacoes.length?'Nenhuma relação encontrada.':'Nenhuma relação criada.'}</Text>:<table className="w-full table-fixed text-left"><thead className="border-b border-[var(--border-subtle)]"><tr><th className="t-label w-[31%]">Origem</th><th className="t-label w-[27%]">Relação</th><th className="t-label w-[30%]">Destino</th><th className="w-[12%]"><span className="sr-only">Ações</span></th></tr></thead><tbody>{filtradas.map(r=><tr className="border-b border-[var(--border-subtle)]" key={r.id??r.temaOrigemId+r.tipoRelacao+r.temaDestinoId}><td className="pr-1"><TemaLink id={r.temaOrigemId} nome={nome(r.temaOrigemId)}/></td><td className="pr-1 break-words"><Text variant="meta" as="span">{rotuloRelacao(r.tipoRelacao)}</Text></td><td><TemaLink id={r.temaDestinoId} nome={nome(r.temaDestinoId)}/></td><td>{r.id&&<AppButton size="sm" variant="ghost" aria-label="Remover relação" disabled={salvando} onClick={()=>void executar(()=>deleteTemaRelacao(r.id!))}><Trash2 className="h-4 w-4"/></AppButton>}</td></tr>)}</tbody></table>}
      <section className="stack-sm border-t border-[var(--border-subtle)] pt-3">
        <div className="flex justify-between flex-wrap items-center gap-2"><Text variant="itemTitle" as="h4">Continuidade · {continuidades.length}</Text><AppButton variant="secondary" size="sm" leftIcon={<Plus className="h-4 w-4"/>} onClick={()=>setRegraEdit('nova')}>Nova regra</AppButton></div>
        {regraEdit&&<ContinuidadeForm key={regraEdit==='nova'?'nova':regraEdit.id} regra={regraEdit==='nova'?undefined:regraEdit} cancelar={()=>setRegraEdit(null)} salvando={salvando} salvar={async r=>{if(await executar(()=>saveContinuidadeTematica(r)))setRegraEdit(null);}}/>}
        {!continuidades.length?<Text variant="meta" as="p">Nenhuma regra de continuidade.</Text>:continuidades.map(c=><div key={c.id} className="flex flex-wrap justify-between items-center gap-2 border-b border-[var(--border-subtle)] py-2"><div className="min-w-0 flex-1 stack-xs">{c.escopoTipo==='tema'?<TemaLink id={c.alvoId} nome={nome(c.alvoId)}/>:<Text variant="bodyStrong" as="p">{c.alvoNome??c.escopoTipo}</Text>}<ResumoContinuidade c={c}/></div><div className="flex gap-1"><AppButton variant="ghost" size="sm" aria-label="Editar regra" onClick={()=>setRegraEdit(c)}><Pencil className="h-4 w-4"/></AppButton><AppButton variant="ghost" size="sm" disabled={salvando} aria-label="Remover continuidade" onClick={()=>void executar(()=>deleteContinuidadeTematica(c.id))}><Trash2 className="h-4 w-4"/></AppButton></div></div>)}
      </section>
    </div>}
  </Surface>;
}
