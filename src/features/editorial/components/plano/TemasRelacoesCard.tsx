import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, GitBranch, Plus, Trash2 } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
import { SelectField } from '../../../../components/ui/SelectField';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { useAppContext } from '../../../../context/AppContext';
import {
  deleteContinuidadeTematica,
  deleteTemaRelacao,
  listContinuidadeTematica,
  listTemaRelacoes,
  saveContinuidadeTematica,
  saveTemaRelacao,
  updateTemaMeta,
} from '../../../../lib/db/editorialAvancado';
import type {
  CategoriaTema,
  RegraContinuidadeTematica,
  RelacaoTema,
  TipoRelacaoTema,
} from '../../lib/diversidadeTematica';

const CATEGORIAS_TEMA: Array<{ value: CategoriaTema; label: string }> = [
  { value: 'autor', label: 'Autor' },
  { value: 'livro', label: 'Livro' },
  { value: 'saga', label: 'Saga' },
  { value: 'universo', label: 'Universo' },
  { value: 'personagem', label: 'Personagem' },
  { value: 'genero', label: 'Gênero' },
  { value: 'subgenero', label: 'Subgênero' },
  { value: 'comportamento', label: 'Comportamento' },
  { value: 'jogo', label: 'Jogo' },
  { value: 'filme', label: 'Filme' },
  { value: 'serie_audiovisual', label: 'Série audiovisual' },
  { value: 'anime', label: 'Anime' },
  { value: 'evento', label: 'Evento' },
  { value: 'outro', label: 'Outro' },
];

const TIPOS_RELACAO: Array<{ value: TipoRelacaoTema; label: string }> = [
  { value: 'pertence_a', label: 'Pertence a (propaga concentração)' },
  { value: 'criado_por', label: 'Criado por (propaga concentração)' },
  { value: 'adaptacao_de', label: 'Adaptação de (propaga concentração)' },
  { value: 'relacionado_a', label: 'Relacionado a (não propaga)' },
];

