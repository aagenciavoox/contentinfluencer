import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  encodeScopedCursor,
  generatePkcePair,
  safeEqual,
  sha256Hex,
  signWebhookBody,
} from './crypto.ts';
import { resolveIntegrationDbConfig } from './dbConfig.ts';
import {
  handleFolbitIntegrationRequest,
  validateFolbitCatalogGrantPayload,
  type HandlerEnv,
} from './handler.ts';
import { buildLiteraryRatingV1 } from './rating.ts';
import {
  fetchFolbitConsentDescriptor,
  parseFolbitAuthorizeSearch,
  submitFolbitConsentDecision,
} from '../../../src/features/auth/lib/folbitOAuthConsent.ts';
import type {
  ConnectionRecord,
  ConsumeAuthCodeInput,
  ConsumeAuthCodeResult,
  FolbitIntegrationStore,
  ListCyclesQuery,
  ListEventsQuery,
  OAuthClientRecord,
  OAuthPkceCodeRecord,
  OAuthTokenRecord,
  ProgressEventV1,
  PullChangesQuery,
  ReadingCycleV1,
  RevokeByClientResult,
  RotateRefreshTokenInput,
  RotateRefreshTokenResult,
  StoredChangeRow,
  StoredCycleRow,
  StoredEventRow,
} from './types.ts';
import { loadSchemas, validateAgainstSchema } from '../../../docs/integracoes/folbit/tests/schema-validator.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = join(HERE, '..', '..', '..', 'docs', 'integracoes', 'folbit', 'schemas', 'v1');
const SCHEMAS = loadSchemas(SCHEMA_DIR);

// ============================================================================
// In-memory store com simulação transacional (mutex estilo FOR UPDATE),
// commit_txid / xmin_safe e isolamento multi-usuário/multi-cliente
// ============================================================================

class MemoryFolbitStore implements FolbitIntegrationStore {
  clients = new Map<string, OAuthClientRecord>();
  pkceCodes = new Map<string, OAuthPkceCodeRecord>();
  connections = new Map<string, ConnectionRecord>();
  tokens = new Map<string, OAuthTokenRecord>();
  cycles: Array<{ userId: string; commitTxid: number; syncSeq: number; payload: any }> = [];
  events: Array<{ userId: string; commitTxid: number; syncSeq: number; payload: any }> = [];
  activeMinTxid = 999999;

  private txChain: Promise<void> = Promise.resolve();

