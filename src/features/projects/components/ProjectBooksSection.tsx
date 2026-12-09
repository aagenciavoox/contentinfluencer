import { useId, useMemo, useState } from 'react';
import { BookOpen, Calendar, Check, ExternalLink, Plus, Trash2 } from 'lucide-react';
import type { AgendaItem, BibliotecaItem, Projeto, ProjetoLivro } from '../../../lib/databaseTypes';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PropertyDatePicker } from '../../../components/ui/PropertyDatePicker';
import { SelectField } from '../../../components/ui/SelectField';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { dia } from '../../../lib/dates';
import { generateUUID } from '../../../utils/uuid';
import { isPeriodoLeitura, novoLivroDaBiblioteca } from '../lib/agendaEventos';
import {
  aplicarAtualizacaoProgresso,
  calcularLidoHoje,
  calcularMetaLeitura,
  dataFimParaDias,
  formatarUnidadeMeta,
  hojeIso,
  normalizarProgressoLivro,
  somarDiasIso,
  type ModoProgressoLeitura,
} from '../../library/lib/readingGoal';

interface ProjectBooksSectionProps {
  projeto: Projeto;
  agendaItems?: AgendaItem[];
  bibliotecaItems: BibliotecaItem[];
  userId: string;
  onSaveProjectBook: (livro: ProjetoLivro, livroBibliotecaNovo?: BibliotecaItem) => void;
  onDeleteProjectBook: (livroId: string) => void;
  onUpdateBookProgress: (
    book: BibliotecaItem,
    patch: { paginasLidas: number | null; totalPaginas: number | null; percentualLido: number | null },
  ) => void;
  onOpenBook: (bookId: string) => void;
}

function badgeEstado(estado: NonNullable<ReturnType<typeof calcularMetaLeitura>>['estado']) {
  if (estado === 'concluido') return { label: 'Concluído', variant: 'success' as const };
  if (estado === 'agendado') return { label: 'Agendado', variant: 'neutral' as const };
  if (estado === 'adiantado') return { label: 'Adiantado', variant: 'success' as const };
  if (estado === 'no_prazo') return { label: 'No ritmo', variant: 'neutral' as const };
  if (estado === 'ritmo_ajustado') return { label: 'Ritmo ajustado', variant: 'warning' as const };
  if (estado === 'vencido') return { label: 'Prazo vencido', variant: 'warning' as const };
  return null;
}

