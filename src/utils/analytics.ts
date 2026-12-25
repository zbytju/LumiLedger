import { ACHIEVEMENTS } from '../data/defaults';
import type {
  AchievementStatus,
  AppState,
  Category,
  PeriodType,
  SatisfactionLevel,
  Tag,
  Transaction,
} from '../types';
import {
  calculateStreak,
  getPeriodRange,
  parseTxDate,
  shiftPeriodAnchor,
  toLocalDateKey,
} from './date';

export interface ChartPoint {
  label: string;
  expense: number;
  income: number;
}

export interface CategorySeriesPoint {
  label: string;
  amount: number;
}

export interface CategoryStat {
  category: Category;
  amount: number;
  count: number;
  percentage: number;
  avgPerTx: number;
  avgPerDay: number;
  maxTxAmount: number;
  prevAmount: number;
  projectedAmount: number | null;
  deltaAmount: number;
  deltaPct: number | null;
  series: CategorySeriesPoint[];
  transactions: Transaction[];
}

export interface CategoryMover {
  category: Category;
  currentAmount: number;
  projectedAmount: number | null;
  prevAmount: number;
  deltaAmount: number;
  deltaPct: number | null;
}

export interface MultiPeriodPoint {
  label: string;
  expense: number;
  projectedExpense: number | null;
  income: number;
  balance: number;
  expenseDelta: number | null;
  incomeDelta: number | null;
  expenseGrowthPct: number | null;
  incomeGrowthPct: number | null;
}

export interface CumulativePoint {
  label: string;
  cumExpense: number;
  cumIncome: number;
  cumBalance: number;
}

export interface WeekdayStat {
  dayIndex: number;
  label: string;
  expense: number;
  count: number;
  avgExpense: number;
}

export interface CategoryCurvesData {
  periods: string[];
  categories: Array<{
    id: string;
    name: string;
    color: string;
    icon: string;
    total: number;
  }>;
  rows: Array<Record<string, string | number>>;
}

export interface TagStat {
  tag: Tag;
  amount: number;
  count: number;
}

export interface LatteFactorInsight {
  label: string;
  count: number;
  total: number;
  annualProjection: number;
}

export interface PersonaReport {
  title: string;
  emoji: string;
  summary: string;
  peakWeekday: string;
}

export interface PeriodAnalytics {
  expense: number;
  income: number;
  prevExpense: number;
  prevIncome: number;
  balance: number;
  count: number;
  avgDailyExpense: number;
  avgPerExpenseTx: number;
  avgPerIncomeTx: number;
  medianExpenseTx: number;
  savingsRate: number | null;
  projectedExpense: number | null;
  isProjectedComparison: boolean;
  elapsedDays: number;
  activeSpendDays: number;
  noSpendDays: number;
  totalPeriodDays: number;
  expenseDeltaAmount: number;
  incomeDeltaAmount: number;
  expenseDeltaPct: number | null;
  incomeDeltaPct: number | null;
  chartData: ChartPoint[];
  cumulativeSeries: CumulativePoint[];
  multiPeriodTrend: MultiPeriodPoint[];
  expenseCategoryCurves: CategoryCurvesData;
  incomeCategoryCurves: CategoryCurvesData;
  expenseByCategory: CategoryStat[];
  incomeByCategory: CategoryStat[];
  expenseMovers: { rising: CategoryMover[]; falling: CategoryMover[] };
  incomeMovers: { rising: CategoryMover[]; falling: CategoryMover[] };
  weekdayStats: WeekdayStat[];
  weekendAvgDaily: number;
  workdayAvgDaily: number;
  tagBreakdown: TagStat[];
  topExpenses: Transaction[];
  engelCoefficient: number;
  engelLabel: string;
  satisfactionCounts: Record<SatisfactionLevel, number>;
  worthRate: number | null;
  impulseTotal: number;
  latteFactor: LatteFactorInsight | null;
  persona: PersonaReport;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function calcDeltaPct(current: number, prev: number): number | null {
  if (prev <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - prev) / prev) * 1000) / 10;
}

function formatShortPeriodLabel(period: PeriodType, anchor: Date, refYear: number): string {
  const y = anchor.getFullYear();
  const m = anchor.getMonth() + 1;
  const d = anchor.getDate();
  const yrPrefix = y !== refYear ? `${String(y).slice(2)}/` : '';

  if (period === 'day') return `${yrPrefix}${m}/${d}`;
  if (period === 'week') {
    const { start } = getPeriodRange('week', anchor);
    return `${start.getMonth() + 1}/${start.getDate()}周`;
  }
  if (period === 'month') return `${yrPrefix}${m}月`;
  if (period === 'quarter') {
    const q = Math.floor(anchor.getMonth() / 3) + 1;
    return y !== refYear ? `${String(y).slice(2)}Q${q}` : `Q${q}`;
  }
  return `${y}年`;
}

