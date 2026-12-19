import React from 'react';

export const AmbientBackground: React.FC = () => {
  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0"
      aria-hidden="true"
    >
      <div
        className="absolute -top-28 -left-24 w-96 h-96 rounded-full animate-float-slow will-change-transform"
        style={{
          background: 'radial-gradient(circle, var(--orb-1) 0%, transparent 70%)',
          transform: 'translate3d(0, 0, 0)',
        }}
      />
      <div
        className="absolute top-1/3 -right-24 w-96 h-96 rounded-full animate-float-slower will-change-transform"
        style={{
          background: 'radial-gradient(circle, var(--orb-2) 0%, transparent 70%)',
          transform: 'translate3d(0, 0, 0)',
        }}
      />
      <div
        className="absolute -bottom-28 left-1/4 w-[28rem] h-[28rem] rounded-full animate-float-slow will-change-transform"
        style={{
          background: 'radial-gradient(circle, var(--orb-3) 0%, transparent 70%)',
          transform: 'translate3d(0, 0, 0)',
        }}
      />
    </div>
  );
};
