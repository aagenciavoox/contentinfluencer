import { Loader2 } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Navigate, useLocation, useParams, type RouteObject } from 'react-router-dom';
import { AppShell } from '../../layouts/app/AppShell';
import { LoginRoute, RequireAuth } from './RequireAuth';
import { ModuleRoute } from './ModuleRoute';
import { RouteDataBoundary } from './RouteDataBoundary';
import { LegacyCreationRedirect } from '../../features/creation/components/LegacyCreationRedirect';
import { ChunkLoadError } from './ChunkLoadError';
import { routeLoaders } from './routePrefetch';

const CampanhaPublicaPage = lazy(() => routeLoaders.campanhaPublica().then(module => ({ default: module.CampanhaPublicaPage })));
const McpOAuthPage = lazy(() => routeLoaders.mcpOAuth().then(module => ({ default: module.McpOAuthPage })));
const FolbitOAuthConsentPage = lazy(() => routeLoaders.folbitOAuthConsent().then(module => ({ default: module.FolbitOAuthConsentPage })));
const FolbitOAuthCallbackPage = lazy(() => routeLoaders.folbitOAuthCallback().then(module => ({ default: module.FolbitOAuthCallbackPage })));
const MenuMobileScreen = lazy(() => routeLoaders.menuMobile().then(module => ({ default: module.MenuMobileScreen })));
const Creation = lazy(() => routeLoaders.creation().then(module => ({ default: module.CreationHubPage })));
const Legendas = lazy(() => routeLoaders.captions().then(module => ({ default: module.CaptionsPage })));
const Transcricao = lazy(() => routeLoaders.transcription().then(module => ({ default: module.TranscriptionPage })));
const ContentDetail = lazy(() => routeLoaders.contentDetail().then(module => ({ default: module.ContentDetailPage })));
const EditorialCalendar = lazy(() => routeLoaders.calendar().then(module => ({ default: module.EditorialCalendarPage })));
const Planejamento = lazy(() => routeLoaders.planejamento().then(module => ({ default: module.PlanejamentoPage })));
const Editorial = lazy(() => routeLoaders.editorial().then(module => ({ default: module.EditorialPage })));
const Biblioteca = lazy(() => routeLoaders.library().then(module => ({ default: module.LibraryPage })));
const Analise = lazy(() => routeLoaders.libraryAnalysis().then(module => ({ default: module.AnalyticsPage })));
const LibraryAnnotations = lazy(() => routeLoaders.libraryAnnotations().then(module => ({ default: module.LibraryAnnotationsPage })));
const BookDetail = lazy(() => routeLoaders.bookDetail().then(module => ({ default: module.BookDetailPage })));
const Settings = lazy(() => routeLoaders.settings().then(module => ({ default: module.SettingsPage })));
const PerfilSettings = lazy(() => routeLoaders.profile().then(module => ({ default: module.ProfileSettingsPage })));
const PilarEditar = lazy(() => routeLoaders.pillarEdit().then(module => ({ default: module.PillarEditPage })));
const SeriesSettings = lazy(() => routeLoaders.series().then(module => ({ default: module.SeriesSettingsPage })));
const SeriesEditar = lazy(() => routeLoaders.seriesEdit().then(module => ({ default: module.SeriesEditPage })));
const SeriesRoteiros = lazy(() => routeLoaders.seriesScripts().then(module => ({ default: module.SeriesScriptsPage })));
const Clube = lazy(() => routeLoaders.clube().then(module => ({ default: module.ClubePage })));
const Analises = lazy(() => routeLoaders.analises().then(module => ({ default: module.AnalisesPage })));
const Projetos = lazy(() => routeLoaders.projects().then(module => ({ default: module.ProjectsPage })));
const ProjetoDetalhe = lazy(() => routeLoaders.projectDetail().then(module => ({ default: module.ProjectDetailPage })));
const Gravacao = lazy(() => routeLoaders.recording().then(module => ({ default: module.RecordingPage })));
const GravacaoBloco = lazy(() => routeLoaders.recordingBlock().then(module => ({ default: module.RecordingBlockPage })));
const Dashboard = lazy(() => routeLoaders.dashboard().then(module => ({ default: module.DashboardPage })));

function LegacyPillarEditRedirect() {
  const { pilarId } = useParams<{ pilarId: string }>();
  const { search, hash } = useLocation();
  return <Navigate to={`/editorial/pilares/${pilarId ?? ''}${search}${hash}`} replace />;
}

