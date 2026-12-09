import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AppButton } from '../../components/ui/AppButton';
import { Surface } from '../../components/ui/Surface';
import { Text } from '../../components/ui/Text';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  failed: boolean;
}

/** Última rede de proteção: erro fora das rotas (provedores, shell) não deixa a tela em branco. */
export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[AppErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)] p-6">
        <Surface variant="outlined" padding="md" className="stack-sm w-full max-w-md">
          <Text variant="sectionTitle">Algo saiu do lugar</Text>
          <Text variant="secondary">
            O app encontrou um problema inesperado. Recarregue a página para continuar; o que já foi salvo continua guardado.
          </Text>
          <AppButton variant="primary" onClick={() => window.location.reload()}>
            Recarregar
          </AppButton>
        </Surface>
      </div>
    );
  }
}
