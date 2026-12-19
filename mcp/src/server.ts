import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {registerAgenda} from './tools/agenda.ts';
import {registerBiblioteca} from './tools/biblioteca.ts';
import {registerConfigEditorial} from './tools/configEditorial.ts';
import {registerConteudos} from './tools/conteudos.ts';
import {registerDiagnostico} from './tools/diagnostico.ts';
import {registerEditorial} from './tools/editorial.ts';
import {registerEstrutura} from './tools/estrutura.ts';
import {registerOperacoes} from './tools/operacoes.ts';
import {registerTemporadas} from './tools/temporadas.ts';

export function createServer(): McpServer {
  const server = new McpServer(
    {name: 'content-os', version: '0.1.0'},
    {
      instructions:
        'Ferramentas do Content OS, o planejador de conteúdo da criadora. ' +
        'O fluxo de um conteúdo é Ideia → Roteiro → Revisado (quando ativado) → Produção → Edição → Publicado. ' +
        'Antes de escrever roteiros, leia ver_estrutura_editorial para seguir o DNA da voz, o perfil editorial, os pilares, as séries e as opções de formato, janela e energia. ' +
        'A função editorial é atrair, converter, aprofundar, comunidade, acao ou reter. ' +
        'Origem herdada lê a função e o pilar da série até a primeira publicação, que congela a classificação. ' +
        'Só Stories fica fora da grade por padrão (Live e Reter contam), salvo conta_na_grade explícito. ' +
        'Um roteiro pode citar vários itens da biblioteca em livro_ids, vários temas leves (ex.: Halloween), e se relacionar com outro conteúdo via origem_conteudo_id e tipo_derivacao. ' +
        'Janela manha, tarde ou noite define 09:00, 14:00 ou 20:00; a hora explícita ganha. A gravação tem data e hora. ' +
        'Post-its de planejamento vêm antes da ideia, podem ser fixados (fixado=true) e não mudam o status do roteiro. ' +
        'A ficha da biblioteca (editora, indicação, tags) fica em ver_item_biblioteca; anotações podem ser buscadas em listar_anotacoes e reutilizadas em vários conteúdos via gerenciar_anotacao. ' +
        'Eventos guardam aviso_dias, de 0 a 120. ' +
        'Séries se organizam em família > série > quadro (família aceita frequência coletiva; série separa modo_participacao e situacao); temporadas ficam na série e aceitam faixa mínimo/meta/máximo. ' +
        'Para mover episódios entre quadros ou temporadas, ou mudar a ordem, use mover_episodios (tudo ou nada). ' +
        'Para diagnóstico completo use diagnostico_editorial; para metas, direção, regras e temas use atualizar_direcao_editorial, atualizar_metas_editoriais, gerenciar_regras_editoriais e gerenciar_temas. ' +
        'Operações em lote (atualizar_conteudos_em_lote, mesclar_series, historico_operacoes) usam simular=true por padrão e exigem assinatura atualizada para aplicar; propor_planejamento só grava post-its preliminares quando aplicar=true. ' +
        'Pilares, séries, temas e plataformas aceitam nome ou id. Datas no formato AAAA-MM-DD, horas HH:MM, fuso de São Paulo.',
    },
  );

  registerEstrutura(server);
  registerEditorial(server);
  registerConfigEditorial(server);
  registerTemporadas(server);
  registerConteudos(server);
  registerAgenda(server);
  registerBiblioteca(server);
  registerDiagnostico(server);
  registerOperacoes(server);
  return server;
}
