import { useId } from 'react';
import { SelectField } from '../../../../components/ui/SelectField';
import { Text } from '../../../../components/ui/Text';
import { OPCOES_UNIDADE, unidadeDaMeta, type UnidadeDaMeta } from '../../lib/metaDaOnda';
import { ehErroDaRegraDeOuro } from '../../lib/regraDeOuro';
import { AjudaDaRegraDeOuro } from '../AjudaDaRegraDeOuro';
import { CAMPO } from './campos';

export const UNIDADES = OPCOES_UNIDADE;

function dicaDaUnidade(unidade: UnidadeDaMeta): string | null {
  if (unidade === 'quinzena') return 'Ciclos de 14 dias a partir da data de início. Sem data, começam na segunda da semana em que você ativa a meta.';
  if (unidade === 'bimestre') return 'Blocos fechados: jan–fev, mar–abr, mai–jun, jul–ago, set–out, nov–dez.';
  if (unidade === 'trimestre') return 'Blocos fechados: jan–mar, abr–jun, jul–set, out–dez.';
  if (unidade === 'semestre') return 'Blocos fechados: jan–jun e jul–dez.';
  return null;
}

function Marca({ obrigatoria }: { obrigatoria: boolean }) {
  if (!obrigatoria) return null;
  return <span className="text-[var(--brand-accent-text)]"> *</span>;
}

