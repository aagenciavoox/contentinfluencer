import { Search } from 'lucide-react';
import { AppButton } from './AppButton';

/** Em listas filtradas, a alternativa muda só o escopo anunciado e preserva a consulta. */
export function ExpandSearchAction({ label, onExpand }: { label: string; onExpand: () => void }) {
  return (
    <AppButton
      type="button"
      variant="secondary"
      leftIcon={<Search aria-hidden className="h-4 w-4" />}
      onClick={onExpand}
    >
      {label}
    </AppButton>
  );
}
