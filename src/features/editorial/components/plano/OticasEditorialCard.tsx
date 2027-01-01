import { useEffect, useRef, useState } from 'react';
import { BookOpen, Eye, FlaskConical, Landmark, MessageSquare, Plus, Pencil, Users, Heart, Scale, GitCompare, Laugh, CheckCircle } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { Ajuda } from '../../../../components/ui/Ajuda';
import { CollapsibleSectionHeader } from '../../../../components/ui/CollapsibleSectionHeader';
import { SegmentTabs } from '../../../../components/ui/SegmentTabs';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { generateUUID } from '../../../../utils/uuid';
import { listOticas, saveOtica } from '../../../../lib/db/editorialAvancado';
import type { OticaEditorial } from '../../lib/oticas';
import { PILAR_PRESET_CORES } from '../../../settings/lib/pilarConstants';

function IconeOtica({ nome }: { nome: string }) {
  const normalizado = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const Icone = /cient|psicolog|pesquis/.test(normalizado) ? FlaskConical
    : /narrativ|literar|livro/.test(normalizado) ? BookOpen
    : /critic|opiniao|analise/.test(normalizado) ? MessageSquare
    : /cultur|histor/.test(normalizado) ? Landmark
    : /compor|social|humana/.test(normalizado) ? Users
    : /afet|emoc/.test(normalizado) ? Heart
    : /etic|moral/.test(normalizado) ? Scale
    : /compara/.test(normalizado) ? GitCompare
    : /humor|comic/.test(normalizado) ? Laugh
    : /pratic|recomenda/.test(normalizado) ? CheckCircle : Eye;
  return <Icone aria-hidden className="h-5 w-5" />;
}

