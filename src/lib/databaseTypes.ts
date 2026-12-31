import type { YoutubeBloco } from '../features/contents/lib/youtubeBlocos.ts';
import type { RedeDoFiltro } from '../features/contas/lib/contas.ts';
import type { EditorialSettings } from '../features/editorial/lib/editorialSettings.ts';
import type { AcompanhamentoSerie, MetaDaSerieNoEscopo } from '../features/editorial/lib/continuidadeEscopo.ts';
import type { PeriodoSelecionado } from '../features/editorial/lib/periodoEditorial.ts';
import type { AvaliacaoCriterios } from '../features/library/lib/avaliacaoCriterios.ts';
// ============================================================================
// TYPES
// ============================================================================

/** Plataforma da conta. `blog` é Blog/site; `outra` cobre cadastros fora dessas redes. */
export type RedeSocial = 'instagram' | 'tiktok' | 'youtube' | 'blog' | 'outra';

/** Estado da conexão com uma integração. Cadastrar o @ não muda este valor. */
export type ConexaoStatus = 'nao_conectada' | 'conectada' | 'expirada' | 'erro';

export interface ContaConexao {
  status: ConexaoStatus;
  /** Ex.: `instagram_graph`. Vazio enquanto não há integração. */
  provedor: string | null;
  /** Id da conta na integração, quando ela devolver. */
  contaExternaId: string | null;
  atualizadaEm: string | null;
}

/**
 * Uma conta de publicação. O nome da tabela continua `platforms`: cada linha
 * é uma conta, e os vínculos (publicações, horários, hashtags, métricas)
 * usam o `id`. O `handle` só identifica na tela e pode mudar.
 */
export interface Platform {
  id: string;
  userId: string | null;
  /** Nome de identificação da conta. */
  nome: string;
  /** Estado de cadastro: ativa para criação ou guardada só para histórico. */
  ativo: boolean;
  createdAt: string;
  /** Vazio no banco antigo ou quando o nome não indica a plataforma. */
  rede?: RedeSocial | null;
  /** O @, guardado sem arroba. */
  handle?: string | null;
  conexao?: ContaConexao;
  updatedAt?: string | null;
}

export interface DnaVoz {
  id: string;
  userId: string;
  promessaCentral: string;
  publico: string;
  tom: string;
  naoFaco: string[];
  alertas: string[];
  updatedAt: string;
}

export interface PilarPlataforma {
  pilarId: string;
  platformId: string;
  hashtags: string;
  /** 0 = domingo … 6 = sábado. Vazio = todos os dias. */
  melhoresDias: Array<0 | 1 | 2 | 3 | 4 | 5 | 6>;
  janelaHorarioInicio: string | null;
  janelaHorarioFim: string | null;
}

export interface Pilar {
  id: string;
  userId: string;
  nome: string;
  descricao: string;
  cor: string;
  ativo: boolean;
  /** Legado: a coluna existe, mas o app não grava nem usa. */
  frequenciaSemanal?: number | null;
  /** Legado: a coluna existe, mas o app não grava nem usa. */
  metaCiclo?: number | null;
  /** Legenda-base sugerida para os roteiros do pilar (migração 20261111150000). */
  legendaBase?: string | null;
  createdAt: string;
  updatedAt: string;
  plataformas: PilarPlataforma[];
}

export interface SeriePlataforma {
  serieId: string;
  /** Id da conta. */
  platformId: string;
  hashtags: string;
  /** Versão da legenda da série para esta conta. Vazio usa a legenda-base da série. */
  legenda?: string | null;
  /** Formato do destino nesta conta (conta + formato). Nulo = dedução do app. Migração 20261111150000. */
  formato?: FormatoEscolhidoNaPublicacao | null;
}

/** Seis funções fixas do produto. O agrupamento topo/meio/fundo é calculado. */
export type FuncaoEditorial = 'atrair' | 'converter' | 'aprofundar' | 'comunidade' | 'acao' | 'reter';

/** Objetivo padrão da série. `varia` deixa a escolha para cada roteiro. */
export type FuncaoPadraoSerie = FuncaoEditorial | 'varia';

/** Nível do agrupamento: família → série → quadro. Todos opcionais. */
export type SerieTipoAgrupamento = 'familia' | 'serie' | 'quadro';

/** Como o Planejamento prioriza episódios da série em "Ver o que encaixa". */
export type ModoSequenciaSerie = 'intercalar' | 'seguir_um' | 'ordem_temporada';

/** De onde veio a função do roteiro. Vazio = ainda não escolhida. */
export type FuncaoOrigem = 'herdada' | 'escolhida' | 'nenhuma' | 'aplicada' | 'migrada';

/** De onde veio o pilar. `aplicada` não existe aqui. */
export type PilarOrigem = 'herdada' | 'escolhida' | 'nenhuma';

/** O roteiro ainda é o modelo da série, ou a pessoa já escreveu por cima. */
export type ScriptOrigem = 'modelo' | 'autor';

/** `regra` segue Stories/Live/reter. `manual` foi a pessoa que marcou. */
export type ContaNaGradeOrigem = 'regra' | 'manual';

export type EnergiaNivel = 'baixa' | 'média' | 'alta';

/** Lista limpa, sem vazios nem repetidos (ignora maiúsculas). */
export function normalizeFormatoList(values: ReadonlyArray<string | null | undefined> | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values ?? []) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
  }
  return out;
}

/**
 * Lê formato_visual_padrao. Aceita text[] (depois da migração
 * 20261016190000) e o texto único antigo, que vira lista de um item.
 */
