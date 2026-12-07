import type { ReactNode } from 'react';
import { Text } from '../../../components/ui/Text';
import { Surface } from '../../../components/ui/Surface';
import { DayPulse } from '../../../features/dashboard/components/DayPulse';
import type { DayPulseSegment } from '../../../features/dashboard/lib/dayPulse';

interface DashboardMobileScreenProps {
  greetingName: string;
  weekdayLabel: string;
  pulseSegments: DayPulseSegment[];
  pauseMode: boolean;
  children: ReactNode;
  onOpenProfile: () => void;
  onOpenSearch: () => void;
}

export function DashboardMobileScreen({
  pulseSegments,
  pauseMode,
  children,
}: DashboardMobileScreenProps) {
  return (
    <div className="stack-md pt-2 pb-8">
      {pulseSegments.length > 0 ? (
        <div className="px-1">
          <DayPulse segments={pulseSegments} />
        </div>
      ) : null}

      {pauseMode ? (
        <Surface variant="outlined" padding="md" className="stack-sm">
          <Text variant="bodyStrong">Pausa respeitada</Text>
          <Text variant="secondary">
            Sugestões ficam de lado. A gravação continua disponível se você quiser.
          </Text>
        </Surface>
      ) : null}

      {children}
    </div>
  );
}
