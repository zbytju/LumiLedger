import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import {
  createDefaultAiAnalysis,
  createDefaultAiConfig,
  createInitialState,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  generateDemoData,
} from '../data/defaults';
import type {
  Account,
  AiConfig,
  AiScopedReportCacheEntry,
  AppSettings,
  AppState,
  BudgetConfig,
  Category,
  CurrencyCode,
  CustomAchievement,
  LedgerBook,
  PeriodType,
  QuickTemplate,
  RecurringRule,
  SavingsGoal,
  Tag,
  Transaction,
  WebDavConfig,
} from '../types';
import {
  buildAiScopeCacheKey,
  clearAiSyncInFlight,
  findMatchingCachedAiReport,
  formatAiPeriodLabel,
  getAiProviderPreset,
  markAiSyncInFlight,
  normalizeAiAccountIds,
  readAiSyncInFlight,
  requestDailyAiAnalysis,
  requestScopedPeriodAiAnalysis,
} from '../utils/aiClient';
import { evaluateAchievements } from '../utils/analytics';
import { buildAccountScopeLabel } from '../utils/csv';
import {
  convertAmount,
  createDefaultExchangeRates,
  fetchLiveExchangeRates,
  getBaseCurrencyCode,
  inferCurrencyCode,
} from '../utils/currency';
import { toLocalDateKey } from '../utils/date';
import { triggerHaptic } from '../utils/nativeFile';
import { loadAppState, saveAppState } from '../utils/storage';

export interface ToastItem {
  id: number;
  message: string;
  tone?: 'info' | 'success' | 'warning';
  undoId?: number;
}

interface UndoEntry {
  id: number;
  label: string;
  snapshot: AppState;
}

interface ToastOptions {
  undoId?: number;
  durationMs?: number;
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'danger' | 'warning';
  onConfirm: () => void;
}

interface StoreContextValue {
  state: AppState;
  loaded: boolean;
  toasts: ToastItem[];
  showToast: (
    message: string,
    tone?: 'info' | 'success' | 'warning',
    options?: ToastOptions
  ) => void;
  dismissToast: (id: number) => void;
  pendingConfirm: ConfirmRequest | null;
  requestConfirm: (req: ConfirmRequest) => void;
  closeConfirm: () => void;
  ratesLoading: boolean;
  refreshExchangeRates: (silent?: boolean) => Promise<boolean>;
  canUndo: boolean;
  undoCount: number;
  lastUndoLabel: string | null;
  undoLastAction: (entryId?: number) => void;
  addTransaction: (tx: Omit<Transaction, 'id' | 'createdAt'>) => void;
  updateTransaction: (tx: Transaction) => void;
  deleteTransaction: (id: string) => void;
  reorderTransactionById: (fromId: string, toId: string) => void;
  importTransactions: (txs: Transaction[]) => number;
  addCategory: (cat: Omit<Category, 'id' | 'order' | 'isCustom'>) => Category;
  updateCategory: (cat: Category) => void;
  deleteCategory: (id: string) => void;
  moveCategory: (id: string, direction: 'up' | 'down') => void;
  reorderCategories: (type: 'expense' | 'income', fromIdx: number, toIdx: number) => void;
  resetDefaultCategories: () => void;
  addTag: (name: string, color?: string) => Tag;
  deleteTag: (id: string) => void;
  addAccount: (acc: Omit<Account, 'id'>) => void;
  updateAccount: (acc: Account) => void;
  deleteAccount: (id: string) => void;
  reorderAccounts: (fromIdx: number, toIdx: number) => void;
  addBook: (name: string, color?: string) => LedgerBook;
  updateBook: (book: LedgerBook) => void;
  deleteBook: (id: string) => void;
  updateBudget: (budget: BudgetConfig) => void;
  clearCategoryBudget: (catId: string) => void;
  addSavingsGoal: (goal: Omit<SavingsGoal, 'id' | 'records'>) => void;
  updateSavingsGoal: (goal: SavingsGoal) => void;
  deleteSavingsGoal: (id: string) => void;
  reorderSavingsGoals: (fromIdx: number, toIdx: number) => void;
  depositSavingsGoal: (goalId: string, amount: number, note: string, accountId?: string) => void;
  deleteSavingsRecord: (goalId: string, recordId: string) => void;
  addRecurringRule: (rule: Omit<RecurringRule, 'id'>) => void;
  updateRecurringRule: (rule: RecurringRule) => void;
  deleteRecurringRule: (id: string) => void;
  reorderRecurringRules: (fromIdx: number, toIdx: number) => void;
  executeRecurringRule: (ruleId: string) => void;
  addTemplate: (tpl: Omit<QuickTemplate, 'id'>) => void;
  deleteTemplate: (id: string) => void;
  addCustomAchievement: (ach: Omit<CustomAchievement, 'id' | 'createdAt'>) => void;
  updateCustomAchievement: (ach: CustomAchievement) => void;
  deleteCustomAchievement: (id: string) => void;
  toggleManualAchievement: (id: string) => void;
  hideBuiltInAchievement: (id: string) => void;
  restoreAllBuiltInAchievements: () => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateWebDav: (patch: Partial<WebDavConfig>) => void;
  updateAiConfig: (patch: Partial<AiConfig>) => void;
  aiSyncing: boolean;
  scopedAiLoadingKey: string | null;
  syncAiAnalysis: (options?: { force?: boolean; silent?: boolean }) => Promise<boolean>;
  generateScopedAiReport: (params: {
    period: PeriodType;
    anchor: Date;
    accountIds?: string[];
    force?: boolean;
    silent?: boolean;
  }) => Promise<{ ok: boolean; entry?: AiScopedReportCacheEntry; error?: string }>;
  clearAiReport: () => void;
  loadDemoDataset: () => void;
  replaceFullState: (next: AppState) => void;
  resetAllData: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function resolveAmountForAccount(
  tx: Pick<Transaction, 'amount' | 'currency' | 'originalAmount'>,
  accCurrency: CurrencyCode,
  baseCode: CurrencyCode,
  ratesFromCny?: Record<string, number>
): number {
  const txCode = tx.currency || baseCode;
  if (txCode === accCurrency) {
    return tx.originalAmount ?? tx.amount;
  }
  if (accCurrency === baseCode) {
    return tx.amount;
  }
  return convertAmount(tx.amount, baseCode, accCurrency, ratesFromCny);
}

function applyTxToAccounts(
  accounts: Account[],
  tx: Pick<Transaction, 'type' | 'amount' | 'currency' | 'originalAmount' | 'accountId' | 'toAccountId'>,
  sign: 1 | -1,
  baseCode: CurrencyCode = 'CNY',
  ratesFromCny?: Record<string, number>
): Account[] {
  return accounts.map((acc) => {
    const accCode = acc.currency || baseCode;
    let delta = 0;
    if (tx.type === 'expense' && acc.id === tx.accountId) {
      delta = -resolveAmountForAccount(tx, accCode, baseCode, ratesFromCny) * sign;
    } else if (tx.type === 'income' && acc.id === tx.accountId) {
      delta = resolveAmountForAccount(tx, accCode, baseCode, ratesFromCny) * sign;
    } else if (tx.type === 'transfer') {
      if (acc.id === tx.accountId) {
        delta = -resolveAmountForAccount(tx, accCode, baseCode, ratesFromCny) * sign;
      }
      if (acc.id === tx.toAccountId) {
        delta = resolveAmountForAccount(tx, accCode, baseCode, ratesFromCny) * sign;
      }
    }
    if (delta === 0) return acc;
    return { ...acc, balance: Math.round((acc.balance + delta) * 100) / 100 };
  });
}

function advanceDateByCycle(dateStr: string, cycle: RecurringRule['cycle']): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (cycle === 'day') dt.setDate(dt.getDate() + 1);
  else if (cycle === 'week') dt.setDate(dt.getDate() + 7);
  else if (cycle === 'month') dt.setMonth(dt.getMonth() + 1);
  else if (cycle === 'quarter') dt.setMonth(dt.getMonth() + 3);
  else dt.setFullYear(dt.getFullYear() + 1);
  return toLocalDateKey(dt);
}

