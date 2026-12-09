import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ConfirmModal } from '../../../components/feedback/modals/ConfirmModal';
import { AppButton } from '../../../components/ui/AppButton';
import { MoreMenu } from '../../../components/ui/MoreMenu';
import { Text } from '../../../components/ui/Text';
import { useAppContext } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { DesktopPageHeader } from '../../../layouts/page/DesktopPageHeader';
import { returnTo } from '../../../lib/navigation/goBack';
import { PageLayout } from '../../../layouts/page/PageLayout';
import { PAGE_SECTION } from '../../../layouts/navigation/navConfig';
import type { Pilar } from '../../../lib/databaseTypes';
import { CONFIRM } from '../../../lib/uiCopy';
import { MobileStickyActionBar } from '../../../mobile/components/MobileStickyActionBar';
import { contasAtivas } from '../../contas/lib/contas';
import {
  patchSerieAoVincularPilar,
  serieLigadaAoPilar,
} from '../../editorial/lib/vincularSerieAoPilar';
import {
  PilarEditForm,
  type PilarEditChromeState,
  type PilarEditSavePayload,
} from '../components/PilarEditForm';

function PilarEditHeaderActions({
  isCreate,
  pilarId,
  onDelete,
  chrome,
  apenasMenu = false,
}: {
  isCreate: boolean;
  pilarId?: string;
  onDelete?: () => void;
  chrome: PilarEditChromeState | null;
  apenasMenu?: boolean;
}) {
  const menu = !isCreate && onDelete ? (
    <MoreMenu
      items={[
        ...(!isCreate && pilarId ? [{
          label: 'Copiar ID',
          onClick: () => { void navigator.clipboard.writeText(pilarId); },
        }] : []),
        {
          label: CONFIRM.excluirPilar.confirmLabel,
          tone: 'danger' as const,
          onClick: onDelete,
        },
      ]}
    />
  ) : null;

  if (apenasMenu) {
    return menu ? <div className="flex items-center justify-end">{menu}</div> : null;
  }
  if (!chrome) return null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {menu}
      <AppButton variant="secondary" size="sm" onClick={chrome.handleCancel}>
        Cancelar
      </AppButton>
      <AppButton
        variant="primary"
        size="sm"
        onClick={chrome.handleSave}
        disabled={!chrome.canSave}
      >
        Salvar alterações
      </AppButton>
    </div>
  );
}

