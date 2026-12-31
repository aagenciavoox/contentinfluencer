import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// ============================================================================
// 1. Carregamento e validação de JSON Schemas Draft 2020-12 (zero dependências)
// ============================================================================

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function loadSchemas(schemaDir) {
  const files = [
    'common.schema.json',
    'catalog-item.schema.json',
    'reading-cycle.schema.json',
    'progress-event.schema.json',
    'sync-changes.schema.json',
    'webhook-notice.schema.json',
  ];
  const registry = new Map();
  for (const file of files) {
    const parsed = JSON.parse(readFileSync(join(schemaDir, file), 'utf8'));
    registry.set(file, parsed);
    if (parsed.$id) registry.set(parsed.$id, parsed);
  }
  return registry;
}

function resolveRef(ref, currentFile, registry) {
  const [filePart, pointerPart] = ref.split('#');
  const targetFile = filePart || currentFile;
  const root = registry.get(targetFile);
  if (!root) throw new Error(`Schema não encontrado para $ref: ${ref}`);
  if (!pointerPart) return { schema: root, file: targetFile };
  const segments = pointerPart.split('/').filter(Boolean);
  let node = root;
  for (const seg of segments) {
    node = node?.[seg];
    if (node === undefined) throw new Error(`Ponteiro inválido em $ref: ${ref}`);
  }
  return { schema: node, file: targetFile };
}

