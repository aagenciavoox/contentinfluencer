import { useMemo, useState } from 'react';
import { CheckCircle2, Lock, RotateCcw } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
import { SelectField } from '../../../../components/ui/SelectField';
import { Text } from '../../../../components/ui/Text';
import type { Content } from '../../../../lib/databaseTypes';
import { FORMATOS_VISUAIS_PADRAO } from '../../../editorial/lib/formatosVisuais';
import { estaProntoParaPublicar, formatoDispensaGravacao } from '../../../editorial/lib/estoque';
import { CONTENT_STATUS, normalizeContentStatus } from '../../lib/contentPipeline';

export type OrigemVisualBadge = 'congelado' | 'herdado' | 'manual' | null;

export function resolverOrigemPilarBadge(
  draft: Pick<Content, 'seriesId' | 'pilarId' | 'pilarOrigem' | 'classificacaoCongeladaEm'>,
  pilarEfetivoId: string | null,
): OrigemVisualBadge {
  if (draft.classificacaoCongeladaEm) return 'congelado';
  if (!draft.seriesId) {
    return draft.pilarId ? 'manual' : null;
  }
  if (draft.pilarOrigem === 'escolhida' || draft.pilarOrigem === 'nenhuma') return 'manual';
  if (draft.pilarOrigem === 'herdada' || (!draft.pilarId && pilarEfetivoId)) return 'herdado';
  if (draft.pilarId) return 'manual';
  return null;
}

export function resolverOrigemFuncaoBadge(
  draft: Pick<Content, 'seriesId' | 'funcao' | 'funcaoOrigem' | 'classificacaoCongeladaEm'>,
  funcaoEfetiva: string | null,
): OrigemVisualBadge {
  if (draft.classificacaoCongeladaEm) return 'congelado';
  if (!draft.seriesId) {
    return draft.funcao ? 'manual' : null;
  }
  if (draft.funcaoOrigem === 'escolhida' || draft.funcaoOrigem === 'nenhuma') return 'manual';
  if (draft.funcaoOrigem === 'herdada' || (!draft.funcao && funcaoEfetiva)) return 'herdado';
  if (draft.funcao) return 'manual';
  return null;
}

export function HerancaOrigemBadge({
  origem,
  canRestore,
  onRestore,
}: {
  origem: OrigemVisualBadge;
  canRestore: boolean;
  onRestore?: () => void;
}) {
  if (!origem) return null;

  const badgeProps =
    origem === 'congelado'
      ? { variant: 'neutral' as const, label: 'Congelado', icon: <Lock className="h-3 w-3" aria-hidden /> }
      : origem === 'herdado'
        ? { variant: 'tag' as const, label: 'Herdado', icon: null }
        : { variant: 'warning' as const, label: 'Manual', icon: null };

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge variant={badgeProps.variant} className="gap-1">
        {badgeProps.icon}
        {badgeProps.label}
      </Badge>
      {origem === 'manual' && canRestore && onRestore ? (
        <button
          type="button"
          onClick={onRestore}
          className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-0.5 t-meta text-[var(--brand-accent-text)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        >
          <RotateCcw className="h-3 w-3" aria-hidden />
          Restaurar padrão
        </button>
      ) : null}
    </span>
  );
}

const CUSTOM_OPTION_VALUE = '__personalizado__';

