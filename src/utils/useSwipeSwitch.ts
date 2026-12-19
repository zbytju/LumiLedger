import type React from 'react';
import { useRef, useState } from 'react';

interface SwipeSwitchOptions {
  onPrev: () => void;
  onNext: () => void;
  stopPropagationOnHorizontal?: boolean;
}

/**
 * Reusable horizontal swipe + trackpad horizontal wheel switching hook
 * with vertical-scroll protection and subtle drag preview offset.
 */
export function useSwipeSwitch({
  onPrev,
  onNext,
  stopPropagationOnHorizontal = true,
}: SwipeSwitchOptions) {
  const [dragPreviewPx, setDragPreviewPx] = useState(0);
  const startRef = useRef<{ x: number; y: number; time: number; locked: 'h' | 'v' | null } | null>(null);
  const wheelCooldownRef = useRef(0);

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), locked: null };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const s = startRef.current;
    if (!s || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;

    if (!s.locked) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        s.locked = 'h';
      } else if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        s.locked = 'v';
      }
    }

    if (s.locked === 'h') {
      if (stopPropagationOnHorizontal) e.stopPropagation();
      const clamped = Math.max(-22, Math.min(22, dx * 0.22));
      setDragPreviewPx(clamped);
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const s = startRef.current;
    startRef.current = null;
    setDragPreviewPx(0);
    if (!s || s.locked !== 'h') return;

    if (stopPropagationOnHorizontal) e.stopPropagation();
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - s.x;
    const dt = Math.max(1, Date.now() - s.time);
    const velocity = Math.abs(dx) / dt;

    if (Math.abs(dx) >= 40 || (Math.abs(dx) >= 20 && velocity >= 0.32)) {
      if (dx < 0) onNext();
      else onPrev();
    }
  };

  const onTouchCancel = () => {
    startRef.current = null;
    setDragPreviewPx(0);
  };

  const onWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.25 && Math.abs(e.deltaX) > 22) {
      if (stopPropagationOnHorizontal) e.stopPropagation();
      const now = Date.now();
      if (now - wheelCooldownRef.current < 380) return;
      wheelCooldownRef.current = now;
      if (e.deltaX > 0) onNext();
      else onPrev();
    }
  };

  return {
    dragPreviewPx,
    handlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
      onWheel,
    },
  };
}

/**
 * Checks whether a touch/wheel event originated in a screen edge zone, form control,
 * explicit no-swipe region, or horizontally scrollable container.
 */
export function shouldIgnoreTabSwipe(target: EventTarget | null, clientX?: number): boolean {
  if (typeof clientX === 'number') {
    const vw = window.innerWidth || 390;
    if (clientX < 24 || clientX > vw - 24) return true;
  }
  let el = target instanceof HTMLElement ? target : null;
  while (el) {
    if (el.dataset.noTabSwipe === 'true') return true;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') {
      return true;
    }
    const style = window.getComputedStyle(el);
    const ovx = style.overflowX;
    if ((ovx === 'auto' || ovx === 'scroll') && el.scrollWidth > el.clientWidth + 4) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}
