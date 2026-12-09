import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppSelector } from '../../context/AppContext';
import { getModuleFlags, type ModuleFlagKey } from '../../features/settings/lib/moduleFlags';

interface ModuleRouteProps {
  module: ModuleFlagKey;
  children: ReactNode;
}

export function ModuleRoute({ module, children }: ModuleRouteProps) {
  const preferences = useAppSelector(s => s.preferences);
  const moduleFlags = getModuleFlags(preferences);

  if (!moduleFlags[module]) {
    return <Navigate to="/criacao" replace />;
  }

  return <>{children}</>;
}
