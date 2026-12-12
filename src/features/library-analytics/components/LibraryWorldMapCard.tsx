import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Globe2, MapPinOff } from 'lucide-react';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { SegmentTabs } from '../../../components/ui/SegmentTabs';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { BottomSheet } from '../../../components/overlays/BottomSheet';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import { cn } from '../../../lib/utils';
import { formatInfo, type LibraryFormatFilter } from '../lib/libraryPeriodAnalysis';
import type { LibraryCountryEntry, LibraryWorldAnalysis } from '../lib/libraryWorldAndTimeline';
import { WORLD_MAP_PATHS, WORLD_MAP_VIEWBOX } from '../lib/worldMapPaths';
import {
  CARD_CLASS,
  FormatIcon,
  FormatTag,
  IconTile,
  buildLibraryFilterLink,
  formatColorToken,
} from './LibraryAnalysisSections';

function plural(count: number, one: string, many: string) {
  return `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`;
}

type MapPaletteKey = 'todos' | 'livro' | 'manga' | 'quadrinho' | 'filme' | 'serie' | 'anime';

function mapPaletteKey(format: LibraryFormatFilter): MapPaletteKey {
  if (format === 'série') return 'serie';
  return format;
}

/**
 * 4 degraus tonais saturados da mesma cor (definidos em tokens.css para claro e escuro),
 * mantendo destaque nítido mesmo para países com 1 obra e sem lavar o topo da escala.
 */
function toneForStep(step: 0 | 1 | 2 | 3, palette: MapPaletteKey) {
  return `var(--map-${palette}-${step + 1})`;
}

function intensityFill(count: number, maxCount: number, palette: MapPaletteKey) {
  if (count <= 0) return 'var(--surface-subtle)';
  if (maxCount <= 1) return toneForStep(2, palette);
  const ratio = Math.sqrt(count / maxCount);
  if (ratio <= 0.35) return toneForStep(0, palette);
  if (ratio <= 0.6) return toneForStep(1, palette);
  if (ratio <= 0.82) return toneForStep(2, palette);
  return toneForStep(3, palette);
}

const RANKING_LIMIT = 8;

