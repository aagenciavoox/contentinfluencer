// Adaptador SQL direto (porsager `postgres`) para `integracoes_privado` e funções
// allowlisted. NÃO usa PostgREST e NÃO requer expor `integracoes_privado` na Data API.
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

type Row = Record<string, unknown>;

export interface SqlExecutor {
  <T extends Row = Row>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]>;
  begin<R>(fn: (tx: SqlExecutor) => Promise<R>): Promise<R>;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function toIsoOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return toIso(value);
}

function mapConnection(row: Row): ConnectionRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    provider: 'folbit',
    status: row.status as ConnectionRecord['status'],
    incomingClientId: typeof row.incoming_client_id === 'string' ? row.incoming_client_id : null,
    externalSubject: String(row.external_subject),
    externalAccountLabel: typeof row.external_account_label === 'string' ? row.external_account_label : null,
    outgoingScopes: Array.isArray(row.outgoing_scopes) ? row.outgoing_scopes.map(String) : [],
    incomingScopes: Array.isArray(row.incoming_scopes) ? row.incoming_scopes.map(String) : [],
    shareUnlinkedReadings: Boolean(row.share_unlinked_readings),
    outgoingAccessTokenEnc: typeof row.outgoing_access_token_enc === 'string' ? row.outgoing_access_token_enc : null,
    outgoingRefreshTokenEnc: typeof row.outgoing_refresh_token_enc === 'string' ? row.outgoing_refresh_token_enc : null,
    outgoingTokenExpiresAt: toIsoOrNull(row.outgoing_token_expires_at),
    lastCatalogSyncAt: toIsoOrNull(row.last_catalog_sync_at),
    lastReadingPullAt: toIsoOrNull(row.last_reading_pull_at),
    updatedAt: toIso(row.updated_at),
    revokedAt: toIsoOrNull(row.revoked_at),
  };
}

function mapPkce(row: Row): OAuthPkceCodeRecord {
  return {
    id: String(row.id),
    direction: row.direction as OAuthPkceCodeRecord['direction'],
    userId: String(row.user_id),
    clientId: String(row.client_id),
    stateHash: String(row.state_hash),
    codeHash: typeof row.code_hash === 'string' ? row.code_hash : null,
    codeChallenge: String(row.code_challenge),
    codeChallengeMethod: 'S256',
    codeVerifierEnc: typeof row.code_verifier_enc === 'string' ? row.code_verifier_enc : null,
    redirectUri: String(row.redirect_uri),
    scope: String(row.scope),
    shareUnlinkedReadings: Boolean(row.share_unlinked_readings),
    expiresAt: toIso(row.expires_at),
    consumedAt: toIsoOrNull(row.consumed_at),
  };
}

function mapToken(row: Row): OAuthTokenRecord {
  return {
    id: String(row.id),
    connectionId: String(row.connection_id),
    userId: String(row.user_id),
    clientId: String(row.client_id),
    familyId: String(row.family_id),
    tokenKind: row.token_kind as 'access' | 'refresh',
    tokenHash: String(row.token_hash),
    scope: 'criaki:reading.read',
    expiresAt: toIso(row.expires_at),
    rotatedAt: toIsoOrNull(row.rotated_at),
    revokedAt: toIsoOrNull(row.revoked_at),
  };
}

export class PostgresFolbitStore implements FolbitIntegrationStore {
  private readonly sql: SqlExecutor;

  constructor(sql: SqlExecutor) {
    this.sql = sql;
  }

  async findOAuthClient(clientId: string): Promise<OAuthClientRecord | null> {
    const rows = await this.sql`
      select client_id, name, client_secret_hash, redirect_uris, allowed_scopes, active
        from integracoes_privado.oauth_clients
       where client_id = ${clientId}
       limit 1
    `;
    const row = rows[0];
    if (!row) return null;
    return {
      clientId: String(row.client_id),
      name: String(row.name),
      clientSecretHash: String(row.client_secret_hash),
      redirectUris: Array.isArray(row.redirect_uris) ? row.redirect_uris.map(String) : [],
      allowedScopes: Array.isArray(row.allowed_scopes) ? row.allowed_scopes.map(String) : [],
      active: Boolean(row.active),
    };
  }

