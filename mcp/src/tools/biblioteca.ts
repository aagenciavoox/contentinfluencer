import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import {aplicarFicha, lerFicha, type CampoFicha} from '../campos.ts';
import {check, columnAbsence, json, newId, nowIso, readCompat, tool, writeCompat, type Row} from '../lib.ts';
import type {Session} from '../supabase.ts';

const TIPOS = ['livro', 'filme', 'série', 'anime', 'manga', 'outro'] as const;
type Tipo = typeof TIPOS[number];

const STATUS_POR_TIPO: Record<Tipo, string[]> = {
  livro: ['Quero ler', 'Lendo', 'Lido', 'Abandonado'],
  manga: ['Quero ler', 'Lendo', 'Lido', 'Abandonado'],
  filme: ['Quero ver', 'Assistido', 'Abandonado'],
  'série': ['Quero ver', 'Assistindo', 'Assistido', 'Abandonado'],
  anime: ['Quero ver', 'Assistindo', 'Assistido', 'Abandonado'],
  outro: ['Quero consumir', 'Consumindo', 'Concluído', 'Abandonado'],
};

const TIPOS_ANOTACAO = ['Trecho', 'Reação', 'Análise', 'Ideia de conteúdo', 'Pergunta'] as const;
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');
const textoFicha = z.string().nullable().optional();
const simNaoFicha = z.enum(['sim', 'nao']).nullable().optional();
const listaFicha = z.array(z.string()).nullable().optional();
const fichaSchema = z.object({
  editora: textoFicha,
  ano_publicacao: textoFicha,
  isbn: textoFicha,
  idioma: textoFicha,
  traducao: textoFicha,
  serie_colecao: textoFicha,
  colecao_status: simNaoFicha,
  colecao_nome: textoFicha,
  genero_autor: textoFicha,
  pais_autor: textoFicha,
  raca_autor: textoFicha,
  duracao: textoFicha.describe('Duração, em filmes. O app também guarda o número em total_paginas'),
  episodios: textoFicha,
  duracao_por_episodio: textoFicha,
  roteirista: textoFicha,
  distribuidora: textoFicha,
  plataforma: textoFicha,
  data_lancamento: textoFicha,
  pais_origem: textoFicha,
  faz_parte_de_serie: simNaoFicha,
  nome_da_serie: textoFicha,
  tags: listaFicha,
  quem_indicou: textoFicha,
  motivo_escolha: textoFicha,
  capitulos_cobertos: listaFicha,
}).partial().optional().describe('Ficha extra do item, nas colunas de biblioteca_items. null limpa o campo.');

function assertStatus(tipo: Tipo, status: string) {
  if (!STATUS_POR_TIPO[tipo].includes(status)) {
    throw new Error(`Status "${status}" não vale para ${tipo}. Opções: ${STATUS_POR_TIPO[tipo].join(', ')}`);
  }
}

function itemSummary(row: Row) {
  return {
    id: row.id,
    tipo: row.tipo,
    titulo: row.titulo,
    autor: row.autor_diretor || null,
    status: row.status,
    avaliacao: row.avaliacao ?? null,
    potencial_conteudo: row.potencial_conteudo ?? null,
    paginas: row.total_paginas ? `${row.paginas_lidas ?? 0}/${row.total_paginas}` : null,
    generos: (row.item_generos ?? []).map((g: Row) => g.biblioteca_generos?.nome).filter(Boolean),
    inicio: row.data_inicio?.slice(0, 10) ?? null,
    fim: row.data_fim?.slice(0, 10) ?? null,
    atualizado_em: row.updated_at,
  };
}

async function fetchItem(session: Session, id: string): Promise<Row> {
  const row = check('item da biblioteca', await session.client
    .from('biblioteca_items')
    .select('*, item_generos(genero_id, biblioteca_generos(nome)), anotacoes(*)')
    .eq('user_id', session.userId)
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle());
  if (!row) throw new Error(`Item da biblioteca não encontrado: ${id}`);
  return row;
}

