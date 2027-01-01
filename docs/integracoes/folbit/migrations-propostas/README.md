# Migrations Aditivas Propostas (NÃO aplicadas em produção)

> [!CAUTION]
> Os arquivos SQL desta pasta são **propostas técnicas para revisão e validação em ambiente isolado (staging/local)**.
> Eles ficam intencionalmente **fora de `supabase/migrations/`** para que não sejam aplicados em produção antes da aprovação final e dos testes de contrato entre Criaki e Folbit.

## Ordem prevista de aplicação (quando aprovadas)

1. `01_integracoes_privado_oauth.sql`
   - Cria o schema privado não exposto `integracoes_privado` (clientes OAuth, estados PKCE, conexões, tokens rotativos revogáveis e outbox de webhooks).
   - Cria a projeção segura `public.integracao_conexoes_resumo` (sem nenhum segredo/token) com RLS para a tela de Configurações do Criaki.
2. `02_biblioteca_vinculos_externos.sql`
   - Adiciona colunas estritamente aditivas em `public.biblioteca_items` (`volume_serie`, `formato_leitura_padrao`, `capa_customizada_usuario`, `classificacoes_bibliograficas`).
   - Cria `public.biblioteca_vinculos_externos` guardando separadamente `external_work_id` e `external_edition_id`, classificações `Thema` + `ARCO` estruturadas, metadados de capa e `user_overridden_fields`.
3. `03_biblioteca_leituras_avaliacao_criterios.sql`
   - Cria a sequência monotônica `public.biblioteca_sync_seq` e a tabela `public.biblioteca_leituras` (ciclos de leitura e releitura, formato efetivamente lido, datas civis + timezone IANA, e avaliação literária de 6 critérios em passos de 0,5 preservando nota `0` vs `NULL`).
   - Executa backfill idempotente e não destrutivo do Ciclo 1 para os itens bibliográficos existentes (`livro`, `quadrinho`, `manga`) sem inventar datas, formatos ou releituras.
   - Instala trigger opcional de projeção do ciclo ativo sobre `public.biblioteca_items` para manter compatibilidade com telas, estatísticas e MCP atuais.
4. `04_progresso_eventos_estaveis_sync.sql`
   - Evolui `public.biblioteca_progresso_eventos` de forma aditiva com `leitura_id`, unidade `'segundos'` para audiobooks, `duration_seconds` (tempo real da sessão), `local_date`, `event_timezone`, `valor_anterior`, `total_na_epoca`, `revision`, `deleted_at` (tombstone), `commit_txid` (`xid8`) e `sync_seq`.
   - Cria a função privada de leitura incremental `integracoes_privado.pull_reading_changes(...)` com allowlist explícita de campos e barreira `commit_txid < pg_snapshot_xmin(pg_current_snapshot())` resistente a commits concorrentes.

## Checklist de Segurança Supabase aplicado

- Credenciais e tokens OAuth isolados em schema não exposto (`integracoes_privado`), inacessível via Data API (`anon`/`authenticated`).
- RLS ativado em todas as tabelas de `public`, com `TO authenticated`, `(select auth.uid()) = user_id` e `USING` + `WITH CHECK` em `UPDATE`.
- Nenhuma função `SECURITY DEFINER` exposta em `public` (todas as funções auxiliares usam `SET search_path = ''`).
- Índices explícitos em todas as chaves estrangeiras e nos caminhos de sincronização incremental `(user_id, commit_txid, sync_seq)`.
- Backfills 100% idempotentes e não destrutivos: nenhum `DROP COLUMN`, nenhum `DELETE`, nenhuma alteração de `biblioteca_items.id`.

## Complemento de compatibilidade com o aplicativo atual (2027-01-01)

5. `05_espelho_leituras_legadas.sql`
   - Espelha alterações de leitura feitas pelo aplicativo e MCP nas tabelas existentes em ciclos e eventos versionados, preservando os IDs e datas existentes; não cria eventos históricos artificiais.
   - Reforça o isolamento entre contas com chaves estrangeiras que exigem que item, vínculo, ciclo e evento pertençam ao mesmo usuário.
   - Propaga revisões quando um vínculo ou exclusão lógica muda a informação publicada. O cadastro legado continua funcionando com total de páginas desconhecido, sem serializar zero como número de páginas.
   - As alterações 03 e 04 também passam a representar totais não positivos como desconhecidos, para cumprir o contrato v1.
   - Validado com PostgreSQL local em memória, dados sintéticos, RLS, correção de eventos, cadastro legado, vinculação e isolamento de contas. Ver `../tests/bridge-legacy-local.sql`. Ainda não aplicado ao banco real.
