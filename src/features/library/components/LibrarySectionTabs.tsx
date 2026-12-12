import { useLocation, useNavigate } from 'react-router-dom';
import { SegmentTabs } from '../../../components/ui/SegmentTabs';
import { cn } from '../../../lib/utils';

type LibrarySection = 'collection' | 'analysis';

interface LibrarySectionTabsProps {
  className?: string;
}

const OPTIONS = [
  { id: 'collection', label: 'Acervo' },
  { id: 'analysis', label: 'Panorama' },
] satisfies Array<{ id: LibrarySection; label: string }>;

const SECTION_ROUTES: Record<LibrarySection, string> = {
  collection: '/biblioteca',
  analysis: '/biblioteca/analise',
};

export function LibrarySectionTabs({ className }: LibrarySectionTabsProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const activeSection: LibrarySection = location.pathname === '/biblioteca/analise'
    ? 'analysis'
    : 'collection';

  const handleChange = (section: LibrarySection) => {
    if (section === activeSection) return;
    navigate(SECTION_ROUTES[section]);
  };

  return (
    <div className={cn('mobile-h-scroll w-full md:w-fit', className)}>
      <SegmentTabs
        options={OPTIONS}
        value={activeSection}
        onChange={handleChange}
        className="w-full md:w-fit [&_.segment-tabs-item]:flex-1 md:[&_.segment-tabs-item]:flex-none"
      />
    </div>
  );
}
