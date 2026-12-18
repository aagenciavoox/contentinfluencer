import { useId, useRef, useState, type FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { BottomSheet } from '../../../components/overlays/BottomSheet';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayFooter } from '../../../components/overlays/OverlayFooter';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import { AppButton } from '../../../components/ui/AppButton';
import { Text } from '../../../components/ui/Text';
import { mensagemDeErro } from '../../../lib/saveFeedback';
import { useAppActions } from '../../../context/AppContext';
import type { BibliotecaItem, BookProgress } from '../../../lib/databaseTypes';
import {
  normalizarProgressoLivro,
  validarProgressoLeitura,
  type ModoProgressoLeitura,
} from '../../../features/library/lib/readingGoal';

interface Props {
  livro: BibliotecaItem;
  onSaved?: (patch: BookProgress) => void;
}

export function MobileReadingProgress({ livro, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  if (livro.status === 'Lido') {
    return <Text variant="meta">Para retomar, mude o status para Lendo.</Text>;
  }
  return (
    <>
      <AppButton
        variant={onSaved ? 'primary' : 'secondary'}
        size="sm"
        aria-label="Atualizar progresso"
        className="min-h-11 shrink-0"
        onClick={() => setOpen(true)}
      >
        {onSaved ? 'Atualizar' : 'Atualizar progresso'}
      </AppButton>
      {open && <ReadingForm key={livro.id} livro={livro} onSaved={onSaved} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReadingForm({ livro, onSaved, onClose }: Props & { onClose: () => void }) {
  const { dispatch } = useAppActions();
  const id = useId();
  const [initial] = useState(() => normalizarProgressoLivro(livro));
  const [total, setTotal] = useState(() => initial.modo === 'paginas' ? String(initial.total) : '');
  const [modo, setModo] = useState<ModoProgressoLeitura>(initial.modo === 'percentual' ? 'percentual' : 'paginas');
  const [entrada, setEntrada] = useState({ modo, valor: String(initial.atual) });
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const pending = useRef(false);
  const porPagina = modo === 'paginas';
  // Trocar de modo sem editar não deve arredondar a página original.
  const convertido = validarProgressoLeitura(entrada.modo, entrada.valor, total).patch;
  const valor = entrada.modo === modo ? entrada.valor
    : String((porPagina ? convertido?.paginasLidas : convertido?.percentualLido) ?? '');
  const { patch, erro } = validarProgressoLeitura(modo, valor, total);
  const preview = patch && normalizarProgressoLivro(patch);
  const changed = entrada.modo === modo && preview && (preview.atual !== initial.atual || preview.modo !== initial.modo || preview.total !== initial.total);
  const max = porPagina ? (Number(total) || undefined) : 100;
  const setValor = (value: string) => {
    setEntrada({ modo, valor: value });
    setFailure('');
  };
  const close = () => {
    if (!pending.current) onClose();
  };

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!patch || !changed || pending.current) return;
    pending.current = true;
    setSaving(true);
    setFailure('');
    try {
      await dispatch({
        type: 'UPDATE_BOOK_PROGRESS',
        payload: { id: livro.id, ...patch, updatedAt: new Date().toISOString() },
      });
    } catch (error) {
      pending.current = false;
      setSaving(false);
      setFailure(mensagemDeErro('confirmar o progresso', error));
      return;
    }
    onSaved?.(patch);
    onClose();
  }

  return (
    <BottomSheet open onClose={close} ariaLabel="Atualizar leitura" fitVisualViewport zIndex="z-[120]">
      <form className="flex min-h-0 flex-col" onSubmit={salvar} noValidate>
        <OverlayHeader onClose={saving ? undefined : close} className="px-4 py-2">
          <Text variant="sectionTitle" as="h2">Atualizar leitura</Text>
          <Text variant="meta" as="p" truncate>{livro.titulo}</Text>
        </OverlayHeader>
        <OverlayBody className="stack-sm p-4">
          <div className="flex gap-2" role="group" aria-label="Unidade de leitura">
            {(['paginas', 'percentual'] as const).map(unit => (
              <AppButton key={unit} variant="secondary" size="sm" aria-pressed={modo === unit}
                className="min-h-11 flex-1 aria-pressed:border-[var(--text-primary)] aria-pressed:bg-[var(--bg-hover)]"
                disabled={saving} onClick={() => { setModo(unit); setFailure(''); }}>
                {unit === 'paginas' ? 'Páginas' : 'Porcentagem'}
              </AppButton>
            ))}
          </div>
          <div className="stack-xs">
            <label htmlFor={id} className="t-label">{porPagina ? 'Página atual' : 'Porcentagem lida'}</label>
            <div className="flex items-center gap-3">
              <input id={id} className="input min-h-12 min-w-0 flex-1 tabular-nums" type="number" inputMode="numeric"
                enterKeyHint="done" min={0} max={max} step={1} value={valor} disabled={saving}
                aria-invalid={!!erro} aria-describedby={id + '-feedback'} onFocus={e => e.currentTarget.select()}
                onChange={e => setValor(e.target.value)} />
              <Text variant="bodyStrong">{porPagina ? (max ? 'de ' + max : 'páginas') : '%'}</Text>
            </div>
          </div>
          <div className="flex gap-2" role="group" aria-label={porPagina ? 'Somar páginas' : 'Somar pontos percentuais'}>
            {(porPagina ? [5, 10, 25, 50] : [1, 5, 10, 25]).map(step => (
              <AppButton key={step} size="sm" variant="secondary" className="min-h-11 min-w-0 flex-1 px-1"
                disabled={saving || (max !== undefined && Number(valor) >= max)}
                onClick={() => setValor(String(Math.min(max ?? Infinity, Number(valor) + step)))}>
                +{step}{porPagina ? '' : '%'}
              </AppButton>
            ))}
          </div>
          <div id={id + '-feedback'} aria-live="polite">
            {erro ? <Text variant="secondary" className="text-[var(--danger)]">{erro}</Text> : preview && (
              <Text variant="secondary" className="tabular-nums">
                {preview.modo === 'paginas' ? `Página ${preview.atual} de ${preview.total} · ${preview.percentual}%`
                  : preview.modo === 'percentual' ? `${preview.atual}% lido` : `Página ${preview.atual}`}
                {preview.modo !== 'percentual' && initial.modo !== 'percentual' && preview.atual > initial.atual
                  ? ` · +${preview.atual - initial.atual} págs.` : ''}
              </Text>
            )}
          </div>
          <details className="group border-t border-[var(--border-color)]">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between t-label">
              {initial.total ? 'Editar total de páginas' : 'Informar total de páginas'}
              <ChevronDown className="h-4 w-4 group-open:rotate-180" aria-hidden />
            </summary>
            <label htmlFor={id + '-total'} className="t-label">Total de páginas (opcional)</label>
            <input className="input min-h-11 w-full" id={id + '-total'} type="number" inputMode="numeric" min={1}
              disabled={saving} value={total} onChange={e => setTotal(e.target.value)} />
          </details>
        </OverlayBody>
        {failure && <Text role="alert" variant="secondary" className="px-4 py-2 text-[var(--danger)]">
          {failure}
        </Text>}
        <OverlayFooter className="gap-2 px-4 py-2">
          <AppButton variant="secondary" className="min-h-11 flex-1" disabled={saving} onClick={close}>Cancelar</AppButton>
          <AppButton variant="primary" className="min-h-11 flex-1 px-2" type="submit" disabled={saving || !changed}>
            {saving ? 'Salvando…' : failure ? 'Tentar de novo' : 'Salvar'}
          </AppButton>
        </OverlayFooter>
      </form>
    </BottomSheet>
  );
}
