import { useEffect, useState } from 'react';
import { Check, Loader2, ShieldAlert } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppButton } from '../../../components/ui/AppButton';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { useAuth } from '../../../context/AuthContext';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ?? '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export function FolbitOAuthCallbackPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { session } = useAuth();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Concluindo conexão segura com o Folbit…');

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const oauthError = params.get('error');
    const code = params.get('code')?.trim() ?? '';
    const state = params.get('state')?.trim() ?? '';

    if (oauthError) {
      setStatus('error');
      setMessage('A conexão com o Folbit foi cancelada.');
      return;
    }
    if (!code || !state) {
      setStatus('error');
      setMessage('Parâmetros de retorno OAuth ausentes.');
      return;
    }
    if (!SUPABASE_URL || !session?.access_token) {
      setStatus('error');
      setMessage('Sessão indisponível para finalizar a conexão.');
      return;
    }

    let cancelled = false;
    void fetch(`${SUPABASE_URL}/functions/v1/folbit-integration/v1/bridge/connect/callback`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ code, state }),
    })
      .then(async res => {
        const data = (await res.json().catch(() => null)) as { connected?: boolean; error?: { message?: string } } | null;
        if (!res.ok || !data?.connected) {
          throw new Error(data?.error?.message || 'Não foi possível concluir a conexão com o Folbit.');
        }
        if (!cancelled) {
          setStatus('success');
          setMessage('Conta vinculada com segurança. Seus dados continuam independentes nos dois aplicativos.');
        }
      })
      .catch(err => {
        if (!cancelled) {
          setStatus('error');
          setMessage(err instanceof Error ? err.message : 'Não foi possível concluir a conexão com o Folbit.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [location.search, session?.access_token]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)] px-4 py-8">
      <Surface variant="outlined" padding="lg" className="w-full max-w-md stack-md">
        <div className="flex items-center gap-3">
          {status === 'loading' ? (
            <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-accent-strong)]" aria-hidden />
          ) : status === 'success' ? (
            <Check className="h-6 w-6 text-[var(--accent-green)]" aria-hidden />
          ) : (
            <ShieldAlert className="h-6 w-6 text-[var(--danger)]" aria-hidden />
          )}
          <Text variant="sectionTitle" as="h1">
            {status === 'loading' ? 'Conectando ao Folbit' : status === 'success' ? 'Folbit conectado' : 'Conexão não concluída'}
          </Text>
        </div>

        <Text variant="secondary" as="p">
          {message}
        </Text>

        {status !== 'loading' ? (
          <div className="flex justify-end gap-2">
            <AppButton variant="secondary" onClick={() => navigate('/configuracoes', { replace: true })}>
              Configurações
            </AppButton>
            <AppButton variant="primary" onClick={() => navigate(status === 'success' ? '/biblioteca?compose=novo' : '/biblioteca', { replace: true })}>
              Ir para Biblioteca
            </AppButton>
          </div>
        ) : null}
      </Surface>
    </main>
  );
}