export function computePeriodAnalytics(
  allTransactions: Transaction[],
  period: PeriodType,
  anchor: Date,
  categories: Category[],
  tags: Tag[],
  activeBookId?: string
): PeriodAnalytics {
  const bookTx = activeBookId
    ? allTransactions.filter((t) => t.bookId === activeBookId)
    : allTransactions;

  const { start, end } = getPeriodRange(period, anchor);
  const prevAnchor = shiftPeriodAnchor(period, anchor, -1);
  const prevRange = getPeriodRange(period, prevAnchor);

  const inRange = (tx: Transaction, s: Date, e: Date) => {
    const dt = parseTxDate(tx.date);
    return dt >= s && dt <= e;
  };

  const currentTx = bookTx.filter((t) => inRange(t, start, end));
  const prevTx = bookTx.filter((t) => inRange(t, prevRange.start, prevRange.end));

  let expense = 0;
  let income = 0;
  for (const t of currentTx) {
    if (t.type === 'expense') expense += t.amount;
    else if (t.type === 'income') income += t.amount;
  }

  let prevExpense = 0;
  let prevIncome = 0;
  for (const t of prevTx) {
    if (t.type === 'expense') prevExpense += t.amount;
    else if (t.type === 'income') prevIncome += t.amount;
  }

  const now = new Date();
  const isOngoingPeriod = now >= start && now <= end;
  const effectiveEnd = isOngoingPeriod ? now : end;
  const startMidnight = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const endMidnight = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
  const effMidnight = new Date(
    effectiveEnd.getFullYear(),
    effectiveEnd.getMonth(),
    effectiveEnd.getDate()
  ).getTime();

  const daysSpan = Math.max(1, Math.round((effMidnight - startMidnight) / 86400000) + 1);
  const totalPeriodDays = Math.max(1, Math.round((endMidnight - startMidnight) / 86400000) + 1);
  const avgDailyExpense = round2(expense / daysSpan);

  // Transaction-level averages, median, savings rate, active spend days
  const expenseAmounts: number[] = [];
  let incomeTxCount = 0;
  const spendDateKeys = new Set<string>();
  for (const t of currentTx) {
    if (t.type === 'expense') {
      expenseAmounts.push(t.amount);
      spendDateKeys.add(t.date.slice(0, 10));
    } else if (t.type === 'income') {
      incomeTxCount++;
    }
  }
  expenseAmounts.sort((a, b) => a - b);
  const avgPerExpenseTx =
    expenseAmounts.length > 0 ? round2(expense / expenseAmounts.length) : 0;
  const avgPerIncomeTx = incomeTxCount > 0 ? round2(income / incomeTxCount) : 0;
  let medianExpenseTx = 0;
  if (expenseAmounts.length > 0) {
    const mid = Math.floor(expenseAmounts.length / 2);
    medianExpenseTx =
      expenseAmounts.length % 2 === 1
        ? round2(expenseAmounts[mid])
        : round2((expenseAmounts[mid - 1] + expenseAmounts[mid]) / 2);
  }
  const savingsRate =
    income > 0 ? Math.round(((income - expense) / income) * 1000) / 10 : null;
  const projectedExpense =
    isOngoingPeriod && period !== 'day'
      ? round2((expense / daysSpan) * totalPeriodDays)
      : null;
  const isProjectedComparison =
    isOngoingPeriod && period !== 'day' && daysSpan < totalPeriodDays;
  const activeSpendDays = spendDateKeys.size;
  const noSpendDays = Math.max(0, daysSpan - activeSpendDays);

  // Time series buckets & cumulative series
  const bucketTpl = createBucketTemplate(currentTx, bookTx, period, anchor, start, end);
  const chartData = bucketizeOverall(bucketTpl);
  let runningExp = 0;
  let runningInc = 0;
  const cumulativeSeries: CumulativePoint[] = chartData.map((pt) => {
    runningExp += pt.expense;
    runningInc += pt.income;
    return {
      label: pt.label,
      cumExpense: round2(runningExp),
      cumIncome: round2(runningInc),
      cumBalance: round2(runningInc - runningExp),
    };
  });

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const fallbackCat: Category = {
    id: 'unknown',
    name: '未分类',
    type: 'expense',
    icon: 'MoreHorizontal',
    color: '#94A3B8',
    gradient: 'linear-gradient(135deg, #94A3B8, #64748B)',
    isCustom: false,
    order: 999,
  };

  const prevCatMapByType = (type: 'expense' | 'income'): Map<string, number> => {
    const map = new Map<string, number>();
    for (const t of prevTx) {
      if (t.type !== type) continue;
      map.set(t.categoryId, (map.get(t.categoryId) || 0) + t.amount);
    }
    return map;
  };

  const prevExpenseCatMap = prevCatMapByType('expense');
  const prevIncomeCatMap = prevCatMapByType('income');

  const buildCatStats = (
    type: 'expense' | 'income',
    totalAmt: number,
    prevCatMap: Map<string, number>
  ): CategoryStat[] => {
    const grouped = new Map<string, Transaction[]>();
    for (const t of currentTx) {
      if (t.type !== type) continue;
      const list = grouped.get(t.categoryId) || [];
      list.push(t);
      grouped.set(t.categoryId, list);
    }
    const stats: CategoryStat[] = [];
    for (const [cid, list] of grouped.entries()) {
      let amt = 0;
      let maxTx = 0;
      for (const x of list) {
        amt += x.amount;
        if (x.amount > maxTx) maxTx = x.amount;
      }
      const prevAmt = round2(prevCatMap.get(cid) || 0);
      const roundedAmt = round2(amt);
      const useProjection = type === 'expense' && isProjectedComparison;
      const projectedAmt = useProjection
        ? round2((amt / daysSpan) * totalPeriodDays)
        : null;
      const compareAmt = projectedAmt !== null ? projectedAmt : roundedAmt;
      const seriesTxs =
        period === 'day'
          ? bookTx.filter((t) => t.type === type && t.categoryId === cid)
          : list;
      stats.push({
        category: catMap.get(cid) || fallbackCat,
        amount: roundedAmt,
        count: list.length,
        percentage: totalAmt > 0 ? Math.round((amt / totalAmt) * 1000) / 10 : 0,
        avgPerTx: round2(amt / list.length),
        avgPerDay: round2(amt / daysSpan),
        maxTxAmount: round2(maxTx),
        prevAmount: prevAmt,
        projectedAmount: projectedAmt,
        deltaAmount: round2(compareAmt - prevAmt),
        deltaPct: calcDeltaPct(compareAmt, prevAmt),
        series: bucketizeCategory(bucketTpl, seriesTxs),
        transactions: [...list].sort((a, b) => b.amount - a.amount),
      });
    }
    return stats.sort((a, b) => b.amount - a.amount);
  };

  const expenseByCategory = buildCatStats('expense', expense, prevExpenseCatMap);
  const incomeByCategory = buildCatStats('income', income, prevIncomeCatMap);

  const buildMovers = (
    stats: CategoryStat[],
    prevCatMap: Map<string, number>,
    type: 'expense' | 'income'
  ): { rising: CategoryMover[]; falling: CategoryMover[] } => {
    const curMap = new Map(stats.map((s) => [s.category.id, s]));
    const allIds = new Set<string>([...curMap.keys(), ...prevCatMap.keys()]);
    const useProjection = type === 'expense' && isProjectedComparison;
    const movers: CategoryMover[] = [];
    for (const cid of allIds) {
      const curStat = curMap.get(cid);
      const curAmt = curStat ? curStat.amount : 0;
      const projectedAmt = useProjection ? (curStat?.projectedAmount ?? 0) : null;
      const compareAmt = projectedAmt !== null ? projectedAmt : curAmt;
      const prevAmt = round2(prevCatMap.get(cid) || 0);
      const deltaAmount = round2(compareAmt - prevAmt);
      if (deltaAmount === 0) continue;
      const resolvedCat =
        curStat?.category || catMap.get(cid) || { ...fallbackCat, type };
      movers.push({
        category: resolvedCat,
        currentAmount: curAmt,
        projectedAmount: projectedAmt,
        prevAmount: prevAmt,
        deltaAmount,
        deltaPct: calcDeltaPct(compareAmt, prevAmt),
      });
    }
    return {
      rising: movers
        .filter((m) => m.deltaAmount > 0)
        .sort((a, b) => b.deltaAmount - a.deltaAmount)
        .slice(0, 3),
      falling: movers
        .filter((m) => m.deltaAmount < 0)
        .sort((a, b) => a.deltaAmount - b.deltaAmount)
        .slice(0, 3),
    };
  };

  const expenseMovers = buildMovers(expenseByCategory, prevExpenseCatMap, 'expense');
  const incomeMovers = buildMovers(incomeByCategory, prevIncomeCatMap, 'income');

  // Multi-period lookback (7 periods -> last 6 points with delta vs preceding period)
  const refYear = anchor.getFullYear();
  const windowAnchors: Array<{
    label: string;
    txs: Transaction[];
    expense: number;
    projectedExpense: number | null;
    income: number;
  }> = [];
  const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  for (let offset = -6; offset <= 0; offset++) {
    const pAnchor = offset === 0 ? anchor : shiftPeriodAnchor(period, anchor, offset);
    const pRange = getPeriodRange(period, pAnchor);
    const pTxs = bookTx.filter((t) => inRange(t, pRange.start, pRange.end));
    let pExp = 0;
    let pInc = 0;
    for (const t of pTxs) {
      if (t.type === 'expense') pExp += t.amount;
      else if (t.type === 'income') pInc += t.amount;
    }
    let pProjectedExp: number | null = null;
    if (period !== 'day' && now >= pRange.start && now <= pRange.end) {
      const pStartMid = new Date(
        pRange.start.getFullYear(),
        pRange.start.getMonth(),
        pRange.start.getDate()
      ).getTime();
      const pEndMid = new Date(
        pRange.end.getFullYear(),
        pRange.end.getMonth(),
        pRange.end.getDate()
      ).getTime();
      const pElapsed = Math.max(1, Math.round((nowMidnight - pStartMid) / 86400000) + 1);
      const pTotal = Math.max(1, Math.round((pEndMid - pStartMid) / 86400000) + 1);
      if (pElapsed < pTotal) {
        pProjectedExp = round2((pExp / pElapsed) * pTotal);
      }
    }
    windowAnchors.push({
      label: formatShortPeriodLabel(period, pAnchor, refYear),
      txs: pTxs,
      expense: round2(pExp),
      projectedExpense: pProjectedExp,
      income: round2(pInc),
    });
  }

  const multiPeriodTrend: MultiPeriodPoint[] = [];
  for (let i = 1; i < windowAnchors.length; i++) {
    const cur = windowAnchors[i];
    const prev = windowAnchors[i - 1];
    const curExpCmp = cur.projectedExpense !== null ? cur.projectedExpense : cur.expense;
    const prevExpCmp = prev.projectedExpense !== null ? prev.projectedExpense : prev.expense;
    multiPeriodTrend.push({
      label: cur.label,
      expense: cur.expense,
      projectedExpense: cur.projectedExpense,
      income: cur.income,
      balance: round2(cur.income - cur.expense),
      expenseDelta: round2(curExpCmp - prevExpCmp),
      incomeDelta: round2(cur.income - prev.income),
      expenseGrowthPct: calcDeltaPct(curExpCmp, prevExpCmp),
      incomeGrowthPct: calcDeltaPct(cur.income, prev.income),
    });
  }

  const recent6Buckets = windowAnchors.slice(1);
  const buildCategoryCurves = (
    type: 'expense' | 'income',
    curStats: CategoryStat[]
  ): CategoryCurvesData => {
    const totalsAcross6 = new Map<string, number>();
    const perBucketCatMap: Array<Map<string, number>> = recent6Buckets.map((b) => {
      const m = new Map<string, number>();
      for (const t of b.txs) {
        if (t.type !== type) continue;
        m.set(t.categoryId, (m.get(t.categoryId) || 0) + t.amount);
        totalsAcross6.set(t.categoryId, (totalsAcross6.get(t.categoryId) || 0) + t.amount);
      }
      return m;
    });

    const selectedIds: string[] = [];
    for (const s of curStats) {
      if (selectedIds.length >= 4) break;
      if (!selectedIds.includes(s.category.id)) selectedIds.push(s.category.id);
    }
    if (selectedIds.length < 4) {
      const sortedAll = Array.from(totalsAcross6.entries()).sort((a, b) => b[1] - a[1]);
      for (const [cid] of sortedAll) {
        if (selectedIds.length >= 4) break;
        if (!selectedIds.includes(cid)) selectedIds.push(cid);
      }
    }

    const curveCats = selectedIds.map((cid) => {
      const cat = catMap.get(cid) || { ...fallbackCat, id: cid, type };
      return {
        id: cid,
        name: cat.name,
        color: cat.color,
        icon: cat.icon,
        total: round2(totalsAcross6.get(cid) || 0),
      };
    });

    const rows = recent6Buckets.map((b, idx) => {
      const row: Record<string, string | number> = { label: b.label };
      const map = perBucketCatMap[idx];
      for (const cc of curveCats) {
        row[cc.id] = round2(map.get(cc.id) || 0);
      }
      return row;
    });

    return {
      periods: recent6Buckets.map((b) => b.label),
      categories: curveCats,
      rows,
    };
  };

  const expenseCategoryCurves = buildCategoryCurves('expense', expenseByCategory);
  const incomeCategoryCurves = buildCategoryCurves('income', incomeByCategory);

  // Weekday consumption pattern (Mon..Sun)
  const weekdayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const weekdayOccurrences = [0, 0, 0, 0, 0, 0, 0];
  for (let ms = startMidnight; ms <= effMidnight; ms += 86400000) {
    const dow = new Date(ms).getDay();
    const idx = dow === 0 ? 6 : dow - 1;
    weekdayOccurrences[idx]++;
  }
  const weekdaySums = [0, 0, 0, 0, 0, 0, 0];
  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
  for (const t of currentTx) {
    if (t.type !== 'expense') continue;
    const dow = parseTxDate(t.date).getDay();
    const idx = dow === 0 ? 6 : dow - 1;
    weekdaySums[idx] += t.amount;
    weekdayCounts[idx]++;
  }
  const weekdayStats: WeekdayStat[] = weekdayNames.map((label, idx) => ({
    dayIndex: idx,
    label,
    expense: round2(weekdaySums[idx]),
    count: weekdayCounts[idx],
    avgExpense: weekdayOccurrences[idx] > 0 ? round2(weekdaySums[idx] / weekdayOccurrences[idx]) : 0,
  }));
  const workdayOcc = weekdayOccurrences.slice(0, 5).reduce((s, x) => s + x, 0);
  const workdayExp = weekdaySums.slice(0, 5).reduce((s, x) => s + x, 0);
  const weekendOcc = weekdayOccurrences[5] + weekdayOccurrences[6];
  const weekendExp = weekdaySums[5] + weekdaySums[6];
  const workdayAvgDaily = workdayOcc > 0 ? round2(workdayExp / workdayOcc) : 0;
  const weekendAvgDaily = weekendOcc > 0 ? round2(weekendExp / weekendOcc) : 0;

  // Tag breakdown
  const tagMap = new Map(tags.map((tg) => [tg.id, tg]));
  const tagAgg = new Map<string, { amount: number; count: number }>();
  for (const t of currentTx) {
    if (t.type !== 'expense') continue;
    for (const tid of t.tagIds) {
      const prev = tagAgg.get(tid) || { amount: 0, count: 0 };
      tagAgg.set(tid, { amount: prev.amount + t.amount, count: prev.count + 1 });
    }
  }
  const tagBreakdown: TagStat[] = Array.from(tagAgg.entries())
    .map(([tid, v]) => {
      const tag = tagMap.get(tid);
      if (!tag) return null;
      return { tag, amount: Math.round(v.amount * 100) / 100, count: v.count };
    })
    .filter((x): x is TagStat => x !== null)
    .sort((a, b) => b.amount - a.amount);

  const topExpenses = currentTx
    .filter((t) => t.type === 'expense')
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  // Engel's Coefficient (Food + Coffee/Beverage categories)
  const foodAmount = currentTx
    .filter((t) => {
      if (t.type !== 'expense') return false;
      const cat = catMap.get(t.categoryId);
      if (!cat) return false;
      return (
        cat.id === 'cat-food' ||
        cat.id === 'cat-coffee' ||
        /餐|吃|饭|食|咖啡|奶茶/.test(cat.name)
      );
    })
    .reduce((s, x) => s + x.amount, 0);

  const engelCoefficient = expense > 0 ? Math.round((foodAmount / expense) * 1000) / 10 : 0;
  let engelLabel = '暂无饮食消费';
  if (expense > 0) {
    if (engelCoefficient < 25) engelLabel = '极简轻食 · 生活精致分配';
    else if (engelCoefficient <= 40) engelLabel = '健康均衡 · 黄金恩格尔区间';
    else if (engelCoefficient <= 55) engelLabel = '烟火吃货 · 美食是最好的治愈';
    else engelLabel = '干饭王者 · 民以食为天';
  }

  // Satisfaction & Impulse
  const satisfactionCounts: Record<SatisfactionLevel, number> = {
    worth: 0,
    good: 0,
    neutral: 0,
    impulse: 0,
    regret: 0,
  };
  let ratedCount = 0;
  let impulseTotal = 0;
  for (const t of currentTx) {
    if (t.type !== 'expense' || !t.satisfaction) continue;
    satisfactionCounts[t.satisfaction]++;
    ratedCount++;
    if (t.satisfaction === 'impulse' || t.satisfaction === 'regret') {
      impulseTotal += t.amount;
    }
  }
  const worthRate =
    ratedCount > 0
      ? Math.round(((satisfactionCounts.worth + satisfactionCounts.good) / ratedCount) * 100)
      : null;

  // Latte Factor (frequent <= 40 small expenses)
  const smallMap = new Map<string, { label: string; count: number; total: number }>();
  for (const t of currentTx) {
    if (t.type !== 'expense' || t.amount > 40) continue;
    const cat = catMap.get(t.categoryId);
    const key = t.categoryId;
    const label = cat ? cat.name : '日常小额';
    const cur = smallMap.get(key) || { label, count: 0, total: 0 };
    cur.count++;
    cur.total += t.amount;
    smallMap.set(key, cur);
  }
  const latteCandidates = Array.from(smallMap.values())
    .filter((x) => x.count >= 3)
    .sort((a, b) => b.total - a.total);
  let latteFactor: LatteFactorInsight | null = null;
  if (latteCandidates.length > 0) {
    const topSmall = latteCandidates[0];
    const scaleToYear = 365 / daysSpan;
    latteFactor = {
      label: topSmall.label,
      count: topSmall.count,
      total: Math.round(topSmall.total * 100) / 100,
      annualProjection: Math.round(topSmall.total * scaleToYear),
    };
  }

  // Persona Report
  const persona = buildPersona(
    currentTx,
    expenseByCategory,
    engelCoefficient,
    worthRate,
    expense
  );

  const expenseCompareBase =
    isProjectedComparison && projectedExpense !== null ? projectedExpense : round2(expense);

  return {
    expense: round2(expense),
    income: round2(income),
    prevExpense: round2(prevExpense),
    prevIncome: round2(prevIncome),
    balance: round2(income - expense),
    count: currentTx.length,
    avgDailyExpense,
    avgPerExpenseTx,
    avgPerIncomeTx,
    medianExpenseTx,
    savingsRate,
    projectedExpense,
    isProjectedComparison,
    elapsedDays: daysSpan,
    activeSpendDays,
    noSpendDays,
    totalPeriodDays,
    expenseDeltaAmount: round2(expenseCompareBase - prevExpense),
    incomeDeltaAmount: round2(income - prevIncome),
    expenseDeltaPct: calcDeltaPct(expenseCompareBase, prevExpense),
    incomeDeltaPct: calcDeltaPct(income, prevIncome),
    chartData,
    cumulativeSeries,
    multiPeriodTrend,
    expenseCategoryCurves,
    incomeCategoryCurves,
    expenseByCategory,
    incomeByCategory,
    expenseMovers,
    incomeMovers,
    weekdayStats,
    weekendAvgDaily,
    workdayAvgDaily,
    tagBreakdown,
    topExpenses,
    engelCoefficient,
    engelLabel,
    satisfactionCounts,
    worthRate,
    impulseTotal: round2(impulseTotal),
    latteFactor,
    persona,
  };
}

