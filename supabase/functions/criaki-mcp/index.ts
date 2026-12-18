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

// src/campos.ts
var JANELAS = ["manha", "tarde", "noite"];
var HORA_DA_JANELA = Object.fromEntries(
  POSTING_WINDOWS.map((window) => [window.id, window.defaultTime])
);
var JANELA_ROTULO = Object.fromEntries(
  POSTING_WINDOWS.map((window) => [window.id, window.label])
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
    const texto2 = value.trim();
    itens = [texto2];
    if (texto2.startsWith("[") && texto2.endsWith("]")) {
      try {
        const lido = JSON.parse(texto2);
        if (Array.isArray(lido)) itens = lido;
      } catch {
      }
    }
  }
  const vistos = /* @__PURE__ */ new Set();
  const saida = [];
  for (const item of itens) {
    const texto2 = typeof item === "string" ? item.trim() : "";
    if (!texto2 || vistos.has(texto2.toLowerCase())) continue;
    vistos.add(texto2.toLowerCase());
    saida.push(texto2);
  }
  return saida;
}
function primeiroFormato(value) {
  return listaDeFormatos(value)[0] ?? null;
}
function horaCurta(value) {
  if (!value?.trim()) return null;
  const match = value.trim().match(/^(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : null;
}
function janelaDaHora(hora) {
  const curta = horaCurta(hora);
  return curta ? getPostingWindowFromTime(curta)?.id ?? null : null;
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
    const texto2 = limparTexto(value);
    if (texto2) ficha[campo] = texto2;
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
    const texto2 = limparTexto(value);
    if (texto2) next[campo] = texto2;
    else delete next[campo];
  }
  const stored = {};
  for (const campo of Object.keys(next)) {
    stored[FICHA_PARA_APP[campo]] = next[campo];
  }
  return stored;
}

// src/editorial.ts
var MIGRACAO_FUNCOES = "supabase/migrations/20261004100000_funcoes_editoriais.sql";
var MIGRACAO_PUBLICACOES = "supabase/migrations/20261004110000_publicacoes.sql";
var MIGRACAO_GRAVACAO = "supabase/migrations/20261004230000_content_recording_time.sql";
var MIGRACAO_TEMAS = "supabase/migrations/20261004233000_temas_roteiro.sql";
var MIGRACAO_POSTITS = "supabase/migrations/20261004223000_planejamento_postits.sql";
var FUNCOES = ["atrair", "converter", "aprofundar", "comunidade", "acao", "reter"];
var FUNCAO_ORIGENS = ["herdada", "escolhida", "nenhuma", "aplicada", "migrada"];
var PUBLICACAO_STATUS = ["agendada", "publicada", "nao_publicada", "removida"];
var TIPOS_PROJETO = ["evento", "publi", "producao", "outro", "campanha"];
var ORIGENS = new Set(FUNCAO_ORIGENS);
function isFuncao(value) {
  return typeof value === "string" && FUNCOES.includes(value);
}
function funcaoHerdavel(serie) {
  return isFuncao(serie?.funcao_padrao) ? serie.funcao_padrao : null;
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
function patchPrimeiraPublicacao(content, serie, now, realizadas, postUrl) {
  const patch = {
    status: "Publicado",
    posted_at: dataMaisAntiga(realizadas) ?? content.posted_at ?? now
  };
  if (!content.link && postUrl) patch.link = postUrl;
  if (!content.classificacao_congelada_em) {
    patch.classificacao_congelada_em = now;
    if (content.funcao_origem === "herdada") patch.funcao = funcaoHerdavel(serie);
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
function writtenTable(url, method) {
  if (!WRITE_METHODS.has(method.toUpperCase())) return null;
  const start = url.indexOf(REST_PATH);
  if (start < 0) return null;
  const table = url.slice(start + REST_PATH.length).split(/[/?#]/)[0];
  if (!table || table === "rpc") return null;
  return table;
}
var pendentes = /* @__PURE__ */ new Set();
var fetchQueAnotaGravacoes = async (input, init) => {
  const response = await fetch(input, init);
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  const table = writtenTable(url, method);
  if (table && response.ok) pendentes.add(table);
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
function fail(message) {
  return { content: [{ type: "text", text: message }], isError: true };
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
  const message = error?.message ?? "";
  const schema = message.match(/'([a-z_]+)' column of '([a-z_]+)'/);
  if (schema) return { column: schema[1], table: schema[2] };
  const qualified = message.match(/column "?([a-z_]+)\.([a-z_]+)"? does not exist/i);
  if (qualified) return { column: qualified[2], table: qualified[1] };
  const quoted = message.match(/'([a-z_]+)' column/);
  if (quoted) return { column: quoted[1], table: null };
  const bare = message.match(/column "?([a-z_]+)"? does not exist/i);
  if (bare) return { column: bare[1], table: null };
  return null;
}
function stripListToken(list, column) {
  return list.split(",").map((part) => part.trim()).filter((part) => part && part !== column).join(", ");
}
function stripSelectColumn(select, column, table) {
  if (table) {
    const match = select.match(new RegExp(`\\b${table}(?:![a-z]+)?\\(([^()]*)\\)`));
    if (match && match.index !== void 0) {
      const inner = stripListToken(match[1], column);
      const full = match[0];
      const replaced = full.replace(match[1], inner);
      return select.slice(0, match.index) + replaced + select.slice(match.index + full.length);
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
var FUNCOES2 = ["atrair", "converter", "aprofundar", "comunidade", "acao", "reter"];
var FUNCOES_DA_GRADE = FUNCOES2.filter((f) => f !== "reter");
var FUNCAO_LABELS = {
  atrair: "Atrair alcance",
  converter: "Converter em seguidor",
  aprofundar: "Aprofundar",
  comunidade: "Gerar comunidade",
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
function isFuncao2(value) {
  return typeof value === "string" && FUNCOES2.includes(value);
}
function funcaoHerdavel2(serie) {
  return isFuncao2(serie?.funcao_padrao) ? serie.funcao_padrao : null;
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
    if (serie.funcao_padrao === "varia") return null;
    const herdavel = funcaoHerdavel2(serie);
    if (herdavel) return herdavel;
    cursor = typeof serie.parent_id === "string" && serie.parent_id ? serie.parent_id : null;
  }
  return null;
}
function contaNaGradePadrao(formato, funcao) {
  if (funcao === "reter") return false;
  return !["stories", "story", "live"].includes(fold(formato ?? ""));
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
  "formato_visual",
  "energia_necessaria",
  "funcao",
  "funcao_origem",
  "classificacao_congelada_em",
  "conta_na_grade",
  "legenda_base",
  "link",
  "publish_date",
  "publish_time",
  "recording_date",
  "recording_time",
  "recorded_at",
  "posted_at",
  "tags",
  "biblioteca_item_id",
  "livro_ids",
  "archived_at",
  "deleted_at",
  "created_at",
  "updated_at",
  "content_plataformas(id, platform_id, publish_date, publish_time, publication_kind, status, post_url, post_codigo, legenda_propria, conta_na_grade)"
].join(", ");
function displayStatus(row) {
  const status = normalizeStatus(row.status);
  if (status === "Publicado" || row.posted_at) return "Publicado";
  if (row.publish_date && row.publish_date > (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)) return "Programado";
  return status;
}
function contentSummary(row, lookups) {
  return {
    id: row.id,
    titulo: row.title,
    status: normalizeStatus(row.status),
    status_exibido: displayStatus(row),
    pilar: lookups.pilarName(row.pilar_id),
    serie: lookups.serieName(row.series_id),
    formato: row.formato_visual ?? null,
    ...funcaoEfetiva(row, lookups),
    conta_na_grade: row.conta_na_grade !== false,
    legenda_base: row.legenda_base ?? null,
    data_publicacao: row.publish_date ?? null,
    hora_publicacao: horaCurta(row.publish_time),
    janela: janelaDaHora(row.publish_time),
    data_gravacao: row.recording_date ?? null,
    hora_gravacao: horaCurta(row.recording_time),
    gravado_em: row.recorded_at ?? null,
    postado_em: row.posted_at ?? null,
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

// src/tools/agenda.ts
var dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
var timeSchema = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");
var janelaSchema = z.enum(JANELAS);
var statusPublicacaoSchema = z.enum(PUBLICACAO_STATUS);
function avisoEm(inicio, dias) {
  return addDays(inicio, -dias);
}
function addDays(date, days) {
  const value = /* @__PURE__ */ new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(/* @__PURE__ */ new Date());
}
function tabelaAusente(error, nome) {
  if (!error) return false;
  const message = error.message?.toLowerCase() ?? "";
  const missing = message.includes("does not exist") || message.includes("schema cache") || message.includes("could not find");
  if (missing && message.includes(nome)) return true;
  throw new Error(`${nome}: ${error.message}`);
}
var REDES_POSTIT = ["instagram", "tiktok", "youtube", "blog", "outra"];
function redesDoPostit(value) {
  if (!Array.isArray(value)) return [];
  const escolhidas = new Set(value.filter((item) => typeof item === "string").map((item) => item.trim().toLowerCase()));
  return REDES_POSTIT.filter((rede) => escolhidas.has(rede));
}
function postitView(row) {
  return {
    id: row.id,
    texto: row.texto ?? "",
    data: row.date ?? null,
    conteudo_id: row.content_id ?? null,
    serie_id: row.serie_id ?? null,
    pilar_id: row.pilar_id ?? null,
    objetivo: row.objetivo ?? null,
    redes: redesDoPostit(row.redes),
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
      const ate = args.ate ?? addDays(de, 14);
      const lookups = await loadLookups(session);
      const contentColumns = "id, title, status, publish_date, publish_time, recording_date, recording_time, posted_at, pilar_id, series_id, formato_visual, funcao, funcao_origem, conta_na_grade";
      const platformColumns = "id, platform_id, publish_date, publish_time, publication_kind, status, post_url, conta_na_grade, contents!inner(id, title, status, posted_at, deleted_at, archived_at)";
      const [publicacoes, porPlataforma, gravacoes, compromissos, projetos, postits] = await Promise.all([
        readCompat("publica\xE7\xF5es", contentColumns, (columns) => client.from("contents").select(columns).eq("user_id", userId).is("deleted_at", null).is("archived_at", null).gte("publish_date", de).lte("publish_date", ate)),
        readCompat("publica\xE7\xF5es por plataforma", platformColumns, (columns) => client.from("content_plataformas").select(columns).gte("publish_date", de).lte("publish_date", ate).is("contents.deleted_at", null).is("contents.archived_at", null)),
        readCompat("grava\xE7\xF5es", contentColumns, (columns) => client.from("contents").select(columns).eq("user_id", userId).is("deleted_at", null).is("archived_at", null).gte("recording_date", de).lte("recording_date", ate)),
        client.from("agenda_items").select("*").eq("user_id", userId).is("deleted_at", null).gte("date", de).lte("date", ate),
        readCompat("projetos", "id, nome, tipo, status, data_inicio, data_fim, aviso_dias", (columns) => client.from("projetos").select(columns).eq("user_id", userId).is("deleted_at", null).gte("data_inicio", addDays(de, -120)).lte("data_inicio", addDays(ate, 120))),
        client.from("planejamento_postits").select("id, texto, date, content_id").eq("user_id", userId).gte("date", de).lte("date", ate)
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
          pilar: lookups.pilarName(row.pilar_id),
          serie: lookups.serieName(row.series_id),
          formato: row.formato_visual ?? null,
          funcao: row.funcao ?? null,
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
            postit_id: row.id,
            texto: row.texto ?? "",
            conteudo_id: row.content_id ?? null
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
          tipo: z.enum(["post", "repost"]).default("post"),
          status: statusPublicacaoSchema.optional(),
          link_do_post: z.string().nullable().optional(),
          conta_na_grade: z.boolean().optional().describe("No repost, false deixa essa sa\xEDda fora da grade")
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
        const match = existing.find((row) => row.platform_id === platformId && (row.publication_kind ?? "post") === item.tipo);
        const fields = {
          publish_date: date,
          publish_time: date ? horaEscolhida(item.hora ?? args.hora, item.janela ?? args.janela) ?? null : null,
          publish_date_enabled: Boolean(date),
          publication_kind: item.tipo,
          updated_at: now,
          ...item.legenda !== void 0 ? { legenda: item.legenda, legenda_propria: true } : {},
          ...item.hashtags !== void 0 ? { hashtags: item.hashtags } : {},
          ...item.status !== void 0 ? { status: item.status } : {},
          ...item.conta_na_grade !== void 0 ? { conta_na_grade: item.conta_na_grade } : {},
          ...item.link_do_post !== void 0 ? {
            post_url: item.link_do_post || null,
            post_codigo: parsePostCode(item.link_do_post)
          } : {},
          ...item.status === "publicada" ? { realizada_manual_em: match?.realizada_manual_em ?? now } : {}
        };
        if (match) {
          omitidasPlataforma.push(...await writeCompat("atualizar plataforma", fields, (payload) => client.from("content_plataformas").update(payload).eq("id", match.id)));
        } else {
          omitidasPlataforma.push(...await writeCompat("adicionar plataforma", {
            id: newId(),
            content_id: content.id,
            platform_id: platformId,
            legenda: "",
            hashtags: "",
            status: "agendada",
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
        const serie = row.series_id ? lookups.series.find((item) => item.id === row.series_id) : null;
        const realizadas = publicadas.map((item) => item.realizada_api_em ?? item.realizada_manual_em ?? now);
        omitidasConteudo.push(...await writeCompat(
          "congelar publica\xE7\xE3o",
          { ...patchPrimeiraPublicacao(row, serie, now, realizadas.length ? realizadas : [now], postUrl), updated_at: now },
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
      const result = await query;
      if (tabelaAusente(result.error, "planejamento_postits")) {
        return json({ itens: [], colunas_ausentes_no_banco: ["planejamento_postits"] });
      }
      return json({ itens: (result.data ?? []).map(postitView) });
    })
  );
  server.registerTool(
    "salvar_postit",
    {
      title: "Salvar post-it",
      description: "Cria ou atualiza um post-it de planejamento. Sem id, cria. data e conteudo_id aceitam null para limpar. O roteiro ligado n\xE3o muda de status. redes guarda s\xF3 a plataforma (instagram, tiktok, youtube, outra), sem conta; [] limpa.",
      inputSchema: {
        id: z.string().uuid().optional().describe("Vazio cria um post-it novo"),
        texto: z.string().optional(),
        data: dateSchema.nullable().optional(),
        conteudo_id: z.string().nullable().optional().describe("Roteiro puxado pelo post-it, sem mudar o status"),
        redes: z.array(z.enum(REDES_POSTIT)).optional().describe("Redes onde vai sair. S\xF3 a plataforma")
      }
    },
    tool(async (args, session) => {
      const { client, userId } = session;
      const creating = !args.id;
      if (creating && args.texto === void 0 && args.data === void 0 && args.conteudo_id === void 0) {
        args = { ...args, texto: "" };
      }
      if (!creating && args.texto === void 0 && args.data === void 0 && args.conteudo_id === void 0 && args.redes === void 0) {
        throw new Error("Nenhum campo para atualizar.");
      }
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
      if (args.conteudo_id !== void 0) payload.content_id = args.conteudo_id;
      if (args.redes !== void 0) payload.redes = redesDoPostit(args.redes);
      const saved = await (creating ? client.from("planejamento_postits").insert(payload).select("*").single() : client.from("planejamento_postits").update(payload).eq("id", id).eq("user_id", userId).select("*").maybeSingle());
      if (tabelaAusente(saved.error, "planejamento_postits")) {
        throw new Error("O banco ainda n\xE3o tem post-its. Rode supabase/migrations/20261004223000_planejamento_postits.sql.");
      }
      if (args.redes !== void 0 && saved.error && /redes/.test(saved.error.message ?? "")) {
        throw new Error("O banco ainda n\xE3o tem redes no post-it. Rode supabase/migrations/20261016210000_planejamento_postits_redes.sql.");
      }
      if (saved.error) throw new Error(`post-it: ${saved.error.message}`);
      if (!saved.data) throw new Error(`Post-it n\xE3o encontrado: ${id}`);
      return json(postitView(saved.data));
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
var TIPOS = ["livro", "filme", "s\xE9rie", "anime", "manga", "outro"];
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
  const texto2 = (value) => typeof value === "string" ? value : null;
  return {
    editora: texto2(stored.editora),
    ano_publicacao: texto2(stored.anoPublicacao),
    isbn: texto2(stored.isbn),
    idioma: texto2(stored.idioma),
    traducao: texto2(stored.traducao),
    serie_colecao: texto2(stored.serieColecao),
    colecao_status: stored.colecaoStatus === "sim" || stored.colecaoStatus === "nao" ? stored.colecaoStatus : null,
    colecao_nome: texto2(stored.colecaoNome),
    genero_autor: texto2(stored.generoAutor),
    pais_autor: texto2(stored.paisAutor),
    raca_autor: texto2(stored.racaAutor),
    duracao: texto2(stored.duracao),
    episodios: texto2(stored.episodios),
    duracao_por_episodio: texto2(stored.duracaoPorEpisodio),
    roteirista: texto2(stored.roteirista),
    distribuidora: texto2(stored.distribuidora),
    plataforma: texto2(stored.plataforma),
    data_lancamento: texto2(stored.dataLancamento),
    pais_origem: texto2(stored.paisOrigem),
    faz_parte_de_serie: stored.fazParteDeSerie === "sim" || stored.fazParteDeSerie === "nao" ? stored.fazParteDeSerie : null,
    nome_da_serie: texto2(stored.nomeDaSerie),
    tags_personalizadas: lista(stored.tagsPersonalizadas),
    quem_indicou: texto2(stored.quemIndicou),
    motivo_escolha: texto2(stored.motivoEscolha),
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
      description: "Procura livros, filmes, s\xE9ries, animes e mang\xE1s da biblioteca por t\xEDtulo, autor, tipo, status ou g\xEAnero.",
      inputSchema: {
        busca: z2.string().optional().describe("T\xEDtulo ou autor"),
        tipo: z2.enum(TIPOS).optional(),
        status: z2.string().optional().describe("Ex.: Lendo, Lido, Quero ler, Assistindo"),
        genero: z2.string().optional(),
        ordem: z2.enum(["recentes", "titulo", "autor"]).default("recentes"),
        limite: z2.number().int().min(1).max(100).default(30),
        pagina: z2.number().int().min(1).default(1)
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      let query = session.client.from("biblioteca_items").select(
        args.genero ? "*, item_generos!inner(genero_id, biblioteca_generos!inner(nome))" : "*, item_generos(genero_id, biblioteca_generos(nome))",
        { count: "exact" }
      ).eq("user_id", session.userId).is("deleted_at", null);
      if (args.tipo) query = query.eq("tipo", args.tipo);
      if (args.status) query = query.eq("status", args.status);
      if (args.genero) query = query.ilike("item_generos.biblioteca_generos.nome", args.genero);
      const busca = args.busca?.replace(/[,()*%\\]/g, " ").trim();
      if (busca) query = query.or(`titulo.ilike.%${busca}%,autor_diretor.ilike.%${busca}%`);
      const order = { recentes: ["updated_at", false], titulo: ["titulo", true], autor: ["autor_diretor", true] };
      const [column, ascending] = order[args.ordem];
      const from = (args.pagina - 1) * args.limite;
      const result = await query.order(column, { ascending }).range(from, from + args.limite - 1);
      const rows = check("buscar biblioteca", result) ?? [];
      return json({ total: result.count ?? rows.length, pagina: args.pagina, itens: rows.map((row) => itemSummary(row)) });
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
        tipo: z2.enum(TIPOS),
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
}

// src/tools/conteudos.ts
import { z as z5 } from "zod";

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
    const texto2 = htmlToText(tela.html);
    return texto2 ? `${rotuloTela(index)}
${texto2}` : "";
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

// src/temas.ts
function tabelaDeTemasAusente(error) {
  const message = error?.message?.toLowerCase() ?? "";
  if (!message) return false;
  const missing = message.includes("schema cache") || message.includes("does not exist") || message.includes("could not find");
  return missing && (message.includes("content_temas") || message.includes("temas"));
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
function dia(valor) {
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
    inicio: dia(acompanhamento?.inicio),
    termino: dia(acompanhamento?.termino),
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
function texto(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
function tipoValido(value) {
  return TIPOS_AGRUPAMENTO.includes(value) ? value : null;
}
function serieDaLinha(row) {
  return {
    id: String(row.id),
    name: typeof row.name === "string" ? row.name : null,
    parentId: texto(row.parent_id),
    tipoAgrupamento: tipoValido(row.tipo_agrupamento),
    usaTemporadas: row.usa_temporadas === true,
    ativa: row.ativa !== false,
    funcaoPadrao: texto(row.funcao_padrao),
    pilarPrincipalId: texto(row.pilar_principal_id),
    pilarIds: Array.isArray(row.serie_pilares) ? row.serie_pilares.map((sp) => texto(sp?.pilar_id)).filter((id) => Boolean(id)) : [],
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
    descricao: texto(row.descricao),
    focoRedes: normalizarRedesPostIt(row.foco_redes),
    frequenciaVezes: typeof row.frequencia_vezes === "number" ? row.frequencia_vezes : null,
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
  return tipo === "serie";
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
  if (pedido.vezes === void 0 && pedido.unidade === void 0 && pedido.a_partir_de === void 0) return null;
  const tiraMeta = pedido.unidade === null || pedido.unidade === "sob-demanda" || pedido.unidade === void 0 && pedido.vezes === null;
  if (tiraMeta) {
    return { colunas: {
      frequencia_vezes: null,
      frequencia_unidade: null,
      frequencia_a_partir_de: null,
      frequencia_recomendada: tipo === "quadro" || pedido.unidade === "sob-demanda" ? "Sob demanda" : null
    } };
  }
  const unidadeAtual = atual.unidade && atual.unidade !== "sob-demanda" ? atual.unidade : null;
  const unidade = pedido.unidade ?? unidadeAtual ?? (pedido.vezes != null ? "semana" : null);
  if (!unidade) return { erro: "A data de in\xEDcio s\xF3 vale com uma meta: informe frequencia_vezes e frequencia_unidade." };
  const vezesPedidas = pedido.vezes !== void 0 ? pedido.vezes : atual.vezes;
  const vezes = vezesPedidas && vezesPedidas > 0 ? vezesPedidas : 1;
  const aPartirDe = pedido.a_partir_de !== void 0 ? pedido.a_partir_de : atual.aPartirDe;
  if (unidade === "quinzena" && !aPartirDe) {
    return { erro: "Meta a cada 14 dias precisa de frequencia_a_partir_de: \xE9 a data em que o primeiro ciclo come\xE7a." };
  }
  if (tipo === "quadro") {
    return { erro: "Quadro \xE9 sob demanda e n\xE3o tem meta. Use frequencia_unidade=sob-demanda (ou null) ou defina a meta na s\xE9rie." };
  }
  if (tipo === "familia") {
    return { erro: "Fam\xEDlia \xE9 s\xF3 um agrupamento visual e n\xE3o tem meta. Defina a meta na s\xE9rie." };
  }
  if (tipo === "serie") {
    const regraDeOuro = erroDaRegraDeOuro(vezes, unidade, limitePorSemana);
    if (regraDeOuro) return { erro: regraDeOuro };
  }
  return { colunas: {
    frequencia_vezes: vezes,
    frequencia_unidade: unidade,
    frequencia_a_partir_de: aPartirDe || null,
    frequencia_recomendada: frequenciaRecomendada(vezes, unidade)
  } };
}
function frequenciaDaLinha(row) {
  const vezes = typeof row.frequencia_vezes === "number" ? row.frequencia_vezes : null;
  const unidade = texto(row.frequencia_unidade);
  const recomendada = texto(row.frequencia_recomendada);
  const sobDemanda = !unidade && (recomendada ?? "").toLowerCase() === "sob demanda";
  return {
    vezes,
    unidade: sobDemanda ? "sob-demanda" : unidade,
    a_partir_de: texto(row.frequencia_a_partir_de),
    resumo: recomendada,
    definida: Boolean(unidade) || Boolean(recomendada && !sobDemanda)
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
    seriesId: texto(row.series_id),
    temporadaId: texto(row.temporada_id),
    ordemEpisodio: typeof row.ordem_episodio === "number" ? row.ordem_episodio : row.ordem_episodio === null ? null : void 0,
    pilarId: texto(row.pilar_id),
    pilarOrigem: texto(row.pilar_origem),
    funcao: texto(row.funcao),
    funcaoOrigem: texto(row.funcao_origem),
    classificacaoCongeladaEm: texto(row.classificacao_congelada_em),
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
    archivedAt: texto(row.archived_at),
    deletedAt: texto(row.deleted_at)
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
function propriaEAncestrais(serieId, series) {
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
  for (const serie of propriaEAncestrais(serieId, series)) {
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
  for (const serie of propriaEAncestrais(serieId, series)) {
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
import { z as z4 } from "zod";

// src/tools/editorial.ts
import { z as z3 } from "zod";
async function limiteDaRegraDeOuroDoUsuario(session) {
  const { data, error } = await session.client.from("editorial_conta").select("avisos").eq("user_id", session.userId).maybeSingle();
  if (error) return LIMITE_REGRA_DE_OURO_PADRAO;
  return limiteDaRegraNosAvisos(data?.avisos);
}
var DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "s\xE1b"];
var timeSchema2 = z3.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");
var dateSchema3 = z3.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
var colorSchema = z3.string().regex(/^#[0-9a-f]{6}$/i, "Use cor hexadecimal, ex.: #E07A5F");
var diaSchema = z3.union([z3.enum([...DIAS, "sab"]), z3.number().int().min(0).max(6)]);
var FREQUENCIAS_SERIE = ["Semanal", "Quinzenal", "Mensal", "Sob demanda"];
var FUNCOES_SERIE = [...FUNCOES2, "varia"];
var pilarPlataformaSchema = z3.object({
  plataforma: z3.string().describe("Nome ou id, ex.: Instagram"),
  hashtags: z3.string().optional().describe("Preset de hashtags do pilar nessa rede"),
  melhores_dias: z3.array(diaSchema).optional().describe('Ex.: ["seg","qua","sex"]. Lista vazia = todos os dias'),
  janela_inicio: timeSchema2.nullable().optional(),
  janela_fim: timeSchema2.nullable().optional(),
  remover: z3.boolean().optional().describe("Tira a configura\xE7\xE3o dessa rede do pilar")
});
var serieHashtagSchema = z3.object({
  plataforma: z3.string(),
  hashtags: z3.string().optional().describe("Preset de hashtags da s\xE9rie nessa conta. String vazia limpa"),
  legenda: z3.string().nullable().optional().describe("Vers\xE3o da legenda da s\xE9rie para essa conta. null ou vazio limpa")
});
function diaNumero(dia2) {
  if (typeof dia2 === "number") return dia2;
  return dia2 === "sab" ? 6 : DIAS.indexOf(dia2);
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
  pilares: z3.array(z3.string()).optional().describe("Nomes ou ids. Substitui a lista inteira"),
  funcao_padrao: z3.enum(FUNCOES_SERIE).nullable().optional().describe(
    "Fun\xE7\xE3o editorial (antigo funil) herdada pelos roteiros da s\xE9rie: atrair/converter = topo, aprofundar/comunidade = meio, acao = fundo, reter = fora do funil, varia = cada roteiro escolhe. Antes de postar, mudar aqui reclassifica os roteiros que herdam."
  ),
  frequencia: z3.enum(FREQUENCIAS_SERIE).nullable().optional().describe('"Sob demanda" n\xE3o cobra ritmo'),
  formato_padrao: z3.union([z3.string(), z3.array(z3.string())]).nullable().optional().describe(
    `Formatos de publica\xE7\xE3o da s\xE9rie (um ou v\xE1rios; lista substitui a anterior, null ou [] limpa). ${FORMATO_DESCRICAO} O conte\xFAdo criado na s\xE9rie herda o primeiro.`
  ),
  energia_padrao: z3.enum(["baixa", "m\xE9dia", "alta"]).nullable().optional().describe("Esfor\xE7o de produ\xE7\xE3o"),
  motivo_salvar: z3.string().nullable().optional().describe("O que faz a pessoa guardar"),
  motivo_enviar: z3.string().nullable().optional().describe("O que faz a pessoa enviar"),
  pilar_principal: z3.string().nullable().optional().describe(
    "Nome ou id. Se pilares n\xE3o vier, a s\xE9rie fica ligada s\xF3 a este pilar."
  ),
  estrutura_roteiro: z3.string().nullable().optional().describe("Passo a passo do roteiro da s\xE9rie (refer\xEAncia, n\xE3o \xE9 colado no roteiro)"),
  notas: z3.string().optional(),
  cor: colorSchema.nullable().optional(),
  capa_url: z3.string().url().nullable().optional(),
  hashtags: z3.array(serieHashtagSchema).optional().describe("Hashtags e vers\xE3o da legenda por conta; s\xF3 as redes enviadas mudam"),
  tipo_agrupamento: z3.enum(TIPOS_AGRUPAMENTO).optional().describe(
    "familia > serie > quadro. Quadro fica dentro de uma s\xE9rie; s\xE9rie pode ficar dentro de uma fam\xEDlia; fam\xEDlia n\xE3o tem pai. Sem tipo, um agrupamento novo dentro de uma s\xE9rie vira quadro (dentro de fam\xEDlia, s\xE9rie)."
  ),
  parent_id: z3.string().nullable().optional().describe(
    "Nome ou id do agrupamento pai: a s\xE9rie de um quadro, ou a fam\xEDlia de uma s\xE9rie. null tira do pai (quadro n\xE3o pode ficar sem s\xE9rie)."
  ),
  usa_temporadas: z3.boolean().optional().describe("S\xF3 s\xE9rie. Os quadros dela usam as mesmas temporadas"),
  frequencia_vezes: z3.number().int().min(1).max(60).nullable().optional().describe(
    'Meta de epis\xF3dios por per\xEDodo. null tira a meta. Regra de Ouro: s\xE9rie no m\xE1ximo o "Limite por s\xE9rie" escolhido no app (Editorial \u203A Rotina de cria\xE7\xE3o; padr\xE3o 1 por semana). Janelas maiores na mesma propor\xE7\xE3o: com limite N, at\xE9 2N a cada 14 dias, 4N por m\xEAs, 8N por bimestre, 13N por trimestre, 26N por semestre. Quadro n\xE3o tem meta (sob demanda)'
  ),
  frequencia_unidade: z3.enum(UNIDADES_FREQUENCIA).nullable().optional().describe(
    "semana, quinzena (a cada 14 dias, exige frequencia_a_partir_de), mes, bimestre, trimestre ou semestre (blocos fechados a partir de janeiro); sob-demanda (ou null) tira a meta. Sem unidade e com vezes, o app usa semana"
  ),
  frequencia_a_partir_de: dateSchema3.nullable().optional().describe("In\xEDcio da meta (AAAA-MM-DD). S\xF3 vale com meta; obrigat\xF3rio na meta a cada 14 dias, onde marca o in\xEDcio do primeiro ciclo"),
  acompanhar_continuidade: z3.boolean().optional().describe(
    "Entra na Continuidade da Sa\xFAde. Fam\xEDlia n\xE3o entra; sem frequ\xEAncia definida aparece como pend\xEAncia"
  ),
  legenda_base: z3.string().nullable().optional().describe("Legenda base da s\xE9rie, herdada pelos roteiros dela. null limpa"),
  youtube_titulo_base: z3.string().nullable().optional().describe(
    "T\xEDtulo-base do YouTube longo. Epis\xF3dio novo puxa. Shorts continuam na legenda. null limpa. Quadro vazio herda da s\xE9rie."
  ),
  youtube_descricao_base: z3.string().nullable().optional().describe(
    "Descri\xE7\xE3o-base do YouTube longo, um modelo por s\xE9rie. null limpa. Quadro vazio herda da s\xE9rie."
  ),
  foco_redes: z3.array(z3.string()).nullable().optional().describe(
    "Redes do quadro. Os epis\xF3dios novos nascem nelas quando a temporada n\xE3o escolhe as suas. null ou [] tira o foco. Vale instagram, instagram-video, instagram-carrossel, tiktok, tiktok-video, tiktok-carrossel, youtube, youtube-shorts, blog, outra."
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
    capa_url: "capa_url"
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
    unidade: args.frequencia_unidade,
    a_partir_de: args.frequencia_a_partir_de
  };
  if (tipo === "familia" && (pedidaFreq.vezes != null || pedidaFreq.unidade && pedidaFreq.unidade !== "sob-demanda")) {
    throw new Error("Fam\xEDlia \xE9 s\xF3 um agrupamento visual e n\xE3o tem meta. Defina a meta na s\xE9rie.");
  }
  const freq = colunasDaFrequencia(pedidaFreq, {
    vezes: freqAtual.vezes,
    unidade: freqAtual.unidade,
    aPartirDe: freqAtual.a_partir_de
  }, tipo, limiteDaRegra);
  if (freq && "erro" in freq) throw new Error(freq.erro);
  if (freq) Object.assign(patch, freq.colunas);
  else if (!atual && tipo === "quadro" && args.frequencia === void 0) patch.frequencia_recomendada = "Sob demanda";
  else if (tipo === "familia" && !atual) Object.assign(patch, { frequencia_recomendada: null });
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
  return {
    tipo: tipoDaSerie(id, lista),
    pai: row.parent_id ? { id: row.parent_id, nome: lookups.serieName(row.parent_id) } : null,
    quadros: arvore(id, lista, (filhoId, filhos) => ({ id: filhoId, nome: lookups.serieName(filhoId), ...filhos.length ? { quadros: filhos } : {} })).quadros ?? [],
    usa_temporadas: row.usa_temporadas === true,
    frequencia_detalhada: { vezes: freq.vezes, unidade: freq.unidade, a_partir_de: freq.a_partir_de, resumo: freq.resumo },
    acompanhar_continuidade: acompanhaNoGeralDaLinha(row),
    legenda_base: typeof row.legenda_base === "string" && row.legenda_base.trim() ? row.legenda_base : null,
    youtube_titulo_base: typeof row.youtube_titulo_base === "string" && row.youtube_titulo_base.trim() ? row.youtube_titulo_base : null,
    youtube_descricao_base: typeof row.youtube_descricao_base === "string" && row.youtube_descricao_base.trim() ? row.youtube_descricao_base : null
  };
}
var percentualSchema = z3.number().int().min(0).max(100).optional();
function lerProporcao(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value;
  const proporcao = {};
  for (const funcao of FUNCOES2) {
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
  for (const funcao of FUNCOES2) {
    const valor = proporcao[funcao];
    if (valor == null) continue;
    const etapa = FUNIL_DA_FUNCAO[funcao] ?? "fora";
    porEtapa[etapa] = (porEtapa[etapa] ?? 0) + valor;
  }
  return { distribuicao: proporcao, soma: somaDe(proporcao), por_etapa: porEtapa };
}
async function distribuicaoView(session) {
  const { data, error } = await session.client.from("editorial_conta").select("proporcao_funcoes").eq("user_id", session.userId).maybeSingle();
  if (error) return { distribuicao: null, soma: 0, por_etapa: null };
  return viewDaProporcao(lerProporcao(data?.proporcao_funcoes));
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
        limpar: z3.boolean().optional()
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
        nome: z3.string().min(1),
        descricao: z3.string().optional(),
        cor: colorSchema.optional(),
        plataformas: z3.array(pilarPlataformaSchema).optional()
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
        pilar: z3.string().describe("Nome ou id do pilar"),
        nome: z3.string().min(1).optional(),
        descricao: z3.string().optional(),
        cor: colorSchema.optional(),
        ativo: z3.boolean().optional(),
        plataformas: z3.array(pilarPlataformaSchema).optional()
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
      inputSchema: { nome: z3.string().min(1), ...serieFields }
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
        ...row,
        id,
        user_id: session.userId,
        ativa: true
      }, (payload) => session.client.from("series").insert(payload));
      if (args.acompanhar_continuidade !== void 0) await sincronizarAcompanhamentoGeral(session, id, args.acompanhar_continuidade);
      if (args.pilar_principal !== void 0 && args.pilares === void 0) {
        const principal = idDoPilar(lookups, args.pilar_principal);
        await replaceSeriePilares(session, lookups, id, principal ? [principal] : []);
      } else if (args.pilares !== void 0) {
        await replaceSeriePilares(session, lookups, id, args.pilares);
      }
      if (args.hashtags?.length) await mergeSerieHashtags(session, lookups, id, [], args.hashtags);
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
        serie: z3.string().describe("Nome ou id da s\xE9rie"),
        nome: z3.string().min(1).optional(),
        ativa: z3.boolean().optional(),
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
      invalidateLookups();
      return json({
        ...serieView(await fetchSerie(session, id), await loadLookups(session)),
        ...avisos(ignorados),
        ...estrutura.avisos.length ? { avisos_estrutura: estrutura.avisos } : {}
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
var idsSchema = z4.array(z4.string().min(1)).min(1).max(200);
function tabelaAusente2(error, nome) {
  if (!error) return false;
  const message = error.message?.toLowerCase() ?? "";
  return (message.includes("does not exist") || message.includes("schema cache") || message.includes("could not find")) && message.includes(nome);
}
async function carregarTemporadas(session) {
  try {
    const { data } = await readCompat("temporadas", "id, user_id, serie_id, nome, descricao, foco_redes, created_at", (columns) => session.client.from("temporadas").select(columns).eq("user_id", session.userId));
    const linhas = data ?? [];
    const [acompanhamentos, metas] = linhas.length === 0 ? [null, null] : await Promise.all([
      session.client.from("serie_acompanhamento").select("temporada_id, escopo, ativo, ritmo_proprio").eq("user_id", session.userId).eq("escopo", "temporada"),
      session.client.from("serie_meta").select("temporada_id, vezes, unidade, a_partir_de").eq("user_id", session.userId).not("temporada_id", "is", null)
    ]);
    const acomp = !acompanhamentos || acompanhamentos.error ? [] : acompanhamentos.data ?? [];
    const meta = !metas || metas.error ? [] : metas.data ?? [];
    const itens = linhas.map((row) => {
      const onda = ondaDasLinhas(String(row.id), acomp, meta);
      return temporadaDaLinha({
        ...row,
        acompanhar: onda.acompanhar,
        ritmo_proprio: onda.ritmoProprio,
        frequencia_vezes: onda.frequenciaVezes,
        frequencia_unidade: onda.frequenciaUnidade,
        frequencia_a_partir_de: onda.frequenciaAPartirDe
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
    frequencia_vezes: temporada.frequenciaVezes ?? null,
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
  acompanhar: z4.boolean().optional().describe("Liga o acompanhamento isolado desta temporada na Sa\xFAde."),
  ritmo_proprio: z4.boolean().optional().describe("Com meta, a wave anda no pr\xF3prio ritmo e os epis\xF3dios dela saem da conta da s\xE9rie (padr\xE3o: ligado). false mant\xE9m os epis\xF3dios contando tamb\xE9m na s\xE9rie."),
  frequencia_vezes: z4.number().int().min(1).max(60).nullable().optional().describe(
    'Quantidade da meta. null tira a meta. Regra de Ouro: a wave segue o "Limite por s\xE9rie" escolhido no app (Editorial \u203A Rotina de cria\xE7\xE3o; padr\xE3o 1 por semana). Janelas maiores na mesma propor\xE7\xE3o: com limite N, at\xE9 2N a cada 14 dias, 4N por m\xEAs, 8N por bimestre, 13N por trimestre, 26N por semestre'
  ),
  frequencia_unidade: z4.enum(VALORES_UNIDADE).nullable().optional().describe("Per\xEDodo da meta. quinzena = ciclo de 14 dias e exige frequencia_a_partir_de. bimestre, trimestre e semestre s\xE3o blocos fechados a partir de janeiro"),
  frequencia_a_partir_de: z4.string().nullable().optional().describe("Data de in\xEDcio da meta, yyyy-MM-dd")
};
function metaDaOnda(args, atual, limiteDaRegra) {
  const vezes = args.frequencia_vezes === void 0 ? atual?.frequenciaVezes ?? null : args.frequencia_vezes;
  const unidade = args.frequencia_unidade === void 0 ? atual?.frequenciaUnidade ?? null : args.frequencia_unidade;
  const inicio = args.frequencia_a_partir_de === void 0 ? atual?.frequenciaAPartirDe ?? null : args.frequencia_a_partir_de;
  const gravada = frequenciaParaGravar({ vezes, unidade, aPartirDe: inicio, tipo: "temporada", unidadesDaRegra: limiteDaRegra });
  if ("erro" in gravada) throw new Error(gravada.erro);
  return {
    acompanhar: args.acompanhar === void 0 ? atual?.acompanhar === true : args.acompanhar,
    ritmo_proprio: args.ritmo_proprio === void 0 ? atual?.ritmoProprio !== false : args.ritmo_proprio,
    frequencia_vezes: gravada.vezes,
    frequencia_unidade: gravada.unidade,
    frequencia_a_partir_de: gravada.aPartirDe
  };
}
async function gravarOnda(session, temporadaId, serieId, onda) {
  const { acompanhamento, meta } = linhasDaOnda({
    id: temporadaId,
    userId: session.userId,
    serieId,
    acompanhar: onda.acompanhar,
    ritmoProprio: onda.ritmo_proprio,
    frequenciaVezes: onda.frequencia_vezes,
    frequenciaUnidade: onda.frequencia_unidade,
    frequenciaAPartirDe: onda.frequencia_a_partir_de
  });
  const pediu = Boolean(acompanhamento || meta);
  const semColuna = (message = "") => /temporada_id|ritmo_proprio/.test(message) && /does not exist|schema cache|could not find/i.test(message);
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
    const { error } = await session.client.from("serie_meta").insert(meta);
    if (error) throw semColuna(error.message) ? migracao() : new Error(`serie_meta: ${error.message}`);
  }
}
function registerTemporadas(server) {
  server.registerTool(
    "listar_temporadas",
    {
      title: "Listar temporadas",
      description: 'Lista as temporadas de uma s\xE9rie (num quadro, as da s\xE9rie dele), na ordem do app (por nome), com quantos epis\xF3dios cada uma tem. Temporada n\xE3o tem n\xFAmero pr\xF3prio: a ordem \xE9 pelo nome (ex.: "Temporada 1", "Temporada 2").',
      inputSchema: { serie: z4.string().min(1).describe("Nome ou id da s\xE9rie ou do quadro") },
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
        serie: z4.string().min(1).describe("Nome ou id da s\xE9rie ou do quadro"),
        nome: z4.string().min(1),
        descricao: z4.string().nullable().optional(),
        foco_redes: z4.array(z4.string()).optional().describe(`Redes desta temporada. ${FOCO_REDES}`),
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
          frequenciaVezes: onda.frequencia_vezes,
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
        temporada: z4.string().min(1).describe("Id da temporada (ou o nome, junto com serie)"),
        serie: z4.string().optional().describe("Nome ou id da s\xE9rie, para achar a temporada pelo nome"),
        nome: z4.string().min(1).optional(),
        descricao: z4.string().nullable().optional(),
        foco_redes: z4.array(z4.string()).nullable().optional().describe(`Redes desta temporada, ou null para tirar. ${FOCO_REDES}`),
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
      const mexeNaOnda = args.acompanhar !== void 0 || args.ritmo_proprio !== void 0 || args.frequencia_vezes !== void 0 || args.frequencia_unidade !== void 0 || args.frequencia_a_partir_de !== void 0;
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
          frequenciaVezes: onda.frequencia_vezes,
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
        temporada: z4.string().min(1).describe("Id da temporada (ou o nome, junto com serie)"),
        serie: z4.string().optional(),
        mover_para: z4.string().nullable().optional().describe("Id ou nome de outra temporada da mesma s\xE9rie; null ou vazio = sem temporada")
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
        serie: z4.string().min(1).describe("Nome ou id da s\xE9rie (num quadro, vale a s\xE9rie dele)"),
        episodios: idsSchema.optional().describe("Ids dos epis\xF3dios a mover de quadro ou temporada"),
        quadro: z4.string().nullable().optional(),
        temporada: z4.string().nullable().optional(),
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

// src/tools/conteudos.ts
async function ensureReviewStageEnabled(session, status) {
  if (status !== "Revisado") return;
  const { data, error } = await session.client.from("user_preferences").select("value").eq("user_id", session.userId).eq("key", "script_review_stage").maybeSingle();
  if (error) throw error;
  if (data?.value !== "true") throw new Error("Ative a etapa Revisados nas Configura\xE7\xF5es do Content OS.");
}
var statusSchema = z5.enum(CONTENT_STATUSES);
var dateSchema4 = z5.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");
var timeSchema3 = z5.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM");
var janelaSchema2 = z5.enum(JANELAS);
var energiaSchema = z5.enum(["baixa", "m\xE9dia", "alta"]);
var idsSchema2 = z5.array(z5.string().min(1)).min(1).max(50);
var livrosSchema = z5.array(z5.string().min(1)).max(20);
var funcaoSchema = z5.enum([...FUNCOES2, "da_serie", "nenhuma"]).describe(
  'Fun\xE7\xE3o editorial (antigo funil): atrair e converter = topo; aprofundar e comunidade = meio; acao = fundo; reter fica fora do funil. "da_serie" herda a fun\xE7\xE3o padr\xE3o da s\xE9rie; "nenhuma" marca sem fun\xE7\xE3o.'
);
var LIST_COLUMNS = `writing_mode, temporada_id, ordem_episodio, ${CONTENT_LIST_COLUMNS}`;
var temporadaSchema = z5.string().nullable().optional().describe(
  "Id ou nome da temporada da s\xE9rie do conte\xFAdo (num quadro, as da s\xE9rie dele). null ou vazio tira da temporada"
);
var ordemEpisodioSchema = z5.number().int().min(1).nullable().optional().describe(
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
        status: z5.array(statusSchema).optional().describe("Filtra por status. Vazio = todos."),
        onde: z5.enum(["ativos", "arquivados", "lixeira"]).default("ativos"),
        pilar: z5.string().optional().describe("Nome ou id do pilar"),
        serie: z5.string().optional().describe("Nome ou id da s\xE9rie"),
        tema: z5.string().optional().describe("Nome ou id do tema, ex.: Halloween"),
        temporada: z5.string().optional().describe("Id ou nome da temporada (pelo nome, informe tamb\xE9m a s\xE9rie)"),
        busca: z5.string().optional().describe("Procura no t\xEDtulo e nas notas"),
        publicacao_de: dateSchema4.optional().describe("Data de publica\xE7\xE3o a partir de"),
        publicacao_ate: dateSchema4.optional().describe("Data de publica\xE7\xE3o at\xE9"),
        ordem: z5.enum(["recentes", "antigos", "titulo", "publicacao", "episodio"]).default("recentes").describe(
          "episodio = ordem manual da s\xE9rie (ordem_episodio; sem posi\xE7\xE3o vai para o fim)"
        ),
        limite: z5.number().int().min(1).max(100).default(30),
        pagina: z5.number().int().min(1).default(1)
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
        const busca = args.busca ? sanitizeSearch(args.busca) : "";
        if (busca) query = query.or(`title.ilike.%${busca}%,notes.ilike.%${busca}%`);
        if (args.publicacao_de) query = query.gte("publish_date", args.publicacao_de);
        if (args.publicacao_ate) query = query.lte("publish_date", args.publicacao_ate);
        return query.order(column, { ascending, nullsFirst: false }).range(from, from + args.limite - 1);
      });
      const loaded = result.data ?? [];
      const comTema = await anexarTemas(session, loaded);
      return json({
        total: result.count ?? loaded.length,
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
        id: z5.string().min(1),
        roteiro_formato: z5.enum(["texto", "html"]).default("texto")
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      const [loaded] = await fetchContents(session, [args.id]);
      const comTema = await anexarTemas(session, [loaded]);
      const detail = contentDetail(comTema.rows[0], await loadLookups(session), args.roteiro_formato, (await carregarTemporadas(session)).itens);
      return json(comTema.ausente ? { ...detail, colunas_ausentes_no_banco: ["temas"] } : detail);
    })
  );
  const createShape = {
    titulo: z5.string().min(1),
    notas: z5.string().optional().describe("Observa\xE7\xF5es livres. Numa ideia, \xE9 o corpo da ideia."),
    pilar: z5.string().optional().describe("Nome ou id do pilar"),
    serie: z5.string().optional().describe("Nome ou id da s\xE9rie"),
    biblioteca_item_id: z5.string().optional().describe("Livro de origem. Tamb\xE9m entra em livro_ids."),
    livro_ids: livrosSchema.optional().describe("V\xE1rios livros ou itens da biblioteca neste roteiro"),
    tags: z5.array(z5.string()).optional().describe("Compatibilidade: gravar e editar ficam como marca de produ\xE7\xE3o; o resto vira tema. Prefira temas."),
    temas: z5.array(z5.string().min(1)).max(20).optional().describe(
      "Nomes ou ids. Nome novo cria o tema. Tema \xE9 o jeito de agrupar roteiros (ex.: Halloween), com ou sem s\xE9rie; n\xE3o \xE9 s\xE9rie, pilar nem fun\xE7\xE3o."
    ),
    funcao: funcaoSchema.optional().describe("Se n\xE3o vier: herda da s\xE9rie quando ela tem fun\xE7\xE3o padr\xE3o"),
    conta_na_grade: z5.boolean().optional().describe("false tira o roteiro da grade. Padr\xE3o: fora para Stories, Live e fun\xE7\xE3o reter"),
    legenda_base: z5.string().nullable().optional().describe("Legenda compartilhada, at\xE9 cada rede adaptar a pr\xF3pria"),
    link: z5.string().nullable().optional(),
    notas_de_escrita: z5.string().optional(),
    data_publicacao: dateSchema4.nullable().optional(),
    hora_publicacao: timeSchema3.nullable().optional().describe("Hora exata. Ganha da janela se as duas vierem"),
    janela: janelaSchema2.nullable().optional().describe("manha = 09:00, tarde = 14:00, noite = 20:00"),
    data_gravacao: dateSchema4.nullable().optional(),
    hora_gravacao: timeSchema3.nullable().optional(),
    temporada: temporadaSchema,
    ordem_episodio: ordemEpisodioSchema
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
    if (!pilarId && serie?.serie_pilares?.length) pilarId = serie.serie_pilares[0].pilar_id;
    const formato = input.formato?.trim() || primeiroFormato(serie?.formato_visual_padrao);
    const herdada = funcaoHerdavel2(serie);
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
      status: input.status,
      series_id: serieId,
      slot_type: serie?.slot_padrao ?? null,
      pilar_id: pilarId,
      ...pilarOrigem ? { pilar_origem: pilarOrigem } : {},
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
      legenda_base: input.legenda_base ?? null,
      ...modeloYoutube.titulo ? { youtube_titulo: modeloYoutube.titulo } : {},
      ...modeloYoutube.descricao ? { youtube_descricao: modeloYoutube.descricao } : {},
      ...temporadaId ? { temporada_id: temporadaId } : {},
      ...input.ordem_episodio != null ? { ordem_episodio: input.ordem_episodio } : {},
      created_at: now,
      status_entered_at: now,
      updated_at: now
    }, (row2) => session.client.from("contents").insert(row2));
    if (temasPedidos) {
      const gravados = await gravarTemasDoConteudo(session, id, temasPedidos);
      if (gravados.ausente) omitidas.push("temas");
    }
    const [row] = await fetchContents(session, [id]);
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
        roteiro: z5.string().optional(),
        formato: z5.string().optional().describe(FORMATO_DESCRICAO),
        energia: energiaSchema.optional(),
        referencias: z5.string().optional()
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
        id: z5.string().min(1),
        titulo: z5.string().min(1).optional(),
        roteiro: z5.string().optional().describe("Texto do roteiro. Roteiro em modo Carrossel n\xE3o aceita: as telas s\xE3o editadas no app. YouTube longo em blocos usa blocos_youtube."),
        blocos_youtube: z5.array(z5.object({
          id: z5.string().optional(),
          nome: z5.string(),
          roteiro: z5.string(),
          referencias: z5.string()
        })).optional().describe("Blocos do YouTube longo: nome, roteiro em HTML e refer\xEAncias de imagem, som e v\xEDdeo. Substitui os blocos e reescreve o texto corrido."),
        modo_roteiro: z5.enum(["substituir", "acrescentar"]).default("substituir"),
        notas: z5.string().optional(),
        notas_de_escrita: z5.string().optional(),
        referencias: z5.string().optional(),
        pilar: z5.string().nullable().optional(),
        serie: z5.string().nullable().optional(),
        formato: z5.string().nullable().optional().describe(FORMATO_DESCRICAO),
        energia: energiaSchema.nullable().optional(),
        funcao: funcaoSchema.nullable().optional(),
        conta_na_grade: z5.boolean().optional().describe("Se a pe\xE7a conta na grade de frequ\xEAncia"),
        tags: z5.array(z5.string()).optional().describe("Compatibilidade: gravar e editar ficam como marca de produ\xE7\xE3o; o resto vira tema. Os temas vindos daqui somam aos atuais. Prefira temas."),
        temas: z5.array(z5.string().min(1)).max(20).optional().describe("Substitui os temas. Lista vazia tira todos. Nome novo cria o tema"),
        link: z5.string().nullable().optional(),
        data_publicacao: dateSchema4.nullable().optional(),
        hora_publicacao: timeSchema3.nullable().optional(),
        janela: janelaSchema2.nullable().optional().describe("manha, tarde ou noite. null limpa a hora se hora_publicacao n\xE3o vier"),
        data_gravacao: dateSchema4.nullable().optional(),
        hora_gravacao: timeSchema3.nullable().optional(),
        gravado: z5.boolean().optional().describe("true marca como gravado agora; false desfaz"),
        biblioteca_item_id: z5.string().nullable().optional(),
        livro_ids: livrosSchema.optional().describe("Substitui a lista de livros. O primeiro vira a origem antiga, se ela n\xE3o for enviada junto"),
        legenda_base: z5.string().nullable().optional(),
        temporada: temporadaSchema,
        ordem_episodio: ordemEpisodioSchema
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
      if (args.pilar !== void 0) patch.pilar_id = resolvePilar(lookups, args.pilar ?? "");
      if (args.serie !== void 0) patch.series_id = resolveSerie(lookups, args.serie ?? "");
      if (args.formato !== void 0) patch.formato_visual = args.formato || null;
      if (args.funcao !== void 0) Object.assign(patch, funcaoColumns(args.funcao));
      if (args.conta_na_grade !== void 0) {
        patch.conta_na_grade = args.conta_na_grade;
      } else if (args.formato !== void 0 || args.funcao !== void 0) {
        const next = { ...current, ...patch };
        patch.conta_na_grade = contaNaGradePadrao(next.formato_visual, funcaoEfetiva(next, lookups).funcao);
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
      if (Object.keys(patch).length === 0 && temasPedidos === void 0) throw new Error("Nenhum campo para atualizar.");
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
          if (row.funcao_origem === "herdada") {
            patch.funcao = funcaoHerdavelNaCadeia(
              typeof row.series_id === "string" ? row.series_id : null,
              lookups.series
            );
          }
          patch.classificacao_congelada_em = now;
        }
        if (args.status !== "Publicado" && row.posted_at) patch.posted_at = null;
        if (statusRank(args.status) < statusRank("Edi\xE7\xE3o") && row.recorded_at) patch.recorded_at = null;
        await updateContent(session, row.id, patch);
        if (statusRank(args.status) < statusRank("Edi\xE7\xE3o")) {
          const desmarcado = await session.client.from("recording_block_contents").update({ gravado: false }).eq("content_id", row.id);
          const message = desmarcado.error?.message ?? "";
          if (desmarcado.error && !/recording_block_contents|schema cache|does not exist/i.test(message)) {
            throw new Error(`desmarcar grava\xE7\xE3o: ${message}`);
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
      inputSchema: { ids: idsSchema2, desfazer: z5.boolean().default(false) }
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
      inputSchema: { ids: idsSchema2, restaurar: z5.boolean().default(false) },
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

// src/tools/estrutura.ts
import { z as z6 } from "zod";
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
      faixas_formato: row.faixas_formato ?? null
    }))
  };
}
function estruturaDaSerieView(row, series, temporadas, lookups) {
  const id = String(row.id);
  const tipo = tipoDaSerie(id, series);
  const freq = frequenciaDaLinha(row);
  const escopo = escopoDe(id, series);
  const quadros = arvore(id, series, (filhoId, filhos) => ({
    id: filhoId,
    nome: lookups.serieName(filhoId),
    ativa: series.find((item) => item.id === filhoId)?.ativa !== false,
    ...filhos.length ? { quadros: filhos } : {},
    ...(series.find((item) => item.id === filhoId)?.focoRedes.length ?? 0) > 0 ? { foco_redes: series.find((item) => item.id === filhoId)?.focoRedes ?? [] } : {}
  })).quadros ?? [];
  return {
    tipo,
    pai: row.parent_id ? { id: row.parent_id, nome: lookups.serieName(row.parent_id) } : null,
    quadros,
    usa_temporadas: row.usa_temporadas === true,
    temporadas: escopo ? temporadasDoEscopo(escopo.id, temporadas).map((item) => ({
      id: item.id,
      nome: item.nome,
      descricao: item.descricao ?? null,
      foco_redes: item.focoRedes ?? [],
      acompanhar: item.acompanhar === true,
      frequencia_vezes: item.frequenciaVezes ?? null,
      frequencia_unidade: item.frequenciaUnidade ?? null,
      frequencia_a_partir_de: item.frequenciaAPartirDe ?? null,
      ...escopo.id !== id ? { da_serie: escopo.name } : {}
    })) : [],
    frequencia_detalhada: { vezes: freq.vezes, unidade: freq.unidade, a_partir_de: freq.a_partir_de, resumo: freq.resumo },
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
        secoes: z6.array(z6.enum(["voz", "pilares", "series", "temas", "opcoes", "funcoes", "plataformas", "regras", "ajustes"])).optional().describe("Vazio = tudo"),
        incluir_inativos: z6.boolean().default(false).describe("Mostra tamb\xE9m pilares e s\xE9ries desligados")
      },
      annotations: { readOnlyHint: true }
    },
    tool(async (args, session) => {
      const want = new Set(args.secoes?.length ? args.secoes : ["voz", "pilares", "series", "temas", "opcoes", "funcoes", "plataformas", "regras", "ajustes"]);
      const lookups = await loadLookups(session);
      const { client, userId } = session;
      const result = {};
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
        const arvoreSeries = lookups.series.map(serieDaLinha);
        const temporadas = await carregarTemporadas(session);
        if (temporadas.ausente) result.temporadas_ausentes_no_banco = true;
        result.series = lookups.series.filter((s) => args.incluir_inativos || s.ativa !== false).map((s) => ({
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
          ...estruturaDaSerieView(s, arvoreSeries, temporadas.itens, lookups)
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
          funcoes: FUNCOES2
        };
      }
      if (want.has("funcoes")) {
        result.funcoes = {
          opcoes: FUNCOES2.map((f) => ({ funcao: f, rotulo: FUNCAO_LABELS[f], etapa_funil: FUNIL_DA_FUNCAO[f] ?? "fora" })),
          ...await distribuicaoView(session)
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
      if (want.has("ajustes")) {
        const faixasColunas = "limite_semanal, minimo_semanal, maximo_semanal, gravacao_minimo_semanal, gravacao_meta_semanal, gravacao_maximo_semanal";
        const contaLida = await readCompat(
          "ajustes editoriais",
          `rede_referencia_id, reserva_prontos, publico_linguagem, hashtags_fora_series, ${faixasColunas}`,
          (columns) => client.from("editorial_conta").select(columns).eq("user_id", userId).maybeSingle()
        );
        const conta = contaLida.data ?? null;
        const vigencias = await lerComColunasOpcionais("vig\xEAncias editoriais", `vigente_desde, ${faixasColunas}`, (columns) => client.from("editorial_vigencia").select(columns).eq("user_id", userId).order("vigente_desde"));
        const metas = await lerComColunasOpcionais(
          "metas das contas",
          "platform_id, vigente_desde, limite_semanal, minimo_semanal, maximo_semanal, parcelas_formato, faixas_formato",
          (columns) => client.from("editorial_conta_meta").select(columns).eq("user_id", userId).order("vigente_desde")
        );
        const destinos = check("destinos padr\xE3o", await client.from("editorial_destino_padrao").select("platform_id").eq("user_id", userId)) ?? [];
        const hoje = today2();
        const vigente = (vigencias.linhas ?? []).filter((row) => typeof row.vigente_desde === "string" && row.vigente_desde <= hoje).at(-1) ?? conta;
        const omitidas = [...contaLida.omitidas, ...vigencias.omitidas, ...metas.omitidas];
        result.ajustes = {
          rede_de_referencia: typeof conta?.rede_referencia_id === "string" && conta.rede_referencia_id ? lookups.platformName(conta.rede_referencia_id) : null,
          destinos_padrao: destinos.map((row) => lookups.platformName(row.platform_id)),
          distribuicao_funcoes: (await distribuicaoView(session)).distribuicao,
          estoque_desejado: typeof conta?.reserva_prontos === "number" ? conta.reserva_prontos : null,
          publico_linguagem: typeof conta?.publico_linguagem === "string" && conta.publico_linguagem.trim() ? conta.publico_linguagem.trim() : null,
          hashtags_fora_series: typeof conta?.hashtags_fora_series === "string" && conta.hashtags_fora_series.trim() ? conta.hashtags_fora_series.trim() : null,
          faixas: descreverFaixas(vigente, metas.linhas ?? [], lookups, hoje),
          ...omitidas.length > 0 ? { faixas_colunas_ausentes: omitidas } : {}
        };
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
      const rows = check("conte\xFAdos", await session.client.from("contents").select("id, title, status, publish_date, publish_time, recording_date, posted_at, pilar_id, series_id, funcao, funcao_origem, classificacao_congelada_em").eq("user_id", session.userId).is("deleted_at", null).is("archived_at", null).limit(2e3)) ?? [];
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
      const porFuncao = { ...Object.fromEntries(FUNCOES2.map((f) => [f, 0])), sem_funcao: 0 };
      for (const row of rows) {
        if (naoPostado(row)) continue;
        const dia2 = String(row.posted_at ?? row.publish_date ?? "").slice(0, 10);
        if (!dia2 || dia2 < desde || dia2 > hoje) continue;
        const { funcao } = funcaoEfetiva(row, lookups);
        porFuncao[funcao ?? "sem_funcao"] += 1;
      }
      return json({
        hoje,
        por_etapa: porEtapa,
        postados_por_funcao_28_dias: porFuncao,
        proximos_7_dias: rows.filter((row) => row.publish_date && row.publish_date >= hoje && row.publish_date <= fimSemana).sort((a, b) => String(a.publish_date).localeCompare(String(b.publish_date))).map(brief),
        gravacoes_proximos_7_dias: rows.filter((row) => row.recording_date && row.recording_date >= hoje && row.recording_date <= fimSemana).map((row) => ({ id: row.id, titulo: row.title, data: row.recording_date })),
        atrasados: rows.filter((row) => row.publish_date && row.publish_date < hoje && naoPostado(row)).sort((a, b) => String(a.publish_date).localeCompare(String(b.publish_date))).map(brief)
      });
    })
  );
}

// src/server.ts
function createServer() {
  const server = new McpServer(
    { name: "content-os", version: "0.1.0" },
    {
      instructions: "Ferramentas do Content OS, o planejador de conte\xFAdo da criadora. O fluxo de um conte\xFAdo \xE9 Ideia \u2192 Roteiro \u2192 Revisado (quando ativado) \u2192 Produ\xE7\xE3o \u2192 Edi\xE7\xE3o \u2192 Publicado. Antes de escrever roteiros, leia ver_estrutura_editorial para seguir o DNA da voz, os pilares, as s\xE9ries e as op\xE7\xF5es de formato, janela e energia. A fun\xE7\xE3o editorial \xE9 atrair, converter, aprofundar, comunidade, acao ou reter. Origem herdada l\xEA a fun\xE7\xE3o da s\xE9rie at\xE9 a primeira publica\xE7\xE3o, que congela a classifica\xE7\xE3o. Stories, Live e a fun\xE7\xE3o reter ficam fora da grade, salvo conta_na_grade expl\xEDcito. Um roteiro pode citar v\xE1rios itens da biblioteca em livro_ids e v\xE1rios temas leves (ex.: Halloween), que n\xE3o s\xE3o s\xE9rie nem pilar. Janela manha, tarde ou noite define 09:00, 14:00 ou 20:00; a hora expl\xEDcita ganha. A grava\xE7\xE3o tem data e hora. Post-its de planejamento v\xEAm antes da ideia e n\xE3o mudam o status do roteiro. A ficha da biblioteca (editora, indica\xE7\xE3o, tags) fica em ver_item_biblioteca e em ficha ao criar ou atualizar. Eventos guardam aviso_dias, de 0 a 120. S\xE9ries se organizam em fam\xEDlia > s\xE9rie > quadro; temporadas ficam na s\xE9rie e valem para os quadros dela. Para mover epis\xF3dios entre quadros ou temporadas, ou mudar a ordem, use mover_episodios (tudo ou nada). Pilares, s\xE9ries, temas e plataformas aceitam nome ou id. Datas no formato AAAA-MM-DD, horas HH:MM, fuso de S\xE3o Paulo."
    }
  );
  registerEstrutura(server);
  registerEditorial(server);
  registerTemporadas(server);
  registerConteudos(server);
  registerAgenda(server);
  registerBiblioteca(server);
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
