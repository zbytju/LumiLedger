import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { triggerHaptic } from './nativeFile';

interface DragState {
  activeIdx: number;
  startY: number;
  pointerId: number;
}

export function useDragReorder(
  itemCount: number,
  onMove: (fromIdx: number, toIdx: number) => void
) {
  const listRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragOffsetRef = useRef(0);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  useEffect(() => {
    if (draggingIdx !== null && draggingIdx >= itemCount) {
      dragRef.current = null;
      dragOffsetRef.current = 0;
      setDraggingIdx(null);
      setDragOffsetY(0);
    }
  }, [itemCount, draggingIdx]);

  const finishDrag = useCallback((el?: HTMLElement, pointerId?: number) => {
    if (el && pointerId != null) {
      try {
        if (el.hasPointerCapture(pointerId)) {
          el.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore if already released
      }
    }
    dragRef.current = null;
    dragOffsetRef.current = 0;
    setDraggingIdx(null);
    setDragOffsetY(0);
  }, []);

  const getHandleProps = useCallback(
    (index: number) => ({
      'data-no-tab-swipe': 'true',
      style: { touchAction: 'none' } as React.CSSProperties,
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.stopPropagation();
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic pointer events in tests may not support capture
        }
        dragRef.current = {
          activeIdx: index,
          startY: e.clientY,
          pointerId: e.pointerId,
        };
        dragOffsetRef.current = 0;
        setDraggingIdx(index);
        setDragOffsetY(0);
        void triggerHaptic('light');
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        const d = dragRef.current;
        if (!d || d.pointerId !== e.pointerId) return;
        e.stopPropagation();

        let dy = e.clientY - d.startY;
        const container = listRef.current;
        if (!container) {
          dragOffsetRef.current = dy;
          setDragOffsetY(dy);
          return;
        }

        const items = Array.from(
          container.querySelectorAll<HTMLElement>('[data-drag-item]')
        );
        const curEl = items[d.activeIdx];
        if (!curEl) {
          dragOffsetRef.current = dy;
          setDragOffsetY(dy);
          return;
        }

        const curRect = curEl.getBoundingClientRect();
        const appliedShift = dragOffsetRef.current;
        const naturalCurTop = curRect.top - appliedShift;
        const visualCenterY = naturalCurTop + curRect.height / 2 + dy;

        if (dy < 0 && d.activeIdx > 0) {
          const prevEl = items[d.activeIdx - 1];
          const prevRect = prevEl.getBoundingClientRect();
          const prevMid = prevRect.top + prevRect.height / 2;
          if (visualCenterY < prevMid) {
            const from = d.activeIdx;
            const to = from - 1;
            const deltaTop = prevRect.top - naturalCurTop;
            onMoveRef.current(from, to);
            d.activeIdx = to;
            d.startY += deltaTop;
            dy = e.clientY - d.startY;
            setDraggingIdx(to);
            void triggerHaptic('light');
          }
        } else if (dy > 0 && d.activeIdx < items.length - 1) {
          const nextEl = items[d.activeIdx + 1];
          const nextRect = nextEl.getBoundingClientRect();
          const nextMid = nextRect.top + nextRect.height / 2;
          if (visualCenterY > nextMid) {
            const from = d.activeIdx;
            const to = from + 1;
            const deltaTop =
              nextRect.top + nextRect.height - curRect.height - naturalCurTop;
            onMoveRef.current(from, to);
            d.activeIdx = to;
            d.startY += deltaTop;
            dy = e.clientY - d.startY;
            setDraggingIdx(to);
            void triggerHaptic('light');
          }
        }

        dragOffsetRef.current = dy;
        setDragOffsetY(dy);
      },
      onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
        if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
        e.stopPropagation();
        finishDrag(e.currentTarget, e.pointerId);
      },
      onPointerCancel: (e: React.PointerEvent<HTMLElement>) => {
        if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
        e.stopPropagation();
        finishDrag(e.currentTarget, e.pointerId);
      },
    }),
    [finishDrag]
  );

  const getItemStyle = useCallback(
    (index: number): React.CSSProperties => {
      if (draggingIdx === index) {
        return {
          transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)`,
          zIndex: 25,
          position: 'relative',
          transition: 'none',
          boxShadow: '0 14px 32px rgba(15, 23, 42, 0.14)',
        };
      }
      return {
        transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      };
    },
    [draggingIdx, dragOffsetY]
  );

  return {
    listRef,
    draggingIdx,
    dragOffsetY,
    getItemStyle,
    getHandleProps,
  };
}
