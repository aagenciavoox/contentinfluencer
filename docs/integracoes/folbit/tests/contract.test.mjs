import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  applySyncAndComputeDailyStats,
  buildLiteraryRating,
  createPkcePair,
  decodeCursor,
  loadSchemas,
  normalizeIsbn,
  OAuth21SandboxServer,
  pullConcurrentSafeChanges,
  reconcileBookCandidates,
  signWebhook,
  validateAgainstSchema,
  verifyWebhook,
} from './schema-validator.mjs';

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const CONTRACT_ROOT = dirname(TESTS_DIR);
const SCHEMAS = loadSchemas(join(CONTRACT_ROOT, 'schemas', 'v1'));
const EXAMPLES = JSON.parse(readFileSync(join(CONTRACT_ROOT, 'examples', 'payloads.v1.json'), 'utf8'));
const OPENAPI_TEXT = readFileSync(join(CONTRACT_ROOT, 'openapi-3.1.yaml'), 'utf8');

describe('1. OpenAPI 3.1 e JSON Schemas v1 + Exemplos de Payloads', () => {
  it('OpenAPI 3.1 declara versão, escopos mínimos, endpoints bidirecionais e webhooks', () => {
    assert.match(OPENAPI_TEXT, /^openapi:\s*3\.1\.0/m);
    assert.match(OPENAPI_TEXT, /folbit:catalog\.read/);
    assert.match(OPENAPI_TEXT, /criaki:reading\.read/);
    assert.match(OPENAPI_TEXT, /\/oauth\/authorize:/);
    assert.match(OPENAPI_TEXT, /\/oauth\/token:/);
    assert.match(OPENAPI_TEXT, /\/oauth\/revoke:/);
    assert.match(OPENAPI_TEXT, /\/catalog\/search:/);
    assert.match(OPENAPI_TEXT, /\/catalog\/reconcile:/);
    assert.match(OPENAPI_TEXT, /\/reading\/sync\/changes:/);
    assert.match(OPENAPI_TEXT, /integrationChangesAvailable:/);
  });

  it('valida todos os payloads de exemplo v1 contra seus JSON Schemas com zero erros', () => {
    assert.deepEqual(validateAgainstSchema('catalog-item.schema.json', EXAMPLES.catalog_edition_physical, SCHEMAS), []);
    assert.deepEqual(validateAgainstSchema('catalog-item.schema.json', EXAMPLES.catalog_edition_audiobook, SCHEMAS), []);
    assert.deepEqual(validateAgainstSchema('reading-cycle.schema.json', EXAMPLES.reading_cycle_criteria_with_zero_and_null, SCHEMAS), []);
    assert.deepEqual(validateAgainstSchema('reading-cycle.schema.json', EXAMPLES.reading_cycle_reread_audiobook, SCHEMAS), []);
    assert.deepEqual(validateAgainstSchema('reading-cycle.schema.json', EXAMPLES.reading_cycle_unlinked_direct_rating, SCHEMAS), []);
    assert.deepEqual(validateAgainstSchema('progress-event.schema.json', EXAMPLES.progress_event_pages_monday, SCHEMAS), []);
    assert.deepEqual(validateAgainstSchema('progress-event.schema.json', EXAMPLES.progress_event_pages_tuesday_late_night, SCHEMAS), []);
    assert.deepEqual(validateAgainstSchema('progress-event.schema.json', EXAMPLES.progress_event_audiobook_1_5x_speed, SCHEMAS), []);
    assert.deepEqual(validateAgainstSchema('progress-event.schema.json', EXAMPLES.progress_event_tombstone_delete, SCHEMAS), []);
    assert.deepEqual(validateAgainstSchema('sync-changes.schema.json', EXAMPLES.sync_changes_response, SCHEMAS), []);
    assert.deepEqual(validateAgainstSchema('webhook-notice.schema.json', EXAMPLES.webhook_notice_reading, SCHEMAS), []);
    assert.deepEqual(
      validateAgainstSchema('common.schema.json', EXAMPLES.error_cursor_expired, SCHEMAS, '', SCHEMAS.get('common.schema.json').$defs.ErrorEnvelope),
      [],
    );
  });

  it('rejeita estritamente vazamento de campos privados do Criaki e localização física do Folbit', () => {
    const leakedReading = {
      ...EXAMPLES.reading_cycle_criteria_with_zero_and_null,
      anotacoes: [{ texto: 'segredo editorial' }],
      notas_gerais: 'rascunho privado',
      potencial_conteudo: 3,
    };
    const readingErrors = validateAgainstSchema('reading-cycle.schema.json', leakedReading, SCHEMAS);
    assert.ok(readingErrors.some(e => e.includes('anotacoes')));
    assert.ok(readingErrors.some(e => e.includes('notas_gerais')));
    assert.ok(readingErrors.some(e => e.includes('potencial_conteudo')));

    const leakedCatalog = {
      ...EXAMPLES.catalog_edition_physical,
      physical_location: 'Estante Sala B2',
      owned_copies: [{ id: 'copy_1' }],
    };
    const catalogErrors = validateAgainstSchema('catalog-item.schema.json', leakedCatalog, SCHEMAS);
    assert.ok(catalogErrors.some(e => e.includes('physical_location')));
    assert.ok(catalogErrors.some(e => e.includes('owned_copies')));

    const leakedSensitiveAuthor = {
      ...EXAMPLES.reading_cycle_unlinked_direct_rating,
      unlinked_book_ref: {
        ...EXAMPLES.reading_cycle_unlinked_direct_rating.unlinked_book_ref,
        genero_autor: 'mulher',
        raca_autor: 'negra',
      },
    };
    const authorErrors = validateAgainstSchema('reading-cycle.schema.json', leakedSensitiveAuthor, SCHEMAS);
    assert.ok(authorErrors.some(e => e.includes('genero_autor')));
    assert.ok(authorErrors.some(e => e.includes('raca_autor')));
  });

  it('preserva Thema e ARCO como objetos estruturados com esquema, código, rótulo, versão e proveniência', () => {
    const classifications = EXAMPLES.catalog_edition_physical.classifications;
    assert.equal(classifications.length, 2);
    assert.deepEqual(
      classifications.map(c => ({ scheme: c.scheme, source_level: c.source_level, version: c.version })),
      [
        { scheme: 'thema', source_level: 'work', version: '1.5' },
        { scheme: 'arco', source_level: 'edition', version: '2026.1' },
      ],
    );
  });
});

