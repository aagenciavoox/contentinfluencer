import { useId, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { BottomSheet } from '../../../components/overlays/BottomSheet';
import { Dialog } from '../../../components/overlays/Dialog';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayFooter } from '../../../components/overlays/OverlayFooter';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import { AppButton } from '../../../components/ui/AppButton';
import { FormField } from '../../../components/ui/FormField';
import { SelectField, type SelectFieldOption } from '../../../components/ui/SelectField';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { cn } from '../../../lib/utils';
import { generateUUID } from '../../../utils/uuid';
import { linhasDeReferencia, normalizarHex, type ItemDoGuia } from '../lib/brandGuide';
import './BrandGuideItemForm.css';

type LinhaDoFormulario = { id: string; texto: string; foco?: boolean };

function criarLinhas(texto: string): LinhaDoFormulario[] {
  const linhas = linhasDeReferencia(texto);
  return (linhas.length > 0 ? linhas : ['']).map(linha => ({ id: generateUUID(), texto: linha }));
}

function textoDasLinhas(linhas: readonly LinhaDoFormulario[]): string {
  return linhas.map(linha => linha.texto.trim()).filter(Boolean).join('\n');
}

export function BrandGuideItemForm({
  item,
  criando,
  opcoesDeSerie,
  salvando,
  onClose,
  onSave,
}: {
  item: ItemDoGuia;
  criando: boolean;
  opcoesDeSerie: readonly SelectFieldOption[];
  salvando: boolean;
  onClose: () => void;
  onSave: (item: ItemDoGuia) => void;
}) {
  const [rascunho, setRascunho] = useState(item);
  const [musicas, setMusicas] = useState(() => item.tipo === 'ficha' ? criarLinhas(item.musicas) : []);
  const [efeitos, setEfeitos] = useState(() => item.tipo === 'ficha' ? criarLinhas(item.efeitos) : []);
  const titulo = `${criando ? 'Nova' : 'Editar'} ${item.tipo}`;
  const ficha = item.tipo === 'ficha';
  const vinculada = rascunho.tipo === 'ficha' && Boolean(rascunho.serieId);
  const hex = rascunho.tipo === 'cor' ? normalizarHex(rascunho.hex) : null;
  const corInvalida = rascunho.tipo === 'cor' && Boolean(rascunho.hex.trim()) && !hex;
  const salvarBloqueado = salvando || (!vinculada && !rascunho.nome.trim()) || (rascunho.tipo === 'cor' && !hex);
  const salvar = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (salvarBloqueado) return;
    const dados = { ...rascunho, nome: rascunho.nome.trim(), notas: rascunho.notas.trim() };
    if (dados.tipo === 'cor' && hex) onSave({ ...dados, hex });
    else if (dados.tipo === 'ficha') onSave({ ...dados, musicas: textoDasLinhas(musicas), efeitos: textoDasLinhas(efeitos) });
    else onSave(dados);
  };

  const opcoes = [{ value: '', label: 'Sem vínculo' }, ...opcoesDeSerie];
  if (rascunho.tipo === 'ficha' && !opcoes.some(option => option.value === rascunho.serieId)) {
    opcoes.push({ value: rascunho.serieId, label: rascunho.serieNome || 'Vínculo indisponível' });
  }

  const formulario = (
    <form onSubmit={salvar} className={cn('flex min-h-0 flex-1 flex-col', ficha && 'brand-guide-form')}>
      <OverlayHeader
        title={titulo}
        onClose={salvando ? undefined : onClose}
        rowAlign={ficha ? 'center' : 'start'}
        className={ficha ? 'border-[var(--border-subtle)]' : undefined}
      />
      <OverlayBody className={ficha ? 'stack-lg' : 'stack-md p-6'}>
        {rascunho.tipo === 'ficha' ? (
          <FormField label="Série ou quadro (opcional)" htmlFor="marca-serie">
            <SelectField
              id="marca-serie"
              ariaLabel="Série ou quadro"
              value={rascunho.serieId}
              options={opcoes}
              onChange={serieId => {
                if (serieId !== rascunho.serieId) setRascunho({ ...rascunho, serieId, serieNome: '' });
              }}
              disabled={salvando}
              className="brand-guide-field"
              block
            />
          </FormField>
        ) : null}

        {!vinculada ? (
          <FormField label={item.tipo === 'ficha' ? 'Título da ficha' : 'Nome'} htmlFor="marca-nome">
            <input
              id="marca-nome"
              className={cn('input w-full', ficha && 'brand-guide-field')}
              value={rascunho.nome}
              onChange={event => setRascunho({ ...rascunho, nome: event.target.value })}
              disabled={salvando}
              required
            />
          </FormField>
        ) : null}

        {rascunho.tipo === 'cor' ? (
          <FormField label="Código HEX" htmlFor="marca-hex" error={corInvalida ? 'Digite seis caracteres hexadecimais.' : undefined}>
            <div className="flex items-center gap-2">
              <input
                id="marca-hex"
                className="input min-w-0 flex-1 font-mono"
                value={rascunho.hex}
                onChange={event => setRascunho({ ...rascunho, hex: event.target.value })}
                placeholder="#RRGGBB"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={corInvalida}
                disabled={salvando}
                required
              />
              <span
                aria-hidden
                className="h-10 w-10 shrink-0 rounded-[var(--radius-input)] border border-[var(--border-input)] bg-[var(--bg-primary)]"
                style={hex ? { backgroundColor: hex } : undefined}
              />
            </div>
          </FormField>
        ) : null}

        {ficha ? (
          <>
            <CamposDeReferencia titulo="Músicas" rotulo="Música" placeholder="Nome da música ou trilha" linhas={musicas} onChange={setMusicas} disabled={salvando} />
            <CamposDeReferencia titulo="Efeitos" rotulo="Efeito" placeholder="Nome do efeito sonoro ou visual" linhas={efeitos} onChange={setEfeitos} disabled={salvando} />
          </>
        ) : null}

        <FormField label={item.tipo === 'ficha' ? 'Notas de edição (opcional)' : 'Onde usar (opcional)'} htmlFor="marca-notas">
          <textarea
            id="marca-notas"
            className={cn('input w-full', ficha && 'brand-guide-field')}
            rows={ficha ? 3 : 2}
            placeholder={ficha ? 'Adicione observações para reutilizar na edição…' : undefined}
            value={rascunho.notas}
            disabled={salvando}
            onChange={event => setRascunho({ ...rascunho, notas: event.target.value })}
          />
        </FormField>
      </OverlayBody>
      <OverlayFooter className={cn('justify-end', ficha && 'border-[var(--border-subtle)]')}>
        <AppButton variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</AppButton>
        <AppButton
          type="submit"
          variant="primary"
          disabled={salvarBloqueado}
        >
          {salvando ? 'Salvando…' : 'Salvar'}
        </AppButton>
      </OverlayFooter>
    </form>
  );

  return ficha ? (
    <Dialog open onClose={onClose} ariaLabel={titulo} desktopMaxW="max-w-xl" desktopPanelClassName="bg-[var(--bg-secondary)]" fitVisualViewport>
      {formulario}
    </Dialog>
  ) : (
    <BottomSheet open onClose={onClose} ariaLabel={titulo} desktopMaxW="max-w-xl">
      {formulario}
    </BottomSheet>
  );
}