export function readFormatoList(value: unknown): string[] {
  if (Array.isArray(value)) return normalizeFormatoList(value.map(item => (typeof item === 'string' ? item : null)));
  if (typeof value !== 'string') return [];
  const text = value.trim();
  if (text.startsWith('[') && text.endsWith(']')) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) return readFormatoList(parsed);
    } catch {
      // texto comum
    }
  }
  return normalizeFormatoList([text]);
}

export interface Serie {
  id: string;
  userId: string;
  name: string;
  template: string;
  notes: string;
  /** Só a criação em massa usa (ÚNICO / SÉRIE / JANELA → Content.slotType). O Planejamento não sugere dia nem horário por ele. */
  slotPadrao: string | null;
  /** Formatos de publicação (vários). Banco antigo guardava texto único. */
  formatoVisualPadrao: string[];
  estruturaRoteiro: string | null;
  cor: string | null;
  capaUrl: string | null;
  ativa: boolean;
  /** Compatibilidade: segue o estado editorial (pausada/encerrada = arquivada). `ativa` = status 'ativa'. */
  status?: StatusSerie;
  /** Estado editorial. Ausente no banco antigo: deduzido pelo status (ver estadoDaSerie). */
  estadoEditorial?: EstadoEditorial;
  /** Período da série em temporada (yyyy-MM-dd). */
  estadoInicio?: string | null;
  estadoFim?: string | null;
  /** Série pausada: dia para lembrar de retomar. Só avisa. */
  retomarEm?: string | null;
  frequenciaRecomendada: string | null;
  /** Quantas vezes a série entra no período. Ausente no banco antigo. */
  frequenciaVezes?: number | null;
  /** Mínimo opcional de episódios no período. Ausente no banco antigo. */
  frequenciaMinimo?: number | null;
  /** Máximo opcional de episódios no período. Ausente no banco antigo. */
  frequenciaMaximo?: number | null;
  /** semana, mes ou outro texto livre. Ausente no banco antigo. */
  frequenciaUnidade?: string | null;
  /** Primeiro dia em que a frequência passa a valer. */
  frequenciaAPartirDe?: string | null;
  /**
   * Meta a cada 14 dias sem início: segunda-feira da semana da primeira ativação, fixa
   * (coluna frequencia_ancora, migração 20261111120000). Ausente no banco antigo.
   */
  frequenciaAncora?: string | null;
  /** Função herdada pelos roteiros que ainda não escolhem a própria. */
  funcaoPadrao: FuncaoPadraoSerie | null;
  /** Energia aplicada aos conteúdos criados a partir da série. */
  energiaPadrao: EnergiaNivel | null;
  /** Pilar que o conteúdo herda. Ausente no banco antigo. */
  pilarPrincipalId?: string | null;
  /** Orientações editoriais da série (coluna motivo_salvar). Ausente no banco antigo. */
  motivoSalvar?: string | null;
  motivoEnviar?: string | null;
  /** Legenda que orienta os roteiros novos da série. Ausente no banco antigo. */
  legendaBase?: string | null;
  /**
   * Título-base do YouTube longo. Um modelo por série, puxado no episódio novo.
   * Shorts continuam na legenda. Ausente antes da migração 20261123021731.
   */
  youtubeTituloBase?: string | null;
  /** Descrição-base do YouTube longo. Mesma herança do título. */
  youtubeDescricaoBase?: string | null;
  /** Série pai opcional. Null = raiz. Ausente no banco antigo. */
  parentId?: string | null;
  /** Este registro é o escopo das temporadas. Ausente no banco antigo. */
  usaTemporadas?: boolean;
  /** Família, série ou quadro. Null = deduzido pela posição na árvore. */
  tipoAgrupamento?: SerieTipoAgrupamento | null;
  /** Sem pilar de propósito: não herda o pilar do agrupamento superior. */
  semPilar?: boolean;
  /** Entra na Continuidade da Saúde. Ausente antes da migração 20261102240000: vale falso. */
  acompanharContinuidade?: boolean;
  /** Quadro com "Usar da série": a cor vem da série na hora (migração 20261103120000). */
  usaCorDaSerie?: boolean;
  /** Redes dos episódios novos deste quadro, quando a temporada não escolhe as suas. */
  focoRedes?: RedeDoFiltro[];
  /** Como priorizar episódios no Planejamento (Fase 3). Ausente antes da migração 20261105220000. */
  modoSequencia?: ModoSequenciaSerie | null;
  /** Fluxo padrão de produção dos episódios ('completo' | 'simplificado'). */
  fluxoProducaoPadrao?: FluxoProducao | null;
  /** Óticas padrão da série/quadro/família. */
  oticaIds?: string[];
  /** Comportamento de herança das óticas ('herdar' | 'personalizada' | 'nenhuma'). */
  oticasHeranca?: 'herdar' | 'personalizada' | 'nenhuma' | null;
  /** Acompanhamentos da série por escopo (serie_acompanhamento). */
  acompanhamentos?: AcompanhamentoSerie[];
  /** Frequência da série numa conta ou formato (serie_meta). A geral fica nas colunas acima. */
  metasPorEscopo?: (MetaDaSerieNoEscopo & { minimo?: number | null; maximo?: number | null })[];
  createdAt: string;
  updatedAt: string;
  pilarIds: string[];
  plataformas: SeriePlataforma[];
}

