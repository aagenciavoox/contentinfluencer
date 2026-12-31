import assert from 'node:assert/strict';
import {
  fetchFolbitConsentDescriptor,
  parseFolbitAuthorizeSearch,
  submitFolbitConsentDecision,
} from './folbitOAuthConsent.ts';

const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const STATE = 'state_browser_consent_0123456789';
const AUTHORIZE_URL = 'https://criaki.example/functions/v1/folbit-integration/v1/oauth/authorize';

// 1) Validação de query params do fluxo de consentimento no navegador
{
  const validQuery = new URLSearchParams({
    response_type: 'code',
    client_id: 'folbit_web_client',
    redirect_uri: 'https://folbit.test/oauth/criaki/callback',
    scope: 'criaki:reading.read',
    state: STATE,
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
  }).toString();

  const parsed = parseFolbitAuthorizeSearch(`?${validQuery}`);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.clientId, 'folbit_web_client');
  assert.equal(parsed.scope, 'criaki:reading.read');

  // Rejeita escopo fora da allowlist (ex.: content-os do MCP), state curto e método PKCE diferente de S256
  assert.equal(parseFolbitAuthorizeSearch(`?${validQuery.replace('criaki%3Areading.read', 'content-os')}`).valid, false);
  assert.equal(parseFolbitAuthorizeSearch(`?${validQuery.replace(STATE, 'short')}`).valid, false);
  assert.equal(parseFolbitAuthorizeSearch(`?${validQuery.replace('S256', 'plain')}`).valid, false);
}

// 2) fetchFolbitConsentDescriptor + submitFolbitConsentDecision enviam headers corretos e tratam erros
{
  const parsed = parseFolbitAuthorizeSearch(
    `?${new URLSearchParams({
      response_type: 'code',
      client_id: 'folbit_web_client',
      redirect_uri: 'https://folbit.test/oauth/criaki/callback',
      scope: 'criaki:reading.read',
      state: STATE,
      code_challenge: CHALLENGE,
      code_challenge_method: 'S256',
    }).toString()}`,
  );

  let lastHeaders: Record<string, string> = {};
  let lastBody: Record<string, unknown> = {};
  const mockFetch: typeof fetch = async (_input, init) => {
    lastHeaders = (init?.headers ?? {}) as Record<string, string>;
    if (init?.method === 'GET') {
      return new Response(
        JSON.stringify({
          consent_required: true,
          client_id: 'folbit_web_client',
          client_name: 'Folbit',
          scope: 'criaki:reading.read',
          redirect_uri: 'https://folbit.test/oauth/criaki/callback',
          state: STATE,
          shared_data: ['Ciclos de leitura'],
          excluded_data: ['Anotações'],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    lastBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response(
      JSON.stringify({
        approved: lastBody.approved === 'true',
        redirect_to: `https://folbit.test/oauth/criaki/callback?code=ac_123&state=${STATE}`,
        share_unlinked_readings: lastBody.share_unlinked_readings === 'true',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const desc = await fetchFolbitConsentDescriptor(AUTHORIZE_URL, `?state=${STATE}`, mockFetch, 'anon_k');
  assert.equal(desc.client_name, 'Folbit');
  assert.equal(lastHeaders.apikey, 'anon_k');
  assert.equal(lastHeaders.Accept, 'application/json');

  const res = await submitFolbitConsentDecision(
    AUTHORIZE_URL,
    {
      params: parsed,
      supabaseAccessToken: 'supa_jwt_123',
      anonKey: 'anon_k',
      approved: true,
      shareUnlinkedReadings: false,
    },
    mockFetch,
  );
  assert.equal(res.approved, true);
  assert.equal(lastHeaders.Authorization, 'Bearer supa_jwt_123');
  assert.equal(lastBody.share_unlinked_readings, 'false');
}

console.log('folbitOAuthConsent.test.ts: all assertions passed');
