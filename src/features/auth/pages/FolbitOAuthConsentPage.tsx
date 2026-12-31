import { useEffect, useId, useMemo, useState } from 'react';
import { Check, Loader2, ShieldCheck, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { useAuth } from '../../../context/AuthContext';
import {
  fetchFolbitConsentDescriptor,
  parseFolbitAuthorizeSearch,
  submitFolbitConsentDecision,
  type FolbitConsentDescriptor,
} from '../lib/folbitOAuthConsent';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ?? '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export function FolbitOAuthConsentPage() {
  const location = useLocation();
  const { session } = useAuth();
  const unlinkedCheckboxId = useId();

  const parsed = useMemo(() => parseFolbitAuthorizeSearch(location.search), [location.search]);
  const authorizeEndpoint = SUPABASE_URL
    ? `${SUPABASE_URL}/functions/v1/folbit-integration/v1/oauth/authorize`
    : '';

  const [descriptor, setDescriptor] = useState<FolbitConsentDescriptor | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState<'approve' | 'deny' | null>(null);
  const [shareUnlinked, setShareUnlinked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!parsed.valid || !authorizeEndpoint) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchFolbitConsentDescriptor(authorizeEndpoint, location.search, fetch, SUPABASE_ANON_KEY || undefined)
      .then(data => {
        if (!cancelled) setDescriptor(data);
      })
      .catch(err => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Não foi possível validar o pedido de autorização.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authorizeEndpoint, location.search, parsed.valid]);

  const handleDecision = async (approved: boolean) => {
    if (!authorizeEndpoint || !session?.access_token || submitting) return;
    setSubmitting(approved ? 'approve' : 'deny');
    setError(null);
    try {
      const response = await submitFolbitConsentDecision(authorizeEndpoint, {
        params: parsed,
        supabaseAccessToken: session.access_token,
        anonKey: SUPABASE_ANON_KEY || undefined,
        approved,
        shareUnlinkedReadings: approved ? shareUnlinked : false,
      });
      window.location.assign(response.redirect_to);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar sua decisão.');
      setSubmitting(null);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)] px-4 py-8">
      <Surface variant="outlined" padding="lg" className="w-full max-w-lg stack-md">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-card)] bg-[var(--bg-hover)] text-[var(--brand-accent-strong)]">
            <ShieldCheck className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <Text variant="sectionTitle" as="h1">
              Conectar ao Folbit
            </Text>
            <Text variant="meta" as="p">
              Autorização explícita OAuth 2.1 · sem vínculo por e-mail
            </Text>
          </div>
        </div>

        {!parsed.valid ? (
          <Surface variant="info" padding="md" className="stack-xs">
            <Text variant="bodyStrong" as="p">
              Pedido de autorização incompleto ou inválido.
            </Text>
            <Text variant="secondary" as="p">
              Inicie a conexão novamente a partir do Folbit para gerar um novo desafio PKCE S256.
            </Text>
          </Surface>
        ) : loading ? (
          <div className="flex items-center justify-center gap-2 py-8">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--text-tertiary)]" aria-hidden />
            <Text variant="secondary" as="span">
              Validando pedido de autorização…
            </Text>
          </div>
        ) : !descriptor ? (
          <Surface variant="info" padding="md" className="stack-xs">
            <Text variant="bodyStrong" as="p">
              Não foi possível abrir o consentimento.
            </Text>
            <Text variant="secondary" as="p" role="alert">
              {error || 'A integração não está disponível neste ambiente.'}
            </Text>
          </Surface>
        ) : (
          <div className="stack-md">
            <div className="flex flex-wrap items-center gap-2">
              <Text variant="body" as="span">
                <strong>{descriptor.client_name}</strong> solicita permissão somente leitura:
              </Text>
              <Badge variant="neutral">{descriptor.scope}</Badge>
            </div>

            <Surface variant="info" padding="md" className="stack-sm">
              <Text variant="label" as="h2">
                O que será compartilhado
              </Text>
              <ul className="stack-xs t-secondary text-[var(--text-secondary)]">
                {descriptor.shared_data.map(item => (
                  <li key={item} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-green)]" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Surface>

            <Surface variant="outlined" padding="md" className="stack-sm">
              <Text variant="label" as="h2">
                O que permanece privado no Criaki
              </Text>
              <ul className="stack-xs t-secondary text-[var(--text-secondary)]">
                {descriptor.excluded_data.map(item => (
                  <li key={item} className="flex items-start gap-2">
                    <X className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Surface>

            <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--bg-secondary)] p-3">
              <input
                id={unlinkedCheckboxId}
                type="checkbox"
                checked={shareUnlinked}
                onChange={event => setShareUnlinked(event.target.checked)}
                disabled={submitting !== null}
                className="mt-1 h-4 w-4 accent-[var(--brand-accent-strong)]"
              />
              <label htmlFor={unlinkedCheckboxId} className="t-secondary text-[var(--text-primary)] cursor-pointer">
                Incluir também leituras bibliográficas ainda não cadastradas no Folbit (sem criar exemplares físicos).
              </label>
            </div>

            {error ? (
              <Text variant="secondary" as="p" role="alert" className="text-[var(--danger)]">
                {error}
              </Text>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-2">
              <AppButton
                variant="secondary"
                onClick={() => void handleDecision(false)}
                disabled={submitting !== null}
              >
                {submitting === 'deny' ? 'Recusando…' : 'Recusar'}
              </AppButton>
              <AppButton
                variant="primary"
                onClick={() => void handleDecision(true)}
                disabled={submitting !== null || !session?.access_token}
              >
                {submitting === 'approve' ? 'Autorizando…' : 'Autorizar acesso'}
              </AppButton>
            </div>
          </div>
        )}
      </Surface>
    </main>
  );
}