async function replaceGeneros(session: Session, itemId: string, nomes: string[]) {
  const {client, userId} = session;
  check('limpar gêneros', await client.from('item_generos').delete().eq('item_id', itemId));
  const unique = [...new Set(nomes.map(nome => nome.trim()).filter(Boolean))];
  if (unique.length === 0) return;

  const existing = check('gêneros', await client.from('biblioteca_generos').select('id, nome').eq('user_id', userId).in('nome', unique)) ?? [];
  const idByName = new Map(existing.map((g: Row) => [g.nome, g.id]));
  const missing = unique.filter(nome => !idByName.has(nome));
  if (missing.length > 0) {
    const inserted = check('criar gêneros', await client.from('biblioteca_generos')
      .insert(missing.map(nome => ({id: newId(), user_id: userId, nome, tipo: null})))
      .select('id, nome')) ?? [];
    inserted.forEach((g: Row) => idByName.set(g.nome, g.id));
  }
  check('ligar gêneros', await client.from('item_generos').insert(
    unique.map(nome => idByName.get(nome)).filter(Boolean).map(generoId => ({item_id: itemId, genero_id: generoId})),
  ));
}

function fichaDaLinha(row: Row) {
  return lerFicha({
    editora: row.editora,
    anoPublicacao: row.ano_publicacao,
    isbn: row.isbn,
    idioma: row.idioma,
    traducao: row.traducao,
    serieColecao: row.serie_colecao,
    colecaoStatus: row.colecao_status,
    colecaoNome: row.colecao_nome,
    generoAutor: row.genero_autor,
    paisAutor: row.pais_autor,
    racaAutor: row.raca_autor,
    duracao: row.duracao,
    episodios: row.episodios,
    duracaoPorEpisodio: row.duracao_por_episodio,
    roteirista: row.roteirista,
    distribuidora: row.distribuidora,
    plataforma: row.plataforma,
    dataLancamento: row.data_lancamento,
    paisOrigem: row.pais_origem,
    fazParteDeSerie: row.faz_parte_de_serie,
    nomeDaSerie: row.nome_da_serie,
    tagsPersonalizadas: row.tags_personalizadas,
    quemIndicou: row.quem_indicou,
    motivoEscolha: row.motivo_escolha,
    capitulosCobertos: row.capitulos_cobertos,
  });
}

function colunasDaFicha(stored: Record<string, string | string[]>) {
  const lista = (value: string | string[] | undefined) => Array.isArray(value) ? value : [];
  const texto = (value: string | string[] | undefined) => typeof value === 'string' ? value : null;
  return {
    editora: texto(stored.editora),
    ano_publicacao: texto(stored.anoPublicacao),
    isbn: texto(stored.isbn),
    idioma: texto(stored.idioma),
    traducao: texto(stored.traducao),
    serie_colecao: texto(stored.serieColecao),
    colecao_status: stored.colecaoStatus === 'sim' || stored.colecaoStatus === 'nao' ? stored.colecaoStatus : null,
    colecao_nome: texto(stored.colecaoNome),
    genero_autor: texto(stored.generoAutor),
    pais_autor: texto(stored.paisAutor),
    raca_autor: texto(stored.racaAutor),
    duracao: texto(stored.duracao),
    episodios: texto(stored.episodios),
    duracao_por_episodio: texto(stored.duracaoPorEpisodio),
    roteirista: texto(stored.roteirista),
    distribuidora: texto(stored.distribuidora),
    plataforma: texto(stored.plataforma),
    data_lancamento: texto(stored.dataLancamento),
    pais_origem: texto(stored.paisOrigem),
    faz_parte_de_serie: stored.fazParteDeSerie === 'sim' || stored.fazParteDeSerie === 'nao' ? stored.fazParteDeSerie : null,
    nome_da_serie: texto(stored.nomeDaSerie),
    tags_personalizadas: lista(stored.tagsPersonalizadas),
    quem_indicou: texto(stored.quemIndicou),
    motivo_escolha: texto(stored.motivoEscolha),
    capitulos_cobertos: lista(stored.capitulosCobertos),
  };
}

