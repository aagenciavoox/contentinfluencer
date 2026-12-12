import { AlertTriangle, Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { AppProviders } from './app/providers/AppProviders';
import { appRouter } from './app/router/appRouter';
import { Text } from './components/ui/Text';
import { useAuth } from './context/AuthContext';
import { supabaseConfigStatus } from './lib/supabase';

function AppRouter() {
  const { user, loading, backendReady } = useAuth();
  const isPublicShareRoute =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/share/');

  useEffect(() => {
    if (loading || !backendReady || !user) return;
    // Prefetch da rota inicial enquanto o bootstrap crítico roda.
    void import('./features/creation/pages/CreationHubPage');
  }, [backendReady, loading, user]);

  if (loading && !isPublicShareRoute) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-[var(--bg-primary)]">
        <Loader2 className="w-10 h-10 animate-spin text-[var(--text-primary)]" />
      </div>
    );
  }

  if (!backendReady) {
    return (
      <div className="min-h-screen w-full bg-[var(--bg-primary)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-[var(--radius-card-mobile)] border border-[color-mix(in_srgb,var(--danger)_20%,transparent)] bg-[var(--bg-secondary)] p-8 shadow-none">
          <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-[var(--radius-card-mobile)] md:rounded-[var(--radius-card)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] text-[var(--danger)]">
            <AlertTriangle className="h-7 w-7" />
          </div>
          <Text variant="pageTitle" as="h1" uppercase>Backend obrigatório</Text>
          <Text variant="secondary" as="p" className="mt-4">
            Este app não opera mais em modo offline. Preencha o arquivo <code>.env.local</code> na raiz do projeto e reinicie o servidor (<code>npm run dev</code>).
          </Text>
          <ul className="mt-4 stack-sm t-body font-mono">
            <li className={supabaseConfigStatus.url ? 'text-[var(--success)]' : 'text-[var(--danger)]'}>
              {supabaseConfigStatus.url ? '✔' : '✗'} VITE_SUPABASE_URL
            </li>
            <li className={supabaseConfigStatus.anonKey ? 'text-[var(--success)]' : 'text-[var(--danger)]'}>
              {supabaseConfigStatus.anonKey ? '✔' : '✗'} VITE_SUPABASE_ANON_KEY
            </li>
          </ul>
          {!supabaseConfigStatus.anonKey && (
            <Text variant="meta" as="p" className="mt-4">
              Copie a chave <strong>anon public</strong> em{' '}
              <a
                href="https://supabase.com/dashboard"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                Supabase → Settings → API
              </a>
              .
            </Text>
          )}
        </div>
      </div>
    );
  }

  return <RouterProvider router={appRouter} />;
}

export default function App() {
  return (
    <AppProviders>
      <AppRouter />
    </AppProviders>
  );
}
