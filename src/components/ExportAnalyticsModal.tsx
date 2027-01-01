import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bot,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { PeriodType } from '../types';
import {
  buildAiScopeCacheKey,
  findMatchingCachedAiReport,
  formatAiPeriodLabel,
  formatSyncShortTime,
  type MatchedAiReportResult,
  normalizeAiAccountIds,
} from '../utils/aiClient';
import { computePeriodAnalytics } from '../utils/analytics';
import {
  type AnalyticsAccountSummary,
  type AnalyticsExportAiSection,
  type AnalyticsExportFormat,
  buildAnalyticsExportFilename,
  exportAnalyticsPdfBase64,
  exportAnalyticsPngBase64,
  exportAnalyticsWorkbookBase64,
} from '../utils/analyticsExport';
import { useBackHandler } from '../utils/backStack';
import { formatMoney } from '../utils/calculator';
import {
  buildAccountScopeLabel,
  filterTransactionsByAccounts,
  filterTransactionsByPeriod,
} from '../utils/csv';
import { getBaseCurrencyCode, getCurrencySymbol } from '../utils/currency';
import { parseTxDate, toLocalDateKey } from '../utils/date';
import { saveAndShareBase64File, triggerHaptic } from '../utils/nativeFile';
import { ModalPortal } from './ModalPortal';

interface ExportAnalyticsModalProps {
  open: boolean;
  onClose: () => void;
  initialPeriod?: PeriodType;
  initialDate?: string;
  initialAccountIds?: string[];
}

