import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookMarked, ChevronDown, ChevronUp, Eye, RotateCcw } from 'lucide-react';
import { AppButton } from '../../../../components/ui/AppButton';
import { Badge } from '../../../../components/ui/Badge';
import { SelectField } from '../../../../components/ui/SelectField';
import { Surface } from '../../../../components/ui/Surface';
import { Text } from '../../../../components/ui/Text';
import type { Content, FluxoProducao, Serie, Tema } from '../../../../lib/databaseTypes';
import { getAnotacoesDoConteudo } from '../../../../lib/db/library';
import {
  listContentOticas,
  listOticas,
  saveContentOticas,
  saveContentTemaRelevancia,
} from '../../../../lib/db/editorialAvancado';
import { resolverOticas, type OticaEditorial, type OticaOrigemConteudo } from '../../../editorial/lib/oticas';
import type { RelevanciaAssunto } from '../../../editorial/lib/diversidadeTematica';

interface ContentEditorialAvancadoSectionProps {
  contentId?: string;
  content: Pick<Content, 'seriesId' | 'temaIds' | 'bibliotecaItemId' | 'classificacaoCongeladaEm'> & Partial<Pick<Content, 'oticaIds' | 'oticasOrigem' | 'fluxoProducao'>>;
  series: readonly Serie[];
  temas: readonly Tema[];
  onFluxoChange: (fluxo: FluxoProducao | null) => void;
}