/** Temporada com identidade no escopo de uma série. */
/** Situação da série: ativa, pausada (preserva seleção para ideias) ou arquivada. */
export type SituacaoSerie = 'ativa' | 'pausada' | 'arquivada';

/** Modo de participação editorial da série. */
export type ModoParticipacao = 'recorrente' | 'alternada' | 'sob-demanda';

/** Disponibilidade semanal para planejamento/capacidade editorial. */
export type DisponibilidadeSemanal = 'reduzida' | 'normal' | 'ampliada' | 'pausa-gravacao';

/** Faixa de meta de frequência por escopo (serie_meta). */
export interface SerieMeta {
  serieId: string;
  platformId: string | null;
  formato: string | null;
  vezes?: number | null;
  minimo?: number | null;
  maximo?: number | null;
  unidade: 'semana' | 'quinzena' | 'mes' | 'bimestre' | 'trimestre' | 'semestre';
  aPartirDe: string | null;
  ancora?: string | null;
}

/** Rascunho organiza sem cobrar; ativa entra na Saúde e nas metas; pausada preserva histórico/ideias; arquivada sai de tudo. */
export type StatusSerie = 'rascunho' | 'ativa' | 'pausada' | 'arquivada';

export function readStatusSerie(value: unknown): StatusSerie | undefined {
  return value === 'rascunho' || value === 'ativa' || value === 'pausada' || value === 'arquivada' ? value : undefined;
}

/**
 * Estado editorial da série (migração 20261218213000 / Fase 1): separa existir de ter de publicar.
 * Só fixa, recorrente, alternada e em-temporada (dentro do período) geram pendência.
 */
export type EstadoEditorial = 'fixa' | 'recorrente' | 'alternada' | 'em-temporada' | 'sob-demanda' | 'experimental' | 'pausada' | 'encerrada';

export const ESTADOS_EDITORIAIS: readonly EstadoEditorial[] = [
  'fixa', 'recorrente', 'alternada', 'em-temporada', 'sob-demanda', 'experimental', 'pausada', 'encerrada',
];

export function readEstadoEditorial(value: unknown): EstadoEditorial | undefined {
  return typeof value === 'string' && (ESTADOS_EDITORIAIS as readonly string[]).includes(value)
    ? value as EstadoEditorial
    : undefined;
}

export function readModoSequencia(value: unknown): ModoSequenciaSerie | null {
  return value === 'intercalar' || value === 'seguir_um' || value === 'ordem_temporada' ? value : null;
}

/** Onde o clube se apoia. Não é conta de publicação. */
export type ClubeOrigem = 'catarse' | 'apoiase' | 'outro';

