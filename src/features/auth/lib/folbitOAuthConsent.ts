export interface FolbitAuthorizeParams {
  responseType: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  valid: boolean;
}

export interface FolbitConsentDescriptor {
  consent_required: boolean;
  client_id: string;
  client_name: string;
  scope: string;
  redirect_uri: string;
  state: string;
  shared_data: string[];
  excluded_data: string[];
}

export interface FolbitConsentDecisionResponse {
  approved: boolean;
  redirect_to: string;
  scope?: string;
  share_unlinked_readings?: boolean;
}

export function parseFolbitAuthorizeSearch(search: string): FolbitAuthorizeParams {
  const params = new URLSearchParams(search);
  const responseType = params.get('response_type') ?? '';
  const clientId = params.get('client_id')?.trim() ?? '';
  const redirectUri = params.get('redirect_uri')?.trim() ?? '';
  const scope = params.get('scope')?.trim() ?? '';
  const state = params.get('state')?.trim() ?? '';
  const codeChallenge = params.get('code_challenge')?.trim() ?? '';
  const codeChallengeMethod = params.get('code_challenge_method')?.trim() ?? '';

  const valid =
    responseType === 'code' &&
    clientId.length > 0 &&
    /^https?:\/\//.test(redirectUri) &&
    scope === 'criaki:reading.read' &&
    state.length >= 24 &&
    codeChallenge.length >= 43 &&
    codeChallenge.length <= 128 &&
    codeChallengeMethod === 'S256';

  return {
    responseType,
    clientId,
    redirectUri,
    scope,
    state,
    codeChallenge,
    codeChallengeMethod,
    valid,
  };
}

export async function fetchFolbitConsentDescriptor(
  authorizeEndpoint: string,
  search: string,
  fetchImpl: typeof fetch = fetch,
  anonKey?: string,
): Promise<FolbitConsentDescriptor> {
  const query = search.startsWith('?') ? search : `?${search}`;
  const res = await fetchImpl(`${authorizeEndpoint}${query}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(anonKey ? { apikey: anonKey } : {}),
    },
  });
  const body = (await res.json().catch(() => null)) as
    | FolbitConsentDescriptor
    | { error?: { message?: string } }
    | null;

  if (!res.ok || !body || !('consent_required' in body)) {
    const errMsg = body && 'error' in body ? body.error?.message : undefined;
    throw new Error(errMsg || 'Pedido de autorização inválido ou integração desativada.');
  }
  return body;
}

export async function submitFolbitConsentDecision(
  authorizeEndpoint: string,
  input: {
    params: FolbitAuthorizeParams;
    supabaseAccessToken: string;
    anonKey?: string;
    approved: boolean;
    shareUnlinkedReadings: boolean;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<FolbitConsentDecisionResponse> {
  const res = await fetchImpl(authorizeEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.supabaseAccessToken}`,
      ...(input.anonKey ? { apikey: input.anonKey } : {}),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      response_type: input.params.responseType,
      client_id: input.params.clientId,
      redirect_uri: input.params.redirectUri,
      scope: input.params.scope,
      state: input.params.state,
      code_challenge: input.params.codeChallenge,
      code_challenge_method: input.params.codeChallengeMethod,
      approved: String(input.approved),
      share_unlinked_readings: String(input.shareUnlinkedReadings),
    }),
  });

  const body = (await res.json().catch(() => null)) as
    | FolbitConsentDecisionResponse
    | { error?: { message?: string } }
    | null;

  if (!res.ok || !body || !('redirect_to' in body) || !body.redirect_to) {
    const errMsg = body && 'error' in body ? body.error?.message : undefined;
    throw new Error(errMsg || 'Não foi possível concluir a autorização.');
  }
  return body;
}