export function ContentEditorialAvancadoSection({
  contentId,
  content,
  series,
  temas,
  onFluxoChange,
}: ContentEditorialAvancadoSectionProps) {
  const [aberto, setAberto] = useState(false);
  const [oticas, setOticas] = useState<OticaEditorial[]>([]);
  const [oticaIds, setOticaIds] = useState<string[]>(content.oticaIds ?? []);
  const [origem, setOrigem] = useState<OticaOrigemConteudo>(content.oticasOrigem ?? 'herdada');
  const [anotacoesIds, setAnotacoesIds] = useState<string[]>([]);
  const [relevancias, setRelevancias] = useState<Record<string, RelevanciaAssunto>>({});
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    void (async () => {
      const lista = await listOticas(false);
      setOticas(lista);
      if (!contentId) return;
      const [vinculadas, anots] = await Promise.all([
        listContentOticas(contentId),
        getAnotacoesDoConteudo(contentId),
      ]);
      setOticaIds(vinculadas);
      setAnotacoesIds(anots);
    })();
  }, [contentId]);

  const resolvidas = resolverOticas(
    { ...content, oticaIds, oticasOrigem: origem },
    series,
  );
  const nomesResolvidas = resolvidas.oticaIds
    .map(id => oticas.find(o => o.id === id)?.nome ?? id);

  const toggleOtica = async (id: string) => {
    const next = oticaIds.includes(id) ? oticaIds.filter(x => x !== id) : [...oticaIds, id];
    setOticaIds(next);
    setOrigem('escolhida');
    if (!contentId) return;
    setSalvando(true);
    try {
      await saveContentOticas(contentId, next, 'escolhida');
    } finally {
      setSalvando(false);
    }
  };

  const handleOrigem = async (novaOrigem: OticaOrigemConteudo) => {
    setOrigem(novaOrigem);
    if (!contentId) return;
    setSalvando(true);
    try {
      await saveContentOticas(contentId, novaOrigem === 'escolhida' ? oticaIds : [], novaOrigem);
    } finally {
      setSalvando(false);
    }
  };

  const handleRelevanciaTema = async (temaId: string, rel: RelevanciaAssunto) => {
    setRelevancias(prev => ({ ...prev, [temaId]: rel }));
    if (contentId) await saveContentTemaRelevancia(contentId, temaId, rel);
  };

  const temasDoConteudo = (content.temaIds ?? [])
    .map(id => temas.find(t => t.id === id))
    .filter((t): t is Tema => Boolean(t));

  return (
    <Surface variant="plain" className="p-3 stack-sm border border-[var(--border-subtle)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Eye className="h-3.5 w-3.5 text-[var(--brand-accent-text)] shrink-0" />
          <Text variant="label" as="span" className="truncate">
            Óticas, fluxo e origem
          </Text>
          {nomesResolvidas.length > 0 ? <Badge variant="neutral">{nomesResolvidas.length}</Badge> : null}
        </div>
        <AppButton
          variant="ghost"
          size="sm"
          onClick={() => setAberto(v => !v)}
          rightIcon={aberto ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        >
          {aberto ? 'Ocultar' : 'Editar'}
        </AppButton>
      </div>

      {aberto ? (
        <div className="stack-sm border-t border-[var(--border-subtle)] pt-3">
          <div className="stack-xs">
            <div className="flex items-center justify-between gap-2">
              <Text variant="label" as="span">Óticas ({resolvidas.estado})</Text>
              {origem !== 'herdada' ? (
                <AppButton
                  variant="ghost"
                  size="sm"
                  leftIcon={<RotateCcw className="h-3 w-3" />}
                  onClick={() => handleOrigem('herdada')}
                >
                  Restaurar herança
                </AppButton>
              ) : null}
            </div>
            {oticas.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {oticas.map(o => {
                  const ativo = resolvidas.oticaIds.includes(o.id);
                  return (
                    <AppButton
                      key={o.id}
                      variant={ativo ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={salvando}
                      onClick={() => toggleOtica(o.id)}
                    >
                      {o.nome}
                    </AppButton>
                  );
                })}
                <AppButton
                  variant={origem === 'nenhuma' ? 'primary' : 'ghost'}
                  size="sm"
                  disabled={salvando}
                  onClick={() => handleOrigem('nenhuma')}
                >
                  Nenhuma
                </AppButton>
              </div>
            ) : (
              <Text variant="meta" as="p" className="text-[var(--text-tertiary)]">
                Cadastre óticas em Editorial → Identidade.
              </Text>
            )}
          </div>

          <div className="stack-xs">
            <label className="t-label">Fluxo de produção</label>
            <SelectField
              ariaLabel="Fluxo de produção"
              value={content.fluxoProducao ?? 'herdar'}
              onChange={v => onFluxoChange(v === 'herdar' ? null : (v as FluxoProducao))}
              options={[
                { value: 'herdar', label: 'Herdar da série' },
                { value: 'completo', label: 'Completo (com roteiro)' },
                { value: 'simplificado', label: 'Simplificado (só título/tópicos)' },
              ]}
            />
          </div>

          {temasDoConteudo.length > 0 ? (
            <div className="stack-xs">
              <Text variant="label" as="span">Relevância dos temas</Text>
              {temasDoConteudo.map(t => (
                <div key={t.id} className="flex items-center justify-between gap-2">
                  <Text variant="meta" as="span" className="truncate">{t.nome}</Text>
                  <SelectField
                    ariaLabel={`Relevância de ${t.nome}`}
                    value={relevancias[t.id] ?? 'principal'}
                    onChange={v => void handleRelevanciaTema(t.id, v as RelevanciaAssunto)}
                    options={[
                      { value: 'principal', label: 'Principal (1)' },
                      { value: 'secundario', label: 'Secundário (0,5)' },
                      { value: 'mencao', label: 'Menção (0)' },
                    ]}
                  />
                </div>
              ))}
            </div>
          ) : null}

          {(anotacoesIds.length > 0 || content.bibliotecaItemId) ? (
            <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <BookMarked className="h-3.5 w-3.5 text-[var(--brand-accent-text)] shrink-0" />
                <Text variant="meta" as="span" className="truncate">
                  {anotacoesIds.length > 0
                    ? `${anotacoesIds.length} anotação(ões) vinculada(s)`
                    : 'Vinculado à biblioteca'}
                </Text>
              </div>
              {content.bibliotecaItemId ? (
                <Link
                  to={`/biblioteca/${content.bibliotecaItemId}`}
                  className="t-meta text-[var(--brand-accent-text)] underline shrink-0"
                >
                  Abrir origem
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </Surface>
  );
}