function LegacySeriesEditRedirect() {
  const { serieId } = useParams<{ serieId: string }>();
  const { search, hash } = useLocation();
  return <Navigate to={`/series/${serieId ?? ''}/editar${search}${hash}`} replace />;
}

function LegacySeriesNewRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={`/series/novo${search}${hash}`} replace />;
}

function LegacySeriesScriptsRedirect() {
  const { serieId } = useParams<{ serieId: string }>();
  const { search, hash } = useLocation();
  return <Navigate to={`/series/${serieId ?? ''}${search}${hash}`} replace />;
}

export function buildAppRoutes(): RouteObject[] {
  return [
    {
      path: '/share/:token',
      errorElement: <ChunkLoadError />,
      element: (
        <Suspense
          fallback={(
            <div className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)]">
              <Loader2 className="h-8 w-8 animate-spin text-[var(--text-tertiary)]" aria-hidden="true" />
            </div>
          )}
        >
          <CampanhaPublicaPage />
        </Suspense>
      ),
    },
    {
      path: '/oauth/mcp',
      errorElement: <ChunkLoadError />,
      element: (
        <Suspense
          fallback={(
            <div className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)]">
              <Loader2 className="h-8 w-8 animate-spin text-[var(--text-tertiary)]" aria-hidden="true" />
            </div>
          )}
        >
          <McpOAuthPage />
        </Suspense>
      ),
    },
    {
      path: '/login',
      element: <LoginRoute />,
    },
    {
      element: <RequireAuth />,
      children: [
        {
          path: '/oauth/folbit',
          errorElement: <ChunkLoadError />,
          element: (
            <Suspense
              fallback={(
                <div className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)]">
                  <Loader2 className="h-8 w-8 animate-spin text-[var(--text-tertiary)]" aria-hidden="true" />
                </div>
              )}
            >
              <FolbitOAuthConsentPage />
            </Suspense>
          ),
        },
        {
          path: '/integracoes/folbit/callback',
          errorElement: <ChunkLoadError />,
          element: (
            <Suspense
              fallback={(
                <div className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)]">
                  <Loader2 className="h-8 w-8 animate-spin text-[var(--text-tertiary)]" aria-hidden="true" />
                </div>
              )}
            >
              <FolbitOAuthCallbackPage />
            </Suspense>
          ),
        },
        {
          element: <AppShell />,
          children: [
            {
              element: <RouteDataBoundary />,
              errorElement: <ChunkLoadError />,
              children: [
                { path: '/', element: <Navigate to="/criacao" replace /> },
                { path: '/dashboard', element: <Navigate to="/criacao" replace /> },
                { path: '/hoje', element: <Dashboard /> },
                { path: '/criacao', element: <Creation /> },
                { path: '/criacao/legendas', element: <Legendas /> },
                { path: '/criacao/transcricao', element: <Transcricao /> },
                { path: '/conteudos', element: <LegacyCreationRedirect source="contents" /> },
                { path: '/conteudos/historico', element: <LegacyCreationRedirect source="contents" /> },
                { path: '/conteudos/publicados', element: <LegacyCreationRedirect source="contents" /> },
                { path: '/conteudos/:id', element: <ContentDetail /> },
                { path: '/ideias', element: <LegacyCreationRedirect source="ideas" /> },
                {
                  path: '/calendario',
                  element: (
                    <ModuleRoute module="calendar">
                      <EditorialCalendar />
                    </ModuleRoute>
                  ),
                },
                { path: '/editorial', element: <Editorial /> },
                {
                  path: '/analises',
                  element: (
                    <ModuleRoute module="analyses">
                      <Analises />
                    </ModuleRoute>
                  ),
                },
                { path: '/contas', element: <Navigate to="/editorial?aba=contas" replace /> },
                { path: '/editorial/pilares/nova', element: <PilarEditar /> },
                { path: '/editorial/pilares/:pilarId', element: <PilarEditar /> },
                { path: '/editorial/series/nova', element: <Navigate to="/series/novo" replace /> },
                { path: '/editorial/series/:serieId', element: <LegacySeriesEditRedirect /> },
                {
                  path: '/planejamento',
                  element: (
                    <ModuleRoute module="calendar">
                      <Planejamento />
                    </ModuleRoute>
                  ),
                },
                {
                  path: '/programacao',
                  element: <Navigate to="/planejamento" replace />,
                },
                {
                  path: '/biblioteca',
                  element: (
                    <ModuleRoute module="library">
                      <Biblioteca />
                    </ModuleRoute>
                  ),
                },
                {
                  path: '/biblioteca/analise',
                  element: (
                    <ModuleRoute module="library">
                      <Analise />
                    </ModuleRoute>
                  ),
                },
                {
                  path: '/biblioteca/anotacoes',
                  element: (
                    <ModuleRoute module="library">
                      <LibraryAnnotations />
                    </ModuleRoute>
                  ),
                },
                {
                  path: '/biblioteca/:id',
                  element: (
                    <ModuleRoute module="library">
                      <BookDetail />
                    </ModuleRoute>
                  ),
                },
                {
                  path: '/projetos',
                  element: (
                    <ModuleRoute module="projects">
                      <Projetos />
                    </ModuleRoute>
                  ),
                },
                {
                  path: '/projetos/:id',
                  element: (
                    <ModuleRoute module="projects">
                      <ProjetoDetalhe />
                    </ModuleRoute>
                  ),
                },
                {
                  path: '/gravacao',
                  element: (
                    <ModuleRoute module="recording">
                      <Gravacao />
                    </ModuleRoute>
                  ),
                },
                {
                  path: '/gravacao/:id',
                  element: (
                    <ModuleRoute module="recording">
                      <GravacaoBloco />
                    </ModuleRoute>
                  ),
                },
                // Aba Menu da barra inferior do celular; no desktop volta para Criação.
                { path: '/menu', element: <MenuMobileScreen /> },
                { path: '/configuracoes', element: <Settings /> },
                { path: '/configuracoes/perfil', element: <PerfilSettings /> },
                { path: '/configuracoes/guia-de-marca', element: <Navigate to="/editorial?aba=guia-de-marca" replace /> },
                { path: '/configuracoes/pilares', element: <Navigate to="/editorial?aba=direcao" replace /> },
                { path: '/configuracoes/pilares/nova', element: <Navigate to="/editorial/pilares/nova" replace /> },
                {
                  path: '/configuracoes/pilares/:pilarId/editar',
                  element: <LegacyPillarEditRedirect />,
                },
                { path: '/configuracoes/aparencia', element: <Navigate to="/configuracoes" replace /> },
                { path: '/configuracoes/looks', element: <Navigate to="/configuracoes" replace /> },
                { path: '/configuracoes/regras', element: <Navigate to="/editorial?aba=ajustes" replace /> },
                { path: '/series', element: <SeriesSettings /> },
                { path: '/clubes/:clubeId', element: <Clube /> },
                { path: '/series/novo', element: <SeriesEditar /> },
                { path: '/series/nova', element: <LegacySeriesNewRedirect /> },
                { path: '/series/:serieId/editar', element: <SeriesEditar /> },
                { path: '/series/:serieId/quadros/novo', element: <SeriesEditar /> },
                { path: '/series/:serieId/roteiros', element: <LegacySeriesScriptsRedirect /> },
                { path: '/series/:serieId/criacao-em-massa', element: <SeriesRoteiros /> },
                { path: '/series/:serieId/temporadas/:temporadaId', element: <SeriesRoteiros /> },
                { path: '/series/:serieId', element: <SeriesRoteiros /> },
                { path: '/configuracoes/series', element: <Navigate to="/series" replace /> },
                { path: '/configuracoes/series/nova', element: <Navigate to="/series/novo" replace /> },
                {
                  path: '/configuracoes/series/:serieId/editar',
                  element: <LegacySeriesEditRedirect />,
                },
                {
                  path: '/configuracoes/series/:serieId/roteiros',
                  element: <LegacySeriesScriptsRedirect />,
                },
                { path: '/configuracoes/plataformas', element: <Navigate to="/editorial?aba=contas" replace /> },
                { path: '/configuracoes/templates', element: <Navigate to="/series" replace /> },
                { path: '/configuracoes/horarios', element: <Navigate to="/editorial?aba=contas" replace /> },
                { path: '/contents', element: <LegacyCreationRedirect source="contents" /> },
                { path: '/ideas', element: <LegacyCreationRedirect source="ideas" /> },
                { path: '/analise', element: <Navigate to="/biblioteca/analise" replace /> },
                { path: '/calendar', element: <Navigate to="/calendario" replace /> },
                { path: '/results', element: <Navigate to="/criacao" replace /> },
                { path: '/configuracoes/dna', element: <Navigate to="/criacao" replace /> },
                { path: '/settings/*', element: <Navigate to="/configuracoes" replace /> },
                { path: '*', element: <Navigate to="/criacao" replace /> },
              ],
            },
          ],
        },
      ],
    },
  ];
}
