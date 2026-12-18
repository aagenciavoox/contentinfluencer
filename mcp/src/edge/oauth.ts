import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';

/**
 * OAuth 2.1 mínimo e 100% stateless (PKCE S256, sem banco nem memória compartilhada)
 * para Supabase Edge Functions.
 * Tanto o authorization code quanto os tokens (at/rt) são assinados com HMAC-SHA256
 * usando CONTENT_OS_MCP_TOKEN; trocar o secret revoga todos os acessos.
 */

const ACCESS_TTL_S = 30 * 24 * 60 * 60;
const CODE_TTL_S = 5 * 60;
const REFRESH_TTL_S = 180 * 24 * 60 * 60;

export const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id',
};

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function sign(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function issueToken(secret: string, kind: 'at' | 'rt', expiresAt: number): string {
  const payload = `${kind}.${expiresAt}.${randomBytes(12).toString('base64url')}`;
  return `${payload}.${sign(secret, payload)}`;
}

function verifyToken(secret: string, token: string, kind: 'at' | 'rt'): boolean {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== kind) return false;
  const payload = parts.slice(0, 3).join('.');
  if (!safeEqual(parts[3], sign(secret, payload))) return false;
  const expiresAt = Number(parts[1]);
  return expiresAt === 0 || expiresAt > Date.now() / 1000;
}

interface SignedCodePayload {
  r: string;
  c: string;
  e: number;
  n: string;
}

function issueAuthCode(secret: string, redirectUri: string, challenge: string): string {
  const data: SignedCodePayload = {
    r: redirectUri,
    c: challenge,
    e: Math.floor(Date.now() / 1000) + CODE_TTL_S,
    n: randomBytes(9).toString('base64url'),
  };
  const encoded = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  return `ac.${encoded}.${sign(secret, `ac.${encoded}`)}`;
}

function verifyAuthCode(secret: string, code: string): SignedCodePayload | null {
  const parts = code.split('.');
  if (parts.length !== 3 || parts[0] !== 'ac') return null;
  const payload = `${parts[0]}.${parts[1]}`;
  if (!safeEqual(parts[2], sign(secret, payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as SignedCodePayload;
    if (!data || typeof data.e !== 'number' || data.e < Date.now() / 1000) return null;
    return data;
  } catch {
    return null;
  }
}

export function isValidAccessToken(secret: string, token: string): boolean {
  return safeEqual(token, secret) || verifyToken(secret, token, 'at');
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS_HEADERS,
      ...headers,
    },
  });
}

