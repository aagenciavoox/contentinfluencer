import { test } from 'node:test';
import assert from 'node:assert/strict';
import { folbitCatalogConnectionMode, verifiedFolbitAuthorizeUrl } from './folbitConnectionMode.ts';

test('catalog only appears with outgoing consent, not for incoming reading connection', () => {
  assert.equal(folbitCatalogConnectionMode(null), 'hidden');
  assert.equal(folbitCatalogConnectionMode({ available: false }), 'hidden');
  assert.equal(folbitCatalogConnectionMode({ available: true, connected: false }), 'connect');
  assert.equal(folbitCatalogConnectionMode({ available: true, connected: true, outgoing_scopes: [] }), 'connect');
  assert.equal(folbitCatalogConnectionMode({ available: true, connected: true, outgoing_scopes: ['folbit:catalog.read'] }), 'catalog');
});
test('start rejects non-Supabase URLs and callbacks on the wrong app origin', () => {
  const origin = 'https://criaki-preview.vercel.app';
  const url = new URL('https://pencyihgcggzsfuhbcxw.supabase.co/auth/v1/oauth/authorize');
  url.search = new URLSearchParams({
    response_type: 'code', client_id: 'client', state: 'state',
    scope: 'openid', code_challenge: 'challenge', code_challenge_method: 'S256',
    redirect_uri: origin + '/integracoes/folbit/callback',
  }).toString();
  assert.equal(verifiedFolbitAuthorizeUrl(url.toString(), origin), url.toString());
  const spoof = new URL(url);
  spoof.hostname = 'other.com';
  assert.throws(() => verifiedFolbitAuthorizeUrl(spoof.toString(), origin));
  assert.throws(() => verifiedFolbitAuthorizeUrl(url.toString(), 'https://wrong-preview.vercel.app'));
  url.searchParams.delete('code_challenge');
  assert.throws(() => verifiedFolbitAuthorizeUrl(url.toString(), origin));
});
