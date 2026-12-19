import React from 'react';

interface SmoothCollapseProps {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}

export const SmoothCollapse: React.FC<SmoothCollapseProps> = ({
  open,
  children,
  className = '',
}) => {
  return (
    <div className={`smooth-collapse ${open ? 'is-open' : ''} ${className}`} aria-hidden={!open}>
      <div className="smooth-collapse-inner">
        {children}
      </div>
    </div>
  );
};
