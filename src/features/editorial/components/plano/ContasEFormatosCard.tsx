/** Meta semanal de cada conta: o texto da tabela e a gaveta de edição. */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CircleDashed,
  FileText,
  Film,
  Gauge,
  Image,
  Layers,
  MonitorPlay,
  Pencil,
  Radio,
  Smartphone,
} from 'lucide-react';
import { ConfirmModal } from '../../../../components/feedback/modals/ConfirmModal';
import { Drawer } from '../../../../components/overlays/Drawer';
import { OverlayHeader } from '../../../../components/overlays/OverlayHeader';
import { Ajuda } from '../../../../components/ui/Ajuda';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
import { CollapsibleSectionHeader } from '../../../../components/ui/CollapsibleSectionHeader';
import { PlatformIcon } from '../../../../components/ui/PlatformIcon';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { cn } from '../../../../lib/utils';
import type { Platform, RedeSocial } from '../../../../lib/databaseTypes';
import { REDE_ROTULO, exibirHandle, iconeDaConta, redeDaConta } from '../../../contas/lib/contas';
import { agendarMetaDaConta, avisoDaSomaDeFormatos, metaDaContaHoje, type MetaDaContaVigencia } from '../../lib/metasPorConta';
import { formatarTextoPorFormato, resumoMetaSemanal, type ResumoMetaSemanal } from '../../lib/metaSemanalResumo';
import { faixaDeGravacao } from '../../lib/faixasEditoriais';
import type { ProporcaoFuncoes } from '../../lib/proporcaoObjetivos';
import { somaDaProporcao } from '../../lib/proporcaoObjetivos';
import { FORMATOS_DA_REDE, grupoDoFormato, type FormatoPublicacao, rotuloDoFormato } from '../../lib/publicacoes';

const FORMATOS_DE_GRAVACAO = new Set<FormatoPublicacao>(['reels', 'short', 'video-longo']);
const FORMATOS_DE_PRODUCAO = new Set<FormatoPublicacao>(['carrossel', 'post-estatico']);
import { domingosParaVigencia } from '../../lib/vigencias';
import { CampoStepper, inteiroOuNull } from './campos';
import { ProporcaoObjetivosEditor, proporcaoEmTexto } from './ProporcaoObjetivosEditor';
import { useEditorialPlano } from './useEditorialPlano';
import { ValeAPartirDe, segundaCurta } from './ValeAPartirDe';

function textoNumero(valor: number | null | undefined): string {
  return valor == null ? '' : String(valor);
}

function nomeNoResumo(formato: string, rede: RedeSocial | null, quantidade: number): string {
  if (formato === 'reels' && rede === 'tiktok') return quantidade === 1 ? 'vídeo' : 'vídeos';
  if (formato === 'reels') return 'Reels';
  if (formato === 'short') return quantidade === 1 ? 'Short' : 'Shorts';
  if (formato === 'video-longo') return quantidade === 1 ? 'vídeo longo' : 'vídeos longos';
  if (formato === 'carrossel') return quantidade === 1 ? 'carrossel' : 'carrosséis';
  if (formato === 'post-estatico') return quantidade === 1 ? 'post estático' : 'posts estáticos';
  return rotuloDoFormato(formato, rede);
}

/** "10 Reels · 1 carrossel · 3 sem formato". Sem total, mostra só os formatos. */
export function textoPorFormato(linha: MetaDaContaVigencia | null, rede: RedeSocial | null): string {
  return formatarTextoPorFormato(linha, rede);
}

function nomeDaRede(conta: Platform): string {
  const rede = redeDaConta(conta);
  return rede && rede !== 'outra' ? REDE_ROTULO[rede] : conta.nome;
}

type ModoProporcao = 'geral' | 'propria';

function OpcaoMarcada({
  marcada,
  children,
  descricao,
  onClick,
}: {
  marcada: boolean;
  children: string;
  descricao?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={marcada}
      onClick={onClick}
      className={cn(
        'w-full rounded-[var(--radius-input)] border px-4 py-3 text-left focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
        marcada
          ? 'border-[var(--text-primary)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]',
      )}
    >
      <Text variant="bodyStrong" as="span" className="block">{children}</Text>
      {descricao ? (
        <Text variant="meta" as="span" className="mt-1 block text-[var(--text-secondary)]">{descricao}</Text>
      ) : null}
    </button>
  );
}

