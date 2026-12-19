import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Filter,
  GripVertical,
  PieChart as PieChartIcon,
  Search,
  Sparkles,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import { CategoryIcon } from '../components/CategoryIcon';
import { ExportBillModal } from '../components/ExportBillModal';
import { MarqueeText } from '../components/MarqueeText';
import { PERIODS, PeriodBar } from '../components/PeriodBar';
import { SmoothCollapse } from '../components/SmoothCollapse';
import { useStore } from '../context/StoreContext';
import { SATISFACTION_META } from '../data/defaults';
import type { PeriodType, QuickTemplate, Transaction } from '../types';
import { buildMonthlyDailyTotals } from '../utils/analytics';
import { useBackHandler } from '../utils/backStack';
import { formatMoney } from '../utils/calculator';
import { getBaseCurrencyCode, getCurrencySymbol } from '../utils/currency';
import {
  formatDayGroupHeader,
  getCalendarDaysGrid,
  getPeriodRange,
  parseTxDate,
  toLocalDateKey,
} from '../utils/date';
import { triggerHaptic } from '../utils/nativeFile';
import { useDragReorder } from '../utils/useDragReorder';
import { useSwipeSwitch } from '../utils/useSwipeSwitch';

interface LedgerPageProps {
  isActive?: boolean;
  onActiveDateChange?: (dateYmd: string) => void;
  onEditTx: (tx: Transaction) => void;
  onOpenAdd: () => void;
}

const DraggableDayList: React.FC<{
  items: Transaction[];
  reorderMode: boolean;
  onReorderById: (fromId: string, toId: string) => void;
  renderRow: (
    tx: Transaction,
    dragHandleProps?: ReturnType<ReturnType<typeof useDragReorder>['getHandleProps']>
  ) => React.ReactNode;
}> = ({ items, reorderMode, onReorderById, renderRow }) => {
  const drag = useDragReorder(items.length, (from, to) => {
    const a = items[from];
    const b = items[to];
    if (a && b) onReorderById(a.id, b.id);
  });

  return (
    <div ref={drag.listRef} className="space-y-2.5">
      {items.map((tx, idx) => (
        <div
          key={tx.id}
          data-drag-item="true"
          style={drag.getItemStyle(idx)}
          className="rounded-2xl"
        >
          {renderRow(
            tx,
            reorderMode && items.length > 1 ? drag.getHandleProps(idx) : undefined
          )}
        </div>
      ))}
    </div>
  );
};