describe('2. OAuth 2.1 PKCE S256 (Opção A), contas com e-mails diferentes, escopos e revogação', () => {
  it('conecta contas fictícias com e-mails diferentes via subject opaco, valida escopos, rotaciona refresh e revoga em ambos os sentidos', () => {
    // Contas fictícias com e-mails propositalmente diferentes
    const criakiAccount = { id: 'usr_criaki_01', email: 'anne.criadora@criaki.test', subject: 'crk_sub_01' };
    const folbitAccount = { id: 'usr_folbit_99', email: 'acervo.pessoal@folbit.test', subject: 'flb_sub_99' };
    assert.notEqual(criakiAccount.email, folbitAccount.email);

    const connectionId = '99999999-9999-4999-8999-999999999999';

    // Servidor OAuth do Folbit (emite folbit:catalog.read para o backend do Criaki)
    const folbitOAuth = new OAuth21SandboxServer({
      allowedScope: 'folbit:catalog.read',
      clientId: 'criaki_server_client',
      clientSecret: 'folbit_client_secret_sandbox',
    });

    // Servidor OAuth do Criaki (emite criaki:reading.read para o backend do Folbit — isolado do MCP)
    const criakiOAuth = new OAuth21SandboxServer({
      allowedScope: 'criaki:reading.read',
      clientId: 'folbit_server_client',
      clientSecret: 'criaki_client_secret_sandbox',
    });

    // Rejeita escopo amplo do MCP ou escopo cruzado
    const badPkce = createPkcePair();
    assert.throws(
      () => criakiOAuth.authorize({
        userId: criakiAccount.id,
        subject: criakiAccount.subject,
        connectionId,
        clientId: 'folbit_server_client',
        redirectUri: 'https://folbit.test/oauth/criaki/callback',
        scope: 'content-os',
        codeChallenge: badPkce.challenge,
        codeChallengeMethod: 'S256',
      }),
      err => err.code === 'INSUFFICIENT_SCOPE',
    );

    // Fluxo 1: Criaki -> Folbit (folbit:catalog.read)
    const pkceToFolbit = createPkcePair();
    const codeFolbit = folbitOAuth.authorize({
      userId: folbitAccount.id,
      subject: folbitAccount.subject,
      connectionId,
      clientId: 'criaki_server_client',
      redirectUri: 'https://criaki.test/integracoes/folbit/callback',
      scope: 'folbit:catalog.read',
      codeChallenge: pkceToFolbit.challenge,
      codeChallengeMethod: 'S256',
    });

    // PKCE com verifier errado falha
    assert.throws(
      () => folbitOAuth.exchangeCode({
        code: codeFolbit,
        clientId: 'criaki_server_client',
        clientSecret: 'folbit_client_secret_sandbox',
        redirectUri: 'https://criaki.test/integracoes/folbit/callback',
        codeVerifier: 'verifier_invalido_123456789012345678901234567890123',
      }),
      err => err.code === 'VALIDATION_ERROR',
    );

    const folbitTokens = folbitOAuth.exchangeCode({
      code: codeFolbit,
      clientId: 'criaki_server_client',
      clientSecret: 'folbit_client_secret_sandbox',
      redirectUri: 'https://criaki.test/integracoes/folbit/callback',
      codeVerifier: pkceToFolbit.verifier,
    });
    assert.equal(folbitTokens.subject, folbitAccount.subject);
    assert.equal(folbitTokens.scope, 'folbit:catalog.read');

    // Fluxo 2: Folbit -> Criaki (criaki:reading.read)
    const pkceToCriaki = createPkcePair();
    const codeCriaki = criakiOAuth.authorize({
      userId: criakiAccount.id,
      subject: criakiAccount.subject,
      connectionId,
      clientId: 'folbit_server_client',
      redirectUri: 'https://folbit.test/oauth/criaki/callback',
      scope: 'criaki:reading.read',
      codeChallenge: pkceToCriaki.challenge,
      codeChallengeMethod: 'S256',
    });
    const criakiTokens1 = criakiOAuth.exchangeCode({
      code: codeCriaki,
      clientId: 'folbit_server_client',
      clientSecret: 'criaki_client_secret_sandbox',
      redirectUri: 'https://folbit.test/oauth/criaki/callback',
      codeVerifier: pkceToCriaki.verifier,
    });

    // Validação de token e escopo mínimo
    const verified = criakiOAuth.verifyAccessToken(criakiTokens1.access_token, 'criaki:reading.read');
    assert.equal(verified.userId, criakiAccount.id);
    assert.throws(
      () => criakiOAuth.verifyAccessToken(criakiTokens1.access_token, 'content-os'),
      err => err.code === 'INSUFFICIENT_SCOPE',
    );

    // Rotação obrigatória de refresh token + detecção de reuso
    const criakiTokens2 = criakiOAuth.refresh({
      refreshToken: criakiTokens1.refresh_token,
      clientId: 'folbit_server_client',
      clientSecret: 'criaki_client_secret_sandbox',
    });
    assert.notEqual(criakiTokens2.refresh_token, criakiTokens1.refresh_token);

    // Reuso do refresh token anterior revoga toda a família imediatamente
    assert.throws(
      () => criakiOAuth.refresh({
        refreshToken: criakiTokens1.refresh_token,
        clientId: 'folbit_server_client',
        clientSecret: 'criaki_client_secret_sandbox',
      }),
      err => err.code === 'TOKEN_REUSE_DETECTED',
    );
    assert.throws(
      () => criakiOAuth.verifyAccessToken(criakiTokens2.access_token, 'criaki:reading.read'),
      err => err.code === 'TOKEN_REVOKED',
    );

    // Revogação bilateral encerra também o acesso do Criaki ao Folbit
    folbitOAuth.revoke({ token: folbitTokens.refresh_token });
    assert.throws(
      () => folbitOAuth.verifyAccessToken(folbitTokens.access_token, 'folbit:catalog.read'),
      err => err.code === 'TOKEN_REVOKED',
    );
  });

  it('valida assinatura HMAC-SHA256 e janela contra replay em webhooks leves', () => {
    const secret = 'whsec_sandbox_test_key';
    const rawBody = JSON.stringify(EXAMPLES.webhook_notice_reading);
    const nowSec = 1791848702;
    const sig = signWebhook(secret, nowSec, rawBody);

    assert.equal(verifyWebhook(secret, nowSec, rawBody, sig, nowSec + 10).ok, true);
    assert.equal(verifyWebhook(secret, nowSec - 400, rawBody, signWebhook(secret, nowSec - 400, rawBody), nowSec).ok, false);
    assert.equal(verifyWebhook(secret, nowSec, `${rawBody} `, sig, nowSec).ok, false);
  });
});

