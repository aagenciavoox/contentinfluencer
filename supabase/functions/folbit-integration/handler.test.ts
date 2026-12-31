import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  encodeScopedCursor,
  generatePkcePair,
  sha256Hex,
  signWebhookBody,
} from './crypto.ts';
import { handleFolbitIntegrationRequest, type HandlerEnv } from './handler.ts';
import { buildLiteraryRatingV1 } from './rating.ts';
import type {
  ConnectionRecord,
  FolbitIntegrationStore,
  ListCyclesQuery,
  ListEventsQuery,
  OAuthClientRecord,
  OAuthPkceCodeRecord,
  OAuthTokenRecord,
  ProgressEventV1,
  PullChangesQuery,
  ReadingCycleV1,
  StoredChangeRow,
  StoredCycleRow,
  StoredEventRow,
} from './types.ts';
import { loadSchemas, validateAgainstSchema } from '../../../docs/integracoes/folbit/tests/schema-validator.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = join(HERE, '..', '..', '..', 'docs', 'integracoes', 'folbit', 'schemas', 'v1');
const SCHEMAS = loadSchemas(SCHEMA_DIR);

// ============================================================================
// In-memory store com simulação real de commit_txid / xmin_safe e multi-usuário
// ============================================================================

class MemoryFolbitStore implements FolbitIntegrationStore {
  clients = new Map<string, OAuthClientRecord>();
  pkceCodes = new Map<string, OAuthPkceCodeRecord>();
  connections = new Map<string, ConnectionRecord>();
  tokens = new Map<string, OAuthTokenRecord>();
  cycles: Array<{ userId: string; commitTxid: number; syncSeq: number; payload: any }> = [];
  events: Array<{ userId: string; commitTxid: number; syncSeq: number; payload: any }> = [];
  activeMinTxid = 999999;

  async findOAuthClient(clientId: string) {
    return this.clients.get(clientId) ?? null;
  }
  async savePkceCode(record: OAuthPkceCodeRecord) {
    this.pkceCodes.set(record.id, { ...record });
  }
  async findPkceByCodeHash(codeHash: string) {
    for (const rec of this.pkceCodes.values()) {
      if (rec.codeHash === codeHash) return { ...rec };
    }
    return null;
  }
  async findPkceByStateHash(stateHash: string) {
    for (const rec of this.pkceCodes.values()) {
      if (rec.stateHash === stateHash) return { ...rec };
    }
    return null;
  }
  async markPkceConsumed(id: string, consumedAt: string) {
    const rec = this.pkceCodes.get(id);
    if (rec) rec.consumedAt = consumedAt;
  }
  async findActiveConnectionByUser(userId: string, provider: 'folbit') {
    for (const c of this.connections.values()) {
      if (c.userId === userId && c.provider === provider && c.status === 'active' && c.revokedAt === null) {
        return { ...c };
      }
    }
    return null;
  }
  async findConnectionById(connectionId: string) {
    const c = this.connections.get(connectionId);
    return c ? { ...c } : null;
  }
  async upsertActiveConnection(connection: ConnectionRecord) {
    this.connections.set(connection.id, { ...connection });
    return { ...connection };
  }
  async revokeConnection(connectionId: string, revokedAt: string) {
    const c = this.connections.get(connectionId);
    if (c) {
      c.status = 'revoked';
      c.revokedAt = revokedAt;
      c.outgoingAccessTokenEnc = null;
      c.outgoingRefreshTokenEnc = null;
      c.outgoingTokenExpiresAt = null;
    }
  }
  async touchReadingPull(connectionId: string, at: string) {
    const c = this.connections.get(connectionId);
    if (c) c.lastReadingPullAt = at;
  }
  async saveTokens(tokens: OAuthTokenRecord[]) {
    for (const t of tokens) this.tokens.set(t.id, { ...t });
  }
  async findTokenByHash(tokenHash: string) {
    for (const t of this.tokens.values()) {
      if (t.tokenHash === tokenHash) return { ...t };
    }
    return null;
  }
  async markTokenRotated(tokenId: string, rotatedAt: string) {
    const t = this.tokens.get(tokenId);
    if (t) t.rotatedAt = rotatedAt;
  }
  async revokeTokenFamily(familyId: string, revokedAt: string) {
    for (const t of this.tokens.values()) {
      if (t.familyId === familyId && t.revokedAt === null) t.revokedAt = revokedAt;
    }
  }
  async revokeAllTokensForConnection(connectionId: string, revokedAt: string) {
    for (const t of this.tokens.values()) {
      if (t.connectionId === connectionId && t.revokedAt === null) t.revokedAt = revokedAt;
    }
  }