interface BucketTemplate {
  labels: string[];
  sourceTxs: Transaction[];
  resolveIdx: (t: Transaction) => number | undefined;
}

function createBucketTemplate(
  txs: Transaction[],
  bookTx: Transaction[],
  period: PeriodType,
  anchor: Date,
  start: Date,
  end: Date
): BucketTemplate {
  if (period === 'day') {
    const labels: string[] = [];
    const keyToIdx = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - i);
      keyToIdx.set(toLocalDateKey(d), labels.length);
      labels.push(`${d.getMonth() + 1}/${d.getDate()}`);
    }
    return {
      labels,
      sourceTxs: bookTx,
      resolveIdx: (t) => keyToIdx.get(t.date.slice(0, 10)),
    };
  }

  if (period === 'week') {
    return {
      labels: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
      sourceTxs: txs,
      resolveIdx: (t) => {
        const day = parseTxDate(t.date).getDay();
        return day === 0 ? 6 : day - 1;
      },
    };
  }

  if (period === 'month') {
    const daysInMonth = end.getDate();
    return {
      labels: Array.from({ length: daysInMonth }, (_, i) => `${i + 1}日`),
      sourceTxs: txs,
      resolveIdx: (t) => Math.min(daysInMonth - 1, Math.max(0, parseTxDate(t.date).getDate() - 1)),
    };
  }

  if (period === 'quarter') {
    const startMonth = start.getMonth();
    return {
      labels: [0, 1, 2].map((offset) => `${startMonth + offset + 1}月`),
      sourceTxs: txs,
      resolveIdx: (t) => Math.min(2, Math.max(0, parseTxDate(t.date).getMonth() - startMonth)),
    };
  }

  // year
  return {
    labels: Array.from({ length: 12 }, (_, i) => `${i + 1}月`),
    sourceTxs: txs,
    resolveIdx: (t) => parseTxDate(t.date).getMonth(),
  };
}