describe('3. Avaliação literária de 6 critérios (0 vs null, média exata, releituras independentes)', () => {
  it('distingue nota 0 de ausência (null), calcula média exata sobre preenchidos e não arredonda rating_mean para inteiro', () => {
    const rating = buildLiteraryRating({
      criteria: {
        personagens: 4.5,
        escrita: 5,
        cenario: 5,
        divertimento: 0, // nota zero real!
        envolvimento: 4,
        plot: null,      // critério não avaliado!
      },
      legacyRating: 4,
      updatedAt: '2026-01-24T22:10:00-03:00',
    });

    assert.equal(rating.rating_method, 'criteria');
    assert.equal(rating.rating_criteria.divertimento, 0);
    assert.equal(rating.rating_criteria.plot, null);
    // (4.5 + 5 + 5 + 0 + 4) / 5 = 18.5 / 5 = 3.7 (NÃO 4, e NÃO divide por 6)
    assert.equal(rating.rating_mean, 3.7);
    assert.equal(rating.rating_legacy, 4);
    assert.equal(rating.rating_scale_max, 5);
    assert.equal(rating.rating_schema_version, '1.0');
  });

  it('trata avaliação com todos os critérios preenchidos como 0 como avaliação válida (nunca como none)', () => {
    const zeroRating = buildLiteraryRating({
      criteria: { personagens: 0 },
      updatedAt: '2026-05-01T10:00:00-03:00',
    });
    assert.equal(zeroRating.rating_method, 'criteria');
    assert.equal(zeroRating.rating_criteria.personagens, 0);
    assert.equal(zeroRating.rating_mean, 0);
    assert.equal(zeroRating.rating_legacy, null);
  });

  it('em avaliação direta (legada), mantém todos os 6 critérios como null sem preenchê-los com a nota geral', () => {
    const direct = buildLiteraryRating({
      criteria: null,
      legacyRating: 5,
      updatedAt: '2026-08-09T19:00:00-03:00',
    });
    assert.equal(direct.rating_method, 'direct');
    assert.equal(direct.rating_legacy, 5);
    assert.equal(direct.rating_mean, null);
    assert.deepEqual(direct.rating_criteria, {
      personagens: null,
      escrita: null,
      cenario: null,
      divertimento: null,
      envolvimento: null,
      plot: null,
    });
  });

  it('rejeita incrementos fora de passos de 0,5 ou fora de 0..5', () => {
    assert.throws(() => buildLiteraryRating({ criteria: { escrita: 4.3 } }));
    assert.throws(() => buildLiteraryRating({ criteria: { plot: 5.5 } }));
    assert.throws(() => buildLiteraryRating({ criteria: { cenario: -0.5 } }));
  });
});

