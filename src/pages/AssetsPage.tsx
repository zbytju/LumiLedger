import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CalendarClock,
  Check,
  Globe,
  GripVertical,
  Pencil,
  PiggyBank,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Star,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { CategoryIcon } from '../components/CategoryIcon';
import { MarqueeText } from '../components/MarqueeText';
import { ModalPortal } from '../components/ModalPortal';
import { useStore } from '../context/StoreContext';
import { COLOR_SWATCHES } from '../data/defaults';
import type { Account, AccountType, CurrencyCode, PeriodType, SavingsGoal } from '../types';
import { formatMoney } from '../utils/calculator';
import {
  CURRENCY_LIST,
  convertAmount,
  formatCurrencyMoney,
  getBaseCurrencyCode,
  getConversionRate,
  getCurrencySymbol,
} from '../utils/currency';
import { getPeriodRange, parseTxDate, toLocalDateKey } from '../utils/date';
import { triggerHaptic } from '../utils/nativeFile';
import { useDragReorder } from '../utils/useDragReorder';

type AssetSubTab = 'accounts' | 'budget' | 'wishlist' | 'recurring';

const SUB_TABS: Array<{ id: AssetSubTab; label: string; Icon: React.ComponentType<{ size?: number }> }> = [
  { id: 'accounts', label: '资产账户', Icon: Wallet },
  { id: 'budget', label: '预算管理', Icon: ShieldCheck },
  { id: 'wishlist', label: '心愿单', Icon: PiggyBank },
  { id: 'recurring', label: '周期账单', Icon: CalendarClock },
];

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  ewallet: '电子钱包',
  bank: '银行卡',
  cash: '现金',
  credit: '信用账户',
  investment: '理财账户',
};

const CYCLE_LABELS: Record<PeriodType, string> = {
  day: '每天',
  week: '每周',
  month: '每月',
  quarter: '每季度',
  year: '每年',
};

