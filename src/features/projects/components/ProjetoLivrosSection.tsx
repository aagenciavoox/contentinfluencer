import { useId, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { ConfirmModal } from '../../../components/feedback/modals/ConfirmModal';
import { Dialog } from '../../../components/overlays/Dialog';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayFooter } from '../../../components/overlays/OverlayFooter';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import { AppButton } from '../../../components/ui/AppButton';
import { FormField } from '../../../components/ui/FormField';
import { MoreMenu } from '../../../components/ui/MoreMenu';
import { Section } from '../../../components/ui/Section';
import { TagSelect } from '../../../components/ui/TagSelect';
import { Text } from '../../../components/ui/Text';
import { useAppContext } from '../../../context/AppContext';
import type { BibliotecaItem, Projeto, ProjetoLivro } from '../../../lib/database';
import { diaNumerico } from '../../../lib/dates';
import { generateUUID } from '../../../utils/uuid';
import { encontrarLivroDoProjeto } from '../lib/agendaEventos';

type Edicao = { livro: ProjetoLivro | null };

export function ProjetoLivrosSection({ projeto }: { projeto: Projeto }) {
  const { state, dispatch } = useAppContext();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [livroParaRemover, setLivroParaRemover] = useState<ProjetoLivro | null>(null);
  const [removendo, setRemovendo] = useState(false);
  const livros = projeto.livros ?? [];
  const idsVinculados = new Set(livros.map(livro => livro.bibliotecaItemId));
  const livrosDisponiveis = state.bibliotecaItems.filter(livro =>
    livro.tipo === 'livro' && !livro.deletedAt && !idsVinculados.has(livro.id),
  );

  const desvincular = async () => {
    if (!livroParaRemover || removendo) return;
    setRemovendo(true);
    try {
      await dispatch({
        type: 'DELETE_PROJETO_LIVRO',
        payload: { projetoId: projeto.id, livroId: livroParaRemover.id },
      });
      setLivroParaRemover(null);
    } catch {
      // O contexto exibe o erro. Mantém a confirmação aberta para tentar novamente.
    } finally {
      setRemovendo(false);
    }
  };

  return (
    <Section
      title="Livros vinculados"
      action={livrosDisponiveis.length > 0 ? (
        <AppButton variant="secondary" size="sm" leftIcon={<Plus size={16} />} onClick={() => setEdicao({ livro: null })}>
          Vincular livro
        </AppButton>
      ) : undefined}
    >
      {livros.length === 0 ? (
        <Text variant="secondary">
          {livrosDisponiveis.length > 0 ? 'Nenhum livro vinculado.' : 'Cadastre um livro na Biblioteca para vinculá-lo ao projeto.'}
        </Text>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {livros.map(livro => {
            const leitura = [
              livro.totalPaginas != null && `${livro.totalPaginas} páginas`,
              livro.metaPaginasDia != null && `${livro.metaPaginasDia} páginas por dia`,
            ].filter(Boolean).join(' · ');
            return (
              <li key={livro.id} className="flex items-start gap-2 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 stack-xs">
                  <Text variant="itemTitle" as="h3" className="break-words">{livro.nome}</Text>
                  {leitura && <Text variant="meta">{leitura}</Text>}
                  {(livro.dataInicio || livro.dataFim) && (
                    <Text variant="meta">
                      {[
                        livro.dataInicio && `Início ${diaNumerico(livro.dataInicio)}`,
                        livro.dataFim && `Término ${diaNumerico(livro.dataFim)}`,
                      ].filter(Boolean).join(' · ')}
                    </Text>
                  )}
                </div>
                <MoreMenu
                  label={`Opções de ${livro.nome}`}
                  items={[
                    { id: 'edit', label: 'Editar leitura', onClick: () => setEdicao({ livro }) },
                    { id: 'remove', label: 'Desvincular', onClick: () => setLivroParaRemover(livro), tone: 'danger' },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}
      {edicao && (
        <ProjetoLivroForm
          projeto={projeto}
          livro={edicao.livro}
          livrosDisponiveis={livrosDisponiveis}
          onClose={() => setEdicao(null)}
          onSave={(livro, atualizarExistente) => dispatch({ type: 'SAVE_PROJETO_LIVRO', payload: livro, atualizarExistente })}
        />
      )}
      <ConfirmModal
        open={livroParaRemover != null}
        message={`Desvincular “${livroParaRemover?.nome ?? ''}” deste projeto? As metas e datas do vínculo serão removidas.`}
        confirmLabel={removendo ? 'Desvinculando…' : 'Desvincular'}
        cancelDisabled={removendo}
        confirmDisabled={removendo}
        onCancel={() => { if (!removendo) setLivroParaRemover(null); }}
        onConfirm={desvincular}
      />
    </Section>
  );
}

function ProjetoLivroForm({ projeto, livro, livrosDisponiveis, onClose, onSave }: {
  projeto: Projeto;
  livro: ProjetoLivro | null;
  livrosDisponiveis: BibliotecaItem[];
  onClose: () => void;
  onSave: (livro: ProjetoLivro, atualizarExistente: boolean) => Promise<void>;
}) {
  const id = useId();
  const [novoId] = useState(generateUUID);
  const [bibliotecaId, setBibliotecaId] = useState('');
  const [totalPaginas, setTotalPaginas] = useState(livro?.totalPaginas?.toString() ?? '');
  const [metaPaginasDia, setMetaPaginasDia] = useState(livro?.metaPaginasDia?.toString() ?? '');
  const [dataInicio, setDataInicio] = useState(livro?.dataInicio ?? '');
  const [dataFim, setDataFim] = useState(livro?.dataFim ?? '');
  const [salvando, setSalvando] = useState(false);
  const biblioteca = livrosDisponiveis.find(item => item.id === bibliotecaId);
  const livroSemVinculo = (selecionado: BibliotecaItem | undefined) => selecionado
    ? encontrarLivroDoProjeto((projeto.livros ?? []).filter(atual => !atual.bibliotecaItemId), { nome: selecionado.titulo })
    : null;
  const datasInvalidas = Boolean(dataInicio && dataFim && dataFim < dataInicio);
  const titulo = livro ? 'Editar leitura' : 'Vincular livro';

  const escolherLivro = (value: string) => {
    const selecionado = livrosDisponiveis.find(item => item.id === value);
    const existente = livroSemVinculo(selecionado);
    setBibliotecaId(value);
    setTotalPaginas((existente?.totalPaginas ?? selecionado?.totalPaginas)?.toString() ?? '');
    setMetaPaginasDia(existente?.metaPaginasDia?.toString() ?? '');
    setDataInicio(existente?.dataInicio ?? '');
    setDataFim(existente?.dataFim ?? '');
  };

  const salvar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nome = livro?.nome ?? biblioteca?.titulo;
    if (salvando || datasInvalidas || nome === undefined) return;
    const existente = livro ?? livroSemVinculo(biblioteca);
    setSalvando(true);
    try {
      await onSave({
        id: existente?.id ?? novoId,
        projetoId: projeto.id,
        userId: projeto.userId,
        nome: existente?.nome ?? nome,
        bibliotecaItemId: biblioteca?.id ?? existente?.bibliotecaItemId ?? null,
        createdAt: existente?.createdAt ?? new Date().toISOString(),
        totalPaginas: totalPaginas === '' ? null : Number(totalPaginas),
        metaPaginasDia: metaPaginasDia === '' ? null : Number(metaPaginasDia),
        dataInicio: dataInicio || null,
        dataFim: dataFim || null,
      }, existente != null);
      onClose();
    } catch {
      // O contexto exibe o erro. Conserva os campos preenchidos.
    } finally {
      setSalvando(false);
    }
  };

  const fechar = () => { if (!salvando) onClose(); };

  return (
    <Dialog open onClose={fechar} desktopMaxW="max-w-xl" ariaLabel={titulo} fitVisualViewport>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={salvar}>
        <OverlayHeader title={titulo} subtitle={livro?.nome ?? projeto.nome} onClose={fechar} />
        <OverlayBody className="stack-md">
          {!livro && (
            <TagSelect
              label="Livro da Biblioteca"
              values={bibliotecaId ? [bibliotecaId] : []}
              options={livrosDisponiveis.map(item => ({ value: item.id, label: item.titulo }))}
              onChange={values => escolherLivro(values[0] ?? '')}
              placeholder="Escolha um livro"
              maxSelections={1}
              searchable
              disabled={salvando}
            />
          )}
          <div className="grid-form">
            <FormField label="Quantidade de páginas" htmlFor={`${id}-total`}>
              <input id={`${id}-total`} className="input w-full" type="number" min={1} max={2147483647} step={1} value={totalPaginas} onChange={event => setTotalPaginas(event.target.value)} readOnly={salvando} />
            </FormField>
            <FormField label="Meta de páginas por dia" htmlFor={`${id}-meta`}>
              <input id={`${id}-meta`} className="input w-full" type="number" min={1} max={2147483647} step={1} value={metaPaginasDia} onChange={event => setMetaPaginasDia(event.target.value)} readOnly={salvando} />
            </FormField>
            <FormField label="Data de início" htmlFor={`${id}-inicio`}>
              <input id={`${id}-inicio`} className="input w-full" type="date" max="9999-12-31" value={dataInicio} onChange={event => setDataInicio(event.target.value)} readOnly={salvando} />
            </FormField>
            <FormField label="Data de término" htmlFor={`${id}-fim`} error={datasInvalidas ? 'O término deve ser no dia do início ou depois.' : undefined}>
              <input id={`${id}-fim`} className="input w-full" type="date" min={dataInicio || undefined} max="9999-12-31" value={dataFim} onChange={event => setDataFim(event.target.value)} readOnly={salvando} />
            </FormField>
          </div>
        </OverlayBody>
        <OverlayFooter>
          <AppButton variant="secondary" onClick={fechar} disabled={salvando} className="flex-1">Cancelar</AppButton>
          <AppButton variant="primary" type="submit" disabled={salvando || datasInvalidas || (!livro && !biblioteca)} className="flex-1">
            {salvando ? 'Salvando…' : 'Salvar'}
          </AppButton>
        </OverlayFooter>
      </form>
    </Dialog>
  );
}
