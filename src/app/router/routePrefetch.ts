import {importPage} from './chunkReload';
import {getRouteDataDomains} from './routeDataDomains';

type RouteLoader = () => Promise<unknown>;

const loadDashboard = () => importPage(() => import('../../features/dashboard/pages/DashboardPage'));
const loadCreation = () => importPage(() => import('../../features/creation/pages/CreationHubPage'));
const loadCaptions = () => importPage(() => import('../../features/captions/pages/CaptionsPage'));
const loadTranscription = () => importPage(() => import('../../features/transcription/pages/TranscriptionPage'));
const loadContentDetail = () => importPage(() => import('../../features/contents/pages/ContentDetailPage'));
const loadCalendar = () => importPage(() => import('../../features/editorial-calendar/pages/EditorialCalendarPage'));
const loadPlanejamento = () => importPage(() => import('../../features/planejamento/pages/PlanejamentoPage'));
const loadEditorial = () => importPage(() => import('../../features/editorial/pages/EditorialPage'));
const loadLibrary = () => importPage(() => import('../../features/library/pages/LibraryPage'));
const loadLibraryAnalysis = () => importPage(() => import('../../features/library-analytics/pages/AnalyticsPage'));
const loadLibraryAnnotations = () => importPage(() => import('../../features/library/pages/LibraryAnnotationsPage'));
const loadBookDetail = () => importPage(() => import('../../features/library/pages/BookDetailPage'));
const loadSettings = () => importPage(() => import('../../features/settings/pages/SettingsPage'));
const loadProfile = () => importPage(() => import('../../features/settings/pages/ProfileSettingsPage'));
const loadPillarEdit = () => importPage(() => import('../../features/settings/pages/PillarEditPage'));
const loadSeries = () => importPage(() => import('../../features/settings/pages/SeriesSettingsPage'));
const loadSeriesEdit = () => importPage(() => import('../../features/settings/pages/SeriesEditPage'));
const loadSeriesScripts = () => importPage(() => import('../../features/settings/pages/SeriesScriptsPage'));
const loadClube = () => importPage(() => import('../../features/clubes/pages/ClubePage'));
const loadAnalises = () => importPage(() => import('../../features/analises/pages/AnalisesPage'));
const loadProjects = () => importPage(() => import('../../features/projects/pages/ProjectsPage'));
const loadProjectDetail = () => importPage(() => import('../../features/projects/pages/ProjectDetailPage'));
const loadRecording = () => importPage(() => import('../../features/recording/pages/RecordingPage'));
const loadRecordingBlock = () => importPage(() => import('../../features/recording/pages/RecordingBlockPage'));
const loadCampanhaPublica = () => importPage(() => import('../../features/projects/pages/CampanhaPublicaPage'));
const loadMcpOAuth = () => importPage(() => import('../../features/auth/pages/McpOAuthPage'));
const loadFolbitOAuthConsent = () => importPage(() => import('../../features/auth/pages/FolbitOAuthConsentPage'));
const loadFolbitOAuthCallback = () => importPage(() => import('../../features/auth/pages/FolbitOAuthCallbackPage'));
const loadMenuMobile = () => importPage(() => import('../../mobile/screens/menu/MenuMobileScreen'));

/** Same import functions React.lazy uses, so a prefetch fills the module cache. */
export const routeLoaders = {
  dashboard: loadDashboard,
  creation: loadCreation,
  captions: loadCaptions,
  transcription: loadTranscription,
  contentDetail: loadContentDetail,
  calendar: loadCalendar,
  planejamento: loadPlanejamento,
  editorial: loadEditorial,
  library: loadLibrary,
  libraryAnalysis: loadLibraryAnalysis,
  libraryAnnotations: loadLibraryAnnotations,
  bookDetail: loadBookDetail,
  settings: loadSettings,
  profile: loadProfile,
  pillarEdit: loadPillarEdit,
  series: loadSeries,
  seriesEdit: loadSeriesEdit,
  seriesScripts: loadSeriesScripts,
  clube: loadClube,
  analises: loadAnalises,
  projects: loadProjects,
  projectDetail: loadProjectDetail,
  recording: loadRecording,
  recordingBlock: loadRecordingBlock,
  campanhaPublica: loadCampanhaPublica,
  mcpOAuth: loadMcpOAuth,
  folbitOAuthConsent: loadFolbitOAuthConsent,
  folbitOAuthCallback: loadFolbitOAuthCallback,
  menuMobile: loadMenuMobile,
} as const;

const started = new Set<RouteLoader>();