describe('4. Progresso diário sem soma de posições acumuladas, correções retroativas, audiobooks e tombstones', () => {
  it('página 40 na segunda + página 70 na terça resulta em 40 na segunda e 30 na terça (total 70, jamais 110)', () => {
    const batch1 = [
      { sync_seq: 1, entity: 'reading_cycle', action: 'upsert', payload: EXAMPLES.reading_cycle_criteria_with_zero_and_null },
      { sync_seq: 2, entity: 'progress_event', action: 'upsert', payload: EXAMPLES.progress_event_pages_monday },
      { sync_seq: 3, entity: 'progress_event', action: 'upsert', payload: EXAMPLES.progress_event_pages_tuesday_late_night },
    ];

    // Mesmo reentregando o lote inteiro (idempotência), o resultado não duplica
    const stats = applySyncAndComputeDailyStats([batch1, batch1]);

    // 2026-01-13T23:30:00-03:00 preserva o dia civil real 2026-01-13 (não vira 2026-01-14 da sincronização/UTC)
    assert.equal(stats.byDay['2026-01-12'].pages, 40);
    assert.equal(stats.byDay['2026-01-13'].pages, 30);
    assert.equal(stats.byDay['2026-01-14'], undefined);
    assert.equal(stats.byCycleTotal[EXAMPLES.reading_cycle_criteria_with_zero_and_null.reading_id].pages, 70);
    assert.equal(stats.byDay['2026-01-13'].duration_seconds, 2100);
    assert.equal(stats.byDay['2026-01-12'].duration_seconds, 0);
  });

  it('correção retroativa com mesmo event_id + revision maior e tombstone recalculam os dias afetados sem duplicar', () => {
    const eventWed = {
      ...EXAMPLES.progress_event_tombstone_delete,
      revision: 1,
      deleted_at: null,
    };

    const batchInitial = [
      { sync_seq: 1, entity: 'reading_cycle', action: 'upsert', payload: EXAMPLES.reading_cycle_criteria_with_zero_and_null },
      { sync_seq: 2, entity: 'progress_event', action: 'upsert', payload: EXAMPLES.progress_event_pages_monday },
      { sync_seq: 3, entity: 'progress_event', action: 'upsert', payload: EXAMPLES.progress_event_pages_tuesday_late_night },
      { sync_seq: 4, entity: 'progress_event', action: 'upsert', payload: eventWed },
    ];

    // Correção na terça: posição real era 65 (e não 70) + exclusão (tombstone) do evento de quarta
    const correctedTuesday = {
      ...EXAMPLES.progress_event_pages_tuesday_late_night,
      position: 65,
      delta: 25,
      revision: 2,
      updated_at: '2026-01-15T09:05:00-03:00',
    };
    const batchCorrections = [
      { sync_seq: 5, entity: 'progress_event', action: 'upsert', payload: correctedTuesday },
      { sync_seq: 6, entity: 'progress_event', action: 'delete', payload: EXAMPLES.progress_event_tombstone_delete },
    ];

    const stats = applySyncAndComputeDailyStats([batchInitial, batchCorrections]);
    assert.equal(stats.byDay['2026-01-12'].pages, 40);
    assert.equal(stats.byDay['2026-01-13'].pages, 25);
    assert.equal(stats.byDay['2026-01-14'], undefined);
    assert.equal(stats.byCycleTotal[EXAMPLES.reading_cycle_criteria_with_zero_and_null.reading_id].pages, 65);
  });

  it('separa avanço de audiobook em segundos de duration_seconds (velocidade 1.5x) sem converter para páginas', () => {
    const batch = [
      { sync_seq: 10, entity: 'reading_cycle', action: 'upsert', payload: EXAMPLES.reading_cycle_reread_audiobook },
      { sync_seq: 11, entity: 'progress_event', action: 'upsert', payload: EXAMPLES.progress_event_audiobook_1_5x_speed },
    ];
    const stats = applySyncAndComputeDailyStats([batch]);
    assert.equal(stats.byDay['2026-10-12'].seconds, 2700);          // 45 min avançados no áudio
    assert.equal(stats.byDay['2026-10-12'].duration_seconds, 1800); // 30 min reais ouvindo em 1,5x
    assert.equal(stats.byDay['2026-10-12'].pages, 0);               // nunca inventa páginas
  });

  it('excluir um ciclo inteiro (tombstone) remove seus eventos dos totais diários recalculados', () => {
    const deletedCycle = {
      ...EXAMPLES.reading_cycle_reread_audiobook,
      revision: 2,
      deleted_at: '2026-10-13T10:00:00-03:00',
    };
    const stats = applySyncAndComputeDailyStats([
      [
        { sync_seq: 10, entity: 'reading_cycle', action: 'upsert', payload: EXAMPLES.reading_cycle_reread_audiobook },
        { sync_seq: 11, entity: 'progress_event', action: 'upsert', payload: EXAMPLES.progress_event_audiobook_1_5x_speed },
      ],
      [
        { sync_seq: 12, entity: 'reading_cycle', action: 'delete', payload: deletedCycle },
      ],
    ]);
    assert.equal(stats.byDay['2026-10-12'], undefined);
  });
});