  private runInTx<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.txChain.then(async () => {
      // Simula latência de I/O dentro da transação para exercitar corridas em Promise.all
      await new Promise(resolve => setTimeout(resolve, 2));
      return fn();
    });
    this.txChain = next.then(() => undefined, () => undefined);
    return next;
  }

  async findOAuthClient(clientId: string) {
    return this.clients.get(clientId) ?? null;
  }
  async savePkceCode(record: OAuthPkceCodeRecord) {
    this.pkceCodes.set(record.id, { ...record });
  }
  async consumeBridgePkceState(stateHash: string, userId: string, nowIso: string): Promise<OAuthPkceCodeRecord | null> {
    return this.runInTx(async () => {
      for (const rec of this.pkceCodes.values()) {
        if (rec.stateHash !== stateHash || rec.direction !== 'criaki_to_folbit') continue;
        if (
          rec.userId !== userId ||
          rec.consumedAt !== null ||
          Date.parse(rec.expiresAt) <= Date.parse(nowIso) ||
          !rec.codeVerifierEnc
        ) {
          return null;
        }
        rec.consumedAt = nowIso;
        return { ...rec };
      }
      return null;
    });
  }

  async consumeAuthorizationCodeAndIssueTokens(input: ConsumeAuthCodeInput): Promise<ConsumeAuthCodeResult> {
    return this.runInTx(async () => {
      let found: OAuthPkceCodeRecord | null = null;
      for (const rec of this.pkceCodes.values()) {
        if (rec.codeHash === input.codeHash && rec.direction === 'folbit_to_criaki') {
          found = rec;
          break;
        }
      }
      if (
        !found ||
        found.clientId !== input.clientId ||
        found.redirectUri !== input.redirectUri ||
        found.consumedAt !== null ||
        Date.parse(found.expiresAt) <= Date.parse(input.nowIso)
      ) {
        return { ok: false, reason: 'INVALID_CODE' };
      }
      if (!safeEqual(input.expectedChallenge, found.codeChallenge)) {
        return { ok: false, reason: 'PKCE_MISMATCH' };
      }

      found.consumedAt = input.nowIso;

      let conn: ConnectionRecord | null = null;
      for (const c of this.connections.values()) {
        if (c.userId === found.userId && c.provider === 'folbit' && c.status === 'active' && c.revokedAt === null) {
          conn = c;
          break;
        }
      }
      if (conn) {
        conn.incomingClientId = input.clientId;
        conn.incomingScopes = [...new Set([...conn.incomingScopes, 'criaki:reading.read'])];
        // Sobrescreve explicitamente (nunca preserva via ||)
        conn.shareUnlinkedReadings = found.shareUnlinkedReadings;
        conn.updatedAt = input.nowIso;
      } else {
        conn = {
          id: randomUUID(),
          userId: found.userId,
          provider: 'folbit',
          status: 'active',
          incomingClientId: input.clientId,
          externalSubject: input.defaultExternalSubject,
          externalAccountLabel: null,
          outgoingScopes: [],
          incomingScopes: ['criaki:reading.read'],
          shareUnlinkedReadings: found.shareUnlinkedReadings,
          outgoingAccessTokenEnc: null,
          outgoingRefreshTokenEnc: null,
          outgoingTokenExpiresAt: null,
          lastCatalogSyncAt: null,
          lastReadingPullAt: null,
          updatedAt: input.nowIso,
          revokedAt: null,
        };
        this.connections.set(conn.id, conn);
      }

      this.tokens.set(input.accessTokenId, {
        id: input.accessTokenId,
        connectionId: conn.id,
        userId: found.userId,
        clientId: input.clientId,
        familyId: input.familyId,
        tokenKind: 'access',
        tokenHash: input.accessTokenHash,
        scope: 'criaki:reading.read',
        expiresAt: input.accessExpiresAt,
        rotatedAt: null,
        revokedAt: null,
      });
      this.tokens.set(input.refreshTokenId, {
        id: input.refreshTokenId,
        connectionId: conn.id,
        userId: found.userId,
        clientId: input.clientId,
        familyId: input.familyId,
        tokenKind: 'refresh',
        tokenHash: input.refreshTokenHash,
        scope: 'criaki:reading.read',
        expiresAt: input.refreshExpiresAt,
        rotatedAt: null,
        revokedAt: null,
      });

      return {
        ok: true,
        connectionId: conn.id,
        userId: found.userId,
        shareUnlinkedReadings: found.shareUnlinkedReadings,
      };
    });
  }

  async rotateRefreshTokenAndIssueTokens(input: RotateRefreshTokenInput): Promise<RotateRefreshTokenResult> {
    return this.runInTx(async () => {
      let current: OAuthTokenRecord | null = null;
      for (const tok of this.tokens.values()) {
        if (tok.tokenHash === input.refreshTokenHash && tok.tokenKind === 'refresh') {
          current = tok;
          break;
        }
      }
      if (!current || current.clientId !== input.clientId) {
        return { ok: false, reason: 'TOKEN_REVOKED' };
      }
      if (current.rotatedAt !== null) {
        for (const t of this.tokens.values()) {
          if (t.familyId === current.familyId && t.revokedAt === null) {
            t.revokedAt = input.nowIso;
          }
        }
        return { ok: false, reason: 'TOKEN_REUSE_DETECTED' };
      }
      if (current.revokedAt !== null || Date.parse(current.expiresAt) <= Date.parse(input.nowIso)) {
        return { ok: false, reason: 'TOKEN_REVOKED' };
      }
      const conn = this.connections.get(current.connectionId);
      if (!conn || conn.status !== 'active' || conn.revokedAt !== null) {
        return { ok: false, reason: 'TOKEN_REVOKED' };
      }

      current.rotatedAt = input.nowIso;

      this.tokens.set(input.nextAccessId, {
        id: input.nextAccessId,
        connectionId: current.connectionId,
        userId: current.userId,
        clientId: input.clientId,
        familyId: current.familyId,
        tokenKind: 'access',
        tokenHash: input.nextAccessHash,
        scope: 'criaki:reading.read',
        expiresAt: input.nextAccessExpiresAt,
        rotatedAt: null,
        revokedAt: null,
      });
      this.tokens.set(input.nextRefreshId, {
        id: input.nextRefreshId,
        connectionId: current.connectionId,
        userId: current.userId,
        clientId: input.clientId,
        familyId: current.familyId,
        tokenKind: 'refresh',
        tokenHash: input.nextRefreshHash,
        scope: 'criaki:reading.read',
        expiresAt: input.nextRefreshExpiresAt,
        rotatedAt: null,
        revokedAt: null,
      });

      return { ok: true, connectionId: current.connectionId, userId: current.userId };
    });
  }

  async revokeForClient(input: {
    clientId: string;
    tokenHash: string | null;
    connectionId: string | null;
    revokedAt: string;
  }): Promise<RevokeByClientResult> {
    return this.runInTx(async () => {
      let targetConnectionId: string | null = null;
      if (input.tokenHash) {
        let tok: OAuthTokenRecord | null = null;
        for (const t of this.tokens.values()) {
          if (t.tokenHash === input.tokenHash) {
            tok = t;
            break;
          }
        }
        if (tok) {
          if (tok.clientId !== input.clientId) {
            return { ok: false, reason: 'FORBIDDEN_CLIENT' };
          }
          if (input.connectionId && tok.connectionId !== input.connectionId) {
            return { ok: false, reason: 'FORBIDDEN_CLIENT' };
          }
          targetConnectionId = tok.connectionId;
        }
      }
      if (!targetConnectionId && input.connectionId) {
        const conn = this.connections.get(input.connectionId);
        if (!conn) return { ok: true, revoked: false };
        if (conn.incomingClientId !== input.clientId) {
          return { ok: false, reason: 'FORBIDDEN_CLIENT' };
        }
        targetConnectionId = conn.id;
      }
      if (!targetConnectionId) {
        return { ok: true, revoked: false };
      }
      await this.revokeAllTokensForConnection(targetConnectionId, input.revokedAt);
      await this.revokeConnection(targetConnectionId, input.revokedAt);
      return { ok: true, revoked: true };
    });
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
  async findTokenByHash(tokenHash: string) {
    for (const t of this.tokens.values()) {
      if (t.tokenHash === tokenHash) return { ...t };
    }
    return null;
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
const OTHER_CLIENT_ID = 'other_oauth_client';
const OTHER_CLIENT_SECRET = 'other_oauth_secret_999';
const FOLBIT_REDIRECT = 'https://folbit.test/oauth/criaki/callback';
const WEBHOOK_SECRET = 'whsec_folbit_test_secret_32_chars_min!!';
const FOLBIT_GRANT_URL = 'https://folbit.test/api/folbit/v1/catalog/grant';
const VALID_FOLBIT_SUBJECT = `flb_sub_${'a1b2c3d4'.repeat(8)}`; // exatos 64 hex minúsculos

function makeEnv(overrides: Record<string, string | undefined> = {}): HandlerEnv {
  const vars: Record<string, string | undefined> = {
    FOLBIT_INTEGRATION_ENABLED: 'true',
    CRIAKI_APP_URL: 'https://app.criaki.test',
    INTEGRATION_CURSOR_SECRET: 'test-cursor-secret-32-chars-minimum!!',
    INTEGRATION_ENCRYPTION_KEY: 'test-master-encryption-key-32-chars!!',
    INTEGRATION_SUBJECT_SECRET: 'test-subject-hmac-secret-32-chars!!!!',
    FOLBIT_AUTH_BASE_URL: 'https://auth.folbit.test',
    FOLBIT_API_BASE_URL: 'https://api.folbit.test/v1',
    FOLBIT_LOGICAL_GRANT_URL: FOLBIT_GRANT_URL,
    FOLBIT_OAUTH_CLIENT_ID: 'criaki_backend_client',
    FOLBIT_OAUTH_CLIENT_SECRET: 'criaki_folbit_secret_abc',
    CRIAKI_FOLBIT_REDIRECT_URI: 'https://criaki.test/integracoes/folbit/callback',
    FOLBIT_WEBHOOK_SECRET: WEBHOOK_SECRET,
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
  store.clients.set(OTHER_CLIENT_ID, {
    clientId: OTHER_CLIENT_ID,
    name: 'Outro Cliente',
    clientSecretHash: sha256Hex(OTHER_CLIENT_SECRET),
    redirectUris: ['https://other.test/callback'],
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
  const call = (req: Request, fetchImpl?: typeof fetch, envOverrides?: Record<string, string | undefined>) =>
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
  assert.equal(authUrl.searchParams.get('scope'), 'openid');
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
    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (reqUrl.endsWith('/oauth/token')) {
      assert.ok((headers.Authorization ?? '').startsWith('Basic '), 'Esperava client_secret_basic em /oauth/token');
      const form = new URLSearchParams(String(init?.body ?? ''));
      if (form.get('grant_type') === 'authorization_code') {
        return new Response(
          JSON.stringify({
            access_token: 'fb_at_expired',
            refresh_token: 'fb_rt_1',
            expires_in: 1800,
            scope: 'openid',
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
    if (reqUrl === FOLBIT_GRANT_URL) {
      assert.equal(headers.Authorization, 'Bearer fb_at_expired');
      const grantBody = JSON.parse(String(init?.body ?? '{}')) as { requested_scope?: string; criaki_subject?: string };
      assert.equal(grantBody.requested_scope, 'folbit:catalog.read');
      assert.ok(grantBody.criaki_subject?.startsWith('crk_sub_'));
      return new Response(
        JSON.stringify({
          granted: true,
          scopes: ['folbit:catalog.read'],
          subject: VALID_FOLBIT_SUBJECT,
          account_label: 'Acervo Anne',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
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
        'X-Integration-Signature': signWebhookBody(WEBHOOK_SECRET, ts, webhookPayload),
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

// ============================================================================
// TESTE 5: Gate global FOLBIT_INTEGRATION_ENABLED=false + fail-closed de segredos
// (bloqueia OAuth, Reading API, Bridge e Webhooks; zero fallback criaki-default-sub)
// ============================================================================
{
  const fx = makeFixtureEnv();
  const tok = await authorizeAndGetTokens(fx.call, 'Bearer supa_jwt_user_a', true);
  const pkce = generatePkcePair();
  const disabled = { FOLBIT_INTEGRATION_ENABLED: 'false' };

  const blockedRequests = [
    new Request(
      `${BASE}/v1/oauth/authorize?response_type=code&client_id=${FOLBIT_CLIENT_ID}&redirect_uri=${encodeURIComponent(FOLBIT_REDIRECT)}&scope=criaki:reading.read&state=state_opaque_minimum_24_chars_9999&code_challenge=${pkce.challenge}&code_challenge_method=S256`,
    ),
    new Request(`${BASE}/v1/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tok.refresh_token }),
    }),
    new Request(`${BASE}/v1/oauth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ connection_id: tok.connection_id }),
    }),
    new Request(`${BASE}/v1/reading/sync/changes`, { headers: { Authorization: `Bearer ${tok.access_token}` } }),
    new Request(`${BASE}/v1/reading/cycles`, { headers: { Authorization: `Bearer ${tok.access_token}` } }),
    new Request(`${BASE}/v1/reading/events`, { headers: { Authorization: `Bearer ${tok.access_token}` } }),
    new Request(`${BASE}/v1/bridge/connect/start`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_a' },
    }),
    new Request(`${BASE}/v1/bridge/catalog/search?q=Duna`, {
      headers: { Authorization: 'Bearer supa_jwt_user_a' },
    }),
    new Request(`${BASE}/v1/webhooks/folbit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }),
  ];

  for (const req of blockedRequests) {
    const res = await fx.call(req, undefined, disabled);
    assert.equal(res.status, 503, `Esperava 503 com flag desativada para ${req.method} ${req.url}`);
    assert.equal(((await res.json()) as any).error.code, 'UPSTREAM_UNAVAILABLE');
  }

  // GET /v1/bridge/connection sem JWT retorna 401 mesmo com flag desativada
  const unauthConn = await fx.call(new Request(`${BASE}/v1/bridge/connection`), undefined, disabled);
  assert.equal(unauthConn.status, 401);

  // Segredos ausentes ou curtos (< 32 chars) falham de forma segura (503)
  const missingSubjectOnAuth = await fx.call(
    new Request(
      `${BASE}/v1/oauth/authorize?response_type=code&client_id=${FOLBIT_CLIENT_ID}&redirect_uri=${encodeURIComponent(FOLBIT_REDIRECT)}&scope=criaki:reading.read&state=state_opaque_minimum_24_chars_9999&code_challenge=${pkce.challenge}&code_challenge_method=S256`,
    ),
    undefined,
    { INTEGRATION_SUBJECT_SECRET: 'curto-demais' },
  );
  assert.equal(missingSubjectOnAuth.status, 503);

  const missingSubjectOnToken = await fx.call(
    new Request(`${BASE}/v1/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tok.refresh_token,
        client_id: FOLBIT_CLIENT_ID,
        client_secret: FOLBIT_CLIENT_SECRET,
      }),
    }),
    undefined,
    { INTEGRATION_SUBJECT_SECRET: undefined },
  );
  assert.equal(missingSubjectOnToken.status, 503);

  const shortCursorSecret = await fx.call(
    new Request(`${BASE}/v1/reading/sync/changes`, {
      headers: { Authorization: `Bearer ${tok.access_token}` },
    }),
    undefined,
    { INTEGRATION_CURSOR_SECRET: 'short' },
  );
  assert.equal(shortCursorSecret.status, 503);

  const shortWebhookSecret = await fx.call(
    new Request(`${BASE}/v1/webhooks/folbit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }),
    undefined,
    { FOLBIT_WEBHOOK_SECRET: 'whsec_short_24_chars_000' },
  );
  assert.equal(shortWebhookSecret.status, 503);
}

// ============================================================================
// TESTE 6: Concorrência OAuth (troca simultânea do mesmo code e do mesmo refresh)
// ============================================================================
{
  const fx = makeFixtureEnv();
  const pkce = generatePkcePair();
  const state = 'state_concurrency_test_0000000001';

  const approveRes = await fx.call(
    new Request(`${BASE}/v1/oauth/authorize`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        response_type: 'code',
        client_id: FOLBIT_CLIENT_ID,
        redirect_uri: FOLBIT_REDIRECT,
        scope: 'criaki:reading.read',
        state,
        code_challenge: pkce.challenge,
        code_challenge_method: 'S256',
        approved: 'true',
        share_unlinked_readings: 'false',
      }),
    }),
  );
  const code = new URL(((await approveRes.json()) as { redirect_to: string }).redirect_to).searchParams.get('code')!;

  const makeCodeExchangeReq = () =>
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
    });

  // Duas trocas simultâneas do MESMO authorization_code → exatamente 1 sucesso e 1 falha
  const [ex1, ex2] = await Promise.all([fx.call(makeCodeExchangeReq()), fx.call(makeCodeExchangeReq())]);
  const exStatuses = [ex1.status, ex2.status].sort((a, b) => a - b);
  assert.deepEqual(exStatuses, [200, 400]);

  const winnerBody = (await (ex1.status === 200 ? ex1 : ex2).json()) as {
    access_token: string;
    refresh_token: string;
  };
  const loserBody = (await (ex1.status === 200 ? ex2 : ex1).json()) as { error: { code: string } };
  assert.equal(loserBody.error.code, 'VALIDATION_ERROR');

  // Duas rotações simultâneas do MESMO refresh_token → 1 rotaciona, 2ª detecta reuso e revoga família inteira!
  const makeRefreshReq = () =>
    new Request(`${BASE}/v1/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: winnerBody.refresh_token,
        client_id: FOLBIT_CLIENT_ID,
        client_secret: FOLBIT_CLIENT_SECRET,
      }),
    });

  const [rot1, rot2] = await Promise.all([fx.call(makeRefreshReq()), fx.call(makeRefreshReq())]);
  const rotStatuses = [rot1.status, rot2.status].sort((a, b) => a - b);
  assert.deepEqual(rotStatuses, [200, 401]);

  const rotWinner = (await (rot1.status === 200 ? rot1 : rot2).json()) as { access_token: string; refresh_token: string };
  const rotLoser = (await (rot1.status === 200 ? rot2 : rot1).json()) as { error: { code: string } };
  assert.equal(rotLoser.error.code, 'TOKEN_REUSE_DETECTED');

  // Família inteira revogada: o novo access_token emitido na corrida também é rejeitado!
  const postReuseRes = await fx.call(
    new Request(`${BASE}/v1/reading/cycles`, {
      headers: { Authorization: `Bearer ${rotWinner.access_token}` },
    }),
  );
  assert.equal(postReuseRes.status, 401);
  assert.equal(((await postReuseRes.json()) as any).error.code, 'TOKEN_REVOKED');
}

// ============================================================================
// TESTE 7: Revogação com posse estrita de cliente + downgrade de consentimento
// (share_unlinked_readings=true → false revoga permissão anterior, sem ||)
// ============================================================================
{
  const fx = makeFixtureEnv();
  const tokA = await authorizeAndGetTokens(fx.call, 'Bearer supa_jwt_user_a', true);

  // Consentimento true permite linked_only=false
  const allowedUnlinked = await fx.call(
    new Request(`${BASE}/v1/reading/cycles?linked_only=false`, {
      headers: { Authorization: `Bearer ${tokA.access_token}` },
    }),
  );
  assert.equal(allowedUnlinked.status, 200);

  // Reautorização com share_unlinked_readings=false DEVE remover a autorização anterior!
  const tokDowngraded = await authorizeAndGetTokens(fx.call, 'Bearer supa_jwt_user_a', false);
  assert.equal(tokDowngraded.connection_id, tokA.connection_id);
  const deniedUnlinked = await fx.call(
    new Request(`${BASE}/v1/reading/cycles?linked_only=false`, {
      headers: { Authorization: `Bearer ${tokDowngraded.access_token}` },
    }),
  );
  assert.equal(deniedUnlinked.status, 403);
  assert.equal(((await deniedUnlinked.json()) as any).error.code, 'UNLINKED_CONSENT_REQUIRED');

  // Outro cliente OAuth autenticado NÃO pode revogar a connection_id do Folbit (403)
  const foreignRevokeByConn = await fx.call(
    new Request(`${BASE}/v1/oauth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        connection_id: tokDowngraded.connection_id,
        client_id: OTHER_CLIENT_ID,
        client_secret: OTHER_CLIENT_SECRET,
      }),
    }),
  );
  assert.equal(foreignRevokeByConn.status, 403);
  assert.equal(((await foreignRevokeByConn.json()) as any).error.code, 'INSUFFICIENT_SCOPE');

  // Outro cliente também NÃO pode revogar o token do Folbit (403)
  const foreignRevokeByToken = await fx.call(
    new Request(`${BASE}/v1/oauth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        token: tokDowngraded.refresh_token,
        client_id: OTHER_CLIENT_ID,
        client_secret: OTHER_CLIENT_SECRET,
      }),
    }),
  );
  assert.equal(foreignRevokeByToken.status, 403);

  // Token do Folbit ainda funciona porque tentativas do outro cliente foram bloqueadas
  const stillActive = await fx.call(
    new Request(`${BASE}/v1/reading/cycles`, {
      headers: { Authorization: `Bearer ${tokDowngraded.access_token}` },
    }),
  );
  assert.equal(stillActive.status, 200);

  // Token próprio + connection_id diferente (mismatch) → 403
  const mismatchRevoke = await fx.call(
    new Request(`${BASE}/v1/oauth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        token: tokDowngraded.refresh_token,
        connection_id: '99999999-9999-4999-8999-999999999999',
        client_id: FOLBIT_CLIENT_ID,
        client_secret: FOLBIT_CLIENT_SECRET,
      }),
    }),
  );
  assert.equal(mismatchRevoke.status, 403);

  // Cliente dono revoga sua própria connection_id → 200 e invalida tokens
  const ownerRevoke = await fx.call(
    new Request(`${BASE}/v1/oauth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        connection_id: tokDowngraded.connection_id,
        client_id: FOLBIT_CLIENT_ID,
        client_secret: FOLBIT_CLIENT_SECRET,
      }),
    }),
  );
  assert.equal(ownerRevoke.status, 200);
  const afterOwnerRevoke = await fx.call(
    new Request(`${BASE}/v1/reading/cycles`, {
      headers: { Authorization: `Bearer ${tokDowngraded.access_token}` },
    }),
  );
  assert.equal(afterOwnerRevoke.status, 401);
}