function bucketizeOverall(tpl: BucketTemplate): ChartPoint[] {
  const buckets: ChartPoint[] = tpl.labels.map((label) => ({ label, expense: 0, income: 0 }));
  for (const t of tpl.sourceTxs) {
    const idx = tpl.resolveIdx(t);
    if (idx === undefined || idx < 0 || idx >= buckets.length) continue;
    if (t.type === 'expense') buckets[idx].expense += t.amount;
    else if (t.type === 'income') buckets[idx].income += t.amount;
  }
  return buckets.map((b) => ({
    ...b,
    expense: round2(b.expense),
    income: round2(b.income),
  }));
}

function bucketizeCategory(tpl: BucketTemplate, catTxs: Transaction[]): CategorySeriesPoint[] {
  const amounts = new Array<number>(tpl.labels.length).fill(0);
  for (const t of catTxs) {
    const idx = tpl.resolveIdx(t);
    if (idx === undefined || idx < 0 || idx >= amounts.length) continue;
    amounts[idx] += t.amount;
  }
  return tpl.labels.map((label, i) => ({
    label,
    amount: round2(amounts[i]),
  }));
}

function buildPersona(
  txs: Transaction[],
  expenseByCategory: CategoryStat[],
  engel: number,
  worthRate: number | null,
  totalExpense: number
): PersonaReport {
  const weekdayTotals = [0, 0, 0, 0, 0, 0, 0];
  let weekendSpend = 0;
  for (const t of txs) {
    if (t.type !== 'expense') continue;
    const wd = parseTxDate(t.date).getDay();
    weekdayTotals[wd] += t.amount;
    if (wd === 0 || wd === 6) weekendSpend += t.amount;
  }
  const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  let peakIdx = 0;
  for (let i = 1; i < 7; i++) {
    if (weekdayTotals[i] > weekdayTotals[peakIdx]) peakIdx = i;
  }
  const peakWeekday = totalExpense > 0 ? names[peakIdx] : '暂无';

  if (totalExpense <= 0) {
    return {
      title: '静谧攒钱观察者',
      emoji: '🌙',
      summary: '当前周期暂无支出记录，记上一笔就能解锁你的专属消费画像哦。',
      peakWeekday,
    };
  }

  const topCat = expenseByCategory[0];
  const weekendRatio = weekendSpend / totalExpense;

  if (worthRate !== null && worthRate >= 80) {
    return {
      title: '人间清醒理智派',
      emoji: '💎',
      summary: `超值满意率高达 ${worthRate}%！你的每一笔开销都精准踩在幸福点上，最爱在${peakWeekday}消费。`,
      peakWeekday,
    };
  }
  if (engel >= 45) {
    return {
      title: '城市美食鉴赏家',
      emoji: '🍜',
      summary: `饮食类支出占总支出的 ${engel}%，唯有美食与爱不可辜负，${peakWeekday}是你最常犒劳味蕾的日子。`,
      peakWeekday,
    };
  }
  if (weekendRatio >= 0.42) {
    return {
      title: '周末松弛享乐派',
      emoji: '🎡',
      summary: `周末消费占比 ${Math.round(weekendRatio * 100)}%，工作日专注攒钱，一到周末就尽情释放生活仪式感！`,
      peakWeekday,
    };
  }
  if (topCat && topCat.category.id === 'cat-study') {
    return {
      title: '自我投资成长派',
      emoji: '📚',
      summary: `本期最大支出投向了「${topCat.category.name}」，投资自己永远是最划算的回报。`,
      peakWeekday,
    };
  }
  return {
    title: '均衡流光生活家',
    emoji: '✨',
    summary: `本期 Top1 支出为「${topCat?.category.name || '日常'}」（占 ${topCat?.percentage || 0}%），消费峰值通常出现在${peakWeekday}。`,
    peakWeekday,
  };
}