describe('5. Pull incremental resistente a commits concorrentes, cursor scoped e linked_only=false', () => {
  it('não perde transação concorrente (commit_txid menor que comita depois) e isola filmes/séries e outros usuários', () => {
    const secret = 'cursor_hmac_secret_sandbox';
    const connA = '99999999-9999-4999-8999-999999999999';
    const connB = '88888888-8888-4888-8888-888888888888';

    // Simula duas transações concorrentes:
    // Tx 501 (sync_seq 10) começou antes, mas ainda está em aberto durante o Pull 1 (activeMinTxid = 501)
    // Tx 502 (sync_seq 11) já comitou, mas a barreira `commit_txid < activeMinTxid` segura ambos até Tx 501 concluir!
    const dbRecords = [
      { user_id: 'usr_a', commit_txid: 500, sync_seq: 9, entity: 'reading_cycle', action: 'upsert', payload: EXAMPLES.reading_cycle_criteria_with_zero_and_null },
      { user_id: 'usr_a', commit_txid: 501, sync_seq: 10, entity: 'progress_event', action: 'upsert', payload: EXAMPLES.progress_event_pages_monday },
      { user_id: 'usr_a', commit_txid: 502, sync_seq: 11, entity: 'reading_cycle', action: 'upsert', payload: EXAMPLES.reading_cycle_unlinked_direct_rating },
      // Filme nunca pode sair no pull do Folbit mesmo com linked_only=false
      {
        user_id: 'usr_a',
        commit_txid: 500,
        sync_seq: 12,
        entity: 'reading_cycle',
        action: 'upsert',
        payload: { ...EXAMPLES.reading_cycle_unlinked_direct_rating, reading_id: '44444444-4444-4444-8444-444444444444', item_type: 'filme' },
      },
      // Outro usuário nunca vaza
      {
        user_id: 'usr_b',
        commit_txid: 500,
        sync_seq: 13,
        entity: 'reading_cycle',
        action: 'upsert',
        payload: { ...EXAMPLES.reading_cycle_criteria_with_zero_and_null, reading_id: '55555555-5555-4555-8555-555555555555' },
      },
    ];

    // Sem consentimento explícito, linked_only=false deve retornar 403 UNLINKED_CONSENT_REQUIRED
    assert.throws(
      () => pullConcurrentSafeChanges(dbRecords, {
        secret,
        connectionId: connA,
        userId: 'usr_a',
        linkedOnly: false,
        shareUnlinkedConsent: false,
        activeMinTxid: 501,
      }),
      err => err.code === 'UNLINKED_CONSENT_REQUIRED' && err.status === 403,
    );

    // Pull 1 enquanto Tx 501 ainda está em andamento (xmin = 501): retorna apenas Tx 500 (livro vinculado), exclui filme e usr_b
    const pull1 = pullConcurrentSafeChanges(dbRecords, {
      secret,
      connectionId: connA,
      userId: 'usr_a',
      linkedOnly: false,
      shareUnlinkedConsent: true,
      activeMinTxid: 501,
    });
    assert.deepEqual(validateAgainstSchema('sync-changes.schema.json', pull1, SCHEMAS), []);
    assert.equal(pull1.changes.length, 1);
    assert.equal(pull1.changes[0].sync_seq, 9);

    // Cursor de connA não pode ser reutilizado em connB ou outro usuário
    assert.throws(
      () => decodeCursor(secret, pull1.page.next_cursor, connB, 'usr_a'),
      err => err.code === 'INVALID_CURSOR' && err.status === 403,
    );

    // Pull 2 depois que Tx 501 e Tx 502 comitaram (xmin = 503): recebe ambos na ordem exata sem perder Tx 501!
    const pull2 = pullConcurrentSafeChanges(dbRecords, {
      secret,
      connectionId: connA,
      userId: 'usr_a',
      linkedOnly: false,
      shareUnlinkedConsent: true,
      activeMinTxid: 503,
      cursor: pull1.page.next_cursor,
    });
    assert.deepEqual(validateAgainstSchema('sync-changes.schema.json', pull2, SCHEMAS), []);
    assert.deepEqual(pull2.changes.map(c => c.sync_seq), [10, 11]);
    assert.equal(pull2.changes[1].payload.folbit_work_id, null);
    assert.equal(pull2.changes[1].payload.unlinked_book_ref.title, 'Contos de Areia Fictícia');

    // Ressíncronia completa (resync=true) ignora cursor antigo e retorna todos os 3 registros bibliográficos do usr_a
    const fullResync = pullConcurrentSafeChanges(dbRecords, {
      secret,
      connectionId: connA,
      userId: 'usr_a',
      linkedOnly: false,
      shareUnlinkedConsent: true,
      activeMinTxid: 503,
      cursor: pull2.page.next_cursor,
      resync: true,
    });
    assert.deepEqual(fullResync.changes.map(c => c.sync_seq), [9, 10, 11]);
  });
});