  async pullReadingChanges(query: PullChangesQuery): Promise<StoredChangeRow[]> {
    const combined: StoredChangeRow[] = [
      ...this.cycles
        .filter(r => r.userId === query.userId)
        .filter(r => !query.linkedOnly || r.payload.folbit_work_id !== null)
        .filter(r => r.commitTxid < this.activeMinTxid)
        .map(r => ({
          commitTxid: r.commitTxid,
          syncSeq: r.syncSeq,
          entity: 'reading_cycle' as const,
          action: (r.payload.deleted_at ? 'delete' : 'upsert') as 'upsert' | 'delete',
          payload: r.payload as ReadingCycleV1,
        })),
      ...this.events
        .filter(r => r.userId === query.userId)
        .filter(r => !query.linkedOnly || r.payload.folbit_work_id !== null)
        .filter(r => r.commitTxid < this.activeMinTxid)
        .map(r => ({
          commitTxid: r.commitTxid,
          syncSeq: r.syncSeq,
          entity: 'progress_event' as const,
          action: (r.payload.deleted_at ? 'delete' : 'upsert') as 'upsert' | 'delete',
          payload: r.payload as ProgressEventV1,
        })),
    ]
      .filter(r =>
        query.afterTxid === null ||
        r.commitTxid > query.afterTxid ||
        (r.commitTxid === query.afterTxid && r.syncSeq > (query.afterSeq ?? 0)),
      )
      .sort((a, b) => (a.commitTxid - b.commitTxid) || (a.syncSeq - b.syncSeq));

    return combined.slice(0, query.limit);
  }

  async listReadingCycles(query: ListCyclesQuery): Promise<StoredCycleRow[]> {
    return this.cycles
      .filter(r => r.userId === query.userId)
      .filter(r => !query.linkedOnly || r.payload.folbit_work_id !== null)
      .filter(r => query.includeDeleted || r.payload.deleted_at === null)
      .filter(r => !query.folbitWorkId || r.payload.folbit_work_id === query.folbitWorkId)
      .filter(r => !query.folbitEditionId || r.payload.folbit_edition_id === query.folbitEditionId)
      .filter(r => !query.status || r.payload.status === query.status)
      .filter(r => r.commitTxid < this.activeMinTxid)
      .filter(r =>
        query.afterTxid === null ||
        r.commitTxid > query.afterTxid ||
        (r.commitTxid === query.afterTxid && r.syncSeq > (query.afterSeq ?? 0)),
      )
      .sort((a, b) => (a.commitTxid - b.commitTxid) || (a.syncSeq - b.syncSeq))
      .slice(0, query.limit)
      .map(r => ({ commitTxid: r.commitTxid, syncSeq: r.syncSeq, payload: r.payload as ReadingCycleV1 }));
  }

  async listProgressEvents(query: ListEventsQuery): Promise<StoredEventRow[]> {
    return this.events
      .filter(r => r.userId === query.userId)
      .filter(r => !query.linkedOnly || r.payload.folbit_work_id !== null)
      .filter(r => query.includeDeleted || r.payload.deleted_at === null)
      .filter(r => !query.readingId || r.payload.reading_id === query.readingId)
      .filter(r => !query.fromDate || r.payload.local_date >= query.fromDate)
      .filter(r => !query.toDate || r.payload.local_date <= query.toDate)
      .filter(r => r.commitTxid < this.activeMinTxid)
      .filter(r =>
        query.afterTxid === null ||
        r.commitTxid > query.afterTxid ||
        (r.commitTxid === query.afterTxid && r.syncSeq > (query.afterSeq ?? 0)),
      )
      .sort((a, b) => (a.commitTxid - b.commitTxid) || (a.syncSeq - b.syncSeq))
      .slice(0, query.limit)
      .map(r => ({ commitTxid: r.commitTxid, syncSeq: r.syncSeq, payload: r.payload as ProgressEventV1 }));
  }
}

const BASE = 'https://criaki.example/functions/v1/folbit-integration';
const FOLBIT_CLIENT_ID = 'folbit_backend_client';
const FOLBIT_CLIENT_SECRET = 'folbit_backend_secret_xyz';
const FOLBIT_REDIRECT = 'https://folbit.test/oauth/criaki/callback';

function makeEnv(overrides: Record<string, string> = {}): HandlerEnv {
  const vars: Record<string, string> = {
    FOLBIT_INTEGRATION_ENABLED: 'true',
    INTEGRATION_CURSOR_SECRET: 'test-cursor-secret-32-chars-minimum!!',
    INTEGRATION_ENCRYPTION_KEY: 'test-master-encryption-key-32-chars!!',
    INTEGRATION_SUBJECT_SECRET: 'test-subject-hmac-secret-32-chars!!!!',
    FOLBIT_AUTH_BASE_URL: 'https://auth.folbit.test',
    FOLBIT_API_BASE_URL: 'https://api.folbit.test/v1',
    FOLBIT_OAUTH_CLIENT_ID: 'criaki_backend_client',
    FOLBIT_OAUTH_CLIENT_SECRET: 'criaki_folbit_secret_abc',
    CRIAKI_FOLBIT_REDIRECT_URI: 'https://criaki.test/integracoes/folbit/callback',
    FOLBIT_WEBHOOK_SECRET: 'whsec_folbit_test_123456',
    ...overrides,
  };
  return name => vars[name];
}

