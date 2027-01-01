import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, Flame, Plus } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
import { Ajuda } from '../../../../components/ui/Ajuda';
import { CollapsibleSectionHeader } from '../../../../components/ui/CollapsibleSectionHeader';
import { MoreMenu } from '../../../../components/ui/MoreMenu';
import { SegmentTabs } from '../../../../components/ui/SegmentTabs';
import { intervalo } from '../../../../lib/dates';
import { SelectField } from '../../../../components/ui/SelectField';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { useAppContext } from '../../../../context/AppContext';
import { generateUUID } from '../../../../utils/uuid';
import { listFocosEditoriais, saveFocoEditorial } from '../../../../lib/db/editorialAvancado';
import {
  detectarConflitosFocos,
  type AcaoExcedenteFoco,
  type AlvoTipoFoco,
  type FocoEditorial,
  type PrioridadeFoco,
} from '../../lib/focosEditoriais';

const ALVO_OPTIONS: Array<{ value: AlvoTipoFoco; label: string }> = [
  { value: 'pilar', label: 'Pilar' },
  { value: 'familia', label: 'Família' },
  { value: 'serie', label: 'Série' },
  { value: 'quadro', label: 'Quadro' },
  { value: 'tema', label: 'Tema' },
  { value: 'livro', label: 'Livro / Obra' },
  { value: 'autor', label: 'Autor' },
  { value: 'universo', label: 'Universo' },
  { value: 'campanha', label: 'Campanha / Evento' },
];

const PRIORIDADE_OPTIONS: Array<{ value: PrioridadeFoco; label: string }> = [
  { value: 'baixa', label: 'Baixa' },
  { value: 'media', label: 'Média' },
  { value: 'alta', label: 'Alta' },
];

const ACAO_EXCEDENTE_OPTIONS: Array<{ value: AcaoExcedenteFoco; label: string }> = [
  { value: 'sinalizar', label: 'Sinalizar conflito antes de decidir' },
  { value: 'usar_vagas_existentes', label: 'Usar apenas vagas da série principal' },
  { value: 'expandir_serie_temporariamente', label: 'Expandir série temporariamente' },
  { value: 'ajustar_foco', label: 'Ajustar frequência do foco' },
];

function hojeIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function FocosTemporariosCard() {
  const { state } = useAppContext();
  const [focos, setFocos] = useState<FocoEditorial[]>([]);
  const [loading, setLoading] = useState(true);
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<'ativos' | 'futuros' | 'encerrados'>('ativos');
  const [editando, setEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const [idAtual, setIdAtual] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [alvoTipo, setAlvoTipo] = useState<AlvoTipoFoco>('quadro');
  const [alvoId, setAlvoId] = useState('');
  const [alvoNome, setAlvoNome] = useState('');
  const [inicio, setInicio] = useState(hojeIso());
  const [fim, setFim] = useState(hojeIso());
  const [prioridade, setPrioridade] = useState<PrioridadeFoco>('alta');
  const [freqDesejada, setFreqDesejada] = useState('');
  const [freqUnidade, setFreqUnidade] = useState<'semana' | 'quinzena' | 'mes'>('semana');
  const [ocupaVagaPai, setOcupaVagaPai] = useState(true);
  const [acaoExcedente, setAcaoExcedente] = useState<AcaoExcedenteFoco>('sinalizar');
  const [flexAssunto, setFlexAssunto] = useState(false);
  const [observacoes, setObservacoes] = useState('');

  const carregar = async () => {
    setLoading(true);
    try {
      setFocos(await listFocosEditoriais());
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar focos');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void carregar();
  }, []);

  const hoje = hojeIso();
  const ativos = useMemo(
    () => focos.filter(f => f.status !== 'encerrado' && f.inicio <= hoje && f.fim >= hoje),
    [focos, hoje],
  );
  const futuros = useMemo(
    () => focos.filter(f => f.status !== 'encerrado' && f.inicio > hoje),
    [focos, hoje],
  );
  const encerrados = useMemo(
    () => focos.filter(f => f.status === 'encerrado' || f.fim < hoje),
    [focos, hoje],
  );

  const rascunhoFoco: FocoEditorial | null = editando && nome.trim() && inicio && fim
    ? {
      id: idAtual ?? 'preview',
      nome: nome.trim(),
      alvoTipo,
      alvoId: alvoId || null,
      alvoNome: alvoNome || null,
      inicio,
      fim,
      status: 'ativo',
      prioridade,
      frequenciaDesejada: freqDesejada ? Number(freqDesejada) : null,
      frequenciaMinimo: freqDesejada ? Number(freqDesejada) : null,
      frequenciaUnidade: freqDesejada ? freqUnidade : null,
      ocupaVagaSeriePai: ocupaVagaPai,
      acaoExcedente,
      flexibilizarConcentracao: flexAssunto ? { ignorarAssunto: true, ignorarObra: true } : null,
      observacoes: observacoes.trim() || null,
    }
    : null;

  const conflitosPreview = useMemo(() => {
    const lista = rascunhoFoco
      ? [...focos.filter(f => f.id !== rascunhoFoco.id), rascunhoFoco]
      : focos;
    return detectarConflitosFocos({
      focos: lista,
      janela: rascunhoFoco ? { inicio: rascunhoFoco.inicio, fim: rascunhoFoco.fim } : { inicio: hoje, fim: hoje },
      series: state.series.map(s => ({
        id: s.id,
        name: s.name,
        parentId: s.parentId ?? null,
        tipoAgrupamento: s.tipoAgrupamento ?? null,
        frequenciaVezes: s.frequenciaVezes ?? null,
        frequenciaUnidade: s.frequenciaUnidade ?? null,
      })),
      capacidadeSemanal: state.editorial.preferencias?.limiteSemanal ?? null,
      pausas: state.editorial.pausas ?? [],
    });
  }, [focos, rascunhoFoco, hoje, state.series, state.editorial]);

  const opcoesObjeto = useMemo(() => {
    if (alvoTipo === 'pilar') return state.pilares.map(p => ({ value: p.id, label: p.nome }));
    if (alvoTipo === 'familia' || alvoTipo === 'serie' || alvoTipo === 'quadro') {
      return state.series
        .filter(s => !s.tipoAgrupamento || s.tipoAgrupamento === alvoTipo)
        .map(s => ({ value: s.id, label: s.name }));
    }
    if (alvoTipo === 'tema') return state.temas.map(t => ({ value: t.id, label: t.nome }));
    if (alvoTipo === 'livro') return state.bibliotecaItems.map(b => ({ value: b.id, label: b.titulo }));
    if (alvoTipo === 'campanha') return state.projetos.map(p => ({ value: p.id, label: p.nome }));
    return [];
  }, [alvoTipo, state.pilares, state.series, state.temas, state.bibliotecaItems, state.projetos]);

  const abrirNovo = () => {
    setIdAtual(null);
    setNome('');
    setAlvoTipo('quadro');
    setAlvoId('');
    setAlvoNome('');
    setInicio(hojeIso());
    setFim(hojeIso());
    setPrioridade('alta');
    setFreqDesejada('');
    setFreqUnidade('semana');
    setOcupaVagaPai(true);
    setAcaoExcedente('sinalizar');
    setFlexAssunto(false);
    setObservacoes('');
    setErro(null);
    setEditando(true);
    setAberto(true);
  };

  const handleSalvar = async () => {
    if (!nome.trim() || !inicio || !fim) {
      setErro('Informe nome, data de início e data de término.');
      return;
    }
    if (fim < inicio) {
      setErro('A data de término deve ser igual ou posterior ao início.');
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const objetoSelecionado = opcoesObjeto.find(o => o.value === alvoId);
      await saveFocoEditorial({
        id: idAtual ?? generateUUID(),
        nome: nome.trim(),
        alvoTipo,
        alvoId: alvoId || null,
        alvoNome: objetoSelecionado?.label ?? (alvoNome.trim() || null),
        inicio,
        fim,
        status: 'ativo',
        prioridade,
        frequenciaDesejada: freqDesejada ? Number(freqDesejada) : null,
        frequenciaMinimo: freqDesejada ? Number(freqDesejada) : null,
        frequenciaUnidade: freqDesejada ? freqUnidade : null,
        ocupaVagaSeriePai: ocupaVagaPai,
        acaoExcedente,
        flexibilizarConcentracao: flexAssunto ? { ignorarAssunto: true, ignorarObra: true } : null,
        observacoes: observacoes.trim() || null,
      });
      setEditando(false);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar foco');
    } finally {
      setSalvando(false);
    }
  };

  const handleStatus = async (f: FocoEditorial, novoStatus: FocoEditorial['status']) => {
    setSalvando(true);
    setErro(null);
    try {
      await saveFocoEditorial({ ...f, status: novoStatus });
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao atualizar foco');
    } finally {
      setSalvando(false);
    }
  };

  const listaAba = aba === 'ativos' ? ativos : aba === 'futuros' ? futuros : encerrados;

  return (
    <Surface variant="outlined">
      <CollapsibleSectionHeader
        title="Focos temporários"
        titleVariant="itemTitle"
        icon={<Flame className="h-4 w-4" />}
        count={loading ? undefined : `${ativos.length} vigentes`}
        open={aberto}
        onToggle={() => setAberto(v => !v)}
        controls="focos-temporarios-conteudo"
        variant="card"
        actions={
          <>
            <Ajuda rotulo="Sobre focos editoriais temporários" titulo="Focos temporários" alinhar="fim" itens={[
              'Priorize quadros, séries, temas ou campanhas durante um período, sem alterar configurações permanentes.',
              'Quadros podem usar as vagas da série principal; a frequência e os conflitos respeitam as regras editoriais existentes.',
            ]} />
            <AppButton variant="secondary" size="xs" iconOnly aria-label="Novo foco" title="Novo foco" disabled={salvando} onClick={abrirNovo}>
              <Plus className="h-4 w-4" />
            </AppButton>
          </>
        }
      />
      {erro ? <div className="px-4 py-2" role="alert"><Text variant="meta" as="p" className="text-[var(--danger-text)]">{erro}</Text></div> : null}
      {!editando && conflitosPreview.length > 0 ? (
        <div className="px-4 py-3 stack-xs border-b border-[var(--border-subtle)]" role="status">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--warning-text)]" aria-hidden />
            <Text variant="label" as="span">Conflitos vigentes</Text>
          </div>
          {conflitosPreview.map((c, idx) => <Text key={idx} variant="meta" as="p">{c.mensagem}</Text>)}
        </div>
      ) : null}
      <div id="focos-temporarios-conteudo" hidden={!aberto}>
        {aberto ? <div className="p-4 stack-md">
          {editando ? (
            <Surface variant="plain" className="p-4 stack-md border border-[var(--border-subtle)]">
              <Text variant="itemTitle" as="h4">{idAtual ? 'Editar foco temporário' : 'Novo foco temporário'}</Text>
              <div className="grid-form">
                <div className="stack-xs">
                  <label htmlFor="foco-nome" className="t-label">Nome do foco</label>
                  <input id="foco-nome" className="input" value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Especial Cosmere" />
                </div>
                <div className="stack-xs">
                  <label htmlFor="foco-tipo" className="t-label">Tipo de alvo</label>
                  <SelectField
                    ariaLabel="Tipo de alvo"
                    value={alvoTipo}
                    onChange={val => { setAlvoTipo(val as AlvoTipoFoco); setAlvoId(''); }}
                    options={ALVO_OPTIONS}
                  />
                </div>
                {opcoesObjeto.length > 0 ? (
                  <div className="stack-xs">
                    <label htmlFor="foco-obj" className="t-label">Objeto vinculado</label>
                    <SelectField
                      ariaLabel="Objeto vinculado"
                      value={alvoId}
                      onChange={setAlvoId}
                      options={[{ value: '', label: 'Selecionar...' }, ...opcoesObjeto]}
                    />
                  </div>
                ) : (
                  <div className="stack-xs">
                    <label htmlFor="foco-alvo-txt" className="t-label">Nome do autor / universo</label>
                    <input id="foco-alvo-txt" className="input" value={alvoNome} onChange={e => setAlvoNome(e.target.value)} placeholder="Ex.: Brandon Sanderson" />
                  </div>
                )}
                <div className="stack-xs">
                  <label htmlFor="foco-prio" className="t-label">Prioridade</label>
                  <SelectField
                    ariaLabel="Prioridade"
                    value={prioridade}
                    onChange={v => setPrioridade(v as PrioridadeFoco)}
                    options={PRIORIDADE_OPTIONS}
                  />
                </div>
                <div className="stack-xs">
                  <label htmlFor="foco-inicio" className="t-label">Início</label>
                  <input id="foco-inicio" type="date" className="input" value={inicio} onChange={e => setInicio(e.target.value)} />
                </div>
                <div className="stack-xs">
                  <label htmlFor="foco-fim" className="t-label">Término</label>
                  <input id="foco-fim" type="date" className="input" value={fim} onChange={e => setFim(e.target.value)} />
                </div>
                <div className="stack-xs">
                  <label htmlFor="foco-freq" className="t-label">Frequência temporária (opcional)</label>
                  <input
                    id="foco-freq"
                    type="number"
                    min={1}
                    max={14}
                    className="input"
                    value={freqDesejada}
                    onChange={e => setFreqDesejada(e.target.value)}
                    placeholder="Vazio = só prioridade"
                  />
                </div>
                <div className="stack-xs">
                  <label htmlFor="foco-unid" className="t-label">Período da frequência</label>
                  <SelectField
                    ariaLabel="Período da frequência"
                    value={freqUnidade}
                    onChange={v => setFreqUnidade(v as 'semana' | 'quinzena' | 'mes')}
                    options={[
                      { value: 'semana', label: 'Por semana' },
                      { value: 'quinzena', label: 'Por quinzena' },
                      { value: 'mes', label: 'Por mês' },
                    ]}
                  />
                </div>
              </div>

              <div className="stack-xs">
                <label className="flex items-center gap-2 t-body">
                  <input type="checkbox" checked={ocupaVagaPai} onChange={e => setOcupaVagaPai(e.target.checked)} />
                  Quadro ocupa vagas da série principal por padrão
                </label>
                <label className="flex items-center gap-2 t-body">
                  <input type="checkbox" checked={flexAssunto} onChange={e => setFlexAssunto(e.target.checked)} />
                  Flexibilizar alertas de concentração de assunto/obra durante a vigência
                </label>
              </div>

              {alvoTipo === 'quadro' && freqDesejada ? (
                <div className="stack-xs">
                  <label htmlFor="foco-exc" className="t-label">Se a frequência do foco exceder a série principal</label>
                  <SelectField
                    ariaLabel="Ação se exceder série principal"
                    value={acaoExcedente}
                    onChange={v => setAcaoExcedente(v as AcaoExcedenteFoco)}
                    options={ACAO_EXCEDENTE_OPTIONS}
                  />
                </div>
              ) : null}

              <div className="stack-xs">
                <label htmlFor="foco-obs" className="t-label">Observações</label>
                <input id="foco-obs" className="input" value={observacoes} onChange={e => setObservacoes(e.target.value)} placeholder="Opcional" />
              </div>

              {conflitosPreview.length > 0 ? (
                <Surface variant="info" className="p-3 stack-xs">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-[var(--warning-text)] shrink-0" />
                    <Text variant="label" as="span">Impacto e conflitos previstos</Text>
                  </div>
                  {conflitosPreview.map((c, idx) => (
                    <Text key={idx} variant="meta" as="p">{c.mensagem}</Text>
                  ))}
                </Surface>
              ) : null}

              <div className="flex justify-end gap-2">
                <AppButton variant="secondary" size="sm" onClick={() => setEditando(false)}>Cancelar</AppButton>
                <AppButton variant="primary" size="sm" disabled={salvando} onClick={handleSalvar}>
                  {salvando ? 'Salvando...' : 'Salvar foco'}
                </AppButton>
              </div>
            </Surface>
          ) : null}

          <SegmentTabs<'ativos' | 'futuros' | 'encerrados'>
            ariaLabel="Situação dos focos"
            value={aba}
            onChange={setAba}
            options={[
              { id: 'ativos', label: 'Vigentes', count: ativos.length },
              { id: 'futuros', label: 'Futuros', count: futuros.length },
              { id: 'encerrados', label: 'Encerrados', count: encerrados.length },
            ]}
          />
          {loading ? (
            <Text variant="meta" as="p" role="status" className="text-[var(--text-secondary)]">Carregando focos...</Text>
          ) : listaAba.length === 0 ? (
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">Nenhum foco nesta categoria.</Text>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {listaAba.map(f => {
                const status = f.status === 'encerrado' ? 'Encerrado' : f.fim < hoje ? 'Vencido'
                  : f.status === 'pausado' ? 'Pausado'
                  : f.inicio > hoje ? 'Futuro' : 'Ativo';
                const tipo = ALVO_OPTIONS.find(option => option.value === f.alvoTipo)?.label ?? f.alvoTipo;
                const prioridadeLabel = PRIORIDADE_OPTIONS.find(option => option.value === f.prioridade)?.label ?? 'Média';
                const unidade = f.frequenciaUnidade === 'mes' ? 'mês' : f.frequenciaUnidade ?? 'semana';
                return (
                  <div key={f.id} className="flex min-w-0 items-start gap-3 py-3">
                    <CalendarDays aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[var(--text-secondary)]" />
                    <div className="min-w-0 flex-1 stack-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <Text variant="itemTitle" as="span" className="break-words">{f.nome}</Text>
                        <Badge variant={status === 'Ativo' ? 'success' : status === 'Pausado' ? 'warning' : 'neutral'}>{status}</Badge>
                      </div>
                      <Text variant="bodyStrong" as="p" className="tabular-nums">{intervalo(f.inicio, f.fim)}</Text>
                      <Text variant="meta" as="p" className="break-words text-[var(--text-secondary)]">
                        {tipo}{f.alvoNome ? `: ${f.alvoNome}` : ''} · Prioridade {prioridadeLabel.toLowerCase()}
                        {f.frequenciaDesejada ? ` · ${f.frequenciaDesejada}/${unidade}` : ' · Apenas prioridade'}
                      </Text>
                    </div>
                    {f.status !== 'encerrado' ? (
                      <MoreMenu size="sm" label={`Opções de ${f.nome}`} items={[
                        {
                          id: 'pausar-ou-retomar',
                          label: f.status === 'ativo' ? 'Pausar' : 'Retomar',
                          disabled: salvando,
                          onClick: () => { void handleStatus(f, f.status === 'ativo' ? 'pausado' : 'ativo'); },
                        },
                        { id: 'encerrar', label: 'Encerrar', disabled: salvando, onClick: () => { void handleStatus(f, 'encerrado'); } },
                      ]} />
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div> : null}
      </div>
    </Surface>
  );
}