describe('6. Reconciliação de livros legados (ISBN-10↔13, múltiplas edições, sem ISBN)', () => {
  const folbitCatalog = [
    EXAMPLES.catalog_edition_physical,
    EXAMPLES.catalog_edition_audiobook,
    {
      ...EXAMPLES.catalog_edition_physical,
      work_id: 'fb_wrk_01DOMCASMURRO',
      edition_id: 'fb_edn_01DOMCASMURRO_ANTIGA',
      title: 'Dom Casmurro',
      authors: [{ author_id: 'fb_aut_MACHADO', name: 'Machado de Assis', role: 'author' }],
      isbn13: null,
      isbn10: null,
    },
  ];

  it('normaliza ISBN-10 com hífens para ISBN-13 e encontra a edição exata', () => {
    assert.equal(normalizeIsbn('85-7657-313-X'), '9788576573135');
    const candidates = reconcileBookCandidates(
      { title: 'Duna', author: 'Frank Herbert', isbn: '85-7657-313-X' },
      folbitCatalog,
    );
    assert.equal(candidates[0].match_type, 'exact_isbn');
    assert.equal(candidates[0].work_id, 'fb_wrk_01J9A0DUNA0001');
    assert.equal(candidates[0].edition_id, 'fb_edn_01J9A0DUNA_PHYS');
  });

  it('quando ISBN diverge mas obra bate, sugere vínculo por obra (edition_id = null) sem atribuir edição errada', () => {
    const candidates = reconcileBookCandidates(
      { title: 'Duna', author: 'Frank Herbert', isbn: '9788500000000' },
      folbitCatalog,
    );
    const mismatch = candidates.find(c => c.match_type === 'work_only_edition_mismatch');
    assert.ok(mismatch);
    assert.equal(mismatch.work_id, 'fb_wrk_01J9A0DUNA0001');
    assert.equal(mismatch.edition_id, null);
  });

  it('reconcilia livro antigo sem ISBN por título e autoria normalizados', () => {
    const candidates = reconcileBookCandidates(
      { title: 'Dom Casmurro: edição comentada', author: 'Machado de Assis', isbn: null },
      folbitCatalog,
    );
    assert.equal(candidates[0].match_type, 'title_author_exact');
    assert.equal(candidates[0].work_id, 'fb_wrk_01DOMCASMURRO');
  });
});