function matchesType(expectedType, value) {
  if (expectedType === 'null') return value === null;
  if (expectedType === 'array') return Array.isArray(value);
  if (expectedType === 'object') return typeof value === 'object' && value !== null && !Array.isArray(value);
  if (expectedType === 'integer') return typeof value === 'number' && Number.isInteger(value);
  if (expectedType === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === expectedType;
}

function validateFormat(format, value) {
  if (typeof value !== 'string') return true;
  if (format === 'uuid') return UUID_RE.test(value);
  if (format === 'date') return DATE_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
  if (format === 'date-time') return DATETIME_RE.test(value) && !Number.isNaN(Date.parse(value));
  if (format === 'uri') {
    try {
      const u = new URL(value);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  }
  return true;
}

export function validateAgainstSchema(schemaFile, value, registry, pointer = '', rootSchema = null) {
  const errors = [];
  const initialSchema = rootSchema ?? registry.get(schemaFile);
  if (!initialSchema) throw new Error(`Schema ausente: ${schemaFile}`);

  function check(schema, val, path, currentFile) {
    if (schema.$ref) {
      const resolved = resolveRef(schema.$ref, currentFile, registry);
      check(resolved.schema, val, path, resolved.file);
      return;
    }

    if (schema.oneOf) {
      let validCount = 0;
      const subErrors = [];
      for (const branch of schema.oneOf) {
        const branchErrors = validateAgainstSchema(currentFile, val, registry, path, branch);
        if (branchErrors.length === 0) validCount += 1;
        else subErrors.push(...branchErrors);
      }
      if (validCount !== 1) {
        errors.push(`${path || '$'}: esperado casar exatamente 1 branch de oneOf (casou ${validCount}; detalhes: ${subErrors.join(' | ') || 'n/a'})`);
      }
      return;
    }

    if (schema.type !== undefined) {
      const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
      if (!allowed.some(t => matchesType(t, val))) {
        errors.push(`${path || '$'}: tipo inválido (recebido ${val === null ? 'null' : Array.isArray(val) ? 'array' : typeof val}, esperado ${allowed.join('|')})`);
        return;
      }
    }

    if (schema.const !== undefined && val !== schema.const) {
      errors.push(`${path || '$'}: valor deve ser exatamente ${JSON.stringify(schema.const)}, recebido ${JSON.stringify(val)}`);
    }

    if (schema.enum && !schema.enum.includes(val)) {
      errors.push(`${path || '$'}: valor ${JSON.stringify(val)} fora do enum ${JSON.stringify(schema.enum)}`);
    }

    if (typeof val === 'string') {
      if (schema.minLength !== undefined && val.length < schema.minLength) {
        errors.push(`${path || '$'}: comprimento mínimo ${schema.minLength}`);
      }
      if (schema.maxLength !== undefined && val.length > schema.maxLength) {
        errors.push(`${path || '$'}: comprimento máximo ${schema.maxLength}`);
      }
      if (schema.pattern && !new RegExp(schema.pattern).test(val)) {
        errors.push(`${path || '$'}: não atende pattern ${schema.pattern}`);
      }
      if (schema.format && !validateFormat(schema.format, val)) {
        errors.push(`${path || '$'}: formato inválido para ${schema.format} (${val})`);
      }
    }

    if (typeof val === 'number') {
      if (schema.minimum !== undefined && val < schema.minimum) {
        errors.push(`${path || '$'}: valor ${val} menor que mínimo ${schema.minimum}`);
      }
      if (schema.maximum !== undefined && val > schema.maximum) {
        errors.push(`${path || '$'}: valor ${val} maior que máximo ${schema.maximum}`);
      }
      if (schema.multipleOf !== undefined) {
        const ratio = val / schema.multipleOf;
        if (Math.abs(ratio - Math.round(ratio)) > 1e-9) {
          errors.push(`${path || '$'}: valor ${val} não é múltiplo de ${schema.multipleOf}`);
        }
      }
    }

    if (Array.isArray(val)) {
      if (schema.minItems !== undefined && val.length < schema.minItems) {
        errors.push(`${path || '$'}: mínimo de ${schema.minItems} itens`);
      }
      if (schema.maxItems !== undefined && val.length > schema.maxItems) {
        errors.push(`${path || '$'}: máximo de ${schema.maxItems} itens`);
      }
      if (schema.items) {
        val.forEach((item, idx) => check(schema.items, item, `${path}[${idx}]`, currentFile));
      }
    }

    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      if (schema.required) {
        for (const reqKey of schema.required) {
          if (!(reqKey in val)) {
            errors.push(`${path || '$'}: campo obrigatório ausente: ${reqKey}`);
          }
        }
      }
      if (schema.additionalProperties === false && schema.properties) {
        for (const key of Object.keys(val)) {
          if (!(key in schema.properties)) {
            errors.push(`${path || '$'}: campo não permitido (allowlist violada): ${key}`);
          }
        }
      }
      if (schema.properties) {
        for (const [key, propSchema] of Object.entries(schema.properties)) {
          if (key in val) {
            check(propSchema, val[key], path ? `${path}.${key}` : key, currentFile);
          }
        }
      }
    }
  }

  check(initialSchema, value, pointer, schemaFile);
  return errors;
}

// ============================================================================
// 2. Avaliação literária de 6 critérios (preservando 0 vs null e média exata)
// ============================================================================

export const RATING_CRITERIA_KEYS = [
  'personagens',
  'escrita',
  'cenario',
  'divertimento',
  'envolvimento',
  'plot',
];

export function buildLiteraryRating({ criteria = null, legacyRating = null, updatedAt = null }) {
  const normalized = {};
  const filledValues = [];

  for (const key of RATING_CRITERIA_KEYS) {
    const raw = criteria && Object.prototype.hasOwnProperty.call(criteria, key) ? criteria[key] : null;
    if (raw === null || raw === undefined) {
      normalized[key] = null;
      continue;
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 5 || Math.abs(raw * 2 - Math.round(raw * 2)) > 1e-9) {
      throw new Error(`Critério "${key}" inválido: ${raw}`);
    }
    normalized[key] = raw;
    filledValues.push(raw);
  }

  if (filledValues.length > 0) {
    const exactMean = Number((filledValues.reduce((acc, v) => acc + v, 0) / filledValues.length).toFixed(4));
    let resolvedLegacy = null;
    if (legacyRating !== null && legacyRating !== undefined) {
      if (!Number.isInteger(legacyRating) || legacyRating < 1 || legacyRating > 5) {
        throw new Error(`rating_legacy inválido (escala 1..5): ${legacyRating}`);
      }
      resolvedLegacy = legacyRating;
    } else if (exactMean >= 0.5) {
      resolvedLegacy = Math.min(5, Math.max(1, Math.round(exactMean)));
    }
    return {
      rating_schema_version: '1.0',
      rating_scale_max: 5,
      rating_method: 'criteria',
      rating_criteria: normalized,
      rating_mean: exactMean,
      rating_legacy: resolvedLegacy,
      rating_updated_at: updatedAt,
    };
  }

  if (legacyRating !== null && legacyRating !== undefined) {
    if (!Number.isInteger(legacyRating) || legacyRating < 1 || legacyRating > 5) {
      throw new Error(`rating_legacy inválido (escala 1..5): ${legacyRating}`);
    }
    return {
      rating_schema_version: '1.0',
      rating_scale_max: 5,
      rating_method: 'direct',
      rating_criteria: normalized, // todos explicitamente null — nunca preenchidos pela nota geral
      rating_mean: null,
      rating_legacy: legacyRating,
      rating_updated_at: updatedAt,
    };
  }

  return {
    rating_schema_version: '1.0',
    rating_scale_max: 5,
    rating_method: 'none',
    rating_criteria: normalized,
    rating_mean: null,
    rating_legacy: null,
    rating_updated_at: null,
  };
}

// ============================================================================
// 3. Reconciliação de cálculo diário, correções retroativas e tombstones
// ============================================================================

export function applySyncAndComputeDailyStats(changeBatches) {
  const cyclesById = new Map();
  const eventsById = new Map();

  for (const batch of changeBatches) {
    for (const change of batch) {
      if (change.entity === 'reading_cycle') {
        const prev = cyclesById.get(change.payload.reading_id);
        if (!prev || change.payload.revision >= prev.revision) {
          cyclesById.set(change.payload.reading_id, change.payload);
        }
      } else if (change.entity === 'progress_event') {
        const prev = eventsById.get(change.payload.event_id);
        if (!prev || change.payload.revision >= prev.revision) {
          eventsById.set(change.payload.event_id, change.payload);
        }
      }
    }
  }

  // Filtra eventos ativos pertencentes a ciclos não excluídos
  const activeEventsByCycle = new Map();
  for (const ev of eventsById.values()) {
    const cycle = cyclesById.get(ev.reading_id);
    if (ev.deleted_at !== null) continue;
    if (cycle && cycle.deleted_at !== null) continue;
    const list = activeEventsByCycle.get(ev.reading_id) ?? [];
    list.push(ev);
    activeEventsByCycle.set(ev.reading_id, list);
  }

  // Agrega por dia civil real (`local_date`) e unidade, sem nunca somar posições acumuladas
  const byDay = {};
  const byCycleTotal = {};

  for (const [readingId, events] of activeEventsByCycle.entries()) {
    // Ordena cronologicamente para derivar avanço real entre posições sem dupla contagem
    events.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.event_id.localeCompare(b.event_id));
    const lastPosByUnit = new Map();

    for (const ev of events) {
      const prevPos = lastPosByUnit.has(ev.unit) ? lastPosByUnit.get(ev.unit) : (ev.previous_position ?? 0);
      const effectiveDelta = ev.position - prevPos;
      lastPosByUnit.set(ev.unit, ev.position);

      if (!byDay[ev.local_date]) {
        byDay[ev.local_date] = { pages: 0, chapters: 0, percent: 0, seconds: 0, duration_seconds: 0 };
      }
      byDay[ev.local_date][ev.unit] += effectiveDelta;
      if (typeof ev.duration_seconds === 'number') {
        byDay[ev.local_date].duration_seconds += ev.duration_seconds;
      }

      if (!byCycleTotal[readingId]) {
        byCycleTotal[readingId] = { pages: 0, chapters: 0, percent: 0, seconds: 0, duration_seconds: 0 };
      }
      byCycleTotal[readingId][ev.unit] += effectiveDelta;
      if (typeof ev.duration_seconds === 'number') {
        byCycleTotal[readingId].duration_seconds += ev.duration_seconds;
      }
    }
  }

  return { cyclesById, eventsById, byDay, byCycleTotal };
}

