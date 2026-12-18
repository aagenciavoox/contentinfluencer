import { useMemo, useState, type FormEvent } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { AppButton } from '../../../components/ui/AppButton';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ?? '';

export function McpOAuthPage() {
  const [chave, setChave] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const oauthParams = useMemo(() => {
    const search = new URLSearchParams(window.location.search);
    const redirectUri = search.get('redirect_uri') ?? '';
    const responseType = search.get('response_type') ?? '';
    const codeChallenge = search.get('code_challenge') ?? '';
    const codeChallengeMethod = search.get('code_challenge_method') ?? 'S256';
    const clientId = search.get('client_id') ?? '';
    const scope = search.get('scope') ?? 'content-os';
    const state = search.get('state') ?? '';
    const resource = search.get('resource') ?? '';

    const valid =
      /^https?:\/\//.test(redirectUri) &&
      responseType === 'code' &&
      Boolean(codeChallenge) &&
      codeChallengeMethod === 'S256';

    let clientHost = clientId || 'Um aplicativo externo';
    try {
      const host = new URL(redirectUri).hostname;
      if (host) clientHost = host;
    } catch {
      // mantém fallback
    }

    return {
      search,
      valid,
      clientId,
      clientHost,
      redirectUri,
      responseType,
      codeChallenge,
      codeChallengeMethod,
      scope,
      state,
      resource,
    };
  }, []);

  const authorizeEndpoint = SUPABASE_URL
    ? `${SUPABASE_URL}/functions/v1/criaki-mcp/authorize`
    : '';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!authorizeEndpoint) {
      setError('Configuração do Supabase ausente neste ambiente.');
      return;
    }
    const token = chave.trim();
    if (!token) {
      setError('Informe a chave de acesso.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const body = new URLSearchParams(oauthParams.search);
      body.set('chave', token);

      const response = await fetch(authorizeEndpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body,
      });

      const data = (await response.json().catch(() => ({}))) as {
        redirect_to?: string;
        error?: string;
      };

      if (!response.ok || !data.redirect_to) {
        setError(data.error || 'Não foi possível autorizar. Confira a chave e tente novamente.');
        setSubmitting(false);
        return;
      }

      window.location.assign(data.redirect_to);
    } catch {
      setError('Falha de conexão com o servidor de autorização. Tente novamente.');
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)] px-4 py-8">
      <Surface variant="outlined" padding="lg" className="w-full max-w-md stack-md">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-card)] bg-[var(--bg-hover)] text-[var(--brand-accent-strong)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <Text variant="sectionTitle" as="h1">
              Conectar ao Criaki
            </Text>
            <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
              Autorização OAuth 2.1 para MCP
            </Text>
          </div>
        </div>

        {!oauthParams.valid ? (
          <Surface variant="info" padding="md" className="stack-xs">
            <Text variant="body" as="p">
              Pedido de autorização inválido ou incompleto.
            </Text>
            <Text variant="secondary" as="p" className="text-[var(--text-secondary)]">
              Inicie a conexão novamente a partir do ChatGPT, Grok ou cliente MCP.
            </Text>
          </Surface>
        ) : (
          <form onSubmit={handleSubmit} className="stack-md">
            <Text variant="secondary" as="p" className="text-[var(--text-secondary)]">
              <Text variant="label" as="span" className="text-[var(--text-primary)]">{oauthParams.clientHost}</Text>{' '}
              quer ler e editar seus conteúdos no Criaki. Cole sua chave{' '}
              <code className="rounded-[var(--radius-sm)] bg-[var(--bg-hover)] px-1.5 py-0.5 font-mono text-[var(--text-primary)]">
                CONTENT_OS_MCP_TOKEN
              </code>{' '}
              para autorizar o acesso.
            </Text>

            <div className="stack-xs">
              <label htmlFor="mcp-oauth-token" className="t-label text-[var(--text-primary)]">
                Chave de acesso do MCP
              </label>
              <input
                id="mcp-oauth-token"
                name="chave"
                type="password"
                autoComplete="off"
                autoFocus
                required
                value={chave}
                onChange={event => setChave(event.target.value)}
                placeholder="Cole sua chave CONTENT_OS_MCP_TOKEN"
                className="input w-full"
                disabled={submitting}
              />
            </div>

            {error ? (
              <Text variant="secondary" as="p" role="alert" className="text-[var(--status-danger-text,var(--text-danger))]">
                {error}
              </Text>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-2">
              <AppButton
                type="submit"
                variant="primary"
                fullWidth
                leftIcon={<KeyRound className="h-4 w-4" />}
                disabled={submitting || !chave.trim()}
              >
                {submitting ? 'Autorizando…' : 'Autorizar acesso'}
              </AppButton>
            </div>
          </form>
        )}
      </Surface>
    </main>
  );
}
