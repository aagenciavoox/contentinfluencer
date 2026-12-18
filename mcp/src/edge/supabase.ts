import {createClient, type SupabaseClient} from '@supabase/supabase-js';
import {fetchQueAnotaGravacoes} from '../avisoSync.ts';

declare const Deno: {
  env: {get(key: string): string | undefined};
};

export interface Session {
  client: SupabaseClient;
  userId: string;
  email: string;
}

function readEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const value = Deno.env.get(name)?.trim().replace(/^["']|["']$/g, '');
    if (value) return value;
  }
  return undefined;
}

let cachedSession: {session: Session; expiresAt: number} | null = null;
let sessionPromise: Promise<Session> | null = null;

async function signIn(): Promise<Session> {
  const url = readEnv('CONTENT_OS_SUPABASE_URL', 'SUPABASE_URL');
  const anonKey = readEnv('CONTENT_OS_SUPABASE_ANON_KEY', 'SUPABASE_ANON_KEY');
  const email = readEnv('CONTENT_OS_EMAIL');
  const password = readEnv('CONTENT_OS_PASSWORD');

  const missing = [
    !url && 'SUPABASE_URL',
    !anonKey && 'SUPABASE_ANON_KEY',
    !email && 'CONTENT_OS_EMAIL',
    !password && 'CONTENT_OS_PASSWORD',
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new Error(`Secrets incompletos na Edge Function: ${missing.join(', ')}`);
  }

  const client = createClient(url!, anonKey!, {
    auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false},
    global: {fetch: fetchQueAnotaGravacoes},
  });
  const {data, error} = await client.auth.signInWithPassword({email: email!, password: password!});
  if (error || !data.user) {
    throw new Error(`Não foi possível entrar no Content OS: ${error?.message ?? 'usuário não encontrado'}`);
  }
  const expiresAt = (data.session?.expires_at ?? Math.floor(Date.now() / 1000) + 3000) * 1000 - 60_000;
  const session: Session = {client, userId: data.user.id, email: data.user.email ?? email!};
  cachedSession = {session, expiresAt};
  return session;
}

/** Login preguiçoso com reaproveitamento enquanto o JWT estiver válido no isolate. */
export function getSession(): Promise<Session> {
  if (cachedSession && cachedSession.expiresAt > Date.now()) {
    return Promise.resolve(cachedSession.session);
  }
  if (!sessionPromise) {
    sessionPromise = signIn().finally(() => {
      sessionPromise = null;
    });
  }
  return sessionPromise;
}