function makeFixtureEnv() {
  const store = new MemoryFolbitStore();
  store.clients.set(FOLBIT_CLIENT_ID, {
    clientId: FOLBIT_CLIENT_ID,
    name: 'Folbit',
    clientSecretHash: sha256Hex(FOLBIT_CLIENT_SECRET),
    redirectUris: [FOLBIT_REDIRECT],
    allowedScopes: ['criaki:reading.read'],
    active: true,
  });

  // Contas fictícias com e-mails diferentes (vínculo nunca depende de e-mail)
  const usersByToken: Record<string, { id: string; email: string }> = {
    'Bearer supa_jwt_user_a': { id: 'user-a-uuid', email: 'leitora.a@criaki.test' },
    'Bearer supa_jwt_user_b': { id: 'user-b-uuid', email: 'leitor.b@criaki.test' },
  };

  const verifySupabaseUser = async (authHeader: string | null) => {
    const found = authHeader ? usersByToken[authHeader] : null;
    return found ? { id: found.id } : null;
  };

  let currentNow = new Date('2026-10-18T22:00:00Z');
  const call = (req: Request, fetchImpl?: typeof fetch, envOverrides?: Record<string, string>) =>
    handleFolbitIntegrationRequest(req, {
      store,
      env: makeEnv(envOverrides),
      fetchImpl,
      verifySupabaseUser,
      now: () => currentNow,
    });

  return {
    store,
    call,
    advanceSeconds(sec: number) {
      currentNow = new Date(currentNow.getTime() + sec * 1000);
    },
    getNow: () => currentNow,
  };
}

async function authorizeAndGetTokens(
  call: ReturnType<typeof makeFixtureEnv>['call'],
  userJwt: string,
  shareUnlinkedReadings = false,
) {
  const pkce = generatePkcePair();
  const state = 'state_opaque_minimum_24_chars_0001';

  const approveRes = await call(
    new Request(`${BASE}/v1/oauth/authorize`, {
      method: 'POST',
      headers: { Authorization: userJwt, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        response_type: 'code',
        client_id: FOLBIT_CLIENT_ID,
        redirect_uri: FOLBIT_REDIRECT,
        scope: 'criaki:reading.read',
        state,
        code_challenge: pkce.challenge,
        code_challenge_method: 'S256',
        approved: 'true',
        share_unlinked_readings: String(shareUnlinkedReadings),
      }),
    }),
  );
  assert.equal(approveRes.status, 200);
  const approveData = (await approveRes.json()) as { redirect_to: string };
  const code = new URL(approveData.redirect_to).searchParams.get('code')!;
  assert.ok(code);

  const tokenRes = await call(
    new Request(`${BASE}/v1/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: FOLBIT_REDIRECT,
        client_id: FOLBIT_CLIENT_ID,
        client_secret: FOLBIT_CLIENT_SECRET,
        code_verifier: pkce.verifier,
      }),
    }),
  );
  assert.equal(tokenRes.status, 200);
  return (await tokenRes.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope: string;
    subject: string;
    connection_id: string;
  };
}

// ============================================================================
// TESTE 1: Avaliação literária de 6 critérios + rating_legacy 1..5
// ============================================================================
{
  // Nota 0 em critérios é preservada sem virar 0 em rating_legacy (escala 1..5) nem falsificar 1 estrela
  const allZero = buildLiteraryRatingV1({
    criteria: { personagens: 0, escrita: 0 },
    updatedAt: '2026-10-10T10:00:00-03:00',
  });
  assert.equal(allZero.rating_method, 'criteria');
  assert.equal(allZero.rating_criteria.personagens, 0);
  assert.equal(allZero.rating_criteria.escrita, 0);
  assert.equal(allZero.rating_criteria.plot, null);
  assert.equal(allZero.rating_mean, 0);
  assert.equal(allZero.rating_legacy, null); // compatível com CHECK (avaliacao BETWEEN 1 AND 5)
  assert.equal(allZero.rating_scale_max, 5);
  assert.equal(allZero.rating_schema_version, '1.0');

  // Média exata com nota 0 + critérios preenchidos + critério ausente
  const mixed = buildLiteraryRatingV1({
    criteria: { personagens: 4.5, escrita: 5, cenario: 5, divertimento: 0, envolvimento: 4, plot: null },
    updatedAt: '2026-10-11T10:00:00-03:00',
  });
  assert.equal(mixed.rating_mean, 3.7);
  assert.equal(mixed.rating_legacy, 4);

  // Avaliação direta legada (1..5) não preenche critérios
  const direct = buildLiteraryRatingV1({ legacyRating: 5, updatedAt: '2026-10-11T10:00:00-03:00' });
  assert.equal(direct.rating_method, 'direct');
  assert.equal(direct.rating_mean, null);
  assert.equal(direct.rating_legacy, 5);
  assert.deepEqual(direct.rating_criteria, {
    personagens: null, escrita: null, cenario: null, divertimento: null, envolvimento: null, plot: null,
  });

  // Rejeita rating_legacy = 0 ou 6
  assert.throws(() => buildLiteraryRatingV1({ legacyRating: 0 }));
  assert.throws(() => buildLiteraryRatingV1({ legacyRating: 6 }));
  assert.throws(() => buildLiteraryRatingV1({ criteria: { escrita: 4.3 } }));
}

// ============================================================================
// TESTE 2: OAuth 2.1 + PKCE S256, escopos, rotação/reuso de refresh e revogação
// ============================================================================
{
  const fx = makeFixtureEnv();

  // Rejeita escopo do MCP (`content-os`)
  const badScopeRes = await fx.call(
    new Request(
      `${BASE}/v1/oauth/authorize?response_type=code&client_id=${FOLBIT_CLIENT_ID}&redirect_uri=${encodeURIComponent(FOLBIT_REDIRECT)}&scope=content-os&state=state_opaque_minimum_24_chars_0001&code_challenge=${generatePkcePair().challenge}&code_challenge_method=S256`,
    ),
  );
  assert.equal(badScopeRes.status, 403);
  const badScopeBody = (await badScopeRes.json()) as { error: { code: string } };
  assert.equal(badScopeBody.error.code, 'INSUFFICIENT_SCOPE');

  // Emissão normal com PKCE S256 e token curto (1800s)
  const tok1 = await authorizeAndGetTokens(fx.call, 'Bearer supa_jwt_user_a', true);
  assert.equal(tok1.expires_in, 1800);
  assert.equal(tok1.scope, 'criaki:reading.read');
  assert.ok(tok1.subject.startsWith('crk_sub_'));
  assert.ok(!tok1.subject.includes('@'));

  // Rotação de refresh_token
  const rotRes = await fx.call(
    new Request(`${BASE}/v1/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tok1.refresh_token,
        client_id: FOLBIT_CLIENT_ID,
        client_secret: FOLBIT_CLIENT_SECRET,
      }),
    }),
  );
  assert.equal(rotRes.status, 200);
  const tok2 = (await rotRes.json()) as { access_token: string; refresh_token: string };
  assert.notEqual(tok2.refresh_token, tok1.refresh_token);

  // Reuso do refresh_token antigo → revoga toda a família!
  const reuseRes = await fx.call(
    new Request(`${BASE}/v1/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tok1.refresh_token,
        client_id: FOLBIT_CLIENT_ID,
        client_secret: FOLBIT_CLIENT_SECRET,
      }),
    }),
  );
  assert.equal(reuseRes.status, 401);
  assert.equal(((await reuseRes.json()) as any).error.code, 'TOKEN_REUSE_DETECTED');

  // Access token emitido na mesma família também foi revogado
  const blockedRes = await fx.call(
    new Request(`${BASE}/v1/reading/cycles`, {
      headers: { Authorization: `Bearer ${tok2.access_token}` },
    }),
  );
  assert.equal(blockedRes.status, 401);
  assert.equal(((await blockedRes.json()) as any).error.code, 'TOKEN_REVOKED');

  // Nova conexão + revogação explícita via POST /v1/oauth/revoke
  const tok3 = await authorizeAndGetTokens(fx.call, 'Bearer supa_jwt_user_a', false);
  const revokeRes = await fx.call(
    new Request(`${BASE}/v1/oauth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        token: tok3.refresh_token,
        client_id: FOLBIT_CLIENT_ID,
        client_secret: FOLBIT_CLIENT_SECRET,
      }),
    }),
  );
  assert.equal(revokeRes.status, 200);
  assert.equal(((await revokeRes.json()) as any).revoked, true);

  const afterRevoke = await fx.call(
    new Request(`${BASE}/v1/reading/sync/changes`, {
      headers: { Authorization: `Bearer ${tok3.access_token}` },
    }),
  );
  assert.equal(afterRevoke.status, 401);
}