export function buildMonthlyDailyTotals(
  transactions: Transaction[],
  year: number,
  monthIndex: number,
  activeBookId?: string
): Record<string, { expense: number; income: number }> {
  const map: Record<string, { expense: number; income: number }> = {};
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  for (const t of transactions) {
    if (activeBookId && t.bookId !== activeBookId) continue;
    if (!t.date.startsWith(prefix)) continue;
    const dk = t.date.slice(0, 10);
    if (!map[dk]) map[dk] = { expense: 0, income: 0 };
    if (t.type === 'expense') map[dk].expense += t.amount;
    else if (t.type === 'income') map[dk].income += t.amount;
  }
  return map;
}

export function evaluateAchievements(state: AppState): AchievementStatus[] {
  const txs = state.transactions;
  const streak = calculateStreak(txs);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
  const monthExpense = txs
    .filter((t) => t.type === 'expense' && parseTxDate(t.date) >= monthStart)
    .reduce((s, x) => s + x.amount, 0);

  const weekRange = getPeriodRange('week', now);
  const weekTx = txs.filter((t) => {
    const dt = parseTxDate(t.date);
    return dt >= weekRange.start && dt <= weekRange.end && t.type === 'expense';
  });
  const weekHasImpulse = weekTx.some(
    (t) => t.satisfaction === 'impulse' || t.satisfaction === 'regret'
  );

  const ratedTx = txs.filter((t) => t.type === 'expense' && t.satisfaction);
  const goodTxCount = ratedTx.filter(
    (t) => t.satisfaction === 'worth' || t.satisfaction === 'good'
  ).length;
  const rationalPct = ratedTx.length > 0 ? Math.round((goodTxCount / ratedTx.length) * 100) : 0;

  const taggedCount = txs.filter((t) => t.tagIds.length > 0).length;
  const customCatsCount = state.categories.filter((c) => c.isCustom).length;
  const hasGoalDeposit = state.savingsGoals.some((g) => g.currentAmount > 0);
  const totalSavingsAmount = state.savingsGoals.reduce((s, g) => s + g.currentAmount, 0);
  const hiddenSet = new Set(state.hiddenAchievementIds || []);

  const builtIn: AchievementStatus[] = ACHIEVEMENTS.filter((def) => !hiddenSet.has(def.id)).map((def) => {
    let unlocked = false;
    let progress = 0;
    let progressText = '';

    switch (def.id) {
      case 'ach-first':
        unlocked = txs.length >= 1;
        progress = Math.min(100, txs.length * 100);
        progressText = `${Math.min(1, txs.length)}/1 笔`;
        break;
      case 'ach-streak-7':
        unlocked = streak.longestStreak >= 7;
        progress = Math.min(100, Math.round((streak.longestStreak / 7) * 100));
        progressText = `${Math.min(7, streak.longestStreak)}/7 天`;
        break;
      case 'ach-streak-30':
        unlocked = streak.longestStreak >= 30;
        progress = Math.min(100, Math.round((streak.longestStreak / 30) * 100));
        progressText = `${Math.min(30, streak.longestStreak)}/30 天`;
        break;
      case 'ach-count-100':
        unlocked = txs.length >= 100;
        progress = Math.min(100, txs.length);
        progressText = `${Math.min(100, txs.length)}/100 笔`;
        break;
      case 'ach-budget':
        unlocked = txs.length > 0 && state.budget.totalAmount > 0 && monthExpense <= state.budget.totalAmount;
        progress = unlocked ? 100 : 0;
        progressText = unlocked ? '本月预算内' : '尚未达成';
        break;
      case 'ach-wishlist':
        unlocked = hasGoalDeposit;
        progress = unlocked ? 100 : 0;
        progressText = unlocked ? '已开启攒钱' : '待存入心愿单';
        break;
      case 'ach-rational':
        unlocked = ratedTx.length >= 5 && rationalPct >= 60;
        progress = Math.min(100, rationalPct);
        progressText = ratedTx.length < 5 ? `已评价 ${ratedTx.length}/5 笔` : `满意率 ${rationalPct}%`;
        break;
      case 'ach-no-impulse':
        unlocked = weekTx.length >= 3 && !weekHasImpulse;
        progress = unlocked ? 100 : weekHasImpulse ? 0 : Math.min(90, weekTx.length * 30);
        progressText = weekHasImpulse ? '本周已有冲动消费' : `本周 ${weekTx.length}/3 笔无冲动`;
        break;
      case 'ach-custom-cat':
        unlocked = customCatsCount >= 1;
        progress = unlocked ? 100 : 0;
        progressText = `${customCatsCount}/1 个`;
        break;
      case 'ach-tags':
        unlocked = taggedCount >= 5;
        progress = Math.min(100, Math.round((taggedCount / 5) * 100));
        progressText = `${Math.min(5, taggedCount)}/5 笔`;
        break;
      case 'ach-multi-acc':
        unlocked = state.accounts.length >= 3 || state.books.length >= 2;
        progress = unlocked ? 100 : Math.round((state.accounts.length / 3) * 100);
        progressText = `${state.accounts.length} 账户 · ${state.books.length} 账本`;
        break;
      case 'ach-cloud':
        unlocked = state.settings.hasSyncedCloud || Boolean(state.webdav.lastSyncAt);
        progress = unlocked ? 100 : 0;
        progressText = unlocked ? '已守护' : '待备份/同步';
        break;
      default:
        break;
    }

    void toLocalDateKey;
    return { ...def, unlocked, progress, progressText, isCustom: false };
  });

  const customList: AchievementStatus[] = (state.customAchievements || []).map((ca) => {
    const target = Math.max(1, ca.targetValue || 1);
    let unlocked = false;
    let progress = 0;
    let progressText = '';

    if (ca.mode === 'manual') {
      unlocked = Boolean(ca.manualUnlocked);
      progress = unlocked ? 100 : 0;
      progressText = unlocked ? '手动打卡已达成' : '点击标记达成';
    } else if (ca.mode === 'txCount') {
      unlocked = txs.length >= target;
      progress = Math.min(100, Math.round((txs.length / target) * 100));
      progressText = `${Math.min(target, txs.length)}/${target} 笔`;
    } else if (ca.mode === 'streakDays') {
      unlocked = streak.longestStreak >= target;
      progress = Math.min(100, Math.round((streak.longestStreak / target) * 100));
      progressText = `${Math.min(target, streak.longestStreak)}/${target} 天`;
    } else if (ca.mode === 'savingsTotal') {
      unlocked = totalSavingsAmount >= target;
      progress = Math.min(100, Math.round((totalSavingsAmount / target) * 100));
      progressText = `${Math.round(Math.min(target, totalSavingsAmount))}/${target}`;
    }

    return {
      id: ca.id,
      title: ca.title,
      desc: ca.desc,
      icon: ca.icon,
      color: ca.color,
      unlocked,
      progress,
      progressText,
      isCustom: true,
      mode: ca.mode,
      targetValue: ca.targetValue,
      manualUnlocked: ca.manualUnlocked,
    };
  });

  return [...customList, ...builtIn];
}