// ============================================================================
// 4. Cursor opaco scoped à conexão/conta + barreira de commits concorrentes
// ============================================================================

export function encodeCursor(secret, payload) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(`v1.${encoded}`).digest('base64url');
  return `v1.${encoded}.${sig}`;
}

export function decodeCursor(secret, cursor, expectedConnectionId, expectedUserId) {
  const parts = String(cursor).split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    throw Object.assign(new Error('Cursor malformado'), { code: 'INVALID_CURSOR', status: 400 });
  }
  const expectedSig = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest('base64url');
  const left = Buffer.from(parts[2]);
  const right = Buffer.from(expectedSig);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    throw Object.assign(new Error('Assinatura de cursor inválida'), { code: 'INVALID_CURSOR', status: 400 });
  }
  const parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (parsed.connection_id !== expectedConnectionId || parsed.user_id !== expectedUserId) {
    throw Object.assign(new Error('Cursor pertence a outra conexão ou conta'), { code: 'INVALID_CURSOR', status: 403 });
  }
  return parsed;
}

const BIBLIOGRAPHIC_TYPES = new Set(['livro', 'quadrinho', 'manga']);

export function pullConcurrentSafeChanges(records, options) {
  const {
    secret,
    connectionId,
    userId,
    linkedOnly = true,
    shareUnlinkedConsent = false,
    activeMinTxid,
    cursor = null,
    resync = false,
    limit = 100,
  } = options;

  if (!linkedOnly && !shareUnlinkedConsent) {
    throw Object.assign(
      new Error('Compartilhamento de leituras não vinculadas requer consentimento explícito.'),
      { code: 'UNLINKED_CONSENT_REQUIRED', status: 403 },
    );
  }

  let afterTxid = 0;
  let afterSeq = 0;
  if (cursor && !resync) {
    const parsed = decodeCursor(secret, cursor, connectionId, userId);
    afterTxid = parsed.txid;
    afterSeq = parsed.seq;
  }

  const eligible = records
    .filter(rec => rec.user_id === userId)
    .filter(rec => BIBLIOGRAPHIC_TYPES.has(rec.payload.item_type))
    .filter(rec => !linkedOnly || rec.payload.folbit_work_id !== null)
    // Barreira contra commits concorrentes (equivalente a commit_txid < pg_snapshot_xmin)
    .filter(rec => rec.commit_txid < activeMinTxid)
    .filter(rec => rec.commit_txid > afterTxid || (rec.commit_txid === afterTxid && rec.sync_seq > afterSeq))
    .sort((a, b) => (a.commit_txid - b.commit_txid) || (a.sync_seq - b.sync_seq));

  const slice = eligible.slice(0, limit);
  const hasMore = eligible.length > limit;
  const last = slice.at(-1);

  return {
    schema_version: '1.0',
    connection_id: connectionId,
    linked_only: linkedOnly,
    resync_required: false,
    changes: slice.map(({ sync_seq, entity, action, payload }) => ({ sync_seq, entity, action, payload })),
    page: {
      next_cursor: last
        ? encodeCursor(secret, { connection_id: connectionId, user_id: userId, txid: last.commit_txid, seq: last.sync_seq })
        : cursor,
      has_more: hasMore,
    },
  };
}