export const AssetsPage: React.FC = () => {
  const {
    state,
    addAccount,
    updateAccount,
    deleteAccount,
    reorderAccounts,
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
    updateSettings,
    requestConfirm,
    refreshExchangeRates,
    ratesLoading,
    showToast,
  } = useStore();

  const baseCode = getBaseCurrencyCode(state.settings);
  const ratesMap = state.exchangeRates?.rates;
  const effectiveDefaultAccountId =
    state.accounts.find((a) => a.id === state.settings.defaultAccountId)?.id ||
    state.accounts[0]?.id ||
    '';

  const [subTab, setSubTab] = useState<AssetSubTab>('accounts');
  const [selectedNetWorthIds, setSelectedNetWorthIds] = useState<string[]>(
    () => state.settings.assetsDefaultAccountIds || []
  );
  const currency = state.settings.currency;
  const hide = state.settings.hideAmounts;

  const savedAssetDefaults = useMemo(
    () =>
      (state.settings.assetsDefaultAccountIds || []).filter((id) =>
        state.accounts.some((a) => a.id === id)
      ),
    [state.settings.assetsDefaultAccountIds, state.accounts]
  );
  const savedAssetDefaultKey = useMemo(
    () => [...savedAssetDefaults].sort().join(','),
    [savedAssetDefaults]
  );
  const prevAssetDefaultKeyRef = useRef(savedAssetDefaultKey);

  useEffect(() => {
    if (prevAssetDefaultKeyRef.current !== savedAssetDefaultKey) {
      prevAssetDefaultKeyRef.current = savedAssetDefaultKey;
      setSelectedNetWorthIds(savedAssetDefaults);
    }
  }, [savedAssetDefaultKey, savedAssetDefaults]);

  const validSelectedNetWorthIds = useMemo(
    () => selectedNetWorthIds.filter((id) => state.accounts.some((a) => a.id === id)),
    [selectedNetWorthIds, state.accounts]
  );
  const selectedNetWorthSet = useMemo(
    () => new Set(validSelectedNetWorthIds),
    [validSelectedNetWorthIds]
  );
  const isNetWorthFiltered = validSelectedNetWorthIds.length > 0;
  const currentAssetSelectedKey = useMemo(
    () => [...validSelectedNetWorthIds].sort().join(','),
    [validSelectedNetWorthIds]
  );
  const canSaveAssetDefault = savedAssetDefaultKey !== currentAssetSelectedKey;

  const toggleNetWorthAccount = (accId: string) => {
    void triggerHaptic('light');
    setSelectedNetWorthIds((prev) =>
      prev.includes(accId) ? prev.filter((id) => id !== accId) : [...prev, accId]
    );
  };

  const accDrag = useDragReorder(state.accounts.length, reorderAccounts);
  const goalDrag = useDragReorder(state.savingsGoals.length, reorderSavingsGoals);
  const recDrag = useDragReorder(state.recurringRules.length, reorderRecurringRules);

  // Quick currency converter state
  const [fxAmount, setFxAmount] = useState('100');
  const [fxFrom, setFxFrom] = useState<CurrencyCode>('USD');
  const [fxTo, setFxTo] = useState<CurrencyCode>(baseCode);

  // Account modal state
  const [showAccModal, setShowAccModal] = useState(false);
  const [editingAcc, setEditingAcc] = useState<Account | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('ewallet');
  const [accBalance, setAccBalance] = useState('');
  const [accCurrency, setAccCurrency] = useState<CurrencyCode>(baseCode);
  const [accColor, setAccColor] = useState('#6366F1');

  // Budget edit state
  const [totalBudgetInput, setTotalBudgetInput] = useState(String(state.budget.totalAmount));

  // Savings goal modal state
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalName, setGoalName] = useState('');
  const [goalIcon, setGoalIcon] = useState('✈️');
  const [goalColor, setGoalColor] = useState('#6366F1');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalInit, setGoalInit] = useState('');
  const [goalDeadline, setGoalDeadline] = useState('');
  const [goalNote, setGoalNote] = useState('');
  const [goalAccountId, setGoalAccountId] = useState(effectiveDefaultAccountId);

  // Deposit modal state
  const [depositGoal, setDepositGoal] = useState<SavingsGoal | null>(null);
  const [depositAmt, setDepositAmt] = useState('');
  const [depositNote, setDepositNote] = useState('');
  const [depositMode, setDepositMode] = useState<'in' | 'out'>('in');
  const [depositAccountId, setDepositAccountId] = useState(effectiveDefaultAccountId);

  // Recurring rule modal
  const [showRecModal, setShowRecModal] = useState(false);
  const [recName, setRecName] = useState('');
  const [recType, setRecType] = useState<'expense' | 'income'>('expense');
  const [recAmt, setRecAmt] = useState('');
  const [recCatId, setRecCatId] = useState('cat-housing');
  const [recAccId, setRecAccId] = useState(state.accounts[0]?.id || 'acc-wechat');
  const [recCycle, setRecCycle] = useState<PeriodType>('month');
  const [recDate, setRecDate] = useState(() => toLocalDateKey(new Date()));
  const [recAuto, setRecAuto] = useState(true);

  const catMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);
  const accMap = useMemo(() => new Map(state.accounts.map((a) => [a.id, a])), [state.accounts]);

  // Per-goal & per-account virtual earmarked totals (money stays inside the selected accounts)
  const { goalAllocationsByGoalId, earmarkedByAccountId } = useMemo(() => {
    const byGoal = new Map<string, Array<{ account: Account; amount: number }>>();
    const byAcc = new Map<string, number>();

    for (const g of state.savingsGoals) {
      const accTotals = new Map<string, number>();
      for (const r of g.records) {
        const aid = r.accountId || g.accountId;
        if (!aid || !accMap.has(aid)) continue;
        accTotals.set(aid, (accTotals.get(aid) || 0) + r.amount);
      }
      if (accTotals.size === 0 && g.accountId && accMap.has(g.accountId) && g.currentAmount > 0) {
        accTotals.set(g.accountId, g.currentAmount);
      }

      const items: Array<{ account: Account; amount: number }> = [];
      for (const [aid, raw] of accTotals.entries()) {
        const amt = Math.round(raw * 100) / 100;
        if (amt <= 0) continue;
        const acc = accMap.get(aid);
        if (!acc) continue;
        items.push({ account: acc, amount: amt });
        byAcc.set(aid, Math.round(((byAcc.get(aid) || 0) + amt) * 100) / 100);
      }
      items.sort((a, b) => b.amount - a.amount);
      byGoal.set(g.id, items);
    }

    return { goalAllocationsByGoalId: byGoal, earmarkedByAccountId: byAcc };
  }, [state.savingsGoals, accMap]);

  // Net worth calculation (converted to baseCurrency; supports multi-account selection)
  const netWorth = useMemo(() => {
    let assets = 0;
    let liabilities = 0;
    const targetAccounts = isNetWorthFiltered
      ? state.accounts.filter((a) => selectedNetWorthSet.has(a.id))
      : state.accounts.filter((a) => a.includeInTotal);
    for (const a of targetAccounts) {
      const converted = convertAmount(a.balance, a.currency || baseCode, baseCode, ratesMap);
      if (converted >= 0) assets += converted;
      else liabilities += Math.abs(converted);
    }
    return {
      assets: Math.round(assets * 100) / 100,
      liabilities: Math.round(liabilities * 100) / 100,
      net: Math.round((assets - liabilities) * 100) / 100,
    };
  }, [state.accounts, baseCode, ratesMap, isNetWorthFiltered, selectedNetWorthSet]);

  const selectedNetWorthAccounts = useMemo(() => {
    if (!isNetWorthFiltered) return [];
    return validSelectedNetWorthIds
      .map((id) => {
        const acc = accMap.get(id);
        if (!acc) return null;
        const accCode = acc.currency || baseCode;
        const converted = convertAmount(acc.balance, accCode, baseCode, ratesMap);
        return { account: acc, accCode, converted };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [isNetWorthFiltered, validSelectedNetWorthIds, accMap, baseCode, ratesMap]);

  // Budget spend per category for configured budget period
  const budgetSpend = useMemo(() => {
    const { start, end } = getPeriodRange(state.budget.period, new Date());
    let totalSpent = 0;
    const byCat: Record<string, number> = {};
    for (const t of state.transactions) {
      if (t.bookId !== state.settings.activeBookId || t.type !== 'expense') continue;
      const dt = parseTxDate(t.date);
      if (dt >= start && dt <= end) {
        totalSpent += t.amount;
        byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
      }
    }
    return { totalSpent: Math.round(totalSpent * 100) / 100, byCat };
  }, [state.transactions, state.budget.period, state.settings.activeBookId]);

  const expenseCategories = useMemo(
    () => state.categories.filter((c) => c.type === 'expense').sort((a, b) => a.order - b.order),
    [state.categories]
  );

  const openNewAcc = () => {
    setEditingAcc(null);
    setAccName('');
    setAccType('ewallet');
    setAccBalance('0');
    setAccCurrency(baseCode);
    setAccColor('#6366F1');
    setShowAccModal(true);
  };

  const openEditAcc = (acc: Account) => {
    setEditingAcc(acc);
    setAccName(acc.name);
    setAccType(acc.type);
    setAccBalance(String(acc.balance));
    setAccCurrency(acc.currency || baseCode);
    setAccColor(acc.color);
    setShowAccModal(true);
  };

  const handleSaveAccount = () => {
    if (!accName.trim()) {
      showToast('请输入账户名称', 'warning');
      return;
    }
    const bal = parseFloat(accBalance) || 0;
    const iconByType: Record<AccountType, string> = {
      ewallet: 'Wallet',
      bank: 'Landmark',
      cash: 'Banknote',
      credit: 'CreditCard',
      investment: 'TrendingUp',
    };
    if (editingAcc) {
      updateAccount({
        ...editingAcc,
        name: accName.trim(),
        type: accType,
        balance: bal,
        currency: accCurrency,
        color: accColor,
        icon: iconByType[accType],
      });
    } else {
      addAccount({
        name: accName.trim(),
        type: accType,
        balance: bal,
        currency: accCurrency,
        color: accColor,
        icon: iconByType[accType],
        includeInTotal: true,
      });
    }
    setShowAccModal(false);
  };

  const openCreateGoal = () => {
    setEditingGoal(null);
    setGoalName('');
    setGoalIcon('✈️');
    setGoalColor('#6366F1');
    setGoalTarget('');
    setGoalInit('');
    setGoalDeadline('');
    setGoalNote('');
    setGoalAccountId(effectiveDefaultAccountId);
    setShowGoalModal(true);
  };

  const openEditGoal = (g: SavingsGoal) => {
    setEditingGoal(g);
    setGoalName(g.name);
    setGoalIcon(g.icon || '🎯');
    setGoalColor(g.color || '#6366F1');
    setGoalTarget(String(g.targetAmount));
    setGoalInit(String(g.currentAmount));
    setGoalDeadline(g.deadline || '');
    setGoalNote(g.note || '');
    const resolvedAccId =
      (g.accountId && accMap.has(g.accountId) ? g.accountId : '') ||
      g.records.find((r) => r.accountId && accMap.has(r.accountId))?.accountId ||
      effectiveDefaultAccountId;
    setGoalAccountId(resolvedAccId);
    setShowGoalModal(true);
  };

  const openDepositGoal = (g: SavingsGoal) => {
    const resolvedAccId =
      (g.accountId && accMap.has(g.accountId) ? g.accountId : '') ||
      g.records.find((r) => r.accountId && accMap.has(r.accountId))?.accountId ||
      effectiveDefaultAccountId;
    setDepositGoal(g);
    setDepositMode('in');
    setDepositAmt('');
    setDepositNote('');
    setDepositAccountId(resolvedAccId);
  };

  const handleSaveGoal = () => {
    const target = Math.round((parseFloat(goalTarget) || 0) * 100) / 100;
    if (!goalName.trim() || !Number.isFinite(target) || target <= 0) {
      showToast('请填写心愿名称与有效目标金额', 'warning');
      return;
    }
    const nextCurrent = Math.max(0, Math.round((parseFloat(goalInit) || 0) * 100) / 100);
    const validGoalAccId = goalAccountId && accMap.has(goalAccountId) ? goalAccountId : undefined;

    if (editingGoal) {
      const diff = Math.round((nextCurrent - editingGoal.currentAmount) * 100) / 100;
      const nextRecords =
        diff !== 0
          ? [
              {
                id: `sr-${Date.now()}`,
                amount: diff,
                date: toLocalDateKey(new Date()),
                note: '编辑调整已存金额',
                accountId: validGoalAccId,
              },
              ...editingGoal.records,
            ]
          : editingGoal.records;
      updateSavingsGoal({
        ...editingGoal,
        name: goalName.trim(),
        icon: goalIcon.trim() || '🎯',
        color: goalColor,
        targetAmount: target,
        currentAmount: nextCurrent,
        deadline: goalDeadline || undefined,
        note: goalNote.trim() || undefined,
        accountId: validGoalAccId,
        records: nextRecords,
      });
    } else {
      addSavingsGoal({
        name: goalName.trim(),
        icon: goalIcon.trim() || '🎯',
        color: goalColor,
        targetAmount: target,
        currentAmount: nextCurrent,
        deadline: goalDeadline || undefined,
        note: goalNote.trim() || undefined,
        accountId: validGoalAccId,
      });
    }

    setShowGoalModal(false);
    setEditingGoal(null);
    setGoalName('');
    setGoalTarget('');
    setGoalInit('');
    setGoalDeadline('');
    setGoalNote('');
  };

  const handleDepositSubmit = () => {
    if (!depositGoal) return;
    const amt = parseFloat(depositAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('请输入有效金额', 'warning');
      return;
    }
    const validAccId = depositAccountId && accMap.has(depositAccountId) ? depositAccountId : undefined;
    depositSavingsGoal(
      depositGoal.id,
      depositMode === 'in' ? amt : -amt,
      depositNote.trim(),
      validAccId
    );
    setDepositGoal(null);
    setDepositAmt('');
    setDepositNote('');
  };

  const handleSaveRecurring = () => {
    const amt = parseFloat(recAmt);
    if (!recName.trim() || !Number.isFinite(amt) || amt <= 0) {
      showToast('请填写周期账单名称和金额', 'warning');
      return;
    }
    addRecurringRule({
      name: recName.trim(),
      type: recType,
      amount: amt,
      categoryId: recCatId,
      accountId: recAccId,
      cycle: recCycle,
      dayOfCycle: 1,
      nextRunDate: recDate,
      autoRecord: recAuto,
      enabled: true,
      note: recName.trim(),
    });
    setShowRecModal(false);
    setRecName('');
    setRecAmt('');
  };

  const subTabIdx = SUB_TABS.findIndex((t) => t.id === subTab);
  const subNavRef = React.useRef<HTMLDivElement>(null);
  const subScrubbingRef = React.useRef(false);

  const pickSubTabByX = (clientX: number) => {
    const el = subNavRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rel = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    const idx = Math.min(SUB_TABS.length - 1, Math.max(0, Math.floor((rel / rect.width) * SUB_TABS.length)));
    setSubTab(SUB_TABS[idx].id);
  };

  return (
    <div className="space-y-3.5 pb-28">
      <div>
        <h1 className="text-lg font-extrabold text-[var(--text-primary)]">资产与规划中心</h1>
        <p className="text-xs text-[var(--text-muted)]">账户余额 · 周期预算 · 攒钱心愿单 · 自动周期账单</p>
      </div>

      {/* Sub-navigation with Sliding Pill Indicator + Touch Scrub */}
      <div
        ref={subNavRef}
        data-no-tab-swipe="true"
        onTouchStart={(e) => {
          e.stopPropagation();
          subScrubbingRef.current = true;
        }}
        onTouchMove={(e) => {
          e.stopPropagation();
          if (subScrubbingRef.current && e.touches[0]) {
            pickSubTabByX(e.touches[0].clientX);
          }
        }}
        onTouchEnd={(e) => {
          e.stopPropagation();
          subScrubbingRef.current = false;
        }}
        className="glass-card p-1 rounded-2xl relative grid grid-cols-4 touch-pan-y select-none"
      >
        <div
          className="absolute top-1 bottom-1 left-1 rounded-xl accent-btn shadow-md transition-transform duration-[440ms] ease-[cubic-bezier(0.22,1.12,0.36,1)]"
          style={{
            width: 'calc((100% - 8px) / 4)',
            transform: `translate3d(${subTabIdx * 100}%, 0, 0)`,
          }}
        />
        {SUB_TABS.map(({ id, label, Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`relative z-10 py-1.5 px-1 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 transition-colors duration-300 ${
                active ? 'text-white' : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon size={13} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. ACCOUNTS */}
      {subTab === 'accounts' && (
        <div className="space-y-3 animate-tab-switch">
          <div className="glass-card-strong rounded-3xl p-4 relative overflow-hidden">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-[var(--text-secondary)]">
                {isNetWorthFiltered
                  ? `所选净资产总额（已选 ${validSelectedNetWorthIds.length} 个账户 · 折合 ${baseCode}）`
                  : `净资产总额（折合 ${baseCode}）`}
              </div>
              <span className="glass-pill px-2 py-0.5 rounded-full text-[11px] font-medium text-[var(--text-secondary)] shrink-0">
                {state.exchangeRates?.source === 'live' ? '🟢 实时汇率折算' : '基准汇率折算'}
              </span>
            </div>
            <div className="text-3xl font-extrabold tabular-nums mt-0.5 text-[var(--text-primary)]">
              {formatMoney(netWorth.net, currency, hide)}
            </div>
            <div className="flex items-center gap-4 mt-2.5 text-xs">
              <span className="text-[var(--text-secondary)]">
                总资产 <b className="tabular-nums text-emerald-500">{formatMoney(netWorth.assets, currency, hide)}</b>
              </span>
              <span className="text-[var(--text-secondary)]">
                总负债 <b className="tabular-nums text-rose-500">{formatMoney(netWorth.liabilities, currency, hide)}</b>
              </span>
            </div>
          </div>

          {/* Multi-Select Net Worth Account Filter Card */}
          <div className="glass-card rounded-3xl p-3 space-y-2.5" data-no-tab-swipe="true">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Wallet size={14} className="text-[var(--accent-primary)] shrink-0" />
                <span className="text-xs font-bold text-[var(--text-primary)] shrink-0">
                  按账户计算净资产
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold truncate ${
                    isNetWorthFiltered
                      ? 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                      : 'glass-pill text-[var(--text-muted)]'
                  }`}
                >
                  {isNetWorthFiltered ? `已选 ${validSelectedNetWorthIds.length} 个账户` : '全部账户'}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {canSaveAssetDefault && (
                  <button
                    type="button"
                    aria-label="保存净资产默认账户"
                    onClick={() => {
                      updateSettings({ assetsDefaultAccountIds: validSelectedNetWorthIds });
                      showToast(
                        validSelectedNetWorthIds.length > 0
                          ? `已将所选 ${validSelectedNetWorthIds.length} 个账户设为净资产默认 ⭐`
                          : '已将净资产默认恢复为全部账户',
                        'success'
                      );
                    }}
                    className="glass-pill px-2 py-0.5 rounded-full text-[11px] font-semibold text-amber-500 inline-flex items-center gap-1 spring-press"
                  >
                    <Star size={11} />
                    <span>设为默认</span>
                  </button>
                )}
                {isNetWorthFiltered && (
                  <button
                    type="button"
                    onClick={() => setSelectedNetWorthIds([])}
                    className="glass-pill px-2 py-0.5 rounded-full text-[11px] font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 spring-press"
                  >
                    <RotateCcw size={11} />
                    <span>重置全部</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              <button
                type="button"
                aria-label="净资产筛选 全部账户"
                aria-pressed={!isNetWorthFiltered}
                onClick={() => setSelectedNetWorthIds([])}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 spring-press ${
                  !isNetWorthFiltered ? 'accent-btn' : 'glass-pill text-[var(--text-secondary)]'
                }`}
              >
                全部账户
              </button>
              {state.accounts.map((acc) => {
                const selected = selectedNetWorthSet.has(acc.id);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    aria-label={`净资产筛选 ${acc.name}`}
                    aria-pressed={selected}
                    onClick={() => toggleNetWorthAccount(acc.id)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 spring-press ${
                      selected ? 'accent-btn' : 'glass-pill text-[var(--text-secondary)]'
                    }`}
                  >
                    {selected ? (
                      <Check size={12} className="shrink-0" />
                    ) : (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: acc.color }}
                      />
                    )}
                    <span>{acc.name}</span>
                  </button>
                );
              })}
            </div>

            {isNetWorthFiltered && selectedNetWorthAccounts.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[var(--glass-border-subtle)]">
                {selectedNetWorthAccounts.map(({ account, accCode, converted }) => (
                  <div
                    key={account.id}
                    className="glass-surface rounded-2xl px-2.5 py-1.5 flex items-center justify-between gap-1.5 text-xs"
                  >
                    <MarqueeText
                      text={account.name}
                      className="font-semibold text-[var(--text-primary)] flex-1 min-w-0"
                    />
                    <div className="text-right shrink-0">
                      <div
                        className="font-bold tabular-nums"
                        style={{
                          color: converted < 0 ? 'var(--expense-color)' : 'var(--text-primary)',
                        }}
                      >
                        {formatMoney(converted, currency, hide)}
                      </div>
                      {accCode !== baseCode && (
                        <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                          {formatCurrencyMoney(account.balance, accCode, hide)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Exchange Rate Lookup & Quick Converter */}
          <div className="glass-card rounded-3xl p-3.5 space-y-2.5" data-no-tab-swipe="true">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Globe size={14} className="text-[var(--accent-primary)] shrink-0" />
                <span className="text-xs font-bold text-[var(--text-primary)]">实时汇率查询</span>
                <span className="text-[11px] text-[var(--text-muted)] truncate">
                  {state.exchangeRates?.updatedAt
                    ? toLocalDateKey(new Date(state.exchangeRates.updatedAt))
                    : '本地参考汇率'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void refreshExchangeRates(false)}
                disabled={ratesLoading}
                className="glass-pill px-2.5 py-1 rounded-xl text-xs font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 shrink-0 spring-press"
              >
                <RefreshCw size={12} className={ratesLoading ? 'animate-spin' : ''} />
                <span>{ratesLoading ? '查询中' : '刷新汇率'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {(['USD', 'HKD', 'EUR', 'JPY'] as CurrencyCode[])
                .filter((c) => c !== baseCode)
                .slice(0, 4)
                .map((code) => {
                  const unit = code === 'JPY' || code === 'KRW' ? 100 : 1;
                  const val = getConversionRate(code, baseCode, ratesMap) * unit;
                  return (
                    <div
                      key={code}
                      className="glass-surface rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-1 tabular-nums"
                    >
                      <span className="font-medium text-[var(--text-secondary)]">
                        {unit} {code}
                      </span>
                      <span className="font-bold text-[var(--text-primary)]">
                        ≈ {val.toFixed(2)} {baseCode}
                      </span>
                    </div>
                  );
                })}
            </div>

            <div className="glass-surface rounded-2xl p-2 flex items-center gap-1.5 text-xs">
              <input
                type="number"
                aria-label="汇率换算金额"
                value={fxAmount}
                onChange={(e) => setFxAmount(e.target.value)}
                className="glass-input w-20 rounded-xl px-2 py-1 text-xs font-bold tabular-nums"
              />
              <select
                aria-label="源币种"
                value={fxFrom}
                onChange={(e) => setFxFrom(e.target.value as CurrencyCode)}
                className="glass-input rounded-xl px-1.5 py-1 text-xs font-semibold"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="交换币种"
                onClick={() => {
                  const prevFrom = fxFrom;
                  setFxFrom(fxTo);
                  setFxTo(prevFrom);
                }}
                className="glass-chip w-7 h-7 rounded-xl flex items-center justify-center text-[var(--accent-primary)] shrink-0 spring-press"
              >
                <ArrowLeftRight size={12} />
              </button>
              <select
                aria-label="目标币种"
                value={fxTo}
                onChange={(e) => setFxTo(e.target.value as CurrencyCode)}
                className="glass-input rounded-xl px-1.5 py-1 text-xs font-semibold"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
              <div className="flex-1 text-right font-extrabold tabular-nums text-[var(--accent-primary)] truncate">
                {getCurrencySymbol(fxTo)}
                {convertAmount(
                  Math.max(0, parseFloat(fxAmount) || 0),
                  fxFrom,
                  fxTo,
                  ratesMap
                ).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <span className="text-xs font-bold text-[var(--text-secondary)]">
                我的账户 ({state.accounts.length})
              </span>
              {state.accounts.length > 1 && (
                <span className="text-[11px] text-[var(--text-muted)] ml-2">
                  按住 ⋮⋮ 上下拖动排序
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={openNewAcc}
              className="accent-btn px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0 spring-press"
            >
              <Plus size={14} /> 新增账户
            </button>
          </div>

          <div ref={accDrag.listRef} className="space-y-2.5">
            {state.accounts.map((acc, idx) => {
              const accCode = acc.currency || baseCode;
              const isForeign = accCode !== baseCode;
              const isDefault = acc.id === effectiveDefaultAccountId;
              const converted = isForeign
                ? convertAmount(acc.balance, accCode, baseCode, ratesMap)
                : acc.balance;
              return (
                <div
                  key={acc.id}
                  data-drag-item="true"
                  style={accDrag.getItemStyle(idx)}
                  className="glass-card rounded-3xl p-3.5 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => openEditAcc(acc)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left spring-press"
                  >
                    <CategoryIcon icon={acc.icon} color={acc.color} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <MarqueeText
                          text={acc.name}
                          className="text-sm font-bold text-[var(--text-primary)]"
                        />
                        {isDefault && (
                          <span className="bg-amber-500/15 text-amber-500 px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0">
                            ★ 默认
                          </span>
                        )}
                        {isForeign && (
                          <span className="glass-pill px-1.5 py-0.5 rounded-md text-[10px] font-bold text-[var(--accent-primary)] shrink-0">
                            {accCode}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {ACCOUNT_TYPE_LABELS[acc.type]} · 点击编辑/设为默认
                      </div>
                      {(earmarkedByAccountId.get(acc.id) || 0) > 0 && (
                        <div className="text-[11px] text-pink-500 font-semibold mt-0.5 tabular-nums">
                          含心愿预留 {formatMoney(earmarkedByAccountId.get(acc.id) || 0, currency, hide)}
                        </div>
                      )}
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="text-right mr-0.5">
                      <div
                        className="text-base font-extrabold tabular-nums"
                        style={{ color: acc.balance < 0 ? 'var(--expense-color)' : 'var(--text-primary)' }}
                      >
                        {formatCurrencyMoney(acc.balance, accCode, hide)}
                      </div>
                      {isForeign && (
                        <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          ≈ {formatMoney(converted, currency, hide)}
                        </div>
                      )}
                    </div>
                    {state.accounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirm({
                            title: '确认删除账户？',
                            message: `将移除资产账户「${acc.name}」（关联历史账单不会删除）。`,
                            onConfirm: () => deleteAccount(acc.id),
                          })
                        }
                        aria-label={`删除账户 ${acc.name}`}
                        className="glass-pill p-1.5 rounded-xl text-rose-500 spring-press"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                    {state.accounts.length > 1 && (
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label={`拖动账户 ${acc.name}`}
                        {...accDrag.getHandleProps(idx)}
                        className="w-7 h-8 rounded-xl glass-pill flex items-center justify-center text-[var(--text-muted)] cursor-grab active:cursor-grabbing select-none"
                      >
                        <GripVertical size={15} />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. BUDGET */}
      {subTab === 'budget' && (
        <div className="space-y-3 animate-tab-switch">
          <div className="glass-card-strong rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[var(--text-primary)]">总预算周期设置</span>
              <div className="glass-pill p-0.5 rounded-xl flex gap-0.5 text-xs">
                {(['week', 'month', 'quarter', 'year'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => updateBudget({ ...state.budget, period: p })}
                    className={`px-2 py-1 rounded-lg font-medium transition-all duration-200 ${
                      state.budget.period === p ? 'accent-btn' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {p === 'week' ? '周' : p === 'month' ? '月' : p === 'quarter' ? '季' : '年'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="number"
                value={totalBudgetInput}
                onChange={(e) => setTotalBudgetInput(e.target.value)}
                className="glass-input flex-1 rounded-xl px-3 py-2 text-base font-bold tabular-nums"
                placeholder="设置周期总预算"
              />
              <button
                type="button"
                onClick={() =>
                  updateBudget({
                    ...state.budget,
                    totalAmount: Math.max(0, parseFloat(totalBudgetInput) || 0),
                  })
                }
                className="accent-btn px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1 spring-press"
              >
                <Check size={14} /> 保存
              </button>
            </div>

            {state.budget.totalAmount > 0 && (
              <div>
                <div className="flex justify-between text-xs text-[var(--text-secondary)] mb-1">
                  <span>已用 {formatMoney(budgetSpend.totalSpent, currency, hide)}</span>
                  <span>
                    剩余{' '}
                    {formatMoney(
                      Math.max(0, state.budget.totalAmount - budgetSpend.totalSpent),
                      currency,
                      hide
                    )}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-black/5 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-700 ease-out"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((budgetSpend.totalSpent / state.budget.totalAmount) * 100)
                      )}%`,
                      background:
                        budgetSpend.totalSpent > state.budget.totalAmount
                          ? 'linear-gradient(90deg, #FB7185, #E11D48)'
                          : 'var(--accent-gradient)',
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="glass-card rounded-3xl p-4 space-y-3">
            <div className="text-xs font-bold text-[var(--text-secondary)]">
              全部分类限额监控（支持自定义分类）
            </div>
            <div className="space-y-3">
              {expenseCategories.map((cat) => {
                const limit = state.budget.categoryLimits[cat.id] || 0;
                const used = Math.round((budgetSpend.byCat[cat.id] || 0) * 100) / 100;
                const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
                const over = limit > 0 && used > limit;
                return (
                  <div key={cat.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <CategoryIcon icon={cat.icon} gradient={cat.gradient} size="xs" />
                        <MarqueeText
                          text={cat.name}
                          className="font-semibold text-[var(--text-primary)] flex-1 min-w-0"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`text-xs tabular-nums ${over ? 'text-rose-500 font-bold' : 'text-[var(--text-secondary)]'}`}>
                          {formatMoney(used, currency, hide)}
                        </span>
                        <input
                          type="number"
                          value={limit || ''}
                          placeholder="不限"
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            const nextLimits = { ...state.budget.categoryLimits };
                            if (val <= 0) delete nextLimits[cat.id];
                            else nextLimits[cat.id] = val;
                            updateBudget({ ...state.budget, categoryLimits: nextLimits });
                          }}
                          className="glass-input w-20 rounded-lg px-2 py-1 text-right text-xs tabular-nums"
                        />
                        {limit > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              requestConfirm({
                                title: '确认清除预算限额？',
                                message: `将移除「${cat.name}」的分类预算上限设置。`,
                                onConfirm: () => clearCategoryBudget(cat.id),
                              })
                            }
                            aria-label={`清除 ${cat.name} 预算`}
                            className="glass-pill p-1 rounded-lg text-rose-500 spring-press"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                    {limit > 0 && (
                      <div className="h-1.5 rounded-full bg-black/5 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-700 ease-out"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: over ? '#F43F5E' : pct >= 80 ? '#F59E0B' : cat.color,
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3. SAVINGS WISHLIST */}
      {subTab === 'wishlist' && (
        <div className="space-y-3 animate-tab-switch">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <span className="text-xs font-bold text-[var(--text-secondary)]">
                心愿单 ({state.savingsGoals.length})
              </span>
              {state.savingsGoals.length > 1 && (
                <span className="text-[11px] text-[var(--text-muted)] ml-2">
                  按住 ⋮⋮ 上下拖动排序
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={openCreateGoal}
              className="accent-btn px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0 spring-press"
            >
              <Plus size={14} /> 新建心愿
            </button>
          </div>

          {state.savingsGoals.length === 0 ? (
            <div className="glass-card rounded-3xl py-10 px-4 text-center text-sm text-[var(--text-muted)]">
              还没有攒钱目标，创建一个旅游基金或换新设备心愿单吧！
            </div>
          ) : (
            <div ref={goalDrag.listRef} className="space-y-3">
              {state.savingsGoals.map((g, idx) => {
                const pct = Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100));
                const remaining = Math.max(0, g.targetAmount - g.currentAmount);
                let dailyNeedText = '';
                if (g.deadline && remaining > 0) {
                  const days = Math.max(
                    1,
                    Math.ceil((new Date(g.deadline).getTime() - Date.now()) / 86400000)
                  );
                  dailyNeedText = `距离目标日剩 ${days} 天 · 日均需存 ${formatMoney(
                    Math.round((remaining / days) * 100) / 100,
                    currency,
                    hide
                  )}`;
                }
                const circumference = 2 * Math.PI * 24;
                const strokeDashoffset = circumference - (pct / 100) * circumference;
                const allocations = goalAllocationsByGoalId.get(g.id) || [];
                const defaultGoalAcc = g.accountId ? accMap.get(g.accountId) : undefined;

                return (
                  <div
                    key={g.id}
                    data-drag-item="true"
                    style={goalDrag.getItemStyle(idx)}
                    className="glass-card-strong rounded-3xl p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openEditGoal(g)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left spring-press"
                      >
                        <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
                          <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
                            <circle cx="28" cy="28" r="24" fill="none" stroke="rgba(148,163,184,0.2)" strokeWidth="5" />
                            <circle
                              cx="28"
                              cy="28"
                              r="24"
                              fill="none"
                              stroke={g.color}
                              strokeWidth="5"
                              strokeLinecap="round"
                              strokeDasharray={circumference}
                              strokeDashoffset={strokeDashoffset}
                              className="transition-all duration-700 ease-out"
                            />
                          </svg>
                          <span className="absolute text-lg">{g.icon}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <MarqueeText
                            text={g.name}
                            className="text-sm font-bold text-[var(--text-primary)]"
                          />
                          <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
                            已攒 <b style={{ color: g.color }}>{formatMoney(g.currentAmount, currency, hide)}</b> /{' '}
                            {formatMoney(g.targetAmount, currency, hide)} ({pct}%)
                          </div>
                          {dailyNeedText && (
                            <MarqueeText
                              text={dailyNeedText}
                              className="text-xs text-[var(--text-muted)] mt-0.5"
                            />
                          )}
                          {g.note && (
                            <MarqueeText
                              text={g.note}
                              className="text-[11px] text-[var(--text-muted)] mt-0.5"
                            />
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="flex flex-col items-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDepositGoal(g)}
                            className="accent-btn px-3 py-1.5 rounded-xl text-xs font-semibold spring-press"
                          >
                            存入一笔
                          </button>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              aria-label={`编辑心愿 ${g.name}`}
                              onClick={() => openEditGoal(g)}
                              className="text-xs text-[var(--accent-primary)] font-medium flex items-center gap-0.5"
                            >
                              <Pencil size={11} /> 编辑
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                requestConfirm({
                                  title: '确认删除心愿单？',
                                  message: `将移除攒钱心愿单「${g.name}」及其存钱记录。`,
                                  onConfirm: () => deleteSavingsGoal(g.id),
                                })
                              }
                              className="text-xs text-rose-500 flex items-center gap-0.5"
                            >
                              <Trash2 size={12} /> 删除
                            </button>
                          </div>
                        </div>
                        {state.savingsGoals.length > 1 && (
                          <div
                            role="button"
                            tabIndex={0}
                            aria-label={`拖动心愿 ${g.name}`}
                            {...goalDrag.getHandleProps(idx)}
                            className="w-7 h-10 rounded-xl glass-pill flex items-center justify-center text-[var(--text-muted)] cursor-grab active:cursor-grabbing select-none"
                          >
                            <GripVertical size={15} />
                          </div>
                        )}
                      </div>
                    </div>

                    {(allocations.length > 0 || defaultGoalAcc) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--glass-border-subtle)] text-[11px]">
                        <span className="text-[var(--text-muted)] shrink-0">
                          {allocations.length > 0 ? '存放于（资金仍在账户内）：' : '默认存放账户：'}
                        </span>
                        {allocations.length > 0 ? (
                          allocations.map((alloc) => (
                            <span
                              key={alloc.account.id}
                              className="glass-pill px-2 py-0.5 rounded-full inline-flex items-center gap-1 text-[var(--text-primary)] font-medium"
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: alloc.account.color }}
                              />
                              <span>{alloc.account.name}</span>
                              <span className="tabular-nums font-semibold">
                                {formatMoney(alloc.amount, currency, hide)}
                              </span>
                            </span>
                          ))
                        ) : (
                          defaultGoalAcc && (
                            <span className="glass-pill px-2 py-0.5 rounded-full inline-flex items-center gap-1 text-[var(--text-primary)] font-medium">
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: defaultGoalAcc.color }}
                              />
                              <span>{defaultGoalAcc.name}</span>
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {g.records.length > 0 && (
                      <div className="pt-2 border-t border-[var(--glass-border-subtle)] space-y-1.5">
                        {g.records.slice(0, 4).map((r) => {
                          const recAcc = r.accountId ? accMap.get(r.accountId) : undefined;
                          return (
                            <div key={r.id} className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                              <MarqueeText
                                text={`${r.date.slice(0, 10)}${recAcc ? ` · ${recAcc.name}` : ''} · ${r.note}`}
                                className="flex-1 min-w-0"
                              />
                              <div className="flex items-center gap-2 shrink-0">
                                <span className={`font-semibold tabular-nums ${r.amount >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                  {r.amount >= 0 ? '+' : ''}{formatMoney(r.amount, currency, hide)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    requestConfirm({
                                      title: '确认删除存钱记录？',
                                      message: `将撤销「${g.name}」中的该笔记录（${r.date.slice(0, 10)}）。`,
                                      onConfirm: () => deleteSavingsRecord(g.id, r.id),
                                    })
                                  }
                                  aria-label="删除存钱记录"
                                  className="text-[var(--text-muted)] hover:text-rose-500"
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. RECURRING BILLS */}
      {subTab === 'recurring' && (
        <div className="space-y-3 animate-tab-switch">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-[var(--text-secondary)]">
              周期固定收支 ({state.recurringRules.length})
            </span>
            <button
              type="button"
              onClick={() => setShowRecModal(true)}
              className="accent-btn px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 spring-press"
            >
              <Plus size={14} /> 添加周期账单
            </button>
          </div>

          {state.recurringRules.length === 0 ? (
            <div className="glass-card rounded-3xl py-10 px-4 text-center text-sm text-[var(--text-muted)]">
              暂无周期账单，可添加房租、会员订阅或每月工资自动入账
            </div>
          ) : (
            <div ref={recDrag.listRef} className="space-y-2.5">
              {state.recurringRules.map((rule, idx) => {
                const cat = catMap.get(rule.categoryId);
                const acc = accMap.get(rule.accountId);
                return (
                  <div
                    key={rule.id}
                    data-drag-item="true"
                    style={recDrag.getItemStyle(idx)}
                    className="glass-card rounded-3xl p-3.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <CategoryIcon
                        icon={cat?.icon || 'CalendarClock'}
                        gradient={cat?.gradient}
                        color={cat?.color}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <MarqueeText
                          text={rule.name}
                          className="text-sm font-bold text-[var(--text-primary)]"
                        />
                        <MarqueeText
                          text={`${CYCLE_LABELS[rule.cycle]} · ${acc?.name || '账户'} · 下次 ${rule.nextRunDate}`}
                          className="text-xs text-[var(--text-secondary)]"
                        />
                        <button
                          type="button"
                          onClick={() => updateRecurringRule({ ...rule, autoRecord: !rule.autoRecord })}
                          className={`mt-1 text-[11px] px-2.5 py-0.5 rounded-full transition-colors ${
                            rule.autoRecord
                              ? 'bg-emerald-500/15 text-emerald-600 font-semibold'
                              : 'glass-pill text-[var(--text-muted)]'
                          }`}
                        >
                          {rule.autoRecord ? '✓ 到期自动入账' : '手动触发'}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="flex flex-col items-end gap-1.5">
                        <div
                          className="text-base font-extrabold tabular-nums"
                          style={{ color: rule.type === 'income' ? 'var(--income-color)' : 'var(--text-primary)' }}
                        >
                          {rule.type === 'income' ? '+' : '-'}{formatMoney(rule.amount, currency, hide)}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => executeRecurringRule(rule.id)}
                            className="glass-pill px-2.5 py-1 rounded-xl text-xs font-semibold text-[var(--accent-primary)] flex items-center gap-0.5 spring-press"
                          >
                            <Play size={11} /> 记一笔
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              requestConfirm({
                                title: '确认删除周期账单？',
                                message: `将停止并移除周期账单「${rule.name}」。`,
                                onConfirm: () => deleteRecurringRule(rule.id),
                              })
                            }
                            className="glass-pill p-1.5 rounded-xl text-rose-500 spring-press"
                            aria-label="删除"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      {state.recurringRules.length > 1 && (
                        <div
                          role="button"
                          tabIndex={0}
                          aria-label={`拖动周期 ${rule.name}`}
                          {...recDrag.getHandleProps(idx)}
                          className="w-7 h-10 rounded-xl glass-pill flex items-center justify-center text-[var(--text-muted)] cursor-grab active:cursor-grabbing select-none"
                        >
                          <GripVertical size={15} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Account Add/Edit Modal via Portal */}
      <ModalPortal open={showAccModal} onClose={() => setShowAccModal(false)}>
        <div className="w-full max-w-sm glass-sheet rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">{editingAcc ? '编辑/校准账户' : '新增资产账户'}</h3>
            <button type="button" onClick={() => setShowAccModal(false)}><X size={18} /></button>
          </div>
          <input
            type="text"
            value={accName}
            onChange={(e) => setAccName(e.target.value)}
            placeholder="账户名称（如：工商银行 / 支付宝）"
            className="glass-input w-full rounded-xl px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={accType}
              onChange={(e) => setAccType(e.target.value as AccountType)}
              className="glass-input rounded-xl px-2.5 py-2 text-sm"
            >
              {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((k) => (
                <option key={k} value={k}>{ACCOUNT_TYPE_LABELS[k]}</option>
              ))}
            </select>
            <input
              type="number"
              value={accBalance}
              onChange={(e) => setAccBalance(e.target.value)}
              placeholder="当前余额（负债填负数）"
              className="glass-input rounded-xl px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-secondary)] font-semibold shrink-0">账户币种</span>
            <select
              aria-label="账户币种"
              value={accCurrency}
              onChange={(e) => setAccCurrency(e.target.value as CurrencyCode)}
              className="glass-input flex-1 rounded-xl px-2.5 py-2 text-sm"
            >
              {CURRENCY_LIST.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name} ({c.code} · {c.symbol})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
            {COLOR_SWATCHES.slice(0, 8).map((sw) => (
              <button
                key={sw.color}
                type="button"
                onClick={() => setAccColor(sw.color)}
                className={`w-6 h-6 rounded-full shrink-0 transition-transform ${accColor === sw.color ? 'ring-2 ring-[var(--text-primary)] scale-110' : ''}`}
                style={{ background: sw.gradient }}
              />
            ))}
          </div>
          <div className="flex items-center gap-2 pt-1">
            {editingAcc && state.accounts.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  requestConfirm({
                    title: '确认删除账户？',
                    message: `将移除资产账户「${editingAcc.name}」（关联历史账单不会删除）。`,
                    onConfirm: () => {
                      deleteAccount(editingAcc.id);
                      setShowAccModal(false);
                    },
                  })
                }
                className="glass-chip px-3 py-2 rounded-xl text-sm font-semibold text-rose-500 spring-press"
              >
                删除
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveAccount}
              className="flex-1 accent-btn py-2.5 rounded-xl text-sm font-bold spring-press"
            >
              保存账户
            </button>
          </div>
          {editingAcc && (
            <button
              type="button"
              onClick={() => {
                updateSettings({ defaultAccountId: editingAcc.id });
                showToast(`已将「${editingAcc.name}」设为默认记账账户 ⭐`, 'success');
              }}
              className={`w-full py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 spring-press ${
                editingAcc.id === effectiveDefaultAccountId
                  ? 'bg-amber-500/15 text-amber-500'
                  : 'glass-pill text-[var(--accent-primary)]'
              }`}
            >
              <Star
                size={13}
                className={
                  editingAcc.id === effectiveDefaultAccountId
                    ? 'fill-amber-400 text-amber-400'
                    : ''
                }
              />
              <span>
                {editingAcc.id === effectiveDefaultAccountId
                  ? '当前为默认记账账户'
                  : '设为默认记账账户'}
              </span>
            </button>
          )}
        </div>
      </ModalPortal>

      {/* Savings Goal Add/Edit Modal via Portal */}
      <ModalPortal
        open={showGoalModal}
        onClose={() => {
          setShowGoalModal(false);
          setEditingGoal(null);
        }}
      >
        <div className="w-full max-w-sm glass-sheet rounded-3xl p-4 space-y-3 max-h-[85vh] overflow-y-auto">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">{editingGoal ? '编辑攒钱心愿单' : '新建攒钱心愿单'}</h3>
            <button
              type="button"
              onClick={() => {
                setShowGoalModal(false);
                setEditingGoal(null);
              }}
            >
              <X size={18} />
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={goalIcon}
              onChange={(e) => setGoalIcon(e.target.value)}
              className="glass-input w-12 text-center rounded-xl py-2 text-base"
            />
            <input
              type="text"
              value={goalName}
              onChange={(e) => setGoalName(e.target.value)}
              placeholder="心愿名称（如：北海道滑雪）"
              className="glass-input flex-1 rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[11px] text-[var(--text-muted)] mb-1">目标金额</div>
              <input
                type="number"
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                placeholder="目标金额"
                className="glass-input w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)] mb-1">
                {editingGoal ? '当前已存金额' : '已存金额（可选）'}
              </div>
              <input
                type="number"
                value={goalInit}
                onChange={(e) => setGoalInit(e.target.value)}
                placeholder="已存金额（可选）"
                className="glass-input w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--text-muted)] mb-1">目标主题色</div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
              {COLOR_SWATCHES.slice(0, 8).map((sw) => (
                <button
                  key={sw.color}
                  type="button"
                  onClick={() => setGoalColor(sw.color)}
                  className={`w-6 h-6 rounded-full shrink-0 transition-transform ${goalColor === sw.color ? 'ring-2 ring-[var(--text-primary)] scale-110' : ''}`}
                  style={{ background: sw.gradient }}
                />
              ))}
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] mb-1">
              <span>默认存放账户</span>
              <span>资金保留在账户内，不扣减余额</span>
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto py-0.5">
              {state.accounts.map((acc) => {
                const selected = goalAccountId === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setGoalAccountId(selected ? '' : acc.id)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 spring-press ${
                      selected ? 'accent-btn' : 'glass-surface text-[var(--text-secondary)]'
                    }`}
                  >
                    {selected ? (
                      <Check size={12} className="shrink-0" />
                    ) : (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: acc.color }}
                      />
                    )}
                    <span>{acc.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--text-muted)] mb-1">目标达成日期（可选）</div>
            <input
              type="date"
              value={goalDeadline}
              onChange={(e) => setGoalDeadline(e.target.value)}
              className="glass-input w-full rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <input
            type="text"
            value={goalNote}
            onChange={(e) => setGoalNote(e.target.value)}
            placeholder="鼓励自己的话（可选）"
            className="glass-input w-full rounded-xl px-3 py-2 text-sm"
          />
          <button type="button" onClick={handleSaveGoal} className="w-full accent-btn py-2.5 rounded-xl text-sm font-bold spring-press">
            {editingGoal ? '保存修改' : '创建心愿单'}
          </button>
        </div>
      </ModalPortal>

      {/* Deposit / Withdraw Modal via Portal */}
      <ModalPortal open={Boolean(depositGoal)} onClose={() => setDepositGoal(null)}>
        {depositGoal && (
          <div className="w-full max-w-sm glass-sheet rounded-3xl p-4 space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <MarqueeText
                text={`${depositGoal.icon} ${depositGoal.name}`}
                className="text-base font-bold flex-1 min-w-0"
              />
              <button type="button" onClick={() => setDepositGoal(null)} className="shrink-0"><X size={18} /></button>
            </div>
            <div className="glass-surface p-1 rounded-xl grid grid-cols-2 gap-1 text-sm">
              <button
                type="button"
                onClick={() => setDepositMode('in')}
                className={`py-1.5 rounded-lg font-semibold ${depositMode === 'in' ? 'accent-btn' : 'text-[var(--text-secondary)]'}`}
              >
                存入攒钱
              </button>
              <button
                type="button"
                onClick={() => setDepositMode('out')}
                className={`py-1.5 rounded-lg font-semibold ${depositMode === 'out' ? 'accent-btn' : 'text-[var(--text-secondary)]'}`}
              >
                取出资金
              </button>
            </div>
            <input
              type="number"
              value={depositAmt}
              onChange={(e) => setDepositAmt(e.target.value)}
              placeholder="输入金额"
              className="glass-input w-full rounded-xl px-3 py-2.5 text-base font-bold tabular-nums"
            />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {depositMode === 'in' ? '选择存放账户' : '选择原存放账户'}
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">资金仍保留在原账户内</span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto py-0.5">
                {state.accounts.map((acc) => {
                  const selected = depositAccountId === acc.id;
                  const accCode = acc.currency || baseCode;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setDepositAccountId(acc.id)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 spring-press ${
                        selected ? 'accent-btn' : 'glass-surface text-[var(--text-secondary)]'
                      }`}
                    >
                      {selected ? (
                        <Check size={12} className="shrink-0" />
                      ) : (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: acc.color }}
                        />
                      )}
                      <span>{acc.name}</span>
                      <span className={`text-[10px] tabular-nums ${selected ? 'opacity-90' : 'text-[var(--text-muted)]'}`}>
                        ({formatCurrencyMoney(acc.balance, accCode, hide)})
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] glass-surface rounded-xl px-2.5 py-1.5">
                {depositMode === 'in'
                  ? `💡 确认后仅记入心愿单「已攒」进度，资金仍保留在「${accMap.get(depositAccountId)?.name || '所选账户'}」中，不会扣减账户实际余额。`
                  : `💡 确认后仅扣减心愿单「已攒」进度标记，不会变动「${accMap.get(depositAccountId)?.name || '所选账户'}」的实际余额。`}
              </div>
            </div>
            <input
              type="text"
              value={depositNote}
              onChange={(e) => setDepositNote(e.target.value)}
              placeholder="记录心情备注（如：少喝两杯奶茶）"
              className="glass-input w-full rounded-xl px-3 py-2 text-sm"
            />
            <button type="button" onClick={handleDepositSubmit} className="w-full accent-btn py-2.5 rounded-xl text-sm font-bold spring-press">
              确认{depositMode === 'in' ? '存入' : '取出'}
            </button>
          </div>
        )}
      </ModalPortal>

      {/* Recurring Rule Modal via Portal */}
      <ModalPortal open={showRecModal} onClose={() => setShowRecModal(false)}>
        <div className="w-full max-w-sm glass-sheet rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">新建周期账单</h3>
            <button type="button" onClick={() => setShowRecModal(false)}><X size={18} /></button>
          </div>
          <div className="glass-surface p-1 rounded-xl grid grid-cols-2 gap-1 text-sm">
            <button
              type="button"
              onClick={() => {
                setRecType('expense');
                setRecCatId('cat-housing');
              }}
              className={`py-1 rounded-lg font-semibold ${recType === 'expense' ? 'accent-btn' : 'text-[var(--text-secondary)]'}`}
            >
              周期支出
            </button>
            <button
              type="button"
              onClick={() => {
                setRecType('income');
                setRecCatId('inc-salary');
              }}
              className={`py-1 rounded-lg font-semibold ${recType === 'income' ? 'accent-btn' : 'text-[var(--text-secondary)]'}`}
            >
              周期收入
            </button>
          </div>
          <input
            type="text"
            value={recName}
            onChange={(e) => setRecName(e.target.value)}
            placeholder="名称（如：房租 / 视频会员 / 工资）"
            className="glass-input w-full rounded-xl px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              value={recAmt}
              onChange={(e) => setRecAmt(e.target.value)}
              placeholder="金额"
              className="glass-input rounded-xl px-3 py-2 text-sm"
            />
            <select
              value={recCycle}
              onChange={(e) => setRecCycle(e.target.value as PeriodType)}
              className="glass-input rounded-xl px-2.5 py-2 text-sm"
            >
              {(Object.keys(CYCLE_LABELS) as PeriodType[]).map((c) => (
                <option key={c} value={c}>{CYCLE_LABELS[c]}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={recCatId}
              onChange={(e) => setRecCatId(e.target.value)}
              className="glass-input rounded-xl px-2.5 py-2 text-sm"
            >
              {state.categories
                .filter((c) => c.type === recType)
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
            <select
              value={recAccId}
              onChange={(e) => setRecAccId(e.target.value)}
              className="glass-input rounded-xl px-2.5 py-2 text-sm"
            >
              {state.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-[var(--text-secondary)]">下次执行日</span>
            <input
              type="date"
              value={recDate}
              onChange={(e) => setRecDate(e.target.value)}
              className="glass-input rounded-xl px-2.5 py-1.5 text-sm"
            />
          </div>
          <label className="flex items-center justify-between text-sm text-[var(--text-secondary)]">
            <span>到期自动记入账单</span>
            <input type="checkbox" checked={recAuto} onChange={(e) => setRecAuto(e.target.checked)} />
          </label>
          <button type="button" onClick={handleSaveRecurring} className="w-full accent-btn py-2.5 rounded-xl text-sm font-bold spring-press">
            保存周期规则
          </button>
        </div>
      </ModalPortal>
    </div>
  );
};
