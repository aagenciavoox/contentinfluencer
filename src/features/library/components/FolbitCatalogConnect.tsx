import { useRef, useState } from 'react';
import { BookMarked, Loader2 } from 'lucide-react';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { startFolbitCatalogConnection } from '../lib/folbitBridge';

export function FolbitCatalogConnect({ shareUnlinkedReadings }: { shareUnlinkedReadings: boolean }) {
  const pending = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    setError(null);
    try {
      const authorizeUrl = await startFolbitCatalogConnection(shareUnlinkedReadings);
      window.location.assign(authorizeUrl);
    } catch (err) {
      pending.current = false;
      setLoading(false);
      setError(err instanceof Error ? err.message : 'Não foi possível conectar o Folbit.');
    }
  };

  return (
    <Surface variant="info" padding="md" className="stack-sm">
      <div className="flex flex-wrap items-center gap-2">
        <BookMarked className="h-4 w-4 text-[var(--brand-accent-strong)]" aria-hidden />
        <Text variant="label" as="span">Selecionar do meu Folbit</Text>
        <Badge variant="neutral">Opcional</Badge>
      </div>
      <Text variant="secondary" as="p">Autorize o catálogo para selecionar uma obra do seu Folbit ou continue o cadastro manual.</Text>
      <div className="flex flex-wrap items-center gap-2">
        <AppButton variant="secondary" size="sm" disabled={loading}
          leftIcon={loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : undefined}
          onClick={() => void connect()}>
          {loading ? 'Abrindo autorização…' : 'Conectar catálogo do Folbit'}
        </AppButton>
      </div>
      {error ? <Text variant="secondary" as="p" role="alert">{error}</Text> : null}
    </Surface>
  );
}
