import * as XLSX from 'xlsx';
import type {
  Account,
  AiAnalysisReports,
  AiPeriodReport,
  CurrencyCode,
  PeriodType,
} from '../types';
import { formatSyncDateTime } from './aiClient';
import type { CategoryStat, PeriodAnalytics } from './analytics';
import { formatPeriodLabel, getPeriodRange, pad2, toLocalDateKey } from './date';

export type AnalyticsExportFormat = 'png' | 'pdf' | 'xlsx';

export interface AnalyticsAccountSummary {
  account: Account;
  expense: number;
  income: number;
  count: number;
}

export interface AnalyticsExportAiSection {
  activeReport: AiPeriodReport;
  allReports?: AiAnalysisReports;
  providerLabel?: string;
  model?: string;
  syncedAt?: number;
  accountScope?: string;
}

export interface AnalyticsExportPayload {
  period: PeriodType;
  anchor: Date;
  analytics: PeriodAnalytics;
  bookName: string;
  baseCode: CurrencyCode;
  currencySymbol: string;
  accountScopeDisplay: string;
  isAccountFiltered: boolean;
  accountSubtotals: AnalyticsAccountSummary[];
  aiSection?: AnalyticsExportAiSection;
}

function sanitizeTag(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
}

export function buildAnalyticsExportFilename(
  period: PeriodType,
  anchor: Date,
  ext: AnalyticsExportFormat,
  accountFileTag?: string
): string {
  const cleanTag = accountFileTag ? sanitizeTag(accountFileTag) : '';
  const tagSuffix = cleanTag ? `-${cleanTag}` : '';
  const y = anchor.getFullYear();
  const m = anchor.getMonth() + 1;

  if (period === 'day') {
    return `流光记账-统计汇总-日-${toLocalDateKey(anchor)}${tagSuffix}.${ext}`;
  }
  if (period === 'week') {
    const { start, end } = getPeriodRange('week', anchor);
    return `流光记账-统计汇总-周-${pad2(start.getMonth() + 1)}-${pad2(start.getDate())}至${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}${tagSuffix}.${ext}`;
  }
  if (period === 'month') {
    return `流光记账-统计汇总-月-${y}年${m}月${tagSuffix}.${ext}`;
  }
  if (period === 'quarter') {
    const q = Math.floor(anchor.getMonth() / 3) + 1;
    return `流光记账-统计汇总-季-${y}年Q${q}${tagSuffix}.${ext}`;
  }
  return `流光记账-统计汇总-年-${y}年${tagSuffix}.${ext}`;
}

