import { useEffect, useState } from 'react';
import { ArrowLeftRight, ChevronDown, ChevronUp, Eye, Sparkles } from 'lucide-react';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { SelectField } from '../../../components/ui/SelectField';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import type { FluxoProducao, Serie, SerieTipoAgrupamento } from '../../../lib/databaseTypes';
import { converterTipoSerie, type DestinoFilhosConversao } from '../../../lib/db/editorial';
import { listOticas, listSerieOticas, saveSerieOticas } from '../../../lib/db/editorialAvancado';
import type { OticaEditorial, OticaHerancaSerie } from '../../editorial/lib/oticas';

interface SerieAvancadoSectionProps {
  serie: Serie;
  series: readonly Serie[];
  onFluxoChange: (fluxo: FluxoProducao) => void;
  onConverted: () => void;
}

export function SerieAvancadoSection({
  serie,
  series,
  onFluxoChange,
  onConverted,
}: SerieAvancadoSectionProps) {
  const [aberto, setAberto] = useState(false);
  const [oticas, setOticas] = useState<OticaEditorial[]>([]);
  const [oticaIds, setOticaIds] = useState<string[]>(serie.oticaIds ?? []);
  const [heranca, setHeranca] = useState<OticaHerancaSerie>(serie.oticasHeranca ?? 'herdar');
  const [fluxo, setFluxo] = useState<FluxoProducao>(serie.fluxoProducaoPadrao ?? 'completo');
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Conversão estrutural
  const tipoAtual: SerieTipoAgrupamento = serie.tipoAgrupamento ?? 'serie';
  const [novoTipo, setNovoTipo] = useState<SerieTipoAgrupamento>(tipoAtual === 'quadro' ? 'serie' : 'quadro');
  const [novoPaiId, setNovoPaiId] = useState<string>('');
  const [destinoFilhos, setDestinoFilhos] = useState<DestinoFilhosConversao>('bloquear');
  const [confirmandoConversao, setConfirmandoConversao] = useState(false);

  const filhosDiretos = series.filter(s => s.parentId === serie.id);
  const paisDisponiveis = series.filter(s => {
    if (s.id === serie.id) return false;
    if (novoTipo === 'quadro') return (s.tipoAgrupamento ?? 'serie') === 'serie';
    if (novoTipo === 'serie') return s.tipoAgrupamento === 'familia';
    return false;
  });

  useEffect(() => {
    void (async () => {
      const [lista, vinculadas] = await Promise.all([listOticas(false), listSerieOticas(serie.id)]);
      setOticas(lista);
      setOticaIds(vinculadas);
    })();
  }, [serie.id]);

  const toggleOtica = (id: string) => {
    setHeranca('personalizada');
    setOticaIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const handleSalvarOticasEFluxo = async () => {
    setSalvando(true);
    setErro(null);
    setMsg(null);
    try {
      await saveSerieOticas(serie.id, heranca === 'personalizada' ? oticaIds : [], heranca);
      onFluxoChange(fluxo);
      setMsg('Óticas e fluxo de produção atualizados.');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar configurações avançadas');
    } finally {
      setSalvando(false);
    }
  };

  const handleConverter = async () => {
    setSalvando(true);
    setErro(null);
    setMsg(null);
    try {
      await converterTipoSerie({
        serieId: serie.id,
        novoTipo,
        novoParentId: novoPaiId || null,
        destinoFilhos,
      });
      setConfirmandoConversao(false);
      setMsg(`Convertido para ${novoTipo} preservando conteúdos, temporadas e histórico.`);
      onConverted();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao converter estrutura');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Surface variant="outlined" className="p-4 stack-md">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--brand-accent-text)]" />
          <div>
            <Text variant="itemTitle" as="h3">Configurações editoriais avançadas</Text>
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
              Óticas padrão, fluxo simplificado de produção e conversão segura (série ↔ quadro).
            </Text>
          </div>
        </div>
        <AppButton
          variant="ghost"
          size="sm"
          onClick={() => setAberto(v => !v)}
          rightIcon={aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        >
          {aberto ? 'Recolher' : 'Abrir'}
        </AppButton>
      </div>

      {aberto ? (
        <div className="stack-md border-t border-[var(--border-subtle)] pt-4">
          {erro ? <Text variant="meta" as="p" className="text-[var(--danger-text)]">{erro}</Text> : null}
          {msg ? <Text variant="meta" as="p" className="text-[var(--success-text)]">{msg}</Text> : null}

          <Surface variant="plain" className="p-4 stack-sm border border-[var(--border-subtle)]">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-[var(--brand-accent-text)]" />
              <Text variant="itemTitle" as="h4">Óticas e fluxo de produção padrão</Text>
            </div>
            <div className="grid-form">
              <div className="stack-xs">
                <label className="t-label">Fluxo de produção dos episódios</label>
                <SelectField
                  ariaLabel="Fluxo de produção"
                  value={fluxo}
                  onChange={v => setFluxo(v as FluxoProducao)}
                  options={[
                    { value: 'completo', label: 'Completo (exige roteiro para gravar)' },
                    { value: 'simplificado', label: 'Simplificado (título/tópicos/anotações)' },
                  ]}
                />
              </div>
              <div className="stack-xs">
                <label className="t-label">Herança de óticas</label>
                <SelectField
                  ariaLabel="Herança de óticas"
                  value={heranca}
                  onChange={v => setHeranca(v as OticaHerancaSerie)}
                  options={[
                    { value: 'herdar', label: 'Herdar do agrupamento superior' },
                    { value: 'personalizada', label: 'Personalizar nesta entidade' },
                    { value: 'nenhuma', label: 'Nenhuma ótica (não herdar)' },
                  ]}
                />
              </div>
            </div>
            {oticas.length > 0 && heranca === 'personalizada' ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {oticas.map(o => (
                  <AppButton
                    key={o.id}
                    variant={oticaIds.includes(o.id) ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => toggleOtica(o.id)}
                  >
                    {o.nome}
                  </AppButton>
                ))}
              </div>
            ) : oticas.length === 0 ? (
              <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                Nenhuma ótica cadastrada ainda no Plano Editorial.
              </Text>
            ) : null}
            <div className="flex justify-end pt-2">
              <AppButton variant="secondary" size="sm" disabled={salvando} onClick={handleSalvarOticasEFluxo}>
                {salvando ? 'Salvando...' : 'Salvar óticas e fluxo'}
              </AppButton>
            </div>
          </Surface>

          <Surface variant="plain" className="p-4 stack-sm border border-[var(--border-subtle)]">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-[var(--brand-accent-text)]" />
              <Text variant="itemTitle" as="h4">Converter estrutura (Série ↔ Quadro ↔ Família)</Text>
              <Badge variant="neutral">Atual: {tipoAtual}</Badge>
            </div>
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">
              Preserva todos os conteúdos, temporadas, vínculos e histórico com registro reversível.
            </Text>
            <div className="grid-form">
              <div className="stack-xs">
                <label className="t-label">Converter para</label>
                <SelectField
                  ariaLabel="Novo tipo"
                  value={novoTipo}
                  onChange={v => { setNovoTipo(v as SerieTipoAgrupamento); setNovoPaiId(''); setConfirmandoConversao(false); }}
                  options={[
                    { value: 'serie', label: 'Série' },
                    { value: 'quadro', label: 'Quadro' },
                    { value: 'familia', label: 'Família' },
                  ].filter(opt => opt.value !== tipoAtual)}
                />
              </div>
              {novoTipo !== 'familia' ? (
                <div className="stack-xs">
                  <label className="t-label">{novoTipo === 'quadro' ? 'Série pai (obrigatória)' : 'Família pai (opcional)'}</label>
                  <SelectField
                    ariaLabel="Novo agrupamento pai"
                    value={novoPaiId}
                    onChange={setNovoPaiId}
                    options={[
                      { value: '', label: novoTipo === 'quadro' ? 'Escolher série pai...' : 'Sem família (independente)' },
                      ...paisDisponiveis.map(p => ({ value: p.id, label: p.name })),
                    ]}
                  />
                </div>
              ) : null}
            </div>

            {novoTipo === 'quadro' && filhosDiretos.length > 0 ? (
              <div className="stack-xs">
                <Text variant="meta" as="p" className="text-[var(--warning-text)]">
                  Esta série possui {filhosDiretos.length} filho(s). Escolha o destino antes de converter:
                </Text>
                <SelectField
                  ariaLabel="Destino dos quadros filhos"
                  value={destinoFilhos}
                  onChange={v => setDestinoFilhos(v as DestinoFilhosConversao)}
                  options={[
                    { value: 'bloquear', label: 'Não alterar filhos (bloquear conversão)' },
                    { value: 'mover_para_pai', label: 'Mover filhos para a nova série pai' },
                    { value: 'promover_series', label: 'Promover filhos a séries independentes' },
                  ]}
                />
              </div>
            ) : null}

            {!confirmandoConversao ? (
              <div className="flex justify-end pt-2">
                <AppButton
                  variant="secondary"
                  size="sm"
                  disabled={novoTipo === 'quadro' && !novoPaiId}
                  onClick={() => setConfirmandoConversao(true)}
                >
                  Simular impacto
                </AppButton>
              </div>
            ) : (
              <Surface variant="info" className="p-3 stack-xs">
                <Text variant="label" as="span">Prévia da conversão</Text>
                <Text variant="meta" as="p">
                  "{serie.name}" passará de <strong>{tipoAtual}</strong> para <strong>{novoTipo}</strong>.
                  Conteúdos, temporadas e histórico serão integralmente preservados.
                  {novoTipo === 'quadro' && filhosDiretos.length > 0 ? ` Filhos afetados: ${filhosDiretos.length} (${destinoFilhos}).` : ''}
                </Text>
                <div className="flex justify-end gap-2 pt-1">
                  <AppButton variant="secondary" size="sm" onClick={() => setConfirmandoConversao(false)}>Cancelar</AppButton>
                  <AppButton variant="primary" size="sm" disabled={salvando} onClick={handleConverter}>
                    {salvando ? 'Convertendo...' : 'Confirmar conversão'}
                  </AppButton>
                </div>
              </Surface>
            )}
          </Surface>
        </div>
      ) : null}
    </Surface>
  );
}
