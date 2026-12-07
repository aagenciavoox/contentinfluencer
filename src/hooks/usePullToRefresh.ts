import { useCallback, useEffect, useRef, useState } from 'react';
import { useMobileScrollLock } from '../context/MobileScrollLockContext';

const PULL_THRESHOLD = 72;
const MAX_PULL = 112;
const AXIS_LOCK_THRESHOLD = 8;

type GestureAxis = 'none' | 'x' | 'y';

function isInsideHorizontalScroller(target: EventTarget | null, stopAt: HTMLElement): boolean {
  let node: Element | null =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;

  while (node && node !== stopAt) {
    if (node instanceof HTMLElement && node.scrollWidth > node.clientWidth + 1) {
      const overflowX = window.getComputedStyle(node).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll') {
        return true;
      }
    }
    node = node.parentElement;
  }

  return false;
}

export function usePullToRefresh(onRefresh?: () => Promise<void>) {
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const startX = useRef(0);
  const startY = useRef(0);
  const pulling = useRef(false);
  const gestureAxis = useRef<GestureAxis>('none');
  const pullDistanceRef = useRef(0);
  const isRefreshingRef = useRef(false);
  const containerRef = useRef<HTMLElement | null>(null);
  const onRefreshRef = useRef(onRefresh);
  const scrollLock = useMobileScrollLock();
  const isScrollLockedRef = useRef(scrollLock?.isScrollLocked ?? false);
  isScrollLockedRef.current = scrollLock?.isScrollLocked ?? false;

  onRefreshRef.current = onRefresh;
  pullDistanceRef.current = pullDistance;
  isRefreshingRef.current = isRefreshing;

  const resetPull = useCallback(() => {
    pulling.current = false;
    gestureAxis.current = 'none';
    pullDistanceRef.current = 0;
    setPullDistance(0);
  }, []);

  const runRefresh = useCallback(async () => {
    const refresh = onRefreshRef.current;
    if (!refresh || isRefreshingRef.current) return;

    isRefreshingRef.current = true;
    setIsRefreshing(true);
    pullDistanceRef.current = PULL_THRESHOLD;
    setPullDistance(PULL_THRESHOLD);

    try {
      await refresh();
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
      resetPull();
    }
  }, [resetPull]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !onRefresh) return;

    const isPullDisabled = () =>
      isRefreshingRef.current ||
      isScrollLockedRef.current ||
      document.documentElement.hasAttribute('data-scroll-locked');

    const handleTouchStart = (event: TouchEvent) => {
      if (
        event.touches.length !== 1 ||
        isPullDisabled() ||
        container.scrollTop > 0 ||
        isInsideHorizontalScroller(event.target, container)
      ) {
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;
      startX.current = touch.clientX;
      startY.current = touch.clientY;
      gestureAxis.current = 'none';
      pulling.current = true;
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (!pulling.current || isPullDisabled()) return;

      if (event.touches.length !== 1 || container.scrollTop > 0) {
        resetPull();
        return;
      }

      const touch = event.touches[0];
      if (!touch) return;
      const deltaX = touch.clientX - startX.current;
      const deltaY = touch.clientY - startY.current;

      if (gestureAxis.current === 'none') {
        const absX = Math.abs(deltaX);
        const absY = Math.abs(deltaY);
        if (Math.max(absX, absY) < AXIS_LOCK_THRESHOLD) {
          return;
        }
        if (deltaY <= 0 || absX >= absY || deltaY <= absX * 1.25) {
          resetPull();
          return;
        }
        gestureAxis.current = 'y';
      }

      if (deltaY <= 0) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
        return;
      }

      event.preventDefault();
      const nextDistance = Math.min(deltaY * 0.45, MAX_PULL);
      pullDistanceRef.current = nextDistance;
      setPullDistance(nextDistance);
    };

    const handleTouchEnd = () => {
      if (!pulling.current) return;

      if (pullDistanceRef.current >= PULL_THRESHOLD && !isRefreshingRef.current && !isPullDisabled()) {
        void runRefresh();
        return;
      }

      resetPull();
    };

    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchmove', handleTouchMove, { passive: false });
    container.addEventListener('touchend', handleTouchEnd, { passive: true });
    container.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [onRefresh, resetPull, runRefresh]);

  const progress = Math.min(pullDistance / PULL_THRESHOLD, 1);

  return {
    containerRef,
    pullDistance,
    isRefreshing,
    progress,
    isActive: pullDistance > 0 || isRefreshing,
  };
}
