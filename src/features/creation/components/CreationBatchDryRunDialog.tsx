import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Dialog } from '../../../components/overlays/Dialog';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { SelectField } from '../../../components/ui/SelectField';
import { Surface } from '../../../components/ui/Surface';
import { TagSelect } from '../../../components/ui/TagSelect';
import { Text } from '../../../components/ui/Text';
import type { Content, FuncaoEditorial, Serie, Tema } from '../../../lib/databaseTypes';
import { FUNCAO_LABELS, FUNCOES } from '../../editorial/lib/funcoes';
import { FORMATOS_VISUAIS_PADRAO } from '../../editorial/lib/formatosVisuais';
import {
  simularAtualizacaoEmLote,
  type ConflitoLote,
  type AlteracaoLoteItem,
} from '../../editorial/lib/operacoesLote';

export type BatchDryRunKind = 'funcao' | 'temas' | 'formatoVisual';

interface CreationBatchDryRunDialogProps {
  kind: BatchDryRunKind | null;
  selectedContents: readonly Content[];
  series: readonly Serie[];
  temas: readonly Tema[];
  onClose: () => void;
  onApply: (updates: Array<{ id: string; patch: Partial<Content> }>, summary: string) => void | Promise<void>;
}

const FUNCAO_OPTIONS = [
  { value: '', label: 'Escolher função…' },
  ...FUNCOES.map(f => ({ value: f, label: FUNCAO_LABELS[f] })),
  { value: '__herdada__', label: 'Restaurar padrão da série' },
  { value: '__nenhuma__', label: 'Nenhuma função' },
];