function AvisoDaMeta({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-[var(--radius-input)] border border-[color-mix(in_srgb,var(--warning)_40%,var(--border-color))] bg-[color-mix(in_srgb,var(--warning)_10%,var(--bg-elevated))] p-2 text-[var(--text-primary)]">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden />
      <Text variant="meta" as="span" className="text-current">{children}</Text>
    </div>
  );
}

function corDoGrupo(id: string): string {
  if (id === 'gravacao') return 'var(--accent-orange)';
  if (id === 'producao') return 'var(--accent-blue)';
  return 'var(--text-tertiary)';
}

/** Total da semana, formatos e proporção, a partir de uma segunda escolhida. */
function EditorDaConta({
  conta,
  linhas,
  proporcaoGeral,
  hoje,
  onSalvar,
  onCancelar,
  onDirtyChange,
  embutido = false,
}: {
  conta: Platform;
  linhas: readonly MetaDaContaVigencia[];
  proporcaoGeral: ProporcaoFuncoes | null;
  hoje: string;
  onSalvar: (linhas: MetaDaContaVigencia[]) => void;
  onCancelar: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Na aba da conta o editor fica na página. Na gaveta, ocupa o painel. */
  embutido?: boolean;
}) {
  const { settings } = useEditorialPlano();
  const rede = redeDaConta(conta);
  const atual = metaDaContaHoje(linhas, conta.id, hoje);
  const formatos = [...new Set([...(rede ? FORMATOS_DA_REDE[rede] ?? [] : []), ...Object.keys(atual?.parcelasFormato ?? {})])]
    .filter(formato => formato !== 'stories');
  const gruposDeFormato = [
    { id: 'gravacao', titulo: 'Gravação', itens: formatos.filter(formato => FORMATOS_DE_GRAVACAO.has(formato as FormatoPublicacao)) },
    { id: 'producao', titulo: 'Produção', itens: formatos.filter(formato => FORMATOS_DE_PRODUCAO.has(formato as FormatoPublicacao)) },
    {
      id: 'outros',
      titulo: 'Outros formatos',
      itens: formatos.filter(formato => !FORMATOS_DE_GRAVACAO.has(formato as FormatoPublicacao) && !FORMATOS_DE_PRODUCAO.has(formato as FormatoPublicacao)),
    },
  ].filter(grupo => grupo.itens.length > 0);
  const [limite, setLimite] = useState(textoNumero(atual?.limiteSemanal));
  const [minimo, setMinimo] = useState(textoNumero(atual?.minimoSemanal));
  const [maximo, setMaximo] = useState(textoNumero(atual?.maximoSemanal));
  const [parcelas, setParcelas] = useState<Record<string, string>>(() => (
    Object.fromEntries(formatos.map(formato => [formato, textoNumero(atual?.parcelasFormato?.[formato])]))
  ));
  const [faixas, setFaixas] = useState<Record<string, { minimo: string; maximo: string }>>(() => (
    Object.fromEntries(formatos.map(formato => [formato, {
      minimo: textoNumero(atual?.faixasFormato?.[formato]?.minimo),
      maximo: textoNumero(atual?.faixasFormato?.[formato]?.maximo),
    }]))
  ));
  const [modo, setModo] = useState<ModoProporcao>(atual?.proporcaoFuncoes ? 'propria' : 'geral');
  const [proporcao, setProporcao] = useState<ProporcaoFuncoes | null>(atual?.proporcaoFuncoes ?? null);
  const [editandoProporcao, setEditandoProporcao] = useState(false);
  const [desde, setDesde] = useState(domingosParaVigencia(hoje).estaSemana);

  const total = inteiroOuNull(limite);
  const parcelasNumero = Object.fromEntries(
    Object.entries(parcelas).flatMap(([formato, valor]) => {
      const numero = inteiroOuNull(valor);
      return numero ? [[formato, numero]] : [];
    }),
  ) as Record<string, number>;
  const somaParcelas = Object.values(parcelasNumero).reduce((soma, valor) => soma + valor, 0);
  const minimoNumero = inteiroOuNull(minimo);
  const maximoNumero = inteiroOuNull(maximo);
  const faixasNumero = Object.fromEntries(
    Object.entries(faixas).flatMap(([formato, faixa]) => {
      const minimoFormato = inteiroOuNull(faixa.minimo);
      const maximoFormato = inteiroOuNull(faixa.maximo);
      if (minimoFormato == null && maximoFormato == null) return [];
      return [[formato, { minimo: minimoFormato, maximo: maximoFormato }]];
    }),
  );
  const avisoSoma = avisoDaSomaDeFormatos({
    limiteSemanal: total,
    maximoSemanal: maximoNumero,
    parcelasFormato: somaParcelas > 0 ? parcelasNumero : null,
  });
  const gravacaoGeral = faixaDeGravacao(settings.preferencias);
  const tetoGravacao = gravacaoGeral ? (gravacaoGeral.maximo ?? gravacaoGeral.meta) : null;
  const formatoAcimaDaGravacao = tetoGravacao == null ? null : formatos.find(formato => (
    grupoDoFormato(formato) === 'gravacao' && (parcelasNumero[formato] ?? 0) > tetoGravacao
  ));
  const avisoGravacao = formatoAcimaDaGravacao
    ? `${rotuloDoFormato(formatoAcimaDaGravacao, rede)} pede ${parcelasNumero[formatoAcimaDaGravacao]} por semana e a gravação geral cabe em ${tetoGravacao}.`
    : null;
  const ordemInvalida = (() => {
    if (total != null && minimoNumero != null && minimoNumero > total) return 'O mínimo precisa ser menor ou igual à meta.';
    if (total != null && maximoNumero != null && maximoNumero < total) return 'O máximo precisa ser maior ou igual à meta.';
    for (const formato of formatos) {
      const meta = parcelasNumero[formato];
      const faixa = faixasNumero[formato];
      if (!faixa || meta == null) continue;
      if (faixa.minimo != null && faixa.minimo > meta) return `O mínimo de ${rotuloDoFormato(formato, rede)} precisa ser menor ou igual à meta.`;
      if (faixa.maximo != null && faixa.maximo < meta) return `O máximo de ${rotuloDoFormato(formato, rede)} precisa ser maior ou igual à meta.`;
    }
    return undefined;
  })();
  const faltaProporcao = modo === 'propria' && (total != null || somaParcelas > 0) && !proporcao;
  const proporcaoNaoFecha = modo === 'propria' && proporcao != null && somaDaProporcao(proporcao) !== 100;
  const bloqueio = ordemInvalida
    ?? (faltaProporcao ? 'Defina a distribuição da conta ou use a geral.' : undefined)
    ?? (proporcaoNaoFecha ? 'A distribuição da conta precisa fechar em 100%.' : undefined);

  const valores = {
    limiteSemanal: total,
    minimoSemanal: minimoNumero,
    maximoSemanal: maximoNumero,
    proporcaoFuncoes: modo === 'propria' && (total != null || somaParcelas > 0) ? proporcao : null,
    parcelasFormato: somaParcelas > 0 ? parcelasNumero : null,
    faixasFormato: Object.keys(faixasNumero).length > 0 ? faixasNumero : null,
  };
  const igualHoje = atual
    ? atual.limiteSemanal === valores.limiteSemanal
      && (atual.minimoSemanal ?? null) === valores.minimoSemanal
      && (atual.maximoSemanal ?? null) === valores.maximoSemanal
      && JSON.stringify(atual.proporcaoFuncoes) === JSON.stringify(valores.proporcaoFuncoes)
      && JSON.stringify(atual.parcelasFormato) === JSON.stringify(valores.parcelasFormato)
      && JSON.stringify(atual.faixasFormato ?? null) === JSON.stringify(valores.faixasFormato)
    : valores.limiteSemanal == null && valores.parcelasFormato == null && valores.minimoSemanal == null && valores.maximoSemanal == null;

  const salvar = () => {
    if (bloqueio) return;
    if (igualHoje && desde === domingosParaVigencia(hoje).estaSemana) {
      onCancelar();
      return;
    }
    onSalvar(agendarMetaDaConta(linhas, conta.id, desde, valores, hoje));
  };

  const sobra = total != null && somaParcelas <= total ? total - somaParcelas : 0;
  const notas: string[] = [
    sobra > 0
      ? (sobra === 1 ? '1 publicação sem formato definido.' : `${sobra} publicações sem formato definido.`)
      : '',
    total == null && somaParcelas > 0 ? 'Sem total, a meta da conta é a soma dos formatos.' : '',
    rede === 'instagram' ? 'Stories ficam fora da meta semanal.' : '',
  ].filter(Boolean);
  const formatoFechado = total != null && somaParcelas > 0 && somaParcelas === total
    ? `Formato fechado: ${formatos
        .filter(formato => (parcelasNumero[formato] ?? 0) > 0)
        .map(formato => `${parcelasNumero[formato]} ${nomeNoResumo(formato, rede, parcelasNumero[formato])}`)
        .join(' + ')} = ${total} ${total === 1 ? 'publicação por semana' : 'publicações por semana'}.`
    : '';
  const { estaSemana } = domingosParaVigencia(hoje);
  const sujo = !igualHoje || desde !== estaSemana || editandoProporcao;

  useEffect(() => {
    onDirtyChange?.(sujo);
  }, [onDirtyChange, sujo]);
  const subtituloDaMeta = desde !== estaSemana
    ? `Vale a partir de ${segundaCurta(desde)}`
    : null;
  const textoProporcao = modo === 'propria'
    ? (proporcao ? proporcaoEmTexto(proporcao) : '')
    : (proporcaoGeral ? proporcaoEmTexto(proporcaoGeral) : 'Ainda não definida.');

  const metaSemanal = (
    <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="stack-xs">
          <Text variant="bodyStrong" as="span">Meta semanal</Text>
          <Text variant="secondary" as="p">Publicações por semana</Text>
          {total == null ? (
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">Sem meta para este período.</Text>
          ) : null}
        </div>
        <div className="grid gap-2 sm:grid-cols-3 sm:items-end">
          <CampoStepper id={`conta-${conta.id}-minimo`} label="Mínimo" value={minimo} onChange={setMinimo} />
          <CampoStepper id={`conta-${conta.id}-limite`} label="Meta" hint="Vazio, o total da conta é a soma dos formatos." value={limite} onChange={setLimite} />
          <CampoStepper id={`conta-${conta.id}-maximo`} label="Máximo" hint="Vazio, avisa acima da meta." value={maximo} onChange={setMaximo} />
        </div>
      </div>
    </div>
  );

  const metasPorFormato = formatos.length > 0 ? (
    <div className="stack-sm">
      <div className="inline-flex items-center">
        <Text variant="bodyStrong" as="span">Metas por formato</Text>
        <Ajuda rotulo="Sobre metas por formato" texto="Quer acompanhar Reels, Shorts ou outro formato de perto? Escolha o formato e defina a quantidade." />
      </div>
      {gruposDeFormato.map(grupo => (
        <div key={grupo.id} className="stack-sm rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <Text variant="label" as="p" className="inline-flex items-center gap-1.5 uppercase tracking-wider text-[var(--text-tertiary)]">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: corDoGrupo(grupo.id) }} aria-hidden />
            {grupo.titulo}
          </Text>
          {grupo.itens.map((formato, i) => (
            <div key={formato} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <Text variant="bodyStrong" as="span" className="min-w-0 truncate">{rotuloDoFormato(formato, rede)}</Text>
              <div className="grid grid-cols-3 gap-2">
                <CampoStepper
                  id={`conta-${conta.id}-formato-${formato}-min`}
                  label="Mínimo"
                  rotuloVisivel={i === 0}
                  zeroViraVazio
                  value={faixas[formato]?.minimo ?? ''}
                  onChange={valor => setFaixas(atuais => ({ ...atuais, [formato]: { minimo: valor, maximo: atuais[formato]?.maximo ?? '' } }))}
                />
                <CampoStepper
                  id={`conta-${conta.id}-formato-${formato}`}
                  label="Meta"
                  rotuloVisivel={i === 0}
                  zeroViraVazio
                  value={parcelas[formato] ?? ''}
                  onChange={valor => setParcelas(atuais => ({ ...atuais, [formato]: valor }))}
                />
                <CampoStepper
                  id={`conta-${conta.id}-formato-${formato}-max`}
                  label="Máximo"
                  rotuloVisivel={i === 0}
                  zeroViraVazio
                  value={faixas[formato]?.maximo ?? ''}
                  onChange={valor => setFaixas(atuais => ({ ...atuais, [formato]: { minimo: atuais[formato]?.minimo ?? '', maximo: valor } }))}
                />
              </div>
            </div>
          ))}
          {avisoGravacao && grupo.id === 'gravacao' ? (
            <AvisoDaMeta>{avisoGravacao} Dá para salvar assim.</AvisoDaMeta>
          ) : null}
        </div>
      ))}
      {avisoSoma ? <AvisoDaMeta>{avisoSoma} Dá para salvar assim.</AvisoDaMeta> : null}
      {ordemInvalida ? <Text variant="meta" className="text-[var(--accent-red)]">{ordemInvalida}</Text> : null}
      {notas.length > 0 || formatoFechado ? (
        <div className="stack-xs">
          {notas.map(nota => (
            <Text key={nota} variant="meta" as="p" className="text-[var(--text-secondary)]">{nota}</Text>
          ))}
          {formatoFechado ? (
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">{formatoFechado}</Text>
          ) : null}
        </div>
      ) : null}
    </div>
  ) : rede === 'instagram' ? (
    <Text variant="secondary" as="p">Stories ficam fora da meta semanal.</Text>
  ) : null;

  const distribuicao = (
    <div className="stack-sm">
      <div className="inline-flex items-center">
        <Text variant="bodyStrong" as="span">Distribuição por objetivo</Text>
        <Ajuda rotulo="Sobre a distribuição da conta" texto="Você pode usar a mesma distribuição da Direção editorial ou escolher uma para esta conta." />
      </div>
      <div role="radiogroup" aria-label="Distribuição da conta" className="stack-sm">
        <OpcaoMarcada
          marcada={modo === 'geral'}
          descricao={modo === 'geral' ? textoProporcao : undefined}
          onClick={() => {
            setModo('geral');
            setEditandoProporcao(false);
          }}
        >
          Usar a distribuição geral
        </OpcaoMarcada>
        <div
          className={cn(
            'stack-sm rounded-[var(--radius-input)] border p-3',
            modo === 'propria'
              ? 'border-[var(--text-primary)] bg-[var(--surface-subtle)]'
              : 'border-[var(--border-color)] bg-[var(--bg-elevated)]',
          )}
        >
          <button
            type="button"
            role="radio"
            aria-checked={modo === 'propria'}
            onClick={() => {
              setModo('propria');
              if (!proporcao) setEditandoProporcao(true);
            }}
            className="w-full text-left focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
          >
            <Text variant="bodyStrong" as="span">Definir para esta conta</Text>
          </button>
          {modo === 'propria' && editandoProporcao ? (
            <ProporcaoObjetivosEditor
              idBase={`conta-${conta.id}-proporcao`}
              valor={proporcao ?? proporcaoGeral}
              rotuloSalvar="Aplicar distribuição"
              varianteSalvar="secondary"
              onCancelar={() => {
                setEditandoProporcao(false);
                if (!proporcao) setModo('geral');
              }}
              onSalvar={nova => {
                setProporcao(nova);
                setEditandoProporcao(false);
                if (!nova) setModo('geral');
              }}
            />
          ) : modo === 'propria' && proporcao ? (
            <div className="stack-xs">
              {textoProporcao ? <Text variant="secondary" as="p">{textoProporcao}</Text> : null}
              <AppButton variant="secondary" size="sm" className="self-start" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => setEditandoProporcao(true)}>
                Editar distribuição
              </AppButton>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  const valeAPartirDe = (
    <ValeAPartirDe id={`conta-${conta.id}-desde`} valor={desde} onChange={setDesde} hoje={hoje} aparencia="cartoes" />
  );

  const acoes = (
    <div className={embutido
      ? 'flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4'
      : 'flex shrink-0 justify-end gap-2 border-t border-[var(--border-color)] px-6 py-4'}
    >
      <AppButton variant="secondary" onClick={onCancelar}>Cancelar</AppButton>
      <AppButton
        variant="primary"
        onClick={salvar}
        disabled={Boolean(bloqueio) || editandoProporcao}
        disabledReason={bloqueio ?? (editandoProporcao ? 'Termine a distribuição antes de salvar.' : undefined)}
      >
        Salvar meta
      </AppButton>
    </div>
  );

  const cabecalhoDaMeta = (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Gauge className="h-5 w-5 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
        <Text variant="sectionTitle" as="h2">Meta da conta</Text>
        {sujo ? <Badge variant="warning">Alterações em curso</Badge> : null}
      </div>
      {subtituloDaMeta ? (
        <Text variant="meta" as="span" className="text-[var(--text-secondary)]">{subtituloDaMeta}</Text>
      ) : null}
    </div>
  );

  if (embutido) {
    return (
      <Surface
        padding="md"
        className={cn(
          'stack-lg',
          sujo && 'ring-1 ring-[color-mix(in_srgb,var(--warning)_45%,var(--border-color))]',
        )}
      >
        {cabecalhoDaMeta}
        <div className="grid grid-cols-1 items-stretch gap-8 xl:grid-cols-12">
          <div className="min-w-0 stack-lg xl:col-span-7 xl:border-r xl:border-[var(--border-subtle)] xl:pr-6">
            {metaSemanal}
            {metasPorFormato}
          </div>
          <div className="flex min-w-0 flex-col justify-between gap-6 xl:col-span-5">
            <div className="stack-lg">
              {distribuicao}
              {valeAPartirDe}
            </div>
            {acoes}
          </div>
        </div>
      </Surface>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="overlay-body min-h-0 flex-1 overflow-y-auto">
        <div className="stack-lg">
          {metaSemanal}
          {metasPorFormato}
          {distribuicao}
          {valeAPartirDe}
        </div>
      </div>
      {acoes}
    </div>
  );
}

/** Gaveta para editar a meta semanal de uma conta. */
export function PainelMetaDaConta({
  conta,
  onClose,
}: {
  conta: Platform | null;
  onClose: () => void;
}) {
  const { settings, gravar } = useEditorialPlano();
  const [sujo, setSujo] = useState(false);
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);
  const hoje = format(new Date(), 'yyyy-MM-dd');
  const linhas = settings.metasDasContas ?? [];
  const handle = conta ? exibirHandle(conta.handle) : null;

  useEffect(() => {
    if (!conta) {
      setSujo(false);
      setConfirmandoDescarte(false);
    }
  }, [conta]);

  const tentarFechar = () => {
    if (confirmandoDescarte) return;
    if (sujo) {
      setConfirmandoDescarte(true);
      return;
    }
    onClose();
  };

  const salvar = (novas: MetaDaContaVigencia[]) => {
    void gravar({ ...settings, metasDasContas: novas });
    onClose();
  };

  return (
    <>
      <Drawer
        open={conta != null}
        onClose={tentarFechar}
        ariaLabel={conta ? `Editar meta do ${nomeDaRede(conta)}` : 'Editar meta'}
        widthClassName="w-full max-w-none sm:max-w-[560px]"
      >
        {conta ? (
          <>
            <OverlayHeader onClose={tentarFechar}>
              <div className="stack-xs">
                <span className="inline-flex items-center gap-1.5 t-meta text-[var(--text-secondary)]">
                  <PlatformIcon platform={iconeDaConta(conta)} colored className="h-3.5 w-3.5 shrink-0" />
                  <span>{nomeDaRede(conta)}{handle ? ` ${handle}` : ''}</span>
                  <span className="text-[var(--text-tertiary)]" aria-hidden>/</span>
                  <span>Meta da conta</span>
                </span>
                <Text variant="sectionTitle" as="h2">Editar meta da conta</Text>
              </div>
            </OverlayHeader>
            <EditorDaConta
              key={conta.id}
              conta={conta}
              linhas={linhas}
              proporcaoGeral={settings.proporcaoFuncoes}
              hoje={hoje}
              onDirtyChange={setSujo}
              onCancelar={tentarFechar}
              onSalvar={salvar}
            />
          </>
        ) : null}
      </Drawer>

      <ConfirmModal
        open={confirmandoDescarte}
        message="Você tem alterações não salvas. Deseja descartá-las?"
        confirmLabel="Descartar alterações"
        cancelLabel="Continuar editando"
        onConfirm={() => {
          setConfirmandoDescarte(false);
          onClose();
        }}
        onCancel={() => setConfirmandoDescarte(false)}
      />
    </>
  );
}

function IconeDoFormato({ formato }: { formato: string }) {
  const className = 'meta-semanal-formato-icone h-4 w-4';
  if (formato === 'reels') return <Film className={className} aria-hidden />;
  if (formato === 'short') return <Smartphone className={className} aria-hidden />;
  if (formato === 'video-longo') return <MonitorPlay className={className} aria-hidden />;
  if (formato === 'carrossel') return <Layers className={className} aria-hidden />;
  if (formato === 'post-estatico') return <Image className={className} aria-hidden />;
  if (formato === 'live') return <Radio className={className} aria-hidden />;
  if (formato === 'sem-formato') return <CircleDashed className={className} aria-hidden />;
  return <FileText className={className} aria-hidden />;
}

function AvisoVigenciaFutura({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--surface-subtle)] p-2 text-[var(--text-primary)]">
      <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-accent-text)]" aria-hidden />
      <Text variant="meta" as="span" className="text-current tabular-nums">{children}</Text>
    </div>
  );
}

