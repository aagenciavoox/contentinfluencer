import { useId, useState } from 'react';
import { BookMarked, Check, Layers, Link2Off, Loader2, Search } from 'lucide-react';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import type { FolbitExternalLink } from '../../../lib/databaseTypes';
import { getFolbitWorkDetail, searchFolbitCatalog } from '../lib/folbitBridge';
import {
  formatAudioDurationLabel,
  formatFolbitAuthors,
  formatoLeituraLabel,
  mapFolbitEditionToCreateForm,
  mapFolbitWorkOnlyToCreateForm,
  type FolbitCatalogEdition,
  type FolbitCatalogWorkDetail,
  type FolbitCreateFormPatch,
} from '../lib/folbitCatalogMap';

interface FolbitCatalogPickerProps {
  selectedLink: FolbitExternalLink | null;
  selectedTitle?: string;
  existingWorkIds?: ReadonlySet<string>;
  onSelect: (patch: FolbitCreateFormPatch) => void;
  onClearLink: () => void;
}

export function FolbitCatalogPicker({
  selectedLink,
  selectedTitle,
  existingWorkIds,
  onSelect,
  onClearLink,
}: FolbitCatalogPickerProps) {
  const inputId = useId();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<FolbitCatalogEdition[]>([]);
  const [searched, setSearched] = useState(false);
  const [expandedWork, setExpandedWork] = useState<FolbitCatalogWorkDetail | null>(null);
  const [loadingWorkId, setLoadingWorkId] = useState<string | null>(null);

  const handleSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    setExpandedWork(null);
    try {
      const response = await searchFolbitCatalog({ q: trimmed, limit: 10 });
      setResults(response.data ?? []);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível buscar no Folbit.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenEditions = async (workId: string) => {
    setLoadingWorkId(workId);
    setError(null);
    try {
      const work = await getFolbitWorkDetail(workId);
      setExpandedWork(work);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar as edições.');
    } finally {
      setLoadingWorkId(null);
    }
  };

  const handlePickEdition = (edition: FolbitCatalogEdition) => {
    onSelect(mapFolbitEditionToCreateForm(edition));
    setResults([]);
    setExpandedWork(null);
    setSearched(false);
  };

  const handlePickWorkOnly = (work: FolbitCatalogWorkDetail) => {
    onSelect(mapFolbitWorkOnlyToCreateForm(work));
    setResults([]);
    setExpandedWork(null);
    setSearched(false);
  };

  return (
    <Surface variant="info" padding="md" className="stack-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookMarked className="h-4 w-4 text-[var(--brand-accent-strong)]" aria-hidden />
          <Text variant="label" as="span">
            Selecionar do meu Folbit
          </Text>
          <Badge variant="neutral">Opcional</Badge>
        </div>
        {selectedLink ? (
          <AppButton
            variant="ghost"
            size="xs"
            leftIcon={<Link2Off className="h-3.5 w-3.5" />}
            onClick={onClearLink}
          >
            Remover vínculo
          </AppButton>
        ) : null}
      </div>

      {selectedLink ? (
        <Surface variant="outlined" padding="sm" className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 stack-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">
                <Check className="mr-1 inline h-3 w-3" aria-hidden />
                Vinculado ao Folbit
              </Badge>
              <Badge variant="neutral">
                {selectedLink.externalEditionId ? 'Edição vinculada' : 'Somente obra'}
              </Badge>
              {selectedLink.editionFormat ? (
                <Badge variant="neutral">{formatoLeituraLabel(selectedLink.editionFormat)}</Badge>
              ) : null}
            </div>
            {selectedTitle ? (
              <Text variant="secondary" as="p" truncate>
                {selectedTitle} · você pode ajustar os campos abaixo livremente.
              </Text>
            ) : null}
          </div>
        </Surface>
      ) : null}

      <div className="stack-xs">
        <label htmlFor={inputId} className="t-meta text-[var(--text-secondary)]">
          Pesquise por título, autoria ou ISBN no seu acervo conectado, ou preencha manualmente abaixo.
        </label>
        <div className="flex items-center gap-2">
          <input
            id={inputId}
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleSearch();
              }
            }}
            placeholder="Ex.: Duna, Frank Herbert ou 9788576573135"
            className="input flex-1"
          />
          <AppButton
            variant="secondary"
            size="sm"
            onClick={() => void handleSearch()}
            disabled={loading || !query.trim()}
            leftIcon={loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          >
            Buscar
          </AppButton>
        </div>
      </div>

      {error ? (
        <Text variant="meta" as="p" role="alert" className="text-[var(--danger)]">
          {error}
        </Text>
      ) : null}

      {expandedWork ? (
        <Surface variant="outlined" padding="sm" className="stack-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <Text variant="bodyStrong" as="p" truncate>
                {expandedWork.title}
              </Text>
              <Text variant="meta" as="p" truncate>
                Escolha uma edição abaixo ou vincule apenas à obra (sem atribuir exemplar).
              </Text>
            </div>
            <AppButton
              variant="secondary"
              size="xs"
              onClick={() => handlePickWorkOnly(expandedWork)}
            >
              Vincular só a obra
            </AppButton>
          </div>
          <div className="stack-xs">
            {expandedWork.editions.map(ed => {
              const duration = formatAudioDurationLabel(ed.audio_duration_seconds);
              return (
                <div
                  key={ed.edition_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <Text variant="body" as="p" truncate>
                      {ed.publisher || 'Editora não informada'}
                      {ed.publication_year ? ` · ${ed.publication_year}` : ''}
                      {ed.format ? ` · ${formatoLeituraLabel(ed.format)}` : ''}
                    </Text>
                    <Text variant="meta" as="p" truncate>
                      {ed.isbn13 || ed.isbn10 || 'Sem ISBN'}
                      {ed.pages ? ` · ${ed.pages} págs.` : ''}
                      {duration ? ` · ${duration}` : ''}
                    </Text>
                  </div>
                  <AppButton variant="secondary" size="xs" onClick={() => handlePickEdition(ed)}>
                    Selecionar
                  </AppButton>
                </div>
              );
            })}
          </div>
        </Surface>
      ) : null}

      {!expandedWork && results.length > 0 ? (
        <div className="stack-xs max-h-60 overflow-y-auto">
          {results.map(item => {
            const alreadyInLibrary = Boolean(existingWorkIds?.has(item.work_id));
            const duration = formatAudioDurationLabel(item.audio_duration_seconds);
            return (
              <div
                key={`${item.work_id}:${item.edition_id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Text variant="bodyStrong" as="p" truncate>
                      {item.title}
                    </Text>
                    {alreadyInLibrary ? <Badge variant="warning">Já na Biblioteca</Badge> : null}
                    {item.format ? <Badge variant="neutral">{formatoLeituraLabel(item.format)}</Badge> : null}
                  </div>
                  <Text variant="meta" as="p" truncate>
                    {formatFolbitAuthors(item.authors) || 'Autoria não informada'}
                    {item.publisher ? ` · ${item.publisher}` : ''}
                    {item.pages ? ` · ${item.pages} págs.` : ''}
                    {duration ? ` · ${duration}` : ''}
                  </Text>
                </div>
                <div className="flex items-center gap-1.5">
                  <AppButton
                    variant="ghost"
                    size="xs"
                    leftIcon={loadingWorkId === item.work_id
                      ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      : <Layers className="h-3.5 w-3.5" />}
                    onClick={() => void handleOpenEditions(item.work_id)}
                    disabled={loadingWorkId === item.work_id}
                  >
                    Edições
                  </AppButton>
                  <AppButton variant="secondary" size="xs" onClick={() => handlePickEdition(item)}>
                    Usar
                  </AppButton>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {!loading && searched && results.length === 0 && !error ? (
        <Text variant="meta" as="p">
          Nenhuma obra encontrada no Folbit para essa busca. Você pode cadastrar normalmente de forma manual abaixo.
        </Text>
      ) : null}
    </Surface>
  );
}