const FORMAT_OPTIONS: Array<{
  id: AnalyticsExportFormat;
  label: string;
  desc: string;
  mime: string;
}> = [
  {
    id: 'png',
    label: '长图 (.png)',
    desc: '生成高清晰度统计分析长图，适合微信/相册直接保存与分享',
    mime: 'image/png',
  },
  {
    id: 'pdf',
    label: 'PDF (.pdf)',
    desc: '自动按卡片分页排版为标准 A4 PDF 文档，适合打印与归档',
    mime: 'application/pdf',
  },
  {
    id: 'xlsx',
    label: '汇总表 (.xlsx)',
    desc: '导出 4 个分析汇总工作表（核心指标/分类分析/近6期对比/星期规律）',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
];

/**
 * 统计汇总报告导出弹窗：仅导出数据分析结果（不含单笔流水），支持自定义多选账户与图片/PDF/Excel三种格式
 */
export const ExportAnalyticsModal: React.FC<ExportAnalyticsModalProps> = ({
  open,
  onClose,
  initialPeriod = 'month',
  initialDate,
  initialAccountIds,
}) => {
  const { state, updateSettings, showToast, scopedAiLoadingKey, generateScopedAiReport } = useStore();
  const baseCode = getBaseCurrencyCode(state.settings);
  const currencySym = getCurrencySymbol(baseCode);

  const [exportPeriod, setExportPeriod] = useState<PeriodType>(initialPeriod);
  const [exportDate, setExportDate] = useState<string>(
    () => initialDate || toLocalDateKey(new Date())
  );
  const [exportFormat, setExportFormat] = useState<AnalyticsExportFormat>('png');
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>(
    () => initialAccountIds || []
  );
  const [includeAiReport, setIncludeAiReport] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportStage, setExportStage] = useState<'idle' | 'generating_ai' | 'building_file'>('idle');
  const [aiError, setAiError] = useState<string | null>(null);
  const prevOpenRef = useRef(false);

  useBackHandler(open, onClose);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setExportPeriod(initialPeriod);
      setExportDate(initialDate || toLocalDateKey(new Date()));
      setSelectedAccountIds(initialAccountIds ? [...initialAccountIds] : []);
      setAiError(null);
    }
    prevOpenRef.current = open;
  }, [open, initialPeriod, initialDate, initialAccountIds]);

  useEffect(() => {
    setAiError(null);
  }, [exportPeriod, exportDate, selectedAccountIds]);

  const validSelectedAccountIds = useMemo(
    () => selectedAccountIds.filter((id) => state.accounts.some((a) => a.id === id)),
    [selectedAccountIds, state.accounts]
  );
  const selectedAccountSet = useMemo(
    () => new Set(validSelectedAccountIds),
    [validSelectedAccountIds]
  );
  const isAccountFiltered = validSelectedAccountIds.length > 0;

  const exportAnchor = useMemo(
    () => parseTxDate(exportDate || toLocalDateKey(new Date())),
    [exportDate]
  );

  const periodAllTx = useMemo(
    () =>
      filterTransactionsByPeriod(
        state.transactions,
        exportPeriod,
        exportAnchor,
        state.settings.activeBookId
      ),
    [state.transactions, exportPeriod, exportAnchor, state.settings.activeBookId]
  );

  const { perAccountCounts, allAccountStats } = useMemo(() => {
    const counts = new Map<string, number>();
    const totals = new Map<string, { expense: number; income: number; count: number }>();
    for (const acc of state.accounts) {
      totals.set(acc.id, { expense: 0, income: 0, count: 0 });
    }
    for (const t of periodAllTx) {
      counts.set(t.accountId, (counts.get(t.accountId) || 0) + 1);
      const entry = totals.get(t.accountId);
      if (entry) {
        entry.count += 1;
        if (t.type === 'expense') entry.expense += t.amount;
        else if (t.type === 'income') entry.income += t.amount;
      }
      if (t.type === 'transfer' && t.toAccountId && t.toAccountId !== t.accountId) {
        counts.set(t.toAccountId, (counts.get(t.toAccountId) || 0) + 1);
        const toEntry = totals.get(t.toAccountId);
        if (toEntry) toEntry.count += 1;
      }
    }
    return { perAccountCounts: counts, allAccountStats: totals };
  }, [periodAllTx, state.accounts]);

  const scopedTransactions = useMemo(
    () => filterTransactionsByAccounts(state.transactions, validSelectedAccountIds),
    [state.transactions, validSelectedAccountIds]
  );

  const analytics = useMemo(
    () =>
      computePeriodAnalytics(
        scopedTransactions,
        exportPeriod,
        exportAnchor,
        state.categories,
        state.tags,
        state.settings.activeBookId
      ),
    [
      scopedTransactions,
      exportPeriod,
      exportAnchor,
      state.categories,
      state.tags,
      state.settings.activeBookId,
    ]
  );

  const accountScope = useMemo(
    () => buildAccountScopeLabel(validSelectedAccountIds, state.accounts),
    [validSelectedAccountIds, state.accounts]
  );

  const accountSubtotals = useMemo<AnalyticsAccountSummary[]>(() => {
    const list = isAccountFiltered
      ? state.accounts.filter((a) => selectedAccountSet.has(a.id))
      : state.accounts;
    return list
      .map((acc) => {
        const s = allAccountStats.get(acc.id) || { expense: 0, income: 0, count: 0 };
        return {
          account: acc,
          expense: Math.round(s.expense * 100) / 100,
          income: Math.round(s.income * 100) / 100,
          count: s.count,
        };
      })
      .filter((x) => isAccountFiltered || x.count > 0);
  }, [isAccountFiltered, state.accounts, selectedAccountSet, allAccountStats]);

  const aiReports = state.aiAnalysis?.reports;
  const sortedSelectedAccountIds = useMemo(
    () => normalizeAiAccountIds(validSelectedAccountIds, state.accounts),
    [validSelectedAccountIds, state.accounts]
  );
  const targetPeriodLabel = useMemo(
    () => formatAiPeriodLabel(exportPeriod, exportAnchor),
    [exportPeriod, exportAnchor]
  );
  const targetCacheKey = useMemo(
    () =>
      buildAiScopeCacheKey(
        state.settings.activeBookId,
        exportPeriod,
        exportAnchor,
        sortedSelectedAccountIds
      ),
    [state.settings.activeBookId, exportPeriod, exportAnchor, sortedSelectedAccountIds]
  );
  const matchedAi = useMemo(
    () =>
      findMatchingCachedAiReport(state.aiAnalysis, {
        bookId: state.settings.activeBookId,
        period: exportPeriod,
        anchor: exportAnchor,
        accountIds: sortedSelectedAccountIds,
        accountScopeDisplay: accountScope.display,
      }),
    [
      state.aiAnalysis,
      state.settings.activeBookId,
      exportPeriod,
      exportAnchor,
      sortedSelectedAccountIds,
      accountScope.display,
    ]
  );
  const isAiConfigured = Boolean(state.aiConfig?.enabled && state.aiConfig?.apiKey.trim());
  const canAttachAi = Boolean(matchedAi || isAiConfigured);
  const isGeneratingTargetAi = scopedAiLoadingKey === targetCacheKey;

  const toggleAccount = (accId: string) => {
    triggerHaptic('light');
    setSelectedAccountIds((prev) =>
      prev.includes(accId) ? prev.filter((id) => id !== accId) : [...prev, accId]
    );
  };

  const handleManualGenerateAi = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (exporting || isGeneratingTargetAi || !isAiConfigured) return;
    triggerHaptic('light');
    setAiError(null);
    const res = await generateScopedAiReport({
      period: exportPeriod,
      anchor: exportAnchor,
      accountIds: sortedSelectedAccountIds,
      force: true,
      silent: false,
    });
    if (!res.ok) {
      setAiError(res.error || 'AI 分析生成失败');
    } else {
      setIncludeAiReport(true);
    }
  };

  const handleExport = async () => {
    if (exporting) return;
    const hasAnyMultiData = analytics.multiPeriodTrend.some((m) => m.expense > 0 || m.income > 0);
    if (analytics.count === 0 && !hasAnyMultiData) {
      showToast('所选周期与账户暂无可分析的统计数据', 'warning');
      return;
    }

    const activeBook = state.books.find((b) => b.id === state.settings.activeBookId);
    const fmtMeta = FORMAT_OPTIONS.find((f) => f.id === exportFormat) || FORMAT_OPTIONS[0];
    setExporting(true);
    setAiError(null);
    try {
      let resolvedAi: MatchedAiReportResult | null = matchedAi;
      if (includeAiReport && canAttachAi && !resolvedAi && isAiConfigured) {
        setExportStage('generating_ai');
        const res = await generateScopedAiReport({
          period: exportPeriod,
          anchor: exportAnchor,
          accountIds: sortedSelectedAccountIds,
          force: true,
          silent: true,
        });
        if (!res.ok || !res.entry) {
          const msg = res.error || 'AI 分析生成失败，可重试或关闭 AI 结论后直接导出';
          setAiError(msg);
          showToast(`AI 分析生成失败：${msg}`, 'warning');
          return;
        }
        resolvedAi = {
          report: res.entry.report,
          providerLabel: res.entry.providerLabel,
          model: res.entry.model,
          syncedAt: res.entry.syncedAt,
          accountScope: res.entry.accountScope,
          source: 'scoped',
          cacheKey: res.entry.cacheKey,
        };
      }

      setExportStage('building_file');
      const aiSection: AnalyticsExportAiSection | undefined =
        includeAiReport && resolvedAi
          ? {
              activeReport: resolvedAi.report,
              allReports: resolvedAi.source === 'daily' ? aiReports : undefined,
              providerLabel: resolvedAi.providerLabel,
              model: resolvedAi.model,
              syncedAt: resolvedAi.syncedAt,
              accountScope: resolvedAi.accountScope || accountScope.display,
            }
          : undefined;

      const payload = {
        period: exportPeriod,
        anchor: exportAnchor,
        analytics,
        bookName: activeBook?.name || '日常账本',
        baseCode,
        currencySymbol: currencySym,
        accountScopeDisplay: accountScope.display,
        isAccountFiltered,
        accountSubtotals,
        aiSection,
      };
      const filename = buildAnalyticsExportFilename(
        exportPeriod,
        exportAnchor,
        exportFormat,
        accountScope.fileTag
      );

      let base64Data = '';
      if (exportFormat === 'png') {
        base64Data = exportAnalyticsPngBase64(payload);
      } else if (exportFormat === 'pdf') {
        base64Data = exportAnalyticsPdfBase64(payload);
      } else {
        base64Data = exportAnalyticsWorkbookBase64(payload);
      }

      await saveAndShareBase64File(filename, base64Data, fmtMeta.mime);
      updateSettings({ hasSyncedCloud: true });
      onClose();
      showToast(`已导出统计汇总「${filename}」📊`, 'success');
    } catch (e) {
      showToast(`导出统计汇总失败: ${String(e)}`, 'warning');
    } finally {
      setExporting(false);
      setExportStage('idle');
    }
  };

  const activeFmtDesc = FORMAT_OPTIONS.find((f) => f.id === exportFormat)?.desc || '';

  return (
    <ModalPortal open={open} onClose={onClose}>
      <div className="w-full max-w-sm glass-sheet rounded-3xl p-4 space-y-3 max-h-[85vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <BarChart3 size={17} className="text-[var(--accent-primary)] shrink-0" />
              <h3 className="text-base font-bold text-[var(--text-primary)]">导出统计汇总报告</h3>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              仅含统计分析结果与图表汇总 · 不含单笔流水明细
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭统计汇总导出弹窗">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[var(--text-secondary)]">统计周期</div>
          <div className="grid grid-cols-5 gap-1.5">
            {(
              [
                { id: 'day', label: '日' },
                { id: 'week', label: '周' },
                { id: 'month', label: '月' },
                { id: 'quarter', label: '季' },
                { id: 'year', label: '年' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setExportPeriod(p.id)}
                className={`py-1.5 rounded-xl text-xs font-semibold spring-press ${
                  exportPeriod === p.id
                    ? 'accent-btn'
                    : 'glass-surface text-[var(--text-secondary)]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--text-secondary)] font-semibold shrink-0">所在参考日期</span>
          <input
            type="date"
            value={exportDate}
            onChange={(e) => setExportDate(e.target.value)}
            className="glass-input flex-1 rounded-xl px-2.5 py-1.5 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Wallet size={13} className="text-[var(--accent-primary)] shrink-0" />
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                统计账户（可多选）
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                  isAccountFiltered
                    ? 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                    : 'glass-pill text-[var(--text-muted)]'
                }`}
              >
                {isAccountFiltered ? `已选 ${validSelectedAccountIds.length} 个` : '全部账户'}
              </span>
            </div>
            {isAccountFiltered && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setSelectedAccountIds([]);
                }}
                className="glass-pill px-2 py-0.5 rounded-full text-[11px] font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 shrink-0 spring-press"
              >
                <RotateCcw size={10} />
                <span>重置全部</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto py-0.5">
            <button
              type="button"
              aria-pressed={!isAccountFiltered}
              onClick={() => {
                triggerHaptic('light');
                setSelectedAccountIds([]);
              }}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 spring-press ${
                !isAccountFiltered ? 'accent-btn' : 'glass-surface text-[var(--text-secondary)]'
              }`}
            >
              全部账户 ({state.accounts.length}个)
            </button>
            {state.accounts.map((acc) => {
              const selected = selectedAccountSet.has(acc.id);
              const count = perAccountCounts.get(acc.id) || 0;
              return (
                <button
                  key={acc.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleAccount(acc.id)}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 spring-press ${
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
                  {count > 0 && (
                    <span className={`text-[10px] ${selected ? 'opacity-90' : 'text-[var(--text-muted)]'}`}>
                      ({count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[var(--text-secondary)]">导出格式</div>
          <div className="grid grid-cols-3 gap-1.5">
            {FORMAT_OPTIONS.map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => setExportFormat(fmt.id)}
                className={`py-2 px-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 spring-press ${
                  exportFormat === fmt.id
                    ? 'accent-btn'
                    : 'glass-surface text-[var(--text-secondary)]'
                }`}
              >
                {fmt.id === 'png' ? (
                  <ImageIcon size={13} />
                ) : fmt.id === 'pdf' ? (
                  <FileText size={13} />
                ) : (
                  <FileSpreadsheet size={13} />
                )}
                <span>{fmt.label}</span>
              </button>
            ))}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] leading-snug">{activeFmtDesc}</div>
        </div>

        {canAttachAi && (
          <div className="space-y-1.5">
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                triggerHaptic('light');
                setIncludeAiReport((v) => !v);
                setAiError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIncludeAiReport((v) => !v);
                  setAiError(null);
                }
              }}
              className={`w-full rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2 text-left spring-press border cursor-pointer ${
                includeAiReport
                  ? 'bg-[var(--accent-primary)]/10 border-[var(--accent-primary)]/25'
                  : 'glass-surface border-transparent'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Bot
                  size={15}
                  className={
                    includeAiReport
                      ? 'text-[var(--accent-primary)] shrink-0'
                      : 'text-[var(--text-muted)] shrink-0'
                  }
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    写入 AI 大模型分析结论
                  </div>
                  {matchedAi ? (
                    <div className="text-[10px] text-[var(--text-muted)] truncate">
                      已匹配 {matchedAi.report.periodLabel} · {matchedAi.providerLabel || 'AI'}
                      {matchedAi.syncedAt
                        ? ` · 同步于 ${formatSyncShortTime(matchedAi.syncedAt)}`
                        : ''}
                    </div>
                  ) : (
                    <div className="text-[10px] text-[var(--text-muted)] leading-snug">
                      暂无「{targetPeriodLabel}」匹配缓存，开启后将按当前周期与所选账户实时生成
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {isAiConfigured && (
                  <button
                    type="button"
                    disabled={exporting || isGeneratingTargetAi}
                    onClick={(e) => void handleManualGenerateAi(e)}
                    title={matchedAi ? '重新生成当前范围 AI 分析' : '立即生成当前范围 AI 分析'}
                    aria-label={matchedAi ? '重新生成当前范围 AI 分析' : '立即生成当前范围 AI 分析'}
                    className="glass-pill px-2 py-0.5 rounded-full text-[10px] font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 spring-press disabled:opacity-50"
                  >
                    {matchedAi ? (
                      <RefreshCw size={10} className={isGeneratingTargetAi ? 'animate-spin' : ''} />
                    ) : (
                      <Sparkles size={10} className={isGeneratingTargetAi ? 'animate-pulse' : ''} />
                    )}
                    <span>{isGeneratingTargetAi ? '生成中' : matchedAi ? '刷新' : '先生成'}</span>
                  </button>
                )}
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    includeAiReport
                      ? 'accent-btn'
                      : 'glass-pill text-[var(--text-muted)]'
                  }`}
                >
                  {includeAiReport ? (matchedAi ? '已包含' : '导出生成') : '不含'}
                </span>
              </div>
            </div>
            {aiError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-2.5 py-1.5 text-[11px] text-rose-600 flex items-center justify-between gap-2">
                <span className="leading-snug flex-1">{aiError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setIncludeAiReport(false);
                    setAiError(null);
                  }}
                  className="px-2 py-0.5 rounded-lg bg-rose-500 text-white text-[10px] font-bold shrink-0"
                >
                  不含 AI
                </button>
              </div>
            )}
          </div>
        )}

        <div className="glass-surface rounded-2xl p-3 text-xs space-y-1">
          <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
            <span className="shrink-0">账户范围</span>
            <b className="text-[var(--text-primary)] truncate text-right">{accountScope.display}</b>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>纳入分析笔数</span>
            <b className="text-[var(--text-primary)] tabular-nums">
              {analytics.count} 笔（不导出明细）
            </b>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>总支出 / 日均</span>
            <b className="text-[var(--text-primary)] tabular-nums">
              {formatMoney(analytics.expense, state.settings.currency)} /{' '}
              {formatMoney(analytics.avgDailyExpense, state.settings.currency)}
            </b>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>总收入 / 结余</span>
            <b className="text-emerald-600 tabular-nums">
              {formatMoney(analytics.income, state.settings.currency)} /{' '}
              {formatMoney(analytics.balance, state.settings.currency)}
            </b>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>分类维度</span>
            <b className="text-[var(--text-primary)] tabular-nums">
              支出 {analytics.expenseByCategory.length} 类 · 收入 {analytics.incomeByCategory.length} 类
            </b>
          </div>
        </div>

        <button
          type="button"
          disabled={exporting || isGeneratingTargetAi}
          onClick={() => void handleExport()}
          className="w-full accent-btn py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 spring-press disabled:opacity-60"
        >
          <Download size={15} />
          <span>
            {exportStage === 'generating_ai'
              ? `正在生成 ${targetPeriodLabel} AI 分析...`
              : exporting
                ? '正在生成报告...'
                : '立即导出汇总报告'}
          </span>
        </button>
      </div>
    </ModalPortal>
  );
};
