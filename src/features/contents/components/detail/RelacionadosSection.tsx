import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowUpRight, GitBranch, Link2, Plus, Unlink } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
import { SelectField } from '../../../../components/ui/SelectField';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { useAppContext } from '../../../../context/AppContext';
import { useAuth } from '../../../../context/AuthContext';
import type { Content, TipoDerivacao } from '../../../../lib/databaseTypes';
import { dia } from '../../../../lib/dates';
import { buildContentDetailRoute } from '../../lib/contentDetailRoute';
import { getDisplayStatus } from '../../lib/contentPipeline';
import { derivarConteudo } from '../../lib/derivarConteudo';
import {
  arvoreDeRelacionados,
  dependenciaDePublicacaoPendente,
  TIPOS_DERIVACAO,
} from '../../lib/relacionados';
import { publicacaoAtiva } from '../../../editorial/lib/publicacaoSituacao';
import { DerivarConteudoDialog } from './DerivarConteudoDialog';

interface RelacionadosSectionProps {
  contentId: string;
  draft: Pick<
    Content,
    'title' | 'origemConteudoId' | 'tipoDerivacao' | 'dependeDaOrigem'
  >;
  onChange?: (updates: Partial<Pick<Content, 'origemConteudoId' | 'tipoDerivacao' | 'dependeDaOrigem'>>) => void;
  onOpenDerivar?: () => void;
  compact?: boolean;
  disabled?: boolean;
}

function isValidTipoDerivacao(val: string | null | undefined): val is TipoDerivacao {
  return Boolean(val && val in TIPOS_DERIVACAO);
}

const TIPO_OPTIONS = (Object.keys(TIPOS_DERIVACAO) as TipoDerivacao[]).map(tipo => ({
  value: tipo,
  label: TIPOS_DERIVACAO[tipo].label,
}));