export function CreationBatchDryRunDialog({
  kind,
  selectedContents,
  series,
  temas,
  onClose,
  onApply,
}: CreationBatchDryRunDialogProps) {
  const [funcaoValue, setFuncaoValue] = useState('');
  const [formatoValue, setFormatoValue] = useState('');
  const [customFormato, setCustomFormato] = useState('');
  const [temaModo, setTemaModo] = useState<'adicionar' | 'remover'>('adicionar');
  const [temaIdsSelecionados, setTemaIdsSelecionados] = useState<string[]>([]);
  const [isApplying, setIsApplying] = useState(false);

  const resetAndClose = () => {
    setFuncaoValue('');
    setFormatoValue('');
    setCustomFormato('');
    setTemaModo('adicionar');
    setTemaIdsSelecionados([]);
    onClose();
  };

  const formatoOptions = useMemo(() => {
    const extras = new Set<string>([...FORMATOS_VISUAIS_PADRAO]);
    for (const s of series) {
      for (const f of s.formatoVisualPadrao ?? []) {
        if (f?.trim()) extras.add(f.trim());
      }
    }
    return [
      { value: '', label: 'Escolher formato visual…' },
      ...Array.from(extras).map(f => ({ value: f, label: f })),
      { value: '__personalizado__', label: '+ Personalizado…' },
      { value: '__limpar__', label: 'Remover formato visual' },
    ];
  }, [series]);

  const temaOptions = useMemo(
    () =>
      [...temas]
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
        .map(t => ({ value: t.id, label: t.nome })),
    [temas],
  );

  // Compute dry-run simulation via simularAtualizacaoEmLote
  const simulacao = useMemo<{
    pronto: boolean;
    afetadosCount: number;
    alteracoes: AlteracaoLoteItem[];
    conflitos: ConflitoLote[];
    patches: Array<{ id: string; patch: Partial<Content> }>;
    resumo: string;
  }>(() => {
    const vazio = {
      pronto: false,
      afetadosCount: 0,
      alteracoes: [],
      conflitos: [],
      patches: [],
      resumo: '',
    };
    if (!kind || selectedContents.length === 0) return vazio;

    const ids = selectedContents.map(c => c.id);

    if (kind === 'funcao') {
      if (!funcaoValue) return vazio;
      const patch: Record<string, unknown> =
        funcaoValue === '__herdada__'
          ? { funcao: null, funcaoOrigem: 'herdada' }
          : funcaoValue === '__nenhuma__'
            ? { funcao: null, funcaoOrigem: 'nenhuma' }
            : { funcao: funcaoValue as FuncaoEditorial, funcaoOrigem: 'escolhida' };

      const sim = simularAtualizacaoEmLote({
        contents: selectedContents,
        ids,
        patch,
        series,
      });

      return {
        pronto: true,
        afetadosCount: sim.afetadosCount,
        alteracoes: sim.alteracoes,
        conflitos: sim.conflitos,
        patches: sim.alteracoes.map(alt => ({
          id: alt.id,
          patch: alt.depois as Partial<Content>,
        })),
        resumo: 'Função editorial atualizada na seleção',
      };
    }

    if (kind === 'formatoVisual') {
      if (!formatoValue) return vazio;
      const valorFinal =
        formatoValue === '__limpar__'
          ? null
          : formatoValue === '__personalizado__'
            ? customFormato.trim() || null
            : formatoValue;
      if (formatoValue === '__personalizado__' && !valorFinal) return vazio;

      const sim = simularAtualizacaoEmLote({
        contents: selectedContents,
        ids,
        patch: { formatoVisual: valorFinal },
        series,
      });

      return {
        pronto: true,
        afetadosCount: sim.afetadosCount,
        alteracoes: sim.alteracoes,
        conflitos: sim.conflitos,
        patches: sim.alteracoes.map(alt => ({
          id: alt.id,
          patch: alt.depois as Partial<Content>,
        })),
        resumo: 'Formato visual atualizado na seleção',
      };
    }

    // kind === 'temas'
    if (temaIdsSelecionados.length === 0) return vazio;

    const alteracoes: AlteracaoLoteItem[] = [];
    const conflitos: ConflitoLote[] = [];
    const patches: Array<{ id: string; patch: Partial<Content> }> = [];

    for (const content of selectedContents) {
      const atuais = content.temaIds ?? [];
      const proximos =
        temaModo === 'adicionar'
          ? Array.from(new Set([...atuais, ...temaIdsSelecionados]))
          : atuais.filter(id => !temaIdsSelecionados.includes(id));

      const sim = simularAtualizacaoEmLote({
        contents: [content],
        ids: [content.id],
        patch: { temaIds: proximos },
        series,
      });

      conflitos.push(...sim.conflitos);
      for (const alt of sim.alteracoes) {
        alteracoes.push(alt);
        patches.push({ id: alt.id, patch: { temaIds: proximos } });
      }
    }

    return {
      pronto: true,
      afetadosCount: alteracoes.length,
      alteracoes,
      conflitos,
      patches,
      resumo: temaModo === 'adicionar' ? 'Temas adicionados à seleção' : 'Temas removidos da seleção',
    };
  }, [kind, selectedContents, funcaoValue, formatoValue, customFormato, temaModo, temaIdsSelecionados, series]);

  const title =
    kind === 'funcao'
      ? 'Mudar função editorial'
      : kind === 'temas'
        ? 'Atualizar temas em lote'
        : 'Mudar formato visual';

  const handleConfirm = async () => {
    if (!simulacao.pronto || simulacao.patches.length === 0 || isApplying) return;
    setIsApplying(true);
    try {
      await onApply(simulacao.patches, simulacao.resumo);
      resetAndClose();
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <Dialog
      open={kind !== null}
      onClose={resetAndClose}
      desktopMaxW="max-w-md"
      ariaLabel={title}
    >
      <div className="stack-md p-4">
        <div className="stack-xs">
          <Text variant="sectionTitle" as="h2">{title}</Text>
          <Text variant="secondary" as="p">
            Prévia segura antes de aplicar em {selectedContents.length}{' '}
            {selectedContents.length === 1 ? 'item selecionado' : 'itens selecionados'}.
          </Text>
        </div>

        {kind === 'funcao' ? (
          <div className="stack-xs">
            <label htmlFor="batch-funcao" className="t-label text-[var(--text-secondary)]">
              Função editorial
            </label>
            <SelectField
              id="batch-funcao"
              block
              ariaLabel="Função editorial"
              value={funcaoValue}
              onChange={setFuncaoValue}
              options={FUNCAO_OPTIONS}
            />
          </div>
        ) : null}

        {kind === 'formatoVisual' ? (
          <div className="stack-sm">
            <div className="stack-xs">
              <label htmlFor="batch-formato" className="t-label text-[var(--text-secondary)]">
                Formato visual (apresentação)
              </label>
              <SelectField
                id="batch-formato"
                block
                ariaLabel="Formato visual"
                value={formatoValue}
                onChange={setFormatoValue}
                options={formatoOptions}
              />
            </div>
            {formatoValue === '__personalizado__' ? (
              <div className="stack-xs">
                <label htmlFor="batch-formato-custom" className="t-label text-[var(--text-secondary)]">
                  Nome do formato personalizado
                </label>
                <input
                  id="batch-formato-custom"
                  type="text"
                  value={customFormato}
                  onChange={event => setCustomFormato(event.target.value)}
                  placeholder="Ex.: Entrevista, Tela dividida…"
                  className="input w-full"
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {kind === 'temas' ? (
          <div className="stack-sm">
            <div className="stack-xs">
              <label htmlFor="batch-tema-modo" className="t-label text-[var(--text-secondary)]">
                Ação nos temas
              </label>
              <SelectField
                id="batch-tema-modo"
                block
                ariaLabel="Ação nos temas"
                value={temaModo}
                onChange={value => setTemaModo(value as 'adicionar' | 'remover')}
                options={[
                  { value: 'adicionar', label: 'Adicionar temas à seleção' },
                  { value: 'remover', label: 'Remover temas da seleção' },
                ]}
              />
            </div>
            <TagSelect
              id="batch-temas"
              label="Temas"
              searchable
              placeholder="Selecionar temas…"
              values={temaIdsSelecionados}
              onChange={setTemaIdsSelecionados}
              options={temaOptions}
            />
          </div>
        ) : null}

        {/* Dry-run preview */}
        {simulacao.pronto ? (
          <Surface variant="info" padding="sm" className="stack-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 t-body-strong text-[var(--text-primary)]">
                <CheckCircle2 className="h-4 w-4 text-[var(--success)]" aria-hidden />
                {simulacao.afetadosCount}{' '}
                {simulacao.afetadosCount === 1 ? 'conteúdo será atualizado' : 'conteúdos serão atualizados'}
              </span>
              {simulacao.conflitos.length > 0 ? (
                <Badge variant="warning">
                  {simulacao.conflitos.length}{' '}
                  {simulacao.conflitos.length === 1 ? 'conflito' : 'conflitos'}
                </Badge>
              ) : null}
            </div>

            {simulacao.alteracoes.length > 0 ? (
              <ul className="stack-xs pl-1">
                {simulacao.alteracoes.slice(0, 4).map(alt => (
                  <li key={alt.id} className="truncate t-meta text-[var(--text-secondary)]">
                    • {alt.titulo || 'Sem título'}
                  </li>
                ))}
                {simulacao.alteracoes.length > 4 ? (
                  <li className="t-meta text-[var(--text-tertiary)]">
                    + {simulacao.alteracoes.length - 4} outros
                  </li>
                ) : null}
              </ul>
            ) : (
              <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                Nenhum item precisa de alteração com os valores escolhidos.
              </Text>
            )}

            {simulacao.conflitos.length > 0 ? (
              <div className="stack-xs border-t border-[var(--border-subtle)] pt-2">
                {simulacao.conflitos.slice(0, 3).map((conflito, idx) => (
                  <div
                    key={`${conflito.id}-${idx}`}
                    className="flex items-start gap-1.5 t-meta text-[var(--warning)]"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>{conflito.mensagem}</span>
                  </div>
                ))}
                {simulacao.conflitos.length > 3 ? (
                  <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                    + {simulacao.conflitos.length - 3} conflitos ignorados com segurança.
                  </Text>
                ) : null}
              </div>
            ) : null}
          </Surface>
        ) : null}

        <div className="flex justify-end gap-2 pt-1">
          <AppButton variant="secondary" size="sm" onClick={resetAndClose} disabled={isApplying}>
            Cancelar
          </AppButton>
          <AppButton
            variant="primary"
            size="sm"
            disabled={!simulacao.pronto || simulacao.afetadosCount === 0 || isApplying}
            onClick={() => void handleConfirm()}
          >
            {isApplying ? 'Aplicando…' : `Aplicar (${simulacao.afetadosCount})`}
          </AppButton>
        </div>
      </div>
    </Dialog>
  );
}
