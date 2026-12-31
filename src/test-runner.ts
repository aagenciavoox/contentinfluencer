import { readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Testes que rodam na segunda etapa do `npm test` (`node --import tsx --test`, porque
 * usam JSX ou imports sem extensão). Ficam fora desta lista para não executarem duas vezes.
 */
const TSX_TESTS = new Set([
  'src/components/ui/textPresentation.test.tsx',
  'src/context/planningConversion.test.ts',
  'src/features/library/lib/annotationDraft.test.ts',
  'src/features/dashboard/components/TodayHome.test.tsx',
  'src/features/planejamento/components/saudeFlows.test.tsx',
  'src/app/router/routePrefetch.test.ts',
  'src/components/editors/repairLineBreaks.test.ts',
  'src/features/contents/lib/writingDraftLayout.test.ts',
]);

const srcDir = dirname(fileURLToPath(import.meta.url));
const rootDir = dirname(srcDir);

function collectTests(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectTests(full, out);
    else if (entry.name.endsWith('.test.ts')) out.push(full);
  }
  return out;
}

const discovered = [
  ...collectTests(srcDir),
  join(rootDir, 'supabase', 'functions', 'transcrever', 'handler.test.ts'),
  join(rootDir, 'supabase', 'functions', 'folbit-integration', 'handler.test.ts'),
]
  .map(abs => ({ abs, rel: relative(rootDir, abs).replace(/\\/g, '/') }))
  .filter(({ rel }) => !TSX_TESTS.has(rel))
  .sort((a, b) => a.rel.localeCompare(b.rel));

for (const { abs } of discovered) {
  await import(pathToFileURL(abs).href);
}
