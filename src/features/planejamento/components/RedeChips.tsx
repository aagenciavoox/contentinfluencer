import type {ReactNode} from 'react';
import {RedeIcon} from '../../../components/ui/PlatformIcons';
import type {Platform} from '../../../lib/databaseTypes';
import {cn} from '../../../lib/utils';
import {REDE_ROTULO, redeDaConta, rotuloCurtoConta, type RedeDoFiltro} from '../../contas/lib/contas';
import {alternarRedeNoFoco, compararExibicaoRede, grupoVisualDaRede} from '../lib/redesPostIt';

export interface RedeChipsProps {
  value: readonly RedeDoFiltro[];
  onChange: (redes: RedeDoFiltro[]) => void;
  platforms?: readonly Platform[];
}

function nomeDaRede(rede: string): string | null {
  if (rede === 'instagram' || rede === 'tiktok' || rede === 'youtube' || rede === 'blog' || rede === 'outra') {
    return REDE_ROTULO[rede];
  }
  return null;
}

/** Com uma conta na rede, o ícone já identifica a plataforma: usa o rótulo curto do formato. */
function rotuloDoChip(
  conta: Parameters<typeof rotuloCurtoConta>[0],
  rede: string,
  unica: boolean,
  sufixo?: string,
  rotuloCurtoUnico?: string,
): string {
  if (unica && rotuloCurtoUnico) return rotuloCurtoUnico;
  const curto = rotuloCurtoConta(conta);
  const base = unica && curto.startsWith('@') ? (nomeDaRede(rede) ?? conta.nome.trim()) : curto;
  return sufixo ? `${base} · ${sufixo}` : base;
}

const VARIANTES_POR_REDE: Partial<Record<string, Array<{rede: RedeDoFiltro; sufixo: string; rotuloUnico: string}>>> = {
  youtube: [
    {rede: 'youtube-shorts', sufixo: 'Shorts', rotuloUnico: 'Shorts'},
    {rede: 'youtube', sufixo: 'Vídeo longo', rotuloUnico: 'YouTube longo'},
  ],
  instagram: [
    {rede: 'instagram-video', sufixo: 'Reels', rotuloUnico: 'Reels'},
    {rede: 'instagram-carrossel', sufixo: 'Carrossel', rotuloUnico: 'Carrossel'},
  ],
};

const chipClass = (active: boolean) => cn(
  'filter-chip min-h-10 pointer-coarse:min-h-11 inline-flex w-full items-center justify-center gap-1.5 px-3 py-1.5 t-secondary',
  active && 'filter-chip-active',
);

function gridColsPara(quantidade: number): string {
  if (quantidade <= 1) return 'grid-cols-1';
  if (quantidade === 2) return 'grid-cols-2';
  return 'grid-cols-2 sm:grid-cols-3';
}

function ChipsEmBlocos({
  chips,
  rotulo,
}: {
  chips: ReadonlyArray<{destino: RedeDoFiltro; node: ReactNode}>;
  rotulo: string;
}) {
  const ordenados = [...chips].sort((a, b) => compararExibicaoRede(a.destino, b.destino));
  const curtos = ordenados.filter(chip => grupoVisualDaRede(chip.destino) === 0);
  const outros = ordenados.filter(chip => grupoVisualDaRede(chip.destino) !== 0);
  const linhas = [curtos, outros].filter(linha => linha.length > 0);

  return (
    <div role="group" aria-label={rotulo} className="stack-xs">
      {linhas.map((linha, indice) => (
        <div key={linha[0]?.destino ?? indice} className={cn('grid gap-2', gridColsPara(linha.length))}>
          {linha.map(chip => chip.node)}
        </div>
      ))}
    </div>
  );
}

/**
 * Chips de seleção de contas de publicação para post-its e temporadas.
 * A fileira fica fixa: Reels, TikTok e Shorts, depois o YouTube longo e o carrossel.
 * Uma conta só na rede aparece pelo nome da rede; o @ entra quando há outra conta para distinguir.
 */
export function RedeChips({value, onChange, platforms = []}: RedeChipsProps) {
  const ativas = platforms.filter(p => p.ativo);

  if (ativas.length > 0) {
    const redeDa = (conta: (typeof ativas)[number]) => redeDaConta(conta) ?? (conta.nome.toLowerCase().includes('instagram') ? 'instagram' : conta.nome.toLowerCase().includes('tiktok') ? 'tiktok' : conta.nome.toLowerCase().includes('youtube') ? 'youtube' : 'outra');
    const quantas = new Map<string, number>();
    for (const conta of ativas) {
      const rede = redeDa(conta);
      quantas.set(rede, (quantas.get(rede) ?? 0) + 1);
    }
    const chips = ativas.flatMap(conta => {
      const rede = redeDa(conta);
      const unica = (quantas.get(rede) ?? 0) <= 1;
      const variantes = VARIANTES_POR_REDE[rede];
      if (variantes) {
        return variantes.map(({rede: destino, sufixo, rotuloUnico}) => ({
          destino,
          node: (
            <button
              key={`${conta.id}-${destino}`}
              type="button"
              aria-pressed={value.includes(destino)}
              onClick={() => onChange(alternarRedeNoFoco(value, destino))}
              className={chipClass(value.includes(destino))}
            >
              <RedeIcon rede={destino} className="h-4 w-4 shrink-0" />
              <span>{rotuloDoChip(conta, rede, unica, sufixo, rotuloUnico)}</span>
            </button>
          ),
        }));
      }
      const destino = rede as RedeDoFiltro;
      return [{
        destino,
        node: (
          <button
            key={conta.id}
            type="button"
            aria-pressed={value.includes(destino)}
            onClick={() => onChange(alternarRedeNoFoco(value, destino))}
            className={chipClass(value.includes(destino))}
          >
            <RedeIcon rede={destino} className="h-4 w-4 shrink-0" />
            <span>{rotuloDoChip(conta, rede, unica)}</span>
          </button>
        ),
      }];
    });

    return <ChipsEmBlocos chips={chips} rotulo="Redes" />;
  }

  const redesPadrao: Array<{destino: RedeDoFiltro; label: string}> = [
    {destino: 'instagram-video', label: 'Reels'},
    {destino: 'tiktok', label: 'TikTok'},
    {destino: 'youtube-shorts', label: 'Shorts'},
    {destino: 'youtube', label: 'YouTube longo'},
    {destino: 'instagram-carrossel', label: 'Carrossel'},
  ];

  return (
    <ChipsEmBlocos
      rotulo="Redes sociais"
      chips={redesPadrao.map(({destino: rede, label}) => {
        const active = value.includes(rede);
        return {
          destino: rede,
          node: (
            <button
              key={rede}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(alternarRedeNoFoco(value, rede))}
              className={chipClass(active)}
            >
              <RedeIcon rede={rede} className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ),
        };
      })}
    />
  );
}
