/**
 * Motor puro de focos editoriais temporários e detecção de conflitos.
 * Compartilhado entre frontend e MCP.
 *
 * Regras:
 * - Ao iniciar (inicio <= data <= fim e status === 'ativo'), influencia prioridades e demandas.
 * - Ao terminar (data > fim ou status !== 'ativo'), deixa de influenciar automaticamente sem alterar config permanente.
 * - Um quadro sob demanda pode receber frequência temporária, ocupando vagas da série pai por padrão.
 * - Se a frequência do foco de um quadro exceder a frequência da série pai, sinaliza conflito e respeita
 *   decisão explícita (`acaoExcedente`), nunca expandindo automaticamente.
 */

export type AlvoTipoFoco =
  | 'pilar'
  | 'familia'
  | 'serie'
  | 'quadro'
  | 'tema'
  | 'livro'
  | 'autor'
  | 'universo'
  | 'campanha';

export type StatusFoco = 'ativo' | 'pausado' | 'encerrado';
export type PrioridadeFoco = 'baixa' | 'media' | 'alta';
export type AcaoExcedenteFoco =
  | 'sinalizar'
  | 'usar_vagas_existentes'
  | 'expandir_serie_temporariamente'
  | 'ajustar_foco';

export interface FocoEditorial {
  id: string;
  nome: string;
  alvoTipo: AlvoTipoFoco;
  alvoId?: string | null;
  alvoNome?: string | null;
  inicio: string; // yyyy-MM-dd
  fim: string; // yyyy-MM-dd
  status: StatusFoco;
  encerradoEm?: string | null;
  platformIds?: readonly string[];
  formatos?: readonly string[];
  frequenciaMinimo?: number | null;
  frequenciaDesejada?: number | null;
  frequenciaMaximo?: number | null;
  frequenciaUnidade?: 'semana' | 'quinzena' | 'mes' | null;
  ocupaVagaSeriePai?: boolean;
  acaoExcedente?: AcaoExcedenteFoco;
  prioridade?: PrioridadeFoco;
  flexibilizarConcentracao?: {
    ignorarObra?: boolean;
    ignorarAssunto?: boolean;
    ignorarSaturacaoQuadro?: boolean;
  } | null;
  observacoes?: string | null;
}

export interface ConflitoFocoEditorial {
  codigo:
    | 'foco-excede-serie-pai'
    | 'focos-simultaneos-excedem-capacidade'
    | 'foco-em-pausa-editorial'
    | 'focos-duplicados-no-mesmo-alvo';
  focoIds: string[];
  severidade: 'conflito' | 'alerta';
  mensagem: string;
  opcoesResolucao?: string[];
}

export function focoVigenteNaJanela(
  foco: FocoEditorial,
  janela: { inicio: string; fim: string },
): boolean {
  if (foco.status !== 'ativo') return false;
  return foco.inicio.slice(0, 10) <= janela.fim.slice(0, 10)
    && foco.fim.slice(0, 10) >= janela.inicio.slice(0, 10);
}

export function focosVigentesNaJanela(
  focos: readonly FocoEditorial[],
  janela: { inicio: string; fim: string },
): FocoEditorial[] {
  return focos.filter(f => focoVigenteNaJanela(f, janela));
}

export function bonusPrioridadeDoFoco(prioridade: PrioridadeFoco | undefined): number {
  if (prioridade === 'alta') return 35;
  if (prioridade === 'baixa') return 12;
  return 22;
}

export function frequenciaSemanalDoFoco(foco: FocoEditorial): number {
  const base = foco.frequenciaDesejada ?? foco.frequenciaMinimo ?? 0;
  if (!base || base <= 0) return 0;
  if (foco.frequenciaUnidade === 'quinzena') return base / 2;
  if (foco.frequenciaUnidade === 'mes') return base / 4;
  return base;
}

/**
 * Detecta conflitos entre focos temporários vigentes, séries pai, pausas e capacidade semanal.
 */
