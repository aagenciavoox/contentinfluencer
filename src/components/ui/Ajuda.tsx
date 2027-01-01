import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as TeclaDoReact, type PointerEvent as PonteiroDoReact } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { CircleHelp } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Text } from './Text';

/**
 * Explicação curta no “?”. Abre ao clique (ou toque) e fecha no Escape ou fora.
 * Com `abrirAoPassar`, abre também ao passar o mouse; o clique deixa aberto.
 * Ao fechar pelo teclado (Escape), o foco retorna ao acionador.
 * O painel vai num portal para não ser cortado por tabela ou card com rolagem
 * e leva `data-ajuda` para quem fecha ao clicar fora reconhecer o painel.
 */
export function Ajuda({
  texto,
  titulo,
  itens,
  rotulo,
  alinhar = 'inicio',
  abrirAoPassar = false,
  acao,
  className,
}: {
  texto?: string;
  /** Título opcional no topo do painel de ajuda. */
  titulo?: string;
  /** Lista de frases separadas para ajuda estruturada (ex.: cálculo, herança e vigência). */
  itens?: readonly string[];
  /** Nome do controle para leitor de tela. Ex.: "Sobre Publicados". */
  rotulo: string;
  alinhar?: 'inicio' | 'fim';
  abrirAoPassar?: boolean;
  /** Link no fim do texto (ex.: abrir a tela onde o valor se ajusta). Tab no “?” aberto vai até ele. */
  acao?: { rotulo: string; para: string };
  className?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [ponto, setPonto] = useState<{ top: number; left: number; width: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLSpanElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  // Aberto pelo clique fica; aberto só pelo mouse fecha quando o mouse sai.
  const fixo = useRef(false);
  const fechar = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useId();
  const paragrafos = [
    ...(texto ? [texto] : []),
    ...(itens ?? []),
  ].filter(Boolean);

  const cancelarFechar = () => {
    if (fechar.current) clearTimeout(fechar.current);
    fechar.current = null;
  };
  const entrar = (event: PonteiroDoReact) => {
    if (!abrirAoPassar || event.pointerType !== 'mouse') return;
    cancelarFechar();
    setAberto(true);
  };
  const sair = (event: PonteiroDoReact) => {
    if (!abrirAoPassar || event.pointerType !== 'mouse' || fixo.current) return;
    cancelarFechar();
    fechar.current = setTimeout(() => setAberto(false), 200);
  };
  useEffect(() => () => cancelarFechar(), []);
  useEffect(() => {
    if (!aberto) fixo.current = false;
  }, [aberto]);

  const teclaNoBotao = (event: TeclaDoReact<HTMLButtonElement>) => {
    if (event.key === 'Tab' && !event.shiftKey && aberto && link.current) {
      event.preventDefault();
      link.current.focus();
    }
  };
  const teclaNoLink = (event: TeclaDoReact<HTMLAnchorElement>) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      if (!event.shiftKey) setAberto(false);
      botao.current?.focus();
    }
  };

  useLayoutEffect(() => {
    if (!aberto) return;
    const colocar = () => {
      const node = botao.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const margem = 8;
      const largura = Math.min(304, Math.max(160, window.innerWidth - margem * 2));
      const esquerda = alinhar === 'fim' ? rect.right - largura : rect.left;
      const maxLeft = Math.max(margem, window.innerWidth - largura - margem);
      const alturaPainel = painel.current?.getBoundingClientRect().height ?? 0;
      const espacoAbaixo = window.innerHeight - rect.bottom - margem;
      const espacoAcima = rect.top - margem;
      const abrirAcima = alturaPainel > 0 && espacoAbaixo < alturaPainel + 8 && espacoAcima > espacoAbaixo;
      const topBruto = abrirAcima ? rect.top - alturaPainel - 4 : rect.bottom + 4;
      const top = Math.max(margem, Math.min(topBruto, Math.max(margem, window.innerHeight - alturaPainel - margem)));
      setPonto({
        top,
        left: Math.max(margem, Math.min(esquerda, maxLeft)),
        width: largura,
      });
    };
    colocar();
    const raf = window.requestAnimationFrame(colocar);
    window.addEventListener('resize', colocar);
    window.addEventListener('scroll', colocar, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', colocar);
      window.removeEventListener('scroll', colocar, true);
    };
  }, [aberto, alinhar, paragrafos.length]);

  useEffect(() => {
    if (!aberto) return;
    const clique = (event: MouseEvent) => {
      const alvo = event.target as Node;
      if (botao.current?.contains(alvo) || painel.current?.contains(alvo)) return;
      setAberto(false);
    };
    const tecla = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setAberto(false);
        botao.current?.focus();
      }
    };
    document.addEventListener('mousedown', clique);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', clique);
      document.removeEventListener('keydown', tecla);
    };
  }, [aberto]);

  return (
    <>
      <button
        ref={botao}
        type="button"
        className={cn(
          'inline-flex h-11 w-11 -my-2.5 shrink-0 items-center justify-center rounded-full text-[var(--text-tertiary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
          className,
        )}
        aria-expanded={aberto}
        aria-controls={id}
        aria-label={rotulo}
        onClick={() => {
          cancelarFechar();
          // Aberto só pelo mouse: o clique fixa em vez de fechar.
          if (aberto && !fixo.current) {
            fixo.current = true;
            return;
          }
          fixo.current = !aberto;
          setAberto(!aberto);
        }}
        onKeyDown={teclaNoBotao}
        onPointerEnter={entrar}
        onPointerLeave={sair}
      >
        <CircleHelp className="h-4 w-4" aria-hidden />
      </button>
      {aberto && ponto
        ? createPortal(
            <span
              ref={painel}
              id={id}
              role="note"
              aria-label={rotulo}
              data-ajuda=""
              style={{
                position: 'fixed',
                top: ponto.top,
                left: ponto.left,
                width: ponto.width,
                maxWidth: 'calc(100vw - 16px)',
                maxHeight: 'calc(100dvh - 16px)',
              }}
              className="z-[220] flex flex-col gap-2 overflow-y-auto rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-left shadow-[var(--shadow-dropdown)]"
              onPointerEnter={entrar}
              onPointerLeave={sair}
            >
              {titulo ? (
                <Text variant="bodyStrong" as="span" className="text-[var(--text-primary)]">
                  {titulo}
                </Text>
              ) : null}
              {paragrafos.map((paragrafo, index) => (
                <Text key={`${index}-${paragrafo}`} variant="secondary" as="span" className="text-[var(--text-secondary)]">
                  {paragrafo}
                </Text>
              ))}
              {acao ? (
                <Link
                  ref={link}
                  to={acao.para}
                  className="t-body-strong w-fit rounded-[var(--radius-input)] text-[var(--brand-accent-text)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                  onClick={() => {
                    setAberto(false);
                    botao.current?.focus();
                  }}
                  onKeyDown={teclaNoLink}
                >
                  {acao.rotulo}
                </Link>
              ) : null}
            </span>,
            document.body,
          )
        : null}
    </>
  );
}