  async savePkceCode(record: OAuthPkceCodeRecord): Promise<void> {
    await this.sql`
      insert into integracoes_privado.oauth_pkce_codes (
        id, direction, user_id, client_id, state_hash, code_hash,
        code_challenge, code_challenge_method, code_verifier_enc,
        redirect_uri, scope, share_unlinked_readings, expires_at, consumed_at
      ) values (
        ${record.id}::uuid,
        ${record.direction},
        ${record.userId}::uuid,
        ${record.clientId},
        ${record.stateHash},
        ${record.codeHash},
        ${record.codeChallenge},
        ${record.codeChallengeMethod},
        ${record.codeVerifierEnc},
        ${record.redirectUri},
        ${record.scope},
        ${record.shareUnlinkedReadings},
        ${record.expiresAt}::timestamptz,
        ${record.consumedAt}::timestamptz
      )
    `;
  }

  async consumeBridgePkceState(
    stateHash: string,
    userId: string,
    nowIso: string,
  ): Promise<OAuthPkceCodeRecord | null> {
    return this.sql.begin(async tx => {
      const rows = await tx`
        select *
          from integracoes_privado.oauth_pkce_codes
         where state_hash = ${stateHash}
           and direction = 'criaki_to_folbit'
           for update
      `;
      const row = rows[0];
      if (!row) return null;
      const pkce = mapPkce(row);
      if (
        pkce.userId !== userId ||
        pkce.consumedAt !== null ||
        Date.parse(pkce.expiresAt) <= Date.parse(nowIso) ||
        !pkce.codeVerifierEnc
      ) {
        return null;
      }
      const updated = await tx`
        update integracoes_privado.oauth_pkce_codes
           set consumed_at = ${nowIso}::timestamptz
         where id = ${pkce.id}::uuid
           and consumed_at is null
         returning *
      `;
      return updated[0] ? mapPkce(updated[0]) : null;
    });
  }

  async consumeAuthorizationCodeAndIssueTokens(
    input: ConsumeAuthCodeInput,
  ): Promise<ConsumeAuthCodeResult> {
    const rows = await this.sql`
      select result_code, connection_id, user_id, share_unlinked_readings
        from integracoes_privado.consume_authorization_code(
          ${input.codeHash},
          ${input.clientId},
          ${input.redirectUri},
          ${input.expectedChallenge},
          ${input.defaultExternalSubject},
          ${input.familyId}::uuid,
          ${input.accessTokenId}::uuid,
          ${input.accessTokenHash},
          ${input.accessExpiresAt}::timestamptz,
          ${input.refreshTokenId}::uuid,
          ${input.refreshTokenHash},
          ${input.refreshExpiresAt}::timestamptz,
          ${input.nowIso}::timestamptz
        )
    `;
    const row = rows[0];
    if (!row || row.result_code !== 'OK') {
      const reason = row?.result_code === 'PKCE_MISMATCH' ? 'PKCE_MISMATCH' : 'INVALID_CODE';
      return { ok: false, reason };
    }
    return {
      ok: true,
      connectionId: String(row.connection_id),
      userId: String(row.user_id),
      shareUnlinkedReadings: Boolean(row.share_unlinked_readings),
    };
  }