export function ProjectBooksSection({
  projeto,
  agendaItems = [],
  bibliotecaItems,
  userId,
  onSaveProjectBook,
  onDeleteProjectBook,
  onUpdateBookProgress,
  onOpenBook,
}: ProjectBooksSectionProps) {
  const selectBookId = useId();
  const newBookNameId = useId();
  const newBookPagesId = useId();
  const addDaysId = useId();

  const hoje = hojeIso();
  const livrosDoProjeto = projeto.livros ?? [];
  const temMultiplosLivros = livrosDoProjeto.length > 1;

  const periodoCalendarioPorLivroId = useMemo(() => {
    const map = new Map<string, { inicio: string; fim: string }>();
    for (const ev of agendaItems) {
      if (!isPeriodoLeitura(ev.tipo) || !ev.projetoLivroId) continue;
      const inicio = ev.date.slice(0, 10);
      const fim = (ev.dateEnd || ev.date).slice(0, 10);
      map.set(ev.projetoLivroId, { inicio, fim });
    }
    return map;
  }, [agendaItems]);

  const datasEfetivasDoLivro = (pl: ProjetoLivro) => {
    const doCalendario = periodoCalendarioPorLivroId.get(pl.id);
    const inicio = pl.dataInicioMeta?.slice(0, 10) ?? pl.dataInicio?.slice(0, 10) ?? doCalendario?.inicio ?? null;
    const fim = pl.dataFimMeta?.slice(0, 10) ?? pl.dataFim?.slice(0, 10) ?? doCalendario?.fim ?? null;
    return { inicio, fim };
  };

  /** Sugere o dia seguinte ao término do último livro do projeto, para alinhar períodos no calendário. */
  const sugerirDataInicioProximoLivro = () => {
    const fins = livrosDoProjeto
      .map(pl => datasEfetivasDoLivro(pl).fim)
      .filter((d): d is string => Boolean(d))
      .sort();
    if (fins.length > 0) return somarDiasIso(fins[fins.length - 1], 1);
    return projeto.dataInicio?.slice(0, 10) ?? hoje;
  };

  const livrosBiblioteca = useMemo(
    () => bibliotecaItems.filter(item => item.tipo === 'livro' && !item.deletedAt),
    [bibliotecaItems],
  );

  const bibliotecaPorId = useMemo(
    () => new Map(livrosBiblioteca.map(item => [item.id, item])),
    [livrosBiblioteca],
  );

  const disponiveisParaVincular = useMemo(() => {
    const jaVinculados = new Set(livrosDoProjeto.map(l => l.bibliotecaItemId).filter(Boolean));
    return livrosBiblioteca.filter(item => !jaVinculados.has(item.id));
  }, [livrosBiblioteca, livrosDoProjeto]);

  // Estado do formulário "Vincular livro"
  const [adicionando, setAdicionando] = useState(false);
  const [escolhaLivro, setEscolhaLivro] = useState<string>('');
  const [nomeNovoLivro, setNomeNovoLivro] = useState('');
  const [totalPaginasNovo, setTotalPaginasNovo] = useState('');
  const [temPrazoNovo, setTemPrazoNovo] = useState(Boolean(projeto.dataFim) || livrosDoProjeto.length >= 1);
  const [modoPrazoNovo, setModoPrazoNovo] = useState<'dias' | 'data'>('data');
  const [dataInicioNovo, setDataInicioNovo] = useState(hoje);
  const [diasNovo, setDiasNovo] = useState('14');
  const [dataFimNovo, setDataFimNovo] = useState(projeto.dataFim?.slice(0, 10) ?? dataFimParaDias(14, hoje));

  // Estado de edição inline de progresso ou prazo em um card específico
  const [editProgressId, setEditProgressId] = useState<string | null>(null);
  const [modoEntrada, setModoEntrada] = useState<ModoProgressoLeitura>('paginas');
  const [valorInput, setValorInput] = useState('');
  const [totalInput, setTotalInput] = useState('');

  const [editMetaId, setEditMetaId] = useState<string | null>(null);
  const [modoPrazoEdit, setModoPrazoEdit] = useState<'dias' | 'data'>('data');
  const [dataInicioEdit, setDataInicioEdit] = useState(hoje);
  const [diasEdit, setDiasEdit] = useState('14');
  const [dataFimEdit, setDataFimEdit] = useState('');

  const abrirAdicionar = () => {
    const inicioSugerido = sugerirDataInicioProximoLivro();
    const fimProjeto = projeto.dataFim?.slice(0, 10) ?? null;
    const fimSugerido =
      fimProjeto && fimProjeto >= inicioSugerido
        ? fimProjeto
        : dataFimParaDias(14, inicioSugerido);
    // Com mais de 1 livro no projeto, o período (início e término) já abre ligado para posicionar no calendário.
    const exigirPeriodo = livrosDoProjeto.length >= 1 || Boolean(fimProjeto);
    setEscolhaLivro(disponiveisParaVincular[0]?.id ?? 'novo');
    setNomeNovoLivro('');
    setTotalPaginasNovo('');
    setTemPrazoNovo(exigirPeriodo);
    setModoPrazoNovo('data');
    setDataInicioNovo(inicioSugerido);
    setDiasNovo('14');
    setDataFimNovo(fimSugerido);
    setAdicionando(true);
  };

  const mudarInicioNovo = (valor: string) => {
    setDataInicioNovo(valor);
    if (valor && (!dataFimNovo || dataFimNovo < valor)) {
      setDataFimNovo(valor);
    }
  };

  const salvarNovoVinculo = () => {
    const agora = new Date().toISOString();
    const precisaPeriodo = livrosDoProjeto.length >= 1 || temPrazoNovo;
    const inicioMeta = precisaPeriodo ? (dataInicioNovo || hoje) : null;
    const fimCalculado = precisaPeriodo
      ? modoPrazoNovo === 'dias'
        ? dataFimParaDias(Math.max(1, Number(diasNovo) || 1), inicioMeta!)
        : (dataFimNovo || inicioMeta!)
      : null;
    const dataFimMeta = fimCalculado && inicioMeta && fimCalculado < inicioMeta ? inicioMeta : fimCalculado;

    if (escolhaLivro === 'novo') {
      const titulo = nomeNovoLivro.trim();
      if (!titulo) return;
      const total = totalPaginasNovo.trim() ? Math.max(1, Math.round(Number(totalPaginasNovo) || 0)) : null;
      const novoLivroBib: BibliotecaItem = {
        ...novoLivroDaBiblioteca(titulo, userId, agora, generateUUID()),
        totalPaginas: total,
      };
      const vinculo: ProjetoLivro = {
        id: generateUUID(),
        projetoId: projeto.id,
        userId,
        nome: titulo,
        bibliotecaItemId: novoLivroBib.id,
        dataInicioMeta: dataFimMeta ? inicioMeta : null,
        dataFimMeta,
        progressoInicial: dataFimMeta ? 0 : null,
        createdAt: agora,
      };
      onSaveProjectBook(vinculo, novoLivroBib);
      setAdicionando(false);
      return;
    }

    const livroBib = bibliotecaPorId.get(escolhaLivro);
    if (!livroBib) return;
    const prog = normalizarProgressoLivro({
      status: livroBib.status,
      paginasLidas: livroBib.paginasLidas,
      totalPaginas: livroBib.totalPaginas,
      percentualLido: livroBib.percentualLido,
    });
    const vinculo: ProjetoLivro = {
      id: generateUUID(),
      projetoId: projeto.id,
      userId,
      nome: livroBib.titulo,
      bibliotecaItemId: livroBib.id,
      dataInicioMeta: dataFimMeta ? inicioMeta : null,
      dataFimMeta,
      progressoInicial: dataFimMeta ? (prog.modo === 'indefinido' ? 0 : prog.atual) : null,
      createdAt: agora,
    };
    onSaveProjectBook(vinculo);
    setAdicionando(false);
  };

  const abrirEditorProgresso = (pl: ProjetoLivro, book: BibliotecaItem) => {
    const prog = normalizarProgressoLivro({
      status: book.status,
      paginasLidas: book.paginasLidas,
      totalPaginas: book.totalPaginas,
      percentualLido: book.percentualLido,
    });
    const modo: ModoProgressoLeitura =
      book.totalPaginas && book.totalPaginas > 0
        ? 'paginas'
        : prog.modo === 'percentual'
          ? 'percentual'
          : 'paginas';
    setModoEntrada(modo);
    setValorInput(
      modo === 'percentual'
        ? String(prog.percentual ?? 0)
        : String(prog.modo === 'paginas' ? prog.atual : (book.paginasLidas ?? 0)),
    );
    setTotalInput(book.totalPaginas ? String(book.totalPaginas) : '');
    setEditMetaId(null);
    setEditProgressId(pl.id);
  };

  const salvarProgressoDoCard = (book: BibliotecaItem) => {
    const totalParsed = totalInput.trim() === '' ? (book.totalPaginas ?? null) : Math.max(1, Math.round(Number(totalInput) || 0));
    const totalSeguro = totalParsed && totalParsed > 0 ? totalParsed : null;
    const valorNum = Number(valorInput);
    const patch = aplicarAtualizacaoProgresso({
      modoEntrada,
      valor: Number.isFinite(valorNum) ? valorNum : 0,
      totalPaginas: totalSeguro,
    });
    onUpdateBookProgress(book, {
      paginasLidas: patch.paginasLidas,
      totalPaginas: totalSeguro,
      percentualLido: patch.percentualLido,
    });
    setEditProgressId(null);
  };

  const abrirEditorMeta = (pl: ProjetoLivro) => {
    const { inicio, fim } = datasEfetivasDoLivro(pl);
    const inicioBase = inicio ?? projeto.dataInicio?.slice(0, 10) ?? hoje;
    const fimBase = fim ?? (projeto.dataFim?.slice(0, 10) && projeto.dataFim.slice(0, 10) >= inicioBase ? projeto.dataFim.slice(0, 10) : dataFimParaDias(14, inicioBase));
    setDataInicioEdit(inicioBase);
    setDataFimEdit(fimBase);
    setDiasEdit('14');
    setModoPrazoEdit('data');
    setEditProgressId(null);
    setEditMetaId(pl.id);
  };

  const mudarInicioEdit = (valor: string) => {
    setDataInicioEdit(valor);
    if (valor && (!dataFimEdit || dataFimEdit < valor)) {
      setDataFimEdit(valor);
    }
  };

  const salvarMetaDoCard = (pl: ProjetoLivro, book: BibliotecaItem | undefined) => {
    const inicioMeta = dataInicioEdit || hoje;
    const fimCalculado =
      modoPrazoEdit === 'dias'
        ? dataFimParaDias(Math.max(1, Number(diasEdit) || 1), inicioMeta)
        : (dataFimEdit || inicioMeta);
    const dataFimMeta = fimCalculado < inicioMeta ? inicioMeta : fimCalculado;
    const prog = book
      ? normalizarProgressoLivro({
          status: book.status,
          paginasLidas: book.paginasLidas,
          totalPaginas: book.totalPaginas,
          percentualLido: book.percentualLido,
        })
      : null;
    onSaveProjectBook({
      ...pl,
      dataInicioMeta: inicioMeta,
      dataFimMeta,
      progressoInicial: pl.progressoInicial ?? (prog ? (prog.modo === 'indefinido' ? 0 : prog.atual) : 0),
    });
    setEditMetaId(null);
  };

  const removerMetaDoCard = (pl: ProjetoLivro) => {
    onSaveProjectBook({
      ...pl,
      dataInicioMeta: null,
      dataFimMeta: null,
      progressoInicial: null,
    });
    setEditMetaId(null);
  };

  const opcoesSelectLivro = [
    ...disponiveisParaVincular.map(item => ({ value: item.id, label: item.titulo })),
    { value: 'novo', label: '+ Cadastrar livro novo na Biblioteca' },
  ];

  return (
    <div className="stack-md">
      <div className="flex items-center justify-between gap-3">
        <Text variant="meta">
          Progresso e metas sincronizados com a Biblioteca.
        </Text>
        {!adicionando && (
          <AppButton
            variant="secondary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={abrirAdicionar}
          >
            Vincular livro
          </AppButton>
        )}
      </div>

      {/* Formulário de novo vínculo */}
      {adicionando && (
        <Surface variant="info" padding="md" className="stack-md">
          <div>
            <label htmlFor={selectBookId} className="t-label text-[var(--text-tertiary)] block mb-1.5">
              Livro da Biblioteca
            </label>
            <SelectField
              id={selectBookId}
              value={escolhaLivro}
              onChange={setEscolhaLivro}
              options={opcoesSelectLivro}
            />
          </div>

          {escolhaLivro === 'novo' && (
            <div className="grid-form">
              <div>
                <label htmlFor={newBookNameId} className="t-label text-[var(--text-tertiary)] block mb-1.5">
                  Título do livro
                </label>
                <input
                  id={newBookNameId}
                  type="text"
                  value={nomeNovoLivro}
                  onChange={e => setNomeNovoLivro(e.target.value)}
                  placeholder="Ex.: A Biblioteca da Meia-Noite"
                  className="input"
                />
              </div>
              <div>
                <label htmlFor={newBookPagesId} className="t-label text-[var(--text-tertiary)] block mb-1.5">
                  Total de páginas (opcional)
                </label>
                <input
                  id={newBookPagesId}
                  type="number"
                  min={1}
                  value={totalPaginasNovo}
                  onChange={e => setTotalPaginasNovo(e.target.value)}
                  placeholder="Ex.: 304"
                  className="input"
                />
              </div>
            </div>
          )}

          <div className="stack-sm border-t border-[var(--border-color)] pt-3">
            {livrosDoProjeto.length >= 1 ? (
              <div className="stack-xs">
                <Text variant="label">Período de leitura no calendário</Text>
                <Text variant="meta">
                  Com mais de um livro no projeto, início e término posicionam o período de cada leitura no calendário.
                </Text>
              </div>
            ) : (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={temPrazoNovo}
                  onChange={e => setTemPrazoNovo(e.target.checked)}
                  className="h-4 w-4 rounded-[var(--radius-sm)] border-[var(--border-input)]"
                />
                <Text variant="label" as="span">Definir período de leitura (aparece no calendário)</Text>
              </label>
            )}

            {(livrosDoProjeto.length >= 1 || temPrazoNovo) && (
              <div className="stack-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <AppButton
                    variant={modoPrazoNovo === 'data' ? 'secondary' : 'ghost'}
                    size="xs"
                    onClick={() => setModoPrazoNovo('data')}
                  >
                    Início e término
                  </AppButton>
                  <AppButton
                    variant={modoPrazoNovo === 'dias' ? 'secondary' : 'ghost'}
                    size="xs"
                    onClick={() => setModoPrazoNovo('dias')}
                  >
                    Ler em X dias
                  </AppButton>
                  {projeto.dataFim && (
                    <AppButton
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        setModoPrazoNovo('data');
                        setDataFimNovo(projeto.dataFim!.slice(0, 10));
                      }}
                    >
                      Usar fim do projeto ({dia(projeto.dataFim)})
                    </AppButton>
                  )}
                </div>

                <div className="grid-form">
                  <div className="stack-xs">
                    <label className="t-label text-[var(--text-tertiary)] block">Data de início</label>
                    <PropertyDatePicker
                      value={dataInicioNovo || null}
                      onChange={val => mudarInicioNovo(val ?? '')}
                      placeholder="Selecionar início"
                      variant="field"
                    />
                  </div>

                  {modoPrazoNovo === 'dias' ? (
                    <div className="stack-xs">
                      <label htmlFor={addDaysId} className="t-label text-[var(--text-tertiary)] block">
                        Duração (dias)
                      </label>
                      <input
                        id={addDaysId}
                        type="number"
                        min={1}
                        max={365}
                        value={diasNovo}
                        onChange={e => setDiasNovo(e.target.value)}
                        className="input"
                      />
                      {Number(diasNovo) >= 1 && (
                        <Text variant="meta">
                          Término: {dia(dataFimParaDias(Number(diasNovo), dataInicioNovo || hoje))}
                        </Text>
                      )}
                    </div>
                  ) : (
                    <div className="stack-xs">
                      <label className="t-label text-[var(--text-tertiary)] block">Data de término</label>
                      <PropertyDatePicker
                        value={dataFimNovo || null}
                        onChange={val => setDataFimNovo(val ?? '')}
                        placeholder="Selecionar término"
                        variant="field"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <AppButton variant="secondary" size="sm" onClick={() => setAdicionando(false)}>
              Cancelar
            </AppButton>
            <AppButton
              variant="primary"
              size="sm"
              onClick={salvarNovoVinculo}
              disabled={escolhaLivro === 'novo' ? !nomeNovoLivro.trim() : !escolhaLivro}
            >
              Vincular
            </AppButton>
          </div>
        </Surface>
      )}

      {/* Lista de livros vinculados */}
      {livrosDoProjeto.length === 0 ? (
        <EmptyState
          compact
          icon={<BookOpen className="h-7 w-7" />}
          title="Nenhum livro vinculado"
          description="Vincule um livro da Biblioteca para acompanhar páginas, % e meta diária direto neste projeto."
        />
      ) : (
        <div className="stack-md">
          {livrosDoProjeto.map(pl => {
            const book = pl.bibliotecaItemId ? bibliotecaPorId.get(pl.bibliotecaItemId) : undefined;
            const prog = book
              ? normalizarProgressoLivro({
                  status: book.status,
                  paginasLidas: book.paginasLidas,
                  totalPaginas: book.totalPaginas,
                  percentualLido: book.percentualLido,
                })
              : null;
            const lidoHoje = book && prog
              ? calcularLidoHoje(book.progressoEventos, prog.unidadeMeta, hoje)
              : 0;
            const datas = datasEfetivasDoLivro(pl);
            const meta = prog && datas.fim
              ? calcularMetaLeitura({
                  progresso: prog,
                  dataInicioMeta: datas.inicio ?? projeto.dataInicio ?? book?.dataInicio ?? null,
                  dataFimMeta: datas.fim,
                  progressoInicial: pl.progressoInicial ?? null,
                  lidoHoje,
                  hoje,
                })
              : null;
            const badge = meta ? badgeEstado(meta.estado) : null;

            return (
              <Surface key={pl.id} variant="outlined" padding="md" className="stack-sm">
                <div className="flex items-start gap-3">
                  {book?.capaUrl ? (
                    <img
                      src={book.capaUrl}
                      alt=""
                      className="h-14 w-10 shrink-0 rounded-[var(--radius-sm)] object-cover bg-[var(--bg-hover)]"
                    />
                  ) : (
                    <div className="flex h-14 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--bg-hover)] text-[var(--text-tertiary)]">
                      <BookOpen className="h-4 w-4" aria-hidden />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 stack-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      {book ? (
                        <button
                          type="button"
                          onClick={() => onOpenBook(book.id)}
                          className="inline-flex items-center gap-1 t-body-strong text-[var(--text-primary)] hover:underline truncate"
                        >
                          <span className="truncate">{book.titulo}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                        </button>
                      ) : (
                        <Text variant="bodyStrong" className="truncate">{pl.nome}</Text>
                      )}
                      {badge ? <Badge variant={badge.variant}>{badge.label}</Badge> : null}
                    </div>

                    {prog ? (
                      <Text variant="meta" className="tabular-nums text-[var(--text-secondary)]">
                        {prog.modo === 'paginas'
                          ? `${prog.atual} de ${prog.total} págs · ${prog.percentual}%`
                          : prog.modo === 'percentual'
                            ? `${prog.percentual}% lido`
                            : prog.atual > 0
                              ? `Página ${prog.atual}`
                              : 'Sem progresso registrado'}
                      </Text>
                    ) : (
                      <Text variant="meta">Livro sem vínculo ativo na Biblioteca</Text>
                    )}

                    {prog && prog.percentual !== null && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
                        <div
                          className="h-full rounded-full bg-[var(--brand-accent)] transition-all duration-300"
                          style={{ width: `${prog.percentual}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <AppButton
                    variant="ghost"
                    size="xs"
                    onClick={() => onDeleteProjectBook(pl.id)}
                    aria-label={`Remover ${book?.titulo ?? pl.nome} do projeto`}
                  >
                    <Trash2 className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
                  </AppButton>
                </div>

                {/* Resumo da meta dinâmica */}
                {meta && (
                  <div className="stack-xs border-t border-[var(--border-color)] pt-3">
                    {meta.estado === 'concluido' ? (
                      <Text variant="meta">Leitura concluída (100%).</Text>
                    ) : meta.estado === 'agendado' ? (
                      <>
                        <Text variant="secondary" className="tabular-nums text-[var(--text-primary)]">
                          Período: <strong>{dia(meta.dataInicio)}</strong> a <strong>{dia(meta.dataFim)}</strong>
                        </Text>
                        <Text variant="meta" className="tabular-nums">
                          Começa em {meta.diasParaIniciar} {meta.diasParaIniciar === 1 ? 'dia' : 'dias'} · meta planejada:{' '}
                          <strong>{formatarUnidadeMeta(meta.novaMetaPorDia, meta.unidade)}/dia</strong> ({meta.diasTotais}{' '}
                          {meta.diasTotais === 1 ? 'dia' : 'dias'})
                        </Text>
                      </>
                    ) : meta.estado === 'vencido' ? (
                      <Text variant="meta" className="tabular-nums text-[var(--text-primary)]">
                        Prazo venceu há {meta.diasAtraso} {meta.diasAtraso === 1 ? 'dia' : 'dias'} · faltam{' '}
                        <strong>{formatarUnidadeMeta(meta.faltam, meta.unidade)}</strong>
                      </Text>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <Text variant="secondary" className="tabular-nums text-[var(--text-primary)]">
                            Nova meta:{' '}
                            <strong>{formatarUnidadeMeta(meta.novaMetaPorDia, meta.unidade)}/dia</strong>
                          </Text>
                          {meta.metaOriginalPorDia > 0 && meta.deltaMetaPorDia !== 0 && (
                            <Text variant="meta" className="tabular-nums">
                              antes {formatarUnidadeMeta(meta.metaOriginalPorDia, meta.unidade)}/dia
                            </Text>
                          )}
                        </div>
                        <Text variant="meta" className="tabular-nums">
                          {dia(meta.dataInicio)} a {dia(meta.dataFim)} · faltam{' '}
                          {formatarUnidadeMeta(meta.faltam, meta.unidade)} em {meta.diasRestantes}{' '}
                          {meta.diasRestantes === 1 ? 'dia' : 'dias'}
                        </Text>
                        <Text variant="meta" className="tabular-nums">
                          {meta.faltaHoje === 0
                            ? `Meta de hoje batida (${formatarUnidadeMeta(meta.lidoHoje, meta.unidade)} hoje)`
                            : `Hoje: ${formatarUnidadeMeta(meta.lidoHoje, meta.unidade)} de ${formatarUnidadeMeta(meta.novaMetaPorDia, meta.unidade)} (faltam ${formatarUnidadeMeta(meta.faltaHoje, meta.unidade)})`}
                        </Text>
                      </>
                    )}
                  </div>
                )}

                {!meta && temMultiplosLivros && (
                  <Text variant="meta" className="border-t border-[var(--border-color)] pt-2">
                    Defina início e término para posicionar esta leitura no calendário.
                  </Text>
                )}

                {/* Ações rápidas do card */}
                {book && editProgressId !== pl.id && editMetaId !== pl.id && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <AppButton
                      variant="secondary"
                      size="xs"
                      onClick={() => abrirEditorProgresso(pl, book)}
                    >
                      Atualizar leitura
                    </AppButton>
                    <AppButton
                      variant="ghost"
                      size="xs"
                      leftIcon={<Calendar className="h-3.5 w-3.5" />}
                      onClick={() => abrirEditorMeta(pl)}
                    >
                      {datas.fim ? 'Editar período' : 'Definir período'}
                    </AppButton>
                  </div>
                )}

                {/* Editor inline de progresso */}
                {book && editProgressId === pl.id && (
                  <div className="stack-sm border-t border-[var(--border-color)] pt-3">
                    <div className="flex items-center gap-2">
                      <AppButton
                        variant={modoEntrada === 'paginas' ? 'secondary' : 'ghost'}
                        size="xs"
                        onClick={() => setModoEntrada('paginas')}
                      >
                        Páginas
                      </AppButton>
                      <AppButton
                        variant={modoEntrada === 'percentual' ? 'secondary' : 'ghost'}
                        size="xs"
                        onClick={() => setModoEntrada('percentual')}
                      >
                        Porcentagem (%)
                      </AppButton>
                    </div>
                    <div className="grid-form">
                      <div>
                        <label htmlFor={`proj-book-val-${pl.id}`} className="t-label text-[var(--text-tertiary)] block mb-1">
                          {modoEntrada === 'percentual' ? 'Percentual (%)' : 'Página atual'}
                        </label>
                        <input
                          id={`proj-book-val-${pl.id}`}
                          type="number"
                          min={0}
                          max={modoEntrada === 'percentual' ? 100 : undefined}
                          value={valorInput}
                          onChange={e => setValorInput(e.target.value)}
                          className="input"
                        />
                      </div>
                      {modoEntrada === 'paginas' && (
                        <div>
                          <label htmlFor={`proj-book-tot-${pl.id}`} className="t-label text-[var(--text-tertiary)] block mb-1">
                            Total de páginas
                          </label>
                          <input
                            id={`proj-book-tot-${pl.id}`}
                            type="number"
                            min={1}
                            value={totalInput}
                            onChange={e => setTotalInput(e.target.value)}
                            className="input"
                          />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <AppButton variant="secondary" size="xs" onClick={() => setEditProgressId(null)}>
                        Cancelar
                      </AppButton>
                      <AppButton
                        variant="primary"
                        size="xs"
                        onClick={() => salvarProgressoDoCard(book)}
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                      >
                        Salvar
                      </AppButton>
                    </div>
                  </div>
                )}

                {/* Editor inline de período / prazo */}
                {editMetaId === pl.id && (
                  <div className="stack-sm border-t border-[var(--border-color)] pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <AppButton
                        variant={modoPrazoEdit === 'data' ? 'secondary' : 'ghost'}
                        size="xs"
                        onClick={() => setModoPrazoEdit('data')}
                      >
                        Início e término
                      </AppButton>
                      <AppButton
                        variant={modoPrazoEdit === 'dias' ? 'secondary' : 'ghost'}
                        size="xs"
                        onClick={() => setModoPrazoEdit('dias')}
                      >
                        Ler em X dias
                      </AppButton>
                      {projeto.dataFim && (
                        <AppButton
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            setModoPrazoEdit('data');
                            setDataFimEdit(projeto.dataFim!.slice(0, 10));
                          }}
                        >
                          Usar fim do projeto
                        </AppButton>
                      )}
                    </div>

                    <div className="grid-form">
                      <div className="stack-xs">
                        <label className="t-label text-[var(--text-tertiary)] block">Data de início</label>
                        <PropertyDatePicker
                          value={dataInicioEdit || null}
                          onChange={val => mudarInicioEdit(val ?? '')}
                          placeholder="Selecionar início"
                          variant="field"
                        />
                      </div>

                      {modoPrazoEdit === 'dias' ? (
                        <div className="stack-xs">
                          <label htmlFor={`proj-book-dias-${pl.id}`} className="t-label text-[var(--text-tertiary)] block">
                            Duração (dias)
                          </label>
                          <input
                            id={`proj-book-dias-${pl.id}`}
                            type="number"
                            min={1}
                            max={365}
                            value={diasEdit}
                            onChange={e => setDiasEdit(e.target.value)}
                            className="input"
                          />
                          {Number(diasEdit) >= 1 && (
                            <Text variant="meta">
                              Término: {dia(dataFimParaDias(Number(diasEdit), dataInicioEdit || hoje))}
                            </Text>
                          )}
                        </div>
                      ) : (
                        <div className="stack-xs">
                          <label className="t-label text-[var(--text-tertiary)] block">Data de término</label>
                          <PropertyDatePicker
                            value={dataFimEdit || null}
                            onChange={val => setDataFimEdit(val ?? '')}
                            placeholder="Selecionar término"
                            variant="field"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {datas.fim && !temMultiplosLivros ? (
                        <AppButton variant="ghost" size="xs" onClick={() => removerMetaDoCard(pl)}>
                          Remover período
                        </AppButton>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-2">
                        <AppButton variant="secondary" size="xs" onClick={() => setEditMetaId(null)}>
                          Cancelar
                        </AppButton>
                        <AppButton variant="primary" size="xs" onClick={() => salvarMetaDoCard(pl, book)}>
                          Salvar período
                        </AppButton>
                      </div>
                    </div>
                  </div>
                )}
              </Surface>
            );
          })}
        </div>
      )}
    </div>
  );
}