function fmtAmount(sym: string, val: number): string {
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('zh-CN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return val < 0 ? `-${sym}${formatted}` : `${sym}${formatted}`;
}

function fmtSignedAmount(sym: string, val: number): string {
  const prefix = val > 0 ? '+' : val < 0 ? '-' : '';
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('zh-CN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${prefix}${sym}${formatted}`;
}

function fmtPct(val: number | null): string {
  if (val === null) return '—';
  return `${val > 0 ? '+' : ''}${val}%`;
}

function n2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * 导出纯统计分析汇总 Excel（4 个汇总工作表，不包含任何单笔支出/收入/转账明细）
 */
export function exportAnalyticsWorkbookBase64(payload: AnalyticsExportPayload): string {
  const {
    period,
    anchor,
    analytics,
    bookName,
    baseCode,
    currencySymbol,
    accountScopeDisplay,
    accountSubtotals,
    aiSection,
  } = payload;

  const periodTitle = formatPeriodLabel(period, anchor);
  const generatedAt = toLocalDateKey(new Date());

  // Sheet 1: 核心指标总览
  const overviewRows: Array<Array<string | number>> = [
    [`流光记账 · 统计分析汇总报告`],
    [`账本: ${bookName}`, `统计周期: ${periodTitle}`, `账户范围: ${accountScopeDisplay}`, `导出日期: ${generatedAt}`],
    ['说明: 本表仅包含统计维度汇总分析数据，不含任何单笔收支转账流水明细'],
    [],
    ['核心指标', `数值(${baseCode})`, '说明 / 对比'],
    ['本期总支出', n2(analytics.expense), `上期 ${fmtAmount(currencySymbol, analytics.prevExpense)} · ${analytics.isProjectedComparison ? '预估环比' : '环比'} ${fmtSignedAmount(currencySymbol, analytics.expenseDeltaAmount)} (${fmtPct(analytics.expenseDeltaPct)})`],
    ['本期总收入', n2(analytics.income), `上期 ${fmtAmount(currencySymbol, analytics.prevIncome)} · 环比 ${fmtSignedAmount(currencySymbol, analytics.incomeDeltaAmount)} (${fmtPct(analytics.incomeDeltaPct)})`],
    ['本期结余', n2(analytics.balance), analytics.savingsRate !== null ? `储蓄结余率 ${analytics.savingsRate}%` : '暂无收入记录'],
    ['统计覆盖笔数', analytics.count, `活跃消费 ${analytics.activeSpendDays} 天 · 零消费 ${analytics.noSpendDays} 天 / 周期 ${analytics.totalPeriodDays} 天`],
    ['日均支出', n2(analytics.avgDailyExpense), analytics.projectedExpense !== null ? `按当前日均推算期末总支出约 ${fmtAmount(currencySymbol, analytics.projectedExpense)}` : '已完成周期'],
    ['笔均支出', n2(analytics.avgPerExpenseTx), `支出中位单笔 ${fmtAmount(currencySymbol, analytics.medianExpenseTx)}`],
    ['笔均收入', n2(analytics.avgPerIncomeTx), ''],
    ['恩格尔系数(%)', analytics.engelCoefficient, analytics.engelLabel],
    ['消费值得买率(%)', analytics.worthRate ?? '暂无评价', `冲动消费累计 ${fmtAmount(currencySymbol, analytics.impulseTotal)}`],
    ['消费人格画像', `${analytics.persona.emoji} ${analytics.persona.title}`, `${analytics.persona.summary} · 高频日 ${analytics.persona.peakWeekday}`],
  ];

  if (analytics.latteFactor) {
    overviewRows.push([
      '拿铁因子提醒',
      n2(analytics.latteFactor.total),
      `${analytics.latteFactor.label}小额累计${analytics.latteFactor.count}次 · 年化约 ${fmtAmount(currencySymbol, analytics.latteFactor.annualProjection)}`,
    ]);
  }

  if (aiSection?.activeReport) {
    const ar = aiSection.activeReport;
    overviewRows.push([]);
    overviewRows.push([
      'AI 消费画像',
      `${ar.personaEmoji} ${ar.personaTitle}`,
      `健康评分 ${ar.healthScore} 分 · 模型 ${aiSection.providerLabel || 'AI'}${aiSection.model ? ` (${aiSection.model})` : ''} · 同步于 ${formatSyncDateTime(aiSection.syncedAt)}`,
    ]);
    overviewRows.push(['AI 核心总评', ar.periodLabel, ar.summary]);
  }

  if (accountSubtotals.length > 0) {
    overviewRows.push([]);
    overviewRows.push(['所选账户汇总', `总支出(${baseCode})`, `总收入(${baseCode})`, `净结余(${baseCode})`, '关联笔数']);
    for (const accRow of accountSubtotals) {
      overviewRows.push([
        accRow.account.name,
        n2(accRow.expense),
        n2(accRow.income),
        n2(accRow.income - accRow.expense),
        accRow.count,
      ]);
    }
  }

  // Sheet 2: 分类深度分析
  const catTableHeader = [
    '排名',
    '分类',
    `本期金额(${baseCode})`,
    '占比(%)',
    '笔数',
    `笔均(${baseCode})`,
    `日均(${baseCode})`,
    `单笔最高(${baseCode})`,
    `上期金额(${baseCode})`,
    `环比增额(${baseCode})`,
    '环比增幅(%)',
  ];
  const mapCatRows = (list: CategoryStat[]) =>
    list.map((c, idx) => [
      idx + 1,
      c.category.name,
      n2(c.amount),
      c.percentage,
      c.count,
      n2(c.avgPerTx),
      n2(c.avgPerDay),
      n2(c.maxTxAmount),
      n2(c.prevAmount),
      n2(c.deltaAmount),
      c.deltaPct !== null ? c.deltaPct : '—',
    ]);

  const catRows: Array<Array<string | number>> = [
    [`${periodTitle} · 分类深度汇总（${accountScopeDisplay}）`],
    [],
    ['【支出分类统计】', analytics.isProjectedComparison ? '说明：进行中周期，支出环比按期末预估金额与上期完整周期对比' : ''],
    catTableHeader,
    ...mapCatRows(analytics.expenseByCategory),
    [
      '合计',
      `${analytics.expenseByCategory.length} 个分类`,
      n2(analytics.expense),
      analytics.expense > 0 ? 100 : 0,
      analytics.expenseByCategory.reduce((s, c) => s + c.count, 0),
      n2(analytics.avgPerExpenseTx),
      n2(analytics.avgDailyExpense),
      analytics.expenseByCategory.length > 0
        ? n2(Math.max(...analytics.expenseByCategory.map((c) => c.maxTxAmount)))
        : 0,
      n2(analytics.prevExpense),
      n2(analytics.expenseDeltaAmount),
      analytics.expenseDeltaPct !== null ? analytics.expenseDeltaPct : '—',
    ],
    [],
    ['【收入分类统计】'],
    catTableHeader,
    ...mapCatRows(analytics.incomeByCategory),
    [
      '合计',
      `${analytics.incomeByCategory.length} 个分类`,
      n2(analytics.income),
      analytics.income > 0 ? 100 : 0,
      analytics.incomeByCategory.reduce((s, c) => s + c.count, 0),
      n2(analytics.avgPerIncomeTx),
      '',
      analytics.incomeByCategory.length > 0
        ? n2(Math.max(...analytics.incomeByCategory.map((c) => c.maxTxAmount)))
        : 0,
      n2(analytics.prevIncome),
      n2(analytics.incomeDeltaAmount),
      analytics.incomeDeltaPct !== null ? analytics.incomeDeltaPct : '—',
    ],
    [],
    [
      '【支出分类环比涨跌榜】',
      '分类',
      `上期(${baseCode})`,
      analytics.isProjectedComparison ? `本期预估(${baseCode})` : `本期(${baseCode})`,
      `变动额(${baseCode})`,
      analytics.isProjectedComparison ? '预估环比(%)' : '环比变化(%)',
    ],
    ...analytics.expenseMovers.rising.map((m) => [
      '增长最快',
      m.category.name,
      n2(m.prevAmount),
      n2(analytics.isProjectedComparison && m.projectedAmount !== null ? m.projectedAmount : m.currentAmount),
      n2(m.deltaAmount),
      m.deltaPct !== null ? m.deltaPct : '—',
    ]),
    ...analytics.expenseMovers.falling.map((m) => [
      '缩减最多',
      m.category.name,
      n2(m.prevAmount),
      n2(analytics.isProjectedComparison && m.projectedAmount !== null ? m.projectedAmount : m.currentAmount),
      n2(m.deltaAmount),
      m.deltaPct !== null ? m.deltaPct : '—',
    ]),
  ];

  // Sheet 3: 近6期增长对比
  const multiRows: Array<Array<string | number>> = [
    [`近 6 期收支与增长对比（${accountScopeDisplay}）`],
    [],
    [
      '期次',
      `支出(${baseCode})`,
      `收入(${baseCode})`,
      `结余(${baseCode})`,
      `支出环比增额(${baseCode})`,
      '支出环比增幅(%)',
      `收入环比增额(${baseCode})`,
      '收入环比增幅(%)',
    ],
    ...analytics.multiPeriodTrend.map((pt) => [
      pt.label,
      n2(pt.expense),
      n2(pt.income),
      n2(pt.balance),
      pt.expenseDelta !== null ? n2(pt.expenseDelta) : '—',
      pt.expenseGrowthPct !== null ? pt.expenseGrowthPct : '—',
      pt.incomeDelta !== null ? n2(pt.incomeDelta) : '—',
      pt.incomeGrowthPct !== null ? pt.incomeGrowthPct : '—',
    ]),
  ];

  if (analytics.expenseCategoryCurves.categories.length > 0) {
    multiRows.push([]);
    multiRows.push(['【Top 4 支出分类近 6 期趋势】']);
    multiRows.push([
      '期次',
      ...analytics.expenseCategoryCurves.categories.map((c) => `${c.name}(${baseCode})`),
    ]);
    for (const row of analytics.expenseCategoryCurves.rows) {
      multiRows.push([
        String(row.label || ''),
        ...analytics.expenseCategoryCurves.categories.map((c) => Number(row[c.id] ?? 0)),
      ]);
    }
  }

  // Sheet 4: 走势与星期规律
  const patternRows: Array<Array<string | number>> = [
    [`${periodTitle} · 周期走势与星期消费规律（${accountScopeDisplay}）`],
    [],
    ['【本期时间轴收支与累计走势】'],
    [
      '节点',
      `当期支出(${baseCode})`,
      `当期收入(${baseCode})`,
      `累计支出(${baseCode})`,
      `累计收入(${baseCode})`,
      `累计结余(${baseCode})`,
    ],
    ...analytics.chartData.map((pt, i) => {
      const cum = analytics.cumulativeSeries[i];
      return [
        pt.label,
        n2(pt.expense),
        n2(pt.income),
        cum ? n2(cum.cumExpense) : n2(pt.expense),
        cum ? n2(cum.cumIncome) : n2(pt.income),
        cum ? n2(cum.cumBalance) : n2(pt.income - pt.expense),
      ];
    }),
    [],
    ['【星期消费规律】'],
    ['星期', `总支出(${baseCode})`, '笔数', `单日均支出(${baseCode})`],
    ...analytics.weekdayStats.map((w) => [w.label, n2(w.expense), w.count, n2(w.avgExpense)]),
    ['工作日 vs 周末均值对比', `工作日日均 ${fmtAmount(currencySymbol, analytics.workdayAvgDaily)}`, `周末日均 ${fmtAmount(currencySymbol, analytics.weekendAvgDaily)}`, ''],
  ];

  if (analytics.tagBreakdown.length > 0) {
    patternRows.push([]);
    patternRows.push(['【自定义标签支出汇总】']);
    patternRows.push(['标签', `总支出(${baseCode})`, '笔数', '']);
    for (const tb of analytics.tagBreakdown) {
      patternRows.push([`#${tb.tag.name}`, n2(tb.amount), tb.count, '']);
    }
  }

  const wb = XLSX.utils.book_new();

  const ws1 = XLSX.utils.aoa_to_sheet(overviewRows);
  ws1['!cols'] = [{ wch: 22 }, { wch: 22 }, { wch: 46 }, { wch: 20 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws1, '核心指标总览');

  const ws2 = XLSX.utils.aoa_to_sheet(catRows);
  ws2['!cols'] = [
    { wch: 12 },
    { wch: 16 },
    { wch: 15 },
    { wch: 10 },
    { wch: 8 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, ws2, '分类深度分析');

  const ws3 = XLSX.utils.aoa_to_sheet(multiRows);
  ws3['!cols'] = [
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, ws3, '近6期增长对比');

  const ws4 = XLSX.utils.aoa_to_sheet(patternRows);
  ws4['!cols'] = [{ wch: 24 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 16 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws4, '走势与星期规律');

  if (aiSection) {
    const aiTitle = aiSection.allReports
      ? '流光记账 · AI 大模型月/季/年智能消费分析'
      : `流光记账 · AI 大模型智能消费分析（${aiSection.activeReport.periodLabel}）`;
    const aiRows: Array<Array<string | number>> = [
      [aiTitle],
      [
        `模型: ${aiSection.providerLabel || 'AI'} ${aiSection.model || ''}`.trim(),
        `同步时间: ${formatSyncDateTime(aiSection.syncedAt)}`,
        `分析范围: ${aiSection.accountScope || accountScopeDisplay}`,
      ],
      [],
      ['分析周期', 'AI 消费画像', '健康评分', '维度', '具体分析结论与建议'],
    ];

    const listToExport: AiPeriodReport[] = aiSection.allReports
      ? [aiSection.allReports.month, aiSection.allReports.quarter, aiSection.allReports.year]
      : [aiSection.activeReport];

    for (const rep of listToExport) {
      const personaStr = `${rep.personaEmoji} ${rep.personaTitle}`;
      aiRows.push([rep.periodLabel, personaStr, rep.healthScore, '核心总评', rep.summary]);
      rep.highlights.forEach((h, i) => {
        aiRows.push([rep.periodLabel, '', '', `消费亮点 ${i + 1}`, h]);
      });
      rep.risks.forEach((r, i) => {
        aiRows.push([rep.periodLabel, '', '', `风险/冲动提醒 ${i + 1}`, r]);
      });
      rep.suggestions.forEach((s, i) => {
        aiRows.push([rep.periodLabel, '', '', `省钱建议 ${i + 1}`, s]);
      });
      aiRows.push([]);
    }

    const ws5 = XLSX.utils.aoa_to_sheet(aiRows);
    ws5['!cols'] = [{ wch: 16 }, { wch: 22 }, { wch: 10 }, { wch: 16 }, { wch: 64 }];
    XLSX.utils.book_append_sheet(wb, ws5, 'AI智能分析');
  }

  return XLSX.write(wb, { bookType: 'xlsx', type: 'base64' }) as string;
}

// ---------- Visual Canvas Report (.png) & Pure-TS PDF 1.4 Export (.pdf) ----------

const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif';

function drawRoundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function fillCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 28,
  bg = '#FFFFFF',
  border = '#E2E8F0'
) {
  ctx.save();
  drawRoundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = border;
  ctx.stroke();
  ctx.restore();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + '...').width > maxW) {
    s = s.slice(0, -1);
  }
  return s + '...';
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const clean = text.replace(/\r/g, '').trim();
  if (!clean) return [];
  const paragraphs = clean.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    let cur = '';
    for (const ch of Array.from(para)) {
      const candidate = cur + ch;
      if (cur && ctx.measureText(candidate).width > maxW) {
        lines.push(cur);
        cur = ch;
      } else {
        cur = candidate;
      }
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

function deltaHex(delta: number, isExpense: boolean): string {
  if (delta === 0) return '#64748B';
  const good = isExpense ? delta < 0 : delta > 0;
  return good ? '#059669' : '#E11D48';
}

export function renderAnalyticsReportCanvas(payload: AnalyticsExportPayload): {
  canvas: HTMLCanvasElement;
  sectionBreaks: number[];
} {
  const {
    period,
    anchor,
    analytics,
    bookName,
    currencySymbol: sym,
    accountScopeDisplay,
    isAccountFiltered,
    accountSubtotals,
    aiSection,
  } = payload;

  const W = 1080;
  const PAD = 44;
  const CW = W - PAD * 2;
  const GAP = 24;

  const periodTitle = formatPeriodLabel(period, anchor);
  const generatedAt = toLocalDateKey(new Date());

  const showAccountCard = isAccountFiltered && accountSubtotals.length > 0;
  const accRows = showAccountCard ? Math.ceil(accountSubtotals.length / 2) : 0;

  const displayCats =
    analytics.expenseByCategory.length > 0
      ? analytics.expenseByCategory.slice(0, 8)
      : analytics.incomeByCategory.slice(0, 8);
  const catCardUseExpense = analytics.expenseByCategory.length > 0 || analytics.incomeByCategory.length === 0;

  const hasMovers =
    analytics.expenseMovers.rising.length > 0 || analytics.expenseMovers.falling.length > 0;
  const moverRowsCount = hasMovers
    ? Math.max(1, analytics.expenseMovers.rising.length, analytics.expenseMovers.falling.length)
    : 0;

  // Compute exact section heights upfront
  const hHeader = 224;
  const hOverview = 436;
  const hAccounts = showAccountCard ? 88 + accRows * 88 : 0;
  const hTrend = 380;
  const hCategories =
    displayCats.length === 0 ? 180 : 104 + Math.max(250, displayCats.length * 76);
  const hMovers = hasMovers ? 124 + moverRowsCount * 74 : 0;
  const hWeekday = 356;

  // Pre-measure AI card wrapped text lines if AI conclusions are included
  interface PreparedAiCardLayout {
    summaryLines: string[];
    groups: Array<{
      title: string;
      color: string;
      bg: string;
      numbered?: boolean;
      items: string[][];
      height: number;
    }>;
    cardHeight: number;
  }
  let aiLayout: PreparedAiCardLayout | null = null;
  if (aiSection?.activeReport) {
    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    if (mCtx) {
      const rep = aiSection.activeReport;
      const innerW = CW - 64;
      mCtx.font = `500 18px ${FONT_STACK}`;
      const summaryLines = wrapTextLines(mCtx, rep.summary, innerW - 36);
      const summaryBoxH = 28 + Math.max(1, summaryLines.length) * 28;

      const rawGroups: Array<{
        title: string;
        color: string;
        bg: string;
        numbered?: boolean;
        rows: string[];
      }> = [
        { title: '消费亮点与优势', color: '#059669', bg: '#ECFDF5', rows: rep.highlights },
        { title: '异常变动与冲动提醒', color: '#D97706', bg: '#FFFBEB', rows: rep.risks },
        { title: 'AI 省钱与预算建议', color: '#7C3AED', bg: '#F5F3FF', numbered: true, rows: rep.suggestions },
      ].filter((g) => g.rows.length > 0);

      mCtx.font = `500 17px ${FONT_STACK}`;
      const groups = rawGroups.map((g) => {
        const items = g.rows.map((row) => wrapTextLines(mCtx, row, innerW - 64));
        const textLinesTotal = items.reduce((s, lines) => s + Math.max(1, lines.length), 0);
        const height = 46 + textLinesTotal * 26 + items.length * 8 + 14;
        return {
          title: g.title,
          color: g.color,
          bg: g.bg,
          numbered: g.numbered,
          items,
          height,
        };
      });

      const groupsH = groups.reduce((s, g) => s + g.height + 14, 0);
      // Header (76) + Persona strip (86) + gap (16) + Summary box + gap (16) + groups + bottom pad (20)
      const cardHeight = 76 + 86 + 16 + summaryBoxH + 16 + groupsH + 18;
      aiLayout = { summaryLines, groups, cardHeight };
    }
  }

  const hFooter = 76;

  let totalH = PAD + hHeader + GAP + hOverview + GAP;
  if (showAccountCard) totalH += hAccounts + GAP;
  totalH += hTrend + GAP + hCategories + GAP;
  if (hasMovers) totalH += hMovers + GAP;
  totalH += hWeekday + GAP;
  if (aiLayout) totalH += aiLayout.cardHeight + GAP;
  totalH += hFooter + 20;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  // Page Background
  const bgGrad = ctx.createLinearGradient(0, 0, W, totalH);
  bgGrad.addColorStop(0, '#F5F3FF');
  bgGrad.addColorStop(0.5, '#FAF5FF');
  bgGrad.addColorStop(1, '#FDF2F8');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, totalH);

  const sectionBreaks: number[] = [0];
  let y = PAD;

  // --- Card 0: Header Banner ---
  {
    const hGrad = ctx.createLinearGradient(PAD, y, PAD + CW, y + hHeader);
    hGrad.addColorStop(0, '#7C3AED');
    hGrad.addColorStop(0.55, '#8B5CF6');
    hGrad.addColorStop(1, '#EC4899');
    drawRoundRectPath(ctx, PAD, y, CW, hHeader, 32);
    ctx.fillStyle = hGrad;
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    drawRoundRectPath(ctx, PAD + 36, y + 28, 304, 34, 17);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 18px ${FONT_STACK}`;
    ctx.fillText('仅含分析汇总 · 不含单笔流水明细', PAD + 52, y + 51);

    ctx.font = `800 38px ${FONT_STACK}`;
    ctx.fillText('流光记账 · 统计汇总分析报告', PAD + 36, y + 108);

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `500 22px ${FONT_STACK}`;
    ctx.fillText(`账本：${bookName}    周期：${periodTitle}`, PAD + 36, y + 150);

    const scopeLine = fitText(ctx, `账户范围：${accountScopeDisplay}`, CW - 260);
    ctx.fillText(scopeLine, PAD + 36, y + 188);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `500 20px ${FONT_STACK}`;
    ctx.fillText(`生成于 ${generatedAt}`, PAD + CW - 36, y + 188);
    ctx.textAlign = 'left';

    y += hHeader + GAP;
    sectionBreaks.push(y - GAP / 2);
  }

  // --- Card 1: 核心指标总览 + 深度指标 6 宫格 ---
  {
    fillCard(ctx, PAD, y, CW, hOverview);
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 26px ${FONT_STACK}`;
    ctx.fillText('核心指标总览', PAD + 32, y + 48);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 20px ${FONT_STACK}`;
    ctx.fillText(`共汇总 ${analytics.count} 笔收支记录`, PAD + CW - 32, y + 48);
    ctx.textAlign = 'left';

    // 3 Primary KPI cards
    const kpiW = (CW - 64 - 24) / 3;
    const kpiY = y + 72;
    const kpis = [
      {
        label: '本期总支出',
        value: fmtAmount(sym, analytics.expense),
        sub: `${analytics.isProjectedComparison ? '预估较上期' : '较上期'} ${fmtSignedAmount(sym, analytics.expenseDeltaAmount)} (${fmtPct(analytics.expenseDeltaPct)})`,
        subColor: deltaHex(analytics.expenseDeltaAmount, true),
        bg: '#FAF5FF',
      },
      {
        label: '本期总收入',
        value: fmtAmount(sym, analytics.income),
        sub: `较上期 ${fmtSignedAmount(sym, analytics.incomeDeltaAmount)} (${fmtPct(analytics.incomeDeltaPct)})`,
        subColor: deltaHex(analytics.incomeDeltaAmount, false),
        bg: '#ECFDF5',
      },
      {
        label: '本期结余',
        value: fmtAmount(sym, analytics.balance),
        sub:
          analytics.savingsRate !== null
            ? `储蓄结余率 ${analytics.savingsRate}%`
            : '暂无收入数据',
        subColor: analytics.balance >= 0 ? '#059669' : '#E11D48',
        bg: '#F8FAFC',
      },
    ];

    kpis.forEach((k, idx) => {
      const kx = PAD + 32 + idx * (kpiW + 12);
      fillCard(ctx, kx, kpiY, kpiW, 134, 20, k.bg, '#E2E8F0');
      ctx.fillStyle = '#475569';
      ctx.font = `600 19px ${FONT_STACK}`;
      ctx.fillText(k.label, kx + 18, kpiY + 34);

      ctx.fillStyle = '#0F172A';
      ctx.font = `800 30px ${FONT_STACK}`;
      ctx.fillText(fitText(ctx, k.value, kpiW - 36), kx + 18, kpiY + 78);

      ctx.fillStyle = k.subColor;
      ctx.font = `600 16px ${FONT_STACK}`;
      ctx.fillText(fitText(ctx, k.sub, kpiW - 36), kx + 18, kpiY + 112);
    });

    // 6-tile analytical strip (3x2)
    const miniY0 = kpiY + 150;
    const miniTiles = [
      {
        title: '日均支出',
        main: fmtAmount(sym, analytics.avgDailyExpense),
        sub:
          analytics.projectedExpense !== null
            ? `推算期末约 ${fmtAmount(sym, analytics.projectedExpense)}`
            : `上期总额 ${fmtAmount(sym, analytics.prevExpense)}`,
      },
      {
        title: '笔均支出 & 中位数',
        main: fmtAmount(sym, analytics.avgPerExpenseTx),
        sub: `中位单笔 ${fmtAmount(sym, analytics.medianExpenseTx)}`,
      },
      {
        title: '零消费 & 活跃度',
        main: `${analytics.noSpendDays} 天零消费`,
        sub: `消费 ${analytics.activeSpendDays} 天 / 周期 ${analytics.totalPeriodDays} 天`,
      },
      {
        title: '恩格尔饮食占比',
        main: `${analytics.engelCoefficient}%`,
        sub: analytics.engelLabel,
      },
      {
        title: '消费满意度',
        main: analytics.worthRate !== null ? `值得率 ${analytics.worthRate}%` : '暂无评价',
        sub: `冲动消费 ${fmtAmount(sym, analytics.impulseTotal)}`,
      },
      {
        title: '消费人格画像',
        main: `${analytics.persona.emoji} ${analytics.persona.title}`,
        sub: `高频消费日：${analytics.persona.peakWeekday}`,
      },
    ];

    miniTiles.forEach((mt, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const mx = PAD + 32 + col * (kpiW + 12);
      const my = miniY0 + row * 94;
      fillCard(ctx, mx, my, kpiW, 82, 16, '#F8FAFC', '#E2E8F0');

      ctx.fillStyle = '#64748B';
      ctx.font = `600 16px ${FONT_STACK}`;
      ctx.fillText(mt.title, mx + 16, my + 26);

      ctx.fillStyle = '#0F172A';
      ctx.font = `800 22px ${FONT_STACK}`;
      ctx.fillText(fitText(ctx, mt.main, kpiW - 32), mx + 16, my + 54);

      ctx.fillStyle = '#64748B';
      ctx.font = `500 14px ${FONT_STACK}`;
      ctx.fillText(fitText(ctx, mt.sub, kpiW - 32), mx + 16, my + 74);
    });

    y += hOverview + GAP;
    sectionBreaks.push(y - GAP / 2);
  }

  // --- Card 2 (Optional): 所选账户汇总 ---
  if (showAccountCard) {
    fillCard(ctx, PAD, y, CW, hAccounts);
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText('所选账户汇总', PAD + 32, y + 46);

    const colW = (CW - 64 - 16) / 2;
    accountSubtotals.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const ax = PAD + 32 + col * (colW + 16);
      const ay = y + 68 + row * 88;
      fillCard(ctx, ax, ay, colW, 76, 16, '#F8FAFC', '#E2E8F0');

      ctx.beginPath();
      ctx.arc(ax + 22, ay + 28, 6, 0, Math.PI * 2);
      ctx.fillStyle = item.account.color || '#8B5CF6';
      ctx.fill();

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 20px ${FONT_STACK}`;
      ctx.fillText(fitText(ctx, item.account.name, colW - 150), ax + 38, ay + 35);

      ctx.fillStyle = '#64748B';
      ctx.font = `500 16px ${FONT_STACK}`;
      ctx.fillText(`${item.count} 笔 · 收入 ${fmtAmount(sym, item.income)}`, ax + 18, ay + 61);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 21px ${FONT_STACK}`;
      ctx.fillText(`支 ${fmtAmount(sym, item.expense)}`, ax + colW - 18, ay + 35);
      ctx.textAlign = 'left';
    });

    y += hAccounts + GAP;
    sectionBreaks.push(y - GAP / 2);
  }

  // --- Card 3: 近 6 期收支与增长走势图 ---
  {
    fillCard(ctx, PAD, y, CW, hTrend);
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 25px ${FONT_STACK}`;
    ctx.fillText('近 6 期收支与增长走势对比', PAD + 32, y + 46);

    // Legend
    ctx.fillStyle = '#8B5CF6';
    ctx.fillRect(PAD + CW - 250, y + 32, 18, 6);
    ctx.fillStyle = '#475569';
    ctx.font = `600 17px ${FONT_STACK}`;
    ctx.fillText('支出', PAD + CW - 224, y + 42);

    ctx.fillStyle = '#10B981';
    ctx.fillRect(PAD + CW - 144, y + 32, 18, 6);
    ctx.fillStyle = '#475569';
    ctx.fillText('收入', PAD + CW - 118, y + 42);

    const pts = analytics.multiPeriodTrend;
    const gx = PAD + 92;
    const gy = y + 84;
    const gw = CW - 128;
    const gh = 224;
    const maxVal = Math.max(
      100,
      ...pts.flatMap((p) => [p.expense, p.income])
    );

    // Grid lines
    for (let i = 0; i <= 4; i++) {
      const lineY = gy + (gh * i) / 4;
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(gx, lineY);
      ctx.lineTo(gx + gw, lineY);
      ctx.stroke();
      ctx.setLineDash([]);

      const tickVal = Math.round((maxVal * (4 - i)) / 4);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `500 15px ${FONT_STACK}`;
      ctx.fillText(fmtAmount(sym, tickVal), gx - 10, lineY + 5);
    }
    ctx.textAlign = 'left';

    if (pts.length > 0) {
      const stepX = pts.length > 1 ? gw / (pts.length - 1) : 0;
      const toX = (idx: number) => (pts.length === 1 ? gx + gw / 2 : gx + idx * stepX);
      const toY = (val: number) => gy + gh - (Math.max(0, val) / maxVal) * gh;

      // Income area + line
      ctx.save();
      ctx.beginPath();
      pts.forEach((p, i) => {
        if (i === 0) ctx.moveTo(toX(i), toY(p.income));
        else ctx.lineTo(toX(i), toY(p.income));
      });
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.restore();

      // Expense line
      ctx.save();
      ctx.beginPath();
      pts.forEach((p, i) => {
        if (i === 0) ctx.moveTo(toX(i), toY(p.expense));
        else ctx.lineTo(toX(i), toY(p.expense));
      });
      ctx.strokeStyle = '#8B5CF6';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();

      // Dots & X-axis labels
      pts.forEach((p, i) => {
        const px = toX(i);
        const pyInc = toY(p.income);
        const pyExp = toY(p.expense);

        ctx.beginPath();
        ctx.arc(px, pyInc, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#10B981';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(px, pyExp, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#8B5CF6';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#475569';
        ctx.font = `600 16px ${FONT_STACK}`;
        ctx.fillText(p.label, px, gy + gh + 28);
      });
      ctx.textAlign = 'left';
    }

    y += hTrend + GAP;
    sectionBreaks.push(y - GAP / 2);
  }

  // --- Card 4: 分类构成与深度指标 ---
  {
    fillCard(ctx, PAD, y, CW, hCategories);
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 25px ${FONT_STACK}`;
    ctx.fillText(
      catCardUseExpense ? '支出分类构成与均值增长' : '收入分类构成与均值增长',
      PAD + 32,
      y + 46
    );

    if (displayCats.length === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `500 20px ${FONT_STACK}`;
      ctx.fillText('本期暂无分类统计数据', PAD + CW / 2, y + 118);
      ctx.textAlign = 'left';
    } else {
      // Donut on left
      const cx = PAD + 148;
      const cy = y + 205;
      const outerR = 96;
      const innerR = 58;
      const totalAmt = displayCats.reduce((s, c) => s + c.amount, 0) || 1;
      let startAng = -Math.PI / 2;

      displayCats.forEach((item) => {
        const sliceAng = (item.amount / totalAmt) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, startAng, startAng + sliceAng);
        ctx.arc(cx, cy, innerR, startAng + sliceAng, startAng, true);
        ctx.closePath();
        ctx.fillStyle = item.category.color || '#8B5CF6';
        ctx.fill();
        startAng += sliceAng;
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748B';
      ctx.font = `600 16px ${FONT_STACK}`;
      ctx.fillText(catCardUseExpense ? '总支出' : '总收入', cx, cy - 8);
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 22px ${FONT_STACK}`;
      ctx.fillText(
        fitText(ctx, fmtAmount(sym, catCardUseExpense ? analytics.expense : analytics.income), 108),
        cx,
        cy + 20
      );
      ctx.textAlign = 'left';

      // Ranked category rows on right
      const listX = PAD + 286;
      const listW = CW - 318;
      displayCats.forEach((item, idx) => {
        const ry = y + 82 + idx * 76;

        ctx.beginPath();
        ctx.arc(listX + 8, ry + 14, 7, 0, Math.PI * 2);
        ctx.fillStyle = item.category.color || '#8B5CF6';
        ctx.fill();

        ctx.fillStyle = '#0F172A';
        ctx.font = `700 19px ${FONT_STACK}`;
        const nameLabel = `${item.category.name} (${item.count}笔 · ${item.percentage}%)`;
        ctx.fillText(fitText(ctx, nameLabel, listW - 180), listX + 26, ry + 21);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#0F172A';
        ctx.font = `800 20px ${FONT_STACK}`;
        ctx.fillText(fmtAmount(sym, item.amount), listX + listW, ry + 21);
        ctx.textAlign = 'left';

        // Progress bar
        drawRoundRectPath(ctx, listX + 26, ry + 32, listW - 26, 8, 4);
        ctx.fillStyle = '#F1F5F9';
        ctx.fill();

        const barW = Math.max(6, ((listW - 26) * Math.min(100, item.percentage)) / 100);
        drawRoundRectPath(ctx, listX + 26, ry + 32, barW, 8, 4);
        ctx.fillStyle = item.category.color || '#8B5CF6';
        ctx.fill();

        // Sub-metrics strip: avgPerTx · avgPerDay · maxTx + delta
        ctx.fillStyle = '#64748B';
        ctx.font = `500 15px ${FONT_STACK}`;
        const metricsTxt = `笔均 ${fmtAmount(sym, item.avgPerTx)} · 日均 ${fmtAmount(sym, item.avgPerDay)} · 最高 ${fmtAmount(sym, item.maxTxAmount)}`;
        ctx.fillText(fitText(ctx, metricsTxt, listW - 180), listX + 26, ry + 61);

        ctx.textAlign = 'right';
        const deltaStr =
          item.prevAmount === 0 && item.amount > 0
            ? '本期新增'
            : `${catCardUseExpense && analytics.isProjectedComparison ? '预估环比' : '环比'} ${fmtSignedAmount(sym, item.deltaAmount)} (${fmtPct(item.deltaPct)})`;
        ctx.fillStyle =
          item.prevAmount === 0 && item.amount > 0
            ? '#D97706'
            : deltaHex(item.deltaAmount, catCardUseExpense);
        ctx.font = `600 15px ${FONT_STACK}`;
        ctx.fillText(deltaStr, listX + listW, ry + 61);
        ctx.textAlign = 'left';
      });
    }

    y += hCategories + GAP;
    sectionBreaks.push(y - GAP / 2);
  }

  // --- Card 5 (Optional): 分类环比涨跌榜 ---
  if (hasMovers) {
    fillCard(ctx, PAD, y, CW, hMovers);
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 25px ${FONT_STACK}`;
    ctx.fillText(
      analytics.isProjectedComparison ? '支出分类环比涨跌榜（按期末预估对比上期）' : '支出分类环比涨跌榜',
      PAD + 32,
      y + 46
    );

    const colW = (CW - 64 - 20) / 2;
    const renderMoverCol = (
      title: string,
      titleColor: string,
      list: typeof analytics.expenseMovers.rising,
      colIdx: number
    ) => {
      const cx = PAD + 32 + colIdx * (colW + 20);
      const cy = y + 72;
      fillCard(ctx, cx, cy, colW, hMovers - 98, 20, '#F8FAFC', '#E2E8F0');
      ctx.fillStyle = titleColor;
      ctx.font = `700 19px ${FONT_STACK}`;
      ctx.fillText(title, cx + 20, cy + 34);

      if (list.length === 0) {
        ctx.fillStyle = '#94A3B8';
        ctx.font = `500 16px ${FONT_STACK}`;
        ctx.fillText('本期暂无显著变动', cx + 20, cy + 74);
        return;
      }

      list.forEach((m, i) => {
        const ry = cy + 56 + i * 70;
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 18px ${FONT_STACK}`;
        ctx.fillText(fitText(ctx, m.category.name, colW - 180), cx + 20, ry + 22);

        ctx.fillStyle = '#64748B';
        ctx.font = `500 15px ${FONT_STACK}`;
        ctx.fillText(
          `${fmtAmount(sym, m.prevAmount)} → ${
            analytics.isProjectedComparison && m.projectedAmount !== null
              ? `预估 ${fmtAmount(sym, m.projectedAmount)}`
              : fmtAmount(sym, m.currentAmount)
          }`,
          cx + 20,
          ry + 46
        );

        ctx.textAlign = 'right';
        ctx.fillStyle = deltaHex(m.deltaAmount, true);
        ctx.font = `800 18px ${FONT_STACK}`;
        ctx.fillText(fmtSignedAmount(sym, m.deltaAmount), cx + colW - 20, ry + 22);
        if (m.deltaPct !== null) {
          ctx.font = `600 14px ${FONT_STACK}`;
          ctx.fillText(fmtPct(m.deltaPct), cx + colW - 20, ry + 45);
        }
        ctx.textAlign = 'left';
      });
    };

    renderMoverCol('增长最快', '#E11D48', analytics.expenseMovers.rising, 0);
    renderMoverCol('缩减最多 · 省钱榜', '#059669', analytics.expenseMovers.falling, 1);

    y += hMovers + GAP;
    sectionBreaks.push(y - GAP / 2);
  }

  // --- Card 6: 星期消费规律 ---
  {
    fillCard(ctx, PAD, y, CW, hWeekday);
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 25px ${FONT_STACK}`;
    ctx.fillText('星期消费规律（单日均支出）', PAD + 32, y + 46);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 18px ${FONT_STACK}`;
    ctx.fillText(
      `工作日日均 ${fmtAmount(sym, analytics.workdayAvgDaily)}   ·   周末日均 ${fmtAmount(sym, analytics.weekendAvgDaily)}`,
      PAD + CW - 32,
      y + 46
    );
    ctx.textAlign = 'left';

    const wStats = analytics.weekdayStats;
    const maxW = Math.max(10, ...wStats.map((w) => w.avgExpense));
    const bx0 = PAD + 64;
    const bwArea = CW - 128;
    const by0 = y + 92;
    const bh = 186;
    const slotW = bwArea / 7;
    const barW = 54;

    wStats.forEach((w, idx) => {
      const bx = bx0 + idx * slotW + (slotW - barW) / 2;
      const barH = Math.max(8, (w.avgExpense / maxW) * bh);
      const barY = by0 + bh - barH;
      const isWeekend = w.dayIndex >= 5;

      drawRoundRectPath(ctx, bx, barY, barW, barH, 10);
      ctx.fillStyle =
        w.avgExpense > 0
          ? isWeekend
            ? '#EC4899'
            : '#8B5CF6'
          : '#E2E8F0';
      ctx.fill();

      ctx.textAlign = 'center';
      if (w.avgExpense > 0) {
        ctx.fillStyle = '#334155';
        ctx.font = `600 15px ${FONT_STACK}`;
        ctx.fillText(fmtAmount(sym, w.avgExpense), bx + barW / 2, barY - 10);
      }

      ctx.fillStyle = isWeekend ? '#DB2777' : '#475569';
      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.fillText(w.label, bx + barW / 2, by0 + bh + 32);
    });
    ctx.textAlign = 'left';

    y += hWeekday + GAP;
    sectionBreaks.push(y - GAP / 2);
  }

  // --- Card 7 (Optional): AI 大模型智能消费分析 ---
  if (aiSection?.activeReport && aiLayout) {
    const rep = aiSection.activeReport;
    const innerX = PAD + 32;
    const innerW = CW - 64;
    fillCard(ctx, PAD, y, CW, aiLayout.cardHeight);

    // Header
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 25px ${FONT_STACK}`;
    ctx.fillText(`AI 智能消费分析 · ${rep.periodLabel}`, innerX, y + 46);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 16px ${FONT_STACK}`;
    const metaRight = `${aiSection.providerLabel || 'AI'}${aiSection.model ? ` · ${aiSection.model}` : ''} · 同步于 ${formatSyncDateTime(aiSection.syncedAt)}`;
    ctx.fillText(fitText(ctx, metaRight, 520), PAD + CW - 32, y + 45);
    ctx.textAlign = 'left';

    // Persona + Health Score strip
    let cy = y + 72;
    fillCard(ctx, innerX, cy, innerW, 78, 20, '#F8FAFC', '#E2E8F0');
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText(
      fitText(ctx, `${rep.personaEmoji}  ${rep.personaTitle}`, innerW - 210),
      innerX + 20,
      cy + 48
    );

    const scoreColor =
      rep.healthScore >= 85
        ? '#059669'
        : rep.healthScore >= 70
          ? '#0284C7'
          : rep.healthScore >= 55
            ? '#D97706'
            : '#E11D48';
    const scoreBg =
      rep.healthScore >= 85
        ? '#ECFDF5'
        : rep.healthScore >= 70
          ? '#F0F9FF'
          : rep.healthScore >= 55
            ? '#FFFBEB'
            : '#FFF1F2';
    drawRoundRectPath(ctx, innerX + innerW - 178, cy + 14, 158, 50, 14);
    ctx.fillStyle = scoreBg;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = scoreColor;
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillText(`健康分 ${rep.healthScore}`, innerX + innerW - 99, cy + 47);
    ctx.textAlign = 'left';

    cy += 94;

    // Executive Summary Box
    const summaryBoxH = 28 + Math.max(1, aiLayout.summaryLines.length) * 28;
    fillCard(ctx, innerX, cy, innerW, summaryBoxH, 18, '#FAF5FF', '#E9D5FF');
    ctx.fillStyle = '#1E293B';
    ctx.font = `500 18px ${FONT_STACK}`;
    aiLayout.summaryLines.forEach((line, idx) => {
      ctx.fillText(line, innerX + 18, cy + 32 + idx * 28);
    });

    cy += summaryBoxH + 16;

    // Highlights / Risks / Suggestions groups
    for (const grp of aiLayout.groups) {
      fillCard(ctx, innerX, cy, innerW, grp.height, 18, grp.bg, '#E2E8F0');
      ctx.fillStyle = grp.color;
      ctx.font = `700 19px ${FONT_STACK}`;
      ctx.fillText(grp.title, innerX + 20, cy + 32);

      let iy = cy + 58;
      ctx.font = `500 17px ${FONT_STACK}`;
      grp.items.forEach((lines, idx) => {
        if (grp.numbered) {
          ctx.fillStyle = grp.color;
          ctx.font = `700 16px ${FONT_STACK}`;
          ctx.fillText(`${idx + 1}.`, innerX + 20, iy);
          ctx.font = `500 17px ${FONT_STACK}`;
        } else {
          ctx.beginPath();
          ctx.arc(innerX + 26, iy - 6, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = grp.color;
          ctx.fill();
        }
        ctx.fillStyle = '#334155';
        lines.forEach((ln, li) => {
          ctx.fillText(ln, innerX + 44, iy + li * 26);
        });
        iy += Math.max(1, lines.length) * 26 + 8;
      });

      cy += grp.height + 14;
    }

    y += aiLayout.cardHeight + GAP;
    sectionBreaks.push(y - GAP / 2);
  }

  // --- Footer ---
  {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748B';
    ctx.font = `500 18px ${FONT_STACK}`;
    ctx.fillText(
      '由 流光记账 LumiLedger 生成 · 仅包含统计数据分析汇总（不含单笔流水明细）',
      W / 2,
      y + 34
    );
    ctx.textAlign = 'left';
  }

  return { canvas, sectionBreaks };
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 8192;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function exportAnalyticsPngBase64(payload: AnalyticsExportPayload): string {
  const { canvas } = renderAnalyticsReportCanvas(payload);
  const dataUrl = canvas.toDataURL('image/png');
  return dataUrl.split(',')[1] || '';
}

export interface PdfJpegPage {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

/**
 * 纯 TypeScript 构造标准 PDF 1.4 文档（将高分辨率分析图页嵌入为 /DCTDecode 图片对象）
 */
export function buildPdfFromJpegPages(pages: PdfJpegPage[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('No pages to build PDF');
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let cursor = 0;
  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    cursor += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushStr('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const objOffsets: number[] = [0]; // index = object number (1-based)
  const pageObjIds: number[] = [];
  // Obj 1: Catalog, Obj 2: Pages, then per page i (0..N-1):
  // pageObj = 3 + i*3, contentObj = 4 + i*3, imageObj = 5 + i*3
  for (let i = 0; i < pages.length; i++) {
    pageObjIds.push(3 + i * 3);
  }

  // Obj 1: Catalog
  objOffsets[1] = cursor;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  objOffsets[2] = cursor;
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );

  // Page + Content + Image objects
  const A4_W_PT = 595.28;
  pages.forEach((p, i) => {
    const pageId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const imageId = 5 + i * 3;
    const pageHPt = Math.max(200, Math.round(((A4_W_PT * p.heightPx) / p.widthPx) * 100) / 100);
    const imgName = `Im${i + 1}`;
    const streamCmd = `q\n${A4_W_PT.toFixed(2)} 0 0 ${pageHPt.toFixed(2)} 0 0 cm\n/${imgName} Do\nQ\n`;

    objOffsets[pageId] = cursor;
    pushStr(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W_PT.toFixed(2)} ${pageHPt.toFixed(2)}] /Resources << /XObject << /${imgName} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );

    objOffsets[contentId] = cursor;
    pushStr(
      `${contentId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}endstream\nendobj\n`
    );

    objOffsets[imageId] = cursor;
    pushStr(
      `${imageId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream\nendobj\n');
  });

  const xrefOffset = cursor;
  const totalObjs = 2 + pages.length * 3;
  pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjs; id++) {
    const offStr = String(objOffsets[id]).padStart(10, '0');
    pushStr(`${offStr} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export function exportAnalyticsPdfBase64(payload: AnalyticsExportPayload): string {
  const { canvas, sectionBreaks } = renderAnalyticsReportCanvas(payload);
  const maxSliceH = Math.round(canvas.width * 1.414); // A4 ratio height at 1080px width
  const ranges: Array<{ startY: number; endY: number }> = [];

  let sliceStart = 0;
  let lastValidBreak = 0;

  for (let i = 1; i < sectionBreaks.length; i++) {
    const brk = sectionBreaks[i];
    if (brk - sliceStart <= maxSliceH) {
      lastValidBreak = brk;
    } else {
      if (lastValidBreak > sliceStart) {
        ranges.push({ startY: sliceStart, endY: lastValidBreak });
        sliceStart = lastValidBreak;
        lastValidBreak = brk;
      } else {
        ranges.push({ startY: sliceStart, endY: brk });
        sliceStart = brk;
        lastValidBreak = brk;
      }
    }
  }
  if (sliceStart < canvas.height) {
    ranges.push({ startY: sliceStart, endY: canvas.height });
  }

  const pages: PdfJpegPage[] = ranges.map(({ startY, endY }) => {
    const sliceH = Math.max(100, endY - startY);
    const pCanvas = document.createElement('canvas');
    pCanvas.width = canvas.width;
    pCanvas.height = sliceH;
    const pCtx = pCanvas.getContext('2d');
    if (!pCtx) throw new Error('Page canvas context unavailable');
    pCtx.fillStyle = '#F5F3FF';
    pCtx.fillRect(0, 0, canvas.width, sliceH);
    pCtx.drawImage(canvas, 0, startY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
    const jpegUrl = pCanvas.toDataURL('image/jpeg', 0.92);
    return {
      jpegBytes: dataUrlToBytes(jpegUrl),
      widthPx: canvas.width,
      heightPx: sliceH,
    };
  });

  const pdfBytes = buildPdfFromJpegPages(pages);
  return bytesToBase64(pdfBytes);
}
