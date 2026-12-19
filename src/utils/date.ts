import type { PeriodType, Transaction } from '../types';

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function toLocalDateTimeInput(d: Date): string {
  return `${toLocalDateKey(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function parseTxDate(dateStr: string): Date {
  // Expected YYYY-MM-DDTHH:mm or YYYY-MM-DD
  if (dateStr.includes('T')) {
    const [datePart, timePart] = dateStr.split('T');
    const [y, m, day] = datePart.split('-').map(Number);
    const [hh, mm] = (timePart || '00:00').split(':').map(Number);
    return new Date(y, (m || 1) - 1, day || 1, hh || 0, mm || 0, 0, 0);
  }
  const [y, m, day] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, day || 1, 0, 0, 0, 0);
}

export function getPeriodRange(period: PeriodType, anchor: Date): { start: Date; end: Date } {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  const d = anchor.getDate();

  if (period === 'day') {
    return {
      start: new Date(y, m, d, 0, 0, 0, 0),
      end: new Date(y, m, d, 23, 59, 59, 999),
    };
  }

  if (period === 'week') {
    const dayOfWeek = anchor.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const start = new Date(y, m, d + diffToMon, 0, 0, 0, 0);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
    return { start, end };
  }

  if (period === 'month') {
    const start = new Date(y, m, 1, 0, 0, 0, 0);
    const end = new Date(y, m + 1, 0, 23, 59, 59, 999);
    return { start, end };
  }

  if (period === 'quarter') {
    const qStartMonth = Math.floor(m / 3) * 3;
    const start = new Date(y, qStartMonth, 1, 0, 0, 0, 0);
    const end = new Date(y, qStartMonth + 3, 0, 23, 59, 59, 999);
    return { start, end };
  }

  // year
  return {
    start: new Date(y, 0, 1, 0, 0, 0, 0),
    end: new Date(y, 11, 31, 23, 59, 59, 999),
  };
}

export function shiftPeriodAnchor(period: PeriodType, anchor: Date, delta: number): Date {
  const next = new Date(anchor);
  if (period === 'day') {
    next.setDate(next.getDate() + delta);
  } else if (period === 'week') {
    next.setDate(next.getDate() + delta * 7);
  } else if (period === 'month') {
    next.setDate(1);
    next.setMonth(next.getMonth() + delta);
  } else if (period === 'quarter') {
    next.setDate(1);
    next.setMonth(next.getMonth() + delta * 3);
  } else {
    next.setFullYear(next.getFullYear() + delta);
  }
  return next;
}

export function formatPeriodLabel(period: PeriodType, anchor: Date): string {
  const y = anchor.getFullYear();
  const m = anchor.getMonth() + 1;
  const d = anchor.getDate();

  if (period === 'day') {
    const todayKey = toLocalDateKey(new Date());
    const anchorKey = toLocalDateKey(anchor);
    if (anchorKey === todayKey) return `今天 · ${m}月${d}日`;
    return `${y}年${m}月${d}日`;
  }

  if (period === 'week') {
    const { start, end } = getPeriodRange('week', anchor);
    return `${start.getMonth() + 1}/${start.getDate()} - ${end.getMonth() + 1}/${end.getDate()}`;
  }

  if (period === 'month') {
    return `${y}年${m}月`;
  }

  if (period === 'quarter') {
    const q = Math.floor(anchor.getMonth() / 3) + 1;
    return `${y}年 Q${q}季度`;
  }

  return `${y}年`;
}

export function isSamePeriodAsToday(period: PeriodType, anchor: Date): boolean {
  const now = new Date();
  const a = getPeriodRange(period, anchor);
  const b = getPeriodRange(period, now);
  return toLocalDateKey(a.start) === toLocalDateKey(b.start);
}

export function formatDayGroupHeader(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const wd = weekdays[target.getDay()];

  if (dateKey === todayKey) return `今天 · ${m}月${d}日 ${wd}`;
  if (dateKey === yesterdayKey) return `昨天 · ${m}月${d}日 ${wd}`;
  if (y === now.getFullYear()) return `${m}月${d}日 ${wd}`;
  return `${y}年${m}月${d}日 ${wd}`;
}

export function getCalendarDaysGrid(year: number, monthIndex: number): Array<{ dateKey: string; day: number; inMonth: boolean }> {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay(); // 0 Sun..6 Sat
  const leadDays = startWeekday === 0 ? 6 : startWeekday - 1; // Monday first

  const gridStart = new Date(year, monthIndex, 1 - leadDays);
  const cells: Array<{ dateKey: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const cur = new Date(gridStart);
    cur.setDate(gridStart.getDate() + i);
    cells.push({
      dateKey: toLocalDateKey(cur),
      day: cur.getDate(),
      inMonth: cur.getMonth() === monthIndex,
    });
  }
  return cells;
}

export function calculateStreak(transactions: Transaction[]): {
  currentStreak: number;
  longestStreak: number;
  totalDays: number;
  recent7Days: Array<{ dateKey: string; label: string; active: boolean }>;
} {
  const daySet = new Set<string>();
  for (const tx of transactions) {
    daySet.add(tx.date.slice(0, 10));
  }

  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  let currentStreak = 0;
  let probe = new Date(now);
  if (!daySet.has(todayKey) && daySet.has(yesterdayKey)) {
    probe = yesterday;
  }
  if (daySet.has(toLocalDateKey(probe))) {
    while (daySet.has(toLocalDateKey(probe))) {
      currentStreak++;
      probe.setDate(probe.getDate() - 1);
    }
  }

  // Longest streak
  const sortedDays = Array.from(daySet).sort();
  let longestStreak = 0;
  let run = 0;
  let prevTime = 0;
  for (const dk of sortedDays) {
    const [y, m, d] = dk.split('-').map(Number);
    const t = new Date(y, m - 1, d).getTime();
    if (prevTime && Math.round((t - prevTime) / 86400000) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevTime = t;
  }

  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  const recent7Days: Array<{ dateKey: string; label: string; active: boolean }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const dk = toLocalDateKey(d);
    recent7Days.push({
      dateKey: dk,
      label: i === 0 ? '今' : weekdays[d.getDay()],
      active: daySet.has(dk),
    });
  }

  return {
    currentStreak,
    longestStreak,
    totalDays: daySet.size,
    recent7Days,
  };
}