/** Quantidade (ou faixa mínimo/meta/máximo), período e início da meta: Continuidade, séries e chip de frequência. */
export function CamposDaMeta({
  minimo,
  vezes,
  maximo,
  unidade,
  inicio,
  onMinimo,
  onVezes,
  onMaximo,
  onUnidade,
  onInicio,
  idPrefix,
  erros,
  mostrarLegenda = false,
  linkDaRegraDeOuro = false,
}: {
  minimo?: string;
  vezes: string;
  maximo?: string;
  unidade: UnidadeDaMeta;
  inicio: string;
  onMinimo?: (valor: string) => void;
  onVezes: (valor: string) => void;
  onMaximo?: (valor: string) => void;
  onUnidade: (valor: UnidadeDaMeta) => void;
  onInicio: (valor: string) => void;
  /** Prefixo dos ids, para o salvar focar o primeiro campo com erro. */
  idPrefix?: string;
  erros?: { minimo?: string; quantidade?: string; maximo?: string; periodo?: string; inicio?: string };
  /** Mostra "* Campo obrigatório" quando a data de início é exigida. */
  mostrarLegenda?: boolean;
  /** No “?” do erro da Regra de Ouro, mostra o link para a Rotina de criação. */
  linkDaRegraDeOuro?: boolean;
}) {
  const gerado = useId();
  const base = idPrefix ?? gerado;
  const minimoId = `${base}-minimo`;
  const quantidadeId = `${base}-quantidade`;
  const maximoId = `${base}-maximo`;
  const periodoId = `${base}-periodo`;
  const inicioId = `${base}-inicio`;
  const dica = dicaDaUnidade(unidade);
  const usaFaixa = Boolean(onMinimo || onMaximo);
  const temAlgumValor = Boolean((minimo?.trim() ?? '') || vezes.trim() || (maximo?.trim() ?? ''));
  return (
    <div className="stack-xs">
      <div className="grid-form">
        {onMinimo ? (
          <div className="flex flex-col gap-1">
            <label className="flex flex-col gap-1" htmlFor={minimoId}>
              <Text variant="meta" as="span">
                Mínimo
                <span className="font-normal text-[var(--text-tertiary)]"> (opcional)</span>
              </Text>
              <input
                id={minimoId}
                type="text"
                inputMode="numeric"
                aria-label="Mínimo"
                aria-invalid={erros?.minimo ? true : undefined}
                aria-describedby={erros?.minimo ? `${minimoId}-erro` : undefined}
                className={CAMPO}
                style={erros?.minimo ? { borderColor: 'var(--danger)' } : undefined}
                value={minimo ?? ''}
                onChange={event => onMinimo(event.target.value.slice(0, 4))}
              />
            </label>
            {erros?.minimo ? (
              <span className="flex items-center gap-1">
                <Text id={`${minimoId}-erro`} variant="meta" as="span" className="texto-erro">{erros.minimo}</Text>
                {ehErroDaRegraDeOuro(erros.minimo) ? <AjudaDaRegraDeOuro comLink={linkDaRegraDeOuro} /> : null}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1" htmlFor={quantidadeId}>
            <Text variant="meta" as="span">
              {usaFaixa ? 'Meta' : 'Quantidade'}
              {!usaFaixa && vezes.trim() !== '' ? <Marca obrigatoria /> : null}
              {usaFaixa ? <span className="font-normal text-[var(--text-tertiary)]"> (opcional)</span> : null}
            </Text>
            <input
              id={quantidadeId}
              type="text"
              inputMode="numeric"
              aria-label={usaFaixa ? 'Meta' : 'Quantidade'}
              aria-invalid={erros?.quantidade ? true : undefined}
              aria-describedby={erros?.quantidade ? `${quantidadeId}-erro` : undefined}
              className={CAMPO}
              style={erros?.quantidade ? { borderColor: 'var(--danger)' } : undefined}
              value={vezes}
              onChange={event => onVezes(event.target.value.slice(0, 4))}
            />
          </label>
          {erros?.quantidade ? (
            <span className="flex items-center gap-1">
              <Text id={`${quantidadeId}-erro`} variant="meta" as="span" className="texto-erro">{erros.quantidade}</Text>
              {ehErroDaRegraDeOuro(erros.quantidade) ? <AjudaDaRegraDeOuro comLink={linkDaRegraDeOuro} /> : null}
            </span>
          ) : null}
        </div>

        {onMaximo ? (
          <div className="flex flex-col gap-1">
            <label className="flex flex-col gap-1" htmlFor={maximoId}>
              <Text variant="meta" as="span">
                Máximo
                <span className="font-normal text-[var(--text-tertiary)]"> (opcional)</span>
              </Text>
              <input
                id={maximoId}
                type="text"
                inputMode="numeric"
                aria-label="Máximo"
                aria-invalid={erros?.maximo ? true : undefined}
                aria-describedby={erros?.maximo ? `${maximoId}-erro` : undefined}
                className={CAMPO}
                style={erros?.maximo ? { borderColor: 'var(--danger)' } : undefined}
                value={maximo ?? ''}
                onChange={event => onMaximo(event.target.value.slice(0, 4))}
              />
            </label>
            {erros?.maximo ? (
              <Text id={`${maximoId}-erro`} variant="meta" as="span" className="texto-erro">{erros.maximo}</Text>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-1">
          <label htmlFor={periodoId}>
            <Text variant="meta" as="span">
              Período
              {temAlgumValor ? <Marca obrigatoria /> : null}
            </Text>
          </label>
          <SelectField
            id={periodoId}
            block
            ariaLabel="Período"
            describedBy={erros?.periodo ? `${periodoId}-erro` : undefined}
            value={unidade}
            onChange={valor => onUnidade(unidadeDaMeta(valor))}
            options={UNIDADES}
            className={erros?.periodo ? 'border-[var(--danger)]' : undefined}
          />
          {dica ? <Text variant="meta" as="span">{dica}</Text> : null}
          {erros?.periodo ? <Text id={`${periodoId}-erro`} variant="meta" as="span" className="texto-erro">{erros.periodo}</Text> : null}
        </div>
        <label className="flex flex-col gap-1" htmlFor={inicioId}>
          <Text variant="meta" as="span">
            Data de início
            <span className="font-normal text-[var(--text-tertiary)]"> (opcional)</span>
          </Text>
          <input
            id={inicioId}
            type="date"
            aria-label="Data de início"
            aria-invalid={erros?.inicio ? true : undefined}
            aria-describedby={erros?.inicio ? `${inicioId}-erro` : undefined}
            className={CAMPO}
            style={erros?.inicio ? { borderColor: 'var(--danger)' } : undefined}
            value={inicio}
            onChange={event => onInicio(event.target.value)}
          />
          {erros?.inicio ? <Text id={`${inicioId}-erro`} variant="meta" as="span" className="texto-erro">{erros.inicio}</Text> : null}
        </label>
      </div>
      {mostrarLegenda && temAlgumValor ? (
        <Text variant="meta" as="p">
          <span className="text-[var(--brand-accent-text)]">*</span> Campo obrigatório
        </Text>
      ) : null}
    </div>
  );
}
