// Adaptador Supabase (server-side) para o schema privado `integracoes_privado`
// e funções RPC allowlisted. Nunca exposto ao frontend nem a tokens OAuth.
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

type Row = Record<string, unknown>;

interface SupabaseLikeClient {
  schema(name: string): {
    from(table: string): any;
    rpc(fn: string, params?: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }>;
  };
  from(table: string): any;
}

function mapConnection(row: Row): ConnectionRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    provider: 'folbit',
    status: row.status as ConnectionRecord['status'],
    externalSubject: String(row.external_subject),
    externalAccountLabel: typeof row.external_account_label === 'string' ? row.external_account_label : null,
    outgoingScopes: Array.isArray(row.outgoing_scopes) ? row.outgoing_scopes.map(String) : [],
    incomingScopes: Array.isArray(row.incoming_scopes) ? row.incoming_scopes.map(String) : [],
    shareUnlinkedReadings: Boolean(row.share_unlinked_readings),
    outgoingAccessTokenEnc: typeof row.outgoing_access_token_enc === 'string' ? row.outgoing_access_token_enc : null,
    outgoingRefreshTokenEnc: typeof row.outgoing_refresh_token_enc === 'string' ? row.outgoing_refresh_token_enc : null,
    outgoingTokenExpiresAt: typeof row.outgoing_token_expires_at === 'string' ? row.outgoing_token_expires_at : null,
    lastCatalogSyncAt: typeof row.last_catalog_sync_at === 'string' ? row.last_catalog_sync_at : null,
    lastReadingPullAt: typeof row.last_reading_pull_at === 'string' ? row.last_reading_pull_at : null,
    updatedAt: String(row.updated_at),
    revokedAt: typeof row.revoked_at === 'string' ? row.revoked_at : null,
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
    expiresAt: String(row.expires_at),
    consumedAt: typeof row.consumed_at === 'string' ? row.consumed_at : null,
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
    expiresAt: String(row.expires_at),
    rotatedAt: typeof row.rotated_at === 'string' ? row.rotated_at : null,
    revokedAt: typeof row.revoked_at === 'string' ? row.revoked_at : null,
  };
}

export class SupabaseFolbitStore implements FolbitIntegrationStore {
  private readonly client: SupabaseLikeClient;

  constructor(client: SupabaseLikeClient) {
    this.client = client;
  }

  private get priv() {
    return this.client.schema('integracoes_privado');
  }

  async findOAuthClient(clientId: string): Promise<OAuthClientRecord | null> {
    const { data, error } = await this.priv
      .from('oauth_clients')
      .select('client_id, name, client_secret_hash, redirect_uris, allowed_scopes, active')
      .eq('client_id', clientId)
      .maybeSingle();
    if (error) throw new Error(`oauth_clients: ${error.message}`);
    if (!data) return null;
    const row = data as Row;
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
    const { error } = await this.priv.from('oauth_pkce_codes').insert({
      id: record.id,
      direction: record.direction,
      user_id: record.userId,
      client_id: record.clientId,
      state_hash: record.stateHash,
      code_hash: record.codeHash,
      code_challenge: record.codeChallenge,
      code_challenge_method: record.codeChallengeMethod,
      code_verifier_enc: record.codeVerifierEnc,
      redirect_uri: record.redirectUri,
      scope: record.scope,
      share_unlinked_readings: record.shareUnlinkedReadings,
      expires_at: record.expiresAt,
      consumed_at: record.consumedAt,
    });
    if (error) throw new Error(`savePkceCode: ${error.message}`);
  }

  async findPkceByCodeHash(codeHash: string): Promise<OAuthPkceCodeRecord | null> {
    const { data, error } = await this.priv
      .from('oauth_pkce_codes')
      .select('*')
      .eq('code_hash', codeHash)
      .maybeSingle();
    if (error) throw new Error(`findPkceByCodeHash: ${error.message}`);
    return data ? mapPkce(data as Row) : null;
  }

  async findPkceByStateHash(stateHash: string): Promise<OAuthPkceCodeRecord | null> {
    const { data, error } = await this.priv
      .from('oauth_pkce_codes')
      .select('*')
      .eq('state_hash', stateHash)
      .maybeSingle();
    if (error) throw new Error(`findPkceByStateHash: ${error.message}`);
    return data ? mapPkce(data as Row) : null;
  }

