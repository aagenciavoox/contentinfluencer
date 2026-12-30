// Gerado automaticamente por `npm --prefix mcp run edge:build`.
// Edite os arquivos em mcp/src/ e rode o build antes do deploy.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// src/edge/entry.ts
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

// src/server.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

// src/tools/agenda.ts
import { z } from "zod";

// ../src/features/contents/lib/postingWindow.ts
var POSTING_WINDOWS = [
  { id: "manha", label: "Manh\xE3", color: "var(--accent-blue)", defaultTime: "09:00" },
  { id: "tarde", label: "Tarde", color: "var(--accent-orange)", defaultTime: "14:00" },
  { id: "noite", label: "Noite", color: "var(--accent-purple)", defaultTime: "20:00" }
];
function getPostingWindowFromTime(publishTime) {
  if (!publishTime?.trim()) return null;
  const [hoursPart] = publishTime.split(":");
  const hours = Number(hoursPart);
  if (Number.isNaN(hours)) return null;
  if (hours >= 5 && hours < 12) return POSTING_WINDOWS[0];
  if (hours >= 12 && hours < 18) return POSTING_WINDOWS[1];
  return POSTING_WINDOWS[2];
}

// ../src/features/contents/lib/temas.ts
function normalizarNomeTema(nome) {
  return nome.trim().replace(/\s+/g, " ");
}
function chaveTema(nome) {
  return normalizarNomeTema(nome).toLocaleLowerCase("pt-BR");
}
function chaveSemAcento(nome) {
  return normalizarNomeTema(nome).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
function ehParPluralSingularPalavra(a, b) {
  if (a === b) return true;
  return `${a}s` === b || `${b}s` === a || `${a}es` === b || `${b}es` === a;
}
function ehPluralSingular(a, b) {
  if (a === b) return false;
  const palavrasA = a.split(" ");
  const palavrasB = b.split(" ");
  if (palavrasA.length !== palavrasB.length) return false;
  return palavrasA.every((palavra, i) => ehParPluralSingularPalavra(palavra, palavrasB[i]));
}
function distanciaLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let anterior = new Array(n + 1);
  let atual = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) {
    anterior[j] = j;
  }
  for (let i = 1; i <= m; i += 1) {
    atual[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      atual[j] = Math.min(
        anterior[j] + 1,
        atual[j - 1] + 1,
        anterior[j - 1] + custo
      );
    }
    const troca = anterior;
    anterior = atual;
    atual = troca;
  }
  return anterior[n];
}
var PRIORIDADE_MOTIVO = {
  exato: 0,
  plural: 1,
  aproximado: 2
};
function temasSemelhantes(nomeDigitado, catalogo) {
  const chaveAlvo = chaveSemAcento(nomeDigitado);
  if (!chaveAlvo) return [];
  const encontrados = [];
  for (const tema of catalogo) {
    const chaveAtual = chaveSemAcento(tema.nome);
    if (!chaveAtual) continue;
    if (chaveAtual === chaveAlvo) {
      encontrados.push({ tema, motivo: "exato", distancia: 0 });
      continue;
    }
    if (ehPluralSingular(chaveAlvo, chaveAtual)) {
      encontrados.push({
        tema,
        motivo: "plural",
        distancia: Math.abs(chaveAlvo.length - chaveAtual.length)
      });
      continue;
    }
    if (Math.min(chaveAlvo.length, chaveAtual.length) >= 5) {
      const distancia = distanciaLevenshtein(chaveAlvo, chaveAtual);
      if (distancia > 0 && distancia <= 2) {
        encontrados.push({ tema, motivo: "aproximado", distancia });
      }
    }
  }
  return encontrados.sort((a, b) => {
    const diffMotivo = PRIORIDADE_MOTIVO[a.motivo] - PRIORIDADE_MOTIVO[b.motivo];
    if (diffMotivo !== 0) return diffMotivo;
    if (a.distancia !== b.distancia) return a.distancia - b.distancia;
    return a.tema.nome.localeCompare(b.tema.nome, "pt-BR");
  });
}
function estatisticasDeTemas(temas, contents, ordenarPor = "uso") {
  const conteudosPorTema = /* @__PURE__ */ new Map();
  for (const content of contents) {
    if (content.deletedAt != null) continue;
    if (!Array.isArray(content.temaIds)) continue;
    const vistosNoConteudo = /* @__PURE__ */ new Set();
    for (const temaId of content.temaIds) {
      if (!temaId || vistosNoConteudo.has(temaId)) continue;
      vistosNoConteudo.add(temaId);
      const lista = conteudosPorTema.get(temaId);
      if (lista) {
        lista.push(content.id);
      } else {
        conteudosPorTema.set(temaId, [content.id]);
      }
    }
  }
  const estatisticas = temas.map((tema) => {
    const conteudoIds = conteudosPorTema.get(tema.id) ?? [];
    return {
      tema,
      temaId: tema.id,
      nome: tema.nome,
      contagem: conteudoIds.length,
      semUso: conteudoIds.length === 0,
      conteudoIds
    };
  });
  return estatisticas.sort((a, b) => {
    if (ordenarPor === "nome") {
      return a.nome.localeCompare(b.nome, "pt-BR");
    }
    if (b.contagem !== a.contagem) {
      return b.contagem - a.contagem;
    }
    return a.nome.localeCompare(b.nome, "pt-BR");
  });
}

// src/campos.ts
var JANELAS = ["manha", "tarde", "noite"];
var HORA_DA_JANELA = Object.fromEntries(
  POSTING_WINDOWS.map((window2) => [window2.id, window2.defaultTime])
);
var JANELA_ROTULO = Object.fromEntries(
  POSTING_WINDOWS.map((window2) => [window2.id, window2.label])
);
var FORMATOS_VISUAIS = [
  "Talking Head",
  "Tela Verde",
  "Voiceover",
  "POV Texto",
  "Reacao",
  "Vlog",
  "Misto"
];
var FORMATOS_PUBLICACAO = [
  "Reels",
  "Carrossel",
  "Post est\xE1tico",
  "V\xEDdeo longo",
  "Stories"
];
var FORMATO_DESCRICAO = "Formato visual do roteiro (Talking Head, Tela Verde, Voiceover, POV Texto, Reacao, Vlog, Misto) ou formato de publica\xE7\xE3o (Reels, Carrossel, Post est\xE1tico, V\xEDdeo longo, Stories). Texto livre tamb\xE9m vale.";
function listaDeFormatos(value) {
  let itens = [];
  if (Array.isArray(value)) itens = value;
  else if (typeof value === "string") {
    const texto3 = value.trim();
    itens = [texto3];
    if (texto3.startsWith("[") && texto3.endsWith("]")) {
      try {
        const lido = JSON.parse(texto3);
        if (Array.isArray(lido)) itens = lido;
      } catch {
      }
    }
  }
  const vistos = /* @__PURE__ */ new Set();
  const saida = [];
  for (const item of itens) {
    const texto3 = typeof item === "string" ? item.trim() : "";
    if (!texto3 || vistos.has(texto3.toLowerCase())) continue;
    vistos.add(texto3.toLowerCase());
    saida.push(texto3);
  }
  return saida;
}
function primeiroFormato(value) {
  return listaDeFormatos(value)[0] ?? null;
}
function horaCurta(value) {
  if (!value?.trim()) return null;
  const match2 = value.trim().match(/^(\d{2}):(\d{2})/);
  return match2 ? `${match2[1]}:${match2[2]}` : null;
}
function janelaDaHora(hora) {
  const curta2 = horaCurta(hora);
  return curta2 ? getPostingWindowFromTime(curta2)?.id ?? null : null;
}
function horaEscolhida(hora, janela) {
  if (hora !== void 0) return hora ? horaCurta(hora) : null;
  if (janela) return HORA_DA_JANELA[janela];
  if (janela === null) return null;
  return void 0;
}
function resolverTemas(catalogo, pedidos, novoId) {
  const todos = [...catalogo];
  const criados = [];
  const ids = [];
  const vistos = /* @__PURE__ */ new Set();
  for (const bruto of pedidos) {
    const nome = normalizarNomeTema(bruto);
    if (!nome) continue;
    const chave = chaveTema(nome);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const existente = todos.find((tema2) => tema2.id === bruto) ?? todos.find((tema2) => chaveTema(tema2.nome) === chave);
    if (existente) {
      ids.push(existente.id);
      continue;
    }
    const tema = { id: novoId(), nome };
    todos.push(tema);
    criados.push(tema);
    ids.push(tema.id);
  }
  return { ids, criados };
}
var FICHA_PARA_APP = {
  editora: "editora",
  ano_publicacao: "anoPublicacao",
  isbn: "isbn",
  idioma: "idioma",
  traducao: "traducao",
  serie_colecao: "serieColecao",
  colecao_status: "colecaoStatus",
  colecao_nome: "colecaoNome",
  genero_autor: "generoAutor",
  pais_autor: "paisAutor",
  raca_autor: "racaAutor",
  duracao: "duracao",
  episodios: "episodios",
  duracao_por_episodio: "duracaoPorEpisodio",
  roteirista: "roteirista",
  distribuidora: "distribuidora",
  plataforma: "plataforma",
  data_lancamento: "dataLancamento",
  pais_origem: "paisOrigem",
  faz_parte_de_serie: "fazParteDeSerie",
  nome_da_serie: "nomeDaSerie",
  tags: "tagsPersonalizadas",
  quem_indicou: "quemIndicou",
  motivo_escolha: "motivoEscolha",
  capitulos_cobertos: "capitulosCobertos"
};
var FICHA_LISTAS = /* @__PURE__ */ new Set(["tags", "capitulos_cobertos"]);
var FICHA_SIM_NAO = /* @__PURE__ */ new Set(["colecao_status", "faz_parte_de_serie"]);
function limparTexto(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}
function limparLista(value) {
  if (!Array.isArray(value)) return null;
  const itens = value.map((item) => typeof item === "string" ? item.trim() : "").filter(Boolean);
  return itens.length ? itens : null;
}
function lerFicha(bruto) {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return {};
  const source = bruto;
  const ficha = {};
  for (const campo of Object.keys(FICHA_PARA_APP)) {
    const appKey = FICHA_PARA_APP[campo];
    const value = source[appKey] ?? source[campo];
    if (FICHA_LISTAS.has(campo)) {
      const lista = limparLista(value);
      if (lista) ficha[campo] = lista;
      continue;
    }
    if (FICHA_SIM_NAO.has(campo)) {
      if (value === "sim" || value === "nao") ficha[campo] = value;
      continue;
    }
    const texto3 = limparTexto(value);
    if (texto3) ficha[campo] = texto3;
  }
  return ficha;
}
function aplicarFicha(atual, patch) {
  const next = { ...atual };
  for (const [campo, value] of Object.entries(patch)) {
    if (value === void 0 || !(campo in FICHA_PARA_APP)) continue;
    if (value === null) {
      delete next[campo];
      continue;
    }
    if (FICHA_LISTAS.has(campo)) {
      const lista = limparLista(value);
      if (lista) next[campo] = lista;
      else delete next[campo];
      continue;
    }
    if (FICHA_SIM_NAO.has(campo)) {
      if (value === "sim" || value === "nao") next[campo] = value;
      else delete next[campo];
      continue;
    }
    const texto3 = limparTexto(value);
    if (texto3) next[campo] = texto3;
    else delete next[campo];
  }
  const stored = {};
  for (const campo of Object.keys(next)) {
    stored[FICHA_PARA_APP[campo]] = next[campo];
  }
  return stored;
}

// ../src/features/editorial/lib/funcaoEditorial.ts
var FUNCOES = [
  "atrair",
  "converter",
  "aprofundar",
  "comunidade",
  "acao",
  "reter"
];
function isFuncaoEditorial(value) {
  return typeof value === "string" && FUNCOES.includes(value);
}

// ../src/features/editorial/lib/funcoes.ts
var FUNCOES_DA_GRADE = FUNCOES.filter((funcao) => funcao !== "reter");
var FUNCAO_LABELS = {
  atrair: "Atrair alcance",
  converter: "Converter em seguidor",
  aprofundar: "Aprofundar",
  comunidade: "Comunidade",
  acao: "Levar \xE0 a\xE7\xE3o",
  reter: "Reter"
};
var FUNIL_DA_FUNCAO = {
  atrair: "topo",
  converter: "topo",
  aprofundar: "meio",
  comunidade: "meio",
  acao: "fundo",
  reter: null
};
function normalizarFormato(formato) {
  return (formato ?? "").trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}
function contaNaGradePadrao(formato, _funcao) {
  const normalized = normalizarFormato(formato);
  return normalized !== "stories" && normalized !== "story";
}

// src/editorial.ts
var MIGRACAO_FUNCOES = "supabase/migrations/20261004100000_funcoes_editoriais.sql";
var MIGRACAO_PUBLICACOES = "supabase/migrations/20261004110000_publicacoes.sql";
var MIGRACAO_GRAVACAO = "supabase/migrations/20261004230000_content_recording_time.sql";
var MIGRACAO_TEMAS = "supabase/migrations/20261004233000_temas_roteiro.sql";
var MIGRACAO_POSTITS = "supabase/migrations/20261004223000_planejamento_postits.sql";
var FUNCAO_ORIGENS = ["herdada", "escolhida", "nenhuma", "aplicada", "migrada"];
var PUBLICACAO_STATUS = ["prevista", "programada", "agendada", "publicada", "nao_publicada", "removida"];
var TIPOS_PROJETO = ["evento", "publi", "producao", "outro", "campanha"];
var ORIGENS = new Set(FUNCAO_ORIGENS);
function isFuncao(value) {
  return isFuncaoEditorial(value);
}
function funcaoHerdavel(serie) {
  const padrao = serie?.funcao_padrao;
  return isFuncao(padrao) ? padrao : null;
}
function livrosDoConteudo(row) {
  const fromList = Array.isArray(row.livro_ids) ? row.livro_ids.filter((id) => typeof id === "string" && id.trim().length > 0).map((id) => id.trim()) : [];
  const unique = [...new Set(fromList)];
  if (unique.length > 0) return unique;
  const single = row.biblioteca_item_id?.trim();
  return single ? [single] : [];
}
function unirLivros(livroIds, bibliotecaItemId) {
  const list = [...new Set((livroIds ?? []).map((id) => id.trim()).filter(Boolean))];
  const single = bibliotecaItemId?.trim() || null;
  if (single && !list.includes(single)) list.unshift(single);
  return list;
}
function parsePostCode(url) {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  const path = parsed.pathname;
  if (host === "vm.tiktok.com") return null;
  if (host === "instagram.com" || host.endsWith(".instagram.com")) {
    return path.match(/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i)?.[1] ?? null;
  }
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    return path.match(/\/@[^/]+\/video\/(\d+)/)?.[1] ?? null;
  }
  return null;
}
function dataMaisAntiga(values) {
  let best = null;
  for (const value of values) {
    if (!value) continue;
    const time = Date.parse(value);
    if (Number.isNaN(time)) continue;
    if (!best || time < best.time) best = { time, value };
  }
  return best?.value ?? null;
}
function patchPrimeiraPublicacao(content, serie, now, realizadas, postUrl, herancaResolvida) {
  const patch = {
    status: "Publicado",
    posted_at: dataMaisAntiga(realizadas) ?? content.posted_at ?? now
  };
  if (!content.link && postUrl) patch.link = postUrl;
  if (!content.classificacao_congelada_em) {
    patch.classificacao_congelada_em = now;
    if (content.funcao_origem === "herdada") {
      patch.funcao = herancaResolvida?.funcao !== void 0 ? herancaResolvida.funcao : funcaoHerdavel(serie);
    }
    const pilarHerdado = content.pilar_origem === "herdada" || !content.pilar_id && content.pilar_origem !== "nenhuma";
    if (pilarHerdado && herancaResolvida?.pilarId !== void 0) {
      if (herancaResolvida.pilarId) {
        patch.pilar_id = herancaResolvida.pilarId;
        if (!content.pilar_origem) patch.pilar_origem = "herdada";
      }
    }
  }
  return patch;
}
function migracaoDaColuna(coluna, tabela) {
  if (tabela === "projetos") return coluna === "aviso_dias" ? MIGRACAO_PUBLICACOES : null;
  if (tabela === "content_plataformas") return MIGRACAO_PUBLICACOES;
  if (coluna === "funcao_padrao" || coluna === "energia_padrao" || coluna === "motivo_salvar" || coluna === "motivo_enviar" || coluna === "pilar_principal_id") {
    return MIGRACAO_FUNCOES;
  }
  if (coluna === "recording_time") return MIGRACAO_GRAVACAO;
  if (coluna === "temas") return MIGRACAO_TEMAS;
  if (coluna === "planejamento_postits") return MIGRACAO_POSTITS;
  if (coluna === "funcao" || coluna === "funcao_origem" || coluna === "classificacao_congelada_em" || coluna === "conta_na_grade" || coluna === "legenda_base" || coluna === "livro_ids") {
    return tabela === "contents" || tabela === "series" ? MIGRACAO_FUNCOES : MIGRACAO_PUBLICACOES;
  }
  if (coluna === "status" || coluna === "realizada_manual_em" || coluna === "realizada_api_em" || coluna === "post_codigo" || coluna === "post_url" || coluna === "legenda_propria" || coluna === "updated_at" || coluna === "aviso_dias") {
    return MIGRACAO_PUBLICACOES;
  }
  return null;
}
function descreverColunasOmitidas(colunas, tabela) {
  return colunas.map((coluna) => ({ coluna, migration: migracaoDaColuna(coluna, tabela) }));
}

// src/lib.ts
import { randomUUID } from "node:crypto";

// src/avisoSync.ts
var SYNC_EVENT = "tabelas-mudaram";
function syncChannelName(userId) {
  return `content-os-sync:${userId}`;
}
var REST_PATH = "/rest/v1/";
var WRITE_METHODS = /* @__PURE__ */ new Set(["POST", "PATCH", "PUT", "DELETE"]);
var RPC_TABLES = {
  mover_episodios: ["contents", "temporadas"],
  mesclar_series: ["series", "contents", "temporadas", "planejamento_postits", "editorial_operacoes_log"],
  mesclar_temas: ["temas", "content_temas", "editorial_operacoes_log"],
  converter_tipo_serie: ["series", "contents", "temporadas", "editorial_operacoes_log"]
};
function writtenTables(url, method) {
  if (!WRITE_METHODS.has(method.toUpperCase())) return [];
  const start = url.indexOf(REST_PATH);
  if (start < 0) return [];
  const rest = url.slice(start + REST_PATH.length).split(/[?#]/)[0] ?? "";
  const parts = rest.split("/").filter(Boolean);
  const first = parts[0];
  if (!first) return [];
  if (first === "rpc") {
    const rpcName = parts[1];
    return rpcName && RPC_TABLES[rpcName] ? [...RPC_TABLES[rpcName]] : [];
  }
  return [first];
}
var pendentes = /* @__PURE__ */ new Set();
var fetchQueAnotaGravacoes = async (input, init) => {
  const response = await fetch(input, init);
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  if (response.ok) {
    for (const table of writtenTables(url, method)) pendentes.add(table);
  }
  return response;
};
async function avisarGravacoes(client, userId) {
  if (pendentes.size === 0) return;
  const tables = [...pendentes];
  pendentes.clear();
  const channel = client.channel(syncChannelName(userId));
  try {
    await channel.httpSend(SYNC_EVENT, { tables });
  } catch (error) {
    console.error(`Aviso ao app n\xE3o saiu: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await client.removeChannel(channel).catch(() => void 0);
  }
}

// src/edge/supabase.ts
import { createClient } from "@supabase/supabase-js";
function readEnv(...names) {
  for (const name of names) {
    const value = Deno.env.get(name)?.trim().replace(/^["']|["']$/g, "");
    if (value) return value;
  }
  return void 0;
}
var cachedSession = null;
var sessionPromise = null;
async function signIn() {
  const url = readEnv("CONTENT_OS_SUPABASE_URL", "SUPABASE_URL");
  const anonKey = readEnv("CONTENT_OS_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY");
  const email = readEnv("CONTENT_OS_EMAIL");
  const password = readEnv("CONTENT_OS_PASSWORD");
  const missing = [
    !url && "SUPABASE_URL",
    !anonKey && "SUPABASE_ANON_KEY",
    !email && "CONTENT_OS_EMAIL",
    !password && "CONTENT_OS_PASSWORD"
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new Error(`Secrets incompletos na Edge Function: ${missing.join(", ")}`);
  }
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchQueAnotaGravacoes }
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    throw new Error(`N\xE3o foi poss\xEDvel entrar no Content OS: ${error?.message ?? "usu\xE1rio n\xE3o encontrado"}`);
  }
  const expiresAt = (data.session?.expires_at ?? Math.floor(Date.now() / 1e3) + 3e3) * 1e3 - 6e4;
  const session = { client, userId: data.user.id, email: data.user.email ?? email };
  cachedSession = { session, expiresAt };
  return session;
}
function getSession() {
  if (cachedSession && cachedSession.expiresAt > Date.now()) {
    return Promise.resolve(cachedSession.session);
  }
  if (!sessionPromise) {
    sessionPromise = signIn().finally(() => {
      sessionPromise = null;
    });
  }
  return sessionPromise;
}

// ../node_modules/date-fns/constants.js
var daysInYear = 365.2425;
var maxTime = Math.pow(10, 8) * 24 * 60 * 60 * 1e3;
var minTime = -maxTime;
var millisecondsInWeek = 6048e5;
var millisecondsInDay = 864e5;
var millisecondsInMinute = 6e4;
var millisecondsInHour = 36e5;
var secondsInHour = 3600;
var secondsInDay = secondsInHour * 24;
var secondsInWeek = secondsInDay * 7;
var secondsInYear = secondsInDay * daysInYear;
var secondsInMonth = secondsInYear / 12;
var secondsInQuarter = secondsInMonth * 3;
var constructFromSymbol = /* @__PURE__ */ Symbol.for("constructDateFrom");

// ../node_modules/date-fns/constructFrom.js
function constructFrom(date, value) {
  if (typeof date === "function") return date(value);
  if (date && typeof date === "object" && constructFromSymbol in date)
    return date[constructFromSymbol](value);
  if (date instanceof Date) return new date.constructor(value);
  return new Date(value);
}

// ../node_modules/date-fns/toDate.js
function toDate(argument, context) {
  return constructFrom(context || argument, argument);
}

// ../node_modules/date-fns/addDays.js
function addDays(date, amount, options) {
  const _date = toDate(date, options?.in);
  if (isNaN(amount)) return constructFrom(options?.in || date, NaN);
  if (!amount) return _date;
  _date.setDate(_date.getDate() + amount);
  return _date;
}

// ../node_modules/date-fns/addMonths.js
function addMonths(date, amount, options) {
  const _date = toDate(date, options?.in);
  if (isNaN(amount)) return constructFrom(options?.in || date, NaN);
  if (!amount) {
    return _date;
  }
  const dayOfMonth = _date.getDate();
  const endOfDesiredMonth = constructFrom(options?.in || date, _date.getTime());
  endOfDesiredMonth.setMonth(_date.getMonth() + amount + 1, 0);
  const daysInMonth = endOfDesiredMonth.getDate();
  if (dayOfMonth >= daysInMonth) {
    return endOfDesiredMonth;
  } else {
    _date.setFullYear(
      endOfDesiredMonth.getFullYear(),
      endOfDesiredMonth.getMonth(),
      dayOfMonth
    );
    return _date;
  }
}

// ../node_modules/date-fns/_lib/defaultOptions.js
var defaultOptions = {};
function getDefaultOptions() {
  return defaultOptions;
}

// ../node_modules/date-fns/startOfWeek.js
function startOfWeek(date, options) {
  const defaultOptions2 = getDefaultOptions();
  const weekStartsOn = options?.weekStartsOn ?? options?.locale?.options?.weekStartsOn ?? defaultOptions2.weekStartsOn ?? defaultOptions2.locale?.options?.weekStartsOn ?? 0;
  const _date = toDate(date, options?.in);
  const day = _date.getDay();
  const diff = (day < weekStartsOn ? 7 : 0) + day - weekStartsOn;
  _date.setDate(_date.getDate() - diff);
  _date.setHours(0, 0, 0, 0);
  return _date;
}

// ../node_modules/date-fns/startOfISOWeek.js
function startOfISOWeek(date, options) {
  return startOfWeek(date, { ...options, weekStartsOn: 1 });
}

// ../node_modules/date-fns/getISOWeekYear.js
function getISOWeekYear(date, options) {
  const _date = toDate(date, options?.in);
  const year = _date.getFullYear();
  const fourthOfJanuaryOfNextYear = constructFrom(_date, 0);
  fourthOfJanuaryOfNextYear.setFullYear(year + 1, 0, 4);
  fourthOfJanuaryOfNextYear.setHours(0, 0, 0, 0);
  const startOfNextYear = startOfISOWeek(fourthOfJanuaryOfNextYear);
  const fourthOfJanuaryOfThisYear = constructFrom(_date, 0);
  fourthOfJanuaryOfThisYear.setFullYear(year, 0, 4);
  fourthOfJanuaryOfThisYear.setHours(0, 0, 0, 0);
  const startOfThisYear = startOfISOWeek(fourthOfJanuaryOfThisYear);
  if (_date.getTime() >= startOfNextYear.getTime()) {
    return year + 1;
  } else if (_date.getTime() >= startOfThisYear.getTime()) {
    return year;
  } else {
    return year - 1;
  }
}

// ../node_modules/date-fns/_lib/getTimezoneOffsetInMilliseconds.js
function getTimezoneOffsetInMilliseconds(date) {
  const _date = toDate(date);
  const utcDate = new Date(
    Date.UTC(
      _date.getFullYear(),
      _date.getMonth(),
      _date.getDate(),
      _date.getHours(),
      _date.getMinutes(),
      _date.getSeconds(),
      _date.getMilliseconds()
    )
  );
  utcDate.setUTCFullYear(_date.getFullYear());
  return +date - +utcDate;
}

// ../node_modules/date-fns/_lib/normalizeDates.js
function normalizeDates(context, ...dates) {
  const normalize = constructFrom.bind(
    null,
    context || dates.find((date) => typeof date === "object")
  );
  return dates.map(normalize);
}

// ../node_modules/date-fns/startOfDay.js
function startOfDay(date, options) {
  const _date = toDate(date, options?.in);
  _date.setHours(0, 0, 0, 0);
  return _date;
}

// ../node_modules/date-fns/differenceInCalendarDays.js
function differenceInCalendarDays(laterDate, earlierDate, options) {
  const [laterDate_, earlierDate_] = normalizeDates(
    options?.in,
    laterDate,
    earlierDate
  );
  const laterStartOfDay = startOfDay(laterDate_);
  const earlierStartOfDay = startOfDay(earlierDate_);
  const laterTimestamp = +laterStartOfDay - getTimezoneOffsetInMilliseconds(laterStartOfDay);
  const earlierTimestamp = +earlierStartOfDay - getTimezoneOffsetInMilliseconds(earlierStartOfDay);
  return Math.round((laterTimestamp - earlierTimestamp) / millisecondsInDay);
}

// ../node_modules/date-fns/startOfISOWeekYear.js
function startOfISOWeekYear(date, options) {
  const year = getISOWeekYear(date, options);
  const fourthOfJanuary = constructFrom(options?.in || date, 0);
  fourthOfJanuary.setFullYear(year, 0, 4);
  fourthOfJanuary.setHours(0, 0, 0, 0);
  return startOfISOWeek(fourthOfJanuary);
}

// ../node_modules/date-fns/isDate.js
function isDate(value) {
  return value instanceof Date || typeof value === "object" && Object.prototype.toString.call(value) === "[object Date]";
}

// ../node_modules/date-fns/isValid.js
function isValid(date) {
  return !(!isDate(date) && typeof date !== "number" || isNaN(+toDate(date)));
}

// ../node_modules/date-fns/endOfMonth.js
function endOfMonth(date, options) {
  const _date = toDate(date, options?.in);
  const month = _date.getMonth();
  _date.setFullYear(_date.getFullYear(), month + 1, 0);
  _date.setHours(23, 59, 59, 999);
  return _date;
}

// ../node_modules/date-fns/startOfMonth.js
function startOfMonth(date, options) {
  const _date = toDate(date, options?.in);
  _date.setDate(1);
  _date.setHours(0, 0, 0, 0);
  return _date;
}

// ../node_modules/date-fns/startOfYear.js
function startOfYear(date, options) {
  const date_ = toDate(date, options?.in);
  date_.setFullYear(date_.getFullYear(), 0, 1);
  date_.setHours(0, 0, 0, 0);
  return date_;
}

// ../node_modules/date-fns/endOfWeek.js
function endOfWeek(date, options) {
  const defaultOptions2 = getDefaultOptions();
  const weekStartsOn = options?.weekStartsOn ?? options?.locale?.options?.weekStartsOn ?? defaultOptions2.weekStartsOn ?? defaultOptions2.locale?.options?.weekStartsOn ?? 0;
  const _date = toDate(date, options?.in);
  const day = _date.getDay();
  const diff = (day < weekStartsOn ? -7 : 0) + 6 - (day - weekStartsOn);
  _date.setDate(_date.getDate() + diff);
  _date.setHours(23, 59, 59, 999);
  return _date;
}

// ../node_modules/date-fns/locale/en-US/_lib/formatDistance.js
var formatDistanceLocale = {
  lessThanXSeconds: {
    one: "less than a second",
    other: "less than {{count}} seconds"
  },
  xSeconds: {
    one: "1 second",
    other: "{{count}} seconds"
  },
  halfAMinute: "half a minute",
  lessThanXMinutes: {
    one: "less than a minute",
    other: "less than {{count}} minutes"
  },
  xMinutes: {
    one: "1 minute",
    other: "{{count}} minutes"
  },
  aboutXHours: {
    one: "about 1 hour",
    other: "about {{count}} hours"
  },
  xHours: {
    one: "1 hour",
    other: "{{count}} hours"
  },
  xDays: {
    one: "1 day",
    other: "{{count}} days"
  },
  aboutXWeeks: {
    one: "about 1 week",
    other: "about {{count}} weeks"
  },
  xWeeks: {
    one: "1 week",
    other: "{{count}} weeks"
  },
  aboutXMonths: {
    one: "about 1 month",
    other: "about {{count}} months"
  },
  xMonths: {
    one: "1 month",
    other: "{{count}} months"
  },
  aboutXYears: {
    one: "about 1 year",
    other: "about {{count}} years"
  },
  xYears: {
    one: "1 year",
    other: "{{count}} years"
  },
  overXYears: {
    one: "over 1 year",
    other: "over {{count}} years"
  },
  almostXYears: {
    one: "almost 1 year",
    other: "almost {{count}} years"
  }
};
var formatDistance = (token, count, options) => {
  let result;
  const tokenValue = formatDistanceLocale[token];
  if (typeof tokenValue === "string") {
    result = tokenValue;
  } else if (count === 1) {
    result = tokenValue.one;
  } else {
    result = tokenValue.other.replace("{{count}}", count.toString());
  }
  if (options?.addSuffix) {
    if (options.comparison && options.comparison > 0) {
      return "in " + result;
    } else {
      return result + " ago";
    }
  }
  return result;
};

// ../node_modules/date-fns/locale/_lib/buildFormatLongFn.js
function buildFormatLongFn(args) {
  return (options = {}) => {
    const width = options.width ? String(options.width) : args.defaultWidth;
    const format2 = args.formats[width] || args.formats[args.defaultWidth];
    return format2;
  };
}

// ../node_modules/date-fns/locale/en-US/_lib/formatLong.js
var dateFormats = {
  full: "EEEE, MMMM do, y",
  long: "MMMM do, y",
  medium: "MMM d, y",
  short: "MM/dd/yyyy"
};
var timeFormats = {
  full: "h:mm:ss a zzzz",
  long: "h:mm:ss a z",
  medium: "h:mm:ss a",
  short: "h:mm a"
};
var dateTimeFormats = {
  full: "{{date}} 'at' {{time}}",
  long: "{{date}} 'at' {{time}}",
  medium: "{{date}}, {{time}}",
  short: "{{date}}, {{time}}"
};
var formatLong = {
  date: buildFormatLongFn({
    formats: dateFormats,
    defaultWidth: "full"
  }),
  time: buildFormatLongFn({
    formats: timeFormats,
    defaultWidth: "full"
  }),
  dateTime: buildFormatLongFn({
    formats: dateTimeFormats,
    defaultWidth: "full"
  })
};

// ../node_modules/date-fns/locale/en-US/_lib/formatRelative.js
var formatRelativeLocale = {
  lastWeek: "'last' eeee 'at' p",
  yesterday: "'yesterday at' p",
  today: "'today at' p",
  tomorrow: "'tomorrow at' p",
  nextWeek: "eeee 'at' p",
  other: "P"
};
var formatRelative = (token, _date, _baseDate, _options) => formatRelativeLocale[token];

// ../node_modules/date-fns/locale/_lib/buildLocalizeFn.js
function buildLocalizeFn(args) {
  return (value, options) => {
    const context = options?.context ? String(options.context) : "standalone";
    let valuesArray;
    if (context === "formatting" && args.formattingValues) {
      const defaultWidth = args.defaultFormattingWidth || args.defaultWidth;
      const width = options?.width ? String(options.width) : defaultWidth;
      valuesArray = args.formattingValues[width] || args.formattingValues[defaultWidth];
    } else {
      const defaultWidth = args.defaultWidth;
      const width = options?.width ? String(options.width) : args.defaultWidth;
      valuesArray = args.values[width] || args.values[defaultWidth];
    }
    const index = args.argumentCallback ? args.argumentCallback(value) : value;
    return valuesArray[index];
  };
}

// ../node_modules/date-fns/locale/en-US/_lib/localize.js
var eraValues = {
  narrow: ["B", "A"],
  abbreviated: ["BC", "AD"],
  wide: ["Before Christ", "Anno Domini"]
};
var quarterValues = {
  narrow: ["1", "2", "3", "4"],
  abbreviated: ["Q1", "Q2", "Q3", "Q4"],
  wide: ["1st quarter", "2nd quarter", "3rd quarter", "4th quarter"]
};
var monthValues = {
  narrow: ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"],
  abbreviated: [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec"
  ],
  wide: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December"
  ]
};
var dayValues = {
  narrow: ["S", "M", "T", "W", "T", "F", "S"],
  short: ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"],
  abbreviated: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  wide: [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday"
  ]
};
var dayPeriodValues = {
  narrow: {
    am: "a",
    pm: "p",
    midnight: "mi",
    noon: "n",
    morning: "morning",
    afternoon: "afternoon",
    evening: "evening",
    night: "night"
  },
  abbreviated: {
    am: "AM",
    pm: "PM",
    midnight: "midnight",
    noon: "noon",
    morning: "morning",
    afternoon: "afternoon",
    evening: "evening",
    night: "night"
  },
  wide: {
    am: "a.m.",
    pm: "p.m.",
    midnight: "midnight",
    noon: "noon",
    morning: "morning",
    afternoon: "afternoon",
    evening: "evening",
    night: "night"
  }
};
var formattingDayPeriodValues = {
  narrow: {
    am: "a",
    pm: "p",
    midnight: "mi",
    noon: "n",
    morning: "in the morning",
    afternoon: "in the afternoon",
    evening: "in the evening",
    night: "at night"
  },
  abbreviated: {
    am: "AM",
    pm: "PM",
    midnight: "midnight",
    noon: "noon",
    morning: "in the morning",
    afternoon: "in the afternoon",
    evening: "in the evening",
    night: "at night"
  },
  wide: {
    am: "a.m.",
    pm: "p.m.",
    midnight: "midnight",
    noon: "noon",
    morning: "in the morning",
    afternoon: "in the afternoon",
    evening: "in the evening",
    night: "at night"
  }
};
var ordinalNumber = (dirtyNumber, _options) => {
  const number = Number(dirtyNumber);
  const rem100 = number % 100;
  if (rem100 > 20 || rem100 < 10) {
    switch (rem100 % 10) {
      case 1:
        return number + "st";
      case 2:
        return number + "nd";
      case 3:
        return number + "rd";
    }
  }
  return number + "th";
};
var localize = {
  ordinalNumber,
  era: buildLocalizeFn({
    values: eraValues,
    defaultWidth: "wide"
  }),
  quarter: buildLocalizeFn({
    values: quarterValues,
    defaultWidth: "wide",
    argumentCallback: (quarter) => quarter - 1
  }),
  month: buildLocalizeFn({
    values: monthValues,
    defaultWidth: "wide"
  }),
  day: buildLocalizeFn({
    values: dayValues,
    defaultWidth: "wide"
  }),
  dayPeriod: buildLocalizeFn({
    values: dayPeriodValues,
    defaultWidth: "wide",
    formattingValues: formattingDayPeriodValues,
    defaultFormattingWidth: "wide"
  })
};

// ../node_modules/date-fns/locale/_lib/buildMatchFn.js
function buildMatchFn(args) {
  return (string, options = {}) => {
    const width = options.width;
    const matchPattern = width && args.matchPatterns[width] || args.matchPatterns[args.defaultMatchWidth];
    const matchResult = string.match(matchPattern);
    if (!matchResult) {
      return null;
    }
    const matchedString = matchResult[0];
    const parsePatterns = width && args.parsePatterns[width] || args.parsePatterns[args.defaultParseWidth];
    const key = Array.isArray(parsePatterns) ? findIndex(parsePatterns, (pattern) => pattern.test(matchedString)) : (
      // [TODO] -- I challenge you to fix the type
      findKey(parsePatterns, (pattern) => pattern.test(matchedString))
    );
    let value;
    value = args.valueCallback ? args.valueCallback(key) : key;
    value = options.valueCallback ? (
      // [TODO] -- I challenge you to fix the type
      options.valueCallback(value)
    ) : value;
    const rest = string.slice(matchedString.length);
    return { value, rest };
  };
}
function findKey(object, predicate) {
  for (const key in object) {
    if (Object.prototype.hasOwnProperty.call(object, key) && predicate(object[key])) {
      return key;
    }
  }
  return void 0;
}
function findIndex(array, predicate) {
  for (let key = 0; key < array.length; key++) {
    if (predicate(array[key])) {
      return key;
    }
  }
  return void 0;
}

// ../node_modules/date-fns/locale/_lib/buildMatchPatternFn.js
function buildMatchPatternFn(args) {
  return (string, options = {}) => {
    const matchResult = string.match(args.matchPattern);
    if (!matchResult) return null;
    const matchedString = matchResult[0];
    const parseResult = string.match(args.parsePattern);
    if (!parseResult) return null;
    let value = args.valueCallback ? args.valueCallback(parseResult[0]) : parseResult[0];
    value = options.valueCallback ? options.valueCallback(value) : value;
    const rest = string.slice(matchedString.length);
    return { value, rest };
  };
}

// ../node_modules/date-fns/locale/en-US/_lib/match.js
var matchOrdinalNumberPattern = /^(\d+)(th|st|nd|rd)?/i;
var parseOrdinalNumberPattern = /\d+/i;
var matchEraPatterns = {
  narrow: /^(b|a)/i,
  abbreviated: /^(b\.?\s?c\.?|b\.?\s?c\.?\s?e\.?|a\.?\s?d\.?|c\.?\s?e\.?)/i,
  wide: /^(before christ|before common era|anno domini|common era)/i
};
var parseEraPatterns = {
  any: [/^b/i, /^(a|c)/i]
};
var matchQuarterPatterns = {
  narrow: /^[1234]/i,
  abbreviated: /^q[1234]/i,
  wide: /^[1234](th|st|nd|rd)? quarter/i
};
var parseQuarterPatterns = {
  any: [/1/i, /2/i, /3/i, /4/i]
};
var matchMonthPatterns = {
  narrow: /^[jfmasond]/i,
  abbreviated: /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i,
  wide: /^(january|february|march|april|may|june|july|august|september|october|november|december)/i
};
var parseMonthPatterns = {
  narrow: [
    /^j/i,
    /^f/i,
    /^m/i,
    /^a/i,
    /^m/i,
    /^j/i,
    /^j/i,
    /^a/i,
    /^s/i,
    /^o/i,
    /^n/i,
    /^d/i
  ],
  any: [
    /^ja/i,
    /^f/i,
    /^mar/i,
    /^ap/i,
    /^may/i,
    /^jun/i,
    /^jul/i,
    /^au/i,
    /^s/i,
    /^o/i,
    /^n/i,
    /^d/i
  ]
};
var matchDayPatterns = {
  narrow: /^[smtwf]/i,
  short: /^(su|mo|tu|we|th|fr|sa)/i,
  abbreviated: /^(sun|mon|tue|wed|thu|fri|sat)/i,
  wide: /^(sunday|monday|tuesday|wednesday|thursday|friday|saturday)/i
};
var parseDayPatterns = {
  narrow: [/^s/i, /^m/i, /^t/i, /^w/i, /^t/i, /^f/i, /^s/i],
  any: [/^su/i, /^m/i, /^tu/i, /^w/i, /^th/i, /^f/i, /^sa/i]
};
var matchDayPeriodPatterns = {
  narrow: /^(a|p|mi|n|(in the|at) (morning|afternoon|evening|night))/i,
  any: /^([ap]\.?\s?m\.?|midnight|noon|(in the|at) (morning|afternoon|evening|night))/i
};
var parseDayPeriodPatterns = {
  any: {
    am: /^a/i,
    pm: /^p/i,
    midnight: /^mi/i,
    noon: /^no/i,
    morning: /morning/i,
    afternoon: /afternoon/i,
    evening: /evening/i,
    night: /night/i
  }
};
var match = {
  ordinalNumber: buildMatchPatternFn({
    matchPattern: matchOrdinalNumberPattern,
    parsePattern: parseOrdinalNumberPattern,
    valueCallback: (value) => parseInt(value, 10)
  }),
  era: buildMatchFn({
    matchPatterns: matchEraPatterns,
    defaultMatchWidth: "wide",
    parsePatterns: parseEraPatterns,
    defaultParseWidth: "any"
  }),
  quarter: buildMatchFn({
    matchPatterns: matchQuarterPatterns,
    defaultMatchWidth: "wide",
    parsePatterns: parseQuarterPatterns,
    defaultParseWidth: "any",
    valueCallback: (index) => index + 1
  }),
  month: buildMatchFn({
    matchPatterns: matchMonthPatterns,
    defaultMatchWidth: "wide",
    parsePatterns: parseMonthPatterns,
    defaultParseWidth: "any"
  }),
  day: buildMatchFn({
    matchPatterns: matchDayPatterns,
    defaultMatchWidth: "wide",
    parsePatterns: parseDayPatterns,
    defaultParseWidth: "any"
  }),
  dayPeriod: buildMatchFn({
    matchPatterns: matchDayPeriodPatterns,
    defaultMatchWidth: "any",
    parsePatterns: parseDayPeriodPatterns,
    defaultParseWidth: "any"
  })
};

// ../node_modules/date-fns/locale/en-US.js
var enUS = {
  code: "en-US",
  formatDistance,
  formatLong,
  formatRelative,
  localize,
  match,
  options: {
    weekStartsOn: 0,
    firstWeekContainsDate: 1
  }
};

// ../node_modules/date-fns/getDayOfYear.js
function getDayOfYear(date, options) {
  const _date = toDate(date, options?.in);
  const diff = differenceInCalendarDays(_date, startOfYear(_date));
  const dayOfYear = diff + 1;
  return dayOfYear;
}

// ../node_modules/date-fns/getISOWeek.js
function getISOWeek(date, options) {
  const _date = toDate(date, options?.in);
  const diff = +startOfISOWeek(_date) - +startOfISOWeekYear(_date);
  return Math.round(diff / millisecondsInWeek) + 1;
}

// ../node_modules/date-fns/getWeekYear.js
function getWeekYear(date, options) {
  const _date = toDate(date, options?.in);
  const year = _date.getFullYear();
  const defaultOptions2 = getDefaultOptions();
  const firstWeekContainsDate = options?.firstWeekContainsDate ?? options?.locale?.options?.firstWeekContainsDate ?? defaultOptions2.firstWeekContainsDate ?? defaultOptions2.locale?.options?.firstWeekContainsDate ?? 1;
  const firstWeekOfNextYear = constructFrom(options?.in || date, 0);
  firstWeekOfNextYear.setFullYear(year + 1, 0, firstWeekContainsDate);
  firstWeekOfNextYear.setHours(0, 0, 0, 0);
  const startOfNextYear = startOfWeek(firstWeekOfNextYear, options);
  const firstWeekOfThisYear = constructFrom(options?.in || date, 0);
  firstWeekOfThisYear.setFullYear(year, 0, firstWeekContainsDate);
  firstWeekOfThisYear.setHours(0, 0, 0, 0);
  const startOfThisYear = startOfWeek(firstWeekOfThisYear, options);
  if (+_date >= +startOfNextYear) {
    return year + 1;
  } else if (+_date >= +startOfThisYear) {
    return year;
  } else {
    return year - 1;
  }
}

// ../node_modules/date-fns/startOfWeekYear.js
function startOfWeekYear(date, options) {
  const defaultOptions2 = getDefaultOptions();
  const firstWeekContainsDate = options?.firstWeekContainsDate ?? options?.locale?.options?.firstWeekContainsDate ?? defaultOptions2.firstWeekContainsDate ?? defaultOptions2.locale?.options?.firstWeekContainsDate ?? 1;
  const year = getWeekYear(date, options);
  const firstWeek = constructFrom(options?.in || date, 0);
  firstWeek.setFullYear(year, 0, firstWeekContainsDate);
  firstWeek.setHours(0, 0, 0, 0);
  const _date = startOfWeek(firstWeek, options);
  return _date;
}

// ../node_modules/date-fns/getWeek.js
function getWeek(date, options) {
  const _date = toDate(date, options?.in);
  const diff = +startOfWeek(_date, options) - +startOfWeekYear(_date, options);
  return Math.round(diff / millisecondsInWeek) + 1;
}

// ../node_modules/date-fns/_lib/addLeadingZeros.js
function addLeadingZeros(number, targetLength) {
  const sign2 = number < 0 ? "-" : "";
  const output = Math.abs(number).toString().padStart(targetLength, "0");
  return sign2 + output;
}

// ../node_modules/date-fns/_lib/format/lightFormatters.js
var lightFormatters = {
  // Year
  y(date, token) {
    const signedYear = date.getFullYear();
    const year = signedYear > 0 ? signedYear : 1 - signedYear;
    return addLeadingZeros(token === "yy" ? year % 100 : year, token.length);
  },
  // Month
  M(date, token) {
    const month = date.getMonth();
    return token === "M" ? String(month + 1) : addLeadingZeros(month + 1, 2);
  },
  // Day of the month
  d(date, token) {
    return addLeadingZeros(date.getDate(), token.length);
  },
  // AM or PM
  a(date, token) {
    const dayPeriodEnumValue = date.getHours() / 12 >= 1 ? "pm" : "am";
    switch (token) {
      case "a":
      case "aa":
        return dayPeriodEnumValue.toUpperCase();
      case "aaa":
        return dayPeriodEnumValue;
      case "aaaaa":
        return dayPeriodEnumValue[0];
      case "aaaa":
      default:
        return dayPeriodEnumValue === "am" ? "a.m." : "p.m.";
    }
  },
  // Hour [1-12]
  h(date, token) {
    return addLeadingZeros(date.getHours() % 12 || 12, token.length);
  },
  // Hour [0-23]
  H(date, token) {
    return addLeadingZeros(date.getHours(), token.length);
  },
  // Minute
  m(date, token) {
    return addLeadingZeros(date.getMinutes(), token.length);
  },
  // Second
  s(date, token) {
    return addLeadingZeros(date.getSeconds(), token.length);
  },
  // Fraction of second
  S(date, token) {
    const numberOfDigits = token.length;
    const milliseconds = date.getMilliseconds();
    const fractionalSeconds = Math.trunc(
      milliseconds * Math.pow(10, numberOfDigits - 3)
    );
    return addLeadingZeros(fractionalSeconds, token.length);
  }
};

// ../node_modules/date-fns/_lib/format/formatters.js
var dayPeriodEnum = {
  am: "am",
  pm: "pm",
  midnight: "midnight",
  noon: "noon",
  morning: "morning",
  afternoon: "afternoon",
  evening: "evening",
  night: "night"
};
var formatters = {
  // Era
  G: function(date, token, localize2) {
    const era = date.getFullYear() > 0 ? 1 : 0;
    switch (token) {
      // AD, BC
      case "G":
      case "GG":
      case "GGG":
        return localize2.era(era, { width: "abbreviated" });
      // A, B
      case "GGGGG":
        return localize2.era(era, { width: "narrow" });
      // Anno Domini, Before Christ
      case "GGGG":
      default:
        return localize2.era(era, { width: "wide" });
    }
  },
  // Year
  y: function(date, token, localize2) {
    if (token === "yo") {
      const signedYear = date.getFullYear();
      const year = signedYear > 0 ? signedYear : 1 - signedYear;
      return localize2.ordinalNumber(year, { unit: "year" });
    }
    return lightFormatters.y(date, token);
  },
  // Local week-numbering year
  Y: function(date, token, localize2, options) {
    const signedWeekYear = getWeekYear(date, options);
    const weekYear = signedWeekYear > 0 ? signedWeekYear : 1 - signedWeekYear;
    if (token === "YY") {
      const twoDigitYear = weekYear % 100;
      return addLeadingZeros(twoDigitYear, 2);
    }
    if (token === "Yo") {
      return localize2.ordinalNumber(weekYear, { unit: "year" });
    }
    return addLeadingZeros(weekYear, token.length);
  },
  // ISO week-numbering year
  R: function(date, token) {
    const isoWeekYear = getISOWeekYear(date);
    return addLeadingZeros(isoWeekYear, token.length);
  },
  // Extended year. This is a single number designating the year of this calendar system.
  // The main difference between `y` and `u` localizers are B.C. years:
  // | Year | `y` | `u` |
  // |------|-----|-----|
  // | AC 1 |   1 |   1 |
  // | BC 1 |   1 |   0 |
  // | BC 2 |   2 |  -1 |
  // Also `yy` always returns the last two digits of a year,
  // while `uu` pads single digit years to 2 characters and returns other years unchanged.
  u: function(date, token) {
    const year = date.getFullYear();
    return addLeadingZeros(year, token.length);
  },
  // Quarter
  Q: function(date, token, localize2) {
    const quarter = Math.ceil((date.getMonth() + 1) / 3);
    switch (token) {
      // 1, 2, 3, 4
      case "Q":
        return String(quarter);
      // 01, 02, 03, 04
      case "QQ":
        return addLeadingZeros(quarter, 2);
      // 1st, 2nd, 3rd, 4th
      case "Qo":
        return localize2.ordinalNumber(quarter, { unit: "quarter" });
      // Q1, Q2, Q3, Q4
      case "QQQ":
        return localize2.quarter(quarter, {
          width: "abbreviated",
          context: "formatting"
        });
      // 1, 2, 3, 4 (narrow quarter; could be not numerical)
      case "QQQQQ":
        return localize2.quarter(quarter, {
          width: "narrow",
          context: "formatting"
        });
      // 1st quarter, 2nd quarter, ...
      case "QQQQ":
      default:
        return localize2.quarter(quarter, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // Stand-alone quarter
  q: function(date, token, localize2) {
    const quarter = Math.ceil((date.getMonth() + 1) / 3);
    switch (token) {
      // 1, 2, 3, 4
      case "q":
        return String(quarter);
      // 01, 02, 03, 04
      case "qq":
        return addLeadingZeros(quarter, 2);
      // 1st, 2nd, 3rd, 4th
      case "qo":
        return localize2.ordinalNumber(quarter, { unit: "quarter" });
      // Q1, Q2, Q3, Q4
      case "qqq":
        return localize2.quarter(quarter, {
          width: "abbreviated",
          context: "standalone"
        });
      // 1, 2, 3, 4 (narrow quarter; could be not numerical)
      case "qqqqq":
        return localize2.quarter(quarter, {
          width: "narrow",
          context: "standalone"
        });
      // 1st quarter, 2nd quarter, ...
      case "qqqq":
      default:
        return localize2.quarter(quarter, {
          width: "wide",
          context: "standalone"
        });
    }
  },
  // Month
  M: function(date, token, localize2) {
    const month = date.getMonth();
    switch (token) {
      case "M":
      case "MM":
        return lightFormatters.M(date, token);
      // 1st, 2nd, ..., 12th
      case "Mo":
        return localize2.ordinalNumber(month + 1, { unit: "month" });
      // Jan, Feb, ..., Dec
      case "MMM":
        return localize2.month(month, {
          width: "abbreviated",
          context: "formatting"
        });
      // J, F, ..., D
      case "MMMMM":
        return localize2.month(month, {
          width: "narrow",
          context: "formatting"
        });
      // January, February, ..., December
      case "MMMM":
      default:
        return localize2.month(month, { width: "wide", context: "formatting" });
    }
  },
  // Stand-alone month
  L: function(date, token, localize2) {
    const month = date.getMonth();
    switch (token) {
      // 1, 2, ..., 12
      case "L":
        return String(month + 1);
      // 01, 02, ..., 12
      case "LL":
        return addLeadingZeros(month + 1, 2);
      // 1st, 2nd, ..., 12th
      case "Lo":
        return localize2.ordinalNumber(month + 1, { unit: "month" });
      // Jan, Feb, ..., Dec
      case "LLL":
        return localize2.month(month, {
          width: "abbreviated",
          context: "standalone"
        });
      // J, F, ..., D
      case "LLLLL":
        return localize2.month(month, {
          width: "narrow",
          context: "standalone"
        });
      // January, February, ..., December
      case "LLLL":
      default:
        return localize2.month(month, { width: "wide", context: "standalone" });
    }
  },
  // Local week of year
  w: function(date, token, localize2, options) {
    const week = getWeek(date, options);
    if (token === "wo") {
      return localize2.ordinalNumber(week, { unit: "week" });
    }
    return addLeadingZeros(week, token.length);
  },
  // ISO week of year
  I: function(date, token, localize2) {
    const isoWeek = getISOWeek(date);
    if (token === "Io") {
      return localize2.ordinalNumber(isoWeek, { unit: "week" });
    }
    return addLeadingZeros(isoWeek, token.length);
  },
  // Day of the month
  d: function(date, token, localize2) {
    if (token === "do") {
      return localize2.ordinalNumber(date.getDate(), { unit: "date" });
    }
    return lightFormatters.d(date, token);
  },
  // Day of year
  D: function(date, token, localize2) {
    const dayOfYear = getDayOfYear(date);
    if (token === "Do") {
      return localize2.ordinalNumber(dayOfYear, { unit: "dayOfYear" });
    }
    return addLeadingZeros(dayOfYear, token.length);
  },
  // Day of week
  E: function(date, token, localize2) {
    const dayOfWeek = date.getDay();
    switch (token) {
      // Tue
      case "E":
      case "EE":
      case "EEE":
        return localize2.day(dayOfWeek, {
          width: "abbreviated",
          context: "formatting"
        });
      // T
      case "EEEEE":
        return localize2.day(dayOfWeek, {
          width: "narrow",
          context: "formatting"
        });
      // Tu
      case "EEEEEE":
        return localize2.day(dayOfWeek, {
          width: "short",
          context: "formatting"
        });
      // Tuesday
      case "EEEE":
      default:
        return localize2.day(dayOfWeek, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // Local day of week
  e: function(date, token, localize2, options) {
    const dayOfWeek = date.getDay();
    const localDayOfWeek = (dayOfWeek - options.weekStartsOn + 8) % 7 || 7;
    switch (token) {
      // Numerical value (Nth day of week with current locale or weekStartsOn)
      case "e":
        return String(localDayOfWeek);
      // Padded numerical value
      case "ee":
        return addLeadingZeros(localDayOfWeek, 2);
      // 1st, 2nd, ..., 7th
      case "eo":
        return localize2.ordinalNumber(localDayOfWeek, { unit: "day" });
      case "eee":
        return localize2.day(dayOfWeek, {
          width: "abbreviated",
          context: "formatting"
        });
      // T
      case "eeeee":
        return localize2.day(dayOfWeek, {
          width: "narrow",
          context: "formatting"
        });
      // Tu
      case "eeeeee":
        return localize2.day(dayOfWeek, {
          width: "short",
          context: "formatting"
        });
      // Tuesday
      case "eeee":
      default:
        return localize2.day(dayOfWeek, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // Stand-alone local day of week
  c: function(date, token, localize2, options) {
    const dayOfWeek = date.getDay();
    const localDayOfWeek = (dayOfWeek - options.weekStartsOn + 8) % 7 || 7;
    switch (token) {
      // Numerical value (same as in `e`)
      case "c":
        return String(localDayOfWeek);
      // Padded numerical value
      case "cc":
        return addLeadingZeros(localDayOfWeek, token.length);
      // 1st, 2nd, ..., 7th
      case "co":
        return localize2.ordinalNumber(localDayOfWeek, { unit: "day" });
      case "ccc":
        return localize2.day(dayOfWeek, {
          width: "abbreviated",
          context: "standalone"
        });
      // T
      case "ccccc":
        return localize2.day(dayOfWeek, {
          width: "narrow",
          context: "standalone"
        });
      // Tu
      case "cccccc":
        return localize2.day(dayOfWeek, {
          width: "short",
          context: "standalone"
        });
      // Tuesday
      case "cccc":
      default:
        return localize2.day(dayOfWeek, {
          width: "wide",
          context: "standalone"
        });
    }
  },
  // ISO day of week
  i: function(date, token, localize2) {
    const dayOfWeek = date.getDay();
    const isoDayOfWeek = dayOfWeek === 0 ? 7 : dayOfWeek;
    switch (token) {
      // 2
      case "i":
        return String(isoDayOfWeek);
      // 02
      case "ii":
        return addLeadingZeros(isoDayOfWeek, token.length);
      // 2nd
      case "io":
        return localize2.ordinalNumber(isoDayOfWeek, { unit: "day" });
      // Tue
      case "iii":
        return localize2.day(dayOfWeek, {
          width: "abbreviated",
          context: "formatting"
        });
      // T
      case "iiiii":
        return localize2.day(dayOfWeek, {
          width: "narrow",
          context: "formatting"
        });
      // Tu
      case "iiiiii":
        return localize2.day(dayOfWeek, {
          width: "short",
          context: "formatting"
        });
      // Tuesday
      case "iiii":
      default:
        return localize2.day(dayOfWeek, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // AM or PM
  a: function(date, token, localize2) {
    const hours = date.getHours();
    const dayPeriodEnumValue = hours / 12 >= 1 ? "pm" : "am";
    switch (token) {
      case "a":
      case "aa":
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "abbreviated",
          context: "formatting"
        });
      case "aaa":
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "abbreviated",
          context: "formatting"
        }).toLowerCase();
      case "aaaaa":
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "narrow",
          context: "formatting"
        });
      case "aaaa":
      default:
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // AM, PM, midnight, noon
  b: function(date, token, localize2) {
    const hours = date.getHours();
    let dayPeriodEnumValue;
    if (hours === 12) {
      dayPeriodEnumValue = dayPeriodEnum.noon;
    } else if (hours === 0) {
      dayPeriodEnumValue = dayPeriodEnum.midnight;
    } else {
      dayPeriodEnumValue = hours / 12 >= 1 ? "pm" : "am";
    }
    switch (token) {
      case "b":
      case "bb":
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "abbreviated",
          context: "formatting"
        });
      case "bbb":
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "abbreviated",
          context: "formatting"
        }).toLowerCase();
      case "bbbbb":
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "narrow",
          context: "formatting"
        });
      case "bbbb":
      default:
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // in the morning, in the afternoon, in the evening, at night
  B: function(date, token, localize2) {
    const hours = date.getHours();
    let dayPeriodEnumValue;
    if (hours >= 17) {
      dayPeriodEnumValue = dayPeriodEnum.evening;
    } else if (hours >= 12) {
      dayPeriodEnumValue = dayPeriodEnum.afternoon;
    } else if (hours >= 4) {
      dayPeriodEnumValue = dayPeriodEnum.morning;
    } else {
      dayPeriodEnumValue = dayPeriodEnum.night;
    }
    switch (token) {
      case "B":
      case "BB":
      case "BBB":
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "abbreviated",
          context: "formatting"
        });
      case "BBBBB":
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "narrow",
          context: "formatting"
        });
      case "BBBB":
      default:
        return localize2.dayPeriod(dayPeriodEnumValue, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // Hour [1-12]
  h: function(date, token, localize2) {
    if (token === "ho") {
      let hours = date.getHours() % 12;
      if (hours === 0) hours = 12;
      return localize2.ordinalNumber(hours, { unit: "hour" });
    }
    return lightFormatters.h(date, token);
  },
  // Hour [0-23]
  H: function(date, token, localize2) {
    if (token === "Ho") {
      return localize2.ordinalNumber(date.getHours(), { unit: "hour" });
    }
    return lightFormatters.H(date, token);
  },
  // Hour [0-11]
  K: function(date, token, localize2) {
    const hours = date.getHours() % 12;
    if (token === "Ko") {
      return localize2.ordinalNumber(hours, { unit: "hour" });
    }
    return addLeadingZeros(hours, token.length);
  },
  // Hour [1-24]
  k: function(date, token, localize2) {
    let hours = date.getHours();
    if (hours === 0) hours = 24;
    if (token === "ko") {
      return localize2.ordinalNumber(hours, { unit: "hour" });
    }
    return addLeadingZeros(hours, token.length);
  },
  // Minute
  m: function(date, token, localize2) {
    if (token === "mo") {
      return localize2.ordinalNumber(date.getMinutes(), { unit: "minute" });
    }
    return lightFormatters.m(date, token);
  },
  // Second
  s: function(date, token, localize2) {
    if (token === "so") {
      return localize2.ordinalNumber(date.getSeconds(), { unit: "second" });
    }
    return lightFormatters.s(date, token);
  },
  // Fraction of second
  S: function(date, token) {
    return lightFormatters.S(date, token);
  },
  // Timezone (ISO-8601. If offset is 0, output is always `'Z'`)
  X: function(date, token, _localize) {
    const timezoneOffset = date.getTimezoneOffset();
    if (timezoneOffset === 0) {
      return "Z";
    }
    switch (token) {
      // Hours and optional minutes
      case "X":
        return formatTimezoneWithOptionalMinutes(timezoneOffset);
      // Hours, minutes and optional seconds without `:` delimiter
      // Note: neither ISO-8601 nor JavaScript supports seconds in timezone offsets
      // so this token always has the same output as `XX`
      case "XXXX":
      case "XX":
        return formatTimezone(timezoneOffset);
      // Hours, minutes and optional seconds with `:` delimiter
      // Note: neither ISO-8601 nor JavaScript supports seconds in timezone offsets
      // so this token always has the same output as `XXX`
      case "XXXXX":
      case "XXX":
      // Hours and minutes with `:` delimiter
      default:
        return formatTimezone(timezoneOffset, ":");
    }
  },
  // Timezone (ISO-8601. If offset is 0, output is `'+00:00'` or equivalent)
  x: function(date, token, _localize) {
    const timezoneOffset = date.getTimezoneOffset();
    switch (token) {
      // Hours and optional minutes
      case "x":
        return formatTimezoneWithOptionalMinutes(timezoneOffset);
      // Hours, minutes and optional seconds without `:` delimiter
      // Note: neither ISO-8601 nor JavaScript supports seconds in timezone offsets
      // so this token always has the same output as `xx`
      case "xxxx":
      case "xx":
        return formatTimezone(timezoneOffset);
      // Hours, minutes and optional seconds with `:` delimiter
      // Note: neither ISO-8601 nor JavaScript supports seconds in timezone offsets
      // so this token always has the same output as `xxx`
      case "xxxxx":
      case "xxx":
      // Hours and minutes with `:` delimiter
      default:
        return formatTimezone(timezoneOffset, ":");
    }
  },
  // Timezone (GMT)
  O: function(date, token, _localize) {
    const timezoneOffset = date.getTimezoneOffset();
    switch (token) {
      // Short
      case "O":
      case "OO":
      case "OOO":
        return "GMT" + formatTimezoneShort(timezoneOffset, ":");
      // Long
      case "OOOO":
      default:
        return "GMT" + formatTimezone(timezoneOffset, ":");
    }
  },
  // Timezone (specific non-location)
  z: function(date, token, _localize) {
    const timezoneOffset = date.getTimezoneOffset();
    switch (token) {
      // Short
      case "z":
      case "zz":
      case "zzz":
        return "GMT" + formatTimezoneShort(timezoneOffset, ":");
      // Long
      case "zzzz":
      default:
        return "GMT" + formatTimezone(timezoneOffset, ":");
    }
  },
  // Seconds timestamp
  t: function(date, token, _localize) {
    const timestamp = Math.trunc(+date / 1e3);
    return addLeadingZeros(timestamp, token.length);
  },
  // Milliseconds timestamp
  T: function(date, token, _localize) {
    return addLeadingZeros(+date, token.length);
  }
};
function formatTimezoneShort(offset, delimiter = "") {
  const sign2 = offset > 0 ? "-" : "+";
  const absOffset = Math.abs(offset);
  const hours = Math.trunc(absOffset / 60);
  const minutes = absOffset % 60;
  if (minutes === 0) {
    return sign2 + String(hours);
  }
  return sign2 + String(hours) + delimiter + addLeadingZeros(minutes, 2);
}
function formatTimezoneWithOptionalMinutes(offset, delimiter) {
  if (offset % 60 === 0) {
    const sign2 = offset > 0 ? "-" : "+";
    return sign2 + addLeadingZeros(Math.abs(offset) / 60, 2);
  }
  return formatTimezone(offset, delimiter);
}
function formatTimezone(offset, delimiter = "") {
  const sign2 = offset > 0 ? "-" : "+";
  const absOffset = Math.abs(offset);
  const hours = addLeadingZeros(Math.trunc(absOffset / 60), 2);
  const minutes = addLeadingZeros(absOffset % 60, 2);
  return sign2 + hours + delimiter + minutes;
}

// ../node_modules/date-fns/_lib/format/longFormatters.js
var dateLongFormatter = (pattern, formatLong2) => {
  switch (pattern) {
    case "P":
      return formatLong2.date({ width: "short" });
    case "PP":
      return formatLong2.date({ width: "medium" });
    case "PPP":
      return formatLong2.date({ width: "long" });
    case "PPPP":
    default:
      return formatLong2.date({ width: "full" });
  }
};
var timeLongFormatter = (pattern, formatLong2) => {
  switch (pattern) {
    case "p":
      return formatLong2.time({ width: "short" });
    case "pp":
      return formatLong2.time({ width: "medium" });
    case "ppp":
      return formatLong2.time({ width: "long" });
    case "pppp":
    default:
      return formatLong2.time({ width: "full" });
  }
};
var dateTimeLongFormatter = (pattern, formatLong2) => {
  const matchResult = pattern.match(/(P+)(p+)?/) || [];
  const datePattern = matchResult[1];
  const timePattern = matchResult[2];
  if (!timePattern) {
    return dateLongFormatter(pattern, formatLong2);
  }
  let dateTimeFormat;
  switch (datePattern) {
    case "P":
      dateTimeFormat = formatLong2.dateTime({ width: "short" });
      break;
    case "PP":
      dateTimeFormat = formatLong2.dateTime({ width: "medium" });
      break;
    case "PPP":
      dateTimeFormat = formatLong2.dateTime({ width: "long" });
      break;
    case "PPPP":
    default:
      dateTimeFormat = formatLong2.dateTime({ width: "full" });
      break;
  }
  return dateTimeFormat.replace("{{date}}", dateLongFormatter(datePattern, formatLong2)).replace("{{time}}", timeLongFormatter(timePattern, formatLong2));
};
var longFormatters = {
  p: timeLongFormatter,
  P: dateTimeLongFormatter
};

// ../node_modules/date-fns/_lib/protectedTokens.js
var dayOfYearTokenRE = /^D+$/;
var weekYearTokenRE = /^Y+$/;
var throwTokens = ["D", "DD", "YY", "YYYY"];
function isProtectedDayOfYearToken(token) {
  return dayOfYearTokenRE.test(token);
}
function isProtectedWeekYearToken(token) {
  return weekYearTokenRE.test(token);
}
function warnOrThrowProtectedError(token, format2, input) {
  const _message = message(token, format2, input);
  console.warn(_message);
  if (throwTokens.includes(token)) throw new RangeError(_message);
}
function message(token, format2, input) {
  const subject = token[0] === "Y" ? "years" : "days of the month";
  return `Use \`${token.toLowerCase()}\` instead of \`${token}\` (in \`${format2}\`) for formatting ${subject} to the input \`${input}\`; see: https://github.com/date-fns/date-fns/blob/master/docs/unicodeTokens.md`;
}

// ../node_modules/date-fns/format.js
var formattingTokensRegExp = /[yYQqMLwIdDecihHKkms]o|(\w)\1*|''|'(''|[^'])+('|$)|./g;
var longFormattingTokensRegExp = /P+p+|P+|p+|''|'(''|[^'])+('|$)|./g;
var escapedStringRegExp = /^'([^]*?)'?$/;
var doubleQuoteRegExp = /''/g;
var unescapedLatinCharacterRegExp = /[a-zA-Z]/;
function format(date, formatStr, options) {
  const defaultOptions2 = getDefaultOptions();
  const locale = options?.locale ?? defaultOptions2.locale ?? enUS;
  const firstWeekContainsDate = options?.firstWeekContainsDate ?? options?.locale?.options?.firstWeekContainsDate ?? defaultOptions2.firstWeekContainsDate ?? defaultOptions2.locale?.options?.firstWeekContainsDate ?? 1;
  const weekStartsOn = options?.weekStartsOn ?? options?.locale?.options?.weekStartsOn ?? defaultOptions2.weekStartsOn ?? defaultOptions2.locale?.options?.weekStartsOn ?? 0;
  const originalDate = toDate(date, options?.in);
  if (!isValid(originalDate)) {
    throw new RangeError("Invalid time value");
  }
  let parts = formatStr.match(longFormattingTokensRegExp).map((substring) => {
    const firstCharacter = substring[0];
    if (firstCharacter === "p" || firstCharacter === "P") {
      const longFormatter = longFormatters[firstCharacter];
      return longFormatter(substring, locale.formatLong);
    }
    return substring;
  }).join("").match(formattingTokensRegExp).map((substring) => {
    if (substring === "''") {
      return { isToken: false, value: "'" };
    }
    const firstCharacter = substring[0];
    if (firstCharacter === "'") {
      return { isToken: false, value: cleanEscapedString(substring) };
    }
    if (formatters[firstCharacter]) {
      return { isToken: true, value: substring };
    }
    if (firstCharacter.match(unescapedLatinCharacterRegExp)) {
      throw new RangeError(
        "Format string contains an unescaped latin alphabet character `" + firstCharacter + "`"
      );
    }
    return { isToken: false, value: substring };
  });
  if (locale.localize.preprocessor) {
    parts = locale.localize.preprocessor(originalDate, parts);
  }
  const formatterOptions = {
    firstWeekContainsDate,
    weekStartsOn,
    locale
  };
  return parts.map((part) => {
    if (!part.isToken) return part.value;
    const token = part.value;
    if (!options?.useAdditionalWeekYearTokens && isProtectedWeekYearToken(token) || !options?.useAdditionalDayOfYearTokens && isProtectedDayOfYearToken(token)) {
      warnOrThrowProtectedError(token, formatStr, String(date));
    }
    const formatter = formatters[token[0]];
    return formatter(originalDate, token, locale.localize, formatterOptions);
  }).join("");
}
function cleanEscapedString(input) {
  const matched = input.match(escapedStringRegExp);
  if (!matched) {
    return input;
  }
  return matched[1].replace(doubleQuoteRegExp, "'");
}

// ../node_modules/date-fns/getDaysInMonth.js
function getDaysInMonth(date, options) {
  const _date = toDate(date, options?.in);
  const year = _date.getFullYear();
  const monthIndex = _date.getMonth();
  const lastDayOfMonth = constructFrom(_date, 0);
  lastDayOfMonth.setFullYear(year, monthIndex + 1, 0);
  lastDayOfMonth.setHours(0, 0, 0, 0);
  return lastDayOfMonth.getDate();
}

// ../node_modules/date-fns/getISODay.js
function getISODay(date, options) {
  const day = toDate(date, options?.in).getDay();
  return day === 0 ? 7 : day;
}

// ../node_modules/date-fns/subDays.js
function subDays(date, amount, options) {
  return addDays(date, -amount, options);
}

// ../node_modules/date-fns/parseISO.js
function parseISO(argument, options) {
  const invalidDate = () => constructFrom(options?.in, NaN);
  const additionalDigits = options?.additionalDigits ?? 2;
  const dateStrings = splitDateString(argument);
  let date;
  if (dateStrings.date) {
    const parseYearResult = parseYear(dateStrings.date, additionalDigits);
    date = parseDate(parseYearResult.restDateString, parseYearResult.year);
  }
  if (!date || isNaN(+date)) return invalidDate();
  const timestamp = +date;
  let time = 0;
  let offset;
  if (dateStrings.time) {
    time = parseTime(dateStrings.time);
    if (isNaN(time)) return invalidDate();
  }
  if (dateStrings.timezone) {
    offset = parseTimezone(dateStrings.timezone);
    if (isNaN(offset)) return invalidDate();
  } else {
    const tmpDate = new Date(timestamp + time);
    const result = toDate(0, options?.in);
    result.setFullYear(
      tmpDate.getUTCFullYear(),
      tmpDate.getUTCMonth(),
      tmpDate.getUTCDate()
    );
    result.setHours(
      tmpDate.getUTCHours(),
      tmpDate.getUTCMinutes(),
      tmpDate.getUTCSeconds(),
      tmpDate.getUTCMilliseconds()
    );
    return result;
  }
  return toDate(timestamp + time + offset, options?.in);
}
var patterns = {
  dateTimeDelimiter: /[T ]/,
  timeZoneDelimiter: /[Z ]/i,
  timezone: /([Z+-].*)$/
};
var dateRegex = /^-?(?:(\d{3})|(\d{2})(?:-?(\d{2}))?|W(\d{2})(?:-?(\d{1}))?|)$/;
var timeRegex = /^(\d{2}(?:[.,]\d*)?)(?::?(\d{2}(?:[.,]\d*)?))?(?::?(\d{2}(?:[.,]\d*)?))?$/;
var timezoneRegex = /^([+-])(\d{2})(?::?(\d{2}))?$/;
function splitDateString(dateString) {
  const dateStrings = {};
  const array = dateString.split(patterns.dateTimeDelimiter);
  let timeString;
  if (array.length > 2) {
    return dateStrings;
  }
  if (/:/.test(array[0])) {
    timeString = array[0];
  } else {
    dateStrings.date = array[0];
    timeString = array[1];
    if (patterns.timeZoneDelimiter.test(dateStrings.date)) {
      dateStrings.date = dateString.split(patterns.timeZoneDelimiter)[0];
      timeString = dateString.substr(
        dateStrings.date.length,
        dateString.length
      );
    }
  }
  if (timeString) {
    const token = patterns.timezone.exec(timeString);
    if (token) {
      dateStrings.time = timeString.replace(token[1], "");
      dateStrings.timezone = token[1];
    } else {
      dateStrings.time = timeString;
    }
  }
  return dateStrings;
}
function parseYear(dateString, additionalDigits) {
  const regex = new RegExp(
    "^(?:(\\d{4}|[+-]\\d{" + (4 + additionalDigits) + "})|(\\d{2}|[+-]\\d{" + (2 + additionalDigits) + "})$)"
  );
  const captures = dateString.match(regex);
  if (!captures) return { year: NaN, restDateString: "" };
  const year = captures[1] ? parseInt(captures[1]) : null;
  const century = captures[2] ? parseInt(captures[2]) : null;
  return {
    year: century === null ? year : century * 100,
    restDateString: dateString.slice((captures[1] || captures[2]).length)
  };
}
function parseDate(dateString, year) {
  if (year === null) return /* @__PURE__ */ new Date(NaN);
  const captures = dateString.match(dateRegex);
  if (!captures) return /* @__PURE__ */ new Date(NaN);
  const isWeekDate = !!captures[4];
  const dayOfYear = parseDateUnit(captures[1]);
  const month = parseDateUnit(captures[2]) - 1;
  const day = parseDateUnit(captures[3]);
  const week = parseDateUnit(captures[4]);
  const dayOfWeek = parseDateUnit(captures[5]) - 1;
  if (isWeekDate) {
    if (!validateWeekDate(year, week, dayOfWeek)) {
      return /* @__PURE__ */ new Date(NaN);
    }
    return dayOfISOWeekYear(year, week, dayOfWeek);
  } else {
    const date = /* @__PURE__ */ new Date(0);
    if (!validateDate(year, month, day) || !validateDayOfYearDate(year, dayOfYear)) {
      return /* @__PURE__ */ new Date(NaN);
    }
    date.setUTCFullYear(year, month, Math.max(dayOfYear, day));
    return date;
  }
}
function parseDateUnit(value) {
  return value ? parseInt(value) : 1;
}
function parseTime(timeString) {
  const captures = timeString.match(timeRegex);
  if (!captures) return NaN;
  const hours = parseTimeUnit(captures[1]);
  const minutes = parseTimeUnit(captures[2]);
  const seconds = parseTimeUnit(captures[3]);
  if (!validateTime(hours, minutes, seconds)) {
    return NaN;
  }
  return hours * millisecondsInHour + minutes * millisecondsInMinute + seconds * 1e3;
}
function parseTimeUnit(value) {
  return value && parseFloat(value.replace(",", ".")) || 0;
}
function parseTimezone(timezoneString) {
  if (timezoneString === "Z") return 0;
  const captures = timezoneString.match(timezoneRegex);
  if (!captures) return 0;
  const sign2 = captures[1] === "+" ? -1 : 1;
  const hours = parseInt(captures[2]);
  const minutes = captures[3] && parseInt(captures[3]) || 0;
  if (!validateTimezone(hours, minutes)) {
    return NaN;
  }
  return sign2 * (hours * millisecondsInHour + minutes * millisecondsInMinute);
}
function dayOfISOWeekYear(isoWeekYear, week, day) {
  const date = /* @__PURE__ */ new Date(0);
  date.setUTCFullYear(isoWeekYear, 0, 4);
  const fourthOfJanuaryDay = date.getUTCDay() || 7;
  const diff = (week - 1) * 7 + day + 1 - fourthOfJanuaryDay;
  date.setUTCDate(date.getUTCDate() + diff);
  return date;
}
var daysInMonths = [31, null, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function isLeapYearIndex(year) {
  return year % 400 === 0 || year % 4 === 0 && year % 100 !== 0;
}
function validateDate(year, month, date) {
  return month >= 0 && month <= 11 && date >= 1 && date <= (daysInMonths[month] || (isLeapYearIndex(year) ? 29 : 28));
}
function validateDayOfYearDate(year, dayOfYear) {
  return dayOfYear >= 1 && dayOfYear <= (isLeapYearIndex(year) ? 366 : 365);
}
function validateWeekDate(_year, week, day) {
  return week >= 1 && week <= 53 && day >= 0 && day <= 6;
}
function validateTime(hours, minutes, seconds) {
  if (hours === 24) {
    return minutes === 0 && seconds === 0;
  }
  return seconds >= 0 && seconds < 60 && minutes >= 0 && minutes < 60 && hours >= 0 && hours < 25;
}
function validateTimezone(_hours, minutes) {
  return minutes >= 0 && minutes <= 59;
}

// ../node_modules/date-fns/setMonth.js
function setMonth(date, month, options) {
  const _date = toDate(date, options?.in);
  const year = _date.getFullYear();
  const day = _date.getDate();
  const midMonth = constructFrom(options?.in || date, 0);
  midMonth.setFullYear(year, month, 15);
  midMonth.setHours(0, 0, 0, 0);
  const daysInMonth = getDaysInMonth(midMonth);
  _date.setMonth(month, Math.min(day, daysInMonth));
  return _date;
}

// ../src/utils/uuid.ts
function generateUUID() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === "x" ? r : r & 3 | 8;
    return v.toString(16);
  });
}

// ../src/features/contents/lib/contentPipeline.ts
var CONTENT_STATUS = {
  IDEIA: "Ideia",
  ROTEIRO: "Roteiro",
  REVISADO: "Revisado",
  PRODUCAO: "Produ\xE7\xE3o",
  EDICAO: "Edi\xE7\xE3o",
  /** A chave ficou com o nome antigo; o valor gravado passou a ser "Publicado". */
  POSTADO: "Publicado"
};
var LEGACY_STATUS_TO_CANONICAL = {
  "Pronto para Gravar": CONTENT_STATUS.PRODUCAO,
  Gravado: CONTENT_STATUS.EDICAO,
  "A Editar": CONTENT_STATUS.EDICAO,
  Editado: CONTENT_STATUS.EDICAO,
  Programado: CONTENT_STATUS.EDICAO,
  Postado: CONTENT_STATUS.POSTADO
};
function normalizeContentStatus(status) {
  return LEGACY_STATUS_TO_CANONICAL[status] ?? status;
}
var STATUS_ORDER = [
  CONTENT_STATUS.IDEIA,
  CONTENT_STATUS.ROTEIRO,
  CONTENT_STATUS.REVISADO,
  CONTENT_STATUS.PRODUCAO,
  CONTENT_STATUS.EDICAO,
  CONTENT_STATUS.POSTADO
];

// ../src/components/ui/platformName.ts
function platformKey(name) {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, "");
}

// ../src/features/contas/lib/contas.ts
var REDE_ROTULO = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  blog: "Blog/site",
  outra: "Outra plataforma"
};
var ROTULO_REDE_DO_FILTRO = {
  ...REDE_ROTULO,
  youtube: "YouTube (v\xEDdeo longo)",
  "youtube-shorts": "YouTube Shorts",
  "instagram-video": "Instagram (v\xEDdeo)",
  "instagram-carrossel": "Instagram (carrossel)",
  "tiktok-video": "TikTok (v\xEDdeo)",
  "tiktok-carrossel": "TikTok (carrossel)"
};
var NOMES_DE_REDE = {
  instagram: "instagram",
  tiktok: "tiktok",
  youtube: "youtube",
  blog: "blog",
  site: "blog",
  "blog/site": "blog",
  blogsite: "blog",
  "blog-site": "blog"
};
function inferirRedePeloNome(nome) {
  if (!nome) return null;
  return NOMES_DE_REDE[platformKey(nome)] ?? null;
}
function nomeIndicaBlog(nome) {
  return inferirRedePeloNome(nome) === "blog";
}
function redeDaConta(conta) {
  if (!conta) return null;
  if (conta.rede === "outra" && nomeIndicaBlog(conta.nome)) return "blog";
  return conta.rede ?? inferirRedePeloNome(conta.nome);
}

// ../src/features/editorial/lib/destinations.ts
function mesmoDestino(ref, plataforma) {
  if (!ref) return false;
  if (ref === plataforma.id || ref === plataforma.nome) return true;
  return platformKey(ref) === platformKey(plataforma.nome);
}
function resolverRedeReferencia(redeReferenciaId, plataformas) {
  if (!redeReferenciaId) return null;
  return plataformas.find((plataforma) => mesmoDestino(redeReferenciaId, plataforma)) ?? { id: redeReferenciaId, nome: redeReferenciaId };
}

// ../src/features/editorial/lib/cicloPublicacao.ts
function cicloDaPublicacao(publicacao) {
  if (typeof publicacao.ciclo === "number" && publicacao.ciclo >= 1) return publicacao.ciclo;
  return publicacao.publicationKind === "repost" ? 2 : 1;
}

// ../src/lib/semana.ts
var INICIO_DA_SEMANA = 1;
var SEMANA = { weekStartsOn: INICIO_DA_SEMANA };

// ../src/features/editorial/lib/frequenciaSerie.ts
function numeroFaixa(valor) {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0) return null;
  return valor;
}
function avaliarFaixaFrequencia(realizado, faixa) {
  if (!faixa) return "sem-meta";
  const minimo = numeroFaixa(faixa.minimo);
  const meta = numeroFaixa(faixa.meta ?? faixa.vezes);
  const maximo = numeroFaixa(faixa.maximo);
  if (minimo == null && meta == null && maximo == null) return "sem-meta";
  if (maximo != null && realizado > maximo) return "excesso";
  if (minimo != null && realizado < minimo) return "abaixo-minimo";
  if (meta != null) {
    if (realizado < meta) return "aceitavel";
    if (realizado === meta) return "atingido";
    return "permitido";
  }
  if (minimo != null) {
    return realizado === minimo ? "atingido" : "permitido";
  }
  return "permitido";
}
var MESES_DO_BLOCO = { mes: 1, bimestre: 2, trimestre: 3, semestre: 6 };
var DIAS_QUINZENA = 14;
function texto(value) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}
function diaIso(value) {
  if (!value) return null;
  const candidato = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidato)) return null;
  const data = parseISO(candidato);
  if (Number.isNaN(data.getTime())) return null;
  return format(data, "yyyy-MM-dd") === candidato ? candidato : null;
}
function iso(data) {
  return format(data, "yyyy-MM-dd");
}
function unidadeDe(value) {
  if (!value?.trim()) return null;
  const chave = texto(value);
  if (chave === "semana" || chave === "semanal") return "semana";
  if (chave === "quinzena" || chave === "quinzenal") return "quinzena";
  if (chave === "mes" || chave === "mensal") return "mes";
  if (chave === "bimestre" || chave === "bimestral") return "bimestre";
  if (chave === "trimestre" || chave === "trimestral") return "trimestre";
  if (chave === "semestre" || chave === "semestral") return "semestre";
  if (chave === "sob demanda") return "sob-demanda";
  return null;
}
function vezesDe(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return value;
}
function vezesContaveis(freq) {
  if (freq.vezes !== null) return freq.vezes;
  if (typeof freq.minimo === "number" && Number.isFinite(freq.minimo)) return freq.minimo;
  if (typeof freq.maximo === "number" && Number.isFinite(freq.maximo)) return 0;
  return 1;
}
function lerFrequencia(input) {
  const lida = lerFrequenciaSemAncora(input);
  const ancora = diaIso(input.ancora);
  return ancora ? { ...lida, ancora } : lida;
}
function lerFrequenciaSemAncora(input) {
  const aPartirDe = diaIso(input.aPartirDe);
  const unidade = unidadeDe(input.unidade);
  const minimo = vezesDe(input.minimo);
  const vezes = vezesDe(input.vezes ?? input.meta);
  const maximo = vezesDe(input.maximo);
  const temAlgumNumero = minimo !== null || vezes !== null || maximo !== null;
  if (unidade === "sob-demanda" || unidade && temAlgumNumero) {
    const base = {
      vezes: unidade === "sob-demanda" ? null : vezes,
      unidade,
      aPartirDe
    };
    if (unidade !== "sob-demanda") {
      if (minimo !== null) base.minimo = minimo;
      if (maximo !== null) base.maximo = maximo;
    }
    return base;
  }
  const legado = texto(input.frequenciaRecomendada ?? "");
  if (legado === "semanal") return { vezes: 1, unidade: "semana", aPartirDe };
  if (legado === "quinzenal") return { vezes: 1, unidade: "quinzena", aPartirDe };
  if (legado === "mensal") return { vezes: 1, unidade: "mes", aPartirDe };
  if (legado === "bimestral") return { vezes: 1, unidade: "bimestre", aPartirDe };
  if (legado === "trimestral") return { vezes: 1, unidade: "trimestre", aPartirDe };
  if (legado === "semestral") return { vezes: 1, unidade: "semestre", aPartirDe };
  return { vezes: null, unidade: "sob-demanda", aPartirDe };
}
function expectativaSemana(vezes, inicio, fim) {
  let cursor = startOfWeek(parseISO(inicio), SEMANA);
  let total = 0;
  while (iso(cursor) <= fim) {
    const fimDaSemana = endOfWeek(cursor, SEMANA);
    const comeco = iso(cursor) > inicio ? iso(cursor) : inicio;
    const termo = iso(fimDaSemana) < fim ? iso(fimDaSemana) : fim;
    const dias = differenceInCalendarDays(parseISO(termo), parseISO(comeco)) + 1;
    total += dias >= 7 ? vezes : Math.round(vezes * dias / 7);
    cursor = addDays(fimDaSemana, 1);
  }
  return total;
}
function expectativaQuinzena(vezes, ancoraIso, inicio, fim, antesDaAncora = false) {
  const ancora = parseISO(ancoraIso);
  const diasAteORecorte = differenceInCalendarDays(parseISO(inicio), ancora);
  const passo = Math.ceil(diasAteORecorte / DIAS_QUINZENA);
  let indice = antesDaAncora ? passo : Math.max(0, passo);
  let total = 0;
  while (indice < 1e4) {
    const comeco = addDays(ancora, indice * DIAS_QUINZENA);
    const comecoIso = iso(comeco);
    if (comecoIso > fim) break;
    const termoIso = iso(addDays(comeco, DIAS_QUINZENA - 1));
    if (comecoIso >= inicio && termoIso <= fim) total += vezes;
    indice += 1;
  }
  return total;
}
function mesesDoBloco(unidade) {
  return unidade in MESES_DO_BLOCO ? MESES_DO_BLOCO[unidade] : null;
}
function inicioDoBloco(data, meses) {
  const base = startOfMonth(data);
  return setMonth(base, Math.floor(base.getMonth() / meses) * meses);
}
function blocosNoIntervalo(inicio, fim, meses) {
  let cursor = inicioDoBloco(parseISO(inicio), meses);
  const lista = [];
  while (iso(cursor) <= fim) {
    lista.push({ inicio: iso(cursor), fim: iso(endOfMonth(addMonths(cursor, meses - 1))) });
    cursor = addMonths(cursor, meses);
  }
  return lista;
}
function expectativaBloco(vezes, inicio, fim, meses) {
  let total = 0;
  for (const bloco of blocosNoIntervalo(inicio, fim, meses)) {
    if (bloco.inicio >= inicio && bloco.fim <= fim) total += vezes;
  }
  return total;
}
function expectativaNoIntervalo(freq, inicio, fim) {
  if (freq.unidade === "sob-demanda") return null;
  const inicioValido = diaIso(inicio);
  const fimValido = diaIso(fim);
  if (!inicioValido || !fimValido || inicioValido > fimValido) return 0;
  const partida = diaIso(freq.aPartirDe);
  if (partida && partida > fimValido) return 0;
  const recorte = partida && partida > inicioValido ? partida : inicioValido;
  const vezes = vezesContaveis(freq);
  if (freq.unidade === "semana") return expectativaSemana(vezes, recorte, fimValido);
  if (freq.unidade === "quinzena") {
    const ancora = diaIso(freq.ancora);
    if (!partida && ancora) return expectativaQuinzena(vezes, ancora, recorte, fimValido, true);
    return expectativaQuinzena(vezes, partida ?? inicioValido, recorte, fimValido);
  }
  const meses = mesesDoBloco(freq.unidade);
  return meses ? expectativaBloco(vezes, recorte, fimValido, meses) : 0;
}

// ../src/features/editorial/lib/pilarDaSerie.ts
function pilarPrincipalDaSerie(serie) {
  if (!serie) return null;
  const principal = serie.pilarPrincipalId?.trim();
  if (principal) return principal;
  return serie.pilarIds?.find((id) => id.trim()) ?? null;
}

// ../src/features/editorial/lib/serieArvore.ts
function raizSemTipoEhFamilia(serieId, series) {
  const raiz = series.find((serie) => serie.id === serieId);
  if (raiz?.usaTemporadas === true) return false;
  const filhos = series.filter((serie) => serie.parentId === serieId);
  if (filhos.some((filho) => filho.tipoAgrupamento === "quadro")) return false;
  return filhos.some((filho) => series.some((neto) => neto.parentId === filho.id));
}
function filhosDaSerie(serieId, series) {
  return series.filter((serie) => serie.parentId === serieId).sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id, "pt-BR"));
}
function idsDaSubarvore(serieId, series) {
  const porPai = /* @__PURE__ */ new Map();
  for (const serie of series) {
    const pai = serie.parentId?.trim();
    if (!pai) continue;
    const lista = porPai.get(pai) ?? [];
    lista.push(serie.id);
    porPai.set(pai, lista);
  }
  const out = /* @__PURE__ */ new Set([serieId]);
  const fila = [serieId];
  while (fila.length > 0) {
    const atual = fila.pop();
    for (const filho of porPai.get(atual) ?? []) {
      if (out.has(filho)) continue;
      out.add(filho);
      fila.push(filho);
    }
  }
  return out;
}
function caminhoDaSerie(serieId, series) {
  const porId = new Map(series.map((serie) => [serie.id, serie]));
  const caminho = [];
  const vistos = /* @__PURE__ */ new Set();
  let cursor = serieId;
  while (cursor) {
    if (vistos.has(cursor)) break;
    vistos.add(cursor);
    const no = porId.get(cursor);
    if (!no) break;
    caminho.unshift(no);
    cursor = no.parentId?.trim() || null;
  }
  return caminho;
}
function ancestraisDaSerie(serieId, series) {
  const caminho = caminhoDaSerie(serieId, series);
  return caminho.slice(0, -1).reverse();
}
function formariaCicloParent(serieId, parentId, series) {
  if (!parentId) return false;
  if (parentId === serieId) return true;
  const porId = new Map(series.map((serie) => [serie.id, serie]));
  if (!porId.has(parentId)) return false;
  const vistos = /* @__PURE__ */ new Set([serieId]);
  let cursor = parentId;
  while (cursor) {
    if (vistos.has(cursor)) return true;
    vistos.add(cursor);
    cursor = porId.get(cursor)?.parentId?.trim() || null;
  }
  return false;
}

// ../src/features/editorial/lib/herancaSerie.ts
function seriePorId(series) {
  return new Map(series.map((serie) => [serie.id, serie]));
}
function propriaEAncestrais(serieId, series) {
  const porId = seriePorId(series);
  const propria = porId.get(serieId);
  const acima = ancestraisDaSerie(serieId, series).map((no) => porId.get(no.id)).filter((serie) => Boolean(serie));
  return propria ? [propria, ...acima] : acima;
}
function pilarHerdadoDaSerie(serieId, series) {
  const id = serieId?.trim();
  if (!id) return null;
  for (const serie of propriaEAncestrais(id, series)) {
    const pilar = pilarPrincipalDaSerie(serie);
    if (pilar) return pilar;
    if (serie.semPilar) return null;
  }
  return null;
}
function objetivoHerdadoDaSerie(serieId, series) {
  const id = serieId?.trim();
  if (!id) return null;
  for (const serie of propriaEAncestrais(id, series)) {
    if (serie.funcaoPadrao === "varia") return null;
    const herdavel = padraoHerdavel(serie.funcaoPadrao);
    if (herdavel) return herdavel;
  }
  return null;
}
function pilarDoConteudo(content, series) {
  const gravado = content.pilarId?.trim() || null;
  if (content.pilarOrigem === "nenhuma") return null;
  if (gravado) return gravado;
  return pilarHerdadoDaSerie(content.seriesId, series);
}
function objetivoDoConteudo(content, series) {
  const gravado = isFuncaoEditorial(content.funcao) ? content.funcao : null;
  const origem = content.funcaoOrigem ?? null;
  if (content.classificacaoCongeladaEm) return origem === "nenhuma" ? null : gravado;
  if (origem === "nenhuma") return null;
  if (origem === "herdada") return objetivoHerdadoDaSerie(content.seriesId, series);
  if (gravado) return gravado;
  return objetivoHerdadoDaSerie(content.seriesId, series);
}
function fluxoProducaoDoConteudo(content, series) {
  if (content.fluxoProducao === "simplificado" || content.fluxoProducao === "completo") {
    return content.fluxoProducao;
  }
  const serieId = content.seriesId?.trim();
  if (!serieId) return "completo";
  for (const serie of propriaEAncestrais(serieId, series)) {
    if (serie.fluxoProducaoPadrao === "simplificado") return "simplificado";
    if (serie.fluxoProducaoPadrao === "completo") return "completo";
  }
  return "completo";
}
function padraoHerdavel(value) {
  return isFuncaoEditorial(value) ? value : null;
}

// ../src/features/editorial/lib/publicacaoSituacao.ts
function normalizePublicacaoStatus(value) {
  if (value === "publicada" || value === "nao_publicada" || value === "removida" || value === "programada" || value === "prevista") {
    return value;
  }
  if (value === "agendada") return "prevista";
  return "prevista";
}
function publicacaoAtiva(publicacao) {
  const status = normalizePublicacaoStatus(publicacao.status);
  return status === "prevista" || status === "programada" || status === "publicada";
}

// ../src/features/editorial/lib/referenciaPublicacao.ts
function dia(value) {
  if (!value) return null;
  const match2 = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match2?.[1] ?? null;
}
function horaDe(value) {
  if (!value) return null;
  const match2 = /(\d{2}):(\d{2})/.exec(value.trim());
  return match2 ? `${match2[1]}:${match2[2]}` : null;
}
function ehStories(formato) {
  const normalized = normalizarFormato(formato);
  return normalized === "stories" || normalized === "story";
}
function formatoDaPublicacao(publicacao) {
  return publicacao.formato ?? publicacao.formatoVisual ?? null;
}
function ehRepost(publicacao) {
  return publicacao.publicationKind === "repost";
}
function podeSerReferencia(publicacao, conteudo) {
  if (ehRepost(publicacao)) return false;
  const formato = formatoDaPublicacao(publicacao);
  if (formato && ehStories(formato)) return false;
  if (!formato && ehStories(conteudo.formatoVisual)) return false;
  return true;
}
function conteudoJaPublicado(conteudo, publicacoes) {
  if (normalizeContentStatus(conteudo.status ?? "") === CONTENT_STATUS.POSTADO) return true;
  return publicacoes.some((publicacao) => publicacao.status === "publicada");
}
function redeBase(conteudo, settings, publicacoes) {
  const congelada = conteudo.redeReferenciaCongeladaId?.trim() || null;
  if (conteudoJaPublicado(conteudo, publicacoes) && congelada) return congelada;
  return settings.redeReferenciaId?.trim() || null;
}
function naRede(platformId, redeId, platforms) {
  if (!redeId) return false;
  const rede = resolverRedeReferencia(redeId, platforms);
  return rede != null && mesmoDestino(platformId, rede);
}
function maisCedo(publicacoes) {
  return [...publicacoes].sort((esquerda, direita) => {
    const dataEsquerda = dia(esquerda.publishDate) ?? "9999-99-99";
    const dataDireita = dia(direita.publishDate) ?? "9999-99-99";
    if (dataEsquerda !== dataDireita) return dataEsquerda < dataDireita ? -1 : 1;
    const horaEsquerda = horaDe(esquerda.publishTime) ?? "99:99";
    const horaDireita = horaDe(direita.publishTime) ?? "99:99";
    if (horaEsquerda !== horaDireita) return horaEsquerda < horaDireita ? -1 : 1;
    if (esquerda.id === direita.id) return 0;
    return esquerda.id < direita.id ? -1 : 1;
  })[0];
}
function referenciaPublicacao(conteudo, settings, platforms = []) {
  const publicacoes = conteudo.plataformas ?? [];
  const redeBaseId = redeBase(conteudo, settings, publicacoes);
  const candidatas = publicacoes.filter((publicacao) => podeSerReferencia(publicacao, conteudo));
  const naBase = candidatas.filter((publicacao) => naRede(publicacao.platformId, redeBaseId, platforms));
  const soEmOutrasRedes = Boolean(redeBaseId) && naBase.length === 0 && candidatas.length > 0;
  const escolhida = naBase.length > 0 ? maisCedo(naBase) : redeBaseId ? null : candidatas.length > 0 ? maisCedo(candidatas) : null;
  const statusPostado = normalizeContentStatus(conteudo.status ?? "") === CONTENT_STATUS.POSTADO;
  const publicada = soEmOutrasRedes ? false : statusPostado || escolhida?.status === "publicada";
  const dataDaPublicacao = escolhida ? dia(escolhida.publishDate) : null;
  return {
    publicacao: escolhida,
    // Só em outras redes: não usa data de fora da base nem a do roteiro para preencher a grade.
    data: soEmOutrasRedes ? null : dataDaPublicacao ?? dia(conteudo.publishDate),
    hora: soEmOutrasRedes ? null : dataDaPublicacao ? horaDe(escolhida?.publishTime) : horaDe(conteudo.publishTime),
    redeBaseId,
    publicada,
    soEmOutrasRedes
  };
}

// ../src/features/editorial/lib/estadoEditorial.ts
var MODOS_PARTICIPACAO = ["recorrente", "alternada", "sob-demanda"];
var SITUACOES_SERIE = ["ativa", "pausada", "arquivada"];
var MODOS_SET = new Set(MODOS_PARTICIPACAO);
var SITUACOES_SET = new Set(SITUACOES_SERIE);
function ehModoParticipacao(valor) {
  return typeof valor === "string" && MODOS_SET.has(valor);
}
function ehSituacaoSerie(valor) {
  return typeof valor === "string" && SITUACOES_SET.has(valor);
}
function modoDaSerie(serie) {
  if (!serie) return "recorrente";
  if (ehModoParticipacao(serie.modoParticipacao)) return serie.modoParticipacao;
  switch (serie.estadoEditorial) {
    case "alternada":
      return "alternada";
    case "sob-demanda":
    case "experimental":
      return "sob-demanda";
    case "fixa":
    case "em-temporada":
    case "pausada":
    case "encerrada":
      return "recorrente";
    default:
      if (serie.status === "rascunho") return "sob-demanda";
      return "recorrente";
  }
}
function situacaoDaSerie(serie) {
  if (!serie) return "ativa";
  if (ehSituacaoSerie(serie.situacao)) return serie.situacao;
  if (serie.estadoEditorial === "pausada") return "pausada";
  if (serie.estadoEditorial === "encerrada") return "arquivada";
  if (serie.estadoEditorial) return "ativa";
  if (serie.status === "arquivada" || serie.ativa === false) return "arquivada";
  return "ativa";
}
function situacaoEfetiva(serie, hoje = hojeLocal()) {
  const situacao = situacaoDaSerie(serie);
  if (situacao === "pausada" && serie?.retomarEm && serie.retomarEm.slice(0, 10) <= hoje) {
    return "ativa";
  }
  return situacao;
}
function entraNaCobranca(serie, intervalo, hoje) {
  if (!serie) return false;
  const dia4 = hoje ?? hojeLocal();
  if (situacaoEfetiva(serie, dia4) !== "ativa") return false;
  if (modoDaSerie(serie) === "sob-demanda") return false;
  const periodo = periodoDoEstado(serie);
  if (!periodo) return true;
  const alvo = intervalo ?? { inicio: dia4, fim: dia4 };
  if (periodo.inicio && periodo.inicio > alvo.fim) return false;
  if (periodo.fim && periodo.fim < alvo.inicio) return false;
  return true;
}
var STATUS_IGNORADO_PAUSA = /* @__PURE__ */ new Set(["cancelado", "descartado", "arquivado"]);
function dataNoIntervaloPausa(data, inicio, fim) {
  if (!data) return null;
  const dia4 = data.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia4)) return null;
  if (dia4 < inicio.slice(0, 10)) return null;
  if (fim && dia4 > fim.slice(0, 10)) return null;
  return dia4;
}
function conflitosDePausa(serieId, inicio, fim, contents = [], agendaItems = []) {
  const conflitos = [];
  const inicioDia = inicio.slice(0, 10);
  const fimDia = fim ? fim.slice(0, 10) : null;
  for (const content of contents) {
    const idDaSerie = content.serieId ?? content.seriesId ?? null;
    if (idDaSerie !== serieId) continue;
    if (content.status && STATUS_IGNORADO_PAUSA.has(content.status.toLowerCase())) continue;
    const datas = /* @__PURE__ */ new Set();
    if (Array.isArray(content.publications) && content.publications.length > 0) {
      for (const pub of content.publications) {
        if (pub.status && STATUS_IGNORADO_PAUSA.has(pub.status.toLowerCase())) continue;
        const dia4 = dataNoIntervaloPausa(pub.scheduledDate ?? pub.publishedAt, inicioDia, fimDia);
        if (dia4) datas.add(dia4);
      }
    }
    if (datas.size === 0) {
      const dia4 = dataNoIntervaloPausa(content.scheduledDate ?? content.dataPublicacao, inicioDia, fimDia);
      if (dia4) datas.add(dia4);
    }
    const titulo = content.title?.trim() || "Conte\xFAdo agendado";
    for (const data of [...datas].sort()) {
      conflitos.push({
        tipo: "conteudo",
        id: content.id,
        titulo,
        data,
        mensagem: `"${titulo}" est\xE1 agendado para ${curta(data)} durante a pausa e n\xE3o ser\xE1 cancelado automaticamente.`
      });
    }
  }
  for (const item of agendaItems) {
    const idDaSerie = item.serieId ?? item.seriesId ?? null;
    if (idDaSerie !== serieId) continue;
    if (item.status && STATUS_IGNORADO_PAUSA.has(item.status.toLowerCase())) continue;
    const dia4 = dataNoIntervaloPausa(item.date ?? item.data, inicioDia, fimDia);
    if (!dia4) continue;
    const titulo = item.title?.trim() || item.titulo?.trim() || "Compromisso";
    conflitos.push({
      tipo: "compromisso",
      id: item.id,
      titulo,
      data: dia4,
      mensagem: `Compromisso "${titulo}" em ${curta(dia4)} cai durante a pausa e permanece mantido na agenda.`
    });
  }
  return conflitos.sort((a, b) => a.data.localeCompare(b.data) || a.titulo.localeCompare(b.titulo, "pt-BR"));
}
function estadoDaSerie(serie) {
  if (!serie) return "fixa";
  if (serie.estadoEditorial) return serie.estadoEditorial;
  if (serie.situacao === "pausada") return "pausada";
  if (serie.situacao === "arquivada") return "encerrada";
  if (serie.modoParticipacao === "alternada") return "alternada";
  if (serie.modoParticipacao === "sob-demanda") return "sob-demanda";
  if (serie.status === "rascunho") return "experimental";
  if (serie.status === "arquivada" || serie.ativa === false) return "encerrada";
  return "fixa";
}
function estadoOperacional(estado) {
  return estado !== "pausada" && estado !== "encerrada";
}
function serieOperacional(serie) {
  return estadoOperacional(estadoDaSerie(serie));
}
function estadoNaGrade(estado) {
  return estado === "fixa" || estado === "alternada" || estado === "em-temporada";
}
function periodoDoEstado(serie) {
  if (estadoDaSerie(serie) !== "em-temporada") return null;
  return { inicio: serie.estadoInicio?.slice(0, 10) || null, fim: serie.estadoFim?.slice(0, 10) || null };
}
function geraPendencia(serie, intervalo, hoje) {
  if (!serie) return false;
  const estado = estadoDaSerie(serie);
  if (!estadoNaGrade(estado)) return false;
  const periodo = periodoDoEstado(serie);
  if (!periodo) return true;
  const alvo = intervalo ?? (() => {
    const dia4 = hoje ?? hojeLocal();
    return { inicio: dia4, fim: dia4 };
  })();
  if (periodo.inicio && periodo.inicio > alvo.fim) return false;
  if (periodo.fim && periodo.fim < alvo.inicio) return false;
  return true;
}
function chaveDoRodizio(serie) {
  const parentId = serie.parentId?.trim();
  return parentId ? `rodizio:${parentId}` : null;
}
function membrosDoRodizio(serie, series) {
  if (modoDaSerie(serie) !== "alternada") return [serie];
  const chave = chaveDoRodizio(serie);
  if (!chave) return [];
  return series.filter((item) => modoDaSerie(item) === "alternada" && chaveDoRodizio(item) === chave).sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id));
}
function curta(dia4) {
  const [, mes, data] = dia4.slice(0, 10).split("-");
  return `${data}/${mes}`;
}
function hojeLocal() {
  const agora = /* @__PURE__ */ new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, "0");
  const dia4 = String(agora.getDate()).padStart(2, "0");
  return `${agora.getFullYear()}-${mes}-${dia4}`;
}

// ../src/features/editorial/lib/avisosEditoriais.ts
var GRUPOS_DE_AVISOS = [
  {
    id: "capacidade",
    titulo: "Publica\xE7\xE3o e produ\xE7\xE3o",
    avisos: [
      { tipo: "vespera-sem-pronto", titulo: "V\xEDdeo por gravar", descricao: "Me avise quando a data de publicar estiver chegando e ainda faltar gravar." },
      { tipo: "capacidade-semana", titulo: "Capacidade da semana", descricao: "Me avise quando a semana pedir mais roteiros do que cabem nos dias de grava\xE7\xE3o." },
      { tipo: "gravacoes-no-dia", titulo: "Grava\xE7\xF5es demais no dia", descricao: "Me avise quando um dia passar do teto de grava\xE7\xF5es." },
      { tipo: "gravacao-antecedencia", titulo: "Vai precisar gravar", descricao: "Me avise quando os v\xEDdeos da anteced\xEAncia passarem da meta de grava\xE7\xE3o da semana. Sem essa meta, uso o teto de postagem. N\xE3o bloqueia." },
      { tipo: "faixa-abaixo", titulo: "Abaixo da faixa", descricao: "Me avise quando a semana ficar abaixo do m\xEDnimo. Sem m\xEDnimo, uso a meta." },
      { tipo: "faixa-acima", titulo: "Acima da faixa", descricao: "Me avise quando a semana passar do m\xE1ximo. Sem m\xE1ximo, uso a meta. N\xE3o bloqueia." },
      { tipo: "faixa-config", titulo: "Faixa incoerente", descricao: "Me avise quando os formatos de uma conta passarem do m\xE1ximo dela, ou um formato de c\xE2mera pedir mais do que a grava\xE7\xE3o geral. D\xE1 para salvar assim." },
      { tipo: "videos-dia-abaixo", titulo: "Poucos v\xEDdeos no dia", descricao: "Me avise quando um dia de grava\xE7\xE3o ficar abaixo do m\xEDnimo. Sem m\xEDnimo, uso a meta." },
      { tipo: "videos-dia-acima", titulo: "V\xEDdeos demais no dia", descricao: "Me avise quando um dia de grava\xE7\xE3o passar do m\xE1ximo. Sem m\xE1ximo, uso a meta." }
    ]
  },
  {
    id: "continuidade",
    titulo: "Continuidade",
    avisos: [
      { tipo: "serie-abaixo", titulo: "Frequ\xEAncia abaixo da meta", descricao: "Me avise quando os epis\xF3dios estiverem saindo num ritmo menor do que planejei." },
      { tipo: "serie-acima", titulo: "Frequ\xEAncia acima da meta", descricao: "Me avise quando os epis\xF3dios passarem do ritmo que planejei." },
      { tipo: "serie-reservada", titulo: "Meta s\xF3 com post-it", descricao: "Me avise quando a meta s\xF3 fechar com um post-it que ainda n\xE3o virou roteiro." },
      { tipo: "ausencia-12-dias", titulo: "Sem apari\xE7\xE3o em 12 dias", descricao: "Me avise quando uma s\xE9rie acompanhada n\xE3o aparecer nos pr\xF3ximos 12 dias." },
      { tipo: "ausencia-mes", titulo: "Sem apari\xE7\xE3o no m\xEAs", descricao: "Me avise quando, perto do fim do m\xEAs, uma s\xE9rie acompanhada ainda n\xE3o tiver aparecido." },
      { tipo: "distancia", titulo: "Intervalo sem epis\xF3dio", descricao: "Me avise quando passar do intervalo que escolhi entre epis\xF3dios." },
      { tipo: "dias-seguidos", titulo: "Epis\xF3dios em dias seguidos", descricao: "Me avise quando epis\xF3dios do mesmo quadro ou s\xE9rie ficarem em dias seguidos." }
    ]
  },
  {
    id: "assuntos",
    titulo: "Distribui\xE7\xE3o de conte\xFAdo",
    avisos: [
      { tipo: "obra-repetida", titulo: "Obra repetida", descricao: "Me avise quando a mesma obra aparecer v\xE1rias vezes em poucos dias." },
      { tipo: "tema-concentrado", titulo: "Assunto concentrado", descricao: "Me avise quando um assunto ocupar grande parte do per\xEDodo." },
      { tipo: "saturacao-quadro", titulo: "Mesmo quadro na semana", descricao: "Me avise quando o mesmo quadro passar do limite na semana." }
    ]
  }
];
var TIPOS_AVISO_CONFIGURAVEIS = GRUPOS_DE_AVISOS.flatMap((grupo) => grupo.avisos.map((aviso) => aviso.tipo));
var TIPOS = new Set(TIPOS_AVISO_CONFIGURAVEIS);

// ../src/features/editorial/lib/formatosVisuais.ts
var FORMATOS_VISUAIS_PADRAO = [
  "Talking Head",
  "Esquete",
  "Vlog",
  "POV",
  "Tela verde",
  "React",
  "Narrado",
  "Misto"
];
function normalizarChave(valor) {
  return valor.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}
var MAPA_VISUAL_PADRAO = new Map(
  FORMATOS_VISUAIS_PADRAO.map((item) => [normalizarChave(item), item])
);

// ../src/features/editorial/lib/concentracao.ts
var LIMITES_CONCENTRACAO_PADRAO = {
  contarSequencia: true,
  assuntoRepeticoes: 2,
  assuntoJanelaDias: 7,
  obraRepeticoes: 2,
  obraJanelaDias: 7,
  assuntoFracaoMax: 1 / 3,
  assuntoMinPautas: 3
};

// ../src/features/editorial/lib/vigencias.ts
function resolverVigenciaNaData(vigencias, dataRef) {
  if (!vigencias || vigencias.length === 0) return null;
  const ref = dataRef.slice(0, 10);
  const ordenadasLista = [...vigencias].filter((v) => {
    const d = (v.vigenteDesde ?? v.vigente_desde ?? "").slice(0, 10);
    return Boolean(d) && d <= ref;
  }).sort((a, b) => (a.vigenteDesde ?? a.vigente_desde ?? "").localeCompare(b.vigenteDesde ?? b.vigente_desde ?? ""));
  return ordenadasLista.at(-1) ?? null;
}

// ../src/features/editorial/lib/metaDoPeriodo.ts
var MESES = {
  janeiro: 1,
  jan: 1,
  fevereiro: 2,
  fev: 2,
  marco: 3,
  mar: 3,
  abril: 4,
  abr: 4,
  maio: 5,
  mai: 5,
  junho: 6,
  jun: 6,
  julho: 7,
  jul: 7,
  agosto: 8,
  ago: 8,
  setembro: 9,
  set: 9,
  outubro: 10,
  out: 10,
  novembro: 11,
  nov: 11,
  dezembro: 12,
  dez: 12
};
var NOME_MES = Object.keys(MESES).sort((a, b) => b.length - a.length).join("|");

// ../src/features/editorial/lib/pausas.ts
function pausaValePara(pausa, alvo) {
  switch (alvo.tipo) {
    case "publicacao":
      return pausa.escopo === "publicacao";
    case "conta":
      return pausa.escopo === "publicacao" || pausa.escopo === "conta" && pausa.platformId === alvo.platformId;
    case "serie":
      return pausa.escopo === "publicacao" || pausa.escopo === "serie" && pausa.serieId != null && alvo.serieIds.has(pausa.serieId);
    case "gravacao":
      return pausa.escopo === "gravacao" || pausa.escopo === "producao";
    case "producao":
      return pausa.escopo === "producao";
  }
}
function diasDePausa(pausas, alvo, intervalo) {
  const dias = /* @__PURE__ */ new Set();
  for (const pausa of pausas) {
    if (!pausaValePara(pausa, alvo)) continue;
    const ini = pausa.inicio > intervalo.inicio ? pausa.inicio : intervalo.inicio;
    const fim = pausa.fim < intervalo.fim ? pausa.fim : intervalo.fim;
    if (ini > fim) continue;
    let cursor = parseISO(ini);
    const termo = parseISO(fim);
    while (cursor <= termo) {
      dias.add(format(cursor, "yyyy-MM-dd"));
      cursor = addDays(cursor, 1);
    }
  }
  return [...dias].sort();
}
function intervaloTodoPausado(pausas, alvo, intervalo) {
  const dias = diasDePausa(pausas, alvo, intervalo);
  if (dias.length === 0) return false;
  let total = 0;
  let cursor = parseISO(intervalo.inicio);
  const termo = parseISO(intervalo.fim);
  while (cursor <= termo) {
    total += 1;
    cursor = addDays(cursor, 1);
  }
  return dias.length === total;
}

// ../src/features/editorial/lib/regraDeOuro.ts
var LIMITE_REGRA_DE_OURO_PADRAO = 1;
var LIMITE_REGRA_DE_OURO_MAXIMO = 7;
function normalizarLimiteDaRegraDeOuro(valor) {
  if (typeof valor !== "number" || !Number.isInteger(valor)) return null;
  return valor >= 1 && valor <= LIMITE_REGRA_DE_OURO_MAXIMO ? valor : null;
}
var CHAVE_LIMITE_REGRA_DE_OURO = "regra-de-ouro-limite";
function limiteDaRegraNosAvisos(avisos2) {
  if (!avisos2 || typeof avisos2 !== "object" || Array.isArray(avisos2)) return LIMITE_REGRA_DE_OURO_PADRAO;
  return normalizarLimiteDaRegraDeOuro(avisos2[CHAVE_LIMITE_REGRA_DE_OURO]) ?? LIMITE_REGRA_DE_OURO_PADRAO;
}
var MAXIMO_DA_REGRA_DE_OURO = {
  semana: 1,
  quinzena: 2,
  mes: 4,
  bimestre: 8,
  trimestre: 13,
  semestre: 26
};
function ehUnidadeDaMeta(valor) {
  return typeof valor === "string" && Object.prototype.hasOwnProperty.call(MAXIMO_DA_REGRA_DE_OURO, valor);
}
function tipoNaArvore(serieId, series) {
  const porId = new Map(series.map((serie) => [serie.id, serie]));
  const vistos = /* @__PURE__ */ new Set();
  const resolver = (id) => {
    const serie = porId.get(id);
    if (!serie) return "serie";
    if (serie.tipoAgrupamento) return serie.tipoAgrupamento;
    if (vistos.has(id)) return "serie";
    vistos.add(id);
    const paiId = serie.parentId?.trim();
    if (!paiId || !porId.has(paiId)) return raizSemTipoEhFamilia(id, series) ? "familia" : "serie";
    return resolver(paiId) === "familia" ? "serie" : "quadro";
  };
  return resolver(serieId);
}
function ehQuadroNaArvore(serieId, series) {
  return tipoNaArvore(serieId, series) === "quadro";
}
function ehFamiliaNaArvore(serieId, series) {
  return tipoNaArvore(serieId, series) === "familia";
}
function tetoDaRegraDeOuro(unidade, limitePorSemana = LIMITE_REGRA_DE_OURO_PADRAO) {
  if (!ehUnidadeDaMeta(unidade)) return null;
  return MAXIMO_DA_REGRA_DE_OURO[unidade] * Math.max(1, Math.trunc(limitePorSemana) || 1);
}
var NOME_DA_JANELA = {
  semana: "por semana",
  quinzena: "a cada 14 dias",
  mes: "por m\xEAs",
  bimestre: "por bimestre",
  trimestre: "por trimestre",
  semestre: "por semestre"
};
var INICIO_DO_ERRO = "Regra de Ouro: no m\xE1ximo";
function erroDaRegraDeOuro(vezes, unidade, limitePorSemana = LIMITE_REGRA_DE_OURO_PADRAO) {
  if (typeof vezes !== "number" || !Number.isFinite(vezes) || !ehUnidadeDaMeta(unidade)) return null;
  const teto = tetoDaRegraDeOuro(unidade, limitePorSemana);
  if (teto == null || vezes <= teto) return null;
  const porSemana = Math.max(1, Math.trunc(limitePorSemana) || 1);
  const limite = `${INICIO_DO_ERRO} ${porSemana} ${porSemana === 1 ? "epis\xF3dio" : "epis\xF3dios"} por semana da mesma s\xE9rie`;
  if (unidade === "semana") return `${limite}.`;
  return `${limite} (at\xE9 ${teto} ${NOME_DA_JANELA[unidade]}).`;
}
function numeroPositivoOuZero(valor) {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= 0 ? valor : null;
}
function familiaTemFrequenciaColetiva(familia) {
  return faixaColetivaDaFamilia(familia) !== null;
}
function faixaColetivaDaFamilia(familia) {
  if (!familia) return null;
  const minimo = numeroPositivoOuZero(familia.frequenciaMinimo);
  const vezes = numeroPositivoOuZero(familia.frequenciaVezes);
  const maximo = numeroPositivoOuZero(familia.frequenciaMaximo);
  if (minimo == null && vezes == null && maximo == null) return null;
  const freq = lerFrequencia({
    minimo,
    vezes,
    maximo,
    unidade: familia.frequenciaUnidade,
    aPartirDe: familia.frequenciaAPartirDe,
    ancora: familia.frequenciaAncora
  });
  if (freq.unidade === "sob-demanda") return null;
  return {
    minimo: freq.minimo ?? null,
    meta: freq.vezes ?? null,
    vezes: freq.vezes ?? null,
    maximo: freq.maximo ?? null,
    unidade: freq.unidade,
    aPartirDe: freq.aPartirDe,
    ...freq.ancora ? { ancora: freq.ancora } : {}
  };
}
function paraEquivalenteSemanal(valor, unidade) {
  const semanas = MAXIMO_DA_REGRA_DE_OURO[unidade];
  return semanas > 0 ? valor / semanas : valor;
}
function faixaIndividualEfetiva(serie, temporadas) {
  const tempAtiva = temporadas.find((t) => t.serieId === serie.id && t.status !== "arquivada" && t.status !== "encerrada" && t.ritmoProprio !== false && Boolean(t.frequenciaUnidade ?? t.metaUnidade) && (numeroPositivoOuZero(t.frequenciaMinimo) != null || numeroPositivoOuZero(t.frequenciaVezes ?? t.metaVezes) != null || numeroPositivoOuZero(t.frequenciaMaximo) != null));
  if (tempAtiva) {
    const freq2 = lerFrequencia({
      minimo: tempAtiva.frequenciaMinimo,
      vezes: tempAtiva.frequenciaVezes ?? tempAtiva.metaVezes,
      maximo: tempAtiva.frequenciaMaximo,
      unidade: tempAtiva.frequenciaUnidade ?? tempAtiva.metaUnidade
    });
    if (freq2.unidade !== "sob-demanda") {
      return {
        minimo: freq2.minimo ?? null,
        meta: freq2.vezes ?? null,
        maximo: freq2.maximo ?? null,
        unidade: freq2.unidade,
        origem: "temporada"
      };
    }
  }
  const freq = lerFrequencia({
    frequenciaRecomendada: serie.frequenciaRecomendada,
    minimo: serie.frequenciaMinimo,
    vezes: serie.frequenciaVezes,
    maximo: serie.frequenciaMaximo,
    unidade: serie.frequenciaUnidade,
    aPartirDe: serie.frequenciaAPartirDe,
    ancora: serie.frequenciaAncora
  });
  if (freq.unidade === "sob-demanda") {
    return { minimo: null, meta: null, maximo: null, unidade: null, origem: "serie" };
  }
  return {
    minimo: freq.minimo ?? null,
    meta: freq.vezes ?? null,
    maximo: freq.maximo ?? null,
    unidade: freq.unidade,
    origem: "serie"
  };
}
function ancestralFamiliaId(serie, series) {
  let cursor = serie.parentId?.trim() || null;
  const vistos = /* @__PURE__ */ new Set();
  while (cursor && !vistos.has(cursor)) {
    vistos.add(cursor);
    if (ehFamiliaNaArvore(cursor, series)) return cursor;
    cursor = series.find((item) => item.id === cursor)?.parentId?.trim() || null;
  }
  return null;
}
function capacidadeMinimaComprometida(series, familias, temporadas = [], hoje) {
  const mapaTodas = /* @__PURE__ */ new Map();
  for (const s of series) mapaTodas.set(s.id, s);
  for (const f of familias ?? []) mapaTodas.set(f.id, f);
  const todas = [...mapaTodas.values()];
  const familiasComColetiva = /* @__PURE__ */ new Map();
  const listaFamilias = familias ? familias : todas.filter((s) => ehFamiliaNaArvore(s.id, todas));
  for (const fam of listaFamilias) {
    const faixa = faixaColetivaDaFamilia(fam);
    if (faixa) familiasComColetiva.set(fam.id, { familia: fam, faixa });
  }
  const somaFilhosPorFamilia = /* @__PURE__ */ new Map();
  const seriesAvulsas = [];
  for (const serie of todas) {
    if (ehFamiliaNaArvore(serie.id, todas) || ehQuadroNaArvore(serie.id, todas)) continue;
    if (situacaoEfetiva(serie, hoje) !== "ativa") continue;
    if (modoDaSerie(serie) === "sob-demanda") continue;
    const faixa = faixaIndividualEfetiva(serie, temporadas);
    const minimoSemanal = faixa.unidade && faixa.minimo != null && faixa.minimo > 0 ? paraEquivalenteSemanal(faixa.minimo, faixa.unidade) : 0;
    const famId = ancestralFamiliaId(serie, todas);
    if (famId && familiasComColetiva.has(famId)) {
      somaFilhosPorFamilia.set(famId, (somaFilhosPorFamilia.get(famId) ?? 0) + minimoSemanal);
    } else if (minimoSemanal > 0) {
      seriesAvulsas.push({
        serieId: serie.id,
        nome: serie.name?.trim() || "S\xE9rie",
        minimoSemanal,
        origem: faixa.origem
      });
    }
  }
  const resultadoFamilias = [];
  for (const [famId, { familia, faixa }] of familiasComColetiva.entries()) {
    const minimoFamiliaSemanal = faixa.minimo != null && faixa.minimo > 0 ? paraEquivalenteSemanal(faixa.minimo, faixa.unidade) : 0;
    const somaMinimosFilhosSemanal = somaFilhosPorFamilia.get(famId) ?? 0;
    const minimoComprometidoSemanal = Math.max(minimoFamiliaSemanal, somaMinimosFilhosSemanal);
    resultadoFamilias.push({
      familiaId: famId,
      nome: familia.name?.trim() || "Fam\xEDlia",
      minimoFamiliaSemanal,
      somaMinimosFilhosSemanal,
      minimoComprometidoSemanal
    });
  }
  const totalFamilias = resultadoFamilias.reduce((acc, f) => acc + f.minimoComprometidoSemanal, 0);
  const totalAvulsas = seriesAvulsas.reduce((acc, s) => acc + s.minimoSemanal, 0);
  return {
    totalMinimoSemanal: totalFamilias + totalAvulsas,
    familias: resultadoFamilias,
    seriesAvulsas
  };
}
function periodosSaoIncompativeis(unidadeFilho, unidadeFamilia) {
  if (unidadeFilho === unidadeFamilia) return false;
  if (unidadeFilho === "quinzena" || unidadeFamilia === "quinzena") return true;
  return MAXIMO_DA_REGRA_DE_OURO[unidadeFilho] > MAXIMO_DA_REGRA_DE_OURO[unidadeFamilia];
}
function diagnosticarConflitosFrequencia(series, capacidadeSemanal, temporadas = [], pausas = [], intervalo, hoje) {
  const conflitos = [];
  const porId = new Map(series.map((s) => [s.id, s]));
  const familias = series.filter((s) => ehFamiliaNaArvore(s.id, series));
  const filhasPorFamilia = /* @__PURE__ */ new Map();
  for (const fam of familias) filhasPorFamilia.set(fam.id, []);
  for (const serie of series) {
    if (ehFamiliaNaArvore(serie.id, series) || ehQuadroNaArvore(serie.id, series)) continue;
    const famId = ancestralFamiliaId(serie, series);
    if (famId && filhasPorFamilia.has(famId)) {
      filhasPorFamilia.get(famId).push(serie);
    }
  }
  for (const serie of series) {
    if (ehFamiliaNaArvore(serie.id, series) || ehQuadroNaArvore(serie.id, series)) continue;
    if (situacaoEfetiva(serie, hoje) !== "ativa") continue;
    if (modoDaSerie(serie) !== "alternada") continue;
    const famId = ancestralFamiliaId(serie, series);
    const nomeSerie = serie.name?.trim() || "S\xE9rie";
    if (!famId || !porId.has(famId)) {
      conflitos.push({
        tipo: "alternada-sem-familia",
        severidade: "erro",
        serieId: serie.id,
        mensagem: `A s\xE9rie alternada "${nomeSerie}" precisa pertencer a uma fam\xEDlia.`
      });
      continue;
    }
    const familia = porId.get(famId);
    if (!familiaTemFrequenciaColetiva(familia)) {
      conflitos.push({
        tipo: "alternada-em-familia-sem-frequencia-coletiva",
        severidade: "aviso",
        serieId: serie.id,
        familiaId: familia.id,
        mensagem: `A s\xE9rie alternada "${nomeSerie}" est\xE1 na fam\xEDlia "${familia.name?.trim() || "Fam\xEDlia"}", que n\xE3o tem frequ\xEAncia coletiva configurada.`
      });
    }
  }
  for (const familia of familias) {
    const faixaFam = faixaColetivaDaFamilia(familia);
    if (!faixaFam) continue;
    const nomeFam = familia.name?.trim() || "Fam\xEDlia";
    const filhas = filhasPorFamilia.get(familia.id) ?? [];
    const disponiveis = filhas.filter((f) => situacaoEfetiva(f, hoje) === "ativa");
    const pausadasPorSituacao = filhas.filter((f) => situacaoDaSerie(f) === "pausada" && situacaoEfetiva(f, hoje) === "pausada");
    if (disponiveis.length === 0) {
      conflitos.push({
        tipo: "familia-sem-series-disponiveis",
        severidade: "erro",
        familiaId: familia.id,
        mensagem: `A fam\xEDlia "${nomeFam}" tem frequ\xEAncia coletiva, mas nenhuma s\xE9rie dispon\xEDvel.`
      });
    }
    const minFamSemanal = faixaFam.minimo != null && faixaFam.minimo > 0 ? paraEquivalenteSemanal(faixaFam.minimo, faixaFam.unidade) : 0;
    if (capacidadeSemanal > 0 && minFamSemanal > capacidadeSemanal) {
      conflitos.push({
        tipo: "minimo-coletivo-maior-que-capacidade",
        severidade: "erro",
        familiaId: familia.id,
        mensagem: `O m\xEDnimo coletivo da fam\xEDlia "${nomeFam}" (${minFamSemanal.toFixed(1).replace(/\.0$/, "")}/sem) ultrapassa a capacidade semanal (${capacidadeSemanal}/sem).`
      });
    }
    let somaMinimosSemanal = 0;
    for (const filha of disponiveis) {
      const faixaFilha = faixaIndividualEfetiva(filha, temporadas);
      if (faixaFilha.unidade) {
        if (periodosSaoIncompativeis(faixaFilha.unidade, faixaFam.unidade)) {
          conflitos.push({
            tipo: "periodos-incompativeis",
            severidade: "aviso",
            serieId: filha.id,
            familiaId: familia.id,
            mensagem: `A s\xE9rie "${filha.name?.trim() || "S\xE9rie"}" (${faixaFilha.unidade}) tem per\xEDodo incompat\xEDvel com a fam\xEDlia "${nomeFam}" (${faixaFam.unidade}).`
          });
        }
        if (modoDaSerie(filha) !== "sob-demanda" && faixaFilha.minimo != null && faixaFilha.minimo > 0) {
          somaMinimosSemanal += paraEquivalenteSemanal(faixaFilha.minimo, faixaFilha.unidade);
        }
      }
    }
    if (faixaFam.maximo != null) {
      const maxFamSemanal = paraEquivalenteSemanal(faixaFam.maximo, faixaFam.unidade);
      if (somaMinimosSemanal > maxFamSemanal + 1e-9) {
        conflitos.push({
          tipo: "soma-minimos-maior-que-maximo-familia",
          severidade: "erro",
          familiaId: familia.id,
          mensagem: `A soma dos m\xEDnimos individuais na fam\xEDlia "${nomeFam}" ultrapassa o m\xE1ximo coletivo configurado.`
        });
      }
    }
    const alvoMinOuMeta = faixaFam.minimo ?? faixaFam.meta;
    if (alvoMinOuMeta != null && alvoMinOuMeta > 0) {
      const alvoSemanal = paraEquivalenteSemanal(alvoMinOuMeta, faixaFam.unidade);
      let inviavelPorPausa = false;
      if (intervalo && pausas.length > 0 && disponiveis.length > 0) {
        const naoPausadas = disponiveis.filter((f) => !intervaloTodoPausado(pausas, { tipo: "serie", serieIds: /* @__PURE__ */ new Set([f.id]) }, intervalo));
        if (naoPausadas.length === 0) {
          inviavelPorPausa = true;
        } else if (naoPausadas.length < disponiveis.length) {
          const todasTemMax = naoPausadas.every((f) => {
            const ff = faixaIndividualEfetiva(f, temporadas);
            return ff.unidade != null && ff.maximo != null;
          });
          if (todasTemMax) {
            const somaMaxRestante = naoPausadas.reduce((acc, f) => {
              const ff = faixaIndividualEfetiva(f, temporadas);
              return acc + paraEquivalenteSemanal(ff.maximo, ff.unidade);
            }, 0);
            if (somaMaxRestante + 1e-9 < alvoSemanal) inviavelPorPausa = true;
          }
        }
      }
      if (!inviavelPorPausa && pausadasPorSituacao.length > 0) {
        if (disponiveis.length === 0) {
          inviavelPorPausa = true;
        } else {
          const todasTemMax = disponiveis.every((f) => {
            const ff = faixaIndividualEfetiva(f, temporadas);
            return ff.unidade != null && ff.maximo != null;
          });
          if (todasTemMax) {
            const somaMaxRestante = disponiveis.reduce((acc, f) => {
              const ff = faixaIndividualEfetiva(f, temporadas);
              return acc + paraEquivalenteSemanal(ff.maximo, ff.unidade);
            }, 0);
            if (somaMaxRestante + 1e-9 < alvoSemanal) inviavelPorPausa = true;
          }
        }
      }
      if (inviavelPorPausa) {
        conflitos.push({
          tipo: "pausa-inviabiliza-meta-familia",
          severidade: "aviso",
          familiaId: familia.id,
          mensagem: `As pausas atuais inviabilizam atingir a frequ\xEAncia coletiva da fam\xEDlia "${nomeFam}".`
        });
      }
    }
  }
  if (capacidadeSemanal > 0) {
    const capacidade = capacidadeMinimaComprometida(series, familias, temporadas, hoje);
    if (capacidade.totalMinimoSemanal > capacidadeSemanal + 1e-9) {
      conflitos.push({
        tipo: "total-minimos-maior-que-capacidade",
        severidade: "erro",
        mensagem: `O total de m\xEDnimos comprometidos (${capacidade.totalMinimoSemanal.toFixed(1).replace(/\.0$/, "")}/sem) ultrapassa a capacidade semanal (${capacidadeSemanal}/sem).`
      });
    }
  }
  return conflitos;
}

// ../src/features/editorial/lib/estoque.ts
function temPrevisaoAtiva(plataformas) {
  return (plataformas ?? []).some((item) => {
    if (!publicacaoAtiva(item)) return false;
    const status = normalizePublicacaoStatus(item.status);
    return Boolean(item.publishDate) || status === "programada" || status === "publicada";
  });
}
function temCicloPendente(plataformas) {
  return (plataformas ?? []).some(
    (item) => cicloDaPublicacao(item) >= 2 && publicacaoAtiva(item) && item.status !== "publicada"
  );
}
var FORMATOS_SEM_GRAVACAO = /* @__PURE__ */ new Set([
  "carrossel",
  "post estatico",
  "imagem",
  "texto",
  "newsletter",
  "artigo",
  "thread",
  "foto"
]);
function formatoDispensaGravacao(content) {
  if (content.writingMode === "carrossel") return true;
  const norm = normalizarFormato(content.formatoVisual);
  if (!norm) return false;
  if (FORMATOS_SEM_GRAVACAO.has(norm)) return true;
  return norm.includes("carrossel") || norm.includes("post estatico") || norm.includes("imagem");
}
function estaProntoParaPublicar(content) {
  if (content.deletedAt || content.archivedAt) return false;
  if (content.versaoVigente === false) return false;
  const status = normalizeContentStatus(content.status);
  if (status === CONTENT_STATUS.POSTADO || content.postedAt) return false;
  if (status === CONTENT_STATUS.IDEIA || status === CONTENT_STATUS.ROTEIRO || status === CONTENT_STATUS.REVISADO) {
    return false;
  }
  const finalizado = Boolean(content.edicaoConcluidaEm) || content.edicaoDispensada === true;
  if (!finalizado) return false;
  if (formatoDispensaGravacao(content)) {
    return status === CONTENT_STATUS.PRODUCAO || status === CONTENT_STATUS.EDICAO;
  }
  return Boolean(content.recordedAt);
}
function bucketsVazios() {
  return {
    totalAtivos: 0,
    ideias: 0,
    roteiros: 0,
    aguardandoProducao: 0,
    gravados: 0,
    emEdicao: 0,
    finalizados: 0,
    prontosLivres: 0,
    comprometidos: 0,
    reservadosPostIt: 0,
    publicados: 0,
    reaproveitaveis: 0
  };
}
function arredondarCobertura(valor) {
  return Math.round(valor * 100) / 100;
}
function calcularCobertura(numerador, metaSemanal) {
  if (metaSemanal == null || !Number.isFinite(metaSemanal) || metaSemanal <= 0) return null;
  return arredondarCobertura(numerador / metaSemanal);
}
function metaSemanalDaSerie(serie) {
  const freq = lerFrequencia({
    frequenciaRecomendada: serie.frequenciaRecomendada,
    vezes: serie.frequenciaVezes,
    unidade: serie.frequenciaUnidade,
    aPartirDe: serie.frequenciaAPartirDe
  });
  if (freq.unidade === "sob-demanda") return null;
  const vezes = freq.vezes ?? 1;
  if (vezes <= 0) return null;
  switch (freq.unidade) {
    case "semana":
      return vezes;
    case "quinzena":
      return vezes / 2;
    case "mes":
      return vezes / 4;
    case "bimestre":
      return vezes / 8;
    case "trimestre":
      return vezes / 13;
    case "semestre":
      return vezes / 26;
    default:
      return null;
  }
}
function temCompromissoConfirmado(content, refSettings) {
  const ref = referenciaPublicacao(content, refSettings);
  if (ref.data != null) return true;
  if (content.publishDate) return true;
  return temPrevisaoAtiva(content.plataformas ?? void 0);
}
function resolverEnergiaConteudo(content, series) {
  if (content.energiaNecessaria) return content.energiaNecessaria;
  if (!content.seriesId) return null;
  const porId = new Map(series.map((s) => [s.id, s]));
  const caminho = caminhoDaSerie(content.seriesId, series).reverse();
  for (const no of caminho) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === "familia") continue;
    if (s.energiaPadrao) return s.energiaPadrao;
  }
  return null;
}
function resolverFormatoConteudo(content, series) {
  if (content.formatoVisual?.trim()) return content.formatoVisual.trim();
  if (content.writingMode === "carrossel") return "Carrossel";
  if (!content.seriesId) return null;
  const porId = new Map(series.map((s) => [s.id, s]));
  const caminho = caminhoDaSerie(content.seriesId, series).reverse();
  for (const no of caminho) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === "familia") continue;
    const primeiro = (s.formatoVisualPadrao ?? []).map((v) => v.trim()).find(Boolean);
    if (primeiro) return primeiro;
  }
  return null;
}
function classificarConteudo(content, postItContentIds, refSettings) {
  const status = normalizeContentStatus(content.status);
  const publicado = status === CONTENT_STATUS.POSTADO || Boolean(content.postedAt);
  if (publicado) {
    return {
      ideia: false,
      roteiro: false,
      aguardandoProducao: false,
      gravado: false,
      emEdicao: false,
      finalizado: false,
      prontoLivre: false,
      comprometido: false,
      reservadoPostIt: false,
      publicado: true,
      reaproveitavel: !temCicloPendente(content.plataformas ?? void 0),
      etapa: CONTENT_STATUS.POSTADO
    };
  }
  const comprometido = temCompromissoConfirmado(content, refSettings);
  const reservadoPostIt = !comprometido && postItContentIds.has(content.id);
  const finalizado = estaProntoParaPublicar(content);
  const prontoLivre = finalizado && !comprometido;
  const ideia = status === CONTENT_STATUS.IDEIA;
  const roteiro = status === CONTENT_STATUS.ROTEIRO || status === CONTENT_STATUS.REVISADO;
  const gravado = !finalizado && status === CONTENT_STATUS.PRODUCAO && Boolean(content.recordedAt);
  const aguardandoProducao = !finalizado && status === CONTENT_STATUS.PRODUCAO && !content.recordedAt;
  const emEdicao = !finalizado && status === CONTENT_STATUS.EDICAO;
  return {
    ideia,
    roteiro,
    aguardandoProducao,
    gravado,
    emEdicao,
    finalizado,
    prontoLivre,
    comprometido,
    reservadoPostIt,
    publicado: false,
    reaproveitavel: false,
    etapa: status
  };
}
function somarClassificacao(buckets, c) {
  buckets.totalAtivos += 1;
  if (c.ideia) buckets.ideias += 1;
  if (c.roteiro) buckets.roteiros += 1;
  if (c.aguardandoProducao) buckets.aguardandoProducao += 1;
  if (c.gravado) buckets.gravados += 1;
  if (c.emEdicao) buckets.emEdicao += 1;
  if (c.finalizado) buckets.finalizados += 1;
  if (c.prontoLivre) buckets.prontosLivres += 1;
  if (c.comprometido) buckets.comprometidos += 1;
  if (c.reservadoPostIt) buckets.reservadosPostIt += 1;
  if (c.publicado) buckets.publicados += 1;
  if (c.reaproveitavel) buckets.reaproveitaveis += 1;
}
function acumularGrupo(mapa, id, rotulo, classificacao, metaSemanal = null) {
  let grupo = mapa[id];
  if (!grupo) {
    grupo = {
      id,
      rotulo,
      buckets: bucketsVazios(),
      metaSemanal,
      coberturaRealSemanas: null,
      coberturaPotencialSemanas: null
    };
    mapa[id] = grupo;
  }
  somarClassificacao(grupo.buckets, classificacao);
}
function finalizarCoberturas(mapa) {
  for (const grupo of Object.values(mapa)) {
    grupo.coberturaRealSemanas = calcularCobertura(grupo.buckets.prontosLivres, grupo.metaSemanal);
    grupo.coberturaPotencialSemanas = calcularCobertura(
      grupo.buckets.prontosLivres + grupo.buckets.roteiros,
      grupo.metaSemanal
    );
  }
}
function analisarEstoque(input) {
  const series = input.series ?? [];
  const pilares = input.pilares ?? [];
  const postIts = input.postIts ?? [];
  const settings = input.settings ?? {};
  const redeReferenciaId = settings.preferencias?.redeReferenciaId ?? settings.redeReferenciaId ?? null;
  const metaSemanalGlobal = settings.preferencias?.limiteSemanal ?? settings.limiteSemanal ?? null;
  const refSettings = { redeReferenciaId };
  const pilarPorId = new Map(pilares.map((p) => [p.id, p]));
  const seriePorId2 = new Map(series.map((s) => [s.id, s]));
  const postItContentIds = new Set(
    postIts.map((p) => p.contentId).filter((id) => Boolean(id))
  );
  const resumo = bucketsVazios();
  const porPilar = {};
  const porFamilia = {};
  const porSerie = {};
  const porQuadro = {};
  const porFuncao = {};
  const porFormato = {};
  const porEnergia = {};
  const porPlataforma = {};
  const porEtapa = {};
  for (const content of input.contents) {
    if (content.deletedAt || content.archivedAt) continue;
    if (content.versaoVigente === false) continue;
    const c = classificarConteudo(content, postItContentIds, refSettings);
    somarClassificacao(resumo, c);
    const pilarId = pilarDoConteudo(content, series);
    const pilarKey = pilarId ?? "__sem_pilar__";
    const pilarRotulo = pilarId ? pilarPorId.get(pilarId)?.nome ?? pilarId : "Sem pilar";
    acumularGrupo(porPilar, pilarKey, pilarRotulo, c);
    if (content.seriesId && seriePorId2.has(content.seriesId)) {
      const caminho = caminhoDaSerie(content.seriesId, series);
      let familiaNo = null;
      let serieNo = null;
      let quadroNo = null;
      for (const no of caminho) {
        const s = seriePorId2.get(no.id);
        if (!s) continue;
        const tipo = tipoNaArvore(s.id, series);
        if (tipo === "familia") familiaNo = s;
        else if (tipo === "serie") serieNo = s;
        else if (tipo === "quadro") quadroNo = s;
      }
      if (familiaNo) {
        acumularGrupo(porFamilia, familiaNo.id, familiaNo.name ?? familiaNo.id, c);
      }
      if (serieNo) {
        acumularGrupo(
          porSerie,
          serieNo.id,
          serieNo.name ?? serieNo.id,
          c,
          metaSemanalDaSerie(serieNo)
        );
      }
      if (quadroNo) {
        acumularGrupo(porQuadro, quadroNo.id, quadroNo.name ?? quadroNo.id, c);
      }
    } else {
      acumularGrupo(porSerie, "__sem_serie__", "Fora das s\xE9ries", c);
    }
    const funcao = objetivoDoConteudo(content, series);
    const funcaoKey = funcao ?? "__sem_funcao__";
    const funcaoRotulo = funcao ? FUNCAO_LABELS[funcao] : "Sem fun\xE7\xE3o";
    acumularGrupo(porFuncao, funcaoKey, funcaoRotulo, c);
    const formato = resolverFormatoConteudo(content, series);
    const formatoKey = formato ? normalizarFormato(formato) : "__sem_formato__";
    const formatoRotulo = formato ?? "Sem formato";
    acumularGrupo(porFormato, formatoKey, formatoRotulo, c);
    const energia = resolverEnergiaConteudo(content, series);
    const energiaKey = energia ?? "__sem_energia__";
    const energiaRotulo = energia ?? "Sem estimativa";
    acumularGrupo(porEnergia, energiaKey, energiaRotulo, c);
    const platsAtivas = new Set(
      (content.plataformas ?? []).filter(publicacaoAtiva).map((p) => p.platformId).filter(Boolean)
    );
    if (platsAtivas.size === 0) {
      acumularGrupo(porPlataforma, "__sem_plataforma__", "Sem plataforma", c);
    } else {
      for (const platId of platsAtivas) {
        acumularGrupo(porPlataforma, platId, platId, c);
      }
    }
    acumularGrupo(porEtapa, c.etapa, c.etapa, c);
  }
  finalizarCoberturas(porPilar);
  finalizarCoberturas(porFamilia);
  finalizarCoberturas(porSerie);
  finalizarCoberturas(porQuadro);
  finalizarCoberturas(porFuncao);
  finalizarCoberturas(porFormato);
  finalizarCoberturas(porEnergia);
  finalizarCoberturas(porPlataforma);
  finalizarCoberturas(porEtapa);
  return {
    resumo,
    metaSemanal: metaSemanalGlobal,
    coberturaRealSemanas: calcularCobertura(resumo.prontosLivres, metaSemanalGlobal),
    coberturaPotencialSemanas: calcularCobertura(
      resumo.prontosLivres + resumo.roteiros,
      metaSemanalGlobal
    ),
    porPilar,
    porFamilia,
    porSerie,
    porQuadro,
    porFuncao,
    porFormato,
    porEnergia,
    porPlataforma,
    porEtapa
  };
}

// src/lib.ts
var CONTENT_STATUSES = ["Ideia", "Roteiro", "Revisado", "Produ\xE7\xE3o", "Edi\xE7\xE3o", "Publicado"];
var LEGACY_STATUS = {
  "Pronto para Gravar": "Produ\xE7\xE3o",
  Gravado: "Edi\xE7\xE3o",
  "A Editar": "Edi\xE7\xE3o",
  Editado: "Edi\xE7\xE3o",
  Programado: "Edi\xE7\xE3o",
  Postado: "Publicado"
};
function normalizeStatus(status) {
  if (!status) return "Roteiro";
  return LEGACY_STATUS[status] ?? status;
}
function statusRank(status) {
  return CONTENT_STATUSES.indexOf(normalizeStatus(status));
}
function newId() {
  return randomUUID();
}
function nowIso() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function json(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}
function fail(message2) {
  return { content: [{ type: "text", text: message2 }], isError: true };
}
function tool(handler) {
  return async (args) => {
    try {
      const session = await getSession();
      try {
        return await handler(args, session);
      } finally {
        const aviso = avisarGravacoes(session.client, session.userId);
        const edgeRuntime = globalThis.EdgeRuntime;
        if (edgeRuntime?.waitUntil) edgeRuntime.waitUntil(aviso);
        else void aviso;
      }
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  };
}
function check(label, result) {
  if (result.error) throw new Error(`${label}: ${result.error.message ?? "erro desconhecido no banco"}`);
  return result.data;
}
function columnAbsence(error) {
  const message2 = error?.message ?? "";
  const schema = message2.match(/'([a-z_]+)' column of '([a-z_]+)'/);
  if (schema) return { column: schema[1], table: schema[2] };
  const qualified = message2.match(/column "?([a-z_]+)\.([a-z_]+)"? does not exist/i);
  if (qualified) return { column: qualified[2], table: qualified[1] };
  const quoted = message2.match(/'([a-z_]+)' column/);
  if (quoted) return { column: quoted[1], table: null };
  const bare = message2.match(/column "?([a-z_]+)"? does not exist/i);
  if (bare) return { column: bare[1], table: null };
  return null;
}
function stripListToken(list, column) {
  return list.split(",").map((part) => part.trim()).filter((part) => part && part !== column).join(", ");
}
function stripSelectColumn(select, column, table) {
  if (table) {
    const match2 = select.match(new RegExp(`\\b${table}(?:![a-z]+)?\\(([^()]*)\\)`));
    if (match2 && match2.index !== void 0) {
      const inner = stripListToken(match2[1], column);
      const full = match2[0];
      const replaced = full.replace(match2[1], inner);
      return select.slice(0, match2.index) + replaced + select.slice(match2.index + full.length);
    }
  }
  const parts = [];
  let current = "";
  let depth = 0;
  for (const char of select) {
    if (char === "(") depth += 1;
    if (char === ")") depth = Math.max(0, depth - 1);
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter((part) => part && part !== column).join(", ");
}
async function writeCompat(label, payload, run) {
  let row = { ...payload };
  const dropped = [];
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const { error } = await run(row);
    if (!error) return dropped;
    const missing = columnAbsence(error);
    if (missing && missing.column in row && !dropped.includes(missing.column)) {
      const { [missing.column]: _dropped, ...rest } = row;
      row = rest;
      dropped.push(missing.column);
      continue;
    }
    throw new Error(`${label}: ${error.message}`);
  }
  throw new Error(`${label}: muitas colunas ausentes no banco`);
}
async function readCompat(label, columns, run) {
  let current = columns;
  const omitidas = [];
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const result = await run(current);
    if (!result.error) return { data: result.data, count: result.count ?? null, omitidas };
    const missing = columnAbsence(result.error);
    if (!missing || omitidas.includes(`${missing.table ?? ""}.${missing.column}`)) {
      throw new Error(`${label}: ${result.error.message ?? "erro desconhecido no banco"}`);
    }
    const next = stripSelectColumn(current, missing.column, missing.table);
    if (next === current) throw new Error(`${label}: ${result.error.message ?? "erro desconhecido no banco"}`);
    omitidas.push(`${missing.table ?? ""}.${missing.column}`);
    current = next;
  }
  throw new Error(`${label}: muitas colunas ausentes no banco`);
}
var ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#039;": "'", "&#39;": "'", "&nbsp;": " " };
function htmlToText(html) {
  const value = html?.trim();
  if (!value) return "";
  return value.replace(/<li[^>]*>/gi, "\u2022 ").replace(/<\/li>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|h[1-6]|blockquote)>/gi, "\n\n").replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt|quot|nbsp|#0?39);/g, (entity) => ENTITIES[entity] ?? entity).replace(/\n{3,}/g, "\n\n").trim();
}
function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}
function textToHtml(value) {
  const normalized = value.trim();
  if (!normalized) return "";
  if (/<([a-z][\w-]*)(?:\s[^>]*)?>/i.test(normalized)) return normalized;
  return normalized.split(/\n{2,}/).map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`).join("");
}
var lookupsCache = null;
var LOOKUPS_TTL_MS = 6e4;
function invalidateLookups() {
  lookupsCache = null;
}
async function loadLookups(session) {
  if (lookupsCache && Date.now() - lookupsCache.at < LOOKUPS_TTL_MS) return lookupsCache.value;
  const { client, userId } = session;
  const [platforms, pilares, series] = await Promise.all([
    client.from("platforms").select("*").or(`user_id.is.null,user_id.eq.${userId}`).order("nome"),
    client.from("pilares").select("*, pilar_plataformas(*)").eq("user_id", userId).is("deleted_at", null).order("nome"),
    client.from("series").select("*, serie_pilares(pilar_id), serie_plataformas(*)").eq("user_id", userId).is("deleted_at", null).order("name")
  ]);
  const value = {
    platforms: check("plataformas", platforms) ?? [],
    pilares: check("pilares", pilares) ?? [],
    series: check("s\xE9ries", series) ?? [],
    platformName: (id) => value.platforms.find((p) => p.id === id)?.nome ?? id,
    pilarName: (id) => id ? value.pilares.find((p) => p.id === id)?.nome ?? id : null,
    serieName: (id) => id ? value.series.find((s) => s.id === id)?.name ?? id : null
  };
  lookupsCache = { at: Date.now(), value };
  return value;
}
function fold(value) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}
function resolveRef(rows, ref, nameKey, label) {
  const byId = rows.find((row) => row.id === ref);
  if (byId) return byId.id;
  const byName = rows.filter((row) => fold(String(row[nameKey] ?? "")) === fold(ref));
  if (byName.length === 1) return byName[0].id;
  const options = rows.map((row) => row[nameKey]).join(", ") || "nenhum cadastrado";
  throw new Error(`${label} "${ref}" n\xE3o encontrado. Op\xE7\xF5es: ${options}`);
}
var PILAR_DE_ITEM_DA_BIBLIOTECA = "indicacao/resenha";
function pilarIdDeItemDaBiblioteca(pilares) {
  const bate = (row) => fold(String(row.nome ?? "")).replace(/\s+/g, "") === PILAR_DE_ITEM_DA_BIBLIOTECA;
  const escolhido = pilares.find((row) => row.ativo !== false && bate(row)) ?? pilares.find(bate);
  const id = escolhido?.id;
  return typeof id === "string" && id ? id : null;
}
function resolvePilar(lookups, ref) {
  if (ref === void 0 || ref === null) return ref;
  return ref === "" ? null : resolveRef(lookups.pilares, ref, "nome", "Pilar");
}
function resolveSerie(lookups, ref) {
  if (ref === void 0 || ref === null) return ref;
  return ref === "" ? null : resolveRef(lookups.series, ref, "name", "S\xE9rie");
}
function resolvePlatform(lookups, ref) {
  return resolveRef(lookups.platforms.filter((p) => p.ativo !== false), ref, "nome", "Plataforma");
}
function isFuncao2(value) {
  return isFuncaoEditorial(value);
}
function todaySaoPaulo(now = /* @__PURE__ */ new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
}
function funcaoHerdavel2(serie) {
  const padrao = serie?.funcao_padrao;
  return isFuncao2(padrao) ? padrao : null;
}
function funcaoHerdavelNaCadeia(serieId, series) {
  if (!serieId) return null;
  const porId = new Map(series.map((item) => [String(item.id), item]));
  let cursor = serieId;
  const vistos = /* @__PURE__ */ new Set();
  while (cursor && !vistos.has(cursor)) {
    vistos.add(cursor);
    const serie = porId.get(cursor);
    if (!serie) return null;
    if (serie.tipo_agrupamento !== "familia") {
      if (serie.funcao_padrao === "varia") return null;
      const herdavel = funcaoHerdavel2(serie);
      if (herdavel) return herdavel;
    }
    cursor = typeof serie.parent_id === "string" && serie.parent_id ? serie.parent_id : null;
  }
  return null;
}
function pilarDiretoDaSerie(serie) {
  if (!serie) return null;
  if (typeof serie.pilar_principal_id === "string" && serie.pilar_principal_id) {
    return serie.pilar_principal_id;
  }
  const primeiro = Array.isArray(serie.serie_pilares) ? serie.serie_pilares[0]?.pilar_id : null;
  return typeof primeiro === "string" && primeiro ? primeiro : null;
}
function pilarHerdadoNaCadeia(serieId, series) {
  if (!serieId) return null;
  const porId = new Map(series.map((item) => [String(item.id), item]));
  let cursor = serieId;
  const vistos = /* @__PURE__ */ new Set();
  while (cursor && !vistos.has(cursor)) {
    vistos.add(cursor);
    const serie = porId.get(cursor);
    if (!serie) return null;
    if (serie.tipo_agrupamento !== "familia") {
      if (serie.sem_pilar === true) return null;
      const pilar = pilarDiretoDaSerie(serie);
      if (pilar) return pilar;
    }
    cursor = typeof serie.parent_id === "string" && serie.parent_id ? serie.parent_id : null;
  }
  return null;
}
function pilarEfetivo(row, lookups) {
  const congelada = Boolean(row.classificacao_congelada_em);
  const stored = typeof row.pilar_id === "string" && row.pilar_id ? row.pilar_id : null;
  const origem = typeof row.pilar_origem === "string" && row.pilar_origem ? row.pilar_origem : stored ? "escolhida" : "herdada";
  if (origem === "nenhuma") return { pilar_id: null, pilar: null, pilar_origem: "nenhuma" };
  if (origem === "escolhida") return { pilar_id: stored, pilar: lookups.pilarName(stored), pilar_origem: "escolhida" };
  if (congelada) {
    return { pilar_id: stored, pilar: lookups.pilarName(stored), pilar_origem: origem };
  }
  const herdado = pilarHerdadoNaCadeia(
    typeof row.series_id === "string" ? row.series_id : null,
    lookups.series
  );
  const resolvido = herdado ?? stored;
  return { pilar_id: resolvido, pilar: lookups.pilarName(resolvido), pilar_origem: resolvido ? origem : "indefinida" };
}
function funcaoEfetiva(row, lookups) {
  const congelada = Boolean(row.classificacao_congelada_em);
  const stored = isFuncao2(row.funcao) ? row.funcao : null;
  const origem = row.funcao_origem ?? (stored ? "escolhida" : "indefinida");
  let funcao = stored;
  if (!congelada && origem === "herdada") {
    funcao = funcaoHerdavelNaCadeia(
      typeof row.series_id === "string" ? row.series_id : null,
      lookups.series
    );
  } else if (origem === "nenhuma" || origem === "indefinida") {
    funcao = null;
  }
  return {
    funcao,
    funcao_rotulo: funcao ? FUNCAO_LABELS[funcao] : null,
    etapa_funil: funcao ? FUNIL_DA_FUNCAO[funcao] ?? "fora" : null,
    funcao_origem: origem,
    classificacao_congelada: congelada
  };
}
var CONTENT_LIST_COLUMNS = [
  "id",
  "title",
  "status",
  "series_id",
  "pilar_id",
  "pilar_origem",
  "formato_visual",
  "energia_necessaria",
  "funcao",
  "funcao_origem",
  "classificacao_congelada_em",
  "conta_na_grade",
  "conta_na_grade_origem",
  "legenda_base",
  "link",
  "publish_date",
  "publish_time",
  "recording_date",
  "recording_time",
  "recorded_at",
  "posted_at",
  "tags",
  "edicao_concluida_em",
  "edicao_dispensada",
  "origem_conteudo_id",
  "tipo_derivacao",
  "depende_da_origem",
  "versao_vigente",
  "status_entered_at",
  "biblioteca_item_id",
  "livro_ids",
  "archived_at",
  "deleted_at",
  "created_at",
  "updated_at",
  "content_plataformas(id, platform_id, publish_date, publish_time, publication_kind, formato_publicacao, status, post_url, post_codigo, legenda_propria, conta_na_grade)"
].join(", ");
function displayStatus(row, hoje = todaySaoPaulo()) {
  const status = normalizeStatus(row.status);
  if (status === "Publicado" || row.posted_at) return "Publicado";
  if (row.publish_date && row.publish_date > hoje) return "Programado";
  return status;
}
function contentSummary(row, lookups) {
  const pilarRes = pilarEfetivo(row, lookups);
  const pronto = estaProntoParaPublicar({
    status: normalizeStatus(row.status),
    formatoVisual: row.formato_visual ?? null,
    writingMode: row.writing_mode ?? null,
    recordedAt: row.recorded_at ?? null,
    postedAt: row.posted_at ?? null,
    edicaoConcluidaEm: row.edicao_concluida_em ?? null,
    edicaoDispensada: row.edicao_dispensada === true
  });
  return {
    id: row.id,
    titulo: row.title,
    status: normalizeStatus(row.status),
    status_exibido: displayStatus(row),
    pilar: pilarRes.pilar,
    pilar_origem: pilarRes.pilar_origem,
    serie: lookups.serieName(row.series_id),
    formato: row.formato_visual ?? null,
    energia: row.energia_necessaria ?? null,
    ...funcaoEfetiva(row, lookups),
    conta_na_grade: row.conta_na_grade !== false,
    conta_na_grade_origem: row.conta_na_grade_origem ?? "regra",
    legenda_base: row.legenda_base ?? null,
    data_publicacao: row.publish_date ?? null,
    hora_publicacao: horaCurta(row.publish_time),
    janela: janelaDaHora(row.publish_time),
    data_gravacao: row.recording_date ?? null,
    hora_gravacao: horaCurta(row.recording_time),
    gravado_em: row.recorded_at ?? null,
    edicao_concluida_em: row.edicao_concluida_em ?? null,
    pronto_para_publicar: pronto,
    postado_em: row.posted_at ?? null,
    origem_conteudo_id: row.origem_conteudo_id ?? null,
    tipo_derivacao: row.tipo_derivacao ?? null,
    depende_da_origem: row.depende_da_origem === true,
    versao_vigente: row.versao_vigente !== false,
    tags: row.tags ?? [],
    biblioteca_item_id: row.biblioteca_item_id ?? null,
    livro_ids: livrosDoConteudo(row),
    ...Array.isArray(row.temas) ? {
      temas: row.temas.map((tema) => tema.nome),
      tema_ids: row.temas.map((tema) => tema.id)
    } : {},
    arquivado: Boolean(row.archived_at),
    na_lixeira: Boolean(row.deleted_at),
    plataformas: (row.content_plataformas ?? []).map((p) => ({
      plataforma: lookups.platformName(p.platform_id),
      data: p.publish_date ?? null,
      hora: p.publish_time ?? null,
      tipo: p.publication_kind ?? "post",
      status: p.status ?? null,
      conta_na_grade: p.conta_na_grade === false ? false : true,
      link_do_post: p.post_url ?? null
    })),
    atualizado_em: row.updated_at
  };
}

// ../src/features/planejamento/lib/redesPostIt.ts
var REDES_DO_POSTIT = [
  "instagram",
  "instagram-video",
  "instagram-carrossel",
  "tiktok",
  "tiktok-video",
  "tiktok-carrossel",
  "youtube",
  "youtube-shorts",
  "blog",
  "outra"
];
var CONHECIDAS = new Set(REDES_DO_POSTIT);
function normalizarRedesPostIt(value) {
  if (!Array.isArray(value)) return [];
  const vistas = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const rede = item.trim().toLowerCase();
    if (!CONHECIDAS.has(rede) || vistas.has(rede)) continue;
    vistas.add(rede);
    out.push(rede);
  }
  return out;
}

// src/tools/agenda.ts
var dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
var timeSchema = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");
var janelaSchema = z.enum(JANELAS);
var statusPublicacaoSchema = z.enum(PUBLICACAO_STATUS);
function avisoEm(inicio, dias) {
  return addDays2(inicio, -dias);
}
function addDays2(date, days) {
  const value = /* @__PURE__ */ new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
function today() {
  return todaySaoPaulo();
}
function tabelaAusente(error, nome) {
  if (!error) return false;
  const message2 = error.message?.toLowerCase() ?? "";
  const missing = message2.includes("does not exist") || message2.includes("schema cache") || message2.includes("could not find");
  if (missing && message2.includes(nome)) return true;
  throw new Error(`${nome}: ${error.message}`);
}
var REDES_POSTIT_ENUM = REDES_DO_POSTIT;
var objetivoPostitSchema = z.enum(FUNCOES);
function postitView(row, lookups) {
  const serieId = typeof row.serie_id === "string" && row.serie_id ? row.serie_id : null;
  const pilarId = typeof row.pilar_id === "string" && row.pilar_id ? row.pilar_id : null;
  const contaIds = Array.isArray(row.conta_ids) ? row.conta_ids.filter((id) => typeof id === "string" && id.trim().length > 0) : [];
  return {
    id: row.id,
    texto: row.texto ?? "",
    data: row.date ?? null,
    ordem: typeof row.ordem === "number" ? row.ordem : null,
    conteudo_id: row.content_id ?? null,
    serie_id: serieId,
    ...lookups ? { serie: lookups.serieName(serieId) } : {},
    pilar_id: pilarId,
    ...lookups ? { pilar: lookups.pilarName(pilarId) } : {},
    objetivo: row.objetivo ?? null,
    redes: normalizarRedesPostIt(row.redes),
    conta_ids: contaIds,
    ...lookups ? { contas: contaIds.map((id) => lookups.platformName(id)) } : {},
    pauta_definida: typeof row.pauta_definida === "boolean" ? row.pauta_definida : null,
    fixado: row.fixado === true,
    atualizado_em: row.updated_at ?? null
  };
}
function registerAgenda(server) {
  server.registerTool(
    "ver_agenda",
    {
      title: "Ver agenda",
      description: "Mostra, dia a dia, as publica\xE7\xF5es programadas (geral e por plataforma), as grava\xE7\xF5es marcadas com hor\xE1rio, os post-its de planejamento, os compromissos e os eventos com aviso de anteced\xEAncia num intervalo. Padr\xE3o: hoje + 14 dias.",
      inputSchema: {
        de: dateSchema.optional(),
        ate: dateSchema.optional()
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      const { client, userId } = session;
      const de = args.de ?? today();
      const ate = args.ate ?? addDays2(de, 14);
      const lookups = await loadLookups(session);
      const contentColumns = "id, title, status, publish_date, publish_time, recording_date, recording_time, posted_at, pilar_id, pilar_origem, series_id, formato_visual, funcao, funcao_origem, classificacao_congelada_em, conta_na_grade";
      const platformColumns = "id, platform_id, publish_date, publish_time, publication_kind, status, post_url, conta_na_grade, contents!inner(id, title, status, posted_at, deleted_at, archived_at)";
      const [publicacoes, porPlataforma, gravacoes, compromissos, projetos, postits] = await Promise.all([
        readCompat("publica\xE7\xF5es", contentColumns, (columns) => client.from("contents").select(columns).eq("user_id", userId).is("deleted_at", null).is("archived_at", null).gte("publish_date", de).lte("publish_date", ate)),
        readCompat("publica\xE7\xF5es por plataforma", platformColumns, (columns) => client.from("content_plataformas").select(columns).gte("publish_date", de).lte("publish_date", ate).is("contents.deleted_at", null).is("contents.archived_at", null)),
        readCompat("grava\xE7\xF5es", contentColumns, (columns) => client.from("contents").select(columns).eq("user_id", userId).is("deleted_at", null).is("archived_at", null).gte("recording_date", de).lte("recording_date", ate)),
        client.from("agenda_items").select("*").eq("user_id", userId).is("deleted_at", null).gte("date", de).lte("date", ate),
        readCompat("projetos", "id, nome, tipo, status, data_inicio, data_fim, aviso_dias", (columns) => client.from("projetos").select(columns).eq("user_id", userId).is("deleted_at", null).gte("data_inicio", addDays2(de, -120)).lte("data_inicio", addDays2(ate, 120))),
        client.from("planejamento_postits").select("*").eq("user_id", userId).gte("date", de).lte("date", ate)
      ]);
      const dias = {};
      const push = (date, item) => {
        (dias[date] ??= []).push(item);
      };
      for (const row of publicacoes.data ?? []) {
        push(row.publish_date, {
          tipo: "publica\xE7\xE3o",
          hora: horaCurta(row.publish_time),
          janela: janelaDaHora(row.publish_time),
          conteudo_id: row.id,
          titulo: row.title,
          status: displayStatus(row),
          pilar: pilarEfetivo(row, lookups).pilar,
          serie: lookups.serieName(row.series_id),
          formato: row.formato_visual ?? null,
          funcao: funcaoEfetiva(row, lookups).funcao,
          conta_na_grade: row.conta_na_grade === false ? false : true
        });
      }
      for (const row of porPlataforma.data ?? []) {
        const content = row.contents;
        push(row.publish_date, {
          tipo: row.publication_kind === "repost" ? "repost" : "publica\xE7\xE3o na plataforma",
          hora: horaCurta(row.publish_time),
          janela: janelaDaHora(row.publish_time),
          plataforma: lookups.platformName(row.platform_id),
          conteudo_id: content.id,
          titulo: content.title,
          status: normalizeStatus(content.status),
          status_publicacao: row.status ?? null,
          conta_na_grade: row.conta_na_grade === false ? false : true,
          link_do_post: row.post_url ?? null
        });
      }
      for (const row of gravacoes.data ?? []) {
        push(row.recording_date, {
          tipo: "grava\xE7\xE3o",
          hora: horaCurta(row.recording_time),
          conteudo_id: row.id,
          titulo: row.title,
          status: normalizeStatus(row.status),
          formato: row.formato_visual ?? null
        });
      }
      for (const row of check("agenda", compromissos) ?? []) {
        push(row.date, {
          tipo: `compromisso (${row.tipo})`,
          hora: row.time ?? null,
          compromisso_id: row.id,
          titulo: row.title,
          projeto_id: row.projeto_id ?? null,
          date_end: row.date_end ?? null,
          concluido_em: row.completed_at ?? null
        });
      }
      for (const row of projetos.data ?? []) {
        const inicio = row.data_inicio;
        if (!inicio) continue;
        const aviso = typeof row.aviso_dias === "number" ? row.aviso_dias : null;
        const evento = row.tipo === "evento";
        if (inicio >= de && inicio <= ate) {
          push(inicio, {
            tipo: evento ? "evento" : "projeto",
            projeto_id: row.id,
            titulo: row.nome,
            status: row.status,
            aviso_dias: aviso,
            data_fim: row.data_fim ?? null
          });
        }
        const diaDoAviso = evento && aviso != null ? avisoEm(inicio, aviso) : null;
        if (diaDoAviso && diaDoAviso >= de && diaDoAviso <= ate && diaDoAviso !== inicio) {
          push(diaDoAviso, {
            tipo: "aviso de evento",
            projeto_id: row.id,
            titulo: row.nome,
            aviso_dias: aviso,
            data_inicio: inicio
          });
        }
      }
      const postitsAusente = tabelaAusente(postits.error, "planejamento_postits");
      if (!postitsAusente) {
        for (const row of postits.data ?? []) {
          if (!row.date) continue;
          push(row.date, {
            tipo: "post-it",
            ...postitView(row, lookups)
          });
        }
      }
      const ordered = Object.fromEntries(
        Object.keys(dias).sort().map((date) => [
          date,
          dias[date].sort((a, b) => String(a.hora ?? "99").localeCompare(String(b.hora ?? "99")))
        ])
      );
      const ausentes = [
        ...publicacoes.omitidas,
        ...porPlataforma.omitidas,
        ...gravacoes.omitidas,
        ...projetos.omitidas,
        ...postitsAusente ? ["planejamento_postits"] : []
      ];
      return json({ de, ate, ...ausentes.length ? { colunas_ausentes_no_banco: ausentes } : {}, dias: ordered });
    })
  );
  server.registerTool(
    "agendar_publicacao",
    {
      title: "Agendar publica\xE7\xE3o",
      description: "Define a data (e hora) de publica\xE7\xE3o de um conte\xFAdo e, se quiser, por plataforma, com legenda, hashtags e status. Status: agendada, publicada, nao_publicada ou removida. Publicada congela a fun\xE7\xE3o na primeira vez e marca o roteiro como Publicado. janela (manha, tarde, noite) define a hora padr\xE3o quando hora n\xE3o vem. Plataformas j\xE1 ligadas ao conte\xFAdo s\xE3o atualizadas; as novas s\xE3o adicionadas. Envie data=null para desagendar.",
      inputSchema: {
        conteudo_id: z.string().min(1),
        data: dateSchema.nullable(),
        hora: timeSchema.optional(),
        janela: janelaSchema.optional().describe("manha = 09:00, tarde = 14:00, noite = 20:00. A hora expl\xEDcita ganha"),
        legenda_base: z.string().nullable().optional().describe("Legenda compartilhada do roteiro"),
        plataformas: z.array(z.object({
          plataforma: z.string().describe("Nome ou id, ex.: Instagram, TikTok"),
          data: dateSchema.optional().describe("Padr\xE3o: a data geral"),
          hora: timeSchema.optional(),
          janela: janelaSchema.optional(),
          legenda: z.string().optional(),
          hashtags: z.string().optional(),
          tipo: z.enum(["post", "repost", "teste"]).default("post"),
          origem_publicacao: z.enum(["exclusivo", "republicacao", "teste"]).nullable().optional(),
          status: statusPublicacaoSchema.optional(),
          link_do_post: z.string().nullable().optional(),
          conta_na_grade: z.boolean().optional().describe("No repost ou teste, false deixa essa sa\xEDda fora da grade")
        })).optional()
      }
    },
    tool(async (args, session) => {
      const { client, userId } = session;
      const lookups = await loadLookups(session);
      const loaded = await readCompat(
        "conte\xFAdo",
        "*, content_plataformas(*)",
        (columns) => client.from("contents").select(columns).eq("user_id", userId).eq("id", args.conteudo_id).maybeSingle()
      );
      const content = loaded.data;
      if (!content) throw new Error(`Conte\xFAdo n\xE3o encontrado: ${args.conteudo_id}`);
      const now = nowIso();
      const omitidasConteudo = [...loaded.omitidas];
      const horaGeral = args.data ? horaEscolhida(args.hora, args.janela) ?? null : null;
      omitidasConteudo.push(...await writeCompat("agendar", {
        publish_date: args.data,
        publish_time: horaGeral,
        publish_date_enabled: Boolean(args.data),
        ...args.legenda_base !== void 0 ? { legenda_base: args.legenda_base || null } : {},
        updated_at: now
      }, (row) => client.from("contents").update(row).eq("id", content.id).eq("user_id", userId)));
      const existing = content.content_plataformas ?? [];
      const omitidasPlataforma = [];
      if (args.data === null) {
        for (const row of existing) {
          omitidasPlataforma.push(...await writeCompat(
            "desagendar plataforma",
            { publish_date: null, publish_time: null, publish_date_enabled: false, updated_at: now },
            (payload) => client.from("content_plataformas").update(payload).eq("id", row.id)
          ));
        }
      }
      for (const item of args.plataformas ?? []) {
        const platformId = resolvePlatform(lookups, item.plataforma);
        const date = item.data ?? args.data;
        const match2 = existing.find((row) => row.platform_id === platformId && (row.publication_kind ?? "post") === item.tipo);
        const fields = {
          publish_date: date,
          publish_time: date ? horaEscolhida(item.hora ?? args.hora, item.janela ?? args.janela) ?? null : null,
          publish_date_enabled: Boolean(date),
          publication_kind: item.tipo,
          ...item.origem_publicacao !== void 0 ? { origem_publicacao: item.origem_publicacao } : {},
          updated_at: now,
          ...item.legenda !== void 0 ? { legenda: item.legenda, legenda_propria: true } : {},
          ...item.hashtags !== void 0 ? { hashtags: item.hashtags } : {},
          ...item.status !== void 0 ? { status: item.status } : {},
          ...item.conta_na_grade !== void 0 ? { conta_na_grade: item.conta_na_grade } : item.tipo === "teste" ? { conta_na_grade: false } : {},
          ...item.link_do_post !== void 0 ? {
            post_url: item.link_do_post || null,
            post_codigo: parsePostCode(item.link_do_post)
          } : {},
          ...item.status === "publicada" ? { realizada_manual_em: match2?.realizada_manual_em ?? now } : {}
        };
        if (match2) {
          omitidasPlataforma.push(...await writeCompat("atualizar plataforma", fields, (payload) => client.from("content_plataformas").update(payload).eq("id", match2.id)));
        } else {
          omitidasPlataforma.push(...await writeCompat("adicionar plataforma", {
            id: newId(),
            content_id: content.id,
            platform_id: platformId,
            legenda: "",
            hashtags: "",
            status: "prevista",
            ...fields
          }, (payload) => client.from("content_plataformas").insert(payload)));
        }
      }
      const querPublicar = (args.plataformas ?? []).some((item) => item.status === "publicada");
      if (querPublicar && !omitidasPlataforma.includes("status")) {
        const fresh = await readCompat(
          "conte\xFAdo publicado",
          "*, content_plataformas(*)",
          (columns) => client.from("contents").select(columns).eq("id", content.id).single()
        );
        const row = fresh.data;
        const publicadas = (row.content_plataformas ?? []).filter((item) => item.status === "publicada");
        const postUrl = publicadas.find((item) => item.post_url)?.post_url ?? null;
        const serieId = typeof row.series_id === "string" ? row.series_id : null;
        const serie = serieId ? lookups.series.find((item) => item.id === serieId) : null;
        const realizadas = publicadas.map((item) => item.realizada_api_em ?? item.realizada_manual_em ?? now);
        const herancaResolvida = {
          funcao: funcaoHerdavelNaCadeia(serieId, lookups.series),
          pilarId: pilarHerdadoNaCadeia(serieId, lookups.series)
        };
        omitidasConteudo.push(...await writeCompat(
          "congelar publica\xE7\xE3o",
          { ...patchPrimeiraPublicacao(row, serie, now, realizadas.length ? realizadas : [now], postUrl, herancaResolvida), updated_at: now },
          (payload) => client.from("contents").update(payload).eq("id", content.id).eq("user_id", userId)
        ));
      }
      const updatedResult = await readCompat(
        "conte\xFAdo",
        "id, title, status, publish_date, publish_time, posted_at, funcao, funcao_origem, classificacao_congelada_em, legenda_base, link, content_plataformas(platform_id, publish_date, publish_time, publication_kind, hashtags, legenda, status, post_url, post_codigo, conta_na_grade, legenda_propria)",
        (columns) => client.from("contents").select(columns).eq("id", content.id).single()
      );
      const updated = updatedResult.data;
      if (!updated) throw new Error(`Conte\xFAdo n\xE3o encontrado depois de agendar: ${content.id}`);
      const gravadoSem = [
        ...descreverColunasOmitidas([...new Set(omitidasConteudo.filter((coluna) => !coluna.includes(".")))], "contents"),
        ...descreverColunasOmitidas([...new Set(omitidasPlataforma)], "content_plataformas")
      ];
      return json({
        id: updated.id,
        titulo: updated.title,
        status: updated.status,
        data_publicacao: updated.publish_date,
        hora_publicacao: horaCurta(updated.publish_time),
        janela: janelaDaHora(updated.publish_time),
        postado_em: updated.posted_at ?? null,
        funcao: updated.funcao ?? null,
        funcao_origem: updated.funcao_origem ?? null,
        classificacao_congelada: Boolean(updated.classificacao_congelada_em),
        legenda_base: updated.legenda_base ?? null,
        link: updated.link ?? null,
        ...gravadoSem.length ? { gravado_sem: gravadoSem } : {},
        plataformas: (updated.content_plataformas ?? []).map((p) => ({
          plataforma: lookups.platformName(p.platform_id),
          data: p.publish_date,
          hora: horaCurta(p.publish_time),
          janela: janelaDaHora(p.publish_time),
          tipo: p.publication_kind ?? "post",
          status: p.status ?? null,
          conta_na_grade: p.conta_na_grade === false ? false : true,
          legenda: p.legenda,
          legenda_propria: Boolean(p.legenda_propria),
          hashtags: p.hashtags,
          link_do_post: p.post_url ?? null,
          post_codigo: p.post_codigo ?? null
        }))
      });
    })
  );
  server.registerTool(
    "criar_compromisso",
    {
      title: "Criar compromisso",
      description: "Adiciona um compromisso \xE0 agenda (reuni\xE3o, entrega, publica\xE7\xE3o avulsa ou outro).",
      inputSchema: {
        titulo: z.string().min(1),
        data: dateSchema,
        hora: timeSchema.optional(),
        tipo: z.enum(["Reuni\xE3o", "Entrega", "Publica\xE7\xE3o", "Outro"]).default("Outro"),
        projeto_id: z.string().optional()
      }
    },
    tool(async (args, session) => {
      const id = newId();
      const row = check("criar compromisso", await session.client.from("agenda_items").insert({
        id,
        user_id: session.userId,
        title: args.titulo.trim(),
        date: args.data,
        time: args.hora ?? null,
        tipo: args.tipo,
        projeto_id: args.projeto_id ?? null
      }).select().single());
      return json(row);
    })
  );
  server.registerTool(
    "concluir_compromisso",
    {
      title: "Concluir ou reabrir compromisso",
      description: "Marca um compromisso da agenda como conclu\xEDdo (ou reabre passando concluido=false).",
      inputSchema: {
        id: z.string().min(1),
        concluido: z.boolean().default(true)
      }
    },
    tool(async (args, session) => {
      const completedAt = args.concluido ? nowIso() : null;
      const updated = check("concluir compromisso", await session.client.from("agenda_items").update({ completed_at: completedAt }).eq("id", args.id).eq("user_id", session.userId).select("id, title, completed_at").single());
      return json(updated);
    })
  );
  server.registerTool(
    "remover_compromisso",
    {
      title: "Remover compromisso",
      description: "Apaga um compromisso da agenda (n\xE3o afeta conte\xFAdos).",
      inputSchema: { id: z.string().min(1) },
      annotations: { destructiveHint: true }
    },
    tool(async (args, session) => {
      const removed = check("remover compromisso", await session.client.from("agenda_items").delete().eq("id", args.id).eq("user_id", session.userId).select("id, title"));
      if (!removed?.length) throw new Error(`Compromisso n\xE3o encontrado: ${args.id}`);
      return json({ removido: removed[0] });
    })
  );
  server.registerTool(
    "salvar_evento",
    {
      title: "Salvar evento",
      description: "Cria ou atualiza um projeto e o aviso de anteced\xEAncia (0 a 120 dias, ou null para limpar). Na cria\xE7\xE3o o tipo \xE9 evento. Num projeto que j\xE1 existe, o tipo s\xF3 muda se for enviado. Grava a mesma coluna aviso_dias que a tela de projetos.",
      inputSchema: {
        id: z.string().min(1).optional().describe("Vazio cria um evento novo"),
        nome: z.string().min(1).optional(),
        aviso_dias: z.number().int().min(0).max(120).nullable().optional(),
        data_inicio: dateSchema.nullable().optional(),
        data_fim: dateSchema.nullable().optional(),
        tipo: z.enum(TIPOS_PROJETO).optional().describe("evento, publi, producao, outro ou campanha")
      }
    },
    tool(async (args, session) => {
      const { client, userId } = session;
      const id = args.id ?? newId();
      const creating = !args.id;
      if (creating && !args.nome?.trim()) throw new Error("Um evento novo precisa de nome.");
      if (!creating && args.nome === void 0 && args.aviso_dias === void 0 && args.data_inicio === void 0 && args.data_fim === void 0 && args.tipo === void 0) {
        throw new Error("Nenhum campo para atualizar.");
      }
      const now = nowIso();
      const payload = { updated_at: now };
      if (creating) {
        payload.id = id;
        payload.user_id = userId;
        payload.nome = args.nome.trim();
        payload.tipo = args.tipo === "campanha" ? "publi" : args.tipo ?? "evento";
        payload.status = "Planejando";
        payload.currency = "BRL";
      } else if (args.nome !== void 0) {
        payload.nome = args.nome.trim();
      }
      if (!creating && args.tipo !== void 0) payload.tipo = args.tipo === "campanha" ? "publi" : args.tipo;
      if (args.aviso_dias !== void 0) payload.aviso_dias = args.aviso_dias;
      if (args.data_inicio !== void 0) payload.data_inicio = args.data_inicio;
      if (args.data_fim !== void 0) payload.data_fim = args.data_fim;
      const omitidas = await writeCompat("salvar evento", payload, (row2) => creating ? client.from("projetos").insert(row2) : client.from("projetos").update(row2).eq("id", id).eq("user_id", userId));
      const loaded = await readCompat(
        "evento",
        "id, nome, tipo, status, data_inicio, data_fim, aviso_dias",
        (columns) => client.from("projetos").select(columns).eq("user_id", userId).eq("id", id).maybeSingle()
      );
      const row = loaded.data;
      if (!row) throw new Error(`Evento n\xE3o encontrado: ${id}`);
      const gravadoSem = descreverColunasOmitidas(omitidas, "projetos");
      return json({
        id: row.id,
        nome: row.nome,
        tipo: row.tipo,
        status: row.status,
        data_inicio: row.data_inicio ?? null,
        data_fim: row.data_fim ?? null,
        aviso_dias: row.aviso_dias ?? null,
        ...gravadoSem.length ? { gravado_sem: gravadoSem } : {},
        ...loaded.omitidas.length ? { colunas_ausentes_no_banco: loaded.omitidas } : {}
      });
    })
  );
  server.registerTool(
    "remover_evento",
    {
      title: "Remover evento",
      description: "Apaga um projeto. N\xE3o mexe nos roteiros ligados a ele.",
      inputSchema: { id: z.string().min(1) },
      annotations: { destructiveHint: true }
    },
    tool(async (args, session) => {
      const removed = check("remover evento", await session.client.from("projetos").delete().eq("id", args.id).eq("user_id", session.userId).select("id, nome"));
      if (!removed?.length) throw new Error(`Evento n\xE3o encontrado: ${args.id}`);
      return json({ removido: removed[0] });
    })
  );
  server.registerTool(
    "listar_postits",
    {
      title: "Listar post-its",
      description: "Lista os post-its de planejamento, a etapa anterior \xE0 ideia. N\xE3o s\xE3o conte\xFAdos nem eventos. Podem ter uma data e puxar um roteiro sem mudar o status dele.",
      inputSchema: {
        de: dateSchema.optional(),
        ate: dateSchema.optional(),
        sem_data: z.boolean().default(false).describe("true = s\xF3 os que ainda n\xE3o t\xEAm dia"),
        fixado: z.boolean().optional().describe("Filtra por post-its fixados (true) ou n\xE3o fixados (false)"),
        limite: z.number().int().min(1).max(100).default(50)
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      let query = session.client.from("planejamento_postits").select("*").eq("user_id", session.userId).order("created_at", { ascending: false }).limit(args.limite);
      if (args.sem_data) query = query.is("date", null);
      else {
        if (args.de) query = query.gte("date", args.de);
        if (args.ate) query = query.lte("date", args.ate);
      }
      if (args.fixado !== void 0) query = query.eq("fixado", args.fixado);
      const lookups = await loadLookups(session);
      const result = await query;
      if (tabelaAusente(result.error, "planejamento_postits")) {
        return json({ itens: [], colunas_ausentes_no_banco: ["planejamento_postits"] });
      }
      return json({ itens: (result.data ?? []).map((row) => postitView(row, lookups)) });
    })
  );
  server.registerTool(
    "salvar_postit",
    {
      title: "Salvar post-it",
      description: "Cria ou atualiza um post-it de planejamento. Sem id, cria. Campos omitidos numa atualiza\xE7\xE3o s\xE3o preservados; envie null (ou [] em redes/conta_ids) para limpar explicitamente. O roteiro ligado n\xE3o muda de status. redes aceita todas as 10 op\xE7\xF5es do app (instagram, instagram-video, instagram-carrossel, tiktok, tiktok-video, tiktok-carrossel, youtube, youtube-shorts, blog, outra).",
      inputSchema: {
        id: z.string().uuid().optional().describe("Vazio cria um post-it novo"),
        texto: z.string().optional(),
        data: dateSchema.nullable().optional(),
        ordem: z.number().int().min(0).nullable().optional().describe("Posi\xE7\xE3o do post-it no dia"),
        conteudo_id: z.string().nullable().optional().describe("Roteiro puxado pelo post-it, sem mudar o status"),
        serie: z.string().nullable().optional().describe('Nome ou id da s\xE9rie (null ou "" limpa)'),
        pilar: z.string().nullable().optional().describe('Nome ou id do pilar (null ou "" limpa)'),
        objetivo: objetivoPostitSchema.nullable().optional().describe("Fun\xE7\xE3o editorial (null limpa)"),
        redes: z.array(z.enum(REDES_POSTIT_ENUM)).optional().describe("Redes/formatos previstos ([] limpa)"),
        conta_ids: z.array(z.string().min(1)).optional().describe("Contas/plataformas espec\xEDficas (nomes ou ids; [] limpa)"),
        pauta_definida: z.boolean().nullable().optional().describe("true/false ou null para voltar \xE0 infer\xEAncia pelo texto"),
        fixado: z.boolean().optional().describe("true fixa o post-it no planejamento (n\xE3o \xE9 movido automaticamente)")
      }
    },
    tool(async (args, session) => {
      const { client, userId } = session;
      const creating = !args.id;
      const hasAnyField = args.texto !== void 0 || args.data !== void 0 || args.ordem !== void 0 || args.conteudo_id !== void 0 || args.serie !== void 0 || args.pilar !== void 0 || args.objetivo !== void 0 || args.redes !== void 0 || args.conta_ids !== void 0 || args.pauta_definida !== void 0 || args.fixado !== void 0;
      if (creating && !hasAnyField) {
        args = { ...args, texto: "" };
      }
      if (!creating && !hasAnyField) {
        throw new Error("Nenhum campo para atualizar.");
      }
      const lookups = await loadLookups(session);
      if (args.conteudo_id) {
        const content = await client.from("contents").select("id").eq("user_id", userId).eq("id", args.conteudo_id).maybeSingle();
        if (content.error) throw new Error(`roteiro: ${content.error.message}`);
        if (!content.data) throw new Error(`Conte\xFAdo n\xE3o encontrado: ${args.conteudo_id}`);
      }
      const now = nowIso();
      const id = args.id ?? newId();
      const payload = { updated_at: now };
      if (creating) {
        payload.id = id;
        payload.user_id = userId;
        payload.texto = args.texto ?? "";
      } else if (args.texto !== void 0) {
        payload.texto = args.texto;
      }
      if (args.data !== void 0) payload.date = args.data;
      if (args.ordem !== void 0) payload.ordem = args.ordem;
      if (args.conteudo_id !== void 0) payload.content_id = args.conteudo_id;
      if (args.serie !== void 0) payload.serie_id = args.serie === null ? null : resolveSerie(lookups, args.serie) ?? null;
      if (args.pilar !== void 0) payload.pilar_id = args.pilar === null ? null : resolvePilar(lookups, args.pilar) ?? null;
      if (args.objetivo !== void 0) payload.objetivo = args.objetivo;
      if (args.redes !== void 0) payload.redes = normalizarRedesPostIt(args.redes);
      if (args.conta_ids !== void 0) {
        payload.conta_ids = [...new Set(args.conta_ids.map((ref) => resolvePlatform(lookups, ref)))];
      }
      if (args.pauta_definida !== void 0) payload.pauta_definida = args.pauta_definida;
      if (args.fixado !== void 0) payload.fixado = args.fixado;
      let saved = await (creating ? client.from("planejamento_postits").insert(payload).select("*").single() : client.from("planejamento_postits").update(payload).eq("id", id).eq("user_id", userId).select("*").maybeSingle());
      if (args.fixado !== void 0 && saved.error && /fixado/.test(saved.error.message ?? "")) {
        const { fixado: _fixado, ...semFixado } = payload;
        saved = await (creating ? client.from("planejamento_postits").insert(semFixado).select("*").single() : client.from("planejamento_postits").update(semFixado).eq("id", id).eq("user_id", userId).select("*").maybeSingle());
      }
      if (tabelaAusente(saved.error, "planejamento_postits")) {
        throw new Error("O banco ainda n\xE3o tem post-its. Rode supabase/migrations/20261004223000_planejamento_postits.sql.");
      }
      if (args.redes !== void 0 && saved.error && /redes/.test(saved.error.message ?? "")) {
        throw new Error("O banco ainda n\xE3o tem redes no post-it. Rode supabase/migrations/20261016210000_planejamento_postits_redes.sql.");
      }
      if (saved.error) throw new Error(`post-it: ${saved.error.message}`);
      if (!saved.data) throw new Error(`Post-it n\xE3o encontrado: ${id}`);
      return json(postitView(saved.data, lookups));
    })
  );
  server.registerTool(
    "remover_postit",
    {
      title: "Remover post-it",
      description: "Apaga um post-it de planejamento. N\xE3o mexe no roteiro ligado.",
      inputSchema: { id: z.string().uuid() },
      annotations: { destructiveHint: true }
    },
    tool(async (args, session) => {
      const removed = await session.client.from("planejamento_postits").delete().eq("id", args.id).eq("user_id", session.userId).select("id, texto");
      if (tabelaAusente(removed.error, "planejamento_postits")) {
        throw new Error("O banco ainda n\xE3o tem post-its. Rode supabase/migrations/20261004223000_planejamento_postits.sql.");
      }
      const rows = removed.data ?? [];
      if (!rows.length) throw new Error(`Post-it n\xE3o encontrado: ${args.id}`);
      return json({ removido: rows[0] });
    })
  );
}

// src/tools/biblioteca.ts
import { z as z2 } from "zod";
var TIPOS2 = ["livro", "filme", "s\xE9rie", "anime", "manga", "outro"];
var STATUS_POR_TIPO = {
  livro: ["Quero ler", "Lendo", "Lido", "Abandonado"],
  manga: ["Quero ler", "Lendo", "Lido", "Abandonado"],
  filme: ["Quero ver", "Assistido", "Abandonado"],
  "s\xE9rie": ["Quero ver", "Assistindo", "Assistido", "Abandonado"],
  anime: ["Quero ver", "Assistindo", "Assistido", "Abandonado"],
  outro: ["Quero consumir", "Consumindo", "Conclu\xEDdo", "Abandonado"]
};
var TIPOS_ANOTACAO = ["Trecho", "Rea\xE7\xE3o", "An\xE1lise", "Ideia de conte\xFAdo", "Pergunta"];
var dateSchema2 = z2.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
var textoFicha = z2.string().nullable().optional();
var simNaoFicha = z2.enum(["sim", "nao"]).nullable().optional();
var listaFicha = z2.array(z2.string()).nullable().optional();
var fichaSchema = z2.object({
  editora: textoFicha,
  ano_publicacao: textoFicha,
  isbn: textoFicha,
  idioma: textoFicha,
  traducao: textoFicha,
  serie_colecao: textoFicha,
  colecao_status: simNaoFicha,
  colecao_nome: textoFicha,
  genero_autor: textoFicha,
  pais_autor: textoFicha,
  raca_autor: textoFicha,
  duracao: textoFicha.describe("Dura\xE7\xE3o, em filmes. O app tamb\xE9m guarda o n\xFAmero em total_paginas"),
  episodios: textoFicha,
  duracao_por_episodio: textoFicha,
  roteirista: textoFicha,
  distribuidora: textoFicha,
  plataforma: textoFicha,
  data_lancamento: textoFicha,
  pais_origem: textoFicha,
  faz_parte_de_serie: simNaoFicha,
  nome_da_serie: textoFicha,
  tags: listaFicha,
  quem_indicou: textoFicha,
  motivo_escolha: textoFicha,
  capitulos_cobertos: listaFicha
}).partial().optional().describe("Ficha extra do item, nas colunas de biblioteca_items. null limpa o campo.");
function assertStatus(tipo, status) {
  if (!STATUS_POR_TIPO[tipo].includes(status)) {
    throw new Error(`Status "${status}" n\xE3o vale para ${tipo}. Op\xE7\xF5es: ${STATUS_POR_TIPO[tipo].join(", ")}`);
  }
}
function itemSummary(row) {
  return {
    id: row.id,
    tipo: row.tipo,
    titulo: row.titulo,
    autor: row.autor_diretor || null,
    status: row.status,
    avaliacao: row.avaliacao ?? null,
    potencial_conteudo: row.potencial_conteudo ?? null,
    paginas: row.total_paginas ? `${row.paginas_lidas ?? 0}/${row.total_paginas}` : null,
    generos: (row.item_generos ?? []).map((g) => g.biblioteca_generos?.nome).filter(Boolean),
    inicio: row.data_inicio?.slice(0, 10) ?? null,
    fim: row.data_fim?.slice(0, 10) ?? null,
    atualizado_em: row.updated_at
  };
}
async function fetchItem(session, id) {
  const row = check("item da biblioteca", await session.client.from("biblioteca_items").select("*, item_generos(genero_id, biblioteca_generos(nome)), anotacoes(*)").eq("user_id", session.userId).eq("id", id).is("deleted_at", null).maybeSingle());
  if (!row) throw new Error(`Item da biblioteca n\xE3o encontrado: ${id}`);
  return row;
}
async function replaceGeneros(session, itemId, nomes) {
  const { client, userId } = session;
  check("limpar g\xEAneros", await client.from("item_generos").delete().eq("item_id", itemId));
  const unique = [...new Set(nomes.map((nome) => nome.trim()).filter(Boolean))];
  if (unique.length === 0) return;
  const existing = check("g\xEAneros", await client.from("biblioteca_generos").select("id, nome").eq("user_id", userId).in("nome", unique)) ?? [];
  const idByName = new Map(existing.map((g) => [g.nome, g.id]));
  const missing = unique.filter((nome) => !idByName.has(nome));
  if (missing.length > 0) {
    const inserted = check("criar g\xEAneros", await client.from("biblioteca_generos").insert(missing.map((nome) => ({ id: newId(), user_id: userId, nome, tipo: null }))).select("id, nome")) ?? [];
    inserted.forEach((g) => idByName.set(g.nome, g.id));
  }
  check("ligar g\xEAneros", await client.from("item_generos").insert(
    unique.map((nome) => idByName.get(nome)).filter(Boolean).map((generoId) => ({ item_id: itemId, genero_id: generoId }))
  ));
}
function fichaDaLinha(row) {
  return lerFicha({
    editora: row.editora,
    anoPublicacao: row.ano_publicacao,
    isbn: row.isbn,
    idioma: row.idioma,
    traducao: row.traducao,
    serieColecao: row.serie_colecao,
    colecaoStatus: row.colecao_status,
    colecaoNome: row.colecao_nome,
    generoAutor: row.genero_autor,
    paisAutor: row.pais_autor,
    racaAutor: row.raca_autor,
    duracao: row.duracao,
    episodios: row.episodios,
    duracaoPorEpisodio: row.duracao_por_episodio,
    roteirista: row.roteirista,
    distribuidora: row.distribuidora,
    plataforma: row.plataforma,
    dataLancamento: row.data_lancamento,
    paisOrigem: row.pais_origem,
    fazParteDeSerie: row.faz_parte_de_serie,
    nomeDaSerie: row.nome_da_serie,
    tagsPersonalizadas: row.tags_personalizadas,
    quemIndicou: row.quem_indicou,
    motivoEscolha: row.motivo_escolha,
    capitulosCobertos: row.capitulos_cobertos
  });
}
function colunasDaFicha(stored) {
  const lista = (value) => Array.isArray(value) ? value : [];
  const texto3 = (value) => typeof value === "string" ? value : null;
  return {
    editora: texto3(stored.editora),
    ano_publicacao: texto3(stored.anoPublicacao),
    isbn: texto3(stored.isbn),
    idioma: texto3(stored.idioma),
    traducao: texto3(stored.traducao),
    serie_colecao: texto3(stored.serieColecao),
    colecao_status: stored.colecaoStatus === "sim" || stored.colecaoStatus === "nao" ? stored.colecaoStatus : null,
    colecao_nome: texto3(stored.colecaoNome),
    genero_autor: texto3(stored.generoAutor),
    pais_autor: texto3(stored.paisAutor),
    raca_autor: texto3(stored.racaAutor),
    duracao: texto3(stored.duracao),
    episodios: texto3(stored.episodios),
    duracao_por_episodio: texto3(stored.duracaoPorEpisodio),
    roteirista: texto3(stored.roteirista),
    distribuidora: texto3(stored.distribuidora),
    plataforma: texto3(stored.plataforma),
    data_lancamento: texto3(stored.dataLancamento),
    pais_origem: texto3(stored.paisOrigem),
    faz_parte_de_serie: stored.fazParteDeSerie === "sim" || stored.fazParteDeSerie === "nao" ? stored.fazParteDeSerie : null,
    nome_da_serie: texto3(stored.nomeDaSerie),
    tags_personalizadas: lista(stored.tagsPersonalizadas),
    quem_indicou: texto3(stored.quemIndicou),
    motivo_escolha: texto3(stored.motivoEscolha),
    capitulos_cobertos: lista(stored.capitulosCobertos)
  };
}
async function gravarFicha(session, id, atual, patch) {
  const stored = aplicarFicha(fichaDaLinha(atual), patch);
  check("salvar ficha", await session.client.from("biblioteca_items").update({ ...colunasDaFicha(stored), updated_at: nowIso() }).eq("id", id).eq("user_id", session.userId));
  return lerFicha(stored);
}
function registerBiblioteca(server) {
  server.registerTool(
    "buscar_biblioteca",
    {
      title: "Buscar na biblioteca",
      description: "Procura livros, filmes, s\xE9ries, animes e mang\xE1s da biblioteca por t\xEDtulo, autor, tipo, status, g\xEAnero, tag, potencial de conte\xFAdo ou itens sem conte\xFAdos vinculados.",
      inputSchema: {
        busca: z2.string().optional().describe("T\xEDtulo ou autor"),
        tipo: z2.enum(TIPOS2).optional(),
        status: z2.string().optional().describe("Ex.: Lendo, Lido, Quero ler, Assistindo"),
        genero: z2.string().optional(),
        tag: z2.string().optional().describe("Procura em tags_personalizadas"),
        potencial_conteudo: z2.number().int().min(1).max(3).optional().describe("Potencial m\xEDnimo de conte\xFAdo (1 a 3)"),
        sem_conteudos: z2.boolean().optional().describe("true = apenas itens sem nenhum conte\xFAdo vinculado"),
        ordem: z2.enum(["recentes", "titulo", "autor", "potencial"]).default("recentes"),
        limite: z2.number().int().min(1).max(100).default(30),
        pagina: z2.number().int().min(1).default(1)
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      const precisaFiltroEmMemoria = Boolean(args.tag || args.sem_conteudos);
      let query = session.client.from("biblioteca_items").select(
        args.genero ? "*, item_generos!inner(genero_id, biblioteca_generos!inner(nome))" : "*, item_generos(genero_id, biblioteca_generos(nome))",
        { count: "exact" }
      ).eq("user_id", session.userId).is("deleted_at", null);
      if (args.tipo) query = query.eq("tipo", args.tipo);
      if (args.status) query = query.eq("status", args.status);
      if (args.genero) query = query.ilike("item_generos.biblioteca_generos.nome", args.genero);
      if (args.potencial_conteudo !== void 0) query = query.gte("potencial_conteudo", args.potencial_conteudo);
      const busca = args.busca?.replace(/[,()*%\\]/g, " ").trim();
      if (busca) query = query.or(`titulo.ilike.%${busca}%,autor_diretor.ilike.%${busca}%`);
      const order = {
        recentes: ["updated_at", false],
        titulo: ["titulo", true],
        autor: ["autor_diretor", true],
        potencial: ["potencial_conteudo", false]
      };
      const [column, ascending] = order[args.ordem];
      const from = (args.pagina - 1) * args.limite;
      const result = await (precisaFiltroEmMemoria ? query.order(column, { ascending, nullsFirst: false }).limit(2e3) : query.order(column, { ascending, nullsFirst: false }).range(from, from + args.limite - 1));
      let rows = check("buscar biblioteca", result) ?? [];
      let total = result.count ?? rows.length;
      if (args.tag) {
        const alvo = args.tag.trim().toLowerCase();
        rows = rows.filter((row) => {
          const tags = Array.isArray(row.tags_personalizadas) ? row.tags_personalizadas : [];
          return tags.some((t) => typeof t === "string" && t.toLowerCase().includes(alvo));
        });
      }
      if (args.sem_conteudos) {
        const usadosRes = await readCompat(
          "conte\xFAdos vinculados",
          "biblioteca_item_id, livro_ids",
          (columns) => session.client.from("contents").select(columns).eq("user_id", session.userId).is("deleted_at", null).limit(5e3)
        );
        const usados = /* @__PURE__ */ new Set();
        for (const c of usadosRes.data ?? []) {
          if (typeof c.biblioteca_item_id === "string" && c.biblioteca_item_id) usados.add(c.biblioteca_item_id);
          if (Array.isArray(c.livro_ids)) {
            for (const lid of c.livro_ids) {
              if (typeof lid === "string" && lid) usados.add(lid);
            }
          }
        }
        rows = rows.filter((row) => !usados.has(String(row.id)));
      }
      if (precisaFiltroEmMemoria) {
        total = rows.length;
        rows = rows.slice(from, from + args.limite);
      }
      return json({ total, pagina: args.pagina, itens: rows.map((row) => itemSummary(row)) });
    })
  );
  server.registerTool(
    "ver_item_biblioteca",
    {
      title: "Ver item da biblioteca",
      description: "Abre um item da biblioteca com notas gerais, a ficha (editora, indica\xE7\xE3o, tags e o restante do formul\xE1rio), anota\xE7\xF5es e os roteiros que o citam.",
      inputSchema: { id: z2.string().min(1) },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      const row = await fetchItem(session, args.id);
      const colunas = "id, title, status, publish_date";
      const porOrigem = check("conte\xFAdos ligados", await session.client.from("contents").select(colunas).eq("user_id", session.userId).eq("biblioteca_item_id", args.id).is("deleted_at", null)) ?? [];
      const porLista = await session.client.from("contents").select(colunas).eq("user_id", session.userId).contains("livro_ids", [args.id]).is("deleted_at", null);
      if (porLista.error && !columnAbsence(porLista.error)) {
        throw new Error(`conte\xFAdos da lista: ${porLista.error.message}`);
      }
      const lista = porLista.error ? [] : porLista.data ?? [];
      const conteudos = [...new Map([...porOrigem, ...lista].map((item) => [item.id, item])).values()];
      return json({
        ...itemSummary(row),
        notas_gerais: row.notas_gerais ?? null,
        ficha: fichaDaLinha(row),
        anotacoes: (row.anotacoes ?? []).filter((a) => !a.deleted_at).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map((a) => ({
          id: a.id,
          tipo: a.tipo,
          texto: a.texto,
          capitulo: a.capitulo_ref ?? null,
          potencial_conteudo: Boolean(a.content_potential),
          destilada: Boolean(a.destilada),
          criada_em: a.created_at
        })),
        conteudos: conteudos.map((c) => ({ id: c.id, titulo: c.title, status: c.status, data_publicacao: c.publish_date }))
      });
    })
  );
  server.registerTool(
    "adicionar_item_biblioteca",
    {
      title: "Adicionar \xE0 biblioteca",
      description: "Cadastra um livro, filme, s\xE9rie, anime, mang\xE1 ou outro item. Status por tipo: " + Object.entries(STATUS_POR_TIPO).map(([tipo, list]) => `${tipo}: ${list.join("/")}`).join("; "),
      inputSchema: {
        tipo: z2.enum(TIPOS2),
        titulo: z2.string().min(1),
        autor: z2.string().optional().describe("Autor(a) ou diretor(a)"),
        status: z2.string().optional().describe("Padr\xE3o: Quero ler / Quero ver / Quero consumir"),
        total_paginas: z2.number().int().positive().optional(),
        generos: z2.array(z2.string()).optional(),
        notas_gerais: z2.string().optional(),
        potencial_conteudo: z2.number().int().min(1).max(3).optional(),
        ficha: fichaSchema
      }
    },
    tool(async (args, session) => {
      const status = args.status ?? STATUS_POR_TIPO[args.tipo][0];
      assertStatus(args.tipo, status);
      const id = newId();
      check("adicionar item", await session.client.from("biblioteca_items").insert({
        id,
        user_id: session.userId,
        tipo: args.tipo,
        titulo: args.titulo.trim(),
        autor_diretor: args.autor?.trim() ?? "",
        status,
        total_paginas: args.total_paginas ?? null,
        notas_gerais: args.notas_gerais ?? null,
        potencial_conteudo: args.potencial_conteudo ?? null,
        data_inicio: ["Lendo", "Assistindo", "Consumindo"].includes(status) ? nowIso() : null
      }));
      if (args.generos?.length) await replaceGeneros(session, id, args.generos);
      const ficha = args.ficha ? await gravarFicha(session, id, {}, args.ficha) : {};
      return json({ ...itemSummary(await fetchItem(session, id)), ficha });
    })
  );
  server.registerTool(
    "atualizar_item_biblioteca",
    {
      title: "Atualizar item da biblioteca",
      description: "Atualiza progresso, status, avalia\xE7\xE3o, notas, g\xEAneros ou a ficha do item. S\xF3 os campos enviados mudam. Na ficha, null limpa.",
      inputSchema: {
        id: z2.string().min(1),
        titulo: z2.string().min(1).optional(),
        autor: z2.string().optional(),
        status: z2.string().optional(),
        paginas_lidas: z2.number().int().min(0).optional(),
        total_paginas: z2.number().int().positive().optional(),
        percentual_lido: z2.number().int().min(0).max(100).nullable().optional(),
        meta_data_inicio: dateSchema2.nullable().optional(),
        meta_data_fim: dateSchema2.nullable().optional(),
        meta_progresso_inicial: z2.number().int().min(0).nullable().optional(),
        avaliacao: z2.number().int().min(0).max(5).nullable().optional(),
        potencial_conteudo: z2.number().int().min(1).max(3).nullable().optional(),
        notas_gerais: z2.string().nullable().optional(),
        data_inicio: dateSchema2.nullable().optional(),
        data_fim: dateSchema2.nullable().optional(),
        generos: z2.array(z2.string()).optional().describe("Substitui a lista inteira"),
        ficha: fichaSchema
      }
    },
    tool(async (args, session) => {
      const current = await fetchItem(session, args.id);
      const patch = {};
      if (args.titulo !== void 0) patch.titulo = args.titulo.trim();
      if (args.autor !== void 0) patch.autor_diretor = args.autor.trim();
      if (args.status !== void 0) {
        assertStatus(current.tipo, args.status);
        patch.status = args.status;
        const started = ["Lendo", "Assistindo", "Consumindo"].includes(args.status);
        const finished = ["Lido", "Assistido", "Conclu\xEDdo"].includes(args.status);
        if (started && !current.data_inicio && args.data_inicio === void 0) patch.data_inicio = nowIso();
        if (finished && !current.data_fim && args.data_fim === void 0) patch.data_fim = nowIso();
        if (args.status === "Lido") {
          const total = args.total_paginas ?? current.total_paginas;
          if (total && total > 0 && args.paginas_lidas === void 0) patch.paginas_lidas = total;
          if (args.percentual_lido === void 0) patch.percentual_lido = 100;
        }
      }
      if (args.paginas_lidas !== void 0) patch.paginas_lidas = args.paginas_lidas;
      if (args.total_paginas !== void 0) patch.total_paginas = args.total_paginas;
      if (args.percentual_lido !== void 0) patch.percentual_lido = args.percentual_lido;
      if (args.meta_data_inicio !== void 0) patch.meta_data_inicio = args.meta_data_inicio;
      if (args.meta_data_fim !== void 0) patch.meta_data_fim = args.meta_data_fim;
      if (args.meta_progresso_inicial !== void 0) patch.meta_progresso_inicial = args.meta_progresso_inicial;
      if (args.avaliacao !== void 0) patch.avaliacao = args.avaliacao;
      if (args.potencial_conteudo !== void 0) patch.potencial_conteudo = args.potencial_conteudo;
      if (args.notas_gerais !== void 0) patch.notas_gerais = args.notas_gerais;
      if (args.data_inicio !== void 0) patch.data_inicio = args.data_inicio;
      if (args.data_fim !== void 0) patch.data_fim = args.data_fim;
      if (Object.keys(patch).length > 0) {
        check("atualizar item", await session.client.from("biblioteca_items").update({ ...patch, updated_at: nowIso() }).eq("id", args.id).eq("user_id", session.userId));
      }
      if (current.tipo === "livro" && (!current.unidade_progresso || current.unidade_progresso === "paginas") && args.paginas_lidas !== void 0 && args.paginas_lidas !== (current.paginas_lidas ?? 0)) {
        try {
          await session.client.from("biblioteca_progresso_eventos").insert({
            user_id: session.userId,
            item_id: args.id,
            unidade: "paginas",
            valor_atual: args.paginas_lidas,
            delta: args.paginas_lidas - (current.paginas_lidas ?? 0)
          });
        } catch {
        }
      }
      if (args.generos !== void 0) await replaceGeneros(session, args.id, args.generos);
      const ficha = args.ficha ? await gravarFicha(session, args.id, current, args.ficha) : fichaDaLinha(current);
      return json({ ...itemSummary(await fetchItem(session, args.id)), ficha });
    })
  );
  server.registerTool(
    "adicionar_anotacao",
    {
      title: "Adicionar anota\xE7\xE3o",
      description: "Registra um trecho, rea\xE7\xE3o, an\xE1lise, pergunta ou ideia de conte\xFAdo num item da biblioteca.",
      inputSchema: {
        item_id: z2.string().min(1),
        tipo: z2.enum(TIPOS_ANOTACAO),
        texto: z2.string().min(1),
        capitulo: z2.string().optional().describe("Cap\xEDtulo, p\xE1gina ou epis\xF3dio"),
        potencial_conteudo: z2.boolean().default(false)
      }
    },
    tool(async (args, session) => {
      await fetchItem(session, args.item_id);
      const row = check("adicionar anota\xE7\xE3o", await session.client.from("anotacoes").insert({
        id: newId(),
        user_id: session.userId,
        item_id: args.item_id,
        tipo: args.tipo,
        texto: args.texto.trim(),
        capitulo_ref: args.capitulo ?? null,
        content_potential: args.potencial_conteudo || args.tipo === "Ideia de conte\xFAdo",
        destilada: false
      }).select().single());
      return json({ id: row.id, tipo: row.tipo, texto: row.texto, capitulo: row.capitulo_ref });
    })
  );
  server.registerTool(
    "listar_anotacoes",
    {
      title: "Listar anota\xE7\xF5es da biblioteca",
      description: "Busca global de anota\xE7\xF5es da biblioteca com filtros por item, tipo, potencial de conte\xFAdo, destilada e texto, incluindo os conte\xFAdos vinculados em anotacao_conteudos.",
      inputSchema: {
        item_id: z2.string().optional().describe("Filtra por item da biblioteca"),
        tipo: z2.enum(TIPOS_ANOTACAO).optional(),
        potencial_conteudo: z2.boolean().optional().describe("true = marcadas com potencial de conte\xFAdo"),
        destilada: z2.boolean().optional(),
        busca: z2.string().optional().describe("Busca no texto da anota\xE7\xE3o ou cap\xEDtulo"),
        limite: z2.number().int().min(1).max(200).default(50)
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      let query = session.client.from("anotacoes").select("id, item_id, tipo, texto, capitulo_ref, content_potential, destilada, created_at, deleted_at, biblioteca_items(id, titulo, tipo)").eq("user_id", session.userId).is("deleted_at", null).order("created_at", { ascending: false }).limit(args.limite);
      if (args.item_id) query = query.eq("item_id", args.item_id);
      if (args.tipo) query = query.eq("tipo", args.tipo);
      if (args.potencial_conteudo !== void 0) query = query.eq("content_potential", args.potencial_conteudo);
      if (args.destilada !== void 0) query = query.eq("destilada", args.destilada);
      const busca = args.busca?.replace(/[,()*%\\]/g, " ").trim();
      if (busca) query = query.or(`texto.ilike.%${busca}%,capitulo_ref.ilike.%${busca}%`);
      const rows = check("listar anota\xE7\xF5es", await query) ?? [];
      const anotacaoIds = rows.map((r) => String(r.id));
      const usosPorAnotacao = /* @__PURE__ */ new Map();
      let tabelaUsosAusente = false;
      if (anotacaoIds.length > 0) {
        const links = await session.client.from("anotacao_conteudos").select("anotacao_id, content_id, contents(id, title)").eq("user_id", session.userId).in("anotacao_id", anotacaoIds);
        if (links.error) {
          if (/anotacao_conteudos|does not exist|schema cache|could not find/i.test(links.error.message ?? "")) {
            tabelaUsosAusente = true;
          } else {
            throw new Error(`anotacao_conteudos: ${links.error.message}`);
          }
        } else {
          for (const link of links.data ?? []) {
            const aid = String(link.anotacao_id);
            const lista = usosPorAnotacao.get(aid) ?? [];
            lista.push({
              conteudo_id: String(link.content_id),
              titulo: typeof link.contents?.title === "string" ? link.contents.title : null
            });
            usosPorAnotacao.set(aid, lista);
          }
        }
      }
      return json({
        total: rows.length,
        ...tabelaUsosAusente ? { aviso: "Tabela anotacao_conteudos ainda n\xE3o aplicada no banco." } : {},
        itens: rows.map((row) => ({
          id: row.id,
          item_id: row.item_id,
          item_titulo: row.biblioteca_items?.titulo ?? null,
          item_tipo: row.biblioteca_items?.tipo ?? null,
          tipo: row.tipo,
          texto: row.texto,
          capitulo: row.capitulo_ref ?? null,
          potencial_conteudo: Boolean(row.content_potential),
          destilada: Boolean(row.destilada),
          usos: usosPorAnotacao.get(String(row.id)) ?? [],
          criada_em: row.created_at
        }))
      });
    })
  );
  server.registerTool(
    "gerenciar_anotacao",
    {
      title: "Gerenciar anota\xE7\xE3o",
      description: "Edita, move de obra, vincula/desvincula conte\xFAdos (N:N em anotacao_conteudos, mantendo a anota\xE7\xE3o reutiliz\xE1vel) ou exclui uma anota\xE7\xE3o da biblioteca.",
      inputSchema: {
        acao: z2.enum(["editar", "mover", "vincular_conteudo", "desvincular_conteudo", "excluir"]),
        id: z2.string().min(1).describe("Id da anota\xE7\xE3o"),
        texto: z2.string().min(1).optional().describe("Para acao=editar"),
        tipo: z2.enum(TIPOS_ANOTACAO).optional().describe("Para acao=editar"),
        capitulo: z2.string().nullable().optional().describe("Para acao=editar (null limpa)"),
        potencial_conteudo: z2.boolean().optional().describe("Para acao=editar"),
        destilada: z2.boolean().optional().describe("Para acao=editar"),
        novo_item_id: z2.string().min(1).optional().describe("Para acao=mover: id do item de destino na biblioteca"),
        conteudo_id: z2.string().min(1).optional().describe("Para acao=vincular_conteudo ou desvincular_conteudo")
      }
    },
    tool(async (args, session) => {
      const atual = check("anota\xE7\xE3o", await session.client.from("anotacoes").select("*").eq("user_id", session.userId).eq("id", args.id).is("deleted_at", null).maybeSingle());
      if (!atual) throw new Error(`Anota\xE7\xE3o n\xE3o encontrada: ${args.id}`);
      if (args.acao === "editar") {
        const patch = {};
        if (args.texto !== void 0) patch.texto = args.texto.trim();
        if (args.tipo !== void 0) patch.tipo = args.tipo;
        if (args.capitulo !== void 0) patch.capitulo_ref = args.capitulo?.trim() || null;
        if (args.potencial_conteudo !== void 0) patch.content_potential = args.potencial_conteudo;
        if (args.destilada !== void 0) patch.destilada = args.destilada;
        if (Object.keys(patch).length === 0) throw new Error("Nenhum campo para atualizar na anota\xE7\xE3o.");
        await writeCompat("editar anota\xE7\xE3o", { ...patch, updated_at: nowIso() }, (row) => session.client.from("anotacoes").update(row).eq("id", args.id).eq("user_id", session.userId));
        const salva = check("anota\xE7\xE3o", await session.client.from("anotacoes").select("*").eq("id", args.id).eq("user_id", session.userId).single());
        return json({
          id: salva.id,
          item_id: salva.item_id,
          tipo: salva.tipo,
          texto: salva.texto,
          capitulo: salva.capitulo_ref ?? null,
          potencial_conteudo: Boolean(salva.content_potential),
          destilada: Boolean(salva.destilada)
        });
      }
      if (args.acao === "mover") {
        if (!args.novo_item_id) throw new Error("Informe novo_item_id para mover a anota\xE7\xE3o.");
        await fetchItem(session, args.novo_item_id);
        await writeCompat("mover anota\xE7\xE3o", { item_id: args.novo_item_id, updated_at: nowIso() }, (row) => session.client.from("anotacoes").update(row).eq("id", args.id).eq("user_id", session.userId));
        return json({ movida: true, id: args.id, de_item_id: atual.item_id, para_item_id: args.novo_item_id });
      }
      if (args.acao === "vincular_conteudo") {
        if (!args.conteudo_id) throw new Error("Informe conteudo_id para vincular.");
        const content = check("conte\xFAdo", await session.client.from("contents").select("id, title").eq("user_id", session.userId).eq("id", args.conteudo_id).maybeSingle());
        if (!content) throw new Error(`Conte\xFAdo n\xE3o encontrado: ${args.conteudo_id}`);
        const res = await session.client.from("anotacao_conteudos").upsert(
          { anotacao_id: args.id, content_id: args.conteudo_id, user_id: session.userId },
          { onConflict: "anotacao_id,content_id" }
        );
        if (res.error) throw new Error(`vincular anota\xE7\xE3o: ${res.error.message}`);
        return json({ vinculada: true, anotacao_id: args.id, conteudo_id: args.conteudo_id, titulo: content.title });
      }
      if (args.acao === "desvincular_conteudo") {
        if (!args.conteudo_id) throw new Error("Informe conteudo_id para desvincular.");
        const res = await session.client.from("anotacao_conteudos").delete().eq("user_id", session.userId).eq("anotacao_id", args.id).eq("content_id", args.conteudo_id);
        if (res.error) throw new Error(`desvincular anota\xE7\xE3o: ${res.error.message}`);
        return json({ desvinculada: true, anotacao_id: args.id, conteudo_id: args.conteudo_id });
      }
      const soft = await session.client.from("anotacoes").update({ deleted_at: nowIso() }).eq("id", args.id).eq("user_id", session.userId);
      if (soft.error) {
        if (columnAbsence(soft.error)?.column === "deleted_at") {
          check("excluir anota\xE7\xE3o", await session.client.from("anotacoes").delete().eq("id", args.id).eq("user_id", session.userId));
        } else {
          throw new Error(`excluir anota\xE7\xE3o: ${soft.error.message}`);
        }
      }
      return json({ excluida: true, id: args.id });
    })
  );
}

// src/tools/configEditorial.ts
import { z as z3 } from "zod";

// src/temas.ts
function tabelaDeTemasAusente(error) {
  const message2 = error?.message?.toLowerCase() ?? "";
  if (!message2) return false;
  const missing = message2.includes("schema cache") || message2.includes("does not exist") || message2.includes("could not find");
  return missing && (message2.includes("content_temas") || message2.includes("temas"));
}
async function carregarTemas(session) {
  const result = await session.client.from("temas").select("id, nome").eq("user_id", session.userId).order("nome");
  if (result.error) {
    if (tabelaDeTemasAusente(result.error)) return { itens: [], ausente: true };
    throw new Error(`temas: ${result.error.message}`);
  }
  return {
    ausente: false,
    itens: (result.data ?? []).map((row) => ({ id: String(row.id), nome: String(row.nome ?? "") }))
  };
}
function acharTema(itens, ref) {
  const nome = normalizarNomeTema(ref);
  return itens.find((tema) => tema.id === ref) ?? itens.find((tema) => chaveTema(tema.nome) === chaveTema(nome)) ?? null;
}
async function temasDosConteudos(session, contentIds) {
  const porConteudo = /* @__PURE__ */ new Map();
  if (contentIds.length === 0) return { porConteudo, ausente: false };
  const result = await session.client.from("content_temas").select("content_id, temas(id, nome)").in("content_id", [...contentIds]);
  if (result.error) {
    if (tabelaDeTemasAusente(result.error)) return { porConteudo, ausente: true };
    throw new Error(`content_temas: ${result.error.message}`);
  }
  for (const row of result.data ?? []) {
    const tema = row.temas;
    if (!tema?.id) continue;
    const contentId = String(row.content_id);
    const lista = porConteudo.get(contentId) ?? [];
    lista.push({ id: String(tema.id), nome: String(tema.nome ?? "") });
    porConteudo.set(contentId, lista);
  }
  return { porConteudo, ausente: false };
}
async function anexarTemas(session, rows) {
  const { porConteudo, ausente } = await temasDosConteudos(session, rows.map((row) => String(row.id)));
  if (ausente) return { rows, ausente };
  return {
    ausente: false,
    rows: rows.map((row) => ({ ...row, temas: porConteudo.get(String(row.id)) ?? [] }))
  };
}
async function gravarTemasDoConteudo(session, contentId, pedidos) {
  const catalogo = await carregarTemas(session);
  if (catalogo.ausente) return { temas: [], ausente: true };
  const { ids, criados } = resolverTemas(catalogo.itens, pedidos, newId);
  const now = nowIso();
  if (criados.length > 0) {
    const inserted = await session.client.from("temas").insert(criados.map((tema) => ({
      id: tema.id,
      user_id: session.userId,
      nome: tema.nome,
      created_at: now,
      updated_at: now
    })));
    if (inserted.error) {
      if (tabelaDeTemasAusente(inserted.error)) return { temas: [], ausente: true };
      throw new Error(`criar temas: ${inserted.error.message}`);
    }
  }
  const removed = await session.client.from("content_temas").delete().eq("content_id", contentId);
  if (removed.error) {
    if (tabelaDeTemasAusente(removed.error)) return { temas: [], ausente: true };
    throw new Error(`content_temas: ${removed.error.message}`);
  }
  if (ids.length > 0) {
    const linked = await session.client.from("content_temas").insert(
      ids.map((temaId) => ({ content_id: contentId, tema_id: temaId }))
    );
    if (linked.error) throw new Error(`content_temas: ${linked.error.message}`);
  }
  const porId = new Map([...catalogo.itens, ...criados].map((tema) => [tema.id, tema]));
  return { temas: ids.map((id) => porId.get(id)).filter((tema) => Boolean(tema)), ausente: false };
}
async function idsComTema(session, ref) {
  const catalogo = await carregarTemas(session);
  if (catalogo.ausente) return { ids: [], ausente: true };
  const tema = acharTema(catalogo.itens, ref);
  if (!tema) return { ids: [], ausente: false };
  const semAcento = (nome) => chaveTema(nome).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const alvo = semAcento(tema.nome);
  const temaIds = [.../* @__PURE__ */ new Set([tema.id, ...catalogo.itens.filter((item) => semAcento(item.nome) === alvo).map((item) => item.id)])];
  const links = await session.client.from("content_temas").select("content_id").in("tema_id", temaIds);
  if (links.error) {
    if (tabelaDeTemasAusente(links.error)) return { ids: [], ausente: true };
    throw new Error(`roteiros do tema: ${links.error.message}`);
  }
  return { ids: [...new Set((links.data ?? []).map((row) => String(row.content_id)))], ausente: false };
}

// src/tools/configEditorial.ts
var dateSchema3 = z3.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
var escopoPausaSchema = z3.enum(["publicacao", "producao", "gravacao", "conta", "serie"]);
async function lerEditorialConta(session, columns) {
  const res = await readCompat("editorial_conta", columns, (cols) => session.client.from("editorial_conta").select(cols).eq("user_id", session.userId).maybeSingle());
  return { data: res.data ?? null, omitidas: res.omitidas };
}
async function gravarEditorialConta(session, patch) {
  return writeCompat("editorial_conta", { user_id: session.userId, ...patch, updated_at: nowIso() }, (row) => session.client.from("editorial_conta").upsert(row, { onConflict: "user_id" }));
}
async function registrarLogOperacao(session, input) {
  const id = newId();
  const res = await session.client.from("editorial_operacoes_log").insert({
    id,
    user_id: session.userId,
    tipo: input.tipo,
    origem: "mcp",
    resumo: input.resumo,
    snapshot_antes: input.snapshotAntes,
    afetados_count: input.afetadosCount
  });
  if (res.error) {
    if (/editorial_operacoes_log|does not exist|schema cache|could not find/i.test(res.error.message ?? "")) {
      return null;
    }
    throw new Error(`editorial_operacoes_log: ${res.error.message}`);
  }
  return id;
}
function registerConfigEditorial(server) {
  server.registerTool(
    "atualizar_direcao_editorial",
    {
      title: "Atualizar dire\xE7\xE3o editorial",
      description: "Atualiza o DNA da voz (promessa_central, publico, tom, nao_faco, alertas) e/ou o perfil_editorial e publico_linguagem em editorial_conta. Campos omitidos s\xE3o preservados.",
      inputSchema: {
        promessa_central: z3.string().nullable().optional(),
        publico: z3.string().nullable().optional(),
        tom: z3.string().nullable().optional(),
        nao_faco: z3.array(z3.string()).optional(),
        alertas: z3.array(z3.string()).optional(),
        publico_linguagem: z3.string().nullable().optional(),
        perfil_editorial: z3.record(z3.string(), z3.unknown()).optional().describe(
          "Campos do perfil editorial (ex.: motivacaoPublico, linguagens, assuntos). Mesclado com o valor atual; null em uma chave limpa."
        )
      }
    },
    tool(async (args, session) => {
      const mexeVoz = args.promessa_central !== void 0 || args.publico !== void 0 || args.tom !== void 0 || args.nao_faco !== void 0 || args.alertas !== void 0;
      const mexeConta = args.perfil_editorial !== void 0 || args.publico_linguagem !== void 0;
      if (!mexeVoz && !mexeConta) throw new Error("Nenhum campo enviado para atualizar.");
      const omitidas = [];
      let vozSalva = null;
      let contaSalva = null;
      if (mexeVoz) {
        const atual = check("DNA da voz", await session.client.from("dna_voz").select("*").eq("user_id", session.userId).maybeSingle());
        const payload = {
          user_id: session.userId,
          promessa_central: args.promessa_central !== void 0 ? args.promessa_central?.trim() ?? "" : atual?.promessa_central ?? "",
          publico: args.publico !== void 0 ? args.publico?.trim() ?? "" : atual?.publico ?? "",
          tom: args.tom !== void 0 ? args.tom?.trim() ?? "" : atual?.tom ?? "",
          nao_faco: args.nao_faco !== void 0 ? args.nao_faco : atual?.nao_faco ?? [],
          alertas: args.alertas !== void 0 ? args.alertas : atual?.alertas ?? [],
          updated_at: nowIso()
        };
        if (atual?.id) {
          check("atualizar DNA da voz", await session.client.from("dna_voz").update(payload).eq("id", atual.id).eq("user_id", session.userId));
        } else {
          check("criar DNA da voz", await session.client.from("dna_voz").insert({ id: newId(), ...payload }));
        }
        vozSalva = check("DNA da voz", await session.client.from("dna_voz").select("*").eq("user_id", session.userId).maybeSingle());
      }
      if (mexeConta) {
        const atual = await lerEditorialConta(session, "perfil_editorial, publico_linguagem");
        const patch = {};
        if (args.publico_linguagem !== void 0) {
          patch.publico_linguagem = args.publico_linguagem?.trim() || null;
        }
        if (args.perfil_editorial !== void 0) {
          const base = atual.data?.perfil_editorial && typeof atual.data.perfil_editorial === "object" && !Array.isArray(atual.data.perfil_editorial) ? { ...atual.data.perfil_editorial } : {};
          for (const [k, v] of Object.entries(args.perfil_editorial)) {
            if (v === null) delete base[k];
            else base[k] = v;
          }
          patch.perfil_editorial = base;
        }
        omitidas.push(...await gravarEditorialConta(session, patch));
        contaSalva = (await lerEditorialConta(session, "perfil_editorial, publico_linguagem")).data;
      }
      return json({
        ...vozSalva ? {
          dna_da_voz: {
            promessa_central: vozSalva.promessa_central ?? "",
            publico: vozSalva.publico ?? "",
            tom: vozSalva.tom ?? "",
            nao_faco: vozSalva.nao_faco ?? [],
            alertas: vozSalva.alertas ?? []
          }
        } : {},
        ...contaSalva ? {
          publico_linguagem: contaSalva.publico_linguagem ?? null,
          perfil_editorial: contaSalva.perfil_editorial ?? null
        } : {},
        ...omitidas.length ? { campos_ignorados: omitidas } : {}
      });
    })
  );
  server.registerTool(
    "atualizar_metas_editoriais",
    {
      title: "Atualizar metas editoriais",
      description: "Atualiza metas semanais de postagem/grava\xE7\xE3o, reserva de prontos, reserva fora de s\xE9ries, rede de refer\xEAncia, dias e limite de grava\xE7\xE3o, anteced\xEAncia, hashtags fora de s\xE9ries, vig\xEAncias (editorial_vigencia), metas por conta/formato (editorial_conta_meta), pausas (editorial_pausa) e destinos padr\xE3o (editorial_destino_padrao). Campos omitidos s\xE3o preservados.",
      inputSchema: {
        minimo_semanal: z3.number().int().min(0).max(100).nullable().optional(),
        limite_semanal: z3.number().int().min(0).max(100).nullable().optional(),
        maximo_semanal: z3.number().int().min(0).max(100).nullable().optional(),
        gravacao_minimo_semanal: z3.number().int().min(0).max(100).nullable().optional(),
        gravacao_meta_semanal: z3.number().int().min(0).max(100).nullable().optional(),
        gravacao_maximo_semanal: z3.number().int().min(0).max(100).nullable().optional(),
        reserva_prontos: z3.number().int().min(0).max(200).nullable().optional(),
        reserva_fora_series_semanal: z3.number().int().min(0).max(50).nullable().optional(),
        reserva_oportunidades_semanal: z3.number().int().min(0).max(50).nullable().optional(),
        regras_dias_semana: z3.record(z3.string(), z3.object({
          tipo: z3.enum(["obrigatorio", "preferencial", "opcional", "indisponivel"]),
          minimo: z3.number().int().min(0).max(20).nullable().optional(),
          desejado: z3.number().int().min(0).max(20).nullable().optional(),
          maximo: z3.number().int().min(0).max(20).nullable().optional()
        })).nullable().optional().describe('Mapa de dia da semana ("0"=dom .. "6"=s\xE1b) com tipo e min/desejado/max di\xE1rios'),
        compromissos: z3.object({
          criar: z3.array(z3.object({
            nome: z3.string().min(1),
            serie_id: z3.string().nullable().optional(),
            pilar_id: z3.string().nullable().optional(),
            platform_id: z3.string().nullable().optional(),
            formato: z3.string().nullable().optional(),
            dias_semana: z3.array(z3.number().int().min(0).max(6)).nullable().optional(),
            frequencia_minimo: z3.number().int().min(1).nullable().optional(),
            frequencia_vezes: z3.number().int().min(1).nullable().optional(),
            frequencia_maximo: z3.number().int().min(1).nullable().optional(),
            frequencia_unidade: z3.enum(["semana", "quinzena", "mes", "bimestre", "trimestre", "semestre"]).default("semana"),
            data_referencia: dateSchema3.nullable().optional(),
            obrigatoriedade: z3.enum(["obrigatorio", "preferencial", "opcional"]).default("obrigatorio"),
            tipo_vaga: z3.enum(["regular", "adicional"]).default("regular"),
            ocupa_vaga_familia: z3.boolean().default(true),
            observacoes: z3.string().nullable().optional()
          })).optional(),
          atualizar: z3.array(z3.object({
            id: z3.string().min(1),
            nome: z3.string().min(1).optional(),
            dias_semana: z3.array(z3.number().int().min(0).max(6)).nullable().optional(),
            frequencia_vezes: z3.number().int().min(1).nullable().optional(),
            frequencia_unidade: z3.enum(["semana", "quinzena", "mes", "bimestre", "trimestre", "semestre"]).optional(),
            data_referencia: dateSchema3.nullable().optional(),
            obrigatoriedade: z3.enum(["obrigatorio", "preferencial", "opcional"]).optional(),
            tipo_vaga: z3.enum(["regular", "adicional"]).optional(),
            ocupa_vaga_familia: z3.boolean().optional(),
            ativo: z3.boolean().optional()
          })).optional(),
          remover_ids: z3.array(z3.string().min(1)).optional()
        }).optional(),
        distribuicao_ciclo: z3.object({
          criar: z3.array(z3.object({
            nome: z3.string().min(1),
            modo_ciclo: z3.enum(["encadeado", "movel"]).default("encadeado"),
            periodo_dias: z3.number().int().min(7).max(365).default(28),
            data_ancora: dateSchema3.default("2026-12-28"),
            vigente_desde: dateSchema3.nullable().optional(),
            vigente_ate: dateSchema3.nullable().optional(),
            plataforma: z3.string().nullable().optional(),
            formato: z3.string().nullable().optional(),
            origem_publicacao: z3.enum(["todos", "exclusivo", "republicacao"]).default("todos"),
            alvo_tipo: z3.enum(["familia", "serie", "quadro", "pilar", "independentes", "tema", "otica"]),
            alvo_id: z3.string().nullable().optional(),
            excluir_series_ids: z3.array(z3.string()).optional(),
            incluir_series_ids: z3.array(z3.string()).optional(),
            minimo: z3.number().int().min(0).nullable().optional(),
            desejado: z3.number().int().min(0).nullable().optional(),
            maximo: z3.number().int().min(0).nullable().optional(),
            tipo_vaga: z3.enum(["regular", "adicional", "transversal"]).default("regular"),
            rotacao_filhos: z3.boolean().default(true),
            observacoes: z3.string().nullable().optional()
          })).optional(),
          atualizar: z3.array(z3.object({
            id: z3.string().min(1),
            nome: z3.string().min(1).optional(),
            ativo: z3.boolean().optional(),
            vigente_desde: dateSchema3.nullable().optional(),
            vigente_ate: dateSchema3.nullable().optional(),
            minimo: z3.number().int().min(0).nullable().optional(),
            desejado: z3.number().int().min(0).nullable().optional(),
            maximo: z3.number().int().min(0).nullable().optional(),
            excluir_series_ids: z3.array(z3.string()).optional(),
            incluir_series_ids: z3.array(z3.string()).optional(),
            tipo_vaga: z3.enum(["regular", "adicional", "transversal"]).optional(),
            rotacao_filhos: z3.boolean().optional(),
            observacoes: z3.string().nullable().optional()
          })).optional(),
          remover_ids: z3.array(z3.string().min(1)).optional()
        }).optional(),
        cenarios_capacidade: z3.record(z3.string(), z3.unknown()).nullable().optional().describe("Presets reutiliz\xE1veis (recuperacao, minimo, desejado, ampliado)"),
        simular: z3.boolean().default(false).describe("true = retorna pr\xE9via das altera\xE7\xF5es sem gravar"),
        rede_referencia: z3.string().nullable().optional().describe("Nome ou id da plataforma de refer\xEAncia (null limpa)"),
        dias_gravacao: z3.array(z3.number().int().min(1).max(7)).optional().describe("Dias ISO da semana (1=seg ... 7=dom)"),
        limite_gravacoes_dia: z3.number().int().min(1).max(50).nullable().optional(),
        antecedencia_postagem_dias: z3.number().int().min(0).max(90).nullable().optional(),
        hashtags_fora_series: z3.string().nullable().optional(),
        vigencia: z3.object({
          vigente_desde: dateSchema3,
          minimo_semanal: z3.number().int().min(0).max(100).nullable().optional(),
          limite_semanal: z3.number().int().min(0).max(100).nullable().optional(),
          maximo_semanal: z3.number().int().min(0).max(100).nullable().optional(),
          gravacao_minimo_semanal: z3.number().int().min(0).max(100).nullable().optional(),
          gravacao_meta_semanal: z3.number().int().min(0).max(100).nullable().optional(),
          gravacao_maximo_semanal: z3.number().int().min(0).max(100).nullable().optional(),
          proporcao_funcoes: z3.record(z3.enum(FUNCOES), z3.number().int().min(0).max(100)).nullable().optional(),
          remover: z3.boolean().optional()
        }).optional(),
        metas_conta: z3.array(z3.object({
          plataforma: z3.string().min(1).describe("Nome ou id da plataforma"),
          vigente_desde: dateSchema3.optional().describe("Padr\xE3o: data de hoje"),
          minimo_semanal: z3.number().int().min(0).max(100).nullable().optional(),
          limite_semanal: z3.number().int().min(0).max(100).nullable().optional(),
          maximo_semanal: z3.number().int().min(0).max(100).nullable().optional(),
          parcelas_formato: z3.record(z3.string(), z3.number().int().min(0).max(100)).nullable().optional(),
          faixas_formato: z3.record(z3.string(), z3.unknown()).nullable().optional(),
          metas_origem: z3.record(z3.string(), z3.unknown()).nullable().optional().describe("Faixas semanais para exclusivo e republicacao nesta conta"),
          regras_dias_semana: z3.record(z3.string(), z3.unknown()).nullable().optional().describe("Regras di\xE1rias espec\xEDficas desta conta (por formato/origem)"),
          remover: z3.boolean().optional()
        })).optional(),
        pausas: z3.object({
          criar: z3.array(z3.object({
            inicio: dateSchema3,
            fim: dateSchema3,
            escopo: escopoPausaSchema.default("publicacao"),
            plataforma: z3.string().optional().describe("Nome ou id (quando escopo=conta)"),
            serie: z3.string().optional().describe("Nome ou id (quando escopo=serie)"),
            nota: z3.string().optional()
          })).optional(),
          remover_ids: z3.array(z3.string().min(1)).optional()
        }).optional(),
        destinos_padrao: z3.array(z3.string().min(1)).optional().describe("Substitui a lista de plataformas padr\xE3o")
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const omitidas = [];
      const resumo = {};
      const patchConta = {};
      if (args.minimo_semanal !== void 0) patchConta.minimo_semanal = args.minimo_semanal;
      if (args.limite_semanal !== void 0) patchConta.limite_semanal = args.limite_semanal;
      if (args.maximo_semanal !== void 0) patchConta.maximo_semanal = args.maximo_semanal;
      if (args.gravacao_minimo_semanal !== void 0) patchConta.gravacao_minimo_semanal = args.gravacao_minimo_semanal;
      if (args.gravacao_meta_semanal !== void 0) patchConta.gravacao_meta_semanal = args.gravacao_meta_semanal;
      if (args.gravacao_maximo_semanal !== void 0) patchConta.gravacao_maximo_semanal = args.gravacao_maximo_semanal;
      if (args.reserva_prontos !== void 0) patchConta.reserva_prontos = args.reserva_prontos;
      if (args.reserva_fora_series_semanal !== void 0) patchConta.reserva_fora_series_semanal = args.reserva_fora_series_semanal;
      if (args.reserva_oportunidades_semanal !== void 0) patchConta.reserva_oportunidades_semanal = args.reserva_oportunidades_semanal;
      if (args.regras_dias_semana !== void 0) patchConta.regras_dias_semana = args.regras_dias_semana;
      if (args.cenarios_capacidade !== void 0) patchConta.cenarios_capacidade = args.cenarios_capacidade;
      if (args.simular) {
        return json({
          simulado: true,
          editorial_conta: patchConta,
          vigencia: args.vigencia ?? null,
          metas_conta: args.metas_conta ?? null,
          pausas: args.pausas ?? null,
          compromissos: args.compromissos ?? null,
          distribuicao_ciclo: args.distribuicao_ciclo ?? null
        });
      }
      if (args.rede_referencia !== void 0) {
        patchConta.rede_referencia_id = args.rede_referencia ? resolvePlatform(lookups, args.rede_referencia) : null;
      }
      if (args.dias_gravacao !== void 0) patchConta.dias_gravacao = [...new Set(args.dias_gravacao)].sort((a, b) => a - b);
      if (args.limite_gravacoes_dia !== void 0) patchConta.limite_gravacoes_dia = args.limite_gravacoes_dia;
      if (args.antecedencia_postagem_dias !== void 0) patchConta.antecedencia_postagem_dias = args.antecedencia_postagem_dias;
      if (args.hashtags_fora_series !== void 0) patchConta.hashtags_fora_series = args.hashtags_fora_series?.trim() || null;
      if (Object.keys(patchConta).length > 0) {
        omitidas.push(...await gravarEditorialConta(session, patchConta));
        resumo.editorial_conta = patchConta;
      }
      if (args.compromissos) {
        const criadosComp = [];
        const atualizadosComp = [];
        for (const c of args.compromissos.criar ?? []) {
          const cid = newId();
          await writeCompat("criar compromisso editorial", {
            id: cid,
            user_id: session.userId,
            nome: c.nome.trim(),
            serie_id: c.serie_id ?? null,
            pilar_id: c.pilar_id ?? null,
            platform_id: c.platform_id ?? null,
            formato: c.formato ?? null,
            dias_semana: c.dias_semana ?? null,
            frequencia_minimo: c.frequencia_minimo ?? null,
            frequencia_vezes: c.frequencia_vezes ?? 1,
            frequencia_maximo: c.frequencia_maximo ?? null,
            frequencia_unidade: c.frequencia_unidade,
            data_referencia: c.data_referencia ?? null,
            obrigatoriedade: c.obrigatoriedade,
            tipo_vaga: c.tipo_vaga,
            ocupa_vaga_familia: c.ocupa_vaga_familia,
            ativo: true,
            observacoes: c.observacoes ?? null,
            updated_at: nowIso()
          }, (payload) => session.client.from("compromissos_editoriais").insert(payload));
          criadosComp.push(cid);
        }
        for (const c of args.compromissos.atualizar ?? []) {
          const { id: cid, ...rest } = c;
          await writeCompat("atualizar compromisso editorial", { ...rest, updated_at: nowIso() }, (payload) => session.client.from("compromissos_editoriais").update(payload).eq("id", cid).eq("user_id", session.userId));
          atualizadosComp.push(cid);
        }
        if (args.compromissos.remover_ids?.length) {
          check("remover compromissos", await session.client.from("compromissos_editoriais").delete().in("id", args.compromissos.remover_ids).eq("user_id", session.userId));
        }
        resumo.compromissos = { criados: criadosComp, atualizados: atualizadosComp, removidos: args.compromissos.remover_ids ?? [] };
      }
      if (args.distribuicao_ciclo) {
        const criadosCiclo = [];
        const atualizadosCiclo = [];
        for (const r of args.distribuicao_ciclo.criar ?? []) {
          const rid = newId();
          await writeCompat("criar regra distribui\xE7\xE3o ciclo", {
            id: rid,
            user_id: session.userId,
            nome: r.nome.trim(),
            ativo: true,
            modo_ciclo: r.modo_ciclo,
            periodo_dias: r.periodo_dias,
            data_ancora: r.data_ancora,
            vigente_desde: r.vigente_desde ?? null,
            vigente_ate: r.vigente_ate ?? null,
            platform_id: r.plataforma ? resolvePlatform(lookups, r.plataforma) : null,
            formato: r.formato ?? null,
            origem_publicacao: r.origem_publicacao,
            alvo_tipo: r.alvo_tipo,
            alvo_id: r.alvo_id ?? null,
            excluir_series_ids: r.excluir_series_ids ?? [],
            incluir_series_ids: r.incluir_series_ids ?? [],
            minimo: r.minimo ?? null,
            desejado: r.desejado ?? null,
            maximo: r.maximo ?? null,
            tipo_vaga: r.tipo_vaga,
            rotacao_filhos: r.rotacao_filhos,
            observacoes: r.observacoes ?? null,
            updated_at: nowIso()
          }, (payload) => session.client.from("editorial_distribuicao_ciclo").insert(payload));
          criadosCiclo.push(rid);
        }
        for (const r of args.distribuicao_ciclo.atualizar ?? []) {
          const { id: rid, ...rest } = r;
          await writeCompat("atualizar regra distribui\xE7\xE3o ciclo", { ...rest, updated_at: nowIso() }, (payload) => session.client.from("editorial_distribuicao_ciclo").update(payload).eq("id", rid).eq("user_id", session.userId));
          atualizadosCiclo.push(rid);
        }
        if (args.distribuicao_ciclo.remover_ids?.length) {
          check("remover regras distribui\xE7\xE3o ciclo", await session.client.from("editorial_distribuicao_ciclo").delete().in("id", args.distribuicao_ciclo.remover_ids).eq("user_id", session.userId));
        }
        resumo.distribuicao_ciclo = {
          criados: criadosCiclo,
          atualizados: atualizadosCiclo,
          removidos: args.distribuicao_ciclo.remover_ids ?? []
        };
      }
      if (args.vigencia) {
        const v = args.vigencia;
        if (v.remover) {
          check("remover vig\xEAncia", await session.client.from("editorial_vigencia").delete().eq("user_id", session.userId).eq("vigente_desde", v.vigente_desde));
          resumo.vigencia_removida = v.vigente_desde;
        } else {
          const rowVig = {
            user_id: session.userId,
            vigente_desde: v.vigente_desde,
            ...v.minimo_semanal !== void 0 ? { minimo_semanal: v.minimo_semanal } : {},
            ...v.limite_semanal !== void 0 ? { limite_semanal: v.limite_semanal } : {},
            ...v.maximo_semanal !== void 0 ? { maximo_semanal: v.maximo_semanal } : {},
            ...v.gravacao_minimo_semanal !== void 0 ? { gravacao_minimo_semanal: v.gravacao_minimo_semanal } : {},
            ...v.gravacao_meta_semanal !== void 0 ? { gravacao_meta_semanal: v.gravacao_meta_semanal } : {},
            ...v.gravacao_maximo_semanal !== void 0 ? { gravacao_maximo_semanal: v.gravacao_maximo_semanal } : {},
            ...v.proporcao_funcoes !== void 0 ? { proporcao_funcoes: v.proporcao_funcoes } : {}
          };
          omitidas.push(...await writeCompat("editorial_vigencia", rowVig, (row) => session.client.from("editorial_vigencia").upsert(row, { onConflict: "user_id,vigente_desde" })));
          resumo.vigencia_salva = v.vigente_desde;
        }
      }
      if (args.metas_conta?.length) {
        const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(/* @__PURE__ */ new Date());
        const salvas = [];
        for (const item of args.metas_conta) {
          const platformId = resolvePlatform(lookups, item.plataforma);
          const vigenteDesde = item.vigente_desde ?? hoje;
          if (item.remover) {
            check("remover meta de conta", await session.client.from("editorial_conta_meta").delete().eq("user_id", session.userId).eq("platform_id", platformId).eq("vigente_desde", vigenteDesde));
          } else {
            const rowMeta = {
              user_id: session.userId,
              platform_id: platformId,
              vigente_desde: vigenteDesde,
              ...item.minimo_semanal !== void 0 ? { minimo_semanal: item.minimo_semanal } : {},
              ...item.limite_semanal !== void 0 ? { limite_semanal: item.limite_semanal } : {},
              ...item.maximo_semanal !== void 0 ? { maximo_semanal: item.maximo_semanal } : {},
              ...item.parcelas_formato !== void 0 ? { parcelas_formato: item.parcelas_formato } : {},
              ...item.faixas_formato !== void 0 ? { faixas_formato: item.faixas_formato } : {},
              ...item.metas_origem !== void 0 ? { metas_origem: item.metas_origem } : {},
              ...item.regras_dias_semana !== void 0 ? { regras_dias_semana: item.regras_dias_semana } : {}
            };
            omitidas.push(...await writeCompat("editorial_conta_meta", rowMeta, (row) => session.client.from("editorial_conta_meta").upsert(row, { onConflict: "user_id,platform_id,vigente_desde" })));
            salvas.push(lookups.platformName(platformId));
          }
        }
        resumo.metas_conta = salvas;
      }
      if (args.pausas) {
        if (args.pausas.remover_ids?.length) {
          check("remover pausas", await session.client.from("editorial_pausa").delete().eq("user_id", session.userId).in("id", args.pausas.remover_ids));
          resumo.pausas_removidas = args.pausas.remover_ids.length;
        }
        if (args.pausas.criar?.length) {
          const criadas = [];
          for (const p of args.pausas.criar) {
            if (p.inicio > p.fim) throw new Error(`Pausa inv\xE1lida: inicio (${p.inicio}) > fim (${p.fim}).`);
            const id = newId();
            const row = {
              id,
              user_id: session.userId,
              inicio: p.inicio,
              fim: p.fim,
              escopo: p.escopo,
              platform_id: p.plataforma ? resolvePlatform(lookups, p.plataforma) : null,
              serie_id: p.serie ? resolveSerie(lookups, p.serie) ?? null : null,
              nota: p.nota?.trim() ?? ""
            };
            check("criar pausa", await session.client.from("editorial_pausa").insert(row));
            criadas.push({ id, inicio: p.inicio, fim: p.fim, escopo: p.escopo });
          }
          resumo.pausas_criadas = criadas;
        }
      }
      if (args.destinos_padrao !== void 0) {
        const ids = [...new Set(args.destinos_padrao.map((ref) => resolvePlatform(lookups, ref)))];
        check("limpar destinos padr\xE3o", await session.client.from("editorial_destino_padrao").delete().eq("user_id", session.userId));
        if (ids.length > 0) {
          check("salvar destinos padr\xE3o", await session.client.from("editorial_destino_padrao").insert(ids.map((platformId) => ({ user_id: session.userId, platform_id: platformId }))));
        }
        resumo.destinos_padrao = ids.map((id) => lookups.platformName(id));
      }
      if (Object.keys(resumo).length === 0) throw new Error("Nenhum campo enviado para atualizar.");
      return json({ atualizado: resumo, ...omitidas.length ? { campos_ignorados: omitidas } : {} });
    })
  );
  server.registerTool(
    "gerenciar_regras_editoriais",
    {
      title: "Gerenciar regras editoriais",
      description: "CRUD de regras de ouro (golden_rules), configura\xE7\xE3o de avisos em editorial_conta.avisos (incluindo limite por s\xE9rie da Regra de Ouro e satura\xE7\xE3o), regras de concentra\xE7\xE3o (editorial_conta.concentracao) e exce\xE7\xF5es de concentra\xE7\xE3o (concentracao_excecao).",
      inputSchema: {
        regras_ouro: z3.object({
          criar: z3.array(z3.object({
            titulo: z3.string().nullable().optional(),
            descricao: z3.string().min(1),
            cor: z3.string().optional(),
            tipo: z3.string().optional(),
            condicao: z3.string().optional(),
            periodo: z3.string().optional(),
            valor: z3.number().nullable().optional(),
            minimo: z3.number().nullable().optional(),
            maximo: z3.number().nullable().optional(),
            ativa: z3.boolean().default(true)
          })).optional(),
          atualizar: z3.array(z3.object({
            id: z3.string().min(1),
            titulo: z3.string().nullable().optional(),
            descricao: z3.string().min(1).optional(),
            cor: z3.string().nullable().optional(),
            tipo: z3.string().nullable().optional(),
            condicao: z3.string().nullable().optional(),
            periodo: z3.string().nullable().optional(),
            valor: z3.number().nullable().optional(),
            minimo: z3.number().nullable().optional(),
            maximo: z3.number().nullable().optional(),
            ativa: z3.boolean().optional()
          })).optional(),
          remover_ids: z3.array(z3.string().min(1)).optional()
        }).optional(),
        avisos: z3.record(z3.string(), z3.unknown()).optional().describe(
          "Mesclado em editorial_conta.avisos (ex.: limite_por_serie, saturacao). null em uma chave remove."
        ),
        concentracao: z3.record(z3.string(), z3.unknown()).optional().describe(
          "Mesclado em editorial_conta.concentracao. null em uma chave remove."
        ),
        excecoes_concentracao: z3.object({
          criar: z3.array(z3.object({
            tipo: z3.string().min(1),
            alvo_id: z3.string().nullable().optional(),
            plataforma: z3.string().optional(),
            inicio: dateSchema3,
            fim: dateSchema3,
            nota: z3.string().optional()
          })).optional(),
          remover_ids: z3.array(z3.string().min(1)).optional()
        }).optional(),
        simular: z3.boolean().default(false).describe("true = pr\xE9via sem gravar no banco")
      }
    },
    tool(async (args, session) => {
      if (args.simular) {
        return json({ simulado: true, regras_ouro: args.regras_ouro ?? null, avisos: args.avisos ?? null, concentracao: args.concentracao ?? null, excecoes_concentracao: args.excecoes_concentracao ?? null });
      }
      const lookups = await loadLookups(session);
      const omitidas = [];
      const resumo = {};
      if (args.regras_ouro) {
        const criadas = [];
        const atualizadas = [];
        for (const r of args.regras_ouro.criar ?? []) {
          const id = newId();
          omitidas.push(...await writeCompat("criar regra de ouro", {
            id,
            user_id: session.userId,
            titulo: r.titulo ?? null,
            descricao: r.descricao.trim(),
            cor: r.cor ?? null,
            tipo: r.tipo ?? "editorial",
            condicao: r.condicao ?? null,
            periodo: r.periodo ?? null,
            valor: r.valor ?? null,
            minimo: r.minimo ?? null,
            maximo: r.maximo ?? null,
            ativa: r.ativa
          }, (row) => session.client.from("golden_rules").insert(row)));
          criadas.push(id);
        }
        for (const r of args.regras_ouro.atualizar ?? []) {
          const patch = {};
          if (r.titulo !== void 0) patch.titulo = r.titulo;
          if (r.descricao !== void 0) patch.descricao = r.descricao.trim();
          if (r.cor !== void 0) patch.cor = r.cor;
          if (r.tipo !== void 0) patch.tipo = r.tipo;
          if (r.condicao !== void 0) patch.condicao = r.condicao;
          if (r.periodo !== void 0) patch.periodo = r.periodo;
          if (r.valor !== void 0) patch.valor = r.valor;
          if (r.minimo !== void 0) patch.minimo = r.minimo;
          if (r.maximo !== void 0) patch.maximo = r.maximo;
          if (r.ativa !== void 0) patch.ativa = r.ativa;
          if (Object.keys(patch).length > 0) {
            omitidas.push(...await writeCompat("atualizar regra de ouro", patch, (row) => session.client.from("golden_rules").update(row).eq("id", r.id).eq("user_id", session.userId)));
            atualizadas.push(r.id);
          }
        }
        if (args.regras_ouro.remover_ids?.length) {
          check("remover regras de ouro", await session.client.from("golden_rules").delete().eq("user_id", session.userId).in("id", args.regras_ouro.remover_ids));
        }
        resumo.regras_ouro = {
          criadas,
          atualizadas,
          removidas: args.regras_ouro.remover_ids?.length ?? 0
        };
      }
      if (args.avisos !== void 0 || args.concentracao !== void 0) {
        const atual = await lerEditorialConta(session, "avisos, concentracao");
        const patch = {};
        if (args.avisos !== void 0) {
          const base = atual.data?.avisos && typeof atual.data.avisos === "object" && !Array.isArray(atual.data.avisos) ? { ...atual.data.avisos } : {};
          for (const [k, v] of Object.entries(args.avisos)) {
            if (v === null) delete base[k];
            else base[k] = v;
          }
          patch.avisos = base;
          resumo.avisos = base;
        }
        if (args.concentracao !== void 0) {
          const base = atual.data?.concentracao && typeof atual.data.concentracao === "object" && !Array.isArray(atual.data.concentracao) ? { ...atual.data.concentracao } : {};
          for (const [k, v] of Object.entries(args.concentracao)) {
            if (v === null) delete base[k];
            else base[k] = v;
          }
          patch.concentracao = base;
          resumo.concentracao = base;
        }
        omitidas.push(...await gravarEditorialConta(session, patch));
      }
      if (args.excecoes_concentracao) {
        if (args.excecoes_concentracao.remover_ids?.length) {
          check("remover exce\xE7\xF5es de concentra\xE7\xE3o", await session.client.from("concentracao_excecao").delete().eq("user_id", session.userId).in("id", args.excecoes_concentracao.remover_ids));
          resumo.excecoes_removidas = args.excecoes_concentracao.remover_ids.length;
        }
        if (args.excecoes_concentracao.criar?.length) {
          const criadas = [];
          for (const ex of args.excecoes_concentracao.criar) {
            if (ex.inicio > ex.fim) throw new Error(`Exce\xE7\xE3o inv\xE1lida: inicio (${ex.inicio}) > fim (${ex.fim}).`);
            const id = newId();
            check("criar exce\xE7\xE3o de concentra\xE7\xE3o", await session.client.from("concentracao_excecao").insert({
              id,
              user_id: session.userId,
              tipo: ex.tipo,
              alvo_id: ex.alvo_id ?? null,
              platform_id: ex.plataforma ? resolvePlatform(lookups, ex.plataforma) : null,
              inicio: ex.inicio,
              fim: ex.fim,
              nota: ex.nota?.trim() ?? ""
            }));
            criadas.push({ id, tipo: ex.tipo, inicio: ex.inicio, fim: ex.fim });
          }
          resumo.excecoes_criadas = criadas;
        }
      }
      if (Object.keys(resumo).length === 0) throw new Error("Nenhum campo enviado para atualizar.");
      return json({ atualizado: resumo, ...omitidas.length ? { campos_ignorados: omitidas } : {} });
    })
  );
  server.registerTool(
    "gerenciar_temas",
    {
      title: "Gerenciar temas editoriais",
      description: "Lista temas com contagem de uso e sugest\xF5es de semelhantes, renomeia, mescla (RPC mesclar_temas com simular=true por padr\xE3o), exclui, configura categoria/sin\xF4nimos/v\xEDnculo com biblioteca, gerencia rela\xE7\xF5es hier\xE1rquicas entre temas (pertence_a, criado_por, adaptacao_de, relacionado_a) e configura continuidade tem\xE1tica opcional (intervalos m\xEDnimo/desejado/m\xE1ximo).",
      inputSchema: {
        acao: z3.enum([
          "listar",
          "renomear",
          "mesclar",
          "excluir",
          "configurar",
          "vincular_relacao",
          "remover_relacao",
          "listar_relacoes",
          "definir_continuidade",
          "listar_continuidade"
        ]),
        sem_uso: z3.boolean().optional().describe("Para acao=listar: true retorna s\xF3 temas sem conte\xFAdos"),
        busca: z3.string().optional().describe("Para acao=listar: filtra por nome ou busca semelhantes"),
        tema: z3.string().optional().describe("Nome ou id do tema"),
        novo_nome: z3.string().min(1).optional().describe("Para acao=renomear"),
        categoria: z3.enum([
          "autor",
          "livro",
          "saga",
          "universo",
          "personagem",
          "genero",
          "subgenero",
          "comportamento",
          "jogo",
          "filme",
          "serie_audiovisual",
          "anime",
          "evento",
          "outro"
        ]).nullable().optional().describe("Para acao=configurar"),
        sinonimos: z3.array(z3.string().min(1)).optional().describe("Para acao=configurar"),
        biblioteca_item_id: z3.string().nullable().optional().describe("Para acao=configurar: vincula o tema a uma obra da biblioteca"),
        origem: z3.string().optional().describe("Nome ou id do tema de origem (mesclar/rela\xE7\xE3o)"),
        destino: z3.string().optional().describe("Nome ou id do tema de destino (mesclar/rela\xE7\xE3o)"),
        tipo_relacao: z3.enum(["pertence_a", "criado_por", "adaptacao_de", "relacionado_a"]).default("pertence_a").describe("Para vincular_relacao / remover_relacao"),
        escopo_tipo: z3.enum(["tema", "serie", "familia", "quadro"]).default("tema").describe("Para definir_continuidade"),
        alvo_id: z3.string().optional().describe("Id do alvo (para definir_continuidade)"),
        intervalo_min_dias: z3.number().int().min(0).nullable().optional(),
        intervalo_desejado_dias: z3.number().int().min(1).nullable().optional(),
        intervalo_max_dias: z3.number().int().min(1).nullable().optional(),
        platform_id: z3.string().nullable().optional(),
        formato: z3.string().nullable().optional(),
        ativo: z3.boolean().default(true).describe("Para definir_continuidade"),
        simular: z3.boolean().default(true).describe("Para acao=mesclar: true s\xF3 simula e mostra quantos conte\xFAdos ser\xE3o movidos"),
        confirmar_em_uso: z3.boolean().default(false).describe("Para acao=excluir: true permite excluir mesmo se estiver em uso")
      }
    },
    tool(async (args, session) => {
      const catalogo = await carregarTemas(session);
      if (catalogo.ausente) throw new Error("A tabela de temas ainda n\xE3o existe no banco.");
      if (args.acao === "listar") {
        const [contentsRes, linksRes] = await Promise.all([
          session.client.from("contents").select("id, deleted_at").eq("user_id", session.userId).is("deleted_at", null).limit(5e3),
          session.client.from("content_temas").select("content_id, tema_id").limit(1e4)
        ]);
        const ativos = new Set((contentsRes.data ?? []).map((r) => String(r.id)));
        const temasPorConteudo = /* @__PURE__ */ new Map();
        for (const link of linksRes.data ?? []) {
          const cid = String(link.content_id);
          if (!ativos.has(cid)) continue;
          const lista = temasPorConteudo.get(cid) ?? [];
          lista.push(String(link.tema_id));
          temasPorConteudo.set(cid, lista);
        }
        const contentsInput = [...ativos].map((id) => ({ id, temaIds: temasPorConteudo.get(id) ?? [], deletedAt: null }));
        let stats = estatisticasDeTemas(catalogo.itens, contentsInput, "uso");
        if (args.sem_uso === true) stats = stats.filter((s) => s.semUso);
        if (args.sem_uso === false) stats = stats.filter((s) => !s.semUso);
        const semelhantes = args.busca ? temasSemelhantes(args.busca, catalogo.itens) : [];
        if (args.busca) {
          const termo = args.busca.trim().toLowerCase();
          stats = stats.filter((s) => s.nome.toLowerCase().includes(termo));
        }
        return json({
          total: stats.length,
          itens: stats.map((s) => ({
            id: s.temaId,
            nome: s.nome,
            contagem: s.contagem,
            sem_uso: s.semUso,
            semelhantes: temasSemelhantes(s.nome, catalogo.itens.filter((t) => t.id !== s.temaId)).map((m) => ({
              id: m.tema.id,
              nome: m.tema.nome,
              motivo: m.motivo
            }))
          })),
          ...args.busca ? {
            semelhantes_a_busca: semelhantes.map((m) => ({ id: m.tema.id, nome: m.tema.nome, motivo: m.motivo }))
          } : {}
        });
      }
      if (args.acao === "configurar") {
        if (!args.tema) throw new Error("Informe tema para configurar.");
        const alvo2 = acharTema(catalogo.itens, args.tema);
        if (!alvo2) throw new Error(`Tema n\xE3o encontrado: ${args.tema}`);
        const patch = { updated_at: nowIso() };
        if (args.categoria !== void 0) patch.categoria = args.categoria;
        if (args.sinonimos !== void 0) patch.sinonimos = args.sinonimos.map((s) => s.trim()).filter(Boolean);
        if (args.biblioteca_item_id !== void 0) patch.biblioteca_item_id = args.biblioteca_item_id;
        await writeCompat("configurar tema", patch, (payload) => session.client.from("temas").update(payload).eq("id", alvo2.id).eq("user_id", session.userId));
        return json({ configurado: true, id: alvo2.id, nome: alvo2.nome, patch });
      }
      if (args.acao === "listar_relacoes") {
        const res = check("tema_relacoes", await session.client.from("tema_relacoes").select("id, tema_origem_id, tema_destino_id, tipo_relacao, created_at").eq("user_id", session.userId));
        return json({ relacoes: res ?? [] });
      }
      if (args.acao === "vincular_relacao") {
        if (!args.origem || !args.destino) throw new Error("Informe origem e destino para vincular rela\xE7\xE3o.");
        const origem = acharTema(catalogo.itens, args.origem);
        const destino = acharTema(catalogo.itens, args.destino);
        if (!origem) throw new Error(`Tema de origem n\xE3o encontrado: ${args.origem}`);
        if (!destino) throw new Error(`Tema de destino n\xE3o encontrado: ${args.destino}`);
        if (origem.id === destino.id) throw new Error("Origem e destino devem ser temas distintos.");
        check("vincular rela\xE7\xE3o tem\xE1tica", await session.client.from("tema_relacoes").upsert({
          user_id: session.userId,
          tema_origem_id: origem.id,
          tema_destino_id: destino.id,
          tipo_relacao: args.tipo_relacao
        }, { onConflict: "user_id,tema_origem_id,tema_destino_id,tipo_relacao" }));
        return json({
          vinculado: true,
          origem: { id: origem.id, nome: origem.nome },
          destino: { id: destino.id, nome: destino.nome },
          tipo_relacao: args.tipo_relacao
        });
      }
      if (args.acao === "remover_relacao") {
        if (!args.origem || !args.destino) throw new Error("Informe origem e destino para remover rela\xE7\xE3o.");
        const origem = acharTema(catalogo.itens, args.origem);
        const destino = acharTema(catalogo.itens, args.destino);
        if (!origem || !destino) throw new Error("Tema de origem ou destino n\xE3o encontrado.");
        check("remover rela\xE7\xE3o tem\xE1tica", await session.client.from("tema_relacoes").delete().eq("user_id", session.userId).eq("tema_origem_id", origem.id).eq("tema_destino_id", destino.id).eq("tipo_relacao", args.tipo_relacao));
        return json({ removido: true, origem: origem.id, destino: destino.id, tipo_relacao: args.tipo_relacao });
      }
      if (args.acao === "listar_continuidade") {
        const res = check("continuidade_tematica", await session.client.from("continuidade_tematica").select("*").eq("user_id", session.userId));
        return json({ regras: res ?? [] });
      }
      if (args.acao === "definir_continuidade") {
        const alvoId = args.alvo_id ?? (args.tema ? acharTema(catalogo.itens, args.tema)?.id : void 0);
        if (!alvoId) throw new Error("Informe alvo_id ou tema para definir continuidade.");
        const row = {
          user_id: session.userId,
          escopo_tipo: args.escopo_tipo,
          alvo_id: alvoId,
          platform_id: args.platform_id ?? null,
          formato: args.formato ?? null,
          intervalo_min_dias: args.intervalo_min_dias ?? null,
          intervalo_desejado_dias: args.intervalo_desejado_dias ?? null,
          intervalo_max_dias: args.intervalo_max_dias ?? null,
          ativo: args.ativo,
          updated_at: nowIso()
        };
        check("definir continuidade tem\xE1tica", await session.client.from("continuidade_tematica").insert(row));
        return json({ salvo: true, regra: row });
      }
      if (args.acao === "renomear") {
        if (!args.tema || !args.novo_nome?.trim()) throw new Error("Informe tema e novo_nome.");
        const alvo2 = acharTema(catalogo.itens, args.tema);
        if (!alvo2) throw new Error(`Tema n\xE3o encontrado: ${args.tema}`);
        const novoNome = args.novo_nome.trim();
        const duplicado = acharTema(catalogo.itens.filter((t) => t.id !== alvo2.id), novoNome);
        if (duplicado) throw new Error(`J\xE1 existe um tema chamado "${duplicado.nome}". Use acao=mesclar para unificar.`);
        check("renomear tema", await session.client.from("temas").update({ nome: novoNome, updated_at: nowIso() }).eq("id", alvo2.id).eq("user_id", session.userId));
        return json({ renomeado: true, id: alvo2.id, de: alvo2.nome, para: novoNome });
      }
      if (args.acao === "mesclar") {
        if (!args.origem || !args.destino) throw new Error("Informe origem e destino para mesclar.");
        const origem = acharTema(catalogo.itens, args.origem);
        const destino = acharTema(catalogo.itens, args.destino);
        if (!origem) throw new Error(`Tema de origem n\xE3o encontrado: ${args.origem}`);
        if (!destino) throw new Error(`Tema de destino n\xE3o encontrado: ${args.destino}`);
        if (origem.id === destino.id) throw new Error("Origem e destino devem ser temas diferentes.");
        const linksRes = check("v\xEDnculos do tema", await session.client.from("content_temas").select("content_id").eq("tema_id", origem.id)) ?? [];
        const afetadosCount = linksRes.length;
        if (args.simular) {
          return json({
            simulado: true,
            origem: { id: origem.id, nome: origem.nome },
            destino: { id: destino.id, nome: destino.nome },
            conteudos_vinculados_na_origem: afetadosCount,
            aviso: "Nenhuma altera\xE7\xE3o feita. Chame novamente com simular=false para executar."
          });
        }
        const rpcRes = await session.client.rpc("mesclar_temas", {
          p_origem_id: origem.id,
          p_destino_id: destino.id
        });
        if (rpcRes.error) {
          throw new Error(`mesclar_temas: ${rpcRes.error.message}`);
        }
        const operacaoId = await registrarLogOperacao(session, {
          tipo: "mesclar_temas",
          resumo: `Mesclou tema "${origem.nome}" em "${destino.nome}"`,
          snapshotAntes: { origem, destino, content_ids: linksRes.map((r) => r.content_id) },
          afetadosCount
        });
        return json({
          mesclado: true,
          origem: { id: origem.id, nome: origem.nome },
          destino: { id: destino.id, nome: destino.nome },
          vinculos_movidos: rpcRes.data ?? afetadosCount,
          operacao_id: operacaoId
        });
      }
      if (!args.tema) throw new Error("Informe o tema a excluir.");
      const alvo = acharTema(catalogo.itens, args.tema);
      if (!alvo) throw new Error(`Tema n\xE3o encontrado: ${args.tema}`);
      const links = check("uso do tema", await session.client.from("content_temas").select("content_id").eq("tema_id", alvo.id)) ?? [];
      if (links.length > 0 && !args.confirmar_em_uso) {
        throw new Error(
          `O tema "${alvo.nome}" est\xE1 em uso em ${links.length} conte\xFAdo(s). Envie confirmar_em_uso=true para excluir mesmo assim, ou use acao=mesclar.`
        );
      }
      check("excluir tema", await session.client.from("temas").delete().eq("id", alvo.id).eq("user_id", session.userId));
      return json({ excluido: true, id: alvo.id, nome: alvo.nome, vinculos_removidos: links.length });
    })
  );
}

// src/tools/conteudos.ts
import { z as z6 } from "zod";

// src/carrossel.ts
function modoEscrita(row) {
  return row.writing_mode === "carrossel" ? "carrossel" : "texto";
}
function rotuloTela(index) {
  return `Tela ${index + 1}`;
}
function lerImagens(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item === "string") return item;
    if (!item || typeof item !== "object") return "";
    const raw = item;
    return typeof raw.value === "string" ? raw.value : typeof raw.url === "string" ? raw.url : "";
  }).map((value2) => value2.trim()).filter(Boolean);
}
function lerTelas(value) {
  let source = value;
  if (typeof source === "string") {
    try {
      source = JSON.parse(source);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(source)) return [];
  return source.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item;
    return [{ html: typeof raw.html === "string" ? raw.html : "", imagens: lerImagens(raw.images) }];
  });
}
function telaTemConteudo(tela) {
  return htmlToText(tela.html).length > 0 || tela.imagens.length > 0;
}
function textoDasTelas(telas) {
  return telas.map((tela, index) => {
    const texto3 = htmlToText(tela.html);
    return texto3 ? `${rotuloTela(index)}
${texto3}` : "";
  }).filter(Boolean).join("\n\n");
}
function roteiroDoConteudo(row, formato) {
  if (modoEscrita(row) === "texto") {
    return { modo_escrita: "texto", roteiro: formato === "html" ? row.script ?? "" : htmlToText(row.script) };
  }
  const telas = lerTelas(row.carousel_slides);
  return {
    modo_escrita: "carrossel",
    roteiro: textoDasTelas(telas),
    telas: telas.map((tela, index) => ({
      tela: rotuloTela(index),
      ...formato === "html" ? { html: tela.html } : { texto: htmlToText(tela.html) },
      imagens: tela.imagens
    }))
  };
}
var ERRO_ROTEIRO_CARROSSEL = "Este roteiro est\xE1 em modo Carrossel: o texto fica nas telas, e o MCP s\xF3 grava o texto corrido, que o app n\xE3o mostra nesse modo. Edite as telas no app (ou volte o roteiro para o modo Texto no app e pe\xE7a de novo). Nada foi alterado.";
function scriptEditado(atual, roteiro, modo) {
  if (modoEscrita(atual) === "carrossel") throw new Error(ERRO_ROTEIRO_CARROSSEL);
  const incoming = textToHtml(roteiro);
  return modo === "acrescentar" && atual.script ? `${atual.script}${incoming}` : incoming;
}
function temRoteiroEscrito(row) {
  if (modoEscrita(row) === "carrossel") return lerTelas(row.carousel_slides).some(telaTemConteudo);
  return htmlToText(row.script).length > 0;
}
function rascunhoDasNotas(row) {
  if (modoEscrita(row) === "carrossel") return null;
  if (htmlToText(row.script) || !htmlToText(row.notes)) return null;
  return textToHtml(row.notes);
}

// ../src/features/contents/lib/youtubeScript.ts
var YOUTUBE_WPM_SLOW = 120;
var YOUTUBE_WPM_FAST = 140;

// ../src/features/contents/lib/youtubeReferencias.ts
function readYoutubeReferencias(value, createId) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const raw = entry;
    const rawLinks = Array.isArray(raw.links) ? raw.links : [];
    const seenLinks = /* @__PURE__ */ new Set();
    const links = [];
    for (const item of rawLinks) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (!trimmed || seenLinks.has(trimmed)) continue;
      seenLinks.add(trimmed);
      links.push(trimmed);
    }
    const nota = typeof raw.nota === "string" && raw.nota.trim() ? raw.nota.trim() : void 0;
    if (links.length === 0 && !nota) continue;
    const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : createId();
    const trecho = typeof raw.trecho === "string" ? raw.trecho : "";
    out.push({
      id,
      trecho,
      links,
      ...nota ? { nota } : {}
    });
  }
  return out;
}

// ../src/features/contents/lib/youtubeBlocos.ts
function criarYoutubeBloco(parcial = {}) {
  return {
    id: parcial.id?.trim() || generateUUID(),
    nome: parcial.nome ?? "",
    roteiro: parcial.roteiro ?? "",
    referencias: parcial.referencias ?? "",
    ...parcial.referenciasItens?.length ? { referenciasItens: parcial.referenciasItens } : {}
  };
}
function readYoutubeBlocos(value) {
  let source = value;
  if (typeof source === "string") {
    try {
      source = JSON.parse(source);
    } catch {
      return null;
    }
  }
  if (source == null) return null;
  if (!Array.isArray(source)) return null;
  return source.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item;
    const referenciasItens = readYoutubeReferencias(raw.referenciasItens, generateUUID);
    return [criarYoutubeBloco({
      id: typeof raw.id === "string" ? raw.id : void 0,
      nome: typeof raw.nome === "string" ? raw.nome : "",
      roteiro: typeof raw.roteiro === "string" ? raw.roteiro : "",
      referencias: typeof raw.referencias === "string" ? raw.referencias : "",
      ...referenciasItens.length ? { referenciasItens } : {}
    })];
  });
}
function blocosParaHtml(blocos) {
  return blocos.map((bloco, index) => {
    const corpo = bloco.roteiro.trim();
    if (index === 0 && !bloco.nome.trim()) return corpo;
    const titulo = `<h2 data-bloco="${escapeAttr(bloco.id)}">${escapeHtml2(bloco.nome)}</h2>`;
    return corpo ? `${titulo}${corpo.startsWith("<") ? corpo : `<p>${escapeHtml2(corpo)}</p>`}` : `${titulo}<p></p>`;
  }).join("");
}
var WPM_MEDIO = (YOUTUBE_WPM_SLOW + YOUTUBE_WPM_FAST) / 2;
function escapeHtml2(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeAttr(value) {
  return escapeHtml2(value).replace(/"/g, "&quot;");
}

// ../src/features/contents/lib/ideaNotes.ts
function escapeHtml3(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}
function readableTextToScriptHtml(value) {
  const normalized = value.trim();
  if (!normalized) return "";
  return normalized.split(/\n{2,}/).map((paragraph) => `<p>${escapeHtml3(paragraph).replace(/\n/g, "<br>")}</p>`).join("");
}
function ideaTextToScriptHtml(value) {
  const normalized = value.trim();
  if (!normalized) return "";
  return /<([a-z][\w-]*)(?:\s[^>]*)?>/i.test(normalized) ? normalized : readableTextToScriptHtml(normalized);
}
function ideaMarkerHtml(label) {
  return `<p><strong>${label}</strong></p>`;
}
function joinIdeaNotes(parts, toText) {
  const collapsed = (value) => toText(value).replace(/\s+/g, " ").trim();
  const { scriptHtml, draftHtml, notes } = parts;
  const hasDraft = toText(draftHtml).trim().length > 0;
  if (!scriptHtml && !hasDraft) return void 0;
  let joined = "";
  if (scriptHtml) joined += `${ideaMarkerHtml("ROTEIRO")}${scriptHtml}`;
  if (hasDraft) joined += `${ideaMarkerHtml("RASCUNHO")}${draftHtml}`;
  const previous = collapsed(notes);
  if (previous && !collapsed(joined).includes(previous)) {
    joined += `${ideaMarkerHtml("IDEIA ANTERIOR")}${ideaTextToScriptHtml(notes ?? "")}`;
  }
  return joined;
}

// ../src/features/contents/lib/supportDraft.ts
function writingNotesToHtml(value) {
  const text = value ?? "";
  if (!text.trim()) return "";
  if (/<[a-z/][^>]*>/i.test(text)) return text;
  return text.replace(/\r\n?/g, "\n").replace(/^\n+|\n+$/g, "").split("\n").map((line) => line ? `<p>${escapeHtml4(line)}</p>` : "<p></p>").join("");
}
function escapeHtml4(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// src/ideia.ts
function notasAoVoltarParaIdeia(row) {
  const textoTelas = modoEscrita(row) === "carrossel" ? textoDasTelas(lerTelas(row.carousel_slides)) : "";
  const script = typeof row.script === "string" ? row.script : "";
  const scriptHtml = textoTelas ? readableTextToScriptHtml(textoTelas) : htmlToText(script) ? script.trim() : "";
  const draftHtml = writingNotesToHtml(typeof row.writing_notes === "string" ? row.writing_notes : null);
  const notes = typeof row.notes === "string" ? row.notes : null;
  return joinIdeaNotes({ scriptHtml, draftHtml, notes }, htmlToText);
}

// src/tagsTemas.ts
var TAGS_DE_PRODUCAO = /* @__PURE__ */ new Set(["gravar", "editar"]);
function limpar(tag) {
  return tag.trim().replace(/^#+/, "").replace(/\s+/g, " ").trim();
}
function separarTags(tags) {
  const producao = [];
  const temas = [];
  const vistos = /* @__PURE__ */ new Set();
  for (const bruta of tags ?? []) {
    const tag = limpar(String(bruta ?? ""));
    const chave = tag.toLocaleLowerCase("pt-BR");
    if (!tag || vistos.has(chave)) continue;
    vistos.add(chave);
    if (TAGS_DE_PRODUCAO.has(chave)) producao.push(chave);
    else temas.push(tag);
  }
  return { producao, temas };
}
function juntarTemas(...listas) {
  const vistos = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of listas.flatMap((lista) => lista ?? [])) {
    const nome = limpar(item);
    const chave = nome.toLocaleLowerCase("pt-BR");
    if (!nome || vistos.has(chave)) continue;
    vistos.add(chave);
    out.push(nome);
  }
  return out;
}

// ../src/features/editorial/lib/temporadas.ts
function chaveNomeTemporada(nome) {
  return nome.trim().toLowerCase();
}
function escopoTemporadas(serieId, series) {
  const porId = new Map(series.map((serie) => [serie.id, serie]));
  let cursor = serieId;
  const vistos = /* @__PURE__ */ new Set();
  while (cursor && !vistos.has(cursor)) {
    vistos.add(cursor);
    const no = porId.get(cursor);
    if (!no) return null;
    if (no.usaTemporadas) return no;
    cursor = no.parentId?.trim() || null;
  }
  return null;
}
function temporadasDoEscopo(escopoId, temporadas) {
  return temporadas.filter((item) => item.serieId === escopoId).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.createdAt.localeCompare(b.createdAt));
}
function acharTemporadaPorNome(escopoId, nome, temporadas) {
  const chave = chaveNomeTemporada(nome);
  if (!chave) return null;
  return temporadas.find(
    (item) => item.serieId === escopoId && chaveNomeTemporada(item.nome) === chave
  ) ?? null;
}
function temporadaNoEscopo(temporadaId, serieId, series, temporadas) {
  if (!temporadaId || !serieId) return true;
  const escopo = escopoTemporadas(serieId, series);
  if (!escopo) return false;
  const temporada = temporadas.find((item) => item.id === temporadaId);
  return temporada?.serieId === escopo.id;
}

// ../src/features/editorial/lib/metaDaOnda.ts
var VALORES_UNIDADE = ["semana", "quinzena", "mes", "bimestre", "trimestre", "semestre"];
var UNIDADES = new Set(VALORES_UNIDADE);
var MAX_VEZES_DA_META = 60;
function ehUnidadeDaMeta2(valor) {
  return typeof valor === "string" && UNIDADES.has(valor);
}
var FRASE_UM = {
  semana: "Semanal",
  quinzena: "Quinzenal",
  mes: "Mensal",
  bimestre: "Bimestral",
  trimestre: "Trimestral",
  semestre: "Semestral"
};
var FRASE_VARIOS = {
  semana: "por semana",
  quinzena: "por quinzena",
  mes: "por m\xEAs",
  bimestre: "por bimestre",
  trimestre: "por trimestre",
  semestre: "por semestre"
};
function frase(vezes, unidade) {
  return vezes === 1 ? FRASE_UM[unidade] : `${vezes} ${FRASE_VARIOS[unidade]}`;
}
function fraseDaFrequencia(vezes, unidade) {
  const chave = unidade.trim().toLowerCase();
  if (!ehUnidadeDaMeta2(chave)) return null;
  const qtd = vezes && vezes > 0 ? vezes : 1;
  return frase(qtd, chave);
}
function frequenciaParaGravar(input) {
  if (input.vezes != null && Number.isFinite(input.vezes)) {
    const bruto = Math.trunc(input.vezes);
    if (bruto === 0) {
      return { erro: "Quantidade zero n\xE3o apaga a meta. Deixe o campo vazio para tir\xE1-la.", campo: "quantidade" };
    }
    if (bruto < 0) {
      return { erro: "A quantidade precisa ser pelo menos 1.", campo: "quantidade" };
    }
    if (bruto > MAX_VEZES_DA_META) {
      return { erro: `A quantidade m\xE1xima da meta \xE9 ${MAX_VEZES_DA_META}.`, campo: "quantidade" };
    }
  }
  const vezes = input.vezes != null && Number.isFinite(input.vezes) && input.vezes > 0 ? Math.trunc(input.vezes) : null;
  if (vezes == null) {
    return {
      vezes: null,
      unidade: null,
      aPartirDe: null,
      recomendada: input.tipo === "quadro" ? "Sob demanda" : null
    };
  }
  if (input.tipo === "quadro") {
    return { erro: "Quadro \xE9 sob demanda e n\xE3o tem meta. Deixe a quantidade vazia.", campo: "quantidade" };
  }
  const unidade = ehUnidadeDaMeta2(input.unidade) ? input.unidade : null;
  if (!unidade) return { erro: "Escolha o per\xEDodo da meta.", campo: "periodo" };
  const regraDeOuro = erroDaRegraDeOuro(vezes, unidade, input.unidadesDaRegra);
  if (regraDeOuro) return { erro: regraDeOuro, campo: "quantidade" };
  const aPartirDe = input.aPartirDe && /^\d{4}-\d{2}-\d{2}$/.test(input.aPartirDe) ? input.aPartirDe : null;
  return {
    vezes,
    unidade,
    aPartirDe,
    recomendada: frase(vezes, unidade)
  };
}
function dia2(valor) {
  return typeof valor === "string" && /^\d{4}-\d{2}-\d{2}/.test(valor) ? valor.slice(0, 10) : null;
}
function ritmoProprioDaOnda(onda) {
  if (!(typeof onda.frequenciaVezes === "number" && onda.frequenciaVezes > 0)) return false;
  return onda.ritmoProprio !== false;
}
function ondaDasLinhas(temporadaId, acompanhamentos, metas) {
  const acompanhamento = acompanhamentos.find((row) => row.escopo === "temporada" && String(row.temporada_id ?? "") === temporadaId);
  const meta = metas.find((row) => row.temporada_id != null && String(row.temporada_id) === temporadaId);
  const vezes = typeof meta?.vezes === "number" && meta.vezes > 0 ? meta.vezes : null;
  const unidade = vezes != null && ehUnidadeDaMeta2(meta?.unidade) ? meta.unidade : null;
  const aPartirDe = vezes != null && typeof meta?.a_partir_de === "string" && meta.a_partir_de ? meta.a_partir_de.slice(0, 10) : null;
  return {
    acompanhar: acompanhamento != null && acompanhamento.ativo !== false,
    ritmoProprio: ritmoProprioDaOnda({ ritmoProprio: acompanhamento ? acompanhamento.ritmo_proprio !== false : null, frequenciaVezes: vezes }),
    frequenciaVezes: unidade ? vezes : null,
    frequenciaUnidade: unidade,
    frequenciaAPartirDe: unidade ? aPartirDe : null,
    frequenciaAncora: unidade && typeof meta?.ancora === "string" && meta.ancora ? meta.ancora.slice(0, 10) : null,
    inicio: dia2(acompanhamento?.inicio),
    termino: dia2(acompanhamento?.termino),
    distanciaMaxDias: typeof acompanhamento?.distancia_max_dias === "number" && acompanhamento.distancia_max_dias > 0 ? acompanhamento.distancia_max_dias : null,
    evitarDiasSeguidos: acompanhamento?.evitar_dias_seguidos === true
  };
}
function linhasDaOnda(temporada) {
  const vezes = typeof temporada.frequenciaVezes === "number" && temporada.frequenciaVezes > 0 ? Math.trunc(temporada.frequenciaVezes) : null;
  const unidade = ehUnidadeDaMeta2(temporada.frequenciaUnidade) ? temporada.frequenciaUnidade : null;
  const meta = vezes != null && unidade && (unidade !== "quinzena" || temporada.frequenciaAPartirDe || temporada.frequenciaAncora) ? {
    user_id: temporada.userId,
    serie_id: temporada.serieId,
    temporada_id: temporada.id,
    platform_id: null,
    formato: null,
    vezes,
    unidade,
    a_partir_de: temporada.frequenciaAPartirDe || null,
    // Só vai quando existe: banco sem a migração da âncora continua gravando as outras metas.
    ...temporada.frequenciaAncora ? { ancora: temporada.frequenciaAncora } : {}
  } : null;
  const acompanhamento = temporada.acompanhar === true || meta ? {
    user_id: temporada.userId,
    serie_id: temporada.serieId,
    escopo: "temporada",
    temporada_id: temporada.id,
    platform_id: null,
    formato: null,
    ativo: temporada.acompanhar === true,
    ritmo_proprio: temporada.ritmoProprio !== false,
    inicio: temporada.acompanhamentoInicio || null,
    termino: temporada.acompanhamentoTermino || null,
    distancia_max_dias: typeof temporada.distanciaMaxDias === "number" && temporada.distanciaMaxDias > 0 ? Math.trunc(temporada.distanciaMaxDias) : null,
    evitar_dias_seguidos: temporada.evitarDiasSeguidos === true
  } : null;
  return { acompanhamento, meta };
}

// src/serieEstrutura.ts
var TIPOS_AGRUPAMENTO = ["familia", "serie", "quadro"];
var UNIDADES_FREQUENCIA = ["semana", "quinzena", "mes", "bimestre", "trimestre", "semestre", "sob-demanda"];
var MIGRACAO_SERIE_TIPO = "20261030120000_serie_tipo_agrupamento";
var MIGRACAO_SERIE_CONTINUIDADE = "20261102240000_serie_acompanhar_continuidade";
function acompanhaNoGeralDaLinha(row) {
  if (!row) return false;
  const lista = row.serie_acompanhamento;
  if (Array.isArray(lista)) {
    return lista.some((item) => item && typeof item === "object" && item.escopo === "geral" && item.ativo !== false);
  }
  return row.acompanhar_continuidade === true;
}
var MIGRACAO_CONTAS = "20261015120000_contas_legendas_metricas";
var MIGRACAO_ORDEM_EPISODIO = "20261102210000_ordem_episodio";
var MIGRACAO_MOVER_EPISODIOS = "20261102230000_mover_episodios_rpc";
function texto2(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
function tipoValido(value) {
  return TIPOS_AGRUPAMENTO.includes(value) ? value : null;
}
function serieDaLinha(row) {
  return {
    id: String(row.id),
    name: typeof row.name === "string" ? row.name : null,
    parentId: texto2(row.parent_id),
    tipoAgrupamento: tipoValido(row.tipo_agrupamento),
    usaTemporadas: row.usa_temporadas === true,
    ativa: row.ativa !== false,
    status: texto2(row.status),
    estadoEditorial: texto2(row.estado_editorial),
    retomarEm: typeof row.retomar_em === "string" && row.retomar_em ? row.retomar_em.slice(0, 10) : null,
    frequenciaMinimo: typeof row.frequencia_minimo === "number" ? row.frequencia_minimo : null,
    frequenciaMaximo: typeof row.frequencia_maximo === "number" ? row.frequencia_maximo : null,
    funcaoPadrao: texto2(row.funcao_padrao),
    pilarPrincipalId: texto2(row.pilar_principal_id),
    pilarIds: Array.isArray(row.serie_pilares) ? row.serie_pilares.map((sp) => texto2(sp?.pilar_id)).filter((id) => Boolean(id)) : [],
    semPilar: row.sem_pilar === true,
    focoRedes: normalizarRedesPostIt(row.foco_redes)
  };
}
function temporadaDaLinha(row) {
  return {
    id: String(row.id),
    userId: String(row.user_id ?? ""),
    serieId: String(row.serie_id ?? ""),
    nome: typeof row.nome === "string" ? row.nome : "",
    descricao: texto2(row.descricao),
    focoRedes: normalizarRedesPostIt(row.foco_redes),
    frequenciaVezes: typeof row.frequencia_vezes === "number" ? row.frequencia_vezes : null,
    frequenciaMinimo: typeof row.frequencia_minimo === "number" ? row.frequencia_minimo : null,
    frequenciaMaximo: typeof row.frequencia_maximo === "number" ? row.frequencia_maximo : null,
    frequenciaUnidade: typeof row.frequencia_unidade === "string" ? row.frequencia_unidade : null,
    frequenciaAPartirDe: typeof row.frequencia_a_partir_de === "string" ? row.frequencia_a_partir_de.slice(0, 10) : null,
    acompanhar: row.acompanhar === true,
    ritmoProprio: row.ritmo_proprio === true,
    createdAt: typeof row.created_at === "string" ? row.created_at : ""
  };
}
function tipoDaSerie(serieId, series) {
  const porId = new Map(series.map((serie) => [serie.id, serie]));
  const vistos = /* @__PURE__ */ new Set();
  const resolver = (id) => {
    const serie = porId.get(id);
    if (!serie) return "serie";
    if (serie.tipoAgrupamento) return serie.tipoAgrupamento;
    if (vistos.has(id)) return "serie";
    vistos.add(id);
    const paiId = serie.parentId?.trim();
    if (!paiId || !porId.has(paiId)) return raizSemTipoEhFamilia(id, series) ? "familia" : "serie";
    return resolver(paiId) === "familia" ? "serie" : "quadro";
  };
  return resolver(serieId);
}
function tipoSugeridoParaFilho(paiId, series) {
  if (!paiId) return "serie";
  return tipoDaSerie(paiId, series) === "familia" ? "serie" : "quadro";
}
function erroDoVinculo(tipo, parentId, serieId, series) {
  const pai = parentId ? series.find((item) => item.id === parentId) ?? null : null;
  if (parentId && !pai) return `Agrupamento pai n\xE3o encontrado: ${parentId}`;
  if (tipo === "familia") {
    return pai ? "Uma fam\xEDlia n\xE3o fica dentro de outro agrupamento." : null;
  }
  if (tipo === "quadro" && !pai) return "Escolha a s\xE9rie deste quadro.";
  if (!pai) return null;
  if (formariaCicloParent(serieId, pai.id, series)) return "Um agrupamento n\xE3o pode ficar dentro de si mesmo.";
  const tipoDoPai = tipoDaSerie(pai.id, series);
  if (tipo === "serie" && tipoDoPai !== "familia") return "Uma s\xE9rie s\xF3 pode fazer parte de uma fam\xEDlia.";
  if (tipo === "quadro" && tipoDoPai !== "serie") return "Um quadro s\xF3 pode ficar dentro de uma s\xE9rie.";
  return null;
}
function podeTerTemporadas(tipo) {
  return tipo === "serie" || tipo === "quadro";
}
function nomeDeQuadroRepetido(nome, serieId, series, ignorarId) {
  const limpo = nome.trim().toLocaleLowerCase("pt-BR");
  if (!limpo) return false;
  return filhosDaSerie(serieId, series).some((filho) => filho.id !== ignorarId && (filho.name ?? "").trim().toLocaleLowerCase("pt-BR") === limpo);
}
function frequenciaRecomendada(vezes, unidade) {
  return fraseDaFrequencia(vezes, unidade);
}
function colunasDaFrequencia(pedido, atual, tipo, limitePorSemana = 1) {
  const mexeu = pedido.vezes !== void 0 || pedido.minimo !== void 0 || pedido.maximo !== void 0 || pedido.unidade !== void 0 || pedido.a_partir_de !== void 0 || pedido.remover_frequencia === true;
  if (!mexeu) return null;
  const tiraMeta = pedido.remover_frequencia === true || pedido.unidade === null || pedido.unidade === "sob-demanda";
  if (tiraMeta) {
    const colunas2 = {
      frequencia_vezes: null,
      frequencia_unidade: null,
      frequencia_a_partir_de: null,
      frequencia_recomendada: tipo === "quadro" || pedido.unidade === "sob-demanda" ? "Sob demanda" : null
    };
    if (pedido.remover_frequencia === true || pedido.minimo !== void 0 || atual.minimo != null) {
      colunas2.frequencia_minimo = null;
    }
    if (pedido.remover_frequencia === true || pedido.maximo !== void 0 || atual.maximo != null) {
      colunas2.frequencia_maximo = null;
    }
    return { colunas: colunas2 };
  }
  const vezes = pedido.vezes !== void 0 ? pedido.vezes : atual.vezes;
  const minimo = pedido.minimo !== void 0 ? pedido.minimo : atual.minimo ?? null;
  const maximo = pedido.maximo !== void 0 ? pedido.maximo : atual.maximo ?? null;
  if (vezes === null && minimo === null && maximo === null && pedido.unidade === void 0 && !pedido.a_partir_de) {
    const colunas2 = {
      frequencia_vezes: null,
      frequencia_unidade: null,
      frequencia_a_partir_de: null,
      frequencia_recomendada: tipo === "quadro" ? "Sob demanda" : null
    };
    if (pedido.minimo !== void 0 || atual.minimo != null) colunas2.frequencia_minimo = null;
    if (pedido.maximo !== void 0 || atual.maximo != null) colunas2.frequencia_maximo = null;
    return { colunas: colunas2 };
  }
  if (minimo !== null && maximo !== null && minimo > maximo) {
    return { erro: "frequencia_minimo n\xE3o pode ser maior que frequencia_maximo." };
  }
  if (minimo !== null && vezes !== null && minimo > vezes) {
    return { erro: "frequencia_minimo n\xE3o pode ser maior que frequencia_vezes." };
  }
  if (maximo !== null && vezes !== null && vezes > maximo) {
    return { erro: "frequencia_vezes n\xE3o pode ser maior que frequencia_maximo." };
  }
  const unidadeAtual = atual.unidade && atual.unidade !== "sob-demanda" ? atual.unidade : null;
  const temAlgumAlvo = vezes != null || minimo != null || maximo != null;
  const unidade = pedido.unidade ?? unidadeAtual ?? (temAlgumAlvo ? "semana" : null);
  if (!unidade) return { erro: "A data de in\xEDcio s\xF3 vale com uma meta: informe frequencia_vezes (ou frequencia_minimo/frequencia_maximo) e frequencia_unidade." };
  const vezesFinal = temAlgumAlvo ? vezes : 1;
  const aPartirDe = pedido.a_partir_de !== void 0 ? pedido.a_partir_de : atual.aPartirDe;
  if (unidade === "quinzena" && !aPartirDe) {
    return { erro: "Meta a cada 14 dias precisa de frequencia_a_partir_de: \xE9 a data em que o primeiro ciclo come\xE7a." };
  }
  if (tipo === "quadro") {
    return { erro: "Quadro \xE9 sob demanda e n\xE3o tem meta. Use frequencia_unidade=sob-demanda (ou null) ou defina a meta na s\xE9rie." };
  }
  if (tipo === "serie") {
    const referenciaRegra = vezesFinal ?? maximo ?? minimo ?? 1;
    const regraDeOuro = erroDaRegraDeOuro(referenciaRegra, unidade, limitePorSemana);
    if (regraDeOuro) return { erro: regraDeOuro };
  }
  const alvoResumo = vezesFinal ?? minimo ?? maximo ?? 1;
  const colunas = {
    frequencia_vezes: vezesFinal,
    frequencia_unidade: unidade,
    frequencia_a_partir_de: aPartirDe || null,
    frequencia_recomendada: frequenciaRecomendada(alvoResumo, unidade)
  };
  if (pedido.minimo !== void 0 || minimo !== null) colunas.frequencia_minimo = minimo;
  if (pedido.maximo !== void 0 || maximo !== null) colunas.frequencia_maximo = maximo;
  return { colunas };
}
function frequenciaDaLinha(row) {
  const vezes = typeof row.frequencia_vezes === "number" ? row.frequencia_vezes : null;
  const minimo = typeof row.frequencia_minimo === "number" ? row.frequencia_minimo : null;
  const maximo = typeof row.frequencia_maximo === "number" ? row.frequencia_maximo : null;
  const unidade = texto2(row.frequencia_unidade);
  const recomendada = texto2(row.frequencia_recomendada);
  const sobDemanda = !unidade && (recomendada ?? "").toLowerCase() === "sob demanda";
  return {
    vezes,
    minimo,
    maximo,
    unidade: sobDemanda ? "sob-demanda" : unidade,
    a_partir_de: texto2(row.frequencia_a_partir_de),
    resumo: recomendada,
    definida: Boolean(unidade) || vezes != null || minimo != null || maximo != null || Boolean(recomendada && !sobDemanda)
  };
}
function avisoDaContinuidade(acompanhar, tipo, frequenciaDefinida) {
  if (!acompanhar) return {};
  if (tipo === "familia") return { erro: "Fam\xEDlia n\xE3o entra na Continuidade da Sa\xFAde; marque a s\xE9rie ou o quadro." };
  if (tipo === "quadro") return { aviso: "Quadro \xE9 sob demanda: n\xE3o tem meta nem linha na Continuidade da Sa\xFAde; os epis\xF3dios dele n\xE3o contam no ritmo da s\xE9rie." };
  if (!frequenciaDefinida) return { aviso: "Sem frequ\xEAncia definida: na Sa\xFAde aparece como pend\xEAncia at\xE9 voc\xEA definir vezes e unidade." };
  return {};
}
function escopoDe(serieId, series) {
  return escopoTemporadas(serieId, series) ?? null;
}
function resolverTemporada(ref, escopoId, temporadas) {
  const porId = temporadas.find((item) => item.id === ref);
  if (porId) return porId;
  return escopoId ? acharTemporadaPorNome(escopoId, ref, temporadas) : null;
}
function erroDaTemporadaDoConteudo(temporadaId, serieId, series, temporadas) {
  if (!temporadaId) return null;
  if (!serieId) return "Temporada s\xF3 existe dentro de uma s\xE9rie: informe a s\xE9rie do conte\xFAdo.";
  if (!temporadas.some((item) => item.id === temporadaId)) return `Temporada n\xE3o encontrada: ${temporadaId}`;
  const escopo = escopoDe(serieId, series);
  if (!escopo) return "Esta s\xE9rie n\xE3o usa temporadas. Ligue usa_temporadas na s\xE9rie (ou crie a primeira temporada).";
  if (!temporadaNoEscopo(temporadaId, serieId, series, temporadas)) {
    return `Essa temporada n\xE3o \xE9 da s\xE9rie "${escopo.name ?? escopo.id}". Use uma temporada dela.`;
  }
  return null;
}
function episodioDaLinha(row) {
  return {
    id: String(row.id),
    title: typeof row.title === "string" ? row.title : "",
    seriesId: texto2(row.series_id),
    temporadaId: texto2(row.temporada_id),
    ordemEpisodio: typeof row.ordem_episodio === "number" ? row.ordem_episodio : row.ordem_episodio === null ? null : void 0,
    pilarId: texto2(row.pilar_id),
    pilarOrigem: texto2(row.pilar_origem),
    funcao: texto2(row.funcao),
    funcaoOrigem: texto2(row.funcao_origem),
    classificacaoCongeladaEm: texto2(row.classificacao_congelada_em),
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
    archivedAt: texto2(row.archived_at),
    deletedAt: texto2(row.deleted_at)
  };
}
function compararOrdemEpisodio(a, b) {
  const oa = typeof a.ordemEpisodio === "number" ? a.ordemEpisodio : null;
  const ob = typeof b.ordemEpisodio === "number" ? b.ordemEpisodio : null;
  if (oa === null && ob === null) return 0;
  if (oa === null) return 1;
  if (ob === null) return -1;
  return oa - ob;
}
var FUNCOES_EDITORIAIS = ["atrair", "converter", "aprofundar", "comunidade", "acao", "reter"];
var ehFuncao = (value) => typeof value === "string" && FUNCOES_EDITORIAIS.includes(value);
function propriaEAncestrais2(serieId, series) {
  const porId = new Map(series.map((serie) => [serie.id, serie]));
  const propria = porId.get(serieId);
  const acima = ancestraisDaSerie(serieId, series).map((no) => porId.get(no.id)).filter((s) => Boolean(s));
  return (propria ? [propria, ...acima] : acima).filter((serie) => serie.tipoAgrupamento !== "familia");
}
function pilarDaSerie(serie) {
  return serie.pilarPrincipalId?.trim() || serie.pilarIds.find((id) => id.trim()) || null;
}
function pilarResolvido(content, series) {
  if (content.pilarOrigem === "escolhida") return content.pilarId ?? null;
  if (content.pilarOrigem === "nenhuma") return null;
  const serieId = content.seriesId?.trim();
  if (!serieId) return content.pilarId ?? null;
  for (const serie of propriaEAncestrais2(serieId, series)) {
    const pilar = pilarDaSerie(serie);
    if (pilar) return pilar;
    if (serie.semPilar) break;
  }
  return null;
}
function funcaoResolvida(content, series) {
  const origem = content.funcaoOrigem;
  if (origem === "escolhida" || origem === "aplicada" || origem === "migrada") return ehFuncao(content.funcao) ? content.funcao : null;
  if (origem === "nenhuma") return null;
  const serieId = content.seriesId?.trim();
  if (!serieId) return ehFuncao(content.funcao) ? content.funcao : null;
  for (const serie of propriaEAncestrais2(serieId, series)) {
    if (serie.funcaoPadrao === "varia") return null;
    if (ehFuncao(serie.funcaoPadrao)) return serie.funcaoPadrao;
  }
  return null;
}
function podeHerdar(origem, vazio) {
  if (origem === "escolhida" || origem === "nenhuma") return false;
  if (origem === "herdada" || origem == null) return true;
  return vazio;
}
function aplicarEscolhasDaSerie(content, serieId, series) {
  if (content.classificacaoCongeladaEm) {
    const destino = serieId && series.some((item) => item.id === serieId) ? serieId : null;
    if ((content.seriesId ?? null) === destino) return content;
    return { ...content, seriesId: destino };
  }
  if (!serieId || !series.some((item) => item.id === serieId)) return { ...content, seriesId: null };
  let out = { ...content, seriesId: serieId };
  const pilar = pilarResolvido(out, series)?.trim() || null;
  if (podeHerdar(out.pilarOrigem, !out.pilarId?.trim())) {
    if (pilar) out = { ...out, pilarId: pilar, pilarOrigem: "herdada" };
    else if (out.pilarOrigem === "herdada") out = { ...out, pilarId: null, pilarOrigem: "herdada" };
  }
  const funcao = funcaoResolvida(out, series);
  if (podeHerdar(out.funcaoOrigem, !out.funcao)) {
    if (funcao) out = { ...out, funcao, funcaoOrigem: "herdada" };
    else if (out.funcaoOrigem === "herdada") out = { ...out, funcao: null, funcaoOrigem: "herdada" };
  }
  return out;
}
function ordenarManual(lista) {
  return [...lista].sort((a, b) => compararOrdemEpisodio(a, b) || (a.createdAt || "").localeCompare(b.createdAt || "") || a.id.localeCompare(b.id));
}
function episodiosDaSerie(serieId, series, contents) {
  const subarvore = idsDaSubarvore(serieId, series);
  const vistos = /* @__PURE__ */ new Set();
  return contents.filter((content) => {
    if (content.deletedAt || content.archivedAt || !content.seriesId || !subarvore.has(content.seriesId)) return false;
    if (vistos.has(content.id)) return false;
    vistos.add(content.id);
    return true;
  });
}
function destinosDeQuadro(serieId, series) {
  const ativos = filhosDaSerie(serieId, series).filter((filho) => series.find((item) => item.id === filho.id)?.ativa !== false).map((filho) => filho.id);
  return [serieId, ...ativos];
}
function temporadasComuns(episodios, series, temporadas) {
  let comuns = null;
  for (const content of episodios) {
    const escopo = content.seriesId ? escopoDe(content.seriesId, series) : null;
    if (!escopo) return [];
    const doEscopo = temporadasDoEscopo(escopo.id, temporadas);
    comuns = comuns === null ? doEscopo : comuns.filter((item) => doEscopo.some((outra) => outra.id === item.id));
    if (comuns.length === 0) return [];
  }
  return comuns ?? [];
}
function moverEpisodio(content, destino, series, temporadas) {
  const serieId = destino.serieId ?? content.seriesId ?? null;
  const pedida = destino.temporada === "manter" ? content.temporadaId ?? null : destino.temporada === "nenhuma" ? null : destino.temporada;
  const temporadaId = pedida && serieId && temporadaNoEscopo(pedida, serieId, series, temporadas) ? pedida : null;
  const trocaDeSerie = serieId !== (content.seriesId ?? null);
  const comSerie = trocaDeSerie ? aplicarEscolhasDaSerie(content, serieId, series) : content;
  return { ...comSerie, seriesId: serieId, temporadaId };
}
function itemDoRpc(content) {
  return {
    id: content.id,
    series_id: content.seriesId ?? null,
    temporada_id: content.temporadaId ?? null,
    pilar_id: content.pilarId ?? null,
    pilar_origem: content.pilarOrigem ?? null,
    funcao: content.funcao ?? null,
    funcao_origem: content.funcaoOrigem ?? null
  };
}
function ordemFinalNoFim(escopo, movidos) {
  const ordenado = ordenarManual(escopo);
  return [...ordenado.filter((item) => !movidos.has(item.id)), ...ordenado.filter((item) => movidos.has(item.id))].map((item) => item.id);
}
function novaOrdem(escopo, pedida) {
  const atual = ordenarManual(escopo).map((item) => item.id);
  const noEscopo = new Set(atual);
  const repetidos = pedida.filter((id, index) => pedida.indexOf(id) !== index);
  if (repetidos.length) return { erro: `Epis\xF3dio repetido na ordem: ${[...new Set(repetidos)].join(", ")}` };
  const fora = pedida.filter((id) => !noEscopo.has(id));
  if (fora.length) return { erro: `Fora dos epis\xF3dios ativos desta s\xE9rie: ${fora.join(", ")}` };
  const pedidos = new Set(pedida);
  const posicoes = atual.map((id, index) => pedidos.has(id) ? index : -1).filter((index) => index >= 0);
  const ordem = [...atual];
  posicoes.forEach((posicao, i) => {
    ordem[posicao] = pedida[i];
  });
  return { ordem };
}
function planoMover(episodios, destino, series, temporadas) {
  const plano = { mudam: [], jaNoDestino: [], perdemTemporada: [] };
  for (const content of episodios) {
    const movido = moverEpisodio(content, { serieId: destino.quadroId, temporada: destino.temporada }, series, temporadas);
    const mudou = movido.seriesId !== content.seriesId || (movido.temporadaId ?? null) !== (content.temporadaId ?? null);
    if (!mudou) {
      plano.jaNoDestino.push(content.id);
      continue;
    }
    plano.mudam.push(movido);
    if (content.temporadaId && !movido.temporadaId && destino.temporada === "manter") plano.perdemTemporada.push(content.id);
  }
  return plano;
}
function arvore(raizId, series, visitar) {
  const vistos = /* @__PURE__ */ new Set();
  const descer = (id) => {
    vistos.add(id);
    const filhos = filhosDaSerie(id, series).filter((filho) => !vistos.has(filho.id)).map((filho) => descer(filho.id));
    return visitar(id, filhos);
  };
  return descer(raizId);
}

// src/tools/temporadas.ts
import { z as z5 } from "zod";

// src/tools/editorial.ts
import { z as z4 } from "zod";
async function limiteDaRegraDeOuroDoUsuario(session) {
  const { data, error } = await session.client.from("editorial_conta").select("avisos").eq("user_id", session.userId).maybeSingle();
  if (error) return LIMITE_REGRA_DE_OURO_PADRAO;
  return limiteDaRegraNosAvisos(data?.avisos);
}
var DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "s\xE1b"];
var timeSchema2 = z4.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");
var dateSchema4 = z4.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
var colorSchema = z4.string().regex(/^#[0-9a-f]{6}$/i, "Use cor hexadecimal, ex.: #E07A5F");
var diaSchema = z4.union([z4.enum([...DIAS, "sab"]), z4.number().int().min(0).max(6)]);
var FREQUENCIAS_SERIE = ["Semanal", "Quinzenal", "Mensal", "Sob demanda"];
var FUNCOES_SERIE = [...FUNCOES, "varia"];
var pilarPlataformaSchema = z4.object({
  plataforma: z4.string().describe("Nome ou id, ex.: Instagram"),
  hashtags: z4.string().optional().describe("Preset de hashtags do pilar nessa rede"),
  melhores_dias: z4.array(diaSchema).optional().describe('Ex.: ["seg","qua","sex"]. Lista vazia = todos os dias'),
  janela_inicio: timeSchema2.nullable().optional(),
  janela_fim: timeSchema2.nullable().optional(),
  remover: z4.boolean().optional().describe("Tira a configura\xE7\xE3o dessa rede do pilar")
});
var serieHashtagSchema = z4.object({
  plataforma: z4.string(),
  hashtags: z4.string().optional().describe("Preset de hashtags da s\xE9rie nessa conta. String vazia limpa"),
  legenda: z4.string().nullable().optional().describe("Vers\xE3o da legenda da s\xE9rie para essa conta. null ou vazio limpa")
});
function diaNumero(dia4) {
  if (typeof dia4 === "number") return dia4;
  return dia4 === "sab" ? 6 : DIAS.indexOf(dia4);
}
function avisos(ignorados) {
  return ignorados.length > 0 ? { campos_ignorados: ignorados, aviso: "O banco ainda n\xE3o tem esses campos (migration pendente); o resto foi salvo." } : {};
}
async function fetchPilar(session, id) {
  const row = check("pilar", await session.client.from("pilares").select("*, pilar_plataformas(*)").eq("user_id", session.userId).eq("id", id).maybeSingle());
  if (!row) throw new Error(`Pilar n\xE3o encontrado: ${id}`);
  return row;
}
async function fetchSerie(session, id) {
  const completo = await session.client.from("series").select("*, serie_pilares(pilar_id), serie_plataformas(*), serie_acompanhamento(*)").eq("user_id", session.userId).eq("id", id).maybeSingle();
  const result = completo.error && /serie_acompanhamento|relationship/i.test(completo.error.message ?? "") ? await session.client.from("series").select("*, serie_pilares(pilar_id), serie_plataformas(*)").eq("user_id", session.userId).eq("id", id).maybeSingle() : completo;
  const row = check("s\xE9rie", result);
  if (!row) throw new Error(`S\xE9rie n\xE3o encontrada: ${id}`);
  return row;
}
async function sincronizarAcompanhamentoGeral(session, serieId, ativo) {
  const atual = await session.client.from("serie_acompanhamento").select("id").eq("user_id", session.userId).eq("serie_id", serieId).eq("escopo", "geral").maybeSingle();
  if (atual.error) {
    if (/serie_acompanhamento|does not exist|schema cache/i.test(atual.error.message ?? "")) return;
    throw new Error(`acompanhamento: ${atual.error.message}`);
  }
  const result = atual.data ? await session.client.from("serie_acompanhamento").update({ ativo, updated_at: nowIso() }).eq("id", atual.data.id) : ativo ? await session.client.from("serie_acompanhamento").insert({ user_id: session.userId, serie_id: serieId, escopo: "geral", ativo: true }) : { error: null };
  if (result.error) throw new Error(`acompanhamento: ${result.error.message}`);
}
function pilarView(row, lookups) {
  return {
    id: row.id,
    nome: row.nome,
    descricao: row.descricao || null,
    cor: row.cor,
    ativo: row.ativo,
    plataformas: (row.pilar_plataformas ?? []).map((p) => ({
      plataforma: lookups.platformName(p.platform_id),
      hashtags: p.hashtags || null,
      melhores_dias: (p.melhores_dias ?? []).map((d) => DIAS[d]),
      janela_inicio: p.janela_inicio ?? null,
      janela_fim: p.janela_fim ?? null
    }))
  };
}
function serieView(row, lookups) {
  return {
    id: row.id,
    nome: row.name,
    ativa: row.ativa,
    pilares: (row.serie_pilares ?? []).map((sp) => lookups.pilarName(sp.pilar_id)),
    funcao_padrao: row.funcao_padrao ?? null,
    etapa_funil: isFuncao2(row.funcao_padrao) ? FUNIL_DA_FUNCAO[row.funcao_padrao] ?? "fora" : null,
    frequencia: row.frequencia_recomendada ?? null,
    formato_padrao: listaDeFormatos(row.formato_visual_padrao),
    energia_padrao: row.energia_padrao ?? null,
    motivo_salvar: row.motivo_salvar ?? null,
    motivo_enviar: row.motivo_enviar ?? null,
    pilar_principal: lookups.pilarName(row.pilar_principal_id),
    estrutura_roteiro: row.estrutura_roteiro ?? null,
    modelo: row.template || null,
    notas: row.notes || null,
    cor: row.cor ?? null,
    capa_url: row.capa_url ?? null,
    hashtags: (row.serie_plataformas ?? []).map((sp) => ({
      plataforma: lookups.platformName(sp.platform_id),
      hashtags: sp.hashtags,
      legenda: typeof sp.legenda === "string" && sp.legenda.trim() ? sp.legenda : null
    })),
    ...estruturaView(row, lookups),
    foco_redes: normalizarRedesPostIt(row.foco_redes)
  };
}
function focoDaSerie(value) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error("foco_redes precisa ser uma lista de redes.");
  }
  const foco = normalizarRedesPostIt(value);
  const pedidos = [...new Set(value.map((item) => item.trim().toLowerCase()).filter(Boolean))];
  const conhecidos = new Set(foco);
  const estranhos = pedidos.filter((item) => !conhecidos.has(item));
  if (estranhos.length > 0) throw new Error("Rede desconhecida em foco_redes: " + estranhos.join(", ") + ".");
  return foco;
}
async function mergePilarPlataformas(session, lookups, pilarId, existing, items) {
  const { client } = session;
  for (const item of items) {
    const platformId = resolvePlatform(lookups, item.plataforma);
    const current = existing.find((row) => row.platform_id === platformId);
    const merged = {
      pilar_id: pilarId,
      platform_id: platformId,
      hashtags: (item.hashtags ?? current?.hashtags ?? "").trim(),
      melhores_dias: item.melhores_dias !== void 0 ? item.melhores_dias.length ? [...new Set(item.melhores_dias.map(diaNumero))].sort() : null : current?.melhores_dias ?? null,
      janela_inicio: item.janela_inicio !== void 0 ? item.janela_inicio : current?.janela_inicio ?? null,
      janela_fim: item.janela_fim !== void 0 ? item.janela_fim : current?.janela_fim ?? null
    };
    const empty = !merged.hashtags && !merged.melhores_dias?.length && !merged.janela_inicio && !merged.janela_fim;
    if (item.remover || empty) {
      check("remover rede do pilar", await client.from("pilar_plataformas").delete().eq("pilar_id", pilarId).eq("platform_id", platformId));
    } else {
      check("salvar rede do pilar", await client.from("pilar_plataformas").upsert(merged, { onConflict: "pilar_id,platform_id" }));
    }
  }
}
async function mergeSerieHashtags(session, lookups, serieId, existing, items) {
  for (const item of items) {
    const platformId = resolvePlatform(lookups, item.plataforma);
    const current = existing.find((row2) => row2.platform_id === platformId);
    const hashtags = (item.hashtags ?? current?.hashtags ?? "").trim();
    const legendaAtual = typeof current?.legenda === "string" && current.legenda.trim() ? current.legenda : null;
    const legenda = item.legenda === void 0 ? legendaAtual : item.legenda?.trim() ? item.legenda : null;
    if (!hashtags && !legenda) {
      check("hashtags da s\xE9rie", await session.client.from("serie_plataformas").delete().eq("serie_id", serieId).eq("platform_id", platformId));
      continue;
    }
    const row = { serie_id: serieId, platform_id: platformId, hashtags };
    if (item.legenda !== void 0 || legenda !== null) row.legenda = legenda;
    let result = await session.client.from("serie_plataformas").upsert(row, { onConflict: "serie_id,platform_id" });
    if (result.error && columnAbsence(result.error)?.column === "legenda") {
      if (legenda !== null) throw new Error(`Para guardar as vers\xF5es da legenda por conta, aplique a migra\xE7\xE3o ${MIGRACAO_CONTAS}.`);
      const { legenda: _legenda, ...semLegenda } = row;
      result = await session.client.from("serie_plataformas").upsert(semLegenda, { onConflict: "serie_id,platform_id" });
    }
    check("hashtags da s\xE9rie", result);
  }
}
async function replaceSeriePilares(session, lookups, serieId, refs) {
  const ids = [...new Set(refs.map((ref) => resolvePilar(lookups, ref)).filter((id) => Boolean(id)))];
  if (ids.length > 0) {
    check("ligar pilares da s\xE9rie", await session.client.from("serie_pilares").upsert(
      ids.map((pilarId) => ({ serie_id: serieId, pilar_id: pilarId })),
      { onConflict: "serie_id,pilar_id" }
    ));
  }
  let apagar = session.client.from("serie_pilares").delete().eq("serie_id", serieId);
  if (ids.length > 0) apagar = apagar.not("pilar_id", "in", `(${ids.join(",")})`);
  check("limpar pilares da s\xE9rie", await apagar);
  return ids;
}
function idDoPilar(lookups, ref) {
  if (!ref) return null;
  return resolvePilar(lookups, ref) ?? null;
}
var serieFields = {
  pilares: z4.array(z4.string()).optional().describe("Nomes ou ids. Substitui a lista inteira"),
  funcao_padrao: z4.enum(FUNCOES_SERIE).nullable().optional().describe(
    "Fun\xE7\xE3o editorial (antigo funil) herdada pelos roteiros da s\xE9rie: atrair/converter = topo, aprofundar/comunidade = meio, acao = fundo, reter = fora do funil, varia = cada roteiro escolhe. Antes de postar, mudar aqui reclassifica os roteiros que herdam."
  ),
  frequencia: z4.enum(FREQUENCIAS_SERIE).nullable().optional().describe('"Sob demanda" n\xE3o cobra ritmo'),
  formato_padrao: z4.union([z4.string(), z4.array(z4.string())]).nullable().optional().describe(
    `Formatos de publica\xE7\xE3o da s\xE9rie (um ou v\xE1rios; lista substitui a anterior, null ou [] limpa). ${FORMATO_DESCRICAO} O conte\xFAdo criado na s\xE9rie herda o primeiro.`
  ),
  energia_padrao: z4.enum(["baixa", "m\xE9dia", "alta"]).nullable().optional().describe("Esfor\xE7o de produ\xE7\xE3o"),
  motivo_salvar: z4.string().nullable().optional().describe("O que faz a pessoa guardar"),
  motivo_enviar: z4.string().nullable().optional().describe("O que faz a pessoa enviar"),
  pilar_principal: z4.string().nullable().optional().describe(
    "Nome ou id. Se pilares n\xE3o vier, a s\xE9rie fica ligada s\xF3 a este pilar."
  ),
  estrutura_roteiro: z4.string().nullable().optional().describe("Passo a passo do roteiro da s\xE9rie (refer\xEAncia, n\xE3o \xE9 colado no roteiro)"),
  notas: z4.string().optional(),
  cor: colorSchema.nullable().optional(),
  capa_url: z4.string().url().nullable().optional(),
  hashtags: z4.array(serieHashtagSchema).optional().describe("Hashtags e vers\xE3o da legenda por conta; s\xF3 as redes enviadas mudam"),
  tipo_agrupamento: z4.enum(TIPOS_AGRUPAMENTO).optional().describe(
    "familia > serie > quadro. Quadro fica dentro de uma s\xE9rie; s\xE9rie pode ficar dentro de uma fam\xEDlia; fam\xEDlia n\xE3o tem pai. Sem tipo, um agrupamento novo dentro de uma s\xE9rie vira quadro (dentro de fam\xEDlia, s\xE9rie)."
  ),
  parent_id: z4.string().nullable().optional().describe(
    "Nome ou id do agrupamento pai: a s\xE9rie de um quadro, ou a fam\xEDlia de uma s\xE9rie. null tira do pai (quadro n\xE3o pode ficar sem s\xE9rie)."
  ),
  usa_temporadas: z4.boolean().optional().describe("S\xF3 s\xE9rie. Os quadros dela usam as mesmas temporadas"),
  frequencia_minimo: z4.number().int().min(1).max(60).nullable().optional().describe(
    "M\xEDnimo desejado de epis\xF3dios no per\xEDodo (opcional, >= 1). null limpa."
  ),
  frequencia_vezes: z4.number().int().min(1).max(60).nullable().optional().describe(
    'Meta de epis\xF3dios por per\xEDodo (anul\xE1vel quando m\xEDnimo/m\xE1ximo s\xE3o usados). null tira a meta exata. Regra de Ouro: s\xE9rie no m\xE1ximo o "Limite por s\xE9rie" escolhido no app (padr\xE3o 1 por semana). Fam\xEDlia aceita frequ\xEAncia coletiva. Quadro n\xE3o tem meta (sob demanda).'
  ),
  frequencia_maximo: z4.number().int().min(1).max(60).nullable().optional().describe(
    "M\xE1ximo desejado de epis\xF3dios no per\xEDodo (opcional, >= 1). null limpa."
  ),
  frequencia_unidade: z4.enum(UNIDADES_FREQUENCIA).nullable().optional().describe(
    "semana, quinzena (a cada 14 dias, exige frequencia_a_partir_de), mes, bimestre, trimestre ou semestre (blocos fechados a partir de janeiro); sob-demanda (ou null) tira a meta. Sem unidade e com alvo, o app usa semana"
  ),
  frequencia_a_partir_de: dateSchema4.nullable().optional().describe("In\xEDcio da meta (AAAA-MM-DD). S\xF3 vale com meta; obrigat\xF3rio na meta a cada 14 dias, onde marca o in\xEDcio do primeiro ciclo"),
  remover_frequencia: z4.boolean().optional().describe(
    "true limpa frequ\xEAncia (incluindo frequ\xEAncia coletiva da fam\xEDlia) sem apagar a s\xE9rie ou fam\xEDlia."
  ),
  modo_participacao: z4.enum(MODOS_PARTICIPACAO).optional().describe(
    "Como a s\xE9rie participa da grade, independente de situacao: recorrente | alternada | sob-demanda."
  ),
  situacao: z4.enum(SITUACOES_SERIE).optional().describe(
    "Situa\xE7\xE3o operacional independente do modo: ativa | pausada | arquivada. Pausada continua aceitando novas ideias e avisa conflitos de agenda sem cancelar nada."
  ),
  retomar_em: dateSchema4.nullable().optional().describe(
    "Data prevista de retomada de uma s\xE9rie pausada (AAAA-MM-DD). null limpa."
  ),
  acompanhar_continuidade: z4.boolean().optional().describe(
    "Entra na Continuidade da Sa\xFAde. Fam\xEDlia n\xE3o entra; sem frequ\xEAncia definida aparece como pend\xEAncia"
  ),
  legenda_base: z4.string().nullable().optional().describe("Legenda base da s\xE9rie, herdada pelos roteiros dela. null limpa"),
  youtube_titulo_base: z4.string().nullable().optional().describe(
    "T\xEDtulo-base do YouTube longo. Epis\xF3dio novo puxa. Shorts continuam na legenda. null limpa. Quadro vazio herda da s\xE9rie."
  ),
  youtube_descricao_base: z4.string().nullable().optional().describe(
    "Descri\xE7\xE3o-base do YouTube longo, um modelo por s\xE9rie. null limpa. Quadro vazio herda da s\xE9rie."
  ),
  foco_redes: z4.array(z4.string()).nullable().optional().describe(
    "Redes do quadro. Os epis\xF3dios novos nascem nelas quando a temporada n\xE3o escolhe as suas. null ou [] tira o foco. Vale instagram, instagram-video, instagram-carrossel, tiktok, tiktok-video, tiktok-carrossel, youtube, youtube-shorts, blog, outra."
  ),
  fluxo_producao_padrao: z4.enum(["completo", "simplificado"]).optional().describe(
    "Fluxo padr\xE3o dos epis\xF3dios: completo (exige roteiro) ou simplificado (t\xEDtulo/t\xF3picos/anota\xE7\xF5es)."
  ),
  oticas: z4.array(z4.string().min(1)).optional().describe(
    "Ids ou nomes das \xF3ticas editoriais padr\xE3o desta fam\xEDlia/s\xE9rie/quadro. Lista vazia limpa."
  ),
  oticas_heranca: z4.enum(["herdar", "personalizada", "nenhuma"]).optional().describe(
    "Comportamento de heran\xE7a de \xF3ticas: herdar (padr\xE3o), personalizada (substitui o pai) ou nenhuma."
  )
};
function serieColumns(args) {
  const map = {
    nome: "name",
    ativa: "ativa",
    funcao_padrao: "funcao_padrao",
    frequencia: "frequencia_recomendada",
    formato_padrao: "formato_visual_padrao",
    energia_padrao: "energia_padrao",
    motivo_salvar: "motivo_salvar",
    motivo_enviar: "motivo_enviar",
    estrutura_roteiro: "estrutura_roteiro",
    notas: "notes",
    cor: "cor",
    capa_url: "capa_url",
    fluxo_producao_padrao: "fluxo_producao_padrao",
    oticas_heranca: "oticas_heranca"
  };
  const row = {};
  for (const [key, column] of Object.entries(map)) {
    const value = args[key];
    if (value === void 0) continue;
    if (column === "formato_visual_padrao") {
      row[column] = listaDeFormatos(value);
      continue;
    }
    row[column] = typeof value === "string" ? value.trim() || (column === "notes" ? "" : null) : value;
  }
  return row;
}
function estruturaDaSerie(args, id, atual, lookups, limiteDaRegra = LIMITE_REGRA_DE_OURO_PADRAO) {
  const series = lookups.series.map(serieDaLinha).filter((item) => item.id !== id);
  const patch = {};
  const avisosEstrutura = [];
  const parentAtual = typeof atual?.parent_id === "string" && atual.parent_id ? atual.parent_id : null;
  const parentId = args.parent_id === void 0 ? parentAtual : args.parent_id === null || args.parent_id === "" ? null : resolveSerie(lookups, args.parent_id) ?? null;
  const proprio = { ...serieDaLinha(atual ?? { id }), parentId };
  const comPropria = [...series, proprio];
  const tipoAtual = atual ? tipoDaSerie(id, [...series, serieDaLinha(atual)]) : null;
  const tipoGravado = atual ? serieDaLinha(atual).tipoAgrupamento : null;
  const tipo = args.tipo_agrupamento ?? tipoGravado ?? (args.parent_id !== void 0 || !tipoAtual ? tipoSugeridoParaFilho(parentId, comPropria) : tipoAtual);
  const erro = erroDoVinculo(tipo, parentId, id, comPropria);
  if (erro) throw new Error(erro);
  if (args.parent_id !== void 0) patch.parent_id = parentId;
  if (!atual || args.tipo_agrupamento !== void 0 || args.parent_id !== void 0) patch.tipo_agrupamento = tipo;
  const nome = typeof args.nome === "string" ? args.nome : atual?.name;
  if (tipo === "quadro" && parentId && typeof nome === "string" && nomeDeQuadroRepetido(nome, parentId, series, id)) {
    throw new Error(`J\xE1 existe um quadro "${nome.trim()}" nesta s\xE9rie.`);
  }
  const usaAtual = atual?.usa_temporadas === true;
  if (args.usa_temporadas === true && !podeTerTemporadas(tipo)) {
    throw new Error("S\xF3 a s\xE9rie tem temporadas; os quadros usam as da s\xE9rie. Ligue usa_temporadas na s\xE9rie.");
  }
  if (args.usa_temporadas !== void 0) patch.usa_temporadas = args.usa_temporadas;
  else if (usaAtual && !podeTerTemporadas(tipo)) patch.usa_temporadas = false;
  const freqAtual = frequenciaDaLinha(atual ?? {});
  const pedidaFreq = {
    vezes: args.frequencia_vezes,
    minimo: args.frequencia_minimo,
    maximo: args.frequencia_maximo,
    unidade: args.frequencia_unidade,
    a_partir_de: args.frequencia_a_partir_de,
    remover_frequencia: args.remover_frequencia
  };
  const freq = colunasDaFrequencia(pedidaFreq, {
    vezes: freqAtual.vezes,
    minimo: freqAtual.minimo,
    maximo: freqAtual.maximo,
    unidade: freqAtual.unidade,
    aPartirDe: freqAtual.a_partir_de
  }, tipo, limiteDaRegra);
  if (freq && "erro" in freq) throw new Error(freq.erro);
  if (freq) Object.assign(patch, freq.colunas);
  else if (!atual && tipo === "quadro" && args.frequencia === void 0) patch.frequencia_recomendada = "Sob demanda";
  else if (tipo === "familia" && !atual) Object.assign(patch, { frequencia_recomendada: null });
  if (args.modo_participacao !== void 0) {
    patch.estado_editorial = args.modo_participacao;
  }
  if (args.situacao !== void 0) {
    patch.status = args.situacao;
    patch.ativa = args.situacao !== "arquivada";
  }
  if (args.retomar_em !== void 0) {
    patch.retomar_em = args.retomar_em || null;
  }
  const acompanhar = args.acompanhar_continuidade ?? acompanhaNoGeralDaLinha(atual);
  const definida = frequenciaDaLinha({ ...atual ?? {}, ...patch, ...args.frequencia !== void 0 ? { frequencia_recomendada: args.frequencia } : {} }).definida;
  const continuidade = avisoDaContinuidade(acompanhar, tipo, definida);
  if (continuidade.erro && args.acompanhar_continuidade !== void 0) throw new Error(continuidade.erro);
  if (continuidade.aviso && args.acompanhar_continuidade === true) avisosEstrutura.push(continuidade.aviso);
  if (args.acompanhar_continuidade !== void 0) patch.acompanhar_continuidade = args.acompanhar_continuidade;
  if (args.legenda_base !== void 0) {
    patch.legenda_base = typeof args.legenda_base === "string" && args.legenda_base.trim() ? args.legenda_base : null;
  }
  if (args.youtube_titulo_base !== void 0) {
    patch.youtube_titulo_base = typeof args.youtube_titulo_base === "string" && args.youtube_titulo_base.trim() ? args.youtube_titulo_base : null;
  }
  if (args.youtube_descricao_base !== void 0) {
    patch.youtube_descricao_base = typeof args.youtube_descricao_base === "string" && args.youtube_descricao_base.trim() ? args.youtube_descricao_base : null;
  }
  if (args.foco_redes !== void 0) patch.foco_redes = focoDaSerie(args.foco_redes);
  return { patch, avisos: avisosEstrutura };
}
function exigeMigracao(row, column) {
  if (column === "tipo_agrupamento" && row.tipo_agrupamento != null) return MIGRACAO_SERIE_TIPO;
  if (column === "acompanhar_continuidade" && row.acompanhar_continuidade === true) return MIGRACAO_SERIE_CONTINUIDADE;
  if (column === "legenda_base" && row.legenda_base != null) return MIGRACAO_CONTAS;
  if ((column === "youtube_titulo_base" || column === "youtube_descricao_base") && row[column] != null) return "20261123021731_youtube_longo_modelo";
  if (column === "parent_id" && row.parent_id != null) return MIGRACAO_SERIE_TIPO;
  if (column === "foco_redes" && Array.isArray(row.foco_redes) && row.foco_redes.length > 0) return "20261104190000_serie_foco_redes";
  return null;
}
async function gravarSerie(label, payload, run) {
  return writeCompat(label, payload, async (row) => {
    const result = await run(row);
    const migracao = result.error ? exigeMigracao(row, columnAbsence(result.error)?.column) : null;
    if (migracao) return { error: { message: `o banco ainda n\xE3o tem ${columnAbsence(result.error)?.column}. Aplique a migra\xE7\xE3o ${migracao}. Nada foi salvo.` } };
    return result;
  });
}
function estruturaView(row, lookups) {
  const series = lookups.series.map(serieDaLinha);
  const id = String(row.id);
  const lista = series.some((item) => item.id === id) ? series : [...series, serieDaLinha(row)];
  const freq = frequenciaDaLinha(row);
  const estado = {
    estadoEditorial: typeof row.estado_editorial === "string" ? row.estado_editorial : null,
    status: typeof row.status === "string" ? row.status : null,
    ativa: row.ativa !== false,
    retomarEm: typeof row.retomar_em === "string" && row.retomar_em ? row.retomar_em.slice(0, 10) : null
  };
  return {
    tipo: tipoDaSerie(id, lista),
    modo_participacao: modoDaSerie(estado),
    situacao: situacaoDaSerie(estado),
    situacao_efetiva: situacaoEfetiva(estado, todaySaoPaulo()),
    retomar_em: estado.retomarEm ?? null,
    pai: row.parent_id ? { id: row.parent_id, nome: lookups.serieName(row.parent_id) } : null,
    quadros: arvore(id, lista, (filhoId, filhos) => ({ id: filhoId, nome: lookups.serieName(filhoId), ...filhos.length ? { quadros: filhos } : {} })).quadros ?? [],
    usa_temporadas: row.usa_temporadas === true,
    frequencia_minimo: freq.minimo,
    frequencia_vezes: freq.vezes,
    frequencia_maximo: freq.maximo,
    frequencia_detalhada: {
      minimo: freq.minimo,
      vezes: freq.vezes,
      maximo: freq.maximo,
      unidade: freq.unidade,
      a_partir_de: freq.a_partir_de,
      resumo: freq.resumo
    },
    acompanhar_continuidade: acompanhaNoGeralDaLinha(row),
    legenda_base: typeof row.legenda_base === "string" && row.legenda_base.trim() ? row.legenda_base : null,
    youtube_titulo_base: typeof row.youtube_titulo_base === "string" && row.youtube_titulo_base.trim() ? row.youtube_titulo_base : null,
    youtube_descricao_base: typeof row.youtube_descricao_base === "string" && row.youtube_descricao_base.trim() ? row.youtube_descricao_base : null
  };
}
async function verificarConflitosDePausa(session, serieId, retomarEm) {
  const hoje = todaySaoPaulo();
  const { data: contentsData } = await readCompat(
    "conflitos de pausa",
    "id, title, series_id, publish_date, status, content_plataformas(platform_id, publish_date, status)",
    (columns) => session.client.from("contents").select(columns).eq("user_id", session.userId).eq("series_id", serieId).is("deleted_at", null).is("archived_at", null)
  );
  const contents = (contentsData ?? []).map((c) => ({
    id: String(c.id),
    title: typeof c.title === "string" ? c.title : null,
    seriesId: typeof c.series_id === "string" ? c.series_id : null,
    scheduledDate: typeof c.publish_date === "string" ? c.publish_date : null,
    status: typeof c.status === "string" ? c.status : null,
    publications: Array.isArray(c.content_plataformas) ? c.content_plataformas.map((p) => ({
      platformId: typeof p.platform_id === "string" ? p.platform_id : null,
      scheduledDate: typeof p.publish_date === "string" ? p.publish_date : null,
      status: typeof p.status === "string" ? p.status : null
    })) : []
  }));
  return conflitosDePausa(serieId, hoje, retomarEm, contents, []);
}
var percentualSchema = z4.number().int().min(0).max(100).optional();
function lerProporcao(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value;
  const proporcao = {};
  for (const funcao of FUNCOES) {
    const valor = raw[funcao];
    if (typeof valor === "number" && Number.isInteger(valor) && valor >= 0 && valor <= 100) proporcao[funcao] = valor;
  }
  return Object.keys(proporcao).length > 0 ? proporcao : null;
}
function somaDe(proporcao) {
  return proporcao ? Object.values(proporcao).reduce((total, valor) => total + (valor ?? 0), 0) : 0;
}
function viewDaProporcao(proporcao) {
  if (!proporcao) return { distribuicao: null, soma: 0, por_etapa: null };
  const porEtapa = {};
  for (const funcao of FUNCOES) {
    const valor = proporcao[funcao];
    if (valor == null) continue;
    const etapa = FUNIL_DA_FUNCAO[funcao] ?? "fora";
    porEtapa[etapa] = (porEtapa[etapa] ?? 0) + valor;
  }
  return { distribuicao: proporcao, soma: somaDe(proporcao), por_etapa: porEtapa };
}
async function distribuicaoView(session, dataReferencia) {
  const ref = (dataReferencia ?? todaySaoPaulo()).slice(0, 10);
  const [contaRes, vigRes] = await Promise.all([
    session.client.from("editorial_conta").select("proporcao_funcoes").eq("user_id", session.userId).maybeSingle(),
    session.client.from("editorial_vigencia").select("vigente_desde, proporcao_funcoes").eq("user_id", session.userId).lte("vigente_desde", ref).order("vigente_desde", { ascending: true })
  ]);
  if (contaRes.error) return { distribuicao: null, soma: 0, por_etapa: null };
  const vigencias = !vigRes.error && Array.isArray(vigRes.data) ? vigRes.data : [];
  const vigenciaAtiva = vigencias.at(-1) ?? null;
  const proporcaoEfetiva = vigenciaAtiva?.proporcao_funcoes != null ? vigenciaAtiva.proporcao_funcoes : contaRes.data?.proporcao_funcoes;
  return {
    ...viewDaProporcao(lerProporcao(proporcaoEfetiva)),
    vigente_desde: typeof vigenciaAtiva?.vigente_desde === "string" ? vigenciaAtiva.vigente_desde.slice(0, 10) : null
  };
}
function registerEditorial(server) {
  server.registerTool(
    "definir_distribuicao_funcoes",
    {
      title: "Definir propor\xE7\xE3o por fun\xE7\xE3o (funil)",
      description: "Grava a propor\xE7\xE3o fixa de cada fun\xE7\xE3o editorial, em %, para todos os per\xEDodos. Na Sa\xFAde, a meta de cada trecho \xE9 propor\xE7\xE3o \xD7 limite vigente (maior resto, a soma bate com o limite), com a vig\xEAncia e as pausas. A decis\xE3o gravada de um per\xEDodo n\xE3o substitui essa meta. As fun\xE7\xF5es enviadas substituem a propor\xE7\xE3o inteira; fun\xE7\xE3o ausente fica sem propor\xE7\xE3o. A soma deve ser 100. limpar: true apaga a propor\xE7\xE3o.",
      inputSchema: {
        atrair: percentualSchema,
        converter: percentualSchema,
        aprofundar: percentualSchema,
        comunidade: percentualSchema,
        acao: percentualSchema,
        reter: percentualSchema,
        limpar: z4.boolean().optional()
      }
    },
    tool(async (args, session) => {
      const nova = args.limpar === true ? null : lerProporcao(args);
      if (args.limpar !== true && !nova) {
        return json({ ...await distribuicaoView(session), aviso: "Nenhuma fun\xE7\xE3o enviada. Nada foi gravado." });
      }
      const { error } = await session.client.from("editorial_conta").upsert({ user_id: session.userId, proporcao_funcoes: nova, updated_at: nowIso() }, { onConflict: "user_id" });
      if (error) {
        if (/proporcao_funcoes/.test(error.message ?? "")) {
          throw new Error("A propor\xE7\xE3o ainda n\xE3o pode ser salva: aplique a migra\xE7\xE3o 20261016220000_editorial_proporcao_funcoes.");
        }
        throw new Error(`propor\xE7\xE3o por fun\xE7\xE3o: ${error.message}`);
      }
      const soma = somaDe(nova);
      return json({
        ...viewDaProporcao(nova),
        ...nova && soma !== 100 ? { aviso: `A soma est\xE1 em ${soma}%. As metas s\xE3o repartidas sobre esse total; o ideal \xE9 fechar em 100.` } : {}
      });
    })
  );
  server.registerTool(
    "criar_pilar",
    {
      title: "Criar pilar",
      description: "Cria um pilar (tema). Pilar n\xE3o tem frequ\xEAncia nem meta pr\xF3pria: as metas v\xEAm do limite semanal e da propor\xE7\xE3o por fun\xE7\xE3o, e o ritmo das s\xE9ries vem da frequ\xEAncia de cada s\xE9rie.",
      inputSchema: {
        nome: z4.string().min(1),
        descricao: z4.string().optional(),
        cor: colorSchema.optional(),
        plataformas: z4.array(pilarPlataformaSchema).optional()
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      if (lookups.pilares.some((p) => p.nome.trim().toLowerCase() === args.nome.trim().toLowerCase())) {
        throw new Error(`J\xE1 existe um pilar chamado "${args.nome}". Use atualizar_pilar.`);
      }
      const id = newId();
      check("criar pilar", await session.client.from("pilares").insert({
        id,
        user_id: session.userId,
        nome: args.nome.trim(),
        descricao: args.descricao?.trim() ?? "",
        cor: args.cor ?? "#888888",
        ativo: true
      }));
      if (args.plataformas?.length) await mergePilarPlataformas(session, lookups, id, [], args.plataformas);
      invalidateLookups();
      return json(pilarView(await fetchPilar(session, id), await loadLookups(session)));
    })
  );
  server.registerTool(
    "atualizar_pilar",
    {
      title: "Atualizar pilar",
      description: "Edita um pilar. S\xF3 os campos enviados mudam. ativo=false desliga o pilar (sai das regras e seletores; conte\xFAdos ligados continuam). Em plataformas, s\xF3 as redes enviadas mudam, e dentro de cada rede s\xF3 os campos enviados.",
      inputSchema: {
        pilar: z4.string().describe("Nome ou id do pilar"),
        nome: z4.string().min(1).optional(),
        descricao: z4.string().optional(),
        cor: colorSchema.optional(),
        ativo: z4.boolean().optional(),
        plataformas: z4.array(pilarPlataformaSchema).optional()
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const id = resolvePilar(lookups, args.pilar);
      if (!id) throw new Error("Informe o pilar.");
      const current = await fetchPilar(session, id);
      const patch = {};
      if (args.nome !== void 0) patch.nome = args.nome.trim();
      if (args.descricao !== void 0) patch.descricao = args.descricao.trim();
      if (args.cor !== void 0) patch.cor = args.cor;
      if (args.ativo !== void 0) patch.ativo = args.ativo;
      if (Object.keys(patch).length > 0) {
        check("atualizar pilar", await session.client.from("pilares").update({ ...patch, updated_at: nowIso() }).eq("id", id).eq("user_id", session.userId));
      }
      if (args.plataformas?.length) await mergePilarPlataformas(session, lookups, id, current.pilar_plataformas ?? [], args.plataformas);
      invalidateLookups();
      return json(pilarView(await fetchPilar(session, id), await loadLookups(session)));
    })
  );
  server.registerTool(
    "criar_serie",
    {
      title: "Criar s\xE9rie",
      description: "Cria uma s\xE9rie (formato recorrente). Formato, motivos e energia padr\xE3o descrevem a s\xE9rie; formato e energia s\xE3o copiados para os roteiros criados por ela. A estrutura do roteiro fica s\xF3 como refer\xEAncia. pilar_principal \xE9 o pilar que o app mostra; sem a lista pilares, a s\xE9rie fica ligada s\xF3 a ele. Para criar um quadro, envie parent_id com a s\xE9rie (o tipo vira quadro); para uma fam\xEDlia, tipo_agrupamento=familia. Frequ\xEAncia detalhada: frequencia_vezes + frequencia_unidade (semana, quinzena = a cada 14 dias, mes, bimestre, trimestre, semestre, sob-demanda) + frequencia_a_partir_de (obrigat\xF3ria na quinzena). usa_temporadas liga as temporadas (s\xF3 s\xE9rie); legenda_base e hashtags[].legenda guardam a legenda da s\xE9rie e a vers\xE3o por conta.",
      inputSchema: { nome: z4.string().min(1), ...serieFields }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const id = newId();
      const estrutura = estruturaDaSerie(args, id, null, lookups, await limiteDaRegraDeOuroDoUsuario(session));
      if (estrutura.patch.tipo_agrupamento !== "quadro" && lookups.series.some((s) => s.name.trim().toLowerCase() === args.nome.trim().toLowerCase())) {
        throw new Error(`J\xE1 existe uma s\xE9rie chamada "${args.nome}". Use atualizar_serie.`);
      }
      const row = { ...serieColumns(args), ...estrutura.patch };
      if (row.tipo_agrupamento === "quadro" && args.cor === void 0 && row.parent_id) {
        const pai = lookups.series.find((item) => item.id === row.parent_id);
        if (pai?.cor) row.cor = pai.cor;
      }
      if (args.pilar_principal !== void 0) row.pilar_principal_id = idDoPilar(lookups, args.pilar_principal);
      else if (args.pilares?.length) row.pilar_principal_id = idDoPilar(lookups, args.pilares[0]);
      const ignorados = await gravarSerie("criar s\xE9rie", {
        template: "",
        notes: "",
        ativa: args.situacao === "arquivada" ? false : true,
        ...row,
        id,
        user_id: session.userId
      }, (payload) => session.client.from("series").insert(payload));
      if (args.acompanhar_continuidade !== void 0) await sincronizarAcompanhamentoGeral(session, id, args.acompanhar_continuidade);
      if (args.pilar_principal !== void 0 && args.pilares === void 0) {
        const principal = idDoPilar(lookups, args.pilar_principal);
        await replaceSeriePilares(session, lookups, id, principal ? [principal] : []);
      } else if (args.pilares !== void 0) {
        await replaceSeriePilares(session, lookups, id, args.pilares);
      }
      if (args.hashtags?.length) await mergeSerieHashtags(session, lookups, id, [], args.hashtags);
      if (args.oticas !== void 0) {
        const otRes = await session.client.from("oticas").select("id, nome").eq("user_id", session.userId);
        const listaOt = otRes.data ?? [];
        const otIds = args.oticas.map((v) => listaOt.find((o) => o.id === v || String(o.nome ?? "").toLowerCase() === v.trim().toLowerCase())?.id).filter((x) => Boolean(x));
        await session.client.from("serie_oticas").delete().eq("serie_id", id);
        if (otIds.length > 0) {
          await session.client.from("serie_oticas").upsert(otIds.map((otica_id) => ({ serie_id: id, otica_id })), { onConflict: "serie_id,otica_id" });
        }
      }
      invalidateLookups();
      return json({
        ...serieView(await fetchSerie(session, id), await loadLookups(session)),
        ...avisos(ignorados),
        ...estrutura.avisos.length ? { avisos_estrutura: estrutura.avisos } : {}
      });
    })
  );
  server.registerTool(
    "atualizar_serie",
    {
      title: "Atualizar s\xE9rie",
      description: "Edita uma s\xE9rie. S\xF3 os campos enviados mudam; null limpa. ativa=false desliga a s\xE9rie (conte\xFAdos ligados continuam). pilares substitui a lista e, se pilar_principal n\xE3o vier, o primeiro vira o principal. pilar_principal sem pilares deixa a s\xE9rie ligada s\xF3 a esse pilar. hashtags muda s\xF3 as redes enviadas (hashtags e legenda por conta). parent_id muda o pai (quadro dentro de s\xE9rie, s\xE9rie dentro de fam\xEDlia), sem ciclo. Frequ\xEAncia: frequencia_vezes/frequencia_unidade/frequencia_a_partir_de; frequencia_unidade=sob-demanda tira a meta. N\xE3o apaga s\xE9rie nem conte\xFAdos; para mover epis\xF3dios use mover_episodios.",
      inputSchema: {
        serie: z4.string().describe("Nome ou id da s\xE9rie"),
        nome: z4.string().min(1).optional(),
        ativa: z4.boolean().optional(),
        ...serieFields
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const id = resolveSerie(lookups, args.serie);
      if (!id) throw new Error("Informe a s\xE9rie.");
      const atual = await fetchSerie(session, id);
      const estrutura = estruturaDaSerie(args, id, atual, lookups, await limiteDaRegraDeOuroDoUsuario(session));
      const patch = { ...serieColumns(args), ...estrutura.patch };
      if (args.pilar_principal !== void 0) patch.pilar_principal_id = idDoPilar(lookups, args.pilar_principal);
      else if (args.pilares !== void 0) patch.pilar_principal_id = idDoPilar(lookups, args.pilares[0]);
      let ignorados = [];
      if (Object.keys(patch).length > 0) {
        ignorados = await gravarSerie("atualizar s\xE9rie", { ...patch, updated_at: nowIso() }, (row) => session.client.from("series").update(row).eq("id", id).eq("user_id", session.userId));
      }
      if (args.acompanhar_continuidade !== void 0) await sincronizarAcompanhamentoGeral(session, id, args.acompanhar_continuidade);
      if (args.pilar_principal !== void 0 && args.pilares === void 0) {
        const principal = idDoPilar(lookups, args.pilar_principal);
        await replaceSeriePilares(session, lookups, id, principal ? [principal] : []);
      } else if (args.pilares !== void 0) {
        await replaceSeriePilares(session, lookups, id, args.pilares);
      }
      if (args.hashtags?.length) await mergeSerieHashtags(session, lookups, id, atual.serie_plataformas ?? [], args.hashtags);
      if (args.oticas !== void 0) {
        const otRes = await session.client.from("oticas").select("id, nome").eq("user_id", session.userId);
        const listaOt = otRes.data ?? [];
        const otIds = args.oticas.map((v) => listaOt.find((o) => o.id === v || String(o.nome ?? "").toLowerCase() === v.trim().toLowerCase())?.id).filter((x) => Boolean(x));
        await session.client.from("serie_oticas").delete().eq("serie_id", id);
        if (otIds.length > 0) {
          await session.client.from("serie_oticas").upsert(otIds.map((otica_id) => ({ serie_id: id, otica_id })), { onConflict: "serie_id,otica_id" });
        }
      }
      invalidateLookups();
      const atualizada = await fetchSerie(session, id);
      const conflitosPausa = args.situacao === "pausada" ? await verificarConflitosDePausa(session, id, (args.retomar_em !== void 0 ? args.retomar_em : atualizada.retomar_em) ?? null) : [];
      return json({
        ...serieView(atualizada, await loadLookups(session)),
        ...avisos(ignorados),
        ...estrutura.avisos.length ? { avisos_estrutura: estrutura.avisos } : {},
        ...conflitosPausa.length ? { conflitos_de_pausa: conflitosPausa } : {}
      });
    })
  );
}

// src/tools/temporadas.ts
var FOCO_REDES = "instagram, instagram-video, instagram-carrossel, tiktok, tiktok-video, tiktok-carrossel, youtube (v\xEDdeo longo), youtube-shorts, blog, outra";
function lerFoco(value) {
  if (value === null) return [];
  const foco = normalizarRedesPostIt(value);
  const pedidos = [...new Set(value.map((item) => item.trim().toLowerCase()).filter(Boolean))];
  const conhecidos = new Set(foco);
  const estranhos = pedidos.filter((item) => !conhecidos.has(item));
  if (estranhos.length > 0) throw new Error(`Rede desconhecida em foco_redes: ${estranhos.join(", ")}. Vale ${FOCO_REDES}.`);
  return foco;
}
var idsSchema = z5.array(z5.string().min(1)).min(1).max(200);
function tabelaAusente2(error, nome) {
  if (!error) return false;
  const message2 = error.message?.toLowerCase() ?? "";
  return (message2.includes("does not exist") || message2.includes("schema cache") || message2.includes("could not find")) && message2.includes(nome);
}
async function carregarTemporadas(session) {
  try {
    const { data } = await readCompat("temporadas", "id, user_id, serie_id, nome, descricao, foco_redes, created_at", (columns) => session.client.from("temporadas").select(columns).eq("user_id", session.userId));
    const linhas = data ?? [];
    const [acompanhamentos, metas] = linhas.length === 0 ? [null, null] : await Promise.all([
      session.client.from("serie_acompanhamento").select("temporada_id, escopo, ativo, ritmo_proprio").eq("user_id", session.userId).eq("escopo", "temporada"),
      readCompat("serie_meta", "temporada_id, vezes, minimo, maximo, unidade, a_partir_de", (columns) => session.client.from("serie_meta").select(columns).eq("user_id", session.userId).not("temporada_id", "is", null)).then((r) => ({ data: r.data, error: null })).catch(() => ({ data: [], error: { message: "indisponivel" } }))
    ]);
    const acomp = !acompanhamentos || acompanhamentos.error ? [] : acompanhamentos.data ?? [];
    const meta = !metas || metas.error ? [] : metas.data ?? [];
    const itens = linhas.map((row) => {
      const onda = ondaDasLinhas(String(row.id), acomp, meta);
      const metaRow = meta.find((m) => m.temporada_id != null && String(m.temporada_id) === String(row.id));
      const minimo = typeof metaRow?.minimo === "number" && metaRow.minimo > 0 ? metaRow.minimo : null;
      const maximo = typeof metaRow?.maximo === "number" && metaRow.maximo > 0 ? metaRow.maximo : null;
      const unidade = onda.frequenciaUnidade ?? (ehUnidadeDaMeta2(metaRow?.unidade) ? metaRow.unidade : null);
      const aPartirDe = onda.frequenciaAPartirDe ?? (typeof metaRow?.a_partir_de === "string" && metaRow.a_partir_de ? metaRow.a_partir_de.slice(0, 10) : null);
      return temporadaDaLinha({
        ...row,
        acompanhar: onda.acompanhar,
        ritmo_proprio: onda.ritmoProprio,
        frequencia_vezes: onda.frequenciaVezes,
        frequencia_minimo: minimo,
        frequencia_maximo: maximo,
        frequencia_unidade: unidade,
        frequencia_a_partir_de: aPartirDe
      });
    });
    return { itens, ausente: false };
  } catch (error) {
    if (tabelaAusente2({ message: error.message }, "temporadas")) return { itens: [], ausente: true };
    throw error;
  }
}
function seriesNo(lookups) {
  return lookups.series.map(serieDaLinha);
}
function serieDasTemporadas(serieId, series) {
  const serie = series.find((item) => item.id === serieId);
  if (!serie) throw new Error(`S\xE9rie n\xE3o encontrada: ${serieId}`);
  const tipo = tipoDaSerie(serie.id, series);
  if (tipo === "serie") return serie;
  if (tipo === "quadro") {
    const escopo = escopoDe(serie.id, series);
    const pai = escopo ?? series.find((item) => item.id === serie.parentId);
    if (pai) return pai;
  }
  throw new Error("Temporadas ficam numa s\xE9rie (os quadros usam as da s\xE9rie). Fam\xEDlia n\xE3o tem temporadas.");
}
function raizDaOrdem(serieId, series) {
  const serie = series.find((item) => item.id === serieId);
  if (!serie) throw new Error(`S\xE9rie n\xE3o encontrada: ${serieId}`);
  const tipo = tipoDaSerie(serie.id, series);
  if (tipo === "familia") throw new Error("Escolha uma s\xE9rie (a ordem e os quadros s\xE3o por s\xE9rie, n\xE3o por fam\xEDlia).");
  if (tipo === "serie") return serie;
  let cursor = serie.parentId ? series.find((item) => item.id === serie.parentId) : void 0;
  const vistos = /* @__PURE__ */ new Set();
  while (cursor && !vistos.has(cursor.id)) {
    vistos.add(cursor.id);
    if (tipoDaSerie(cursor.id, series) !== "quadro") return cursor;
    cursor = cursor.parentId ? series.find((item) => item.id === cursor.parentId) : void 0;
  }
  return serie;
}
var EPISODIO_COLUMNS = "id, title, series_id, temporada_id, ordem_episodio, pilar_id, pilar_origem, funcao, funcao_origem, classificacao_congelada_em, created_at, archived_at, deleted_at";
async function carregarEpisodios(session, serieIds) {
  const result = await readCompat("epis\xF3dios", EPISODIO_COLUMNS, (columns) => session.client.from("contents").select(columns).eq("user_id", session.userId).is("deleted_at", null).in("series_id", serieIds));
  const omitidas = result.omitidas.map((item) => item.split(".").pop());
  return {
    episodios: (result.data ?? []).map(episodioDaLinha),
    ordemDisponivel: !omitidas.includes("ordem_episodio"),
    temporadaDisponivel: !omitidas.includes("temporada_id")
  };
}
async function chamarMoverEpisodios(session, itens, ordem) {
  const { error } = await session.client.rpc("mover_episodios", { p_itens: itens.map(itemDoRpc), p_ordem: ordem });
  if (!error) return;
  if (["PGRST202", "42883"].includes(error.code ?? "")) {
    throw new Error(`O banco ainda n\xE3o tem a opera\xE7\xE3o mover_episodios. Aplique a migra\xE7\xE3o ${MIGRACAO_MOVER_EPISODIOS}. Nada foi alterado.`);
  }
  throw new Error(`mover epis\xF3dios: ${error.message}. Nada foi alterado (a opera\xE7\xE3o \xE9 tudo ou nada).`);
}
function temporadaView(temporada, episodios) {
  return {
    id: temporada.id,
    nome: temporada.nome,
    descricao: temporada.descricao ?? null,
    foco_redes: temporada.focoRedes ?? [],
    serie_id: temporada.serieId,
    acompanhar: temporada.acompanhar === true,
    ritmo_proprio: ritmoProprioDaOnda(temporada),
    frequencia_minimo: temporada.frequenciaMinimo ?? null,
    frequencia_vezes: temporada.frequenciaVezes ?? null,
    frequencia_maximo: temporada.frequenciaMaximo ?? null,
    frequencia_unidade: temporada.frequenciaUnidade ?? null,
    frequencia_a_partir_de: temporada.frequenciaAPartirDe ?? null,
    ...episodios === null ? {} : { episodios }
  };
}
async function contarPorTemporada(session, ids) {
  const contagem = /* @__PURE__ */ new Map();
  if (ids.length === 0) return contagem;
  const { data, error } = await session.client.from("contents").select("temporada_id").eq("user_id", session.userId).is("deleted_at", null).in("temporada_id", ids);
  if (error) return contagem;
  for (const row of data ?? []) contagem.set(row.temporada_id, (contagem.get(row.temporada_id) ?? 0) + 1);
  return contagem;
}
function semTabela() {
  throw new Error("O banco ainda n\xE3o tem a tabela de temporadas (migration pendente).");
}
var MIGRACAO_ONDA = "20261104200000_temporada_acompanhamento";
var camposDaOnda = {
  acompanhar: z5.boolean().optional().describe("Liga o acompanhamento isolado desta temporada na Sa\xFAde."),
  ritmo_proprio: z5.boolean().optional().describe("Com meta, a wave anda no pr\xF3prio ritmo e os epis\xF3dios dela saem da conta da s\xE9rie (padr\xE3o: ligado). false mant\xE9m os epis\xF3dios contando tamb\xE9m na s\xE9rie."),
  frequencia_minimo: z5.number().int().min(1).max(60).nullable().optional().describe("M\xEDnimo desejado de epis\xF3dios no per\xEDodo (opcional, >= 1). null limpa."),
  frequencia_vezes: z5.number().int().min(1).max(60).nullable().optional().describe(
    'Quantidade alvo da meta (anul\xE1vel quando m\xEDnimo/m\xE1ximo s\xE3o usados). null tira a meta exata. Regra de Ouro: a wave segue o "Limite por s\xE9rie" escolhido no app (padr\xE3o 1 por semana).'
  ),
  frequencia_maximo: z5.number().int().min(1).max(60).nullable().optional().describe("M\xE1ximo desejado de epis\xF3dios no per\xEDodo (opcional, >= 1). null limpa."),
  frequencia_unidade: z5.enum(VALORES_UNIDADE).nullable().optional().describe("Per\xEDodo da meta. quinzena = ciclo de 14 dias. bimestre, trimestre e semestre s\xE3o blocos fechados a partir de janeiro"),
  frequencia_a_partir_de: z5.string().nullable().optional().describe("Data de in\xEDcio da meta, yyyy-MM-dd")
};
function metaDaOnda(args, atual, limiteDaRegra) {
  const minimo = args.frequencia_minimo === void 0 ? atual?.frequenciaMinimo ?? null : args.frequencia_minimo;
  const vezes = args.frequencia_vezes === void 0 ? atual?.frequenciaVezes ?? null : args.frequencia_vezes;
  const maximo = args.frequencia_maximo === void 0 ? atual?.frequenciaMaximo ?? null : args.frequencia_maximo;
  const unidade = args.frequencia_unidade === void 0 ? atual?.frequenciaUnidade ?? null : args.frequencia_unidade;
  const inicio = args.frequencia_a_partir_de === void 0 ? atual?.frequenciaAPartirDe ?? null : args.frequencia_a_partir_de;
  if (minimo !== null && maximo !== null && minimo > maximo) {
    throw new Error("frequencia_minimo n\xE3o pode ser maior que frequencia_maximo.");
  }
  if (minimo !== null && vezes !== null && minimo > vezes) {
    throw new Error("frequencia_minimo n\xE3o pode ser maior que frequencia_vezes.");
  }
  if (maximo !== null && vezes !== null && vezes > maximo) {
    throw new Error("frequencia_vezes n\xE3o pode ser maior que frequencia_maximo.");
  }
  const temFaixaSemVezes = vezes === null && (minimo !== null || maximo !== null);
  let gravadaVezes;
  let gravadaUnidade;
  let gravadaAPartirDe;
  if (temFaixaSemVezes) {
    const unidadeValida = ehUnidadeDaMeta2(unidade) ? unidade : null;
    if (!unidadeValida) throw new Error("Escolha o per\xEDodo da meta (frequencia_unidade).");
    const refRegra = maximo ?? minimo ?? 1;
    const erroRegra = erroDaRegraDeOuro(refRegra, unidadeValida, limiteDaRegra);
    if (erroRegra) throw new Error(erroRegra);
    gravadaVezes = null;
    gravadaUnidade = unidadeValida;
    gravadaAPartirDe = inicio && /^\d{4}-\d{2}-\d{2}$/.test(inicio) ? inicio : null;
  } else {
    const gravada = frequenciaParaGravar({ vezes, unidade, aPartirDe: inicio, tipo: "temporada", unidadesDaRegra: limiteDaRegra });
    if ("erro" in gravada) throw new Error(gravada.erro);
    if (gravada.vezes !== null && maximo !== null && gravada.unidade) {
      const erroRegraMax = erroDaRegraDeOuro(maximo, gravada.unidade, limiteDaRegra);
      if (erroRegraMax) throw new Error(erroRegraMax);
    }
    gravadaVezes = gravada.vezes;
    gravadaUnidade = gravada.unidade;
    gravadaAPartirDe = gravada.aPartirDe;
  }
  const semMeta = gravadaVezes === null && minimo === null && maximo === null;
  return {
    acompanhar: args.acompanhar === void 0 ? atual?.acompanhar === true : args.acompanhar,
    ritmo_proprio: args.ritmo_proprio === void 0 ? atual?.ritmoProprio !== false : args.ritmo_proprio,
    frequencia_minimo: semMeta ? null : minimo,
    frequencia_vezes: gravadaVezes,
    frequencia_maximo: semMeta ? null : maximo,
    frequencia_unidade: semMeta ? null : gravadaUnidade,
    frequencia_a_partir_de: semMeta ? null : gravadaAPartirDe
  };
}
async function gravarOnda(session, temporadaId, serieId, onda) {
  const { acompanhamento: acompBase, meta: metaBase } = linhasDaOnda({
    id: temporadaId,
    userId: session.userId,
    serieId,
    acompanhar: onda.acompanhar,
    ritmoProprio: onda.ritmo_proprio,
    frequenciaVezes: onda.frequencia_vezes,
    frequenciaUnidade: onda.frequencia_unidade,
    frequenciaAPartirDe: onda.frequencia_a_partir_de
  });
  const temAlvo = onda.frequencia_vezes != null || onda.frequencia_minimo != null || onda.frequencia_maximo != null;
  const meta = metaBase ? {
    ...metaBase,
    ...onda.frequencia_minimo != null ? { minimo: onda.frequencia_minimo } : {},
    ...onda.frequencia_maximo != null ? { maximo: onda.frequencia_maximo } : {}
  } : temAlvo && onda.frequencia_unidade ? {
    user_id: session.userId,
    serie_id: serieId,
    temporada_id: temporadaId,
    platform_id: null,
    formato: null,
    vezes: onda.frequencia_vezes,
    minimo: onda.frequencia_minimo,
    maximo: onda.frequencia_maximo,
    unidade: onda.frequencia_unidade,
    a_partir_de: onda.frequencia_a_partir_de || null
  } : null;
  const acompanhamento = acompBase ?? (meta ? {
    user_id: session.userId,
    serie_id: serieId,
    escopo: "temporada",
    temporada_id: temporadaId,
    platform_id: null,
    formato: null,
    ativo: onda.acompanhar === true,
    ritmo_proprio: onda.ritmo_proprio !== false
  } : null);
  const pediu = Boolean(acompanhamento || meta);
  const semColuna = (message2 = "") => /temporada_id|ritmo_proprio/.test(message2) && /does not exist|schema cache|could not find/i.test(message2);
  const migracao = () => new Error(`Para acompanhar a temporada \xE0 parte, aplique a migra\xE7\xE3o ${MIGRACAO_ONDA}.`);
  const removidoA = await session.client.from("serie_acompanhamento").delete().eq("user_id", session.userId).eq("temporada_id", temporadaId);
  if (removidoA.error) {
    if (semColuna(removidoA.error.message)) {
      if (pediu) throw migracao();
      return;
    }
    throw new Error(`serie_acompanhamento: ${removidoA.error.message}`);
  }
  const removidoM = await session.client.from("serie_meta").delete().eq("user_id", session.userId).eq("temporada_id", temporadaId);
  if (removidoM.error) throw new Error(`serie_meta: ${removidoM.error.message}`);
  if (acompanhamento) {
    const { error } = await session.client.from("serie_acompanhamento").insert(acompanhamento);
    if (error) throw semColuna(error.message) ? migracao() : new Error(`serie_acompanhamento: ${error.message}`);
  }
  if (meta) {
    await writeCompat("serie_meta", meta, (row) => session.client.from("serie_meta").insert(row));
  }
}
function registerTemporadas(server) {
  server.registerTool(
    "listar_temporadas",
    {
      title: "Listar temporadas",
      description: 'Lista as temporadas de uma s\xE9rie (num quadro, as da s\xE9rie dele), na ordem do app (por nome), com quantos epis\xF3dios cada uma tem. Temporada n\xE3o tem n\xFAmero pr\xF3prio: a ordem \xE9 pelo nome (ex.: "Temporada 1", "Temporada 2").',
      inputSchema: { serie: z5.string().min(1).describe("Nome ou id da s\xE9rie ou do quadro") },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const series = seriesNo(lookups);
      const alvo = serieDasTemporadas(resolveSerie(lookups, args.serie), series);
      const temporadas = await carregarTemporadas(session);
      if (temporadas.ausente) return json({ serie: alvo.name, usa_temporadas: alvo.usaTemporadas, itens: [], colunas_ausentes_no_banco: ["temporadas"] });
      const lista = temporadasDoEscopo(alvo.id, temporadas.itens);
      const contagem = await contarPorTemporada(session, lista.map((item) => item.id));
      return json({
        serie: { id: alvo.id, nome: alvo.name },
        usa_temporadas: alvo.usaTemporadas,
        itens: lista.map((item) => temporadaView(item, contagem.get(item.id) ?? 0))
      });
    })
  );
  server.registerTool(
    "criar_temporada",
    {
      title: "Criar temporada",
      description: "Cria uma temporada numa s\xE9rie (num quadro, vai para a s\xE9rie dele; os quadros usam as temporadas da s\xE9rie). Nome repetido na mesma s\xE9rie n\xE3o vale. Como no app, a primeira temporada liga usa_temporadas na s\xE9rie. foco_redes \xE9 opcional: vazio s\xF3 agrupa epis\xF3dios de qualquer quadro, sem ordem. Com redes, a temporada cobre esse grupo (ex.: instagram, tiktok e youtube-shorts; ou s\xF3 youtube para v\xEDdeo longo).",
      inputSchema: {
        serie: z5.string().min(1).describe("Nome ou id da s\xE9rie ou do quadro"),
        nome: z5.string().min(1),
        descricao: z5.string().nullable().optional(),
        foco_redes: z5.array(z5.string()).optional().describe(`Redes desta temporada. ${FOCO_REDES}`),
        ...camposDaOnda
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const series = seriesNo(lookups);
      const alvo = serieDasTemporadas(resolveSerie(lookups, args.serie), series);
      const temporadas = await carregarTemporadas(session);
      if (temporadas.ausente) semTabela();
      const nome = args.nome.trim();
      if (acharTemporadaPorNome(alvo.id, nome, temporadas.itens)) throw new Error(`J\xE1 existe a temporada "${nome}" em ${alvo.name}.`);
      const id = newId();
      const descricao = args.descricao?.trim() || null;
      const focoRedes = lerFoco(args.foco_redes ?? []);
      const onda = metaDaOnda(args, void 0, await limiteDaRegraDeOuroDoUsuario(session));
      const gravados = await writeCompat("criar temporada", {
        id,
        user_id: session.userId,
        serie_id: alvo.id,
        nome,
        descricao,
        foco_redes: focoRedes
      }, (row) => session.client.from("temporadas").insert(row));
      await gravarOnda(session, id, alvo.id, onda);
      const avisos2 = [];
      if (gravados.includes("foco_redes") && focoRedes.length > 0) avisos2.push("O banco ainda n\xE3o tem foco_redes: as redes da temporada n\xE3o foram gravadas.");
      if (!alvo.usaTemporadas) {
        const ignorados = await writeCompat("ligar temporadas na s\xE9rie", { usa_temporadas: true, updated_at: nowIso() }, (row) => session.client.from("series").update(row).eq("id", alvo.id).eq("user_id", session.userId));
        if (ignorados.includes("usa_temporadas")) avisos2.push("O banco ainda n\xE3o tem usa_temporadas: a s\xE9rie n\xE3o foi marcada.");
        invalidateLookups();
      }
      return json({
        criada: temporadaView({
          id,
          userId: session.userId,
          serieId: alvo.id,
          nome,
          descricao,
          focoRedes: gravados.includes("foco_redes") ? [] : focoRedes,
          acompanhar: onda.acompanhar,
          ritmoProprio: onda.ritmo_proprio,
          frequenciaMinimo: onda.frequencia_minimo,
          frequenciaVezes: onda.frequencia_vezes,
          frequenciaMaximo: onda.frequencia_maximo,
          frequenciaUnidade: onda.frequencia_unidade,
          frequenciaAPartirDe: onda.frequencia_a_partir_de,
          createdAt: nowIso()
        }, 0),
        serie: alvo.name,
        ...avisos2.length ? { avisos: avisos2 } : {}
      });
    })
  );
  server.registerTool(
    "atualizar_temporada",
    {
      title: "Atualizar temporada",
      description: "Renomeia uma temporada, muda a descri\xE7\xE3o, o foco de redes ou a meta da wave (acompanhar, quantidade, per\xEDodo e data de in\xEDcio). Nome repetido na mesma s\xE9rie n\xE3o vale. Os epis\xF3dios n\xE3o mudam. foco_redes null tira o foco.",
      inputSchema: {
        temporada: z5.string().min(1).describe("Id da temporada (ou o nome, junto com serie)"),
        serie: z5.string().optional().describe("Nome ou id da s\xE9rie, para achar a temporada pelo nome"),
        nome: z5.string().min(1).optional(),
        descricao: z5.string().nullable().optional(),
        foco_redes: z5.array(z5.string()).nullable().optional().describe(`Redes desta temporada, ou null para tirar. ${FOCO_REDES}`),
        ...camposDaOnda
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const temporadas = await carregarTemporadas(session);
      if (temporadas.ausente) semTabela();
      const escopoId = args.serie ? serieDasTemporadas(resolveSerie(lookups, args.serie), seriesNo(lookups)).id : null;
      const atual = resolverTemporada(args.temporada, escopoId, temporadas.itens);
      if (!atual) throw new Error(`Temporada n\xE3o encontrada: ${args.temporada}`);
      const mexeNaOnda = args.acompanhar !== void 0 || args.ritmo_proprio !== void 0 || args.frequencia_minimo !== void 0 || args.frequencia_vezes !== void 0 || args.frequencia_maximo !== void 0 || args.frequencia_unidade !== void 0 || args.frequencia_a_partir_de !== void 0;
      if (args.nome === void 0 && args.descricao === void 0 && args.foco_redes === void 0 && !mexeNaOnda) throw new Error("Nenhum campo para atualizar.");
      const nome = args.nome?.trim() ?? atual.nome;
      const repetida = acharTemporadaPorNome(atual.serieId, nome, temporadas.itens);
      if (repetida && repetida.id !== atual.id) throw new Error(`J\xE1 existe a temporada "${nome}" nesta s\xE9rie.`);
      const descricao = args.descricao === void 0 ? atual.descricao ?? null : args.descricao?.trim() || null;
      const focoRedes = args.foco_redes === void 0 ? [...atual.focoRedes ?? []] : lerFoco(args.foco_redes);
      const onda = mexeNaOnda ? metaDaOnda(args, atual, await limiteDaRegraDeOuroDoUsuario(session)) : null;
      await writeCompat("atualizar temporada", { nome, descricao, foco_redes: focoRedes }, (row) => session.client.from("temporadas").update(row).eq("id", atual.id).eq("user_id", session.userId));
      if (onda) await gravarOnda(session, atual.id, atual.serieId, onda);
      return json({ atualizada: temporadaView({
        ...atual,
        nome,
        descricao,
        focoRedes,
        ...onda ? {
          acompanhar: onda.acompanhar,
          ritmoProprio: onda.ritmo_proprio,
          frequenciaMinimo: onda.frequencia_minimo,
          frequenciaVezes: onda.frequencia_vezes,
          frequenciaMaximo: onda.frequencia_maximo,
          frequenciaUnidade: onda.frequencia_unidade,
          frequenciaAPartirDe: onda.frequencia_a_partir_de
        } : {}
      }, null) });
    })
  );
  server.registerTool(
    "remover_temporada",
    {
      title: "Remover temporada",
      description: "Exclui uma temporada sem apagar roteiro, como no app: primeiro os epis\xF3dios dela v\xE3o para mover_para (outra temporada da mesma s\xE9rie, ou null = sem temporada) numa opera\xE7\xE3o tudo ou nada; s\xF3 depois a temporada \xE9 exclu\xEDda. Roteiro, quadro, legendas, contas, datas e etapa n\xE3o mudam.",
      inputSchema: {
        temporada: z5.string().min(1).describe("Id da temporada (ou o nome, junto com serie)"),
        serie: z5.string().optional(),
        mover_para: z5.string().nullable().optional().describe("Id ou nome de outra temporada da mesma s\xE9rie; null ou vazio = sem temporada")
      },
      annotations: { destructiveHint: true }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const temporadas = await carregarTemporadas(session);
      if (temporadas.ausente) semTabela();
      const escopoId = args.serie ? serieDasTemporadas(resolveSerie(lookups, args.serie), seriesNo(lookups)).id : null;
      const alvo = resolverTemporada(args.temporada, escopoId, temporadas.itens);
      if (!alvo) throw new Error(`Temporada n\xE3o encontrada: ${args.temporada}`);
      let destino = null;
      if (args.mover_para) {
        destino = resolverTemporada(args.mover_para, alvo.serieId, temporadas.itens);
        if (!destino || destino.serieId !== alvo.serieId || destino.id === alvo.id) {
          throw new Error("mover_para precisa ser outra temporada da mesma s\xE9rie (ou null para deixar sem temporada).");
        }
      }
      const { data, error } = await session.client.from("contents").select(EPISODIO_COLUMNS).eq("user_id", session.userId).is("deleted_at", null).eq("temporada_id", alvo.id);
      if (error) throw new Error(`epis\xF3dios da temporada: ${error.message}`);
      const episodios = (data ?? []).map(episodioDaLinha);
      const mudam = episodios.map((item) => ({ ...item, temporadaId: destino?.id ?? null }));
      if (mudam.length > 0) await chamarMoverEpisodios(session, mudam, null);
      const removed = await session.client.from("temporadas").delete().eq("id", alvo.id).eq("user_id", session.userId).select("id");
      if (removed.error || !removed.data?.length) {
        throw new Error(mudam.length > 0 ? "Os epis\xF3dios j\xE1 foram movidos, mas n\xE3o foi poss\xEDvel excluir a temporada. Tente excluir de novo." : `N\xE3o foi poss\xEDvel excluir a temporada${removed.error ? `: ${removed.error.message}` : ""}.`);
      }
      return json({
        removida: { id: alvo.id, nome: alvo.nome },
        episodios_movidos: mudam.length,
        para: destino ? destino.nome : "Sem temporada"
      });
    })
  );
  server.registerTool(
    "mover_episodios",
    {
      title: "Mover e reordenar epis\xF3dios",
      description: 'Move epis\xF3dios de uma s\xE9rie entre quadros e temporadas e/ou muda a ordem, numa opera\xE7\xE3o s\xF3 do banco (tudo ou nada), como o app. quadro: id ou nome de um quadro ativo da s\xE9rie, ou null/"" para deixar direto na s\xE9rie. temporada: id ou nome de uma temporada da s\xE9rie; null tira da temporada. Ao mudar de quadro, s\xF3 pilar e objetivo herdados passam a vir do destino (escolha manual e publicados ficam); a temporada continua se ainda valer, sen\xE3o sai (vem avisado). Quem muda de quadro vai para o fim da ordem. ordem: ids na nova sequ\xEAncia (todos os epis\xF3dios da s\xE9rie, ou s\xF3 alguns: eles trocam de lugar entre si). Roteiro, legendas, contas, datas e etapa n\xE3o mudam. Nada \xE9 apagado.',
      inputSchema: {
        serie: z5.string().min(1).describe("Nome ou id da s\xE9rie (num quadro, vale a s\xE9rie dele)"),
        episodios: idsSchema.optional().describe("Ids dos epis\xF3dios a mover de quadro ou temporada"),
        quadro: z5.string().nullable().optional(),
        temporada: z5.string().nullable().optional(),
        ordem: idsSchema.optional().describe('Ids na nova ordem. Reordenar n\xE3o mexe em "Editados por \xFAltimo"')
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const series = seriesNo(lookups);
      const raiz = raizDaOrdem(resolveSerie(lookups, args.serie), series);
      const subarvore = [...idsDaSubarvore(raiz.id, series)];
      const carregados = await carregarEpisodios(session, subarvore);
      const escopo = episodiosDaSerie(raiz.id, series, carregados.episodios);
      const porId = new Map(escopo.map((item) => [item.id, item]));
      const mexeEstrutura = args.quadro !== void 0 || args.temporada !== void 0;
      if (mexeEstrutura && !args.episodios?.length) throw new Error("Informe os epis\xF3dios a mover.");
      if (args.episodios?.length && !mexeEstrutura) throw new Error("Informe quadro e/ou temporada de destino (ou use s\xF3 ordem para reordenar).");
      if (!mexeEstrutura && !args.ordem?.length) throw new Error("Nada para fazer: informe episodios + quadro/temporada, ou ordem.");
      const selecionados = [];
      for (const id of args.episodios ?? []) {
        const item = porId.get(id);
        if (!item) throw new Error(`Epis\xF3dio fora desta s\xE9rie, arquivado ou na lixeira: ${id}`);
        if (!selecionados.some((outro) => outro.id === id)) selecionados.push(item);
      }
      let quadroId;
      if (args.quadro !== void 0) {
        quadroId = args.quadro === null || args.quadro === "" ? raiz.id : resolveSerie(lookups, args.quadro);
        if (!destinosDeQuadro(raiz.id, series).includes(quadroId)) {
          throw new Error("Destino precisa ser um quadro ativo desta s\xE9rie, ou null para deixar direto na s\xE9rie.");
        }
      }
      const temporadas = mexeEstrutura ? await carregarTemporadas(session) : { itens: [], ausente: false };
      if (args.temporada !== void 0 && !carregados.temporadaDisponivel) {
        throw new Error("O banco ainda n\xE3o tem a coluna de temporada nos conte\xFAdos (migration pendente).");
      }
      let temporada = "manter";
      if (args.temporada === null || args.temporada === "") temporada = "nenhuma";
      else if (args.temporada) {
        if (temporadas.ausente) semTabela();
        const escopoTemporada = escopoDe(quadroId ?? raiz.id, series);
        const achada = resolverTemporada(args.temporada, escopoTemporada?.id ?? null, temporadas.itens);
        if (!achada) throw new Error(`Temporada n\xE3o encontrada nesta s\xE9rie: ${args.temporada}`);
        const noDestino = selecionados.map((item) => ({ ...item, seriesId: quadroId ?? item.seriesId }));
        const comuns = temporadasComuns(noDestino, series, temporadas.itens);
        if (!comuns.some((item) => item.id === achada.id) || !noDestino.every((item) => temporadaNoEscopo(achada.id, item.seriesId, series, temporadas.itens))) {
          throw new Error(`A temporada "${achada.nome}" n\xE3o vale para todos esses epis\xF3dios no destino.`);
        }
        temporada = achada.id;
      }
      const listaTemporadas = temporadas.itens;
      const plano = mexeEstrutura ? planoMover(selecionados, { quadroId, temporada }, series, listaTemporadas) : { mudam: [], jaNoDestino: [], perdemTemporada: [] };
      const movidos = new Set(plano.mudam.filter((item) => item.seriesId !== porId.get(item.id)?.seriesId).map((item) => item.id));
      let ordem = null;
      if (args.ordem?.length) {
        if (!carregados.ordemDisponivel) throw new Error(`Ordem manual indispon\xEDvel: aplique a migra\xE7\xE3o ${MIGRACAO_ORDEM_EPISODIO}.`);
        const pedida = novaOrdem(escopo, args.ordem);
        if ("erro" in pedida) throw new Error(pedida.erro);
        ordem = pedida.ordem;
      } else if (carregados.ordemDisponivel && movidos.size > 0) {
        ordem = ordemFinalNoFim(escopo, movidos);
      }
      if (plano.mudam.length === 0 && !ordem) {
        return json({ alterados: 0, ja_estavam_no_destino: plano.jaNoDestino.length, mensagem: "Os selecionados j\xE1 estavam a\xED." });
      }
      await chamarMoverEpisodios(session, plano.mudam, ordem);
      const titulo = (id) => porId.get(id)?.title || "(sem t\xEDtulo)";
      return json({
        alterados: plano.mudam.length,
        ja_estavam_no_destino: plano.jaNoDestino.length,
        episodios: plano.mudam.map((item) => ({
          id: item.id,
          titulo: item.title,
          quadro: item.seriesId === raiz.id ? null : lookups.serieName(item.seriesId),
          temporada: item.temporadaId ? listaTemporadas.find((t) => t.id === item.temporadaId)?.nome ?? item.temporadaId : null,
          pilar: lookups.pilarName(item.pilarId),
          funcao: item.funcao
        })),
        ...plano.perdemTemporada.length ? { aviso: `${plano.perdemTemporada.length} epis\xF3dio(s) sa\xEDram da temporada, porque ela n\xE3o vale no destino: ${plano.perdemTemporada.map(titulo).join(", ")}` } : {},
        ...ordem ? { ordem: ordem.map((id, index) => ({ posicao: index + 1, id, titulo: titulo(id) })) } : {}
      });
    })
  );
}

// ../src/features/contents/lib/relacionados.ts
function ehNovaVersao(content) {
  return content.tipoDerivacao === "nova-versao";
}
function timestampOrdenacao(content) {
  const bruto = content.createdAt ?? content.updatedAt;
  if (!bruto) return 0;
  const parsed = Date.parse(bruto);
  return Number.isNaN(parsed) ? 0 : parsed;
}
function arvoreDeRelacionados(contentId, contents) {
  const ativos = contents.filter((c) => c.deletedAt == null);
  const porId = /* @__PURE__ */ new Map();
  const filhosPorOrigem = /* @__PURE__ */ new Map();
  for (const item of ativos) {
    porId.set(item.id, item);
    if (item.origemConteudoId && item.origemConteudoId !== item.id) {
      const lista = filhosPorOrigem.get(item.origemConteudoId);
      if (lista) {
        lista.push(item);
      } else {
        filhosPorOrigem.set(item.origemConteudoId, [item]);
      }
    }
  }
  const atual = porId.get(contentId) ?? null;
  if (!atual) {
    return {
      origem: null,
      derivados: [],
      versoes: [],
      versaoAtual: null,
      versaoVigente: null,
      ehVersaoVigente: false
    };
  }
  const origem = atual.origemConteudoId && atual.origemConteudoId !== atual.id ? porId.get(atual.origemConteudoId) ?? null : null;
  const filhosDiretos = filhosPorOrigem.get(atual.id) ?? [];
  const derivados = filhosDiretos.filter((filho) => !ehNovaVersao(filho));
  let raizVersao = atual;
  const visitadosSubida = /* @__PURE__ */ new Set([atual.id]);
  while (ehNovaVersao(raizVersao) && raizVersao.origemConteudoId) {
    const pai = porId.get(raizVersao.origemConteudoId);
    if (!pai || visitadosSubida.has(pai.id)) break;
    visitadosSubida.add(pai.id);
    raizVersao = pai;
  }
  const versoes = [];
  const fila = [raizVersao];
  const visitadosDescida = /* @__PURE__ */ new Set([raizVersao.id]);
  const temFilhoVersao = /* @__PURE__ */ new Set();
  while (fila.length > 0) {
    const corrente = fila.shift();
    const filhos = filhosPorOrigem.get(corrente.id) ?? [];
    for (const filho of filhos) {
      if (!ehNovaVersao(filho) || visitadosDescida.has(filho.id)) continue;
      visitadosDescida.add(filho.id);
      temFilhoVersao.add(corrente.id);
      versoes.push(filho);
      fila.push(filho);
    }
  }
  let versaoVigente = atual;
  if (versoes.length > 0) {
    const folhas = versoes.filter((v) => !temFilhoVersao.has(v.id));
    const candidatas = folhas.length > 0 ? folhas : versoes;
    versaoVigente = candidatas.reduce((melhor, candidata) => {
      const tMelhor = timestampOrdenacao(melhor);
      const tCandidata = timestampOrdenacao(candidata);
      if (tCandidata > tMelhor) return candidata;
      if (tCandidata === tMelhor) return candidata;
      return melhor;
    }, candidatas[0]);
  }
  return {
    origem,
    derivados,
    versoes,
    versaoAtual: versaoVigente,
    versaoVigente,
    ehVersaoVigente: versaoVigente.id === atual.id
  };
}

// ../src/features/editorial/lib/checkEditorialConfig.ts
function somaDasFuncoes(mapa) {
  return FUNCOES.reduce((total, funcao) => total + (Number(mapa[funcao]) || 0), 0);
}
function checkEditorialConfig(input) {
  const notas = [];
  const proporcao = input.settings.proporcaoFuncoes ?? input.settings.distribuicaoFuncoes ?? null;
  if (proporcao) {
    const soma = somaDasFuncoes(proporcao);
    if (soma !== 100) {
      notas.push({
        chave: "distribuicao",
        mensagem: `A distribui\xE7\xE3o por fun\xE7\xE3o soma ${soma}%. Ela fecha em 100%.`
      });
    }
  }
  const redeId = input.settings.redeReferenciaId?.trim() || null;
  if (!redeId) {
    notas.push({
      chave: "rede-referencia",
      mensagem: "A rede de refer\xEAncia ainda n\xE3o est\xE1 escolhida."
    });
  } else if (input.plataformas) {
    const rede = input.plataformas.find((plataforma) => plataforma.id === redeId);
    if (!rede || rede.ativo === false) {
      notas.push({
        chave: "rede-referencia",
        mensagem: "A rede de refer\xEAncia n\xE3o est\xE1 entre as redes ativas."
      });
    }
  }
  return notas;
}

// ../src/features/editorial/lib/serieCompleteness.ts
var OPEN_ITEM_LABELS = {
  pilar: "pilar",
  funcao: "objetivo",
  frequencia: "recorr\xEAncia",
  formato: "formato",
  energia: "esfor\xE7o"
};
function serieSoAgrupa(serie, series, contents = []) {
  const temFilho = series.some((item) => item.parentId === serie.id);
  if (!temFilho) return false;
  return !contents.some((content) => content.seriesId === serie.id && !content.deletedAt);
}
function getSerieOpenItems(serie, opts) {
  const arvore2 = (opts?.series ?? (serie.id ? [serie] : [])).filter((item) => Boolean(item.id));
  if (serie.id && tipoNaArvore(serie.id, arvore2) === "familia") return [];
  const pai = serie.parentId && opts?.series ? opts.series.find((item) => item.id === serie.parentId) ?? null : null;
  const paiEhSerie = pai && pai.id && tipoNaArvore(pai.id, arvore2) !== "familia" ? pai : null;
  const soAgrupa = opts?.series && serie.id ? serieSoAgrupa(
    { id: serie.id },
    opts.series.filter((item) => Boolean(item.id)),
    opts.contents ?? []
  ) : false;
  const temPilar = Boolean(
    pilarPrincipalDaSerie(serie) || serie.semPilar || paiEhSerie && (pilarPrincipalDaSerie(paiEhSerie) || paiEhSerie.semPilar)
  );
  const temFuncao = Boolean(serie.funcaoPadrao || paiEhSerie?.funcaoPadrao);
  const temFrequencia = Boolean(
    serie.frequenciaRecomendada?.trim() || paiEhSerie?.frequenciaRecomendada?.trim()
  );
  const temFormato = Boolean(
    (serie.formatoVisualPadrao ?? []).some((item) => item.trim()) || (paiEhSerie?.formatoVisualPadrao ?? []).some((item) => item.trim())
  );
  const temEnergia = Boolean(serie.energiaPadrao || paiEhSerie?.energiaPadrao);
  const missing = [];
  if (!temPilar) missing.push("pilar");
  if (!temFuncao) missing.push("funcao");
  if (!temFrequencia) missing.push("frequencia");
  if (!soAgrupa) {
    if (!temFormato) missing.push("formato");
    if (!temEnergia) missing.push("energia");
  }
  return missing.map((key) => ({ key, label: OPEN_ITEM_LABELS[key] }));
}
function formatOpenItems(items) {
  const labels = items.map((item) => item.label);
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1]}`;
}

// ../src/features/editorial/lib/diagnosticoEditorial.ts
var DIAS_CONTEUDO_PARADO = 30;
var SIMILARIDADE_MINIMA_DUPLICADO = 0.8;
function diaIso2(value) {
  if (!value) return null;
  const match2 = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match2?.[1] ?? null;
}
function hojePadrao(hoje) {
  return diaIso2(hoje) ?? format(/* @__PURE__ */ new Date(), "yyyy-MM-dd");
}
function normalizarTexto(value) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}
function similaridadeTitulos(a, b) {
  const normA = normalizarTexto(a);
  const normB = normalizarTexto(b);
  if (normA.length < 4 || normB.length < 4) return 0;
  if (normA === normB) return 1;
  const tokensA = new Set(normA.split(" ").filter((t) => t.length >= 2));
  const tokensB = new Set(normB.split(" ").filter((t) => t.length >= 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersecao = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersecao += 1;
  }
  const uniao = (/* @__PURE__ */ new Set([...tokensA, ...tokensB])).size;
  return uniao > 0 ? intersecao / uniao : 0;
}
function resolverFormato(content, series) {
  if (content.formatoVisual?.trim()) return content.formatoVisual.trim();
  if (content.writingMode === "carrossel") return "Carrossel";
  if (!content.seriesId) return null;
  const porId = new Map(series.map((s) => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === "familia") continue;
    const primeiro = (s.formatoVisualPadrao ?? []).map((v) => v.trim()).find(Boolean);
    if (primeiro) return primeiro;
  }
  return null;
}
function resolverEnergia(content, series) {
  if (content.energiaNecessaria) return content.energiaNecessaria;
  if (!content.seriesId) return null;
  const porId = new Map(series.map((s) => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === "familia") continue;
    if (s.energiaPadrao) return s.energiaPadrao;
  }
  return null;
}
function temLegendaResolvida(content, series) {
  if (content.legendaBase?.trim()) return true;
  if ((content.plataformas ?? []).some((p) => publicacaoAtiva(p) && Boolean(p.legenda?.trim()))) {
    return true;
  }
  if (!content.seriesId) return false;
  const porId = new Map(series.map((s) => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === "familia") continue;
    if (s.legendaBase?.trim()) return true;
  }
  return false;
}
function plataformasAtivas(content) {
  return (content.plataformas ?? []).filter(publicacaoAtiva);
}
function dataPrevistaDoConteudo(content) {
  const datasPlats = plataformasAtivas(content).map((p) => diaIso2(p.publishDate)).filter((d) => Boolean(d)).sort();
  return datasPlats[0] ?? diaIso2(content.publishDate);
}
function estaProgramadoOuDatado(content) {
  const ativas = plataformasAtivas(content);
  const programado = ativas.some((p) => normalizePublicacaoStatus(p.status) === "programada");
  const dataPrevista = dataPrevistaDoConteudo(content);
  return {
    datado: Boolean(dataPrevista) || programado,
    programado,
    dataPrevista
  };
}
function diasParadoNaEtapa(content, hoje) {
  const entrada = diaIso2(content.statusEnteredAt);
  if (!entrada) return null;
  const diff = differenceInCalendarDays(parseISO(hoje), parseISO(entrada));
  return Number.isFinite(diff) && diff >= 0 ? diff : null;
}
function temInfoGravacao(content) {
  if (formatoDispensaGravacao(content)) return true;
  if (content.recordedAt) return true;
  if (content.blocoGravacaoId || content.inRecordingBlock) return true;
  if (content.localGravacao?.trim() || content.notasGravacao?.trim()) return true;
  return false;
}
function diagnosticarAcervo(input) {
  const series = input.series ?? [];
  const pilares = input.pilares ?? [];
  const settings = input.settings ?? {};
  const hoje = hojePadrao(input.hoje);
  const itens = [];
  const ativos = input.contents.filter(
    (c) => !c.deletedAt && !c.archivedAt && c.versaoVigente !== false
  );
  const push = (item) => {
    itens.push(item);
  };
  for (const content of ativos) {
    const status = normalizeContentStatus(content.status);
    const tituloRef = content.title?.trim() || content.id;
    if (status === CONTENT_STATUS.IDEIA) continue;
    if (status === CONTENT_STATUS.POSTADO || content.postedAt) continue;
    const pilar = pilarDoConteudo(content, series);
    const funcao = objetivoDoConteudo(content, series);
    const formato = resolverFormato(content, series);
    const energia = resolverEnergia(content, series);
    if (status === CONTENT_STATUS.ROTEIRO || status === CONTENT_STATUS.REVISADO) {
      if (!pilar && content.pilarOrigem !== "nenhuma") {
        push({
          id: `${content.id}:sem-pilar`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "sem-pilar",
          severidade: "sugestao",
          etapa: status,
          titulo: tituloRef,
          mensagem: "Defina um pilar para organizar o roteiro no planejamento."
        });
      }
      if (!funcao && content.funcaoOrigem !== "nenhuma") {
        push({
          id: `${content.id}:sem-funcao`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "sem-funcao",
          severidade: "sugestao",
          etapa: status,
          titulo: tituloRef,
          mensagem: "Escolha uma fun\xE7\xE3o editorial para acompanhar o equil\xEDbrio da grade."
        });
      }
      if (!formato) {
        push({
          id: `${content.id}:sem-formato`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "sem-formato",
          severidade: "sugestao",
          etapa: status,
          titulo: tituloRef,
          mensagem: "Defina o formato visual antes de levar para produ\xE7\xE3o."
        });
      }
      if (!energia) {
        push({
          id: `${content.id}:sem-energia`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "sem-energia",
          severidade: "sugestao",
          etapa: status,
          titulo: tituloRef,
          mensagem: "Estime a energia necess\xE1ria para planejar melhor sua semana."
        });
      }
    }
    if (status === CONTENT_STATUS.PRODUCAO) {
      if (!formato) {
        push({
          id: `${content.id}:sem-formato`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "sem-formato",
          severidade: "pendencia",
          etapa: status,
          titulo: tituloRef,
          mensagem: "Falta definir o formato visual para produzir este conte\xFAdo."
        });
      }
      if (!energia) {
        push({
          id: `${content.id}:sem-energia`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "sem-energia",
          severidade: "pendencia",
          etapa: status,
          titulo: tituloRef,
          mensagem: "Falta estimar a energia necess\xE1ria na etapa de produ\xE7\xE3o."
        });
      }
      if (!temInfoGravacao(content)) {
        push({
          id: `${content.id}:sem-info-gravacao`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "sem-info-gravacao",
          severidade: "pendencia",
          etapa: status,
          titulo: tituloRef,
          mensagem: "Faltam informa\xE7\xF5es de grava\xE7\xE3o (bloco, local/notas ou registro de grava\xE7\xE3o)."
        });
      }
    }
    if (status === CONTENT_STATUS.EDICAO) {
      const finalizado = Boolean(content.edicaoConcluidaEm) || content.edicaoDispensada === true;
      if (!finalizado) {
        push({
          id: `${content.id}:edicao-nao-finalizada`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "edicao-nao-finalizada",
          severidade: "pendencia",
          etapa: status,
          titulo: tituloRef,
          mensagem: "A edi\xE7\xE3o ainda n\xE3o foi marcada como conclu\xEDda ou dispensada."
        });
      }
      if (!temLegendaResolvida(content, series)) {
        push({
          id: `${content.id}:sem-legenda`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "sem-legenda",
          severidade: "pendencia",
          etapa: status,
          titulo: tituloRef,
          mensagem: "Adicione uma legenda antes de publicar."
        });
      }
    }
    const pub = estaProgramadoOuDatado(content);
    if (pub.datado) {
      const ativas = plataformasAtivas(content);
      const vencida = Boolean(pub.dataPrevista && pub.dataPrevista < hoje);
      const pronto = estaProntoParaPublicar(content);
      if (ativas.length === 0) {
        push({
          id: `${content.id}:sem-plataforma`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "sem-plataforma",
          severidade: vencida || pub.dataPrevista === hoje ? "impedimento" : "pendencia",
          etapa: "Publica\xE7\xE3o",
          titulo: tituloRef,
          mensagem: "Conte\xFAdo com data prevista, mas sem nenhuma plataforma selecionada."
        });
      }
      if (vencida) {
        push({
          id: `${content.id}:data-prevista-vencida`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "data-prevista-vencida",
          severidade: "impedimento",
          etapa: "Publica\xE7\xE3o",
          titulo: tituloRef,
          mensagem: `A data prevista (${pub.dataPrevista}) j\xE1 passou e o conte\xFAdo n\xE3o foi publicado.`,
          detalhes: { dataPrevista: pub.dataPrevista }
        });
      }
      if (!pronto) {
        const urgente = pub.programado || vencida || pub.dataPrevista === hoje;
        push({
          id: `${content.id}:publicacao-incompleta`,
          entidade: "conteudo",
          entidadeId: content.id,
          codigo: "publicacao-incompleta",
          severidade: urgente ? "impedimento" : "pendencia",
          etapa: "Publica\xE7\xE3o",
          titulo: tituloRef,
          mensagem: "Conte\xFAdo datado/programado ainda n\xE3o est\xE1 pronto para publicar.",
          detalhes: { dataPrevista: pub.dataPrevista, programado: pub.programado }
        });
      }
    }
    const temCompromissoEfetivo = Boolean(
      pub.dataPrevista || pub.programado || typeof content.dataGravacaoPrevista === "string" && content.dataGravacaoPrevista.trim().length > 0 || typeof content.recordingDate === "string" && content.recordingDate.trim().length > 0
    );
    const diasParado = temCompromissoEfetivo ? diasParadoNaEtapa(content, hoje) : null;
    if (diasParado != null && diasParado > DIAS_CONTEUDO_PARADO) {
      push({
        id: `${content.id}:conteudo-parado`,
        entidade: "conteudo",
        entidadeId: content.id,
        codigo: "conteudo-parado",
        severidade: "sugestao",
        etapa: status,
        titulo: tituloRef,
        mensagem: `Compromisso parado em ${status} h\xE1 ${diasParado} dias.`,
        detalhes: { diasParado }
      });
    }
  }
  const vistosDuplicados = /* @__PURE__ */ new Set();
  for (let i = 0; i < ativos.length; i += 1) {
    const a = ativos[i];
    const tituloA = a.title?.trim() ?? "";
    if (normalizarTexto(tituloA).length < 4) continue;
    for (let j = i + 1; j < ativos.length; j += 1) {
      const b = ativos[j];
      const tituloB = b.title?.trim() ?? "";
      const sim = similaridadeTitulos(tituloA, tituloB);
      if (sim >= SIMILARIDADE_MINIMA_DUPLICADO) {
        const chavePar = [a.id, b.id].sort().join("::");
        if (vistosDuplicados.has(chavePar)) continue;
        vistosDuplicados.add(chavePar);
        push({
          id: `duplicado:${chavePar}`,
          entidade: "conteudo",
          entidadeId: a.id,
          codigo: "titulo-duplicado",
          severidade: "inconsistencia",
          titulo: tituloA,
          mensagem: `Poss\xEDvel t\xEDtulo duplicado com "${tituloB}".`,
          detalhes: { outroContentId: b.id, outroTitulo: tituloB, similaridade: Math.round(sim * 100) }
        });
      }
    }
  }
  const contentsParaSerie = ativos.map((c) => ({
    seriesId: c.seriesId ?? null,
    deletedAt: c.deletedAt ?? null
  }));
  for (const serie of series) {
    if (!serieOperacional(serie)) continue;
    const abertos = getSerieOpenItems(serie, { series, contents: contentsParaSerie });
    if (abertos.length > 0) {
      push({
        id: `serie:${serie.id}:incompleta`,
        entidade: "serie",
        entidadeId: serie.id,
        codigo: "serie-incompleta",
        severidade: "sugestao",
        titulo: serie.name,
        mensagem: `S\xE9rie com informa\xE7\xF5es em aberto: ${formatOpenItems(abertos)}.`,
        detalhes: { camposEmAberto: abertos.map((a) => a.key) }
      });
    }
    if (estadoDaSerie(serie) === "alternada") {
      const membros = membrosDoRodizio(serie, series);
      if (membros.length < 2) {
        push({
          id: `serie:${serie.id}:alternada-orfa`,
          entidade: "serie",
          entidadeId: serie.id,
          codigo: "alternada-orfa",
          severidade: "inconsistencia",
          titulo: serie.name,
          mensagem: "S\xE9rie marcada como alternada, mas n\xE3o h\xE1 outra s\xE9rie alternada no mesmo grupo."
        });
      }
    }
  }
  const redeReferenciaId = settings.preferencias?.redeReferenciaId ?? settings.redeReferenciaId ?? null;
  const configInput = {
    pilares,
    series: series.map((s) => ({
      id: s.id,
      name: s.name,
      ativa: s.ativa ?? true,
      funcaoPadrao: s.funcaoPadrao,
      frequenciaRecomendada: s.frequenciaRecomendada,
      pilarPrincipalId: s.pilarPrincipalId,
      pilarIds: s.pilarIds ? [...s.pilarIds] : void 0
    })),
    settings: {
      redeReferenciaId,
      proporcaoFuncoes: settings.proporcaoFuncoes ?? null,
      distribuicaoFuncoes: settings.distribuicaoFuncoes ?? null
    },
    plataformas: input.plataformas
  };
  for (const nota of checkEditorialConfig(configInput)) {
    push({
      id: `config:${nota.chave}`,
      entidade: "config",
      entidadeId: null,
      codigo: "config-editorial",
      severidade: "inconsistencia",
      titulo: "Configura\xE7\xE3o editorial",
      mensagem: nota.mensagem,
      detalhes: { chave: nota.chave }
    });
  }
  const contadoresPorSeveridade = {
    opcional: 0,
    sugestao: 0,
    inconsistencia: 0,
    pendencia: 0,
    impedimento: 0
  };
  const porConteudo = {};
  for (const item of itens) {
    contadoresPorSeveridade[item.severidade] += 1;
    if (item.entidade === "conteudo" && item.entidadeId) {
      const lista = porConteudo[item.entidadeId] ?? [];
      lista.push(item);
      porConteudo[item.entidadeId] = lista;
    }
  }
  return {
    itens,
    contadoresPorSeveridade,
    porConteudo,
    total: itens.length
  };
}
function filtrarConteudosPorPendencia(contents, series, filtro, hoje) {
  const hojeRef = hojePadrao(hoje);
  return contents.filter((content) => {
    if (content.deletedAt || content.archivedAt) return false;
    if (content.versaoVigente === false) return false;
    const status = normalizeContentStatus(content.status);
    const publicado = status === CONTENT_STATUS.POSTADO || Boolean(content.postedAt);
    switch (filtro) {
      case "sem-funcao":
        return !objetivoDoConteudo(content, series) && content.funcaoOrigem !== "nenhuma";
      case "sem-pilar":
        return !pilarDoConteudo(content, series) && content.pilarOrigem !== "nenhuma";
      case "sem-formato":
        return !resolverFormato(content, series);
      case "sem-energia":
        return !resolverEnergia(content, series);
      case "sem-plataforma":
        return !publicado && plataformasAtivas(content).length === 0;
      case "parados": {
        if (publicado || status === CONTENT_STATUS.IDEIA) return false;
        const dias = diasParadoNaEtapa(content, hojeRef);
        return dias != null && dias > DIAS_CONTEUDO_PARADO;
      }
      case "data-vencida": {
        if (publicado) return false;
        const dataPrevista = dataPrevistaDoConteudo(content);
        return Boolean(dataPrevista && dataPrevista < hojeRef);
      }
    }
  });
}

// src/tools/conteudos.ts
async function ensureReviewStageEnabled(session, status) {
  if (status !== "Revisado") return;
  const { data, error } = await session.client.from("user_preferences").select("value").eq("user_id", session.userId).eq("key", "script_review_stage").maybeSingle();
  if (error) throw error;
  if (data?.value !== "true") throw new Error("Ative a etapa Revisados nas Configura\xE7\xF5es do Content OS.");
}
var statusSchema = z6.enum(CONTENT_STATUSES);
var dateSchema5 = z6.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
var timeSchema3 = z6.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");
var janelaSchema2 = z6.enum(JANELAS);
var energiaSchema = z6.enum(["baixa", "m\xE9dia", "alta"]);
var idsSchema2 = z6.array(z6.string().min(1)).min(1).max(50);
var livrosSchema = z6.array(z6.string().min(1)).max(20);
var funcaoSchema = z6.enum([...FUNCOES, "da_serie", "nenhuma"]).describe(
  'Fun\xE7\xE3o editorial (antigo funil): atrair e converter = topo; aprofundar e comunidade = meio; acao = fundo; reter fica fora do funil. "da_serie" herda a fun\xE7\xE3o padr\xE3o da s\xE9rie; "nenhuma" marca sem fun\xE7\xE3o.'
);
var LIST_COLUMNS = `writing_mode, temporada_id, ordem_episodio, ${CONTENT_LIST_COLUMNS}`;
var temporadaSchema = z6.string().nullable().optional().describe(
  "Id ou nome da temporada da s\xE9rie do conte\xFAdo (num quadro, as da s\xE9rie dele). null ou vazio tira da temporada"
);
var ordemEpisodioSchema = z6.number().int().min(1).nullable().optional().describe(
  "Posi\xE7\xE3o do epis\xF3dio na ordem manual da s\xE9rie (1, 2, 3...). Para reordenar v\xE1rios de uma vez, prefira mover_episodios"
);
function episodioView(row, temporadas) {
  const temporadaId = typeof row.temporada_id === "string" && row.temporada_id ? row.temporada_id : null;
  return {
    temporada_id: temporadaId,
    temporada: temporadaId ? temporadas.find((item) => item.id === temporadaId)?.nome ?? null : null,
    ordem_episodio: typeof row.ordem_episodio === "number" ? row.ordem_episodio : null
  };
}
async function temporadaPedida(session, lookups, ref, serieId) {
  if (ref === void 0) return void 0;
  if (ref === null || ref === "") return null;
  const temporadas = await carregarTemporadas(session);
  if (temporadas.ausente) throw new Error("O banco ainda n\xE3o tem a tabela de temporadas (migration pendente).");
  const series = seriesNo(lookups);
  const escopo = serieId ? escopoDe(serieId, series) : null;
  const achada = resolverTemporada(ref, escopo?.id ?? null, temporadas.itens);
  if (!achada) {
    throw new Error(serieId ? `Temporada n\xE3o encontrada nesta s\xE9rie: ${ref}` : "Temporada s\xF3 existe dentro de uma s\xE9rie: informe a s\xE9rie do conte\xFAdo.");
  }
  const erro = erroDaTemporadaDoConteudo(achada.id, serieId, series, temporadas.itens);
  if (erro) throw new Error(erro);
  return achada.id;
}
var TIPOS_DERIVACAO_VALORES = ["derivado", "recorte", "adaptacao", "continuacao", "nova-versao"];
var tipoDerivacaoSchema = z6.enum(TIPOS_DERIVACAO_VALORES);
var pilarOrigemSchema = z6.enum(["herdada", "escolhida", "nenhuma"]);
var pendenciaSchema = z6.enum(["sem-funcao", "sem-pilar", "sem-formato", "sem-energia", "sem-plataforma", "parados", "data-vencida"]);
function mapSerieParaDiagnostico(row) {
  return {
    id: String(row.id),
    name: typeof row.name === "string" ? row.name : "",
    parentId: typeof row.parent_id === "string" ? row.parent_id : null,
    ativa: row.ativa !== false,
    status: typeof row.status === "string" ? row.status : null,
    estadoEditorial: typeof row.estado_editorial === "string" ? row.estado_editorial : null,
    tipoAgrupamento: typeof row.tipo_agrupamento === "string" ? row.tipo_agrupamento : null,
    usaTemporadas: row.usa_temporadas === true,
    semPilar: row.sem_pilar === true,
    pilarPrincipalId: typeof row.pilar_principal_id === "string" ? row.pilar_principal_id : null,
    pilarIds: Array.isArray(row.serie_pilares) ? row.serie_pilares.map((sp) => String(sp.pilar_id)) : [],
    funcaoPadrao: typeof row.funcao_padrao === "string" ? row.funcao_padrao : null,
    frequenciaRecomendada: typeof row.frequencia_recomendada === "string" ? row.frequencia_recomendada : null,
    formatoVisualPadrao: Array.isArray(row.formato_visual_padrao) ? row.formato_visual_padrao : [],
    energiaPadrao: typeof row.energia_padrao === "string" ? row.energia_padrao : null,
    legendaBase: typeof row.legenda_base === "string" ? row.legenda_base : null
  };
}
function mapContentParaDiagnostico(row) {
  return {
    _row: row,
    id: String(row.id),
    title: typeof row.title === "string" ? row.title : null,
    status: normalizeStatus(row.status),
    deletedAt: typeof row.deleted_at === "string" ? row.deleted_at : null,
    archivedAt: typeof row.archived_at === "string" ? row.archived_at : null,
    versaoVigente: row.versao_vigente !== false,
    pilarId: typeof row.pilar_id === "string" ? row.pilar_id : null,
    pilarOrigem: typeof row.pilar_origem === "string" ? row.pilar_origem : null,
    seriesId: typeof row.series_id === "string" ? row.series_id : null,
    funcao: typeof row.funcao === "string" ? row.funcao : null,
    funcaoOrigem: typeof row.funcao_origem === "string" ? row.funcao_origem : null,
    classificacaoCongeladaEm: typeof row.classificacao_congelada_em === "string" ? row.classificacao_congelada_em : null,
    formatoVisual: typeof row.formato_visual === "string" ? row.formato_visual : null,
    writingMode: typeof row.writing_mode === "string" ? row.writing_mode : null,
    energiaNecessaria: typeof row.energia_necessaria === "string" ? row.energia_necessaria : null,
    recordedAt: typeof row.recorded_at === "string" ? row.recorded_at : null,
    postedAt: typeof row.posted_at === "string" ? row.posted_at : null,
    edicaoConcluidaEm: typeof row.edicao_concluida_em === "string" ? row.edicao_concluida_em : null,
    edicaoDispensada: row.edicao_dispensada === true,
    legendaBase: typeof row.legenda_base === "string" ? row.legenda_base : null,
    publishDate: typeof row.publish_date === "string" ? row.publish_date : null,
    statusEnteredAt: typeof row.status_entered_at === "string" ? row.status_entered_at : null,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
    plataformas: Array.isArray(row.content_plataformas) ? row.content_plataformas.map((p) => ({
      id: String(p.id ?? ""),
      contentId: String(row.id),
      platformId: String(p.platform_id ?? ""),
      publishDate: typeof p.publish_date === "string" ? p.publish_date : null,
      publishTime: typeof p.publish_time === "string" ? p.publish_time : null,
      status: typeof p.status === "string" ? p.status : void 0,
      legenda: typeof p.legenda === "string" ? p.legenda : "",
      hashtags: typeof p.hashtags === "string" ? p.hashtags : "",
      contaNaGrade: p.conta_na_grade !== false
    })) : []
  };
}
async function carregarRelacionados(session, contentId) {
  const res = await readCompat(
    "relacionados",
    "id, title, status, origem_conteudo_id, tipo_derivacao, depende_da_origem, posted_at, created_at, updated_at, deleted_at",
    (columns) => session.client.from("contents").select(columns).eq("user_id", session.userId).is("deleted_at", null).limit(2e3)
  );
  const items = (res.data ?? []).map((r) => ({
    id: String(r.id),
    title: typeof r.title === "string" ? r.title : "",
    status: typeof r.status === "string" ? normalizeStatus(r.status) : null,
    origemConteudoId: typeof r.origem_conteudo_id === "string" ? r.origem_conteudo_id : null,
    tipoDerivacao: typeof r.tipo_derivacao === "string" ? r.tipo_derivacao : null,
    dependeDaOrigem: r.depende_da_origem === true,
    postedAt: typeof r.posted_at === "string" ? r.posted_at : null,
    createdAt: typeof r.created_at === "string" ? r.created_at : null,
    updatedAt: typeof r.updated_at === "string" ? r.updated_at : null,
    deletedAt: typeof r.deleted_at === "string" ? r.deleted_at : null
  }));
  const arvore2 = arvoreDeRelacionados(contentId, items);
  const resumo = (item) => item ? {
    id: item.id,
    titulo: item.title,
    status: item.status ?? null,
    tipo_derivacao: item.tipoDerivacao ?? null,
    depende_da_origem: Boolean(item.dependeDaOrigem)
  } : null;
  return {
    origem: resumo(arvore2.origem),
    derivados: arvore2.derivados.map(resumo),
    versoes: arvore2.versoes.map(resumo),
    versao_vigente: resumo(arvore2.versaoVigente),
    eh_versao_vigente: arvore2.ehVersaoVigente
  };
}
function sanitizeSearch(value) {
  return value.replace(/[,()*%\\]/g, " ").trim();
}
function funcaoColumns(choice) {
  if (choice === null) return { funcao: null, funcao_origem: null };
  if (choice === "da_serie") return { funcao: null, funcao_origem: "herdada" };
  if (choice === "nenhuma") return { funcao: null, funcao_origem: "nenhuma" };
  return { funcao: choice, funcao_origem: "escolhida" };
}
function textoDaColuna(row, coluna) {
  const valor = row?.[coluna];
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}
function modeloYoutubeDaSerie(serieId, series) {
  let titulo = null;
  let descricao = null;
  const vistos = /* @__PURE__ */ new Set();
  let atual = serieId;
  while (atual && !vistos.has(atual) && (!titulo || !descricao)) {
    vistos.add(atual);
    const serie = series.find((item) => item.id === atual);
    if (!titulo) titulo = textoDaColuna(serie, "youtube_titulo_base");
    if (!descricao) descricao = textoDaColuna(serie, "youtube_descricao_base");
    atual = typeof serie?.parent_id === "string" ? serie.parent_id : null;
  }
  return { titulo, descricao };
}
function comGravadoSem(payload, omitidas) {
  if (omitidas.length === 0) return payload;
  return { ...payload, gravado_sem: descreverColunasOmitidas(omitidas, "contents") };
}
async function fetchContents(session, ids) {
  const { data } = await readCompat(
    "conte\xFAdos",
    "*, content_plataformas(*)",
    (columns) => session.client.from("contents").select(columns).eq("user_id", session.userId).in("id", ids)
  );
  const rows = data ?? [];
  const missing = ids.filter((id) => !rows.some((row) => row.id === id));
  if (missing.length > 0) throw new Error(`Conte\xFAdo n\xE3o encontrado: ${missing.join(", ")}`);
  return rows;
}
function contentDetail(row, lookups, roteiroFormato, temporadas = []) {
  return {
    ...contentSummary(row, lookups),
    ...episodioView(row, temporadas),
    ...roteiroDoConteudo(row, roteiroFormato),
    notas: htmlToText(row.notes),
    notas_de_escrita: htmlToText(row.writing_notes),
    referencias: row.referencias ?? null,
    link: row.link ?? null,
    energia: row.energia_necessaria ?? null,
    legenda_base: row.legenda_base ?? null,
    youtube_titulo: typeof row.youtube_titulo === "string" && row.youtube_titulo.trim() ? row.youtube_titulo : null,
    youtube_descricao: typeof row.youtube_descricao === "string" && row.youtube_descricao.trim() ? row.youtube_descricao : null,
    ..."youtube_blocos" in row ? { blocos_youtube: readYoutubeBlocos(row.youtube_blocos) } : {},
    plataformas: (row.content_plataformas ?? []).map((p) => ({
      id: p.id,
      plataforma: lookups.platformName(p.platform_id),
      data: p.publish_date ?? null,
      hora: p.publish_time ?? null,
      tipo: p.publication_kind ?? "post",
      status: p.status ?? null,
      conta_na_grade: p.conta_na_grade === false ? false : true,
      legenda: p.legenda ?? "",
      hashtags: p.hashtags ?? "",
      legenda_propria: Boolean(p.legenda_propria),
      link_do_post: p.post_url ?? null,
      post_codigo: p.post_codigo ?? null,
      realizada_em: p.realizada_api_em ?? p.realizada_manual_em ?? null
    })),
    criado_em: row.created_at
  };
}
async function updateContent(session, id, patch) {
  return writeCompat(
    "atualizar conte\xFAdo",
    { ...patch, updated_at: nowIso() },
    (row) => session.client.from("contents").update(row).eq("id", id).eq("user_id", session.userId)
  );
}
function registerConteudos(server) {
  server.registerTool(
    "listar_conteudos",
    {
      title: "Listar conte\xFAdos",
      description: 'Lista ideias, roteiros, revisados, conte\xFAdos em produ\xE7\xE3o e publicados do Content OS. Cada item traz fun\xE7\xE3o, origem, se conta na grade, a legenda compartilhada, os livro_ids, os temas, a janela e o hor\xE1rio de grava\xE7\xE3o. Ideias s\xE3o conte\xFAdos com status "Ideia". Retorna resumo sem o texto do roteiro; use ver_conteudo para o texto completo.',
      inputSchema: {
        status: z6.array(statusSchema).optional().describe("Filtra por status. Vazio = todos."),
        onde: z6.enum(["ativos", "arquivados", "lixeira"]).default("ativos"),
        pilar: z6.string().optional().describe("Nome ou id do pilar"),
        serie: z6.string().optional().describe("Nome ou id da s\xE9rie"),
        tema: z6.string().optional().describe("Nome ou id do tema, ex.: Halloween"),
        otica: z6.string().optional().describe("Nome ou id da \xF3tica editorial"),
        fluxo_producao: z6.enum(["completo", "simplificado"]).optional().describe("Filtra por fluxo de produ\xE7\xE3o"),
        temporada: z6.string().optional().describe("Id ou nome da temporada (pelo nome, informe tamb\xE9m a s\xE9rie)"),
        energia: energiaSchema.optional().describe("Filtra por energia necess\xE1ria (baixa, m\xE9dia, alta)"),
        formato: z6.string().optional().describe("Filtra por formato visual (ex.: Reels, Carrossel)"),
        pendencia: pendenciaSchema.optional().describe("Filtra por pend\xEAncia editorial (sem-funcao, sem-pilar, sem-formato, sem-energia, sem-plataforma, parados, data-vencida)"),
        somente_prontos_livres: z6.boolean().optional().describe("true = apenas conte\xFAdos prontos para publicar, livres de data confirmada e de post-it"),
        busca: z6.string().optional().describe("Procura no t\xEDtulo e nas notas"),
        publicacao_de: dateSchema5.optional().describe("Data de publica\xE7\xE3o a partir de"),
        publicacao_ate: dateSchema5.optional().describe("Data de publica\xE7\xE3o at\xE9"),
        ordem: z6.enum(["recentes", "antigos", "titulo", "publicacao", "episodio"]).default("recentes").describe(
          "episodio = ordem manual da s\xE9rie (ordem_episodio; sem posi\xE7\xE3o vai para o fim)"
        ),
        limite: z6.number().int().min(1).max(100).default(30),
        pagina: z6.number().int().min(1).default(1)
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      let somenteIds = null;
      if (args.tema) {
        const doTema = await idsComTema(session, args.tema);
        if (doTema.ausente) throw new Error("O banco ainda n\xE3o tem a tabela de temas. Rode supabase/migrations/20261004233000_temas_roteiro.sql.");
        if (doTema.ids.length === 0) {
          return json({ total: 0, pagina: args.pagina, itens: [] });
        }
        somenteIds = doTema.ids;
      }
      if (args.otica) {
        const otRes = await session.client.from("oticas").select("id, nome").eq("user_id", session.userId);
        const alvoOt = (otRes.data ?? []).find(
          (o) => o.id === args.otica || String(o.nome ?? "").toLowerCase() === args.otica.trim().toLowerCase()
        );
        if (!alvoOt) return json({ total: 0, pagina: args.pagina, itens: [] });
        const linksOt = await session.client.from("content_oticas").select("content_id").eq("otica_id", String(alvoOt.id));
        const idsOt = (linksOt.data ?? []).map((r) => String(r.content_id));
        somenteIds = somenteIds ? somenteIds.filter((id) => idsOt.includes(id)) : idsOt;
        if (somenteIds.length === 0) return json({ total: 0, pagina: args.pagina, itens: [] });
      }
      const order = {
        recentes: ["updated_at", false],
        antigos: ["updated_at", true],
        titulo: ["title", true],
        publicacao: ["publish_date", true],
        episodio: ["ordem_episodio", true]
      };
      const temporadas = await carregarTemporadas(session);
      let temporadaId = null;
      if (args.temporada) {
        if (temporadas.ausente) throw new Error("O banco ainda n\xE3o tem a tabela de temporadas (migration pendente).");
        const serieRef = resolveSerie(lookups, args.serie);
        const escopo = serieRef ? escopoDe(serieRef, seriesNo(lookups)) : null;
        const achada = resolverTemporada(args.temporada, escopo?.id ?? null, temporadas.itens);
        if (!achada) throw new Error(`Temporada n\xE3o encontrada: ${args.temporada}${serieRef ? "" : " (pelo nome, informe a s\xE9rie)"}`);
        temporadaId = achada.id;
      }
      const [column, ascending] = order[args.ordem];
      const from = (args.pagina - 1) * args.limite;
      const precisaFiltroEmMemoria = Boolean(args.pendencia || args.somente_prontos_livres);
      const result = await readCompat("listar conte\xFAdos", LIST_COLUMNS, (columns) => {
        let query = session.client.from("contents").select(columns, { count: "exact" }).eq("user_id", session.userId);
        if (args.onde === "lixeira") {
          query = query.not("deleted_at", "is", null);
        } else {
          query = query.is("deleted_at", null);
          query = args.onde === "arquivados" ? query.not("archived_at", "is", null) : query.is("archived_at", null);
        }
        if (args.status?.length) query = query.in("status", args.status);
        if (somenteIds) query = query.in("id", somenteIds);
        if (temporadaId) query = query.eq("temporada_id", temporadaId);
        const pilarId = resolvePilar(lookups, args.pilar);
        if (pilarId) query = query.eq("pilar_id", pilarId);
        const serieId = resolveSerie(lookups, args.serie);
        if (serieId) query = query.eq("series_id", serieId);
        if (args.energia) query = query.eq("energia_necessaria", args.energia);
        if (args.formato) query = query.ilike("formato_visual", args.formato.trim());
        const busca = args.busca ? sanitizeSearch(args.busca) : "";
        if (busca) query = query.or(`title.ilike.%${busca}%,notes.ilike.%${busca}%`);
        if (args.publicacao_de) query = query.gte("publish_date", args.publicacao_de);
        if (args.publicacao_ate) query = query.lte("publish_date", args.publicacao_ate);
        query = query.order(column, { ascending, nullsFirst: false });
        return precisaFiltroEmMemoria ? query.limit(2e3) : query.range(from, from + args.limite - 1);
      });
      let loaded = result.data ?? [];
      let total = result.count ?? loaded.length;
      if (args.pendencia) {
        const seriesDiag = lookups.series.map(mapSerieParaDiagnostico);
        const filtrados = filtrarConteudosPorPendencia(
          loaded.map(mapContentParaDiagnostico),
          seriesDiag,
          args.pendencia,
          todaySaoPaulo()
        );
        loaded = filtrados.map((item) => item._row);
      }
      if (args.somente_prontos_livres) {
        const postitsRes = await session.client.from("planejamento_postits").select("content_id").eq("user_id", session.userId).not("content_id", "is", null);
        const reservados = new Set(
          (postitsRes.error ? [] : postitsRes.data ?? []).map((r) => typeof r.content_id === "string" ? r.content_id : null).filter((id) => Boolean(id))
        );
        loaded = loaded.filter((row) => {
          if (row.versao_vigente === false) return false;
          if (reservados.has(String(row.id))) return false;
          if (row.publish_date) return false;
          const plats = Array.isArray(row.content_plataformas) ? row.content_plataformas : [];
          if (plats.some((p) => p.publish_date && p.status !== "removida" && p.status !== "nao_publicada")) return false;
          return estaProntoParaPublicar({
            status: normalizeStatus(row.status),
            formatoVisual: row.formato_visual ?? null,
            writingMode: row.writing_mode ?? null,
            recordedAt: row.recorded_at ?? null,
            postedAt: row.posted_at ?? null,
            edicaoConcluidaEm: row.edicao_concluida_em ?? null,
            edicaoDispensada: row.edicao_dispensada === true
          });
        });
      }
      if (precisaFiltroEmMemoria) {
        total = loaded.length;
        loaded = loaded.slice(from, from + args.limite);
      }
      const comTema = await anexarTemas(session, loaded);
      return json({
        total,
        pagina: args.pagina,
        ...result.omitidas.length || comTema.ausente ? { colunas_ausentes_no_banco: [...result.omitidas, ...comTema.ausente ? ["temas"] : []] } : {},
        itens: comTema.rows.map((row) => ({ ...contentSummary(row, lookups), ...episodioView(row, temporadas.itens), modo_escrita: modoEscrita(row) }))
      });
    })
  );
  server.registerTool(
    "ver_conteudo",
    {
      title: "Ver conte\xFAdo",
      description: "Abre um conte\xFAdo completo: roteiro, notas, refer\xEAncias, temas, temporada, posi\xE7\xE3o do epis\xF3dio, janela, hor\xE1rio de grava\xE7\xE3o e publica\xE7\xF5es por plataforma. modo_escrita diz se o roteiro \xE9 texto corrido ou carrossel. No carrossel, telas traz cada tela na ordem (Tela 1, Tela 2\u2026) com o texto (ou html, se roteiro_formato for html) e as imagens; roteiro junta o texto das telas.",
      inputSchema: {
        id: z6.string().min(1),
        roteiro_formato: z6.enum(["texto", "html"]).default("texto")
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      const [loaded] = await fetchContents(session, [args.id]);
      const [comTema, lookups, temporadas, relacionados, oticasLinkRes, obrasRelRes, anotLinksRes] = await Promise.all([
        anexarTemas(session, [loaded]),
        loadLookups(session),
        carregarTemporadas(session),
        carregarRelacionados(session, args.id),
        session.client.from("content_oticas").select("otica_id").eq("content_id", args.id),
        session.client.from("content_obras").select("biblioteca_item_id, relevancia").eq("content_id", args.id),
        session.client.from("anotacao_conteudos").select("anotacao_id").eq("content_id", args.id)
      ]);
      const detail = {
        ...contentDetail(comTema.rows[0], lookups, args.roteiro_formato, temporadas.itens),
        fluxo_producao: loaded.fluxo_producao ?? null,
        oticas_origem: loaded.oticas_origem ?? "herdada",
        otica_ids: (oticasLinkRes.data ?? []).map((r) => String(r.otica_id)),
        obras_relevancia: (obrasRelRes.data ?? []).map((r) => ({
          biblioteca_item_id: String(r.biblioteca_item_id),
          relevancia: String(r.relevancia ?? "principal")
        })),
        anotacoes_vinculadas: (anotLinksRes.data ?? []).map((r) => String(r.anotacao_id)),
        relacionados
      };
      return json(comTema.ausente ? { ...detail, colunas_ausentes_no_banco: ["temas"] } : detail);
    })
  );
  const createShape = {
    titulo: z6.string().min(1),
    notas: z6.string().optional().describe("Observa\xE7\xF5es livres. Numa ideia, \xE9 o corpo da ideia."),
    pilar: z6.string().optional().describe("Nome ou id do pilar"),
    serie: z6.string().optional().describe("Nome ou id da s\xE9rie"),
    biblioteca_item_id: z6.string().optional().describe("Livro de origem. Tamb\xE9m entra em livro_ids."),
    livro_ids: livrosSchema.optional().describe("V\xE1rios livros ou itens da biblioteca neste roteiro"),
    tags: z6.array(z6.string()).optional().describe("Compatibilidade: gravar e editar ficam como marca de produ\xE7\xE3o; o resto vira tema. Prefira temas."),
    temas: z6.array(z6.string().min(1)).max(20).optional().describe(
      "Nomes ou ids. Nome novo cria o tema. Tema \xE9 o jeito de agrupar roteiros (ex.: Halloween), com ou sem s\xE9rie; n\xE3o \xE9 s\xE9rie, pilar nem fun\xE7\xE3o."
    ),
    funcao: funcaoSchema.optional().describe("Se n\xE3o vier: herda da s\xE9rie quando ela tem fun\xE7\xE3o padr\xE3o"),
    conta_na_grade: z6.boolean().optional().describe("false tira o roteiro da grade. Padr\xE3o: s\xF3 Stories fica fora (Live e Reter contam)"),
    legenda_base: z6.string().nullable().optional().describe("Legenda compartilhada, at\xE9 cada rede adaptar a pr\xF3pria"),
    link: z6.string().nullable().optional(),
    notas_de_escrita: z6.string().optional(),
    data_publicacao: dateSchema5.nullable().optional(),
    hora_publicacao: timeSchema3.nullable().optional().describe("Hora exata. Ganha da janela se as duas vierem"),
    janela: janelaSchema2.nullable().optional().describe("manha = 09:00, tarde = 14:00, noite = 20:00"),
    data_gravacao: dateSchema5.nullable().optional(),
    hora_gravacao: timeSchema3.nullable().optional(),
    temporada: temporadaSchema,
    ordem_episodio: ordemEpisodioSchema,
    pilar_origem: pilarOrigemSchema.optional().describe("Origem do pilar: herdada | escolhida | nenhuma"),
    origem_conteudo_id: z6.string().nullable().optional().describe("Id do conte\xFAdo original quando este item \xE9 derivado ou nova vers\xE3o"),
    tipo_derivacao: tipoDerivacaoSchema.nullable().optional().describe("Tipo de rela\xE7\xE3o com origem_conteudo_id: derivado | recorte | adaptacao | continuacao | nova-versao"),
    depende_da_origem: z6.boolean().optional().describe("true = s\xF3 pode ser publicado ap\xF3s a publica\xE7\xE3o do conte\xFAdo de origem"),
    versao_vigente: z6.boolean().optional().describe("false marca como vers\xE3o anterior substitu\xEDda (sai do estoque livre)"),
    edicao_concluida_em: z6.string().nullable().optional().describe("Data/ISO em que a edi\xE7\xE3o foi finalizada (null limpa)"),
    pronto_para_publicar: z6.boolean().optional().describe("Atalho: true marca edicao_concluida_em agora; false limpa"),
    fluxo_producao: z6.enum(["completo", "simplificado"]).nullable().optional().describe("Override do fluxo de produ\xE7\xE3o (null herda da s\xE9rie)"),
    oticas: z6.array(z6.string().min(1)).optional().describe("Ids ou nomes das \xF3ticas editoriais"),
    oticas_origem: z6.enum(["herdada", "escolhida", "nenhuma"]).optional().describe("Origem das \xF3ticas no conte\xFAdo"),
    temas_relevancia: z6.array(z6.object({
      tema: z6.string().min(1),
      relevancia: z6.enum(["principal", "secundario", "mencao"]).default("principal")
    })).optional().describe("Define relev\xE2ncia de cada tema no conte\xFAdo"),
    obras_relevancia: z6.array(z6.object({
      biblioteca_item_id: z6.string().min(1),
      relevancia: z6.enum(["principal", "secundario", "mencao"]).default("principal")
    })).optional().describe("Define relev\xE2ncia de cada obra da biblioteca no conte\xFAdo"),
    anotacao_id: z6.string().min(1).optional().describe("Id da anota\xE7\xE3o da biblioteca de origem (grava em anotacao_conteudos)")
  };
  async function createContent(session, input) {
    await ensureReviewStageEnabled(session, input.status);
    const lookups = await loadLookups(session);
    const serieId = resolveSerie(lookups, input.serie) ?? null;
    const serie = serieId ? lookups.series.find((s) => s.id === serieId) : null;
    const livros = unirLivros(input.livro_ids, input.biblioteca_item_id);
    let pilarOrigem = null;
    let pilarId = resolvePilar(lookups, input.pilar) ?? null;
    if (input.pilar) {
      pilarOrigem = pilarId ? "escolhida" : null;
    } else if (livros.length > 0) {
      const daObra = pilarIdDeItemDaBiblioteca(lookups.pilares);
      if (daObra) {
        pilarId = daObra;
        pilarOrigem = "escolhida";
      }
    }
    if (!pilarId && serieId) {
      const pilarHerdado = pilarHerdadoNaCadeia(serieId, lookups.series);
      if (pilarHerdado) {
        pilarId = pilarHerdado;
        pilarOrigem = "herdada";
      }
    }
    if (input.pilar_origem !== void 0) {
      pilarOrigem = input.pilar_origem === "nenhuma" ? null : input.pilar_origem;
      if (input.pilar_origem === "nenhuma") pilarId = null;
    }
    const formato = input.formato?.trim() || primeiroFormato(serie?.formato_visual_padrao);
    const herdada = funcaoHerdavelNaCadeia(serieId, lookups.series);
    const escolha = input.funcao ?? (herdada ? "da_serie" : null);
    const funcao = funcaoColumns(escolha);
    const funcaoInicial = escolha === "da_serie" ? herdada : escolha === "nenhuma" ? null : escolha;
    const horaPublicacao = horaEscolhida(input.hora_publicacao, input.janela);
    const modeloYoutube = modeloYoutubeDaSerie(serieId, lookups.series);
    const temporadaId = await temporadaPedida(session, lookups, input.temporada, serieId);
    const now = nowIso();
    const id = newId();
    const tagsSeparadas = separarTags(input.tags);
    const temasPedidos = input.temas !== void 0 || tagsSeparadas.temas.length > 0 ? juntarTemas(input.temas, tagsSeparadas.temas) : void 0;
    const omitidas = await writeCompat("criar conte\xFAdo", {
      id,
      user_id: session.userId,
      title: input.titulo.trim(),
      ...input.fluxo_producao !== void 0 ? { fluxo_producao: input.fluxo_producao } : {},
      ...input.oticas_origem !== void 0 ? { oticas_origem: input.oticas_origem } : {},
      status: input.status,
      series_id: serieId,
      slot_type: serie?.slot_padrao ?? null,
      pilar_id: pilarId,
      ...pilarOrigem || input.pilar_origem === "nenhuma" ? { pilar_origem: input.pilar_origem ?? pilarOrigem } : {},
      biblioteca_item_id: livros[0] ?? null,
      livro_ids: livros,
      formato_visual: formato,
      energia_necessaria: input.energia ?? serie?.energia_padrao ?? null,
      script: input.roteiro ? textToHtml(input.roteiro) : null,
      script_notes: [],
      notes: input.notas?.trim() || null,
      writing_notes: input.notas_de_escrita?.trim() || null,
      referencias: input.referencias ?? null,
      link: input.link || null,
      tags: tagsSeparadas.producao,
      recording_date: input.data_gravacao ?? null,
      recording_time: input.hora_gravacao ?? null,
      recording_date_enabled: Boolean(input.data_gravacao),
      publish_date: input.data_publicacao ?? null,
      publish_time: horaPublicacao ?? null,
      publish_date_enabled: Boolean(input.data_publicacao),
      ...funcao,
      conta_na_grade: input.conta_na_grade ?? contaNaGradePadrao(formato, funcaoInicial),
      conta_na_grade_origem: input.conta_na_grade !== void 0 ? "manual" : "regra",
      legenda_base: input.legenda_base ?? null,
      ...modeloYoutube.titulo ? { youtube_titulo: modeloYoutube.titulo } : {},
      ...modeloYoutube.descricao ? { youtube_descricao: modeloYoutube.descricao } : {},
      ...temporadaId ? { temporada_id: temporadaId } : {},
      ...input.ordem_episodio != null ? { ordem_episodio: input.ordem_episodio } : {},
      ...input.origem_conteudo_id !== void 0 ? { origem_conteudo_id: input.origem_conteudo_id || null } : {},
      ...input.tipo_derivacao !== void 0 ? { tipo_derivacao: input.tipo_derivacao || null } : {},
      ...input.depende_da_origem !== void 0 ? { depende_da_origem: input.depende_da_origem } : {},
      ...input.versao_vigente !== void 0 ? { versao_vigente: input.versao_vigente } : {},
      ...input.edicao_concluida_em !== void 0 ? { edicao_concluida_em: input.edicao_concluida_em || null } : input.pronto_para_publicar !== void 0 ? { edicao_concluida_em: input.pronto_para_publicar ? now : null } : {},
      created_at: now,
      status_entered_at: now,
      updated_at: now
    }, (row2) => session.client.from("contents").insert(row2));
    if (temasPedidos) {
      const gravados = await gravarTemasDoConteudo(session, id, temasPedidos);
      if (gravados.ausente) omitidas.push("temas");
    }
    const [row] = await fetchContents(session, [id]);
    if (input.oticas?.length) {
      const otRes = await session.client.from("oticas").select("id, nome").eq("user_id", session.userId);
      const listaOt = otRes.data ?? [];
      const otIds = input.oticas.map((v) => listaOt.find((o) => o.id === v || String(o.nome ?? "").toLowerCase() === v.trim().toLowerCase())?.id).filter((x) => Boolean(x));
      if (otIds.length > 0) {
        await session.client.from("content_oticas").upsert(otIds.map((otica_id) => ({ content_id: id, otica_id })), { onConflict: "content_id,otica_id" });
      }
    }
    if (input.obras_relevancia?.length) {
      await session.client.from("content_obras").upsert(
        input.obras_relevancia.map((o) => ({ content_id: id, biblioteca_item_id: o.biblioteca_item_id, relevancia: o.relevancia })),
        { onConflict: "content_id,biblioteca_item_id" }
      );
    }
    if (input.anotacao_id) {
      await session.client.from("anotacao_conteudos").upsert(
        { anotacao_id: input.anotacao_id, content_id: id, user_id: session.userId },
        { onConflict: "anotacao_id,content_id" }
      );
    }
    const comTema = await anexarTemas(session, [row]);
    const temporadasCriadas = temporadaId ? (await carregarTemporadas(session)).itens : [];
    return comGravadoSem({ ...contentSummary(comTema.rows[0], lookups), ...episodioView(comTema.rows[0], temporadasCriadas) }, omitidas);
  }
  server.registerTool(
    "criar_ideia",
    {
      title: "Criar ideia",
      description: "Guarda uma ideia nova na aba Ideias do Content OS. Ligada a um item da biblioteca, sem pilar informado, entra em Indica\xE7\xE3o/Resenha.",
      inputSchema: createShape
    },
    tool(async (args, session) => json(await createContent(session, { ...args, status: "Ideia" })))
  );
  server.registerTool(
    "criar_conteudo",
    {
      title: "Criar roteiro",
      description: "Cria um conte\xFAdo j\xE1 como roteiro (ou outro status). Se a s\xE9rie tiver formato ou energia padr\xE3o, eles s\xE3o aplicados. O roteiro pode ser texto simples: par\xE1grafos separados por linha em branco. livro_ids aceita v\xE1rios itens da biblioteca; o primeiro tamb\xE9m fica como origem antiga. Sem pilar informado, um roteiro ligado a um item da biblioteca entra em Indica\xE7\xE3o/Resenha. Num epis\xF3dio de s\xE9rie com temporadas, envie temporada (id ou nome) e, se quiser, ordem_episodio.",
      inputSchema: {
        ...createShape,
        status: statusSchema.default("Roteiro"),
        roteiro: z6.string().optional(),
        formato: z6.string().optional().describe(FORMATO_DESCRICAO),
        energia: energiaSchema.optional(),
        referencias: z6.string().optional()
      }
    },
    tool(async (args, session) => json(await createContent(session, args)))
  );
  server.registerTool(
    "atualizar_conteudo",
    {
      title: "Atualizar conte\xFAdo",
      description: 'Altera campos de um conte\xFAdo existente. S\xF3 os campos enviados mudam. Para limpar pilar, s\xE9rie, data, hora, janela ou livros, envie string vazia, lista vazia ou null. Para mudar status use mudar_status. temas (o agrupamento do roteiro) substitui a lista; nome novo cria o tema. tags \xE9 s\xF3 compatibilidade: o que n\xE3o for gravar/editar vira tema. janela define manha (09:00), tarde (14:00) ou noite (20:00), a menos que hora_publicacao venha junto. funcao \xE9 o antigo funil; null volta para "sem defini\xE7\xE3o". Mudar formato ou fun\xE7\xE3o recalcula conta_na_grade, a menos que ele venha junto. temporada (id ou nome) tem de ser da s\xE9rie do conte\xFAdo (num quadro, da s\xE9rie dele); ordem_episodio \xE9 a posi\xE7\xE3o na ordem manual. Para mover v\xE1rios epis\xF3dios entre quadros ou reordenar, use mover_episodios.',
      inputSchema: {
        id: z6.string().min(1),
        titulo: z6.string().min(1).optional(),
        roteiro: z6.string().optional().describe("Texto do roteiro. Roteiro em modo Carrossel n\xE3o aceita: as telas s\xE3o editadas no app. YouTube longo em blocos usa blocos_youtube."),
        blocos_youtube: z6.array(z6.object({
          id: z6.string().optional(),
          nome: z6.string(),
          roteiro: z6.string(),
          referencias: z6.string()
        })).optional().describe("Blocos do YouTube longo: nome, roteiro em HTML e refer\xEAncias de imagem, som e v\xEDdeo. Substitui os blocos e reescreve o texto corrido."),
        modo_roteiro: z6.enum(["substituir", "acrescentar"]).default("substituir"),
        notas: z6.string().optional(),
        notas_de_escrita: z6.string().optional(),
        referencias: z6.string().optional(),
        pilar: z6.string().nullable().optional(),
        serie: z6.string().nullable().optional(),
        formato: z6.string().nullable().optional().describe(FORMATO_DESCRICAO),
        energia: energiaSchema.nullable().optional(),
        funcao: funcaoSchema.nullable().optional(),
        conta_na_grade: z6.boolean().optional().describe("Se a pe\xE7a conta na grade de frequ\xEAncia"),
        tags: z6.array(z6.string()).optional().describe("Compatibilidade: gravar e editar ficam como marca de produ\xE7\xE3o; o resto vira tema. Os temas vindos daqui somam aos atuais. Prefira temas."),
        temas: z6.array(z6.string().min(1)).max(20).optional().describe("Substitui os temas. Lista vazia tira todos. Nome novo cria o tema"),
        link: z6.string().nullable().optional(),
        data_publicacao: dateSchema5.nullable().optional(),
        hora_publicacao: timeSchema3.nullable().optional(),
        janela: janelaSchema2.nullable().optional().describe("manha, tarde ou noite. null limpa a hora se hora_publicacao n\xE3o vier"),
        data_gravacao: dateSchema5.nullable().optional(),
        hora_gravacao: timeSchema3.nullable().optional(),
        gravado: z6.boolean().optional().describe("true marca como gravado agora; false desfaz"),
        biblioteca_item_id: z6.string().nullable().optional(),
        livro_ids: livrosSchema.optional().describe("Substitui a lista de livros. O primeiro vira a origem antiga, se ela n\xE3o for enviada junto"),
        legenda_base: z6.string().nullable().optional(),
        temporada: temporadaSchema,
        ordem_episodio: ordemEpisodioSchema,
        pilar_origem: pilarOrigemSchema.optional().describe("Origem do pilar: herdada | escolhida | nenhuma"),
        origem_conteudo_id: z6.string().nullable().optional().describe("Id do conte\xFAdo original (null limpa)"),
        tipo_derivacao: tipoDerivacaoSchema.nullable().optional().describe("derivado | recorte | adaptacao | continuacao | nova-versao (null limpa)"),
        depende_da_origem: z6.boolean().optional().describe("true = depende da publica\xE7\xE3o do conte\xFAdo de origem"),
        versao_vigente: z6.boolean().optional().describe("false marca vers\xE3o substitu\xEDda"),
        edicao_concluida_em: z6.string().nullable().optional().describe("Data/ISO em que a edi\xE7\xE3o foi conclu\xEDda (null limpa)"),
        pronto_para_publicar: z6.boolean().optional().describe("true marca edicao_concluida_em agora (se vazio); false limpa"),
        restaurar_padrao_serie: z6.union([z6.boolean(), z6.array(z6.enum(["pilar", "funcao", "oticas"]))]).optional().describe(
          'true (ou ["pilar","funcao","oticas"]) volta pilar/fun\xE7\xE3o/\xF3ticas para heran\xE7a da s\xE9rie ("herdada"), se n\xE3o congelada.'
        ),
        fluxo_producao: z6.enum(["completo", "simplificado"]).nullable().optional().describe("Override do fluxo de produ\xE7\xE3o (null herda da s\xE9rie)"),
        oticas: z6.array(z6.string().min(1)).optional().describe("Substitui as \xF3ticas do conte\xFAdo. Lista vazia limpa."),
        oticas_origem: z6.enum(["herdada", "escolhida", "nenhuma"]).optional(),
        obras_relevancia: z6.array(z6.object({
          biblioteca_item_id: z6.string().min(1),
          relevancia: z6.enum(["principal", "secundario", "mencao"]).default("principal")
        })).optional(),
        anotacao_id: z6.string().min(1).optional().describe("Vincula anota\xE7\xE3o da biblioteca em anotacao_conteudos")
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const [current] = await fetchContents(session, [args.id]);
      const avisosEpisodio = [];
      const patch = {};
      if (args.blocos_youtube !== void 0) {
        const blocos = readYoutubeBlocos(args.blocos_youtube) ?? [];
        patch.youtube_blocos = blocos;
        patch.script = blocosParaHtml(blocos);
      } else if (args.roteiro !== void 0) {
        if (Array.isArray(current.youtube_blocos)) {
          throw new Error("Este YouTube longo est\xE1 em blocos. Envie blocos_youtube com nome, roteiro e refer\xEAncias. Nada foi alterado.");
        }
        patch.script = scriptEditado(current, args.roteiro, args.modo_roteiro);
      }
      if (args.titulo !== void 0) patch.title = args.titulo.trim();
      if (args.notas !== void 0) patch.notes = args.notas.trim() || null;
      if (args.notas_de_escrita !== void 0) patch.writing_notes = args.notas_de_escrita.trim() || null;
      if (args.referencias !== void 0) patch.referencias = args.referencias || null;
      if (args.pilar !== void 0) {
        patch.pilar_id = resolvePilar(lookups, args.pilar ?? "");
        patch.pilar_origem = args.pilar_origem ?? (patch.pilar_id ? "escolhida" : "nenhuma");
      } else if (args.pilar_origem !== void 0) {
        patch.pilar_origem = args.pilar_origem;
        if (args.pilar_origem === "nenhuma") patch.pilar_id = null;
        else if (args.pilar_origem === "herdada") {
          const serieAlvo = args.serie !== void 0 ? resolveSerie(lookups, args.serie ?? "") ?? null : typeof current.series_id === "string" ? current.series_id : null;
          patch.pilar_id = pilarHerdadoNaCadeia(serieAlvo, lookups.series);
        }
      }
      if (args.serie !== void 0) patch.series_id = resolveSerie(lookups, args.serie ?? "");
      if (args.restaurar_padrao_serie) {
        if (current.classificacao_congelada_em) {
          avisosEpisodio.push("Classifica\xE7\xE3o j\xE1 est\xE1 congelada ap\xF3s publica\xE7\xE3o; restaurar_padrao_serie foi ignorado.");
        } else {
          const campos = args.restaurar_padrao_serie === true ? ["pilar", "funcao"] : args.restaurar_padrao_serie;
          const serieAlvo = (patch.series_id !== void 0 ? patch.series_id : current.series_id) ?? null;
          if (campos.includes("pilar")) {
            patch.pilar_origem = "herdada";
            patch.pilar_id = pilarHerdadoNaCadeia(serieAlvo, lookups.series);
          }
          if (campos.includes("funcao")) {
            patch.funcao_origem = "herdada";
            patch.funcao = null;
          }
        }
      }
      if (args.origem_conteudo_id !== void 0) patch.origem_conteudo_id = args.origem_conteudo_id || null;
      if (args.tipo_derivacao !== void 0) patch.tipo_derivacao = args.tipo_derivacao || null;
      if (args.depende_da_origem !== void 0) patch.depende_da_origem = args.depende_da_origem;
      if (args.versao_vigente !== void 0) patch.versao_vigente = args.versao_vigente;
      if (args.edicao_concluida_em !== void 0) {
        patch.edicao_concluida_em = args.edicao_concluida_em || null;
      } else if (args.pronto_para_publicar !== void 0) {
        patch.edicao_concluida_em = args.pronto_para_publicar ? current.edicao_concluida_em ?? nowIso() : null;
      }
      if (args.formato !== void 0) patch.formato_visual = args.formato || null;
      if (args.funcao !== void 0) Object.assign(patch, funcaoColumns(args.funcao));
      if (args.conta_na_grade !== void 0) {
        patch.conta_na_grade = args.conta_na_grade;
        patch.conta_na_grade_origem = "manual";
      } else if ((args.formato !== void 0 || args.funcao !== void 0) && current.conta_na_grade_origem !== "manual") {
        const next = { ...current, ...patch };
        patch.conta_na_grade = contaNaGradePadrao(next.formato_visual, funcaoEfetiva(next, lookups).funcao);
        patch.conta_na_grade_origem = "regra";
      }
      if (args.energia !== void 0) patch.energia_necessaria = args.energia;
      const tagsSeparadas = args.tags !== void 0 ? separarTags(args.tags) : null;
      if (tagsSeparadas) patch.tags = tagsSeparadas.producao;
      if (args.link !== void 0) patch.link = args.link || null;
      if (args.data_gravacao !== void 0) {
        patch.recording_date = args.data_gravacao;
        patch.recording_date_enabled = Boolean(args.data_gravacao);
        if (!args.data_gravacao && args.hora_gravacao === void 0) patch.recording_time = null;
      }
      if (args.hora_gravacao !== void 0) patch.recording_time = args.hora_gravacao;
      const horaPublicacao = horaEscolhida(args.hora_publicacao, args.janela);
      if (args.data_publicacao !== void 0) {
        patch.publish_date = args.data_publicacao;
        patch.publish_date_enabled = Boolean(args.data_publicacao);
        if (!args.data_publicacao && horaPublicacao === void 0) patch.publish_time = null;
      }
      if (horaPublicacao !== void 0) patch.publish_time = horaPublicacao;
      if (args.gravado !== void 0) patch.recorded_at = args.gravado ? current.recorded_at ?? nowIso() : null;
      if (args.gravado && statusRank(current.status) < statusRank("Edi\xE7\xE3o")) {
        patch.status = "Edi\xE7\xE3o";
        patch.status_entered_at = nowIso();
      }
      if (args.legenda_base !== void 0) patch.legenda_base = args.legenda_base || null;
      const serieFinal = (patch.series_id !== void 0 ? patch.series_id : current.series_id) ?? null;
      if (args.temporada !== void 0) {
        patch.temporada_id = await temporadaPedida(session, lookups, args.temporada, serieFinal);
      } else if (patch.series_id !== void 0 && current.temporada_id) {
        const temporadas = await carregarTemporadas(session);
        if (!temporadaNoEscopo(current.temporada_id, serieFinal, seriesNo(lookups), temporadas.itens) || !serieFinal) {
          patch.temporada_id = null;
          avisosEpisodio.push("O conte\xFAdo saiu da temporada, porque ela n\xE3o vale na s\xE9rie nova.");
        }
      }
      if (args.ordem_episodio !== void 0) patch.ordem_episodio = args.ordem_episodio;
      if (args.livro_ids !== void 0 || args.biblioteca_item_id !== void 0) {
        const livros = unirLivros(
          args.livro_ids ?? (Array.isArray(current.livro_ids) ? current.livro_ids : livrosDoConteudo(current)),
          args.biblioteca_item_id
        );
        patch.livro_ids = livros;
        patch.biblioteca_item_id = args.biblioteca_item_id === void 0 ? livros[0] ?? null : args.biblioteca_item_id || null;
      }
      let temasAusente = false;
      let temasPedidos = args.temas;
      if (tagsSeparadas?.temas.length) {
        let base = args.temas;
        if (base === void 0) {
          const atuais = await temasDosConteudos(session, [args.id]);
          base = (atuais.porConteudo.get(args.id) ?? []).map((tema) => tema.id);
        }
        temasPedidos = juntarTemas(base, tagsSeparadas.temas);
      }
      if (temasPedidos !== void 0) {
        const gravados = await gravarTemasDoConteudo(session, args.id, temasPedidos);
        temasAusente = gravados.ausente;
      }
      if (args.fluxo_producao !== void 0) patch.fluxo_producao = args.fluxo_producao;
      if (args.oticas_origem !== void 0) patch.oticas_origem = args.oticas_origem;
      if (args.oticas !== void 0) {
        const otRes = await session.client.from("oticas").select("id, nome").eq("user_id", session.userId);
        const listaOt = otRes.data ?? [];
        const otIds = args.oticas.map((v) => listaOt.find((o) => o.id === v || String(o.nome ?? "").toLowerCase() === v.trim().toLowerCase())?.id).filter((x) => Boolean(x));
        await session.client.from("content_oticas").delete().eq("content_id", args.id);
        if (otIds.length > 0) {
          await session.client.from("content_oticas").upsert(otIds.map((otica_id) => ({ content_id: args.id, otica_id })), { onConflict: "content_id,otica_id" });
        }
        if (args.oticas_origem === void 0) patch.oticas_origem = otIds.length > 0 ? "escolhida" : "nenhuma";
      }
      if (args.obras_relevancia !== void 0) {
        await session.client.from("content_obras").delete().eq("content_id", args.id);
        if (args.obras_relevancia.length > 0) {
          await session.client.from("content_obras").upsert(
            args.obras_relevancia.map((o) => ({ content_id: args.id, biblioteca_item_id: o.biblioteca_item_id, relevancia: o.relevancia })),
            { onConflict: "content_id,biblioteca_item_id" }
          );
        }
      }
      if (args.anotacao_id) {
        await session.client.from("anotacao_conteudos").upsert(
          { anotacao_id: args.anotacao_id, content_id: args.id, user_id: session.userId },
          { onConflict: "anotacao_id,content_id" }
        );
      }
      if (Object.keys(patch).length === 0 && temasPedidos === void 0 && args.oticas === void 0 && args.obras_relevancia === void 0 && !args.anotacao_id) {
        throw new Error("Nenhum campo para atualizar.");
      }
      const omitidas = Object.keys(patch).length > 0 ? await updateContent(session, args.id, patch) : [];
      if (temasAusente) omitidas.push("temas");
      const [row] = await fetchContents(session, [args.id]);
      const comTema = await anexarTemas(session, [row]);
      const detalhe = comGravadoSem(contentDetail(comTema.rows[0], lookups, "texto", (await carregarTemporadas(session)).itens), omitidas);
      return json(avisosEpisodio.length ? { ...detalhe, avisos: avisosEpisodio } : detalhe);
    })
  );
  server.registerTool(
    "mudar_status",
    {
      title: "Mudar status",
      description: "Move conte\xFAdos no fluxo Ideia \u2192 Roteiro \u2192 Revisado (quando ativado) \u2192 Produ\xE7\xE3o \u2192 Edi\xE7\xE3o \u2192 Publicado. D\xE1 para pular ou voltar etapas. Ao sair de Ideia, as notas da ideia viram rascunho do roteiro. Ao voltar para Ideia, o roteiro e o rascunho entram no texto da ideia (o roteiro fica guardado). Produ\xE7\xE3o e Edi\xE7\xE3o exigem t\xEDtulo e roteiro escritos (no carrossel, alguma tela com texto ou imagem). Publicado registra a data de publica\xE7\xE3o e fixa a fun\xE7\xE3o editorial da pe\xE7a.",
      inputSchema: {
        ids: idsSchema2,
        status: statusSchema
      }
    },
    tool(async (args, session) => {
      await ensureReviewStageEnabled(session, args.status);
      const rows = await fetchContents(session, args.ids);
      const lookups = await loadLookups(session);
      const now = nowIso();
      const exigeRoteiro = args.status === "Produ\xE7\xE3o" || args.status === "Edi\xE7\xE3o";
      const blocked = rows.filter(
        (row) => exigeRoteiro && (!row.title?.trim() || !temRoteiroEscrito(row))
      );
      if (blocked.length > 0) {
        throw new Error(
          `Sem t\xEDtulo ou roteiro escrito (no carrossel, alguma tela com texto ou imagem), n\xE3o d\xE1 para ir para ${args.status}: ` + blocked.map((row) => `${row.title || "(sem t\xEDtulo)"} [${row.id}]`).join("; ")
        );
      }
      const changed = [];
      for (const row of rows) {
        const from = normalizeStatus(row.status);
        const patch = { status: args.status, archived_at: null };
        if (from !== args.status) patch.status_entered_at = now;
        const rascunho = from === "Ideia" && args.status !== "Ideia" ? rascunhoDasNotas(row) : null;
        if (rascunho) patch.script = rascunho;
        if (args.status === "Ideia" && from !== "Ideia") {
          const notas = notasAoVoltarParaIdeia(row);
          if (notas !== void 0) patch.notes = notas;
        }
        if (args.status === "Produ\xE7\xE3o" && statusRank(from) < statusRank("Produ\xE7\xE3o") && modoEscrita(row) !== "carrossel") {
          const tags = Array.isArray(row.tags) ? row.tags : [];
          if (!tags.some((tag) => tag.toLowerCase() === "gravar")) patch.tags = [...tags, "gravar"];
        }
        if (args.status === "Publicado" && !row.posted_at) patch.posted_at = now;
        if (args.status === "Publicado" && !row.classificacao_congelada_em) {
          const serieId = typeof row.series_id === "string" ? row.series_id : null;
          if (row.funcao_origem === "herdada") {
            patch.funcao = funcaoHerdavelNaCadeia(serieId, lookups.series);
          }
          const pilarHerdado = row.pilar_origem === "herdada" || !row.pilar_id && row.pilar_origem !== "nenhuma";
          if (pilarHerdado) {
            const resolvido = pilarHerdadoNaCadeia(serieId, lookups.series);
            if (resolvido) {
              patch.pilar_id = resolvido;
              if (!row.pilar_origem) patch.pilar_origem = "herdada";
            }
          }
          patch.classificacao_congelada_em = now;
        }
        if (args.status !== "Publicado" && row.posted_at) patch.posted_at = null;
        if (statusRank(args.status) < statusRank("Edi\xE7\xE3o") && row.recorded_at) patch.recorded_at = null;
        await updateContent(session, row.id, patch);
        if (statusRank(args.status) < statusRank("Edi\xE7\xE3o")) {
          const desmarcado = await session.client.from("recording_block_contents").update({ gravado: false }).eq("content_id", row.id);
          const message2 = desmarcado.error?.message ?? "";
          if (desmarcado.error && !/recording_block_contents|schema cache|does not exist/i.test(message2)) {
            throw new Error(`desmarcar grava\xE7\xE3o: ${message2}`);
          }
        }
        changed.push({ id: row.id, titulo: row.title, de: from, para: args.status });
      }
      return json({ alterados: changed });
    })
  );
  server.registerTool(
    "arquivar_conteudos",
    {
      title: "Arquivar conte\xFAdos",
      description: "Arquiva conte\xFAdos (somem das listas, mas podem voltar). Use desfazer=true para tirar do arquivo.",
      inputSchema: { ids: idsSchema2, desfazer: z6.boolean().default(false) }
    },
    tool(async (args, session) => {
      const rows = await fetchContents(session, args.ids);
      const now = nowIso();
      for (const row of rows) {
        await updateContent(session, row.id, { archived_at: args.desfazer ? null : row.archived_at ?? now });
      }
      return json({ arquivados: !args.desfazer, ids: args.ids });
    })
  );
  server.registerTool(
    "enviar_para_lixeira",
    {
      title: "Enviar para a lixeira",
      description: "Move conte\xFAdos para a lixeira do app. Nada \xE9 apagado de vez; restaurar=true traz de volta.",
      inputSchema: { ids: idsSchema2, restaurar: z6.boolean().default(false) },
      annotations: { destructiveHint: true }
    },
    tool(async (args, session) => {
      await fetchContents(session, args.ids);
      for (const id of args.ids) {
        await updateContent(session, id, { deleted_at: args.restaurar ? null : nowIso() });
      }
      return json({ na_lixeira: !args.restaurar, ids: args.ids });
    })
  );
}

// src/tools/diagnostico.ts
import { z as z7 } from "zod";

// ../src/features/planejamento/lib/capacidadeProducao.ts
var FATOR_DISPONIBILIDADE = {
  recuperacao: 0.45,
  reduzida: 0.6,
  normal: 1,
  ampliada: 1.3,
  "pausa-gravacao": 0
};
function pontosDeEnergia(energia) {
  if (!energia) return null;
  const norm = energia.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  if (norm === "baixa") return 1;
  if (norm === "media") return 2;
  if (norm === "alta") return 3;
  return null;
}
var PONTOS_MEDIOS_POR_ITEM = 2;
function diaIso3(value) {
  if (!value) return null;
  const match2 = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match2?.[1] ?? null;
}
function diasDoIntervalo(inicio, fim) {
  const dias = [];
  let cursor = parseISO(inicio);
  const termo = parseISO(fim);
  while (cursor <= termo && dias.length < 31) {
    dias.push(format(cursor, "yyyy-MM-dd"));
    cursor = addDays(cursor, 1);
  }
  return dias;
}
function resolverEnergia2(content, series) {
  if (content.energiaNecessaria) return content.energiaNecessaria;
  if (!content.seriesId) return null;
  const porId = new Map(series.map((s) => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === "familia") continue;
    if (s.energiaPadrao) return s.energiaPadrao;
  }
  return null;
}
function resolverFluxo(content, series) {
  if (content.fluxoProducao === "simplificado" || content.fluxoProducao === "completo") {
    return content.fluxoProducao;
  }
  if (!content.seriesId) return "completo";
  const porId = new Map(series.map((s) => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === "familia") continue;
    if (s.fluxoProducaoPadrao === "simplificado" || s.fluxoProducaoPadrao === "completo") {
      return s.fluxoProducaoPadrao;
    }
  }
  return "completo";
}
function ehVideoLongo(content) {
  const fmt = (content.formatoVisual ?? "").trim().toLowerCase();
  if (fmt === "video longo" || fmt === "v\xEDdeo longo" || fmt === "video-longo" || fmt === "youtube longo") {
    return true;
  }
  if (content.writingMode === "youtube") return true;
  return (content.plataformas ?? []).some(
    (p) => publicacaoAtiva(p) && p.formatoPublicacao === "video-longo"
  );
}
function estimarEsforcoProducao(content, series = []) {
  const energia = resolverEnergia2(content, series);
  const fluxo = resolverFluxo(content, series);
  const videoLongo = ehVideoLongo(content);
  const baseExplicita = pontosDeEnergia(energia);
  if (baseExplicita != null) {
    let pontos = baseExplicita;
    if (fluxo === "simplificado" && !videoLongo) {
      pontos = Math.max(1, Math.round(pontos * 0.5 * 10) / 10);
    }
    if (videoLongo) {
      pontos = Math.round((pontos + 1.5) * 10) / 10;
    }
    return { energia, pontos, estimativaConservadora: false, fluxo, videoLongo };
  }
  const fallback = videoLongo ? 3.5 : fluxo === "simplificado" ? 1 : PONTOS_MEDIOS_POR_ITEM;
  return { energia: null, pontos: fallback, estimativaConservadora: true, fluxo, videoLongo };
}
function precisaDeProducao(content) {
  const status = normalizeContentStatus(content.status);
  if (status === CONTENT_STATUS.POSTADO || content.postedAt) return false;
  if (estaProntoParaPublicar(content)) return false;
  if (!formatoDispensaGravacao(content) && content.recordedAt) return false;
  return true;
}
function dataDoConteudoNaSemana(content, semana) {
  const candidatas = [
    diaIso3(content.dataGravacaoPrevista),
    diaIso3(content.publishDate),
    ...(content.plataformas ?? []).filter(publicacaoAtiva).map((p) => diaIso3(p.publishDate))
  ].filter((d) => Boolean(d));
  return candidatas.find((d) => d >= semana.inicio && d <= semana.fim) ?? null;
}
function calcularCapacidadeProducao(input) {
  const semana = input.semana;
  const series = input.series ?? [];
  const settings = input.settings ?? {};
  const disponibilidade = input.disponibilidade ?? "normal";
  const fatorDisponibilidade = FATOR_DISPONIBILIDADE[disponibilidade];
  const pausas = input.pausas ?? settings.pausas ?? [];
  const compromissosAgenda = input.compromissosAgenda ?? [];
  const diasGravacaoConfigurados = [
    ...settings.preferencias?.diasGravacao ?? settings.diasGravacao ?? []
  ];
  const limiteGravacoesDia = settings.preferencias?.limiteGravacoesDia ?? settings.limiteGravacoesDia ?? null;
  const gravacaoMetaSemanal = settings.preferencias?.gravacaoMetaSemanal ?? settings.gravacaoMetaSemanal ?? null;
  const pausasGravacaoSet = new Set(diasDePausa(pausas, { tipo: "gravacao" }, semana));
  const semanaTodaPausadaPublicacao = intervaloTodoPausado(pausas, { tipo: "publicacao" }, semana);
  const permitePublicarEstoquePronto = !semanaTodaPausadaPublicacao;
  const agendaBloqueioSet = /* @__PURE__ */ new Set();
  for (const comp of compromissosAgenda) {
    const d = diaIso3(comp.date);
    if (!d || d < semana.inicio || d > semana.fim) continue;
    if (comp.diaInteiro || typeof comp.horasOcupadas === "number" && comp.horasOcupadas >= 6) {
      agendaBloqueioSet.add(d);
    }
  }
  const todosDiasSemana = diasDoIntervalo(semana.inicio, semana.fim);
  const diasDeGravacaoDaSemana = diasGravacaoConfigurados.length > 0 ? todosDiasSemana.filter((d) => diasGravacaoConfigurados.includes(getISODay(parseISO(d)))) : todosDiasSemana;
  const diasBloqueadosPausa = [];
  const diasBloqueadosAgenda = [];
  const diasGravacaoDisponiveis = [];
  for (const d of diasDeGravacaoDaSemana) {
    if (pausasGravacaoSet.has(d)) {
      diasBloqueadosPausa.push(d);
      continue;
    }
    if (agendaBloqueioSet.has(d)) {
      diasBloqueadosAgenda.push(d);
      continue;
    }
    diasGravacaoDisponiveis.push(d);
  }
  let capacidadeBaseItens = null;
  if (diasGravacaoConfigurados.length > 0 && limiteGravacoesDia != null) {
    const tetoPorDias = diasGravacaoDisponiveis.length * limiteGravacoesDia;
    capacidadeBaseItens = gravacaoMetaSemanal != null ? Math.min(gravacaoMetaSemanal, tetoPorDias) : tetoPorDias;
  } else if (gravacaoMetaSemanal != null) {
    const totalDiasBase = Math.max(1, diasDeGravacaoDaSemana.length);
    const proporcaoDisponivel = diasGravacaoDisponiveis.length / totalDiasBase;
    capacidadeBaseItens = Math.floor(gravacaoMetaSemanal * proporcaoDisponivel);
  } else if (limiteGravacoesDia != null) {
    capacidadeBaseItens = diasGravacaoDisponiveis.length * limiteGravacoesDia;
  }
  const capacidadeAjustadaItens = disponibilidade === "pausa-gravacao" ? 0 : capacidadeBaseItens != null ? Math.max(0, Math.floor(capacidadeBaseItens * fatorDisponibilidade)) : null;
  const capacidadePontosEnergia = capacidadeAjustadaItens != null ? capacidadeAjustadaItens * PONTOS_MEDIOS_POR_ITEM : null;
  const itensProducao = [];
  const itensDistribuicao = [];
  const semEstimativaIds = [];
  let esforcoProducaoPontos = 0;
  let totalPublicacoesDistribuicao = 0;
  for (const content of input.contents) {
    if (content.deletedAt || content.archivedAt) continue;
    if (content.versaoVigente === false) continue;
    const dataNaSemana = dataDoConteudoNaSemana(content, semana);
    if (!input.considerarTodosConteudos && !dataNaSemana) continue;
    const titulo = content.title?.trim() || content.id;
    if (precisaDeProducao(content)) {
      const est = estimarEsforcoProducao(content, series);
      if (est.estimativaConservadora) {
        semEstimativaIds.push(content.id);
      }
      esforcoProducaoPontos = Math.round((esforcoProducaoPontos + est.pontos) * 10) / 10;
      itensProducao.push({
        contentId: content.id,
        titulo,
        energia: est.energia,
        pontos: est.estimativaConservadora ? null : est.pontos,
        dataReferencia: dataNaSemana
      });
    } else {
      const plats = (content.plataformas ?? []).filter(publicacaoAtiva).length;
      const contagemPub = Math.max(1, plats);
      totalPublicacoesDistribuicao += contagemPub;
      itensDistribuicao.push({
        contentId: content.id,
        titulo,
        plataformasAtivas: contagemPub,
        esforcoGravacao: 0
      });
    }
  }
  const motivos = [];
  let sobrecarga = false;
  if (disponibilidade === "pausa-gravacao") {
    motivos.push(
      permitePublicarEstoquePronto ? "Semana em pausa de grava\xE7\xE3o: capacidade de produ\xE7\xE3o zerada, mas publica\xE7\xF5es do estoque pronto seguem liberadas." : "Semana em pausa de grava\xE7\xE3o e publica\xE7\xE3o."
    );
    if (itensProducao.length > 0) {
      sobrecarga = true;
      motivos.push(
        `H\xE1 ${itensProducao.length} ${itensProducao.length === 1 ? "item" : "itens"} exigindo produ\xE7\xE3o em uma semana de pausa de grava\xE7\xE3o.`
      );
    }
  }
  if (diasBloqueadosPausa.length > 0) {
    motivos.push(
      `${diasBloqueadosPausa.length} ${diasBloqueadosPausa.length === 1 ? "dia de grava\xE7\xE3o reduzido" : "dias de grava\xE7\xE3o reduzidos"} por pausa editorial.`
    );
  }
  if (diasBloqueadosAgenda.length > 0) {
    motivos.push(
      `${diasBloqueadosAgenda.length} ${diasBloqueadosAgenda.length === 1 ? "dia de grava\xE7\xE3o bloqueado" : "dias de grava\xE7\xE3o bloqueados"} por compromissos de agenda.`
    );
  }
  if (capacidadeAjustadaItens != null && itensProducao.length > capacidadeAjustadaItens) {
    sobrecarga = true;
    motivos.push(
      `Demanda de produ\xE7\xE3o (${itensProducao.length} ${itensProducao.length === 1 ? "item" : "itens"}) excede a capacidade da semana (${capacidadeAjustadaItens}).`
    );
  }
  if (capacidadePontosEnergia != null && esforcoProducaoPontos > capacidadePontosEnergia) {
    sobrecarga = true;
    motivos.push(
      `Esfor\xE7o de energia estimado (${esforcoProducaoPontos} pts) excede o limite sustent\xE1vel da semana (${capacidadePontosEnergia} pts).`
    );
  }
  if (semEstimativaIds.length > 0) {
    motivos.push(
      `${semEstimativaIds.length} ${semEstimativaIds.length === 1 ? "item de produ\xE7\xE3o est\xE1" : "itens de produ\xE7\xE3o est\xE3o"} sem estimativa de energia.`
    );
  }
  return {
    semana,
    disponibilidade,
    fatorDisponibilidade,
    diasGravacaoConfigurados,
    diasGravacaoDisponiveis,
    diasBloqueadosPausa,
    diasBloqueadosAgenda,
    limiteGravacoesDia,
    gravacaoMetaSemanal,
    capacidadeBaseItens,
    capacidadeAjustadaItens,
    capacidadePontosEnergia,
    itensProducao,
    itensDistribuicao,
    totalItensProducao: itensProducao.length,
    totalPublicacoesDistribuicao,
    esforcoProducaoPontos,
    esforcoDistribuicaoPontos: 0,
    semEstimativa: {
      quantidade: semEstimativaIds.length,
      contentIds: semEstimativaIds
    },
    permitePublicarEstoquePronto,
    sobrecarga,
    motivos
  };
}

// ../src/features/editorial/lib/gradeCounts.ts
function dia3(value) {
  if (!value) return null;
  const match2 = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match2?.[1] ?? null;
}
function noPeriodo(data, periodo) {
  return Boolean(data && data >= periodo.inicio && data <= periodo.fim);
}
var TOLERANCIA_TENDENCIA_PP = 5;
function montarMapaDistribuicao(contagens, totalClassificados) {
  const porFuncao = {};
  for (const funcao of FUNCOES) {
    const quantidade = contagens[funcao];
    const percentual = totalClassificados > 0 ? Math.round(quantidade / totalClassificados * 1e3) / 10 : 0;
    porFuncao[funcao] = { quantidade, percentual };
  }
  return { total: totalClassificados, porFuncao };
}
function contagensVaziasPorFuncao() {
  return {
    atrair: 0,
    converter: 0,
    aprofundar: 0,
    comunidade: 0,
    acao: 0,
    reter: 0
  };
}
function distribuicaoJanelaMovel(input) {
  const dias = typeof input.dias === "number" && Number.isFinite(input.dias) && input.dias >= 1 ? Math.floor(input.dias) : 28;
  const fim = dia3(input.hoje) ?? format(/* @__PURE__ */ new Date(), "yyyy-MM-dd");
  const inicio = format(subDays(parseISO(fim), dias - 1), "yyyy-MM-dd");
  const periodo = { inicio, fim };
  const series = input.series ?? [];
  const settings = input.settings ?? {};
  const redeReferenciaId = settings.preferencias?.redeReferenciaId ?? settings.redeReferenciaId ?? null;
  const proporcao = settings.proporcaoFuncoes ?? null;
  const contPlanejado = contagensVaziasPorFuncao();
  const contRealizado = contagensVaziasPorFuncao();
  let totalPlanejado = 0;
  let totalRealizado = 0;
  let semClassPlanejado = 0;
  let semClassRealizado = 0;
  for (const content of input.contents) {
    if (content.deletedAt || content.archivedAt) continue;
    if (content.versaoVigente === false) continue;
    if (content.contaNaGrade === false) continue;
    const funcao = objetivoDoConteudo(content, series);
    if (!contaNaGradePadrao(content.formatoVisual, funcao)) continue;
    const ref = referenciaPublicacao(content, { redeReferenciaId });
    if (ref.soEmOutrasRedes) continue;
    const publicado = ref.publicada || normalizeContentStatus(content.status) === CONTENT_STATUS.POSTADO || Boolean(content.postedAt);
    const dataItem = publicado ? dia3(ref.publicacao?.realizadaManualEm) ?? dia3(ref.publicacao?.realizadaApiEm) ?? dia3(content.postedAt) ?? ref.data ?? dia3(content.publishDate) : ref.data ?? dia3(content.publishDate);
    if (!noPeriodo(dataItem, periodo)) continue;
    if (funcao) {
      contPlanejado[funcao] += 1;
      totalPlanejado += 1;
      if (publicado) {
        contRealizado[funcao] += 1;
        totalRealizado += 1;
      }
    } else {
      semClassPlanejado += 1;
      if (publicado) semClassRealizado += 1;
    }
  }
  for (const extra of input.itensExtras ?? []) {
    const dataItem = dia3(extra.data);
    if (!noPeriodo(dataItem, periodo)) continue;
    if (extra.funcao) {
      contPlanejado[extra.funcao] += 1;
      totalPlanejado += 1;
      if (extra.publicado) {
        contRealizado[extra.funcao] += 1;
        totalRealizado += 1;
      }
    } else {
      semClassPlanejado += 1;
      if (extra.publicado) semClassRealizado += 1;
    }
  }
  const planejado = montarMapaDistribuicao(contPlanejado, totalPlanejado);
  const realizado = montarMapaDistribuicao(contRealizado, totalRealizado);
  const usarPlanejadoNoDesvio = totalRealizado === 0 && totalPlanejado > 0;
  const tendencia28d = FUNCOES.map((funcao) => {
    const metaRaw = proporcao?.[funcao];
    const metaPercentual = typeof metaRaw === "number" && Number.isFinite(metaRaw) ? metaRaw : null;
    const real = realizado.porFuncao[funcao];
    const plan = planejado.porFuncao[funcao];
    const referenciaPct = usarPlanejadoNoDesvio ? plan.percentual : real.percentual;
    const desvioPercentual = metaPercentual != null ? Math.round((referenciaPct - metaPercentual) * 10) / 10 : null;
    let status = "sem-meta";
    if (desvioPercentual != null) {
      if (desvioPercentual < -TOLERANCIA_TENDENCIA_PP) status = "abaixo";
      else if (desvioPercentual > TOLERANCIA_TENDENCIA_PP) status = "acima";
      else status = "equilibrado";
    }
    return {
      funcao,
      rotulo: FUNCAO_LABELS[funcao],
      metaPercentual,
      realizadoQuantidade: real.quantidade,
      realizadoPercentual: real.percentual,
      planejadoQuantidade: plan.quantidade,
      planejadoPercentual: plan.percentual,
      desvioPercentual,
      status
    };
  });
  return {
    periodo: { inicio, fim, dias },
    planejado,
    realizado,
    tendencia28d,
    semClassificacao: {
      planejado: semClassPlanejado,
      realizado: semClassRealizado
    }
  };
}

// ../src/features/editorial/lib/apuracaoSerie.ts
function dentro(data, intervalo) {
  return data >= intervalo.inicio && data <= intervalo.fim;
}
var STATUS_DESCONSIDERADO = /* @__PURE__ */ new Set(["cancelado", "descartado"]);
var STATUS_PUBLICADO = /* @__PURE__ */ new Set(["publicado", "published", "postado", "realizado"]);
function dataDoConteudoNoIntervalo(content, intervalo) {
  let melhorData = null;
  let publicado = Boolean(content.realizada) || Boolean(content.status && STATUS_PUBLICADO.has(content.status.toLowerCase()));
  const testar = (raw, ehPub) => {
    if (!raw) return;
    const dia4 = raw.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia4)) return;
    if (!dentro(dia4, intervalo)) return;
    if (!melhorData || dia4 < melhorData) melhorData = dia4;
    if (ehPub) publicado = true;
  };
  if (Array.isArray(content.publications) && content.publications.length > 0) {
    for (const pub of content.publications) {
      if (pub.status && STATUS_DESCONSIDERADO.has(pub.status.toLowerCase())) continue;
      const pubRealizada = Boolean(pub.publishedAt) || Boolean(pub.status && STATUS_PUBLICADO.has(pub.status.toLowerCase()));
      testar(pub.publishedAt ?? pub.scheduledDate, pubRealizada);
    }
  }
  if (!melhorData) {
    testar(content.publishedAt ?? content.data ?? content.scheduledDate, publicado || Boolean(content.publishedAt));
  }
  return { data: melhorData, publicado };
}
function escalarNumeroNoIntervalo(valor, unidade, aPartirDe, ancora, intervalo) {
  if (typeof valor !== "number" || !Number.isFinite(valor)) return null;
  return expectativaNoIntervalo(
    { vezes: valor, unidade, aPartirDe, ...ancora ? { ancora } : {} },
    intervalo.inicio,
    intervalo.fim
  );
}
function apurarFamiliaColetiva(familia, series, contents, postIts, intervalo, pausas = []) {
  const arvore2 = series.some((s) => s.id === familia.id) ? series : [...series, familia];
  const idsSubarvore = idsDaSubarvore(familia.id, arvore2);
  idsSubarvore.add(familia.id);
  const filhosDiretos = filhosDaSerie(familia.id, arvore2).map((no) => arvore2.find((s) => s.id === no.id)).filter((s) => Boolean(s));
  const donoDiretoPorId = /* @__PURE__ */ new Map();
  donoDiretoPorId.set(familia.id, familia.id);
  for (const filho of filhosDiretos) {
    donoDiretoPorId.set(filho.id, filho.id);
    for (const descId of idsDaSubarvore(filho.id, arvore2)) {
      donoDiretoPorId.set(descId, filho.id);
    }
  }
  const contribMapa = /* @__PURE__ */ new Map();
  for (const filho of filhosDiretos) {
    contribMapa.set(filho.id, {
      serieId: filho.id,
      nome: filho.name?.trim() || "S\xE9rie",
      modo: modoDaSerie(filho),
      situacao: situacaoDaSerie(filho),
      planejados: 0,
      confirmados: 0,
      publicados: 0,
      total: 0
    });
  }
  const ensureContrib = (serieId) => {
    const existente = contribMapa.get(serieId);
    if (existente) return existente;
    const encontrada = arvore2.find((s) => s.id === serieId);
    const nova = {
      serieId,
      nome: encontrada?.name?.trim() || "Fam\xEDlia",
      modo: modoDaSerie(encontrada),
      situacao: situacaoDaSerie(encontrada),
      planejados: 0,
      confirmados: 0,
      publicados: 0,
      total: 0
    };
    contribMapa.set(serieId, nova);
    return nova;
  };
  let planejados = 0;
  let confirmados = 0;
  let publicados = 0;
  const conteudosVistos = /* @__PURE__ */ new Set();
  const contentIdsContados = /* @__PURE__ */ new Set();
  for (const content of contents) {
    if (content.tipo === "repost") continue;
    if (content.status && STATUS_DESCONSIDERADO.has(content.status.toLowerCase())) continue;
    const serieId = content.serieId ?? content.seriesId ?? null;
    if (!serieId || !idsSubarvore.has(serieId)) continue;
    const { data, publicado } = dataDoConteudoNoIntervalo(content, intervalo);
    if (!data) continue;
    const ehReservaPostIt = Boolean(content.postItId) && content.etapa === "planejamento";
    const chaveUnica = ehReservaPostIt ? `reserva:${content.postItId ?? content.id}` : `conteudo:${content.espacoId ?? content.contentId ?? content.id}`;
    if (conteudosVistos.has(chaveUnica)) continue;
    conteudosVistos.add(chaveUnica);
    if (!ehReservaPostIt) {
      contentIdsContados.add(content.contentId ?? content.id);
    }
    const donoId = donoDiretoPorId.get(serieId) ?? familia.id;
    const contrib = ensureContrib(donoId);
    if (ehReservaPostIt) {
      planejados += 1;
      contrib.planejados += 1;
    } else if (publicado) {
      publicados += 1;
      contrib.publicados += 1;
      contrib.total += 1;
    } else {
      confirmados += 1;
      contrib.confirmados += 1;
      contrib.total += 1;
    }
  }
  const postItsVistos = /* @__PURE__ */ new Set();
  for (const postIt of postIts) {
    if (postIt.status && STATUS_DESCONSIDERADO.has(postIt.status.toLowerCase())) continue;
    if (postIt.contentId && contentIdsContados.has(postIt.contentId)) continue;
    if (postItsVistos.has(postIt.id)) continue;
    const serieId = postIt.serieId ?? postIt.seriesId ?? null;
    if (!serieId || !idsSubarvore.has(serieId)) continue;
    const rawData = postIt.data ?? postIt.date ?? postIt.scheduledDate ?? null;
    if (!rawData) continue;
    const dia4 = rawData.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia4) || !dentro(dia4, intervalo)) continue;
    postItsVistos.add(postIt.id);
    const donoId = donoDiretoPorId.get(serieId) ?? familia.id;
    const contrib = ensureContrib(donoId);
    planejados += 1;
    contrib.planejados += 1;
  }
  const faixaRaw = faixaColetivaDaFamilia(familia);
  const faixa = faixaRaw ? {
    minimo: escalarNumeroNoIntervalo(faixaRaw.minimo, faixaRaw.unidade, faixaRaw.aPartirDe, faixaRaw.ancora, intervalo),
    meta: escalarNumeroNoIntervalo(faixaRaw.meta, faixaRaw.unidade, faixaRaw.aPartirDe, faixaRaw.ancora, intervalo),
    maximo: escalarNumeroNoIntervalo(faixaRaw.maximo, faixaRaw.unidade, faixaRaw.aPartirDe, faixaRaw.ancora, intervalo)
  } : null;
  const totalConfirmadosEPublicados = confirmados + publicados;
  const statusFaixa = avaliarFaixaFrequencia(totalConfirmadosEPublicados, faixa);
  const referenciaMeta = faixa?.meta ?? faixa?.minimo ?? null;
  const restantesParaMeta = referenciaMeta != null ? Math.max(0, referenciaMeta - totalConfirmadosEPublicados) : 0;
  const pendenciasIndividuais = [];
  for (const filho of filhosDiretos) {
    if (ehQuadroNaArvore(filho.id, arvore2)) continue;
    if (!entraNaCobranca(filho, intervalo, intervalo.fim)) continue;
    const freqFilho = lerFrequencia({
      frequenciaRecomendada: filho.frequenciaRecomendada,
      minimo: filho.frequenciaMinimo,
      vezes: filho.frequenciaVezes,
      maximo: filho.frequenciaMaximo,
      unidade: filho.frequenciaUnidade,
      aPartirDe: filho.frequenciaAPartirDe,
      ancora: filho.frequenciaAncora
    });
    if (freqFilho.unidade === "sob-demanda") continue;
    const minFilho = escalarNumeroNoIntervalo(freqFilho.minimo, freqFilho.unidade, freqFilho.aPartirDe, freqFilho.ancora, intervalo);
    const metaFilho = escalarNumeroNoIntervalo(freqFilho.vezes, freqFilho.unidade, freqFilho.aPartirDe, freqFilho.ancora, intervalo);
    const maxFilho = escalarNumeroNoIntervalo(freqFilho.maximo, freqFilho.unidade, freqFilho.aPartirDe, freqFilho.ancora, intervalo);
    if (minFilho == null && metaFilho == null && maxFilho == null) continue;
    const realizadoFilho = contribMapa.get(filho.id)?.total ?? 0;
    const statusFilho = avaliarFaixaFrequencia(realizadoFilho, { minimo: minFilho, meta: metaFilho, maximo: maxFilho });
    const faltamParaMinimo = minFilho != null ? Math.max(0, minFilho - realizadoFilho) : 0;
    const faltamParaMeta = metaFilho != null ? Math.max(0, metaFilho - realizadoFilho) : 0;
    if (statusFilho === "abaixo-minimo" || minFilho == null && metaFilho != null && realizadoFilho < metaFilho) {
      pendenciasIndividuais.push({
        serieId: filho.id,
        nome: filho.name?.trim() || "S\xE9rie",
        realizado: realizadoFilho,
        minimo: minFilho,
        meta: metaFilho,
        maximo: maxFilho,
        statusFaixa: statusFilho,
        faltamParaMinimo,
        faltamParaMeta
      });
    }
  }
  const pausadaNoIntervalo = pausas.length > 0 && (intervaloTodoPausado(pausas, { tipo: "publicacao" }, intervalo) || filhosDiretos.length > 0 && filhosDiretos.every((f) => intervaloTodoPausado(pausas, { tipo: "serie", serieIds: /* @__PURE__ */ new Set([f.id]) }, intervalo)));
  return {
    familiaId: familia.id,
    nome: familia.name?.trim() || "Fam\xEDlia",
    coletivaAtiva: faixa !== null,
    faixa,
    statusFaixa,
    planejados,
    confirmados,
    publicados,
    totalConfirmadosEPublicados,
    totalComPlanejados: planejados + totalConfirmadosEPublicados,
    restantesParaMeta,
    contribuicoesPorSerie: [...contribMapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    pendenciasIndividuais: pendenciasIndividuais.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    pausadaNoIntervalo
  };
}

// ../src/features/editorial/lib/oticas.ts
function unicas(ids) {
  if (!ids || ids.length === 0) return [];
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
}
function resolverOticas(content, series) {
  const proprias = unicas(content.oticaIds);
  if (content.classificacaoCongeladaEm) {
    return {
      oticaIds: content.oticasOrigem === "nenhuma" ? [] : proprias,
      origemSerieId: null,
      estado: "congelada"
    };
  }
  if (content.oticasOrigem === "nenhuma") {
    return { oticaIds: [], origemSerieId: null, estado: "nenhuma" };
  }
  if (content.oticasOrigem === "escolhida") {
    return { oticaIds: proprias, origemSerieId: null, estado: "escolhida" };
  }
  if (proprias.length > 0 && !content.oticasOrigem) {
    return { oticaIds: proprias, origemSerieId: null, estado: "escolhida" };
  }
  const serieId = content.seriesId?.trim();
  if (!serieId) {
    return {
      oticaIds: proprias,
      origemSerieId: null,
      estado: proprias.length > 0 ? "escolhida" : "vazia"
    };
  }
  const porId = new Map(series.map((s) => [s.id, s]));
  const propria = porId.get(serieId);
  const cadeia = [
    ...propria ? [propria] : [],
    ...ancestraisDaSerie(serieId, series).map((no) => porId.get(no.id)).filter((s) => Boolean(s))
  ];
  for (const no of cadeia) {
    if (no.oticasHeranca === "nenhuma") {
      return { oticaIds: [], origemSerieId: no.id, estado: "nenhuma" };
    }
    const idsNo = unicas(no.oticaIds);
    if (idsNo.length > 0 || no.oticasHeranca === "personalizada") {
      return {
        oticaIds: idsNo,
        origemSerieId: no.id,
        estado: idsNo.length > 0 ? "herdada" : "vazia"
      };
    }
  }
  return { oticaIds: [], origemSerieId: null, estado: "vazia" };
}
function oticasDoConteudo(content, series) {
  return resolverOticas(content, series).oticaIds;
}
function distribuicaoPorOtica(input) {
  const oticaPorId = new Map(input.oticas.map((o) => [o.id, o]));
  const contagem = /* @__PURE__ */ new Map();
  let comOtica = 0;
  let semOtica = 0;
  for (const content of input.contents) {
    const ids = oticasDoConteudo(content, input.series);
    if (ids.length === 0) {
      semOtica += 1;
      continue;
    }
    comOtica += 1;
    for (const id of ids) {
      contagem.set(id, (contagem.get(id) ?? 0) + 1);
    }
  }
  const total = input.contents.length;
  const itens = [...contagem.entries()].map(([oticaId, quantidade]) => {
    const otica = oticaPorId.get(oticaId);
    return {
      oticaId,
      nome: otica?.nome ?? oticaId,
      cor: otica?.cor ?? null,
      quantidade,
      percentual: total > 0 ? Math.round(quantidade / total * 100) : 0
    };
  }).sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    totalConteudos: total,
    comOtica,
    semOtica,
    itens
  };
}

// ../src/features/editorial/lib/diversidadeTematica.ts
var PESOS_RELEVANCIA_PADRAO = {
  principal: 1,
  secundario: 0.5,
  mencao: 0
};
var RELACOES_PROPAGAVEIS = /* @__PURE__ */ new Set(["pertence_a", "criado_por", "adaptacao_de"]);
function normKey(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}
function diffDays(aIso, bIso) {
  const a = (/* @__PURE__ */ new Date(`${aIso.slice(0, 10)}T12:00:00Z`)).getTime();
  const b = (/* @__PURE__ */ new Date(`${bIso.slice(0, 10)}T12:00:00Z`)).getTime();
  return Math.round((b - a) / 864e5);
}
function resolverAssuntosDoConteudo(input) {
  const pesos = {
    ...PESOS_RELEVANCIA_PADRAO,
    ...input.pesos ?? {}
  };
  const temaPorId = new Map(input.temas.map((t) => [t.id, t]));
  const temaPorBibId = /* @__PURE__ */ new Map();
  const temaPorNomeNorm = /* @__PURE__ */ new Map();
  for (const t of input.temas) {
    if (t.bibliotecaItemId) temaPorBibId.set(t.bibliotecaItemId, t);
    temaPorNomeNorm.set(normKey(t.nome), t);
    for (const sin of t.sinonimos ?? []) {
      if (sin.trim()) temaPorNomeNorm.set(normKey(sin), t);
    }
  }
  const obraPorId = new Map((input.obras ?? []).map((o) => [o.id, o]));
  const relacoesPorOrigem = /* @__PURE__ */ new Map();
  for (const rel of input.relacoes) {
    if (!RELACOES_PROPAGAVEIS.has(rel.tipoRelacao)) continue;
    const list = relacoesPorOrigem.get(rel.temaOrigemId) ?? [];
    list.push(rel);
    relacoesPorOrigem.set(rel.temaOrigemId, list);
  }
  const resolvidos = /* @__PURE__ */ new Map();
  const registrar = (entry) => {
    const atual = resolvidos.get(entry.chave);
    if (!atual || entry.peso > atual.peso) {
      resolvidos.set(entry.chave, entry);
    }
  };
  const propagarTema = (temaId, relevancia, peso, caminhoAtual, visitados) => {
    if (visitados.has(temaId)) return;
    const tema = temaPorId.get(temaId);
    if (!tema) return;
    visitados.add(temaId);
    const caminho = [...caminhoAtual, tema.nome];
    registrar({
      chave: `tema:${tema.id}`,
      nome: tema.nome,
      categoria: tema.categoria ?? "outro",
      peso,
      relevancia,
      caminho
    });
    for (const rel of relacoesPorOrigem.get(tema.id) ?? []) {
      propagarTema(rel.temaDestinoId, relevancia, peso, caminho, new Set(visitados));
    }
  };
  const vinculosTemas = input.conteudo.temas?.length ? [...input.conteudo.temas] : (input.conteudo.temaIds ?? []).map((temaId) => ({ temaId, relevancia: "principal" }));
  for (const v of vinculosTemas) {
    const rel = v.relevancia ?? "principal";
    const peso = pesos[rel] ?? 1;
    propagarTema(v.temaId, rel, peso, [], /* @__PURE__ */ new Set());
  }
  const vinculosObras = input.conteudo.obras?.length ? [...input.conteudo.obras] : [
    ...input.conteudo.livroIds ?? [],
    ...input.conteudo.bibliotecaItemId ? [input.conteudo.bibliotecaItemId] : []
  ].filter((id, i, arr) => Boolean(id) && arr.indexOf(id) === i).map((bibliotecaItemId) => ({ bibliotecaItemId, relevancia: "principal" }));
  for (const v of vinculosObras) {
    const rel = v.relevancia ?? "principal";
    const peso = pesos[rel] ?? 1;
    const obra = obraPorId.get(v.bibliotecaItemId);
    const tituloObra = obra?.titulo ?? v.bibliotecaItemId;
    registrar({
      chave: `obra:${v.bibliotecaItemId}`,
      nome: tituloObra,
      categoria: "obra",
      peso,
      relevancia: rel,
      caminho: [tituloObra]
    });
    const temaDaObra = temaPorBibId.get(v.bibliotecaItemId);
    if (temaDaObra) {
      propagarTema(temaDaObra.id, rel, peso, [], /* @__PURE__ */ new Set());
    }
    if (obra?.autorDiretor?.trim()) {
      const autores = obra.autorDiretor.split(/[,;&/]/).map((s) => s.trim()).filter(Boolean);
      for (const autor of autores) {
        const temaAutor = temaPorNomeNorm.get(normKey(autor));
        if (temaAutor) {
          propagarTema(temaAutor.id, rel, peso, [tituloObra], /* @__PURE__ */ new Set());
        } else {
          registrar({
            chave: `autor:${normKey(autor)}`,
            nome: autor,
            categoria: "autor",
            peso,
            relevancia: rel,
            caminho: [tituloObra, autor]
          });
        }
      }
    }
    const sagaNome = obra?.nomeDaSerie?.trim() || obra?.serieColecao?.trim();
    if (sagaNome) {
      const temaSaga = temaPorNomeNorm.get(normKey(sagaNome));
      if (temaSaga) {
        propagarTema(temaSaga.id, rel, peso, [tituloObra], /* @__PURE__ */ new Set());
      } else {
        registrar({
          chave: `saga:${normKey(sagaNome)}`,
          nome: sagaNome,
          categoria: "saga",
          peso,
          relevancia: rel,
          caminho: [tituloObra, sagaNome]
        });
      }
    }
  }
  return [...resolvidos.values()];
}
function analisarConcentracaoTematica(input) {
  const janelaDias = input.config?.janelaDias ?? 7;
  const limitePeso = input.config?.limitePesoJanela ?? 2;
  const excecoes = input.excecoes ?? [];
  const porAssunto = /* @__PURE__ */ new Map();
  for (const conteudo of input.conteudos) {
    if (!conteudo.data) continue;
    const assuntos = resolverAssuntosDoConteudo({
      conteudo,
      temas: input.temas,
      relacoes: input.relacoes,
      obras: input.obras,
      pesos: input.config?.pesosRelevancia
    });
    for (const assunto of assuntos) {
      if (assunto.peso <= 0) continue;
      const lista = porAssunto.get(assunto.chave) ?? [];
      lista.push({
        contentId: conteudo.id,
        titulo: conteudo.titulo?.trim() || conteudo.id,
        data: conteudo.data.slice(0, 10),
        seriesId: conteudo.seriesId ?? null,
        platformIds: conteudo.platformIds ?? [],
        assunto
      });
      porAssunto.set(assunto.chave, lista);
    }
  }
  const alertas = [];
  for (const [chave, ocorrencias] of porAssunto.entries()) {
    const ordenadas = [...ocorrencias].sort((a, b) => a.data.localeCompare(b.data));
    let melhorJanela = null;
    for (let i = 0; i < ordenadas.length; i += 1) {
      const inicio = ordenadas[i].data;
      const grupo = [];
      let pesoTotal = 0;
      const vistosNoGrupo = /* @__PURE__ */ new Set();
      for (let j = i; j < ordenadas.length; j += 1) {
        const oc = ordenadas[j];
        if (diffDays(inicio, oc.data) >= janelaDias) break;
        if (vistosNoGrupo.has(oc.contentId)) continue;
        vistosNoGrupo.add(oc.contentId);
        grupo.push(oc);
        pesoTotal += oc.assunto.peso;
      }
      if (pesoTotal >= limitePeso && grupo.length >= 2) {
        const fim = grupo[grupo.length - 1].data;
        if (!melhorJanela || pesoTotal > melhorJanela.peso) {
          melhorJanela = { peso: pesoTotal, itens: grupo, inicio, fim };
        }
      }
    }
    if (!melhorJanela) continue;
    const alvoPuro = chave.includes(":") ? chave.slice(chave.indexOf(":") + 1) : chave;
    const cobertoPorExcecao = excecoes.some(
      (ex) => (ex.alvoId === alvoPuro || ex.alvoId === chave) && ex.inicio.slice(0, 10) <= melhorJanela.inicio && ex.fim.slice(0, 10) >= melhorJanela.fim
    );
    if (cobertoPorExcecao) continue;
    const primeiro = melhorJanela.itens[0].assunto;
    const seriesSet = new Set(melhorJanela.itens.map((it) => it.seriesId).filter(Boolean));
    const resumoCaminhos = melhorJanela.itens.map((it) => `"${it.titulo}" (${it.data}${it.assunto.caminho.length > 1 ? ` via ${it.assunto.caminho.join(" \u2192 ")}` : ""})`).join(", ");
    alertas.push({
      chaveAssunto: chave,
      nomeAssunto: primeiro.nome,
      categoria: primeiro.categoria,
      pesoAcumulado: Number(melhorJanela.peso.toFixed(2)),
      limitePeso,
      janelaInicio: melhorJanela.inicio,
      janelaFim: melhorJanela.fim,
      conteudos: melhorJanela.itens.map((it) => ({
        contentId: it.contentId,
        titulo: it.titulo,
        data: it.data,
        seriesId: it.seriesId,
        peso: it.assunto.peso,
        relevancia: it.assunto.relevancia,
        caminho: it.assunto.caminho
      })),
      seriesDistintas: seriesSet.size,
      mensagem: `Concentra\xE7\xE3o de "${primeiro.nome}" (peso ${Number(melhorJanela.peso.toFixed(2))} em ${janelaDias} dias, ${melhorJanela.inicio} a ${melhorJanela.fim}): ${resumoCaminhos}.`
    });
  }
  return alertas.sort((a, b) => b.pesoAcumulado - a.pesoAcumulado || a.nomeAssunto.localeCompare(b.nomeAssunto, "pt-BR"));
}
function avaliarContinuidadeTematica(input) {
  const resultado = [];
  for (const regra of input.regras) {
    if (regra.ativo === false) continue;
    const chave = `${regra.escopoTipo}:${regra.alvoId}`;
    const ultima = input.ultimaAparicaoPorAlvo.get(chave) ?? null;
    const nome = regra.alvoNome ?? regra.alvoId;
    if (!ultima) {
      resultado.push({
        regraId: regra.id,
        escopoTipo: regra.escopoTipo,
        alvoId: regra.alvoId,
        alvoNome: nome,
        ultimaAparicao: null,
        diasDesdeUltima: null,
        situacao: "sem-historico",
        bonusPrioridade: 10,
        mensagem: `${nome}: ainda sem apari\xE7\xE3o registrada (oportunidade dispon\xEDvel).`
      });
      continue;
    }
    const dias = Math.max(0, diffDays(ultima, input.hoje));
    if (regra.intervaloMinDias != null && dias < regra.intervaloMinDias) {
      resultado.push({
        regraId: regra.id,
        escopoTipo: regra.escopoTipo,
        alvoId: regra.alvoId,
        alvoNome: nome,
        ultimaAparicao: ultima,
        diasDesdeUltima: dias,
        situacao: "recente",
        bonusPrioridade: -10,
        mensagem: `${nome}: apareceu h\xE1 ${dias} dia(s) (intervalo m\xEDnimo de ${regra.intervaloMinDias}d).`
      });
    } else if (regra.intervaloMaxDias != null && dias >= regra.intervaloMaxDias) {
      resultado.push({
        regraId: regra.id,
        escopoTipo: regra.escopoTipo,
        alvoId: regra.alvoId,
        alvoNome: nome,
        ultimaAparicao: ultima,
        diasDesdeUltima: dias,
        situacao: "oportunidade-retomada",
        bonusPrioridade: 25,
        mensagem: `${nome}: h\xE1 ${dias} dias sem aparecer (refer\xEAncia m\xE1xima ${regra.intervaloMaxDias}d) \u2014 oportunidade de retomada.`
      });
    } else if (regra.intervaloDesejadoDias != null && dias >= regra.intervaloDesejadoDias) {
      resultado.push({
        regraId: regra.id,
        escopoTipo: regra.escopoTipo,
        alvoId: regra.alvoId,
        alvoNome: nome,
        ultimaAparicao: ultima,
        diasDesdeUltima: dias,
        situacao: "priorizar",
        bonusPrioridade: 15,
        mensagem: `${nome}: h\xE1 ${dias} dias sem aparecer (desejado ${regra.intervaloDesejadoDias}d) \u2014 ganha prioridade nas sugest\xF5es.`
      });
    } else {
      resultado.push({
        regraId: regra.id,
        escopoTipo: regra.escopoTipo,
        alvoId: regra.alvoId,
        alvoNome: nome,
        ultimaAparicao: ultima,
        diasDesdeUltima: dias,
        situacao: "no-ritmo",
        bonusPrioridade: 0,
        mensagem: `${nome}: \xFAltima apari\xE7\xE3o h\xE1 ${dias} dia(s), dentro do ritmo desejado.`
      });
    }
  }
  return resultado;
}

// ../src/features/editorial/lib/focosEditoriais.ts
function focoVigenteNaJanela(foco, janela) {
  if (foco.status !== "ativo") return false;
  return foco.inicio.slice(0, 10) <= janela.fim.slice(0, 10) && foco.fim.slice(0, 10) >= janela.inicio.slice(0, 10);
}
function focosVigentesNaJanela(focos, janela) {
  return focos.filter((f) => focoVigenteNaJanela(f, janela));
}
function bonusPrioridadeDoFoco(prioridade) {
  if (prioridade === "alta") return 35;
  if (prioridade === "baixa") return 12;
  return 22;
}
function frequenciaSemanalDoFoco(foco) {
  const base = foco.frequenciaDesejada ?? foco.frequenciaMinimo ?? 0;
  if (!base || base <= 0) return 0;
  if (foco.frequenciaUnidade === "quinzena") return base / 2;
  if (foco.frequenciaUnidade === "mes") return base / 4;
  return base;
}
function detectarConflitosFocos(input) {
  const ativos = focosVigentesNaJanela(input.focos, input.janela);
  const conflitos = [];
  const seriePorId2 = new Map(input.series.map((s) => [s.id, s]));
  const porAlvo = /* @__PURE__ */ new Map();
  for (const foco of ativos) {
    const key = `${foco.alvoTipo}:${foco.alvoId ?? foco.alvoNome ?? foco.id}`;
    const list = porAlvo.get(key) ?? [];
    list.push(foco);
    porAlvo.set(key, list);
  }
  for (const [, lista] of porAlvo.entries()) {
    if (lista.length > 1) {
      conflitos.push({
        codigo: "focos-duplicados-no-mesmo-alvo",
        focoIds: lista.map((f) => f.id),
        severidade: "alerta",
        mensagem: `H\xE1 ${lista.length} focos simult\xE2neos sobre o mesmo alvo (${lista.map((f) => f.nome).join(" e ")}).`
      });
    }
  }
  for (const foco of ativos) {
    if (foco.alvoTipo !== "quadro" || !foco.alvoId) continue;
    const quadro = seriePorId2.get(foco.alvoId);
    const pai = quadro?.parentId ? seriePorId2.get(quadro.parentId) : null;
    if (!pai) continue;
    const freqFoco = frequenciaSemanalDoFoco(foco);
    if (freqFoco <= 0) continue;
    const freqPai = pai.frequenciaUnidade === "semana" ? pai.frequenciaVezes ?? 0 : pai.frequenciaUnidade === "quinzena" ? (pai.frequenciaVezes ?? 0) / 2 : 0;
    if (freqPai > 0 && freqFoco > freqPai && foco.ocupaVagaSeriePai !== false) {
      if (foco.acaoExcedente === "sinalizar" || !foco.acaoExcedente) {
        conflitos.push({
          codigo: "foco-excede-serie-pai",
          focoIds: [foco.id],
          severidade: "conflito",
          mensagem: `O foco "${foco.nome}" pede ${freqFoco}/sem no quadro, acima da frequ\xEAncia da s\xE9rie "${pai.name}" (${freqPai}/sem).`,
          opcoesResolucao: [
            "usar_vagas_existentes",
            "expandir_serie_temporariamente",
            "ajustar_foco"
          ]
        });
      }
    }
  }
  for (const foco of ativos) {
    for (const pausa of input.pausas ?? []) {
      const sobrepoe = pausa.inicio <= foco.fim && pausa.fim >= foco.inicio;
      if (!sobrepoe) continue;
      const afeta = pausa.escopo === "publicacao" || pausa.escopo === "serie" && pausa.serieId && pausa.serieId === foco.alvoId;
      if (afeta) {
        conflitos.push({
          codigo: "foco-em-pausa-editorial",
          focoIds: [foco.id],
          severidade: "alerta",
          mensagem: `O foco "${foco.nome}" coincide com uma pausa editorial (${pausa.inicio} a ${pausa.fim}).`
        });
      }
    }
  }
  if (input.capacidadeSemanal != null && input.capacidadeSemanal > 0) {
    const somaMinimos = ativos.reduce((acc, f) => {
      if (!f.frequenciaMinimo) return acc;
      const sem = f.frequenciaUnidade === "quinzena" ? f.frequenciaMinimo / 2 : f.frequenciaUnidade === "mes" ? f.frequenciaMinimo / 4 : f.frequenciaMinimo;
      return acc + sem;
    }, 0);
    if (somaMinimos > input.capacidadeSemanal) {
      conflitos.push({
        codigo: "focos-simultaneos-excedem-capacidade",
        focoIds: ativos.map((f) => f.id),
        severidade: "conflito",
        mensagem: `Focos simult\xE2neos exigem ${Number(somaMinimos.toFixed(1))}/sem, acima da capacidade semanal (${input.capacidadeSemanal}/sem).`
      });
    }
  }
  return conflitos;
}

// ../src/features/editorial/lib/compromissosFixos.ts
function normFormato(value) {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (v === "youtube longo" || v === "video longo" || v === "v\xEDdeo longo" || v === "video-longo") return "video-longo";
  if (v === "shorts" || v === "youtube shorts" || v === "short") return "short";
  if (v === "reels") return "reels";
  if (v === "carrossel") return "carrossel";
  if (v === "stories") return "stories";
  return v;
}
function parseIsoUtc(iso2) {
  return /* @__PURE__ */ new Date(`${iso2.slice(0, 10)}T12:00:00Z`);
}
function toIsoUtc(date) {
  return date.toISOString().slice(0, 10);
}
function diffDaysUtc(aIso, bIso) {
  return Math.round((parseIsoUtc(bIso).getTime() - parseIsoUtc(aIso).getTime()) / 864e5);
}
function listarDiasNoIntervalo(inicio, fim) {
  const dias = [];
  const cur = parseIsoUtc(inicio);
  const end = parseIsoUtc(fim);
  while (cur.getTime() <= end.getTime()) {
    dias.push(toIsoUtc(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dias;
}
function diaNaSemanaAtivaQuinzena(dataIso, dataReferencia) {
  const diff = diffDaysUtc(dataReferencia, dataIso);
  const semanaIndex = Math.floor(diff / 7);
  return (semanaIndex % 2 + 2) % 2 === 0;
}
function compromissoAtivoNaJanela(comp, inicio, fim) {
  if (comp.ativo === false) return false;
  if (comp.frequenciaUnidade === "quinzena" && comp.dataReferencia) {
    const dias = listarDiasNoIntervalo(inicio, fim);
    return dias.some((d) => diaNaSemanaAtivaQuinzena(d, comp.dataReferencia));
  }
  return true;
}
function montarItemParaCompromisso(input) {
  const seriePorId2 = new Map((input.series ?? []).map((s) => [s.id, s]));
  const caminhoSerieIds = [];
  let cursor = input.serieId ?? null;
  const visitados = /* @__PURE__ */ new Set();
  while (cursor && !visitados.has(cursor)) {
    visitados.add(cursor);
    caminhoSerieIds.push(cursor);
    cursor = seriePorId2.get(cursor)?.parentId ?? null;
  }
  const seriePaiId = caminhoSerieIds.length > 1 ? caminhoSerieIds[1] : null;
  const ativas = (input.plataformas ?? []).filter(
    (p) => p.status !== "nao_publicada" && p.status !== "removida" && p.publicationKind !== "teste"
  );
  const destinos = ativas.map((p) => ({
    platformId: p.platformId,
    formato: p.formatoPublicacao ?? input.formatoVisual ?? null,
    publicationKind: p.publicationKind ?? null
  }));
  return {
    id: input.id,
    contentId: input.contentId ?? null,
    data: input.data.slice(0, 10),
    serieId: input.serieId ?? null,
    seriePaiId,
    caminhoSerieIds,
    pilarId: input.pilarId ?? null,
    platformIds: [...new Set(ativas.map((p) => p.platformId))],
    formatos: input.formatoVisual ? [input.formatoVisual] : [],
    destinos
  };
}
function itemSatisfazCompromisso(item, comp) {
  if (comp.serieId) {
    const bateSerie = item.serieId === comp.serieId || item.seriePaiId === comp.serieId || (item.caminhoSerieIds ?? []).includes(comp.serieId);
    if (!bateSerie) return false;
  }
  if (comp.pilarId && item.pilarId !== comp.pilarId) {
    return false;
  }
  const formatoAlvo = normFormato(comp.formato);
  if (comp.platformId && formatoAlvo) {
    if (item.destinos && item.destinos.length > 0) {
      return item.destinos.some(
        (d) => d.publicationKind !== "teste" && d.platformId === comp.platformId && normFormato(d.formato) === formatoAlvo
      );
    }
    const temPlat = (item.platformIds ?? []).includes(comp.platformId);
    const temFmt = (item.formatos ?? []).map(normFormato).includes(formatoAlvo);
    return temPlat && temFmt;
  }
  if (comp.platformId) {
    if (item.destinos && item.destinos.length > 0) {
      return item.destinos.some((d) => d.publicationKind !== "teste" && d.platformId === comp.platformId);
    }
    return (item.platformIds ?? []).includes(comp.platformId);
  }
  if (formatoAlvo) {
    const formatosItem = [
      ...item.formatos ?? [],
      ...(item.destinos ?? []).filter((d) => d.publicationKind !== "teste").map((d) => d.formato ?? "")
    ].map(normFormato);
    return formatosItem.includes(formatoAlvo);
  }
  return true;
}
function projetarVagasCompromissos(input) {
  const dias = listarDiasNoIntervalo(input.inicio, input.fim);
  const vagas = [];
  for (const comp of input.compromissos) {
    if (comp.ativo === false) continue;
    const obrigatoriedade = comp.obrigatoriedade ?? "obrigatorio";
    const tipoVaga = comp.tipoVaga ?? "regular";
    const ocupaVagaFamilia = comp.ocupaVagaFamilia !== false;
    const diasFixos = (comp.diasSemana ?? []).filter((d) => d >= 0 && d <= 6);
    if (diasFixos.length > 0) {
      for (const dia4 of dias) {
        const dow = parseIsoUtc(dia4).getUTCDay();
        if (!diasFixos.includes(dow)) continue;
        if (comp.frequenciaUnidade === "quinzena" && comp.dataReferencia) {
          if (!diaNaSemanaAtivaQuinzena(dia4, comp.dataReferencia)) continue;
        }
        const jaAtendido = input.itensNaGrade.some(
          (item) => item.data.slice(0, 10) === dia4 && itemSatisfazCompromisso(item, comp)
        );
        if (!jaAtendido) {
          vagas.push({
            id: `vaga:${comp.id}:${dia4}`,
            compromissoId: comp.id,
            nome: comp.nome,
            data: dia4,
            janelaInicio: dia4,
            janelaFim: dia4,
            serieId: comp.serieId ?? null,
            pilarId: comp.pilarId ?? null,
            platformId: comp.platformId ?? null,
            formato: comp.formato ?? null,
            obrigatoriedade,
            tipoVaga,
            ocupaVagaFamilia,
            virtual: true
          });
        }
      }
      continue;
    }
    const metaJanela = comp.frequenciaVezes ?? comp.frequenciaMinimo ?? 1;
    if (comp.frequenciaUnidade === "quinzena" && comp.dataReferencia) {
      const temDiaAtivo = dias.some((d) => diaNaSemanaAtivaQuinzena(d, comp.dataReferencia));
      if (!temDiaAtivo) continue;
    }
    const atendidos = /* @__PURE__ */ new Set();
    for (const item of input.itensNaGrade) {
      const d = item.data.slice(0, 10);
      if (d < input.inicio || d > input.fim) continue;
      if (itemSatisfazCompromisso(item, comp)) {
        atendidos.add(item.contentId ?? item.id);
      }
    }
    const faltam = Math.max(0, metaJanela - atendidos.size);
    for (let i = 0; i < faltam; i += 1) {
      vagas.push({
        id: `vaga:${comp.id}:${input.inicio}:${i + 1}`,
        compromissoId: comp.id,
        nome: comp.nome,
        data: null,
        janelaInicio: input.inicio,
        janelaFim: input.fim,
        serieId: comp.serieId ?? null,
        pilarId: comp.pilarId ?? null,
        platformId: comp.platformId ?? null,
        formato: comp.formato ?? null,
        obrigatoriedade,
        tipoVaga,
        ocupaVagaFamilia,
        virtual: true
      });
    }
  }
  return vagas;
}

// ../src/features/editorial/lib/distribuicaoCiclo.ts
function normFmt(v) {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === "reel" || s === "reels") return "reels";
  if (s === "short" || s === "shorts" || s === "youtube shorts") return "short";
  if (s === "video longo" || s === "v\xEDdeo longo" || s === "video-longo" || s === "youtube longo") return "video-longo";
  if (s === "carrossel") return "carrossel";
  if (s === "stories" || s === "story") return "stories";
  return s;
}
function regraCicloVigenteNaData(regra, dataIso) {
  if (regra.ativo === false) return false;
  const d = dataIso.slice(0, 10);
  if (regra.vigenteDesde && d < regra.vigenteDesde.slice(0, 10)) return false;
  if (regra.vigenteAte && d > regra.vigenteAte.slice(0, 10)) return false;
  return true;
}
function resolverJanelaDoCiclo(dataRef, regra) {
  const ref = dataRef.slice(0, 10);
  const periodo = Math.max(7, Math.trunc(regra.periodoDias || 28));
  const totalSemanas = Math.max(1, Math.round(periodo / 7));
  if (regra.modoCiclo === "movel") {
    const fimDate2 = parseISO(ref);
    const iniDate = addDays(fimDate2, -(periodo - 1));
    return {
      inicio: format(iniDate, "yyyy-MM-dd"),
      fim: ref,
      indiceCiclo: 0,
      diaNoCiclo: periodo,
      semanaNoCiclo: totalSemanas,
      totalSemanas,
      semanasRestantes: 1
    };
  }
  const ancora = (regra.dataAncora || "2026-12-28").slice(0, 10);
  const diff = differenceInCalendarDays(parseISO(ref), parseISO(ancora));
  const indiceCiclo = Math.floor(diff / periodo);
  const inicioDate = addDays(parseISO(ancora), indiceCiclo * periodo);
  const fimDate = addDays(inicioDate, periodo - 1);
  const diaNoCiclo = Math.max(1, Math.min(periodo, differenceInCalendarDays(parseISO(ref), inicioDate) + 1));
  const semanaNoCiclo = Math.max(1, Math.min(totalSemanas, Math.ceil(diaNoCiclo / 7)));
  const semanasRestantes = Math.max(1, totalSemanas - semanaNoCiclo + 1);
  return {
    inicio: format(inicioDate, "yyyy-MM-dd"),
    fim: format(fimDate, "yyyy-MM-dd"),
    indiceCiclo,
    diaNoCiclo,
    semanaNoCiclo,
    totalSemanas,
    semanasRestantes
  };
}
function itemAtendeRegraCiclo(item, regra, ctx = {}) {
  const series = ctx.series ?? [];
  const caminhoIds = item.serieId ? caminhoDaSerie(item.serieId, series.map((s) => ({ id: s.id, parentId: s.parentId ?? null }))).map((n) => n.id) : [];
  const excluidas = new Set(regra.excluirSeriesIds ?? []);
  if (excluidas.size > 0 && caminhoIds.some((id) => excluidas.has(id))) {
    return false;
  }
  const fmtAlvo = normFmt(regra.formato);
  const origemAlvo = regra.origemPublicacao ?? "todos";
  const destinosAtivos = (item.destinos ?? []).filter((d) => d.publicationKind !== "teste");
  if (regra.platformId || fmtAlvo || origemAlvo !== "todos") {
    if (destinosAtivos.length > 0) {
      const bateDestino = destinosAtivos.some((d) => {
        if (regra.platformId && d.platformId !== regra.platformId) return false;
        if (fmtAlvo && normFmt(d.formato ?? item.formatoVisual) !== fmtAlvo) return false;
        if (origemAlvo === "exclusivo" && d.origem !== "exclusivo") return false;
        if (origemAlvo === "republicacao" && d.origem !== "republicacao") return false;
        return true;
      });
      if (!bateDestino) return false;
    } else {
      if (regra.platformId && !(item.platformIds ?? []).includes(regra.platformId)) return false;
      if (fmtAlvo && normFmt(item.formatoVisual) !== fmtAlvo) return false;
    }
  }
  const incluidas = regra.incluirSeriesIds ?? [];
  if (incluidas.length > 0 && caminhoIds.some((id) => incluidas.includes(id))) {
    return true;
  }
  switch (regra.alvoTipo) {
    case "independentes":
      return !item.serieId;
    case "pilar":
      return Boolean(regra.alvoId) && item.pilarId === regra.alvoId;
    case "familia":
    case "serie":
    case "quadro":
      return Boolean(regra.alvoId) && caminhoIds.includes(regra.alvoId);
    case "otica":
      return Boolean(regra.alvoId) && (item.oticaIds ?? []).includes(regra.alvoId);
    case "tema": {
      if (!regra.alvoId) return false;
      if ((item.temaIds ?? []).includes(regra.alvoId)) return true;
      if ((ctx.temas?.length ?? 0) > 0 && (ctx.relacoesTemas?.length ?? 0) > 0) {
        const assuntos = resolverAssuntosDoConteudo({
          conteudo: { id: item.id, data: item.data, temaIds: item.temaIds ?? [] },
          temas: ctx.temas ?? [],
          relacoes: ctx.relacoesTemas ?? [],
          obras: []
        });
        return assuntos.some((a) => a.chave === `tema:${regra.alvoId}`);
      }
      return false;
    }
    default:
      return false;
  }
}
function avaliarDistribuicaoCiclo(input) {
  const ref = input.dataReferencia.slice(0, 10);
  const fator = typeof input.fatorDisponibilidadeCiclo === "number" && input.fatorDisponibilidadeCiclo > 0 ? input.fatorDisponibilidadeCiclo : 1;
  const vigentes = input.regras.filter((r) => regraCicloVigenteNaData(r, ref));
  const avaliacoes = [];
  for (const regra of vigentes) {
    const janela = resolverJanelaDoCiclo(ref, regra);
    const semanaIni = format(addDays(parseISO(janela.inicio), (janela.semanaNoCiclo - 1) * 7), "yyyy-MM-dd");
    const semanaFim = format(addDays(parseISO(semanaIni), 6), "yyyy-MM-dd");
    const vistos = /* @__PURE__ */ new Set();
    const vistosSemana = /* @__PURE__ */ new Set();
    let realizado = 0;
    let confirmado = 0;
    let planejado = 0;
    let sugerido = 0;
    for (const item of input.itens) {
      const d = item.data.slice(0, 10);
      if (d < janela.inicio || d > janela.fim) continue;
      const chave = item.contentId ?? item.id;
      if (vistos.has(chave)) continue;
      if (!itemAtendeRegraCiclo(item, regra, {
        series: input.series,
        temas: input.temas,
        relacoesTemas: input.relacoesTemas
      })) continue;
      vistos.add(chave);
      if (d >= semanaIni && d <= semanaFim) vistosSemana.add(chave);
      if (item.estado === "publicado") realizado += 1;
      else if (item.estado === "confirmado") confirmado += 1;
      else if (item.estado === "planejado") planejado += 1;
      else sugerido += 1;
    }
    const cumprido = vistos.size;
    const cumpridoNaSemana = vistosSemana.size;
    const minimo = regra.minimo ?? null;
    const desejado = regra.desejado ?? null;
    const maximo = regra.maximo ?? null;
    const desejadoAjustado = desejado != null ? Math.max(minimo != null && fator >= 0.8 ? minimo : 0, Math.round(desejado * fator)) : null;
    const alvoEfetivo = desejadoAjustado ?? minimo ?? 0;
    const faltamNoCiclo = Math.max(0, alvoEfetivo - cumprido);
    const limiteSemanal = regra.maxPorSemana != null ? regra.maxPorSemana : regra.tipoVaga === "transversal" && alvoEfetivo > 0 ? Math.max(1, Math.ceil(alvoEfetivo / Math.max(1, janela.totalSemanas))) : null;
    const atingiuLimiteSemanal = limiteSemanal != null && cumpridoNaSemana >= limiteSemanal;
    const alvoSemanaBruto = faltamNoCiclo > 0 ? Math.ceil(faltamNoCiclo / Math.max(1, janela.semanasRestantes)) : 0;
    const alvoSemanaAtual = limiteSemanal != null ? Math.max(0, Math.min(alvoSemanaBruto, limiteSemanal - cumpridoNaSemana)) : alvoSemanaBruto;
    const atingiuMinimo = minimo == null || cumprido >= Math.round(minimo * fator);
    const atingiuDesejado = desejadoAjustado == null || cumprido >= desejadoAjustado;
    const atingiuMaximo = maximo != null && cumprido >= maximo;
    let status = "em-andamento";
    if (maximo != null && cumprido > maximo) status = "acima-maximo";
    else if (atingiuDesejado && alvoEfetivo > 0) status = "atingido";
    else if (!atingiuMinimo && janela.semanasRestantes === 1) status = "abaixo-minimo";
    avaliacoes.push({
      regraId: regra.id,
      nome: regra.nome,
      alvoTipo: regra.alvoTipo,
      alvoId: regra.alvoId ?? null,
      tipoVaga: regra.tipoVaga,
      transversal: regra.tipoVaga === "transversal",
      janela,
      minimo,
      desejado,
      desejadoAjustado,
      maximo,
      cumprido,
      cumpridoNaSemana,
      limiteSemanal,
      atingiuLimiteSemanal,
      realizado,
      confirmado,
      planejado,
      sugerido,
      faltamNoCiclo,
      alvoSemanaAtual,
      atingiuMinimo,
      atingiuDesejado,
      atingiuMaximo,
      status
    });
  }
  const regulares = avaliacoes.filter((a) => a.tipoVaga === "regular");
  const adicionais = avaliacoes.filter((a) => a.tipoVaga === "adicional");
  const transversais = avaliacoes.filter((a) => a.tipoVaga === "transversal");
  return {
    dataReferencia: ref,
    janelaPrincipal: avaliacoes[0]?.janela ?? null,
    regras: avaliacoes,
    totais: {
      regularesMeta: regulares.reduce((acc, r) => acc + (r.desejadoAjustado ?? r.minimo ?? 0), 0),
      regularesCumprido: regulares.reduce((acc, r) => acc + r.cumprido, 0),
      adicionaisMeta: adicionais.reduce((acc, r) => acc + (r.desejadoAjustado ?? r.minimo ?? 0), 0),
      adicionaisCumprido: adicionais.reduce((acc, r) => acc + r.cumprido, 0),
      transversaisTotal: transversais.length,
      transversaisAtendidas: transversais.filter((t) => t.atingiuDesejado || t.cumprido > 0).length
    }
  };
}

// ../src/features/editorial/lib/publicacoes.ts
var ROTULO_FORMATO = {
  reels: "Reels",
  short: "Shorts",
  "video-longo": "V\xEDdeo longo",
  carrossel: "Carrossel",
  "post-estatico": "Post est\xE1tico",
  stories: "Stories",
  live: "Live",
  "sem-classificacao": "Sem formato"
};
function rotuloDoFormato(formato, rede) {
  if (formato === "reels" && rede === "tiktok") return "V\xEDdeo";
  if (formato.startsWith("outro:")) return formato.slice("outro:".length);
  return ROTULO_FORMATO[formato] ?? formato;
}
var FORMATOS_CONHECIDOS = {
  reels: "reels",
  reel: "reels",
  short: "short",
  shorts: "short",
  "video longo": "video-longo",
  "video-longo": "video-longo",
  longo: "video-longo",
  carrossel: "carrossel",
  "post estatico": "post-estatico",
  "post-estatico": "post-estatico",
  estatico: "post-estatico",
  stories: "stories",
  story: "stories",
  live: "live"
};
function formatoNoYoutube(content, publicacao) {
  if (publicacao?.formatoPublicacao === "short" || publicacao?.formatoPublicacao === "video-longo") {
    return { formato: publicacao.formatoPublicacao, origem: "escolhido" };
  }
  const escrito = normalizarFormato(content.formatoVisual);
  const conhecido = escrito ? FORMATOS_CONHECIDOS[escrito] : void 0;
  if (conhecido === "video-longo") return { formato: "video-longo", origem: "conteudo" };
  if (conhecido === "reels" || conhecido === "short") return { formato: "short", origem: "conteudo" };
  return { formato: !escrito && content.writingMode === "youtube" ? "video-longo" : "short", origem: "deduzido" };
}
function formatoDaPublicacao2(content, rede, publicacao) {
  const escrito = normalizarFormato(content.formatoVisual);
  if (rede === "youtube" && FORMATOS_CONHECIDOS[escrito] !== "live") return formatoNoYoutube(content, publicacao).formato;
  if (publicacao?.formatoPublicacao) return publicacao.formatoPublicacao;
  let formato = escrito ? FORMATOS_CONHECIDOS[escrito] ?? `outro:${escrito}` : null;
  if (!formato && content.writingMode === "youtube") formato = "video-longo";
  if (!formato && content.writingMode === "carrossel") formato = "carrossel";
  if (formato === "reels" && rede === "youtube") return "short";
  return formato ?? "sem-classificacao";
}

// ../src/features/editorial/lib/metasPorConta.ts
function linhaDaContaEm(linhas, dia4) {
  let vale = null;
  for (const linha of linhas) {
    if (linha.vigenteDesde > dia4) break;
    vale = linha;
  }
  return vale;
}

// ../src/features/editorial/lib/exclusividadeProducao.ts
function diaIso4(value) {
  if (!value) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return m?.[1] ?? null;
}
function publicacaoElegivel(p) {
  const st = normalizePublicacaoStatus(p.status);
  return st !== "nao_publicada" && st !== "removida";
}
function classificarOrigemPublicacao(input) {
  const { content, publicacao, redeReferenciaId, contas = [] } = input;
  if (publicacao.origemPublicacao === "teste") {
    return { classificacao: "teste", plataformaOrigemId: publicacao.platformId, origemManual: true };
  }
  if (publicacao.origemPublicacao === "exclusivo") {
    return { classificacao: "exclusivo", plataformaOrigemId: publicacao.platformId, origemManual: true };
  }
  if (publicacao.origemPublicacao === "republicacao") {
    return { classificacao: "republicacao", plataformaOrigemId: redeReferenciaId ?? null, origemManual: true };
  }
  const kind = publicacao.publicationKind ?? "post";
  if (kind === "teste") {
    return { classificacao: "teste", plataformaOrigemId: publicacao.platformId, origemManual: false };
  }
  const ciclo = cicloDaPublicacao(publicacao);
  if (kind === "repost" || ciclo > 1) {
    return { classificacao: "republicacao", plataformaOrigemId: redeReferenciaId ?? null, origemManual: false };
  }
  const contaPorId = new Map(contas.map((c) => [c.id, c]));
  const ativosCiclo1 = (content.plataformas ?? []).filter((p) => {
    if (!publicacaoElegivel(p)) return false;
    if ((p.publicationKind ?? "post") === "teste") return false;
    if ((p.publicationKind ?? "post") === "repost" || cicloDaPublicacao(p) > 1) return false;
    const rede = redeDaConta(contaPorId.get(p.platformId) ?? null);
    const fmt = formatoDaPublicacao2(
      { formatoVisual: content.formatoVisual ?? null, writingMode: content.writingMode },
      rede,
      p
    );
    return fmt !== "stories";
  });
  const plataformasUnicas = [...new Set(ativosCiclo1.map((p) => p.platformId))];
  if (plataformasUnicas.length <= 1) {
    return {
      classificacao: "exclusivo",
      plataformaOrigemId: publicacao.platformId,
      origemManual: false
    };
  }
  const temRef = Boolean(redeReferenciaId && plataformasUnicas.includes(redeReferenciaId));
  const ehYoutubeLongo = ativosCiclo1.some((p) => {
    const rede = redeDaConta(contaPorId.get(p.platformId) ?? null);
    return formatoDaPublicacao2(
      { formatoVisual: content.formatoVisual ?? null, writingMode: content.writingMode },
      rede,
      p
    ) === "video-longo";
  });
  let plataformaOrigemId;
  if (temRef && !ehYoutubeLongo) {
    plataformaOrigemId = redeReferenciaId;
  } else {
    const ordenados = [...ativosCiclo1].sort((a, b) => {
      const da = diaIso4(a.realizadaManualEm ?? a.realizadaApiEm ?? a.publishDate) ?? "9999-99-99";
      const db = diaIso4(b.realizadaManualEm ?? b.realizadaApiEm ?? b.publishDate) ?? "9999-99-99";
      return da.localeCompare(db);
    });
    plataformaOrigemId = ordenados[0]?.platformId ?? publicacao.platformId;
  }
  return {
    classificacao: publicacao.platformId === plataformaOrigemId ? "original-multidestino" : "republicacao",
    plataformaOrigemId,
    origemManual: false
  };
}
function resumoProducaoEDistribuicao(input) {
  const { periodo, redeReferenciaId } = input;
  const contasAtivas = input.contas.filter((c) => c.ativo !== false);
  const contaPorId = new Map(contasAtivas.map((c) => [c.id, c]));
  const prodPorFormato = /* @__PURE__ */ new Map();
  const conteudosOriginaisVistos = /* @__PURE__ */ new Set();
  const conteudosRealizados = /* @__PURE__ */ new Set();
  const conteudosTesteApenas = /* @__PURE__ */ new Set();
  const porPlat = /* @__PURE__ */ new Map();
  for (const c of contasAtivas) {
    porPlat.set(c.id, {
      total: 0,
      realizadas: 0,
      previstas: 0,
      exclusivas: 0,
      originaisMultiplataforma: 0,
      republicacoes: 0,
      testes: 0,
      porFormato: /* @__PURE__ */ new Map()
    });
  }
  for (const content of input.contents) {
    if (content.deletedAt || content.archivedAt) continue;
    if (content.versaoVigente === false) continue;
    const plats = (content.plataformas ?? []).filter(publicacaoElegivel);
    let entrouRegularNoPeriodo = false;
    let entrouTesteNoPeriodo = false;
    let algumaRealizada = false;
    for (const pub of plats) {
      const st = normalizePublicacaoStatus(pub.status);
      const realizada = st === "publicada";
      const dataPub = realizada ? diaIso4(pub.realizadaManualEm) ?? diaIso4(pub.realizadaApiEm) ?? diaIso4(pub.publishDate) ?? diaIso4(content.postedAt) ?? diaIso4(content.publishDate) : diaIso4(pub.publishDate) ?? diaIso4(content.publishDate);
      if (!dataPub || dataPub < periodo.inicio || dataPub > periodo.fim) continue;
      const conta = contaPorId.get(pub.platformId);
      const rede = redeDaConta(conta ?? null);
      const fmt = formatoDaPublicacao2(
        { formatoVisual: content.formatoVisual ?? null, writingMode: content.writingMode },
        rede,
        pub
      );
      if (fmt === "stories") continue;
      const { classificacao } = classificarOrigemPublicacao({
        content,
        publicacao: pub,
        redeReferenciaId,
        contas: contasAtivas
      });
      const acc = porPlat.get(pub.platformId);
      if (classificacao === "teste") {
        entrouTesteNoPeriodo = true;
        if (acc) acc.testes += 1;
        continue;
      }
      if (pub.contaNaGrade === false || content.contaNaGrade === false) continue;
      entrouRegularNoPeriodo = true;
      if (realizada) algumaRealizada = true;
      if (acc) {
        acc.total += 1;
        if (realizada) acc.realizadas += 1;
        else acc.previstas += 1;
        if (classificacao === "exclusivo") acc.exclusivas += 1;
        else if (classificacao === "original-multidestino") acc.originaisMultiplataforma += 1;
        else if (classificacao === "republicacao") acc.republicacoes += 1;
        const fAcc = acc.porFormato.get(fmt) ?? { total: 0, exclusivas: 0, republicacoes: 0 };
        fAcc.total += 1;
        if (classificacao === "exclusivo") fAcc.exclusivas += 1;
        else if (classificacao === "republicacao") fAcc.republicacoes += 1;
        acc.porFormato.set(fmt, fAcc);
      }
    }
    if (!entrouRegularNoPeriodo && !entrouTesteNoPeriodo && plats.length === 0 && content.contaNaGrade !== false) {
      const d = diaIso4(content.postedAt ?? content.publishDate);
      if (d && d >= periodo.inicio && d <= periodo.fim) {
        entrouRegularNoPeriodo = true;
        if (content.postedAt) algumaRealizada = true;
      }
    }
    if (entrouRegularNoPeriodo && !conteudosOriginaisVistos.has(content.id)) {
      conteudosOriginaisVistos.add(content.id);
      if (algumaRealizada) conteudosRealizados.add(content.id);
      const fmtBase = formatoDaPublicacao2(
        { formatoVisual: content.formatoVisual ?? null, writingMode: content.writingMode },
        null,
        null
      );
      prodPorFormato.set(fmtBase, (prodPorFormato.get(fmtBase) ?? 0) + 1);
    } else if (entrouTesteNoPeriodo && !entrouRegularNoPeriodo) {
      conteudosTesteApenas.add(content.id);
    }
  }
  const diasNoPeriodo = Math.max(
    1,
    Math.round(((/* @__PURE__ */ new Date(`${periodo.fim}T12:00:00Z`)).getTime() - (/* @__PURE__ */ new Date(`${periodo.inicio}T12:00:00Z`)).getTime()) / 864e5) + 1
  );
  const fatorSemanas = diasNoPeriodo / 7;
  const porPlataforma = contasAtivas.map((conta) => {
    const acc = porPlat.get(conta.id);
    const rede = redeDaConta(conta);
    const linhasPlat = (input.metasConta ?? []).filter((m) => m.platformId === conta.id).sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde));
    const metaLinha = linhaDaContaEm(linhasPlat, periodo.inicio);
    const metaTotal = metaLinha?.limiteSemanal != null ? Math.round(metaLinha.limiteSemanal * fatorSemanas) : null;
    const escalarOrigem = (o) => o ? {
      minimo: o.minimo != null ? Math.round(o.minimo * fatorSemanas) : null,
      meta: o.meta != null ? Math.round(o.meta * fatorSemanas) : null,
      maximo: o.maximo != null ? Math.round(o.maximo * fatorSemanas) : null
    } : null;
    return {
      platformId: conta.id,
      nome: conta.nome ?? conta.id,
      total: acc.total,
      realizadas: acc.realizadas,
      previstas: acc.previstas,
      exclusivas: acc.exclusivas,
      originaisMultiplataforma: acc.originaisMultiplataforma,
      republicacoes: acc.republicacoes,
      testes: acc.testes,
      metaTotal,
      metaExclusivos: escalarOrigem(metaLinha?.metasOrigem?.exclusivo),
      metaRepublicacoes: escalarOrigem(metaLinha?.metasOrigem?.republicacao),
      porFormato: [...acc.porFormato.entries()].map(([formato, stats]) => ({
        formato,
        rotulo: rotuloDoFormato(formato, rede),
        ...stats
      }))
    };
  });
  const temAlgumaMeta = porPlataforma.some((p) => p.metaTotal != null);
  return {
    periodo,
    producoesOriginais: {
      total: conteudosOriginaisVistos.size,
      realizadas: conteudosRealizados.size,
      previstas: conteudosOriginaisVistos.size - conteudosRealizados.size,
      porFormato: [...prodPorFormato.entries()].map(([formato, total]) => ({
        formato,
        rotulo: rotuloDoFormato(formato, null),
        total
      })),
      testesIndependentes: conteudosTesteApenas.size
    },
    distribuicao: {
      totalPublicacoes: porPlataforma.reduce((s, p) => s + p.total, 0),
      totalRealizadas: porPlataforma.reduce((s, p) => s + p.realizadas, 0),
      totalPrevistas: porPlataforma.reduce((s, p) => s + p.previstas, 0),
      totalExclusivas: porPlataforma.reduce((s, p) => s + p.exclusivas, 0),
      totalRepublicacoes: porPlataforma.reduce((s, p) => s + p.republicacoes, 0),
      totalTestes: porPlataforma.reduce((s, p) => s + p.testes, 0),
      metaTotalPublicacoes: temAlgumaMeta ? porPlataforma.reduce((s, p) => s + (p.metaTotal ?? 0), 0) : null,
      porPlataforma
    }
  };
}

// src/tools/diagnostico.ts
var dateSchema6 = z7.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
var BLOCOS = [
  "saude",
  "estoque",
  "pendencias",
  "duplicidades",
  "conflitos",
  "capacidade",
  "distribuicao",
  "frequencias_compartilhadas",
  "continuidade",
  "incompletas",
  "concentracao",
  "oticas",
  "focos",
  "compromissos",
  "continuidade_tematica",
  "producao_vs_distribuicao",
  "ciclo_28d"
];
var DISPONIBILIDADES = ["recuperacao", "normal", "reduzida", "ampliada", "pausa-gravacao"];
function addDaysIso(date, days) {
  const value = /* @__PURE__ */ new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
function segundaDaSemana(date) {
  const value = /* @__PURE__ */ new Date(`${date}T12:00:00Z`);
  const day = value.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  value.setUTCDate(value.getUTCDate() + diff);
  return value.toISOString().slice(0, 10);
}
async function lerOpcional(label, columns, run) {
  try {
    const res = await readCompat(label, columns, run);
    return res.data ?? [];
  } catch {
    return [];
  }
}
async function carregarContextoEditorial(session, dataReferencia) {
  const { client, userId } = session;
  const refData = dataReferencia ?? todaySaoPaulo();
  const [lookups, temporadasRes, contentsRes, contaRes, vigencias, pausas, postits, agenda, excecoes, oticasRows, serieOticasRows, contentOticasRows, focosRows, compRows, temasRows, relTemasRows, contentTemasRows, contentObrasRows, obrasBibRows, contTematicaRows] = await Promise.all([
    loadLookups(session),
    carregarTemporadas(session),
    readCompat(
      "conte\xFAdos diagn\xF3stico",
      `writing_mode, temporada_id, fluxo_producao, oticas_origem, ${CONTENT_LIST_COLUMNS}`,
      (cols) => client.from("contents").select(cols).eq("user_id", userId).is("deleted_at", null).is("archived_at", null).limit(3e3)
    ),
    readCompat(
      "editorial_conta diagn\xF3stico",
      "rede_referencia_id, limite_semanal, minimo_semanal, maximo_semanal, gravacao_minimo_semanal, gravacao_meta_semanal, gravacao_maximo_semanal, reserva_prontos, reserva_fora_series_semanal, reserva_oportunidades_semanal, regras_dias_semana, cenarios_capacidade, proporcao_funcoes, dias_gravacao, limite_gravacoes_dia, antecedencia_postagem_dias, concentracao",
      (cols) => client.from("editorial_conta").select(cols).eq("user_id", userId).maybeSingle()
    ),
    lerOpcional(
      "vigencias",
      "vigente_desde, limite_semanal, minimo_semanal, maximo_semanal, gravacao_minimo_semanal, gravacao_meta_semanal, gravacao_maximo_semanal, proporcao_funcoes",
      (cols) => client.from("editorial_vigencia").select(cols).eq("user_id", userId).order("vigente_desde", { ascending: true })
    ),
    lerOpcional(
      "pausas",
      "id, inicio, fim, escopo, platform_id, serie_id, nota",
      (cols) => client.from("editorial_pausa").select(cols).eq("user_id", userId)
    ),
    lerOpcional(
      "postits",
      "id, date, texto, content_id, serie_id, pilar_id, objetivo, fixado, origem",
      (cols) => client.from("planejamento_postits").select(cols).eq("user_id", userId)
    ),
    lerOpcional(
      "agenda",
      "id, date, title, tipo, completed_at",
      (cols) => client.from("agenda_items").select(cols).eq("user_id", userId).is("deleted_at", null)
    ),
    lerOpcional(
      "concentracao_excecao",
      "id, tipo, alvo_id, platform_id, inicio, fim, nota",
      (cols) => client.from("concentracao_excecao").select(cols).eq("user_id", userId)
    ),
    lerOpcional("oticas", "id, nome, descricao, cor, ativo, ordem", (cols) => client.from("oticas").select(cols).eq("user_id", userId)),
    lerOpcional("serie_oticas", "serie_id, otica_id", (cols) => client.from("serie_oticas").select(cols)),
    lerOpcional("content_oticas", "content_id, otica_id", (cols) => client.from("content_oticas").select(cols)),
    lerOpcional("focos_editoriais", "*", (cols) => client.from("focos_editoriais").select(cols).eq("user_id", userId)),
    lerOpcional("compromissos_editoriais", "*", (cols) => client.from("compromissos_editoriais").select(cols).eq("user_id", userId)),
    lerOpcional("temas", "id, nome, categoria, biblioteca_item_id, sinonimos", (cols) => client.from("temas").select(cols).eq("user_id", userId)),
    lerOpcional("tema_relacoes", "id, tema_origem_id, tema_destino_id, tipo_relacao", (cols) => client.from("tema_relacoes").select(cols).eq("user_id", userId)),
    lerOpcional("content_temas", "content_id, tema_id, relevancia", (cols) => client.from("content_temas").select(cols)),
    lerOpcional("content_obras", "content_id, biblioteca_item_id, relevancia", (cols) => client.from("content_obras").select(cols)),
    lerOpcional("biblioteca_items", "id, titulo, autor_diretor, nome_da_serie, serie_colecao", (cols) => client.from("biblioteca_items").select(cols).eq("user_id", userId).is("deleted_at", null).limit(3e3)),
    lerOpcional("continuidade_tematica", "*", (cols) => client.from("continuidade_tematica").select(cols).eq("user_id", userId))
  ]);
  const [metasContaRows, cicloRows] = await Promise.all([
    lerOpcional(
      "editorial_conta_meta",
      "platform_id, vigente_desde, limite_semanal, minimo_semanal, maximo_semanal, parcelas_formato, faixas_formato, metas_origem, regras_dias_semana",
      (cols) => client.from("editorial_conta_meta").select(cols).eq("user_id", userId).order("vigente_desde", { ascending: true })
    ),
    lerOpcional(
      "editorial_distribuicao_ciclo",
      "*",
      (cols) => client.from("editorial_distribuicao_ciclo").select(cols).eq("user_id", userId)
    )
  ]);
  const serieOticasMap = /* @__PURE__ */ new Map();
  for (const r of serieOticasRows) {
    const sid = String(r.serie_id ?? "");
    const oid = String(r.otica_id ?? "");
    if (!sid || !oid) continue;
    const arr = serieOticasMap.get(sid) ?? [];
    arr.push(oid);
    serieOticasMap.set(sid, arr);
  }
  const contentOticasMap = /* @__PURE__ */ new Map();
  for (const r of contentOticasRows) {
    const cid = String(r.content_id ?? "");
    const oid = String(r.otica_id ?? "");
    if (!cid || !oid) continue;
    const arr = contentOticasMap.get(cid) ?? [];
    arr.push(oid);
    contentOticasMap.set(cid, arr);
  }
  const contentTemasMap = /* @__PURE__ */ new Map();
  for (const r of contentTemasRows) {
    const cid = String(r.content_id ?? "");
    const tid = String(r.tema_id ?? "");
    if (!cid || !tid) continue;
    const arr = contentTemasMap.get(cid) ?? [];
    const rel = r.relevancia === "secundario" || r.relevancia === "mencao" ? r.relevancia : "principal";
    arr.push({ temaId: tid, relevancia: rel });
    contentTemasMap.set(cid, arr);
  }
  const contentObrasMap = /* @__PURE__ */ new Map();
  for (const r of contentObrasRows) {
    const cid = String(r.content_id ?? "");
    const bid = String(r.biblioteca_item_id ?? "");
    if (!cid || !bid) continue;
    const arr = contentObrasMap.get(cid) ?? [];
    const rel = r.relevancia === "secundario" || r.relevancia === "mencao" ? r.relevancia : "principal";
    arr.push({ bibliotecaItemId: bid, relevancia: rel });
    contentObrasMap.set(cid, arr);
  }
  const contentsRaw = contentsRes.data ?? [];
  const conta = contaRes.data ?? null;
  const vigenciaAtiva = vigencias.filter((v) => typeof v.vigente_desde === "string" && v.vigente_desde.slice(0, 10) <= refData).at(-1) ?? null;
  const pausasMapeadas = pausas.map((p) => ({
    id: String(p.id),
    inicio: String(p.inicio).slice(0, 10),
    fim: String(p.fim).slice(0, 10),
    escopo: p.escopo ?? "publicacao",
    platformId: typeof p.platform_id === "string" ? p.platform_id : null,
    serieId: typeof p.serie_id === "string" ? p.serie_id : null,
    nota: typeof p.nota === "string" ? p.nota : ""
  }));
  const seriesMapeadas = lookups.series.map((s) => ({
    id: String(s.id),
    name: typeof s.name === "string" ? s.name : "",
    parentId: typeof s.parent_id === "string" ? s.parent_id : null,
    ativa: s.ativa !== false,
    status: typeof s.status === "string" ? s.status : null,
    estadoEditorial: typeof s.estado_editorial === "string" ? s.estado_editorial : null,
    retomarEm: typeof s.retomar_em === "string" && s.retomar_em ? s.retomar_em.slice(0, 10) : null,
    tipoAgrupamento: typeof s.tipo_agrupamento === "string" ? s.tipo_agrupamento : null,
    usaTemporadas: s.usa_temporadas === true,
    semPilar: s.sem_pilar === true,
    pilarPrincipalId: typeof s.pilar_principal_id === "string" ? s.pilar_principal_id : null,
    pilarIds: Array.isArray(s.serie_pilares) ? s.serie_pilares.map((sp) => String(sp.pilar_id)) : [],
    funcaoPadrao: typeof s.funcao_padrao === "string" ? s.funcao_padrao : null,
    frequenciaRecomendada: typeof s.frequencia_recomendada === "string" ? s.frequencia_recomendada : null,
    frequenciaMinimo: typeof s.frequencia_minimo === "number" ? s.frequencia_minimo : null,
    frequenciaVezes: typeof s.frequencia_vezes === "number" ? s.frequencia_vezes : null,
    frequenciaMaximo: typeof s.frequencia_maximo === "number" ? s.frequencia_maximo : null,
    frequenciaUnidade: typeof s.frequencia_unidade === "string" ? s.frequencia_unidade : null,
    frequenciaAPartirDe: typeof s.frequencia_a_partir_de === "string" ? s.frequencia_a_partir_de.slice(0, 10) : null,
    formatoVisualPadrao: Array.isArray(s.formato_visual_padrao) ? s.formato_visual_padrao : [],
    energiaPadrao: typeof s.energia_padrao === "string" ? s.energia_padrao : null,
    legendaBase: typeof s.legenda_base === "string" ? s.legenda_base : null,
    fluxoProducaoPadrao: s.fluxo_producao_padrao === "simplificado" ? "simplificado" : "completo",
    oticaIds: serieOticasMap.get(String(s.id)) ?? [],
    oticasHeranca: s.oticas_heranca === "personalizada" || s.oticas_heranca === "nenhuma" ? s.oticas_heranca : "herdar"
  }));
  const contentsMapeados = contentsRaw.map((row) => ({
    id: String(row.id),
    title: typeof row.title === "string" ? row.title : "",
    status: normalizeStatus(row.status),
    deletedAt: typeof row.deleted_at === "string" ? row.deleted_at : null,
    archivedAt: typeof row.archived_at === "string" ? row.archived_at : null,
    versaoVigente: row.versao_vigente !== false,
    contaNaGrade: row.conta_na_grade !== false,
    pilarId: typeof row.pilar_id === "string" ? row.pilar_id : null,
    pilarOrigem: typeof row.pilar_origem === "string" ? row.pilar_origem : null,
    seriesId: typeof row.series_id === "string" ? row.series_id : null,
    funcao: typeof row.funcao === "string" ? row.funcao : null,
    funcaoOrigem: typeof row.funcao_origem === "string" ? row.funcao_origem : null,
    classificacaoCongeladaEm: typeof row.classificacao_congelada_em === "string" ? row.classificacao_congelada_em : null,
    formatoVisual: typeof row.formato_visual === "string" ? row.formato_visual : null,
    writingMode: typeof row.writing_mode === "string" ? row.writing_mode : null,
    energiaNecessaria: typeof row.energia_necessaria === "string" ? row.energia_necessaria : null,
    recordedAt: typeof row.recorded_at === "string" ? row.recorded_at : null,
    postedAt: typeof row.posted_at === "string" ? row.posted_at : null,
    edicaoConcluidaEm: typeof row.edicao_concluida_em === "string" ? row.edicao_concluida_em : null,
    edicaoDispensada: row.edicao_dispensada === true,
    legendaBase: typeof row.legenda_base === "string" ? row.legenda_base : null,
    publishDate: typeof row.publish_date === "string" ? row.publish_date : null,
    dataGravacaoPrevista: typeof row.recording_date === "string" ? row.recording_date : null,
    origemConteudoId: typeof row.origem_conteudo_id === "string" ? row.origem_conteudo_id : null,
    dependeDaOrigem: row.depende_da_origem === true,
    statusEnteredAt: typeof row.status_entered_at === "string" ? row.status_entered_at : null,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
    fluxoProducao: row.fluxo_producao === "simplificado" || row.fluxo_producao === "completo" ? row.fluxo_producao : null,
    oticaIds: contentOticasMap.get(String(row.id)) ?? [],
    oticasOrigem: row.oticas_origem === "escolhida" || row.oticas_origem === "nenhuma" ? row.oticas_origem : "herdada",
    temas: contentTemasMap.get(String(row.id)) ?? [],
    temaIds: (contentTemasMap.get(String(row.id)) ?? []).map((t) => t.temaId),
    obras: contentObrasMap.get(String(row.id)) ?? [],
    livroIds: Array.isArray(row.livro_ids) ? row.livro_ids : [],
    bibliotecaItemId: typeof row.biblioteca_item_id === "string" ? row.biblioteca_item_id : null,
    plataformas: Array.isArray(row.content_plataformas) ? row.content_plataformas.map((p) => ({
      id: String(p.id ?? ""),
      contentId: String(row.id),
      platformId: String(p.platform_id ?? ""),
      publishDate: typeof p.publish_date === "string" ? p.publish_date : null,
      publishTime: typeof p.publish_time === "string" ? p.publish_time : null,
      status: typeof p.status === "string" ? p.status : void 0,
      publicationKind: typeof p.publication_kind === "string" ? p.publication_kind : void 0,
      formatoPublicacao: typeof p.formato_publicacao === "string" ? p.formato_publicacao : null,
      legenda: typeof p.legenda === "string" ? p.legenda : "",
      hashtags: typeof p.hashtags === "string" ? p.hashtags : "",
      contaNaGrade: p.conta_na_grade !== false
    })) : []
  }));
  const pilaresMapeados = lookups.pilares.map((p) => ({
    id: String(p.id),
    nome: typeof p.nome === "string" ? p.nome : "",
    ativo: p.ativo !== false
  }));
  const postItsMapeados = postits.map((p) => ({
    id: String(p.id),
    date: typeof p.date === "string" ? p.date.slice(0, 10) : null,
    texto: typeof p.texto === "string" ? p.texto : null,
    contentId: typeof p.content_id === "string" ? p.content_id : null,
    serieId: typeof p.serie_id === "string" ? p.serie_id : null,
    pilarId: typeof p.pilar_id === "string" ? p.pilar_id : null,
    objetivo: typeof p.objetivo === "string" ? p.objetivo : null,
    fixado: p.fixado === true,
    origem: p.origem === "sugestao" || p.origem === "compromisso" ? p.origem : "manual"
  }));
  const numOr = (a, b) => typeof a === "number" ? a : typeof b === "number" ? b : null;
  const settingsMapeadas = {
    redeReferenciaId: typeof conta?.rede_referencia_id === "string" ? conta.rede_referencia_id : null,
    limiteSemanal: numOr(vigenciaAtiva?.limite_semanal, conta?.limite_semanal),
    minimoSemanal: numOr(vigenciaAtiva?.minimo_semanal, conta?.minimo_semanal),
    maximoSemanal: numOr(vigenciaAtiva?.maximo_semanal, conta?.maximo_semanal),
    reservaForaSeriesSemanal: typeof conta?.reserva_fora_series_semanal === "number" ? conta.reserva_fora_series_semanal : null,
    reservaOportunidadesSemanal: typeof conta?.reserva_oportunidades_semanal === "number" ? conta.reserva_oportunidades_semanal : null,
    regrasDiasSemana: conta?.regras_dias_semana && typeof conta.regras_dias_semana === "object" ? conta.regras_dias_semana : {},
    cenariosCapacidade: conta?.cenarios_capacidade && typeof conta.cenarios_capacidade === "object" ? conta.cenarios_capacidade : null,
    proporcaoFuncoes: vigenciaAtiva?.proporcao_funcoes && typeof vigenciaAtiva.proporcao_funcoes === "object" ? vigenciaAtiva.proporcao_funcoes : conta?.proporcao_funcoes && typeof conta.proporcao_funcoes === "object" ? conta.proporcao_funcoes : null,
    diasGravacao: Array.isArray(conta?.dias_gravacao) ? conta.dias_gravacao : [],
    limiteGravacoesDia: typeof conta?.limite_gravacoes_dia === "number" ? conta.limite_gravacoes_dia : null,
    gravacaoMinimoSemanal: numOr(vigenciaAtiva?.gravacao_minimo_semanal, conta?.gravacao_minimo_semanal),
    gravacaoMetaSemanal: numOr(vigenciaAtiva?.gravacao_meta_semanal, conta?.gravacao_meta_semanal),
    gravacaoMaximoSemanal: numOr(vigenciaAtiva?.gravacao_maximo_semanal, conta?.gravacao_maximo_semanal),
    concentracao: conta?.concentracao && typeof conta.concentracao === "object" ? conta.concentracao : null,
    pausas: pausasMapeadas
  };
  const temporadasParaCapacidade = temporadasRes.itens.map((t) => ({
    id: t.id,
    serieId: t.serieId,
    ritmoProprio: t.ritmoProprio,
    frequenciaMinimo: t.frequenciaMinimo ?? null,
    frequenciaVezes: t.frequenciaVezes ?? null,
    frequenciaMaximo: t.frequenciaMaximo ?? null,
    frequenciaUnidade: t.frequenciaUnidade ?? null
  }));
  const oticasMapeadas = oticasRows.map((o) => ({
    id: String(o.id),
    nome: String(o.nome ?? ""),
    descricao: typeof o.descricao === "string" ? o.descricao : null,
    cor: typeof o.cor === "string" ? o.cor : null,
    ativo: o.ativo !== false,
    ordem: typeof o.ordem === "number" ? o.ordem : 0
  }));
  const focosMapeados = focosRows.map((r) => ({
    id: String(r.id),
    nome: String(r.nome ?? ""),
    alvoTipo: r.alvo_tipo,
    alvoId: typeof r.alvo_id === "string" ? r.alvo_id : null,
    alvoNome: typeof r.alvo_nome === "string" ? r.alvo_nome : null,
    inicio: String(r.inicio).slice(0, 10),
    fim: String(r.fim).slice(0, 10),
    status: r.status ?? "ativo",
    platformIds: Array.isArray(r.platform_ids) ? r.platform_ids : [],
    formatos: Array.isArray(r.formatos) ? r.formatos : [],
    frequenciaMinimo: typeof r.frequencia_minimo === "number" ? r.frequencia_minimo : null,
    frequenciaDesejada: typeof r.frequencia_desejada === "number" ? r.frequencia_desejada : null,
    frequenciaMaximo: typeof r.frequencia_maximo === "number" ? r.frequencia_maximo : null,
    frequenciaUnidade: typeof r.frequencia_unidade === "string" ? r.frequencia_unidade : null,
    ocupaVagaSeriePai: r.ocupa_vaga_serie_pai !== false,
    acaoExcedente: typeof r.acao_excedente === "string" ? r.acao_excedente : "sinalizar",
    prioridade: typeof r.prioridade === "string" ? r.prioridade : "media",
    flexibilizarConcentracao: r.flexibilizar_concentracao && typeof r.flexibilizar_concentracao === "object" ? r.flexibilizar_concentracao : null
  }));
  const compromissosMapeados = compRows.map((c) => ({
    id: String(c.id),
    nome: String(c.nome ?? ""),
    serieId: typeof c.serie_id === "string" ? c.serie_id : null,
    pilarId: typeof c.pilar_id === "string" ? c.pilar_id : null,
    platformId: typeof c.platform_id === "string" ? c.platform_id : null,
    formato: typeof c.formato === "string" ? c.formato : null,
    diasSemana: Array.isArray(c.dias_semana) ? c.dias_semana : null,
    frequenciaMinimo: typeof c.frequencia_minimo === "number" ? c.frequencia_minimo : null,
    frequenciaVezes: typeof c.frequencia_vezes === "number" ? c.frequencia_vezes : null,
    frequenciaMaximo: typeof c.frequencia_maximo === "number" ? c.frequencia_maximo : null,
    frequenciaUnidade: c.frequencia_unidade ?? "semana",
    dataReferencia: typeof c.data_referencia === "string" ? c.data_referencia.slice(0, 10) : null,
    obrigatoriedade: c.obrigatoriedade ?? "obrigatorio",
    tipoVaga: c.tipo_vaga === "adicional" ? "adicional" : "regular",
    ocupaVagaFamilia: c.ocupa_vaga_familia !== false,
    ativo: c.ativo !== false
  }));
  const temasGrafo = temasRows.map((t) => ({
    id: String(t.id),
    nome: String(t.nome ?? ""),
    categoria: typeof t.categoria === "string" ? t.categoria : null,
    bibliotecaItemId: typeof t.biblioteca_item_id === "string" ? t.biblioteca_item_id : null,
    sinonimos: Array.isArray(t.sinonimos) ? t.sinonimos : []
  }));
  const relacoesTemas = relTemasRows.map((r) => ({
    id: String(r.id),
    temaOrigemId: String(r.tema_origem_id),
    temaDestinoId: String(r.tema_destino_id),
    tipoRelacao: r.tipo_relacao ?? "pertence_a"
  }));
  const obrasBiblioteca = obrasBibRows.map((o) => ({
    id: String(o.id),
    titulo: String(o.titulo ?? ""),
    autorDiretor: typeof o.autor_diretor === "string" ? o.autor_diretor : null,
    nomeDaSerie: typeof o.nome_da_serie === "string" ? o.nome_da_serie : null,
    serieColecao: typeof o.serie_colecao === "string" ? o.serie_colecao : null
  }));
  const regrasContinuidadeTematica = contTematicaRows.map((r) => ({
    id: String(r.id),
    escopoTipo: r.escopo_tipo,
    alvoId: String(r.alvo_id),
    platformId: typeof r.platform_id === "string" ? r.platform_id : null,
    formato: typeof r.formato === "string" ? r.formato : null,
    intervaloMinDias: typeof r.intervalo_min_dias === "number" ? r.intervalo_min_dias : null,
    intervaloDesejadoDias: typeof r.intervalo_desejado_dias === "number" ? r.intervalo_desejado_dias : null,
    intervaloMaxDias: typeof r.intervalo_max_dias === "number" ? r.intervalo_max_dias : null,
    ativo: r.ativo !== false
  }));
  return {
    lookups,
    contents: contentsMapeados,
    series: seriesMapeadas,
    pilares: pilaresMapeados,
    oticas: oticasMapeadas,
    focos: focosMapeados,
    compromissosFixos: compromissosMapeados,
    temasGrafo,
    relacoesTemas,
    obrasBiblioteca,
    regrasContinuidadeTematica,
    temporadas: temporadasParaCapacidade,
    postIts: postItsMapeados,
    pausas: pausasMapeadas,
    excecoesConcentracao: excecoes,
    vigenciaAtiva,
    vigencias,
    metasConta: metasContaRows,
    distribuicaoCiclo: cicloRows,
    agenda,
    settings: settingsMapeadas
  };
}
function registerDiagnostico(server) {
  server.registerTool(
    "diagnostico_editorial",
    {
      title: "Diagn\xF3stico editorial",
      description: "Executa o diagn\xF3stico editorial completo (somente leitura) com os mesmos motores puros do app: sa\xFAde, estoque, pend\xEAncias, duplicidades, conflitos de frequ\xEAncia, capacidade semanal de produ\xE7\xE3o, distribui\xE7\xE3o na janela m\xF3vel de 28 dias, frequ\xEAncias compartilhadas (fam\xEDlias), continuidade e s\xE9ries incompletas.",
      inputSchema: {
        blocos: z7.array(z7.enum(BLOCOS)).optional().describe("Blocos desejados. Vazio = todos"),
        de: dateSchema6.optional().describe("In\xEDcio do intervalo (padr\xE3o: segunda-feira da semana atual)"),
        ate: dateSchema6.optional().describe("Fim do intervalo (padr\xE3o: de + 6 dias)"),
        disponibilidade_semana: z7.enum(DISPONIBILIDADES).default("normal").describe("Modificador de capacidade da semana")
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      const want = new Set(args.blocos?.length ? args.blocos : BLOCOS);
      const hoje = todaySaoPaulo();
      const inicio = args.de ?? segundaDaSemana(hoje);
      const fim = args.ate ?? addDaysIso(inicio, 6);
      const intervalo = { inicio, fim };
      const ctx = await carregarContextoEditorial(session, inicio);
      const result = { hoje, intervalo, vigencia_aplicada: ctx.vigenciaAtiva?.vigente_desde ?? null };
      const precisaAcervo = want.has("saude") || want.has("pendencias") || want.has("duplicidades") || want.has("incompletas");
      const acervo = precisaAcervo ? diagnosticarAcervo({
        contents: ctx.contents,
        series: ctx.series,
        pilares: ctx.pilares,
        settings: ctx.settings,
        plataformas: ctx.lookups.platforms.map((p) => ({ id: String(p.id), ativo: p.ativo !== false })),
        hoje
      }) : null;
      if (want.has("saude") && acervo) {
        result.saude = {
          total_alertas: acervo.total,
          contadores_por_severidade: acervo.contadoresPorSeveridade,
          config: acervo.itens.filter((i) => i.entidade === "config")
        };
      }
      if (want.has("pendencias") && acervo) {
        result.pendencias = acervo.itens.filter((i) => i.entidade === "conteudo" && i.codigo !== "titulo-duplicado");
      }
      if (want.has("duplicidades") && acervo) {
        result.duplicidades = acervo.itens.filter((i) => i.codigo === "titulo-duplicado");
      }
      if (want.has("incompletas") && acervo) {
        result.incompletas = acervo.itens.filter((i) => i.entidade === "serie");
      }
      if (want.has("estoque")) {
        const estoqueBase = analisarEstoque({
          contents: ctx.contents,
          series: ctx.series,
          pilares: ctx.pilares,
          postIts: ctx.postIts,
          settings: ctx.settings
        });
        const comprometidosIds = new Set(
          ctx.postIts.filter((p) => p.date && p.contentId).map((p) => p.contentId)
        );
        const naoPostados = ctx.contents.filter((c) => c.status !== "Postado" && !c.postedAt);
        const producaoComprometida = naoPostados.filter(
          (c) => Boolean(c.publishDate || c.dataGravacaoPrevista || comprometidosIds.has(c.id))
        ).length;
        const acervoCriativo = naoPostados.length - producaoComprometida;
        result.estoque = {
          ...estoqueBase,
          separacao_editorial: {
            acervo_criativo: acervoCriativo,
            producao_comprometida: producaoComprometida
          }
        };
      }
      if (want.has("concentracao")) {
        const excecoesMapeadas = ctx.excecoesConcentracao.filter((e) => typeof e.inicio === "string" && typeof e.fim === "string").map((e) => ({
          tipo: String(e.tipo ?? "assunto"),
          alvoId: String(e.alvo_id ?? ""),
          platformId: typeof e.platform_id === "string" ? e.platform_id : null,
          inicio: String(e.inicio).slice(0, 10),
          fim: String(e.fim).slice(0, 10)
        }));
        const conteudosJanela = ctx.contents.filter((c) => c.publishDate && c.publishDate.slice(0, 10) >= inicio && c.publishDate.slice(0, 10) <= fim).map((c) => ({
          id: c.id,
          titulo: c.title,
          data: c.publishDate.slice(0, 10),
          seriesId: c.seriesId,
          temas: c.temas,
          temaIds: c.temaIds,
          obras: c.obras,
          livroIds: c.livroIds,
          bibliotecaItemId: c.bibliotecaItemId
        }));
        const alertasConc = analisarConcentracaoTematica({
          conteudos: conteudosJanela,
          temas: ctx.temasGrafo,
          relacoes: ctx.relacoesTemas,
          obras: ctx.obrasBiblioteca,
          excecoes: excecoesMapeadas
        });
        result.concentracao = {
          limites: ctx.settings.concentracao ?? null,
          alertas: alertasConc,
          excecoes_ativas: excecoesMapeadas.filter((e) => e.inicio <= fim && e.fim >= inicio)
        };
      }
      if (want.has("oticas")) {
        result.oticas = distribuicaoPorOtica({
          contents: ctx.contents,
          series: ctx.series,
          oticas: ctx.oticas
        });
      }
      if (want.has("focos")) {
        result.focos = {
          vigentes: focosVigentesNaJanela(ctx.focos, intervalo),
          conflitos: detectarConflitosFocos({
            focos: ctx.focos,
            janela: intervalo,
            series: ctx.series,
            capacidadeSemanal: ctx.settings.limiteSemanal,
            pausas: ctx.pausas
          })
        };
      }
      if (want.has("compromissos")) {
        const itensNaGrade = ctx.contents.filter((c) => {
          const d = c.publishDate?.slice(0, 10);
          if (d && d >= inicio && d <= fim) return true;
          return c.plataformas.some((p) => p.publishDate && p.publishDate.slice(0, 10) >= inicio && p.publishDate.slice(0, 10) <= fim);
        }).map((c) => {
          const dataRefItem = c.publishDate?.slice(0, 10) ?? c.plataformas.find((p) => p.publishDate && p.publishDate.slice(0, 10) >= inicio && p.publishDate.slice(0, 10) <= fim)?.publishDate?.slice(0, 10) ?? inicio;
          return montarItemParaCompromisso({
            id: c.id,
            contentId: c.id,
            data: dataRefItem,
            serieId: c.seriesId,
            pilarId: c.pilarId,
            formatoVisual: c.formatoVisual,
            series: ctx.series,
            plataformas: c.plataformas
          });
        });
        result.compromissos = {
          ativos: ctx.compromissosFixos.filter((c) => c.ativo !== false),
          vagas_abertas: projetarVagasCompromissos({
            compromissos: ctx.compromissosFixos,
            itensNaGrade,
            inicio,
            fim
          })
        };
      }
      if (want.has("continuidade_tematica")) {
        const ultimaPorAlvo = /* @__PURE__ */ new Map();
        for (const c of ctx.contents) {
          const d = (c.postedAt ?? c.publishDate)?.slice(0, 10);
          if (!d) continue;
          if (c.seriesId) {
            const k = `serie:${c.seriesId}`;
            if (!ultimaPorAlvo.has(k) || d > ultimaPorAlvo.get(k)) ultimaPorAlvo.set(k, d);
          }
          for (const tid of c.temaIds) {
            const k = `tema:${tid}`;
            if (!ultimaPorAlvo.has(k) || d > ultimaPorAlvo.get(k)) ultimaPorAlvo.set(k, d);
          }
        }
        result.continuidade_tematica = avaliarContinuidadeTematica({
          regras: ctx.regrasContinuidadeTematica,
          ultimaAparicaoPorAlvo: ultimaPorAlvo,
          hoje: fim
        });
      }
      if (want.has("capacidade")) {
        const capacidadeSemana = calcularCapacidadeProducao({
          semana: intervalo,
          contents: ctx.contents,
          series: ctx.series,
          settings: ctx.settings,
          disponibilidade: args.disponibilidade_semana,
          compromissosAgenda: ctx.agenda.map((a) => ({
            id: String(a.id),
            date: String(a.date).slice(0, 10),
            titulo: typeof a.title === "string" ? a.title : null
          })),
          pausas: ctx.pausas
        });
        const minimaComprometida = capacidadeMinimaComprometida(
          ctx.series,
          void 0,
          ctx.temporadas,
          inicio
        );
        result.capacidade = {
          producao_semana: capacidadeSemana,
          minima_comprometida_semanal: minimaComprometida
        };
      }
      if (want.has("distribuicao")) {
        result.distribuicao = distribuicaoJanelaMovel({
          contents: ctx.contents,
          series: ctx.series,
          settings: ctx.settings,
          hoje: fim
        });
      }
      if (want.has("conflitos")) {
        const capacidadeBase = ctx.settings.limiteSemanal ?? 7;
        result.conflitos = diagnosticarConflitosFrequencia(
          ctx.series,
          capacidadeBase,
          ctx.temporadas,
          ctx.pausas,
          intervalo,
          inicio
        );
      }
      if (want.has("frequencias_compartilhadas") || want.has("continuidade")) {
        const seriesApuracao = ctx.series;
        const arvoreRegra = ctx.series.map((s) => ({
          id: s.id,
          parentId: s.parentId,
          tipoAgrupamento: s.tipoAgrupamento,
          usaTemporadas: s.usaTemporadas,
          ativa: s.ativa,
          status: s.status === "pausada" ? null : s.status
        }));
        const familiasColetivas = seriesApuracao.filter(
          (s) => ehFamiliaNaArvore(s.id, arvoreRegra) && Boolean(faixaColetivaDaFamilia(s))
        );
        const conteudosColetivos = ctx.contents.map((c) => ({
          id: c.id,
          serieId: c.seriesId,
          seriesId: c.seriesId,
          scheduledDate: c.publishDate,
          publishedAt: c.postedAt,
          status: c.status,
          publications: c.plataformas.map((p) => ({
            scheduledDate: p.publishDate ?? null,
            status: p.status ?? null
          }))
        }));
        const postItsColetivos = ctx.postIts.map((p) => ({
          id: p.id,
          date: p.date,
          contentId: p.contentId,
          serieId: p.serieId
        }));
        const apuracoesFamilias = familiasColetivas.map(
          (fam) => apurarFamiliaColetiva(fam, seriesApuracao, conteudosColetivos, postItsColetivos, intervalo, ctx.pausas)
        );
        if (want.has("frequencias_compartilhadas")) {
          result.frequencias_compartilhadas = apuracoesFamilias;
        }
        if (want.has("continuidade")) {
          result.continuidade = {
            familias_coletivas: apuracoesFamilias.map((f) => ({
              familia_id: f.familiaId,
              nome: f.nome,
              status: f.statusFaixa,
              planejados: f.planejados,
              confirmados: f.confirmados,
              publicados: f.publicados,
              pendencias_individuais: f.pendenciasIndividuais
            }))
          };
        }
      }
      if (want.has("producao_vs_distribuicao")) {
        result.producao_vs_distribuicao = resumoProducaoEDistribuicao({
          contents: ctx.contents,
          contas: ctx.lookups.platforms.map((p) => ({
            id: String(p.id),
            nome: String(p.nome ?? p.id),
            ativo: p.ativo !== false
          })),
          periodo: intervalo,
          redeReferenciaId: ctx.settings.redeReferenciaId,
          metasConta: ctx.metasConta.map((m) => ({
            platformId: String(m.platform_id),
            vigenteDesde: String(m.vigente_desde).slice(0, 10),
            limiteSemanal: typeof m.limite_semanal === "number" ? m.limite_semanal : null,
            proporcaoFuncoes: null,
            parcelasFormato: m.parcelas_formato && typeof m.parcelas_formato === "object" ? m.parcelas_formato : null,
            minimoSemanal: typeof m.minimo_semanal === "number" ? m.minimo_semanal : null,
            maximoSemanal: typeof m.maximo_semanal === "number" ? m.maximo_semanal : null,
            metasOrigem: m.metas_origem && typeof m.metas_origem === "object" ? m.metas_origem : null,
            regrasDiasSemana: m.regras_dias_semana && typeof m.regras_dias_semana === "object" ? m.regras_dias_semana : null
          }))
        });
      }
      if (want.has("ciclo_28d")) {
        const regrasCiclo = ctx.distribuicaoCiclo.map((r) => ({
          id: String(r.id),
          nome: String(r.nome ?? ""),
          ativo: r.ativo !== false,
          modoCiclo: r.modo_ciclo === "movel" ? "movel" : "encadeado",
          periodoDias: typeof r.periodo_dias === "number" ? r.periodo_dias : 28,
          dataAncora: typeof r.data_ancora === "string" ? r.data_ancora.slice(0, 10) : "2026-12-28",
          vigenteDesde: typeof r.vigente_desde === "string" ? r.vigente_desde.slice(0, 10) : null,
          vigenteAte: typeof r.vigente_ate === "string" ? r.vigente_ate.slice(0, 10) : null,
          platformId: typeof r.platform_id === "string" ? r.platform_id : null,
          formato: typeof r.formato === "string" ? r.formato : null,
          origemPublicacao: r.origem_publicacao === "exclusivo" || r.origem_publicacao === "republicacao" ? r.origem_publicacao : "todos",
          alvoTipo: r.alvo_tipo,
          alvoId: typeof r.alvo_id === "string" ? r.alvo_id : null,
          excluirSeriesIds: Array.isArray(r.excluir_series_ids) ? r.excluir_series_ids : [],
          incluirSeriesIds: Array.isArray(r.incluir_series_ids) ? r.incluir_series_ids : [],
          minimo: typeof r.minimo === "number" ? r.minimo : null,
          desejado: typeof r.desejado === "number" ? r.desejado : null,
          maximo: typeof r.maximo === "number" ? r.maximo : null,
          tipoVaga: r.tipo_vaga === "adicional" || r.tipo_vaga === "transversal" ? r.tipo_vaga : "regular",
          rotacaoFilhos: r.rotacao_filhos !== false
        }));
        const itensCiclo = ctx.contents.filter((c) => c.publishDate || c.postedAt).map((c) => ({
          id: c.id,
          contentId: c.id,
          data: String(c.postedAt ?? c.publishDate).slice(0, 10),
          serieId: c.seriesId,
          pilarId: c.pilarId,
          formatoVisual: c.formatoVisual,
          oticaIds: c.oticaIds,
          temaIds: c.temaIds,
          platformIds: c.plataformas.map((p) => p.platformId),
          destinos: c.plataformas.map((p) => ({
            platformId: p.platformId,
            formato: p.formatoPublicacao ?? c.formatoVisual ?? null,
            publicationKind: p.publicationKind ?? null
          })),
          estado: c.postedAt ? "publicado" : "confirmado"
        }));
        result.ciclo_28d = avaliarDistribuicaoCiclo({
          regras: regrasCiclo,
          itens: itensCiclo,
          dataReferencia: inicio,
          series: ctx.series,
          temas: ctx.temasGrafo,
          relacoesTemas: ctx.relacoesTemas
        });
      }
      return json(result);
    })
  );
}

// src/tools/estrutura.ts
import { z as z8 } from "zod";

// ../src/features/editorial/lib/cenariosCapacidade.ts
var POLITICA_RECUPERACAO_PADRAO = {
  preservarObrigatorios: true,
  preservarSomenteConfirmados: false,
  apenasEstoquePronto: true,
  suspenderCobrancas: true
};
var CENARIOS_CAPACIDADE_PADRAO = {
  recuperacao: {
    id: "recuperacao",
    nome: "Recupera\xE7\xE3o",
    descricao: "Para doen\xE7a, viagem, imprevistos ou indisponibilidade tempor\xE1ria. N\xE3o gera d\xEDvida nas semanas seguintes.",
    disponibilidade: "recuperacao",
    reelsRegularesMin: 3,
    reelsRegularesMeta: 4,
    reelsRegularesMax: 5,
    adicionaisAtivos: "suspenso",
    tiktokExclusivosMin: 0,
    tiktokExclusivosMeta: 2,
    tiktokExclusivosMax: 3,
    fatorEnergia: 0.45,
    politicaRecuperacao: POLITICA_RECUPERACAO_PADRAO
  },
  minimo: {
    id: "minimo",
    nome: "M\xEDnimo",
    descricao: "Mant\xE9m const\xE2ncia essencial com carga reduzida.",
    disponibilidade: "reduzida",
    reelsRegularesMin: 6,
    reelsRegularesMeta: 6,
    reelsRegularesMax: 7,
    adicionaisAtivos: "opcional",
    tiktokExclusivosMin: 6,
    tiktokExclusivosMeta: 6,
    tiktokExclusivosMax: 7,
    fatorEnergia: 0.7
  },
  desejado: {
    id: "desejado",
    nome: "Desejado",
    descricao: "Opera\xE7\xE3o habitual do ciclo editorial.",
    disponibilidade: "normal",
    reelsRegularesMin: 8,
    reelsRegularesMeta: 9,
    reelsRegularesMax: 10,
    adicionaisAtivos: "ativo",
    tiktokExclusivosMin: 6,
    tiktokExclusivosMeta: 7,
    tiktokExclusivosMax: 14,
    fatorEnergia: 1
  },
  ampliado: {
    id: "ampliado",
    nome: "Ampliado",
    descricao: "Para campanhas, lan\xE7amentos ou semanas de maior disponibilidade.",
    disponibilidade: "ampliada",
    reelsRegularesMin: 10,
    reelsRegularesMeta: 12,
    reelsRegularesMax: 14,
    adicionaisAtivos: "ativo",
    tiktokExclusivosMin: 7,
    tiktokExclusivosMeta: 10,
    tiktokExclusivosMax: 14,
    fatorEnergia: 1.3
  }
};
function lerCenariosCapacidade(raw) {
  const base = {
    recuperacao: { ...CENARIOS_CAPACIDADE_PADRAO.recuperacao },
    minimo: { ...CENARIOS_CAPACIDADE_PADRAO.minimo },
    desejado: { ...CENARIOS_CAPACIDADE_PADRAO.desejado },
    ampliado: { ...CENARIOS_CAPACIDADE_PADRAO.ampliado }
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const obj = raw;
  for (const id of ["recuperacao", "minimo", "desejado", "ampliado"]) {
    const item = obj[id];
    if (item && typeof item === "object" && !Array.isArray(item)) {
      base[id] = {
        ...base[id],
        ...item,
        id
      };
    }
  }
  return base;
}

// src/tools/estrutura.ts
var DIAS2 = ["dom", "seg", "ter", "qua", "qui", "sex", "s\xE1b"];
function today2() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(/* @__PURE__ */ new Date());
}
function numeroDaFaixa(row, chave) {
  const valor = row?.[chave];
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}
async function lerComColunasOpcionais(label, columns, run) {
  try {
    const lido = await readCompat(label, columns, run);
    return { linhas: lido.data ?? [], omitidas: lido.omitidas };
  } catch {
    return { linhas: null, omitidas: [`${label}.indisponivel`] };
  }
}
function descreverFaixas(vigente, metas, lookups, hoje) {
  const gravacaoMeta = numeroDaFaixa(vigente, "gravacao_meta_semanal");
  const porConta = /* @__PURE__ */ new Map();
  for (const row of metas) {
    if (typeof row.platform_id !== "string" || typeof row.vigente_desde !== "string" || row.vigente_desde > hoje) continue;
    porConta.set(row.platform_id, row);
  }
  return {
    regra: "Geral: esfor\xE7o por roteiro (um roteiro em tr\xEAs contas conta uma vez). Conta e formato: por publica\xE7\xE3o. Grava\xE7\xE3o \xE9 reels, short, v\xEDdeo longo e o v\xEDdeo do TikTok. Produ\xE7\xE3o \xE9 carrossel e imagem. Stories ficam fora de toda faixa. Meta de grava\xE7\xE3o vazia esconde a faixa. M\xE1ximo vazio avisa acima da meta. M\xEDnimo e m\xE1ximo s\xE3o opcionais. Abaixo do m\xEDnimo \xE9 esfor\xE7o, acima do m\xE1ximo \xE9 sobrecarga, entre eles \xE9 progresso. Nada bloqueia. Total da conta vazio \xE9 a soma dos formatos.",
    postagem: {
      minimo: numeroDaFaixa(vigente, "minimo_semanal"),
      meta: numeroDaFaixa(vigente, "limite_semanal"),
      maximo: numeroDaFaixa(vigente, "maximo_semanal")
    },
    gravacao: gravacaoMeta != null && gravacaoMeta > 0 ? {
      minimo: numeroDaFaixa(vigente, "gravacao_minimo_semanal"),
      meta: gravacaoMeta,
      maximo: numeroDaFaixa(vigente, "gravacao_maximo_semanal")
    } : null,
    contas: [...porConta.values()].map((row) => ({
      conta: lookups.platformName(String(row.platform_id)),
      minimo: numeroDaFaixa(row, "minimo_semanal"),
      meta: numeroDaFaixa(row, "limite_semanal"),
      maximo: numeroDaFaixa(row, "maximo_semanal"),
      formatos: row.parcelas_formato ?? null,
      faixas_formato: row.faixas_formato ?? null,
      metas_origem: row.metas_origem ?? null,
      regras_dias_semana: row.regras_dias_semana ?? null
    }))
  };
}
function serieComEstadoDaLinha(row) {
  return {
    estadoEditorial: typeof row.estado_editorial === "string" ? row.estado_editorial : null,
    status: typeof row.status === "string" ? row.status : null,
    ativa: row.ativa !== false,
    retomarEm: typeof row.retomar_em === "string" && row.retomar_em ? row.retomar_em.slice(0, 10) : null
  };
}
function estruturaDaSerieView(row, series, temporadas, lookups, hoje) {
  const id = String(row.id);
  const tipo = tipoDaSerie(id, series);
  const freq = frequenciaDaLinha(row);
  const escopo = escopoDe(id, series);
  const estado = serieComEstadoDaLinha(row);
  const quadros = arvore(id, series, (filhoId, filhos) => ({
    id: filhoId,
    nome: lookups.serieName(filhoId),
    ativa: series.find((item) => item.id === filhoId)?.ativa !== false,
    ...filhos.length ? { quadros: filhos } : {},
    ...(series.find((item) => item.id === filhoId)?.focoRedes.length ?? 0) > 0 ? { foco_redes: series.find((item) => item.id === filhoId)?.focoRedes ?? [] } : {}
  })).quadros ?? [];
  return {
    tipo,
    modo_participacao: modoDaSerie(estado),
    situacao: situacaoDaSerie(estado),
    situacao_efetiva: situacaoEfetiva(estado, hoje),
    retomar_em: estado.retomarEm ?? null,
    pai: row.parent_id ? { id: row.parent_id, nome: lookups.serieName(row.parent_id) } : null,
    quadros,
    usa_temporadas: row.usa_temporadas === true,
    temporadas: escopo ? temporadasDoEscopo(escopo.id, temporadas).map((item) => ({
      id: item.id,
      nome: item.nome,
      descricao: item.descricao ?? null,
      foco_redes: item.focoRedes ?? [],
      acompanhar: item.acompanhar === true,
      frequencia_minimo: item.frequenciaMinimo ?? null,
      frequencia_vezes: item.frequenciaVezes ?? null,
      frequencia_maximo: item.frequenciaMaximo ?? null,
      frequencia_unidade: item.frequenciaUnidade ?? null,
      frequencia_a_partir_de: item.frequenciaAPartirDe ?? null,
      ...escopo.id !== id ? { da_serie: escopo.name } : {}
    })) : [],
    frequencia_minimo: freq.minimo,
    frequencia_vezes: freq.vezes,
    frequencia_maximo: freq.maximo,
    frequencia_detalhada: {
      minimo: freq.minimo,
      vezes: freq.vezes,
      maximo: freq.maximo,
      unidade: freq.unidade,
      a_partir_de: freq.a_partir_de,
      resumo: freq.resumo
    },
    acompanhar_continuidade: acompanhaNoGeralDaLinha(row),
    legenda_base: typeof row.legenda_base === "string" && row.legenda_base.trim() ? row.legenda_base : null,
    youtube_titulo_base: typeof row.youtube_titulo_base === "string" && row.youtube_titulo_base.trim() ? row.youtube_titulo_base : null,
    youtube_descricao_base: typeof row.youtube_descricao_base === "string" && row.youtube_descricao_base.trim() ? row.youtube_descricao_base : null
  };
}
function registerEstrutura(server) {
  server.registerTool(
    "ver_estrutura_editorial",
    {
      title: "Ver estrutura editorial",
      description: "Mostra o DNA da voz, os pilares, as s\xE9ries (com estrutura de roteiro, fun\xE7\xE3o padr\xE3o, formato, motivos e pilar principal; tipo fam\xEDlia/s\xE9rie/quadro, pai, \xE1rvore de quadros, temporadas, frequ\xEAncia detalhada, continuidade e legenda), os temas, as op\xE7\xF5es fechadas (formatos, janelas, energia), as fun\xE7\xF5es editoriais (antigo funil) com a distribui\xE7\xE3o desejada, as plataformas, as regras de ouro e os ajustes (rede de refer\xEAncia, destinos padr\xE3o, distribui\xE7\xE3o, estoque e faixas). Faixa geral: esfor\xE7o por roteiro. Conta e formato: por publica\xE7\xE3o. Grava\xE7\xE3o (reels, short, v\xEDdeo longo, v\xEDdeo do TikTok) e produ\xE7\xE3o (carrossel, imagem) saem do formato. Stories ficam fora. Meta de grava\xE7\xE3o vazia esconde a faixa. M\xE1ximo vazio avisa acima da meta. Nada bloqueia. Leia antes de escrever roteiros para manter a voz e o formato do perfil.",
      inputSchema: {
        secoes: z8.array(z8.enum(["voz", "pilares", "series", "temas", "oticas", "focos", "compromissos", "distribuicao_ciclo", "cenarios", "opcoes", "funcoes", "plataformas", "regras", "ajustes"])).optional().describe("Vazio = tudo"),
        data_referencia: z8.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD").optional().describe("Data para resolver vig\xEAncias, pausas e focos efetivos (padr\xE3o: hoje)"),
        incluir_inativos: z8.boolean().default(false).describe("Mostra tamb\xE9m pilares desligados e s\xE9ries arquivadas"),
        incluir_pausadas: z8.boolean().default(true).describe("Inclui s\xE9ries pausadas (padr\xE3o: true)"),
        incluir_arquivadas: z8.boolean().optional().describe("Inclui s\xE9ries arquivadas (padr\xE3o: segue incluir_inativos)")
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      const want = new Set(args.secoes?.length ? args.secoes : ["voz", "pilares", "series", "temas", "oticas", "focos", "compromissos", "distribuicao_ciclo", "cenarios", "opcoes", "funcoes", "plataformas", "regras", "ajustes"]);
      const lookups = await loadLookups(session);
      const { client, userId } = session;
      const dataRef = args.data_referencia ?? today2();
      const result = { data_referencia: dataRef };
      if (want.has("voz")) {
        const voz = check("DNA da voz", await client.from("dna_voz").select("*").eq("user_id", userId).maybeSingle());
        result.dna_da_voz = voz ? { promessa_central: voz.promessa_central, publico: voz.publico, tom: voz.tom, nao_faco: voz.nao_faco ?? [], alertas: voz.alertas ?? [] } : null;
      }
      if (want.has("pilares")) {
        result.pilares = lookups.pilares.filter((p) => args.incluir_inativos || p.ativo !== false).map((p) => ({
          id: p.id,
          nome: p.nome,
          ativo: p.ativo !== false,
          cor: p.cor,
          descricao: p.descricao || null,
          plataformas: (p.pilar_plataformas ?? []).map((pp) => ({
            plataforma: lookups.platformName(pp.platform_id),
            hashtags: pp.hashtags || null,
            melhores_dias: Array.isArray(pp.melhores_dias) ? pp.melhores_dias.map((d) => DIAS2[d]) : [],
            janela: pp.janela_inicio ? `${pp.janela_inicio}\u2013${pp.janela_fim ?? ""}` : null
          }))
        }));
      }
      if (want.has("series")) {
        const incluirPausadas = args.incluir_pausadas ?? true;
        const incluirArquivadas = args.incluir_arquivadas ?? args.incluir_inativos;
        const arvoreSeries = lookups.series.map(serieDaLinha);
        const temporadas = await carregarTemporadas(session);
        if (temporadas.ausente) result.temporadas_ausentes_no_banco = true;
        result.series = lookups.series.filter((s) => {
          const sit = situacaoDaSerie(serieComEstadoDaLinha(s));
          if (sit === "pausada") return incluirPausadas || args.incluir_inativos;
          if (sit === "arquivada") return incluirArquivadas;
          return true;
        }).map((s) => ({
          id: s.id,
          nome: s.name,
          ativa: s.ativa !== false,
          pilares: (s.serie_pilares ?? []).map((sp) => lookups.pilarName(sp.pilar_id)),
          funcao_padrao: s.funcao_padrao ?? null,
          etapa_funil: isFuncao2(s.funcao_padrao) ? FUNIL_DA_FUNCAO[s.funcao_padrao] ?? "fora" : null,
          formato_padrao: listaDeFormatos(s.formato_visual_padrao),
          energia_padrao: s.energia_padrao ?? null,
          motivo_salvar: s.motivo_salvar ?? null,
          motivo_enviar: s.motivo_enviar ?? null,
          pilar_principal: lookups.pilarName(s.pilar_principal_id),
          frequencia: s.frequencia_recomendada ?? null,
          estrutura_roteiro: s.estrutura_roteiro ?? null,
          modelo: s.template || null,
          notas: s.notes || null,
          hashtags: (s.serie_plataformas ?? []).map((sp) => ({
            plataforma: lookups.platformName(sp.platform_id),
            hashtags: sp.hashtags,
            legenda: typeof sp.legenda === "string" && sp.legenda.trim() ? sp.legenda : null
          })),
          ...estruturaDaSerieView(s, arvoreSeries, temporadas.itens, lookups, dataRef)
        }));
      }
      if (want.has("temas")) {
        const temas = await carregarTemas(session);
        result.temas = temas.itens.map((tema) => ({ id: tema.id, nome: tema.nome }));
        if (temas.ausente) result.temas_ausentes_no_banco = true;
      }
      if (want.has("opcoes")) {
        result.opcoes = {
          formatos_visuais: [...FORMATOS_VISUAIS],
          formatos_publicacao: [...FORMATOS_PUBLICACAO],
          energia: ["baixa", "m\xE9dia", "alta"],
          janelas: JANELAS.map((id) => ({ id, rotulo: JANELA_ROTULO[id], hora: HORA_DA_JANELA[id] })),
          funcoes: FUNCOES
        };
      }
      if (want.has("funcoes")) {
        result.funcoes = {
          opcoes: FUNCOES.map((f) => ({ funcao: f, rotulo: FUNCAO_LABELS[f], etapa_funil: FUNIL_DA_FUNCAO[f] ?? "fora" })),
          ...await distribuicaoView(session, dataRef)
        };
      }
      if (want.has("plataformas")) {
        result.plataformas = lookups.platforms.filter((p) => p.ativo !== false).map((p) => ({ id: p.id, nome: p.nome }));
      }
      if (want.has("regras")) {
        const regras = check("regras de ouro", await client.from("golden_rules").select("*").eq("user_id", userId).eq("ativa", true)) ?? [];
        result.regras_de_ouro = regras.map((r) => ({
          titulo: r.titulo ?? null,
          descricao: r.descricao,
          tipo: r.tipo,
          condicao: r.condicao,
          periodo: r.periodo,
          valor: r.valor
        }));
      }
      if (want.has("ajustes") || want.has("cenarios")) {
        const faixasColunas = "limite_semanal, minimo_semanal, maximo_semanal, gravacao_minimo_semanal, gravacao_meta_semanal, gravacao_maximo_semanal";
        const contaLida = await readCompat(
          "ajustes editoriais",
          `rede_referencia_id, reserva_prontos, reserva_fora_series_semanal, reserva_oportunidades_semanal, regras_dias_semana, cenarios_capacidade, publico_linguagem, hashtags_fora_series, perfil_editorial, concentracao, avisos, dias_gravacao, limite_gravacoes_dia, antecedencia_postagem_dias, ${faixasColunas}`,
          (columns) => client.from("editorial_conta").select(columns).eq("user_id", userId).maybeSingle()
        );
        const conta = contaLida.data ?? null;
        if (want.has("cenarios")) {
          result.cenarios_capacidade = lerCenariosCapacidade(conta?.cenarios_capacidade);
        }
        if (want.has("ajustes")) {
          const [vigencias, metas, pausas, excecoes, periodos, destinosResult] = await Promise.all([
            lerComColunasOpcionais("vig\xEAncias editoriais", `vigente_desde, proporcao_funcoes, ${faixasColunas}`, (columns) => client.from("editorial_vigencia").select(columns).eq("user_id", userId).order("vigente_desde")),
            lerComColunasOpcionais(
              "metas das contas",
              "platform_id, vigente_desde, limite_semanal, minimo_semanal, maximo_semanal, parcelas_formato, faixas_formato, metas_origem, regras_dias_semana",
              (columns) => client.from("editorial_conta_meta").select(columns).eq("user_id", userId).order("vigente_desde")
            ),
            lerComColunasOpcionais(
              "pausas editoriais",
              "id, inicio, fim, escopo, platform_id, serie_id, nota",
              (columns) => client.from("editorial_pausa").select(columns).eq("user_id", userId).order("inicio")
            ),
            lerComColunasOpcionais(
              "exce\xE7\xF5es de concentra\xE7\xE3o",
              "id, tipo, alvo_id, platform_id, inicio, fim, nota",
              (columns) => client.from("concentracao_excecao").select(columns).eq("user_id", userId).order("inicio")
            ),
            lerComColunasOpcionais(
              "per\xEDodos editoriais",
              "id, inicio, fim, limite_semanal, nota",
              (columns) => client.from("decisao_periodo").select(columns).eq("user_id", userId).order("inicio")
            ),
            client.from("editorial_destino_padrao").select("platform_id").eq("user_id", userId)
          ]);
          const destinos = check("destinos padr\xE3o", destinosResult) ?? [];
          const vigente = (vigencias.linhas ?? []).filter((row) => typeof row.vigente_desde === "string" && row.vigente_desde.slice(0, 10) <= dataRef).at(-1) ?? conta;
          const omitidas = [
            ...contaLida.omitidas,
            ...vigencias.omitidas,
            ...metas.omitidas,
            ...pausas.omitidas,
            ...excecoes.omitidas,
            ...periodos.omitidas
          ];
          result.ajustes = {
            vigencia_aplicada: typeof vigente?.vigente_desde === "string" ? vigente.vigente_desde.slice(0, 10) : null,
            rede_de_referencia: typeof conta?.rede_referencia_id === "string" && conta.rede_referencia_id ? lookups.platformName(conta.rede_referencia_id) : null,
            destinos_padrao: destinos.map((row) => lookups.platformName(row.platform_id)),
            distribuicao_funcoes: (await distribuicaoView(session, dataRef)).distribuicao,
            estoque_desejado: typeof conta?.reserva_prontos === "number" ? conta.reserva_prontos : null,
            reserva_fora_series_semanal: typeof conta?.reserva_fora_series_semanal === "number" ? conta.reserva_fora_series_semanal : null,
            publico_linguagem: typeof conta?.publico_linguagem === "string" && conta.publico_linguagem.trim() ? conta.publico_linguagem.trim() : null,
            hashtags_fora_series: typeof conta?.hashtags_fora_series === "string" && conta.hashtags_fora_series.trim() ? conta.hashtags_fora_series.trim() : null,
            perfil_editorial: conta?.perfil_editorial ?? null,
            gravacao: {
              dias_gravacao: Array.isArray(conta?.dias_gravacao) ? conta.dias_gravacao : [],
              limite_gravacoes_dia: typeof conta?.limite_gravacoes_dia === "number" ? conta.limite_gravacoes_dia : null,
              antecedencia_postagem_dias: typeof conta?.antecedencia_postagem_dias === "number" ? conta.antecedencia_postagem_dias : null
            },
            concentracao: {
              regras: conta?.concentracao ?? null,
              excecoes: (excecoes.linhas ?? []).map((row) => ({
                id: row.id,
                tipo: row.tipo,
                alvo_id: row.alvo_id ?? null,
                plataforma: row.platform_id ? lookups.platformName(String(row.platform_id)) : null,
                inicio: row.inicio,
                fim: row.fim,
                nota: row.nota ?? null
              }))
            },
            avisos: conta?.avisos ?? null,
            pausas: (pausas.linhas ?? []).map((row) => ({
              id: row.id,
              inicio: row.inicio,
              fim: row.fim,
              escopo: row.escopo,
              plataforma: row.platform_id ? lookups.platformName(String(row.platform_id)) : null,
              serie: row.serie_id ? lookups.serieName(String(row.serie_id)) : null,
              nota: row.nota ?? null
            })),
            vigencias: (vigencias.linhas ?? []).map((row) => ({
              vigente_desde: row.vigente_desde,
              minimo_semanal: numeroDaFaixa(row, "minimo_semanal"),
              limite_semanal: numeroDaFaixa(row, "limite_semanal"),
              maximo_semanal: numeroDaFaixa(row, "maximo_semanal"),
              gravacao_minimo_semanal: numeroDaFaixa(row, "gravacao_minimo_semanal"),
              gravacao_meta_semanal: numeroDaFaixa(row, "gravacao_meta_semanal"),
              gravacao_maximo_semanal: numeroDaFaixa(row, "gravacao_maximo_semanal"),
              proporcao_funcoes: row.proporcao_funcoes ?? null
            })),
            periodos: (periodos.linhas ?? []).map((row) => ({
              id: row.id,
              inicio: row.inicio ?? null,
              fim: row.fim ?? null,
              limite_semanal: numeroDaFaixa(row, "limite_semanal"),
              nota: row.nota ?? null
            })),
            faixas: descreverFaixas(vigente, metas.linhas ?? [], lookups, dataRef),
            regras_dias_semana: conta?.regras_dias_semana ?? null,
            reserva_oportunidades_semanal: typeof conta?.reserva_oportunidades_semanal === "number" ? conta.reserva_oportunidades_semanal : 0,
            ...omitidas.length > 0 ? { faixas_colunas_ausentes: omitidas } : {}
          };
        }
      }
      if (want.has("oticas")) {
        const oticasRes = await lerComColunasOpcionais(
          "oticas",
          "id, nome, descricao, cor, ativo, arquivada_em, ordem",
          (cols) => client.from("oticas").select(cols).eq("user_id", userId).order("ordem").order("nome")
        );
        result.oticas = (oticasRes.linhas ?? []).filter((o) => args.incluir_inativos || o.ativo !== false);
      }
      if (want.has("focos")) {
        const focosRes = await lerComColunasOpcionais(
          "focos_editoriais",
          "id, nome, alvo_tipo, alvo_id, alvo_nome, inicio, fim, status, prioridade, frequencia_minimo, frequencia_desejada, frequencia_maximo, frequencia_unidade, ocupa_vaga_serie_pai, acao_excedente, observacoes",
          (cols) => client.from("focos_editoriais").select(cols).eq("user_id", userId).order("inicio", { ascending: false })
        );
        const lista = focosRes.linhas ?? [];
        result.focos = {
          vigentes_na_data: lista.filter((f) => f.status === "ativo" && String(f.inicio).slice(0, 10) <= dataRef && String(f.fim).slice(0, 10) >= dataRef),
          futuros: lista.filter((f) => f.status !== "encerrado" && String(f.inicio).slice(0, 10) > dataRef),
          ...args.incluir_inativos ? { todos: lista } : {}
        };
      }
      if (want.has("compromissos")) {
        const compRes = await lerComColunasOpcionais(
          "compromissos_editoriais",
          "id, nome, serie_id, pilar_id, platform_id, formato, dias_semana, frequencia_minimo, frequencia_vezes, frequencia_maximo, frequencia_unidade, data_referencia, obrigatoriedade, tipo_vaga, ocupa_vaga_familia, ativo, observacoes",
          (cols) => client.from("compromissos_editoriais").select(cols).eq("user_id", userId)
        );
        result.compromissos = (compRes.linhas ?? []).filter((c) => args.incluir_inativos || c.ativo !== false);
      }
      if (want.has("distribuicao_ciclo")) {
        const cicloRes = await lerComColunasOpcionais(
          "editorial_distribuicao_ciclo",
          "id, nome, ativo, modo_ciclo, periodo_dias, data_ancora, vigente_desde, vigente_ate, platform_id, formato, origem_publicacao, alvo_tipo, alvo_id, excluir_series_ids, incluir_series_ids, minimo, desejado, maximo, tipo_vaga, rotacao_filhos, observacoes",
          (cols) => client.from("editorial_distribuicao_ciclo").select(cols).eq("user_id", userId)
        );
        const lista = cicloRes.linhas ?? [];
        result.distribuicao_ciclo = lista.filter((r) => {
          if (!args.incluir_inativos && r.ativo === false) return false;
          if (!args.incluir_inativos) {
            const de = typeof r.vigente_desde === "string" ? r.vigente_desde.slice(0, 10) : null;
            const ate = typeof r.vigente_ate === "string" ? r.vigente_ate.slice(0, 10) : null;
            if (de && dataRef < de) return false;
            if (ate && dataRef > ate) return false;
          }
          return true;
        });
      }
      return json(result);
    })
  );
  server.registerTool(
    "resumo_do_momento",
    {
      title: "Resumo do momento",
      description: "Panorama r\xE1pido: quantos conte\xFAdos h\xE1 em cada etapa, o que est\xE1 programado para os pr\xF3ximos 7 dias, o que passou da data sem ser postado e quantas pe\xE7as de cada fun\xE7\xE3o editorial sa\xEDram nos \xFAltimos 28 dias. Bom ponto de partida para planejar a semana.",
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    tool(async (_args, session) => {
      const lookups = await loadLookups(session);
      const rows = check("conte\xFAdos", await session.client.from("contents").select("id, title, status, formato_visual, writing_mode, publish_date, publish_time, recording_date, posted_at, pilar_id, series_id, funcao, funcao_origem, classificacao_congelada_em, conta_na_grade, content_plataformas(id, platform_id, publish_date, publish_time, publication_kind, formato_publicacao, status, conta_na_grade)").eq("user_id", session.userId).is("deleted_at", null).is("archived_at", null).limit(2e3)) ?? [];
      const hoje = today2();
      const limite = /* @__PURE__ */ new Date(`${hoje}T12:00:00Z`);
      limite.setUTCDate(limite.getUTCDate() + 7);
      const fimSemana = limite.toISOString().slice(0, 10);
      const porEtapa = { Ideia: 0, Roteiro: 0, "Produ\xE7\xE3o": 0, "Edi\xE7\xE3o": 0, Publicado: 0 };
      for (const row of rows) {
        const status = row.posted_at ? "Publicado" : normalizeStatus(row.status);
        porEtapa[status] = (porEtapa[status] ?? 0) + 1;
      }
      const brief = (row) => ({
        id: row.id,
        titulo: row.title,
        status: displayStatus(row),
        data: row.publish_date,
        hora: row.publish_time ?? null,
        pilar: lookups.pilarName(row.pilar_id),
        serie: lookups.serieName(row.series_id)
      });
      const naoPostado = (row) => normalizeStatus(row.status) !== "Publicado" && !row.posted_at;
      const inicioCiclo = /* @__PURE__ */ new Date(`${hoje}T12:00:00Z`);
      inicioCiclo.setUTCDate(inicioCiclo.getUTCDate() - 27);
      const desde = inicioCiclo.toISOString().slice(0, 10);
      const porFuncao = { ...Object.fromEntries(FUNCOES.map((f) => [f, 0])), sem_funcao: 0 };
      for (const row of rows) {
        if (naoPostado(row)) continue;
        const dia4 = String(row.posted_at ?? row.publish_date ?? "").slice(0, 10);
        if (!dia4 || dia4 < desde || dia4 > hoje) continue;
        const { funcao } = funcaoEfetiva(row, lookups);
        porFuncao[funcao ?? "sem_funcao"] += 1;
      }
      const naoPostados = rows.filter(naoPostado);
      const producaoComprometida = naoPostados.filter((row) => Boolean(row.publish_date || row.recording_date));
      const acervoCriativo = naoPostados.filter((row) => !row.publish_date && !row.recording_date);
      const producaoDistribuicao7d = resumoProducaoEDistribuicao({
        contents: rows.map((r) => ({
          id: String(r.id),
          title: typeof r.title === "string" ? r.title : "",
          status: normalizeStatus(r.status),
          contaNaGrade: r.conta_na_grade !== false,
          formatoVisual: typeof r.formato_visual === "string" ? r.formato_visual : null,
          writingMode: typeof r.writing_mode === "string" ? r.writing_mode : null,
          publishDate: typeof r.publish_date === "string" ? r.publish_date : null,
          postedAt: typeof r.posted_at === "string" ? r.posted_at : null,
          plataformas: Array.isArray(r.content_plataformas) ? r.content_plataformas.map((p) => ({
            id: String(p.id ?? ""),
            contentId: String(r.id),
            platformId: String(p.platform_id ?? ""),
            legenda: "",
            hashtags: "",
            publishDate: typeof p.publish_date === "string" ? p.publish_date : null,
            publishTime: typeof p.publish_time === "string" ? p.publish_time : null,
            publicationKind: p.publication_kind === "repost" || p.publication_kind === "teste" ? p.publication_kind : "post",
            formatoPublicacao: typeof p.formato_publicacao === "string" ? p.formato_publicacao : null,
            status: typeof p.status === "string" ? p.status : void 0,
            contaNaGrade: p.conta_na_grade !== false
          })) : []
        })),
        contas: lookups.platforms.map((p) => ({ id: String(p.id), nome: String(p.nome ?? p.id), ativo: p.ativo !== false })),
        periodo: { inicio: hoje, fim: fimSemana }
      });
      return json({
        hoje,
        por_etapa: porEtapa,
        separacao_editorial: {
          acervo_criativo: acervoCriativo.length,
          producao_comprometida: producaoComprometida.length
        },
        producao_vs_distribuicao_7d: producaoDistribuicao7d,
        postados_por_funcao_28_dias: porFuncao,
        proximos_7_dias: rows.filter((row) => row.publish_date && row.publish_date >= hoje && row.publish_date <= fimSemana).sort((a, b) => String(a.publish_date).localeCompare(String(b.publish_date))).map(brief),
        gravacoes_proximos_7_dias: rows.filter((row) => row.recording_date && row.recording_date >= hoje && row.recording_date <= fimSemana).map((row) => ({ id: row.id, titulo: row.title, data: row.recording_date })),
        atrasados: rows.filter((row) => row.publish_date && row.publish_date < hoje && naoPostado(row)).sort((a, b) => String(a.publish_date).localeCompare(String(b.publish_date))).map(brief)
      });
    })
  );
}

// src/tools/operacoes.ts
import { z as z9 } from "zod";

// ../src/features/editorial/lib/operacoesLote.ts
var CAMPOS_BLOQUEADOS_NO_LOTE = /* @__PURE__ */ new Set([
  "script",
  "writingNotes",
  "carouselSlides",
  "youtubeBlocos",
  "scriptNotes"
]);
var CAMPOS_CLASSIFICACAO_CONGELADA = /* @__PURE__ */ new Set(["funcao", "pilarId", "seriesId"]);
function fnv1a32(texto3) {
  let hash = 2166136261;
  for (let i = 0; i < texto3.length; i += 1) {
    hash ^= texto3.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
function clonarValor(valor) {
  if (Array.isArray(valor)) {
    return valor.map((item) => clonarValor(item));
  }
  if (valor !== null && typeof valor === "object") {
    const copia = {};
    for (const [k, v] of Object.entries(valor)) {
      copia[k] = clonarValor(v);
    }
    return copia;
  }
  return valor;
}
function valoresIguais(a, b) {
  if (Object.is(a, b)) return true;
  if (a == null || b == null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, idx) => valoresIguais(item, b[idx]));
  }
  if (typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(
      (k) => Object.prototype.hasOwnProperty.call(b, k) && valoresIguais(a[k], b[k])
    );
  }
  return false;
}
function assinaturaRegistros(registros) {
  const ordenados = [...registros].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const canonico = ordenados.map((r) => `${r.id}:${r.updatedAt ?? ""}`).join("|");
  return `v1:${ordenados.length}:${fnv1a32(canonico)}`;
}
function simularAtualizacaoEmLote({
  contents,
  ids,
  patch,
  series
}) {
  const porId = /* @__PURE__ */ new Map();
  for (const content of contents) {
    porId.set(content.id, content);
  }
  const seriesAtivas = series ? new Set(series.filter((s) => s.deletedAt == null).map((s) => s.id)) : null;
  const conflitos = [];
  const camposPermitidos = [];
  for (const [campo, valor] of Object.entries(patch)) {
    if (valor === void 0) continue;
    if (CAMPOS_BLOQUEADOS_NO_LOTE.has(campo)) {
      conflitos.push({
        id: "*",
        tipo: "campo_bloqueado",
        campo,
        mensagem: `O campo "${campo}" n\xE3o pode ser alterado em lote.`
      });
      continue;
    }
    camposPermitidos.push([campo, valor]);
  }
  const alteracoes = [];
  const registrosAlvoAtivos = [];
  const idsUnicos = /* @__PURE__ */ new Set();
  for (const id of ids) {
    if (idsUnicos.has(id)) continue;
    idsUnicos.add(id);
    const content = porId.get(id);
    if (!content) {
      conflitos.push({
        id,
        tipo: "nao_encontrado",
        mensagem: `Conte\xFAdo "${id}" n\xE3o encontrado.`
      });
      continue;
    }
    if (content.deletedAt != null) {
      conflitos.push({
        id: content.id,
        titulo: content.title,
        tipo: "excluido",
        mensagem: `Conte\xFAdo "${content.title}" est\xE1 exclu\xEDdo e foi ignorado.`
      });
      continue;
    }
    registrosAlvoAtivos.push(content);
    const antes = {};
    const depois = {};
    for (const [campo, novoValor] of camposPermitidos) {
      if (campo === "seriesId" && typeof novoValor === "string" && novoValor !== "" && seriesAtivas && !seriesAtivas.has(novoValor)) {
        conflitos.push({
          id: content.id,
          titulo: content.title,
          tipo: "serie_inexistente",
          campo: "seriesId",
          mensagem: `S\xE9rie "${novoValor}" n\xE3o existe ou est\xE1 exclu\xEDda.`
        });
        continue;
      }
      if (content.classificacaoCongeladaEm && CAMPOS_CLASSIFICACAO_CONGELADA.has(campo)) {
        const valorAtual2 = content[campo];
        if (!valoresIguais(valorAtual2, novoValor)) {
          conflitos.push({
            id: content.id,
            titulo: content.title,
            tipo: "classificacao_congelada",
            campo,
            mensagem: `Conte\xFAdo "${content.title}" j\xE1 tem classifica\xE7\xE3o congelada; campo "${campo}" n\xE3o foi alterado.`
          });
        }
        continue;
      }
      const valorAtual = content[campo];
      if (!valoresIguais(valorAtual, novoValor)) {
        antes[campo] = clonarValor(valorAtual ?? null);
        depois[campo] = clonarValor(novoValor);
      }
    }
    if (Object.keys(depois).length > 0) {
      alteracoes.push({
        id: content.id,
        titulo: content.title,
        antes,
        depois
      });
    }
  }
  return {
    afetadosCount: alteracoes.length,
    alteracoes,
    conflitos,
    assinatura: assinaturaRegistros(registrosAlvoAtivos)
  };
}
function planejarReversaoSegura({
  logEntry,
  registrosAtuais
}) {
  const atualPorId = /* @__PURE__ */ new Map();
  for (const registro of registrosAtuais) {
    atualPorId.set(registro.id, registro);
  }
  const revertidos = [];
  const ignoradosPorEdicaoPosterior = [];
  const conflitos = [];
  const registrosVerificados = [];
  for (const item of logEntry.snapshotAntes) {
    const atual = atualPorId.get(item.id);
    if (!atual) {
      conflitos.push({
        id: item.id,
        titulo: item.titulo,
        tipo: "nao_encontrado",
        mensagem: `Registro "${item.id}" n\xE3o encontrado para revers\xE3o.`
      });
      continue;
    }
    if (atual.deletedAt != null) {
      conflitos.push({
        id: atual.id,
        titulo: atual.title ?? item.titulo,
        tipo: "excluido",
        mensagem: `Registro "${atual.title ?? item.id}" est\xE1 exclu\xEDdo e n\xE3o pode ser revertido.`
      });
      continue;
    }
    registrosVerificados.push(atual);
    if (!item.depois) {
      conflitos.push({
        id: atual.id,
        titulo: atual.title ?? item.titulo,
        tipo: "sem_estado_depois",
        mensagem: `Registro "${atual.title ?? item.id}" n\xE3o possui estado posterior registrado para validar edi\xE7\xF5es posteriores.`
      });
      continue;
    }
    const patch = {};
    const camposRevertidos = [];
    for (const [campo, valorAntes] of Object.entries(item.antes)) {
      if (CAMPOS_BLOQUEADOS_NO_LOTE.has(campo)) {
        conflitos.push({
          id: atual.id,
          titulo: atual.title ?? item.titulo,
          tipo: "campo_bloqueado",
          campo,
          mensagem: `Campo "${campo}" n\xE3o \xE9 eleg\xEDvel para revers\xE3o em lote.`
        });
        continue;
      }
      const valorAtual = atual[campo] ?? null;
      const valorEsperadoAposOperacao = item.depois[campo] ?? null;
      if (valoresIguais(valorAtual, valorEsperadoAposOperacao)) {
        patch[campo] = clonarValor(valorAntes);
        camposRevertidos.push(campo);
      } else if (!valoresIguais(valorAtual, valorAntes ?? null)) {
        ignoradosPorEdicaoPosterior.push({
          id: atual.id,
          titulo: atual.title ?? item.titulo,
          campo,
          valorAntes: clonarValor(valorAntes),
          valorEsperadoAposOperacao: clonarValor(valorEsperadoAposOperacao),
          valorAtual: clonarValor(valorAtual)
        });
      }
    }
    if (camposRevertidos.length > 0) {
      revertidos.push({
        id: atual.id,
        titulo: atual.title ?? item.titulo,
        patch,
        camposRevertidos
      });
    }
  }
  return {
    revertidos,
    ignoradosPorEdicaoPosterior,
    conflitos,
    assinaturaAtual: assinaturaRegistros(registrosVerificados)
  };
}

// ../src/features/planejamento/lib/sugerirGradeSemana.ts
var DIAS_ALERTA_ALTERNANCIA = 21;
function diaIso5(value) {
  if (!value) return null;
  const match2 = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match2?.[1] ?? null;
}
function diasDoIntervalo2(inicio, fim) {
  const dias = [];
  let cursor = parseISO(inicio);
  const termo = parseISO(fim);
  while (cursor <= termo && dias.length < 14) {
    dias.push(format(cursor, "yyyy-MM-dd"));
    cursor = addDays(cursor, 1);
  }
  return dias;
}
function resolverEnergia3(content, series) {
  if (content.energiaNecessaria) return content.energiaNecessaria;
  if (!content.seriesId) return null;
  const porId = new Map(series.map((s) => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === "familia") continue;
    if (s.energiaPadrao) return s.energiaPadrao;
  }
  return null;
}
function resolverFormato2(content, series) {
  if (content.formatoVisual?.trim()) return content.formatoVisual.trim();
  if (content.writingMode === "carrossel") return "Carrossel";
  if (!content.seriesId) return null;
  const porId = new Map(series.map((s) => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === "familia") continue;
    const primeiro = (s.formatoVisualPadrao ?? []).map((v) => v.trim()).find(Boolean);
    if (primeiro) return primeiro;
  }
  return null;
}
function dataConfirmadaDoConteudo(content, redeReferenciaId) {
  const ref = referenciaPublicacao(content, { redeReferenciaId });
  if (ref.data) return ref.data;
  if (content.publishDate) return diaIso5(content.publishDate);
  const platConfirmada = (content.plataformas ?? []).filter((p) => publicacaoAtiva(p) && (Boolean(p.publishDate) || normalizePublicacaoStatus(p.status) === "programada")).map((p) => diaIso5(p.publishDate)).filter((d) => Boolean(d)).sort()[0];
  return platConfirmada ?? null;
}
function dataPublicacaoRealizada(content, redeReferenciaId) {
  const status = normalizeContentStatus(content.status);
  const publicado = status === CONTENT_STATUS.POSTADO || Boolean(content.postedAt);
  if (!publicado) return null;
  const ref = referenciaPublicacao(content, { redeReferenciaId });
  return diaIso5(ref.publicacao?.realizadaManualEm) ?? diaIso5(ref.publicacao?.realizadaApiEm) ?? diaIso5(content.postedAt) ?? ref.data ?? diaIso5(content.publishDate);
}
function metaSemanalDaSerie2(serie) {
  const freq = lerFrequencia({
    frequenciaRecomendada: serie.frequenciaRecomendada,
    vezes: serie.frequenciaVezes,
    unidade: serie.frequenciaUnidade,
    aPartirDe: serie.frequenciaAPartirDe
  });
  if (freq.unidade === "sob-demanda") return 0;
  const vezes = freq.vezes ?? 1;
  if (vezes <= 0) return 0;
  if (freq.unidade === "semana") return vezes;
  return 1;
}
function seriePrincipalDoConteudo(seriesId, series) {
  if (!seriesId) return null;
  const porId = new Map(series.map((s) => [s.id, s]));
  const caminho = caminhoDaSerie(seriesId, series).reverse();
  for (const no of caminho) {
    const s = porId.get(no.id);
    if (!s) continue;
    if (tipoNaArvore(s.id, series) === "serie") return s;
  }
  return porId.get(seriesId) ?? null;
}
function detectarAlertasAlternancia(input) {
  const { series, ativos, redeReferenciaId, hoje } = input;
  const seriePorId2 = new Map(series.map((s) => [s.id, s]));
  const alertas = [];
  const bonusSerieId = /* @__PURE__ */ new Map();
  const ultimaPubPorSerie = /* @__PURE__ */ new Map();
  const prontosPorSerie = /* @__PURE__ */ new Map();
  const roteirosPorSerie = /* @__PURE__ */ new Map();
  for (const content of ativos) {
    const serie = seriePrincipalDoConteudo(content.seriesId, series);
    if (!serie) continue;
    const dataPub = dataPublicacaoRealizada(content, redeReferenciaId);
    if (dataPub) {
      const atual = ultimaPubPorSerie.get(serie.id);
      if (!atual || dataPub > atual) ultimaPubPorSerie.set(serie.id, dataPub);
      continue;
    }
    const status = normalizeContentStatus(content.status);
    const confirmada = dataConfirmadaDoConteudo(content, redeReferenciaId);
    if (estaProntoParaPublicar(content) && !confirmada) {
      prontosPorSerie.set(serie.id, (prontosPorSerie.get(serie.id) ?? 0) + 1);
    } else if (status === CONTENT_STATUS.ROTEIRO || status === CONTENT_STATUS.REVISADO) {
      roteirosPorSerie.set(serie.id, (roteirosPorSerie.get(serie.id) ?? 0) + 1);
    }
  }
  const gruposProcessados = /* @__PURE__ */ new Set();
  for (const serie of series) {
    if (estadoDaSerie(serie) !== "alternada") continue;
    const chave = chaveDoRodizio(serie);
    if (!chave || gruposProcessados.has(chave)) continue;
    gruposProcessados.add(chave);
    const membros = membrosDoRodizio(serie, series).filter(serieOperacional);
    if (membros.length < 2) continue;
    const pai = serie.parentId ? seriePorId2.get(serie.parentId) ?? null : null;
    const familiaId = pai?.id ?? chave;
    const familiaNome = pai?.name ?? "s\xE9ries alternadas";
    const comDias = membros.map((m) => {
      const ultima = ultimaPubPorSerie.get(m.id) ?? null;
      const dias = ultima ? Math.max(0, differenceInCalendarDays(parseISO(hoje), parseISO(ultima))) : null;
      return { serie: m, ultima, dias };
    });
    const maisRecente = [...comDias].filter((item) => item.dias != null).sort((a, b) => (a.dias ?? 9999) - (b.dias ?? 9999) || a.serie.id.localeCompare(b.serie.id))[0] ?? null;
    for (const item of comDias) {
      if (maisRecente && item.serie.id === maisRecente.serie.id) continue;
      const muitoTempo = item.dias == null || item.dias >= DIAS_ALERTA_ALTERNANCIA;
      if (!muitoTempo) continue;
      const prontos = prontosPorSerie.get(item.serie.id) ?? 0;
      const roteiros = roteirosPorSerie.get(item.serie.id) ?? 0;
      const disponiveisTexto = prontos > 0 && roteiros > 0 ? `existem ${prontos} ${prontos === 1 ? "pronto" : "prontos"} e ${roteiros} ${roteiros === 1 ? "roteiro" : "roteiros"} dispon\xEDveis` : prontos > 0 ? `existem ${prontos} ${prontos === 1 ? "conte\xFAdo pronto dispon\xEDvel" : "conte\xFAdos prontos dispon\xEDveis"}` : roteiros > 0 ? `existem ${roteiros} ${roteiros === 1 ? "roteiro dispon\xEDvel" : "roteiros dispon\xEDveis"}` : "vale considerar novos roteiros para variar";
      const inicioMsg = maisRecente ? `Voc\xEA atingiu a meta de ${maisRecente.serie.name}` : `No grupo ${familiaNome}`;
      const tempoMsg = item.dias != null ? `faz ${item.dias} dias que n\xE3o publica ${item.serie.name}` : `${item.serie.name} ainda n\xE3o foi publicada recentemente`;
      const mensagem = `${inicioMsg}, mas ${tempoMsg}; ${disponiveisTexto}.`;
      alertas.push({
        tipo: "recomendacao",
        familiaId,
        familiaNome,
        serieDestaqueId: item.serie.id,
        serieDestaqueNome: item.serie.name,
        serieRecenteId: maisRecente?.serie.id ?? null,
        serieRecenteNome: maisRecente?.serie.name ?? null,
        diasSemPublicar: item.dias,
        prontosDisponiveis: prontos,
        roteirosDisponiveis: roteiros,
        mensagem
      });
      bonusSerieId.set(item.serie.id, {
        pontos: 35,
        motivo: `Altern\xE2ncia inteligente: ${tempoMsg}.`
      });
    }
  }
  return { alertas, bonusSerieId };
}
function sugerirGradeSemana(input) {
  const { modo, semana } = input;
  const series = input.series ?? [];
  const postIts = input.postIts ?? [];
  const compromissosComerciais = input.compromissosComerciais ?? [];
  const disponibilidade = input.disponibilidade ?? "normal";
  const compromissosFixosTodos = input.compromissosFixos ?? [];
  const politicaRec = disponibilidade === "recuperacao" ? input.politicaRecuperacao ?? POLITICA_RECUPERACAO_PADRAO : input.politicaRecuperacao ?? null;
  const compromissosFixos = disponibilidade === "recuperacao" && politicaRec?.preservarObrigatorios !== false ? compromissosFixosTodos.filter((c) => (c.obrigatoriedade ?? "obrigatorio") === "obrigatorio") : compromissosFixosTodos;
  const focosVigentes = focosVigentesNaJanela(input.focos ?? [], semana);
  const regrasCiclo = input.regrasCiclo ?? [];
  const regrasDiasSemana = input.regrasDiasSemana ?? {};
  const temasGrafo = input.temasGrafo ?? [];
  const relacoesTemas = input.relacoesTemas ?? [];
  const obrasBiblioteca = input.obrasBiblioteca ?? [];
  const excecoesConcentracao = input.excecoesConcentracao ?? [];
  const settings = input.settings ?? {};
  const pausas = input.pausas ?? settings.pausas ?? [];
  const hoje = diaIso5(input.hoje) ?? semana.inicio;
  const redeReferenciaId = settings.preferencias?.redeReferenciaId ?? settings.redeReferenciaId ?? null;
  const limiteSemanalConfig = settings.preferencias?.limiteSemanal ?? settings.limiteSemanal ?? null;
  const seriePorId2 = new Map(series.map((s) => [s.id, s]));
  const ativos = input.contents.filter(
    (c) => !c.deletedAt && !c.archivedAt && c.versaoVigente !== false
  );
  const ativoPorId = new Map(ativos.map((c) => [c.id, c]));
  const diasSemana = diasDoIntervalo2(semana.inicio, semana.fim);
  const diasPausadosPub = new Set(diasDePausa(pausas, { tipo: "publicacao" }, semana));
  const diasDisponiveisPub = diasSemana.filter((d) => {
    if (diasPausadosPub.has(d)) return false;
    const dow = parseISO(d).getDay();
    if (regrasDiasSemana[dow]?.tipo === "indisponivel") return false;
    return true;
  });
  const conflitos = [];
  if (diasDisponiveisPub.length === 0) {
    conflitos.push({
      codigo: "pausa-editorial",
      mensagem: "Todos os dias da semana est\xE3o em pausa de publica\xE7\xE3o ou indispon\xEDveis."
    });
  }
  for (const cf of detectarConflitosFocos({
    focos: focosVigentes,
    janela: semana,
    series: series.map((s) => ({
      id: s.id,
      name: s.name,
      parentId: s.parentId ?? null,
      tipoAgrupamento: s.tipoAgrupamento ?? null,
      frequenciaVezes: s.frequenciaVezes ?? null,
      frequenciaUnidade: s.frequenciaUnidade ?? null
    })),
    capacidadeSemanal: limiteSemanalConfig,
    pausas
  })) {
    conflitos.push({ codigo: "foco-editorial", mensagem: cf.mensagem });
  }
  const itensPreservados = [];
  const usadosContentIds = /* @__PURE__ */ new Set();
  const dataPorContentId = /* @__PURE__ */ new Map();
  const ocupacaoPorDia = /* @__PURE__ */ new Map();
  const registrarPreservado = (item) => {
    itensPreservados.push(item);
    if (item.contentId) {
      usadosContentIds.add(item.contentId);
      dataPorContentId.set(item.contentId, item.data);
    }
    const lista = ocupacaoPorDia.get(item.data) ?? [];
    lista.push(item);
    ocupacaoPorDia.set(item.data, lista);
  };
  for (const content of ativos) {
    const dataPub = dataPublicacaoRealizada(content, redeReferenciaId);
    if (dataPub) {
      dataPorContentId.set(content.id, dataPub);
      continue;
    }
    const dataConf = dataConfirmadaDoConteudo(content, redeReferenciaId);
    if (dataConf) {
      dataPorContentId.set(content.id, dataConf);
    }
  }
  for (const content of ativos) {
    const dataPub = dataPublicacaoRealizada(content, redeReferenciaId);
    const dataConf = dataPub ?? dataConfirmadaDoConteudo(content, redeReferenciaId);
    if (!dataConf || dataConf < semana.inicio || dataConf > semana.fim) continue;
    registrarPreservado({
      tipo: "publicacao-confirmada",
      data: dataConf,
      id: `pub:${content.id}`,
      contentId: content.id,
      serieId: content.seriesId ?? null,
      pilarId: pilarDoConteudo(content, series),
      funcao: objetivoDoConteudo(content, series),
      formatoVisual: resolverFormato2(content, series),
      titulo: content.title?.trim() || content.id
    });
  }
  for (const comp of compromissosComerciais) {
    const d = diaIso5(comp.date);
    if (!d || d < semana.inicio || d > semana.fim) continue;
    if (comp.contentId && usadosContentIds.has(comp.contentId)) continue;
    registrarPreservado({
      tipo: "compromisso-comercial",
      data: d,
      id: `comercial:${comp.id}`,
      contentId: comp.contentId ?? null,
      serieId: comp.serieId ?? null,
      pilarId: comp.pilarId ?? null,
      funcao: comp.funcao ?? null,
      formatoVisual: null,
      titulo: comp.titulo
    });
  }
  const preservarManuais = modo !== "reorganizar-tudo";
  for (const postIt of postIts) {
    const ehFixado = postIt.fixado === true;
    const ehManual = postIt.origem !== "sugestao";
    if (!ehFixado && !(preservarManuais && ehManual)) continue;
    const d = diaIso5(postIt.date);
    if (!d || d < semana.inicio || d > semana.fim) continue;
    if (postIt.contentId && usadosContentIds.has(postIt.contentId)) continue;
    const contentLigado = postIt.contentId ? ativoPorId.get(postIt.contentId) ?? null : null;
    registrarPreservado({
      tipo: ehFixado ? "post-it-fixado" : "post-it-manual",
      data: d,
      id: `post-it:${postIt.id}`,
      contentId: postIt.contentId ?? null,
      serieId: contentLigado?.seriesId ?? postIt.serieId ?? null,
      pilarId: contentLigado ? pilarDoConteudo(contentLigado, series) : postIt.pilarId ?? null,
      funcao: contentLigado ? objetivoDoConteudo(contentLigado, series) : postIt.objetivo ?? null,
      formatoVisual: contentLigado ? resolverFormato2(contentLigado, series) : null,
      titulo: contentLigado?.title?.trim() || postIt.texto?.trim() || (ehFixado ? "Post-it fixado" : "Post-it manual")
    });
  }
  const itensPreservadosParaFuncao = itensPreservados.filter((p) => !p.contentId).map((p) => ({ data: p.data, funcao: p.funcao, publicado: false }));
  const janela28d = distribuicaoJanelaMovel({
    contents: ativos,
    series,
    settings: {
      proporcaoFuncoes: settings.proporcaoFuncoes ?? null,
      redeReferenciaId
    },
    hoje,
    dias: 28,
    itensExtras: [...input.itensExtrasFuncao ?? [], ...itensPreservadosParaFuncao]
  });
  const deficitPorFuncao = /* @__PURE__ */ new Map();
  for (const t of janela28d.tendencia28d) {
    if (t.desvioPercentual != null && t.desvioPercentual < 0) {
      deficitPorFuncao.set(t.funcao, Math.abs(t.desvioPercentual));
    }
  }
  const { alertas: alertasAlternancia, bonusSerieId } = detectarAlertasAlternancia({
    series,
    ativos,
    redeReferenciaId,
    hoje
  });
  const conteudosNaSemanaParaCapacidade = ativos.filter((c) => {
    const data = dataPorContentId.get(c.id);
    return Boolean(data && data >= semana.inicio && data <= semana.fim);
  });
  const capacidadeBase = calcularCapacidadeProducao({
    semana,
    contents: conteudosNaSemanaParaCapacidade,
    series,
    settings,
    disponibilidade,
    compromissosAgenda: input.compromissosAgenda,
    pausas
  });
  let producaoItensRestantes = disponibilidade === "pausa-gravacao" ? 0 : capacidadeBase.capacidadeAjustadaItens != null ? Math.max(0, capacidadeBase.capacidadeAjustadaItens - capacidadeBase.totalItensProducao) : Number.POSITIVE_INFINITY;
  let producaoPontosRestantes = disponibilidade === "pausa-gravacao" ? 0 : capacidadeBase.capacidadePontosEnergia != null ? Math.max(0, capacidadeBase.capacidadePontosEnergia - capacidadeBase.esforcoProducaoPontos) : Number.POSITIVE_INFINITY;
  const seriesPausadas = /* @__PURE__ */ new Set();
  for (const serie of series) {
    const diasPausaSerie = diasDePausa(pausas, { tipo: "serie", serieIds: /* @__PURE__ */ new Set([serie.id]) }, semana);
    if (diasPausaSerie.length >= diasSemana.length) {
      seriesPausadas.add(serie.id);
    }
  }
  const episodiosJaNaSemanaPorSerie = /* @__PURE__ */ new Map();
  for (const pres of itensPreservados) {
    const s = seriePrincipalDoConteudo(pres.serieId, series);
    if (s) {
      episodiosJaNaSemanaPorSerie.set(s.id, (episodiosJaNaSemanaPorSerie.get(s.id) ?? 0) + 1);
    }
  }
  const demandaSeries = /* @__PURE__ */ new Map();
  for (const serie of series) {
    if (tipoNaArvore(serie.id, series) !== "serie") continue;
    if (seriesPausadas.has(serie.id)) continue;
    if (!geraPendencia(serie, semana, hoje)) continue;
    const meta = metaSemanalDaSerie2(serie);
    if (meta <= 0) continue;
    const jaTem = episodiosJaNaSemanaPorSerie.get(serie.id) ?? 0;
    const falta = Math.max(0, meta - jaTem);
    if (falta > 0) demandaSeries.set(serie.id, falta);
  }
  const seriesNaoOcupamFamilia = /* @__PURE__ */ new Set();
  for (const comp of compromissosFixosTodos) {
    if (comp.ativo !== false && comp.ocupaVagaFamilia === false && comp.serieId) {
      seriesNaoOcupamFamilia.add(comp.serieId);
    }
  }
  for (const foco of focosVigentes) {
    if (foco.ocupaVagaSeriePai === false && foco.alvoId) {
      seriesNaoOcupamFamilia.add(foco.alvoId);
    }
  }
  const demandaFamilias = /* @__PURE__ */ new Map();
  for (const fam of series) {
    if (tipoNaArvore(fam.id, series) !== "familia") continue;
    if (!familiaTemFrequenciaColetiva(fam)) continue;
    const metaFam = metaSemanalDaSerie2(fam);
    if (metaFam <= 0) continue;
    let jaNaFamilia = 0;
    for (const pres of itensPreservados) {
      if (!pres.serieId) continue;
      if (seriesNaoOcupamFamilia.has(pres.serieId)) continue;
      if (caminhoDaSerie(pres.serieId, series).some((no) => no.id === fam.id)) jaNaFamilia += 1;
    }
    const faltaFam = Math.max(0, metaFam - jaNaFamilia);
    if (faltaFam > 0) demandaFamilias.set(fam.id, faltaFam);
  }
  const itensBaseCiclo = [
    ...input.itensCicloAcumulados ?? [],
    ...itensPreservados.map((p) => {
      const c = p.contentId ? ativoPorId.get(p.contentId) : null;
      return {
        id: p.id,
        contentId: p.contentId,
        data: p.data,
        serieId: p.serieId,
        pilarId: p.pilarId,
        formatoVisual: p.formatoVisual,
        oticaIds: c ? oticasDoConteudo(c, series) : [],
        temaIds: c?.temaIds ?? [],
        platformIds: (c?.plataformas ?? []).map((pl) => pl.platformId),
        destinos: (c?.plataformas ?? []).map((pl) => ({
          platformId: pl.platformId,
          formato: pl.formatoPublicacao ?? p.formatoVisual ?? null,
          publicationKind: pl.publicationKind ?? null,
          origem: pl.origemPublicacao ?? null
        })),
        estado: p.tipo === "publicacao-confirmada" ? "confirmado" : "planejado"
      };
    })
  ];
  const avaliacaoCicloInicial = regrasCiclo.length > 0 ? avaliarDistribuicaoCiclo({
    regras: regrasCiclo,
    itens: itensBaseCiclo,
    dataReferencia: semana.inicio,
    series,
    temas: temasGrafo,
    relacoesTemas,
    fatorDisponibilidadeCiclo: input.fatorDisponibilidadeCiclo
  }) : null;
  const saldoSemanalCiclo = /* @__PURE__ */ new Map();
  const cumpridoCicloAtual = /* @__PURE__ */ new Map();
  const cumpridoSemanaCiclo = /* @__PURE__ */ new Map();
  for (const av of avaliacaoCicloInicial?.regras ?? []) {
    saldoSemanalCiclo.set(av.regraId, av.alvoSemanaAtual);
    cumpridoCicloAtual.set(av.regraId, av.cumprido);
    cumpridoSemanaCiclo.set(av.regraId, av.cumpridoNaSemana);
  }
  const temRegraIndependentesNoCiclo = (avaliacaoCicloInicial?.regras ?? []).some(
    (r) => r.alvoTipo === "independentes"
  );
  const itensPreservadosComp = itensPreservados.map((p) => {
    const c = p.contentId ? ativoPorId.get(p.contentId) : null;
    return montarItemParaCompromisso({
      id: p.id,
      contentId: p.contentId,
      data: p.data,
      serieId: p.serieId,
      pilarId: p.pilarId,
      formatoVisual: p.formatoVisual,
      series,
      plataformas: c?.plataformas ?? []
    });
  });
  const vagasCompAbertasInicial = compromissosFixos.length > 0 ? projetarVagasCompromissos({
    compromissos: compromissosFixos,
    itensNaGrade: itensPreservadosComp,
    inicio: semana.inicio,
    fim: semana.fim
  }) : [];
  const vagasAbertasPorCompId = /* @__PURE__ */ new Map();
  for (const v of vagasCompAbertasInicial) {
    vagasAbertasPorCompId.set(v.compromissoId, (vagasAbertasPorCompId.get(v.compromissoId) ?? 0) + 1);
  }
  const seriesComCompromissoAtivo = new Set(
    compromissosFixos.filter((c) => c.ativo !== false && c.serieId && compromissoAtivoNaJanela(c, semana.inicio, semana.fim)).map((c) => c.serieId)
  );
  const demandaQuadrosFoco = /* @__PURE__ */ new Map();
  for (const foco of focosVigentes) {
    const freqFoco = Math.ceil(frequenciaSemanalDoFoco(foco));
    if (foco.alvoTipo === "quadro" && foco.alvoId && freqFoco > 0) {
      demandaQuadrosFoco.set(foco.alvoId, (demandaQuadrosFoco.get(foco.alvoId) ?? 0) + freqFoco);
      const quadro = seriePorId2.get(foco.alvoId);
      if (quadro?.parentId && foco.acaoExcedente === "expandir_serie_temporariamente") {
        const atualPai = demandaSeries.get(quadro.parentId) ?? 0;
        if (freqFoco > atualPai) demandaSeries.set(quadro.parentId, freqFoco);
      }
    }
  }
  const statusContinuidadeTematica = (input.regrasContinuidadeTematica?.length ?? 0) > 0 ? avaliarContinuidadeTematica({
    regras: input.regrasContinuidadeTematica,
    ultimaAparicaoPorAlvo: input.ultimaAparicaoPorAlvo ?? /* @__PURE__ */ new Map(),
    hoje
  }) : [];
  const bonusContinuidadePorAlvo = new Map(
    statusContinuidadeTematica.map((s) => [`${s.escopoTipo}:${s.alvoId}`, s])
  );
  const candidatos = [];
  for (const content of ativos) {
    if (usadosContentIds.has(content.id)) continue;
    const status = normalizeContentStatus(content.status);
    if (status === CONTENT_STATUS.POSTADO || content.postedAt) continue;
    if (content.contaNaGrade === false) continue;
    const dataConf = dataConfirmadaDoConteudo(content, redeReferenciaId);
    if (dataConf && (dataConf < semana.inicio || dataConf > semana.fim)) continue;
    const serie = seriePrincipalDoConteudo(content.seriesId, series);
    if (serie && (!serieOperacional(serie) || seriesPausadas.has(serie.id))) continue;
    const oticaIds = oticasDoConteudo(content, series);
    const fluxo = fluxoProducaoDoConteudo(content, series);
    const pronto = estaProntoParaPublicar(content);
    if (pronto) {
      candidatos.push({
        content,
        origem: "pronto",
        serie,
        pilarId: pilarDoConteudo(content, series),
        funcao: objetivoDoConteudo(content, series),
        formatoVisual: resolverFormato2(content, series),
        oticaIds,
        energia: resolverEnergia3(content, series),
        pontosEnergia: 0,
        precisaProduzir: false
      });
      continue;
    }
    if (modo === "organizar-estoque" || disponibilidade === "recuperacao" && politicaRec?.apenasEstoquePronto) continue;
    if (status === CONTENT_STATUS.ROTEIRO || status === CONTENT_STATUS.REVISADO || status === CONTENT_STATUS.PRODUCAO || status === CONTENT_STATUS.EDICAO || fluxo === "simplificado" && status === CONTENT_STATUS.IDEIA && Boolean(content.title?.trim())) {
      const est = estimarEsforcoProducao(content, series);
      const precisaProduzir = !(!formatoDispensaGravacao(content) && content.recordedAt);
      candidatos.push({
        content,
        origem: "roteiro",
        serie,
        pilarId: pilarDoConteudo(content, series),
        funcao: objetivoDoConteudo(content, series),
        formatoVisual: resolverFormato2(content, series),
        oticaIds,
        energia: est.energia,
        pontosEnergia: precisaProduzir ? est.pontos : 0,
        precisaProduzir
      });
    }
  }
  const slotsDisponiveis = [];
  const ordemTipoDia = (d) => {
    const dow = parseISO(d).getDay();
    const t = regrasDiasSemana[dow]?.tipo ?? "opcional";
    if (t === "obrigatorio") return 0;
    if (t === "preferencial") return 1;
    return 2;
  };
  const diasOrdenados = [...diasDisponiveisPub].sort((a, b) => ordemTipoDia(a) - ordemTipoDia(b) || a.localeCompare(b));
  const maxPorDiaDefault = limiteSemanalConfig != null && limiteSemanalConfig > diasDisponiveisPub.length ? Math.ceil(limiteSemanalConfig / Math.max(1, diasDisponiveisPub.length)) : 1;
  const maxRodadas = Math.max(
    maxPorDiaDefault,
    ...diasOrdenados.map((d) => {
      const dow = parseISO(d).getDay();
      return regrasDiasSemana[dow]?.maximo ?? maxPorDiaDefault;
    })
  );
  for (let rodada = 1; rodada <= Math.min(4, maxRodadas); rodada += 1) {
    for (const d of diasOrdenados) {
      const dow = parseISO(d).getDay();
      const capDia = regrasDiasSemana[dow]?.maximo ?? maxPorDiaDefault;
      const jaNoDia = ocupacaoPorDia.get(d)?.length ?? 0;
      if (jaNoDia < rodada && rodada <= capDia) {
        slotsDisponiveis.push(d);
      }
    }
  }
  const totalDemandaContinuidade = [...demandaSeries.values()].reduce((acc, v) => acc + v, 0);
  const reservaForaSeries = Math.max(
    0,
    settings.reservaForaSeriesSemanal ?? settings.preferencias?.reservaForaSeriesSemanal ?? 0
  );
  const reservaOportunidades = Math.max(
    0,
    settings.reservaOportunidadesSemanal ?? settings.preferencias?.reservaOportunidadesSemanal ?? 0
  );
  const vagasAdicionaisPorAlvo = /* @__PURE__ */ new Map();
  for (const v of vagasCompAbertasInicial) {
    if (v.tipoVaga !== "adicional") continue;
    const chave = v.serieId ? `serie:${v.serieId}` : `comp:${v.compromissoId}`;
    vagasAdicionaisPorAlvo.set(chave, (vagasAdicionaisPorAlvo.get(chave) ?? 0) + 1);
  }
  for (const r of avaliacaoCicloInicial?.regras ?? []) {
    if (r.tipoVaga !== "adicional" || r.alvoSemanaAtual <= 0) continue;
    const chave = r.alvoId ? `serie:${r.alvoId}` : `ciclo:${r.regraId}`;
    const ja = vagasAdicionaisPorAlvo.get(chave) ?? 0;
    vagasAdicionaisPorAlvo.set(chave, Math.max(ja, r.alvoSemanaAtual));
  }
  const vagasAdicionaisSemana = disponibilidade === "recuperacao" ? 0 : [...vagasAdicionaisPorAlvo.values()].reduce((acc, n) => acc + n, 0);
  const reservaForaEfetiva = temRegraIndependentesNoCiclo ? 0 : reservaForaSeries;
  const preservadosAdicionais = itensPreservados.filter((p) => Boolean(p.serieId && seriesNaoOcupamFamilia.has(p.serieId))).length;
  const preservadosRegulares = Math.max(0, itensPreservados.length - preservadosAdicionais);
  let vagasMaximas;
  if (disponibilidade === "recuperacao" && politicaRec?.preservarSomenteConfirmados) {
    vagasMaximas = 0;
  } else if (limiteSemanalConfig != null) {
    const proporcaoDias = diasDisponiveisPub.length / Math.max(1, diasSemana.length);
    const metaAjustadaPausa = Math.round(limiteSemanalConfig * proporcaoDias);
    const metaComOportunidades = Math.max(0, metaAjustadaPausa - reservaOportunidades);
    const vagasRegulares = Math.max(0, metaComOportunidades - preservadosRegulares);
    vagasMaximas = vagasRegulares + vagasAdicionaisSemana;
  } else {
    vagasMaximas = modo === "organizar-estoque" ? Math.min(slotsDisponiveis.length, candidatos.length) : Math.min(slotsDisponiveis.length, totalDemandaContinuidade + reservaForaEfetiva + vagasAdicionaisSemana);
  }
  vagasMaximas = Math.min(vagasMaximas, Math.max(0, slotsDisponiveis.length - reservaOportunidades));
  const diasLivres = slotsDisponiveis;
  let avulsosAlocados = itensPreservados.filter((p) => !p.serieId).length;
  const ultimoDiaOtica = /* @__PURE__ */ new Map();
  const assuntosUsadosSemana = /* @__PURE__ */ new Map();
  const flexibilizaAssuntoPorFoco = focosVigentes.some((f) => f.flexibilizarConcentracao?.ignorarAssunto || f.flexibilizarConcentracao?.ignorarObra);
  if (temasGrafo.length > 0 || obrasBiblioteca.length > 0) {
    for (const pres of itensPreservados) {
      const c = pres.contentId ? ativoPorId.get(pres.contentId) : null;
      if (!c) continue;
      for (const ass of resolverAssuntosDoConteudo({
        conteudo: { id: c.id, titulo: c.title, data: pres.data, seriesId: c.seriesId, temas: c.temas ?? void 0, temaIds: c.temaIds ?? void 0, obras: c.obras ?? void 0, livroIds: c.livroIds ?? void 0, bibliotecaItemId: c.bibliotecaItemId },
        temas: temasGrafo,
        relacoes: relacoesTemas,
        obras: obrasBiblioteca
      })) {
        if (ass.peso > 0) assuntosUsadosSemana.set(ass.chave, (assuntosUsadosSemana.get(ass.chave) ?? 0) + ass.peso);
      }
    }
  }
  const dependenciaPermiteNoDia = (content, dataSlot) => {
    if (content.dependeDaOrigem !== true || !content.origemConteudoId) {
      return { ok: true };
    }
    const dataOrigem = dataPorContentId.get(content.origemConteudoId);
    if (!dataOrigem) {
      return {
        ok: false,
        motivoBloqueio: `Conte\xFAdo "${content.title?.trim() || content.id}" depende da origem (${content.origemConteudoId}), que ainda n\xE3o tem data publicada ou agendada.`
      };
    }
    if (dataSlot < dataOrigem) {
      return {
        ok: false,
        motivoBloqueio: `Conte\xFAdo "${content.title?.trim() || content.id}" depende da origem (${dataOrigem}) e n\xE3o pode sair antes dela.`
      };
    }
    return { ok: true };
  };
  const itensSugeridos = [];
  const lacunas = [];
  const conflitosDependenciaRegistrados = /* @__PURE__ */ new Set();
  const ultimoDiaPilar = /* @__PURE__ */ new Map();
  const ultimoDiaFormato = /* @__PURE__ */ new Map();
  for (const pres of itensPreservados) {
    if (pres.pilarId) ultimoDiaPilar.set(pres.pilarId, pres.data);
    if (pres.formatoVisual) ultimoDiaFormato.set(normalizarFormato(pres.formatoVisual), pres.data);
  }
  for (let idx = 0; idx < vagasMaximas; idx += 1) {
    const dataSlot = diasLivres[idx];
    if (!dataSlot) break;
    const diaAnterior = format(addDays(parseISO(dataSlot), -1), "yyyy-MM-dd");
    let melhor = null;
    for (const cand of candidatos) {
      if (usadosContentIds.has(cand.content.id)) continue;
      const dep = dependenciaPermiteNoDia(cand.content, dataSlot);
      if (!dep.ok) continue;
      if (cand.origem === "roteiro" && cand.precisaProduzir) {
        if (producaoItensRestantes <= 0 || producaoPontosRestantes < cand.pontosEnergia) {
          continue;
        }
      }
      let pontuacao = 0;
      const motivos = [];
      if (cand.origem === "pronto") {
        pontuacao += 50;
        motivos.push("Material j\xE1 pronto no estoque livre.");
      } else {
        pontuacao += 20;
        motivos.push("Roteiro dispon\xEDvel para produ\xE7\xE3o na semana.");
      }
      if (cand.serie && (demandaSeries.get(cand.serie.id) ?? 0) > 0) {
        pontuacao += 40;
        motivos.push(`Atende \xE0 continuidade da s\xE9rie ${cand.serie.name}.`);
      }
      if (cand.serie) {
        const bonusAlt = bonusSerieId.get(cand.serie.id);
        if (bonusAlt) {
          pontuacao += bonusAlt.pontos;
          motivos.push(bonusAlt.motivo);
        }
      }
      if (cand.funcao) {
        const deficit = deficitPorFuncao.get(cand.funcao);
        if (deficit && deficit > 0) {
          pontuacao += Math.min(30, Math.round(deficit));
          motivos.push(`Ajuda a equilibrar "${FUNCAO_LABELS[cand.funcao]}" na janela de 28 dias.`);
        }
      }
      if (cand.pilarId && ultimoDiaPilar.get(cand.pilarId) === diaAnterior) {
        pontuacao -= 12;
      } else if (cand.pilarId) {
        pontuacao += 5;
        motivos.push("Mant\xE9m variedade de pilar na semana.");
      }
      const fmtKey = cand.formatoVisual ? normalizarFormato(cand.formatoVisual) : "";
      if (fmtKey && ultimoDiaFormato.get(fmtKey) === diaAnterior) {
        pontuacao -= 8;
      }
      if (cand.oticaIds.length > 0) {
        const repeteOtica = cand.oticaIds.some((oid) => ultimoDiaOtica.get(oid) === diaAnterior);
        if (repeteOtica) {
          pontuacao -= 8;
        } else {
          pontuacao += 6;
          motivos.push("Mant\xE9m diversidade de \xF3tica editorial na semana.");
        }
      }
      const dowSlot = parseISO(dataSlot).getDay();
      let atendeuCompromissoNesteSlot = false;
      const itemCandComp = montarItemParaCompromisso({
        id: cand.content.id,
        contentId: cand.content.id,
        data: dataSlot,
        serieId: cand.content.seriesId ?? null,
        pilarId: cand.pilarId,
        formatoVisual: cand.formatoVisual,
        series,
        plataformas: cand.content.plataformas ?? []
      });
      for (const comp of compromissosFixos) {
        if (comp.ativo === false) continue;
        if (!compromissoAtivoNaJanela(comp, semana.inicio, semana.fim)) continue;
        if ((vagasAbertasPorCompId.get(comp.id) ?? 0) <= 0) continue;
        if (comp.diasSemana?.length && !comp.diasSemana.includes(dowSlot)) continue;
        if (itemSatisfazCompromisso(itemCandComp, comp)) {
          pontuacao += comp.obrigatoriedade === "obrigatorio" ? 65 : 48;
          atendeuCompromissoNesteSlot = true;
          motivos.push(`Atende ao compromisso "${comp.nome}".`);
        }
      }
      if (regrasCiclo.length > 0 && avaliacaoCicloInicial) {
        const itemCicloCand = {
          id: cand.content.id,
          contentId: cand.content.id,
          data: dataSlot,
          serieId: cand.content.seriesId ?? null,
          pilarId: cand.pilarId,
          formatoVisual: cand.formatoVisual,
          oticaIds: cand.oticaIds,
          temaIds: cand.content.temaIds ?? [],
          platformIds: (cand.content.plataformas ?? []).map((pl) => pl.platformId),
          destinos: (cand.content.plataformas ?? []).map((pl) => ({
            platformId: pl.platformId,
            formato: pl.formatoPublicacao ?? cand.formatoVisual ?? null,
            publicationKind: pl.publicationKind ?? null,
            origem: pl.origemPublicacao ?? null
          })),
          estado: "sugerido"
        };
        for (const av of avaliacaoCicloInicial.regras) {
          const regraObj = regrasCiclo.find((r) => r.id === av.regraId);
          if (!regraObj) continue;
          if (!itemAtendeRegraCiclo(itemCicloCand, regraObj, { series, temas: temasGrafo, relacoesTemas })) continue;
          const cumpridoAgora = cumpridoCicloAtual.get(av.regraId) ?? av.cumprido;
          const saldoSem = saldoSemanalCiclo.get(av.regraId) ?? 0;
          const maxCiclo = av.maximo;
          if (av.transversal) {
            const naSem = cumpridoSemanaCiclo.get(av.regraId) ?? av.cumpridoNaSemana;
            const atingiuSem = av.limiteSemanal != null && naSem >= av.limiteSemanal;
            if (saldoSem > 0 && !atingiuSem) {
              pontuacao += 20;
              motivos.push(`Atende presen\xE7a transversal "${av.nome}" (sem vaga adicional).`);
            }
          } else if (maxCiclo != null && cumpridoAgora >= maxCiclo) {
            pontuacao -= 40;
          } else if (saldoSem > 0) {
            pontuacao += av.tipoVaga === "adicional" ? 42 : 36;
            motivos.push(`Contribui para a meta do ciclo "${av.nome}" (${cumpridoAgora + 1}/${av.desejadoAjustado ?? av.minimo ?? "?"}).`);
          }
        }
      }
      const cadeiaSerie = cand.content.seriesId ? caminhoDaSerie(cand.content.seriesId, series) : [];
      for (const foco of focosVigentes) {
        if (atendeuCompromissoNesteSlot && foco.alvoId && seriesComCompromissoAtivo.has(foco.alvoId)) continue;
        const bateFoco = foco.alvoTipo === "pilar" && foco.alvoId === cand.pilarId || foco.alvoTipo === "quadro" && foco.alvoId === cand.content.seriesId || foco.alvoTipo === "serie" && (foco.alvoId === cand.serie?.id || foco.alvoId === cand.content.seriesId) || foco.alvoTipo === "familia" && cadeiaSerie.some((no) => no.id === foco.alvoId) || foco.alvoTipo === "tema" && Boolean(foco.alvoId) && (cand.content.temaIds ?? []).includes(foco.alvoId) || foco.alvoTipo === "livro" && Boolean(foco.alvoId) && (cand.content.bibliotecaItemId === foco.alvoId || (cand.content.livroIds ?? []).includes(foco.alvoId));
        if (bateFoco) {
          pontuacao += bonusPrioridadeDoFoco(foco.prioridade);
          motivos.push(`Priorizado pelo foco tempor\xE1rio "${foco.nome}".`);
        }
      }
      const ocupaFamilia = !cand.content.seriesId || !seriesNaoOcupamFamilia.has(cand.content.seriesId);
      if (ocupaFamilia) {
        for (const no of cadeiaSerie) {
          if ((demandaFamilias.get(no.id) ?? 0) > 0) {
            pontuacao += 25;
            motivos.push(`Contribui para a frequ\xEAncia coletiva da fam\xEDlia ${no.name ?? no.id}.`);
            break;
          }
        }
      }
      if (!temRegraIndependentesNoCiclo && !cand.content.seriesId && avulsosAlocados < reservaForaSeries) {
        pontuacao += 18;
        motivos.push("Preenche espa\xE7o reservado para conte\xFAdo avulso.");
      }
      if (temasGrafo.length > 0 || obrasBiblioteca.length > 0 || bonusContinuidadePorAlvo.size > 0) {
        const assuntosCand = resolverAssuntosDoConteudo({
          conteudo: {
            id: cand.content.id,
            titulo: cand.content.title,
            data: dataSlot,
            seriesId: cand.content.seriesId,
            temas: cand.content.temas ?? void 0,
            temaIds: cand.content.temaIds ?? void 0,
            obras: cand.content.obras ?? void 0,
            livroIds: cand.content.livroIds ?? void 0,
            bibliotecaItemId: cand.content.bibliotecaItemId
          },
          temas: temasGrafo,
          relacoes: relacoesTemas,
          obras: obrasBiblioteca
        });
        if (!flexibilizaAssuntoPorFoco) {
          const repetido = assuntosCand.find((a) => a.peso > 0 && (assuntosUsadosSemana.get(a.chave) ?? 0) + a.peso >= 2);
          if (repetido) {
            pontuacao -= 28;
            motivos.push(`Evita concentra\xE7\xE3o de "${repetido.nome}" na semana.`);
          }
        }
        for (const a of assuntosCand) {
          if (a.chave.startsWith("tema:")) {
            const st = bonusContinuidadePorAlvo.get(a.chave);
            if (st && st.bonusPrioridade !== 0) {
              pontuacao += st.bonusPrioridade;
              if (st.bonusPrioridade > 0) motivos.push(st.mensagem);
            }
          }
        }
      }
      if (!melhor || pontuacao > melhor.pontuacao || pontuacao === melhor.pontuacao && cand.content.id < melhor.candidato.content.id) {
        melhor = { candidato: cand, pontuacao, motivos };
      }
    }
    if (melhor) {
      const { candidato, pontuacao, motivos } = melhor;
      usadosContentIds.add(candidato.content.id);
      dataPorContentId.set(candidato.content.id, dataSlot);
      if (candidato.pilarId) ultimoDiaPilar.set(candidato.pilarId, dataSlot);
      if (candidato.formatoVisual) {
        ultimoDiaFormato.set(normalizarFormato(candidato.formatoVisual), dataSlot);
      }
      for (const oid of candidato.oticaIds) ultimoDiaOtica.set(oid, dataSlot);
      if (!candidato.content.seriesId) avulsosAlocados += 1;
      if (candidato.serie) {
        const restante = demandaSeries.get(candidato.serie.id) ?? 0;
        if (restante > 0) demandaSeries.set(candidato.serie.id, restante - 1);
      }
      if (candidato.content.seriesId && !seriesNaoOcupamFamilia.has(candidato.content.seriesId)) {
        for (const no of caminhoDaSerie(candidato.content.seriesId, series)) {
          const restFam = demandaFamilias.get(no.id) ?? 0;
          if (restFam > 0) demandaFamilias.set(no.id, restFam - 1);
        }
      }
      const itemEscolhidoComp = montarItemParaCompromisso({
        id: candidato.content.id,
        contentId: candidato.content.id,
        data: dataSlot,
        serieId: candidato.content.seriesId ?? null,
        pilarId: candidato.pilarId,
        formatoVisual: candidato.formatoVisual,
        series,
        plataformas: candidato.content.plataformas ?? []
      });
      for (const comp of compromissosFixos) {
        if ((vagasAbertasPorCompId.get(comp.id) ?? 0) > 0 && itemSatisfazCompromisso(itemEscolhidoComp, comp)) {
          vagasAbertasPorCompId.set(comp.id, Math.max(0, (vagasAbertasPorCompId.get(comp.id) ?? 1) - 1));
        }
      }
      if (regrasCiclo.length > 0 && avaliacaoCicloInicial) {
        const itemEscolhidoCiclo = {
          id: candidato.content.id,
          contentId: candidato.content.id,
          data: dataSlot,
          serieId: candidato.content.seriesId ?? null,
          pilarId: candidato.pilarId,
          formatoVisual: candidato.formatoVisual,
          oticaIds: candidato.oticaIds,
          temaIds: candidato.content.temaIds ?? [],
          platformIds: (candidato.content.plataformas ?? []).map((pl) => pl.platformId),
          destinos: (candidato.content.plataformas ?? []).map((pl) => ({
            platformId: pl.platformId,
            formato: pl.formatoPublicacao ?? candidato.formatoVisual ?? null,
            publicationKind: pl.publicationKind ?? null,
            origem: pl.origemPublicacao ?? null
          })),
          estado: "sugerido"
        };
        for (const av of avaliacaoCicloInicial.regras) {
          const regraObj = regrasCiclo.find((r) => r.id === av.regraId);
          if (!regraObj) continue;
          if (itemAtendeRegraCiclo(itemEscolhidoCiclo, regraObj, { series, temas: temasGrafo, relacoesTemas })) {
            cumpridoCicloAtual.set(av.regraId, (cumpridoCicloAtual.get(av.regraId) ?? av.cumprido) + 1);
            cumpridoSemanaCiclo.set(av.regraId, (cumpridoSemanaCiclo.get(av.regraId) ?? av.cumpridoNaSemana) + 1);
            const restSem = saldoSemanalCiclo.get(av.regraId) ?? 0;
            if (restSem > 0) saldoSemanalCiclo.set(av.regraId, restSem - 1);
          }
        }
      }
      if (temasGrafo.length > 0 || obrasBiblioteca.length > 0) {
        for (const ass of resolverAssuntosDoConteudo({
          conteudo: {
            id: candidato.content.id,
            titulo: candidato.content.title,
            data: dataSlot,
            seriesId: candidato.content.seriesId,
            temas: candidato.content.temas ?? void 0,
            temaIds: candidato.content.temaIds ?? void 0,
            obras: candidato.content.obras ?? void 0,
            livroIds: candidato.content.livroIds ?? void 0,
            bibliotecaItemId: candidato.content.bibliotecaItemId
          },
          temas: temasGrafo,
          relacoes: relacoesTemas,
          obras: obrasBiblioteca
        })) {
          if (ass.peso > 0) assuntosUsadosSemana.set(ass.chave, (assuntosUsadosSemana.get(ass.chave) ?? 0) + ass.peso);
        }
      }
      if (candidato.origem === "roteiro" && candidato.precisaProduzir) {
        producaoItensRestantes -= 1;
        producaoPontosRestantes -= candidato.pontosEnergia;
      }
      if (candidato.funcao && deficitPorFuncao.has(candidato.funcao)) {
        const novoDeficit = Math.max(0, (deficitPorFuncao.get(candidato.funcao) ?? 0) - 10);
        if (novoDeficit === 0) deficitPorFuncao.delete(candidato.funcao);
        else deficitPorFuncao.set(candidato.funcao, novoDeficit);
      }
      itensSugeridos.push({
        data: dataSlot,
        origem: candidato.origem,
        contentId: candidato.content.id,
        titulo: candidato.content.title?.trim() || candidato.content.id,
        serieId: candidato.serie?.id ?? candidato.content.seriesId ?? null,
        serieNome: candidato.serie?.name ?? null,
        pilarId: candidato.pilarId,
        funcao: candidato.funcao,
        formatoVisual: candidato.formatoVisual,
        energia: candidato.energia,
        oticaIds: candidato.oticaIds,
        pontuacao,
        motivos
      });
      continue;
    }
    if (modo === "organizar-estoque") break;
    if (disponibilidade === "recuperacao" && politicaRec?.suspenderCobrancas) break;
    const serieEmFaltaId = [...demandaSeries.entries()].filter(([, qtd]) => qtd > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
    const funcaoEmDeficit = [...deficitPorFuncao.entries()].filter(([, def]) => def > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
    if (!serieEmFaltaId && !funcaoEmDeficit) {
      break;
    }
    const serieGap = serieEmFaltaId ? seriePorId2.get(serieEmFaltaId) ?? null : null;
    const pilarGap = serieGap?.pilarPrincipalId ?? null;
    const funcaoGap = (serieGap?.funcaoPadrao && serieGap.funcaoPadrao !== "varia" ? serieGap.funcaoPadrao : funcaoEmDeficit) ?? null;
    const energiaGap = serieGap?.energiaPadrao ?? "m\xE9dia";
    const motivosGap = [];
    if (serieGap) {
      motivosGap.push(`Lacuna para manter a continuidade da s\xE9rie ${serieGap.name}.`);
      demandaSeries.set(serieGap.id, Math.max(0, (demandaSeries.get(serieGap.id) ?? 1) - 1));
    }
    if (funcaoGap && deficitPorFuncao.has(funcaoGap)) {
      motivosGap.push(`Sugerido para equilibrar "${FUNCAO_LABELS[funcaoGap]}" na janela de 28 dias.`);
      const novoDef = Math.max(0, (deficitPorFuncao.get(funcaoGap) ?? 0) - 10);
      if (novoDef === 0) deficitPorFuncao.delete(funcaoGap);
      else deficitPorFuncao.set(funcaoGap, novoDef);
    }
    if (motivosGap.length === 0) {
      motivosGap.push("Espa\xE7o sugerido para fechar a meta semanal sem estoque dispon\xEDvel.");
    }
    const lacuna = {
      data: dataSlot,
      origem: "lacuna",
      serieId: serieGap?.id ?? null,
      serieNome: serieGap?.name ?? null,
      pilarId: pilarGap,
      funcao: funcaoGap,
      energiaSugerida: energiaGap,
      motivos: motivosGap
    };
    lacunas.push(lacuna);
  }
  for (const cand of candidatos) {
    if (usadosContentIds.has(cand.content.id)) continue;
    if (cand.content.dependeDaOrigem !== true || !cand.content.origemConteudoId) continue;
    const check2 = dependenciaPermiteNoDia(cand.content, semana.fim);
    if (!check2.ok && check2.motivoBloqueio && !conflitosDependenciaRegistrados.has(cand.content.id)) {
      conflitosDependenciaRegistrados.add(cand.content.id);
      conflitos.push({
        codigo: "dependencia-origem",
        contentId: cand.content.id,
        serieId: cand.serie?.id ?? null,
        mensagem: check2.motivoBloqueio
      });
    }
  }
  const conteudosFinaisSemana = [
    ...conteudosNaSemanaParaCapacidade,
    ...itensSugeridos.filter((i) => i.contentId != null).map((i) => {
      const orig = ativoPorId.get(i.contentId);
      return { ...orig, publishDate: i.data };
    })
  ];
  const resumoCapacidade = calcularCapacidadeProducao({
    semana,
    contents: conteudosFinaisSemana,
    series,
    settings,
    disponibilidade,
    compromissosAgenda: input.compromissosAgenda,
    pausas
  });
  const itensParaCompromisso = [
    ...itensPreservados.map((p) => montarItemParaCompromisso({
      id: p.id,
      contentId: p.contentId,
      data: p.data,
      serieId: p.serieId,
      pilarId: p.pilarId,
      formatoVisual: p.formatoVisual,
      series,
      plataformas: p.contentId ? ativoPorId.get(p.contentId)?.plataformas ?? [] : []
    })),
    ...itensSugeridos.map((s) => montarItemParaCompromisso({
      id: s.contentId ?? `${s.data}:${s.titulo}`,
      contentId: s.contentId,
      data: s.data,
      serieId: s.serieId,
      pilarId: s.pilarId,
      formatoVisual: s.formatoVisual,
      series,
      plataformas: s.contentId ? ativoPorId.get(s.contentId)?.plataformas ?? [] : []
    }))
  ];
  const avaliacaoCicloFinal = regrasCiclo.length > 0 ? avaliarDistribuicaoCiclo({
    regras: regrasCiclo,
    itens: [
      ...itensBaseCiclo,
      ...itensSugeridos.map((s) => {
        const c = s.contentId ? ativoPorId.get(s.contentId) : null;
        return {
          id: s.contentId ?? `${s.data}:${s.titulo}`,
          contentId: s.contentId,
          data: s.data,
          serieId: s.serieId,
          pilarId: s.pilarId,
          formatoVisual: s.formatoVisual,
          oticaIds: s.oticaIds ?? [],
          temaIds: c?.temaIds ?? [],
          platformIds: (c?.plataformas ?? []).map((pl) => pl.platformId),
          destinos: (c?.plataformas ?? []).map((pl) => ({
            platformId: pl.platformId,
            formato: pl.formatoPublicacao ?? s.formatoVisual ?? null,
            publicationKind: pl.publicationKind ?? null,
            origem: pl.origemPublicacao ?? null
          })),
          estado: "sugerido"
        };
      })
    ],
    dataReferencia: semana.inicio,
    series,
    temas: temasGrafo,
    relacoesTemas,
    fatorDisponibilidadeCiclo: input.fatorDisponibilidadeCiclo
  }) : void 0;
  const gargaloPrincipal = itensSugeridos.length < vagasMaximas ? producaoItensRestantes <= 0 || producaoPontosRestantes <= 0 ? "capacidade" : "estoque" : "nenhum";
  const justificativaLimite = disponibilidade === "recuperacao" && politicaRec?.preservarSomenteConfirmados ? "Recupera\xE7\xE3o com preserva\xE7\xE3o apenas de conte\xFAdos confirmados." : disponibilidade === "recuperacao" && politicaRec?.apenasEstoquePronto && itensSugeridos.length === 0 ? "Recupera\xE7\xE3o usando apenas estoque pronto; nenhum conte\xFAdo pronto livre dispon\xEDvel nesta semana." : gargaloPrincipal === "capacidade" && capacidadeBase.capacidadeAjustadaItens != null ? `Limitado pela capacidade de produ\xE7\xE3o da semana (${capacidadeBase.capacidadeAjustadaItens} itens / ${capacidadeBase.capacidadePontosEnergia ?? "\u2014"} pts), abaixo da meta semanal (${limiteSemanalConfig ?? "\u2014"}).` : gargaloPrincipal === "estoque" ? `Limitado pela disponibilidade de candidatos eleg\xEDveis no acervo (${candidatos.length} dispon\xEDveis).` : null;
  const parametrosEfetivos = {
    limiteSemanalEfetivo: limiteSemanalConfig,
    disponibilidade,
    politicaRecuperacao: politicaRec,
    capacidadeAjustadaItens: capacidadeBase.capacidadeAjustadaItens,
    capacidadePontosEnergia: capacidadeBase.capacidadePontosEnergia,
    vagasMaximas,
    justificativaLimite
  };
  const sugeridosAdicionais = itensSugeridos.filter((s) => Boolean(s.serieId && seriesNaoOcupamFamilia.has(s.serieId))).length;
  const vagasResumo = {
    regularesPlanejadas: preservadosRegulares + (itensSugeridos.length - sugeridosAdicionais),
    adicionaisPlanejadas: preservadosAdicionais + sugeridosAdicionais,
    livresRestantes: Math.max(0, vagasMaximas - itensSugeridos.length)
  };
  const vagasCompromissos = compromissosFixos.length > 0 ? projetarVagasCompromissos({
    compromissos: compromissosFixos,
    itensNaGrade: itensParaCompromisso,
    inicio: semana.inicio,
    fim: semana.fim
  }) : [];
  const alertasConcentracao = (temasGrafo.length > 0 || obrasBiblioteca.length > 0) && !flexibilizaAssuntoPorFoco ? analisarConcentracaoTematica({
    conteudos: [
      ...itensPreservados.filter((p) => p.contentId && ativoPorId.has(p.contentId)).map((p) => {
        const c = ativoPorId.get(p.contentId);
        return {
          id: c.id,
          titulo: c.title,
          data: p.data,
          seriesId: c.seriesId,
          temas: c.temas ?? void 0,
          temaIds: c.temaIds ?? void 0,
          obras: c.obras ?? void 0,
          livroIds: c.livroIds ?? void 0,
          bibliotecaItemId: c.bibliotecaItemId
        };
      }),
      ...itensSugeridos.filter((s) => s.contentId && ativoPorId.has(s.contentId)).map((s) => {
        const c = ativoPorId.get(s.contentId);
        return {
          id: c.id,
          titulo: c.title,
          data: s.data,
          seriesId: c.seriesId,
          temas: c.temas ?? void 0,
          temaIds: c.temaIds ?? void 0,
          obras: c.obras ?? void 0,
          livroIds: c.livroIds ?? void 0,
          bibliotecaItemId: c.bibliotecaItemId
        };
      })
    ],
    temas: temasGrafo,
    relacoes: relacoesTemas,
    obras: obrasBiblioteca,
    excecoes: excecoesConcentracao
  }) : [];
  return {
    modo,
    semana,
    itensPreservados,
    itensSugeridos,
    lacunas,
    vagasCompromissos,
    alertasAlternancia,
    alertasConcentracao,
    oportunidadesContinuidade: statusContinuidadeTematica.filter(
      (s) => s.situacao === "priorizar" || s.situacao === "oportunidade-retomada"
    ),
    conflitos,
    resumoCapacidade,
    ...avaliacaoCicloFinal ? { avaliacaoCiclo: avaliacaoCicloFinal } : {},
    vagasResumo,
    gargaloPrincipal,
    parametrosEfetivos
  };
}

// ../src/features/planejamento/lib/sugerirGradeMultiSemana.ts
function addDaysIso2(iso2, days) {
  return format(addDays(parseISO(iso2), days), "yyyy-MM-dd");
}
function sugerirGradeMultiSemana(input) {
  const totalSemanas = Math.max(1, Math.min(8, Math.trunc(input.semanas || 1)));
  const series = input.series ?? [];
  const compromissosFixos = input.compromissosFixos ?? [];
  const focos = input.focos ?? [];
  const conteudosJaAlocados = /* @__PURE__ */ new Set();
  const postItsAcumulados = [...input.postIts ?? []];
  const itensCicloAcumulados = [];
  const itensExtrasFuncao = [];
  const contentPorId = new Map(input.contents.map((c) => [c.id, c]));
  const semanasSimuladas = [];
  const regrasCiclo = input.regrasCiclo ?? [];
  for (let i = 0; i < totalSemanas; i += 1) {
    const inicio = addDaysIso2(input.semanaInicio, i * 7);
    const fim = addDaysIso2(inicio, 6);
    const semana = { inicio, fim };
    const vigenciaSemana = resolverVigenciaNaData(input.vigencias, inicio);
    const limiteEfetivoSemana = input.limiteSemanalOverride !== void 0 ? input.limiteSemanalOverride : vigenciaSemana?.limiteSemanal ?? input.settings?.limiteSemanal ?? null;
    const settingsSemana = vigenciaSemana ? {
      ...input.settings ?? {},
      limiteSemanal: limiteEfetivoSemana,
      proporcaoFuncoes: vigenciaSemana.proporcaoFuncoes ?? input.settings?.proporcaoFuncoes ?? null,
      gravacaoMetaSemanal: vigenciaSemana.gravacaoMetaSemanal ?? input.settings?.gravacaoMetaSemanal ?? null,
      gravacaoMaximoSemanal: vigenciaSemana.gravacaoMaximoSemanal ?? input.settings?.gravacaoMaximoSemanal ?? null
    } : {
      ...input.settings ?? {},
      ...input.limiteSemanalOverride !== void 0 ? { limiteSemanal: input.limiteSemanalOverride } : {}
    };
    const dispSemana = input.disponibilidadePorSemana?.[i] ?? input.disponibilidade ?? "normal";
    const fatorCiclo = dispSemana === "recuperacao" ? 0.85 : 1;
    const focosVigentes = focosVigentesNaJanela(focos, semana);
    const conflitosFocos = detectarConflitosFocos({
      focos,
      janela: semana,
      series: series.map((s) => ({
        id: s.id,
        name: s.name,
        parentId: s.parentId ?? null,
        tipoAgrupamento: s.tipoAgrupamento ?? null,
        frequenciaVezes: s.frequenciaVezes ?? null,
        frequenciaUnidade: s.frequenciaUnidade ?? null
      })),
      capacidadeSemanal: settingsSemana.limiteSemanal ?? null,
      pausas: input.pausas
    });
    const conteudosDisponiveis = input.contents.filter((c) => !conteudosJaAlocados.has(c.id));
    const resultado = sugerirGradeSemana({
      modo: input.modo,
      semana,
      contents: conteudosDisponiveis,
      series,
      postIts: postItsAcumulados,
      compromissosComerciais: input.compromissosComerciais,
      compromissosAgenda: input.compromissosAgenda,
      compromissosFixos,
      focos: focosVigentes,
      regrasCiclo,
      itensCicloAcumulados,
      itensExtrasFuncao,
      fatorDisponibilidadeCiclo: fatorCiclo,
      politicaRecuperacao: input.politicaRecuperacao,
      regrasDiasSemana: input.regrasDiasSemana,
      temasGrafo: input.temasGrafo,
      relacoesTemas: input.relacoesTemas,
      obrasBiblioteca: input.obrasBiblioteca,
      excecoesConcentracao: input.excecoesConcentracao,
      regrasContinuidadeTematica: input.regrasContinuidadeTematica,
      ultimaAparicaoPorAlvo: input.ultimaAparicaoPorAlvo,
      settings: settingsSemana,
      pausas: input.pausas,
      disponibilidade: dispSemana,
      hoje: fim
    });
    for (const item of resultado.itensSugeridos) {
      if (item.contentId) conteudosJaAlocados.add(item.contentId);
      const orig = item.contentId ? contentPorId.get(item.contentId) : null;
      postItsAcumulados.push({
        id: `sim:${i}:${item.data}:${item.contentId ?? item.titulo}`,
        date: item.data,
        texto: item.titulo,
        contentId: item.contentId,
        serieId: item.serieId,
        pilarId: item.pilarId,
        objetivo: item.funcao,
        origem: "sugestao"
      });
      itensExtrasFuncao.push({
        data: item.data,
        funcao: item.funcao,
        publicado: false
      });
      itensCicloAcumulados.push({
        id: item.contentId ?? `sim:${i}:${item.data}:${item.titulo}`,
        contentId: item.contentId,
        data: item.data,
        serieId: item.serieId,
        pilarId: item.pilarId,
        formatoVisual: item.formatoVisual,
        oticaIds: item.oticaIds ?? [],
        temaIds: orig?.temaIds ?? [],
        platformIds: (orig?.plataformas ?? []).map((pl) => pl.platformId),
        destinos: (orig?.plataformas ?? []).map((pl) => ({
          platformId: pl.platformId,
          formato: pl.formatoPublicacao ?? item.formatoVisual ?? null,
          publicationKind: pl.publicationKind ?? null,
          origem: pl.origemPublicacao ?? null
        })),
        estado: "sugerido"
      });
    }
    const vagasCompromissos = resultado.vagasCompromissos ?? projetarVagasCompromissos({
      compromissos: compromissosFixos,
      itensNaGrade: [
        ...resultado.itensPreservados.map((p) => montarItemParaCompromisso({
          id: p.id,
          contentId: p.contentId,
          data: p.data,
          serieId: p.serieId,
          pilarId: p.pilarId,
          formatoVisual: p.formatoVisual,
          series,
          plataformas: p.contentId ? contentPorId.get(p.contentId)?.plataformas ?? [] : []
        })),
        ...resultado.itensSugeridos.map((s) => montarItemParaCompromisso({
          id: s.contentId ?? `${s.data}:${s.titulo}`,
          contentId: s.contentId,
          data: s.data,
          serieId: s.serieId,
          pilarId: s.pilarId,
          formatoVisual: s.formatoVisual,
          series,
          plataformas: s.contentId ? contentPorId.get(s.contentId)?.plataformas ?? [] : []
        }))
      ],
      inicio,
      fim
    });
    semanasSimuladas.push({
      indice: i + 1,
      semana,
      vigenciaAplicada: vigenciaSemana?.vigenteDesde ?? null,
      disponibilidadeAplicada: dispSemana,
      resultado,
      vagasCompromissos,
      focosVigentes,
      conflitosFocos
    });
  }
  const horizonte = {
    inicio: input.semanaInicio,
    fim: addDaysIso2(input.semanaInicio, totalSemanas * 7 - 1)
  };
  return {
    semanaInicio: input.semanaInicio,
    semanas: totalSemanas,
    horizonte,
    semanasSimuladas,
    resumo: {
      totalSugeridos: semanasSimuladas.reduce((acc, s) => acc + s.resultado.itensSugeridos.length, 0),
      totalLacunas: semanasSimuladas.reduce((acc, s) => acc + s.resultado.lacunas.length, 0),
      totalPreservados: semanasSimuladas.reduce((acc, s) => acc + s.resultado.itensPreservados.length, 0),
      totalVagasCompromissos: semanasSimuladas.reduce((acc, s) => acc + s.vagasCompromissos.length, 0),
      totalConflitos: semanasSimuladas.reduce(
        (acc, s) => acc + s.resultado.conflitos.length + s.conflitosFocos.length,
        0
      ),
      conteudosUnicosSugeridos: conteudosJaAlocados.size
    }
  };
}
function simularCenarios(input) {
  const cfg = input.cenariosConfig ?? CENARIOS_CAPACIDADE_PADRAO;
  return input.cenarios.map((cenario) => {
    const baseGlobal = input.metas?.desejada ?? input.base.settings?.limiteSemanal ?? null;
    let limiteSemanal = cenario.limiteSemanal ?? baseGlobal;
    let disponibilidade = cenario.disponibilidade ?? input.base.disponibilidade ?? "normal";
    let politicaRecuperacao = cenario.politicaRecuperacao ?? input.base.politicaRecuperacao ?? null;
    let cenarioCfgRef = cfg.desejado;
    const focos = cenario.focos ?? input.base.focos ?? [];
    if (cenario.tipo === "recuperacao") {
      cenarioCfgRef = cfg.recuperacao;
      disponibilidade = "recuperacao";
      limiteSemanal = cenario.limiteSemanal ?? (baseGlobal != null ? Math.max(3, Math.round(baseGlobal * (cfg.recuperacao.fatorEnergia || 0.45))) : cfg.recuperacao.reelsRegularesMeta);
      politicaRecuperacao = cenario.politicaRecuperacao ?? input.base.politicaRecuperacao ?? cfg.recuperacao.politicaRecuperacao ?? POLITICA_RECUPERACAO_PADRAO;
    } else if (cenario.tipo === "minima") {
      cenarioCfgRef = cfg.minimo;
      disponibilidade = cenario.disponibilidade ?? "normal";
      limiteSemanal = cenario.limiteSemanal ?? input.metas?.minima ?? cfg.minimo.reelsRegularesMeta;
      politicaRecuperacao = null;
    } else if (cenario.tipo === "desejada") {
      cenarioCfgRef = cfg.desejado;
      disponibilidade = cenario.disponibilidade ?? "normal";
      limiteSemanal = cenario.limiteSemanal ?? input.metas?.desejada ?? cfg.desejado.reelsRegularesMeta;
      politicaRecuperacao = null;
    } else if (cenario.tipo === "ampliada") {
      cenarioCfgRef = cfg.ampliado;
      disponibilidade = cenario.disponibilidade ?? "ampliada";
      limiteSemanal = cenario.limiteSemanal ?? input.metas?.ampliada ?? cfg.ampliado.reelsRegularesMeta;
      politicaRecuperacao = null;
    } else if (cenario.tipo === "disponibilidade-reduzida") {
      cenarioCfgRef = cfg.minimo;
      disponibilidade = "reduzida";
      politicaRecuperacao = null;
    }
    const resultado = sugerirGradeMultiSemana({
      ...input.base,
      disponibilidade,
      politicaRecuperacao,
      limiteSemanalOverride: limiteSemanal,
      focos,
      settings: {
        ...input.base.settings ?? {},
        limiteSemanal
      }
    });
    return {
      id: cenario.id,
      nome: cenario.nome,
      tipo: cenario.tipo,
      parametrosEfetivos: {
        limiteSemanal,
        disponibilidade,
        politicaRecuperacao,
        metasPlataformaCenario: {
          reelsRegularesMin: cenarioCfgRef.reelsRegularesMin,
          reelsRegularesMeta: cenarioCfgRef.reelsRegularesMeta,
          reelsRegularesMax: cenarioCfgRef.reelsRegularesMax,
          tiktokExclusivosMin: cenarioCfgRef.tiktokExclusivosMin,
          tiktokExclusivosMeta: cenarioCfgRef.tiktokExclusivosMeta,
          tiktokExclusivosMax: cenarioCfgRef.tiktokExclusivosMax
        }
      },
      resultado
    };
  });
}

// src/tools/operacoes.ts
var dateSchema7 = z9.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
var CAMPO_PARA_COLUNA = {
  pilarId: "pilar_id",
  pilarOrigem: "pilar_origem",
  seriesId: "series_id",
  formatoVisual: "formato_visual",
  energiaNecessaria: "energia_necessaria",
  funcao: "funcao",
  funcaoOrigem: "funcao_origem",
  contaNaGrade: "conta_na_grade",
  contaNaGradeOrigem: "conta_na_grade_origem",
  temporadaId: "temporada_id",
  dependeDaOrigem: "depende_da_origem",
  versaoVigente: "versao_vigente",
  fluxoProducao: "fluxo_producao",
  oticasOrigem: "oticas_origem",
  status: "status"
};
var COLUNAS_LOTE = [
  "id",
  "title",
  "status",
  "pilar_id",
  "pilar_origem",
  "series_id",
  "formato_visual",
  "energia_necessaria",
  "funcao",
  "funcao_origem",
  "conta_na_grade",
  "conta_na_grade_origem",
  "temporada_id",
  "depende_da_origem",
  "versao_vigente",
  "classificacao_congelada_em",
  "deleted_at",
  "updated_at"
].join(", ");
function addDaysIso3(date, days) {
  const value = /* @__PURE__ */ new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
function rowParaConteudoLote(row) {
  return {
    id: String(row.id),
    title: typeof row.title === "string" ? row.title : "",
    status: normalizeStatus(row.status),
    pilarId: typeof row.pilar_id === "string" ? row.pilar_id : null,
    pilarOrigem: typeof row.pilar_origem === "string" ? row.pilar_origem : null,
    seriesId: typeof row.series_id === "string" ? row.series_id : null,
    formatoVisual: typeof row.formato_visual === "string" ? row.formato_visual : null,
    energiaNecessaria: typeof row.energia_necessaria === "string" ? row.energia_necessaria : null,
    funcao: typeof row.funcao === "string" ? row.funcao : null,
    funcaoOrigem: typeof row.funcao_origem === "string" ? row.funcao_origem : null,
    contaNaGrade: row.conta_na_grade !== false,
    contaNaGradeOrigem: typeof row.conta_na_grade_origem === "string" ? row.conta_na_grade_origem : null,
    temporadaId: typeof row.temporada_id === "string" ? row.temporada_id : null,
    dependeDaOrigem: row.depende_da_origem === true,
    versaoVigente: row.versao_vigente !== false,
    classificacaoCongeladaEm: typeof row.classificacao_congelada_em === "string" ? row.classificacao_congelada_em : null,
    deletedAt: typeof row.deleted_at === "string" ? row.deleted_at : null,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null
  };
}
function patchCamelParaDb(patch) {
  const out = {};
  for (const [chave, valor] of Object.entries(patch)) {
    const coluna = CAMPO_PARA_COLUNA[chave];
    if (coluna) out[coluna] = valor;
  }
  return out;
}
async function gravarOperacaoLog(session, input) {
  const id = newId();
  const res = await session.client.from("editorial_operacoes_log").insert({
    id,
    user_id: session.userId,
    tipo: input.tipo,
    origem: "mcp",
    resumo: input.resumo,
    snapshot_antes: input.snapshotAntes,
    afetados_count: input.afetadosCount
  });
  if (res.error) {
    if (/editorial_operacoes_log|does not exist|schema cache|could not find/i.test(res.error.message ?? "")) {
      return null;
    }
    throw new Error(`editorial_operacoes_log: ${res.error.message}`);
  }
  return id;
}
function registerOperacoes(server) {
  server.registerTool(
    "atualizar_conteudos_em_lote",
    {
      title: "Atualizar conte\xFAdos em lote",
      description: 'Atualiza metadados de v\xE1rios conte\xFAdos de forma segura com simula\xE7\xE3o pr\xE9via (simular=true por padr\xE3o) e assinatura de vers\xE3o. Nunca altera texto/HTML de roteiros. Ao aplicar (simular=false), exige a assinatura retornada na simula\xE7\xE3o para bloquear aplica\xE7\xE3o defasada, grava apenas os campos alterados e registra a opera\xE7\xE3o em editorial_operacoes_log (origem="mcp").',
      inputSchema: {
        ids: z9.array(z9.string().min(1)).min(1).max(100),
        patch: z9.object({
          pilar: z9.string().nullable().optional().describe("Nome ou id do pilar (null limpa)"),
          serie: z9.string().nullable().optional().describe("Nome ou id da s\xE9rie (null limpa)"),
          formato: z9.string().nullable().optional(),
          energia: z9.enum(["baixa", "m\xE9dia", "alta"]).nullable().optional(),
          funcao: z9.enum([...FUNCOES, "da_serie", "nenhuma"]).nullable().optional(),
          conta_na_grade: z9.boolean().optional(),
          temporada_id: z9.string().nullable().optional(),
          depende_da_origem: z9.boolean().optional(),
          versao_vigente: z9.boolean().optional(),
          fluxo_producao: z9.enum(["completo", "simplificado"]).nullable().optional(),
          oticas_origem: z9.enum(["herdada", "escolhida", "nenhuma"]).optional(),
          status: z9.enum(CONTENT_STATUSES).optional()
        }),
        simular: z9.boolean().default(true).describe("true = apenas simula e devolve assinatura; false = aplica"),
        assinatura: z9.string().optional().describe("Assinatura retornada por simular=true (obrigat\xF3ria quando simular=false)")
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const patchCamel = {};
      if (args.patch.pilar !== void 0) {
        const pilarId = args.patch.pilar === null || args.patch.pilar === "" ? null : resolvePilar(lookups, args.patch.pilar) ?? null;
        patchCamel.pilarId = pilarId;
        patchCamel.pilarOrigem = pilarId ? "escolhida" : "nenhuma";
      }
      if (args.patch.serie !== void 0) {
        patchCamel.seriesId = args.patch.serie === null || args.patch.serie === "" ? null : resolveSerie(lookups, args.patch.serie) ?? null;
      }
      if (args.patch.formato !== void 0) patchCamel.formatoVisual = args.patch.formato || null;
      if (args.patch.energia !== void 0) patchCamel.energiaNecessaria = args.patch.energia;
      if (args.patch.funcao !== void 0) {
        if (args.patch.funcao === null) {
          patchCamel.funcao = null;
          patchCamel.funcaoOrigem = null;
        } else if (args.patch.funcao === "da_serie") {
          patchCamel.funcao = null;
          patchCamel.funcaoOrigem = "herdada";
        } else if (args.patch.funcao === "nenhuma") {
          patchCamel.funcao = null;
          patchCamel.funcaoOrigem = "nenhuma";
        } else {
          patchCamel.funcao = args.patch.funcao;
          patchCamel.funcaoOrigem = "escolhida";
        }
      }
      if (args.patch.conta_na_grade !== void 0) {
        patchCamel.contaNaGrade = args.patch.conta_na_grade;
        patchCamel.contaNaGradeOrigem = "manual";
      }
      if (args.patch.temporada_id !== void 0) patchCamel.temporadaId = args.patch.temporada_id || null;
      if (args.patch.depende_da_origem !== void 0) patchCamel.dependeDaOrigem = args.patch.depende_da_origem;
      if (args.patch.versao_vigente !== void 0) patchCamel.versaoVigente = args.patch.versao_vigente;
      if (args.patch.status !== void 0) patchCamel.status = args.patch.status;
      if (Object.keys(patchCamel).length === 0) throw new Error("Nenhum campo de metadados informado em patch.");
      const loaded = await readCompat("lote de conte\xFAdos", COLUNAS_LOTE, (cols) => session.client.from("contents").select(cols).eq("user_id", session.userId).in("id", args.ids));
      const contents = (loaded.data ?? []).map(rowParaConteudoLote);
      const seriesLote = lookups.series.map((s) => ({
        id: String(s.id),
        name: typeof s.name === "string" ? s.name : "",
        deletedAt: typeof s.deleted_at === "string" ? s.deleted_at : null
      }));
      const simulacao = simularAtualizacaoEmLote({
        contents,
        ids: args.ids,
        patch: patchCamel,
        series: seriesLote
      });
      if (args.simular) {
        return json({
          simulado: true,
          afetados_count: simulacao.afetadosCount,
          alteracoes: simulacao.alteracoes,
          conflitos: simulacao.conflitos,
          assinatura: simulacao.assinatura
        });
      }
      if (!args.assinatura) {
        throw new Error(
          `Para aplicar (simular=false), informe a assinatura obtida em simular=true. Assinatura atual: ${simulacao.assinatura}`
        );
      }
      const assinaturaAtual = assinaturaRegistros(contents.filter((c) => c.deletedAt == null));
      if (args.assinatura !== simulacao.assinatura || args.assinatura !== assinaturaAtual) {
        throw new Error(
          `Os conte\xFAdos foram alterados desde a simula\xE7\xE3o (assinatura defasada). Esperada: ${args.assinatura}; atual: ${simulacao.assinatura}. Execute simular=true novamente.`
        );
      }
      const now = nowIso();
      const omitidas = /* @__PURE__ */ new Set();
      for (const alt of simulacao.alteracoes) {
        const dbPatch = patchCamelParaDb(alt.depois);
        if (Object.keys(dbPatch).length === 0) continue;
        const dropped = await writeCompat("aplicar lote", { ...dbPatch, updated_at: now }, (row) => session.client.from("contents").update(row).eq("id", alt.id).eq("user_id", session.userId));
        for (const col of dropped) omitidas.add(col);
      }
      const operacaoId = await gravarOperacaoLog(session, {
        tipo: "atualizar_conteudos_em_lote",
        resumo: `Atualizou em lote ${simulacao.afetadosCount} conte\xFAdo(s): ${Object.keys(patchCamel).join(", ")}`,
        snapshotAntes: simulacao.alteracoes,
        afetadosCount: simulacao.afetadosCount
      });
      return json({
        aplicado: true,
        operacao_id: operacaoId,
        afetados_count: simulacao.afetadosCount,
        conflitos: simulacao.conflitos,
        ...omitidas.size > 0 ? { colunas_omitidas: [...omitidas] } : {}
      });
    })
  );
  server.registerTool(
    "mesclar_series",
    {
      title: "Mesclar s\xE9ries",
      description: "Reaponta conte\xFAdos, temporadas, s\xE9ries filhas e post-its de uma s\xE9rie de origem para uma s\xE9rie de destino e opcionalmente arquiva a origem. simular=true (padr\xE3o) retorna a pr\xE9via de quantos itens ser\xE3o afetados sem alterar o banco; simular=false chama a RPC transacional mesclar_series e registra no log.",
      inputSchema: {
        origem: z9.string().min(1).describe("Nome ou id da s\xE9rie de origem"),
        destino: z9.string().min(1).describe("Nome ou id da s\xE9rie de destino"),
        arquivar_origem: z9.boolean().default(true).describe("Arquiva a s\xE9rie de origem ap\xF3s mesclar"),
        simular: z9.boolean().default(true).describe("true = apenas pr\xE9via; false = executa RPC mesclar_series")
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const origemId = resolveSerie(lookups, args.origem);
      const destinoId = resolveSerie(lookups, args.destino);
      if (!origemId) throw new Error(`S\xE9rie de origem n\xE3o encontrada: ${args.origem}`);
      if (!destinoId) throw new Error(`S\xE9rie de destino n\xE3o encontrada: ${args.destino}`);
      if (origemId === destinoId) throw new Error("Origem e destino devem ser s\xE9ries distintas.");
      const origemNome = lookups.serieName(origemId);
      const destinoNome = lookups.serieName(destinoId);
      const [contentsRes, temporadasRes, filhasRes, postitsRes] = await Promise.all([
        session.client.from("contents").select("id", { count: "exact", head: true }).eq("user_id", session.userId).eq("series_id", origemId),
        session.client.from("temporadas").select("id", { count: "exact", head: true }).eq("user_id", session.userId).eq("serie_id", origemId),
        session.client.from("series").select("id", { count: "exact", head: true }).eq("user_id", session.userId).eq("parent_id", origemId).neq("id", destinoId),
        session.client.from("planejamento_postits").select("id", { count: "exact", head: true }).eq("user_id", session.userId).eq("serie_id", origemId)
      ]);
      const contagem = {
        contents: contentsRes.count ?? 0,
        temporadas: temporadasRes.error ? 0 : temporadasRes.count ?? 0,
        series_filhas: filhasRes.count ?? 0,
        postits: postitsRes.error ? 0 : postitsRes.count ?? 0
      };
      if (args.simular) {
        return json({
          simulado: true,
          origem: { id: origemId, nome: origemNome },
          destino: { id: destinoId, nome: destinoNome },
          arquivar_origem: args.arquivar_origem,
          afetados_previstos: contagem,
          aviso: "Nenhuma altera\xE7\xE3o feita. Chame novamente com simular=false para executar."
        });
      }
      const rpcRes = await session.client.rpc("mesclar_series", {
        p_origem_id: origemId,
        p_destino_id: destinoId,
        p_arquivar_origem: args.arquivar_origem
      });
      if (rpcRes.error) {
        throw new Error(`mesclar_series: ${rpcRes.error.message}`);
      }
      invalidateLookups();
      const totalAfetados = contagem.contents + contagem.temporadas + contagem.series_filhas + contagem.postits;
      const operacaoId = await gravarOperacaoLog(session, {
        tipo: "mesclar_series",
        resumo: `Mesclou s\xE9rie "${origemNome}" em "${destinoNome}"`,
        snapshotAntes: {
          origem: { id: origemId, nome: origemNome },
          destino: { id: destinoId, nome: destinoNome },
          arquivar_origem: args.arquivar_origem,
          contagem
        },
        afetadosCount: totalAfetados
      });
      return json({
        mesclado: true,
        origem: { id: origemId, nome: origemNome },
        destino: { id: destinoId, nome: destinoNome },
        resultado: rpcRes.data ?? contagem,
        operacao_id: operacaoId
      });
    })
  );
  server.registerTool(
    "propor_planejamento",
    {
      title: "Propor planejamento semanal ou multi-semana",
      description: 'Usa o planejador determin\xEDstico do app (sugerirGradeSemana / sugerirGradeMultiSemana) para propor a grade de 1 a 8 semanas ou comparar cen\xE1rios (recuperacao, minima, desejada, ampliada, disponibilidade-reduzida) sem alterar configura\xE7\xF5es permanentes. Distin\xE7\xE3o expl\xEDcita: `disponibilidade` ajusta a capacidade operacional de produ\xE7\xE3o/grava\xE7\xE3o mantendo a meta semanal vigente; `cenarios` ajusta as metas editoriais (globais e por plataforma) em conjunto com a capacidade operacional. Com aplicar=false (padr\xE3o), retorna a pr\xE9via explicada sem modificar nenhum dado. Com aplicar=true (apenas para 1 semana), grava apenas post-its preliminares (origem="sugestao").',
      inputSchema: {
        semana_inicio: dateSchema7.describe("Segunda-feira (ou primeiro dia) da semana inicial (AAAA-MM-DD)"),
        semanas: z9.number().int().min(1).max(8).default(1).describe("Horizonte em semanas (1 a 8). >1 executa simula\xE7\xE3o multi-semana sem persistir"),
        cenarios: z9.array(z9.enum(["recuperacao", "minima", "desejada", "ampliada", "disponibilidade-reduzida"])).optional().describe("Se informado, compara cen\xE1rios lado a lado sem alterar dados"),
        modo: z9.enum(["organizar-estoque", "planejar-semana", "reorganizar", "reorganizar-sugestoes", "reorganizar-tudo"]).default("planejar-semana"),
        disponibilidade: z9.enum(["recuperacao", "normal", "reduzida", "ampliada", "pausa-gravacao"]).default("normal"),
        politica_recuperacao: z9.object({
          preservarObrigatorios: z9.boolean().default(true),
          preservarSomenteConfirmados: z9.boolean().default(false),
          apenasEstoquePronto: z9.boolean().default(true),
          suspenderCobrancas: z9.boolean().default(true)
        }).optional(),
        aplicar: z9.boolean().default(false).describe("false = s\xF3 pr\xE9via explicada; true = grava post-its preliminares (requer semanas=1 e sem cenarios)")
      }
    },
    tool(async (args, session) => {
      const semana = {
        inicio: args.semana_inicio,
        fim: addDaysIso3(args.semana_inicio, 6)
      };
      const hoje = todaySaoPaulo();
      const ctx = await carregarContextoEditorial(session, semana.inicio);
      const compromissosAgenda = ctx.agenda.map((a) => ({
        id: String(a.id),
        date: String(a.date).slice(0, 10),
        titulo: typeof a.title === "string" ? a.title : null
      }));
      const vigenciasMapeadas = (ctx.vigencias ?? []).map((v) => ({
        vigenteDesde: String(v.vigente_desde).slice(0, 10),
        limiteSemanal: typeof v.limite_semanal === "number" ? v.limite_semanal : null,
        minimoSemanal: typeof v.minimo_semanal === "number" ? v.minimo_semanal : null,
        maximoSemanal: typeof v.maximo_semanal === "number" ? v.maximo_semanal : null,
        gravacaoMinimoSemanal: typeof v.gravacao_minimo_semanal === "number" ? v.gravacao_minimo_semanal : null,
        gravacaoMetaSemanal: typeof v.gravacao_meta_semanal === "number" ? v.gravacao_meta_semanal : null,
        gravacaoMaximoSemanal: typeof v.gravacao_maximo_semanal === "number" ? v.gravacao_maximo_semanal : null,
        proporcaoFuncoes: v.proporcao_funcoes && typeof v.proporcao_funcoes === "object" ? v.proporcao_funcoes : null
      }));
      const regrasCicloMapeadas = (ctx.distribuicaoCiclo ?? []).map((r) => ({
        id: String(r.id),
        nome: String(r.nome ?? ""),
        ativo: r.ativo !== false,
        modoCiclo: r.modo_ciclo === "movel" ? "movel" : "encadeado",
        periodoDias: typeof r.periodo_dias === "number" ? r.periodo_dias : 28,
        dataAncora: typeof r.data_ancora === "string" ? r.data_ancora.slice(0, 10) : "2026-12-28",
        vigenteDesde: typeof r.vigente_desde === "string" ? r.vigente_desde.slice(0, 10) : null,
        vigenteAte: typeof r.vigente_ate === "string" ? r.vigente_ate.slice(0, 10) : null,
        platformId: typeof r.platform_id === "string" ? r.platform_id : null,
        formato: typeof r.formato === "string" ? r.formato : null,
        origemPublicacao: r.origem_publicacao === "exclusivo" || r.origem_publicacao === "republicacao" ? r.origem_publicacao : "todos",
        alvoTipo: r.alvo_tipo,
        alvoId: typeof r.alvo_id === "string" ? r.alvo_id : null,
        excluirSeriesIds: Array.isArray(r.excluir_series_ids) ? r.excluir_series_ids : [],
        incluirSeriesIds: Array.isArray(r.incluir_series_ids) ? r.incluir_series_ids : [],
        minimo: typeof r.minimo === "number" ? r.minimo : null,
        desejado: typeof r.desejado === "number" ? r.desejado : null,
        maximo: typeof r.maximo === "number" ? r.maximo : null,
        tipoVaga: r.tipo_vaga === "adicional" || r.tipo_vaga === "transversal" ? r.tipo_vaga : "regular",
        rotacaoFilhos: r.rotacao_filhos !== false
      }));
      const cenariosConfig = lerCenariosCapacidade(ctx.settings.cenariosCapacidade);
      const politicaRecEfetiva = args.disponibilidade === "recuperacao" ? args.politica_recuperacao ?? cenariosConfig.recuperacao.politicaRecuperacao ?? POLITICA_RECUPERACAO_PADRAO : args.politica_recuperacao ?? null;
      const baseMulti = {
        semanaInicio: args.semana_inicio,
        semanas: args.semanas,
        modo: args.modo,
        contents: ctx.contents,
        series: ctx.series,
        postIts: ctx.postIts,
        compromissosAgenda,
        compromissosFixos: ctx.compromissosFixos,
        focos: ctx.focos,
        regrasCiclo: regrasCicloMapeadas,
        vigencias: vigenciasMapeadas,
        politicaRecuperacao: politicaRecEfetiva,
        regrasDiasSemana: ctx.settings.regrasDiasSemana,
        temasGrafo: ctx.temasGrafo,
        relacoesTemas: ctx.relacoesTemas,
        obrasBiblioteca: ctx.obrasBiblioteca,
        regrasContinuidadeTematica: ctx.regrasContinuidadeTematica,
        settings: ctx.settings,
        pausas: ctx.pausas,
        disponibilidade: args.disponibilidade,
        hoje
      };
      if (args.cenarios && args.cenarios.length > 0) {
        const comparacao = simularCenarios({
          base: baseMulti,
          cenarios: args.cenarios.map((tipo) => ({
            id: tipo,
            nome: tipo,
            tipo
          })),
          metas: {
            minima: ctx.settings.minimoSemanal,
            desejada: ctx.settings.limiteSemanal,
            ampliada: ctx.settings.maximoSemanal
          },
          cenariosConfig
        });
        return json({
          aplicado: false,
          simulacao_cenarios: true,
          semanas: args.semanas,
          cenarios: comparacao
        });
      }
      if (args.semanas > 1) {
        const multi = sugerirGradeMultiSemana(baseMulti);
        return json({
          aplicado: false,
          simulacao_multi_semana: true,
          ...multi
        });
      }
      const proposta = sugerirGradeSemana({
        modo: args.modo,
        semana,
        contents: ctx.contents,
        series: ctx.series,
        postIts: ctx.postIts,
        compromissosAgenda,
        compromissosFixos: ctx.compromissosFixos,
        focos: ctx.focos,
        regrasCiclo: regrasCicloMapeadas,
        politicaRecuperacao: politicaRecEfetiva,
        regrasDiasSemana: ctx.settings.regrasDiasSemana,
        temasGrafo: ctx.temasGrafo,
        relacoesTemas: ctx.relacoesTemas,
        obrasBiblioteca: ctx.obrasBiblioteca,
        regrasContinuidadeTematica: ctx.regrasContinuidadeTematica,
        settings: ctx.settings,
        pausas: ctx.pausas,
        disponibilidade: args.disponibilidade,
        hoje: semana.fim
      });
      if (!args.aplicar) {
        return json({
          aplicado: false,
          semana,
          vigencia_aplicada: ctx.vigenciaAtiva?.vigente_desde ?? null,
          modo: args.modo,
          disponibilidade: args.disponibilidade,
          parametrosEfetivos: proposta.parametrosEfetivos ?? null,
          itensPreservados: proposta.itensPreservados,
          itensSugeridos: proposta.itensSugeridos,
          lacunas: proposta.lacunas,
          vagasCompromissos: proposta.vagasCompromissos ?? [],
          vagasResumo: proposta.vagasResumo ?? null,
          gargaloPrincipal: proposta.gargaloPrincipal ?? "nenhum",
          avaliacaoCiclo: proposta.avaliacaoCiclo ?? null,
          alertasAlternancia: proposta.alertasAlternancia,
          alertasConcentracao: proposta.alertasConcentracao ?? [],
          oportunidadesContinuidade: proposta.oportunidadesContinuidade ?? [],
          conflitos: proposta.conflitos,
          resumoCapacidade: proposta.resumoCapacidade
        });
      }
      const now = nowIso();
      const postItsSemana = ctx.postIts.filter((p) => p.date && p.date >= semana.inicio && p.date <= semana.fim);
      const criados = [];
      const atualizados = [];
      for (const item of proposta.itensSugeridos) {
        const existente = item.contentId ? postItsSemana.find((p) => p.contentId === item.contentId && !p.fixado) : null;
        if (existente) {
          const patch = {
            date: item.data,
            texto: item.titulo,
            serie_id: item.serieId,
            pilar_id: item.pilarId,
            objetivo: item.funcao,
            updated_at: now
          };
          check("atualizar post-it do planejamento", await session.client.from("planejamento_postits").update(patch).eq("id", existente.id).eq("user_id", session.userId));
          atualizados.push({ id: existente.id, data: item.data, titulo: item.titulo, content_id: item.contentId });
        } else {
          const id = newId();
          const row = {
            id,
            user_id: session.userId,
            date: item.data,
            texto: item.titulo,
            content_id: item.contentId,
            serie_id: item.serieId,
            pilar_id: item.pilarId,
            objetivo: item.funcao,
            fixado: false,
            origem: "sugestao",
            updated_at: now
          };
          await writeCompat("criar post-it do planejamento", row, (payload) => session.client.from("planejamento_postits").insert(payload));
          criados.push({ id, data: item.data, titulo: item.titulo, content_id: item.contentId });
        }
      }
      for (const lacuna of proposta.lacunas) {
        const id = newId();
        const textoLacuna = lacuna.serieNome ? `Sugest\xE3o: ${lacuna.serieNome}` : "Sugest\xE3o de pauta";
        const row = {
          id,
          user_id: session.userId,
          date: lacuna.data,
          texto: textoLacuna,
          content_id: null,
          serie_id: lacuna.serieId,
          pilar_id: lacuna.pilarId,
          objetivo: lacuna.funcao,
          fixado: false,
          origem: "sugestao",
          updated_at: now
        };
        await writeCompat("criar post-it de lacuna", row, (payload) => session.client.from("planejamento_postits").insert(payload));
        criados.push({ id, data: lacuna.data, titulo: textoLacuna, content_id: null });
      }
      const operacaoId = await gravarOperacaoLog(session, {
        tipo: "propor_planejamento",
        resumo: `Aplicou rascunho de planejamento (${args.modo}) para ${semana.inicio} a ${semana.fim}`,
        snapshotAntes: {
          semana,
          modo: args.modo,
          postits_criados: criados.map((c) => c.id),
          postits_atualizados: atualizados.map((a) => a.id)
        },
        afetadosCount: criados.length + atualizados.length
      });
      return json({
        aplicado: true,
        operacao_id: operacaoId,
        semana,
        modo: args.modo,
        postits_criados: criados,
        postits_atualizados: atualizados,
        itensPreservados: proposta.itensPreservados,
        alertasAlternancia: proposta.alertasAlternancia,
        conflitos: proposta.conflitos,
        resumoCapacidade: proposta.resumoCapacidade
      });
    })
  );
  server.registerTool(
    "historico_operacoes",
    {
      title: "Hist\xF3rico e revers\xE3o segura de opera\xE7\xF5es",
      description: "Lista as opera\xE7\xF5es registradas em editorial_operacoes_log ou reverte uma opera\xE7\xE3o em lote usando planejarReversaoSegura (nunca sobrescreve silenciosamente campos que sofreram edi\xE7\xE3o posterior). simular=true (padr\xE3o) mostra o plano antes de aplicar.",
      inputSchema: {
        acao: z9.enum(["listar", "reverter"]),
        limite: z9.number().int().min(1).max(50).default(20).describe("Para acao=listar"),
        operacao_id: z9.string().uuid().optional().describe("Id da opera\xE7\xE3o em editorial_operacoes_log (para acao=reverter)"),
        simular: z9.boolean().default(true).describe("Para acao=reverter: true = pr\xE9via segura; false = executa revers\xE3o")
      }
    },
    tool(async (args, session) => {
      if (args.acao === "listar") {
        const res = await session.client.from("editorial_operacoes_log").select("id, tipo, origem, resumo, afetados_count, revertida_em, created_at").eq("user_id", session.userId).order("created_at", { ascending: false }).limit(args.limite);
        if (res.error) {
          if (/editorial_operacoes_log|does not exist|schema cache|could not find/i.test(res.error.message ?? "")) {
            return json({ itens: [], aviso: "Tabela editorial_operacoes_log ainda n\xE3o aplicada no banco." });
          }
          throw new Error(`editorial_operacoes_log: ${res.error.message}`);
        }
        return json({ itens: res.data ?? [] });
      }
      if (!args.operacao_id) throw new Error("Informe operacao_id para reverter.");
      const logRow = check("opera\xE7\xE3o", await session.client.from("editorial_operacoes_log").select("*").eq("user_id", session.userId).eq("id", args.operacao_id).maybeSingle());
      if (!logRow) throw new Error(`Opera\xE7\xE3o n\xE3o encontrada: ${args.operacao_id}`);
      if (logRow.revertida_em) {
        throw new Error(`Esta opera\xE7\xE3o j\xE1 foi revertida em ${logRow.revertida_em}.`);
      }
      if (logRow.tipo === "converter_estrutura_serie" && logRow.snapshot_antes && typeof logRow.snapshot_antes === "object") {
        const snap = logRow.snapshot_antes;
        if (!snap.serie?.id) throw new Error("Snapshot de convers\xE3o incompleto.");
        if (args.simular) {
          return json({
            simulado: true,
            operacao_id: logRow.id,
            tipo: logRow.tipo,
            resumo: logRow.resumo,
            serie_restaurada: snap.serie,
            filhos_restaurados: snap.filhos ?? []
          });
        }
        const now2 = nowIso();
        await writeCompat("reverter convers\xE3o s\xE9rie", {
          tipo_agrupamento: snap.serie.tipo_agrupamento,
          parent_id: snap.serie.parent_id,
          updated_at: now2
        }, (row) => session.client.from("series").update(row).eq("id", snap.serie.id).eq("user_id", session.userId));
        for (const filho of snap.filhos ?? []) {
          await writeCompat("reverter filho convers\xE3o", {
            tipo_agrupamento: filho.tipo_agrupamento,
            parent_id: filho.parent_id,
            updated_at: now2
          }, (row) => session.client.from("series").update(row).eq("id", filho.id).eq("user_id", session.userId));
        }
        check("marcar opera\xE7\xE3o revertida", await session.client.from("editorial_operacoes_log").update({ revertida_em: now2 }).eq("id", logRow.id).eq("user_id", session.userId));
        invalidateLookups();
        return json({
          revertida: true,
          operacao_id: logRow.id,
          serie_restaurada: snap.serie.id,
          filhos_restaurados: (snap.filhos ?? []).length
        });
      }
      if (logRow.tipo === "propor_planejamento" && logRow.snapshot_antes && typeof logRow.snapshot_antes === "object") {
        const snap = logRow.snapshot_antes;
        const idsCriados = snap.postits_criados ?? [];
        if (args.simular) {
          return json({
            simulado: true,
            operacao_id: logRow.id,
            tipo: logRow.tipo,
            resumo: logRow.resumo,
            postits_sugeridos_a_remover: idsCriados
          });
        }
        if (idsCriados.length > 0) {
          check("reverter postits sugeridos", await session.client.from("planejamento_postits").delete().in("id", idsCriados).eq("user_id", session.userId).eq("fixado", false).eq("origem", "sugestao"));
        }
        check("marcar opera\xE7\xE3o revertida", await session.client.from("editorial_operacoes_log").update({ revertida_em: nowIso() }).eq("id", logRow.id).eq("user_id", session.userId));
        return json({ revertida: true, operacao_id: logRow.id, postits_removidos_tentados: idsCriados.length });
      }
      if (!Array.isArray(logRow.snapshot_antes)) {
        throw new Error(`A opera\xE7\xE3o "${logRow.tipo}" n\xE3o possui snapshot revers\xEDvel por registro.`);
      }
      const snapshotAntes = logRow.snapshot_antes;
      const ids = [...new Set(snapshotAntes.map((item) => item.id).filter(Boolean))];
      const loaded = await readCompat("conte\xFAdos para revers\xE3o", COLUNAS_LOTE, (cols) => session.client.from("contents").select(cols).eq("user_id", session.userId).in("id", ids));
      const registrosAtuais = (loaded.data ?? []).map(rowParaConteudoLote);
      const plano = planejarReversaoSegura({
        logEntry: {
          id: String(logRow.id),
          operacao: String(logRow.tipo),
          executadoEm: String(logRow.created_at),
          snapshotAntes
        },
        registrosAtuais
      });
      if (args.simular) {
        return json({
          simulado: true,
          operacao_id: logRow.id,
          tipo: logRow.tipo,
          resumo: logRow.resumo,
          revertidos: plano.revertidos,
          ignorados_por_edicao_posterior: plano.ignoradosPorEdicaoPosterior,
          conflitos: plano.conflitos,
          assinatura_atual: plano.assinaturaAtual
        });
      }
      const now = nowIso();
      for (const item of plano.revertidos) {
        const dbPatch = patchCamelParaDb(item.patch);
        if (Object.keys(dbPatch).length === 0) continue;
        await writeCompat("reverter opera\xE7\xE3o", { ...dbPatch, updated_at: now }, (row) => session.client.from("contents").update(row).eq("id", item.id).eq("user_id", session.userId));
      }
      check("marcar opera\xE7\xE3o revertida", await session.client.from("editorial_operacoes_log").update({ revertida_em: now }).eq("id", logRow.id).eq("user_id", session.userId));
      return json({
        revertida: true,
        operacao_id: logRow.id,
        registros_revertidos: plano.revertidos.length,
        ignorados_por_edicao_posterior: plano.ignoradosPorEdicaoPosterior,
        conflitos: plano.conflitos
      });
    })
  );
  server.registerTool(
    "converter_estrutura_serie",
    {
      title: "Converter s\xE9rie, quadro ou fam\xEDlia",
      description: "Converte o tipo estrutural de um agrupamento (familia, serie ou quadro) preservando conte\xFAdos, temporadas, v\xEDnculos e hist\xF3rico. simular=true (padr\xE3o) mostra impacto em conte\xFAdos, temporadas e filhos incompat\xEDveis antes de aplicar. Se uma s\xE9rie tiver quadros filhos ao virar quadro, exige destino_filhos expl\xEDcito (mover_para_pai ou promover_series) \u2014 nunca altera filhos silenciosamente. Registra snapshot em editorial_operacoes_log para revers\xE3o via historico_operacoes.",
      inputSchema: {
        serie: z9.string().min(1).describe("Nome ou id da s\xE9rie/quadro/fam\xEDlia a converter"),
        novo_tipo: z9.enum(["familia", "serie", "quadro"]),
        novo_pai: z9.string().nullable().optional().describe('Nome ou id do novo pai (obrigat\xF3rio quando novo_tipo="quadro")'),
        destino_filhos: z9.enum(["bloquear", "mover_para_pai", "promover_series"]).default("bloquear").describe("O que fazer com quadros filhos quando uma s\xE9rie vira quadro"),
        simular: z9.boolean().default(true).describe("true = apenas pr\xE9via de impacto; false = executa convers\xE3o transacional")
      }
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const serieId = resolveSerie(lookups, args.serie);
      if (!serieId) throw new Error(`S\xE9rie/agrupamento n\xE3o encontrado: ${args.serie}`);
      const serieRow = lookups.series.find((s) => s.id === serieId);
      const novoPaiId = args.novo_pai ? resolveSerie(lookups, args.novo_pai) : null;
      if (args.novo_pai && !novoPaiId) throw new Error(`Agrupamento pai n\xE3o encontrado: ${args.novo_pai}`);
      if (args.novo_tipo === "familia" && novoPaiId) {
        throw new Error("Uma fam\xEDlia n\xE3o pode ficar dentro de outro agrupamento.");
      }
      if (args.novo_tipo === "quadro" && !novoPaiId) {
        throw new Error("Um quadro precisa de uma s\xE9rie pai (informe novo_pai).");
      }
      if (novoPaiId === serieId) {
        throw new Error("Um agrupamento n\xE3o pode ficar dentro de si mesmo.");
      }
      const [contentsCountRes, temporadasCountRes] = await Promise.all([
        session.client.from("contents").select("id", { count: "exact", head: true }).eq("user_id", session.userId).eq("series_id", serieId),
        session.client.from("temporadas").select("id", { count: "exact", head: true }).eq("user_id", session.userId).eq("serie_id", serieId)
      ]);
      const filhos = lookups.series.filter((s) => s.parent_id === serieId);
      if (args.simular) {
        const bloqueado = args.novo_tipo === "quadro" && filhos.length > 0 && args.destino_filhos === "bloquear";
        return json({
          simulado: true,
          serie: { id: serieId, nome: serieRow.name, tipo_atual: serieRow.tipo_agrupamento ?? "serie", parent_atual: serieRow.parent_id ?? null },
          conversao: { novo_tipo: args.novo_tipo, novo_pai: novoPaiId, destino_filhos: args.destino_filhos },
          preservados: {
            conteudos: contentsCountRes.count ?? 0,
            temporadas: temporadasCountRes.count ?? 0
          },
          filhos_afetados: filhos.map((f) => ({ id: f.id, nome: f.name, tipo: f.tipo_agrupamento ?? "quadro" })),
          bloqueado_por_filhos: bloqueado,
          aviso: bloqueado ? `Esta s\xE9rie possui ${filhos.length} filho(s). Escolha destino_filhos="mover_para_pai" ou "promover_series" antes de aplicar.` : "Nenhuma altera\xE7\xE3o feita. Chame novamente com simular=false para executar."
        });
      }
      const rpcRes = await session.client.rpc("converter_tipo_serie", {
        p_serie_id: serieId,
        p_novo_tipo: args.novo_tipo,
        p_novo_parent_id: novoPaiId,
        p_destino_filhos: args.destino_filhos,
        p_origem: "mcp"
      });
      if (rpcRes.error) {
        throw new Error(`converter_tipo_serie: ${rpcRes.error.message}`);
      }
      invalidateLookups();
      return json({
        convertido: true,
        resultado: rpcRes.data
      });
    })
  );
}

// src/tools/oticasFocos.ts
import { z as z10 } from "zod";
var dateSchema8 = z10.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
function focoDaLinha(r) {
  return {
    id: String(r.id),
    nome: String(r.nome ?? ""),
    alvoTipo: r.alvo_tipo,
    alvoId: typeof r.alvo_id === "string" ? r.alvo_id : null,
    alvoNome: typeof r.alvo_nome === "string" ? r.alvo_nome : null,
    inicio: String(r.inicio).slice(0, 10),
    fim: String(r.fim).slice(0, 10),
    status: r.status ?? "ativo",
    encerradoEm: typeof r.encerrado_em === "string" ? r.encerrado_em : null,
    platformIds: Array.isArray(r.platform_ids) ? r.platform_ids : [],
    formatos: Array.isArray(r.formatos) ? r.formatos : [],
    frequenciaMinimo: typeof r.frequencia_minimo === "number" ? r.frequencia_minimo : null,
    frequenciaDesejada: typeof r.frequencia_desejada === "number" ? r.frequencia_desejada : null,
    frequenciaMaximo: typeof r.frequencia_maximo === "number" ? r.frequencia_maximo : null,
    frequenciaUnidade: typeof r.frequencia_unidade === "string" ? r.frequencia_unidade : null,
    ocupaVagaSeriePai: r.ocupa_vaga_serie_pai !== false,
    acaoExcedente: typeof r.acao_excedente === "string" ? r.acao_excedente : "sinalizar",
    prioridade: typeof r.prioridade === "string" ? r.prioridade : "media",
    flexibilizarConcentracao: r.flexibilizar_concentracao && typeof r.flexibilizar_concentracao === "object" ? r.flexibilizar_concentracao : null,
    observacoes: typeof r.observacoes === "string" ? r.observacoes : null
  };
}
function registerOticasFocos(server) {
  server.registerTool(
    "gerenciar_oticas",
    {
      title: "Gerenciar \xF3ticas editoriais",
      description: "Lista, cria, edita, arquiva ou reativa \xF3ticas editoriais (perspectivas independentes de pilares, fun\xE7\xF5es e temas). Suporta simular=true antes de aplicar altera\xE7\xF5es.",
      inputSchema: {
        acao: z10.enum(["listar", "criar", "editar", "arquivar", "reativar"]),
        incluir_arquivadas: z10.boolean().default(false).describe("Para acao=listar"),
        id: z10.string().optional().describe("Id da \xF3tica (para editar/arquivar/reativar)"),
        nome: z10.string().min(1).max(80).optional(),
        descricao: z10.string().max(400).nullable().optional(),
        cor: z10.string().max(30).nullable().optional(),
        ordem: z10.number().int().min(0).optional(),
        simular: z10.boolean().default(false).describe("true = pr\xE9via sem gravar no banco")
      }
    },
    tool(async (args, session) => {
      if (args.acao === "listar") {
        const res = await readCompat(
          "oticas",
          "id, nome, descricao, cor, ativo, arquivada_em, ordem, created_at, updated_at",
          (cols) => {
            let q = session.client.from("oticas").select(cols).eq("user_id", session.userId).order("ordem").order("nome");
            if (!args.incluir_arquivadas) q = q.eq("ativo", true);
            return q;
          }
        );
        return json({ oticas: res.data ?? [] });
      }
      const now = nowIso();
      if (args.acao === "criar") {
        if (!args.nome?.trim()) throw new Error("Informe o nome da \xF3tica.");
        const id = newId();
        const row = {
          id,
          user_id: session.userId,
          nome: args.nome.trim(),
          descricao: args.descricao?.trim() || null,
          cor: args.cor?.trim() || null,
          ativo: true,
          arquivada_em: null,
          ordem: args.ordem ?? 0,
          updated_at: now
        };
        if (args.simular) return json({ simulado: true, acao: "criar", otica: row });
        await writeCompat("criar \xF3tica", row, (payload) => session.client.from("oticas").insert(payload));
        return json({ criada: true, otica: row });
      }
      if (!args.id) throw new Error(`Informe o id da \xF3tica para ${args.acao}.`);
      if (args.acao === "editar") {
        const patch2 = { updated_at: now };
        if (args.nome !== void 0) patch2.nome = args.nome.trim();
        if (args.descricao !== void 0) patch2.descricao = args.descricao?.trim() || null;
        if (args.cor !== void 0) patch2.cor = args.cor?.trim() || null;
        if (args.ordem !== void 0) patch2.ordem = args.ordem;
        if (args.simular) return json({ simulado: true, acao: "editar", id: args.id, patch: patch2 });
        check("editar \xF3tica", await session.client.from("oticas").update(patch2).eq("id", args.id).eq("user_id", session.userId));
        return json({ atualizada: true, id: args.id, patch: patch2 });
      }
      if (args.acao === "arquivar") {
        const patch2 = { ativo: false, arquivada_em: now, updated_at: now };
        if (args.simular) return json({ simulado: true, acao: "arquivar", id: args.id, patch: patch2 });
        check("arquivar \xF3tica", await session.client.from("oticas").update(patch2).eq("id", args.id).eq("user_id", session.userId));
        return json({ arquivada: true, id: args.id });
      }
      const patch = { ativo: true, arquivada_em: null, updated_at: now };
      if (args.simular) return json({ simulado: true, acao: "reativar", id: args.id, patch });
      check("reativar \xF3tica", await session.client.from("oticas").update(patch).eq("id", args.id).eq("user_id", session.userId));
      return json({ reativada: true, id: args.id });
    })
  );
  server.registerTool(
    "gerenciar_focos_editoriais",
    {
      title: "Gerenciar focos editoriais tempor\xE1rios",
      description: "Lista (ativos, futuros e hist\xF3rico), cria, edita, pausa, retoma ou encerra antecipadamente focos editoriais tempor\xE1rios sem alterar configura\xE7\xF5es permanentes. Detecta conflitos entre focos simult\xE2neos e com s\xE9ries pai (nunca expande s\xE9rie pai automaticamente). Suporta simular=true antes de gravar.",
      inputSchema: {
        acao: z10.enum(["listar", "criar", "editar", "pausar", "retomar", "encerrar"]),
        filtro: z10.enum(["todos", "ativos", "futuros", "passados"]).default("todos").describe("Para acao=listar"),
        id: z10.string().optional().describe("Id do foco (para editar/pausar/retomar/encerrar)"),
        nome: z10.string().min(1).max(120).optional(),
        alvo_tipo: z10.enum(["pilar", "familia", "serie", "quadro", "tema", "livro", "autor", "universo", "campanha"]).optional(),
        alvo_id: z10.string().nullable().optional(),
        alvo_nome: z10.string().nullable().optional(),
        inicio: dateSchema8.optional(),
        fim: dateSchema8.optional(),
        platform_ids: z10.array(z10.string()).optional(),
        formatos: z10.array(z10.string()).optional(),
        frequencia_minimo: z10.number().int().min(1).nullable().optional(),
        frequencia_desejada: z10.number().int().min(1).nullable().optional(),
        frequencia_maximo: z10.number().int().min(1).nullable().optional(),
        frequencia_unidade: z10.enum(["semana", "quinzena", "mes"]).nullable().optional(),
        ocupa_vaga_serie_pai: z10.boolean().optional(),
        acao_excedente: z10.enum(["sinalizar", "usar_vagas_existentes", "expandir_serie_temporariamente", "ajustar_foco"]).optional(),
        prioridade: z10.enum(["baixa", "media", "alta"]).optional(),
        flexibilizar_concentracao: z10.object({
          ignorarObra: z10.boolean().optional(),
          ignorarAssunto: z10.boolean().optional(),
          ignorarSaturacaoQuadro: z10.boolean().optional()
        }).nullable().optional(),
        observacoes: z10.string().max(1e3).nullable().optional(),
        simular: z10.boolean().default(false).describe("true = pr\xE9via com an\xE1lise de conflitos sem gravar")
      }
    },
    tool(async (args, session) => {
      const hoje = todaySaoPaulo();
      const existentesRes = await readCompat(
        "focos_editoriais",
        "*",
        (cols) => session.client.from("focos_editoriais").select(cols).eq("user_id", session.userId).order("inicio", { ascending: false })
      );
      const todos = (existentesRes.data ?? []).map(focoDaLinha);
      if (args.acao === "listar") {
        const filtrados = todos.filter((f) => {
          if (args.filtro === "ativos") return f.status === "ativo" && f.inicio <= hoje && f.fim >= hoje;
          if (args.filtro === "futuros") return f.status !== "encerrado" && f.inicio > hoje;
          if (args.filtro === "passados") return f.status === "encerrado" || f.fim < hoje;
          return true;
        });
        const lookups = await loadLookups(session);
        const conflitos = detectarConflitosFocos({
          focos: todos,
          janela: { inicio: hoje, fim: hoje },
          series: lookups.series.map((s) => ({
            id: String(s.id),
            name: String(s.name ?? ""),
            parentId: typeof s.parent_id === "string" ? s.parent_id : null,
            tipoAgrupamento: typeof s.tipo_agrupamento === "string" ? s.tipo_agrupamento : null,
            frequenciaVezes: typeof s.frequencia_vezes === "number" ? s.frequencia_vezes : null,
            frequenciaUnidade: typeof s.frequencia_unidade === "string" ? s.frequencia_unidade : null
          }))
        });
        return json({ hoje, total: filtrados.length, focos: filtrados, conflitos_ativos: conflitos });
      }
      const now = nowIso();
      if (args.acao === "criar") {
        if (!args.nome?.trim() || !args.alvo_tipo || !args.inicio || !args.fim) {
          throw new Error("Informe nome, alvo_tipo, inicio e fim para criar um foco editorial.");
        }
        if (args.fim < args.inicio) throw new Error("A data de t\xE9rmino (fim) deve ser maior ou igual \xE0 data de in\xEDcio.");
        const id = newId();
        const row = {
          id,
          user_id: session.userId,
          nome: args.nome.trim(),
          alvo_tipo: args.alvo_tipo,
          alvo_id: args.alvo_id ?? null,
          alvo_nome: args.alvo_nome ?? null,
          inicio: args.inicio,
          fim: args.fim,
          status: "ativo",
          encerrado_em: null,
          platform_ids: args.platform_ids ?? [],
          formatos: args.formatos ?? [],
          frequencia_minimo: args.frequencia_minimo ?? null,
          frequencia_desejada: args.frequencia_desejada ?? null,
          frequencia_maximo: args.frequencia_maximo ?? null,
          frequencia_unidade: args.frequencia_unidade ?? null,
          ocupa_vaga_serie_pai: args.ocupa_vaga_serie_pai ?? true,
          acao_excedente: args.acao_excedente ?? "sinalizar",
          prioridade: args.prioridade ?? "media",
          flexibilizar_concentracao: args.flexibilizar_concentracao ?? null,
          observacoes: args.observacoes ?? null,
          updated_at: now
        };
        const lookups = await loadLookups(session);
        const conflitos = detectarConflitosFocos({
          focos: [...todos, focoDaLinha(row)],
          janela: { inicio: args.inicio, fim: args.fim },
          series: lookups.series.map((s) => ({
            id: String(s.id),
            name: String(s.name ?? ""),
            parentId: typeof s.parent_id === "string" ? s.parent_id : null,
            tipoAgrupamento: typeof s.tipo_agrupamento === "string" ? s.tipo_agrupamento : null,
            frequenciaVezes: typeof s.frequencia_vezes === "number" ? s.frequencia_vezes : null,
            frequenciaUnidade: typeof s.frequencia_unidade === "string" ? s.frequencia_unidade : null
          }))
        });
        if (args.simular) return json({ simulado: true, acao: "criar", foco: focoDaLinha(row), conflitos });
        await writeCompat("criar foco editorial", row, (payload) => session.client.from("focos_editoriais").insert(payload));
        return json({ criado: true, foco: focoDaLinha(row), conflitos });
      }
      if (!args.id) throw new Error(`Informe o id do foco para ${args.acao}.`);
      if (args.acao === "pausar" || args.acao === "retomar" || args.acao === "encerrar") {
        const patch2 = {
          status: args.acao === "pausar" ? "pausado" : args.acao === "retomar" ? "ativo" : "encerrado",
          ...args.acao === "encerrar" ? { encerrado_em: now } : {},
          updated_at: now
        };
        if (args.simular) return json({ simulado: true, acao: args.acao, id: args.id, patch: patch2 });
        check(`${args.acao} foco`, await session.client.from("focos_editoriais").update(patch2).eq("id", args.id).eq("user_id", session.userId));
        return json({ atualizado: true, acao: args.acao, id: args.id, patch: patch2 });
      }
      const patch = { updated_at: now };
      if (args.nome !== void 0) patch.nome = args.nome.trim();
      if (args.inicio !== void 0) patch.inicio = args.inicio;
      if (args.fim !== void 0) patch.fim = args.fim;
      if (args.platform_ids !== void 0) patch.platform_ids = args.platform_ids;
      if (args.formatos !== void 0) patch.formatos = args.formatos;
      if (args.frequencia_minimo !== void 0) patch.frequencia_minimo = args.frequencia_minimo;
      if (args.frequencia_desejada !== void 0) patch.frequencia_desejada = args.frequencia_desejada;
      if (args.frequencia_maximo !== void 0) patch.frequencia_maximo = args.frequencia_maximo;
      if (args.frequencia_unidade !== void 0) patch.frequencia_unidade = args.frequencia_unidade;
      if (args.ocupa_vaga_serie_pai !== void 0) patch.ocupa_vaga_serie_pai = args.ocupa_vaga_serie_pai;
      if (args.acao_excedente !== void 0) patch.acao_excedente = args.acao_excedente;
      if (args.prioridade !== void 0) patch.prioridade = args.prioridade;
      if (args.flexibilizar_concentracao !== void 0) patch.flexibilizar_concentracao = args.flexibilizar_concentracao;
      if (args.observacoes !== void 0) patch.observacoes = args.observacoes;
      if (args.simular) return json({ simulado: true, acao: "editar", id: args.id, patch });
      check("editar foco", await session.client.from("focos_editoriais").update(patch).eq("id", args.id).eq("user_id", session.userId));
      return json({ atualizado: true, id: args.id, patch });
    })
  );
}

// src/server.ts
function createServer() {
  const server = new McpServer(
    { name: "content-os", version: "0.1.0" },
    {
      instructions: "Ferramentas do Content OS, o planejador de conte\xFAdo da criadora. O fluxo de um conte\xFAdo \xE9 Ideia \u2192 Roteiro \u2192 Revisado (quando ativado) \u2192 Produ\xE7\xE3o \u2192 Edi\xE7\xE3o \u2192 Publicado. Antes de escrever roteiros, leia ver_estrutura_editorial para seguir o DNA da voz, o perfil editorial, os pilares, as s\xE9ries e as op\xE7\xF5es de formato, janela e energia. A fun\xE7\xE3o editorial \xE9 atrair, converter, aprofundar, comunidade, acao ou reter. Origem herdada l\xEA a fun\xE7\xE3o e o pilar da s\xE9rie at\xE9 a primeira publica\xE7\xE3o, que congela a classifica\xE7\xE3o. S\xF3 Stories fica fora da grade por padr\xE3o (Live e Reter contam), salvo conta_na_grade expl\xEDcito. Um roteiro pode citar v\xE1rios itens da biblioteca em livro_ids, v\xE1rios temas leves (ex.: Halloween), e se relacionar com outro conte\xFAdo via origem_conteudo_id e tipo_derivacao. Janela manha, tarde ou noite define 09:00, 14:00 ou 20:00; a hora expl\xEDcita ganha. A grava\xE7\xE3o tem data e hora. Post-its de planejamento v\xEAm antes da ideia, podem ser fixados (fixado=true) e n\xE3o mudam o status do roteiro. A ficha da biblioteca (editora, indica\xE7\xE3o, tags) fica em ver_item_biblioteca; anota\xE7\xF5es podem ser buscadas em listar_anotacoes e reutilizadas em v\xE1rios conte\xFAdos via gerenciar_anotacao. Eventos guardam aviso_dias, de 0 a 120. S\xE9ries se organizam em fam\xEDlia > s\xE9rie > quadro (fam\xEDlia aceita frequ\xEAncia coletiva e heran\xE7a padr\xE3o de pilar/fun\xE7\xE3o/\xF3ticas; epis\xF3dios de quadros contribuem para a s\xE9rie pai com deduplica\xE7\xE3o; temporadas funcionam em s\xE9ries e quadros). Para mover epis\xF3dios entre quadros ou temporadas use mover_episodios; para converter s\xE9rie\u2194quadro\u2194fam\xEDlia com pr\xE9via e revers\xE3o use converter_estrutura_serie. Para \xF3ticas editoriais use gerenciar_oticas; para focos tempor\xE1rios use gerenciar_focos_editoriais; para rela\xE7\xF5es e continuidade tem\xE1tica use gerenciar_temas. Para diagn\xF3stico completo use diagnostico_editorial; para metas, dire\xE7\xE3o e regras use atualizar_direcao_editorial, atualizar_metas_editoriais e gerenciar_regras_editoriais. Opera\xE7\xF5es em lote (atualizar_conteudos_em_lote, mesclar_series, converter_estrutura_serie, historico_operacoes) usam simular=true por padr\xE3o; propor_planejamento suporta 1 a 8 semanas e compara\xE7\xE3o de cen\xE1rios sem alterar dados antes de aplicar=true. Pilares, s\xE9ries, temas e plataformas aceitam nome ou id. Datas no formato AAAA-MM-DD, horas HH:MM, fuso de S\xE3o Paulo."
    }
  );
  registerEstrutura(server);
  registerEditorial(server);
  registerConfigEditorial(server);
  registerTemporadas(server);
  registerConteudos(server);
  registerAgenda(server);
  registerBiblioteca(server);
  registerDiagnostico(server);
  registerOperacoes(server);
  registerOticasFocos(server);
  return server;
}

// src/edge/oauth.ts
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
var ACCESS_TTL_S = 30 * 24 * 60 * 60;
var CODE_TTL_S = 5 * 60;
var REFRESH_TTL_S = 180 * 24 * 60 * 60;
var CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, accept, mcp-protocol-version, mcp-session-id"
};
function safeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
function sign(secret, payload) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}
function issueToken(secret, kind, expiresAt) {
  const payload = `${kind}.${expiresAt}.${randomBytes(12).toString("base64url")}`;
  return `${payload}.${sign(secret, payload)}`;
}
function verifyToken(secret, token, kind) {
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== kind) return false;
  const payload = parts.slice(0, 3).join(".");
  if (!safeEqual(parts[3], sign(secret, payload))) return false;
  const expiresAt = Number(parts[1]);
  return expiresAt === 0 || expiresAt > Date.now() / 1e3;
}
function issueAuthCode(secret, redirectUri, challenge) {
  const data = {
    r: redirectUri,
    c: challenge,
    e: Math.floor(Date.now() / 1e3) + CODE_TTL_S,
    n: randomBytes(9).toString("base64url")
  };
  const encoded = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
  return `ac.${encoded}.${sign(secret, `ac.${encoded}`)}`;
}
function verifyAuthCode(secret, code) {
  const parts = code.split(".");
  if (parts.length !== 3 || parts[0] !== "ac") return null;
  const payload = `${parts[0]}.${parts[1]}`;
  if (!safeEqual(parts[2], sign(secret, payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!data || typeof data.e !== "number" || data.e < Date.now() / 1e3) return null;
    return data;
  } catch {
    return null;
  }
}
function isValidAccessToken(secret, token) {
  return safeEqual(token, secret) || verifyToken(secret, token, "at");
}
function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...CORS_HEADERS,
      ...headers
    }
  });
}
async function readForm(req) {
  const contentType = req.headers.get("content-type") ?? "";
  const raw = await req.text();
  if (!raw) return {};
  if (contentType.includes("application/json")) {
    return JSON.parse(raw);
  }
  return Object.fromEntries(new URLSearchParams(raw));
}
function escapeHtml5(value) {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[ch]);
}
function authorizePage(base, params, error) {
  const hidden = [...params.entries()].map(([key, value]) => `<input type="hidden" name="${escapeHtml5(key)}" value="${escapeHtml5(value)}">`).join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Criaki \xB7 autorizar acesso</title>
<style>body{font-family:system-ui,sans-serif;background:#111;color:#eee;display:grid;place-items:center;min-height:100vh;margin:0}
form{background:#1c1c1c;padding:28px;border-radius:14px;max-width:360px;width:90%}h1{font-size:18px;margin:0 0 8px}
p{color:#aaa;font-size:14px;line-height:1.5}input[type=password]{width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid #333;background:#0d0d0d;color:#eee;margin:8px 0 14px}
button{width:100%;padding:10px;border:0;border-radius:8px;background:#e8e8e8;color:#111;font-weight:600;cursor:pointer}.erro{color:#ff8a8a}</style></head>
<body><form method="post" action="${escapeHtml5(base)}/authorize">${hidden}
<h1>Conectar ao Content OS</h1>
<p><b>${escapeHtml5(params.get("client_id") ?? "Um aplicativo")}</b> quer ler e editar seus conte\xFAdos. Cole a chave <code>CONTENT_OS_MCP_TOKEN</code> para autorizar.</p>
${error ? `<p class="erro">${escapeHtml5(error)}</p>` : ""}
<input type="password" name="chave" placeholder="Chave de acesso" autofocus required>
<button type="submit">Autorizar</button></form></body></html>`;
}
async function handleOAuth(req, path, base, secret) {
  if (req.method === "OPTIONS" && (path.startsWith("/.well-known") || ["/authorize", "/token", "/register"].includes(path))) {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (path.startsWith("/.well-known/oauth-protected-resource")) {
    return jsonResponse(200, {
      resource: `${base}/mcp`,
      authorization_servers: [base],
      bearer_methods_supported: ["header"],
      scopes_supported: ["content-os"]
    });
  }
  if (path.startsWith("/.well-known/oauth-authorization-server") || path.startsWith("/.well-known/openid-configuration")) {
    return jsonResponse(200, {
      issuer: base,
      authorization_endpoint: `${base}/authorize`,
      token_endpoint: `${base}/token`,
      registration_endpoint: `${base}/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
      scopes_supported: ["content-os"]
    });
  }
  if (path === "/register" && req.method === "POST") {
    const body = await readForm(req);
    return jsonResponse(201, {
      client_id: `cos_${randomBytes(9).toString("base64url")}`,
      client_id_issued_at: Math.floor(Date.now() / 1e3),
      redirect_uris: Array.isArray(body.redirect_uris) ? body.redirect_uris : [],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none"
    });
  }
  if (path === "/authorize") {
    const wantsJson = (req.headers.get("accept") ?? "").includes("application/json");
    const wantsHtml = (req.headers.get("accept") ?? "").includes("text/html");
    const params = req.method === "POST" ? new URLSearchParams(await readForm(req)) : new URL(req.url).searchParams;
    const redirectUri = params.get("redirect_uri");
    const challenge = params.get("code_challenge");
    if (!redirectUri || !/^https?:\/\//.test(redirectUri) || params.get("response_type") !== "code") {
      if (wantsJson) return jsonResponse(400, { error: "Pedido de autoriza\xE7\xE3o inv\xE1lido (redirect_uri ou response_type)." });
      return new Response("Pedido de autoriza\xE7\xE3o inv\xE1lido (redirect_uri ou response_type).", {
        status: 400,
        headers: { "content-type": "text/plain; charset=utf-8" }
      });
    }
    if (!challenge || (params.get("code_challenge_method") ?? "S256") !== "S256") {
      if (wantsJson) return jsonResponse(400, { error: "PKCE S256 \xE9 obrigat\xF3rio." });
      return new Response("PKCE S256 \xE9 obrigat\xF3rio.", {
        status: 400,
        headers: { "content-type": "text/plain; charset=utf-8" }
      });
    }
    if (req.method !== "POST") {
      const appUrl = Deno.env.get("CONTENT_OS_APP_URL")?.trim().replace(/\/+$/, "");
      if (appUrl && wantsHtml) {
        return Response.redirect(`${appUrl}/oauth/mcp?${params.toString()}`, 302);
      }
      return new Response(authorizePage(base, params), {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" }
      });
    }
    const chave = params.get("chave") ?? "";
    params.delete("chave");
    if (!safeEqual(chave.trim(), secret)) {
      if (wantsJson) return jsonResponse(401, { error: "Chave incorreta." });
      return new Response(authorizePage(base, params, "Chave incorreta."), {
        status: 401,
        headers: { "content-type": "text/html; charset=utf-8" }
      });
    }
    const code = issueAuthCode(secret, redirectUri, challenge);
    const target = new URL(redirectUri);
    target.searchParams.set("code", code);
    const state = params.get("state");
    if (state) target.searchParams.set("state", state);
    if (wantsJson) return jsonResponse(200, { redirect_to: target.toString() });
    return Response.redirect(target.toString(), 302);
  }
  if (path === "/token" && req.method === "POST") {
    const body = await readForm(req);
    const issueTokens = () => ({
      access_token: issueToken(secret, "at", Math.floor(Date.now() / 1e3) + ACCESS_TTL_S),
      token_type: "Bearer",
      expires_in: ACCESS_TTL_S,
      refresh_token: issueToken(secret, "rt", Math.floor(Date.now() / 1e3) + REFRESH_TTL_S),
      scope: "content-os"
    });
    if (body.grant_type === "authorization_code") {
      const pending = verifyAuthCode(secret, body.code ?? "");
      if (!pending) {
        return jsonResponse(400, { error: "invalid_grant", error_description: "C\xF3digo inv\xE1lido ou expirado" });
      }
      const verifier = body.code_verifier ?? "";
      const computed = createHash("sha256").update(verifier).digest("base64url");
      if (!safeEqual(computed, pending.c) || body.redirect_uri && body.redirect_uri !== pending.r) {
        return jsonResponse(400, { error: "invalid_grant", error_description: "PKCE ou redirect_uri n\xE3o conferem" });
      }
      return jsonResponse(200, issueTokens());
    }
    if (body.grant_type === "refresh_token") {
      if (!verifyToken(secret, body.refresh_token ?? "", "rt")) {
        return jsonResponse(400, { error: "invalid_grant", error_description: "Refresh token inv\xE1lido" });
      }
      return jsonResponse(200, issueTokens());
    }
    return jsonResponse(400, { error: "unsupported_grant_type" });
  }
  return null;
}

// src/edge/entry.ts
var FUNCTION_NAME = "criaki-mcp";
function getBaseUrl(req) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim().replace(/\/+$/, "");
  if (supabaseUrl) {
    return `${supabaseUrl}/functions/v1/${FUNCTION_NAME}`;
  }
  const url = new URL(req.url);
  return `${url.origin}/functions/v1/${FUNCTION_NAME}`;
}
function extractSubpath(req) {
  const pathname = new URL(req.url).pathname;
  const markers = [`/functions/v1/${FUNCTION_NAME}`, `/${FUNCTION_NAME}`];
  for (const marker of markers) {
    if (pathname === marker || pathname === `${marker}/`) return "/";
    if (pathname.startsWith(`${marker}/`)) return pathname.slice(marker.length);
  }
  return pathname || "/";
}
function isAuthorized(req, path, secret) {
  const fromPath = path.startsWith("/mcp/") ? path.slice("/mcp/".length).replace(/\/+$/, "") : "";
  if (fromPath && safeEqual(fromPath, secret)) return true;
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  return Boolean(bearer && isValidAccessToken(secret, bearer));
}
Deno.serve(async (req) => {
  const secret = Deno.env.get("CONTENT_OS_MCP_TOKEN")?.trim();
  if (!secret) {
    return new Response(
      JSON.stringify({ error: "Secret CONTENT_OS_MCP_TOKEN n\xE3o configurado na Edge Function." }),
      { status: 500, headers: { "content-type": "application/json; charset=utf-8", ...CORS_HEADERS } }
    );
  }
  const base = getBaseUrl(req);
  const path = extractSubpath(req);
  const oauthResponse = await handleOAuth(req, path, base, secret);
  if (oauthResponse) return oauthResponse;
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const isMcpRoute = path === "/" || path === "/mcp" || path.startsWith("/mcp/");
  if (!isMcpRoute) {
    return new Response(JSON.stringify({ error: "Rota n\xE3o encontrada." }), {
      status: 404,
      headers: { "content-type": "application/json; charset=utf-8", ...CORS_HEADERS }
    });
  }
  if (!isAuthorized(req, path, secret)) {
    return new Response(JSON.stringify({ error: "N\xE3o autorizado." }), {
      status: 401,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "www-authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"`,
        ...CORS_HEADERS
      }
    });
  }
  if (req.method === "GET") {
    return new Response(JSON.stringify({ ok: true, name: "content-os", transport: "streamable-http" }), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", ...CORS_HEADERS }
    });
  }
  if (req.method === "DELETE") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "M\xE9todo n\xE3o permitido." }), {
      status: 405,
      headers: { "content-type": "application/json; charset=utf-8", ...CORS_HEADERS }
    });
  }
  const server = createServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: void 0,
    enableJsonResponse: true
  });
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(req);
    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(CORS_HEADERS)) {
      if (!headers.has(k)) headers.set(k, v);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  } catch (error) {
    console.error("Erro no criaki-mcp:", error);
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32603, message: error instanceof Error ? error.message : "Erro interno no servidor MCP" },
        id: null
      }),
      { status: 500, headers: { "content-type": "application/json; charset=utf-8", ...CORS_HEADERS } }
    );
  }
});