// ============================================================================
// TESTE 3: Reading API v1 (ciclos, releituras, mudança de edição, eventos
// duplicados, correções, tombstones, sem inventar histórico, allowlist e
// isolamento estrito entre usuários A e B)
// ============================================================================
{
  const fx = makeFixtureEnv();
  const tokA = await authorizeAndGetTokens(fx.call, 'Bearer supa_jwt_user_a', true);
  const tokB = await authorizeAndGetTokens(fx.call, 'Bearer supa_jwt_user_b', false);

  const cycle1Id = '11111111-1111-4111-8111-111111111111';
  const cycle2RereadId = '22222222-2222-4222-8222-222222222222';
  const legacyNoEventsCycleId = '33333333-3333-4333-8333-333333333333';
  const userBCycleId = '44444444-4444-4444-8444-444444444444';
  const event1Id = 'aaaa1111-1111-4111-8111-111111111111';
  const eventDeletedId = 'aaaa2222-2222-4222-8222-222222222222';

  // Ciclo 1 (com campos privados injetados propositalmente para testar strip da allowlist!)
  fx.store.cycles.push({
    userId: 'user-a-uuid',
    commitTxid: 100,
    syncSeq: 1,
    payload: {
      schema_version: '1.0',
      reading_id: cycle1Id,
      criaki_item_id: 'item_duna',
      item_type: 'livro',
      folbit_work_id: 'fb_wrk_duna',
      folbit_edition_id: 'fb_edn_duna_v2', // mudança de edição preservando criaki_item_id e reading_id
      cycle_number: 1,
      is_reread: false,
      status: 'completed',
      substatus: null,
      reading_format: 'physical',
      started_on: '2026-01-10',
      finished_on: '2026-01-24',
      abandoned_on: null,
      timezone: 'America/Sao_Paulo',
      progress: { unit: 'pages', current: 680, total: 680, percent: 100 },
      rating: buildLiteraryRatingV1({
        criteria: { personagens: 4.5, escrita: 5, cenario: 5, divertimento: 0, envolvimento: 4, plot: null },
        updatedAt: '2026-01-24T22:10:00-03:00',
      }),
      unlinked_book_ref: null,
      revision: 3,
      updated_at: '2026-01-25T10:00:00-03:00',
      deleted_at: null,
      // Campos privados que JAMAI podem sair na resposta HTTP:
      anotacoes: [{ texto: 'Anotação secreta' }],
      notas_gerais: 'Nota privada editorial',
      potencial_conteudo: 3,
      genero_autor: 'homem',
    },
  });

  // Ciclo 2: releitura independente em audiobook (outra edição da mesma obra)
  fx.store.cycles.push({
    userId: 'user-a-uuid',
    commitTxid: 101,
    syncSeq: 2,
    payload: {
      schema_version: '1.0',
      reading_id: cycle2RereadId,
      criaki_item_id: 'item_duna',
      item_type: 'livro',
      folbit_work_id: 'fb_wrk_duna',
      folbit_edition_id: 'fb_edn_duna_audio',
      cycle_number: 2,
      is_reread: true,
      status: 'in_progress',
      substatus: null,
      reading_format: 'audiobook',
      started_on: '2026-10-12',
      finished_on: null,
      abandoned_on: null,
      timezone: 'America/Sao_Paulo',
      progress: { unit: 'seconds', current: 2700, total: 75600, percent: 4 },
      rating: buildLiteraryRatingV1({}),
      unlinked_book_ref: null,
      revision: 1,
      updated_at: '2026-10-12T20:45:00-03:00',
      deleted_at: null,
    },
  });

  // Livro legado sem vínculo (linked_only=false) com progresso acumulado (pág. 200) e ZERO eventos diários
  fx.store.cycles.push({
    userId: 'user-a-uuid',
    commitTxid: 102,
    syncSeq: 3,
    payload: {
      schema_version: '1.0',
      reading_id: legacyNoEventsCycleId,
      criaki_item_id: 'item_legado_sem_eventos',
      item_type: 'livro',
      folbit_work_id: null,
      folbit_edition_id: null,
      cycle_number: 1,
      is_reread: false,
      status: 'in_progress',
      substatus: null,
      reading_format: null,
      started_on: '2025-11-01',
      finished_on: null,
      abandoned_on: null,
      timezone: 'America/Sao_Paulo',
      progress: { unit: 'pages', current: 200, total: 350, percent: 57 },
      rating: buildLiteraryRatingV1({ legacyRating: 4, updatedAt: '2025-11-05T12:00:00-03:00' }),
      unlinked_book_ref: {
        item_type: 'livro',
        title: 'Livro Sem Vínculo',
        authors: ['Autora Fictícia'],
        isbn: null,
        publisher: null,
        publication_year: 2024,
        language: 'pt-BR',
        pages: 350,
        series_name: null,
        volume: null,
      },
      revision: 1,
      updated_at: '2025-11-05T12:00:00-03:00',
      deleted_at: null,
    },
  });

  // Filme do Usuário A (NUNCA deve ser exportado para o Folbit!)
  fx.store.cycles.push({
    userId: 'user-a-uuid',
    commitTxid: 102,
    syncSeq: 4,
    payload: {
      schema_version: '1.0',
      reading_id: '55555555-5555-4555-8555-555555555555',
      criaki_item_id: 'item_filme',
      item_type: 'filme',
      folbit_work_id: null,
      folbit_edition_id: null,
      cycle_number: 1,
      is_reread: false,
      status: 'completed',
      substatus: null,
      reading_format: null,
      started_on: null,
      finished_on: null,
      abandoned_on: null,
      timezone: 'America/Sao_Paulo',
      progress: { unit: 'pages', current: 120, total: 120, percent: 100 },
      rating: buildLiteraryRatingV1({}),
      unlinked_book_ref: null,
      revision: 1,
      updated_at: '2026-01-01T12:00:00-03:00',
      deleted_at: null,
    },
  });

  // Ciclo do Usuário B (NUNCA pode vazar para o Usuário A!)
  fx.store.cycles.push({
    userId: 'user-b-uuid',
    commitTxid: 100,
    syncSeq: 5,
    payload: {
      schema_version: '1.0',
      reading_id: userBCycleId,
      criaki_item_id: 'item_user_b',
      item_type: 'livro',
      folbit_work_id: 'fb_wrk_user_b',
      folbit_edition_id: 'fb_edn_user_b',
      cycle_number: 1,
      is_reread: false,
      status: 'completed',
      substatus: null,
      reading_format: 'ebook',
      started_on: '2026-02-01',
      finished_on: '2026-02-10',
      abandoned_on: null,
      timezone: 'America/Sao_Paulo',
      progress: { unit: 'percent', current: 100, total: 100, percent: 100 },
      rating: buildLiteraryRatingV1({ legacyRating: 5, updatedAt: '2026-02-10T10:00:00-03:00' }),
      unlinked_book_ref: null,
      revision: 1,
      updated_at: '2026-02-10T10:00:00-03:00',
      deleted_at: null,
    },
  });

  // Eventos duplicados + correção retroativa (mesmo event_id, revisões 1 e 2) + tombstone
  fx.store.events.push(
    {
      userId: 'user-a-uuid',
      commitTxid: 103,
      syncSeq: 6,
      payload: {
        schema_version: '1.0',
        event_id: event1Id,
        reading_id: cycle1Id,
        criaki_item_id: 'item_duna',
        item_type: 'livro',
        folbit_work_id: 'fb_wrk_duna',
        folbit_edition_id: 'fb_edn_duna_v2',
        occurred_at: '2026-01-13T23:30:00-03:00',
        local_date: '2026-01-13',
        timezone: 'America/Sao_Paulo',
        unit: 'pages',
        position: 70,
        previous_position: 40,
        delta: 30,
        total: 680,
        duration_seconds: 2100,
        revision: 1,
        updated_at: '2026-01-13T23:30:05-03:00',
        deleted_at: null,
      },
    },
    {
      userId: 'user-a-uuid',
      commitTxid: 103,
      syncSeq: 7,
      payload: {
        schema_version: '1.0',
        event_id: event1Id, // mesma chave lógica corrigida retroativamente (revision 2)
        reading_id: cycle1Id,
        criaki_item_id: 'item_duna',
        item_type: 'livro',
        folbit_work_id: 'fb_wrk_duna',
        folbit_edition_id: 'fb_edn_duna_v2',
        occurred_at: '2026-01-13T23:30:00-03:00',
        local_date: '2026-01-13',
        timezone: 'America/Sao_Paulo',
        unit: 'pages',
        position: 65,
        previous_position: 40,
        delta: 25,
        total: 680,
        duration_seconds: 2100,
        revision: 2,
        updated_at: '2026-01-14T09:00:00-03:00',
        deleted_at: null,
      },
    },
    {
      userId: 'user-a-uuid',
      commitTxid: 104,
      syncSeq: 8,
      payload: {
        schema_version: '1.0',
        event_id: eventDeletedId,
        reading_id: cycle1Id,
        criaki_item_id: 'item_duna',
        item_type: 'livro',
        folbit_work_id: 'fb_wrk_duna',
        folbit_edition_id: 'fb_edn_duna_v2',
        occurred_at: '2026-01-14T18:00:00-03:00',
        local_date: '2026-01-14',
        timezone: 'America/Sao_Paulo',
        unit: 'pages',
        position: 90,
        previous_position: 65,
        delta: 25,
        total: 680,
        duration_seconds: null,
        revision: 2,
        updated_at: '2026-01-15T09:00:00-03:00',
        deleted_at: '2026-01-15T09:00:00-03:00',
      },
    },
  );

  // 3a) GET /v1/reading/sync/changes com linked_only=false (Usuário A consentiu) + paginação
  const sync1Res = await fx.call(
    new Request(`${BASE}/v1/reading/sync/changes?linked_only=false&limit=4`, {
      headers: { Authorization: `Bearer ${tokA.access_token}` },
    }),
  );
  assert.equal(sync1Res.status, 200);
  const sync1 = (await sync1Res.json()) as any;
  assert.deepEqual(validateAgainstSchema('sync-changes.schema.json', sync1, SCHEMAS), []);
  assert.equal(sync1.page.has_more, true);
  // Filme excluído e campos privados removidos
  assert.ok(sync1.changes.every((c: any) => c.payload.item_type !== 'filme'));
  assert.ok(sync1.changes.every((c: any) => c.payload.reading_id !== userBCycleId));
  const c1Out = sync1.changes.find((c: any) => c.payload.reading_id === cycle1Id).payload;
  assert.equal('anotacoes' in c1Out, false);
  assert.equal('notas_gerais' in c1Out, false);
  assert.equal('potencial_conteudo' in c1Out, false);
  assert.equal('genero_autor' in c1Out, false);
  assert.equal(c1Out.folbit_edition_id, 'fb_edn_duna_v2');
  assert.equal(c1Out.rating.rating_mean, 3.7);
  assert.equal(c1Out.rating.rating_criteria.divertimento, 0);
  assert.equal(c1Out.rating.rating_criteria.plot, null);

  // 3b) Segunda página usando cursor opaco (deduplicação mantém revision 2 de event1Id + tombstone eventDeletedId)
  const sync2Res = await fx.call(
    new Request(`${BASE}/v1/reading/sync/changes?linked_only=false&limit=10&cursor=${encodeURIComponent(sync1.page.next_cursor)}`, {
      headers: { Authorization: `Bearer ${tokA.access_token}` },
    }),
  );
  assert.equal(sync2Res.status, 200);
  const sync2 = (await sync2Res.json()) as any;
  assert.deepEqual(validateAgainstSchema('sync-changes.schema.json', sync2, SCHEMAS), []);
  assert.equal(sync2.page.has_more, false);
  const dedupedEv1 = sync2.changes.filter((c: any) => c.entity === 'progress_event' && c.payload.event_id === event1Id);
  assert.equal(dedupedEv1.length, 1);
  assert.equal(dedupedEv1[0].payload.revision, 2);
  assert.equal(dedupedEv1[0].payload.delta, 25);
  const tombstone = sync2.changes.find((c: any) => c.entity === 'progress_event' && c.payload.event_id === eventDeletedId);
  assert.equal(tombstone.action, 'delete');
  assert.ok(tombstone.payload.deleted_at);

  // 3c) Livro legado sem eventos NÃO inventa histórico diário em /v1/reading/events
  const legacyEventsRes = await fx.call(
    new Request(`${BASE}/v1/reading/events?reading_id=${legacyNoEventsCycleId}&linked_only=false`, {
      headers: { Authorization: `Bearer ${tokA.access_token}` },
    }),
  );
  assert.equal(legacyEventsRes.status, 200);
  const legacyEvents = (await legacyEventsRes.json()) as any;
  assert.deepEqual(legacyEvents.data, []);

  // 3d) Isolamento: Usuário B não consentiu linked_only=false → 403 UNLINKED_CONSENT_REQUIRED
  const unlinkedDenied = await fx.call(
    new Request(`${BASE}/v1/reading/cycles?linked_only=false`, {
      headers: { Authorization: `Bearer ${tokB.access_token}` },
    }),
  );
  assert.equal(unlinkedDenied.status, 403);
  assert.equal(((await unlinkedDenied.json()) as any).error.code, 'UNLINKED_CONSENT_REQUIRED');

  // 3e) Isolamento: Usuário B não consegue reutilizar cursor do Usuário A → 403 INVALID_CURSOR
  const foreignCursorRes = await fx.call(
    new Request(`${BASE}/v1/reading/sync/changes?cursor=${encodeURIComponent(sync1.page.next_cursor)}`, {
      headers: { Authorization: `Bearer ${tokB.access_token}` },
    }),
  );
  assert.equal(foreignCursorRes.status, 403);
  assert.equal(((await foreignCursorRes.json()) as any).error.code, 'INVALID_CURSOR');

  // 3f) Usuário B vê apenas seus próprios ciclos
  const cyclesBRes = await fx.call(
    new Request(`${BASE}/v1/reading/cycles`, {
      headers: { Authorization: `Bearer ${tokB.access_token}` },
    }),
  );
  assert.equal(cyclesBRes.status, 200);
  const cyclesB = (await cyclesBRes.json()) as any;
  assert.equal(cyclesB.data.length, 1);
  assert.equal(cyclesB.data[0].reading_id, userBCycleId);
  assert.deepEqual(validateAgainstSchema('reading-cycle.schema.json', cyclesB.data[0], SCHEMAS), []);

  // 3g) Cursor expirado (> 30 dias) retorna 410 CURSOR_EXPIRED
  const expiredCursor = encodeScopedCursor('test-cursor-secret-32-chars-minimum!!', {
    v: 1,
    kind: 'sync',
    connection_id: tokA.connection_id,
    user_id: 'user-a-uuid',
    txid: 100,
    seq: 1,
    issued_at: Math.floor(fx.getNow().getTime() / 1000) - 31 * 24 * 60 * 60,
  });
  const expiredRes = await fx.call(
    new Request(`${BASE}/v1/reading/sync/changes?cursor=${encodeURIComponent(expiredCursor)}`, {
      headers: { Authorization: `Bearer ${tokA.access_token}` },
    }),
  );
  assert.equal(expiredRes.status, 410);
  assert.equal(((await expiredRes.json()) as any).error.code, 'CURSOR_EXPIRED');
}

