import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Lightbulb, NotebookPen } from 'lucide-react';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { cn } from '../../../lib/utils';
import type { ContentMaterialCandidate, LibraryContentMaterial } from '../lib/libraryContentAndRepertoire';
import { CARD_CLASS, FormatIcon, FormatTag, IconTile } from './LibraryAnalysisSections';

const INITIAL_LIMIT = 4;

export function LibraryContentMaterialCard({
  material,
  loading,
  onTransformIdea,
}: {
  material: LibraryContentMaterial;
  loading: boolean;
  onTransformIdea: (candidate: ContentMaterialCandidate) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [submittedIds, setSubmittedIds] = useState<Record<string, boolean>>({});

  const visible = expanded ? material.candidates.slice(0, 10) : material.candidates.slice(0, INITIAL_LIMIT);

  const handleTransform = (candidate: ContentMaterialCandidate) => {
    if (!candidate.annotation || candidate.annotation.destilada || submittedIds[candidate.id]) return;
    setSubmittedIds(prev => ({ ...prev, [candidate.id]: true }));
    onTransformIdea(candidate);
  };

  return (
    <Surface variant="outlined" padding="lg" className={cn(CARD_CLASS, 'flex flex-col')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Text variant="sectionTitle">Para criar</Text>
        <Link
          to="/biblioteca/anotacoes"
          className="inline-flex items-center gap-1.5 t-body-strong text-[var(--brand-accent-text)] hover:opacity-80 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        >
          Buscar anotações
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      {/* Contadores de material e transformação */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-[var(--radius-input)] bg-[var(--surface-subtle)] px-2.5 py-2 sm:px-3 sm:py-2.5">
          {loading ? (
            <Skeleton className="h-6 w-10" />
          ) : (
            <Text variant="sectionTitle" as="p" className="leading-tight tabular-nums">
              {material.pendingIdeaNotes.toLocaleString('pt-BR')}
            </Text>
          )}
          <Text variant="meta" className="mt-0.5 block">Pendentes</Text>
        </div>
        <div className="rounded-[var(--radius-input)] bg-[var(--surface-subtle)] px-2.5 py-2 sm:px-3 sm:py-2.5">
          {loading ? (
            <Skeleton className="h-6 w-10" />
          ) : (
            <Text variant="sectionTitle" as="p" className="leading-tight tabular-nums">
              {material.transformedIdeaNotes.toLocaleString('pt-BR')}
            </Text>
          )}
          <Text variant="meta" className="mt-0.5 block">Viraram ideia</Text>
        </div>
        <div className="rounded-[var(--radius-input)] bg-[var(--surface-subtle)] px-2.5 py-2 sm:px-3 sm:py-2.5">
          {loading ? (
            <Skeleton className="h-6 w-10" />
          ) : (
            <Text variant="sectionTitle" as="p" className="leading-tight tabular-nums">
              {material.highPotentialItems.toLocaleString('pt-BR')}
            </Text>
          )}
          <Text variant="meta" className="mt-0.5 block">Com potencial</Text>
        </div>
      </div>

      <div className="mt-4 flex-1 border-t border-[var(--border-subtle)] pt-4">
        {loading ? (
          <div className="stack-md" aria-busy="true">
            {['a', 'b', 'c'].map(key => <Skeleton key={key} className="h-14 w-full" />)}
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-start gap-2">
            <Text variant="meta">
              {material.transformedIdeaNotes > 0
                ? 'Todo o material marcado com potencial já foi transformado em ideia.'
                : 'Marque anotações com potencial de conteúdo ou o nível de potencial na obra para puxar pautas daqui.'}
            </Text>
            <Link
              to="/biblioteca/anotacoes"
              className="inline-flex items-center gap-1.5 t-body-strong text-[var(--brand-accent-text)] hover:opacity-80 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <NotebookPen className="h-4 w-4" aria-hidden />
              Revisar anotações
            </Link>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-[var(--border-subtle)]">
              {visible.map(candidate => {
                const isDone = Boolean(candidate.annotation?.destilada) || Boolean(submittedIds[candidate.id]);
                return (
                  <li key={candidate.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-3">
                      <IconTile tipo={candidate.itemTipo}>
                        <FormatIcon tipo={candidate.itemTipo} />
                      </IconTile>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            to={`/biblioteca/${candidate.itemId}`}
                            className="min-w-0 flex-1 truncate t-body-strong text-[var(--text-primary)] hover:underline focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                          >
                            {candidate.itemTitle}
                          </Link>
                          <span className="hidden shrink-0 sm:inline-flex"><FormatTag tipo={candidate.itemTipo} /></span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex sm:hidden"><FormatTag tipo={candidate.itemTipo} /></span>
                          <Badge variant="neutral">{candidate.reason}</Badge>
                        </div>

                        {candidate.annotation ? (
                          <Text variant="meta" as="p" className="mt-1.5 line-clamp-2 text-[var(--text-primary)]">
                            “{candidate.annotation.texto}”
                          </Text>
                        ) : null}

                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          {candidate.annotation ? (
                            isDone ? (
                              <span className="inline-flex items-center gap-1 t-label text-[var(--success)]">
                                <Check className="h-3.5 w-3.5" aria-hidden />
                                Virou ideia
                              </span>
                            ) : (
                              <AppButton
                                variant="secondary"
                                size="sm"
                                leftIcon={<Lightbulb className="h-3.5 w-3.5" />}
                                onClick={() => handleTransform(candidate)}
                              >
                                Transformar em ideia
                              </AppButton>
                            )
                          ) : null}
                          <Link
                            to={`/biblioteca/${candidate.itemId}`}
                            className="t-label text-[var(--brand-accent-text)] hover:underline focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                          >
                            {candidate.notesCountOnItem > 0 ? 'Revisar notas' : 'Abrir obra'}
                          </Link>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            {material.candidates.length > INITIAL_LIMIT ? (
              <button
                type="button"
                onClick={() => setExpanded(value => !value)}
                aria-expanded={expanded}
                className="mt-3 inline-flex items-center pointer-coarse:min-h-11 t-body-strong text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              >
                {expanded ? 'Mostrar menos' : `Ver mais sugestões (${Math.min(10, material.candidates.length)})`}
              </button>
            ) : null}
          </>
        )}
      </div>
    </Surface>
  );
}
