import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sanitizeEditorTextColor, TEXT_COLORS } from './editorColors.ts';

describe('sanitizeEditorTextColor', () => {
  it('preserva todas as cores da paleta oficial do editor', () => {
    for (const color of TEXT_COLORS) {
      assert.equal(sanitizeEditorTextColor(color.value), color.value, `${color.name} (${color.value}) deve ser mantida`);
    }
  });

  it('descarta preto e tons muito escuros (colagem do Docs/Word/modo claro)', () => {
    for (const dark of ['#000', '#000000', '#111111', '#222222', '#333', 'rgb(0, 0, 0)', 'rgb(17, 17, 17)', 'rgba(31, 31, 31, 1)', 'black', 'windowtext']) {
      assert.equal(sanitizeEditorTextColor(dark), null, `${dark} deveria cair na cor padrão do tema`);
    }
  });

  it('descarta branco e tons claros demais (colagem do modo escuro)', () => {
    for (const light of ['#fff', '#ffffff', '#F5F5F2', 'rgb(255, 255, 255)', 'rgb(245, 245, 242)', 'white']) {
      assert.equal(sanitizeEditorTextColor(light), null, `${light} deveria cair na cor padrão do tema`);
    }
  });

  it('descarta valores vazios ou palavras-chave neutras', () => {
    for (const empty of [null, undefined, '', '   ', 'inherit', 'initial', 'currentColor', 'transparent']) {
      assert.equal(sanitizeEditorTextColor(empty), null);
    }
  });
});
