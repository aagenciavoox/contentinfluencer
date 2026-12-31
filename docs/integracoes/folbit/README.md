# Contrato de Integração Folbit ↔ Criaki (`v1.0`)

Pacote de especificação compartilhada, migrations aditivas propostas e suíte de testes de contrato com contas e dados fictícios.

> [!IMPORTANT]
> **Status desta etapa:** contrato consolidado e testado em ambiente isolado com dados fictícios.
> Nenhuma migration foi aplicada em produção, nenhuma conta real foi conectada e nenhum fluxo atual do Criaki foi alterado.

## Conteúdo do pacote

| Arquivo / Pasta | Finalidade |
| :--- | :--- |
| [openapi-3.1.yaml](./openapi-3.1.yaml) | Especificação **OpenAPI 3.1.0** compartilhada cobrindo OAuth 2.1 (PKCE S256 + refresh rotativo + revogação), Folbit Catalog API (`folbit:catalog.read`), Criaki Reading API (`criaki:reading.read`) e webhooks leves assinados (HMAC-SHA256). |
| [schemas/v1/](./schemas/v1/) | **JSON Schemas Draft 2020-12** versionados (`common`, `catalog-item`, `reading-cycle`, `progress-event`, `sync-changes`, `webhook-notice`) com `additionalProperties: false` (allowlist estrita contra vazamento de campos privados). |
| [examples/payloads.v1.json](./examples/payloads.v1.json) | Exemplos completos de payloads v1: catálogo físico e audiobook, Thema + ARCO estruturados, 6 critérios com nota `0` vs `null`, releitura em audiobook (`seconds` vs `duration_seconds`), leitura não vinculada (`linked_only=false`), eventos em dias consecutivos, tombstone, sync incremental e webhook. |
| [migrations-propostas/](./migrations-propostas/) | 4 migrations SQL aditivas e idempotentes propostas para o Criaki (mantidas fora de `supabase/migrations/` até aprovação): OAuth em schema privado, vínculos externos, ciclos/releituras + avaliação de 6 critérios, eventos estáveis + pull incremental resistente a commits concorrentes. |
| [COMPATIBILIDADE-E-RECONCILIACAO.md](./COMPATIBILIDADE-E-RECONCILIACAO.md) | Estratégia de compatibilidade para Desktop, Mobile, Persistência/Estado, MCP e Analytics existentes, além de reconciliação de livros legados, cálculo diário sem duplicação e desconexão com congelamento. |
| [tests/](./tests/) | Validador de schemas e suíte automatizada de testes de contrato (`node --test`, zero dependências externas) com contas fictícias de e-mails diferentes. |

## Como executar os testes de contrato (ambiente isolado)

```bash
node --test docs/integracoes/folbit/tests/contract.test.mjs
```

Os testes validam:
- Consistência estrutural do OpenAPI 3.1 e dos JSON Schemas v1;
- Todos os payloads de exemplo contra seus schemas (e rejeição explícita de campos privados do Criaki e dados de exemplar/localização do Folbit);
- Fluxo OAuth 2.1 PKCE S256 com contas fictícias de **e-mails diferentes**, validação estrita de escopos (`folbit:catalog.read` vs `criaki:reading.read`), rotação de refresh token com detecção de reuso e revogação bilateral;
- Avaliação literária de 6 critérios (distinção rigorosa entre nota `0` e `null`, média exata não arredondada para inteiro, preservação de `rating_legacy`, `rating_method` e independência por ciclo de releitura);
- Formatos (`physical`, `ebook`, `audiobook`, `null`) e unidades não convertíveis (audiobooks em `seconds` vs `duration_seconds` de sessão);
- Cálculo diário sem soma de posições acumuladas (pág. 40 na segunda + pág. 70 na terça = +30 na terça), correções retroativas preservando `event_id` e tombstones recalculando dias afetados;
- Cursor opaco scoped à conexão/conta resistente a commits concorrentes (`commit_txid < xmin_safe`) e ressíncronia segura;
- Reconciliação de livros legados (ISBN-10↔13, múltiplas edições, sem ISBN) e exclusão de filmes/séries mesmo com `linked_only=false`.