export function OticasEditorialCard() {
  const [oticas, setOticas] = useState<OticaEditorial[]>([]);
  const [loading, setLoading] = useState(true);
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<'ativas' | 'arquivadas'>('ativas');
  const [editandoId, setEditandoId] = useState<string | 'nova' | null>(null);
  const [nome, setNome] = useState('');
  const nomeInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (aberto && editandoId) nomeInput.current?.focus();
  }, [aberto, editandoId]);
  const [descricao, setDescricao] = useState('');
  const [cor, setCor] = useState<string>(PILAR_PRESET_CORES[0] ?? 'var(--brand-accent)');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = async () => {
    setLoading(true);
    try {
      setOticas(await listOticas(true));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar óticas');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void carregar();
  }, []);

  const ativas = oticas.filter(o => o.ativo);
  const arquivadas = oticas.filter(o => !o.ativo);

  const abrirNova = () => {
    setAba('ativas');
    setEditandoId('nova');
    setNome('');
    setDescricao('');
    setCor(PILAR_PRESET_CORES[ativas.length % PILAR_PRESET_CORES.length] ?? '');
    setErro(null);
    setAberto(true);
  };

  const abrirEdicao = (o: OticaEditorial) => {
    setEditandoId(o.id);
    setNome(o.nome);
    setDescricao(o.descricao ?? '');
    setCor(o.cor ?? PILAR_PRESET_CORES[0] ?? '');
    setErro(null);
    setAberto(true);
  };

  const handleSalvar = async () => {
    if (!nome.trim()) {
      setErro('Informe o nome da ótica.');
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const atual = editandoId && editandoId !== 'nova' ? oticas.find(o => o.id === editandoId) : null;
      await saveOtica({
        id: atual?.id ?? generateUUID(),
        nome: nome.trim(),
        descricao: descricao.trim() || null,
        cor: cor || null,
        ativo: atual?.ativo ?? true,
        ordem: atual?.ordem ?? oticas.length,
      });
      setEditandoId(null);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar ótica');
    } finally {
      setSalvando(false);
    }
  };

  const handleAlternarStatus = async (o: OticaEditorial) => {
    setSalvando(true);
    setErro(null);
    try {
      await saveOtica({ ...o, ativo: !o.ativo });
      setEditandoId(null);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao atualizar status da ótica');
    } finally {
      setSalvando(false);
    }
  };

  const oticaEmEdicao = oticas.find(o => o.id === editandoId);
  const renderOtica = (o: OticaEditorial) => (
    <button
      key={o.id}
      type="button"
      aria-label={`Editar ${o.nome}`}
      disabled={salvando}
      onClick={() => abrirEdicao(o)}
      className="flex min-w-0 w-full items-start gap-3 border-b border-[var(--border-subtle)] p-4 text-left hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] md:odd:border-r"
    >
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-input)] bg-[var(--bg-hover)] text-[var(--text-secondary)]">
        <IconeOtica nome={o.nome} />
        <span aria-hidden className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border border-[var(--bg-elevated)]" style={{ backgroundColor: o.cor || 'var(--brand-accent)' }} />
      </span>
      <span className="min-w-0 flex-1">
        <Text variant="itemTitle" as="span" className="block break-words">{o.nome}</Text>
        {o.descricao ? <Text variant="meta" as="span" className="mt-1 block break-words text-[var(--text-secondary)]">{o.descricao}</Text> : null}
      </span>
      <Pencil aria-hidden className="mt-1 h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
    </button>
  );

  return (
    <Surface variant="outlined">
      <CollapsibleSectionHeader
        title="Óticas editoriais"
        titleVariant="itemTitle"
        icon={<Eye className="h-4 w-4" />}
        count={loading ? undefined : `${ativas.length} ativas`}
        open={aberto}
        onToggle={() => setAberto(v => !v)}
        controls="oticas-editoriais-conteudo"
        variant="card"
        actions={
          <>
            <Ajuda rotulo="Sobre óticas editoriais" alinhar="fim" titulo="Óticas editoriais" itens={[
              'Perspectivas independentes de pilares, funções e temas.',
              'O preenchimento é opcional e respeita a herança editorial.',
            ]} />
            <AppButton variant="secondary" size="xs" iconOnly aria-label="Nova ótica" title="Nova ótica" disabled={salvando} onClick={abrirNova}>
              <Plus className="h-4 w-4" />
            </AppButton>
          </>
        }
      />
      {erro ? <div className="px-4 py-2" role="alert"><Text variant="meta" as="p" className="text-[var(--danger-text)]">{erro}</Text></div> : null}
      <div id="oticas-editoriais-conteudo" hidden={!aberto}>
        {aberto ? <div className="p-4 stack-md">
          {editandoId ? (
            <Surface variant="plain" className="p-4 stack-sm border border-[var(--border-subtle)]">
              <Text variant="itemTitle" as="h4">
                {editandoId === 'nova' ? 'Cadastrar ótica' : 'Editar ótica'}
              </Text>
              <div className="grid-form">
                <div className="stack-xs">
                  <label htmlFor="otica-nome" className="t-label">Nome</label>
                  <input
                    id="otica-nome"
                    ref={nomeInput}
                    type="text"
                    className="input"
                    value={nome}
                    onChange={e => setNome(e.target.value)}
                    placeholder="Ex.: Científica, Narrativa, Crítica..."
                  />
                </div>
                <div className="stack-xs">
                  <Text variant="label" as="span" id="otica-cor-label">Cor</Text>
                  <div className="flex flex-wrap items-center gap-2 pt-1" role="group" aria-labelledby="otica-cor-label">
                    {PILAR_PRESET_CORES.slice(0, 8).map(swatch => (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Cor ${swatch}`}
                        aria-pressed={cor === swatch}
                        onClick={() => setCor(swatch)}
                        className="h-8 w-8 pointer-coarse:h-11 pointer-coarse:w-11 rounded-full border-2 transition-transform focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                        style={{
                          backgroundColor: swatch,
                          borderColor: cor === swatch ? 'var(--text-primary)' : 'transparent',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="stack-xs">
                <label htmlFor="otica-desc" className="t-label">Descrição (opcional)</label>
                <input
                  id="otica-desc"
                  type="text"
                  className="input"
                  value={descricao}
                  onChange={e => setDescricao(e.target.value)}
                  placeholder="Como essa perspectiva orienta a abordagem do assunto"
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                {oticaEmEdicao ? (
                  <AppButton variant="secondary" size="sm" className="mr-auto" disabled={salvando} onClick={() => { void handleAlternarStatus(oticaEmEdicao); }}>
                    {oticaEmEdicao.ativo ? 'Arquivar' : 'Reativar'}
                  </AppButton>
                ) : null}
                <AppButton variant="secondary" size="sm" onClick={() => setEditandoId(null)}>
                  Cancelar
                </AppButton>
                <AppButton variant="primary" size="sm" disabled={salvando} onClick={handleSalvar}>
                  {salvando ? 'Salvando...' : 'Salvar'}
                </AppButton>
              </div>
            </Surface>
          ) : null}

          <SegmentTabs<'ativas' | 'arquivadas'>
            ariaLabel="Situação das óticas"
            value={aba}
            onChange={value => { setAba(value); setEditandoId(null); }}
            options={[
              { id: 'ativas', label: 'Ativas', count: ativas.length },
              { id: 'arquivadas', label: 'Arquivadas', count: arquivadas.length },
            ]}
          />
          {loading ? (
            <Text variant="meta" as="p" role="status" className="text-[var(--text-secondary)]">Carregando óticas...</Text>
          ) : (aba === 'ativas' ? ativas : arquivadas).length === 0 ? (
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">{aba === 'ativas' ? 'Nenhuma ótica ativa.' : 'Nenhuma ótica arquivada.'}</Text>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2">{(aba === 'ativas' ? ativas : arquivadas).map(renderOtica)}</div>
          )}
        </div> : null}
      </div>
    </Surface>
  );
}