  async rotateRefreshTokenAndIssueTokens(
    input: RotateRefreshTokenInput,
  ): Promise<RotateRefreshTokenResult> {
    const rows = await this.sql`
      select result_code, connection_id, user_id
        from integracoes_privado.rotate_refresh_token(
          ${input.refreshTokenHash},
          ${input.clientId},
          ${input.nextAccessId}::uuid,
          ${input.nextAccessHash},
          ${input.nextAccessExpiresAt}::timestamptz,
          ${input.nextRefreshId}::uuid,
          ${input.nextRefreshHash},
          ${input.nextRefreshExpiresAt}::timestamptz,
          ${input.nowIso}::timestamptz
        )
    `;
    const row = rows[0];
    if (!row || row.result_code !== 'OK') {
      const reason = row?.result_code === 'TOKEN_REUSE_DETECTED' ? 'TOKEN_REUSE_DETECTED' : 'TOKEN_REVOKED';
      return { ok: false, reason };
    }
    return {
      ok: true,
      connectionId: String(row.connection_id),
      userId: String(row.user_id),
    };
  }

  async revokeForClient(input: {
    clientId: string;
    tokenHash: string | null;
    connectionId: string | null;
    revokedAt: string;
  }): Promise<RevokeByClientResult> {
    return this.sql.begin(async tx => {
      let targetConnectionId: string | null = null;

      if (input.tokenHash) {
        const tokRows = await tx`
          select connection_id, client_id
            from integracoes_privado.oauth_tokens
           where token_hash = ${input.tokenHash}
             for update
        `;
        const tok = tokRows[0];
        if (tok) {
          if (String(tok.client_id) !== input.clientId) {
            return { ok: false, reason: 'FORBIDDEN_CLIENT' };
          }
          if (input.connectionId && String(tok.connection_id) !== input.connectionId) {
            return { ok: false, reason: 'FORBIDDEN_CLIENT' };
          }
          targetConnectionId = String(tok.connection_id);
        }
      }

      if (!targetConnectionId && input.connectionId) {
        const connRows = await tx`
          select id, incoming_client_id
            from integracoes_privado.conexoes
           where id = ${input.connectionId}::uuid
             for update
        `;
        const conn = connRows[0];
        if (!conn) return { ok: true, revoked: false };
        if (String(conn.incoming_client_id ?? '') !== input.clientId) {
          return { ok: false, reason: 'FORBIDDEN_CLIENT' };
        }
        targetConnectionId = String(conn.id);
      }

      if (!targetConnectionId) {
        return { ok: true, revoked: false };
      }

      await tx`
        update integracoes_privado.oauth_tokens
           set revoked_at = ${input.revokedAt}::timestamptz
         where connection_id = ${targetConnectionId}::uuid
           and revoked_at is null
      `;
      await tx`
        update integracoes_privado.conexoes
           set status = 'revoked',
               revoked_at = ${input.revokedAt}::timestamptz,
               updated_at = ${input.revokedAt}::timestamptz,
               outgoing_access_token_enc = null,
               outgoing_refresh_token_enc = null,
               outgoing_token_expires_at = null
         where id = ${targetConnectionId}::uuid
      `;
      await tx`
        update public.integracao_conexoes_resumo
           set status = 'revoked',
               revoked_at = ${input.revokedAt}::timestamptz,
               updated_at = ${input.revokedAt}::timestamptz
         where connection_id = ${targetConnectionId}::uuid
      `;

      return { ok: true, revoked: true };
    });
  }

  async findActiveConnectionByUser(userId: string, provider: 'folbit'): Promise<ConnectionRecord | null> {
    const rows = await this.sql`
      select *
        from integracoes_privado.conexoes
       where user_id = ${userId}::uuid
         and provider = ${provider}
         and status = 'active'
         and revoked_at is null
       limit 1
    `;
    return rows[0] ? mapConnection(rows[0]) : null;
  }

  async findConnectionById(connectionId: string): Promise<ConnectionRecord | null> {
    const rows = await this.sql`
      select *
        from integracoes_privado.conexoes
       where id = ${connectionId}::uuid
       limit 1
    `;
    return rows[0] ? mapConnection(rows[0]) : null;
  }

