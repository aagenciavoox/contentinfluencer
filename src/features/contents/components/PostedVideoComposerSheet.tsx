import { Text } from '../../../components/ui/Text';
import {useMemo, useState} from 'react';
import {format} from 'date-fns';
import {ptBR} from 'date-fns/locale';
import {Send, X} from 'lucide-react';
import {AppButton} from '../../../components/ui/AppButton';
import {SelectField} from '../../../components/ui/SelectField';
import type {Content, Platform, PublicationKind, Serie} from '../../../lib/databaseTypes';
import {MarkPostedSheet} from './MarkPostedSheet';
import {cn} from '../../../lib/utils';
import {generateUUID} from '../../../utils/uuid';
import {getPlatformColor} from '../lib/platformColor';
import {PostingTimeSuggestions} from '../../settings/components/PostingTimeSuggestions';
import type {PostingTimesSettings} from '../../settings/lib/postingTimes';
import {CONTENT_STATUS} from '../lib/contentPipeline';
import {createContentDraft} from '../lib/createContentDraft';
import {contaDaRef, contasAtivas, iconeDaConta, rotuloConta, rotuloDaRef} from '../../contas/lib/contas';
import {PlatformIcon} from '../../../components/ui/PlatformIcon';

export interface PostedPlatformEntry {
  platformId: string;
  publicationKind: PublicationKind;
}

interface PostedVideoComposerSheetProps {
  /** yyyy-MM-dd — pré-preenche a data quando o usuário clica em um dia da grade */
  initialDate?: string;
  /** Quando informado, abre em modo edição */
  initialContent?: Content | null;
  platforms: Platform[];
  series?: Array<Pick<Serie, 'id' | 'funcaoPadrao'>>;
  postingTimes: PostingTimesSettings;
  onSave: (content: Content, options?: {keepOpen?: boolean}) => void | Promise<void>;
  onClose: () => void;
}

function postedInstant(date: string | null | undefined, time: string | null | undefined): string {
  const day = (date ?? '').slice(0, 10);
  const clock = time && /^\d{2}:\d{2}/.test(time) ? time.slice(0, 5) : '12:00';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return new Date().toISOString();
  return new Date(day + 'T' + clock + ':00').toISOString();
}

function resolvePlatformId(platformRef: string, platforms: Platform[]): string {
  return contaDaRef(platformRef, platforms)?.id ?? platformRef;
}

function platformLabel(platformId: string, platforms: Platform[]): string {
  return rotuloDaRef(platformId, platforms);
}

function normalizeDateInput(value: string | null | undefined): string {
  if (!value) return format(new Date(), 'yyyy-MM-dd');
  return value.slice(0, 10);
}

function normalizeTimeInput(value: string | null | undefined): string {
  if (!value) return '';
  return value.slice(0, 5);
}

function buildInitialPlatformEntries(content: Content | null | undefined, platforms: Platform[]): PostedPlatformEntry[] {
  if (!content?.plataformas.length) return [];
  return content.plataformas.map(plataforma => ({
    platformId: resolvePlatformId(plataforma.platformId, platforms),
    publicationKind: plataforma.publicationKind === 'repost' ? 'repost' : 'post',
  }));
}

export function buildPostedVideoContent(params: {
  title: string;
  date: string;
  time: string | null;
  caption: string;
  platformEntries: PostedPlatformEntry[];
  existingContent?: Content | null;
  notes?: string;
}): Content {
  const contentId = params.existingContent?.id ?? generateUUID();
  const now = new Date().toISOString();

  const plataformas = params.platformEntries.map(entry => {
    const existing = params.existingContent?.plataformas.find(
      plataforma => plataforma.platformId === entry.platformId,
    );

    return {
      id: existing?.id ?? generateUUID(),
      contentId,
      platformId: entry.platformId,
      legenda: params.caption.trim(),
      hashtags: existing?.hashtags ?? '',
      publishDate: params.date,
      publishTime: params.time || null,
      publishDateEnabled: true,
      publicationKind: entry.publicationKind,
      status: existing?.status ?? 'prevista',
      realizadaManualEm: existing?.realizadaManualEm ?? null,
      realizadaApiEm: existing?.realizadaApiEm ?? null,
      postCodigo: existing?.postCodigo ?? null,
      postUrl: existing?.postUrl ?? null,
      legendaPropria: existing?.legendaPropria ?? false,
      contaNaGrade: existing?.contaNaGrade ?? true,
    };
  });

  return createContentDraft({
    ...(params.existingContent ?? {}),
    id: contentId,
    title: params.title.trim(),
    status: CONTENT_STATUS.POSTADO,
    formatoVisual: params.existingContent?.formatoVisual ?? 'Video',
    publishDate: params.date,
    publishTime: params.time || null,
    publishDateEnabled: true,
    notes: params.notes ?? params.existingContent?.notes ?? 'Registrado como vídeo já postado.',
    createdAt: params.existingContent?.createdAt ?? now,
    updatedAt: now,
    plataformas,
  });
}