export function LibraryWorldMapCard({
  world,
  format,
  loading,
}: {
  world: LibraryWorldAnalysis;
  format: LibraryFormatFilter;
  loading: boolean;
}) {
  const [scope, setScope] = useState<'acervo' | 'periodo'>('acervo');
  const [selectedCountryKey, setSelectedCountryKey] = useState<string | null>(null);
  const [showAllRanking, setShowAllRanking] = useState(false);
  const [showMissingSheet, setShowMissingSheet] = useState(false);

  const summary = scope === 'acervo' ? world.collection : world.completedInPeriod;
  const accentToken = format !== 'todos' ? formatColorToken(format) : 'var(--brand-accent)';
  const palette = mapPaletteKey(format);

  const byCode = useMemo(() => {
    const map = new Map<string, LibraryCountryEntry>();
    for (const entry of summary.countries) {
      if (entry.code) map.set(entry.code, entry);
    }
    return map;
  }, [summary.countries]);

  const maxCount = useMemo(
    () => Math.max(1, ...summary.countries.map(entry => entry.count)),
    [summary.countries],
  );

  const selectedCountry = useMemo(
    () => (selectedCountryKey ? summary.countries.find(entry => entry.key === selectedCountryKey) ?? null : null),
    [selectedCountryKey, summary.countries],
  );

  const basisText = summary.usesAuthorship && summary.usesOrigin
    ? 'Autoria e origem'
    : summary.usesAuthorship
      ? 'País da autoria'
      : summary.usesOrigin
        ? 'País de origem'
        : undefined;

  const visibleRanking = showAllRanking ? summary.countries : summary.countries.slice(0, RANKING_LIMIT);

  return (
    <Surface variant="outlined" padding="lg" className={CARD_CLASS}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Text variant="sectionTitle">Pelo mundo</Text>
          {basisText ? <Text variant="meta" className="mt-0.5 block">{basisText}</Text> : null}
        </div>
        <SegmentTabs<'acervo' | 'periodo'>
          ariaLabel="Recorte do mapa"
          value={scope}
          onChange={next => {
            setScope(next);
            setSelectedCountryKey(null);
          }}
          options={[
            { id: 'acervo', label: 'No acervo' },
            { id: 'periodo', label: 'No período' },
          ]}
        />
      </div>

      {loading ? (
        <Skeleton className="mt-4 h-64 w-full" />
      ) : summary.totalItems === 0 ? (
        <Text variant="meta" className="mt-4 block">
          {scope === 'periodo'
            ? 'Nenhuma obra concluída neste período.'
            : 'Nenhuma obra neste recorte.'}
        </Text>
      ) : summary.countries.length === 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Globe2 className="h-5 w-5 shrink-0 text-[var(--text-secondary)]" aria-hidden />
            <Text variant="meta">
              {scope === 'periodo' && world.collection.countries.length > 0
                ? 'Nenhuma obra concluída neste período tem país informado.'
                : 'Informe o país da autoria ou de origem na ficha das obras para ver sua distribuição no mapa.'}
            </Text>
          </div>
          {scope === 'periodo' && world.collection.countries.length > 0 ? (
            <AppButton variant="secondary" size="sm" onClick={() => setScope('acervo')}>
              Ver mapa do acervo
            </AppButton>
          ) : (
            <Link
              to={buildLibraryFilterLink({ tipo: format, status: 'todos' })}
              className="inline-flex items-center gap-1.5 t-body-strong text-[var(--brand-accent-text)] hover:opacity-80 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              Abrir obras
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Mapa vetorial local */}
          <div className="lg:col-span-8">
            <div className="overflow-x-auto scrollbar-none rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2 sm:p-3">
              <svg
                viewBox={WORLD_MAP_VIEWBOX}
                role="img"
                aria-label={`Mapa mundial com ${plural(summary.countries.length, 'país', 'países')} representados`}
                className="block h-auto w-full min-w-[520px] select-none sm:min-w-0"
              >
                {WORLD_MAP_PATHS.map(country => {
                  const data = byCode.get(country.code);
                  const isActive = Boolean(data);
                  const isSelected = selectedCountryKey === country.code;
                  const fill = isActive ? intensityFill(data!.count, maxCount, palette) : 'var(--surface-subtle)';
                  if (!isActive) {
                    return (
                      <path
                        key={country.code}
                        d={country.d}
                        fill="var(--bg-elevated)"
                        stroke="var(--border-strong)"
                        strokeWidth={0.85}
                        strokeLinejoin="round"
                      />
                    );
                  }
                  return (
                    <path
                      key={country.code}
                      d={country.d}
                      fill={fill}
                      stroke={isSelected ? 'var(--text-primary)' : 'var(--bg-primary)'}
                      strokeWidth={isSelected ? 1.8 : 1.1}
                      strokeLinejoin="round"
                      role="button"
                      tabIndex={0}
                      aria-label={`${data!.label}: ${plural(data!.count, 'obra', 'obras')}. Abrir detalhes.`}
                      className="cursor-pointer transition-opacity hover:opacity-85 focus-visible:outline-none"
                      onClick={() => setSelectedCountryKey(data!.key)}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedCountryKey(data!.key);
                        }
                      }}
                    >
                      <title>{`${data!.label}: ${plural(data!.count, 'obra', 'obras')}`}</title>
                    </path>
                  );
                })}
              </svg>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 t-meta text-[var(--text-secondary)]">
                <span>Menos</span>
                <span className="flex items-center gap-1" aria-hidden>
                  {([0, 1, 2, 3] as const).map(step => (
                    <span
                      key={step}
                      className="h-2.5 w-5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)]"
                      style={{ backgroundColor: toneForStep(step, palette) }}
                    />
                  ))}
                </span>
                <span>Mais ({maxCount.toLocaleString('pt-BR')})</span>
              </div>
              <Text variant="meta" className="tabular-nums">
                {plural(summary.countries.length, 'país', 'países')} · {summary.withCountry.toLocaleString('pt-BR')} de {plural(summary.totalItems, 'obra', 'obras')} com país
              </Text>
            </div>
          </div>

          {/* Ranking acessível + registros sem país */}
          <div className="flex flex-col justify-between gap-4 lg:col-span-4">
            <div>
              <Text variant="bodyStrong">Países</Text>
              <ul className="mt-2.5 flex flex-col gap-1.5">
                {visibleRanking.map(entry => {
                  const pct = Math.round((entry.count / maxCount) * 100);
                  const isSelected = selectedCountryKey === entry.key;
                  return (
                    <li key={entry.key}>
                      <button
                        type="button"
                        onClick={() => setSelectedCountryKey(entry.key)}
                        className={cn(
                          '-mx-2 min-h-11 w-[calc(100%+1rem)] rounded-[var(--radius-input)] px-2 py-2 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] sm:min-h-0 sm:py-1.5',
                          isSelected && 'bg-[var(--bg-hover)]',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate t-body text-[var(--text-primary)]">{entry.label}</span>
                            {entry.code === null ? <Badge variant="neutral">Fora do mapa</Badge> : null}
                          </span>
                          <span className="shrink-0 t-meta tabular-nums text-[var(--text-secondary)]">
                            {plural(entry.count, 'obra', 'obras')}
                          </span>
                        </div>
                        <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]" aria-hidden>
                          <span
                            className="block h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: accentToken }}
                          />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {summary.countries.length > RANKING_LIMIT ? (
                <button
                  type="button"
                  onClick={() => setShowAllRanking(value => !value)}
                  aria-expanded={showAllRanking}
                  className="mt-2 inline-flex items-center pointer-coarse:min-h-11 t-body-strong text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                >
                  {showAllRanking ? 'Mostrar menos' : `Ver todos (${summary.countries.length})`}
                </button>
              ) : null}
            </div>

            {summary.withoutCountry > 0 ? (
              <div className="border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  onClick={() => setShowMissingSheet(true)}
                  className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-input)] bg-[var(--surface-subtle)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <MapPinOff className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden />
                    <span className="truncate t-meta text-[var(--text-primary)]">
                      {plural(summary.withoutCountry, 'obra sem país', 'obras sem país')}
                    </span>
                  </span>
                  <span className="shrink-0 t-label text-[var(--brand-accent-text)]">Revisar</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Detalhes do país selecionado (distribuição por formato + lista de obras) */}
      <BottomSheet
        open={Boolean(selectedCountry)}
        onClose={() => setSelectedCountryKey(null)}
        ariaLabel={selectedCountry ? `Obras de ${selectedCountry.label}` : 'Detalhes do país'}
      >
        {selectedCountry ? (
          <>
            <OverlayHeader
              title={selectedCountry.label}
              subtitle={`${plural(selectedCountry.count, 'obra', 'obras')} · ${scope === 'acervo' ? 'no acervo' : 'concluídas no período'}`}
              onClose={() => setSelectedCountryKey(null)}
            />
            <OverlayBody className="stack-md py-4">
              {selectedCountry.byFormat.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  {selectedCountry.byFormat.map(row => (
                    <span
                      key={row.tipo}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1 t-meta text-[var(--text-primary)]"
                    >
                      <FormatIcon tipo={row.tipo} className="h-3.5 w-3.5" />
                      <span>{formatInfo(row.tipo).label}:</span>
                      <span className="t-body-strong tabular-nums">{row.count.toLocaleString('pt-BR')}</span>
                    </span>
                  ))}
                </div>
              ) : null}

              <ul className="divide-y divide-[var(--border-subtle)]">
                {selectedCountry.items.map(entry => (
                  <li key={entry.id} className="py-2 first:pt-0 last:pb-0">
                    <Link
                      to={`/biblioteca/${entry.id}`}
                      onClick={() => setSelectedCountryKey(null)}
                      className="-mx-2 flex items-center gap-3 rounded-[var(--radius-input)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                    >
                      <IconTile tipo={entry.tipo}><FormatIcon tipo={entry.tipo} /></IconTile>
                      <div className="min-w-0 flex-1">
                        <Text variant="bodyStrong" as="p" className="truncate">{entry.title}</Text>
                        <Text variant="meta" className="block">
                          {entry.status} · {entry.source === 'autoria' ? 'país da autoria' : 'país de origem'}
                        </Text>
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

      {/* Lista de obras sem país informado */}
      <BottomSheet
        open={showMissingSheet}
        onClose={() => setShowMissingSheet(false)}
        ariaLabel="Obras sem país informado"
      >
        <OverlayHeader
          title="Obras sem país informado"
          subtitle={`${plural(summary.withoutCountry, 'obra', 'obras')} · abra uma obra para completar a ficha`}
          onClose={() => setShowMissingSheet(false)}
        />
        <OverlayBody className="py-4">
          <ul className="divide-y divide-[var(--border-subtle)]">
            {summary.withoutCountryItems.slice(0, 40).map(entry => (
              <li key={entry.id} className="py-2 first:pt-0 last:pb-0">
                <Link
                  to={`/biblioteca/${entry.id}`}
                  onClick={() => setShowMissingSheet(false)}
                  className="-mx-2 flex items-center gap-3 rounded-[var(--radius-input)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                >
                  <IconTile tipo={entry.tipo}><FormatIcon tipo={entry.tipo} /></IconTile>
                  <div className="min-w-0 flex-1">
                    <Text variant="bodyStrong" as="p" className="truncate">{entry.title}</Text>
                    <Text variant="meta" className="block">{entry.status}</Text>
                  </div>
                  <FormatTag tipo={entry.tipo} />
                </Link>
              </li>
            ))}
          </ul>
          {summary.withoutCountryItems.length > 40 ? (
            <Text variant="meta" className="mt-3 block">
              Mostrando as primeiras 40 de {summary.withoutCountryItems.length.toLocaleString('pt-BR')} obras.
            </Text>
          ) : null}
        </OverlayBody>
      </BottomSheet>
    </Surface>
  );
}