  async upsertActiveConnection(connection: ConnectionRecord): Promise<ConnectionRecord> {
    return this.sql.begin(async tx => {
      const rows = await tx`
        insert into integracoes_privado.conexoes (
          id, user_id, provider, status, incoming_client_id, external_subject,
          external_account_label, outgoing_scopes, incoming_scopes,
          share_unlinked_readings, outgoing_access_token_enc,
          outgoing_refresh_token_enc, outgoing_token_expires_at,
          last_catalog_sync_at, last_reading_pull_at, updated_at, revoked_at
        ) values (
          ${connection.id}::uuid,
          ${connection.userId}::uuid,
          ${connection.provider},
          ${connection.status},
          ${connection.incomingClientId},
          ${connection.externalSubject},
          ${connection.externalAccountLabel},
          ${connection.outgoingScopes},
          ${connection.incomingScopes},
          ${connection.shareUnlinkedReadings},
          ${connection.outgoingAccessTokenEnc},
          ${connection.outgoingRefreshTokenEnc},
          ${connection.outgoingTokenExpiresAt}::timestamptz,
          ${connection.lastCatalogSyncAt}::timestamptz,
          ${connection.lastReadingPullAt}::timestamptz,
          ${connection.updatedAt}::timestamptz,
          ${connection.revokedAt}::timestamptz
        )
        on conflict (id) do update set
          status = excluded.status,
          incoming_client_id = coalesce(excluded.incoming_client_id, integracoes_privado.conexoes.incoming_client_id),
          external_subject = excluded.external_subject,
          external_account_label = excluded.external_account_label,
          outgoing_scopes = excluded.outgoing_scopes,
          incoming_scopes = excluded.incoming_scopes,
          share_unlinked_readings = excluded.share_unlinked_readings,
          outgoing_access_token_enc = excluded.outgoing_access_token_enc,
          outgoing_refresh_token_enc = excluded.outgoing_refresh_token_enc,
          outgoing_token_expires_at = excluded.outgoing_token_expires_at,
          last_catalog_sync_at = excluded.last_catalog_sync_at,
          last_reading_pull_at = excluded.last_reading_pull_at,
          updated_at = excluded.updated_at,
          revoked_at = excluded.revoked_at
        returning *
      `;

      await tx`
        insert into public.integracao_conexoes_resumo (
          connection_id, user_id, provider, status, external_account_label,
          outgoing_scopes, incoming_scopes, share_unlinked_readings,
          last_catalog_sync_at, last_reading_pull_at, updated_at, revoked_at
        ) values (
          ${connection.id}::uuid,
          ${connection.userId}::uuid,
          ${connection.provider},
          ${connection.status},
          ${connection.externalAccountLabel},
          ${connection.outgoingScopes},
          ${connection.incomingScopes},
          ${connection.shareUnlinkedReadings},
          ${connection.lastCatalogSyncAt}::timestamptz,
          ${connection.lastReadingPullAt}::timestamptz,
          ${connection.updatedAt}::timestamptz,
          ${connection.revokedAt}::timestamptz
        )
        on conflict (connection_id) do update set
          status = excluded.status,
          external_account_label = excluded.external_account_label,
          outgoing_scopes = excluded.outgoing_scopes,
          incoming_scopes = excluded.incoming_scopes,
          share_unlinked_readings = excluded.share_unlinked_readings,
          last_catalog_sync_at = excluded.last_catalog_sync_at,
          last_reading_pull_at = excluded.last_reading_pull_at,
          updated_at = excluded.updated_at,
          revoked_at = excluded.revoked_at
      `;

      return mapConnection(rows[0]);
    });
  }

  async revokeConnection(connectionId: string, revokedAt: string): Promise<void> {
    await this.sql.begin(async tx => {
      await tx`
        update integracoes_privado.conexoes
           set status = 'revoked',
               revoked_at = ${revokedAt}::timestamptz,
               updated_at = ${revokedAt}::timestamptz,
               outgoing_access_token_enc = null,
               outgoing_refresh_token_enc = null,
               outgoing_token_expires_at = null
         where id = ${connectionId}::uuid
      `;
      await tx`
        update public.integracao_conexoes_resumo
           set status = 'revoked',
               revoked_at = ${revokedAt}::timestamptz,
               updated_at = ${revokedAt}::timestamptz
         where connection_id = ${connectionId}::uuid
      `;
    });
  }

