import assert from 'node:assert/strict';
import { loaderForPath, routeLoaders } from './routePrefetch.ts';

assert.equal(loaderForPath('/biblioteca/anotacoes'), routeLoaders.libraryAnnotations);
assert.equal(loaderForPath('/biblioteca/analise'), routeLoaders.libraryAnalysis);
assert.equal(loaderForPath('/biblioteca'), routeLoaders.library);
assert.equal(loaderForPath('/biblioteca/livro-1'), routeLoaders.bookDetail);
assert.equal(loaderForPath('/clubes/abc'), routeLoaders.clube);
assert.equal(loaderForPath('/clubes/abc?aba=pecas'), routeLoaders.clube);
assert.equal(loaderForPath('/editorial?aba=guia-de-marca'), routeLoaders.editorial);
assert.equal(loaderForPath('/configuracoes/guia-de-marca'), routeLoaders.editorial);
assert.equal(loaderForPath('/configuracoes/regras'), routeLoaders.editorial);
assert.equal(loaderForPath('/dashboard'), routeLoaders.creation);
assert.equal(loaderForPath('/menu'), routeLoaders.menuMobile);

console.log('routePrefetch.test.ts: ok');
