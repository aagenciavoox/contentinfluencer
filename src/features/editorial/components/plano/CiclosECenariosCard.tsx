import { format } from 'date-fns';
import { resolverJanelaDoCiclo } from '../../lib/distribuicaoCiclo';
import { useEffect, useId, useState } from 'react';
import { CalendarRange, Plus, Trash2 } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { Ajuda } from '../../../../components/ui/Ajuda';
import { CollapsibleSectionHeader } from '../../../../components/ui/CollapsibleSectionHeader';
import { SegmentTabs } from '../../../../components/ui/SegmentTabs';
import { Badge } from '../../../../components/ui/Badge';
import { SelectField } from '../../../../components/ui/SelectField';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { useAppContext } from '../../../../context/AppContext';
import { generateUUID } from '../../../../utils/uuid';
import {
  deleteDistribuicaoCiclo,
  listDistribuicaoCiclo,
  loadCenariosCapacidadeDb,
  loadMetaOrigemERegrasConta,
  saveCenariosCapacidadeDb,
  saveDistribuicaoCiclo,
  saveMetaOrigemERegrasConta,
} from '../../../../lib/db/editorialAvancado';
import type {
  AlvoTipoCiclo,
  ModoCiclo,
  RegraDistribuicaoCiclo,
  TipoVagaCiclo,
} from '../../lib/distribuicaoCiclo';
import {
  lerCenariosCapacidade,
  POLITICA_RECUPERACAO_PADRAO,
  type CenarioCapacidadeConfig,
  type CenarioCapacidadeId,
} from '../../lib/cenariosCapacidade';
import type { RegrasDiasSemana, TipoDiaSemana } from '../../lib/compromissosFixos';

const DIAS_SEMANA: Array<{ id: 0 | 1 | 2 | 3 | 4 | 5 | 6; curto: string }> = [
  { id: 1, curto: 'Seg' },
  { id: 2, curto: 'Ter' },
  { id: 3, curto: 'Qua' },
  { id: 4, curto: 'Qui' },
  { id: 5, curto: 'Sex' },
  { id: 6, curto: 'Sáb' },
  { id: 0, curto: 'Dom' },
];

const TIPO_DIA_OPTIONS: Array<{ value: TipoDiaSemana; label: string }> = [
  { value: 'obrigatorio', label: 'Obrigatório' },
  { value: 'preferencial', label: 'Preferencial' },
  { value: 'opcional', label: 'Opcional' },
  { value: 'indisponivel', label: 'Indisponível' },
];

const ALVO_TIPO_OPTIONS: Array<{ value: AlvoTipoCiclo; label: string }> = [
  { value: 'familia', label: 'Família' },
  { value: 'serie', label: 'Série' },
  { value: 'pilar', label: 'Pilar' },
  { value: 'independentes', label: 'Independentes (sem série)' },
  { value: 'tema', label: 'Tema (presença transversal)' },
];

const TIPO_VAGA_OPTIONS: Array<{ value: TipoVagaCiclo; label: string }> = [
  { value: 'regular', label: 'Vaga regular' },
  { value: 'adicional', label: 'Vaga adicional (fora da cota regular)' },
  { value: 'transversal', label: 'Presença transversal (sem vaga extra)' },
];

const MODO_CICLO_OPTIONS: Array<{ value: ModoCiclo; label: string }> = [
  { value: 'encadeado', label: 'Ciclo fixo encadeado (28 dias)' },
  { value: 'movel', label: 'Janela móvel (28 dias)' },
];

function numOrNull(val: string): number | null {
  const n = Number(val);
  return val.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}

