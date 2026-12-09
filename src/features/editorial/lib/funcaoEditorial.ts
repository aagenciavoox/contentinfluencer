import type { FuncaoEditorial } from '../../../lib/databaseTypes.ts';

/** Módulo folha: quem só precisa reconhecer uma função não puxa a herança da série. */
export const FUNCOES: FuncaoEditorial[] = [
  'atrair',
  'converter',
  'aprofundar',
  'comunidade',
  'acao',
  'reter',
];

export function isFuncaoEditorial(value: unknown): value is FuncaoEditorial {
  return typeof value === 'string' && (FUNCOES as readonly string[]).includes(value);
}