// ============================================================================
// TESTE 8: Redirecionamento HTML de navegador em GET /v1/oauth/authorize
// ============================================================================
{
  const fx = makeFixtureEnv();
  const pkce = generatePkcePair();
  const qs = new URLSearchParams({
    response_type: 'code',
    client_id: FOLBIT_CLIENT_ID,
    redirect_uri: FOLBIT_REDIRECT,
    scope: 'criaki:reading.read',
    state: 'state_browser_redirect_0000000001',
    code_challenge: pkce.challenge,
    code_challenge_method: 'S256',
  }).toString();

  // Navegador envia Accept: text/html → 302 para /oauth/folbit na SPA do Criaki
  const htmlRes = await fx.call(
    new Request(`${BASE}/v1/oauth/authorize?${qs}`, {
      headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
    }),
  );
  assert.equal(htmlRes.status, 302);
  const loc = new URL(htmlRes.headers.get('location')!);
  assert.equal(loc.origin, 'https://app.criaki.test');
  assert.equal(loc.pathname, '/oauth/folbit');
  assert.equal(loc.searchParams.get('client_id'), FOLBIT_CLIENT_ID);
  assert.equal(loc.searchParams.get('code_challenge'), pkce.challenge);

  // SPA busca JSON com Accept: application/json → 200 descriptor
  const jsonRes = await fx.call(
    new Request(`${BASE}/v1/oauth/authorize?${qs}`, {
      headers: { Accept: 'application/json' },
    }),
  );
  assert.equal(jsonRes.status, 200);
  const desc = (await jsonRes.json()) as { consent_required: boolean; client_name: string };
  assert.equal(desc.consent_required, true);
  assert.equal(desc.client_name, 'Folbit');

  // POST sem sessão Supabase → 401
  const unauthPost = await fx.call(
    new Request(`${BASE}/v1/oauth/authorize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        response_type: 'code',
        client_id: FOLBIT_CLIENT_ID,
        redirect_uri: FOLBIT_REDIRECT,
        scope: 'criaki:reading.read',
        state: 'state_browser_redirect_0000000001',
        code_challenge: pkce.challenge,
        code_challenge_method: 'S256',
        approved: 'true',
      }),
    }),
  );
  assert.equal(unauthPost.status, 401);

  // Round-trip usando os helpers reais da página /oauth/folbit (recusa + aprovação + troca PKCE)
  const parsed = parseFolbitAuthorizeSearch(loc.search);
  assert.equal(parsed.valid, true);
  const localFetch: typeof fetch = async (input, init) => fx.call(new Request(String(input), init));
  const uiDesc = await fetchFolbitConsentDescriptor(`${BASE}/v1/oauth/authorize`, loc.search, localFetch, 'anon_key');
  assert.equal(uiDesc.client_name, 'Folbit');

  const denied = await submitFolbitConsentDecision(
    `${BASE}/v1/oauth/authorize`,
    { params: parsed, supabaseAccessToken: 'supa_jwt_user_a', approved: false, shareUnlinkedReadings: false },
    localFetch,
  );
  assert.equal(denied.approved, false);
  assert.equal(new URL(denied.redirect_to).searchParams.get('error'), 'access_denied');

  const approved = await submitFolbitConsentDecision(
    `${BASE}/v1/oauth/authorize`,
    { params: parsed, supabaseAccessToken: 'supa_jwt_user_a', approved: true, shareUnlinkedReadings: true },
    localFetch,
  );
  assert.equal(approved.approved, true);
  const approvedCode = new URL(approved.redirect_to).searchParams.get('code')!;
  const exchanged = await fx.call(
    new Request(`${BASE}/v1/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: approvedCode,
        redirect_uri: FOLBIT_REDIRECT,
        client_id: FOLBIT_CLIENT_ID,
        client_secret: FOLBIT_CLIENT_SECRET,
        code_verifier: pkce.verifier,
      }),
    }),
  );
  assert.equal(exchanged.status, 200);
}

