// Entrypoint Deno da Supabase Edge Function `folbit-integration`.
// Regras de segurança:
// - SUPABASE_SERVICE_ROLE_KEY é usada exclusivamente no servidor para acessar
//   `integracoes_privado` e as RPCs allowlisted; nunca é compartilhada com clientes.
// - Só ativa a conexão real quando FOLBIT_INTEGRATION_ENABLED=true.
import { createClient } from '@supabase/supabase-js';
import { handleFolbitIntegrationRequest } from './handler.ts';
import { SupabaseFolbitStore } from './supabaseStore.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

let cachedStore: SupabaseFolbitStore | null = null;

function getStore(): SupabaseFolbitStore {
  if (cachedStore) return cachedStore;
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausente na Edge Function.');
  }
  const client = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  cachedStore = new SupabaseFolbitStore(client as unknown as ConstructorParameters<typeof SupabaseFolbitStore>[0]);
  return cachedStore;
}

Deno.serve((req: Request) =>
  handleFolbitIntegrationRequest(req, {
    store: getStore(),
    env: name => Deno.env.get(name),
  }),
);
