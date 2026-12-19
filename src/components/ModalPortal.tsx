import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler } from '../utils/backStack';

interface ModalPortalProps {
  open: boolean;
  onClose: () => void;
  align?: 'bottom' | 'center';
  zIndexClass?: string;
  children: React.ReactNode;
}

export const ModalPortal: React.FC<ModalPortalProps> = ({
  open,
  onClose,
  align = 'center',
  zIndexClass = 'z-[100]',
  children,
}) => {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
    } else if (rendered) {
      setClosing(true);
      const timer = setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [open, rendered]);

  useBackHandler(open && !closing, onClose);

  useEffect(() => {
    if (!rendered) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [rendered]);

  if (!rendered) return null;

  const backdropCls = closing ? 'modal-backdrop-exit' : 'modal-backdrop-enter';
  const contentCls =
    align === 'bottom'
      ? closing
        ? 'modal-sheet-exit'
        : 'modal-sheet-enter'
      : closing
        ? 'modal-dialog-exit'
        : 'modal-dialog-enter';

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} flex justify-center ${backdropCls} ${
        align === 'bottom' ? 'items-end' : 'items-center px-4'
      }`}
      style={{ background: 'var(--modal-backdrop)' }}
      onClick={onClose}
    >
      <div
        className={`w-full flex justify-center ${contentCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};
