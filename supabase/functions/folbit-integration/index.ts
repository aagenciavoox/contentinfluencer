// Entrypoint Deno da Supabase Edge Function `folbit-integration`.
// Regras de segurança:
// - Conecta EXCLUSIVAMENTE via `FOLBIT_INTEGRATION_DB_URL` (role restrita + TLS verificado,
//   sem fallback para `SUPABASE_DB_URL`) para acessar `integracoes_privado` SEM expor no PostgREST.
// - Resolução do store é preguiçosa: com `FOLBIT_INTEGRATION_ENABLED=false` e sem DSN,
//   a função degrada de forma limpa (200 available:false em /v1/bridge/connection autenticado;
//   503 nos demais endpoints) sem abrir conexão nem lançar exceção.
// - `verify_jwt = false` no gateway (supabase/config.toml) permite tokens opacos OAuth
//   nas rotas de servidor, enquanto as rotas de usuário validam JWT Supabase via /auth/v1/user.
import postgres from 'postgres';
import { resolveIntegrationDbConfig } from './dbConfig.ts';
import { handleFolbitIntegrationRequest, type HandlerEnv } from './handler.ts';
import { PostgresFolbitStore, type SqlExecutor } from './supabaseStore.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

let cachedStore: PostgresFolbitStore | null = null;
let cachedDsn: string | null = null;

export function getLazyIntegrationStore(env: HandlerEnv): PostgresFolbitStore | null {
  const cfg = resolveIntegrationDbConfig(env);
  if (!cfg.ok) return null;
  if (cachedStore && cachedDsn === cfg.dsn) return cachedStore;

  const sql = postgres(cfg.dsn, cfg.options);
  cachedDsn = cfg.dsn;
  cachedStore = new PostgresFolbitStore(sql as unknown as SqlExecutor);
  return cachedStore;
}

const denoEnv: HandlerEnv = name => Deno.env.get(name);

Deno.serve((req: Request) =>
  handleFolbitIntegrationRequest(req, {
    store: () => getLazyIntegrationStore(denoEnv),
    env: denoEnv,
  }),
);
