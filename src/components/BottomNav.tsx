import React from 'react';
import { BarChart3, ListOrdered, Plus, User, Wallet } from 'lucide-react';

export type TabId = 'ledger' | 'stats' | 'assets' | 'profile';

interface BottomNavProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  onAddClick: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onTabChange,
  onAddClick,
}) => {
  const NavButton = ({
    id,
    label,
    Icon,
  }: {
    id: TabId;
    label: string;
    Icon: React.ComponentType<{ size?: number; className?: string }>;
  }) => {
    const active = activeTab === id;
    return (
      <button
        type="button"
        onClick={() => onTabChange(id)}
        className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-2xl spring-press ${
          active
            ? 'text-[var(--accent-primary)] font-semibold'
            : 'text-[var(--text-muted)]'
        }`}
      >
        <Icon
          size={21}
          className={`transition-transform duration-300 ease-[cubic-bezier(0.22,1.18,0.36,1)] ${
            active ? 'scale-110' : 'scale-100'
          }`}
        />
        <span className="text-xs leading-none">{label}</span>
      </button>
    );
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 flex justify-center pointer-events-none px-3 pb-safe">
      <div className="w-full max-w-md pointer-events-auto mb-1">
        <div className="glass-nav rounded-3xl px-3 py-1.5 grid grid-cols-5 items-center relative">
          <NavButton id="ledger" label="明细" Icon={ListOrdered} />
          <NavButton id="stats" label="统计" Icon={BarChart3} />

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={onAddClick}
              aria-label="记一笔"
              className="accent-btn w-12 h-12 -mt-5 rounded-2xl flex items-center justify-center shadow-lg spring-press ring-4 ring-white/40"
            >
              <Plus size={25} strokeWidth={2.6} />
            </button>
          </div>

          <NavButton id="assets" label="资产" Icon={Wallet} />
          <NavButton id="profile" label="我的" Icon={User} />
        </div>
      </div>
    </div>
  );
};
