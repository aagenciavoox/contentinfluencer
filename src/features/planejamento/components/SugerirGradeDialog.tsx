import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { AlertTriangle, CalendarRange, Layers, RefreshCw, Sparkles } from 'lucide-react';
import { Dialog } from '../../../components/overlays/Dialog';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayFooter } from '../../../components/overlays/OverlayFooter';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { SelectField } from '../../../components/ui/SelectField';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import type { Content, Serie } from '../../../lib/databaseTypes';
import type { PausaEditorial } from '../../editorial/lib/pausas';
import { FUNCAO_LABELS } from '../../editorial/lib/funcoes';
import type { CompromissoAgendaCapacidade, ModoDisponibilidadeSemana } from '../lib/capacidadeProducao';
import type { PlanejamentoPostIt } from '../lib/postIt';
import {
  sugerirGradeSemana,
  type CompromissoComercial,
  type ItemSugeridoSemana,
  type LacunaSemana,
  type ModoPlanejamento,
  type PlanejamentoSettings,
} from '../lib/sugerirGradeSemana';
import { simularCenarios, sugerirGradeMultiSemana } from '../lib/sugerirGradeMultiSemana';
import {
  listCompromissosEditoriais,
  listDistribuicaoCiclo,
  listFocosEditoriais,
  loadRegrasDiasEReservas,
} from '../../../lib/db/editorialAvancado';
import type { RegraDistribuicaoCiclo } from '../../editorial/lib/distribuicaoCiclo';
import type { FocoEditorial } from '../../editorial/lib/focosEditoriais';
import type { CompromissoEditorial, RegrasDiasSemana } from '../../editorial/lib/compromissosFixos';
import { DISPONIBILIDADE_OPTIONS } from './EstoqueECapacidadePanel';

const MODO_OPTIONS: Array<{ value: ModoPlanejamento; label: string; descricao: string }> = [
  {
    value: 'organizar-estoque',
    label: 'Organizar meu estoque',
    descricao: 'Aloca apenas materiais já prontos no estoque livre.',
  },
  {
    value: 'planejar-semana',
    label: 'Planejar minha semana',
    descricao: 'Prioriza estoque pronto e completa com roteiros dentro da capacidade.',
  },
  {
    value: 'reorganizar',
    label: 'Reorganizar sugestões automáticas',
    descricao: 'Reorganiza apenas sugestões anteriores, preservando itens manuais, fixados e confirmados.',
  },
  {
    value: 'reorganizar-tudo',
    label: 'Reorganizar incluindo manuais não fixados',
    descricao: 'Reorganiza também post-its manuais sem alfinete; preserva fixados e confirmados.',
  },
];

export interface SugestaoParaAplicar {
  itens: ItemSugeridoSemana[];
  lacunas: LacunaSemana[];
  modo: ModoPlanejamento;
}

interface SugerirGradeDialogProps {
  open: boolean;
  onClose: () => void;
  semana: { inicio: string; fim: string };
  contents: readonly Content[];
  series: readonly Serie[];
  postIts: readonly PlanejamentoPostIt[];
  settings?: PlanejamentoSettings | null;
  pausas?: readonly PausaEditorial[];
  compromissosComerciais?: readonly CompromissoComercial[];
  compromissosAgenda?: readonly CompromissoAgendaCapacidade[];
  disponibilidade: ModoDisponibilidadeSemana;
  onDisponibilidadeChange: (next: ModoDisponibilidadeSemana) => void;
  onAplicarPostIts: (selecao: SugestaoParaAplicar) => void | Promise<void>;
}

function formatDayShort(dateIso: string): string {
  try {
    return format(parseISO(dateIso), "EEE, dd/MM", { locale: ptBR });
  } catch {
    return dateIso;
  }
}

