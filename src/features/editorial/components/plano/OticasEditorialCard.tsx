import { useEffect, useState } from 'react';
import { Archive, ChevronDown, ChevronUp, Eye, Pencil, Plus, RotateCcw } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import { generateUUID } from '../../../../utils/uuid';
import { listOticas, saveOtica } from '../../../../lib/db/editorialAvancado';
import type { OticaEditorial } from '../../lib/oticas';
import { PILAR_PRESET_CORES } from '../../../settings/lib/pilarConstants';

export function OticasEditorialCard() {
  const [oticas, setOticas] = useState<OticaEditorial[]>([]);
  const [loading, setLoading] = useState(true);
  const [aberto, setAberto] = useState(false);
  const [mostrarArquivadas, setMostrarArquivadas] = useState(false);
  const [editandoId, setEditandoId] = useState<string | 'nova' | null>(null);
  const [nome, setNome] = useState('');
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
  const visiveis = mostrarArquivadas ? oticas : ativas;

  const abrirNova = () => {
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
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao atualizar status da ótica');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Surface variant="outlined" className="p-4 stack-md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Eye className="h-4 w-4 text-[var(--brand-accent-text)] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Text variant="itemTitle" as="h3">Óticas editoriais</Text>
              <Badge variant="neutral">{ativas.length} ativas</Badge>
              {arquivadas.length > 0 ? <Badge variant="neutral">{arquivadas.length} arquivadas</Badge> : null}
            </div>
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
              Perspectivas independentes de pilares, funções e temas (preenchimento opcional com herança).
            </Text>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <AppButton variant="secondary" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={abrirNova}>
            Nova ótica
          </AppButton>
          <AppButton
            variant="ghost"
            size="sm"
            onClick={() => setAberto(v => !v)}
            rightIcon={aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          >
            {aberto ? 'Recolher' : 'Gerenciar'}
          </AppButton>
        </div>
      </div>

      {aberto ? (
        <div className="stack-md border-t border-[var(--border-subtle)] pt-4">
          {erro ? (
            <Text variant="meta" as="p" className="text-[var(--danger-text)]">{erro}</Text>
          ) : null}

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
                    type="text"
                    className="input"
                    value={nome}
                    onChange={e => setNome(e.target.value)}
                    placeholder="Ex.: Científica, Narrativa, Crítica..."
                  />
                </div>
                <div className="stack-xs">
                  <label htmlFor="otica-cor" className="t-label">Cor</label>
                  <div className="flex flex-wrap items-center gap-2 pt-1" id="otica-cor">
                    {PILAR_PRESET_CORES.slice(0, 8).map(swatch => (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Cor ${swatch}`}
                        onClick={() => setCor(swatch)}
                        className="h-6 w-6 rounded-full border-2 transition-transform"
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
              <div className="flex justify-end gap-2 pt-2">
                <AppButton variant="secondary" size="sm" onClick={() => setEditandoId(null)}>
                  Cancelar
                </AppButton>
                <AppButton variant="primary" size="sm" disabled={salvando} onClick={handleSalvar}>
                  {salvando ? 'Salvando...' : 'Salvar'}
                </AppButton>
              </div>
            </Surface>
          ) : null}

          {loading ? (
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">Carregando óticas...</Text>
          ) : visiveis.length === 0 ? (
            <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
              Nenhuma ótica cadastrada ainda. Crie pela interface ou pelo MCP quando quiser.
            </Text>
          ) : (
            <div className="stack-xs">
              {visiveis.map(o => (
                <div
                  key={o.id}
                  className="flex items-center justify-between gap-3 rounded-[var(--radius-input)] border border-[var(--border-subtle)] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: o.cor || 'var(--brand-accent)' }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Text variant="bodyStrong" as="span" className="truncate">{o.nome}</Text>
                        {!o.ativo ? <Badge variant="neutral">Arquivada</Badge> : null}
                      </div>
                      {o.descricao ? (
                        <Text variant="meta" as="p" className="truncate text-[var(--text-secondary)]">{o.descricao}</Text>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <AppButton variant="ghost" size="sm" aria-label={`Editar ${o.nome}`} onClick={() => abrirEdicao(o)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </AppButton>
                    <AppButton
                      variant="ghost"
                      size="sm"
                      aria-label={o.ativo ? `Arquivar ${o.nome}` : `Reativar ${o.nome}`}
                      onClick={() => handleAlternarStatus(o)}
                    >
                      {o.ativo ? <Archive className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
                    </AppButton>
                  </div>
                </div>
              ))}
            </div>
          )}

          {arquivadas.length > 0 ? (
            <div>
              <AppButton variant="ghost" size="sm" onClick={() => setMostrarArquivadas(v => !v)}>
                {mostrarArquivadas ? 'Ocultar arquivadas' : `Mostrar arquivadas (${arquivadas.length})`}
              </AppButton>
            </div>
          ) : null}
        </div>
      ) : null}
    </Surface>
  );
}