function start(loader: RouteLoader) {
  if (started.has(loader)) return;
  started.add(loader);
  void loader().catch(() => {
    started.delete(loader);
  });
}

const PRIMARY_LOADERS: RouteLoader[] = [
  loadDashboard,
  loadCreation,
  loadCaptions,
  loadTranscription,
  loadCalendar,
  loadPlanejamento,
  loadEditorial,
  loadLibrary,
  loadSettings,
  loadSeries,
  loadAnalises,
  loadProjects,
  loadRecording,
  // Abertos pelo clique num card, não pelo menu. Sem isso a primeira abertura espera o chunk.
  loadContentDetail,
  loadBookDetail,
  loadProjectDetail,
  loadRecordingBlock,
];

export function loaderForPath(pathname: string): RouteLoader | null {
  const path = pathname.split('#')[0].split('?')[0];

  if (path === '/hoje') return loadDashboard;
  if (path === '/dashboard') return loadCreation;
  if (path === '/menu') return loadMenuMobile;
  if (path === '/criacao/legendas') return loadCaptions;
  if (path === '/criacao/transcricao') return loadTranscription;
  if (path.startsWith('/criacao') || path === '/conteudos') return loadCreation;
  if (path.startsWith('/conteudos/')) return loadContentDetail;
  if (path.startsWith('/calendario')) return loadCalendar;
  if (path.startsWith('/planejamento') || path.startsWith('/programacao')) return loadPlanejamento;
  if (path === '/editorial') return loadEditorial;
  if (path === '/editorial/pilares/nova' || path.startsWith('/editorial/pilares/')) return loadPillarEdit;
  if (path === '/editorial/series/nova' || path === '/series/nova' || path === '/series/novo') return loadSeriesEdit;
  if (path.startsWith('/editorial/series/')) return loadSeriesEdit;
  if (path === '/biblioteca/analise') return loadLibraryAnalysis;
  if (path === '/biblioteca/anotacoes') return loadLibraryAnnotations;
  if (path === '/biblioteca') return loadLibrary;
  if (path.startsWith('/biblioteca/')) return loadBookDetail;
  if (path === '/projetos') return loadProjects;
  if (path.startsWith('/projetos/')) return loadProjectDetail;
  if (path === '/gravacao') return loadRecording;
  if (path.startsWith('/gravacao/')) return loadRecordingBlock;
  if (path === '/configuracoes/perfil') return loadProfile;
  if (path === '/configuracoes/guia-de-marca') return loadEditorial;
  if (path === '/configuracoes/pilares') return loadEditorial;
  if (path === '/configuracoes/regras') return loadEditorial;
  if (path.startsWith('/configuracoes/pilares/')) return loadPillarEdit;
  if (path === '/configuracoes/series') return loadSeries;
  if (path.startsWith('/configuracoes/series/')) {
    return path.endsWith('/editar') || path.endsWith('/nova') ? loadSeriesEdit : loadSeriesScripts;
  }
  if (path === '/series') return loadSeries;
  if (path.startsWith('/series/') && (path.endsWith('/editar') || path.endsWith('/quadros/novo'))) return loadSeriesEdit;
  if (path.startsWith('/series/')) return loadSeriesScripts;
  if (path.startsWith('/clubes/')) return loadClube;
  // Contas e horários é uma aba do Editorial.
  if (path === '/contas' || path.startsWith('/configuracoes/plataformas') || path.startsWith('/configuracoes/horarios')) return loadEditorial;
  if (path === '/analises') return loadAnalises;
  if (path.startsWith('/configuracoes/templates')) return loadSeries;
  if (path.startsWith('/configuracoes')) return loadSettings;
  return null;
}

/** Warm the chunk for a nav target. Safe to call repeatedly. */
export function prefetchRoute(href: string) {
  const loader = loaderForPath(href);
  if (loader) start(loader);
}

/** Chunk e dados da rota. O segundo argumento já ignora domínio em voo ou carregado. */
export function warmRoute(
  href: string,
  ensureDataDomains?: (domains: ReturnType<typeof getRouteDataDomains>) => Promise<void> | void,
) {
  prefetchRoute(href);
  if (!ensureDataDomains) return;
  const domains = getRouteDataDomains(href);
  if (domains.length === 0) return;
  void Promise.resolve(ensureDataDomains(domains)).catch(() => undefined);
}

/** Warm the sidebar destinations after the shell is on screen. */
export function prefetchPrimaryRoutes() {
  for (const loader of PRIMARY_LOADERS) start(loader);
}
