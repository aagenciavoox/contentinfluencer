import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { Buffer } from 'node:buffer';

export function newRequestId(): string {
  return `req_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export function newOpaqueToken(prefix: string): string {
  return `${prefix}_${randomBytes(24).toString('base64url')}`;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function pkceChallengeS256(verifier: string): string {
  return createHash('sha256').update(verifier, 'utf8').digest('base64url');
}

export function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: pkceChallengeS256(verifier) };
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Deriva chave de 32 bytes a partir de segredo de ambiente para AES-256-GCM. */
function deriveAesKey(secret: string): Buffer {
  return createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptSecret(plaintext: string, masterSecret: string): string {
  const key = deriveAesKey(masterSecret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(ciphertext: string, masterSecret: string): string {
  const parts = ciphertext.split('.');
  if (parts.length !== 4 || parts[0] !== 'enc1') {
    throw new Error('Formato de segredo cifrado inválido.');
  }
  const key = deriveAesKey(masterSecret);
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const data = Buffer.from(parts[3], 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export interface ScopedCursorPayload {
  v: 1;
  kind: 'sync' | 'cycles' | 'events';
  connection_id: string;
  user_id: string;
  txid: number;
  seq: number;
  issued_at: number;
}

export function encodeScopedCursor(secret: string, payload: ScopedCursorPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(`v1.${encoded}`).digest('base64url');
  return `v1.${encoded}.${sig}`;
}

export type CursorValidationResult =
  | { ok: true; payload: ScopedCursorPayload }
  | { ok: false; status: 400 | 403 | 410; code: 'INVALID_CURSOR' | 'CURSOR_EXPIRED'; message: string };

const DEFAULT_CURSOR_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 dias

export function decodeScopedCursor(
  secret: string,
  cursor: string,
  expected: { kind: ScopedCursorPayload['kind']; connectionId: string; userId: string },
  nowSec = Math.floor(Date.now() / 1000),
  maxAgeSec = DEFAULT_CURSOR_MAX_AGE_SECONDS,
): CursorValidationResult {
  const parts = cursor.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return { ok: false, status: 400, code: 'INVALID_CURSOR', message: 'Cursor malformado.' };
  }
  const expectedSig = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest('base64url');
  if (!safeEqual(parts[2], expectedSig)) {
    return { ok: false, status: 400, code: 'INVALID_CURSOR', message: 'Assinatura de cursor inválida.' };
  }
  let parsed: ScopedCursorPayload;
  try {
    parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as ScopedCursorPayload;
  } catch {
    return { ok: false, status: 400, code: 'INVALID_CURSOR', message: 'Conteúdo do cursor inválido.' };
  }
  if (
    parsed.v !== 1 ||
    parsed.kind !== expected.kind ||
    !Number.isInteger(parsed.txid) ||
    !Number.isInteger(parsed.seq) ||
    !Number.isInteger(parsed.issued_at)
  ) {
    return { ok: false, status: 400, code: 'INVALID_CURSOR', message: 'Estrutura de cursor incompatível.' };
  }
  if (parsed.connection_id !== expected.connectionId || parsed.user_id !== expected.userId) {
    return {
      ok: false,
      status: 403,
      code: 'INVALID_CURSOR',
      message: 'Cursor pertence a outra conexão ou conta.',
    };
  }
  if (nowSec - parsed.issued_at > maxAgeSec) {
    return {
      ok: false,
      status: 410,
      code: 'CURSOR_EXPIRED',
      message: 'O cursor expirou. Execute uma ressíncronia com resync=true.',
    };
  }
  return { ok: true, payload: parsed };
}

/** Gera assinatura HMAC-SHA256 para webhooks leves no formato `v1=<hex>`. */
export function signWebhookBody(secret: string, timestampSec: number, rawBody: string): string {
  const sig = createHmac('sha256', secret).update(`${timestampSec}.${rawBody}`).digest('hex');
  return `v1=${sig}`;
}

export function verifyWebhookSignature(
  secret: string,
  timestampHeader: string | null,
  signatureHeader: string | null,
  rawBody: string,
  nowSec = Math.floor(Date.now() / 1000),
): { ok: true } | { ok: false; message: string } {
  if (!timestampHeader || !/^\d{10,}$/.test(timestampHeader)) {
    return { ok: false, message: 'Cabeçalho X-Integration-Timestamp ausente ou inválido.' };
  }
  const ts = Number(timestampHeader);
  if (Math.abs(nowSec - ts) > 300) {
    return { ok: false, message: 'Timestamp do webhook fora da janela de tolerância (300s).' };
  }
  if (!signatureHeader || !/^v1=[a-f0-9]{64}$/.test(signatureHeader)) {
    return { ok: false, message: 'Cabeçalho X-Integration-Signature ausente ou malformado.' };
  }
  const expected = signWebhookBody(secret, ts, rawBody);
  if (!safeEqual(signatureHeader, expected)) {
    return { ok: false, message: 'Assinatura HMAC do webhook inválida.' };
  }
  return { ok: true };
}

/** Gera subject opaco estável para um userId do Criaki (nunca expõe e-mail nem UUID bruto). */
export function deriveOpaqueSubject(userId: string, subjectSecret: string): string {
  const digest = createHmac('sha256', subjectSecret).update(`criaki-sub-v1:${userId}`).digest('base64url');
  return `crk_sub_${digest.slice(0, 24)}`;
}