export function PillarEditPage() {
  const { state, dispatch } = useAppContext();
  const { user } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { pilarId } = useParams<{ pilarId: string }>();
  const [chrome, setChrome] = useState<PilarEditChromeState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isCreate = !pilarId || pilarId === 'nova';
  const editingPilar = useMemo(
    () => (isCreate ? null : state.pilares.find(pilar => pilar.id === pilarId) ?? null),
    [isCreate, pilarId, state.pilares],
  );

  // Ids das contas ativas. O formulário mostra cada uma com plataforma e @.
  const platformNames = useMemo(
    () => contasAtivas(state.platforms).map(platform => platform.id),
    [state.platforms],
  );

  const initialLinkedSerieIds = useMemo(() => {
    if (isCreate || !editingPilar) return [];
    return state.series
      .filter(serie => serieLigadaAoPilar(serie, editingPilar.id))
      .map(serie => serie.id);
  }, [editingPilar, isCreate, state.series]);

  const destinoLista = '/editorial?aba=direcao';
  const backToList = () => returnTo(navigate, destinoLista);
  const sairParaLista = () => navigate(destinoLista, { replace: true });

  const syncSeriesLinks = useCallback(
    (pilarIdToLink: string, linkedSerieIds: string[]) => {
      for (const serie of state.series) {
        const patch = patchSerieAoVincularPilar(
          serie,
          pilarIdToLink,
          linkedSerieIds.includes(serie.id),
        );
        if (!patch) continue;

        dispatch({
          type: 'UPDATE_SERIE',
          payload: {
            ...serie,
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        });
      }
    },
    [dispatch, state.series],
  );

  const handleSave = ({ pilar, linkedSerieIds }: PilarEditSavePayload) => {
    const payload = {...pilar, userId: pilar.userId || user?.id || ''};
    const exists = state.pilares.find(item => item.id === payload.id);

    if (exists) {
      dispatch({type: 'UPDATE_PILAR', payload});
    } else {
      dispatch({type: 'ADD_PILAR', payload});
    }

    syncSeriesLinks(payload.id, linkedSerieIds);
    sairParaLista();
  };

  const handleDelete = () => {
    if (!editingPilar) return;
    dispatch({type: 'DELETE_PILAR', payload: editingPilar.id});
    sairParaLista();
  };

  const lastEditLabel = editingPilar?.updatedAt
    ? `Última edição ${formatDistanceToNow(new Date(editingPilar.updatedAt), {addSuffix: true, locale: ptBR})} por você.`
    : null;

  const pageTitle = isCreate ? 'Novo pilar' : 'Editar pilar';
  const handleChromeChange = useCallback((next: PilarEditChromeState) => {
    setChrome(next);
  }, []);

  if (!isCreate && !editingPilar) {
    return (
      <PageLayout>
        <div className="mx-auto max-w-3xl text-center">
          <Text variant="body" className="text-[var(--text-tertiary)]">
            Este pilar não existe mais.
          </Text>
          <AppButton variant="secondary" className="mt-4" onClick={backToList}>
            Voltar para pilares
          </AppButton>
        </div>
      </PageLayout>
    );
  }

  const formKey = editingPilar?.id || 'new';

  const formElement = (
    <PilarEditForm
      key={formKey}
      initial={editingPilar ?? {}}
      platformNames={platformNames}
      series={state.series}
      postingTimeEntries={state.postingTimeEntries}
      platforms={state.platforms}
      initialLinkedSerieIds={initialLinkedSerieIds}
      pilares={state.pilares}
      onSave={handleSave}
      onCancel={backToList}
      onChromeChange={handleChromeChange}
      lastEditLabel={lastEditLabel}
    />
  );

  const headerActions = (
    <PilarEditHeaderActions
      isCreate={isCreate}
      pilarId={isCreate ? undefined : pilarId}
      onDelete={() => setConfirmDelete(true)}
      chrome={chrome}
    />
  );

  const mobileHeaderActions = !isCreate ? (
    <PilarEditHeaderActions
      isCreate={isCreate}
      pilarId={pilarId}
      onDelete={() => setConfirmDelete(true)}
      chrome={chrome}
      apenasMenu
    />
  ) : undefined;

  return (
    <>
      <PageLayout
        contentStack="dense"
        header={
          <DesktopPageHeader
            section={PAGE_SECTION.estrategia}
            backLabel="Pilares"
            backTo="/editorial?aba=direcao"
            title={pageTitle}
            rowAlign="center"
            actions={headerActions}
          />
        }
        mobileHeader={mobileHeaderActions}
      >
        <div className={isMobile ? 'w-full pb-24' : 'w-full'}>{formElement}</div>
      </PageLayout>

      {isMobile && chrome ? (
        <MobileStickyActionBar
          aboveBottomNav={false}
          ariaLabel="Ações do pilar"
          secondaryAction={{
            label: 'Cancelar',
            onClick: chrome.handleCancel,
          }}
          primaryAction={{
            label: 'Salvar',
            onClick: chrome.handleSave,
            disabled: !chrome.canSave,
          }}
        />
      ) : null}

      <ConfirmModal
        open={confirmDelete}
        message={CONFIRM.excluirPilar.message}
        confirmLabel={CONFIRM.excluirPilar.confirmLabel}
        cancelLabel={CONFIRM.excluirPilar.cancelLabel}
        onConfirm={() => {
          handleDelete();
          setConfirmDelete(false);
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