  async touchReadingPull(connectionId: string, at: string): Promise<void> {
    await this.sql`
      update integracoes_privado.conexoes
         set last_reading_pull_at = ${at}::timestamptz,
             updated_at = ${at}::timestamptz
       where id = ${connectionId}::uuid
    `;
    await this.sql`
      update public.integracao_conexoes_resumo
         set last_reading_pull_at = ${at}::timestamptz,
             updated_at = ${at}::timestamptz
       where connection_id = ${connectionId}::uuid
    `;
  }

  async findTokenByHash(tokenHash: string): Promise<OAuthTokenRecord | null> {
    const rows = await this.sql`
      select *
        from integracoes_privado.oauth_tokens
       where token_hash = ${tokenHash}
       limit 1
    `;
    return rows[0] ? mapToken(rows[0]) : null;
  }

  async revokeAllTokensForConnection(connectionId: string, revokedAt: string): Promise<void> {
    await this.sql`
      update integracoes_privado.oauth_tokens
         set revoked_at = ${revokedAt}::timestamptz
       where connection_id = ${connectionId}::uuid
         and revoked_at is null
    `;
  }

  async pullReadingChanges(query: PullChangesQuery): Promise<StoredChangeRow[]> {
    const rows = await this.sql`
      select commit_txid::text as commit_txid, sync_seq::text as sync_seq, entity, action, payload
        from integracoes_privado.pull_reading_changes(
          ${query.userId}::uuid,
          ${query.afterTxid !== null ? String(query.afterTxid) : null}::xid8,
          ${query.afterSeq}::bigint,
          ${query.linkedOnly}::boolean,
          ${query.limit}::integer
        )
    `;
    return rows.map(row => ({
      commitTxid: Number(row.commit_txid),
      syncSeq: Number(row.sync_seq),
      entity: row.entity as StoredChangeRow['entity'],
      action: row.action as StoredChangeRow['action'],
      payload: (typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload) as
        | ReadingCycleV1
        | ProgressEventV1,
    }));
  }

  async listReadingCycles(query: ListCyclesQuery): Promise<StoredCycleRow[]> {
    const rows = await this.sql`
      select commit_txid::text as commit_txid, sync_seq::text as sync_seq, payload
        from integracoes_privado.list_reading_cycles(
          ${query.userId}::uuid,
          ${query.folbitWorkId}::text,
          ${query.folbitEditionId}::text,
          ${query.status}::text,
          ${query.linkedOnly}::boolean,
          ${query.includeDeleted}::boolean,
          ${query.afterTxid !== null ? String(query.afterTxid) : null}::xid8,
          ${query.afterSeq}::bigint,
          ${query.limit}::integer
        )
    `;
    return rows.map(row => ({
      commitTxid: Number(row.commit_txid),
      syncSeq: Number(row.sync_seq),
      payload: (typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload) as ReadingCycleV1,
    }));
  }

  async listProgressEvents(query: ListEventsQuery): Promise<StoredEventRow[]> {
    const rows = await this.sql`
      select commit_txid::text as commit_txid, sync_seq::text as sync_seq, payload
        from integracoes_privado.list_progress_events(
          ${query.userId}::uuid,
          ${query.readingId}::uuid,
          ${query.fromDate}::date,
          ${query.toDate}::date,
          ${query.linkedOnly}::boolean,
          ${query.includeDeleted}::boolean,
          ${query.afterTxid !== null ? String(query.afterTxid) : null}::xid8,
          ${query.afterSeq}::bigint,
          ${query.limit}::integer
        )
    `;
    return rows.map(row => ({
      commitTxid: Number(row.commit_txid),
      syncSeq: Number(row.sync_seq),
      payload: (typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload) as ProgressEventV1,
    }));
  }
}

/** Alias mantido para compatibilidade de importação interna. */
export const SupabaseFolbitStore = PostgresFolbitStore;