export function PostedVideoComposerSheet({
  initialDate,
  initialContent,
  platforms,
  series,
  postingTimes,
  onSave,
  onClose,
}: PostedVideoComposerSheetProps) {
  const activePlatforms = contasAtivas(platforms);
  const isEditing = Boolean(initialContent);

  const [title, setTitle] = useState(initialContent?.title ?? '');
  const [date, setDate] = useState(
    normalizeDateInput(initialContent?.publishDate ?? initialDate ?? format(new Date(), 'yyyy-MM-dd')),
  );
  const [time, setTime] = useState(normalizeTimeInput(initialContent?.publishTime));
  const [caption, setCaption] = useState(initialContent?.plataformas[0]?.legenda ?? '');
  const [platformEntries, setPlatformEntries] = useState<PostedPlatformEntry[]>(() => {
    const fromContent = buildInitialPlatformEntries(initialContent, activePlatforms);
    if (fromContent.length > 0) return fromContent;
    const first = activePlatforms[0];
    return first ? [{platformId: first.id, publicationKind: 'post'}] : [];
  });
  const [markIntent, setMarkIntent] = useState<{content: Content; keepOpen: boolean} | null>(null);

  const selectedIds = useMemo(() => new Set(platformEntries.map(entry => entry.platformId)), [platformEntries]);
  const canSave = Boolean(title.trim() && date && platformEntries.length > 0);

  const togglePlatform = (platformId: string) => {
    setPlatformEntries(current => {
      if (current.some(entry => entry.platformId === platformId)) {
        return current.filter(entry => entry.platformId !== platformId);
      }
      return [...current, {platformId, publicationKind: 'post'}];
    });
  };

  const setPublicationKind = (platformId: string, publicationKind: PublicationKind) => {
    setPlatformEntries(current =>
      current.map(entry => (entry.platformId === platformId ? {...entry, publicationKind} : entry)),
    );
  };

  const resetForAnother = () => {
    setTitle('');
    setCaption('');
    setTime('');
    const first = activePlatforms[0];
    setPlatformEntries(first ? [{platformId: first.id, publicationKind: 'post'}] : []);
  };

  const handleSave = (keepOpen: boolean) => {
    if (!canSave) return;
    setMarkIntent({
      content: buildPostedVideoContent({
        title,
        date,
        time: time || null,
        caption,
        platformEntries,
        existingContent: initialContent,
      }),
      keepOpen,
    });
  };

  if (markIntent) {
    const serie = series?.find(item => item.id === markIntent.content.seriesId) ?? null;
    return (
      <MarkPostedSheet
        embedded
        open
        content={markIntent.content}
        serie={serie}
        platformName={platformId => platformLabel(platformId, activePlatforms)}
        initialRealizadaEm={postedInstant(markIntent.content.publishDate, markIntent.content.publishTime)}
        onClose={() => setMarkIntent(null)}
        onConfirm={marked => {
          const keepOpen = !isEditing && markIntent.keepOpen;
          if (keepOpen) {
            resetForAnother();
            setMarkIntent(null);
          }
          void Promise.resolve(onSave(
            {
              ...markIntent.content,
              ...marked.content,
              plataformas: marked.publicacoes,
            },
            {keepOpen},
          )).catch(() => {
            // O aviso de sucesso ou erro aparece sem segurar o formulário.
          });
        }}
      />
    );
  }

  return (
    <div className="stack-lg p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Text variant="itemTitle" as="p" className="text-[var(--text-secondary)]">
            {isEditing ? 'Editar publicação' : 'Vídeo já publicado'}
          </Text>
          {initialDate && !isEditing ? (
            <Text variant="bodyStrong" as="p" className="mt-1 capitalize text-[var(--text-primary)]">
              {format(new Date(`${initialDate}T12:00:00`), "EEEE, d 'de' MMMM", {locale: ptBR})}
            </Text>
          ) : (
            <Text variant="bodyStrong" as="p" className="mt-1 text-[var(--text-primary)]">
              {isEditing ? initialContent?.title : 'Registro de publicação'}
            </Text>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          aria-label="Fechar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <Text variant="secondary" as="p" className="text-[var(--text-tertiary)]">
        Registre em uma ou mais redes e marque se foi publicação original ou repost.
      </Text>

      <div>
        <label className="t-label text-[var(--text-secondary)]">Título do vídeo</label>
        <input
          autoFocus
          type="text"
          value={title}
          onChange={event => setTitle(event.target.value)}
          placeholder="Ex.: 3 sinais de que…"
          className="mt-2 min-h-11 w-full rounded-[var(--radius-input)] border border-[var(--border-input)] bg-[var(--bg-elevated)] px-3 py-2 t-body-strong text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-blue)]"
          onKeyDown={event => {
            if (event.key === 'Enter' && canSave) void handleSave(false);
          }}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="t-label text-[var(--text-secondary)]">Data da publicação</label>
          <input
            type="date"
            value={date}
            onChange={event => setDate(event.target.value)}
            className="mt-2 min-h-11 w-full rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 t-body-strong text-[var(--text-primary)] outline-none focus:border-[var(--accent-blue)]"
          />
        </div>

        <div>
          <label className="t-label text-[var(--text-secondary)]">Hora</label>
          <input
            type="time"
            value={time}
            onChange={event => setTime(event.target.value)}
            className="mt-2 min-h-11 w-full rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 t-body-strong text-[var(--text-primary)] outline-none focus:border-[var(--accent-blue)]"
          />
          <PostingTimeSuggestions
            date={date}
            selectedTime={time}
            postingTimes={postingTimes}
            onSelect={setTime}
            className="mt-2"
          />
        </div>
      </div>

      <div>
        <label className="t-label text-[var(--text-secondary)]">Contas em que foi publicado</label>
        {activePlatforms.length === 0 ? (
          <Text variant="secondary" as="p" className="mt-2 text-[var(--text-tertiary)]">Cadastre uma conta em Contas e horários.</Text>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {activePlatforms.map(platform => {
              const selected = selectedIds.has(platform.id);
              const color = getPlatformColor(iconeDaConta(platform));
              return (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => togglePlatform(platform.id)}
                  className={cn(
                    'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 t-label transition-colors',
                    selected ? color.chip : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--text-primary)]',
                  )}
                >
                  <PlatformIcon platform={iconeDaConta(platform)} className="h-3.5 w-3.5 shrink-0" />
                  {rotuloConta(platform)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {platformEntries.length > 0 ? (
        <div className="stack-sm">
          <Text variant="secondary" as="p" className="text-[var(--text-secondary)]">Tipo por rede</Text>
          {platformEntries.map(entry => (
            <div
              key={entry.platformId}
              className="flex items-center justify-between gap-3 rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2"
            >
              <Text variant="itemTitle" as="span" className="text-[var(--text-primary)]">
                {platformLabel(entry.platformId, activePlatforms)}
              </Text>
              <SelectField
                ariaLabel={`Tipo da publicação em ${platformLabel(entry.platformId, activePlatforms)}`}
                value={entry.publicationKind}
                onChange={value => setPublicationKind(entry.platformId, value as PublicationKind)}
                options={[
                  {value: 'post', label: 'Original'},
                  {value: 'repost', label: 'Repost'},
                ]}
              />
            </div>
          ))}
        </div>
      ) : null}

      <div>
        <label className="t-label text-[var(--text-secondary)]">Legenda publicada (opcional)</label>
        <textarea
          value={caption}
          onChange={event => setCaption(event.target.value)}
          rows={4}
          placeholder="Cole aqui a legenda que foi publicada…"
          className="mt-2 w-full resize-none rounded-[var(--radius-input)] border border-[var(--border-input)] bg-[var(--bg-elevated)] px-3 py-2 t-body leading-relaxed text-[var(--text-primary)] outline-none placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-blue)]"
        />
      </div>

      <div className={cn('grid gap-2', isEditing ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2')}>
        <AppButton
          variant="primary"
          fullWidth
          disabled={!canSave}
          leftIcon={<Send className="h-4 w-4" />}
          onClick={() => void handleSave(false)}
        >
          {isEditing ? 'Salvar alterações' : 'Registrar publicação'}
        </AppButton>
        {!isEditing ? (
          <AppButton
            variant="secondary"
            fullWidth
            disabled={!canSave}
            leftIcon={<Send className="h-4 w-4" />}
            onClick={() => void handleSave(true)}
          >
            Registrar e adicionar outro
          </AppButton>
        ) : null}
      </div>
    </div>
  );
}
