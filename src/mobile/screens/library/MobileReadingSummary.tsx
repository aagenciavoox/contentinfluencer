import type { BibliotecaItem } from '../../../lib/databaseTypes';
import { unidadeProgressoDoItem } from '../../../lib/databaseTypes';
import { formatarProgressoUnidade } from '../../../features/library/lib/libraryStatus';
import { normalizarProgressoLivro } from '../../../features/library/lib/readingGoal';
import { Text } from '../../../components/ui/Text';
import { MobileReadingProgress } from './MobileReadingProgress';

export function MobileReadingSummary({ livro, onOpen }: { livro: BibliotecaItem; onOpen: () => void }) {
  const progresso = normalizarProgressoLivro(livro);
  const unidade = unidadeProgressoDoItem(livro);
  const rotulo = progresso.modo === 'percentual'
    ? progresso.percentual + '% lido'
    : progresso.total || livro.paginasLidas != null
      ? formatarProgressoUnidade(progresso.atual, progresso.total, unidade)
        + (progresso.percentual != null && unidade !== 'percentual' ? ' · ' + progresso.percentual + '%' : '')
      : livro.status;
  return (
    <>
      <Text variant="meta" as="p" className="tabular-nums">{rotulo}</Text>
      {progresso.percentual !== null && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]" aria-hidden>
          <div className="h-full rounded-full bg-[var(--brand-accent)]" style={{ width: progresso.percentual + '%' }} />
        </div>
      )}
      {livro.tipo === 'livro' ? (
        <MobileReadingProgress livro={livro} />
      ) : (
        <button type="button" onClick={onOpen} className="inline-flex min-h-11 items-center t-label text-[var(--brand-accent-text)]">
          Atualizar progresso ›
        </button>
      )}
    </>
  );
}