function moveArrayItem<T>(arr: T[], fromIdx: number, toIdx: number): T[] {
  if (
    fromIdx === toIdx ||
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= arr.length ||
    toIdx >= arr.length
  ) {
    return arr;
  }
  const next = [...arr];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppState>(createInitialState);
  const [loaded, setLoaded] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [undoMeta, setUndoMeta] = useState<Array<{ id: number; label: string }>>([]);
  const [pendingConfirm, setPendingConfirm] = useState<ConfirmRequest | null>(null);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [aiSyncing, setAiSyncing] = useState(false);
  const [scopedAiLoadingKey, setScopedAiLoadingKey] = useState<string | null>(null);
  const stateRef = useRef<AppState>(state);
  stateRef.current = state;
  const undoStackRef = useRef<UndoEntry[]>([]);
  const undoSeqRef = useRef(1);
  const unlockedIdsRef = useRef<Set<string>>(new Set());
  const toastSeqRef = useRef(1);
  const autoRatesCheckedRef = useRef(false);
  const aiSyncInFlightRef = useRef(false);
  const scopedAiInFlightKeyRef = useRef<string | null>(null);

  const requestConfirm = useCallback((req: ConfirmRequest) => {
    triggerHaptic('light');
    setPendingConfirm(req);
  }, []);

  const closeConfirm = useCallback(() => {
    setPendingConfirm(null);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (
      message: string,
      tone: 'info' | 'success' | 'warning' = 'info',
      options?: ToastOptions
    ) => {
      const id = toastSeqRef.current++;
      const undoId = options?.undoId;
      const durationMs = options?.durationMs ?? (undoId != null ? 5500 : 3000);
      setToasts((prev) => [...prev.slice(-2), { id, message, tone, undoId }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    []
  );

  const applyDestructiveUpdate = useCallback(
    (
      label: string,
      toastMessage: string,
      updater: (prev: AppState) => AppState,
      tone: 'info' | 'warning' = 'info'
    ) => {
      const prev = stateRef.current;
      const next = updater(prev);
      if (next === prev) return;
      const undoId = undoSeqRef.current++;
      const nextEntries = [...undoStackRef.current, { id: undoId, label, snapshot: prev }].slice(-15);
      undoStackRef.current = nextEntries;
      setUndoMeta(nextEntries.map(({ id, label: l }) => ({ id, label: l })));
      stateRef.current = next;
      setState(next);
      triggerHaptic('light');
      showToast(toastMessage, tone, { undoId });
    },
    [showToast]
  );

  const undoLastAction = useCallback(
    (entryId?: number) => {
      const stack = undoStackRef.current;
      if (stack.length === 0) return;
      const idx =
        entryId != null ? stack.findIndex((e) => e.id === entryId) : stack.length - 1;
      if (idx < 0) return;
      const entry = stack[idx];
      const remaining = stack.slice(0, idx);
      undoStackRef.current = remaining;
      setUndoMeta(remaining.map(({ id, label }) => ({ id, label })));
      stateRef.current = entry.snapshot;
      setState(entry.snapshot);
      setToasts((prev) => prev.filter((t) => t.undoId !== entry.id));
      triggerHaptic('medium');
      showToast(`已撤回：${entry.label}`, 'success');
    },
    [showToast]
  );

  // Load persisted state + process due auto-recurring rules
  useEffect(() => {
    let cancelled = false;
    loadAppState().then((saved) => {
      if (cancelled) return;
      const initial = createInitialState();
      const base: AppState = saved
        ? {
            ...initial,
            ...saved,
            customAchievements: saved.customAchievements || [],
            hiddenAchievementIds: saved.hiddenAchievementIds || [],
            aiConfig: {
              ...createDefaultAiConfig(),
              ...(saved.aiConfig || {}),
            },
            aiAnalysis: {
              ...createDefaultAiAnalysis(),
              ...(saved.aiAnalysis || {}),
            },
            exchangeRates: saved.exchangeRates || createDefaultExchangeRates(),
            settings: {
              ...initial.settings,
              ...saved.settings,
              baseCurrency:
                saved.settings?.baseCurrency || inferCurrencyCode(saved.settings?.currency),
              defaultAccountId:
                saved.settings?.defaultAccountId ||
                saved.accounts?.[0]?.id ||
                initial.accounts[0]?.id,
              statsDefaultAccountIds: Array.isArray(saved.settings?.statsDefaultAccountIds)
                ? saved.settings.statsDefaultAccountIds
                : [],
              assetsDefaultAccountIds: Array.isArray(saved.settings?.assetsDefaultAccountIds)
                ? saved.settings.assetsDefaultAccountIds
                : [],
            },
          }
        : initial;

      const baseCode = getBaseCurrencyCode(base.settings);
      const ratesFromCny = base.exchangeRates?.rates;

      // Auto-execute due recurring rules
      const todayKey = toLocalDateKey(new Date());
      let nextAccounts = base.accounts;
      const addedTx: Transaction[] = [];
      const nextRules = base.recurringRules.map((rule) => {
        if (!rule.enabled || !rule.autoRecord) return rule;
        let curRule = { ...rule };
        let safety = 0;
        while (curRule.nextRunDate <= todayKey && safety < 12) {
          const tx: Transaction = {
            id: `rec-tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            bookId: base.settings.activeBookId,
            type: curRule.type,
            amount: curRule.amount,
            currency: baseCode,
            originalAmount: curRule.amount,
            exchangeRate: 1,
            categoryId: curRule.categoryId,
            accountId: curRule.accountId,
            tagIds: [],
            date: curRule.nextRunDate,
            note: `${curRule.name}（周期自动入账）`,
            createdAt: Date.now(),
          };
          addedTx.push(tx);
          nextAccounts = applyTxToAccounts(nextAccounts, tx, 1, baseCode, ratesFromCny);
          curRule.nextRunDate = advanceDateByCycle(curRule.nextRunDate, curRule.cycle);
          safety++;
        }
        return curRule;
      });

      // Detect force-killed / interrupted AI sync from a previous app session
      const inFlightMarker = readAiSyncInFlight();
      let hydratedAiAnalysis = base.aiAnalysis || createDefaultAiAnalysis();
      let hadInterruptedAiSync = false;
      if (hydratedAiAnalysis.status === 'syncing' || inFlightMarker) {
        clearAiSyncInFlight();
        hadInterruptedAiSync = true;
        hydratedAiAnalysis = {
          ...hydratedAiAnalysis,
          status: 'failed',
          interrupted: true,
          activeSyncToken: undefined,
          lastAttemptDate:
            inFlightMarker?.attemptDate || hydratedAiAnalysis.lastAttemptDate || todayKey,
          lastAttemptAt:
            inFlightMarker?.startedAt || hydratedAiAnalysis.lastAttemptAt || Date.now(),
          lastError: '上次同步中途被中断（可能强杀后台或意外退出），请点击「重新同步」手动重试',
        };
      }

      const hydrated: AppState = {
        ...base,
        transactions: [...addedTx, ...base.transactions],
        accounts: nextAccounts,
        recurringRules: nextRules,
        aiAnalysis: hydratedAiAnalysis,
      };

      const initialAch = evaluateAchievements(hydrated);
      unlockedIdsRef.current = new Set(initialAch.filter((a) => a.unlocked).map((a) => a.id));

      stateRef.current = hydrated;
      setState(hydrated);
      setLoaded(true);
      if (hadInterruptedAiSync) {
        void saveAppState(hydrated);
        showToast('上次 AI 数据分析同步被中断，已标记为同步失败', 'warning');
      }
      if (addedTx.length > 0) {
        showToast(`已自动入账 ${addedTx.length} 笔到期周期账单`, 'success');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // Apply theme attribute to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.settings.theme);
  }, [state.settings.theme]);

  // Persist on state change + check newly unlocked achievements
  useEffect(() => {
    if (!loaded) return;
    saveAppState(state);

    const achs = evaluateAchievements(state);
    for (const a of achs) {
      if (a.unlocked && !unlockedIdsRef.current.has(a.id)) {
        unlockedIdsRef.current.add(a.id);
        showToast(`🏆 解锁成就：${a.icon} ${a.title}`, 'success');
      }
    }
  }, [state, loaded, showToast]);

  const commitState = useCallback((updater: (prev: AppState) => AppState) => {
    const next = updater(stateRef.current);
    stateRef.current = next;
    setState(next);
  }, []);

  const refreshExchangeRates = useCallback(
    async (silent = false): Promise<boolean> => {
      setRatesLoading(true);
      try {
        const res = await fetchLiveExchangeRates();
        if (res.ok && res.data) {
          const liveRates = res.data;
          commitState((prev) => ({
            ...prev,
            exchangeRates: liveRates,
          }));
          if (!silent) {
            showToast('实时汇率已更新 🌍', 'success');
          }
          return true;
        }
        if (!silent) {
          showToast(res.error || '汇率获取失败，当前使用本地缓存汇率', 'warning');
        }
        return false;
      } finally {
        setRatesLoading(false);
      }
    },
    [commitState, showToast]
  );

  // Auto-fetch live exchange rates silently if missing or stale (> 6h)
  useEffect(() => {
    if (!loaded || autoRatesCheckedRef.current) return;
    autoRatesCheckedRef.current = true;
    const cur = stateRef.current.exchangeRates;
    const isStale =
      !cur ||
      cur.source !== 'live' ||
      !cur.updatedAt ||
      Date.now() - cur.updatedAt > 6 * 3600 * 1000;
    if (isStale) {
      void refreshExchangeRates(true);
    }
  }, [loaded, refreshExchangeRates]);

  const addTransaction = useCallback((txInput: Omit<Transaction, 'id' | 'createdAt'>) => {
    const newTx: Transaction = {
      ...txInput,
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
    };
    commitState((prev) => ({
      ...prev,
      transactions: [newTx, ...prev.transactions],
      accounts: applyTxToAccounts(
        prev.accounts,
        newTx,
        1,
        getBaseCurrencyCode(prev.settings),
        prev.exchangeRates?.rates
      ),
    }));
    triggerHaptic('light');
  }, [commitState]);

  const updateTransaction = useCallback((updated: Transaction) => {
    commitState((prev) => {
      const baseCode = getBaseCurrencyCode(prev.settings);
      const ratesFromCny = prev.exchangeRates?.rates;
      const old = prev.transactions.find((t) => t.id === updated.id);
      let nextAccounts = prev.accounts;
      if (old) {
        nextAccounts = applyTxToAccounts(nextAccounts, old, -1, baseCode, ratesFromCny);
      }
      nextAccounts = applyTxToAccounts(nextAccounts, updated, 1, baseCode, ratesFromCny);
      return {
        ...prev,
        transactions: prev.transactions.map((t) => (t.id === updated.id ? updated : t)),
        accounts: nextAccounts,
      };
    });
    showToast('账单已更新', 'success');
  }, [commitState, showToast]);

  const deleteTransaction = useCallback((id: string) => {
    const target = stateRef.current.transactions.find((t) => t.id === id);
    if (!target) return;
    applyDestructiveUpdate('删除账单', '已删除该笔记录', (prev) => {
      const tx = prev.transactions.find((t) => t.id === id);
      if (!tx) return prev;
      return {
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
        accounts: applyTxToAccounts(
          prev.accounts,
          tx,
          -1,
          getBaseCurrencyCode(prev.settings),
          prev.exchangeRates?.rates
        ),
      };
    });
  }, [applyDestructiveUpdate]);

  const importTransactions = useCallback((txs: Transaction[]) => {
    if (txs.length === 0) return 0;
    commitState((prev) => {
      const baseCode = getBaseCurrencyCode(prev.settings);
      const ratesFromCny = prev.exchangeRates?.rates;
      let nextAccs = prev.accounts;
      for (const t of txs) {
        nextAccs = applyTxToAccounts(nextAccs, t, 1, baseCode, ratesFromCny);
      }
      return {
        ...prev,
        transactions: [...txs, ...prev.transactions],
        accounts: nextAccs,
      };
    });
    showToast(`成功导入 ${txs.length} 笔账单`, 'success');
    return txs.length;
  }, [commitState, showToast]);

  const addCategory = useCallback((cat: Omit<Category, 'id' | 'order' | 'isCustom'>): Category => {
    const created: Category = {
      ...cat,
      id: `cat-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      isCustom: true,
      order: Date.now(),
    };
    commitState((prev) => ({
      ...prev,
      categories: [...prev.categories, created],
    }));
    showToast(`已添加分类「${created.name}」`, 'success');
    return created;
  }, [commitState, showToast]);

  const updateCategory = useCallback((cat: Category) => {
    commitState((prev) => ({
      ...prev,
      categories: prev.categories.map((c) => (c.id === cat.id ? cat : c)),
    }));
    showToast('分类已更新', 'success');
  }, [commitState, showToast]);

  const deleteCategory = useCallback((id: string) => {
    const target = stateRef.current.categories.find((c) => c.id === id);
    if (!target) return;
    const sameTypeCount = stateRef.current.categories.filter((c) => c.type === target.type).length;
    if (sameTypeCount <= 1) {
      showToast('每个收支类型至少保留 1 个分类', 'warning');
      return;
    }
    applyDestructiveUpdate(
      `删除分类「${target.name}」`,
      `已删除分类「${target.name}」`,
      (prev) => {
        const cur = prev.categories.find((c) => c.id === id);
        if (!cur) return prev;
        if (prev.categories.filter((c) => c.type === cur.type).length <= 1) return prev;
        return {
          ...prev,
          categories: prev.categories.filter((c) => c.id !== id),
        };
      }
    );
  }, [applyDestructiveUpdate, showToast]);

  const moveCategory = useCallback((id: string, direction: 'up' | 'down') => {
    commitState((prev) => {
      const target = prev.categories.find((c) => c.id === id);
      if (!target) return prev;
      const sameType = prev.categories
        .filter((c) => c.type === target.type)
        .sort((a, b) => a.order - b.order);
      const idx = sameType.findIndex((c) => c.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= sameType.length) return prev;
      const reordered = [...sameType];
      const temp = reordered[idx];
      reordered[idx] = reordered[swapIdx];
      reordered[swapIdx] = temp;
      const orderMap = new Map<string, number>();
      reordered.forEach((cat, i) => orderMap.set(cat.id, i));
      return {
        ...prev,
        categories: prev.categories.map((c) =>
          orderMap.has(c.id) ? { ...c, order: orderMap.get(c.id)! } : c
        ),
      };
    });
    triggerHaptic('light');
  }, [commitState]);

  const resetDefaultCategories = useCallback(() => {
    commitState((prev) => {
      const existingIds = new Set(prev.categories.map((c) => c.id));
      const missingDefaults = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES].filter(
        (d) => !existingIds.has(d.id)
      );
      return {
        ...prev,
        categories: [...missingDefaults, ...prev.categories].sort((a, b) => a.order - b.order),
      };
    });
    showToast('已恢复默认分类', 'success');
  }, [commitState, showToast]);

  const addTag = useCallback((name: string, color = '#6366F1'): Tag => {
    const clean = name.trim().replace(/^#/, '');
    const created: Tag = {
      id: `tag-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: clean,
      color,
    };
    commitState((prev) => ({
      ...prev,
      tags: [...prev.tags, created],
    }));
    showToast(`已添加标签 #${created.name}`, 'success');
    return created;
  }, [commitState, showToast]);

  const deleteTag = useCallback((id: string) => {
    const target = stateRef.current.tags.find((t) => t.id === id);
    if (!target) return;
    applyDestructiveUpdate(
      `删除标签 #${target.name}`,
      `已删除标签 #${target.name}`,
      (prev) => {
        if (!prev.tags.some((t) => t.id === id)) return prev;
        return {
          ...prev,
          tags: prev.tags.filter((t) => t.id !== id),
          transactions: prev.transactions.map((tx) => ({
            ...tx,
            tagIds: tx.tagIds.filter((tid) => tid !== id),
          })),
        };
      }
    );
  }, [applyDestructiveUpdate]);

  const addAccount = useCallback((acc: Omit<Account, 'id'>) => {
    const created: Account = {
      ...acc,
      id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    };
    commitState((prev) => ({
      ...prev,
      accounts: [...prev.accounts, created],
    }));
    showToast(`已新增账户「${created.name}」`, 'success');
  }, [commitState, showToast]);

  const updateAccount = useCallback((acc: Account) => {
    commitState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === acc.id ? acc : a)),
    }));
    showToast('账户已更新', 'success');
  }, [commitState, showToast]);

  const deleteAccount = useCallback((id: string) => {
    const prev = stateRef.current;
    const target = prev.accounts.find((a) => a.id === id);
    if (!target) return;
    if (prev.accounts.length <= 1) {
      showToast('至少保留 1 个账户', 'warning');
      return;
    }
    applyDestructiveUpdate(
      `删除账户「${target.name}」`,
      `已删除账户「${target.name}」`,
      (cur) => {
        if (cur.accounts.length <= 1 || !cur.accounts.some((a) => a.id === id)) return cur;
        const remaining = cur.accounts.filter((a) => a.id !== id);
        const nextDefault =
          cur.settings.defaultAccountId === id
            ? remaining[0]?.id
            : cur.settings.defaultAccountId;
        const nextStatsDefaults = (cur.settings.statsDefaultAccountIds || []).filter(
          (aid) => aid !== id
        );
        const nextAssetsDefaults = (cur.settings.assetsDefaultAccountIds || []).filter(
          (aid) => aid !== id
        );
        return {
          ...cur,
          accounts: remaining,
          settings: {
            ...cur.settings,
            defaultAccountId: nextDefault,
            statsDefaultAccountIds: nextStatsDefaults,
            assetsDefaultAccountIds: nextAssetsDefaults,
          },
        };
      }
    );
  }, [applyDestructiveUpdate, showToast]);

  const reorderCategories = useCallback(
    (type: 'expense' | 'income', fromIdx: number, toIdx: number) => {
      commitState((prev) => {
        const sameType = prev.categories
          .filter((c) => c.type === type)
          .sort((a, b) => a.order - b.order);
        const reordered = moveArrayItem(sameType, fromIdx, toIdx);
        if (reordered === sameType) return prev;
        const orderMap = new Map<string, number>();
        reordered.forEach((cat, i) => orderMap.set(cat.id, i));
        return {
          ...prev,
          categories: prev.categories.map((c) =>
            orderMap.has(c.id) ? { ...c, order: orderMap.get(c.id)! } : c
          ),
        };
      });
    },
    [commitState]
  );

  const reorderAccounts = useCallback(
    (fromIdx: number, toIdx: number) => {
      commitState((prev) => {
        const next = moveArrayItem(prev.accounts, fromIdx, toIdx);
        return next === prev.accounts ? prev : { ...prev, accounts: next };
      });
    },
    [commitState]
  );

  const reorderSavingsGoals = useCallback(
    (fromIdx: number, toIdx: number) => {
      commitState((prev) => {
        const next = moveArrayItem(prev.savingsGoals, fromIdx, toIdx);
        return next === prev.savingsGoals ? prev : { ...prev, savingsGoals: next };
      });
    },
    [commitState]
  );

  const reorderRecurringRules = useCallback(
    (fromIdx: number, toIdx: number) => {
      commitState((prev) => {
        const next = moveArrayItem(prev.recurringRules, fromIdx, toIdx);
        return next === prev.recurringRules ? prev : { ...prev, recurringRules: next };
      });
    },
    [commitState]
  );

  const reorderTransactionById = useCallback(
    (fromId: string, toId: string) => {
      if (fromId === toId) return;
      commitState((prev) => {
        const fromIdx = prev.transactions.findIndex((t) => t.id === fromId);
        const toIdx = prev.transactions.findIndex((t) => t.id === toId);
        const next = moveArrayItem(prev.transactions, fromIdx, toIdx);
        return next === prev.transactions ? prev : { ...prev, transactions: next };
      });
    },
    [commitState]
  );

  const addBook = useCallback((name: string, color = '#6366F1'): LedgerBook => {
    const created: LedgerBook = {
      id: `book-${Date.now()}`,
      name: name.trim() || '新账本',
      icon: 'BookHeart',
      color,
    };
    commitState((prev) => ({
      ...prev,
      books: [...prev.books, created],
    }));
    showToast(`已创建账本「${created.name}」`, 'success');
    return created;
  }, [commitState, showToast]);

  const updateBook = useCallback((book: LedgerBook) => {
    commitState((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === book.id ? book : b)),
    }));
  }, [commitState]);

  const deleteBook = useCallback((id: string) => {
    const cur = stateRef.current;
    const target = cur.books.find((b) => b.id === id);
    if (!target || cur.books.length <= 1) return;
    applyDestructiveUpdate(
      `删除账本「${target.name}」`,
      '账本已删除',
      (prev) => {
        if (prev.books.length <= 1 || !prev.books.some((b) => b.id === id)) return prev;
        const remaining = prev.books.filter((b) => b.id !== id);
        const nextActive = prev.settings.activeBookId === id ? remaining[0].id : prev.settings.activeBookId;
        return {
          ...prev,
          books: remaining,
          transactions: prev.transactions.filter((t) => t.bookId !== id),
          settings: { ...prev.settings, activeBookId: nextActive },
        };
      }
    );
  }, [applyDestructiveUpdate]);

  const updateBudget = useCallback((budget: BudgetConfig) => {
    commitState((prev) => ({ ...prev, budget }));
    showToast('预算设置已保存', 'success');
  }, [commitState, showToast]);

  const clearCategoryBudget = useCallback((catId: string) => {
    if (!(catId in stateRef.current.budget.categoryLimits)) return;
    applyDestructiveUpdate('清除分类预算', '已清除该分类预算限额', (prev) => {
      if (!(catId in prev.budget.categoryLimits)) return prev;
      const nextLimits = { ...prev.budget.categoryLimits };
      delete nextLimits[catId];
      return { ...prev, budget: { ...prev.budget, categoryLimits: nextLimits } };
    });
  }, [applyDestructiveUpdate]);

  const addSavingsGoal = useCallback((goal: Omit<SavingsGoal, 'id' | 'records'>) => {
    const created: SavingsGoal = {
      ...goal,
      id: `goal-${Date.now()}`,
      records: goal.currentAmount > 0
        ? [
            {
              id: `sr-${Date.now()}`,
              amount: goal.currentAmount,
              date: toLocalDateKey(new Date()),
              note: '初始目标资金',
              accountId: goal.accountId,
            },
          ]
        : [],
    };
    commitState((prev) => ({
      ...prev,
      savingsGoals: [created, ...prev.savingsGoals],
    }));
    showToast(`心愿单「${created.name}」已创建！`, 'success');
  }, [commitState, showToast]);

  const updateSavingsGoal = useCallback((goal: SavingsGoal) => {
    commitState((prev) => ({
      ...prev,
      savingsGoals: prev.savingsGoals.map((g) => (g.id === goal.id ? goal : g)),
    }));
    showToast(`心愿单「${goal.name}」已更新`, 'success');
  }, [commitState, showToast]);

  const deleteSavingsGoal = useCallback((id: string) => {
    const target = stateRef.current.savingsGoals.find((g) => g.id === id);
    if (!target) return;
    applyDestructiveUpdate(
      `删除心愿单「${target.name}」`,
      '心愿单已移除',
      (prev) => {
        if (!prev.savingsGoals.some((g) => g.id === id)) return prev;
        return {
          ...prev,
          savingsGoals: prev.savingsGoals.filter((g) => g.id !== id),
        };
      }
    );
  }, [applyDestructiveUpdate]);

  const depositSavingsGoal = useCallback(
    (goalId: string, amount: number, note: string, accountId?: string) => {
      const targetAcc = accountId
        ? stateRef.current.accounts.find((a) => a.id === accountId)
        : undefined;
      const validAccountId = targetAcc?.id;
      commitState((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) => {
          if (g.id !== goalId) return g;
          const nextAmount = Math.max(0, Math.round((g.currentAmount + amount) * 100) / 100);
          return {
            ...g,
            accountId: g.accountId || validAccountId,
            currentAmount: nextAmount,
            records: [
              {
                id: `sr-${Date.now()}`,
                amount,
                date: toLocalDateKey(new Date()),
                note: note || (amount >= 0 ? '攒钱存入' : '目标取出'),
                accountId: validAccountId,
              },
              ...g.records,
            ],
          };
        }),
      }));
      triggerHaptic('medium');
      const accName = targetAcc?.name;
      showToast(
        amount >= 0
          ? `已存入 ¥${amount}${accName ? `（资金保留在「${accName}」）` : ''} ✨`
          : `已取出 ¥${Math.abs(amount)}${accName ? `（原账户「${accName}」余额不变）` : ''}`,
        'success'
      );
    },
    [commitState, showToast]
  );

  const deleteSavingsRecord = useCallback((goalId: string, recordId: string) => {
    const goal = stateRef.current.savingsGoals.find((g) => g.id === goalId);
    if (!goal || !goal.records.some((r) => r.id === recordId)) return;
    applyDestructiveUpdate('删除存钱记录', '已删除该笔存钱记录', (prev) => ({
      ...prev,
      savingsGoals: prev.savingsGoals.map((g) => {
        if (g.id !== goalId) return g;
        const rec = g.records.find((r) => r.id === recordId);
        if (!rec) return g;
        const nextAmt = Math.max(0, Math.round((g.currentAmount - rec.amount) * 100) / 100);
        return {
          ...g,
          currentAmount: nextAmt,
          records: g.records.filter((r) => r.id !== recordId),
        };
      }),
    }));
  }, [applyDestructiveUpdate]);

  const addRecurringRule = useCallback((rule: Omit<RecurringRule, 'id'>) => {
    const created: RecurringRule = { ...rule, id: `rec-${Date.now()}` };
    commitState((prev) => ({
      ...prev,
      recurringRules: [created, ...prev.recurringRules],
    }));
    showToast('周期账单已添加', 'success');
  }, [commitState, showToast]);

  const updateRecurringRule = useCallback((rule: RecurringRule) => {
    commitState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((r) => (r.id === rule.id ? rule : r)),
    }));
  }, [commitState]);

  const deleteRecurringRule = useCallback((id: string) => {
    const target = stateRef.current.recurringRules.find((r) => r.id === id);
    if (!target) return;
    applyDestructiveUpdate(
      `删除周期账单「${target.name}」`,
      '周期账单已删除',
      (prev) => {
        if (!prev.recurringRules.some((r) => r.id === id)) return prev;
        return {
          ...prev,
          recurringRules: prev.recurringRules.filter((r) => r.id !== id),
        };
      }
    );
  }, [applyDestructiveUpdate]);

  const executeRecurringRule = useCallback((ruleId: string) => {
    commitState((prev) => {
      const rule = prev.recurringRules.find((r) => r.id === ruleId);
      if (!rule) return prev;
      const baseCode = getBaseCurrencyCode(prev.settings);
      const newTx: Transaction = {
        id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        bookId: prev.settings.activeBookId,
        type: rule.type,
        amount: rule.amount,
        currency: baseCode,
        originalAmount: rule.amount,
        exchangeRate: 1,
        categoryId: rule.categoryId,
        accountId: rule.accountId,
        tagIds: [],
        date: toLocalDateKey(new Date()),
        note: rule.note || rule.name,
        createdAt: Date.now(),
      };
      return {
        ...prev,
        transactions: [newTx, ...prev.transactions],
        accounts: applyTxToAccounts(
          prev.accounts,
          newTx,
          1,
          baseCode,
          prev.exchangeRates?.rates
        ),
        recurringRules: prev.recurringRules.map((r) =>
          r.id === ruleId ? { ...r, nextRunDate: advanceDateByCycle(r.nextRunDate, r.cycle) } : r
        ),
      };
    });
    triggerHaptic('medium');
    showToast('已立即记入本期账单', 'success');
  }, [commitState, showToast]);

  const addTemplate = useCallback((tpl: Omit<QuickTemplate, 'id'>) => {
    const created: QuickTemplate = { ...tpl, id: `tpl-${Date.now()}` };
    commitState((prev) => ({
      ...prev,
      templates: [...prev.templates, created],
    }));
    showToast(`已保存快捷模板「${created.name}」`, 'success');
  }, [commitState, showToast]);

  const deleteTemplate = useCallback((id: string) => {
    const target = stateRef.current.templates.find((t) => t.id === id);
    if (!target) return;
    applyDestructiveUpdate(
      `删除模板「${target.name}」`,
      '快捷模板已删除',
      (prev) => {
        if (!prev.templates.some((t) => t.id === id)) return prev;
        return {
          ...prev,
          templates: prev.templates.filter((t) => t.id !== id),
        };
      }
    );
  }, [applyDestructiveUpdate]);

  const addCustomAchievement = useCallback(
    (ach: Omit<CustomAchievement, 'id' | 'createdAt'>) => {
      const created: CustomAchievement = {
        ...ach,
        id: `ach-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        createdAt: Date.now(),
      };
      commitState((prev) => ({
        ...prev,
        customAchievements: [created, ...(prev.customAchievements || [])],
      }));
      showToast(`已添加自定义徽章「${created.title}」`, 'success');
    },
    [commitState, showToast]
  );

  const updateCustomAchievement = useCallback((ach: CustomAchievement) => {
    commitState((prev) => ({
      ...prev,
      customAchievements: (prev.customAchievements || []).map((a) =>
        a.id === ach.id ? ach : a
      ),
    }));
    showToast('徽章已更新', 'success');
  }, [commitState, showToast]);

  const deleteCustomAchievement = useCallback((id: string) => {
    const target = (stateRef.current.customAchievements || []).find((a) => a.id === id);
    if (!target) return;
    applyDestructiveUpdate(
      `删除徽章「${target.title}」`,
      '自定义徽章已删除',
      (prev) => {
        if (!(prev.customAchievements || []).some((a) => a.id === id)) return prev;
        return {
          ...prev,
          customAchievements: (prev.customAchievements || []).filter((a) => a.id !== id),
        };
      }
    );
  }, [applyDestructiveUpdate]);

  const toggleManualAchievement = useCallback((id: string) => {
    commitState((prev) => ({
      ...prev,
      customAchievements: (prev.customAchievements || []).map((a) =>
        a.id === id ? { ...a, manualUnlocked: !a.manualUnlocked } : a
      ),
    }));
    triggerHaptic('medium');
  }, [commitState]);

  const hideBuiltInAchievement = useCallback((id: string) => {
    if ((stateRef.current.hiddenAchievementIds || []).includes(id)) return;
    applyDestructiveUpdate('移除默认徽章', '已移除该徽章', (prev) => {
      if ((prev.hiddenAchievementIds || []).includes(id)) return prev;
      return {
        ...prev,
        hiddenAchievementIds: Array.from(new Set([...(prev.hiddenAchievementIds || []), id])),
      };
    });
  }, [applyDestructiveUpdate]);

  const restoreAllBuiltInAchievements = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      hiddenAchievementIds: [],
    }));
    showToast('已恢复全部默认徽章', 'success');
  }, [commitState, showToast]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    commitState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, [commitState]);

  const updateWebDav = useCallback((patch: Partial<WebDavConfig>) => {
    commitState((prev) => ({
      ...prev,
      webdav: { ...prev.webdav, ...patch },
    }));
  }, [commitState]);

  const updateAiConfig = useCallback((patch: Partial<AiConfig>) => {
    commitState((prev) => ({
      ...prev,
      aiConfig: {
        ...createDefaultAiConfig(),
        ...(prev.aiConfig || {}),
        ...patch,
      },
    }));
  }, [commitState]);

  const clearAiReport = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      aiAnalysis: createDefaultAiAnalysis(),
    }));
    showToast('已清除本地 AI 分析缓存', 'info');
  }, [commitState, showToast]);

  const syncAiAnalysis = useCallback(
    async (options?: { force?: boolean; silent?: boolean }): Promise<boolean> => {
      const force = options?.force ?? false;
      const silent = options?.silent ?? false;
      if (aiSyncInFlightRef.current) return false;

      const snapshot = stateRef.current;
      const cfg = snapshot.aiConfig || createDefaultAiConfig();
      const todayKey = toLocalDateKey(new Date());

      if (!cfg.apiKey.trim()) {
        if (!silent) showToast('请先在「我的 → AI 大模型配置」中填入 API Key', 'warning');
        return false;
      }
      if (!cfg.model.trim()) {
        if (!silent) showToast('请先填写或选择大模型名称', 'warning');
        return false;
      }

      if (!force) {
        if (!cfg.enabled || !cfg.autoDailySync) return false;
        const curAi = snapshot.aiAnalysis;
        if (curAi?.lastAttemptDate === todayKey || curAi?.lastSuccessDate === todayKey) {
          return false;
        }
      }

      const hasBookTx = snapshot.transactions.some(
        (t) => t.bookId === snapshot.settings.activeBookId
      );
      if (!hasBookTx) {
        if (!silent) showToast('当前账本暂无消费记录，记一笔后再进行 AI 分析', 'warning');
        return false;
      }

      aiSyncInFlightRef.current = true;
      setAiSyncing(true);

      const syncToken = `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const startedAt = Date.now();

      // Synchronously write sentinel + persist syncing status BEFORE network call so force-kill is caught on next boot
      markAiSyncInFlight({ token: syncToken, attemptDate: todayKey, startedAt });
      const syncingState: AppState = {
        ...stateRef.current,
        aiAnalysis: {
          ...(stateRef.current.aiAnalysis || createDefaultAiAnalysis()),
          status: 'syncing',
          lastAttemptDate: todayKey,
          lastAttemptAt: startedAt,
          interrupted: false,
          lastError: undefined,
          activeSyncToken: syncToken,
        },
      };
      stateRef.current = syncingState;
      setState(syncingState);
      await saveAppState(syncingState);

      try {
        const res = await requestDailyAiAnalysis(syncingState, new Date());
        clearAiSyncInFlight();

        if (res.ok && res.reports) {
          const completedAt = Date.now();
          const preset = getAiProviderPreset(cfg.provider);
          commitState((prev) => ({
            ...prev,
            aiAnalysis: {
              ...(prev.aiAnalysis || createDefaultAiAnalysis()),
              status: 'success',
              lastAttemptDate: todayKey,
              lastAttemptAt: startedAt,
              lastSuccessDate: todayKey,
              lastSuccessAt: completedAt,
              lastError: undefined,
              interrupted: false,
              activeSyncToken: undefined,
              reportProviderLabel: preset.shortName,
              reportModel: cfg.model.trim(),
              reportBookId: syncingState.settings.activeBookId,
              reportAccountIds: res.accountIds,
              reportAccountScope: res.accountScope,
              reports: res.reports,
            },
          }));
          if (!silent) {
            triggerHaptic('medium');
            showToast('AI 月/季/年消费分析已同步 ✨', 'success');
          }
          return true;
        }

        const errMsg = res.error || '同步失败，请检查网络或 API 配置';
        commitState((prev) => ({
          ...prev,
          aiAnalysis: {
            ...(prev.aiAnalysis || createDefaultAiAnalysis()),
            status: 'failed',
            lastAttemptDate: todayKey,
            lastAttemptAt: startedAt,
            interrupted: false,
            activeSyncToken: undefined,
            lastError: errMsg,
          },
        }));
        if (!silent) {
          showToast(`AI 分析同步失败：${errMsg}`, 'warning');
        }
        return false;
      } catch (err) {
        clearAiSyncInFlight();
        const errMsg = err instanceof Error ? err.message : String(err);
        commitState((prev) => ({
          ...prev,
          aiAnalysis: {
            ...(prev.aiAnalysis || createDefaultAiAnalysis()),
            status: 'failed',
            lastAttemptDate: todayKey,
            lastAttemptAt: startedAt,
            interrupted: false,
            activeSyncToken: undefined,
            lastError: errMsg,
          },
        }));
        if (!silent) {
          showToast(`AI 分析同步失败：${errMsg}`, 'warning');
        }
        return false;
      } finally {
        aiSyncInFlightRef.current = false;
        setAiSyncing(false);
      }
    },
    [commitState, showToast]
  );

  const generateScopedAiReport = useCallback(
    async (params: {
      period: PeriodType;
      anchor: Date;
      accountIds?: string[];
      force?: boolean;
      silent?: boolean;
    }): Promise<{ ok: boolean; entry?: AiScopedReportCacheEntry; error?: string }> => {
      const snapshot = stateRef.current;
      const cfg = snapshot.aiConfig || createDefaultAiConfig();
      const silent = params.silent ?? false;
      const force = params.force ?? false;

      if (!cfg.apiKey.trim()) {
        const msg = '请先在「我的 → AI 大模型配置」中填入 API Key';
        if (!silent) showToast(msg, 'warning');
        return { ok: false, error: msg };
      }
      if (!cfg.model.trim()) {
        const msg = '请先填写或选择大模型名称';
        if (!silent) showToast(msg, 'warning');
        return { ok: false, error: msg };
      }

      const sortedAccountIds = normalizeAiAccountIds(params.accountIds, snapshot.accounts);
      const scopeInfo = buildAccountScopeLabel(sortedAccountIds, snapshot.accounts);
      const cacheKey = buildAiScopeCacheKey(
        snapshot.settings.activeBookId,
        params.period,
        params.anchor,
        sortedAccountIds
      );

      if (!force) {
        const matched = findMatchingCachedAiReport(snapshot.aiAnalysis, {
          bookId: snapshot.settings.activeBookId,
          period: params.period,
          anchor: params.anchor,
          accountIds: sortedAccountIds,
          accountScopeDisplay: scopeInfo.display,
        });
        if (matched) {
          const periodLabel = formatAiPeriodLabel(params.period, params.anchor);
          const entry: AiScopedReportCacheEntry =
            snapshot.aiAnalysis?.scopedCache?.[cacheKey] || {
              cacheKey,
              bookId: snapshot.settings.activeBookId,
              period: params.period,
              periodStartKey: cacheKey.split('::')[2] || '',
              periodLabel,
              accountIds: sortedAccountIds,
              accountScope: matched.accountScope || scopeInfo.display,
              providerLabel: matched.providerLabel || getAiProviderPreset(cfg.provider).shortName,
              model: matched.model || cfg.model.trim(),
              syncedAt: matched.syncedAt || Date.now(),
              report: matched.report,
            };
          return { ok: true, entry };
        }
      }

      if (scopedAiInFlightKeyRef.current === cacheKey) {
        return { ok: false, error: '该周期 AI 分析正在生成中，请稍候' };
      }

      scopedAiInFlightKeyRef.current = cacheKey;
      setScopedAiLoadingKey(cacheKey);
      try {
        const res = await requestScopedPeriodAiAnalysis(snapshot, {
          period: params.period,
          anchor: params.anchor,
          accountIds: sortedAccountIds,
        });
        if (res.ok && res.entry) {
          const nextEntry = res.entry;
          commitState((prev) => {
            const prevAi = prev.aiAnalysis || createDefaultAiAnalysis();
            const mergedCache: Record<string, AiScopedReportCacheEntry> = {
              ...(prevAi.scopedCache || {}),
              [nextEntry.cacheKey]: nextEntry,
            };
            // Keep at most 24 most recent scoped AI reports to avoid bloating local storage
            const entries = Object.values(mergedCache).sort((a, b) => b.syncedAt - a.syncedAt);
            const prunedCache: Record<string, AiScopedReportCacheEntry> = {};
            for (const item of entries.slice(0, 24)) {
              prunedCache[item.cacheKey] = item;
            }
            return {
              ...prev,
              aiAnalysis: {
                ...prevAi,
                scopedCache: prunedCache,
              },
            };
          });
          if (!silent) {
            triggerHaptic('medium');
            showToast(`已生成「${nextEntry.periodLabel}」AI 消费分析 ✨`, 'success');
          }
          return { ok: true, entry: nextEntry };
        }
        const errMsg = res.error || '生成失败，请检查网络或 API 配置';
        if (!silent) showToast(`AI 分析生成失败：${errMsg}`, 'warning');
        return { ok: false, error: errMsg };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (!silent) showToast(`AI 分析生成失败：${errMsg}`, 'warning');
        return { ok: false, error: errMsg };
      } finally {
        if (scopedAiInFlightKeyRef.current === cacheKey) {
          scopedAiInFlightKeyRef.current = null;
          setScopedAiLoadingKey(null);
        }
      }
    },
    [commitState, showToast]
  );

  // Daily auto-sync once on app open (and when resuming across midnight)
  useEffect(() => {
    if (!loaded) return;

    const triggerIfDue = () => {
      const cur = stateRef.current;
      const cfg = cur.aiConfig;
      if (!cfg?.enabled || !cfg.autoDailySync || !cfg.apiKey.trim()) return;
      const todayKey = toLocalDateKey(new Date());
      const curAi = cur.aiAnalysis;
      if (curAi?.lastAttemptDate === todayKey || curAi?.lastSuccessDate === todayKey) return;
      void syncAiAnalysis({ force: false, silent: true });
    };

    const initTimer = window.setTimeout(triggerIfDue, 650);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerIfDue();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    let removeCapListener: (() => void) | null = null;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          triggerIfDue();
        }
      })
        .then((handle) => {
          removeCapListener = () => {
            handle.remove().catch(() => {});
          };
        })
        .catch(() => {});
    }

    return () => {
      window.clearTimeout(initTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      if (removeCapListener) removeCapListener();
    };
  }, [loaded, syncAiAnalysis]);

  const loadDemoDataset = useCallback(() => {
    const demo = generateDemoData();
    commitState((prev) => ({
      ...prev,
      transactions: demo.transactions,
      savingsGoals: demo.savingsGoals,
      recurringRules: demo.recurringRules,
      settings: { ...prev.settings, hasLoadedDemo: true },
    }));
    showToast('✨ 已加载演示账单、心愿单与周期账单，快去体验日/周/月/季/年统计吧！', 'success');
  }, [commitState, showToast]);

  const replaceFullState = useCallback((next: AppState) => {
    commitState(() => ({ ...createInitialState(), ...next }));
    showToast('数据已成功恢复！', 'success');
  }, [commitState, showToast]);

  const resetAllData = useCallback(() => {
    applyDestructiveUpdate(
      '清空全部数据',
      '已清空全部账单数据',
      () => {
        const fresh = createInitialState();
        fresh.settings.hasLoadedDemo = true;
        return fresh;
      },
      'warning'
    );
  }, [applyDestructiveUpdate]);

  const canUndo = undoMeta.length > 0;
  const undoCount = undoMeta.length;
  const lastUndoLabel = undoMeta.length > 0 ? undoMeta[undoMeta.length - 1].label : null;

  return (
    <StoreContext.Provider
      value={{
        state,
        loaded,
        toasts,
        showToast,
        dismissToast,
        pendingConfirm,
        requestConfirm,
        closeConfirm,
        ratesLoading,
        refreshExchangeRates,
        canUndo,
        undoCount,
        lastUndoLabel,
        undoLastAction,
        addTransaction,
        updateTransaction,
        deleteTransaction,
        reorderTransactionById,
        importTransactions,
        addCategory,
        updateCategory,
        deleteCategory,
        moveCategory,
        reorderCategories,
        resetDefaultCategories,
        addTag,
        deleteTag,
        addAccount,
        updateAccount,
        deleteAccount,
        reorderAccounts,
        addBook,
        updateBook,
        deleteBook,
        updateBudget,
        clearCategoryBudget,
        addSavingsGoal,
        updateSavingsGoal,
        deleteSavingsGoal,
        reorderSavingsGoals,
        depositSavingsGoal,
        deleteSavingsRecord,
        addRecurringRule,
        updateRecurringRule,
        deleteRecurringRule,
        reorderRecurringRules,
        executeRecurringRule,
        addTemplate,
        deleteTemplate,
        addCustomAchievement,
        updateCustomAchievement,
        deleteCustomAchievement,
        toggleManualAchievement,
        hideBuiltInAchievement,
        restoreAllBuiltInAchievements,
        updateSettings,
        updateWebDav,
        updateAiConfig,
        aiSyncing,
        scopedAiLoadingKey,
        syncAiAnalysis,
        generateScopedAiReport,
        clearAiReport,
        loadDemoDataset,
        replaceFullState,
        resetAllData,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
