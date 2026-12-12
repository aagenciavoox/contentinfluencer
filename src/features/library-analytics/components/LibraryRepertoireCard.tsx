import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Compass, Star } from 'lucide-react';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { BottomSheet } from '../../../components/overlays/BottomSheet';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import type { LibraryRepertoire, RepertoireObservation } from '../lib/libraryContentAndRepertoire';
import { CARD_CLASS, FormatIcon, FormatTag, IconTile } from './LibraryAnalysisSections';

function ObservationTile({
  observation,
  onSelect,
}: {
  observation: RepertoireObservation;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] sm:flex-col sm:items-start sm:justify-start sm:gap-0"
    >
      <div className="min-w-0 flex-1 sm:w-full">
        <Text variant="meta" className="block">{observation.dimensionLabel}</Text>
        <Text variant="bodyStrong" as="p" className="mt-1 line-clamp-1 text-[var(--text-primary)]">
          {observation.value}
        </Text>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="inline-flex items-center gap-1 t-label tabular-nums text-[var(--brand-accent-text)]">
            {observation.kind === 'rating' ? <Star className="h-3.5 w-3.5 fill-current" aria-hidden /> : null}
            {observation.metric}
          </span>
          <Text variant="meta" className="tabular-nums">{observation.basis}</Text>
        </div>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-tertiary)] sm:hidden" aria-hidden />
    </button>
  );
}

export function LibraryRepertoireCard({
  repertoire,
  loading,
}: {
  repertoire: LibraryRepertoire;
  loading: boolean;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const allObservations = useMemo(
    () => [...repertoire.frequencyObservations, ...repertoire.ratingObservations],
    [repertoire.frequencyObservations, repertoire.ratingObservations],
  );

  const selected = useMemo(
    () => (selectedId ? allObservations.find(obs => obs.id === selectedId) ?? null : null),
    [allObservations, selectedId],
  );

  const hasAny = allObservations.length > 0;

  return (
    <Surface variant="outlined" padding="lg" className={CARD_CLASS}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Text variant="sectionTitle">Seu repertório</Text>
      </div>

      {loading ? (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
          {['a', 'b', 'c', 'd'].map(key => <Skeleton key={key} className="h-24 w-full" />)}
        </div>
      ) : !hasAny ? (
        <div className="mt-4 flex items-center gap-2.5">
          <Compass className="h-5 w-5 shrink-0 text-[var(--text-secondary)]" aria-hidden />
          <Text variant="meta">
            Adicione gêneros, autoria/direção, país ou avaliações às obras para revelar padrões do seu repertório.
          </Text>
        </div>
      ) : (
        <div className="mt-4 stack-md">
          {repertoire.frequencyObservations.length > 0 ? (
            <div>
              <Text variant="label" as="h3" className="text-[var(--text-secondary)]">Mais frequentes</Text>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {repertoire.frequencyObservations.map(obs => (
                  <ObservationTile key={obs.id} observation={obs} onSelect={() => setSelectedId(obs.id)} />
                ))}
              </div>
            </div>
          ) : null}

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Text variant="label" as="h3" className="text-[var(--text-secondary)]">Melhores notas</Text>
              <Text variant="meta">2+ avaliadas</Text>
            </div>
            {repertoire.ratingObservations.length > 0 ? (
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {repertoire.ratingObservations.map(obs => (
                  <ObservationTile key={obs.id} observation={obs} onSelect={() => setSelectedId(obs.id)} />
                ))}
              </div>
            ) : (
              <Text variant="meta" className="mt-2 block">
                Avalie pelo menos duas obras de um mesmo gênero, formato, país ou autoria para comparar médias aqui.
              </Text>
            )}
          </div>
        </div>
      )}

      <BottomSheet
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        ariaLabel={selected ? `Obras de ${selected.value}` : 'Obras do repertório'}
      >
        {selected ? (
          <>
            <OverlayHeader
              title={`${selected.dimensionLabel}: ${selected.value}`}
              subtitle={`${selected.metric} · ${selected.basis}`}
              onClose={() => setSelectedId(null)}
            />
            <OverlayBody className="py-4">
              <ul className="divide-y divide-[var(--border-subtle)]">
                {selected.items.map(entry => (
                  <li key={entry.id} className="py-2 first:pt-0 last:pb-0">
                    <Link
                      to={`/biblioteca/${entry.id}`}
                      onClick={() => setSelectedId(null)}
                      className="-mx-2 flex items-center gap-3 rounded-[var(--radius-input)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                    >
                      <IconTile tipo={entry.tipo}><FormatIcon tipo={entry.tipo} /></IconTile>
                      <div className="min-w-0 flex-1">
                        <Text variant="bodyStrong" as="p" className="truncate">{entry.title}</Text>
                        <div className="mt-0.5 flex items-center gap-2 t-meta text-[var(--text-secondary)]">
                          <span>{entry.status}</span>
                          {typeof entry.avaliacao === 'number' && entry.avaliacao > 0 ? (
                            <span className="inline-flex items-center gap-0.5 tabular-nums text-[var(--text-primary)]">
                              <Star className="h-3 w-3 fill-current text-[var(--brand-accent)]" aria-hidden />
                              {entry.avaliacao.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <FormatTag tipo={entry.tipo} />
                    </Link>
                  </li>
                ))}
              </ul>
            </OverlayBody>
          </>
        ) : null}
      </BottomSheet>
    </Surface>
  );
}
