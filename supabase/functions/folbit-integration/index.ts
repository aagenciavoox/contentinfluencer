// Entrypoint Deno da Supabase Edge Function `folbit-integration`.
// Regras de segurança:
// - Conecta via driver SQL direto (`FOLBIT_INTEGRATION_DB_URL` ou `SUPABASE_DB_URL`)
//   para acessar `integracoes_privado` SEM expor o schema no PostgREST.
// - Só ativa a integração quando `FOLBIT_INTEGRATION_ENABLED=true`.
// - `verify_jwt = false` no gateway (supabase/config.toml) permite tokens opacos OAuth
//   nas rotas de servidor, enquanto as rotas de usuário validam JWT Supabase via /auth/v1/user.
import postgres from 'postgres';
import { handleFolbitIntegrationRequest } from './handler.ts';
import { PostgresFolbitStore, type SqlExecutor } from './supabaseStore.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

let cachedStore: PostgresFolbitStore | null = null;

function getStore(): PostgresFolbitStore {
  if (cachedStore) return cachedStore;
  const dbUrl = (Deno.env.get('FOLBIT_INTEGRATION_DB_URL') ?? Deno.env.get('SUPABASE_DB_URL'))?.trim();
  if (!dbUrl) {
    throw new Error('FOLBIT_INTEGRATION_DB_URL / SUPABASE_DB_URL ausente na Edge Function.');
  }
  // `prepare: false` garante compatibilidade com PgBouncer em transaction pooling do Supabase
  const sql = postgres(dbUrl, {
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  cachedStore = new PostgresFolbitStore(sql as unknown as SqlExecutor);
  return cachedStore;
}

Deno.serve((req: Request) =>
  handleFolbitIntegrationRequest(req, {
    store: getStore(),
    env: name => Deno.env.get(name),
  }),
);
