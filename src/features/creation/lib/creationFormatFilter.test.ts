import assert from 'node:assert/strict';
import type { Content, ContentPlataforma } from '../../../lib/database.ts';
import type { ContaRef, RedeDoFiltro } from '../../contas/lib/contas.ts';
import { filtrarConteudosPorFormato, lerFormatoDaCriacao } from './creationFormatFilter.ts';

const contas: ContaRef[] = [
  { id: 'ig', nome: 'Instagram', rede: 'instagram' },
  { id: 'tt', nome: 'TikTok', rede: 'tiktok' },
  { id: 'yt', nome: 'YouTube', rede: 'youtube' },
];

function publicacao(platformId: string, formatoPublicacao?: ContentPlataforma['formatoPublicacao']) {
  return { platformId, formatoPublicacao };
}

function roteiro(
  id: string,
  plataformas: ReturnType<typeof publicacao>[],
  formatoVisual: string | null = null,
  writingMode?: Content['writingMode'],
) {
  return { id, plataformas, formatoVisual, writingMode };
}

const items = [
  roteiro('reels-e-tiktok', [publicacao('ig', 'reels'), publicacao('tt', 'reels')]),
  roteiro('shorts', [publicacao('yt', 'short')], null, 'youtube'),
  roteiro('longo-com-corte', [publicacao('yt', 'video-longo'), publicacao('ig', 'reels')]),
  roteiro('longo-legado', [publicacao('yt')], 'YouTube', 'youtube'),
  roteiro('carrossel-tiktok', [publicacao('tt', 'carrossel')]),
  roteiro('carrossel-instagram', [publicacao('ig')], null, 'carrossel'),
  roteiro('story', [publicacao('ig', 'stories')]),
  roteiro('live', [publicacao('yt')], 'Live'),
  roteiro('planejado', []),
  roteiro('longo-planejado', []),
  roteiro('rascunho-carrossel', [], null, 'carrossel'),
  roteiro('rascunho-longo', [], null, 'youtube'),
  roteiro('sem-formato', []),
];

const postIts: { contentId: string; redes: RedeDoFiltro[] }[] = [
  { contentId: 'planejado', redes: ['instagram-video'] },
  { contentId: 'planejado', redes: ['youtube-shorts'] },
  { contentId: 'longo-planejado', redes: ['youtube'] },
  { contentId: 'story', redes: ['instagram-video'] },
];

function ids(query: string) {
  const filtro = lerFormatoDaCriacao(new URLSearchParams(query));
  return filtrarConteudosPorFormato(items, filtro, contas, postIts).map(item => item.id);
}

assert.deepEqual(ids('formato=curtos'), ['reels-e-tiktok', 'shorts', 'planejado']);
assert.deepEqual(ids('formato=curtos&plataforma=instagram-video'), ['reels-e-tiktok', 'planejado']);
assert.deepEqual(ids('formato=curtos&plataforma=tiktok-video'), ['reels-e-tiktok']);
assert.deepEqual(ids('formato=curtos&plataforma=youtube-shorts'), ['shorts', 'planejado']);
assert.deepEqual(ids('formato=youtube-longo'), ['longo-com-corte', 'longo-legado', 'longo-planejado', 'rascunho-longo']);
assert.deepEqual(ids('formato=carrosseis'), ['carrossel-tiktok', 'carrossel-instagram', 'rascunho-carrossel']);
assert.deepEqual(ids('formato=carrosseis&plataforma=tiktok-carrossel'), ['carrossel-tiktok']);
assert.deepEqual(ids('formato=carrosseis&plataforma=instagram-carrossel'), ['carrossel-instagram']);
assert.deepEqual(ids('formato=carrosseis&plataforma=youtube-shorts'), ids('formato=carrosseis'));
assert.deepEqual(ids('formato=todos&plataforma=instagram-video'), items.map(item => item.id));

console.log('ok - creation format filter: groups formats, scopes platforms and includes planned destinations');