  async markPkceConsumed(id: string, consumedAt: string): Promise<void> {
    const { error } = await this.priv
      .from('oauth_pkce_codes')
      .update({ consumed_at: consumedAt })
      .eq('id', id);
    if (error) throw new Error(`markPkceConsumed: ${error.message}`);
  }

  async findActiveConnectionByUser(userId: string, provider: 'folbit'): Promise<ConnectionRecord | null> {
    const { data, error } = await this.priv
      .from('conexoes')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', provider)
      .eq('status', 'active')
      .is('revoked_at', null)
      .maybeSingle();
    if (error) throw new Error(`findActiveConnectionByUser: ${error.message}`);
    return data ? mapConnection(data as Row) : null;
  }

  async findConnectionById(connectionId: string): Promise<ConnectionRecord | null> {
    const { data, error } = await this.priv
      .from('conexoes')
      .select('*')
      .eq('id', connectionId)
      .maybeSingle();
    if (error) throw new Error(`findConnectionById: ${error.message}`);
    return data ? mapConnection(data as Row) : null;
  }

  async upsertActiveConnection(connection: ConnectionRecord): Promise<ConnectionRecord> {
    const { data, error } = await this.priv
      .from('conexoes')
      .upsert({
        id: connection.id,
        user_id: connection.userId,
        provider: connection.provider,
        status: connection.status,
        external_subject: connection.externalSubject,
        external_account_label: connection.externalAccountLabel,
        outgoing_scopes: connection.outgoingScopes,
        incoming_scopes: connection.incomingScopes,
        share_unlinked_readings: connection.shareUnlinkedReadings,
        outgoing_access_token_enc: connection.outgoingAccessTokenEnc,
        outgoing_refresh_token_enc: connection.outgoingRefreshTokenEnc,
        outgoing_token_expires_at: connection.outgoingTokenExpiresAt,
        last_catalog_sync_at: connection.lastCatalogSyncAt,
        last_reading_pull_at: connection.lastReadingPullAt,
        updated_at: connection.updatedAt,
        revoked_at: connection.revokedAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(`upsertActiveConnection: ${error.message}`);

    // Atualiza projeção pública sanitizada (zero credenciais)
    await this.client.from('integracao_conexoes_resumo').upsert({
      connection_id: connection.id,
      user_id: connection.userId,
      provider: connection.provider,
      status: connection.status,
      external_account_label: connection.externalAccountLabel,
      outgoing_scopes: connection.outgoingScopes,
      incoming_scopes: connection.incomingScopes,
      share_unlinked_readings: connection.shareUnlinkedReadings,
      last_catalog_sync_at: connection.lastCatalogSyncAt,
      last_reading_pull_at: connection.lastReadingPullAt,
      updated_at: connection.updatedAt,
      revoked_at: connection.revokedAt,
    });

    return mapConnection(data as Row);
  }

  async revokeConnection(connectionId: string, revokedAt: string): Promise<void> {
    const { error } = await this.priv
      .from('conexoes')
      .update({
        status: 'revoked',
        revoked_at: revokedAt,
        updated_at: revokedAt,
        outgoing_access_token_enc: null,
        outgoing_refresh_token_enc: null,
        outgoing_token_expires_at: null,
      })
      .eq('id', connectionId);
    if (error) throw new Error(`revokeConnection: ${error.message}`);

    await this.client
      .from('integracao_conexoes_resumo')
      .update({ status: 'revoked', revoked_at: revokedAt, updated_at: revokedAt })
      .eq('connection_id', connectionId);
  }

  async touchReadingPull(connectionId: string, at: string): Promise<void> {
    await this.priv
      .from('conexoes')
      .update({ last_reading_pull_at: at, updated_at: at })
      .eq('id', connectionId);
    await this.client
      .from('integracao_conexoes_resumo')
      .update({ last_reading_pull_at: at, updated_at: at })
      .eq('connection_id', connectionId);
  }

  async saveTokens(tokens: OAuthTokenRecord[]): Promise<void> {
    const { error } = await this.priv.from('oauth_tokens').insert(
      tokens.map(t => ({
        id: t.id,
        connection_id: t.connectionId,
        user_id: t.userId,
        client_id: t.clientId,
        family_id: t.familyId,
        token_kind: t.tokenKind,
        token_hash: t.tokenHash,
        scope: t.scope,
        expires_at: t.expiresAt,
        rotated_at: t.rotatedAt,
        revoked_at: t.revokedAt,
      })),
    );
    if (error) throw new Error(`saveTokens: ${error.message}`);
  }

  async findTokenByHash(tokenHash: string): Promise<OAuthTokenRecord | null> {
    const { data, error } = await this.priv
      .from('oauth_tokens')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (error) throw new Error(`findTokenByHash: ${error.message}`);
    return data ? mapToken(data as Row) : null;
  }

  async markTokenRotated(tokenId: string, rotatedAt: string): Promise<void> {
    const { error } = await this.priv
      .from('oauth_tokens')
      .update({ rotated_at: rotatedAt })
      .eq('id', tokenId);
    if (error) throw new Error(`markTokenRotated: ${error.message}`);
  }

  async revokeTokenFamily(familyId: string, revokedAt: string): Promise<void> {
    const { error } = await this.priv
      .from('oauth_tokens')
      .update({ revoked_at: revokedAt })
      .eq('family_id', familyId)
      .is('revoked_at', null);
    if (error) throw new Error(`revokeTokenFamily: ${error.message}`);
  }

  async revokeAllTokensForConnection(connectionId: string, revokedAt: string): Promise<void> {
    const { error } = await this.priv
      .from('oauth_tokens')
      .update({ revoked_at: revokedAt })
      .eq('connection_id', connectionId)
      .is('revoked_at', null);
    if (error) throw new Error(`revokeAllTokensForConnection: ${error.message}`);
  }

  async pullReadingChanges(query: PullChangesQuery): Promise<StoredChangeRow[]> {
    const { data, error } = await this.priv.rpc('pull_reading_changes', {
      p_user_id: query.userId,
      p_after_txid: query.afterTxid !== null ? String(query.afterTxid) : null,
      p_after_seq: query.afterSeq,
      p_linked_only: query.linkedOnly,
      p_limit: query.limit,
    });
    if (error) throw new Error(`pull_reading_changes: ${error.message}`);
    return ((data as Row[]) ?? []).map(row => ({
      commitTxid: Number(row.commit_txid),
      syncSeq: Number(row.sync_seq),
      entity: row.entity as StoredChangeRow['entity'],
      action: row.action as StoredChangeRow['action'],
      payload: row.payload as ReadingCycleV1 | ProgressEventV1,
    }));
  }

  async listReadingCycles(query: ListCyclesQuery): Promise<StoredCycleRow[]> {
    const { data, error } = await this.priv.rpc('list_reading_cycles', {
      p_user_id: query.userId,
      p_folbit_work_id: query.folbitWorkId,
      p_folbit_edition_id: query.folbitEditionId,
      p_status: query.status,
      p_linked_only: query.linkedOnly,
      p_include_deleted: query.includeDeleted,
      p_after_txid: query.afterTxid !== null ? String(query.afterTxid) : null,
      p_after_seq: query.afterSeq,
      p_limit: query.limit,
    });
    if (error) throw new Error(`list_reading_cycles: ${error.message}`);
    return ((data as Row[]) ?? []).map(row => ({
      commitTxid: Number(row.commit_txid),
      syncSeq: Number(row.sync_seq),
      payload: row.payload as ReadingCycleV1,
    }));
  }

  async listProgressEvents(query: ListEventsQuery): Promise<StoredEventRow[]> {
    const { data, error } = await this.priv.rpc('list_progress_events', {
      p_user_id: query.userId,
      p_reading_id: query.readingId,
      p_from_date: query.fromDate,
      p_to_date: query.toDate,
      p_linked_only: query.linkedOnly,
      p_include_deleted: query.includeDeleted,
      p_after_txid: query.afterTxid !== null ? String(query.afterTxid) : null,
      p_after_seq: query.afterSeq,
      p_limit: query.limit,
    });
    if (error) throw new Error(`list_progress_events: ${error.message}`);
    return ((data as Row[]) ?? []).map(row => ({
      commitTxid: Number(row.commit_txid),
      syncSeq: Number(row.sync_seq),
      payload: row.payload as ProgressEventV1,
    }));
  }
}