// ============================================================================
// TESTE 4: Bridge BFF (Criaki → Folbit, folbit:catalog.read) + auto-refresh
// + remoção de campos de exemplar/localização + desconexão bilateral + webhook
// ============================================================================
{
  const fx = makeFixtureEnv();

  // Desativado por feature flag → degrada graciosamente sem vazar erro
  const disabledConnRes = await fx.call(
    new Request(`${BASE}/v1/bridge/connection`, { headers: { Authorization: 'Bearer supa_jwt_user_a' } }),
    undefined,
    { FOLBIT_INTEGRATION_ENABLED: 'false' },
  );
  assert.equal(disabledConnRes.status, 200);
  assert.equal(((await disabledConnRes.json()) as any).available, false);

  // Start PKCE flow para User A
  const startRes = await fx.call(
    new Request(`${BASE}/v1/bridge/connect/start`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ share_unlinked_readings: true }),
    }),
  );
  assert.equal(startRes.status, 200);
  const { authorize_url } = (await startRes.json()) as { authorize_url: string };
  const authUrl = new URL(authorize_url);
  assert.equal(authUrl.searchParams.get('scope'), 'folbit:catalog.read');
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  const state = authUrl.searchParams.get('state')!;

  // User B NÃO pode completar o callback usando o state do User A (proteção contra CSRF/hijack)
  const hijackRes = await fx.call(
    new Request(`${BASE}/v1/bridge/connect/callback`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_b', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'fb_code_123', state }),
    }),
  );
  assert.equal(hijackRes.status, 400);

  // User A completa callback com servidor Folbit simulado
  let folbitSearchCalls = 0;
  let folbitRevokeCalled = false;
  const mockFolbitFetch: typeof fetch = async (input, init) => {
    const reqUrl = String(input);
    if (reqUrl.endsWith('/oauth/token')) {
      const form = new URLSearchParams(String(init?.body ?? ''));
      if (form.get('grant_type') === 'authorization_code') {
        return new Response(
          JSON.stringify({
            access_token: 'fb_at_expired',
            refresh_token: 'fb_rt_1',
            expires_in: 1800,
            scope: 'folbit:catalog.read',
            subject: 'fb_sub_opaque_777',
            account_label: 'Acervo Anne',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (form.get('grant_type') === 'refresh_token' && form.get('refresh_token') === 'fb_rt_1') {
        return new Response(
          JSON.stringify({
            access_token: 'fb_at_fresh',
            refresh_token: 'fb_rt_2',
            expires_in: 1800,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
    }
    if (reqUrl.includes('/catalog/search')) {
      folbitSearchCalls += 1;
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (auth === 'Bearer fb_at_expired') {
        return new Response(JSON.stringify({ error: { code: 'TOKEN_EXPIRED' } }), { status: 401 });
      }
      // Simula retorno com campos extras proibidos (devem ser removidos pelo bridge)
      return new Response(
        JSON.stringify({
          schema_version: '1.0',
          data: [
            {
              schema_version: '1.0',
              work_id: 'fb_wrk_1',
              edition_id: 'fb_edn_1',
              title: 'Duna',
              authors: [{ name: 'Frank Herbert', role: 'author' }],
              format: 'physical',
              classifications: [],
              updated_at: '2026-10-01T10:00:00Z',
              physical_location: 'Estante A1',
              owned_copies: [{ id: 'copy_1' }],
            },
          ],
          page: { next_cursor: null, has_more: false },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (reqUrl.endsWith('/oauth/revoke')) {
      folbitRevokeCalled = true;
      return new Response(JSON.stringify({ revoked: true }), { status: 200 });
    }
    return new Response('not found', { status: 404 });
  };

  const cbRes = await fx.call(
    new Request(`${BASE}/v1/bridge/connect/callback`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'fb_code_123', state }),
    }),
    mockFolbitFetch,
  );
  assert.equal(cbRes.status, 200);
  const cbBody = (await cbRes.json()) as any;
  assert.equal(cbBody.connected, true);
  // Nenhuma credencial OAuth jamais é devolvida ao frontend
  assert.equal('access_token' in cbBody, false);
  assert.equal('refresh_token' in cbBody, false);
  assert.equal('outgoingAccessTokenEnc' in cbBody, false);

  // Busca no catálogo do Folbit: auto-refresh automático no servidor + strip de localização/exemplares
  const searchRes = await fx.call(
    new Request(`${BASE}/v1/bridge/catalog/search?q=Duna`, {
      headers: { Authorization: 'Bearer supa_jwt_user_a' },
    }),
    mockFolbitFetch,
  );
  assert.equal(searchRes.status, 200);
  assert.equal(folbitSearchCalls, 2); // 1a com expirado -> refresh -> 2a sucesso
  const searchData = (await searchRes.json()) as any;
  assert.equal(searchData.data[0].title, 'Duna');
  assert.equal('physical_location' in searchData.data[0], false);
  assert.equal('owned_copies' in searchData.data[0], false);

  // Webhook assinado `connection.revoked` revoga imediatamente
  const ts = Math.floor(fx.getNow().getTime() / 1000);
  const webhookPayload = JSON.stringify({
    schema_version: '1.0',
    event_type: 'connection.revoked',
    connection_id: cbBody.connection_id,
    subject: 'fb_sub_opaque_777',
    latest_sync_seq: null,
    emitted_at: fx.getNow().toISOString(),
  });
  const badSigWebhook = await fx.call(
    new Request(`${BASE}/v1/webhooks/folbit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Integration-Timestamp': String(ts),
        'X-Integration-Signature': 'v1=' + '0'.repeat(64),
        'X-Integration-Delivery-Id': '77777777-7777-4777-8777-777777777777',
      },
      body: webhookPayload,
    }),
  );
  assert.equal(badSigWebhook.status, 401);

  const okWebhook = await fx.call(
    new Request(`${BASE}/v1/webhooks/folbit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Integration-Timestamp': String(ts),
        'X-Integration-Signature': signWebhookBody('whsec_folbit_test_123456', ts, webhookPayload),
        'X-Integration-Delivery-Id': '77777777-7777-4777-8777-777777777777',
      },
      body: webhookPayload,
    }),
  );
  assert.equal(okWebhook.status, 202);

  // Após revogação, busca no catálogo é bloqueada imediatamente
  const afterWebhookSearch = await fx.call(
    new Request(`${BASE}/v1/bridge/catalog/search?q=Duna`, {
      headers: { Authorization: 'Bearer supa_jwt_user_a' },
    }),
    mockFolbitFetch,
  );
  assert.equal(afterWebhookSearch.status, 401);

  // Reconecta e testa /v1/bridge/disconnect revogando no Folbit sem apagar dados locais
  const start2 = await fx.call(
    new Request(`${BASE}/v1/bridge/connect/start`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_a', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),
  );
  const state2 = new URL(((await start2.json()) as any).authorize_url).searchParams.get('state')!;
  await fx.call(
    new Request(`${BASE}/v1/bridge/connect/callback`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'fb_code_456', state: state2 }),
    }),
    mockFolbitFetch,
  );
  const discRes = await fx.call(
    new Request(`${BASE}/v1/bridge/disconnect`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_a' },
    }),
    mockFolbitFetch,
  );
  assert.equal(discRes.status, 200);
  assert.equal(folbitRevokeCalled, true);
  assert.equal(((await discRes.json()) as any).original_data_preserved, true);
}

console.log('folbit-integration/handler.test.ts: all assertions passed');
