import {WebStandardStreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {createServer} from '../server.ts';
import {CORS_HEADERS, handleOAuth, isValidAccessToken, safeEqual} from './oauth.ts';

declare const Deno: {
  env: {get(key: string): string | undefined};
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

const FUNCTION_NAME = 'criaki-mcp';

function getBaseUrl(req: Request): string {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim().replace(/\/+$/, '');
  if (supabaseUrl) {
    return `${supabaseUrl}/functions/v1/${FUNCTION_NAME}`;
  }
  const url = new URL(req.url);
  return `${url.origin}/functions/v1/${FUNCTION_NAME}`;
}

function extractSubpath(req: Request): string {
  const pathname = new URL(req.url).pathname;
  const markers = [`/functions/v1/${FUNCTION_NAME}`, `/${FUNCTION_NAME}`];
  for (const marker of markers) {
    if (pathname === marker || pathname === `${marker}/`) return '/';
    if (pathname.startsWith(`${marker}/`)) return pathname.slice(marker.length);
  }
  return pathname || '/';
}

function isAuthorized(req: Request, path: string, secret: string): boolean {
  const fromPath = path.startsWith('/mcp/') ? path.slice('/mcp/'.length).replace(/\/+$/, '') : '';
  if (fromPath && safeEqual(fromPath, secret)) return true;
  const bearer = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  return Boolean(bearer && isValidAccessToken(secret, bearer));
}

Deno.serve(async (req: Request): Promise<Response> => {
  const secret = Deno.env.get('CONTENT_OS_MCP_TOKEN')?.trim();
  if (!secret) {
    return new Response(
      JSON.stringify({error: 'Secret CONTENT_OS_MCP_TOKEN não configurado na Edge Function.'}),
      {status: 500, headers: {'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS}},
    );
  }

  const base = getBaseUrl(req);
  const path = extractSubpath(req);

  const oauthResponse = await handleOAuth(req, path, base, secret);
  if (oauthResponse) return oauthResponse;

  if (req.method === 'OPTIONS') {
    return new Response(null, {status: 204, headers: CORS_HEADERS});
  }

  const isMcpRoute = path === '/' || path === '/mcp' || path.startsWith('/mcp/');
  if (!isMcpRoute) {
    return new Response(JSON.stringify({error: 'Rota não encontrada.'}), {
      status: 404,
      headers: {'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS},
    });
  }

  if (!isAuthorized(req, path, secret)) {
    return new Response(JSON.stringify({error: 'Não autorizado.'}), {
      status: 401,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'www-authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"`,
        ...CORS_HEADERS,
      },
    });
  }

  if (req.method === 'GET') {
    return new Response(JSON.stringify({ok: true, name: 'content-os', transport: 'streamable-http'}), {
      status: 200,
      headers: {'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS},
    });
  }

  if (req.method === 'DELETE') {
    return new Response(null, {status: 204, headers: CORS_HEADERS});
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({error: 'Método não permitido.'}), {
      status: 405,
      headers: {'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS},
    });
  }

  const server = createServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(req);
    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(CORS_HEADERS)) {
      if (!headers.has(k)) headers.set(k, v);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (error) {
    console.error('Erro no criaki-mcp:', error);
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: {code: -32603, message: error instanceof Error ? error.message : 'Erro interno no servidor MCP'},
        id: null,
      }),
      {status: 500, headers: {'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS}},
    );
  }
});
