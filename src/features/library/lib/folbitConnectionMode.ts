export type FolbitCatalogConnectionMode = 'hidden' | 'connect' | 'catalog';

export function folbitCatalogConnectionMode(status: {
  available?: boolean;
  connected?: boolean;
  outgoing_scopes?: readonly string[];
} | null): FolbitCatalogConnectionMode {
  if (!status?.available) return 'hidden';
  return status.connected && status.outgoing_scopes?.includes('folbit:catalog.read')
    ? 'catalog'
    : 'connect';
}

export function verifiedFolbitAuthorizeUrl(value: unknown, appOrigin: string): string {
  if (typeof value !== 'string') throw new Error('Endereço de autorização do Folbit indisponível.');
  const url = new URL(value);
  if (
    url.protocol !== 'https:' || url.username || url.password || url.hash || url.port
    || !/^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname)
    || url.pathname !== '/auth/v1/oauth/authorize'
    || url.searchParams.get('response_type') !== 'code'
    || url.searchParams.get('code_challenge_method') !== 'S256'
    || !url.searchParams.get('state') || !url.searchParams.get('code_challenge')
    || !url.searchParams.get('redirect_uri')
    || !url.searchParams.get('client_id')
  ) throw new Error('Endereço de autorização do Folbit inválido.');
  const callback = new URL(url.searchParams.get('redirect_uri')!);
  if (
    callback.origin !== appOrigin
    || callback.pathname !== '/integracoes/folbit/callback'
    || callback.search || callback.hash || callback.username || callback.password
  ) throw new Error('Abra a versão de teste do Criaki vinculada ao Folbit para conectar sua conta.');
  return url.toString();
}
