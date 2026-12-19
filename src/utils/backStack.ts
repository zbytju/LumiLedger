import { useEffect, useRef } from 'react';

type BackHandler = () => void;

interface BackEntry {
  id: number;
  handler: BackHandler;
}

const stack: BackEntry[] = [];
let seq = 1;

export function pushBackHandler(handler: BackHandler): number {
  const id = seq++;
  stack.push({ id, handler });
  return id;
}

export function removeBackHandler(id: number): void {
  const idx = stack.findIndex((item) => item.id === id);
  if (idx !== -1) stack.splice(idx, 1);
}

export function dispatchBack(): boolean {
  if (stack.length === 0) return false;
  const top = stack[stack.length - 1];
  top.handler();
  return true;
}

/**
 * Registers a LIFO back-button handler while `active` is true.
 * Nested panels opened later automatically take priority.
 */
export function useBackHandler(active: boolean, onBack: BackHandler): void {
  const fnRef = useRef(onBack);
  fnRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    const id = pushBackHandler(() => fnRef.current());
    return () => removeBackHandler(id);
  }, [active]);
}
