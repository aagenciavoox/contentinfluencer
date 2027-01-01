import assert from 'node:assert/strict';
import test from 'node:test';
import type { MetaDaContaVigencia } from './metasPorConta.ts';
import { formatarTextoPorFormato, linhasDeFormatoDaMeta, resumoMetaSemanal } from './metaSemanalResumo.ts';

const HOJE = '2026-11-04'; // quarta-feira; semana começa em 2026-11-02 (segunda)

function linha(
  platformId: string,
  vigenteDesde: string,
  limiteSemanal: number | null,
  extra: Partial<MetaDaContaVigencia> = {},
): MetaDaContaVigencia {
  return {
    platformId,
    vigenteDesde,
    limiteSemanal,
    proporcaoFuncoes: null,
    parcelasFormato: null,
    ...extra,
  };
}

test('Instagram com total 11, mínimo 6, máximo 16, 10 Reels e 1 carrossel', () => {
  const atual = linha('ig', '2026-11-02', 11, {
    minimoSemanal: 6,
    maximoSemanal: 16,
    parcelasFormato: { reels: 10, carrossel: 1 },
  });

  const resumo = resumoMetaSemanal({
    linhas: [atual],
    platformId: 'ig',
    rede: 'instagram',
    hoje: HOJE,
  });

  assert.equal(resumo.total, 11);
  assert.equal(resumo.unidadeTotal, 'posts');
  assert.equal(resumo.totalCalculadoPelosFormatos, false);
  assert.deepEqual(resumo.limites, [
    { rotulo: 'Mín.', valor: 6 },
    { rotulo: 'Máx.', valor: 16 },
  ]);
  assert.deepEqual(
    resumo.formatos.map(f => ({ chave: f.chave, rotulo: f.rotulo, quantidade: f.quantidade })),
    [
      { chave: 'reels', rotulo: 'Reels', quantidade: 10 },
      { chave: 'carrossel', rotulo: 'Carrossel', quantidade: 1 },
    ],
  );
  assert.equal(resumo.avisosVisiveis.length, 0);
  assert.ok(resumo.ajudaItens.some(item => item.includes('Stories ficam fora')));
  assert.ok(resumo.ajudaItens.some(item => item.includes('Geral')));
  assert.ok(resumo.ajudaItens.some(item => item.includes('Vigente desde esta semana')));
  assert.equal(formatarTextoPorFormato(atual, 'instagram'), '10 Reels · 1 carrossel');
});

test('Total explícito 11 com 8 Reels e 1 carrossel exibe linha Sem formato com 2', () => {
  const atual = linha('ig', '2026-11-02', 11, {
    parcelasFormato: { reels: 8, carrossel: 1 },
  });

  const resumo = resumoMetaSemanal({
    linhas: [atual],
    platformId: 'ig',
    rede: 'instagram',
    hoje: HOJE,
  });

  assert.equal(resumo.total, 11);
  assert.deepEqual(
    resumo.formatos.map(f => ({ chave: f.chave, rotulo: f.rotulo, quantidade: f.quantidade, semFormato: f.semFormato })),
    [
      { chave: 'reels', rotulo: 'Reels', quantidade: 8, semFormato: false },
      { chave: 'carrossel', rotulo: 'Carrossel', quantidade: 1, semFormato: false },
      { chave: 'sem-formato', rotulo: 'Sem formato', quantidade: 2, semFormato: true },
    ],
  );
  assert.equal(formatarTextoPorFormato(atual, 'instagram'), '8 Reels · 1 carrossel · 2 sem formato');
});

test('Sem limite explícito, com formatos, mantém cálculo efetivo do domínio', () => {
  const atual = linha('ig', '2026-11-02', null, {
    parcelasFormato: { reels: 8, carrossel: 2 },
  });

  const resumo = resumoMetaSemanal({
    linhas: [atual],
    platformId: 'ig',
    rede: 'instagram',
    hoje: HOJE,
  });

  assert.equal(resumo.total, 10);
  assert.equal(resumo.unidadeTotal, 'posts');
  assert.equal(resumo.totalCalculadoPelosFormatos, true);
  assert.deepEqual(
    resumo.formatos.map(f => ({ rotulo: f.rotulo, quantidade: f.quantidade })),
    [
      { rotulo: 'Reels', quantidade: 8 },
      { rotulo: 'Carrosséis', quantidade: 2 },
    ],
  );
  assert.ok(resumo.ajudaItens.some(item => item.includes('soma os formatos')));

  const vazia = resumoMetaSemanal({
    linhas: [linha('ig', '2026-11-02', null, { parcelasFormato: null })],
    platformId: 'ig',
    rede: 'instagram',
    hoje: HOJE,
  });
  assert.equal(vazia.total, null);
  assert.equal(vazia.unidadeTotal, null);
  assert.deepEqual(vazia.formatos, []);
});