export interface Clube {
  id: string;
  userId: string;
  nome: string;
  /** Apresentação do clube, no mesmo lugar da descrição da série. */
  descricao: string;
  cor: string | null;
  /** Capa do clube, no mesmo lugar da capa da série. */
  capaUrl: string | null;
  origem: ClubeOrigem;
  url: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Pasta dentro do clube. Agrupa séries vinculadas. Não entra na árvore de séries. */
export interface ClubePasta {
  id: string;
  userId: string;
  clubeId: string;
  nome: string;
  ordem: number;
  createdAt: string;
  updatedAt: string;
}

/** Série que aparece no clube. O id da série não muda e ela continua na árvore. */
export interface ClubeSerie {
  id: string;
  userId: string;
  clubeId: string;
  serieId: string;
  pastaId: string | null;
  ordem: number;
  createdAt: string;
}

/** Aparição de um conteúdo dentro de um clube. O conteúdo continua com o mesmo id. */
export interface ClubeConteudo {
  id: string;
  userId: string;
  clubeId: string;
  contentId: string;
  /** Pasta do clube. Nulo = na raiz do clube. */
  pastaId: string | null;
  ordem: number;
  createdAt: string;
}

export interface Temporada {
  id: string;
  userId: string;
  serieId: string;
  nome: string;
  descricao?: string | null;
  /**
   * Redes que esta temporada cobre. Vazio = só agrupa episódios, de qualquer quadro, sem ordem.
   * Ex.: Instagram, TikTok e Shorts numa; YouTube longo em outra.
   */
  focoRedes?: RedeDoFiltro[];
  /** Quantidade da meta desta wave. Nulo = sem meta própria. */
  frequenciaVezes?: number | null;
  /** semana, quinzena ou mes. */
  frequenciaUnidade?: string | null;
  /** Primeiro dia da meta. Opcional: sem ele, o ciclo de 14 dias usa `frequenciaAncora`. */
  frequenciaAPartirDe?: string | null;
  /** Segunda-feira da semana da primeira ativação da meta de 14 dias (serie_meta.ancora). */
  frequenciaAncora?: string | null;
  /** Wave isolada na Saúde: conta só os episódios desta temporada. */
  acompanhar?: boolean;
  /**
   * Wave com ritmo próprio: com meta, os episódios dela saem da conta da série de cima.
   * Ligado por padrão quando há meta (serie_acompanhamento.ritmo_proprio).
   */
  ritmoProprio?: boolean;
  /** Janela do acompanhamento da wave (serie_acompanhamento.inicio / termino). */
  acompanhamentoInicio?: string | null;
  acompanhamentoTermino?: string | null;
  /** Distância máxima sem episódio da wave, em dias. */
  distanciaMaxDias?: number | null;
  /** Avisa episódios da wave em dias seguidos. */
  evitarDiasSeguidos?: boolean;
  /** Rascunho ou arquivada: fora da Saúde e da conta da série. Ausente no banco antigo = ativa. */
  status?: StatusSerie;
  /**
   * Dia em que foi arquivada (temporadas.arquivada_em). Daí em diante os episódios voltam para a série;
   * antes, vale o acompanhamento próprio. Nulo em arquivada antiga = regra de antes.
   */
  arquivadaEm?: string | null;
  createdAt: string;
}

/** Rótulo leve do roteiro. Não herda função, pilar nem estrutura de série. */
export interface Tema {
  id: string;
  userId: string;
  nome: string;
  createdAt: string;
}

export interface Cenario {
  id: string;
  userId: string;
  nome: string;
  descricao: string;
  tempoSetupMinutos: number;
  ativo: boolean;
  createdAt: string;
}

export interface Look {
  id: string;
  userId: string;
  numero: number;
  descricao: string;
  cenarioId: string | null;
  ativo: boolean;
  createdAt: string;
}

export interface BibliotecaGenero {
  id: string;
  userId: string;
  nome: string;
  tipo: string | null;
  createdAt: string;
}

export interface Anotacao {
  id: string;
  userId: string;
  itemId: string;
  texto: string;
  tipo: 'Anotação' | 'Trecho' | 'Reação' | 'Análise' | 'Ideia de conteúdo' | 'Pergunta';
  capituloRef: string | null;
  contentPotential: boolean;
  destilada?: boolean;
  createdAt: string;
  deletedAt: string | null;
}

export type BookProgress = Required<Pick<BibliotecaItem, 'paginasLidas' | 'totalPaginas' | 'percentualLido'>>;

export type FormatoLeitura = 'physical' | 'ebook' | 'audiobook';

export interface FolbitClassification {
  scheme: 'thema' | 'arco';
  code: string;
  label: string;
  version: string;
  source_level: 'work' | 'edition';
  is_primary?: boolean;
}

export interface FolbitAuthorCredit {
  author_id?: string | null;
  name: string;
  role: 'author' | 'coauthor' | 'translator' | 'illustrator' | 'editor' | 'narrator' | 'contributor';
}

export interface FolbitCoverAsset {
  asset_id: string;
  url: string;
  url_type: 'public_stable' | 'signed_renewable';
  expires_at?: string | null;
  etag?: string | null;
}

export interface FolbitExternalLink {
  provider: 'folbit';
  externalWorkId: string;
  externalEditionId: string | null;
  matchMethod: 'selected_on_create' | 'manual_link' | 'reconciled_isbn' | 'reconciled_title_author';
  editionFormat: FormatoLeitura | null;
  authorsStructured: FolbitAuthorCredit[];
  coverAsset: FolbitCoverAsset | null;
  classifications: FolbitClassification[];
  bibliographicSnapshot?: Record<string, unknown> | null;
  externalEtag?: string | null;
  externalUpdatedAt?: string | null;
}

export interface BibliotecaItem {
  id: string;
  userId: string;
  tipo: 'livro' | 'quadrinho' | 'filme' | 'série' | 'anime' | 'manga' | 'outro';
  titulo: string;
  autorDiretor: string;
  capaUrl: string | null;
  status:
    | 'Quero consumir'
    | 'Consumindo'
    | 'Pausado'
    | 'Concluído'
    | 'Quero ler'
    | 'Lendo'
    | 'Lido'
    | 'Abandonado'
    | 'Quero ver'
    | 'Assistindo'
    | 'Assistido';
  dataInicio: string | null;
  dataFim: string | null;
  avaliacao: number | null;
  notasGerais: string | null;
  potencialConteudo: number | null;
  totalPaginas: number | null;
  paginasLidas: number | null;
  /** Progresso em percentual (0–100), usado em livros/e-books com ou sem totalPaginas. */
  percentualLido?: number | null;
  /** Meta pessoal de leitura do livro (início, prazo final e progresso ao definir a meta). */
  metaDataInicio?: string | null;
  metaDataFim?: string | null;
  metaProgressoInicial?: number | null;
  /** Formato efetivamente lido (null quando não informado). */
  formatoLeitura?: FormatoLeitura | null;
  /** Marca capa customizada enviada no Criaki para não ser sobrescrita em sync bibliográfico. */
  capaCustomizadaUsuario?: boolean;
  /** Classificações estruturadas Thema + ARCO recebidas do Folbit (nunca misturadas em tags livres). */
  classificacoesBibliograficas?: FolbitClassification[];
  /** Vínculo opcional com obra/edição do Folbit (preserva biblioteca_items.id interno). */
  folbitVinculo?: FolbitExternalLink | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  generoIds: string[];
  anotacoes: Anotacao[];
  /** Ficha do item. Colunas próprias em `biblioteca_items`, não preferência. */
  ficha?: BibliotecaItemMeta;
  /** Unidade gravada no item; nula usa o padrão do formato (ver `unidadeProgressoDoItem`). */
  unidadeProgresso?: BibliotecaUnidadeProgresso | null;
  /** Histórico de progresso (tabela `biblioteca_progresso_eventos`). Vazio se a tabela não existir. */
  progressoEventos?: BibliotecaProgressoEvento[];
}

export type BibliotecaUnidadeProgresso = 'paginas' | 'capitulos' | 'episodios' | 'minutos' | 'segundos' | 'percentual';

export interface BibliotecaProgressoEvento {
  id: string;
  itemId: string;
  occurredAt: string;
  delta: number;
  valorAtual: number;
  unidade: BibliotecaUnidadeProgresso;
}

/** Unidade de progresso do item: a gravada, ou o padrão do formato (mangá conta capítulos). */
export function unidadeProgressoDoItem(item: Pick<BibliotecaItem, 'tipo' | 'unidadeProgresso'>): BibliotecaUnidadeProgresso {
  if (item.unidadeProgresso) return item.unidadeProgresso;
  if (item.tipo === 'manga') return 'capitulos';
  if (item.tipo === 'filme') return 'minutos';
  if (item.tipo === 'série' || item.tipo === 'anime') return 'episodios';
  if (item.tipo === 'outro') return 'percentual';
  return 'paginas';
}

export interface BibliotecaItemMeta {
  editora?: string;
  anoPublicacao?: string;
  isbn?: string;
  idioma?: string;
  traducao?: string;
  serieColecao?: string;
  volumeSerie?: string;
  colecaoStatus?: 'sim' | 'nao';
  colecaoNome?: string;
  generoAutor?: string;
  paisAutor?: string;
  racaAutor?: string;
  duracao?: string;
  episodios?: string;
  duracaoPorEpisodio?: string;
  roteirista?: string;
  distribuidora?: string;
  plataforma?: string;
  dataLancamento?: string;
  paisOrigem?: string;
  fazParteDeSerie?: 'sim' | 'nao';
  nomeDaSerie?: string;
  tagsPersonalizadas?: string[];
  quemIndicou?: string;
  motivoEscolha?: string;
  capitulosCobertos?: string[];
  /** Notas de 0 a 5 por critério (coluna jsonb `avaliacao_criterios`). */
  avaliacaoCriterios?: AvaliacaoCriterios;
}

export interface ScriptNoteReply {
  id: string;
  comment: string;
  authorName?: string;
  createdAt: string;
}

/**
 * Comentário do roteiro (JSON em contents.script_notes).
 * A âncora fica no próprio roteiro (<span data-comment-id="id">); `selection` é a posição na criação (legado).
 */
export interface ScriptNote {
  id: string;
  text: string;
  selection: { from: number; to: number };
  comment: string;
  color: string;
  createdAt: string;
  authorName?: string;
  replies?: ScriptNoteReply[];
  resolvedAt?: string | null;
  /** `'reference'` guarda referências visuais ancoradas ao texto (`links` + nota curta em `comment`). */
  kind?: 'comment' | 'reference';
  links?: string[];
}

/** Como o roteiro é escrito: texto corrido, vídeo do YouTube (seções e "Na tela") ou telas de carrossel. */
export type WritingMode = 'texto' | 'youtube' | 'carrossel';
export type FluxoProducao = 'completo' | 'simplificado';
export type PostItOrigem = 'manual' | 'sugestao' | 'compromisso';

/** Link (URL) ou nota livre de imagem de uma tela, para usar depois no design. */
export interface CarouselImageRef {
  id: string;
  value: string;
}

/** Uma tela do carrossel (JSON em contents.carousel_slides). */
export interface CarouselSlide {
  id: string;
  /** HTML do editor de texto. */
  html: string;
  images: CarouselImageRef[];
  /** Comentários ancorados no texto desta tela. */
  comments?: ScriptNote[];
}

export type PublicationKind = 'post' | 'repost' | 'teste';
export type OrigemPublicacao = 'exclusivo' | 'republicacao' | 'teste';

/**
 * Situação da publicação na conta.
 * `agendada` é legado no banco; o app lê como `prevista` (parte 1 da migração).
 */
export type PublicacaoStatus =
  | 'prevista'
  | 'programada'
  | 'publicada'
  | 'nao_publicada'
  | 'removida'
  | 'agendada';

/**
 * Publicação: a ocorrência de um conteúdo numa conta. Conta, legenda, datas,
 * status, link e métricas são desta publicação, não do conteúdo.
 */
export interface ContentPlataforma {
  id: string;
  contentId: string;
  /** Id da conta (`platforms.id`). */
  platformId: string;
  legenda: string;
  hashtags: string;
  publishDate: string | null;
  publishTime?: string | null;
  publishDateEnabled?: boolean;
  /** post = publicação original, repost = republicação, teste = Reel/publicação de teste (fora da meta regular) */
  publicationKind?: PublicationKind;
  /** Override manual opcional de origem (exclusivo | republicacao | teste). Null = derivado automaticamente. */
  origemPublicacao?: OrigemPublicacao | null;
  /** Ciclo de publicação. 1 = original; 2+ = reaproveitamento. Ausente no banco antigo = 1. */
  ciclo?: number;
  status?: PublicacaoStatus;
  /** O que a pessoa informou. A API, na fase 3, não apaga este valor. */
  realizadaManualEm?: string | null;
  realizadaApiEm?: string | null;
  postCodigo?: string | null;
  postUrl?: string | null;
  /** Id da publicação na integração. Só a integração preenche. */
  externoId?: string | null;
  /** Verdadeiro: versão própria. Falso: acompanha a legenda-base do conteúdo. */
  legendaPropria?: boolean;
  /** Usado em reposts. Ausente no banco antigo conta como verdadeiro. */
  contaNaGrade?: boolean;
  /**
   * Formato escolhido para esta publicação.
   * YouTube: Shorts ou vídeo longo. Instagram e TikTok: vídeo (reels) ou carrossel.
   * Null = sem escolha: vale o formato do conteúdo ou a dedução.
   */
  formatoPublicacao?: FormatoEscolhidoNaPublicacao | null;
}

/** Formato marcado na publicação ao criar ou ao trocar o chip da rede. */
export type FormatoEscolhidoNaPublicacao = 'short' | 'video-longo' | 'reels' | 'carrossel' | 'stories';

/** Migração do formato por publicação (Shorts ou vídeo longo no YouTube). */
export const MIGRACAO_FORMATO_PUBLICACAO = '20261103200000_formato_da_publicacao';

export type TipoDerivacao = 'derivado' | 'recorte' | 'adaptacao' | 'continuacao' | 'nova-versao';

export const TIPOS_DERIVACAO: readonly TipoDerivacao[] = [
  'derivado', 'recorte', 'adaptacao', 'continuacao', 'nova-versao',
];

export function readTipoDerivacao(value: unknown): TipoDerivacao | null {
  return typeof value === 'string' && (TIPOS_DERIVACAO as readonly string[]).includes(value)
    ? value as TipoDerivacao
    : null;
}

export interface AnotacaoConteudo {
  anotacaoId: string;
  contentId: string;
  userId: string;
  createdAt: string;
}

export interface EditorialOperacaoLog {
  id: string;
  userId: string;
  tipo: string;
  origem: 'app' | 'mcp';
  resumo: string;
  snapshotAntes: Record<string, unknown>;
  afetadosCount: number;
  revertidaEm: string | null;
  createdAt: string;
}

export interface Content {
  id: string;
  userId: string;
  title: string;
  status: string;
  classificacao?: string | null;
  slotType: 'ÚNICO' | 'SÉRIE' | 'JANELA' | null;
  seriesId: string | null;
  pilarId: string | null;
  lookId: string | null;
  cenarioId: string | null;
  bibliotecaItemId: string | null;
  /** Livros citados. Lista vazia ainda usa o livro único quando ele existir. */
  livroIds?: string[];
  formatoVisual: string | null;
  energiaNecessaria: EnergiaNivel | null;
  /** Valor gravado. Vazio quando a origem ainda lê a série. */
  funcao: FuncaoEditorial | null;
  funcaoOrigem: FuncaoOrigem | null;
  /** Preenchido na primeira publicação. A partir daí a série não altera este roteiro. */
  classificacaoCongeladaEm: string | null;
  /** Quando falso, o roteiro fica de fora da grade. */
  contaNaGrade: boolean;
  /** Por que conta ou não. Ausente no banco antigo. */
  contaNaGradeOrigem?: ContaNaGradeOrigem | null;
  /** Pilar veio da série, foi escolhido, ou a pessoa tirou. */
  pilarOrigem?: PilarOrigem | null;
  /** Modelo da série ou texto da pessoa. Não é análise do conteúdo. */
  scriptOrigem?: ScriptOrigem | null;
  /** true/false manda; null herda de scriptOrigem/texto. */
  pautaDefinida?: boolean | null;
  /** Rede de referência no momento da primeira publicação. */
  redeReferenciaCongeladaId?: string | null;
  /** Legenda compartilhada. Cada rede usa esta até adaptar a própria. */
  legendaBase?: string | null;
  /**
   * Título do vídeo longo neste episódio. Vazio na criação recebe o modelo da série.
   * Ausente quando a coluna não veio na leitura: gravar não apaga o valor do servidor.
   */
  youtubeTitulo?: string | null;
  /** Descrição do vídeo longo neste episódio. Shorts não usam este campo. */
  youtubeDescricao?: string | null;
  /**
   * Blocos da visão em colunas do YouTube longo.
   * Ausente quando a coluna não veio na leitura. `null` = o roteiro ainda é só texto corrido.
   */
  youtubeBlocos?: YoutubeBloco[] | null;
  publishDate: string | null;
  publishTime?: string | null;
  recordingDate: string | null;
  /** Horário local da gravação. Ausente no banco antigo. */
  recordingTime?: string | null;
  recordedAt?: string | null;
  /** Edição concluída ou dispensada: Edição · Pronto para publicar. Ausente quando não foi carregado. */
  edicaoConcluidaEm?: string | null;
  /** A pessoa dispensou a edição em vez de concluí-la. */
  edicaoDispensada?: boolean;
  postedAt?: string | null;
  /** Quando entrou na etapa atual. Ausente no banco antigo; a ordenação usa a criação. */
  statusEnteredAt?: string | null;
  publishDateEnabled?: boolean;
  recordingDateEnabled?: boolean;
  link: string | null;
  script: string | null;
  scriptNotes: ScriptNote[];
  tags: string[];
  /** Temas leves, como Halloween. Ausente enquanto o vínculo não foi carregado. */
  temaIds?: string[];
  /** Conteúdo do qual este deriva. Distinto de republicação. Ausente no banco antigo. */
  origemConteudoId?: string | null;
  /** Tipo de derivação em relação ao conteúdo de origem. Ausente no banco antigo. */
  tipoDerivacao?: TipoDerivacao | null;
  /** Indica se este conteúdo depende do conteúdo de origem. Ausente no banco antigo. */
  dependeDaOrigem?: boolean;
  /** Indica se esta é a versão vigente quando há derivações do tipo nova-versao. */
  versaoVigente?: boolean;
  /** Override de fluxo de produção ('completo' | 'simplificado'). Null/undefined herda da série. */
  fluxoProducao?: FluxoProducao | null;
  /** Óticas editoriais vinculadas ao conteúdo (N:N). */
  oticaIds?: string[];
  /** Origem das óticas no conteúdo ('herdada' | 'escolhida' | 'nenhuma'). */
  oticasOrigem?: 'herdada' | 'escolhida' | 'nenhuma' | null;
  /** Temporada do escopo ativo. Ausente no banco antigo. */
  temporadaId?: string | null;
  /**
   * Casa da peça exclusiva de um clube. Nulo no episódio de série ou quadro.
   * Ausente quando a coluna não veio na leitura: gravar não apaga o valor do servidor.
   */
  clubeId?: string | null;
  /** Posição do episódio na temporada ou na lista da série. Ausente sem a migração ou quando não foi carregado. */
  ordemEpisodio?: number | null;
  notes: string | null;
  referencias: string | null;
  /** Notas livres ao lado do roteiro. Ausente enquanto o corpo não foi carregado. */
  writingNotes?: string | null;
  /** Modo de escrita. Ausente quando o banco ainda não tem a coluna (vale como texto). */
  writingMode?: WritingMode;
  /** Proposta do vídeo (modo YouTube). Ausente enquanto o corpo não foi carregado ou sem a migração. */
  proposta?: string | null;
  /** Telas do modo Carrossel. Ausente enquanto o corpo não foi carregado. */
  carouselSlides?: CarouselSlide[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  /** Arquivamento editorial reversível. Exclusão continua usando deletedAt. */
  archivedAt?: string | null;
  /** Identificador da antiga tabela ideas, usado para migração e deduplicação. */
  legacyIdeaId?: string | null;
  plataformas: ContentPlataforma[];
}

export interface Idea {
  id: string;
  userId: string;
  title: string | null;
  notes: string | null;
  text: string;
  pilarId: string | null;
  seriesId: string | null;
  origemId: string | null;
  promotedToContentId: string | null;
  demotedFromContentId: string | null;
  archived: boolean;
  createdAt: string;
}

export interface ProjetoEtapa {
  id: string;
  projetoId: string;
  nome: string;
  ordem: number;
  status: 'pendente' | 'em_andamento' | 'concluída';
  dataPrazo: string | null;
  createdAt: string;
}

/** Livro usado nas atividades de um projeto. Pode apontar para a biblioteca ou só ter nome. */
export interface ProjetoLivro {
  id: string;
  projetoId: string;
  userId: string;
  nome: string;
  bibliotecaItemId: string | null;
  totalPaginas?: number | null;
  metaPaginasDia?: number | null;
  dataInicio?: string | null;
  dataFim?: string | null;
  /** Meta de leitura dentro deste projeto (dataFimMeta preenchida = tem prazo). */
  dataInicioMeta?: string | null;
  dataFimMeta?: string | null;
  progressoInicial?: number | null;
  createdAt: string;
}

export interface Projeto {
  id: string;
  userId: string;
  nome: string;
  /**
   * A coluna `projetos.tipo` não tem CHECK.
   * `campanha` é legado de publi. `producao` permanece e não é reclassificado sozinho.
   */
  tipo: 'campanha' | 'publi' | 'parceria' | 'producao' | 'outro' | 'evento' | 'maratona';
  /** Nome livre quando `tipo` é `outro`. Reaparece como opção nos outros projetos. */
  tipoPersonalizado?: string | null;
  status: string;
  dataInicio: string | null;
  dataFim: string | null;
  /** Dias de antecedência do aviso. 0–120, ou vazio. Usado quando `tipo` é `evento`. */
  avisoDias: number | null;
  metaConteudos: number | null;
  bibliotecaItemId: string | null;
  brand: string | null;
  brandColor: string | null;
  color: string | null;
  value: number | null;
  currency: string;
  driveUrl: string | null;
  shareToken: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  etapas: ProjetoEtapa[];
  contentIds: string[];
  livros?: ProjetoLivro[];
}

export function normalizeProjetoTipo(tipo: Projeto['tipo'] | string): Projeto['tipo'] {
  // `campanha` é o valor legado. `evento` permanece; o banco não restringe o texto.
  return tipo === 'campanha' ? 'publi' : (tipo as Projeto['tipo']);
}

export interface RecordingBlockContent {
  blockId: string;
  contentId: string;
  ordem: number;
  gravado: boolean;
}

export interface RecordingBlock {
  id: string;
  userId: string;
  name: string;
  lookLabel?: string | null;
  cenarioLabel?: string | null;
  productionNotes?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
  contents: RecordingBlockContent[];
}

export interface TemplateBloco {
  id: string;
  tipo: 'fixo' | 'variavel';
  label: string;
  conteudo: string;
  placeholder: string;
}

export interface Template {
  id: string;
  userId: string;
  nome: string;
  type?: 'roteiro' | 'legenda' | 'outro';
  platformId: string | null;
  seriesId: string | null;
  estrutura: TemplateBloco[];
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PlanoLeituraEvento {
  totalPaginas: number;
  metaPaginasDia: number | null;
  paginaInicial: number | null;
}

export interface AgendaItem {
  id: string;
  userId: string;
  title: string;
  date: string;
  time: string | null;
  /** `Entrega` é o valor antigo. Os novos tipos não reescrevem os registros existentes. */
  tipo: 'Reunião' | 'Escrever roteiro' | 'Enviar roteiro' | 'Publicação' | 'Período de leitura' | 'Outro' | 'Entrega';
  projetoId: string | null;
  notes?: string | null;
  /** Último dia inclusive. Usado pelo período de leitura. Vazio = só `date`. */
  dateEnd?: string | null;
  projetoLivroId?: string | null;
  /** Livro da Biblioteca do período de leitura. Funciona com ou sem projeto. */
  bibliotecaItemId?: string | null;
  planoLeitura?: PlanoLeituraEvento | null;
  completedAt?: string | null;
  createdAt: string;
}

/** Nota anterior à ideia. Pode estar vazia ou puxar um conteúdo sem alterar o status. */
export interface PlanejamentoPostIt {
  id: string;
  userId: string;
  texto: string;
  date: string | null;
  contentId: string | null;
  /** Série, pilar e função anotados antes de virar roteiro. */
  serieId?: string | null;
  pilarId?: string | null;
  objetivo?: FuncaoEditorial | null;
  /** Redes onde vai sair. Só a plataforma, sem conta. */
  redes?: RedeDoFiltro[];
  /** Contas onde vai sair. Vazio = só a rede. */
  contaIds?: string[];
  /** true/false manda; null herda do texto. */
  pautaDefinida?: boolean | null;
  /** Posição dentro do dia. Sem número, fica na ordem em que foi criado. */
  ordem?: number | null;
  /** Post-it fixado em destaque no planejamento. Ausente no banco antigo. */
  fixado?: boolean;
  /** Origem da decisão na grade: manual (protegida por padrão), sugestao ou compromisso. */
  origem?: PostItOrigem | null;
  createdAt: string;
  updatedAt: string;
}

export interface GoldenRule {
  id: string;
  userId: string;
  descricao: string;
  titulo?: string | null;
  cor?: string | null;
  tipo: 'pilar' | 'série' | 'formato' | 'publi' | 'plataforma';
  condicao: 'recomendado' | 'impedir';
  periodo: 'semana' | 'quinzena' | 'mensal';
  valor: number;
  minimo?: number | null;
  maximo?: number | null;
  ativa: boolean;
  createdAt: string;
}

/** De onde vieram os números. Nada é estimado pelo app. */
export type MetricaOrigem = 'manual' | 'importacao' | 'api';

export interface ContentMetric {
  id: string;
  userId: string;
  contentId: string;
  /** Id da conta. */
  platformId: string;
  /** Publicação dona destes números. Vazio em métrica antiga ainda sem publicação única. */
  publicacaoId?: string | null;
  origem?: MetricaOrigem;
  /** Última atualização dos números. */
  atualizadoEm?: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  reposts: number | null;
  newFollowers: number | null;
  accountsReached: number | null;
  watchTime: number | null;
  retentionRate: number | null;
  completionRate: number | null;
  qualitativeNotes: string | null;
  registeredAt: string;
  createdAt: string;
}

/** Leitura da conta num dia. Não entra na Saúde. */
export interface ContaMetrica {
  id: string;
  userId: string;
  platformId: string;
  registradoEm: string;
  seguidores: number | null;
  alcance: number | null;
  visualizacoes: number | null;
  interacoes: number | null;
  janelaDias: number | null;
  extras: Record<string, unknown>;
  origem: MetricaOrigem;
  externoRef: string | null;
  nota: string;
  createdAt: string;
  updatedAt: string;
}

/** Período guardado na área de Análises. Não entra na Saúde. */
export interface PeriodoAnalise {
  id: string;
  userId: string;
  nome: string;
  inicio: string;
  fim: string;
  oQueMudei: string;
  conclusao: string;
  contaIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PostingTimeEntry {
  id: string;
  userId: string;
  /** Id da conta. null = horário geral, usado pelas contas sem horário próprio no dia. */
  platformId: string | null;
  /** 0 = domingo … 6 = sábado */
  weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** Formato "HH:MM" */
  time: string;
  createdAt: string;
}

export interface AppData {
  platforms: Platform[];
  preferences: Record<string, any>;
  dnaVoz: DnaVoz | null;
  pilares: Pilar[];
  series: Serie[];
  temas: Tema[];
  temporadas: Temporada[];
  clubes: Clube[];
  clubeConteudos: ClubeConteudo[];
  clubePastas: ClubePasta[];
  clubeSeries: ClubeSerie[];
  cenarios: Cenario[];
  looks: Look[];
  bibliotecaGeneros: BibliotecaGenero[];
  bibliotecaItems: BibliotecaItem[];
  contents: Content[];
  ideas: Idea[];
  projetos: Projeto[];
  recordingBlocks: RecordingBlock[];
  templates: Template[];
  agendaItems: AgendaItem[];
  postIts: PlanejamentoPostIt[];
  goldenRules: GoldenRule[];
  contentMetrics: ContentMetric[];
  /** Leituras de seguidores, alcance e visualizações da conta. Fora da Saúde. */
  contasMetricas: ContaMetrica[];
  /** Períodos salvos em Análises, com as contas escolhidas. Fora da Saúde. */
  periodosAnalise: PeriodoAnalise[];
  postingTimeEntries: PostingTimeEntry[];
  /** Ajustes e decisões do editorial. Uma conta, várias decisões de intervalo. */
  editorial: EditorialSettings;
  /** Janela reaberta na aba Período. Null abre na semana de hoje. */
  editorialVisao: PeriodoSelecionado | null;
}

export type AppDataDomain =
  | 'bootstrap'
  | 'content'
  | 'content-schedule'
  | 'content-summary'
  | 'library-generos'
  | 'ideas'
  | 'library'
  | 'projects'
  | 'recording'
  | 'templates'
  | 'agenda'
  | 'planejamento'
  | 'analytics'
  | 'rules'
  | 'voice'
  | 'production'
  | 'schedule';