export function SugerirGradeDialog({
  open,
  onClose,
  semana,
  contents,
  series,
  postIts,
  settings,
  pausas,
  compromissosComerciais,
  compromissosAgenda,
  disponibilidade,
  onDisponibilidadeChange,
  onAplicarPostIts,
}: SugerirGradeDialogProps) {
  const [modo, setModo] = useState<ModoPlanejamento>('planejar-semana');
  const [horizonte, setHorizonte] = useState<'1sem' | '4sem' | 'cenarios'>('1sem');
  const [focos, setFocos] = useState<FocoEditorial[]>([]);
  const [compromissosFixos, setCompromissosFixos] = useState<CompromissoEditorial[]>([]);
  const [regrasCiclo, setRegrasCiclo] = useState<RegraDistribuicaoCiclo[]>([]);
  const [regrasDiasSemana, setRegrasDiasSemana] = useState<RegrasDiasSemana>({});
  const [reservaOportunidades, setReservaOportunidades] = useState<number>(0);
  const [recalcTick, setRecalcTick] = useState(0);
  const [removidosKeys, setRemovidosKeys] = useState<Set<string>>(() => new Set());
  const [aplicando, setAplicando] = useState(false);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const [f, c, rCiclo, cfg] = await Promise.all([
        listFocosEditoriais(),
        listCompromissosEditoriais(),
        listDistribuicaoCiclo(),
        loadRegrasDiasEReservas(),
      ]);
      setFocos(f);
      setCompromissosFixos(c);
      setRegrasCiclo(rCiclo);
      setRegrasDiasSemana(cfg.regrasDiasSemana);
      setReservaOportunidades(cfg.reservaOportunidadesSemanal);
    })();
  }, [open]);

  const settingsComReservas: PlanejamentoSettings = useMemo(() => ({
    ...(settings ?? {}),
    reservaOportunidadesSemanal: settings?.reservaOportunidadesSemanal ?? reservaOportunidades,
  }), [settings, reservaOportunidades]);

  const resultado = useMemo(() => {
    void recalcTick;
    return sugerirGradeSemana({
      modo,
      semana,
      contents,
      series,
      postIts,
      settings: settingsComReservas,
      pausas,
      compromissosComerciais,
      compromissosAgenda,
      compromissosFixos,
      focos,
      regrasCiclo,
      regrasDiasSemana,
      disponibilidade,
    });
  }, [modo, semana, contents, series, postIts, settingsComReservas, pausas, compromissosComerciais, compromissosAgenda, compromissosFixos, focos, regrasCiclo, regrasDiasSemana, disponibilidade, recalcTick]);

  const simulacao4Semanas = useMemo(() => {
    if (horizonte !== '4sem') return null;
    void recalcTick;
    return sugerirGradeMultiSemana({
      semanaInicio: semana.inicio,
      semanas: 4,
      modo,
      contents,
      series,
      postIts,
      settings: settingsComReservas,
      pausas,
      compromissosComerciais,
      compromissosAgenda,
      compromissosFixos,
      focos,
      regrasCiclo,
      regrasDiasSemana,
      disponibilidade,
    });
  }, [horizonte, semana.inicio, modo, contents, series, postIts, settingsComReservas, pausas, compromissosComerciais, compromissosAgenda, compromissosFixos, focos, regrasCiclo, regrasDiasSemana, disponibilidade, recalcTick]);

  const comparacaoCenarios = useMemo(() => {
    if (horizonte !== 'cenarios') return null;
    void recalcTick;
    const baseLim = settingsComReservas.limiteSemanal ?? 7;
    return simularCenarios({
      base: {
        semanaInicio: semana.inicio,
        semanas: 4,
        modo,
        contents,
        series,
        postIts,
        settings: settingsComReservas,
        pausas,
        compromissosComerciais,
        compromissosAgenda,
        compromissosFixos,
        focos,
        regrasCiclo,
        regrasDiasSemana,
        disponibilidade,
      },
      metas: {
        minima: Math.max(1, Math.round(baseLim * 0.6)),
        desejada: baseLim,
        ampliada: Math.round(baseLim * 1.35),
      },
      cenarios: [
        { id: 'rec', nome: 'Recuperação', tipo: 'recuperacao' },
        { id: 'min', nome: 'Mínimo', tipo: 'minima' },
        { id: 'des', nome: 'Desejado', tipo: 'desejada' },
        { id: 'amp', nome: 'Ampliado', tipo: 'ampliada' },
      ],
    });
  }, [horizonte, semana.inicio, modo, contents, series, postIts, settingsComReservas, pausas, compromissosComerciais, compromissosAgenda, compromissosFixos, focos, regrasCiclo, regrasDiasSemana, disponibilidade, recalcTick]);

  const itemKey = (item: ItemSugeridoSemana, index: number) =>
    `item:${item.data}:${item.contentId ?? index}`;
  const lacunaKey = (lacuna: LacunaSemana, index: number) =>
    `lacuna:${lacuna.data}:${lacuna.serieId ?? index}`;

  const toggleKey = (key: string) => {
    setRemovidosKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const itensMantidos = resultado.itensSugeridos.filter(
    (item, idx) => !removidosKeys.has(itemKey(item, idx)),
  );
  const lacunasMantidas = resultado.lacunas.filter(
    (lacuna, idx) => !removidosKeys.has(lacunaKey(lacuna, idx)),
  );
  const totalSelecionado = itensMantidos.length + lacunasMantidas.length;

  const modoMeta = MODO_OPTIONS.find(m => m.value === modo) ?? MODO_OPTIONS[1]!;

  const handleRecalcular = () => {
    setRemovidosKeys(new Set());
    setRecalcTick(t => t + 1);
  };

  const handleAplicar = async () => {
    if (totalSelecionado === 0 || aplicando) return;
    setAplicando(true);
    try {
      await onAplicarPostIts({
        itens: itensMantidos,
        lacunas: lacunasMantidas,
        modo,
      });
      setRemovidosKeys(new Set());
      onClose();
    } finally {
      setAplicando(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      desktopMaxW="md:max-w-2xl"
      ariaLabel="Sugerir grade da semana"
    >
      <OverlayHeader
        title="Sugerir grade da semana"
        subtitle={`${formatDayShort(semana.inicio)} até ${formatDayShort(semana.fim)} · Aplica apenas em post-its preliminares (não altera datas confirmadas do calendário).`}
        onClose={onClose}
      />

      <OverlayBody className="stack-md p-4">
        {/* Seletor de horizonte e simulação de cenários */}
        <div className="flex flex-wrap items-center gap-2">
          <AppButton
            type="button"
            variant={horizonte === '1sem' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setHorizonte('1sem')}
          >
            1 semana (aplicável)
          </AppButton>
          <AppButton
            type="button"
            variant={horizonte === '4sem' ? 'primary' : 'secondary'}
            size="sm"
            leftIcon={<CalendarRange className="h-3.5 w-3.5" />}
            onClick={() => setHorizonte('4sem')}
          >
            Simular 4 semanas
          </AppButton>
          <AppButton
            type="button"
            variant={horizonte === 'cenarios' ? 'primary' : 'secondary'}
            size="sm"
            leftIcon={<Layers className="h-3.5 w-3.5" />}
            onClick={() => setHorizonte('cenarios')}
          >
            Comparar cenários
          </AppButton>
        </div>

        {horizonte === '4sem' && simulacao4Semanas ? (
          <Surface variant="plain" padding="sm" className="stack-sm border border-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <Text variant="bodyStrong" as="p">Simulação de 4 semanas (sem alterar dados)</Text>
              <Badge variant="neutral">
                {simulacao4Semanas.resumo.conteudosUnicosSugeridos} conteúdos únicos · {simulacao4Semanas.resumo.totalVagasCompromissos} vagas de compromissos
              </Badge>
            </div>
            <div className="stack-xs">
              {simulacao4Semanas.semanasSimuladas.map(sem => (
                <div key={sem.indice} className="flex items-center justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-subtle)] px-3 py-2">
                  <Text variant="meta" as="span">
                    Semana {sem.indice} ({formatDayShort(sem.semana.inicio)} – {formatDayShort(sem.semana.fim)})
                  </Text>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge variant="neutral">{sem.resultado.itensSugeridos.length} sugeridos</Badge>
                    {sem.vagasCompromissos.length > 0 ? <Badge variant="warning">{sem.vagasCompromissos.length} vagas fixas</Badge> : null}
                    {sem.focosVigentes.length > 0 ? <Badge variant="neutral">{sem.focosVigentes.length} foco(s)</Badge> : null}
                  </div>
                </div>
              ))}
            </div>
          </Surface>
        ) : null}

        {horizonte === 'cenarios' && comparacaoCenarios ? (
          <Surface variant="plain" padding="sm" className="stack-sm border border-[var(--border-subtle)]">
            <Text variant="bodyStrong" as="p">Comparação de cenários (4 semanas · somente leitura)</Text>
            <div className="grid gap-2 sm:grid-cols-2">
              {comparacaoCenarios.map(c => (
                <Surface key={c.id} variant="outlined" padding="sm" className="stack-xs">
                  <Text variant="itemTitle" as="h4">{c.nome}</Text>
                  <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                    Sugeridos: {c.resultado.resumo.totalSugeridos} · Lacunas: {c.resultado.resumo.totalLacunas} · Conflitos: {c.resultado.resumo.totalConflitos}
                  </Text>
                </Surface>
              ))}
            </div>
          </Surface>
        ) : null}

        {(resultado.vagasCompromissos?.length ?? 0) > 0 && horizonte === '1sem' ? (
          <Surface variant="info" padding="sm" className="stack-xs">
            <Text variant="bodyStrong" as="p">Compromissos fixos ainda sem conteúdo ({resultado.vagasCompromissos?.length})</Text>
            {resultado.vagasCompromissos?.map(v => (
              <Text key={v.id} variant="meta" as="p" className="text-[var(--text-secondary)]">
                • {v.nome}{v.data ? ` (${formatDayShort(v.data)})` : ' (qualquer dia disponível)'}
              </Text>
            ))}
          </Surface>
        ) : null}

        {/* Controles de modo e disponibilidade */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="stack-xs">
            <label htmlFor="sugerir-modo" className="t-label text-[var(--text-secondary)]">
              Modo de planejamento
            </label>
            <SelectField
              id="sugerir-modo"
              block
              ariaLabel="Modo de planejamento"
              value={modo}
              onChange={val => {
                setModo(val as ModoPlanejamento);
                setRemovidosKeys(new Set());
              }}
              options={MODO_OPTIONS.map(m => ({ value: m.value, label: m.label }))}
            />
            <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
              {modoMeta.descricao}
            </Text>
          </div>

          <div className="stack-xs">
            <label htmlFor="sugerir-disponibilidade" className="t-label text-[var(--text-secondary)]">
              Disponibilidade desta semana
            </label>
            <SelectField
              id="sugerir-disponibilidade"
              block
              ariaLabel="Disponibilidade desta semana"
              value={disponibilidade}
              onChange={val => {
                onDisponibilidadeChange(val as ModoDisponibilidadeSemana);
                setRemovidosKeys(new Set());
              }}
              options={DISPONIBILIDADE_OPTIONS}
            />
            <div className="flex items-center justify-between gap-2">
              <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">
                Preservados: {resultado.itensPreservados.length}
              </Text>
              <AppButton
                type="button"
                variant="ghost"
                size="xs"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={handleRecalcular}
              >
                Recalcular
              </AppButton>
            </div>
          </div>
        </div>

        {/* Alertas de alternância (sempre recomendação) */}
        {resultado.alertasAlternancia.length > 0 ? (
          <Surface variant="info" padding="sm" className="stack-xs">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--brand-accent-text)]" aria-hidden />
              <Text variant="bodyStrong" as="p">Recomendações de alternância</Text>
            </div>
            {resultado.alertasAlternancia.map(alerta => (
              <Text key={`${alerta.familiaId}:${alerta.serieDestaqueId}`} variant="meta" as="p" className="text-[var(--text-secondary)]">
                • {alerta.mensagem}
              </Text>
            ))}
          </Surface>
        ) : null}

        {/* Conflitos */}
        {resultado.conflitos.length > 0 ? (
          <div className="stack-xs rounded-[var(--radius-input)] bg-[var(--warning-surface)] px-3 py-2.5 text-[var(--warning)]">
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
              <Text variant="bodyStrong" as="p" className="text-inherit">
                Atenções encontradas · {resultado.conflitos.length}
              </Text>
            </div>
            {resultado.conflitos.map((conflito, idx) => (
              <Text key={`${conflito.codigo}-${idx}`} variant="meta" as="p" className="text-inherit">
                • {conflito.mensagem}
              </Text>
            ))}
          </div>
        ) : null}

        {/* Lista de sugestões e lacunas */}
        {resultado.itensSugeridos.length === 0 && resultado.lacunas.length === 0 ? (
          <Surface variant="info" padding="md" className="stack-xs">
            <Text variant="bodyStrong" as="p">Nenhuma nova sugestão necessária</Text>
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
              Os itens já preservados atendem a semana ou não há conteúdos elegíveis neste modo.
            </Text>
          </Surface>
        ) : (
          <div className="stack-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Text variant="bodyStrong" as="p">
                  Sugestões
                </Text>
                <Badge variant="neutral">
                  {totalSelecionado} de {resultado.itensSugeridos.length + resultado.lacunas.length} marcadas
                </Badge>
              </div>
              <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">
                Desmarque para manter o dia livre
              </Text>
            </div>

            <div className="stack-xs">
              {resultado.itensSugeridos.map((item, idx) => {
                const key = itemKey(item, idx);
                const checked = !removidosKeys.has(key);
                return (
                  <Surface
                    key={key}
                    variant="outlined"
                    padding="sm"
                    className={checked ? 'bg-[var(--bg-elevated)]' : 'bg-[var(--bg-secondary)] opacity-60'}
                  >
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleKey(key)}
                        className="mt-1 h-4 w-4 shrink-0 rounded-[var(--radius-sm)] accent-[var(--brand-accent-strong)]"
                      />
                      <div className="min-w-0 flex-1 stack-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Text variant="bodyStrong" as="span" className="text-[var(--text-primary)]">
                            {item.titulo}
                          </Text>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="neutral">
                              {formatDayShort(item.data)}
                            </Badge>
                            <Badge variant={item.origem === 'pronto' ? 'success' : 'tag'}>
                              {item.origem === 'pronto' ? 'Pronto' : 'Roteiro'}
                            </Badge>
                            {item.funcao ? (
                              <Badge variant="neutral">
                                {FUNCAO_LABELS[item.funcao]}
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                        {item.serieNome ? (
                          <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
                            Série: {item.serieNome}
                          </Text>
                        ) : null}
                        {item.motivos.length > 0 ? (
                          <ul className="stack-xs">
                            {item.motivos.map((motivo, mIdx) => (
                              <li key={mIdx} className="t-meta text-[var(--text-tertiary)]">
                                • {motivo}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    </label>
                  </Surface>
                );
              })}

              {resultado.lacunas.map((lacuna, idx) => {
                const key = lacunaKey(lacuna, idx);
                const checked = !removidosKeys.has(key);
                return (
                  <Surface
                    key={key}
                    variant="outlined"
                    padding="sm"
                    className={checked ? 'bg-[var(--bg-elevated)]' : 'bg-[var(--bg-secondary)] opacity-60'}
                  >
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleKey(key)}
                        className="mt-1 h-4 w-4 shrink-0 rounded-[var(--radius-sm)] accent-[var(--brand-accent-strong)]"
                      />
                      <div className="min-w-0 flex-1 stack-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Text variant="bodyStrong" as="span" className="text-[var(--text-primary)]">
                            {lacuna.serieNome
                              ? `Reserva para ${lacuna.serieNome}`
                              : lacuna.funcao
                                ? `Reserva (${FUNCAO_LABELS[lacuna.funcao]})`
                                : 'Reserva editorial sugerida'}
                          </Text>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="neutral">
                              {formatDayShort(lacuna.data)}
                            </Badge>
                            <Badge variant="warning">Lacuna</Badge>
                          </div>
                        </div>
                        {lacuna.motivos.length > 0 ? (
                          <ul className="stack-xs">
                            {lacuna.motivos.map((motivo, mIdx) => (
                              <li key={mIdx} className="t-meta text-[var(--text-tertiary)]">
                                • {motivo}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    </label>
                  </Surface>
                );
              })}
            </div>
          </div>
        )}
      </OverlayBody>

      <OverlayFooter className="flex items-center justify-end gap-2">
        <AppButton variant="secondary" onClick={onClose} disabled={aplicando}>
          Cancelar
        </AppButton>
        <AppButton
          variant="primary"
          disabled={totalSelecionado === 0 || aplicando}
          count={aplicando ? undefined : totalSelecionado}
          onClick={() => void handleAplicar()}
        >
          {aplicando ? 'Aplicando…' : 'Aplicar aos post-its'}
        </AppButton>
      </OverlayFooter>
    </Dialog>
  );
}
