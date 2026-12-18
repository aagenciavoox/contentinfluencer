import {mkdirSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptsDir, '..', '..');
const mcpSrc = resolve(scriptsDir, '..', 'src');
const edgeSupabase = resolve(mcpSrc, 'edge', 'supabase.ts');
const nodeSupabase = resolve(mcpSrc, 'supabase.ts');
const outDir = resolve(repoRoot, 'supabase', 'functions', 'criaki-mcp');
const outFile = resolve(outDir, 'index.ts');

const requireFromRoot = createRequire(resolve(repoRoot, 'package.json'));
const esbuild = requireFromRoot('esbuild') as typeof import('esbuild');

mkdirSync(outDir, {recursive: true});

const swapSupabaseForEdge = {
  name: 'swap-supabase-for-edge',
  setup(build: {
    onResolve: (
      opts: {filter: RegExp},
      cb: (args: {path: string; resolveDir: string}) => {path: string} | undefined,
    ) => void;
  }) {
    build.onResolve({filter: /supabase\.ts$/}, args => {
      const target = resolve(args.resolveDir, args.path);
      if (target === nodeSupabase) return {path: edgeSupabase};
      return undefined;
    });
  },
};

await esbuild.build({
  entryPoints: [resolve(mcpSrc, 'edge', 'entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  outfile: outFile,
  banner: {
    js: [
      '// Gerado automaticamente por `npm --prefix mcp run edge:build`.',
      '// Edite os arquivos em mcp/src/ e rode o build antes do deploy.',
      'import "jsr:@supabase/functions-js/edge-runtime.d.ts";',
    ].join('\n'),
  },
  external: [
    'jsr:*',
    'node:*',
    '@modelcontextprotocol/sdk/*',
    '@supabase/supabase-js',
    'zod',
  ],
  plugins: [swapSupabaseForEdge],
});

console.log(`Bundle gerado em ${outFile}`);