async function gravarFicha(
  session: Session,
  id: string,
  atual: Row,
  patch: Partial<Record<CampoFicha, string | string[] | null>>,
) {
  const stored = aplicarFicha(fichaDaLinha(atual), patch);
  check('salvar ficha', await session.client.from('biblioteca_items')
    .update({...colunasDaFicha(stored), updated_at: nowIso()})
    .eq('id', id)
    .eq('user_id', session.userId));
  return lerFicha(stored);
}

export function registerBiblioteca(server: McpServer) {
  server.registerTool(
    'buscar_biblioteca',
    {
      title: 'Buscar na biblioteca',
      description: 'Procura livros, filmes, séries, animes e mangás da biblioteca por título, autor, tipo, status, gênero, tag, potencial de conteúdo ou itens sem conteúdos vinculados.',
      inputSchema: {
        busca: z.string().optional().describe('Título ou autor'),
        tipo: z.enum(TIPOS).optional(),
        status: z.string().optional().describe('Ex.: Lendo, Lido, Quero ler, Assistindo'),
        genero: z.string().optional(),
        tag: z.string().optional().describe('Procura em tags_personalizadas'),
        potencial_conteudo: z.number().int().min(1).max(3).optional().describe('Potencial mínimo de conteúdo (1 a 3)'),
        sem_conteudos: z.boolean().optional().describe('true = apenas itens sem nenhum conteúdo vinculado'),
        ordem: z.enum(['recentes', 'titulo', 'autor', 'potencial']).default('recentes'),
        limite: z.number().int().min(1).max(100).default(30),
        pagina: z.number().int().min(1).default(1),
      },
      annotations: {readOnlyHint: true},
    },
    tool(async (args, session) => {
      const precisaFiltroEmMemoria = Boolean(args.tag || args.sem_conteudos);
      let query = session.client
        .from('biblioteca_items')
        .select(
          args.genero
            ? '*, item_generos!inner(genero_id, biblioteca_generos!inner(nome))'
            : '*, item_generos(genero_id, biblioteca_generos(nome))',
          {count: 'exact'},
        )
        .eq('user_id', session.userId)
        .is('deleted_at', null);
      if (args.tipo) query = query.eq('tipo', args.tipo);
      if (args.status) query = query.eq('status', args.status);
      if (args.genero) query = query.ilike('item_generos.biblioteca_generos.nome', args.genero);
      if (args.potencial_conteudo !== undefined) query = query.gte('potencial_conteudo', args.potencial_conteudo);
      const busca = args.busca?.replace(/[,()*%\\]/g, ' ').trim();
      if (busca) query = query.or(`titulo.ilike.%${busca}%,autor_diretor.ilike.%${busca}%`);
      const order = {
        recentes: ['updated_at', false],
        titulo: ['titulo', true],
        autor: ['autor_diretor', true],
        potencial: ['potencial_conteudo', false],
      } as const;
      const [column, ascending] = order[args.ordem];
      const from = (args.pagina - 1) * args.limite;
      const result = await (precisaFiltroEmMemoria
        ? query.order(column, {ascending, nullsFirst: false}).limit(2000)
        : query.order(column, {ascending, nullsFirst: false}).range(from, from + args.limite - 1));
      let rows = (check('buscar biblioteca', result) ?? []) as Row[];
      let total = result.count ?? rows.length;

      if (args.tag) {
        const alvo = args.tag.trim().toLowerCase();
        rows = rows.filter(row => {
          const tags = Array.isArray(row.tags_personalizadas) ? row.tags_personalizadas : [];
          return tags.some(t => typeof t === 'string' && t.toLowerCase().includes(alvo));
        });
      }

      if (args.sem_conteudos) {
        const usadosRes = await readCompat(
          'conteúdos vinculados',
          'biblioteca_item_id, livro_ids',
          columns => session.client.from('contents').select(columns).eq('user_id', session.userId).is('deleted_at', null).limit(5000),
        );
        const usados = new Set<string>();
        for (const c of (usadosRes.data ?? []) as Row[]) {
          if (typeof c.biblioteca_item_id === 'string' && c.biblioteca_item_id) usados.add(c.biblioteca_item_id);
          if (Array.isArray(c.livro_ids)) {
            for (const lid of c.livro_ids) {
              if (typeof lid === 'string' && lid) usados.add(lid);
            }
          }
        }
        rows = rows.filter(row => !usados.has(String(row.id)));
      }

      if (precisaFiltroEmMemoria) {
        total = rows.length;
        rows = rows.slice(from, from + args.limite);
      }

      return json({total, pagina: args.pagina, itens: rows.map(row => itemSummary(row))});
    }),
  );

  server.registerTool(
    'ver_item_biblioteca',
    {
      title: 'Ver item da biblioteca',
      description: 'Abre um item da biblioteca com notas gerais, a ficha (editora, indicação, tags e o restante do formulário), anotações e os roteiros que o citam.',
      inputSchema: {id: z.string().min(1)},
      annotations: {readOnlyHint: true},
    },
    tool(async (args, session) => {
      const row = await fetchItem(session, args.id);
      const colunas = 'id, title, status, publish_date';
      const porOrigem = check('conteúdos ligados', await session.client
        .from('contents')
        .select(colunas)
        .eq('user_id', session.userId)
        .eq('biblioteca_item_id', args.id)
        .is('deleted_at', null)) ?? [];
      const porLista = await session.client
        .from('contents')
        .select(colunas)
        .eq('user_id', session.userId)
        .contains('livro_ids', [args.id])
        .is('deleted_at', null);
      if (porLista.error && !columnAbsence(porLista.error)) {
        throw new Error(`conteúdos da lista: ${porLista.error.message}`);
      }
      const lista = porLista.error ? [] : porLista.data ?? [];
      const conteudos = [...new Map([...porOrigem, ...lista].map((item: Row) => [item.id, item])).values()];
      return json({
        ...itemSummary(row),
        notas_gerais: row.notas_gerais ?? null,
        ficha: fichaDaLinha(row),
        anotacoes: (row.anotacoes ?? [])
          .filter((a: Row) => !a.deleted_at)
          .sort((a: Row, b: Row) => String(a.created_at).localeCompare(String(b.created_at)))
          .map((a: Row) => ({
            id: a.id,
            tipo: a.tipo,
            texto: a.texto,
            capitulo: a.capitulo_ref ?? null,
            potencial_conteudo: Boolean(a.content_potential),
            destilada: Boolean(a.destilada),
            criada_em: a.created_at,
          })),
        conteudos: conteudos.map((c: Row) => ({id: c.id, titulo: c.title, status: c.status, data_publicacao: c.publish_date})),
      });
    }),
  );

  server.registerTool(
    'adicionar_item_biblioteca',
    {
      title: 'Adicionar à biblioteca',
      description:
        'Cadastra um livro, filme, série, anime, mangá ou outro item. Status por tipo: ' +
        Object.entries(STATUS_POR_TIPO).map(([tipo, list]) => `${tipo}: ${list.join('/')}`).join('; '),
      inputSchema: {
        tipo: z.enum(TIPOS),
        titulo: z.string().min(1),
        autor: z.string().optional().describe('Autor(a) ou diretor(a)'),
        status: z.string().optional().describe('Padrão: Quero ler / Quero ver / Quero consumir'),
        total_paginas: z.number().int().positive().optional(),
        generos: z.array(z.string()).optional(),
        notas_gerais: z.string().optional(),
        potencial_conteudo: z.number().int().min(1).max(3).optional(),
        ficha: fichaSchema,
      },
    },
    tool(async (args, session) => {
      const status = args.status ?? STATUS_POR_TIPO[args.tipo][0];
      assertStatus(args.tipo, status);
      const id = newId();
      check('adicionar item', await session.client.from('biblioteca_items').insert({
        id,
        user_id: session.userId,
        tipo: args.tipo,
        titulo: args.titulo.trim(),
        autor_diretor: args.autor?.trim() ?? '',
        status,
        total_paginas: args.total_paginas ?? null,
        notas_gerais: args.notas_gerais ?? null,
        potencial_conteudo: args.potencial_conteudo ?? null,
        data_inicio: ['Lendo', 'Assistindo', 'Consumindo'].includes(status) ? nowIso() : null,
      }));
      if (args.generos?.length) await replaceGeneros(session, id, args.generos);
      const ficha = args.ficha ? await gravarFicha(session, id, {}, args.ficha) : {};
      return json({...itemSummary(await fetchItem(session, id)), ficha});
    }),
  );

  server.registerTool(
    'atualizar_item_biblioteca',
    {
      title: 'Atualizar item da biblioteca',
      description: 'Atualiza progresso, status, avaliação, notas, gêneros ou a ficha do item. Só os campos enviados mudam. Na ficha, null limpa.',
      inputSchema: {
        id: z.string().min(1),
        titulo: z.string().min(1).optional(),
        autor: z.string().optional(),
        status: z.string().optional(),
        paginas_lidas: z.number().int().min(0).optional(),
        total_paginas: z.number().int().positive().optional(),
        percentual_lido: z.number().int().min(0).max(100).nullable().optional(),
        meta_data_inicio: dateSchema.nullable().optional(),
        meta_data_fim: dateSchema.nullable().optional(),
        meta_progresso_inicial: z.number().int().min(0).nullable().optional(),
        avaliacao: z.number().int().min(0).max(5).nullable().optional(),
        potencial_conteudo: z.number().int().min(1).max(3).nullable().optional(),
        notas_gerais: z.string().nullable().optional(),
        data_inicio: dateSchema.nullable().optional(),
        data_fim: dateSchema.nullable().optional(),
        generos: z.array(z.string()).optional().describe('Substitui a lista inteira'),
        ficha: fichaSchema,
      },
    },
    tool(async (args, session) => {
      const current = await fetchItem(session, args.id);
      const patch: Row = {};
      if (args.titulo !== undefined) patch.titulo = args.titulo.trim();
      if (args.autor !== undefined) patch.autor_diretor = args.autor.trim();
      if (args.status !== undefined) {
        assertStatus(current.tipo, args.status);
        patch.status = args.status;
        const started = ['Lendo', 'Assistindo', 'Consumindo'].includes(args.status);
        const finished = ['Lido', 'Assistido', 'Concluído'].includes(args.status);
        if (started && !current.data_inicio && args.data_inicio === undefined) patch.data_inicio = nowIso();
        if (finished && !current.data_fim && args.data_fim === undefined) patch.data_fim = nowIso();
        if (args.status === 'Lido') {
          const total = args.total_paginas ?? current.total_paginas;
          if (total && total > 0 && args.paginas_lidas === undefined) patch.paginas_lidas = total;
          if (args.percentual_lido === undefined) patch.percentual_lido = 100;
        }
      }
      if (args.paginas_lidas !== undefined) patch.paginas_lidas = args.paginas_lidas;
      if (args.total_paginas !== undefined) patch.total_paginas = args.total_paginas;
      if (args.percentual_lido !== undefined) patch.percentual_lido = args.percentual_lido;
      if (args.meta_data_inicio !== undefined) patch.meta_data_inicio = args.meta_data_inicio;
      if (args.meta_data_fim !== undefined) patch.meta_data_fim = args.meta_data_fim;
      if (args.meta_progresso_inicial !== undefined) patch.meta_progresso_inicial = args.meta_progresso_inicial;
      if (args.avaliacao !== undefined) patch.avaliacao = args.avaliacao;
      if (args.potencial_conteudo !== undefined) patch.potencial_conteudo = args.potencial_conteudo;
      if (args.notas_gerais !== undefined) patch.notas_gerais = args.notas_gerais;
      if (args.data_inicio !== undefined) patch.data_inicio = args.data_inicio;
      if (args.data_fim !== undefined) patch.data_fim = args.data_fim;

      if (Object.keys(patch).length > 0) {
        check('atualizar item', await session.client.from('biblioteca_items')
          .update({...patch, updated_at: nowIso()})
          .eq('id', args.id)
          .eq('user_id', session.userId));
      }
      if (current.tipo === 'livro' && (!current.unidade_progresso || current.unidade_progresso === 'paginas')
        && args.paginas_lidas !== undefined && args.paginas_lidas !== (current.paginas_lidas ?? 0)) {
        try {
          await session.client.from('biblioteca_progresso_eventos').insert({
            user_id: session.userId, item_id: args.id, unidade: 'paginas',
            valor_atual: args.paginas_lidas, delta: args.paginas_lidas - (current.paginas_lidas ?? 0),
          });
        } catch {
          // O histórico é opcional, assim como no app.
        }
      }
      if (args.generos !== undefined) await replaceGeneros(session, args.id, args.generos);
      const ficha = args.ficha
        ? await gravarFicha(session, args.id, current, args.ficha)
        : fichaDaLinha(current);
      return json({...itemSummary(await fetchItem(session, args.id)), ficha});
    }),
  );

  server.registerTool(
    'adicionar_anotacao',
    {
      title: 'Adicionar anotação',
      description: 'Registra um trecho, reação, análise, pergunta ou ideia de conteúdo num item da biblioteca.',
      inputSchema: {
        item_id: z.string().min(1),
        tipo: z.enum(TIPOS_ANOTACAO),
        texto: z.string().min(1),
        capitulo: z.string().optional().describe('Capítulo, página ou episódio'),
        potencial_conteudo: z.boolean().default(false),
      },
    },
    tool(async (args, session) => {
      await fetchItem(session, args.item_id);
      const row = check('adicionar anotação', await session.client.from('anotacoes').insert({
        id: newId(),
        user_id: session.userId,
        item_id: args.item_id,
        tipo: args.tipo,
        texto: args.texto.trim(),
        capitulo_ref: args.capitulo ?? null,
        content_potential: args.potencial_conteudo || args.tipo === 'Ideia de conteúdo',
        destilada: false,
      }).select().single());
      return json({id: row.id, tipo: row.tipo, texto: row.texto, capitulo: row.capitulo_ref});
    }),
  );

  server.registerTool(
    'listar_anotacoes',
    {
      title: 'Listar anotações da biblioteca',
      description: 'Busca global de anotações da biblioteca com filtros por item, tipo, potencial de conteúdo, destilada e texto, incluindo os conteúdos vinculados em anotacao_conteudos.',
      inputSchema: {
        item_id: z.string().optional().describe('Filtra por item da biblioteca'),
        tipo: z.enum(TIPOS_ANOTACAO).optional(),
        potencial_conteudo: z.boolean().optional().describe('true = marcadas com potencial de conteúdo'),
        destilada: z.boolean().optional(),
        busca: z.string().optional().describe('Busca no texto da anotação ou capítulo'),
        limite: z.number().int().min(1).max(200).default(50),
      },
      annotations: {readOnlyHint: true},
    },
    tool(async (args, session) => {
      let query = session.client
        .from('anotacoes')
        .select('id, item_id, tipo, texto, capitulo_ref, content_potential, destilada, created_at, deleted_at, biblioteca_items(id, titulo, tipo)')
        .eq('user_id', session.userId)
        .is('deleted_at', null)
        .order('created_at', {ascending: false})
        .limit(args.limite);
      if (args.item_id) query = query.eq('item_id', args.item_id);
      if (args.tipo) query = query.eq('tipo', args.tipo);
      if (args.potencial_conteudo !== undefined) query = query.eq('content_potential', args.potencial_conteudo);
      if (args.destilada !== undefined) query = query.eq('destilada', args.destilada);
      const busca = args.busca?.replace(/[,()*%\\]/g, ' ').trim();
      if (busca) query = query.or(`texto.ilike.%${busca}%,capitulo_ref.ilike.%${busca}%`);

      const rows = (check('listar anotações', await query) ?? []) as Row[];
      const anotacaoIds = rows.map(r => String(r.id));
      const usosPorAnotacao = new Map<string, Array<{conteudo_id: string; titulo: string | null}>>();
      let tabelaUsosAusente = false;

      if (anotacaoIds.length > 0) {
        const links = await session.client
          .from('anotacao_conteudos')
          .select('anotacao_id, content_id, contents(id, title)')
          .eq('user_id', session.userId)
          .in('anotacao_id', anotacaoIds);
        if (links.error) {
          if (/anotacao_conteudos|does not exist|schema cache|could not find/i.test(links.error.message ?? '')) {
            tabelaUsosAusente = true;
          } else {
            throw new Error(`anotacao_conteudos: ${links.error.message}`);
          }
        } else {
          for (const link of (links.data ?? []) as Row[]) {
            const aid = String(link.anotacao_id);
            const lista = usosPorAnotacao.get(aid) ?? [];
            lista.push({
              conteudo_id: String(link.content_id),
              titulo: typeof link.contents?.title === 'string' ? link.contents.title : null,
            });
            usosPorAnotacao.set(aid, lista);
          }
        }
      }

      return json({
        total: rows.length,
        ...(tabelaUsosAusente ? {aviso: 'Tabela anotacao_conteudos ainda não aplicada no banco.'} : {}),
        itens: rows.map(row => ({
          id: row.id,
          item_id: row.item_id,
          item_titulo: row.biblioteca_items?.titulo ?? null,
          item_tipo: row.biblioteca_items?.tipo ?? null,
          tipo: row.tipo,
          texto: row.texto,
          capitulo: row.capitulo_ref ?? null,
          potencial_conteudo: Boolean(row.content_potential),
          destilada: Boolean(row.destilada),
          usos: usosPorAnotacao.get(String(row.id)) ?? [],
          criada_em: row.created_at,
        })),
      });
    }),
  );

  server.registerTool(
    'gerenciar_anotacao',
    {
      title: 'Gerenciar anotação',
      description:
        'Edita, move de obra, vincula/desvincula conteúdos (N:N em anotacao_conteudos, mantendo a anotação reutilizável) ou exclui uma anotação da biblioteca.',
      inputSchema: {
        acao: z.enum(['editar', 'mover', 'vincular_conteudo', 'desvincular_conteudo', 'excluir']),
        id: z.string().min(1).describe('Id da anotação'),
        texto: z.string().min(1).optional().describe('Para acao=editar'),
        tipo: z.enum(TIPOS_ANOTACAO).optional().describe('Para acao=editar'),
        capitulo: z.string().nullable().optional().describe('Para acao=editar (null limpa)'),
        potencial_conteudo: z.boolean().optional().describe('Para acao=editar'),
        destilada: z.boolean().optional().describe('Para acao=editar'),
        novo_item_id: z.string().min(1).optional().describe('Para acao=mover: id do item de destino na biblioteca'),
        conteudo_id: z.string().min(1).optional().describe('Para acao=vincular_conteudo ou desvincular_conteudo'),
      },
    },
    tool(async (args, session) => {
      const atual = check('anotação', await session.client
        .from('anotacoes')
        .select('*')
        .eq('user_id', session.userId)
        .eq('id', args.id)
        .is('deleted_at', null)
        .maybeSingle());
      if (!atual) throw new Error(`Anotação não encontrada: ${args.id}`);

      if (args.acao === 'editar') {
        const patch: Row = {};
        if (args.texto !== undefined) patch.texto = args.texto.trim();
        if (args.tipo !== undefined) patch.tipo = args.tipo;
        if (args.capitulo !== undefined) patch.capitulo_ref = args.capitulo?.trim() || null;
        if (args.potencial_conteudo !== undefined) patch.content_potential = args.potencial_conteudo;
        if (args.destilada !== undefined) patch.destilada = args.destilada;
        if (Object.keys(patch).length === 0) throw new Error('Nenhum campo para atualizar na anotação.');
        await writeCompat('editar anotação', {...patch, updated_at: nowIso()}, row =>
          session.client.from('anotacoes').update(row).eq('id', args.id).eq('user_id', session.userId));
        const salva = check('anotação', await session.client.from('anotacoes').select('*').eq('id', args.id).eq('user_id', session.userId).single());
        return json({
          id: salva.id,
          item_id: salva.item_id,
          tipo: salva.tipo,
          texto: salva.texto,
          capitulo: salva.capitulo_ref ?? null,
          potencial_conteudo: Boolean(salva.content_potential),
          destilada: Boolean(salva.destilada),
        });
      }

      if (args.acao === 'mover') {
        if (!args.novo_item_id) throw new Error('Informe novo_item_id para mover a anotação.');
        await fetchItem(session, args.novo_item_id);
        await writeCompat('mover anotação', {item_id: args.novo_item_id, updated_at: nowIso()}, row =>
          session.client.from('anotacoes').update(row).eq('id', args.id).eq('user_id', session.userId));
        return json({movida: true, id: args.id, de_item_id: atual.item_id, para_item_id: args.novo_item_id});
      }

      if (args.acao === 'vincular_conteudo') {
        if (!args.conteudo_id) throw new Error('Informe conteudo_id para vincular.');
        const content = check('conteúdo', await session.client
          .from('contents')
          .select('id, title')
          .eq('user_id', session.userId)
          .eq('id', args.conteudo_id)
          .maybeSingle());
        if (!content) throw new Error(`Conteúdo não encontrado: ${args.conteudo_id}`);
        const res = await session.client.from('anotacao_conteudos').upsert(
          {anotacao_id: args.id, content_id: args.conteudo_id, user_id: session.userId},
          {onConflict: 'anotacao_id,content_id'},
        );
        if (res.error) throw new Error(`vincular anotação: ${res.error.message}`);
        return json({vinculada: true, anotacao_id: args.id, conteudo_id: args.conteudo_id, titulo: content.title});
      }

      if (args.acao === 'desvincular_conteudo') {
        if (!args.conteudo_id) throw new Error('Informe conteudo_id para desvincular.');
        const res = await session.client
          .from('anotacao_conteudos')
          .delete()
          .eq('user_id', session.userId)
          .eq('anotacao_id', args.id)
          .eq('content_id', args.conteudo_id);
        if (res.error) throw new Error(`desvincular anotação: ${res.error.message}`);
        return json({desvinculada: true, anotacao_id: args.id, conteudo_id: args.conteudo_id});
      }

      // acao === 'excluir'
      const soft = await session.client
        .from('anotacoes')
        .update({deleted_at: nowIso()})
        .eq('id', args.id)
        .eq('user_id', session.userId);
      if (soft.error) {
        if (columnAbsence(soft.error)?.column === 'deleted_at') {
          check('excluir anotação', await session.client.from('anotacoes').delete().eq('id', args.id).eq('user_id', session.userId));
        } else {
          throw new Error(`excluir anotação: ${soft.error.message}`);
        }
      }
      return json({excluida: true, id: args.id});
    }),
  );
}