/**
 * Cartão recolhível de Meta semanal com hierarquia de total + limites à esquerda,
 * formatos alinhados à direita e ajuda sob demanda.
 */
export function MetaSemanalCard({
  resumo,
  onEditar,
  inicialAberta = true,
}: {
  resumo: ResumoMetaSemanal;
  onEditar: () => void;
  inicialAberta?: boolean;
}) {
  const [aberta, setAberta] = useState(inicialAberta);
  const tituloId = useId();
  const conteudoId = useId();

  return (
    <Surface as="section" padding="none" aria-labelledby={tituloId} className="meta-semanal-card">
      <CollapsibleSectionHeader
        variant="card"
        title="Meta semanal"
        titleId={tituloId}
        titleVariant="itemTitle"
        icon={<BarChart3 className="h-[18px] w-[18px]" />}
        open={aberta}
        onToggle={() => setAberta(estado => !estado)}
        controls={conteudoId}
        actions={(
          <AppButton
            variant="ghost"
            size="lg"
            iconOnly
            aria-label="Editar meta semanal"
            title="Editar meta semanal"
            onClick={onEditar}
          >
            <Pencil className="h-4 w-4" aria-hidden />
          </AppButton>
        )}
      />

      {aberta ? (
        <div id={conteudoId} className="meta-semanal-body">
          <div className="meta-semanal-grid">
            <div className="meta-semanal-main">
              <div className="meta-semanal-total">
                {resumo.total != null ? (
                  <>
                    <span className="meta-semanal-valor">{resumo.total}</span>
                    <span className="meta-semanal-unidade">{resumo.unidadeTotal}</span>
                  </>
                ) : (
                  <span className="meta-semanal-valor--vazio">Não definido</span>
                )}
                <Ajuda
                  rotulo="Como funciona a meta semanal"
                  titulo="Como funciona a meta"
                  itens={resumo.ajudaItens}
                  className="-ml-1"
                />
              </div>

              {resumo.limites.length > 0 ? (
                <div className="meta-semanal-limites">
                  {resumo.limites.map(limite => (
                    <span key={limite.rotulo}>
                      {limite.rotulo} <strong>{limite.valor}</strong>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            {resumo.formatos.length > 0 ? (
              <dl className="meta-semanal-formatos">
                {resumo.formatos.map(formato => (
                  <div key={formato.chave} className="meta-semanal-formato-linha">
                    <dt className="meta-semanal-formato-nome">
                      <IconeDoFormato formato={formato.chave} />
                      <span>{formato.rotulo}</span>
                    </dt>
                    <dd className="meta-semanal-formato-qtd">{formato.quantidade}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <div className="meta-semanal-formatos-vazio">
                <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                  Nenhum formato definido
                </Text>
              </div>
            )}
          </div>

        </div>
      ) : null}

          {resumo.avisosVisiveis.length > 0 ? (
            <div className="stack-xs px-4 pb-3">
              {resumo.avisosVisiveis.map(aviso => (
                aviso.tipo === 'vigencia-futura' ? (
                  <AvisoVigenciaFutura key={`${aviso.tipo}-${aviso.texto}`}>{aviso.texto}</AvisoVigenciaFutura>
                ) : (
                  <AvisoDaMeta key={`${aviso.tipo}-${aviso.texto}`}>{aviso.texto}</AvisoDaMeta>
                )
              ))}
            </div>
          ) : null}
  </Surface>
  );
}

/** Resumo somente leitura da meta semanal da conta; edição acontece na gaveta lateral. */
export function MetaDaContaEmbutida({ conta }: { conta: Platform }) {
  const { settings } = useEditorialPlano();
  const [editando, setEditando] = useState(false);
  const hoje = format(new Date(), 'yyyy-MM-dd');
  const linhas = settings.metasDasContas ?? [];
  const rede = redeDaConta(conta);
  const resumo = resumoMetaSemanal({
    linhas,
    platformId: conta.id,
    rede,
    hoje,
  });

  return (
    <>
      <MetaSemanalCard resumo={resumo} inicialAberta={false} onEditar={() => setEditando(true)} />
      <PainelMetaDaConta conta={editando ? conta : null} onClose={() => setEditando(false)} />
    </>
  );
}