async function readForm(req: Request): Promise<Record<string, string>> {
  const contentType = req.headers.get('content-type') ?? '';
  const raw = await req.text();
  if (!raw) return {};
  if (contentType.includes('application/json')) {
    return JSON.parse(raw) as Record<string, string>;
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'}[ch]!));
}

function authorizePage(base: string, params: URLSearchParams, error?: string): string {
  const hidden = [...params.entries()]
    .map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`)
    .join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Criaki · autorizar acesso</title>
<style>body{font-family:system-ui,sans-serif;background:#111;color:#eee;display:grid;place-items:center;min-height:100vh;margin:0}
form{background:#1c1c1c;padding:28px;border-radius:14px;max-width:360px;width:90%}h1{font-size:18px;margin:0 0 8px}
p{color:#aaa;font-size:14px;line-height:1.5}input[type=password]{width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid #333;background:#0d0d0d;color:#eee;margin:8px 0 14px}
button{width:100%;padding:10px;border:0;border-radius:8px;background:#e8e8e8;color:#111;font-weight:600;cursor:pointer}.erro{color:#ff8a8a}</style></head>
<body><form method="post" action="${escapeHtml(base)}/authorize">${hidden}
<h1>Conectar ao Content OS</h1>
<p><b>${escapeHtml(params.get('client_id') ?? 'Um aplicativo')}</b> quer ler e editar seus conteúdos. Cole a chave <code>CONTENT_OS_MCP_TOKEN</code> para autorizar.</p>
${error ? `<p class="erro">${escapeHtml(error)}</p>` : ''}
<input type="password" name="chave" placeholder="Chave de acesso" autofocus required>
<button type="submit">Autorizar</button></form></body></html>`;
}

declare const Deno: {
  env: {get(key: string): string | undefined};
};

/** Responde às rotas OAuth 2.1. Retorna null quando a rota não é de OAuth. */
export async function handleOAuth(req: Request, path: string, base: string, secret: string): Promise<Response | null> {
  if (req.method === 'OPTIONS' && (path.startsWith('/.well-known') || ['/authorize', '/token', '/register'].includes(path))) {
    return new Response(null, {status: 204, headers: CORS_HEADERS});
  }

  if (path.startsWith('/.well-known/oauth-protected-resource')) {
    return jsonResponse(200, {
      resource: `${base}/mcp`,
      authorization_servers: [base],
      bearer_methods_supported: ['header'],
      scopes_supported: ['content-os'],
    });
  }

  if (path.startsWith('/.well-known/oauth-authorization-server') || path.startsWith('/.well-known/openid-configuration')) {
    return jsonResponse(200, {
      issuer: base,
      authorization_endpoint: `${base}/authorize`,
      token_endpoint: `${base}/token`,
      registration_endpoint: `${base}/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      scopes_supported: ['content-os'],
    });
  }

  if (path === '/register' && req.method === 'POST') {
    const body = await readForm(req);
    return jsonResponse(201, {
      client_id: `cos_${randomBytes(9).toString('base64url')}`,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      redirect_uris: Array.isArray(body.redirect_uris) ? body.redirect_uris : [],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
  }

  if (path === '/authorize') {
    const wantsJson = (req.headers.get('accept') ?? '').includes('application/json');
    const wantsHtml = (req.headers.get('accept') ?? '').includes('text/html');
    const params = req.method === 'POST'
      ? new URLSearchParams(await readForm(req))
      : new URL(req.url).searchParams;
    const redirectUri = params.get('redirect_uri');
    const challenge = params.get('code_challenge');

    if (!redirectUri || !/^https?:\/\//.test(redirectUri) || params.get('response_type') !== 'code') {
      if (wantsJson) return jsonResponse(400, {error: 'Pedido de autorização inválido (redirect_uri ou response_type).'});
      return new Response('Pedido de autorização inválido (redirect_uri ou response_type).', {
        status: 400,
        headers: {'content-type': 'text/plain; charset=utf-8'},
      });
    }
    if (!challenge || (params.get('code_challenge_method') ?? 'S256') !== 'S256') {
      if (wantsJson) return jsonResponse(400, {error: 'PKCE S256 é obrigatório.'});
      return new Response('PKCE S256 é obrigatório.', {
        status: 400,
        headers: {'content-type': 'text/plain; charset=utf-8'},
      });
    }

    if (req.method !== 'POST') {
      const appUrl = Deno.env.get('CONTENT_OS_APP_URL')?.trim().replace(/\/+$/, '');
      if (appUrl && wantsHtml) {
        return Response.redirect(`${appUrl}/oauth/mcp?${params.toString()}`, 302);
      }
      return new Response(authorizePage(base, params), {
        status: 200,
        headers: {'content-type': 'text/html; charset=utf-8'},
      });
    }

    const chave = params.get('chave') ?? '';
    params.delete('chave');
    if (!safeEqual(chave.trim(), secret)) {
      if (wantsJson) return jsonResponse(401, {error: 'Chave incorreta.'});
      return new Response(authorizePage(base, params, 'Chave incorreta.'), {
        status: 401,
        headers: {'content-type': 'text/html; charset=utf-8'},
      });
    }

    const code = issueAuthCode(secret, redirectUri, challenge);
    const target = new URL(redirectUri);
    target.searchParams.set('code', code);
    const state = params.get('state');
    if (state) target.searchParams.set('state', state);
    if (wantsJson) return jsonResponse(200, {redirect_to: target.toString()});
    return Response.redirect(target.toString(), 302);
  }

  if (path === '/token' && req.method === 'POST') {
    const body = await readForm(req);
    const issueTokens = () => ({
      access_token: issueToken(secret, 'at', Math.floor(Date.now() / 1000) + ACCESS_TTL_S),
      token_type: 'Bearer',
      expires_in: ACCESS_TTL_S,
      refresh_token: issueToken(secret, 'rt', Math.floor(Date.now() / 1000) + REFRESH_TTL_S),
      scope: 'content-os',
    });

    if (body.grant_type === 'authorization_code') {
      const pending = verifyAuthCode(secret, body.code ?? '');
      if (!pending) {
        return jsonResponse(400, {error: 'invalid_grant', error_description: 'Código inválido ou expirado'});
      }
      const verifier = body.code_verifier ?? '';
      const computed = createHash('sha256').update(verifier).digest('base64url');
      if (!safeEqual(computed, pending.c) || (body.redirect_uri && body.redirect_uri !== pending.r)) {
        return jsonResponse(400, {error: 'invalid_grant', error_description: 'PKCE ou redirect_uri não conferem'});
      }
      return jsonResponse(200, issueTokens());
    }

    if (body.grant_type === 'refresh_token') {
      if (!verifyToken(secret, body.refresh_token ?? '', 'rt')) {
        return jsonResponse(400, {error: 'invalid_grant', error_description: 'Refresh token inválido'});
      }
      return jsonResponse(200, issueTokens());
    }

    return jsonResponse(400, {error: 'unsupported_grant_type'});
  }

  return null;
}