// ============================================================================
// TESTE 9: Confirmação lógica obrigatória (GRANT-LOGICO-CATALOGO-V1) + OAuth
// nativo Supabase (openid, PKCE S256, cliente confidencial client_secret_basic)
// ============================================================================
{
  const fx = makeFixtureEnv();
  const oidcEnv = {
    FOLBIT_OAUTH_AUTHORIZE_URL: 'https://proj.supabase.co/auth/v1/oauth/authorize',
    FOLBIT_OAUTH_TOKEN_URL: 'https://proj.supabase.co/auth/v1/oauth/token',
    FOLBIT_LOGICAL_GRANT_URL: 'https://folbit-teste.example/api/folbit/v1/catalog/grant',
    FOLBIT_OAUTH_SCOPE: 'openid',
    // Padrão já deve ser `client_secret_basic` mesmo sem setar FOLBIT_OAUTH_TOKEN_AUTH_METHOD
  };

  // Sem FOLBIT_LOGICAL_GRANT_URL → falha de forma segura (503) já no start e no callback
  const missingGrantUrlStart = await fx.call(
    new Request(`${BASE}/v1/bridge/connect/start`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_a', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),
    undefined,
    { ...oidcEnv, FOLBIT_LOGICAL_GRANT_URL: undefined },
  );
  assert.equal(missingGrantUrlStart.status, 503);

  // Cliente não-confidencial (`none`) ou `client_secret_post` ou sem secret → rejeitado (503)
  for (const badOAuth of [
    { ...oidcEnv, FOLBIT_OAUTH_CLIENT_SECRET: undefined },
    { ...oidcEnv, FOLBIT_OAUTH_TOKEN_AUTH_METHOD: 'none' },
    { ...oidcEnv, FOLBIT_OAUTH_TOKEN_AUTH_METHOD: 'client_secret_post' },
    { ...oidcEnv, FOLBIT_LOGICAL_GRANT_URL: 'http://insecure.folbit.test/api/folbit/v1/catalog/grant' },
  ]) {
    const res = await fx.call(
      new Request(`${BASE}/v1/bridge/connect/start`, {
        method: 'POST',
        headers: { Authorization: 'Bearer supa_jwt_user_a', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      undefined,
      badOAuth,
    );
    assert.equal(res.status, 503);
  }

  // Validação unitária estrita de validateFolbitCatalogGrantPayload
  assert.equal(
    validateFolbitCatalogGrantPayload({
      granted: true,
      scopes: ['folbit:catalog.read'],
      subject: VALID_FOLBIT_SUBJECT,
      account_label: null,
    }).ok,
    true,
  );
  for (const invalidPayload of [
    { granted: false, scopes: ['folbit:catalog.read'], subject: VALID_FOLBIT_SUBJECT, account_label: null },
    { granted: 'true', scopes: ['folbit:catalog.read'], subject: VALID_FOLBIT_SUBJECT, account_label: null },
    { scopes: ['folbit:catalog.read'], subject: VALID_FOLBIT_SUBJECT, account_label: null },
    { granted: true, scopes: [], subject: VALID_FOLBIT_SUBJECT, account_label: null },
    { granted: true, scopes: ['openid'], subject: VALID_FOLBIT_SUBJECT, account_label: null },
    { granted: true, scopes: ['folbit:catalog.read', 'folbit:catalog.write'], subject: VALID_FOLBIT_SUBJECT, account_label: null },
    { granted: true, scopes: ['folbit:catalog.read'], subject: 'flb_sub_curto', account_label: null },
    { granted: true, scopes: ['folbit:catalog.read'], subject: `flb_sub_${'A'.repeat(64)}`, account_label: null },
    { granted: true, scopes: ['folbit:catalog.read'], subject: 'leitora@folbit.test', account_label: null },
    { granted: true, scopes: ['folbit:catalog.read'], subject: null, account_label: null },
  ]) {
    assert.equal(validateFolbitCatalogGrantPayload(invalidPayload).ok, false);
  }

  // JWT não verificado no id_token/access_token NÃO pode jamais ser usado como fallback de subject!
  const fakeIdToken = [
    Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url'),
    Buffer.from(JSON.stringify({ iss: 'https://proj.supabase.co/auth/v1', sub: 'folbit-supa-user-uuid-999' })).toString('base64url'),
    'sig_placeholder',
  ].join('.');

  const startRes = await fx.call(
    new Request(`${BASE}/v1/bridge/connect/start`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ share_unlinked_readings: false }),
    }),
    undefined,
    oidcEnv,
  );
  assert.equal(startRes.status, 200);
  const startUrl = new URL(((await startRes.json()) as { authorize_url: string }).authorize_url);
  assert.equal(startUrl.origin + startUrl.pathname, 'https://proj.supabase.co/auth/v1/oauth/authorize');
  assert.equal(startUrl.searchParams.get('scope'), 'openid');
  assert.equal(startUrl.searchParams.get('code_challenge_method'), 'S256');
  const state1 = startUrl.searchParams.get('state')!;

  let sawBasicAuth = false;
  let sawLogicalGrant = false;
  const mockSupabaseOidcFetch: typeof fetch = async (input, init) => {
    const reqUrl = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (reqUrl === oidcEnv.FOLBIT_OAUTH_TOKEN_URL) {
      sawBasicAuth = (headers.Authorization ?? '').startsWith('Basic ');
      const bodyStr = String(init?.body ?? '');
      assert.ok(!bodyStr.includes('client_secret='), 'client_secret não deve ir no body em client_secret_basic');
      return new Response(
        JSON.stringify({
          access_token: 'supa_oidc_at_1',
          refresh_token: 'supa_oidc_rt_1',
          id_token: fakeIdToken,
          token_type: 'bearer',
          expires_in: 3600,
          scope: 'openid',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (reqUrl === oidcEnv.FOLBIT_LOGICAL_GRANT_URL) {
      sawLogicalGrant = true;
      assert.equal(init?.method, 'POST');
      assert.equal(headers.Authorization, 'Bearer supa_oidc_at_1');
      const body = JSON.parse(String(init?.body ?? '{}')) as { requested_scope?: string; criaki_subject?: string };
      assert.equal(body.requested_scope, 'folbit:catalog.read');
      assert.ok(body.criaki_subject?.startsWith('crk_sub_'));
      return new Response(
        JSON.stringify({
          granted: true,
          scopes: ['folbit:catalog.read'],
          subject: VALID_FOLBIT_SUBJECT,
          account_label: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response('not found', { status: 404 });
  };

  // Dois callbacks simultâneos com o mesmo state → apenas 1 consome atomicamente
  const makeCbReq = () =>
    new Request(`${BASE}/v1/bridge/connect/callback`, {
      method: 'POST',
      headers: { Authorization: 'Bearer supa_jwt_user_a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'supa_oidc_code_1', state: state1 }),
    });
  const [cbA, cbB] = await Promise.all([
    fx.call(makeCbReq(), mockSupabaseOidcFetch, oidcEnv),
    fx.call(makeCbReq(), mockSupabaseOidcFetch, oidcEnv),
  ]);
  assert.deepEqual([cbA.status, cbB.status].sort((a, b) => a - b), [200, 400]);
  assert.equal(sawBasicAuth, true);
  assert.equal(sawLogicalGrant, true);

  const savedConn = await fx.store.findActiveConnectionByUser('user-a-uuid', 'folbit');
  assert.ok(savedConn);
  assert.equal(savedConn.externalSubject, VALID_FOLBIT_SUBJECT);
  assert.deepEqual(savedConn.outgoingScopes, ['folbit:catalog.read']);

  // Recusa, erro, escopo divergente ou subject ausente/inválido (mesmo com id_token presente!) NÃO concluem conexão
  const failureCases: Array<{
    name: string;
    grantResponse: () => Response | Promise<Response>;
    expectedStatus: number;
    expectedCode: string;
  }> = [
    {
      name: 'granted=false',
      grantResponse: () => new Response(JSON.stringify({ granted: false, scopes: [], subject: null, account_label: null }), { status: 200 }),
      expectedStatus: 403,
      expectedCode: 'INSUFFICIENT_SCOPE',
    },
    {
      name: 'HTTP 403 no grant',
      grantResponse: () => new Response(JSON.stringify({ error: { code: 'INSUFFICIENT_SCOPE' } }), { status: 403 }),
      expectedStatus: 403,
      expectedCode: 'INSUFFICIENT_SCOPE',
    },
    {
      name: 'escopo extra/divergente',
      grantResponse: () => new Response(JSON.stringify({ granted: true, scopes: ['folbit:catalog.read', 'admin'], subject: VALID_FOLBIT_SUBJECT, account_label: null }), { status: 200 }),
      expectedStatus: 403,
      expectedCode: 'INSUFFICIENT_SCOPE',
    },
    {
      name: 'subject ausente mesmo com id_token presente (sem fallback JWT!)',
      grantResponse: () => new Response(JSON.stringify({ granted: true, scopes: ['folbit:catalog.read'], account_label: null }), { status: 200 }),
      expectedStatus: 502,
      expectedCode: 'UPSTREAM_UNAVAILABLE',
    },
    {
      name: 'subject fora do formato flb_sub_<64 hex>',
      grantResponse: () => new Response(JSON.stringify({ granted: true, scopes: ['folbit:catalog.read'], subject: 'flb_sub_invalido', account_label: null }), { status: 200 }),
      expectedStatus: 502,
      expectedCode: 'UPSTREAM_UNAVAILABLE',
    },
    {
      name: 'erro 500 no grant',
      grantResponse: () => new Response('internal error', { status: 500 }),
      expectedStatus: 502,
      expectedCode: 'UPSTREAM_UNAVAILABLE',
    },
  ];

  for (const tc of failureCases) {
    const startFail = await fx.call(
      new Request(`${BASE}/v1/bridge/connect/start`, {
        method: 'POST',
        headers: { Authorization: 'Bearer supa_jwt_user_b', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      undefined,
      oidcEnv,
    );
    const st = new URL(((await startFail.json()) as { authorize_url: string }).authorize_url).searchParams.get('state')!;
    const failFetch: typeof fetch = async input => {
      const reqUrl = String(input);
      if (reqUrl === oidcEnv.FOLBIT_OAUTH_TOKEN_URL) {
        return new Response(
          JSON.stringify({ access_token: 'supa_at_fail', id_token: fakeIdToken, subject: VALID_FOLBIT_SUBJECT, scope: 'openid' }),
          { status: 200 },
        );
      }
      if (reqUrl === oidcEnv.FOLBIT_LOGICAL_GRANT_URL) {
        return tc.grantResponse();
      }
      return new Response('not found', { status: 404 });
    };
    const cbFail = await fx.call(
      new Request(`${BASE}/v1/bridge/connect/callback`, {
        method: 'POST',
        headers: { Authorization: 'Bearer supa_jwt_user_b', 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'supa_code_fail', state: st }),
      }),
      failFetch,
      oidcEnv,
    );
    assert.equal(cbFail.status, tc.expectedStatus, `Caso ${tc.name}: status esperado ${tc.expectedStatus}`);
    assert.equal(((await cbFail.json()) as any).error.code, tc.expectedCode, `Caso ${tc.name}: code esperado ${tc.expectedCode}`);
    assert.equal(await fx.store.findActiveConnectionByUser('user-b-uuid', 'folbit'), null, `Caso ${tc.name}: não deveria criar conexão`);
  }
}

// ============================================================================
// TESTE 10: Banco exclusivo FOLBIT_INTEGRATION_DB_URL + TLS verificado +
// degradação segura com feature desativada e sem DSN (zero fallback SUPABASE_DB_URL)
// ============================================================================
{
  // 10a) Mesmo com SUPABASE_DB_URL configurada, ausência de FOLBIT_INTEGRATION_DB_URL falha (MISSING_DSN)
  const missingDsn = resolveIntegrationDbConfig(
    name => ({ SUPABASE_DB_URL: 'postgresql://postgres:secret@db.example.supabase.co:5432/postgres' }[name]),
  );
  assert.equal(missingDsn.ok, false);
  if (!missingDsn.ok) assert.equal(missingDsn.reason, 'MISSING_DSN');

  // 10b) Rejeita sslmode inseguro (disable, allow, prefer, require, verify-ca)
  for (const mode of ['disable', 'allow', 'prefer', 'require', 'verify-ca']) {
    const insecure = resolveIntegrationDbConfig(
      name => ({
        FOLBIT_INTEGRATION_DB_URL: `postgresql://folbit_integration_svc:pass@db.example.supabase.co:5432/postgres?sslmode=${mode}`,
      }[name]),
    );
    assert.equal(insecure.ok, false, `sslmode=${mode} deveria ser rejeitado`);
    if (!insecure.ok) assert.equal(insecure.reason, 'INSECURE_SSLMODE');
  }

  // 10c) DSN válida com verify-full ou sem sslmode impõe ssl.rejectUnauthorized === true + prepare: false
  const validWithVerifyFull = resolveIntegrationDbConfig(
    name => ({
      FOLBIT_INTEGRATION_DB_URL: 'postgresql://folbit_integration_svc:pass@db.example.supabase.co:6543/postgres?sslmode=verify-full',
    }[name]),
  );
  assert.equal(validWithVerifyFull.ok, true);
  if (validWithVerifyFull.ok) {
    assert.equal(validWithVerifyFull.options.prepare, false);
    assert.equal(validWithVerifyFull.options.ssl.rejectUnauthorized, true);
    assert.ok(!validWithVerifyFull.dsn.includes('sslmode='));
  }

  // 10d) Suporta CA PEM via FOLBIT_INTEGRATION_DB_CA_CERT e rejeita PEM malformado
  const validWithCa = resolveIntegrationDbConfig(
    name => ({
      FOLBIT_INTEGRATION_DB_URL: 'postgresql://folbit_integration_svc:pass@db.example.supabase.co:6543/postgres',
      FOLBIT_INTEGRATION_DB_CA_CERT: '-----BEGIN CERTIFICATE-----\\nMIIB...\\n-----END CERTIFICATE-----',
    }[name]),
  );
  assert.equal(validWithCa.ok, true);
  if (validWithCa.ok) {
    assert.equal(validWithCa.options.ssl.rejectUnauthorized, true);
    assert.ok(validWithCa.options.ssl.ca?.includes('\n'));
  }
  const badCa = resolveIntegrationDbConfig(
    name => ({
      FOLBIT_INTEGRATION_DB_URL: 'postgresql://folbit_integration_svc:pass@db.example.supabase.co:6543/postgres',
      FOLBIT_INTEGRATION_DB_CA_CERT: 'not-a-pem',
    }[name]),
  );
  assert.equal(badCa.ok, false);
  if (!badCa.ok) assert.equal(badCa.reason, 'INVALID_CA_CERT');

  // 10e) Degradação com FOLBIT_INTEGRATION_ENABLED=false e SEM DSN (store factory nunca é chamada!)
  let storeFactoryCalls = 0;
  const nullStoreFactory = () => {
    storeFactoryCalls += 1;
    return null;
  };
  const disabledNoDsnEnv: HandlerEnv = name => ({
    FOLBIT_INTEGRATION_ENABLED: 'false',
    SUPABASE_DB_URL: 'postgresql://postgres:secret@db.example.supabase.co:5432/postgres',
  }[name]);
  const verifyUser = async (auth: string | null) => (auth === 'Bearer supa_jwt_user_a' ? { id: 'user-a-uuid' } : null);

  const connDisabledNoDsn = await handleFolbitIntegrationRequest(
    new Request(`${BASE}/v1/bridge/connection`, { headers: { Authorization: 'Bearer supa_jwt_user_a' } }),
    { store: nullStoreFactory, env: disabledNoDsnEnv, verifySupabaseUser: verifyUser },
  );
  assert.equal(connDisabledNoDsn.status, 200);
  const connBody = (await connDisabledNoDsn.json()) as { available: boolean; connected: boolean };
  assert.equal(connBody.available, false);
  assert.equal(connBody.connected, false);

  const oauthDisabledNoDsn = await handleFolbitIntegrationRequest(
    new Request(`${BASE}/v1/oauth/token`, { method: 'POST' }),
    { store: nullStoreFactory, env: disabledNoDsnEnv, verifySupabaseUser: verifyUser },
  );
  assert.equal(oauthDisabledNoDsn.status, 503);
  assert.equal(storeFactoryCalls, 0, 'Com feature desativada, o store/DSN não deve sequer ser inicializado');

  // 10f) Com FOLBIT_INTEGRATION_ENABLED=true e SEM FOLBIT_INTEGRATION_DB_URL → 503 fail-closed limpo (nunca 500)
  const enabledNoDsn = await handleFolbitIntegrationRequest(
    new Request(`${BASE}/v1/bridge/connection`, { headers: { Authorization: 'Bearer supa_jwt_user_a' } }),
    {
      store: nullStoreFactory,
      env: makeEnv({ FOLBIT_INTEGRATION_ENABLED: 'true', SUPABASE_DB_URL: 'postgresql://postgres:x@db:5432/postgres' }),
      verifySupabaseUser: verifyUser,
    },
  );
  assert.equal(enabledNoDsn.status, 503);
  assert.equal(((await enabledNoDsn.json()) as any).error.code, 'UPSTREAM_UNAVAILABLE');
  assert.equal(storeFactoryCalls, 1);
}

console.log('folbit-integration/handler.test.ts: all assertions passed');