export function TemasRelacoesCard() {
  const { state } = useAppContext();
  const [aberto, setAberto] = useState(false);
  const [relacoes, setRelacoes] = useState<RelacaoTema[]>([]);
  const [continuidades, setContinuidades] = useState<RegraContinuidadeTematica[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Configurar tema
  const [temaMetaId, setTemaMetaId] = useState('');
  const [categoria, setCategoria] = useState<CategoriaTema>('outro');
  const [sinonimosTxt, setSinonimosTxt] = useState('');
  const [bibItemId, setBibItemId] = useState('');

  // Nova relação
  const [origemId, setOrigemId] = useState('');
  const [destinoId, setDestinoId] = useState('');
  const [tipoRel, setTipoRel] = useState<TipoRelacaoTema>('pertence_a');

  // Nova continuidade temática
  const [contTemaId, setContTemaId] = useState('');
  const [intMin, setIntMin] = useState('7');
  const [intDes, setIntDes] = useState('14');
  const [intMax, setIntMax] = useState('30');

  const carregar = async () => {
    try {
      const [rels, conts] = await Promise.all([listTemaRelacoes(), listContinuidadeTematica()]);
      setRelacoes(rels);
      setContinuidades(conts);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar relações temáticas');
    }
  };

  useEffect(() => {
    void carregar();
  }, []);

  const nomeTema = (id: string) => state.temas.find(t => t.id === id)?.nome ?? id;

  const handleSalvarMeta = async () => {
    if (!temaMetaId) return;
    setSalvando(true);
    setErro(null);
    try {
      await updateTemaMeta(temaMetaId, {
        categoria,
        sinonimos: sinonimosTxt.split(',').map(s => s.trim()).filter(Boolean),
        bibliotecaItemId: bibItemId || null,
      });
      setSinonimosTxt('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar metadados do tema');
    } finally {
      setSalvando(false);
    }
  };

  const handleCriarRelacao = async () => {
    if (!origemId || !destinoId || origemId === destinoId) {
      setErro('Selecione dois temas distintos para vincular.');
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      await saveTemaRelacao({ temaOrigemId: origemId, temaDestinoId: destinoId, tipoRelacao: tipoRel });
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao criar relação');
    } finally {
      setSalvando(false);
    }
  };

  const handleCriarContinuidade = async () => {
    if (!contTemaId) return;
    setSalvando(true);
    setErro(null);
    try {
      await saveContinuidadeTematica({
        escopoTipo: 'tema',
        alvoId: contTemaId,
        intervaloMinDias: Number(intMin) || null,
        intervaloDesejadoDias: Number(intDes) || null,
        intervaloMaxDias: Number(intMax) || null,
        ativo: true,
      });
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar continuidade');
    } finally {
      setSalvando(false);
    }
  };

  const opcoesTemas = [
    { value: '', label: 'Selecionar tema...' },
    ...state.temas.map(t => ({ value: t.id, label: t.nome })),
  ];

  return (
    <Surface variant="outlined" className="p-4 stack-md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <GitBranch className="h-4 w-4 text-[var(--brand-accent-text)] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Text variant="itemTitle" as="h3">Relações temáticas, biblioteca e continuidade</Text>
              <Badge variant="neutral">{relacoes.length} relações</Badge>
              <Badge variant="neutral">{continuidades.length} continuidades</Badge>
            </div>
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
              Conecte autor → universo → saga → obra, defina categorias/sinônimos e intervalos de retomada.
            </Text>
          </div>
        </div>
        <AppButton
          variant="ghost"
          size="sm"
          onClick={() => setAberto(v => !v)}
          rightIcon={aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        >
          {aberto ? 'Recolher' : 'Configurar'}
        </AppButton>
      </div>

      {aberto ? (
        <div className="stack-md border-t border-[var(--border-subtle)] pt-4">
          {erro ? <Text variant="meta" as="p" className="text-[var(--danger-text)]">{erro}</Text> : null}

          <Surface variant="plain" className="p-4 stack-sm border border-[var(--border-subtle)]">
            <Text variant="itemTitle" as="h4">Categoria, sinônimos e vínculo com a biblioteca</Text>
            <div className="grid-form">
              <div className="stack-xs">
                <label className="t-label">Tema</label>
                <SelectField ariaLabel="Tema" value={temaMetaId} onChange={setTemaMetaId} options={opcoesTemas} />
              </div>
              <div className="stack-xs">
                <label className="t-label">Categoria</label>
                <SelectField ariaLabel="Categoria" value={categoria} onChange={v => setCategoria(v as CategoriaTema)} options={CATEGORIAS_TEMA} />
              </div>
              <div className="stack-xs">
                <label htmlFor="tema-sinonimos" className="t-label">Sinônimos (separados por vírgula)</label>
                <input id="tema-sinonimos" className="input" value={sinonimosTxt} onChange={e => setSinonimosTxt(e.target.value)} placeholder="Ex.: Branbran, Sanderson" />
              </div>
              <div className="stack-xs">
                <label className="t-label">Obra da biblioteca (opcional)</label>
                <SelectField
                  ariaLabel="Obra da biblioteca"
                  value={bibItemId}
                  onChange={setBibItemId}
                  options={[{ value: '', label: 'Sem vínculo direto' }, ...state.bibliotecaItems.slice(0, 150).map(b => ({ value: b.id, label: b.titulo }))]}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <AppButton variant="secondary" size="sm" disabled={salvando || !temaMetaId} onClick={handleSalvarMeta}>
                Salvar tema
              </AppButton>
            </div>
          </Surface>

          <Surface variant="plain" className="p-4 stack-sm border border-[var(--border-subtle)]">
            <Text variant="itemTitle" as="h4">Relações entre temas</Text>
            <div className="grid-form">
              <div className="stack-xs">
                <label className="t-label">Origem</label>
                <SelectField ariaLabel="Tema origem" value={origemId} onChange={setOrigemId} options={opcoesTemas} />
              </div>
              <div className="stack-xs">
                <label className="t-label">Tipo de relação</label>
                <SelectField ariaLabel="Tipo de relação" value={tipoRel} onChange={v => setTipoRel(v as TipoRelacaoTema)} options={TIPOS_RELACAO} />
              </div>
              <div className="stack-xs">
                <label className="t-label">Destino</label>
                <SelectField ariaLabel="Tema destino" value={destinoId} onChange={setDestinoId} options={opcoesTemas} />
              </div>
            </div>
            <div className="flex justify-end">
              <AppButton variant="secondary" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} disabled={salvando} onClick={handleCriarRelacao}>
                Vincular relação
              </AppButton>
            </div>
            {relacoes.length > 0 ? (
              <div className="stack-xs pt-2">
                {relacoes.map(r => (
                  <div key={r.id} className="flex items-center justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-subtle)] px-3 py-1.5">
                    <Text variant="meta" as="span">
                      {nomeTema(r.temaOrigemId)} → <strong>{r.tipoRelacao}</strong> → {nomeTema(r.temaDestinoId)}
                    </Text>
                    {r.id ? (
                      <AppButton variant="ghost" size="sm" aria-label="Remover relação" onClick={() => void deleteTemaRelacao(r.id!).then(carregar)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </AppButton>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </Surface>

          <Surface variant="plain" className="p-4 stack-sm border border-[var(--border-subtle)]">
            <Text variant="itemTitle" as="h4">Continuidade temática (oportunidades de retomada)</Text>
            <div className="grid-form">
              <div className="stack-xs">
                <label className="t-label">Tema estratégico</label>
                <SelectField ariaLabel="Tema estratégico" value={contTemaId} onChange={setContTemaId} options={opcoesTemas} />
              </div>
              <div className="stack-xs">
                <label htmlFor="cont-min" className="t-label">Mínimo (dias)</label>
                <input id="cont-min" type="number" min={0} className="input" value={intMin} onChange={e => setIntMin(e.target.value)} />
              </div>
              <div className="stack-xs">
                <label htmlFor="cont-des" className="t-label">Desejado (dias)</label>
                <input id="cont-des" type="number" min={1} className="input" value={intDes} onChange={e => setIntDes(e.target.value)} />
              </div>
              <div className="stack-xs">
                <label htmlFor="cont-max" className="t-label">Máximo referência (dias)</label>
                <input id="cont-max" type="number" min={1} className="input" value={intMax} onChange={e => setIntMax(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end">
              <AppButton variant="secondary" size="sm" disabled={salvando || !contTemaId} onClick={handleCriarContinuidade}>
                Adicionar regra
              </AppButton>
            </div>
            {continuidades.length > 0 ? (
              <div className="stack-xs pt-2">
                {continuidades.map(c => (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-subtle)] px-3 py-1.5">
                    <Text variant="meta" as="span">
                      {nomeTema(c.alvoId)} · mín {c.intervaloMinDias ?? '—'}d · desejado {c.intervaloDesejadoDias ?? '—'}d · máx {c.intervaloMaxDias ?? '—'}d
                    </Text>
                    <AppButton variant="ghost" size="sm" aria-label="Remover continuidade" onClick={() => void deleteContinuidadeTematica(c.id).then(carregar)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </AppButton>
                  </div>
                ))}
              </div>
            ) : null}
          </Surface>
        </div>
      ) : null}
    </Surface>
  );
}
