import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Handshake, DollarSign, CalendarDays, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';
import { useAppContext } from '../../../context/AppContext';
import { resolveDomainStatus } from '../../../context/domainLoading';
import { useAuth } from '../../../context/AuthContext';
import { useDomainsReady } from '../../../hooks/useDomainsReady';
import { EMPTY } from '../../../lib/uiCopy';
import { type Projeto } from '../../../lib/database';
import { dia } from '../../../lib/dates';
import { cn, tintedTextColor } from '../../../lib/utils';
import { DesktopPageHeader } from '../../../layouts/page/DesktopPageHeader';
import { PageLayout } from '../../../layouts/page/PageLayout';
import { PAGE_SECTION } from '../../../layouts/navigation/navConfig';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { QueryViewState } from '../../../components/ui/QueryViewState';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { FilterBar } from '../../../components/ui/FilterBar';
import { PageToolbar } from '../../../components/ui/PageToolbar';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { Dialog } from '../../../components/overlays/Dialog';
import { OverlayBody } from '../../../components/overlays/OverlayBody';
import { OverlayFooter } from '../../../components/overlays/OverlayFooter';
import { OverlayHeader } from '../../../components/overlays/OverlayHeader';
import { ProjectsMobileScreen } from '../../../mobile/screens/projects/ProjectsMobileScreen';
import { generateUUID } from '../../../utils/uuid';
import { ProjetoCorPicker } from '../components/ProjetoCorPicker';
import { ProjetoEventoFields } from '../components/ProjetoEventoFields';
import { entregaDoProjeto } from '../lib/entrega';
import { getGentleExperienceSettings } from '../../settings/lib/gentleExperience';
import {
  avisoDiasInvalido,
  avisoDiasParaSalvar,
  isProjetoEvento,
  isProjetoPubli,
  rotuloAvisoDias,
  rotuloProjetoTipo,
  tiposPersonalizadosUsados,
  type ProjetoTipoFormulario,
} from '../lib/evento';
import { COR_PROJETO_PADRAO, PROJECT_COLORS } from '../lib/projetoCores';

type StatusFilter = 'todos' | 'com_eventos' | 'sem_eventos';

/** Display labels for stored project status values (stored values stay unchanged). */
export const PROJECT_STATUS_LABEL: Record<string, string> = {
  pendente: 'Em aberto',
  em_andamento: 'Em andamento',
  Concluido: 'Concluído',
};

