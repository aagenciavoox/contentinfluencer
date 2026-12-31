// Tipos estritos do contrato v1 Folbit ↔ Criaki (allowlist explícita).
// Compatível com Deno (Supabase Edge Functions) e Node 22 (--experimental-strip-types).

export type BibliographicItemType = 'livro' | 'quadrinho' | 'manga';
export type ReadingFormat = 'physical' | 'ebook' | 'audiobook' | null;
export type ReadingStatusV1 = 'not_started' | 'in_progress' | 'completed' | 'abandoned';
export type ReadingSubstatusV1 = 'paused' | null;
export type ProgressUnitV1 = 'pages' | 'chapters' | 'percent' | 'seconds';
export type RatingMethodV1 = 'criteria' | 'direct' | 'none';
export type IntegrationScope = 'criaki:reading.read' | 'folbit:catalog.read';

export type ErrorCodeV1 =
  | 'VALIDATION_ERROR'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_REVOKED'
  | 'TOKEN_REUSE_DETECTED'
  | 'INSUFFICIENT_SCOPE'
  | 'UNLINKED_CONSENT_REQUIRED'
  | 'RESOURCE_NOT_FOUND'
  | 'LINK_CONFLICT'
  | 'INVALID_CURSOR'
  | 'CURSOR_EXPIRED'
  | 'RATE_LIMITED'
  | 'UPSTREAM_UNAVAILABLE'
  | 'INVALID_SIGNATURE';

export interface ErrorEnvelopeV1 {
  error: {
    code: ErrorCodeV1;
    message: string;
    retryable: boolean;
    details: Record<string, unknown> | null;
    request_id: string;
  };
}

export interface CursorPageV1 {
  next_cursor: string | null;
  has_more: boolean;
}

export interface RatingCriteriaV1 {
  personagens: number | null;
  escrita: number | null;
  cenario: number | null;
  divertimento: number | null;
  envolvimento: number | null;
  plot: number | null;
}

export interface LiteraryRatingV1 {
  rating_schema_version: '1.0';
  rating_scale_max: 5;
  rating_method: RatingMethodV1;
  rating_criteria: RatingCriteriaV1;
  rating_mean: number | null;
  rating_legacy: number | null; // 1..5 ou null (compatível com biblioteca_items.avaliacao)
  rating_updated_at: string | null;
}

export interface UnlinkedBookRefV1 {
  item_type: BibliographicItemType;
  title: string;
  authors: string[];
  isbn: string | null;
  publisher: string | null;
  publication_year: number | null;
  language: string | null;
  pages: number | null;
  series_name: string | null;
  volume: string | null;
}

export interface ReadingProgressSnapshotV1 {
  unit: ProgressUnitV1;
  current: number | null;
  total: number | null;
  percent: number | null;
}

