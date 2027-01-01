import { supabase } from '../../../lib/supabase';
import { currentUserId } from '../../../lib/db/helpers';
import type { CategoriaTema } from './diversidadeTematica';

export const categoriasTema: ReadonlyArray<{value: CategoriaTema; label: string}> = [
  { value: 'autor', label: 'Autor' },
  { value: 'livro', label: 'Livro' },
  { value: 'saga', label: 'Saga' },
  { value: 'universo', label: 'Universo' },
  { value: 'personagem', label: 'Personagem' },
  { value: 'genero', label: 'Gênero' },
  { value: 'subgenero', label: 'Subgênero' },
  { value: 'comportamento', label: 'Comportamento' },
  { value: 'jogo', label: 'Jogo' },
  { value: 'filme', label: 'Filme' },
  { value: 'serie_audiovisual', label: 'Série audiovisual' },
  { value: 'anime', label: 'Anime' },
  { value: 'evento', label: 'Evento' },
  { value: 'outro', label: 'Outro' },
];
export interface MetaTema { categoria: CategoriaTema | null; sinonimos: string[]; bibliotecaItemId: string | null }
export const categoriaTemaLabel = (categoria?: CategoriaTema | null) =>
  categoriasTema.find(c => c.value === categoria)?.label ?? 'Não informada';
export const chaveBuscaTema = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR');
export async function carregarMetasTemas(): Promise<Record<string, MetaTema>> {
  if (!supabase) return {};
  const uid = await currentUserId();
  if (!uid) return {};
  const resultado: Record<string, MetaTema> = {};
  const tamanho = 500;
  for (let inicio = 0; ; inicio += tamanho) {
    const { data, error } = await supabase.from('temas').select('id,categoria,sinonimos,biblioteca_item_id').eq('user_id', uid).order('id').range(inicio, inicio + tamanho - 1);
    if (error) throw new Error(error.message);
    for (const t of data ?? []) {
      resultado[String(t.id)] = {
        categoria: categoriasTema.some(c => c.value === t.categoria) ? t.categoria as CategoriaTema : null,
        sinonimos: Array.isArray(t.sinonimos) ? t.sinonimos.filter((s: unknown): s is string => typeof s === 'string') : [],
        bibliotecaItemId: typeof t.biblioteca_item_id === 'string' ? t.biblioteca_item_id : null,
      };
    }
    if (!data || data.length < tamanho) break;
  }
  return resultado;
}

export const EVENTO_TEMA_ABRIR = 'criaki:editorial:tema:abrir';
export const EVENTO_TEMA_ATUALIZAR = 'criaki:editorial:tema:atualizar';
export function abrirTemaEditorial(id: string) {
  window.dispatchEvent(new CustomEvent(EVENTO_TEMA_ABRIR, { detail: id }));
}
export function atualizarTemasEditorial() {
  window.dispatchEvent(new Event(EVENTO_TEMA_ATUALIZAR));
}
