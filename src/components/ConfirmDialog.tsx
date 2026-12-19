import React from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ModalPortal } from './ModalPortal';

export const ConfirmDialog: React.FC = () => {
  const { pendingConfirm, closeConfirm } = useStore();

  return (
    <ModalPortal
      open={Boolean(pendingConfirm)}
      onClose={closeConfirm}
      align="center"
      zIndexClass="z-[115]"
    >
      {pendingConfirm && (
        <div className="w-full max-w-xs glass-sheet rounded-3xl p-4 space-y-3 shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                  pendingConfirm.tone === 'warning'
                    ? 'bg-amber-500/15 text-amber-500'
                    : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                <AlertTriangle size={18} />
              </div>
              <h3 className="text-base font-bold text-[var(--text-primary)] leading-snug">
                {pendingConfirm.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={closeConfirm}
              className="glass-chip w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] spring-press shrink-0"
              aria-label="关闭确认框"
            >
              <X size={14} />
            </button>
          </div>

          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {pendingConfirm.message}
          </p>

          <div className="text-xs text-[var(--text-muted)] glass-pill rounded-xl px-2.5 py-1.5">
            误删保护已开启 · 删除后仍可通过顶部「撤回」找回
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={closeConfirm}
              className="glass-surface py-2.5 rounded-xl text-sm font-semibold text-[var(--text-secondary)] spring-press"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                const action = pendingConfirm.onConfirm;
                closeConfirm();
                action();
              }}
              className="py-2.5 rounded-xl text-sm font-bold text-white flex items-center justify-center gap-1 shadow-md spring-press"
              style={{
                background: 'linear-gradient(135deg, #FB7185, #E11D48)',
              }}
            >
              <Trash2 size={14} />
              <span>{pendingConfirm.confirmLabel || '确认删除'}</span>
            </button>
          </div>
        </div>
      )}
    </ModalPortal>
  );
};