export interface ReadingCycleV1 {
  schema_version: '1.0';
  reading_id: string;
  criaki_item_id: string;
  item_type: BibliographicItemType;
  folbit_work_id: string | null;
  folbit_edition_id: string | null;
  cycle_number: number;
  is_reread: boolean;
  status: ReadingStatusV1;
  substatus: ReadingSubstatusV1;
  reading_format: ReadingFormat;
  started_on: string | null;
  finished_on: string | null;
  abandoned_on: string | null;
  timezone: string;
  progress: ReadingProgressSnapshotV1;
  rating: LiteraryRatingV1;
  unlinked_book_ref: UnlinkedBookRefV1 | null;
  revision: number;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProgressEventV1 {
  schema_version: '1.0';
  event_id: string;
  reading_id: string;
  criaki_item_id: string;
  item_type: BibliographicItemType;
  folbit_work_id: string | null;
  folbit_edition_id: string | null;
  occurred_at: string;
  local_date: string;
  timezone: string;
  unit: ProgressUnitV1;
  position: number;
  previous_position: number | null;
  delta: number;
  total: number | null;
  duration_seconds: number | null;
  revision: number;
  updated_at: string;
  deleted_at: string | null;
}

export type SyncChangeItemV1 =
  | { sync_seq: number; entity: 'reading_cycle'; action: 'upsert' | 'delete'; payload: ReadingCycleV1 }
  | { sync_seq: number; entity: 'progress_event'; action: 'upsert' | 'delete'; payload: ProgressEventV1 };

export interface ReadingSyncChangesResponseV1 {
  schema_version: '1.0';
  connection_id: string;
  linked_only: boolean;
  resync_required: boolean;
  changes: SyncChangeItemV1[];
  page: CursorPageV1;
}

export interface OAuthClientRecord {
  clientId: string;
  name: string;
  clientSecretHash: string;
  redirectUris: string[];
  allowedScopes: string[];
  active: boolean;
}

export interface OAuthPkceCodeRecord {
  id: string;
  direction: 'criaki_to_folbit' | 'folbit_to_criaki';
  userId: string;
  clientId: string;
  stateHash: string;
  codeHash: string | null;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  codeVerifierEnc: string | null;
  redirectUri: string;
  scope: string;
  shareUnlinkedReadings: boolean;
  expiresAt: string;
  consumedAt: string | null;
}

export interface ConnectionRecord {
  id: string;
  userId: string;
  provider: 'folbit';
  status: 'active' | 'revoked' | 'error';
  externalSubject: string;
  externalAccountLabel: string | null;
  outgoingScopes: string[];
  incomingScopes: string[];
  shareUnlinkedReadings: boolean;
  outgoingAccessTokenEnc: string | null;
  outgoingRefreshTokenEnc: string | null;
  outgoingTokenExpiresAt: string | null;
  lastCatalogSyncAt: string | null;
  lastReadingPullAt: string | null;
  updatedAt: string;
  revokedAt: string | null;
}

export interface OAuthTokenRecord {
  id: string;
  connectionId: string;
  userId: string;
  clientId: string;
  familyId: string;
  tokenKind: 'access' | 'refresh';
  tokenHash: string;
  scope: 'criaki:reading.read';
  expiresAt: string;
  rotatedAt: string | null;
  revokedAt: string | null;
}

export interface StoredChangeRow {
  commitTxid: number;
  syncSeq: number;
  entity: 'reading_cycle' | 'progress_event';
  action: 'upsert' | 'delete';
  payload: ReadingCycleV1 | ProgressEventV1;
}

export interface StoredCycleRow {
  commitTxid: number;
  syncSeq: number;
  payload: ReadingCycleV1;
}

export interface StoredEventRow {
  commitTxid: number;
  syncSeq: number;
  payload: ProgressEventV1;
}

export interface ListCyclesQuery {
  userId: string;
  folbitWorkId: string | null;
  folbitEditionId: string | null;
  status: ReadingStatusV1 | null;
  linkedOnly: boolean;
  includeDeleted: boolean;
  afterTxid: number | null;
  afterSeq: number | null;
  limit: number;
}

export interface ListEventsQuery {
  userId: string;
  readingId: string | null;
  fromDate: string | null;
  toDate: string | null;
  linkedOnly: boolean;
  includeDeleted: boolean;
  afterTxid: number | null;
  afterSeq: number | null;
  limit: number;
}

export interface PullChangesQuery {
  userId: string;
  linkedOnly: boolean;
  afterTxid: number | null;
  afterSeq: number | null;
  limit: number;
}

export interface FolbitIntegrationStore {
  // OAuth Clients & PKCE
  findOAuthClient(clientId: string): Promise<OAuthClientRecord | null>;
  savePkceCode(record: OAuthPkceCodeRecord): Promise<void>;
  findPkceByCodeHash(codeHash: string): Promise<OAuthPkceCodeRecord | null>;
  findPkceByStateHash(stateHash: string): Promise<OAuthPkceCodeRecord | null>;
  markPkceConsumed(id: string, consumedAt: string): Promise<void>;

  // Connections
  findActiveConnectionByUser(userId: string, provider: 'folbit'): Promise<ConnectionRecord | null>;
  findConnectionById(connectionId: string): Promise<ConnectionRecord | null>;
  upsertActiveConnection(connection: ConnectionRecord): Promise<ConnectionRecord>;
  revokeConnection(connectionId: string, revokedAt: string): Promise<void>;
  touchReadingPull(connectionId: string, at: string): Promise<void>;

  // OAuth Tokens (Folbit → Criaki)
  saveTokens(tokens: OAuthTokenRecord[]): Promise<void>;
  findTokenByHash(tokenHash: string): Promise<OAuthTokenRecord | null>;
  markTokenRotated(tokenId: string, rotatedAt: string): Promise<void>;
  revokeTokenFamily(familyId: string, revokedAt: string): Promise<void>;
  revokeAllTokensForConnection(connectionId: string, revokedAt: string): Promise<void>;

  // Allowlisted Reading Queries (apenas tipos bibliográficos, nunca tabelas privadas)
  pullReadingChanges(query: PullChangesQuery): Promise<StoredChangeRow[]>;
  listReadingCycles(query: ListCyclesQuery): Promise<StoredCycleRow[]>;
  listProgressEvents(query: ListEventsQuery): Promise<StoredEventRow[]>;
}
