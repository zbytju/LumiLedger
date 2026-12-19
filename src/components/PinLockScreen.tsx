import React, { useState } from 'react';
import { Delete, Lock } from 'lucide-react';

interface PinLockScreenProps {
  expectedPin: string;
  onUnlock: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({ expectedPin, onUnlock }) => {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState(false);

  const pressDigit = (d: string) => {
    if (digits.length >= 4) return;
    const next = digits + d;
    setDigits(next);
    setError(false);
    if (next.length === 4) {
      if (next === expectedPin) {
        setTimeout(onUnlock, 100);
      } else {
        setError(true);
        setTimeout(() => {
          setDigits('');
        }, 450);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 glass-card-strong">
      <div className="w-14 h-14 rounded-2xl accent-btn flex items-center justify-center mb-4">
        <Lock size={24} />
      </div>
      <h2 className="text-lg font-bold text-[var(--text-primary)]">流光记账已锁定</h2>
      <p className="text-xs text-[var(--text-secondary)] mt-1 mb-6">
        {error ? '密码错误，请重试' : '请输入 4 位安全密码解锁'}
      </p>

      <div className="flex items-center gap-4 mb-8">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className={`w-3.5 h-3.5 rounded-full transition-all ${
              idx < digits.length
                ? error
                  ? 'bg-rose-500 scale-110'
                  : 'bg-[var(--accent-primary)] scale-110'
                : 'bg-[var(--text-muted)]/30'
            }`}
          />
        ))}
      </div>

      <div className="grid grid-cols-3 gap-4 w-64">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => pressDigit(n)}
            className="glass-card h-14 rounded-2xl text-xl font-semibold text-[var(--text-primary)] active:scale-90 transition-transform"
          >
            {n}
          </button>
        ))}
        <div />
        <button
          type="button"
          onClick={() => pressDigit('0')}
          className="glass-card h-14 rounded-2xl text-xl font-semibold text-[var(--text-primary)] active:scale-90 transition-transform"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => setDigits((prev) => prev.slice(0, -1))}
          className="glass-card h-14 rounded-2xl flex items-center justify-center text-[var(--text-secondary)] active:scale-90 transition-transform"
        >
          <Delete size={20} />
        </button>
      </div>
    </div>
  );
};
