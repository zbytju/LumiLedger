import React from 'react';
import { Undo2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export const ToastBanner: React.FC = () => {
  const { toasts, undoLastAction } = useStore();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 left-0 right-0 z-[120] flex flex-col items-center gap-1.5 px-4 pointer-events-none pt-safe">
      {toasts.slice(-2).map((t) => {
        const hasUndo = t.undoId != null;
        return (
          <div
            key={t.id}
            className={`glass-card-strong px-4 py-2 rounded-2xl text-xs font-medium text-[var(--text-primary)] shadow-lg animate-fade-in max-w-sm ${
              hasUndo
                ? 'pointer-events-auto flex items-center justify-between gap-2.5'
                : 'text-center'
            }`}
            style={{
              borderColor:
                t.tone === 'success'
                  ? 'rgba(16, 185, 129, 0.45)'
                  : t.tone === 'warning'
                    ? 'rgba(245, 158, 11, 0.45)'
                    : undefined,
            }}
          >
            <span className={hasUndo ? 'text-left' : ''}>{t.message}</span>
            {hasUndo && (
              <button
                type="button"
                onClick={() => undoLastAction(t.undoId)}
                className="accent-btn px-2.5 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1 shrink-0 spring-press"
              >
                <Undo2 size={12} />
                <span>撤销</span>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
