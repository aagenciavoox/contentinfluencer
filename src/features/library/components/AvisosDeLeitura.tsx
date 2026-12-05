import { AppButton } from '../../../components/ui/AppButton';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { diaNumerico } from '../../../lib/dates';
import type { MetaDeLeitura } from '../lib/metasLeitura';

function paginas(valor: number) {
  return `${valor} ${valor === 1 ? 'página' : 'páginas'}`;
}

export function AvisosDeLeitura({ metas, onAbrirLivro, acao }: {
  metas: readonly MetaDeLeitura[];
  onAbrirLivro?: (livroId: string) => void;
  acao?: { rotulo: string; onClick: () => void };
}) {
  if (metas.length === 0) return null;
  return (
    <Surface variant="info" padding="md" className="stack-sm">
      <Text variant="sectionTitle" as="h2">{onAbrirLivro ? 'Leituras de hoje' : 'Meta de leitura'}</Text>
      <ul className="divide-y divide-[var(--border-subtle)]" aria-live="polite">
        {metas.map(meta => {
          let mensagem = `Faltam ${paginas(meta.faltamHoje)} hoje de uma meta de ${meta.metaHoje}.`;
          if (meta.encerrada) mensagem = `Período encerrado com ${paginas(meta.faltamNoPeriodo)} pendentes.`;
          else if (meta.faltamNoPeriodo === 0) mensagem = 'Meta do período concluída.';
          else if (meta.faltamHoje === 0) mensagem = 'Meta de hoje alcançada.';
          return (
            <li key={meta.eventoId} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1 stack-xs">
                {onAbrirLivro && <Text variant="itemTitle" as="p">{meta.titulo}</Text>}
                <Text variant="body" as="p">{mensagem}</Text>
                {!meta.encerrada && meta.faltamNoPeriodo > 0 && (
                  <Text variant="meta" as="p">{paginas(meta.faltamNoPeriodo)} até {diaNumerico(meta.fim)}</Text>
                )}
              </div>
              {onAbrirLivro ? (
                <AppButton variant="secondary" size="sm" aria-label={`Abrir ${meta.titulo}`} onClick={() => onAbrirLivro(meta.livroId)}>
                  Abrir livro
                </AppButton>
              ) : acao ? (
                <AppButton variant="secondary" size="sm" onClick={acao.onClick}>{acao.rotulo}</AppButton>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Surface>
  );
}
