import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  Download,
  Flame,
  PiggyBank,
  RotateCcw,
  Star,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { AiInsightsCard } from '../components/AiInsightsCard';
import { CategoryIcon } from '../components/CategoryIcon';
import { ExportAnalyticsModal } from '../components/ExportAnalyticsModal';
import { MarqueeText } from '../components/MarqueeText';
import { PERIODS, PeriodBar } from '../components/PeriodBar';
import { SmoothCollapse } from '../components/SmoothCollapse';
import { useStore } from '../context/StoreContext';
import type { PeriodType } from '../types';
import { buildMonthlyDailyTotals, computePeriodAnalytics } from '../utils/analytics';
import { formatMoney } from '../utils/calculator';
import { cppAnalyzePeriod, type CppPeriodAnalytics } from '../utils/cppEngine';
import { getCalendarDaysGrid, getPeriodRange, parseTxDate, toLocalDateKey } from '../utils/date';
import { triggerHaptic } from '../utils/nativeFile';
import { useSwipeSwitch } from '../utils/useSwipeSwitch';

interface StatsPageProps {
  onOpenAiConfig?: () => void;
}

export const StatsPage: React.FC<StatsPageProps> = ({ onOpenAiConfig }) => {
  const { state, updateSettings, showToast } = useStore();
  const [period, setPeriod] = useState<PeriodType>('month');
  const [periodDir, setPeriodDir] = useState<'left' | 'right'>('right');
  const [anchor, setAnchor] = useState<Date>(() => new Date());
  const [statType, setStatType] = useState<'expense' | 'income'>('expense');
  const [chartMode, setChartMode] = useState<'area' | 'bar' | 'cumulative'>('area');
  const [growthTab, setGrowthTab] = useState<'io' | 'growth' | 'category'>('io');
  const [hiddenCurveIds, setHiddenCurveIds] = useState<string[]>([]);
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>(
    () => state.settings.statsDefaultAccountIds || []
  );
  const [showSummaryExport, setShowSummaryExport] = useState(false);
  const [cppInsight, setCppInsight] = useState<CppPeriodAnalytics | null>(null);

  const savedStatsDefaults = useMemo(
    () =>
      (state.settings.statsDefaultAccountIds || []).filter((id) =>
        state.accounts.some((a) => a.id === id)
      ),
    [state.settings.statsDefaultAccountIds, state.accounts]
  );
  const savedStatsDefaultKey = useMemo(
    () => [...savedStatsDefaults].sort().join(','),
    [savedStatsDefaults]
  );
  const prevStatsDefaultKeyRef = useRef(savedStatsDefaultKey);

  useEffect(() => {
    if (prevStatsDefaultKeyRef.current !== savedStatsDefaultKey) {
      prevStatsDefaultKeyRef.current = savedStatsDefaultKey;
      setSelectedAccountIds(savedStatsDefaults);
      setExpandedCatId(null);
    }
  }, [savedStatsDefaultKey, savedStatsDefaults]);

  const validSelectedAccountIds = useMemo(
    () => selectedAccountIds.filter((id) => state.accounts.some((a) => a.id === id)),
    [selectedAccountIds, state.accounts]
  );
  const selectedAccountSet = useMemo(
    () => new Set(validSelectedAccountIds),
    [validSelectedAccountIds]
  );
  const isAccountFiltered = validSelectedAccountIds.length > 0;
  const currentStatsSelectedKey = useMemo(
    () => [...validSelectedAccountIds].sort().join(','),
    [validSelectedAccountIds]
  );
  const canSaveStatsDefault = savedStatsDefaultKey !== currentStatsSelectedKey;

  const toggleAccountSelection = (accId: string) => {
    triggerHaptic('light');
    setExpandedCatId(null);
    setSelectedAccountIds((prev) =>
      prev.includes(accId) ? prev.filter((id) => id !== accId) : [...prev, accId]
    );
  };

  const scopedTransactions = useMemo(() => {
    if (!isAccountFiltered) return state.transactions;
    return state.transactions.filter(
      (t) =>
        selectedAccountSet.has(t.accountId) ||
        (t.type === 'transfer' && t.toAccountId && selectedAccountSet.has(t.toAccountId))
    );
  }, [state.transactions, isAccountFiltered, selectedAccountSet]);

  const changePeriod = (nextPeriod: PeriodType) => {
    if (nextPeriod === period) return;
    const curIdx = PERIODS.findIndex((p) => p.id === period);
    const nextIdx = PERIODS.findIndex((p) => p.id === nextPeriod);
    setPeriodDir(nextIdx >= curIdx ? 'right' : 'left');
    setPeriod(nextPeriod);
    setExpandedCatId(null);
  };

  const stepPeriod = (delta: -1 | 1) => {
    const curIdx = PERIODS.findIndex((p) => p.id === period);
    const nextIdx = curIdx + delta;
    if (nextIdx >= 0 && nextIdx < PERIODS.length) {
      triggerHaptic('light');
      changePeriod(PERIODS[nextIdx].id);
    }
  };

  const { dragPreviewPx, handlers: kpiSwipeHandlers } = useSwipeSwitch({
    onPrev: () => stepPeriod(-1),
    onNext: () => stepPeriod(1),
  });

  const currency = state.settings.currency;
  const hide = state.settings.hideAmounts;

  const analytics = useMemo(
    () =>
      computePeriodAnalytics(
        scopedTransactions,
        period,
        anchor,
        state.categories,
        state.tags,
        state.settings.activeBookId
      ),
    [scopedTransactions, period, anchor, state.categories, state.tags, state.settings.activeBookId]
  );

  // Per-account subtotals for selected accounts in current period
  const selectedAccountSubtotals = useMemo(() => {
    if (!isAccountFiltered) return [];
    const { start, end } = getPeriodRange(period, anchor);
    const byAcc = new Map<string, { expense: number; income: number; count: number }>();
    for (const id of validSelectedAccountIds) {
      byAcc.set(id, { expense: 0, income: 0, count: 0 });
    }
    for (const t of scopedTransactions) {
      if (t.bookId !== state.settings.activeBookId) continue;
      const dt = parseTxDate(t.date);
      if (dt < start || dt > end) continue;
      const entry = byAcc.get(t.accountId);
      if (!entry) continue;
      entry.count += 1;
      if (t.type === 'expense') entry.expense += t.amount;
      else if (t.type === 'income') entry.income += t.amount;
    }
    return validSelectedAccountIds
      .map((id) => {
        const acc = state.accounts.find((a) => a.id === id);
        const stats = byAcc.get(id) || { expense: 0, income: 0, count: 0 };
        if (!acc) return null;
        return {
          account: acc,
          expense: Math.round(stats.expense * 100) / 100,
          income: Math.round(stats.income * 100) / 100,
          count: stats.count,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [
    isAccountFiltered,
    validSelectedAccountIds,
    scopedTransactions,
    period,
    anchor,
    state.settings.activeBookId,
    state.accounts,
  ]);

  // Run native C++17 period analytics on Android APK when available
  useEffect(() => {
    const { start, end } = getPeriodRange(period, anchor);
    const bookTx = scopedTransactions.filter((t) => {
      if (t.bookId !== state.settings.activeBookId) return false;
      const dt = parseTxDate(t.date);
      return dt >= start && dt <= end;
    });
    const daysSpan = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));
    cppAnalyzePeriod(bookTx, state.categories, daysSpan).then((res) => {
      setCppInsight(res);
    });
  }, [scopedTransactions, state.categories, state.settings.activeBookId, period, anchor]);

  const activeCatList =
    statType === 'expense' ? analytics.expenseByCategory : analytics.incomeByCategory;

  const catMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);

  // Heatmap for anchor month
  const heatYear = anchor.getFullYear();
  const heatMonth = anchor.getMonth();
  const heatCells = useMemo(() => getCalendarDaysGrid(heatYear, heatMonth), [heatYear, heatMonth]);
  const heatTotals = useMemo(
    () => buildMonthlyDailyTotals(scopedTransactions, heatYear, heatMonth, state.settings.activeBookId),
    [scopedTransactions, heatYear, heatMonth, state.settings.activeBookId]
  );
  const maxDailyExp = useMemo(() => {
    let m = 0;
    for (const v of Object.values(heatTotals)) {
      if (v.expense > m) m = v.expense;
    }
    return m || 100;
  }, [heatTotals]);

  const deltaPct = statType === 'expense' ? analytics.expenseDeltaPct : analytics.incomeDeltaPct;
  const deltaAmount =
    statType === 'expense' ? analytics.expenseDeltaAmount : analytics.incomeDeltaAmount;
  const useProjectedExpenseCmp =
    statType === 'expense' && analytics.isProjectedComparison;
  const activeTotal = statType === 'expense' ? analytics.expense : analytics.income;
  const prevTotal = statType === 'expense' ? analytics.prevExpense : analytics.prevIncome;
  const activeMovers =
    statType === 'expense' ? analytics.expenseMovers : analytics.incomeMovers;
  const activeCategoryCurves =
    statType === 'expense' ? analytics.expenseCategoryCurves : analytics.incomeCategoryCurves;

  const bucketAvg = useMemo(() => {
    if (analytics.chartData.length === 0) return 0;
    const sum = analytics.chartData.reduce(
      (s, pt) => s + (statType === 'expense' ? pt.expense : pt.income),
      0
    );
    return Math.round((sum / analytics.chartData.length) * 100) / 100;
  }, [analytics.chartData, statType]);

  const toggleCurveCategory = (catId: string) => {
    setHiddenCurveIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  };

  const formatSignedMoney = (val: number) => {
    if (hide) return '****';
    const sign = val > 0 ? '+' : val < 0 ? '-' : '';
    return `${sign}${formatMoney(Math.abs(val), currency, false)}`;
  };

  const getDeltaToneClass = (delta: number, type: 'expense' | 'income') => {
    if (delta === 0) return 'text-[var(--text-muted)]';
    const isGood = type === 'expense' ? delta < 0 : delta > 0;
    return isGood ? 'text-emerald-500' : 'text-rose-500';
  };

  return (
    <div className="space-y-3.5 pb-28">
      {/* Header + Summary Export + Sliding Type toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-extrabold text-[var(--text-primary)]">收支统计与画像</h1>
          <p className="text-xs text-[var(--text-muted)]">洞察每一笔消费趋势与生活偏好</p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-label="导出统计汇总"
            onClick={() => setShowSummaryExport(true)}
            className="glass-pill px-2.5 py-1.5 rounded-xl text-xs font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 spring-press shrink-0"
          >
            <Download size={13} />
            <span>导出汇总</span>
          </button>

          <div className="glass-pill p-1 rounded-2xl relative grid grid-cols-2 w-24 shrink-0">
            <div
              className="absolute top-1 bottom-1 left-1 rounded-xl accent-btn transition-transform duration-[440ms] ease-[cubic-bezier(0.22,1.12,0.36,1)]"
              style={{
                width: 'calc((100% - 8px) / 2)',
                transform: `translate3d(${statType === 'expense' ? 0 : 100}%, 0, 0)`,
              }}
            />
            {(['expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setStatType(t);
                  setExpandedCatId(null);
                }}
                className={`relative z-10 py-1 rounded-xl text-xs font-semibold transition-colors duration-300 ${
                  statType === t ? 'text-white' : 'text-[var(--text-secondary)]'
                }`}
              >
                {t === 'expense' ? '支出' : '收入'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <PeriodBar
        period={period}
        anchor={anchor}
        onPeriodChange={changePeriod}
        onAnchorChange={setAnchor}
      />

      {/* Multi-Select Account Filter Card */}
      <div className="glass-card rounded-3xl p-3 space-y-2.5" data-no-tab-swipe="true">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Wallet size={14} className="text-[var(--accent-primary)] shrink-0" />
            <span className="text-xs font-bold text-[var(--text-primary)] shrink-0">
              按账户筛选统计
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold truncate ${
                isAccountFiltered
                  ? 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                  : 'glass-pill text-[var(--text-muted)]'
              }`}
            >
              {isAccountFiltered ? `已选 ${validSelectedAccountIds.length} 个账户` : '全部账户'}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {canSaveStatsDefault && (
              <button
                type="button"
                aria-label="保存统计默认账户"
                onClick={() => {
                  updateSettings({ statsDefaultAccountIds: validSelectedAccountIds });
                  showToast(
                    validSelectedAccountIds.length > 0
                      ? `已将所选 ${validSelectedAccountIds.length} 个账户设为统计默认 ⭐`
                      : '已将统计页默认恢复为全部账户',
                    'success'
                  );
                }}
                className="glass-pill px-2 py-0.5 rounded-full text-[11px] font-semibold text-amber-500 inline-flex items-center gap-1 shrink-0 spring-press"
              >
                <Star size={11} />
                <span>设为默认</span>
              </button>
            )}
            {isAccountFiltered && (
              <button
                type="button"
                onClick={() => {
                  setSelectedAccountIds([]);
                  setExpandedCatId(null);
                }}
                className="glass-pill px-2 py-0.5 rounded-full text-[11px] font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 shrink-0 spring-press"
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
            aria-pressed={!isAccountFiltered}
            onClick={() => {
              setSelectedAccountIds([]);
              setExpandedCatId(null);
            }}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 spring-press ${
              !isAccountFiltered ? 'accent-btn' : 'glass-pill text-[var(--text-secondary)]'
            }`}
          >
            全部账户
          </button>
          {state.accounts.map((acc) => {
            const selected = selectedAccountSet.has(acc.id);
            return (
              <button
                key={acc.id}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleAccountSelection(acc.id)}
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

        {isAccountFiltered && selectedAccountSubtotals.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[var(--glass-border-subtle)]">
            {selectedAccountSubtotals.map((item) => {
              const displayAmt = statType === 'expense' ? item.expense : item.income;
              return (
                <div
                  key={item.account.id}
                  className="glass-surface rounded-2xl px-2.5 py-1.5 flex items-center justify-between gap-1.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <MarqueeText
                      text={item.account.name}
                      className="font-semibold text-[var(--text-primary)]"
                    />
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {item.count} 笔
                    </div>
                  </div>
                  <span className="font-bold tabular-nums text-[var(--text-primary)] shrink-0">
                    {formatMoney(displayAmt, currency, hide)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* KPI Summary Grid (swipe horizontally to switch 日/周/月/季/年) */}
      <div
        data-no-tab-swipe="true"
        {...kpiSwipeHandlers}
        className="touch-pan-y transition-transform duration-200 ease-out"
        style={
          dragPreviewPx !== 0
            ? { transform: `translate3d(${dragPreviewPx}px, 0, 0)` }
            : undefined
        }
      >
        <div
          key={period}
          className={`space-y-2.5 ${
            periodDir === 'right' ? 'animate-slide-from-right' : 'animate-slide-from-left'
          }`}
        >
          <div className="grid grid-cols-2 gap-2.5">
            <div className="glass-card-strong rounded-3xl p-3.5">
              <div className="text-xs text-[var(--text-secondary)]">
                本期总{statType === 'expense' ? '支出' : '收入'}
              </div>
              <div className="text-xl font-extrabold tabular-nums mt-0.5 text-[var(--text-primary)]">
                {formatMoney(activeTotal, currency, hide)}
              </div>
              <div className={`flex items-center gap-1 text-[11px] mt-1 font-semibold flex-wrap ${getDeltaToneClass(deltaAmount, statType)}`}>
                {deltaAmount >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                <span>
                  {useProjectedExpenseCmp ? '预估较上期' : '较上期'} {formatSignedMoney(deltaAmount)}
                  {deltaPct !== null ? ` (${deltaPct > 0 ? '+' : ''}${deltaPct}%)` : ''}
                </span>
              </div>
            </div>

            <div className="glass-card-strong rounded-3xl p-3.5">
              <div className="text-xs text-[var(--text-secondary)]">
                {statType === 'expense' ? '日均支出 · 笔数' : '笔均收入 · 笔数'}
              </div>
              <div className="text-xl font-extrabold tabular-nums mt-0.5 text-[var(--text-primary)]">
                {formatMoney(
                  statType === 'expense' ? analytics.avgDailyExpense : analytics.avgPerIncomeTx,
                  currency,
                  hide
                )}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-1 truncate">
                共 {analytics.count} 笔 · 结余 {formatMoney(analytics.balance, currency, hide)}
              </div>
            </div>
          </div>

          {/* 4-Tile Analytical Metrics Strip */}
          <div className="grid grid-cols-2 gap-2">
            <div className="glass-card rounded-2xl px-3 py-2.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>{statType === 'expense' ? '笔均支出' : '笔均收入'}</span>
                <Activity size={12} className="text-[var(--accent-primary)]" />
              </div>
              <div className="text-sm font-extrabold tabular-nums text-[var(--text-primary)] mt-0.5">
                {formatMoney(
                  statType === 'expense' ? analytics.avgPerExpenseTx : analytics.avgPerIncomeTx,
                  currency,
                  hide
                )}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                支出中位单笔 {formatMoney(analytics.medianExpenseTx, currency, hide)}
              </div>
            </div>

            <div className="glass-card rounded-2xl px-3 py-2.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>储蓄结余率</span>
                <PiggyBank size={12} className="text-emerald-500" />
              </div>
              <div
                className={`text-sm font-extrabold tabular-nums mt-0.5 ${
                  analytics.savingsRate === null
                    ? 'text-[var(--text-muted)]'
                    : analytics.savingsRate >= 20
                      ? 'text-emerald-500'
                      : analytics.savingsRate >= 0
                        ? 'text-amber-500'
                        : 'text-rose-500'
                }`}
              >
                {analytics.savingsRate !== null ? `${analytics.savingsRate}%` : '暂无收入'}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                收支差 {formatSignedMoney(analytics.balance)}
              </div>
            </div>

            <div className="glass-card rounded-2xl px-3 py-2.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>零消费天数</span>
                <CalendarDays size={12} className="text-sky-500" />
              </div>
              <div className="text-sm font-extrabold tabular-nums text-[var(--text-primary)] mt-0.5">
                {analytics.noSpendDays} 天无支出
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                消费活跃 {analytics.activeSpendDays} 天 / 周期 {analytics.totalPeriodDays} 天
              </div>
            </div>

            <div className="glass-card rounded-2xl px-3 py-2.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>{analytics.projectedExpense !== null ? '期末趋势预估' : '上期对比基准'}</span>
                <Flame size={12} className="text-amber-500" />
              </div>
              <div className="text-sm font-extrabold tabular-nums text-[var(--text-primary)] mt-0.5">
                {analytics.projectedExpense !== null
                  ? formatMoney(analytics.projectedExpense, currency, hide)
                  : formatMoney(prevTotal, currency, hide)}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                {analytics.projectedExpense !== null
                  ? `按日均 ${formatMoney(analytics.avgDailyExpense, currency, hide)} 推算`
                  : `上期${statType === 'expense' ? '支出' : '收入'}总额`}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Trend Chart (3 modes: 曲线 / 柱状 / 累计) */}
      <div className="glass-card rounded-3xl p-4" data-no-tab-swipe="true">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="min-w-0">
            <span className="text-sm font-bold text-[var(--text-primary)] block">
              {period === 'day'
                ? '近7日趋势走势'
                : chartMode === 'cumulative'
                  ? '收支累计增长曲线'
                  : '收支趋势走势'}
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {chartMode === 'cumulative'
                ? `累计支出 ${formatMoney(analytics.expense, currency, hide)} · 收入 ${formatMoney(analytics.income, currency, hide)}`
                : `周期均值线 ${formatMoney(bucketAvg, currency, hide)}`}
            </span>
          </div>
          <div className="glass-pill p-0.5 rounded-xl relative grid grid-cols-3 w-36 text-xs shrink-0">
            <div
              className="absolute top-0.5 bottom-0.5 left-0.5 rounded-lg accent-btn transition-transform duration-[400ms] ease-[cubic-bezier(0.22,1.12,0.36,1)]"
              style={{
                width: 'calc((100% - 4px) / 3)',
                transform: `translate3d(${chartMode === 'area' ? 0 : chartMode === 'bar' ? 100 : 200}%, 0, 0)`,
              }}
            />
            {([
              { id: 'area', label: '曲线' },
              { id: 'bar', label: '柱状' },
              { id: 'cumulative', label: '累计' },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setChartMode(m.id)}
                className={`relative z-10 py-0.5 rounded-lg font-medium transition-colors duration-200 ${
                  chartMode === m.id ? 'text-white' : 'text-[var(--text-secondary)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chartMode === 'cumulative' ? (
              <AreaChart data={analytics.cumulativeSeries} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="cumExpGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="cumIncGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(val) => formatMoney(Number(val ?? 0), currency, hide)}
                  contentStyle={{
                    background: 'var(--glass-surface-bg)',
                    border: '1px solid var(--glass-border)',
                    borderRadius: '14px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cumIncome"
                  name="累计收入"
                  stroke="#10B981"
                  strokeWidth={2}
                  fill="url(#cumIncGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="cumExpense"
                  name="累计支出"
                  stroke="#8B5CF6"
                  strokeWidth={2.5}
                  fill="url(#cumExpGrad)"
                />
              </AreaChart>
            ) : chartMode === 'area' ? (
              <AreaChart data={analytics.chartData} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="lumiGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={statType === 'expense' ? '#8B5CF6' : '#10B981'} stopOpacity={0.45} />
                    <stop offset="95%" stopColor={statType === 'expense' ? '#EC4899' : '#10B981'} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(val) => formatMoney(Number(val ?? 0), currency, hide)}
                  contentStyle={{
                    background: 'var(--glass-surface-bg)',
                    border: '1px solid var(--glass-border)',
                    borderRadius: '14px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                  }}
                />
                {bucketAvg > 0 && (
                  <ReferenceLine
                    y={bucketAvg}
                    stroke={statType === 'expense' ? '#EC4899' : '#10B981'}
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey={statType}
                  name={statType === 'expense' ? '支出' : '收入'}
                  stroke={statType === 'expense' ? '#8B5CF6' : '#10B981'}
                  strokeWidth={2.5}
                  fill="url(#lumiGrad)"
                />
              </AreaChart>
            ) : (
              <BarChart data={analytics.chartData} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(val) => formatMoney(Number(val ?? 0), currency, hide)}
                  contentStyle={{
                    background: 'var(--glass-surface-bg)',
                    border: '1px solid var(--glass-border)',
                    borderRadius: '14px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                  }}
                />
                {bucketAvg > 0 && (
                  <ReferenceLine
                    y={bucketAvg}
                    stroke={statType === 'expense' ? '#EC4899' : '#10B981'}
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                  />
                )}
                <Bar
                  dataKey={statType}
                  name={statType === 'expense' ? '支出' : '收入'}
                  fill={statType === 'expense' ? '#8B5CF6' : '#10B981'}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      {/* Multi-Period 6-Cycle Comparison & Growth Curves */}
      <div className="glass-card rounded-3xl p-4 space-y-3" data-no-tab-swipe="true">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-sm font-bold text-[var(--text-primary)] block">
              近 6 期增长与多维对比
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {growthTab === 'io'
                ? '收入、支出与结余走势对比'
                : growthTab === 'growth'
                  ? useProjectedExpenseCmp
                    ? '当期按期末预估支出较上期环比增量曲线'
                    : `较上期${statType === 'expense' ? '支出' : '收入'}环比增量曲线`
                  : `Top 4 ${statType === 'expense' ? '支出' : '收入'}分类趋势（点击图例显隐）`}
            </span>
          </div>
          <div className="glass-pill p-0.5 rounded-xl relative grid grid-cols-3 w-44 text-[11px] shrink-0">
            <div
              className="absolute top-0.5 bottom-0.5 left-0.5 rounded-lg accent-btn transition-transform duration-[400ms] ease-[cubic-bezier(0.22,1.12,0.36,1)]"
              style={{
                width: 'calc((100% - 4px) / 3)',
                transform: `translate3d(${growthTab === 'io' ? 0 : growthTab === 'growth' ? 100 : 200}%, 0, 0)`,
              }}
            />
            {([
              { id: 'io', label: '收支对比' },
              { id: 'growth', label: '增长曲线' },
              { id: 'category', label: '分类对比' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGrowthTab(tab.id)}
                className={`relative z-10 py-1 rounded-lg font-semibold transition-colors duration-200 ${
                  growthTab === tab.id ? 'text-white' : 'text-[var(--text-secondary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {growthTab === 'io' && (
          <div className="space-y-2">
            <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-emerald-500 rounded-full" /> 收入
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-violet-500 rounded-full" /> 支出
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-amber-500 rounded-full" /> 结余
              </span>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.multiPeriodTrend} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val) => formatMoney(Number(val ?? 0), currency, hide)}
                    contentStyle={{
                      background: 'var(--glass-surface-bg)',
                      border: '1px solid var(--glass-border)',
                      borderRadius: '14px',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <ReferenceLine y={0} stroke="var(--chart-grid)" strokeDasharray="3 3" />
                  <Line type="monotone" dataKey="income" name="收入" stroke="#10B981" strokeWidth={2.2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                  <Line type="monotone" dataKey="expense" name="支出" stroke="#8B5CF6" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                  <Line type="monotone" dataKey="balance" name="结余" stroke="#F59E0B" strokeWidth={1.8} strokeDasharray="4 4" dot={{ r: 2.5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {growthTab === 'growth' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span>
                {useProjectedExpenseCmp
                  ? '当期按期末预估总支出与上期完整周期对比'
                  : '正值表示较上期增加，负值表示较上期减少'}
              </span>
              <span className={`font-bold tabular-nums shrink-0 ${getDeltaToneClass(deltaAmount, statType)}`}>
                {useProjectedExpenseCmp ? '本期预估' : '本期'} {formatSignedMoney(deltaAmount)}
              </span>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={analytics.multiPeriodTrend} margin={{ top: 6, right: 6, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val) => formatSignedMoney(Number(val ?? 0))}
                    contentStyle={{
                      background: 'var(--glass-surface-bg)',
                      border: '1px solid var(--glass-border)',
                      borderRadius: '14px',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <ReferenceLine y={0} stroke="var(--chart-grid)" strokeWidth={1.5} />
                  <Bar
                    dataKey={statType === 'expense' ? 'expenseDelta' : 'incomeDelta'}
                    name={statType === 'expense' ? '支出环比增量' : '收入环比增量'}
                    radius={[5, 5, 5, 5]}
                    barSize={18}
                  >
                    {analytics.multiPeriodTrend.map((pt, idx) => {
                      const v = (statType === 'expense' ? pt.expenseDelta : pt.incomeDelta) ?? 0;
                      const isPositiveGood = statType === 'income';
                      const fill = v === 0 ? '#94A3B8' : (v > 0) === isPositiveGood ? '#10B981' : '#F43F5E';
                      return <Cell key={`delta-${idx}`} fill={fill} fillOpacity={0.75} />;
                    })}
                  </Bar>
                  <Line
                    type="monotone"
                    dataKey={statType === 'expense' ? 'expenseDelta' : 'incomeDelta'}
                    name="环比走势"
                    stroke="#EC4899"
                    strokeWidth={2.2}
                    dot={{ r: 3, fill: '#EC4899' }}
                    activeDot={{ r: 5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {growthTab === 'category' && (
          activeCategoryCurves.categories.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              近 6 期暂无{statType === 'expense' ? '支出' : '收入'}分类趋势数据
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {activeCategoryCurves.categories.map((cc) => {
                  const isHidden = hiddenCurveIds.includes(cc.id);
                  return (
                    <button
                      key={cc.id}
                      type="button"
                      onClick={() => toggleCurveCategory(cc.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 spring-press transition-opacity ${
                        isHidden ? 'glass-pill opacity-45 text-[var(--text-muted)]' : 'glass-surface text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: cc.color }}
                      />
                      <span>{cc.name}</span>
                    </button>
                  );
                })}
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={activeCategoryCurves.rows} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(val) => formatMoney(Number(val ?? 0), currency, hide)}
                      contentStyle={{
                        background: 'var(--glass-surface-bg)',
                        border: '1px solid var(--glass-border)',
                        borderRadius: '14px',
                        fontSize: '12px',
                        color: 'var(--text-primary)',
                      }}
                    />
                    {activeCategoryCurves.categories.map((cc) =>
                      hiddenCurveIds.includes(cc.id) ? null : (
                        <Line
                          key={cc.id}
                          type="monotone"
                          dataKey={cc.id}
                          name={cc.name}
                          stroke={cc.color}
                          strokeWidth={2.2}
                          dot={{ r: 3 }}
                          activeDot={{ r: 5 }}
                        />
                      )
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )
        )}
      </div>

      {/* Category Period-over-Period Movers */}
      {(activeMovers.rising.length > 0 || activeMovers.falling.length > 0) && (
        <div className="glass-card rounded-3xl p-4 space-y-3" data-no-tab-swipe="true">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-[var(--text-primary)]">分类环比涨跌榜</span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {useProjectedExpenseCmp ? '按期末预估对比上期' : '对比上一周期变动额'}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="glass-surface rounded-2xl p-3 space-y-2">
              <div className="flex items-center gap-1 text-xs font-bold text-rose-500">
                <ArrowUpRight size={14} />
                <span>{statType === 'expense' ? '增长最快' : '增收最快'}</span>
              </div>
              {activeMovers.rising.length === 0 ? (
                <div className="text-[11px] text-[var(--text-muted)] py-1">本期暂无显著增长分类</div>
              ) : (
                activeMovers.rising.map((m) => (
                  <div key={`up-${m.category.id}`} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <CategoryIcon
                        icon={m.category.icon}
                        gradient={m.category.gradient}
                        color={m.category.color}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1">
                        <MarqueeText text={m.category.name} className="font-semibold text-[var(--text-primary)]" />
                        <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                          {formatMoney(m.prevAmount, currency, hide)} →{' '}
                          {useProjectedExpenseCmp && m.projectedAmount !== null
                            ? `预估 ${formatMoney(m.projectedAmount, currency, hide)}`
                            : formatMoney(m.currentAmount, currency, hide)}
                        </div>
                      </div>
                    </div>
                    <div className={`text-right shrink-0 font-bold tabular-nums ${getDeltaToneClass(m.deltaAmount, statType)}`}>
                      <div>{formatSignedMoney(m.deltaAmount)}</div>
                      {m.deltaPct !== null && (
                        <div className="text-[10px] font-semibold">+{m.deltaPct}%</div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="glass-surface rounded-2xl p-3 space-y-2">
              <div className="flex items-center gap-1 text-xs font-bold text-emerald-500">
                <ArrowDownRight size={14} />
                <span>{statType === 'expense' ? '缩减最多 · 省钱榜' : '回落最多'}</span>
              </div>
              {activeMovers.falling.length === 0 ? (
                <div className="text-[11px] text-[var(--text-muted)] py-1">本期暂无显著缩减分类</div>
              ) : (
                activeMovers.falling.map((m) => (
                  <div key={`down-${m.category.id}`} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <CategoryIcon
                        icon={m.category.icon}
                        gradient={m.category.gradient}
                        color={m.category.color}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1">
                        <MarqueeText text={m.category.name} className="font-semibold text-[var(--text-primary)]" />
                        <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                          {formatMoney(m.prevAmount, currency, hide)} →{' '}
                          {useProjectedExpenseCmp && m.projectedAmount !== null
                            ? `预估 ${formatMoney(m.projectedAmount, currency, hide)}`
                            : formatMoney(m.currentAmount, currency, hide)}
                        </div>
                      </div>
                    </div>
                    <div className={`text-right shrink-0 font-bold tabular-nums ${getDeltaToneClass(m.deltaAmount, statType)}`}>
                      <div>{formatSignedMoney(m.deltaAmount)}</div>
                      {m.deltaPct !== null && (
                        <div className="text-[10px] font-semibold">{m.deltaPct}%</div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Category Donut + Ranked List */}
      <div className="glass-card rounded-3xl p-4 space-y-3" data-no-tab-swipe="true">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-[var(--text-primary)]">分类构成占比与深度指标</span>
          <span className="text-[11px] text-[var(--text-muted)]">
            {useProjectedExpenseCmp ? '增幅按预估对比上期 · 点展开' : '点击分类展开趋势曲线'}
          </span>
        </div>

        {activeCatList.length === 0 ? (
          <div className="py-6 text-center text-sm text-[var(--text-muted)]">本期暂无分类数据</div>
        ) : (
          <>
            <div className="h-44 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={activeCatList}
                    dataKey="amount"
                    nameKey="category.name"
                    innerRadius={48}
                    outerRadius={74}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {activeCatList.map((entry) => (
                      <Cell key={entry.category.id} fill={entry.category.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => formatMoney(Number(val ?? 0), currency, hide)}
                    contentStyle={{
                      background: 'var(--glass-surface-bg)',
                      border: '1px solid var(--glass-border)',
                      borderRadius: '14px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-3">
              {activeCatList.map((item) => {
                const expanded = expandedCatId === item.category.id;
                const gradId = `catGrad_${item.category.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                return (
                  <div key={item.category.id} className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedCatId(expanded ? null : item.category.id)}
                      className="w-full flex items-center gap-2.5 text-left spring-press"
                    >
                      <CategoryIcon
                        icon={item.category.icon}
                        gradient={item.category.gradient}
                        color={item.category.color}
                        size="xs"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-xs mb-1">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <MarqueeText
                              text={item.category.name}
                              className="font-semibold text-[var(--text-primary)]"
                            />
                            <span className="text-[11px] text-[var(--text-muted)] font-normal shrink-0">
                              ({item.count}笔 · {item.percentage}%)
                            </span>
                            {item.prevAmount === 0 && item.amount > 0 ? (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-600 shrink-0">
                                新增
                              </span>
                            ) : item.deltaPct !== null && item.deltaAmount !== 0 ? (
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                                  getDeltaToneClass(item.deltaAmount, statType)
                                } bg-black/5`}
                              >
                                {item.deltaPct > 0 ? `+${item.deltaPct}%` : `${item.deltaPct}%`}
                              </span>
                            ) : null}
                          </div>
                          <span className="font-bold tabular-nums text-[var(--text-primary)] shrink-0">
                            {formatMoney(item.amount, currency, hide)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-black/5 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-700 ease-out"
                            style={{ width: `${item.percentage}%`, backgroundColor: item.category.color }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)] mt-1 tabular-nums">
                          <span>
                            笔均 {formatMoney(item.avgPerTx, currency, hide)} · 日均 {formatMoney(item.avgPerDay, currency, hide)}
                          </span>
                          <span className="shrink-0">
                            最高 {formatMoney(item.maxTxAmount, currency, hide)}
                          </span>
                        </div>
                      </div>
                    </button>

                    <SmoothCollapse open={expanded}>
                      <div className="pl-9 space-y-2 pt-1">
                        <div className="glass-surface rounded-2xl p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[var(--text-secondary)]">
                              {item.category.name} · {period === 'day' ? '近7日趋势' : '本期走势曲线'}
                            </span>
                            <span className={`font-semibold tabular-nums ${getDeltaToneClass(item.deltaAmount, statType)}`}>
                              {useProjectedExpenseCmp && item.projectedAmount !== null
                                ? `预估 ${formatMoney(item.projectedAmount, currency, hide)} · 较上期 ${formatSignedMoney(item.deltaAmount)}`
                                : `上期 ${formatMoney(item.prevAmount, currency, hide)} (${formatSignedMoney(item.deltaAmount)})`}
                            </span>
                          </div>
                          <div className="h-24 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <AreaChart data={item.series} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                                <defs>
                                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor={item.category.color} stopOpacity={0.4} />
                                    <stop offset="95%" stopColor={item.category.color} stopOpacity={0.02} />
                                  </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                                <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                                <YAxis tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                                <Tooltip
                                  formatter={(val) => formatMoney(Number(val ?? 0), currency, hide)}
                                  contentStyle={{
                                    background: 'var(--glass-surface-bg)',
                                    border: '1px solid var(--glass-border)',
                                    borderRadius: '12px',
                                    fontSize: '11px',
                                  }}
                                />
                                <Area
                                  type="monotone"
                                  dataKey="amount"
                                  name={item.category.name}
                                  stroke={item.category.color}
                                  strokeWidth={2}
                                  fill={`url(#${gradId})`}
                                />
                              </AreaChart>
                            </ResponsiveContainer>
                          </div>
                        </div>

                        {item.transactions.slice(0, 4).map((t) => (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] glass-pill px-2.5 py-1.5 rounded-xl"
                          >
                            <MarqueeText
                              text={`${t.date.slice(0, 10)} · ${t.note || item.category.name}`}
                              className="flex-1 min-w-0"
                            />
                            <span className="font-semibold tabular-nums shrink-0">
                              {formatMoney(t.amount, currency, hide)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </SmoothCollapse>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Weekday Consumption Pattern (Mon..Sun) */}
      <div className="glass-card rounded-3xl p-4 space-y-2.5" data-no-tab-swipe="true">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-sm font-bold text-[var(--text-primary)] block">星期消费规律</span>
            <span className="text-[11px] text-[var(--text-muted)]">各星期日均支出（紫=工作日 · 粉=周末）</span>
          </div>
          <span className="glass-pill px-2.5 py-1 rounded-full text-[11px] font-semibold text-[var(--text-secondary)] shrink-0">
            周末均值 {formatMoney(analytics.weekendAvgDaily, currency, hide)}
          </span>
        </div>
        <div className="h-36 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={analytics.weekdayStats} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
              <Tooltip
                formatter={(val) => formatMoney(Number(val ?? 0), currency, hide)}
                contentStyle={{
                  background: 'var(--glass-surface-bg)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '14px',
                  fontSize: '12px',
                  color: 'var(--text-primary)',
                }}
              />
              <Bar dataKey="avgExpense" name="单日均支出" radius={[6, 6, 0, 0]} barSize={22}>
                {analytics.weekdayStats.map((w) => (
                  <Cell
                    key={w.label}
                    fill={w.dayIndex >= 5 ? '#EC4899' : '#8B5CF6'}
                    fillOpacity={w.avgExpense > 0 ? 0.85 : 0.25}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] glass-surface rounded-2xl px-3 py-2">
          <span>
            工作日日均 <strong className="text-[var(--text-primary)] tabular-nums">{formatMoney(analytics.workdayAvgDaily, currency, hide)}</strong>
          </span>
          <span>
            {analytics.weekendAvgDaily > analytics.workdayAvgDaily && analytics.workdayAvgDaily > 0
              ? `周末消费较工作日高 ${Math.round(((analytics.weekendAvgDaily - analytics.workdayAvgDaily) / analytics.workdayAvgDaily) * 100)}%`
              : analytics.workdayAvgDaily > analytics.weekendAvgDaily && analytics.weekendAvgDaily > 0
                ? '工作日消费更频繁'
                : '消费分布较均衡'}
          </span>
        </div>
      </div>

      {/* Tag Breakdown */}
      {analytics.tagBreakdown.length > 0 && (
        <div className="glass-card rounded-3xl p-4 space-y-2.5">
          <div className="text-sm font-bold text-[var(--text-primary)]">自定义标签支出分布</div>
          <div className="flex flex-wrap gap-2">
            {analytics.tagBreakdown.map((tb) => (
              <div
                key={tb.tag.id}
                className="glass-pill px-3 py-1.5 rounded-2xl flex items-center gap-1.5 text-xs"
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: tb.tag.color }}
                />
                <span className="font-medium text-[var(--text-primary)]">#{tb.tag.name}</span>
                <span className="text-[var(--text-secondary)] tabular-nums font-semibold">
                  {formatMoney(tb.amount, currency, hide)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI Smart Consumption Analysis (replaces rule-based persona & deep insights) */}
      <AiInsightsCard
        activePeriod={period}
        activeAnchor={anchor}
        selectedAccountIds={validSelectedAccountIds}
        analytics={analytics}
        cppInsight={cppInsight}
        currency={currency}
        hide={hide}
        onOpenAiConfig={onOpenAiConfig}
      />

      {/* Spending Heatmap Calendar */}
      <div className="glass-card rounded-3xl p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
            <Flame size={15} className="text-rose-500" />
            {heatYear}年{heatMonth + 1}月 消费热力日历
          </div>
          <span className="text-xs text-[var(--text-muted)]">颜色越深消费越高</span>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {heatCells.map((cell) => {
            const exp = heatTotals[cell.dateKey]?.expense || 0;
            const ratio = exp / maxDailyExp;
            let bg = 'rgba(148, 163, 184, 0.14)';
            if (exp > 0) {
              if (ratio < 0.25) bg = 'rgba(129, 140, 248, 0.32)';
              else if (ratio < 0.5) bg = 'rgba(139, 92, 246, 0.54)';
              else if (ratio < 0.78) bg = 'rgba(236, 72, 153, 0.68)';
              else bg = 'rgba(244, 63, 94, 0.88)';
            }
            return (
              <div
                key={cell.dateKey}
                title={`${cell.dateKey}: ${formatMoney(exp, currency, hide)}`}
                className={`h-7 rounded-lg flex items-center justify-center text-xs font-semibold ${
                  !cell.inMonth ? 'opacity-20' : ''
                }`}
                style={{
                  backgroundColor: bg,
                  color: exp > 0 && ratio >= 0.5 ? '#fff' : 'var(--text-secondary)',
                }}
              >
                {cell.day}
              </div>
            );
          })}
        </div>
      </div>

      {/* Top 5 Single Expenses */}
      {analytics.topExpenses.length > 0 && (
        <div className="glass-card rounded-3xl p-4 space-y-2.5">
          <div className="text-sm font-bold text-[var(--text-primary)]">本期单笔支出 Top 5</div>
          <div className="space-y-2">
            {analytics.topExpenses.map((tx, idx) => {
              const cat = catMap.get(tx.categoryId);
              const rowText = tx.note ? `${cat?.name} · ${tx.note}` : cat?.name || '未分类';
              return (
                <div key={tx.id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="w-5 h-5 rounded-full glass-pill flex items-center justify-center text-xs font-bold text-[var(--accent-primary)] shrink-0">
                      {idx + 1}
                    </span>
                    <CategoryIcon
                      icon={cat?.icon || 'MoreHorizontal'}
                      gradient={cat?.gradient}
                      color={cat?.color}
                      size="xs"
                    />
                    <MarqueeText
                      text={rowText}
                      className="font-semibold text-[var(--text-primary)] flex-1 min-w-0"
                    />
                  </div>
                  <span className="font-bold tabular-nums text-[var(--text-primary)] shrink-0">
                    {formatMoney(tx.amount, currency, hide)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ExportAnalyticsModal
        open={showSummaryExport}
        onClose={() => setShowSummaryExport(false)}
        initialPeriod={period}
        initialDate={toLocalDateKey(anchor)}
        initialAccountIds={validSelectedAccountIds}
      />
    </div>
  );
};
