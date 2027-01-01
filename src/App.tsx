import React, { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { AddTransactionModal } from './components/AddTransactionModal';
import { AmbientBackground } from './components/AmbientBackground';
import { BottomNav, type TabId } from './components/BottomNav';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PinLockScreen } from './components/PinLockScreen';
import { ToastBanner } from './components/ToastBanner';
import { StoreProvider, useStore } from './context/StoreContext';
import { AssetsPage } from './pages/AssetsPage';
import { LedgerPage } from './pages/LedgerPage';
import { ProfilePage } from './pages/ProfilePage';
import { StatsPage } from './pages/StatsPage';
import type { Transaction } from './types';
import { dispatchBack } from './utils/backStack';
import { toLocalDateKey } from './utils/date';
import { triggerHaptic } from './utils/nativeFile';
import { shouldIgnoreTabSwipe } from './utils/useSwipeSwitch';

const TAB_ORDER: TabId[] = ['ledger', 'stats', 'assets', 'profile'];

const AppShell: React.FC = () => {
  const { state, loaded, showToast } = useStore();
  const [activeTab, setActiveTab] = useState<TabId>('ledger');
  const [visitedTabs, setVisitedTabs] = useState<Set<TabId>>(() => new Set(['ledger']));
  const [activeAddDate, setActiveAddDate] = useState<string>(() => toLocalDateKey(new Date()));

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [openAiConfigSignal, setOpenAiConfigSignal] = useState(0);

  // ViewPager horizontal swipe state
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<{
    x: number;
    y: number;
    time: number;
    locked: 'h' | 'v' | null;
    ignored: boolean;
  } | null>(null);
  const wheelCooldownRef = useRef(0);

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const lastBackPressRef = useRef(0);

  const switchToTab = useCallback((nextTab: TabId) => {
    if (viewportRef.current && viewportRef.current.scrollLeft !== 0) {
      viewportRef.current.scrollLeft = 0;
    }
    setActiveTab(nextTab);
    setVisitedTabs((prev) => {
      if (prev.has(nextTab)) return prev;
      const next = new Set(prev);
      next.add(nextTab);
      return next;
    });
  }, []);

  useEffect(() => {
    if (viewportRef.current && viewportRef.current.scrollLeft !== 0) {
      viewportRef.current.scrollLeft = 0;
    }
  }, [activeTab, openAiConfigSignal]);

  // Sync Android StatusBar style with theme
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const isDark = state.settings.theme === 'nebula';
    StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
    StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
  }, [state.settings.theme]);

  // System-level Android Back button / gesture + desktop Escape handling
  useEffect(() => {
    const handleBackAction = () => {
      if (dispatchBack()) return;

      if (activeTabRef.current !== 'ledger') {
        switchToTab('ledger');
        return;
      }

      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        if (Capacitor.isNativePlatform()) {
          CapApp.exitApp().catch(() => {});
        }
      } else {
        lastBackPressRef.current = now;
        showToast('再按一次返回退出流光记账');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleBackAction();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    let removeCapListener: (() => void) | null = null;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('backButton', () => {
        handleBackAction();
      })
        .then((handle) => {
          removeCapListener = () => {
            handle.remove().catch(() => {});
          };
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (removeCapListener) removeCapListener();
    };
  }, [showToast, switchToTab]);

  if (!loaded) {
    return (
      <div className="min-h-screen flex items-center justify-center relative">
        <AmbientBackground />
        <div className="glass-card-strong rounded-3xl px-6 py-4 text-sm font-semibold relative z-10">
          正在唤醒流光记账...
        </div>
      </div>
    );
  }

  const locked = state.settings.pinEnabled && state.settings.pinCode.length === 4 && !unlocked;
  const activeIdx = TAB_ORDER.indexOf(activeTab);

  const onPagerTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || addModalOpen || locked) return;
    const t = e.touches[0];
    const ignored = shouldIgnoreTabSwipe(e.target, t.clientX);
    swipeRef.current = {
      x: t.clientX,
      y: t.clientY,
      time: Date.now(),
      locked: null,
      ignored,
    };
  };

  const onPagerTouchMove = (e: React.TouchEvent) => {
    const s = swipeRef.current;
    if (!s || s.ignored || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;

    if (!s.locked) {
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        s.locked = 'h';
        setIsDragging(true);
      } else if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        s.locked = 'v';
        return;
      }
    }

    if (s.locked === 'h') {
      const atFirst = activeIdx === 0 && dx > 0;
      const atLast = activeIdx === TAB_ORDER.length - 1 && dx < 0;
      setDragOffsetPx(atFirst || atLast ? dx * 0.32 : dx);
    }
  };

  const onPagerTouchEnd = (e: React.TouchEvent) => {
    const s = swipeRef.current;
    swipeRef.current = null;
    setIsDragging(false);

    if (!s || s.ignored || s.locked !== 'h') {
      setDragOffsetPx(0);
      return;
    }

    const t = e.changedTouches[0];
    const dx = t ? t.clientX - s.x : 0;
    const dt = Math.max(1, Date.now() - s.time);
    const velocity = Math.abs(dx) / dt;
    const width = viewportRef.current?.clientWidth || window.innerWidth || 390;

    let nextIdx = activeIdx;
    if (Math.abs(dx) > width * 0.22 || (Math.abs(dx) > 36 && velocity > 0.38)) {
      if (dx < 0 && activeIdx < TAB_ORDER.length - 1) nextIdx = activeIdx + 1;
      else if (dx > 0 && activeIdx > 0) nextIdx = activeIdx - 1;
    }

    setDragOffsetPx(0);
    if (nextIdx !== activeIdx) {
      triggerHaptic('light');
      switchToTab(TAB_ORDER[nextIdx]);
    }
  };

  const onPagerWheel = (e: React.WheelEvent) => {
    if (addModalOpen || locked) return;
    if (shouldIgnoreTabSwipe(e.target)) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.25 && Math.abs(e.deltaX) > 24) {
      const now = Date.now();
      if (now - wheelCooldownRef.current < 450) return;
      wheelCooldownRef.current = now;

      if (e.deltaX > 0 && activeIdx < TAB_ORDER.length - 1) {
        switchToTab(TAB_ORDER[activeIdx + 1]);
      } else if (e.deltaX < 0 && activeIdx > 0) {
        switchToTab(TAB_ORDER[activeIdx - 1]);
      }
    }
  };

  const shouldMountTab = (id: TabId, idx: number) =>
    visitedTabs.has(id) || Math.abs(idx - activeIdx) <= 1;

  return (
    <div className="h-[100dvh] overflow-clip relative">
      <AmbientBackground />
      <ToastBanner />
      <ConfirmDialog />

      {locked && (
        <PinLockScreen
          expectedPin={state.settings.pinCode}
          onUnlock={() => setUnlocked(true)}
        />
      )}

      <main
        ref={viewportRef}
        onTouchStart={onPagerTouchStart}
        onTouchMove={onPagerTouchMove}
        onTouchEnd={onPagerTouchEnd}
        onTouchCancel={() => {
          swipeRef.current = null;
          setIsDragging(false);
          setDragOffsetPx(0);
        }}
        onWheel={onPagerWheel}
        className="relative z-10 max-w-md mx-auto h-[100dvh] overflow-clip"
      >
        <div
          className="flex w-[400%] h-full pager-track"
          style={{
            transform: `translate3d(calc(-${activeIdx * 25}% + ${dragOffsetPx}px), 0, 0)`,
            transition: isDragging
              ? 'none'
              : 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* Slide 0: 明细 */}
          <div data-tab-scroller="true" className="w-1/4 shrink-0 h-[100dvh] overflow-y-auto overscroll-y-contain no-scrollbar px-4 pt-safe">
            {shouldMountTab('ledger', 0) && (
              <LedgerPage
                isActive={activeTab === 'ledger'}
                onActiveDateChange={setActiveAddDate}
                onEditTx={(tx) => {
                  setEditingTx(tx);
                  setAddModalOpen(true);
                }}
                onOpenAdd={() => {
                  setEditingTx(null);
                  setAddModalOpen(true);
                }}
              />
            )}
          </div>

          {/* Slide 1: 统计 */}
          <div data-tab-scroller="true" className="w-1/4 shrink-0 h-[100dvh] overflow-y-auto overscroll-y-contain no-scrollbar px-4 pt-safe">
            {shouldMountTab('stats', 1) && (
              <StatsPage
                onOpenAiConfig={() => {
                  switchToTab('profile');
                  setOpenAiConfigSignal((n) => n + 1);
                }}
              />
            )}
          </div>

          {/* Slide 2: 资产 */}
          <div data-tab-scroller="true" className="w-1/4 shrink-0 h-[100dvh] overflow-y-auto overscroll-y-contain no-scrollbar px-4 pt-safe">
            {shouldMountTab('assets', 2) && <AssetsPage />}
          </div>

          {/* Slide 3: 我的 */}
          <div data-tab-scroller="true" className="w-1/4 shrink-0 h-[100dvh] overflow-y-auto overscroll-y-contain no-scrollbar px-4 pt-safe">
            {shouldMountTab('profile', 3) && (
              <ProfilePage
                isActive={activeTab === 'profile'}
                openAiConfigSignal={openAiConfigSignal}
              />
            )}
          </div>
        </div>
      </main>

      <BottomNav
        activeTab={activeTab}
        onTabChange={switchToTab}
        onAddClick={() => {
          setEditingTx(null);
          setAddModalOpen(true);
        }}
      />

      <AddTransactionModal
        open={addModalOpen}
        editingTx={editingTx}
        defaultDate={activeTab === 'ledger' ? activeAddDate : toLocalDateKey(new Date())}
        onClose={() => {
          setAddModalOpen(false);
          setEditingTx(null);
        }}
      />
    </div>
  );
};

export function App() {
  return (
    <StoreProvider>
      <AppShell />
    </StoreProvider>
  );
}

export default App;