export const LedgerPage: React.FC<LedgerPageProps> = ({
  isActive = true,
  onActiveDateChange,
  onEditTx,
  onOpenAdd,
}) => {
  const {
    state,
    addTransaction,
    reorderTransactionById,
    updateSettings,
    loadDemoDataset,
    showToast,
    canUndo,
    lastUndoLabel,
    undoLastAction,
  } = useStore();

  const [period, setPeriod] = useState<PeriodType>('month');
  const [periodDir, setPeriodDir] = useState<'left' | 'right'>('right');
  const [anchor, setAnchor] = useState<Date>(() => new Date());
  const [showCalendar, setShowCalendar] = useState(false);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'expense' | 'income' | 'transfer'>('all');
  const [filterCategoryId, setFilterCategoryId] = useState<string>('all');
  const [filterTagId, setFilterTagId] = useState<string>('all');
  const [reorderMode, setReorderMode] = useState(false);
  const [catSummaryExpanded, setCatSummaryExpanded] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  useBackHandler(isActive && showSearch, () => setShowSearch(false));
  useBackHandler(isActive && showCalendar, () => {
    setShowCalendar(false);
    setSelectedDateKey(null);
  });

  const effectiveAddDate = useMemo(() => {
    if (selectedDateKey) return selectedDateKey;
    if (period === 'day') return toLocalDateKey(anchor);
    return toLocalDateKey(new Date());
  }, [selectedDateKey, period, anchor]);

  useEffect(() => {
    if (isActive && onActiveDateChange) {
      onActiveDateChange(effectiveAddDate);
    }
  }, [isActive, effectiveAddDate, onActiveDateChange]);

  const changePeriod = (nextPeriod: PeriodType) => {
    if (nextPeriod === period) return;
    const curIdx = PERIODS.findIndex((p) => p.id === period);
    const nextIdx = PERIODS.findIndex((p) => p.id === nextPeriod);
    setPeriodDir(nextIdx >= curIdx ? 'right' : 'left');
    setPeriod(nextPeriod);
    setSelectedDateKey(null);
  };

  const stepPeriod = (delta: -1 | 1) => {
    const curIdx = PERIODS.findIndex((p) => p.id === period);
    const nextIdx = curIdx + delta;
    if (nextIdx >= 0 && nextIdx < PERIODS.length) {
      triggerHaptic('light');
      changePeriod(PERIODS[nextIdx].id);
    }
  };

  const { dragPreviewPx, handlers: summarySwipeHandlers } = useSwipeSwitch({
    onPrev: () => stepPeriod(-1),
    onNext: () => stepPeriod(1),
  });

  const currency = state.settings.currency;
  const baseCode = getBaseCurrencyCode(state.settings);
  const hide = state.settings.hideAmounts;

  const catMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);
  const accMap = useMemo(() => new Map(state.accounts.map((a) => [a.id, a])), [state.accounts]);
  const tagMap = useMemo(() => new Map(state.tags.map((t) => [t.id, t])), [state.tags]);

  const bookTx = useMemo(
    () => state.transactions.filter((t) => t.bookId === state.settings.activeBookId),
    [state.transactions, state.settings.activeBookId]
  );

  // Transactions inside the selected period
  const periodTx = useMemo(() => {
    const { start, end } = getPeriodRange(period, anchor);
    return bookTx.filter((t) => {
      const dt = parseTxDate(t.date);
      return dt >= start && dt <= end;
    });
  }, [bookTx, period, anchor]);

  // Period summary totals
  const summary = useMemo(() => {
    let expense = 0;
    let income = 0;
    for (const t of periodTx) {
      if (t.type === 'expense') expense += t.amount;
      else if (t.type === 'income') income += t.amount;
    }
    return {
      expense: Math.round(expense * 100) / 100,
      income: Math.round(income * 100) / 100,
      balance: Math.round((income - expense) * 100) / 100,
    };
  }, [periodTx]);

  // Per-category total expense breakdown for the active period (日/周/月/季/年) or selected date
  const categoryExpenseSummary = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    let total = 0;
    for (const t of periodTx) {
      if (t.type !== 'expense') continue;
      if (selectedDateKey && !t.date.startsWith(selectedDateKey)) continue;
      total += t.amount;
      const cur = map.get(t.categoryId) || { amount: 0, count: 0 };
      cur.amount += t.amount;
      cur.count += 1;
      map.set(t.categoryId, cur);
    }
    const items = Array.from(map.entries()).map(([categoryId, data]) => {
      const cat = catMap.get(categoryId);
      const rounded = Math.round(data.amount * 100) / 100;
      const percentage = total > 0 ? Math.round((rounded / total) * 1000) / 10 : 0;
      return {
        categoryId,
        name: cat?.name || '未分类',
        icon: cat?.icon || 'MoreHorizontal',
        color: cat?.color || '#64748B',
        gradient: cat?.gradient,
        amount: rounded,
        count: data.count,
        percentage,
      };
    });
    items.sort((a, b) => b.amount - a.amount);
    return items;
  }, [periodTx, selectedDateKey, catMap]);

  // Budget status
  const budgetStatus = useMemo(() => {
    const now = new Date();
    const { start, end } = getPeriodRange(state.budget.period, now);
    const spent = bookTx
      .filter((t) => {
        if (t.type !== 'expense') return false;
        const dt = parseTxDate(t.date);
        return dt >= start && dt <= end;
      })
      .reduce((s, x) => s + x.amount, 0);
    const total = state.budget.totalAmount;
    const pct = total > 0 ? Math.min(100, Math.round((spent / total) * 100)) : 0;
    const remaining = Math.max(0, total - spent);
    const daysLeft = Math.max(1, Math.ceil((end.getTime() - now.getTime()) / 86400000));
    const dailyAllowance = Math.round((remaining / daysLeft) * 100) / 100;
    return { total, spent, pct, remaining, over: spent > total && total > 0, dailyAllowance };
  }, [bookTx, state.budget]);

  // Calendar grid for anchor month
  const calYear = anchor.getFullYear();
  const calMonth = anchor.getMonth();
  const calDays = useMemo(() => getCalendarDaysGrid(calYear, calMonth), [calYear, calMonth]);
  const calDailyTotals = useMemo(
    () => buildMonthlyDailyTotals(state.transactions, calYear, calMonth, state.settings.activeBookId),
    [state.transactions, calYear, calMonth, state.settings.activeBookId]
  );

  // Filtered transaction list (preserves custom same-day order set by drag-reordering)
  const visibleTx = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return periodTx
      .filter((t) => {
        if (selectedDateKey && !t.date.startsWith(selectedDateKey)) return false;
        if (filterType !== 'all' && t.type !== filterType) return false;
        if (filterCategoryId !== 'all' && t.categoryId !== filterCategoryId) return false;
        if (filterTagId !== 'all' && !t.tagIds.includes(filterTagId)) return false;
        if (kw) {
          const catName = catMap.get(t.categoryId)?.name.toLowerCase() || '';
          const accName = accMap.get(t.accountId)?.name.toLowerCase() || '';
          const noteMatch = t.note.toLowerCase().includes(kw);
          const tagMatch = t.tagIds.some((tid) => (tagMap.get(tid)?.name || '').toLowerCase().includes(kw));
          if (!catName.includes(kw) && !accName.includes(kw) && !noteMatch && !tagMatch) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.slice(0, 10).localeCompare(a.date.slice(0, 10)));
  }, [periodTx, selectedDateKey, filterType, filterCategoryId, filterTagId, keyword, catMap, accMap, tagMap]);

  // Group by date YYYY-MM-DD
  const groupedDays = useMemo(() => {
    const map = new Map<string, { items: Transaction[]; dayExp: number; dayInc: number }>();
    for (const tx of visibleTx) {
      const dk = tx.date.slice(0, 10);
      const entry = map.get(dk) || { items: [], dayExp: 0, dayInc: 0 };
      entry.items.push(tx);
      if (tx.type === 'expense') entry.dayExp += tx.amount;
      else if (tx.type === 'income') entry.dayInc += tx.amount;
      map.set(dk, entry);
    }
    return Array.from(map.entries());
  }, [visibleTx]);

  const handleQuickTemplate = (tpl: QuickTemplate) => {
    addTransaction({
      bookId: state.settings.activeBookId,
      type: tpl.type,
      amount: tpl.amount,
      categoryId: tpl.categoryId,
      accountId: tpl.accountId,
      tagIds: tpl.tagIds,
      date: effectiveAddDate,
      note: tpl.note || tpl.name,
      satisfaction: tpl.type === 'expense' ? 'good' : undefined,
    });
    showToast(`⚡ 已闪记「${tpl.name}」${formatMoney(tpl.amount, currency)} (${effectiveAddDate})`, 'success');
  };

  const renderTxRow = (
    tx: Transaction,
    dragHandleProps?: ReturnType<ReturnType<typeof useDragReorder>['getHandleProps']>
  ) => {
    const cat = catMap.get(tx.categoryId);
    const acc = accMap.get(tx.accountId);
    const toAcc = tx.toAccountId ? accMap.get(tx.toAccountId) : null;
    const satMeta = tx.satisfaction ? SATISFACTION_META[tx.satisfaction] : null;
    const dateYmd = tx.date.slice(0, 10);
    const titleText =
      tx.type === 'transfer'
        ? `${acc?.name || '账户'} → ${toAcc?.name || '账户'}`
        : cat?.name || '未分类';
    const hasNoteOrTags = Boolean(tx.note || tx.tagIds.length > 0);
    const accDateText = `${acc?.name || ''}${acc?.name ? ' · ' : ''}${dateYmd}`;
    const hasForeignCurrency =
      Boolean(tx.currency && tx.currency !== baseCode && tx.originalAmount != null);
    const foreignText = hasForeignCurrency
      ? `原币 ${getCurrencySymbol(tx.currency)}${tx.originalAmount} ${tx.currency}`
      : '';

    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onEditTx(tx)}
          className="flex-1 min-w-0 flex items-center gap-2.5 py-1 text-left rounded-2xl spring-press"
        >
          <div className="shrink-0">
            {tx.type === 'transfer' ? (
              <CategoryIcon icon="ArrowLeftRight" color="#6366F1" size="sm" />
            ) : (
              <CategoryIcon
                icon={cat?.icon || 'MoreHorizontal'}
                gradient={cat?.gradient}
                color={cat?.color}
                size="sm"
              />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <MarqueeText
                  text={titleText}
                  className="text-sm font-semibold text-[var(--text-primary)]"
                />
                {satMeta && (
                  <span title={satMeta.label} className="text-sm leading-none shrink-0">
                    {satMeta.emoji}
                  </span>
                )}
                {hasForeignCurrency && (
                  <span className="glass-pill px-1.5 py-0.5 rounded-md text-[11px] font-medium text-[var(--accent-primary)] tabular-nums shrink-0 leading-none">
                    {foreignText}
                  </span>
                )}
              </div>
              <div
                className="text-base font-bold tabular-nums shrink-0"
                style={{
                  color:
                    tx.type === 'income'
                      ? 'var(--income-color)'
                      : tx.type === 'transfer'
                        ? 'var(--accent-primary)'
                        : 'var(--text-primary)',
                }}
              >
                {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                {formatMoney(tx.amount, currency, hide)}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 mt-0.5 min-w-0">
              {hasNoteOrTags ? (
                <>
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {tx.note && (
                      <MarqueeText
                        text={tx.note}
                        className="text-xs text-[var(--text-secondary)] flex-1 min-w-0"
                      />
                    )}
                    {tx.tagIds.length > 0 && (
                      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0 max-w-[120px]">
                        {tx.tagIds.map((tid) => {
                          const tg = tagMap.get(tid);
                          if (!tg) return null;
                          return (
                            <span
                              key={tid}
                              className="px-1.5 py-0.5 rounded-full text-[11px] font-medium text-white shrink-0 leading-none"
                              style={{ backgroundColor: tg.color }}
                            >
                              #{tg.name}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 max-w-[48%] text-right shrink-0">
                    <MarqueeText
                      text={accDateText}
                      className="text-xs text-[var(--text-muted)] tabular-nums"
                    />
                  </div>
                </>
              ) : (
                <MarqueeText
                  text={accDateText}
                  className="text-xs text-[var(--text-muted)] tabular-nums w-full"
                />
              )}
            </div>
          </div>
        </button>
        {dragHandleProps && (
          <div
            role="button"
            tabIndex={0}
            aria-label={`拖动排序 ${titleText}`}
            {...dragHandleProps}
            className="w-7 h-9 rounded-xl glass-pill flex items-center justify-center text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0 select-none"
          >
            <GripVertical size={15} />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3.5 pb-28">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl accent-btn flex items-center justify-center text-base font-bold shadow-sm shrink-0">
            流
          </div>
          <div className="min-w-0">
            <select
              value={state.settings.activeBookId}
              onChange={(e) => updateSettings({ activeBookId: e.target.value })}
              className="bg-transparent text-base font-bold text-[var(--text-primary)] outline-none cursor-pointer max-w-[160px]"
            >
              {state.books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <div className="text-xs text-[var(--text-muted)] leading-none">
              流光记账 · LumiLedger
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canUndo && (
            <button
              type="button"
              onClick={() => undoLastAction()}
              title={lastUndoLabel ? `撤回：${lastUndoLabel}` : '撤回上次删除'}
              aria-label="撤回上次删除"
              className="glass-pill px-2.5 h-9 rounded-full flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] spring-press"
            >
              <Undo2 size={15} />
              <span>撤回</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSearch((v) => !v)}
            className={`glass-pill w-9 h-9 rounded-full flex items-center justify-center spring-press ${
              showSearch ? 'ring-2 ring-[var(--accent-primary)] text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
            }`}
            aria-label="搜索筛选"
          >
            <Search size={17} />
          </button>
          <button
            type="button"
            onClick={() => {
              setShowCalendar((v) => !v);
              setSelectedDateKey(null);
            }}
            className={`glass-pill w-9 h-9 rounded-full flex items-center justify-center spring-press ${
              showCalendar ? 'ring-2 ring-[var(--accent-primary)] text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
            }`}
            aria-label="日历视图"
          >
            <Calendar size={17} />
          </button>
          <button
            type="button"
            onClick={() => updateSettings({ hideAmounts: !hide })}
            className="glass-pill w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] spring-press"
            aria-label="隐藏金额"
          >
            {hide ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
      </div>

      {/* Period Bar (日 / 周 / 月 / 季 / 年) */}
      <PeriodBar
        period={period}
        anchor={anchor}
        onPeriodChange={changePeriod}
        onAnchorChange={(d) => {
          setAnchor(d);
          setSelectedDateKey(null);
        }}
      />

      {/* Hero Glass Summary Card (swipe horizontally to switch 日/周/月/季/年) */}
      <div
        data-no-tab-swipe="true"
        {...summarySwipeHandlers}
        className="touch-pan-y transition-transform duration-200 ease-out"
        style={
          dragPreviewPx !== 0
            ? { transform: `translate3d(${dragPreviewPx}px, 0, 0)` }
            : undefined
        }
      >
        <div
          key={period}
          className={`glass-card-strong rounded-3xl p-4 relative overflow-hidden ${
            periodDir === 'right' ? 'animate-slide-from-right' : 'animate-slide-from-left'
          }`}
        >
        <div
          className="absolute -right-10 -top-10 w-36 h-36 rounded-full opacity-25 pointer-events-none"
          style={{ background: 'var(--accent-gradient)' }}
        />
        <div className="flex items-start justify-between relative z-10 gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[var(--text-secondary)]">本期总支出</div>
            <div className="text-3xl font-extrabold tabular-nums tracking-tight mt-0.5 text-[var(--text-primary)]">
              {formatMoney(summary.expense, currency, hide)}
            </div>
          </div>
          <div className="text-right space-y-1 shrink-0">
            <div className="text-xs text-[var(--text-secondary)]">
              收入{' '}
              <span className="font-semibold tabular-nums" style={{ color: 'var(--income-color)' }}>
                {formatMoney(summary.income, currency, hide)}
              </span>
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              结余{' '}
              <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                {formatMoney(summary.balance, currency, hide)}
              </span>
            </div>
          </div>
        </div>

        {/* Mini Budget Progress */}
        {budgetStatus.total > 0 && (
          <div className="mt-3.5 pt-3 border-t border-[var(--glass-border-subtle)] relative z-10">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[var(--text-secondary)]">
                {state.budget.period === 'week'
                  ? '本周'
                  : state.budget.period === 'month'
                    ? '本月'
                    : state.budget.period === 'quarter'
                      ? '本季'
                      : '本年'}
                预算 ({budgetStatus.pct}%)
              </span>
              <span className={budgetStatus.over ? 'text-rose-500 font-semibold' : 'text-[var(--text-secondary)]'}>
                {budgetStatus.over
                  ? `已超支 ${formatMoney(budgetStatus.spent - budgetStatus.total, currency, hide)}`
                  : `日均可用 ${formatMoney(budgetStatus.dailyAllowance, currency, hide)}`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-black/5 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-700 ease-out"
                style={{
                  width: `${budgetStatus.pct}%`,
                  background: budgetStatus.over
                    ? 'linear-gradient(90deg, #FB7185, #E11D48)'
                    : budgetStatus.pct >= 80
                      ? 'linear-gradient(90deg, #FBBF24, #F97316)'
                      : 'var(--accent-gradient)',
                }}
              />
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Per-Category Total Spend for Day/Week/Month/Quarter/Year */}
      {categoryExpenseSummary.length > 0 && (
        <div className="glass-card rounded-3xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5 min-w-0">
              <PieChartIcon size={14} className="text-[var(--accent-primary)] shrink-0" />
              <span className="truncate">
                {selectedDateKey
                  ? `${selectedDateKey} 各分类支出`
                  : period === 'day'
                    ? '本日各分类支出'
                    : period === 'week'
                      ? '本周各分类支出'
                      : period === 'month'
                        ? '本月各分类支出'
                        : period === 'quarter'
                          ? '本季各分类支出'
                          : '本年各分类支出'}
                {' '}({categoryExpenseSummary.length}类)
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {filterCategoryId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilterCategoryId('all')}
                  className="glass-pill px-2 py-0.5 rounded-full text-[11px] font-semibold text-[var(--accent-primary)] spring-press"
                >
                  全部
                </button>
              )}
              {categoryExpenseSummary.length > 4 && (
                <button
                  type="button"
                  onClick={() => setCatSummaryExpanded((v) => !v)}
                  className="glass-pill px-2 py-0.5 rounded-full text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-0.5 spring-press"
                >
                  <span>{catSummaryExpanded ? '收起' : `展开(${categoryExpenseSummary.length})`}</span>
                  {catSummaryExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {categoryExpenseSummary.slice(0, 4).map((item) => {
              const activeFilter = filterCategoryId === item.categoryId;
              return (
                <button
                  key={item.categoryId}
                  type="button"
                  onClick={() =>
                    setFilterCategoryId(activeFilter ? 'all' : item.categoryId)
                  }
                  className={`glass-surface rounded-2xl p-2.5 text-left space-y-1.5 spring-press ${
                    activeFilter ? 'ring-2 ring-[var(--accent-primary)]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <CategoryIcon
                        icon={item.icon}
                        gradient={item.gradient}
                        color={item.color}
                        size="xs"
                      />
                      <MarqueeText
                        text={item.name}
                        className="text-xs font-semibold text-[var(--text-primary)]"
                      />
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                      {item.percentage}%
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="text-sm font-extrabold tabular-nums text-[var(--text-primary)]">
                      {formatMoney(item.amount, currency, hide)}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                      {item.count}笔
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-black/5 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500 ease-out"
                      style={{
                        width: `${Math.min(100, Math.max(4, item.percentage))}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {categoryExpenseSummary.length > 4 && (
            <SmoothCollapse open={catSummaryExpanded}>
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                {categoryExpenseSummary.slice(4).map((item) => {
                  const activeFilter = filterCategoryId === item.categoryId;
                  return (
                    <button
                      key={item.categoryId}
                      type="button"
                      onClick={() =>
                        setFilterCategoryId(activeFilter ? 'all' : item.categoryId)
                      }
                      className={`glass-surface rounded-2xl p-2.5 text-left space-y-1.5 spring-press ${
                        activeFilter ? 'ring-2 ring-[var(--accent-primary)]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <CategoryIcon
                            icon={item.icon}
                            gradient={item.gradient}
                            color={item.color}
                            size="xs"
                          />
                          <MarqueeText
                            text={item.name}
                            className="text-xs font-semibold text-[var(--text-primary)]"
                          />
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                          {item.percentage}%
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="text-sm font-extrabold tabular-nums text-[var(--text-primary)]">
                          {formatMoney(item.amount, currency, hide)}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                          {item.count}笔
                        </span>
                      </div>
                      <div className="h-1 rounded-full bg-black/5 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500 ease-out"
                          style={{
                            width: `${Math.min(100, Math.max(4, item.percentage))}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </SmoothCollapse>
          )}
        </div>
      )}

      {/* First-Launch Welcome Demo Banner */}
      {state.transactions.length === 0 && (
        <div className="glass-card-strong rounded-3xl p-4 flex items-center justify-between gap-3 animate-panel-reveal">
          <div className="space-y-1.5">
            <div className="text-base font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Sparkles size={17} className="text-[var(--accent-primary)]" />
              欢迎来到流光记账
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              还没有账单哦，点下方 <b>+</b> 立即记账，或一键加载示例数据体验全部统计图表与心愿单！
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={loadDemoDataset}
                className="accent-btn px-3.5 py-2 rounded-xl text-xs font-semibold spring-press"
              >
                ✨ 加载示例数据
              </button>
              <button
                type="button"
                onClick={onOpenAdd}
                className="glass-pill px-3.5 py-2 rounded-xl text-xs font-medium text-[var(--text-primary)] spring-press"
              >
                自己记一笔
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Templates Strip */}
      {state.templates.length > 0 && (
        <div
          data-no-tab-swipe="true"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
        >
          <div className="glass-pill px-3 py-1.5 rounded-2xl text-xs font-semibold text-[var(--accent-primary)] flex items-center gap-1 shrink-0">
            <Zap size={13} /> 闪记
          </div>
          {state.templates.map((tpl) => {
            const cat = catMap.get(tpl.categoryId);
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleQuickTemplate(tpl)}
                className="glass-card px-3 py-1.5 rounded-2xl flex items-center gap-1.5 shrink-0 max-w-[170px] spring-press"
              >
                <MarqueeText text={tpl.name} className="text-xs font-medium text-[var(--text-primary)]" />
                <span className="text-xs font-bold tabular-nums shrink-0" style={{ color: cat?.color || 'var(--accent-primary)' }}>
                  {formatMoney(tpl.amount, currency, hide)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Search & Multi-Filter Bar with SmoothCollapse */}
      <SmoothCollapse open={showSearch}>
        <div className="glass-card rounded-2xl p-3 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜备注、分类、账户、标签..."
                className="glass-input w-full rounded-xl pl-8 pr-3 py-2 text-sm"
              />
            </div>
            {(keyword || filterType !== 'all' || filterCategoryId !== 'all' || filterTagId !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setKeyword('');
                  setFilterType('all');
                  setFilterCategoryId('all');
                  setFilterTagId('all');
                }}
                className="glass-pill px-2.5 py-2 rounded-xl text-xs text-[var(--accent-primary)]"
              >
                重置
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as typeof filterType)}
              className="glass-input rounded-xl px-2 py-1.5 text-xs"
            >
              <option value="all">全部收支</option>
              <option value="expense">仅看支出</option>
              <option value="income">仅看收入</option>
              <option value="transfer">仅看转账</option>
            </select>
            <select
              value={filterCategoryId}
              onChange={(e) => setFilterCategoryId(e.target.value)}
              className="glass-input rounded-xl px-2 py-1.5 text-xs"
            >
              <option value="all">全部分类</option>
              {state.categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              value={filterTagId}
              onChange={(e) => setFilterTagId(e.target.value)}
              className="glass-input rounded-xl px-2 py-1.5 text-xs"
            >
              <option value="all">全部标签</option>
              {state.tags.map((tg) => (
                <option key={tg.id} value={tg.id}>#{tg.name}</option>
              ))}
            </select>
          </div>
        </div>
      </SmoothCollapse>

      {/* Optional Calendar View with SmoothCollapse */}
      <SmoothCollapse open={showCalendar}>
        <div className="glass-card rounded-3xl p-3.5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-bold text-[var(--text-primary)]">
              {calYear}年{calMonth + 1}月 账单日历
            </span>
            {selectedDateKey && (
              <button
                type="button"
                onClick={() => setSelectedDateKey(null)}
                className="glass-pill px-2.5 py-0.5 rounded-full text-xs text-[var(--accent-primary)] flex items-center gap-1"
              >
                <X size={12} /> 清除日期
              </button>
            )}
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-[var(--text-muted)] mb-1">
            {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {calDays.map((cell) => {
              const info = calDailyTotals[cell.dateKey];
              const isSelected = selectedDateKey === cell.dateKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(isSelected ? null : cell.dateKey)}
                  className={`rounded-xl py-1 px-0.5 flex flex-col items-center justify-center min-h-[44px] spring-press ${
                    !cell.inMonth ? 'opacity-30' : ''
                  } ${
                    isSelected
                      ? 'accent-btn shadow-sm'
                      : info
                        ? 'glass-pill'
                        : 'hover:bg-white/15'
                  }`}
                >
                  <span className="text-xs font-semibold leading-none">{cell.day}</span>
                  {info && info.expense > 0 && (
                    <span className={`text-[10px] tabular-nums mt-0.5 truncate max-w-full ${isSelected ? 'text-white/90' : 'text-rose-500'}`}>
                      -{Math.round(info.expense)}
                    </span>
                  )}
                  {info && info.income > 0 && (
                    <span className={`text-[10px] tabular-nums leading-none truncate max-w-full ${isSelected ? 'text-white/90' : 'text-emerald-500'}`}>
                      +{Math.round(info.income)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </SmoothCollapse>

      {/* Active filter chip */}
      {selectedDateKey && (
        <div className="flex items-center justify-between glass-pill px-3.5 py-2 rounded-2xl text-xs">
          <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
            <Filter size={13} /> 仅显示 {selectedDateKey} 的账单
          </span>
          <button
            type="button"
            onClick={() => setSelectedDateKey(null)}
            className="text-[var(--accent-primary)] font-semibold"
          >
            显示全部
          </button>
        </div>
      )}

      {/* Ledger Actions Bar: Period Spreadsheet Export + Drag Reorder Toggle */}
      <div className="flex items-center justify-between gap-2 px-1" data-no-tab-swipe="true">
        <div className="text-xs font-medium text-[var(--text-secondary)] shrink-0">
          {reorderMode ? '按住右侧 ⋮⋮ 上下拖动调序' : `共 ${visibleTx.length} 笔`}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-label="导出本期表格"
            onClick={() => setShowExportModal(true)}
            className="glass-pill px-2.5 py-1 rounded-full text-xs font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 spring-press"
          >
            <Download size={13} />
            <span>导出表格</span>
          </button>
          <button
            type="button"
            onClick={() => setReorderMode((v) => !v)}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 spring-press ${
              reorderMode ? 'accent-btn' : 'glass-pill text-[var(--text-secondary)]'
            }`}
          >
            <GripVertical size={13} />
            <span>{reorderMode ? '完成排序' : '拖动排序'}</span>
          </button>
        </div>
      </div>

      {/* Grouped Transactions List */}
      {groupedDays.length === 0 ? (
        <div className="glass-card rounded-3xl py-10 px-4 text-center text-sm text-[var(--text-muted)]">
          当前筛选条件下暂无账单记录
        </div>
      ) : (
        <div className="space-y-3">
          {groupedDays.map(([dateKey, group]) => (
            <div key={dateKey} className="glass-card rounded-3xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] pb-1.5 border-b border-[var(--glass-border-subtle)]">
                <span className="font-semibold">{formatDayGroupHeader(dateKey)}</span>
                <div className="flex items-center gap-2.5 tabular-nums">
                  {group.dayInc > 0 && (
                    <span style={{ color: 'var(--income-color)' }}>
                      收 {formatMoney(group.dayInc, currency, hide)}
                    </span>
                  )}
                  {group.dayExp > 0 && (
                    <span>支 {formatMoney(group.dayExp, currency, hide)}</span>
                  )}
                </div>
              </div>

              <DraggableDayList
                items={group.items}
                reorderMode={reorderMode}
                onReorderById={reorderTransactionById}
                renderRow={(tx, dragHandleProps) => renderTxRow(tx, dragHandleProps)}
              />
            </div>
          ))}
        </div>
      )}

      <ExportBillModal
        open={showExportModal}
        onClose={() => setShowExportModal(false)}
        initialPeriod={selectedDateKey ? 'day' : period}
        initialDate={selectedDateKey || toLocalDateKey(anchor)}
      />
    </div>
  );
};
