import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { AppButton } from '../../../components/ui/AppButton';
import { PlatformIcon } from '../../../components/ui/PlatformIcon';
import { SegmentTabs, type SegmentTabOption } from '../../../components/ui/SegmentTabs';
import { DesktopPageHeader } from '../../../layouts/page/DesktopPageHeader';
import { PageLayout } from '../../../layouts/page/PageLayout';
import { PAGE_SECTION } from '../../../layouts/navigation/navConfig';
import { Ajuda } from '../../../components/ui/Ajuda';
import { useAppContext } from '../../../context/AppContext';
import { useIsMobile } from '../../../hooks/useIsMobile';
import type { Platform } from '../../../lib/databaseTypes';
import { contasAtivas, iconeDaConta, ordenarContas, rotuloConta } from '../../contas/lib/contas';
import { BrandGuidePanel } from '../components/BrandGuidePanel';
import { DirecaoEditorialPanel } from '../components/DirecaoEditorialPanel';
import {
  abaEditorialDaUrl,
  ANCORA_IDENTIDADE,
  ANCORA_PLANEJAMENTO,
  ANCORA_REGRAS_E_AVISOS,
  APOIO_DA_ABA,
  APOIO_DA_CONTA,
  EDITORIAL_ABAS,
  ROTULO_DA_ABA,
  paramsDaAba,
  paramsDaConta,
  urlDaAbaAntiga,
} from '../lib/abasEditorial';

const ATALHOS_GERAL = [
  { id: ANCORA_IDENTIDADE, label: 'Identidade' },
  { id: ANCORA_PLANEJAMENTO, label: 'Planejamento' },
  { id: ANCORA_REGRAS_E_AVISOS, label: 'Regras e avisos' },
] as const;

