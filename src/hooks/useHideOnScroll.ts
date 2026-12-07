import { useEffect, useRef, useState } from 'react';
import type { UIEvent } from 'react';

export function useHideOnScroll(isMobile: boolean, resetKey?: string) {
  const [isHidden, setIsHidden] = useState(false);
  const lastScrollTop = useRef(0);

  useEffect(() => {
    setIsHidden(false);
    lastScrollTop.current = 0;
  }, [isMobile, resetKey]);

  const handleScroll = (event: UIEvent<HTMLElement>) => {
    if (!isMobile) return;

    const element = event.currentTarget;
    const currentScrollTop = element.scrollTop;
    const diff = currentScrollTop - lastScrollTop.current;
    const threshold = 12;
    const minScrollToHide = 80;

    if (currentScrollTop <= 24) {
      setIsHidden(false);
      lastScrollTop.current = 0;
      return;
    }

    // No iOS, o bounce elástico no fim da página recua o scrollTop (diff < 0)
    // e reabria o header sozinho. Ignora a zona de bounce inferior.
    const maxScrollTop = Math.max(0, element.scrollHeight - element.clientHeight);
    if (maxScrollTop > 0 && currentScrollTop >= maxScrollTop - 24) {
      lastScrollTop.current = currentScrollTop;
      return;
    }

    if (Math.abs(diff) < threshold) return;

    if (diff > 0 && currentScrollTop > minScrollToHide) {
      setIsHidden(true);
    } else if (diff < 0) {
      setIsHidden(false);
    }

    lastScrollTop.current = currentScrollTop;
  };

  return { isHidden, handleScroll };
}