function CamposDeReferencia({ titulo, rotulo, placeholder, linhas, onChange, disabled }: {
  titulo: string;
  rotulo: string;
  placeholder: string;
  linhas: readonly LinhaDoFormulario[];
  onChange: (linhas: LinhaDoFormulario[]) => void;
  disabled: boolean;
}) {
  const tituloId = useId();
  const nome = rotulo.toLocaleLowerCase('pt-BR');
  const total = linhas.filter(linha => linha.texto.trim()).length;

  return (
    <section className="min-w-0 stack-xs" aria-labelledby={tituloId}>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <Text variant="bodyStrong" as="h3" id={tituloId} className="tabular-nums">{titulo} ({total})</Text>
        <AppButton
          variant="ghost"
          size="xs"
          className="ml-auto gap-1 border-0 bg-transparent px-1 text-[var(--brand-accent-text)] underline-offset-4 hover:bg-transparent hover:underline"
          leftIcon={<Plus className="h-4 w-4" aria-hidden />}
          disabled={disabled}
          onClick={() => onChange([...linhas, { id: generateUUID(), texto: '', foco: true }])}
        >
          Adicionar {nome}
        </AppButton>
      </div>
      {linhas.length > 0 ? (
        <Surface as="ul" variant="info" padding="none" className="stack-sm p-2">
          {linhas.map((linha, index) => (
            <li className="flex min-w-0 items-center gap-2" key={linha.id}>
              <input
                aria-label={`${rotulo} ${index + 1}`}
                className="input brand-guide-field min-w-0 flex-1"
                placeholder={placeholder}
                value={linha.texto}
                disabled={disabled}
                autoFocus={linha.foco}
                onChange={event => {
                  const texto = event.target.value;
                  onChange(linhas.map(atual => atual.id === linha.id ? { ...atual, texto } : atual));
                }}
              />
              <AppButton
                variant="ghost"
                size="sm"
                iconOnly
                disabled={disabled}
                className="text-[var(--text-tertiary)] hover:text-[var(--danger)]"
                aria-label={`Remover ${nome} ${index + 1}`}
                onClick={() => onChange(linhas.filter(atual => atual.id !== linha.id))}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </AppButton>
            </li>
          ))}
        </Surface>
      ) : null}
    </section>
  );
}
