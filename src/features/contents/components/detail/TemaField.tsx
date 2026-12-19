import { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { TagSelect, type TagSelectProps } from '../../../../components/ui/TagSelect';
import { Text } from '../../../../components/ui/Text';
import { useAppContext } from '../../../../context/AppContext';
import { useAuth } from '../../../../context/AuthContext';
import { sincronizarTemasDoRoteiro, temasSemelhantes } from '../../lib/temas';
import {
  sugerirTemasDasObras,
  type SugestaoTemaObra,
} from '../../../library/lib/sugestoesObra';
import { generateUUID } from '../../../../utils/uuid';

interface TemaFieldProps {
  temaIds?: readonly string[] | null;
  onChange: (temaIds: string[]) => void;
  selectProps?: Pick<TagSelectProps, 'hideLabel' | 'placeholder' | 'controlClassName' | 'leadingIcon'>;
  /** Sugestões prontas vindas das obras vinculadas (gêneros/tags). Nunca copiadas automaticamente. */
  sugestoesDaObra?: readonly SugestaoTemaObra[];
  /** Alternativa: IDs de obras vinculadas para derivar sugestões diretamente do estado da biblioteca. */
  linkedObraIds?: readonly string[];
}

export function TemaField({
  temaIds,
  onChange,
  selectProps,
  sugestoesDaObra,
  linkedObraIds,
}: TemaFieldProps) {
  const { state, dispatch } = useAppContext();
  const { user } = useAuth();
  const [typedQuery, setTypedQuery] = useState('');
  const selecionados = temaIds ?? [];
  const nomes = selecionados.map(id => state.temas.find(tema => tema.id === id)?.nome ?? id);

  const semelhantes = useMemo(() => {
    const q = typedQuery.trim();
    if (q.length < 2) return [];
    return temasSemelhantes(q, state.temas)
      .filter(item => !selecionados.includes(item.tema.id))
      .slice(0, 3);
  }, [typedQuery, state.temas, selecionados]);

  const sugestoesResolvidas = useMemo(() => {
    if (sugestoesDaObra) return sugestoesDaObra;
    if (!linkedObraIds || linkedObraIds.length === 0) return [];
    const generoNomePorId = new Map((state.bibliotecaGeneros ?? []).map(g => [g.id, g.nome]));
    const obras = state.bibliotecaItems
      .filter(item => !item.deletedAt && linkedObraIds.includes(item.id))
      .map(item => ({
        id: item.id,
        titulo: item.titulo,
        generos: (item.generoIds ?? [])
          .map(id => generoNomePorId.get(id))
          .filter((nome): nome is string => Boolean(nome)),
        ficha: item.ficha ?? null,
      }));
    return sugerirTemasDasObras(obras, state.temas, selecionados);
  }, [sugestoesDaObra, linkedObraIds, state.bibliotecaItems, state.bibliotecaGeneros, state.temas, selecionados]);

  async function aplicar(next: string[]) {
    const result = sincronizarTemasDoRoteiro(state.temas, next, {
      userId: user?.id ?? '',
      now: new Date().toISOString(),
      novoId: generateUUID,
    }, selecionados);
    for (const tema of result.criados) {
      await dispatch({ type: 'ADD_TEMA', payload: tema }, { silent: true });
    }
    onChange(result.temaIds);
    setTypedQuery('');
  }

  function adicionarExistente(nomeTema: string) {
    if (nomes.some(n => n.toLocaleLowerCase('pt-BR') === nomeTema.toLocaleLowerCase('pt-BR'))) {
      setTypedQuery('');
      return;
    }
    void aplicar([...nomes, nomeTema]);
  }

  return (
    <div
      className="stack-xs"
      onInput={event => {
        const target = event.target as HTMLInputElement | null;
        if (target && target.tagName === 'INPUT') {
          setTypedQuery(target.value);
        }
      }}
    >
      <TagSelect
        id="roteiro-temas"
        label="Temas"
        hint="Um rótulo leve, como Halloween. Não é uma série."
        creatable
        values={nomes}
        options={[...state.temas]
          .sort((left, right) => left.nome.localeCompare(right.nome, 'pt-BR'))
          .map(tema => ({ value: tema.nome, label: tema.nome }))}
        placeholder="Adicionar tema"
        {...selectProps}
        onChange={next => {
          void aplicar(next);
        }}
      />

      {semelhantes.length > 0 ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-hover)] px-2.5 py-1.5"
        >
          <Text variant="meta" as="span" className="text-[var(--text-secondary)]">
            Já existe parecido:
          </Text>
          {semelhantes.map(item => (
            <button
              key={item.tema.id}
              type="button"
              onClick={() => adicionarExistente(item.tema.nome)}
              className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 t-meta text-[var(--text-primary)] transition-colors hover:border-[var(--brand-accent)] hover:text-[var(--brand-accent-text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <span>{item.tema.nome}</span>
              <span className="text-[var(--text-tertiary)]">
                ({item.motivo === 'plural' ? 'plural' : item.motivo === 'exato' ? 'igual' : 'parecido'})
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {sugestoesResolvidas.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="inline-flex items-center gap-1 t-meta text-[var(--text-tertiary)]">
            <Sparkles className="h-3 w-3" aria-hidden />
            Da obra:
          </span>
          {sugestoesResolvidas.slice(0, 6).map(sugestao => (
            <button
              key={`${sugestao.origemObraTitulo}:${sugestao.label}`}
              type="button"
              title={`Sugestão de "${sugestao.origemObraTitulo}"`}
              onClick={() => adicionarExistente(sugestao.label)}
              className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-dashed border-[var(--border-color)] bg-transparent px-2 py-0.5 t-meta text-[var(--text-secondary)] transition-colors hover:border-[var(--brand-accent)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              + {sugestao.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