export function detectarConflitosFocos(input: {
  focos: readonly FocoEditorial[];
  janela: { inicio: string; fim: string };
  series: ReadonlyArray<{
    id: string;
    name: string;
    parentId?: string | null;
    tipoAgrupamento?: string | null;
    frequenciaVezes?: number | null;
    frequenciaUnidade?: string | null;
  }>;
  capacidadeSemanal?: number | null;
  pausas?: ReadonlyArray<{ inicio: string; fim: string; escopo: string; serieId?: string | null }>;
}): ConflitoFocoEditorial[] {
  const ativos = focosVigentesNaJanela(input.focos, input.janela);
  const conflitos: ConflitoFocoEditorial[] = [];
  const seriePorId = new Map(input.series.map(s => [s.id, s]));

  // 1. Focos simultâneos no mesmo alvo
  const porAlvo = new Map<string, FocoEditorial[]>();
  for (const foco of ativos) {
    const key = `${foco.alvoTipo}:${foco.alvoId ?? foco.alvoNome ?? foco.id}`;
    const list = porAlvo.get(key) ?? [];
    list.push(foco);
    porAlvo.set(key, list);
  }
  for (const [, lista] of porAlvo.entries()) {
    if (lista.length > 1) {
      conflitos.push({
        codigo: 'focos-duplicados-no-mesmo-alvo',
        focoIds: lista.map(f => f.id),
        severidade: 'alerta',
        mensagem: `Há ${lista.length} focos simultâneos sobre o mesmo alvo (${lista.map(f => f.nome).join(' e ')}).`,
      });
    }
  }

  // 2. Foco em quadro excedendo frequência da série pai (nunca expande automaticamente!)
  for (const foco of ativos) {
    if (foco.alvoTipo !== 'quadro' || !foco.alvoId) continue;
    const quadro = seriePorId.get(foco.alvoId);
    const pai = quadro?.parentId ? seriePorId.get(quadro.parentId) : null;
    if (!pai) continue;
    const freqFoco = frequenciaSemanalDoFoco(foco);
    if (freqFoco <= 0) continue;
    const freqPai = pai.frequenciaUnidade === 'semana'
      ? (pai.frequenciaVezes ?? 0)
      : pai.frequenciaUnidade === 'quinzena'
        ? (pai.frequenciaVezes ?? 0) / 2
        : 0;

    if (freqPai > 0 && freqFoco > freqPai && foco.ocupaVagaSeriePai !== false) {
      if (foco.acaoExcedente === 'sinalizar' || !foco.acaoExcedente) {
        conflitos.push({
          codigo: 'foco-excede-serie-pai',
          focoIds: [foco.id],
          severidade: 'conflito',
          mensagem: `O foco "${foco.nome}" pede ${freqFoco}/sem no quadro, acima da frequência da série "${pai.name}" (${freqPai}/sem).`,
          opcoesResolucao: [
            'usar_vagas_existentes',
            'expandir_serie_temporariamente',
            'ajustar_foco',
          ],
        });
      }
    }
  }

  // 3. Foco sobreposto a pausa editorial
  for (const foco of ativos) {
    for (const pausa of input.pausas ?? []) {
      const sobrepoe = pausa.inicio <= foco.fim && pausa.fim >= foco.inicio;
      if (!sobrepoe) continue;
      const afeta = pausa.escopo === 'publicacao'
        || (pausa.escopo === 'serie' && pausa.serieId && pausa.serieId === foco.alvoId);
      if (afeta) {
        conflitos.push({
          codigo: 'foco-em-pausa-editorial',
          focoIds: [foco.id],
          severidade: 'alerta',
          mensagem: `O foco "${foco.nome}" coincide com uma pausa editorial (${pausa.inicio} a ${pausa.fim}).`,
        });
      }
    }
  }

  // 4. Soma das frequências mínimas de focos simultâneos excedendo capacidade semanal
  if (input.capacidadeSemanal != null && input.capacidadeSemanal > 0) {
    const somaMinimos = ativos.reduce((acc, f) => {
      if (!f.frequenciaMinimo) return acc;
      const sem = f.frequenciaUnidade === 'quinzena'
        ? f.frequenciaMinimo / 2
        : f.frequenciaUnidade === 'mes'
          ? f.frequenciaMinimo / 4
          : f.frequenciaMinimo;
      return acc + sem;
    }, 0);
    if (somaMinimos > input.capacidadeSemanal) {
      conflitos.push({
        codigo: 'focos-simultaneos-excedem-capacidade',
        focoIds: ativos.map(f => f.id),
        severidade: 'conflito',
        mensagem: `Focos simultâneos exigem ${Number(somaMinimos.toFixed(1))}/sem, acima da capacidade semanal (${input.capacidadeSemanal}/sem).`,
      });
    }
  }

  return conflitos;
}