test('Diferencia limite zero de ausência e mostra apenas limites configurados', () => {
  const zeroComMinimoZero = resumoMetaSemanal({
    linhas: [linha('ig', '2026-11-02', 0, { minimoSemanal: 0, maximoSemanal: null })],
    platformId: 'ig',
    rede: 'instagram',
    hoje: HOJE,
  });
  assert.equal(zeroComMinimoZero.total, 0);
  assert.equal(zeroComMinimoZero.unidadeTotal, 'posts');
  assert.deepEqual(zeroComMinimoZero.limites, [{ rotulo: 'Mín.', valor: 0 }]);

  const singularComMaximo = resumoMetaSemanal({
    linhas: [linha('ig', '2026-11-02', 1, { minimoSemanal: null, maximoSemanal: 3 })],
    platformId: 'ig',
    rede: 'instagram',
    hoje: HOJE,
  });
  assert.equal(singularComMaximo.total, 1);
  assert.equal(singularComMaximo.unidadeTotal, 'post');
  assert.deepEqual(singularComMaximo.limites, [{ rotulo: 'Máx.', valor: 3 }]);

  const semLimites = resumoMetaSemanal({
    linhas: [linha('ig', '2026-11-02', 5)],
    platformId: 'ig',
    rede: 'instagram',
    hoje: HOJE,
  });
  assert.deepEqual(semLimites.limites, []);

  const ausente = resumoMetaSemanal({
    linhas: [],
    platformId: 'ig',
    rede: 'instagram',
    hoje: HOJE,
  });
  assert.equal(ausente.atual, null);
  assert.equal(ausente.total, null);
  assert.equal(ausente.unidadeTotal, null);
  assert.deepEqual(ausente.limites, []);
  assert.deepEqual(ausente.formatos, []);
});

test('Outras redes e múltiplos formatos preservam nomes, ordem e restringem aviso de Stories ao Instagram', () => {
  const yt = resumoMetaSemanal({
    linhas: [linha('yt', '2026-11-02', 6, { parcelasFormato: { 'video-longo': 2, short: 4 } })],
    platformId: 'yt',
    rede: 'youtube',
    hoje: HOJE,
  });
  assert.deepEqual(
    yt.formatos.map(f => ({ rotulo: f.rotulo, quantidade: f.quantidade })),
    [
      { rotulo: 'Shorts', quantidade: 4 },
      { rotulo: 'Vídeos longos', quantidade: 2 },
    ],
  );
  assert.equal(yt.ajudaItens.some(item => item.includes('Stories')), false);

  const tt = resumoMetaSemanal({
    linhas: [linha('tt', '2026-11-02', 3, { parcelasFormato: { reels: 1, carrossel: 2 } })],
    platformId: 'tt',
    rede: 'tiktok',
    hoje: HOJE,
  });
  assert.deepEqual(
    tt.formatos.map(f => ({ rotulo: f.rotulo, quantidade: f.quantidade })),
    [
      { rotulo: 'Vídeo', quantidade: 1 },
      { rotulo: 'Carrosséis', quantidade: 2 },
    ],
  );
  assert.equal(tt.ajudaItens.some(item => item.includes('Stories')), false);

  const multiIg = linhasDeFormatoDaMeta(
    linha('ig', '2026-11-02', 15, {
      parcelasFormato: { 'post-estatico': 2, reels: 8, carrossel: 3, stories: 5 },
    }),
    'instagram',
  );
  assert.deepEqual(
    multiIg.map(f => ({ rotulo: f.rotulo, quantidade: f.quantidade })),
    [
      { rotulo: 'Reels', quantidade: 8 },
      { rotulo: 'Carrosséis', quantidade: 3 },
      { rotulo: 'Posts estáticos', quantidade: 2 },
      { rotulo: 'Sem formato', quantidade: 2 },
    ],
  );
});

test('Distribuição própria, vigência futura e soma inválida mantêm proporções consultáveis e avisos visíveis', () => {
  const resumo = resumoMetaSemanal({
    linhas: [
      linha('ig', '2026-10-19', 10, {
        parcelasFormato: { reels: 8, carrossel: 4 },
        proporcaoFuncoes: { atrair: 40, aprofundar: 30 },
      }),
      linha('ig', '2026-11-16', 14, {
        parcelasFormato: { reels: 12, carrossel: 2 },
      }),
    ],
    platformId: 'ig',
    rede: 'instagram',
    hoje: HOJE,
  });

  assert.equal(resumo.vigenciaAtual, 'Vigente desde Seg., 19/10');
  assert.deepEqual(resumo.proximaMudanca, {
    vigenteDesde: '2026-11-16',
    dataCurta: 'Seg., 16/11',
    resumo: '14 posts',
  });
  assert.ok(resumo.ajudaItens.some(item => item.includes('Atrair 40%') && item.includes('Aprofundar 30%')));
  assert.ok(resumo.ajudaItens.some(item => item.includes('Seg., 19/10')));
  assert.ok(resumo.ajudaItens.some(item => item.includes('Seg., 16/11') && item.includes('14 posts')));

  const tipos = resumo.avisosVisiveis.map(a => a.tipo);
  assert.deepEqual(tipos, ['soma-formatos', 'proporcao-invalida', 'vigencia-futura']);
  assert.ok(resumo.avisosVisiveis[0].texto.includes('12'));
  assert.ok(resumo.avisosVisiveis[1].texto.includes('70%'));
  assert.ok(resumo.avisosVisiveis[2].texto.includes('Seg., 16/11'));
});
