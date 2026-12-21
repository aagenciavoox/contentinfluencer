import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Flame, Pause, Play, Plus, Square } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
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
    try {
      await saveFocoEditorial({ ...f, status: novoStatus });
      await carregar();
    } finally {
      setSalvando(false);
    }
  };

  const listaAba = aba === 'ativos' ? ativos : aba === 'futuros' ? futuros : encerrados;

  return (
    <Surface variant="outlined" className="p-4 stack-md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Flame className="h-4 w-4 text-[var(--brand-accent-text)] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Text variant="itemTitle" as="h3">Focos editoriais temporários</Text>
              <Badge variant="neutral">{ativos.length} ativos</Badge>
              {futuros.length > 0 ? <Badge variant="neutral">{futuros.length} futuros</Badge> : null}
            </div>
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
              Priorize quadros, séries, temas ou campanhas por um período sem alterar configurações permanentes.
            </Text>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <AppButton variant="secondary" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={abrirNovo}>
            Novo foco
          </AppButton>
          <AppButton
            variant="ghost"
            size="sm"
            onClick={() => setAberto(v => !v)}
            rightIcon={aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          >
            {aberto ? 'Recolher' : 'Gerenciar'}
          </AppButton>
        </div>
      </div>

      {aberto ? (
        <div className="stack-md border-t border-[var(--border-subtle)] pt-4">
          {erro ? <Text variant="meta" as="p" className="text-[var(--danger-text)]">{erro}</Text> : null}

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

          <div className="flex items-center gap-2">
            <AppButton variant={aba === 'ativos' ? 'secondary' : 'ghost'} size="sm" count={ativos.length} onClick={() => setAba('ativos')}>
              Ativos
            </AppButton>
            <AppButton variant={aba === 'futuros' ? 'secondary' : 'ghost'} size="sm" count={futuros.length} onClick={() => setAba('futuros')}>
              Futuros
            </AppButton>
            <AppButton variant={aba === 'encerrados' ? 'secondary' : 'ghost'} size="sm" count={encerrados.length} onClick={() => setAba('encerrados')}>
              Encerrados
            </AppButton>
          </div>

          {loading ? (
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">Carregando focos...</Text>
          ) : listaAba.length === 0 ? (
            <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
              Nenhum foco nesta categoria.
            </Text>
          ) : (
            <div className="stack-xs">
              {listaAba.map(f => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-subtle)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Text variant="bodyStrong" as="span">{f.nome}</Text>
                      <Badge variant="neutral">{f.alvoTipo}</Badge>
                      <Badge variant="neutral">Prioridade {f.prioridade ?? 'média'}</Badge>
                      {f.status === 'pausado' ? <Badge variant="warning">Pausado</Badge> : null}
                      {f.status === 'encerrado' ? <Badge variant="neutral">Encerrado</Badge> : null}
                    </div>
                    <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                      {f.inicio} a {f.fim}
                      {f.alvoNome ? ` · ${f.alvoNome}` : ''}
                      {f.frequenciaDesejada ? ` · ${f.frequenciaDesejada}/${f.frequenciaUnidade ?? 'semana'}` : ' · Apenas prioridade'}
                    </Text>
                  </div>
                  {f.status !== 'encerrado' ? (
                    <div className="flex items-center gap-1 shrink-0">
                      {f.status === 'ativo' ? (
                        <AppButton variant="ghost" size="sm" aria-label={`Pausar ${f.nome}`} onClick={() => handleStatus(f, 'pausado')}>
                          <Pause className="h-3.5 w-3.5" />
                        </AppButton>
                      ) : (
                        <AppButton variant="ghost" size="sm" aria-label={`Retomar ${f.nome}`} onClick={() => handleStatus(f, 'ativo')}>
                          <Play className="h-3.5 w-3.5" />
                        </AppButton>
                      )}
                      <AppButton variant="ghost" size="sm" aria-label={`Encerrar ${f.nome}`} onClick={() => handleStatus(f, 'encerrado')}>
                        <Square className="h-3.5 w-3.5" />
                      </AppButton>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </Surface>
  );
}
