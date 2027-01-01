// Validação estrita da conexão SQL da integração Folbit ↔ Criaki.
// Regras de segurança:
// - Usa EXCLUSIVAMENTE `FOLBIT_INTEGRATION_DB_URL` (nenhum fallback para `SUPABASE_DB_URL`).
// - Exige TLS verificado (`rejectUnauthorized: true`, compatível com `sslmode=verify-full` e CA opcional).
// - Rejeita DSNs com `sslmode` inseguro (`disable`, `allow`, `prefer`, `require`, `verify-ca`).
// - Compatível com Deno (Edge Function) e Node 22 (testes).

export type DbEnvReader = (name: string) => string | undefined;

export interface VerifiedPostgresOptions {
  prepare: false;
  max: number;
  idle_timeout: number;
  connect_timeout: number;
  ssl: {
    rejectUnauthorized: true;
    ca?: string;
  };
}

export type IntegrationDbConfigResult =
  | { ok: true; dsn: string; options: VerifiedPostgresOptions }
  | {
      ok: false;
      reason: 'MISSING_DSN' | 'INVALID_DSN' | 'INSECURE_SSLMODE' | 'INVALID_CA_CERT';
      message: string;
    };

function normalizePem(raw: string): string {
  return raw.includes('\\n') ? raw.replace(/\\n/g, '\n') : raw;
}

export function resolveIntegrationDbConfig(env: DbEnvReader): IntegrationDbConfigResult {
  const rawDsn = env('FOLBIT_INTEGRATION_DB_URL')?.trim() ?? '';
  if (!rawDsn) {
    return {
      ok: false,
      reason: 'MISSING_DSN',
      message: 'FOLBIT_INTEGRATION_DB_URL não configurada (fallback para SUPABASE_DB_URL é proibido).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawDsn);
  } catch {
    return {
      ok: false,
      reason: 'INVALID_DSN',
      message: 'FOLBIT_INTEGRATION_DB_URL inválida.',
    };
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    return {
      ok: false,
      reason: 'INVALID_DSN',
      message: 'FOLBIT_INTEGRATION_DB_URL deve usar esquema postgres:// ou postgresql://.',
    };
  }

  if (!parsed.hostname || !parsed.username) {
    return {
      ok: false,
      reason: 'INVALID_DSN',
      message: 'FOLBIT_INTEGRATION_DB_URL deve informar host e role restrita.',
    };
  }

  const sslMode = parsed.searchParams.get('sslmode')?.trim().toLowerCase();
  if (sslMode && sslMode !== 'verify-full') {
    return {
      ok: false,
      reason: 'INSECURE_SSLMODE',
      message: `sslmode=${sslMode} não é permitido; use TLS verificado (verify-full).`,
    };
  }

  const rawCa = env('FOLBIT_INTEGRATION_DB_CA_CERT')?.trim() ?? '';
  let ca: string | undefined;
  if (rawCa) {
    const normalized = normalizePem(rawCa);
    if (!normalized.includes('-----BEGIN CERTIFICATE-----') || !normalized.includes('-----END CERTIFICATE-----')) {
      return {
        ok: false,
        reason: 'INVALID_CA_CERT',
        message: 'FOLBIT_INTEGRATION_DB_CA_CERT não contém um certificado PEM válido.',
      };
    }
    ca = normalized;
  }

  // Remove `sslmode` da query antes de passar ao driver `postgres` para que nossa opção
  // explícita `ssl: { rejectUnauthorized: true, ca? }` prevaleça com verificação estrita.
  parsed.searchParams.delete('sslmode');

  return {
    ok: true,
    dsn: parsed.toString(),
    options: {
      prepare: false,
      max: 3,
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true },
    },
  };
}