export function EditorialPage() {
  const { state } = useAppContext();
  const isMobile = useIsMobile();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [formularioConta, setFormularioConta] = useState<Platform | 'nova' | null>(null);
  const [secaoAtiva, setSecaoAtiva] = useState<string>(ANCORA_IDENTIDADE);
  const contas = useMemo(
    () => ordenarContas(contasAtivas(state.platforms)),
    [state.platforms],
  );
  const abaParam = searchParams.get('aba');
  const abaFixa = abaEditorialDaUrl(abaParam);
  const noGuia = abaFixa === 'guia-de-marca';
  const novaConta = !noGuia && searchParams.get('novaConta') === '1';

  useEffect(() => {
    if (novaConta) setFormularioConta('nova');
  }, [novaConta]);

  useEffect(() => {
    const hash = location.hash.replace(/^#/, '');
    if (ATALHOS_GERAL.some(item => item.id === hash)) {
      setSecaoAtiva(hash);
    }
  }, [location.hash]);

  if (abaParam === 'series' || abaParam === 'quadros') {
    return <Navigate to="/series" replace />;
  }

  const destinoAntigo = urlDaAbaAntiga(searchParams, location.hash, contas[0]?.id ?? null);
  if (destinoAntigo) {
    return <Navigate to={destinoAntigo} replace />;
  }

  const contaParam = noGuia ? null : searchParams.get('conta');
  const conta = contas.find(item => item.id === contaParam) ?? null;
  if (contaParam && !conta) {
    const params = paramsDaAba(searchParams, 'geral').toString();
    return <Navigate to={`/editorial${params ? `?${params}` : ''}`} replace />;
  }

  const abaAtiva = conta?.id ?? abaFixa;
  const noGeral = abaAtiva === 'geral';
  const abaOptions: SegmentTabOption[] = [
    ...EDITORIAL_ABAS.map(id => ({ id, label: ROTULO_DA_ABA[id] })),
    ...contas.map(item => ({
      id: item.id,
      label: rotuloConta(item),
      icon: <PlatformIcon platform={iconeDaConta(item)} className="h-4 w-4" />,
    })),
  ];
  const apoio = conta ? APOIO_DA_CONTA : APOIO_DA_ABA[abaFixa];

  const adicionarConta = (
    <AppButton
      variant="secondary"
      size="sm"
      className="shrink-0"
      leftIcon={<Plus className="h-4 w-4" />}
      onClick={() => setFormularioConta('nova')}
    >
      Adicionar conta
    </AppButton>
  );

  const handleAbaChange = (novaAba: string) => {
    const fixa = EDITORIAL_ABAS.find(aba => aba === novaAba);
    setSearchParams(prev => fixa ? paramsDaAba(prev, fixa) : paramsDaConta(prev, novaAba), { replace: true });
  };

  const mudarFormulario = (valor: Platform | 'nova' | null) => {
    setFormularioConta(valor);
    if (valor == null && novaConta) {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.delete('novaConta');
        return next;
      }, { replace: true });
    }
  };

  const rolarParaSecao = (id: string) => {
    setSecaoAtiva(id);
    const alvo = document.getElementById(id);
    if (alvo) {
      alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (window.location.hash !== `#${id}`) {
      window.history.replaceState(null, '', `${location.pathname}${location.search}#${id}`);
    }
  };

  const atalhosSecoes = noGeral ? (
    <nav
      aria-label="Atalhos das seções"
      className="mobile-h-scroll scrollbar-none flex items-center gap-6 pt-2"
    >
      {ATALHOS_GERAL.map(secao => {
        const ativa = secaoAtiva === secao.id;
        return (
          <a
            key={secao.id}
            href={`#${secao.id}`}
            aria-current={ativa ? 'location' : undefined}
            onClick={event => {
              event.preventDefault();
              rolarParaSecao(secao.id);
            }}
            className={ativa
              ? `inline-flex shrink-0 items-center py-1 t-label pointer-coarse:min-h-11 ${isMobile ? 'border-b-2 border-[var(--text-primary)] text-[var(--text-primary)]' : 'text-[var(--brand-accent-text)]'} transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]`
              : 'inline-flex shrink-0 items-center py-1 t-label pointer-coarse:min-h-11 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]'}
          >
            {secao.label}
          </a>
        );
      })}
    </nav>
  ) : null;

  const abasDesktop = (
    <div className="flex min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1">
        <SegmentTabs
          options={abaOptions}
          value={abaAtiva}
          onChange={handleAbaChange}
          ariaLabel="Abas do Editorial"
        />
      </div>
      {!noGuia ? adicionarConta : null}
    </div>
  );

  return (
    <PageLayout
      header={(
        <DesktopPageHeader
          section={PAGE_SECTION.estrategia}
          title="Editorial"
          subtitle="Definições que orientam o conteúdo, a rotina e os avisos do planejamento."
          rowAlign="center"
        />
      )}
      navigation={(
        <div className="stack-xs">
          <div className="flex min-w-0 items-center gap-1">
            <div className="min-w-0 flex-1">{abasDesktop}</div>
            <Ajuda alinhar="fim" rotulo="Sobre esta aba" texto={apoio} />
          </div>
          {atalhosSecoes}
        </div>
      )}
      mobileToolbar={(
        <div className="stack-xs">
          <div className="flex min-w-0 items-center gap-1.5">
            <div className="mobile-h-scroll scrollbar-none min-w-0 flex-1">
              <SegmentTabs
                options={abaOptions}
                value={abaAtiva}
                onChange={handleAbaChange}
                ariaLabel="Abas do Editorial"
                className="w-max"
              />
            </div>
            {!noGuia ? (
              <AppButton
                variant="secondary"
                size="sm"
                iconOnly
                aria-label="Adicionar conta"
                title="Adicionar conta"
                onClick={() => setFormularioConta('nova')}
              >
                <Plus className="h-4 w-4" />
              </AppButton>
            ) : null}
            <Ajuda alinhar="fim" rotulo="Sobre esta aba" texto={apoio} />
          </div>
          {atalhosSecoes}
        </div>
      )}
    >
      {noGuia ? <BrandGuidePanel /> : (
        <DirecaoEditorialPanel
          conta={conta}
          formularioConta={formularioConta}
          onFormularioConta={mudarFormulario}
        />
      )}
    </PageLayout>
  );
}
