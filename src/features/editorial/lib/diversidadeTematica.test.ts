import assert from 'node:assert/strict';
import {
  analisarConcentracaoTematica,
  avaliarContinuidadeTematica,
  resolverAssuntosDoConteudo,
  type ObraBibliotecaRef,
  type RelacaoTema,
  type TemaNoGrafo,
} from './diversidadeTematica.ts';

const temas: TemaNoGrafo[] = [
  { id: 't-sanderson', nome: 'Brandon Sanderson', categoria: 'autor', sinonimos: ['Branbran'] },
  { id: 't-cosmere', nome: 'Cosmere', categoria: 'universo' },
  { id: 't-mistborn', nome: 'Mistborn', categoria: 'saga' },
  { id: 't-stormlight', nome: 'The Stormlight Archive', categoria: 'saga' },
  { id: 't-imperio', nome: 'O Império Final', categoria: 'livro', bibliotecaItemId: 'livro-imperio' },
  { id: 't-caminho', nome: 'O Caminho dos Reis', categoria: 'livro', bibliotecaItemId: 'livro-caminho' },
  { id: 't-tolkien', nome: 'J.R.R. Tolkien', categoria: 'autor' },
];

const relacoes: RelacaoTema[] = [
  { temaOrigemId: 't-imperio', temaDestinoId: 't-mistborn', tipoRelacao: 'pertence_a' },
  { temaOrigemId: 't-mistborn', temaDestinoId: 't-cosmere', tipoRelacao: 'pertence_a' },
  { temaOrigemId: 't-cosmere', temaDestinoId: 't-sanderson', tipoRelacao: 'criado_por' },
  // Segundo caminho direto até o autor para testar deduplicação!
  { temaOrigemId: 't-imperio', temaDestinoId: 't-sanderson', tipoRelacao: 'criado_por' },
  { temaOrigemId: 't-caminho', temaDestinoId: 't-stormlight', tipoRelacao: 'pertence_a' },
  { temaOrigemId: 't-stormlight', temaDestinoId: 't-cosmere', tipoRelacao: 'pertence_a' },
  // Relação horizontal 'relacionado_a' NÃO deve propagar concentração
  { temaOrigemId: 't-cosmere', temaDestinoId: 't-tolkien', tipoRelacao: 'relacionado_a' },
];

const obras: ObraBibliotecaRef[] = [
  { id: 'livro-imperio', titulo: 'O Império Final', autorDiretor: 'Brandon Sanderson', nomeDaSerie: 'Mistborn' },
  { id: 'livro-caminho', titulo: 'O Caminho dos Reis', autorDiretor: 'Brandon Sanderson', nomeDaSerie: 'The Stormlight Archive' },
];

// 1. Deduplicação: 1 conteúdo com 2 caminhos até Brandon Sanderson aparece uma única vez
const assuntos = resolverAssuntosDoConteudo({
  conteudo: { id: 'c1', data: '2026-12-01', obras: [{ bibliotecaItemId: 'livro-imperio', relevancia: 'principal' }] },
  temas,
  relacoes,
  obras,
});
const sandersonEntries = assuntos.filter(a => a.chave === 'tema:t-sanderson');
assert.equal(sandersonEntries.length, 1, 'autor não pode ser duplicado por múltiplos caminhos');
assert.ok(assuntos.some(a => a.chave === 'tema:t-cosmere'), 'propaga até universo Cosmere');
assert.ok(!assuntos.some(a => a.chave === 'tema:t-tolkien'), 'relacionado_a não propaga concentração');

// 2. Séries diferentes sobre o mesmo autor/universo são detectadas na concentração
const alertas = analisarConcentracaoTematica({
  conteudos: [
    { id: 'c1', titulo: 'Resenha O Império Final', data: '2026-12-01', seriesId: 'ser-resenhas', obras: [{ bibliotecaItemId: 'livro-imperio', relevancia: 'principal' }] },
    { id: 'c2', titulo: 'Por onde começar Stormlight', data: '2026-12-04', seriesId: 'ser-guias', obras: [{ bibliotecaItemId: 'livro-caminho', relevancia: 'principal' }] },
  ],
  temas,
  relacoes,
  obras,
  config: { janelaDias: 7, limitePesoJanela: 2 },
});
const alertaAutor = alertas.find(a => a.chaveAssunto === 'tema:t-sanderson');
const alertaUniverso = alertas.find(a => a.chaveAssunto === 'tema:t-cosmere');
assert.ok(alertaAutor, 'detecta concentração de autor entre séries diferentes');
assert.equal(alertaAutor.seriesDistintas, 2);
assert.equal(alertaAutor.pesoAcumulado, 2);
assert.ok(alertaUniverso, 'detecta concentração de universo Cosmere');

// 3. Menção incidental (peso 0) e secundário (peso 0.5) não possuem o mesmo peso que principal (1)
const alertasMencao = analisarConcentracaoTematica({
  conteudos: [
    { id: 'c1', titulo: 'Resenha O Império Final', data: '2026-12-01', seriesId: 's1', obras: [{ bibliotecaItemId: 'livro-imperio', relevancia: 'principal' }] },
    { id: 'c2', titulo: 'Vídeo citando Sanderson de passagem', data: '2026-12-03', seriesId: 's2', obras: [{ bibliotecaItemId: 'livro-caminho', relevancia: 'mencao' }] },
    { id: 'c3', titulo: 'Comparativo secundário', data: '2026-12-05', seriesId: 's3', obras: [{ bibliotecaItemId: 'livro-caminho', relevancia: 'secundario' }] },
  ],
  temas,
  relacoes,
  obras,
  config: { janelaDias: 7, limitePesoJanela: 2 },
});
assert.equal(alertasMencao.find(a => a.chaveAssunto === 'tema:t-sanderson'), undefined, 'peso 1 + 0 + 0.5 = 1.5 < 2');

// 4. Continuidade temática opcional: prioridade ao passar desejado, oportunidade ao passar máximo
const cont = avaliarContinuidadeTematica({
  regras: [
    { id: 'r1', escopoTipo: 'tema', alvoId: 't-cosmere', alvoNome: 'Cosmere', intervaloMinDias: 7, intervaloDesejadoDias: 14, intervaloMaxDias: 30 },
    { id: 'r2', escopoTipo: 'tema', alvoId: 't-tolkien', alvoNome: 'Tolkien', intervaloMinDias: 7, intervaloDesejadoDias: 14, intervaloMaxDias: 30 },
  ],
  ultimaAparicaoPorAlvo: new Map([
    ['tema:t-cosmere', '2026-11-15'], // 20 dias -> priorizar
    ['tema:t-tolkien', '2026-10-20'], // 46 dias -> oportunidade-retomada
  ]),
  hoje: '2026-12-05',
});
assert.equal(cont.find(c => c.alvoId === 't-cosmere')?.situacao, 'priorizar');
assert.equal(cont.find(c => c.alvoId === 't-tolkien')?.situacao, 'oportunidade-retomada');

console.log('diversidadeTematica tests passed');