// ============================================================================
// 5. Reconciliação de livros legados (ISBN-10↔13, edições distintas, sem ISBN)
// ============================================================================

export function normalizeIsbn(raw) {
  if (!raw) return null;
  const cleaned = String(raw).toUpperCase().replace(/[^0-9X]/g, '');
  if (cleaned.length === 13 && /^\d{13}$/.test(cleaned)) return cleaned;
  if (cleaned.length === 10 && /^\d{9}[\dX]$/.test(cleaned)) {
    const core = `978${cleaned.slice(0, 9)}`;
    let sum = 0;
    for (let i = 0; i < 12; i += 1) {
      sum += Number(core[i]) * (i % 2 === 0 ? 1 : 3);
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    return `${core}${checkDigit}`;
  }
  return null;
}

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenJaccard(a, b) {
  const setA = new Set(normalizeText(a).split(' ').filter(t => t.length > 1));
  const setB = new Set(normalizeText(b).split(' ').filter(t => t.length > 1));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  return intersection / (setA.size + setB.size - intersection);
}

export function reconcileBookCandidates(criakiBook, folbitEditions) {
  const bookIsbn13 = normalizeIsbn(criakiBook.isbn);
  const bookTitleBase = normalizeText(String(criakiBook.title ?? '').split(':')[0]);
  const bookAuthor = normalizeText(criakiBook.author);

  const candidates = [];
  for (const ed of folbitEditions) {
    const edIsbn13 = normalizeIsbn(ed.isbn13 ?? ed.isbn10);
    const edTitleBase = normalizeText(String(ed.title ?? '').split(':')[0]);
    const primaryAuthors = (ed.authors ?? []).filter(a => a.role === 'author' || a.role === 'coauthor');
    const authorsForMatch = primaryAuthors.length > 0 ? primaryAuthors : (ed.authors ?? []);
    const edAuthors = authorsForMatch.map(a => normalizeText(a.name)).join(' ');

    if (bookIsbn13 && edIsbn13 && bookIsbn13 === edIsbn13) {
      candidates.push({
        match_type: 'exact_isbn',
        confidence: 'high',
        score: 1,
        work_id: ed.work_id,
        edition_id: ed.edition_id,
        title: ed.title,
        authors: ed.authors,
        edition: ed,
      });
      continue;
    }

    const titleExact = bookTitleBase && bookTitleBase === edTitleBase;
    const authorScore = bookAuthor && edAuthors ? tokenJaccard(bookAuthor, edAuthors) : 0;
    const titleScore = tokenJaccard(bookTitleBase, edTitleBase);

    if (titleExact && authorScore >= 0.5) {
      candidates.push({
        match_type: bookIsbn13 && edIsbn13 && bookIsbn13 !== edIsbn13
          ? 'work_only_edition_mismatch'
          : 'title_author_exact',
        confidence: bookIsbn13 && edIsbn13 ? 'medium' : 'high',
        score: Number((0.85 + 0.1 * authorScore).toFixed(2)),
        work_id: ed.work_id,
        edition_id: bookIsbn13 && edIsbn13 && bookIsbn13 !== edIsbn13 ? null : ed.edition_id,
        title: ed.title,
        authors: ed.authors,
        edition: ed,
      });
      continue;
    }

    const combined = titleScore * 0.65 + authorScore * 0.35;
    if (combined >= 0.45) {
      candidates.push({
        match_type: 'title_author_fuzzy',
        confidence: combined >= 0.7 ? 'medium' : 'low',
        score: Number(combined.toFixed(2)),
        work_id: ed.work_id,
        edition_id: null,
        title: ed.title,
        authors: ed.authors,
        edition: ed,
      });
    }
  }

  return candidates.sort((a, b) => b.score - a.score).slice(0, 5);
}

// ============================================================================
// 6. Simulador OAuth 2.1 PKCE S256 (rotação de refresh + revogação + webhook)
// ============================================================================

export function createPkcePair() {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export class OAuth21SandboxServer {
  constructor({ allowedScope, clientId, clientSecret }) {
    this.allowedScope = allowedScope;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.codes = new Map();
    this.tokens = new Map();
    this.revokedFamilies = new Set();
    this.revokedConnections = new Set();
  }

  authorize({ userId, subject, connectionId, clientId, redirectUri, scope, codeChallenge, codeChallengeMethod }) {
    if (clientId !== this.clientId) throw Object.assign(new Error('client_id inválido'), { code: 'VALIDATION_ERROR', status: 400 });
    if (scope !== this.allowedScope) throw Object.assign(new Error('Escopo não permitido'), { code: 'INSUFFICIENT_SCOPE', status: 403 });
    if (codeChallengeMethod !== 'S256' || !codeChallenge) throw Object.assign(new Error('PKCE S256 obrigatório'), { code: 'VALIDATION_ERROR', status: 400 });

    const code = `code_${randomBytes(16).toString('base64url')}`;
    this.codes.set(code, { userId, subject, connectionId, redirectUri, scope, codeChallenge, used: false });
    return code;
  }

  exchangeCode({ code, clientId, clientSecret, redirectUri, codeVerifier }) {
    if (clientId !== this.clientId || clientSecret !== this.clientSecret) {
      throw Object.assign(new Error('Credenciais do cliente inválidas'), { code: 'TOKEN_REVOKED', status: 401 });
    }
    const entry = this.codes.get(code);
    if (!entry || entry.used || entry.redirectUri !== redirectUri) {
      throw Object.assign(new Error('Código inválido ou já utilizado'), { code: 'VALIDATION_ERROR', status: 400 });
    }
    const computed = createHash('sha256').update(codeVerifier).digest('base64url');
    if (computed !== entry.codeChallenge) {
      throw Object.assign(new Error('PKCE code_verifier não confere'), { code: 'VALIDATION_ERROR', status: 400 });
    }
    entry.used = true;
    const familyId = randomBytes(12).toString('hex');
    return this.#issuePair({ ...entry, familyId });
  }

  refresh({ refreshToken, clientId, clientSecret }) {
    if (clientId !== this.clientId || clientSecret !== this.clientSecret) {
      throw Object.assign(new Error('Credenciais inválidas'), { code: 'TOKEN_REVOKED', status: 401 });
    }
    const record = this.tokens.get(refreshToken);
    if (!record || record.kind !== 'refresh') {
      throw Object.assign(new Error('Refresh token inválido'), { code: 'TOKEN_REVOKED', status: 401 });
    }
    if (record.rotated) {
      // Detecção de reuso de refresh token rotacionado → revoga família inteira imediatamente!
      this.revokedFamilies.add(record.familyId);
      throw Object.assign(new Error('Reuso de refresh token detectado'), { code: 'TOKEN_REUSE_DETECTED', status: 401 });
    }
    if (this.revokedFamilies.has(record.familyId) || this.revokedConnections.has(record.connectionId)) {
      throw Object.assign(new Error('Conexão revogada'), { code: 'TOKEN_REVOKED', status: 401 });
    }
    record.rotated = true;
    return this.#issuePair(record);
  }

  verifyAccessToken(accessToken, requiredScope) {
    const record = this.tokens.get(accessToken);
    if (!record || record.kind !== 'access') {
      throw Object.assign(new Error('Token inválido'), { code: 'TOKEN_REVOKED', status: 401 });
    }
    if (this.revokedFamilies.has(record.familyId) || this.revokedConnections.has(record.connectionId)) {
      throw Object.assign(new Error('Token revogado'), { code: 'TOKEN_REVOKED', status: 401 });
    }
    if (record.scope !== requiredScope) {
      throw Object.assign(new Error('Escopo insuficiente'), { code: 'INSUFFICIENT_SCOPE', status: 403 });
    }
    return {
      userId: record.userId,
      subject: record.subject,
      connectionId: record.connectionId,
      scope: record.scope,
    };
  }

  revoke({ token }) {
    const record = this.tokens.get(token);
    if (record) {
      this.revokedFamilies.add(record.familyId);
      this.revokedConnections.add(record.connectionId);
    }
    return { revoked: true, revoked_at: new Date().toISOString() };
  }

  #issuePair({ userId, subject, connectionId, scope, familyId }) {
    const accessToken = `at_${randomBytes(18).toString('base64url')}`;
    const refreshToken = `rt_${randomBytes(18).toString('base64url')}`;
    this.tokens.set(accessToken, { kind: 'access', userId, subject, connectionId, scope, familyId, rotated: false });
    this.tokens.set(refreshToken, { kind: 'refresh', userId, subject, connectionId, scope, familyId, rotated: false });
    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 1800,
      refresh_token: refreshToken,
      scope,
      subject,
      connection_id: connectionId,
    };
  }
}

export function signWebhook(secret, timestampSec, rawBody) {
  const sig = createHmac('sha256', secret).update(`${timestampSec}.${rawBody}`).digest('hex');
  return `v1=${sig}`;
}

export function verifyWebhook(secret, timestampSec, rawBody, signatureHeader, nowSec = Math.floor(Date.now() / 1000)) {
  if (Math.abs(nowSec - Number(timestampSec)) > 300) {
    return { ok: false, code: 'INVALID_SIGNATURE', reason: 'timestamp fora da janela de 300s' };
  }
  const expected = signWebhook(secret, timestampSec, rawBody);
  const left = Buffer.from(String(signatureHeader ?? ''));
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return { ok: false, code: 'INVALID_SIGNATURE', reason: 'assinatura HMAC inválida' };
  }
  return { ok: true };
}
