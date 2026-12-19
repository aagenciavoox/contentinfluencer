import assert from 'node:assert/strict';
import {
  classificarFormatoVisual,
  ehFormatoDePublicacaoLegado,
  FORMATOS_PUBLICACAO,
  FORMATOS_VISUAIS_PADRAO,
} from './formatosVisuais.ts';

// Constantes padrão
assert.equal(FORMATOS_VISUAIS_PADRAO.length, 8);
assert.deepEqual(FORMATOS_PUBLICACAO, ['reels', 'short', 'video-longo', 'carrossel', 'stories']);

// Formatos de publicação legados
for (const legado of ['reels', 'Reels', 'reel', 'Short', 'Shorts', 'video-longo', 'Vídeo Longo', 'Carrossel', 'stories', 'Story']) {
  assert.equal(ehFormatoDePublicacaoLegado(legado), true, legado);
  assert.equal(classificarFormatoVisual(legado).tipo, 'legado-publicacao', legado);
}

// Formatos visuais padrão (case/hífen/acento tolerante)
assert.deepEqual(classificarFormatoVisual('talking-head'), {
  tipo: 'padrao',
  normalizado: 'Talking Head',
  padrao: 'Talking Head',
});
assert.deepEqual(classificarFormatoVisual('Tela Verde'), {
  tipo: 'padrao',
  normalizado: 'Tela verde',
  padrao: 'Tela verde',
});
assert.equal(ehFormatoDePublicacaoLegado('Talking Head'), false);
assert.equal(ehFormatoDePublicacaoLegado('Esquete'), false);

// Formato visual personalizado (extensível)
assert.deepEqual(classificarFormatoVisual('  Stop motion  '), {
  tipo: 'personalizado',
  normalizado: 'Stop motion',
});

// Vazio
assert.deepEqual(classificarFormatoVisual(''), { tipo: 'vazio', normalizado: null });
assert.deepEqual(classificarFormatoVisual(null), { tipo: 'vazio', normalizado: null });

console.log('formatosVisuais: ok');
