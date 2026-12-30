import { useEffect, useState } from 'react';
import { CalendarClock, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
import { SelectField } from '../../../../components/ui/SelectField';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { useAppContext } from '../../../../context/AppContext';
import { generateUUID } from '../../../../utils/uuid';
import {
  deleteCompromissoEditorial,
  listCompromissosEditoriais,
  loadRegrasDiasEReservas,
  saveCompromissoEditorial,
  saveRegrasDiasEReservas,
} from '../../../../lib/db/editorialAvancado';
import type {
  CompromissoEditorial,
  ObrigatoriedadeCompromisso,
  RegrasDiasSemana,
  TipoDiaSemana,
  UnidadeCompromisso,
} from '../../lib/compromissosFixos';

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

export function CompromissosERegrasCard() {
  const { state } = useAppContext();
  const [aberto, setAberto] = useState(false);
  const [compromissos, setCompromissos] = useState<CompromissoEditorial[]>([]);
  const [regrasDias, setRegrasDias] = useState<RegrasDiasSemana>({});
  const [reservaAvulsos, setReservaAvulsos] = useState(0);
  const [reservaOportunidades, setReservaOportunidades] = useState(0);
  const [criando, setCriando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const [nome, setNome] = useState('');
  const [serieId, setSerieId] = useState('');
  const [platformId, setPlatformId] = useState('');
  const [formato, setFormato] = useState('');
  const [diasSelecionados, setDiasSelecionados] = useState<number[]>([]);
  const [vezes, setVezes] = useState('1');
  const [unidade, setUnidade] = useState<UnidadeCompromisso>('semana');
  const [dataRef, setDataRef] = useState('');
  const [obrigatoriedade, setObrigatoriedade] = useState<ObrigatoriedadeCompromisso>('obrigatorio');
  const [tipoVaga, setTipoVaga] = useState<'regular' | 'adicional'>('regular');
  const [ocupaVagaFamilia, setOcupaVagaFamilia] = useState(true);

  const carregar = async () => {
    try {
      const [lista, config] = await Promise.all([
        listCompromissosEditoriais(),
        loadRegrasDiasEReservas(),
      ]);
      setCompromissos(lista);
      setRegrasDias(config.regrasDiasSemana);
      setReservaAvulsos(config.reservaForaSeriesSemanal);
      setReservaOportunidades(config.reservaOportunidadesSemanal);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar compromissos');
    }
  };

  useEffect(() => {
    void carregar();
  }, []);

  const toggleDia = (d: number) => {
    setDiasSelecionados(prev => (prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d]));
  };

  const handleSalvarCompromisso = async () => {
    if (!nome.trim()) {
      setErro('Informe o nome do compromisso.');
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      await saveCompromissoEditorial({
        id: generateUUID(),
        nome: nome.trim(),
        serieId: serieId || null,
        platformId: platformId || null,
        formato: formato || null,
        diasSemana: diasSelecionados.length > 0 ? diasSelecionados : null,
        frequenciaVezes: Number(vezes) || 1,
        frequenciaUnidade: unidade,
        dataReferencia: dataRef || null,
        obrigatoriedade,
        tipoVaga,
        ocupaVagaFamilia,
        ativo: true,
      });
      setCriando(false);
      setNome('');
      setDiasSelecionados([]);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar compromisso');
    } finally {
      setSalvando(false);
    }
  };

  const handleRemover = async (id: string) => {
    await deleteCompromissoEditorial(id);
    await carregar();
  };

  const handleSalvarRegrasEReservas = async () => {
    setSalvando(true);
    setErro(null);
    try {
      await saveRegrasDiasEReservas({
        regrasDiasSemana: regrasDias,
        reservaForaSeriesSemanal: reservaAvulsos,
        reservaOportunidadesSemanal: reservaOportunidades,
      });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar regras diárias');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Surface variant="outlined" className="p-4 stack-md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock className="h-4 w-4 text-[var(--brand-accent-text)] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Text variant="itemTitle" as="h3">Compromissos fixos, dias da semana e reservas</Text>
              <Badge variant="neutral">{compromissos.filter(c => c.ativo !== false).length} ativos</Badge>
            </div>
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
              Dias obrigatórios/opcionais, compromissos recorrentes sem conteúdo fictício e reservas de avulsos/oportunidades.
            </Text>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <AppButton
            variant="secondary"
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => { setCriando(true); setAberto(true); }}
          >
            Novo compromisso
          </AppButton>
          <AppButton
            variant="ghost"
            size="sm"
            onClick={() => setAberto(v => !v)}
            rightIcon={aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          >
            {aberto ? 'Recolher' : 'Configurar'}
          </AppButton>
        </div>
      </div>

      {aberto ? (
        <div className="stack-md border-t border-[var(--border-subtle)] pt-4">
          {erro ? <Text variant="meta" as="p" className="text-[var(--danger-text)]">{erro}</Text> : null}

          {criando ? (
            <Surface variant="plain" className="p-4 stack-sm border border-[var(--border-subtle)]">
              <Text variant="itemTitle" as="h4">Novo compromisso fixo</Text>
              <div className="grid-form">
                <div className="stack-xs">
                  <label htmlFor="comp-nome" className="t-label">Nome</label>
                  <input id="comp-nome" className="input" value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Série de terça / Resenha semanal" />
                </div>
                <div className="stack-xs">
                  <label htmlFor="comp-serie" className="t-label">Série ou quadro (opcional)</label>
                  <SelectField
                    ariaLabel="Série ou quadro"
                    value={serieId}
                    onChange={setSerieId}
                    options={[{ value: '', label: 'Independente' }, ...state.series.map(s => ({ value: s.id, label: s.name }))]}
                  />
                </div>
                <div className="stack-xs">
                  <label htmlFor="comp-plat" className="t-label">Plataforma (opcional)</label>
                  <SelectField
                    ariaLabel="Plataforma"
                    value={platformId}
                    onChange={setPlatformId}
                    options={[{ value: '', label: 'Qualquer' }, ...state.platforms.map(p => ({ value: p.id, label: p.nome }))]}
                  />
                </div>
                <div className="stack-xs">
                  <label htmlFor="comp-fmt" className="t-label">Formato (opcional)</label>
                  <SelectField
                    ariaLabel="Formato"
                    value={formato}
                    onChange={setFormato}
                    options={[
                      { value: '', label: 'Qualquer' },
                      { value: 'video-longo', label: 'YouTube longo' },
                      { value: 'short', label: 'Shorts / Vídeo curto' },
                      { value: 'reels', label: 'Reels' },
                      { value: 'carrossel', label: 'Carrossel' },
                    ]}
                  />
                </div>
                <div className="stack-xs">
                  <label htmlFor="comp-vezes" className="t-label">Frequência</label>
                  <input id="comp-vezes" type="number" min={1} max={14} className="input" value={vezes} onChange={e => setVezes(e.target.value)} />
                </div>
                <div className="stack-xs">
                  <label htmlFor="comp-unid" className="t-label">Período</label>
                  <SelectField
                    ariaLabel="Período"
                    value={unidade}
                    onChange={v => setUnidade(v as UnidadeCompromisso)}
                    options={[
                      { value: 'semana', label: 'Semanal' },
                      { value: 'quinzena', label: 'Quinzenal (semanas alternadas)' },
                      { value: 'mes', label: 'Mensal' },
                    ]}
                  />
                </div>
                <div className="stack-xs">
                  <label htmlFor="comp-ref" className="t-label">Data de referência (quinzena)</label>
                  <input id="comp-ref" type="date" className="input" value={dataRef} onChange={e => setDataRef(e.target.value)} />
                </div>
                <div className="stack-xs">
                  <label htmlFor="comp-obrig" className="t-label">Obrigatoriedade</label>
                  <SelectField
                    ariaLabel="Obrigatoriedade"
                    value={obrigatoriedade}
                    onChange={v => setObrigatoriedade(v as ObrigatoriedadeCompromisso)}
                    options={[
                      { value: 'obrigatorio', label: 'Obrigatório' },
                      { value: 'preferencial', label: 'Preferencial' },
                      { value: 'opcional', label: 'Opcional' },
                    ]}
                  />
                </div>
                <div className="stack-xs">
                  <label htmlFor="comp-tipovaga" className="t-label">Tipo de vaga</label>
                  <SelectField
                    ariaLabel="Tipo de vaga"
                    value={tipoVaga}
                    onChange={v => setTipoVaga(v as 'regular' | 'adicional')}
                    options={[
                      { value: 'regular', label: 'Regular (dentro da grade)' },
                      { value: 'adicional', label: 'Adicional (fora da cota regular)' },
                    ]}
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 t-meta">
                <input
                  type="checkbox"
                  checked={ocupaVagaFamilia}
                  onChange={e => setOcupaVagaFamilia(e.target.checked)}
                />
                Ocupa vaga regular da família pai (desmarque para projetos adicionais como Branbran IG)
              </label>
              <div className="stack-xs">
                <Text variant="label" as="span">Dias da semana (vazio = qualquer dia disponível)</Text>
                <div className="flex flex-wrap gap-1.5">
                  {DIAS_SEMANA.map(d => (
                    <AppButton
                      key={d.id}
                      variant={diasSelecionados.includes(d.id) ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => toggleDia(d.id)}
                    >
                      {d.curto}
                    </AppButton>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <AppButton variant="secondary" size="sm" onClick={() => setCriando(false)}>Cancelar</AppButton>
                <AppButton variant="primary" size="sm" disabled={salvando} onClick={handleSalvarCompromisso}>
                  Salvar compromisso
                </AppButton>
              </div>
            </Surface>
          ) : null}

          {compromissos.length > 0 ? (
            <div className="stack-xs">
              {compromissos.map(c => (
                <div key={c.id} className="flex items-center justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-subtle)] px-3 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Text variant="bodyStrong" as="span">{c.nome}</Text>
                      <Badge variant="neutral">{c.frequenciaVezes ?? 1}/{c.frequenciaUnidade}</Badge>
                      {c.formato ? <Badge variant="neutral">{c.formato}</Badge> : null}
                      <Badge variant="neutral">{c.obrigatoriedade ?? 'obrigatorio'}</Badge>
                      {c.tipoVaga === 'adicional' ? <Badge variant="warning">Adicional</Badge> : null}
                    </div>
                    <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                      {c.diasSemana?.length
                        ? `Dias: ${c.diasSemana.map(d => DIAS_SEMANA.find(x => x.id === d)?.curto).filter(Boolean).join(', ')}`
                        : 'Qualquer dia disponível'}
                      {c.dataReferencia ? ` · Ref.: ${c.dataReferencia}` : ''}
                    </Text>
                  </div>
                  <AppButton variant="ghost" size="sm" aria-label={`Remover ${c.nome}`} onClick={() => handleRemover(c.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </AppButton>
                </div>
              ))}
            </div>
          ) : (
            <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
              Nenhum compromisso fixo cadastrado.
            </Text>
          )}

          <Surface variant="plain" className="p-4 stack-sm border border-[var(--border-subtle)]">
            <Text variant="itemTitle" as="h4">Regras por dia da semana e espaços flexíveis</Text>
            <div className="grid-form">
              <div className="stack-xs">
                <label htmlFor="res-avulsos" className="t-label">Reserva semanal para conteúdos avulsos</label>
                <input
                  id="res-avulsos"
                  type="number"
                  min={0}
                  max={20}
                  className="input"
                  value={reservaAvulsos}
                  onChange={e => setReservaAvulsos(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
              <div className="stack-xs">
                <label htmlFor="res-oport" className="t-label">Reserva semanal para oportunidades (vagas livres)</label>
                <input
                  id="res-oport"
                  type="number"
                  min={0}
                  max={20}
                  className="input"
                  value={reservaOportunidades}
                  onChange={e => setReservaOportunidades(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
            </div>
            <div className="grid-content">
              {DIAS_SEMANA.map(d => {
                const atual = regrasDias[d.id] ?? { tipo: 'opcional', minimo: 0, maximo: 2 };
                return (
                  <div key={d.id} className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] p-2 stack-xs">
                    <Text variant="label" as="span">{d.curto}</Text>
                    <SelectField
                      ariaLabel={`Regra de ${d.curto}`}
                      value={atual.tipo}
                      onChange={v => setRegrasDias(prev => ({
                        ...prev,
                        [d.id]: { ...atual, tipo: v as TipoDiaSemana },
                      }))}
                      options={TIPO_DIA_OPTIONS}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end pt-2">
              <AppButton variant="secondary" size="sm" disabled={salvando} onClick={handleSalvarRegrasEReservas}>
                {salvando ? 'Salvando...' : 'Salvar dias e reservas'}
              </AppButton>
            </div>
          </Surface>
        </div>
      ) : null}
    </Surface>
  );
}