export function RelacionadosSection({
  contentId,
  draft,
  onChange,
  onOpenDerivar,
  compact = false,
  disabled = false,
}: RelacionadosSectionProps) {
  const { state, dispatch } = useAppContext();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [vinculandoOrigem, setVinculandoOrigem] = useState(false);
  const [derivarLocalOpen, setDerivarLocalOpen] = useState(false);

  // Merge current draft overrides into contents list so the tree reflects unsaved changes immediately
  const contentsComDraft = useMemo(() => {
    return state.contents.map(item =>
      item.id === contentId
        ? {
            ...item,
            origemConteudoId: draft.origemConteudoId ?? null,
            tipoDerivacao: draft.tipoDerivacao ?? null,
            dependeDaOrigem: draft.dependeDaOrigem ?? false,
          }
        : item,
    );
  }, [state.contents, contentId, draft.origemConteudoId, draft.tipoDerivacao, draft.dependeDaOrigem]);

  const arvore = useMemo(
    () => arvoreDeRelacionados(contentId, contentsComDraft),
    [contentId, contentsComDraft],
  );

  const dependencia = useMemo(
    () =>
      dependenciaDePublicacaoPendente(
        {
          id: contentId,
          origemConteudoId: draft.origemConteudoId ?? null,
          dependeDaOrigem: draft.dependeDaOrigem ?? false,
        },
        contentsComDraft,
      ),
    [contentId, draft.origemConteudoId, draft.dependeDaOrigem, contentsComDraft],
  );

  const conteudosDisponiveisParaOrigem = useMemo(() => {
    return state.contents
      .filter(c => !c.deletedAt && c.id !== contentId)
      .sort((a, b) => (a.title || '').localeCompare(b.title || '', 'pt-BR'));
  }, [state.contents, contentId]);

  const contentAtual = useMemo(
    () => state.contents.find(c => c.id === contentId) ?? null,
    [state.contents, contentId],
  );

  const platformNameById = useMemo(
    () => new Map(state.platforms.map(p => [p.id, p.nome])),
    [state.platforms],
  );

  const aplicarMudanca = (
    updates: Partial<Pick<Content, 'origemConteudoId' | 'tipoDerivacao' | 'dependeDaOrigem'>>,
  ) => {
    if (onChange) {
      onChange(updates);
      return;
    }
    if (contentAtual) {
      void dispatch({
        type: 'UPDATE_CONTENT',
        payload: { ...contentAtual, ...updates },
      });
    }
  };

  const tipoAtual: TipoDerivacao = isValidTipoDerivacao(draft.tipoDerivacao)
    ? draft.tipoDerivacao
    : 'derivado';

  const handleOpenDerivar = () => {
    if (onOpenDerivar) {
      onOpenDerivar();
    } else if (contentAtual) {
      setDerivarLocalOpen(true);
    }
  };

  const temVersoes = arvore.versoes.length > 0;

  return (
    <div className="stack-sm">
      {contentAtual && !onOpenDerivar ? (
        <DerivarConteudoDialog
          open={derivarLocalOpen}
          content={contentAtual}
          onCancel={() => setDerivarLocalOpen(false)}
          onConfirm={(copiar, meta) => {
            setDerivarLocalOpen(false);
            const novo = derivarConteudo(contentAtual, {
              copiar,
              tipoDerivacao: meta?.tipoDerivacao,
              dependeDaOrigem: meta?.dependeDaOrigem,
            });
            void dispatch({
              type: 'ADD_CONTENT',
              payload: { ...novo, userId: user?.id || novo.userId },
            }).then(() => {
              navigate(buildContentDetailRoute(novo.id));
            });
          }}
        />
      ) : null}

      {/* Origem do conteúdo */}
      {arvore.origem ? (
        <Surface variant="info" padding="sm" className="stack-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
              <Text variant="meta" as="span" className="text-[var(--text-secondary)]">
                Origem
              </Text>
              <Badge variant="neutral">
                {TIPOS_DERIVACAO[tipoAtual].label}
              </Badge>
              {temVersoes ? (
                <Badge variant={arvore.ehVersaoVigente ? 'success' : 'warning'}>
                  {arvore.ehVersaoVigente ? 'Versão vigente' : 'Versão substituída'}
                </Badge>
              ) : null}
            </div>
            {!disabled ? (
              <AppButton
                type="button"
                variant="ghost"
                size="xs"
                leftIcon={<Unlink className="h-3 w-3" />}
                onClick={() =>
                  aplicarMudanca({
                    origemConteudoId: null,
                    tipoDerivacao: null,
                    dependeDaOrigem: false,
                  })
                }
              >
                Desvincular
              </AppButton>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => navigate(buildContentDetailRoute(arvore.origem!.id))}
            className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-1 py-1 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
          >
            <Text variant="bodyStrong" as="span" truncate className="text-[var(--text-primary)]">
              {arvore.origem.title || 'Conteúdo sem título'}
            </Text>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
          </button>

          {!disabled ? (
            <div className="stack-xs border-t border-[var(--border-subtle)] pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={`tipo-derivacao-${contentId}`}
                  className="t-meta text-[var(--text-secondary)]"
                >
                  Tipo de vínculo
                </label>
                <div className="w-40">
                  <SelectField
                    id={`tipo-derivacao-${contentId}`}
                    block
                    ariaLabel="Tipo de derivação"
                    value={tipoAtual}
                    onChange={value => aplicarMudanca({ tipoDerivacao: value as TipoDerivacao })}
                    options={TIPO_OPTIONS}
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 t-meta text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={Boolean(draft.dependeDaOrigem)}
                  onChange={event => aplicarMudanca({ dependeDaOrigem: event.target.checked })}
                  className="h-4 w-4 rounded-[var(--radius-sm)] accent-[var(--brand-accent-strong)]"
                />
                <span>Depende da publicação da origem</span>
              </label>
            </div>
          ) : null}

          {dependencia.pendente ? (
            <div className="flex items-start gap-2 rounded-[var(--radius-sm)] bg-[var(--warning-surface)] px-2.5 py-2 text-[var(--warning)]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <Text variant="meta" as="p" className="text-inherit">
                Aguardando publicação de &ldquo;{dependencia.origemTitulo}&rdquo; antes de sair.
              </Text>
            </div>
          ) : null}
        </Surface>
      ) : null}

      {/* Indicador de versão vigente quando é a raiz e possui novas versões */}
      {!arvore.origem && temVersoes ? (
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={arvore.ehVersaoVigente ? 'success' : 'warning'}>
            {arvore.ehVersaoVigente ? 'Versão vigente' : 'Substituído por nova versão'}
          </Badge>
          {!arvore.ehVersaoVigente && arvore.versaoVigente ? (
            <button
              type="button"
              onClick={() => navigate(buildContentDetailRoute(arvore.versaoVigente!.id))}
              className="t-meta text-[var(--brand-accent-text)] underline-offset-2 hover:underline"
            >
              Abrir versão vigente
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Lista de derivados e versões filhas */}
      {arvore.derivados.length > 0 || arvore.versoes.length > 0 ? (
        <div className="stack-xs">
          <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
            {arvore.derivados.length > 0
              ? `Derivados (${arvore.derivados.length})`
              : `Versões (${arvore.versoes.length})`}
          </Text>
          <div className="stack-xs">
            {[...arvore.derivados, ...arvore.versoes.filter(v => v.id !== contentId)].map(filho => {
              const displayStatus = getDisplayStatus({
                status: filho.status,
                publishDate: filho.publishDate,
                postedAt: filho.postedAt ?? null,
              });
              const tipoFilho: TipoDerivacao = isValidTipoDerivacao(filho.tipoDerivacao)
                ? filho.tipoDerivacao
                : 'derivado';
              const plats = (filho.plataformas ?? [])
                .filter(publicacaoAtiva)
                .map(p => platformNameById.get(p.platformId) ?? p.platformId)
                .filter(Boolean);
              const dataLabel = filho.publishDate ? dia(filho.publishDate) : null;
              const isVigente = arvore.versaoVigente?.id === filho.id && tipoFilho === 'nova-versao';

              return (
                <button
                  key={filho.id}
                  type="button"
                  onClick={() => navigate(buildContentDetailRoute(filho.id))}
                  className="flex w-full items-start justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                >
                  <div className="min-w-0 flex-1 stack-xs">
                    <Text variant="bodyStrong" as="p" truncate className="text-[var(--text-primary)]">
                      {filho.title || 'Sem título'}
                    </Text>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="status" status={displayStatus}>
                        {displayStatus}
                      </Badge>
                      <Badge variant="neutral">
                        {TIPOS_DERIVACAO[tipoFilho].label}
                      </Badge>
                      {isVigente ? (
                        <Badge variant="success">Vigente</Badge>
                      ) : null}
                      {dataLabel ? (
                        <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">
                          {dataLabel}
                        </Text>
                      ) : null}
                      {plats.length > 0 ? (
                        <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">
                          · {plats.slice(0, 2).join(', ')}{plats.length > 2 ? ` +${plats.length - 2}` : ''}
                        </Text>
                      ) : null}
                    </div>
                  </div>
                  <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                </button>
              );
            })}
          </div>
        </div>
      ) : !arvore.origem ? (
        <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
          Nenhum conteúdo relacionado ainda.
        </Text>
      ) : null}

      {/* Vincular origem existente */}
      {vinculandoOrigem && !arvore.origem && !disabled ? (
        <div className="stack-xs rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-primary)] p-3">
          <label htmlFor={`vincular-origem-${contentId}`} className="t-label text-[var(--text-secondary)]">
            Escolher conteúdo de origem
          </label>
          <SelectField
            id={`vincular-origem-${contentId}`}
            block
            ariaLabel="Conteúdo de origem"
            value=""
            onChange={value => {
              if (!value) return;
              aplicarMudanca({
                origemConteudoId: value,
                tipoDerivacao: draft.tipoDerivacao ?? 'derivado',
              });
              setVinculandoOrigem(false);
            }}
            options={[
              { value: '', label: 'Selecionar conteúdo…' },
              ...conteudosDisponiveisParaOrigem.map(c => ({
                value: c.id,
                label: c.title || 'Sem título',
              })),
            ]}
          />
          <div className="flex justify-end">
            <AppButton
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setVinculandoOrigem(false)}
            >
              Cancelar
            </AppButton>
          </div>
        </div>
      ) : null}

      {/* Ações */}
      {!disabled ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <AppButton
            type="button"
            variant="secondary"
            size={compact ? 'xs' : 'sm'}
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={handleOpenDerivar}
          >
            Derivar conteúdo
          </AppButton>
          {!arvore.origem && !vinculandoOrigem ? (
            <AppButton
              type="button"
              variant="ghost"
              size={compact ? 'xs' : 'sm'}
              leftIcon={<Link2 className="h-3.5 w-3.5" />}
              onClick={() => setVinculandoOrigem(true)}
            >
              Vincular origem
            </AppButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