export function CiclosECenariosCard() {
  const { state } = useAppContext();
  const baseId = useId();
  const [aberto, setAberto] = useState(false);
  const [secaoAvancada, setSecaoAvancada] = useState<'ciclos' | 'plataformas' | 'cenarios'>('ciclos');

  // Regras de distribuição por ciclo
  const [regras, setRegras] = useState<RegraDistribuicaoCiclo[]>([]);
  const [criando, setCriando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const [nome, setNome] = useState('');
  const [alvoTipo, setAlvoTipo] = useState<AlvoTipoCiclo>('familia');
  const [alvoId, setAlvoId] = useState('');
  const [tipoVaga, setTipoVaga] = useState<TipoVagaCiclo>('regular');
  const [modoCiclo, setModoCiclo] = useState<ModoCiclo>('encadeado');
  const [dataAncora, setDataAncora] = useState('2026-12-28');
  const [vigenteDesde, setVigenteDesde] = useState('');
  const [vigenteAte, setVigenteAte] = useState('');
  const [platformId, setPlatformId] = useState('');
  const [formato, setFormato] = useState('reels');
  const [excluirSerieId, setExcluirSerieId] = useState('');
  const [minimo, setMinimo] = useState('');
  const [desejado, setDesejado] = useState('4');
  const [maximo, setMaximo] = useState('');
  const [mostrarAvancadoForm, setMostrarAvancadoForm] = useState(false);

  // Cenários de capacidade
  const [cenarios, setCenarios] = useState<Record<CenarioCapacidadeId, CenarioCapacidadeConfig>>(() =>
    lerCenariosCapacidade(null),
  );

  // Exclusivos + regras diárias por plataforma
  const contasAtivas = state.platforms.filter(p => p.ativo !== false);
  const [platSelecionada, setPlatSelecionada] = useState<string>('');
  const [platVigenteDesde, setPlatVigenteDesde] = useState('2026-12-28');
  const [exclMin, setExclMin] = useState('');
  const [exclMeta, setExclMeta] = useState('');
  const [exclMax, setExclMax] = useState('');
  const [repubMeta, setRepubMeta] = useState('');
  const [regrasDiasPlat, setRegrasDiasPlat] = useState<RegrasDiasSemana>({});

  const carregar = async () => {
    try {
      const [lista, cenariosRaw] = await Promise.all([
        listDistribuicaoCiclo(),
        loadCenariosCapacidadeDb(),
      ]);
      setRegras(lista);
      setCenarios(lerCenariosCapacidade(cenariosRaw));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar configurações de ciclo.');
    }
  };

  useEffect(() => {
    void carregar();
  }, []);

  useEffect(() => {
    if (!platSelecionada && contasAtivas.length > 0) {
      setPlatSelecionada(contasAtivas[0].id);
    }
  }, [contasAtivas, platSelecionada]);

  useEffect(() => {
    if (!platSelecionada) return;
    void loadMetaOrigemERegrasConta(platSelecionada).then(cfg => {
      if (cfg.vigenteDesde) setPlatVigenteDesde(cfg.vigenteDesde);
      setExclMin(cfg.metasOrigem?.exclusivo?.minimo != null ? String(cfg.metasOrigem.exclusivo.minimo) : '');
      setExclMeta(cfg.metasOrigem?.exclusivo?.meta != null ? String(cfg.metasOrigem.exclusivo.meta) : '');
      setExclMax(cfg.metasOrigem?.exclusivo?.maximo != null ? String(cfg.metasOrigem.exclusivo.maximo) : '');
      setRepubMeta(cfg.metasOrigem?.republicacao?.meta != null ? String(cfg.metasOrigem.republicacao.meta) : '');
      setRegrasDiasPlat(cfg.regrasDiasSemana ?? {});
    });
  }, [platSelecionada]);

  const handleSalvarRegra = async () => {
    if (!nome.trim()) {
      setErro('Informe o nome da regra de ciclo.');
      return;
    }
    setSalvando(true);
    setErro(null);
    setMensagem(null);
    try {
      await saveDistribuicaoCiclo({
        id: generateUUID(),
        nome: nome.trim(),
        ativo: true,
        modoCiclo,
        periodoDias: 28,
        dataAncora: dataAncora || '2026-12-28',
        vigenteDesde: vigenteDesde || null,
        vigenteAte: vigenteAte || null,
        platformId: platformId || null,
        formato: formato.trim() || null,
        origemPublicacao: 'todos',
        alvoTipo,
        alvoId: alvoTipo === 'independentes' ? null : (alvoId || null),
        excluirSeriesIds: excluirSerieId ? [excluirSerieId] : [],
        incluirSeriesIds: [],
        minimo: numOrNull(minimo),
        desejado: numOrNull(desejado),
        maximo: numOrNull(maximo),
        tipoVaga,
        rotacaoFilhos: true,
      });
      setCriando(false);
      setNome('');
      setAlvoId('');
      setExcluirSerieId('');
      setMensagem('Regra de ciclo salva.');
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar regra de ciclo.');
    } finally {
      setSalvando(false);
    }
  };

  const handleRemoverRegra = async (id: string) => {
    setErro(null);
    try {
      await deleteDistribuicaoCiclo(id);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao remover regra.');
    }
  };

  const handleSalvarCenarios = async () => {
    setSalvando(true);
    setErro(null);
    setMensagem(null);
    try {
      await saveCenariosCapacidadeDb(cenarios);
      setMensagem('Cenários de capacidade salvos.');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar cenários.');
    } finally {
      setSalvando(false);
    }
  };

  const handleSalvarPlataforma = async () => {
    if (!platSelecionada) return;
    setSalvando(true);
    setErro(null);
    setMensagem(null);
    try {
      await saveMetaOrigemERegrasConta({
        platformId: platSelecionada,
        vigenteDesde: platVigenteDesde || '2026-12-28',
        metasOrigem: {
          exclusivo: { minimo: numOrNull(exclMin), meta: numOrNull(exclMeta), maximo: numOrNull(exclMax) },
          republicacao: { meta: numOrNull(repubMeta) },
        },
        regrasDiasSemana: regrasDiasPlat,
      });
      setMensagem('Metas de exclusivos e regras diárias da plataforma salvas.');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar regras da plataforma.');
    } finally {
      setSalvando(false);
    }
  };

  const atualizarCenario = (id: CenarioCapacidadeId, patch: Partial<CenarioCapacidadeConfig>) => {
    setCenarios(prev => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const opcoesAlvo = (() => {
    if (alvoTipo === 'familia') {
      return state.series
        .filter(s => s.ativa !== false && (s.tipoAgrupamento === 'familia' || !s.parentId))
        .map(s => ({ value: s.id, label: s.name }));
    }
    if (alvoTipo === 'serie') {
      return state.series
        .filter(s => s.ativa !== false)
        .map(s => ({ value: s.id, label: s.name }));
    }
    if (alvoTipo === 'pilar') {
      return state.pilares.filter(p => p.ativo !== false).map(p => ({ value: p.id, label: p.nome }));
    }
    if (alvoTipo === 'tema') {
      return state.temas.map(t => ({ value: t.id, label: t.nome }));
    }
    return [];
  })();

  const polRec = cenarios.recuperacao.politicaRecuperacao ?? POLITICA_RECUPERACAO_PADRAO;

  const grupos = [
    { tipo: 'regular', titulo: 'Vagas regulares', descricao: 'Dentro da grade regular' },
    { tipo: 'adicional', titulo: 'Vagas adicionais', descricao: 'Fora da cota regular' },
    { tipo: 'transversal', titulo: 'Presenças transversais', descricao: 'Não ocupam vaga extra' },
  ] as const;
  const assinaturaCiclo = (r: RegraDistribuicaoCiclo) =>
    JSON.stringify([r.modoCiclo, r.periodoDias, r.modoCiclo === 'encadeado' ? r.dataAncora : null]);
  const cicloCompartilhado = regras.length > 0 && regras.every(r => assinaturaCiclo(r) === assinaturaCiclo(regras[0]));
  const hoje = format(new Date(), 'yyyy-MM-dd');
  const rotuloCiclo = (r: RegraDistribuicaoCiclo) => {
    try {
      const janela = resolverJanelaDoCiclo(hoje, r);
      return `${janela.inicio} a ${janela.fim} · ${r.periodoDias} dias · ${r.modoCiclo === 'movel' ? 'Janela móvel' : 'Ciclo encadeado'}`;
    } catch {
      return `${r.periodoDias} dias · ${r.modoCiclo === 'movel' ? 'Janela móvel' : 'Ciclo encadeado'}`;
    }
  };
  const escalaMetas = Math.max(1, ...regras.flatMap(r => [r.minimo ?? 0, r.desejado ?? 0, r.maximo ?? 0]));

  return (
    <Surface variant="outlined" padding="none">
      <CollapsibleSectionHeader
        variant="card"
        title="Ciclos, exclusivos e cenários"
        icon={<CalendarRange className="h-4 w-4" />}
        count={regras.length}
        open={aberto}
        onToggle={() => setAberto(v => !v)}
        controls={`${baseId}-conteudo`}
        actions={<Ajuda titulo="Regras editoriais" texto="Distribua vagas por ciclo, configure exclusivos por plataforma e compare cenários de capacidade. Presenças transversais não criam vagas extras." rotulo="Ajuda sobre ciclos e cenários" />}
      />
      {erro ? <Text variant="meta" as="p" className="px-4 pt-2 text-[var(--accent-red)]" role="alert">{erro}</Text> : null}
      {mensagem ? <Text variant="meta" as="p" className="px-4 pt-2 text-[var(--accent-green)]" role="status">{mensagem}</Text> : null}

      {aberto ? (
        <div id={`${baseId}-conteudo`} className="stack-md p-4">
          <SegmentTabs<'ciclos' | 'plataformas' | 'cenarios'>
            ariaLabel="Configurações de distribuição"
            value={secaoAvancada}
            onChange={setSecaoAvancada}
            options={[
              { id: 'ciclos', label: 'Ciclos' },
              { id: 'plataformas', label: 'Exclusivos e regras diárias' },
              { id: 'cenarios', label: 'Cenários de capacidade' },
            ]}
          />

          {secaoAvancada === 'ciclos' ? (
            <div className="stack-sm">
              {regras.length > 0 ? (
                <div className="stack-md">
                  {cicloCompartilhado ? <Text variant="meta" as="p">{rotuloCiclo(regras[0])}</Text> : null}
                  {grupos.map(grupo => {
                    const itens = regras.filter(r => r.tipoVaga === grupo.tipo);
                    if (!itens.length) return null;
                    return (
                      <section key={grupo.tipo} className="stack-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <Text variant="itemTitle" as="h4">{grupo.titulo}</Text>
                          <Text variant="meta" as="span">{itens.length} {itens.length === 1 ? 'regra' : 'regras'} · {grupo.descricao}</Text>
                        </div>
                        <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                          {itens.map(r => (
                            <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                              <div className="min-w-0 stack-xs">
                                <Text variant="bodyStrong" as="span">{r.nome}</Text>
                                {!cicloCompartilhado ? <Text variant="meta" as="p">{rotuloCiclo(r)}</Text> : null}
                                {r.vigenteDesde || r.vigenteAte ? <Text variant="meta" as="p">Vigência: {r.vigenteDesde ?? '…'} a {r.vigenteAte ?? '…'}</Text> : null}
                                {r.ativo === false ? <Badge variant="neutral">Inativa</Badge> : null}
                              </div>
                              <div className="col-start-1 row-start-2 min-w-0 stack-xs sm:col-start-2 sm:row-start-1">
                                <Text variant="meta" as="p" className="tabular-nums">Mín. {r.minimo ?? '—'} · Meta {r.desejado ?? '—'} · Máx. {r.maximo ?? '—'}</Text>
                                {r.desejado != null ? (
                                  <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-hover)]">
                                    <div className="h-full rounded-full bg-[var(--brand-accent-text)]" style={{ width: `${Math.max(0, r.desejado) / escalaMetas * 100}%` }} />
                                  </div>
                                ) : null}
                              </div>
                              <AppButton variant="ghost" size="xs" iconOnly aria-label={`Remover regra ${r.nome}`} className="col-start-2 row-start-1 sm:col-start-3" onClick={() => void handleRemoverRegra(r.id)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </AppButton>
                            </div>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                  <Text variant="meta" as="p" className="text-[var(--text-secondary)]">Metas configuradas, não publicações realizadas.</Text>
                </div>
              ) : (
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                  Nenhuma regra de distribuição de ciclo cadastrada.
                </Text>
              )}

              {!criando ? (
                <div>
                  <AppButton variant="secondary" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setCriando(true)}>
                    Nova regra de ciclo
                  </AppButton>
                </div>
              ) : (
                <Surface variant="info" padding="sm" className="stack-sm">
                  <div className="grid-form">
                    <div className="stack-xs">
                      <label htmlFor={`${baseId}-nome`} className="t-label">Nome da regra</label>
                      <input
                        id={`${baseId}-nome`}
                        type="text"
                        className="input"
                        placeholder="Ex.: Descomplicando (exceto Branbran)"
                        value={nome}
                        onChange={e => setNome(e.target.value)}
                      />
                    </div>
                    <div className="stack-xs">
                      <label htmlFor={`${baseId}-tipovaga`} className="t-label">Tipo de participação</label>
                      <SelectField
                        id={`${baseId}-tipovaga`}
                        ariaLabel="Tipo de participação"
                        value={tipoVaga}
                        onChange={v => setTipoVaga(v as TipoVagaCiclo)}
                        options={TIPO_VAGA_OPTIONS}
                      />
                    </div>
                    <div className="stack-xs">
                      <label htmlFor={`${baseId}-alvotipo`} className="t-label">Agrupamento</label>
                      <SelectField
                        id={`${baseId}-alvotipo`}
                        ariaLabel="Agrupamento"
                        value={alvoTipo}
                        onChange={v => { setAlvoTipo(v as AlvoTipoCiclo); setAlvoId(''); }}
                        options={ALVO_TIPO_OPTIONS}
                      />
                    </div>
                    {alvoTipo !== 'independentes' ? (
                      <div className="stack-xs">
                        <label htmlFor={`${baseId}-alvoid`} className="t-label">Alvo</label>
                        <SelectField
                          id={`${baseId}-alvoid`}
                          ariaLabel="Alvo"
                          value={alvoId}
                          onChange={setAlvoId}
                          options={[{ value: '', label: 'Selecione…' }, ...opcoesAlvo]}
                        />
                      </div>
                    ) : null}
                    <div className="stack-xs">
                      <label htmlFor={`${baseId}-min`} className="t-label">Mínimo (28d)</label>
                      <input id={`${baseId}-min`} type="number" min={0} className="input" value={minimo} onChange={e => setMinimo(e.target.value)} />
                    </div>
                    <div className="stack-xs">
                      <label htmlFor={`${baseId}-des`} className="t-label">Desejado (28d)</label>
                      <input id={`${baseId}-des`} type="number" min={0} className="input" value={desejado} onChange={e => setDesejado(e.target.value)} />
                    </div>
                    <div className="stack-xs">
                      <label htmlFor={`${baseId}-max`} className="t-label">Máximo (28d)</label>
                      <input id={`${baseId}-max`} type="number" min={0} className="input" value={maximo} onChange={e => setMaximo(e.target.value)} />
                    </div>
                    <div className="stack-xs">
                      <label htmlFor={`${baseId}-ancora`} className="t-label">Data âncora do ciclo</label>
                      <input id={`${baseId}-ancora`} type="date" className="input" value={dataAncora} onChange={e => setDataAncora(e.target.value)} />
                    </div>
                  </div>

                  <div>
                    <AppButton variant="ghost" size="xs" onClick={() => setMostrarAvancadoForm(v => !v)}>
                      {mostrarAvancadoForm ? 'Ocultar opções avançadas' : 'Opções avançadas (vigência, exclusão, plataforma)'}
                    </AppButton>
                  </div>

                  {mostrarAvancadoForm ? (
                    <div className="grid-form">
                      <div className="stack-xs">
                        <label htmlFor={`${baseId}-modo`} className="t-label">Modo do ciclo</label>
                        <SelectField id={`${baseId}-modo`} ariaLabel="Modo do ciclo" value={modoCiclo} onChange={v => setModoCiclo(v as ModoCiclo)} options={MODO_CICLO_OPTIONS} />
                      </div>
                      <div className="stack-xs">
                        <label htmlFor={`${baseId}-plat`} className="t-label">Plataforma (opcional)</label>
                        <SelectField
                          id={`${baseId}-plat`}
                          ariaLabel="Plataforma"
                          value={platformId}
                          onChange={setPlatformId}
                          options={[{ value: '', label: 'Todas' }, ...contasAtivas.map(c => ({ value: c.id, label: c.nome }))]}
                        />
                      </div>
                      <div className="stack-xs">
                        <label htmlFor={`${baseId}-fmt`} className="t-label">Formato (opcional)</label>
                        <input id={`${baseId}-fmt`} type="text" className="input" value={formato} onChange={e => setFormato(e.target.value)} placeholder="reels, video-longo..." />
                      </div>
                      <div className="stack-xs">
                        <label htmlFor={`${baseId}-excl`} className="t-label">Excluir série (opcional)</label>
                        <SelectField
                          id={`${baseId}-excl`}
                          ariaLabel="Excluir série"
                          value={excluirSerieId}
                          onChange={setExcluirSerieId}
                          options={[{ value: '', label: 'Nenhuma' }, ...state.series.map(s => ({ value: s.id, label: s.name }))]}
                        />
                      </div>
                      <div className="stack-xs">
                        <label htmlFor={`${baseId}-vde`} className="t-label">Vigente desde (opcional)</label>
                        <input id={`${baseId}-vde`} type="date" className="input" value={vigenteDesde} onChange={e => setVigenteDesde(e.target.value)} />
                      </div>
                      <div className="stack-xs">
                        <label htmlFor={`${baseId}-vate`} className="t-label">Vigente até (opcional)</label>
                        <input id={`${baseId}-vate`} type="date" className="input" value={vigenteAte} onChange={e => setVigenteAte(e.target.value)} />
                      </div>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-end gap-2">
                    <AppButton variant="secondary" size="sm" onClick={() => setCriando(false)}>Cancelar</AppButton>
                    <AppButton variant="primary" size="sm" disabled={salvando} onClick={() => void handleSalvarRegra()}>
                      Salvar regra
                    </AppButton>
                  </div>
                </Surface>
              )}
            </div>
          ) : null}

          {secaoAvancada === 'plataformas' ? (
            <div className="stack-sm">
              <div className="grid-form">
                <div className="stack-xs">
                  <label htmlFor={`${baseId}-plat-sel`} className="t-label">Plataforma</label>
                  <SelectField
                    id={`${baseId}-plat-sel`}
                    ariaLabel="Plataforma"
                    value={platSelecionada}
                    onChange={setPlatSelecionada}
                    options={contasAtivas.map(c => ({ value: c.id, label: c.nome }))}
                  />
                </div>
                <div className="stack-xs">
                  <label htmlFor={`${baseId}-plat-vig`} className="t-label">Vigente desde</label>
                  <input id={`${baseId}-plat-vig`} type="date" className="input" value={platVigenteDesde} onChange={e => setPlatVigenteDesde(e.target.value)} />
                </div>
                <div className="stack-xs">
                  <label htmlFor={`${baseId}-excl-min`} className="t-label">Exclusivos (mín / sem)</label>
                  <input id={`${baseId}-excl-min`} type="number" min={0} className="input" value={exclMin} onChange={e => setExclMin(e.target.value)} />
                </div>
                <div className="stack-xs">
                  <label htmlFor={`${baseId}-excl-meta`} className="t-label">Exclusivos (meta / sem)</label>
                  <input id={`${baseId}-excl-meta`} type="number" min={0} className="input" value={exclMeta} onChange={e => setExclMeta(e.target.value)} />
                </div>
                <div className="stack-xs">
                  <label htmlFor={`${baseId}-excl-max`} className="t-label">Exclusivos (máx / sem)</label>
                  <input id={`${baseId}-excl-max`} type="number" min={0} className="input" value={exclMax} onChange={e => setExclMax(e.target.value)} />
                </div>
                <div className="stack-xs">
                  <label htmlFor={`${baseId}-repub-meta`} className="t-label">Republicações (meta / sem)</label>
                  <input id={`${baseId}-repub-meta`} type="number" min={0} className="input" value={repubMeta} onChange={e => setRepubMeta(e.target.value)} />
                </div>
              </div>

              <div className="stack-xs">
                <Text variant="itemTitle" as="h4">Regras diárias desta plataforma</Text>
                <div className="hidden sm:grid grid-cols-[3rem_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 px-1 t-meta text-[var(--text-secondary)]" aria-hidden="true"><span>Dia</span><span>Tipo</span><span>Mínimo</span><span>Desejado</span></div>
                <div className="stack-xs">
                  {DIAS_SEMANA.map(d => {
                    const atual = regrasDiasPlat[d.id] ?? { tipo: 'opcional' as TipoDiaSemana, minimo: null, desejado: null, maximo: null };
                    return (
                      <div key={d.id} className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-[3rem_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] items-center border-t border-[var(--border-subtle)] py-2 gap-2">
                        <Text variant="label" as="span">{d.curto}</Text>
                        <div className="col-span-2 sm:col-span-1 min-w-0"><SelectField
                          ariaLabel={`Tipo ${d.curto}`}
                          value={atual.tipo}
                          onChange={v => setRegrasDiasPlat(prev => ({ ...prev, [d.id]: { ...atual, tipo: v as TipoDiaSemana } }))}
                          options={TIPO_DIA_OPTIONS}
                        /></div>
                        <input
                          type="number"
                          min={0}
                          aria-label={`Mínimo ${d.curto}`}
                          placeholder="Mín"
                          className="input col-start-2 sm:col-start-auto"
                          value={atual.minimo ?? ''}
                          onChange={e => setRegrasDiasPlat(prev => ({ ...prev, [d.id]: { ...atual, minimo: numOrNull(e.target.value) } }))}
                        />
                        <input
                          type="number"
                          min={0}
                          aria-label={`Desejado ${d.curto}`}
                          placeholder="Des."
                          className="input"
                          value={atual.desejado ?? ''}
                          onChange={e => setRegrasDiasPlat(prev => ({ ...prev, [d.id]: { ...atual, desejado: numOrNull(e.target.value) } }))}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end">
                <AppButton variant="primary" size="sm" disabled={salvando} onClick={() => void handleSalvarPlataforma()}>
                  Salvar regras da plataforma
                </AppButton>
              </div>
            </div>
          ) : null}

          {secaoAvancada === 'cenarios' ? (
            <div className="stack-sm">
              <div className="grid gap-3 sm:grid-cols-2">
              {(['recuperacao', 'minimo', 'desejado', 'ampliado'] as const).map(cid => {
                const c = cenarios[cid];
                return (
                  <div key={cid} className="min-w-0 border-t border-[var(--border-subtle)] py-3 stack-sm">
                    <div className="flex items-center justify-between gap-2">
                      <Text variant="label" as="h4">{c.nome}</Text>
                      <Text variant="meta" as="span" className="tabular-nums">Energia {Math.round(c.fatorEnergia * 100)}%</Text>
                    </div>
                    <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-hover)]">
                      <div className="h-full rounded-full bg-[var(--brand-accent-text)]" style={{ width: `${Math.max(0, Math.min(1, c.fatorEnergia)) * 100}%` }} />
                    </div>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                      <div className="stack-xs">
                        <label htmlFor={`${baseId}-${cid}-rmin`} className="t-label">Reels mín.</label>
                        <input
                          id={`${baseId}-${cid}-rmin`}
                          type="number"
                          min={0}
                          className="input"
                          value={c.reelsRegularesMin}
                          onChange={e => atualizarCenario(cid, { reelsRegularesMin: Number(e.target.value) || 0 })}
                        />
                      </div>
                      <div className="stack-xs">
                        <label htmlFor={`${baseId}-${cid}-rmeta`} className="t-label">Reels meta</label>
                        <input
                          id={`${baseId}-${cid}-rmeta`}
                          type="number"
                          min={0}
                          className="input"
                          value={c.reelsRegularesMeta}
                          onChange={e => atualizarCenario(cid, { reelsRegularesMeta: Number(e.target.value) || 0 })}
                        />
                      </div>
                      <div className="stack-xs">
                        <label htmlFor={`${baseId}-${cid}-ttmeta`} className="t-label">TikTok excl. meta</label>
                        <input
                          id={`${baseId}-${cid}-ttmeta`}
                          type="number"
                          min={0}
                          className="input"
                          value={c.tiktokExclusivosMeta}
                          onChange={e => atualizarCenario(cid, { tiktokExclusivosMeta: Number(e.target.value) || 0 })}
                        />
                      </div>
                    </div>
                    {cid === 'recuperacao' ? (
                      <div className="flex flex-wrap gap-3 pt-1">
                        <label className="inline-flex items-center gap-1.5 t-meta">
                          <input
                            type="checkbox"
                            checked={polRec.preservarObrigatorios}
                            onChange={e => atualizarCenario('recuperacao', { politicaRecuperacao: { ...polRec, preservarObrigatorios: e.target.checked } })}
                          />
                          Preservar obrigatórios
                        </label>
                        <label className="inline-flex items-center gap-1.5 t-meta">
                          <input
                            type="checkbox"
                            checked={polRec.preservarSomenteConfirmados}
                            onChange={e => atualizarCenario('recuperacao', { politicaRecuperacao: { ...polRec, preservarSomenteConfirmados: e.target.checked } })}
                          />
                          Somente confirmados
                        </label>
                        <label className="inline-flex items-center gap-1.5 t-meta">
                          <input
                            type="checkbox"
                            checked={polRec.apenasEstoquePronto}
                            onChange={e => atualizarCenario('recuperacao', { politicaRecuperacao: { ...polRec, apenasEstoquePronto: e.target.checked } })}
                          />
                          Apenas estoque pronto
                        </label>
                        <label className="inline-flex items-center gap-1.5 t-meta">
                          <input
                            type="checkbox"
                            checked={polRec.suspenderCobrancas}
                            onChange={e => atualizarCenario('recuperacao', { politicaRecuperacao: { ...polRec, suspenderCobrancas: e.target.checked } })}
                          />
                          Suspender cobranças
                        </label>
                      </div>
                    ) : null}
                  </div>
                );
              })}
              </div>

              <div className="flex justify-end">
                <AppButton variant="primary" size="sm" disabled={salvando} onClick={() => void handleSalvarCenarios()}>
                  Salvar cenários
                </AppButton>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </Surface>
  );
}