export function ProjectsPage() {
  const { state, dispatch, domainStatus, ensureDataDomains } = useAppContext();
  const projectsReady = useDomainsReady(['projects']);
  const projectsError = !projectsReady && resolveDomainStatus(domainStatus, 'projects') === 'error';
  const hojeKey = format(new Date(), 'yyyy-MM-dd');
  // Publi é compromisso externo: data que passou ganha destaque se a opção de prazos reais estiver ligada.
  const destacarPrazos = getGentleExperienceSettings(state.preferences).realDeadlineHighlights;
  const { user } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortValue, setSortValue] = useState('updatedAt:desc');
  const [showForm, setShowForm] = useState(false);

  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<ProjetoTipoFormulario>('publi');
  const [tipoPersonalizado, setTipoPersonalizado] = useState('');
  const [avisoDias, setAvisoDias] = useState('');
  const [brand, setBrand] = useState('');
  const [value, setValue] = useState('');
  const [notes, setNotes] = useState('');
  const [driveUrl, setDriveUrl] = useState('');
  const [color, setColor] = useState(PROJECT_COLORS[Math.floor(Math.random() * PROJECT_COLORS.length)]);

  const projetosComEventos = new Set(
    state.agendaItems.map(a => a.projetoId).filter((id): id is string => Boolean(id))
  );

  const projetos = state.projetos
    .filter(p => {
      const normalizedSearch = searchTerm.trim().toLowerCase();
      if (statusFilter === 'com_eventos' && !projetosComEventos.has(p.id)) return false;
      if (statusFilter === 'sem_eventos' && projetosComEventos.has(p.id)) return false;
      if (normalizedSearch) {
        const haystack = [p.nome, p.brand || '', p.notes || ''].join(' ').toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortValue === 'name:asc') return a.nome.localeCompare(b.nome);
      if (sortValue === 'value:desc') return (b.value || 0) - (a.value || 0);
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

  const resetForm = () => {
    setNome('');
    setTipo('publi');
    setTipoPersonalizado('');
    setAvisoDias('');
    setBrand('');
    setValue('');
    setNotes('');
    setDriveUrl('');
    setColor(PROJECT_COLORS[Math.floor(Math.random() * PROJECT_COLORS.length)]);
  };

  const avisoInvalido = avisoDiasInvalido(tipo, avisoDias);

  const [criando, setCriando] = useState(false);
  const handleCreate = async () => {
    if (!nome.trim() || avisoInvalido || criando) return;
    const aviso = avisoDiasParaSalvar(tipo, avisoDias);
    if (aviso === 'invalid') return;
    const projeto: Projeto = {
      id: generateUUID(),
      userId: user?.id || '',
      nome: nome.trim(),
      tipo,
      tipoPersonalizado: tipo === 'outro' ? (tipoPersonalizado.trim() || null) : null,
      status: 'pendente',
      dataInicio: null,
      dataFim: null,
      avisoDias: aviso,
      metaConteudos: null,
      bibliotecaItemId: null,
      brand: brand.trim() || null,
      brandColor: null,
      color,
      value: isProjetoPubli(tipo) && value ? parseFloat(value) : null,
      currency: 'BRL',
      driveUrl: driveUrl.trim() || null,
      shareToken: null,
      notes: notes.trim() || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deletedAt: null,
      etapas: [],
      contentIds: [],
    };
    setCriando(true);
    try {
      await dispatch({ type: 'ADD_PROJETO', payload: projeto });
      resetForm();
      setShowForm(false);
    } catch {
      // O aviso de erro já saiu. O formulário continua com o que foi digitado.
    } finally {
      setCriando(false);
    }
  };

  const handleClose = () => { resetForm(); setShowForm(false); };

  const tiposSalvos = tiposPersonalizadosUsados(state.projetos);

  const createProjectDialog = (
        <Dialog open={showForm} onClose={handleClose} desktopMaxW="max-w-xl" ariaLabel="Novo projeto">
          <OverlayHeader title="Novo projeto" onClose={handleClose} />

          <OverlayBody className="stack-lg py-6">
            <label className="block stack-sm">
              <Text variant="label">Nome do projeto</Text>
              <input
                autoFocus
                value={nome}
                onChange={e => setNome(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') void handleCreate(); }}
                placeholder="Nome do projeto"
                className="input"
              />
            </label>
            <ProjetoEventoFields
              tipo={tipo}
              avisoDias={avisoDias}
              tipoPersonalizado={tipoPersonalizado}
              tiposSalvos={tiposSalvos}
              onTipoChange={setTipo}
              onAvisoDiasChange={setAvisoDias}
              onTipoPersonalizadoChange={setTipoPersonalizado}
            />
            {isProjetoPubli(tipo) ? (
              <label className="block stack-sm">
                <Text variant="label">Valor (R$)</Text>
                <input
                  value={value}
                  onChange={e => setValue(e.target.value)}
                  type="number"
                  placeholder="Valor (R$)"
                  className="input"
                />
              </label>
            ) : null}
            <label className="block stack-sm">
              <Text variant="label">Marca ou parceiro</Text>
              <input
                value={brand}
                onChange={e => setBrand(e.target.value)}
                placeholder="Marca ou parceiro"
                className="input"
              />
            </label>
            <ProjetoCorPicker value={color} onChange={setColor} />
            <label className="block stack-sm">
              <Text variant="label">Pasta no Drive</Text>
              <input
                value={driveUrl}
                onChange={e => setDriveUrl(e.target.value)}
                type="url"
                placeholder="Link da pasta no Drive (https://…)"
                className="input"
              />
            </label>
            <label className="block stack-sm">
              <Text variant="label">Notas</Text>
              <textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Notas do projeto"
                rows={3}
                className="input resize-none"
              />
            </label>
          </OverlayBody>

          <OverlayFooter className="pb-safe">
            <AppButton variant="secondary" onClick={handleClose} className="flex-1">
              Cancelar
            </AppButton>
            <AppButton
              variant="primary"
              onClick={() => void handleCreate()}
              disabled={!nome.trim() || avisoInvalido || criando}
              className="flex-1"
            >
              {criando ? 'Salvando…' : 'Criar projeto'}
            </AppButton>
          </OverlayFooter>
        </Dialog>
  );

  if (isMobile) {
    return (
      <>
        <div className="min-h-full bg-[var(--bg-primary)]">
          <ProjectsMobileScreen
            projetos={state.projetos}
            projectIdsWithEvents={projetosComEventos}
            onOpenProject={(projectId) => navigate(`/projetos/${projectId}`)}
            onCreateProject={() => setShowForm(true)}
          />
        </div>
        {createProjectDialog}
      </>
    );
  }

  return (
    <>
    <PageLayout
      header={
        <DesktopPageHeader
          section={PAGE_SECTION.agenda}
          title="Projetos"
          rowAlign="center"
          actions={(
            <AppButton
              onClick={() => setShowForm(true)}
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
            >
              Novo projeto
            </AppButton>
          )}
        />
      }
      toolbar={(
        <PageToolbar
          filters={
            <FilterBar
              searchValue={searchTerm}
              onSearchChange={setSearchTerm}
              searchPlaceholder="Buscar projeto ou marca"
              filters={[
                {
                  id: 'status',
                  label: 'Status',
                  value: statusFilter,
                  options: [
                    { label: 'Todos', value: 'todos' },
                    { label: 'Com eventos', value: 'com_eventos' },
                    { label: 'Sem eventos', value: 'sem_eventos' },
                  ],
                  onChange: value => setStatusFilter(value as StatusFilter),
                },
              ]}
              sortValue={sortValue}
              sortOptions={[
                { label: 'Atualizados', value: 'updatedAt:desc' },
                { label: 'Nome A–Z', value: 'name:asc' },
                { label: 'Maior valor', value: 'value:desc' },
              ]}
              onSortChange={setSortValue}
            />
          }
        />
      )}
    >
      {/* Lista */}
      {!projectsReady && state.projetos.length === 0 ? (
        <QueryViewState
          status={projectsError ? 'error' : 'loading'}
          emptyTitle={EMPTY.projetos.title}
          emptyDescription={EMPTY.projetos.description}
          skeletonVariant="card"
          skeletonCount={6}
          errorMessage="Não foi possível carregar os projetos."
          onRetry={() => { void ensureDataDomains(['projects'], { force: true }).catch(() => undefined); }}
        >
          {null}
        </QueryViewState>
      ) : projetos.length === 0 && state.projetos.length > 0 ? (
        // Há projetos, mas a busca ou o filtro esconderam todos: o caminho é limpar, não criar outro.
        <EmptyState
          icon={<Handshake className="h-10 w-10" />}
          title={searchTerm.trim() ? `Nada encontrado para "${searchTerm.trim()}"` : 'Nenhum projeto neste filtro'}
          description="Os seus projetos continuam aqui. Limpe a busca e o filtro para ver todos."
          action={
            <AppButton variant="secondary" onClick={() => { setSearchTerm(''); setStatusFilter('todos'); }}>
              Limpar busca e filtro
            </AppButton>
          }
        />
      ) : projetos.length === 0 ? (
        <EmptyState
          icon={<Handshake className="h-10 w-10" />}
          title={EMPTY.projetos.title}
          description={EMPTY.projetos.description}
          action={
            // Secundário: o primário da tela já é "Novo projeto", no cabeçalho (BUTTON_SYSTEM: 1 por tela).
            <AppButton variant="secondary" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>
              Novo projeto
            </AppButton>
          }
        />
      ) : (
        <div className="grid-content">
          {projetos.map(projeto => {
              const eventosDoProjeto = state.agendaItems.filter(a => a.projetoId === projeto.id);
              const eventoCount = eventosDoProjeto.length;
              const entrega = entregaDoProjeto(projeto, eventosDoProjeto, hojeKey);
              const livroId = projeto.bibliotecaItemId ?? projeto.livros?.[0]?.bibliotecaItemId;
              const coverUrl = state.bibliotecaItems.find(item => item.id === livroId)?.capaUrl;
              return (
                <Surface
                  key={projeto.id}
                  variant="interactive"
                  padding="md"
                  onClick={() => navigate(`/projetos/${projeto.id}`)}
                  className="relative flex flex-col gap-3 overflow-hidden"
                >
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 w-1"
                    style={{ backgroundColor: projeto.color || COR_PROJETO_PADRAO }}
                  />
                  <div className="flex items-start gap-3 pl-1">
                    {coverUrl ? (
                      <img
                        src={coverUrl}
                        alt=""
                        className="h-12 w-9 shrink-0 rounded-[var(--radius-input)] object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <span
                        aria-hidden
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-input)] t-body-strong text-[var(--text-primary)]"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${projeto.color || COR_PROJETO_PADRAO} 18%, var(--bg-secondary))`,
                          color: projeto.color ? tintedTextColor(projeto.color) : 'var(--text-primary)',
                        }}
                      >
                        {(projeto.brand || projeto.nome).trim().charAt(0).toUpperCase() || 'P'}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          aria-hidden
                          className="entity-color-dot h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{backgroundColor: projeto.color || COR_PROJETO_PADRAO}}
                        />
                        <Text variant="itemTitle" className="line-clamp-2">{projeto.nome}</Text>
                      </span>
                      {projeto.brand ? (
                        <Text variant="meta" className="mt-0.5 block truncate">{projeto.brand}</Text>
                      ) : null}
                    </div>
                    <Badge variant="neutral" className="shrink-0">{rotuloProjetoTipo(projeto.tipo, projeto.tipoPersonalizado)}</Badge>
                    {projeto.status ? (
                      <Badge variant="neutral" className="shrink-0">{PROJECT_STATUS_LABEL[projeto.status] ?? projeto.status}</Badge>
                    ) : null}
                  </div>
                  {entrega ? (
                    <Text
                      variant={entrega.tipo === 'passou' && destacarPrazos ? 'label' : 'meta'}
                      as="p"
                      className={cn(
                        'flex min-w-0 items-center gap-1.5 pl-1',
                        // Texto escuro e ícone colorido: a cor como texto pequeno fica abaixo de 4,5:1.
                        entrega.tipo === 'passou' && destacarPrazos && 'text-[var(--text-primary)]',
                      )}
                    >
                      {entrega.tipo === 'passou' && destacarPrazos
                        ? <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" aria-hidden />
                        : <CalendarDays className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden />}
                      <span className="truncate">
                        {entrega.tipo === 'passou' ? 'Data combinada passou: ' : 'Próxima: '}
                        {dia(entrega.data)} · {entrega.titulo}
                      </span>
                    </Text>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-1">
                    {isProjetoPubli(projeto.tipo) && projeto.value ? (
                      <span className="flex items-center gap-1 t-label text-[var(--text-secondary)]">
                        <DollarSign className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                        {projeto.value.toLocaleString('pt-BR', { style: 'currency', currency: projeto.currency || 'BRL' })}
                      </span>
                    ) : null}
                    {isProjetoEvento(projeto.tipo) && projeto.avisoDias != null ? (
                      <span className="text-2xs text-[var(--text-tertiary)]">
                        {rotuloAvisoDias(projeto.avisoDias)}
                      </span>
                    ) : null}
                    {eventoCount > 0 ? (
                      <span className="flex items-center gap-1 text-2xs text-[var(--text-tertiary)]">
                        <CalendarDays className="h-3.5 w-3.5" />
                        {eventoCount} {eventoCount === 1 ? 'evento' : 'eventos'}
                      </span>
                    ) : null}
                  </div>
                </Surface>
              );
            })}
          </div>
      )}
    </PageLayout>
    {createProjectDialog}
    </>
  );
}