export function FormatoVisualField({
  id = 'formato-visual-field',
  value,
  extraOptions = [],
  disabled = false,
  onChange,
  compact = false,
}: {
  id?: string;
  value: string | null | undefined;
  extraOptions?: readonly string[];
  disabled?: boolean;
  onChange: (value: string | null) => void;
  compact?: boolean;
}) {
  const [customMode, setCustomMode] = useState(false);
  const [customInput, setCustomInput] = useState('');

  const opcoes = useMemo(() => {
    const set = new Set<string>([...FORMATOS_VISUAIS_PADRAO]);
    for (const item of extraOptions) {
      if (item?.trim()) set.add(item.trim());
    }
    if (value?.trim()) set.add(value.trim());
    return Array.from(set);
  }, [extraOptions, value]);

  const selectOptions = useMemo(
    () => [
      { value: '', label: 'Sem formato visual' },
      ...opcoes.map(item => ({ value: item, label: item })),
      { value: CUSTOM_OPTION_VALUE, label: '+ Personalizado…' },
    ],
    [opcoes],
  );

  const aplicarPersonalizado = () => {
    const limpo = customInput.trim();
    if (limpo) {
      onChange(limpo);
    }
    setCustomInput('');
    setCustomMode(false);
  };

  return (
    <div className="stack-xs">
      {!compact ? (
        <div className="flex flex-col gap-0.5">
          <label htmlFor={id} className="t-secondary text-[var(--text-secondary)]">
            Formato visual (apresentação)
          </label>
          <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
            Como é apresentado/filmado. Distinto do formato de publicação por plataforma.
          </Text>
        </div>
      ) : null}

      {customMode ? (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="text"
            value={customInput}
            onChange={event => setCustomInput(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                aplicarPersonalizado();
              } else if (event.key === 'Escape') {
                setCustomMode(false);
                setCustomInput('');
              }
            }}
            placeholder="Ex.: Mesa redonda, Tutorial de tela…"
            className="input flex-1"
            disabled={disabled}
            autoFocus
          />
          <AppButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setCustomMode(false);
              setCustomInput('');
            }}
          >
            Cancelar
          </AppButton>
          <AppButton
            type="button"
            variant="primary"
            size="sm"
            disabled={!customInput.trim()}
            onClick={aplicarPersonalizado}
          >
            Salvar
          </AppButton>
        </div>
      ) : (
        <SelectField
          id={id}
          block
          ariaLabel="Formato visual de apresentação"
          disabled={disabled}
          value={value?.trim() || ''}
          onChange={next => {
            if (next === CUSTOM_OPTION_VALUE) {
              setCustomMode(true);
              return;
            }
            onChange(next || null);
          }}
          options={selectOptions}
        />
      )}
    </div>
  );
}

export function ProntoParaPublicarToggle({
  draft,
  disabled = false,
  onChange,
}: {
  draft: Pick<
    Content,
    | 'status'
    | 'recordedAt'
    | 'postedAt'
    | 'edicaoConcluidaEm'
    | 'edicaoDispensada'
    | 'writingMode'
    | 'formatoVisual'
    | 'versaoVigente'
  >;
  disabled?: boolean;
  onChange: (updates: Partial<Pick<Content, 'edicaoConcluidaEm' | 'edicaoDispensada' | 'status'>>) => void;
}) {
  const status = normalizeContentStatus(draft.status);
  const isPosted = status === CONTENT_STATUS.POSTADO || Boolean(draft.postedAt);
  if (isPosted) return null;

  const dispensaGravacao = formatoDispensaGravacao(draft);
  const pronto = estaProntoParaPublicar(draft);
  const marcado = Boolean(draft.edicaoConcluidaEm) || draft.edicaoDispensada === true;
  const precisaGravacao = !dispensaGravacao && !draft.recordedAt;
  const emEtapaInicial =
    status === CONTENT_STATUS.IDEIA
    || status === CONTENT_STATUS.ROTEIRO
    || status === CONTENT_STATUS.REVISADO;

  const handleToggle = (checked: boolean) => {
    if (checked) {
      onChange({
        edicaoConcluidaEm: new Date().toISOString(),
        ...(dispensaGravacao && emEtapaInicial ? { status: CONTENT_STATUS.EDICAO } : {}),
      });
    } else {
      onChange({
        edicaoConcluidaEm: null,
        edicaoDispensada: false,
      });
    }
  };

  return (
    <div className="stack-xs rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="flex cursor-pointer items-center gap-2 t-body-strong text-[var(--text-primary)]">
          <input
            type="checkbox"
            disabled={disabled || (!dispensaGravacao && precisaGravacao && !marcado)}
            checked={marcado}
            onChange={event => handleToggle(event.target.checked)}
            className="h-4 w-4 rounded-[var(--radius-sm)] accent-[var(--brand-accent-strong)]"
          />
          <span>Pronto para publicar</span>
        </label>
        {pronto ? (
          <Badge variant="success" className="gap-1">
            <CheckCircle2 className="h-3 w-3" aria-hidden />
            Pronto
          </Badge>
        ) : null}
      </div>
      <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
        {pronto
          ? 'Disponível no estoque pronto para entrar na grade.'
          : dispensaGravacao
            ? 'Este formato dispensa gravação; marque quando o material estiver finalizado.'
            : precisaGravacao
              ? 'Para vídeo, registre a gravação antes de marcar como pronto para publicar.'
              : 'Marque quando a edição estiver concluída para entrar no estoque pronto.'}
      </Text>
    </div>
  );
}
