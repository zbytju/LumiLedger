import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Cpu,
  Lightbulb,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldAlert,
  Sparkles,
  Star,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { createDefaultAiAnalysis, createDefaultAiConfig, SATISFACTION_META } from '../data/defaults';
import type { AiAnalysisPeriodKey, AiPeriodReport, PeriodType, SatisfactionLevel } from '../types';
import type { PeriodAnalytics } from '../utils/analytics';
import {
  buildAiScopeCacheKey,
  findMatchingCachedAiReport,
  formatAiPeriodLabel,
  formatSyncDateTime,
  formatSyncShortTime,
  getAiProviderPreset,
  normalizeAiAccountIds,
  resolveDailyAiAccountIds,
} from '../utils/aiClient';
import { formatMoney } from '../utils/calculator';
import type { CppPeriodAnalytics } from '../utils/cppEngine';
import { buildAccountScopeLabel } from '../utils/csv';
import { isSamePeriodAsToday } from '../utils/date';
import { triggerHaptic } from '../utils/nativeFile';
import { MarqueeText } from './MarqueeText';
import { SmoothCollapse } from './SmoothCollapse';

interface AiInsightsCardProps {
  activePeriod: PeriodType;
  activeAnchor: Date;
  selectedAccountIds: string[];
  analytics: PeriodAnalytics;
  cppInsight: CppPeriodAnalytics | null;
  currency: string;
  hide: boolean;
  onOpenAiConfig?: () => void;
}

const AI_PERIOD_TABS: Array<{ id: AiAnalysisPeriodKey; label: string }> = [
  { id: 'month', label: '本月' },
  { id: 'quarter', label: '本季' },
  { id: 'year', label: '本年' },
];

function getScoreBadgeTone(score: number): { text: string; bg: string; label: string } {
  if (score >= 85) {
    return { text: 'text-emerald-600', bg: 'bg-emerald-500/15', label: '健康优秀' };
  }
  if (score >= 70) {
    return { text: 'text-sky-600', bg: 'bg-sky-500/15', label: '整体稳健' };
  }
  if (score >= 55) {
    return { text: 'text-amber-600', bg: 'bg-amber-500/15', label: '需适度控制' };
  }
  return { text: 'text-rose-600', bg: 'bg-rose-500/15', label: '支出预警' };
}

export const AiInsightsCard: React.FC<AiInsightsCardProps> = ({
  activePeriod,
  activeAnchor,
  selectedAccountIds,
  analytics,
  cppInsight,
  currency,
  hide,
  onOpenAiConfig,
}) => {
  const {
    state,
    aiSyncing,
    scopedAiLoadingKey,
    syncAiAnalysis,
    generateScopedAiReport,
    updateAiConfig,
    showToast,
  } = useStore();
  const aiConfig = state.aiConfig || createDefaultAiConfig();
  const aiAnalysis = state.aiAnalysis || createDefaultAiAnalysis();

  const [customAiAccountIds, setCustomAiAccountIds] = useState<string[] | null>(null);
  const [showAccountPicker, setShowAccountPicker] = useState(false);

  const statsSelectedAccountIds = useMemo(
    () => normalizeAiAccountIds(selectedAccountIds, state.accounts),
    [selectedAccountIds, state.accounts]
  );
  const statsSelectedKey = useMemo(
    () => statsSelectedAccountIds.join(','),
    [statsSelectedAccountIds]
  );

  // When user changes the top StatsPage account filter, follow it automatically
  useEffect(() => {
    setCustomAiAccountIds(null);
  }, [statsSelectedKey]);

  const defaultAiAccountIds = useMemo(
    () => resolveDailyAiAccountIds(state),
    [state]
  );
  const sortedSelectedAccountIds = useMemo(() => {
    if (customAiAccountIds !== null) {
      return normalizeAiAccountIds(customAiAccountIds, state.accounts);
    }
    if (statsSelectedAccountIds.length > 0) {
      return statsSelectedAccountIds;
    }
    return defaultAiAccountIds;
  }, [customAiAccountIds, statsSelectedAccountIds, defaultAiAccountIds, state.accounts]);
  const selectedAccountSet = useMemo(
    () => new Set(sortedSelectedAccountIds),
    [sortedSelectedAccountIds]
  );
  const accountScopeInfo = useMemo(
    () => buildAccountScopeLabel(sortedSelectedAccountIds, state.accounts),
    [sortedSelectedAccountIds, state.accounts]
  );
  const currentPeriodLabel = useMemo(
    () => formatAiPeriodLabel(activePeriod, activeAnchor),
    [activePeriod, activeAnchor]
  );
  const currentCacheKey = useMemo(
    () =>
      buildAiScopeCacheKey(
        state.settings.activeBookId,
        activePeriod,
        activeAnchor,
        sortedSelectedAccountIds
      ),
    [state.settings.activeBookId, activePeriod, activeAnchor, sortedSelectedAccountIds]
  );
  const isSameAccountAsDefault = useMemo(
    () =>
      sortedSelectedAccountIds.length === defaultAiAccountIds.length &&
      sortedSelectedAccountIds.every((id, idx) => id === defaultAiAccountIds[idx]),
    [sortedSelectedAccountIds, defaultAiAccountIds]
  );
  const isDefaultTodayScope = useMemo(() => {
    if (customAiAccountIds !== null) return false;
    const isMainPeriod =
      activePeriod === 'month' || activePeriod === 'quarter' || activePeriod === 'year';
    if (!isMainPeriod || !isSamePeriodAsToday(activePeriod, activeAnchor)) return false;
    return isSameAccountAsDefault;
  }, [customAiAccountIds, activePeriod, activeAnchor, isSameAccountAsDefault]);

  const toggleAiScopeAccount = (accId: string) => {
    triggerHaptic('light');
    const base = sortedSelectedAccountIds;
    const next = base.includes(accId) ? base.filter((id) => id !== accId) : [...base, accId];
    setCustomAiAccountIds(next);
    setViewMode('scoped');
    setScopedError(null);
  };

  const scopedMatched = useMemo(
    () =>
      findMatchingCachedAiReport(aiAnalysis, {
        bookId: state.settings.activeBookId,
        period: activePeriod,
        anchor: activeAnchor,
        accountIds: sortedSelectedAccountIds,
        accountScopeDisplay: accountScopeInfo.display,
      }),
    [
      aiAnalysis,
      state.settings.activeBookId,
      activePeriod,
      activeAnchor,
      sortedSelectedAccountIds,
      accountScopeInfo.display,
    ]
  );

  const [reportTab, setReportTab] = useState<AiAnalysisPeriodKey>(() =>
    activePeriod === 'quarter' || activePeriod === 'year' ? activePeriod : 'month'
  );
  const [viewMode, setViewMode] = useState<'scoped' | 'daily'>(() =>
    isDefaultTodayScope ? 'daily' : 'scoped'
  );
  const [scopedError, setScopedError] = useState<string | null>(null);
  const [showLegacyFallback, setShowLegacyFallback] = useState(true);

  // Sync card mode/tab when user switches StatsPage period, date anchor, or account filter
  useEffect(() => {
    if (activePeriod === 'month' || activePeriod === 'quarter' || activePeriod === 'year') {
      setReportTab(activePeriod);
    }
    setViewMode(isDefaultTodayScope ? 'daily' : 'scoped');
    setScopedError(null);
  }, [activePeriod, currentCacheKey, isDefaultTodayScope]);

  const isConfigured = Boolean(aiConfig.enabled && aiConfig.apiKey.trim());
  const hasDailyReports = Boolean(aiAnalysis.reports);
  const showingScopedMode = !isDefaultTodayScope && viewMode === 'scoped';
  const activeReport: AiPeriodReport | null = showingScopedMode
    ? scopedMatched?.report || null
    : aiAnalysis.reports?.[reportTab] || null;
  const isScopedSyncing = scopedAiLoadingKey === currentCacheKey;
  const isDailySyncing = aiSyncing || aiAnalysis.status === 'syncing';
  const isSyncing = showingScopedMode ? isScopedSyncing : isDailySyncing;
  const isFailed = !showingScopedMode && !isDailySyncing && aiAnalysis.status === 'failed';
  const isSuccess = !showingScopedMode && !isDailySyncing && aiAnalysis.status === 'success';
  const preset = getAiProviderPreset(aiConfig.provider);
  const activeProviderLabel = showingScopedMode
    ? scopedMatched?.providerLabel
    : aiAnalysis.reportProviderLabel;
  const activeModelName = showingScopedMode ? scopedMatched?.model : aiAnalysis.reportModel;
  const modelTag =
    activeProviderLabel && activeModelName
      ? `${activeProviderLabel} · ${activeModelName}`
      : isConfigured
        ? `${preset.shortName} · ${aiConfig.model || preset.defaultModel}`
        : '未配置大模型';

  const handleScopedGenerate = async (force = true) => {
    triggerHaptic('light');
    if (!aiConfig.apiKey.trim()) {
      onOpenAiConfig?.();
      return;
    }
    setScopedError(null);
    const res = await generateScopedAiReport({
      period: activePeriod,
      anchor: activeAnchor,
      accountIds: sortedSelectedAccountIds,
      force,
      silent: false,
    });
    if (!res.ok) {
      setScopedError(res.error || '生成失败，请稍后重试');
    }
  };

  const handleManualSync = () => {
    if (showingScopedMode) {
      void handleScopedGenerate(true);
      return;
    }
    triggerHaptic('light');
    if (!aiConfig.apiKey.trim()) {
      onOpenAiConfig?.();
      return;
    }
    void syncAiAnalysis({ force: true, silent: false });
  };

  const tabIdx = AI_PERIOD_TABS.findIndex((t) => t.id === reportTab);

  return (
    <div
      className="glass-card-strong rounded-3xl p-4 space-y-3 relative overflow-hidden"
      data-no-tab-swipe="true"
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-2xl accent-btn flex items-center justify-center shrink-0">
            <Bot size={18} className="text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-[var(--accent-primary)] font-bold tracking-wider flex items-center gap-1">
              <Sparkles size={11} />{' '}
              {showingScopedMode
                ? `AI 智能数据分析 · ${currentPeriodLabel}`
                : 'AI 智能数据分析（月 / 季 / 年）'}
            </div>
            <MarqueeText
              text={modelTag}
              className="text-xs font-semibold text-[var(--text-secondary)]"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {state.accounts.length > 0 && (
            <button
              type="button"
              aria-label="选择 AI 分析账户"
              title="选择 AI 分析账户"
              onClick={() => {
                triggerHaptic('light');
                setShowAccountPicker((v) => !v);
              }}
              className={`px-2 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 spring-press ${
                showAccountPicker || sortedSelectedAccountIds.length > 0
                  ? 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                  : 'glass-pill text-[var(--text-secondary)]'
              }`}
            >
              <Wallet size={12} />
              <span>
                {sortedSelectedAccountIds.length > 0
                  ? `${sortedSelectedAccountIds.length}账户`
                  : '选账户'}
              </span>
            </button>
          )}
          {isConfigured && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={handleManualSync}
              className="glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 spring-press disabled:opacity-60"
            >
              <RefreshCw size={12} className={isSyncing ? 'animate-spin' : ''} />
              <span>
                {isSyncing
                  ? '分析中'
                  : showingScopedMode
                    ? scopedMatched
                      ? '刷新'
                      : '生成'
                    : isFailed
                      ? '重新同步'
                      : '刷新'}
              </span>
            </button>
          )}
          {onOpenAiConfig && (
            <button
              type="button"
              aria-label="配置 AI 大模型"
              onClick={() => {
                triggerHaptic('light');
                onOpenAiConfig();
              }}
              className="glass-pill p-1.5 rounded-xl text-[var(--text-secondary)] hover:text-[var(--accent-primary)] spring-press"
            >
              <Settings2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Account Scope Picker for AI Analysis */}
      <SmoothCollapse open={showAccountPicker}>
        <div className="glass-surface rounded-2xl p-3 space-y-2 border border-[var(--glass-border-subtle)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Wallet size={12} className="text-[var(--accent-primary)] shrink-0" />
              <span className="text-[11px] font-bold text-[var(--text-primary)] truncate">
                选择 AI 分析账户（可多选）
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {!isSameAccountAsDefault && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    updateAiConfig({ accountIds: sortedSelectedAccountIds });
                    showToast(
                      sortedSelectedAccountIds.length > 0
                        ? `已将所选 ${sortedSelectedAccountIds.length} 个账户设为 AI 默认分析范围 ⭐`
                        : '已将 AI 默认分析范围恢复为全部账户',
                      'success'
                    );
                  }}
                  className="glass-pill px-2 py-0.5 rounded-full text-[10px] font-semibold text-amber-500 inline-flex items-center gap-1 spring-press"
                >
                  <Star size={10} />
                  <span>设为AI默认</span>
                </button>
              )}
              {sortedSelectedAccountIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setCustomAiAccountIds([]);
                    setViewMode('scoped');
                  }}
                  className="glass-pill px-2 py-0.5 rounded-full text-[10px] font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 spring-press"
                >
                  <RotateCcw size={9} />
                  <span>全部</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto py-0.5">
            <button
              type="button"
              aria-pressed={sortedSelectedAccountIds.length === 0}
              onClick={() => {
                triggerHaptic('light');
                setCustomAiAccountIds([]);
                setViewMode('scoped');
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 spring-press ${
                sortedSelectedAccountIds.length === 0
                  ? 'accent-btn'
                  : 'glass-card text-[var(--text-secondary)]'
              }`}
            >
              全部账户 ({state.accounts.length})
            </button>
            {state.accounts.map((acc) => {
              const selected = selectedAccountSet.has(acc.id);
              return (
                <button
                  key={acc.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleAiScopeAccount(acc.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 inline-flex items-center gap-1 spring-press ${
                    selected ? 'accent-btn' : 'glass-card text-[var(--text-secondary)]'
                  }`}
                >
                  {selected ? (
                    <Check size={11} className="shrink-0" />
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
          <div className="text-[10px] text-[var(--text-muted)]">
            当前目标：{currentPeriodLabel} · {accountScopeInfo.display}
          </div>
        </div>
      </SmoothCollapse>

      {/* When viewing a historical period, day/week, or custom account filter, allow switching between current scope and today's daily overview */}
      {!isDefaultTodayScope && (isConfigured || hasDailyReports || scopedMatched) && (
        <div className="glass-pill p-1 rounded-2xl relative grid grid-cols-2 text-xs">
          <div
            className="absolute top-1 bottom-1 left-1 rounded-xl accent-btn transition-transform duration-[380ms] ease-[cubic-bezier(0.22,1.12,0.36,1)]"
            style={{
              width: 'calc((100% - 8px) / 2)',
              transform: `translate3d(${viewMode === 'scoped' ? 0 : 100}%, 0, 0)`,
            }}
          />
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setViewMode('scoped');
            }}
            className={`relative z-10 py-1 px-2 rounded-xl font-semibold truncate transition-colors duration-200 ${
              viewMode === 'scoped' ? 'text-white' : 'text-[var(--text-secondary)]'
            }`}
          >
            当前视图 ({currentPeriodLabel})
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setViewMode('daily');
            }}
            className={`relative z-10 py-1 px-2 rounded-xl font-semibold truncate transition-colors duration-200 ${
              viewMode === 'daily' ? 'text-white' : 'text-[var(--text-secondary)]'
            }`}
          >
            今日概览 (月/季/年)
          </button>
        </div>
      )}

      {/* Scoped View Status Strip */}
      {showingScopedMode && (isConfigured || scopedMatched) && (
        <div
          className={`rounded-2xl px-3 py-2 text-[11px] space-y-1 border ${
            scopedError
              ? 'bg-rose-500/10 border-rose-500/25 text-rose-600'
              : isScopedSyncing
                ? 'bg-violet-500/10 border-violet-500/25 text-[var(--accent-primary)]'
                : scopedMatched
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600'
                  : 'glass-surface border-[var(--glass-border-subtle)] text-[var(--text-secondary)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 font-bold">
              {isScopedSyncing ? (
                <>
                  <RefreshCw size={12} className="animate-spin shrink-0" />
                  <span>正在生成「{currentPeriodLabel}」AI 消费分析...</span>
                </>
              ) : scopedError ? (
                <>
                  <AlertTriangle size={13} className="shrink-0" />
                  <span>当前视图分析失败</span>
                </>
              ) : scopedMatched ? (
                <>
                  <CheckCircle2 size={13} className="shrink-0" />
                  <span>已匹配当前视图 · {scopedMatched.report.periodLabel}</span>
                </>
              ) : (
                <>
                  <Clock size={12} className="shrink-0" />
                  <span>当前视图尚未生成 AI 分析</span>
                </>
              )}
            </div>
            {scopedMatched?.syncedAt && (
              <div className="flex items-center gap-1 text-[10px] font-semibold opacity-90 tabular-nums shrink-0">
                <Clock size={10} />
                <span>生成于 {formatSyncDateTime(scopedMatched.syncedAt)}</span>
              </div>
            )}
          </div>
          <div className="text-[10px] text-[var(--text-muted)] flex items-center justify-between gap-2">
            <span className="truncate">
              分析范围：{currentPeriodLabel} · {accountScopeInfo.display}
            </span>
            {cppInsight && (
              <span className="inline-flex items-center gap-0.5 text-emerald-600 shrink-0">
                <Cpu size={10} /> C++17 {cppInsight.engineTimeUs}μs
              </span>
            )}
          </div>
          {scopedError && (
            <div className="text-[11px] leading-snug opacity-95 pt-0.5">{scopedError}</div>
          )}
        </div>
      )}

      {/* Daily Sync Status & Timestamp Strip */}
      {!showingScopedMode && (isConfigured || aiAnalysis.status !== 'idle' || hasDailyReports) && (
        <div
          className={`rounded-2xl px-3 py-2 text-[11px] space-y-1 border ${
            isFailed
              ? 'bg-rose-500/10 border-rose-500/25 text-rose-600'
              : isDailySyncing
                ? 'bg-violet-500/10 border-violet-500/25 text-[var(--accent-primary)]'
                : isSuccess
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600'
                  : 'glass-surface border-[var(--glass-border-subtle)] text-[var(--text-secondary)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 font-bold">
              {isDailySyncing ? (
                <>
                  <RefreshCw size={12} className="animate-spin shrink-0" />
                  <span>正在调用大模型分析本月 / 本季 / 本年数据...</span>
                </>
              ) : isFailed ? (
                <>
                  <AlertTriangle size={13} className="shrink-0" />
                  <span>
                    {aiAnalysis.interrupted ? '同步失败（同步中断）' : '同步失败'}
                  </span>
                </>
              ) : isSuccess ? (
                <>
                  <CheckCircle2 size={13} className="shrink-0" />
                  <span>同步成功 · 每日首次打开自动更新</span>
                </>
              ) : (
                <>
                  <Clock size={12} className="shrink-0" />
                  <span>等待今日首次同步</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1 text-[10px] font-semibold opacity-90 tabular-nums shrink-0">
              <Clock size={10} />
              {isDailySyncing ? (
                <span>开始于 {formatSyncShortTime(aiAnalysis.lastAttemptAt)}</span>
              ) : isFailed ? (
                <span>失败于 {formatSyncShortTime(aiAnalysis.lastAttemptAt)}</span>
              ) : aiAnalysis.lastSuccessAt ? (
                <span>同步时间 {formatSyncDateTime(aiAnalysis.lastSuccessAt)}</span>
              ) : (
                <span>尚未同步</span>
              )}
            </div>
          </div>

          {isDailySyncing && (
            <div className="text-[10px] opacity-85">
              单次请求同时生成月/季/年三份报告，同步期间请勿强杀后台；若意外中断下次打开将提示失败并支持重试。
            </div>
          )}

          {isFailed && (
            <div className="space-y-1.5 pt-0.5">
              <div className="text-[11px] leading-snug opacity-95">
                {aiAnalysis.lastError || '请求未能完成，请检查网络连接或 API Key 配置。'}
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                {aiAnalysis.lastSuccessAt ? (
                  <span className="text-[10px] text-[var(--text-muted)]">
                    以下保留上次成功结果（{formatSyncDateTime(aiAnalysis.lastSuccessAt)}）
                  </span>
                ) : (
                  <span className="text-[10px] text-[var(--text-muted)]">
                    已暂停自动重试以防重复扣费
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleManualSync}
                  className="px-2.5 py-1 rounded-lg bg-rose-500 text-white text-[11px] font-bold inline-flex items-center gap-1 spring-press"
                >
                  <RefreshCw size={11} />
                  <span>重新同步</span>
                </button>
              </div>
            </div>
          )}

          {isSuccess && aiAnalysis.reportAccountScope && (
            <div className="text-[10px] text-[var(--text-muted)] flex items-center justify-between gap-2">
              <span className="truncate">分析范围：{aiAnalysis.reportAccountScope}</span>
              {cppInsight && (
                <span className="inline-flex items-center gap-0.5 text-emerald-600 shrink-0">
                  <Cpu size={10} /> C++17 {cppInsight.engineTimeUs}μs
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Case 1: AI report exists for active view */}
      {activeReport ? (
        <div className="space-y-3">
          {/* Month / Quarter / Year segmented tabs (only in daily overview mode) */}
          {!showingScopedMode && (
            <div className="glass-pill p-1 rounded-2xl relative grid grid-cols-3 text-xs">
              <div
                className="absolute top-1 bottom-1 left-1 rounded-xl accent-btn transition-transform duration-[380ms] ease-[cubic-bezier(0.22,1.12,0.36,1)]"
                style={{
                  width: 'calc((100% - 8px) / 3)',
                  transform: `translate3d(${Math.max(0, tabIdx) * 100}%, 0, 0)`,
                }}
              />
              {AI_PERIOD_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setReportTab(tab.id);
                  }}
                  className={`relative z-10 py-1 rounded-xl font-semibold transition-colors duration-200 ${
                    reportTab === tab.id ? 'text-white' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {tab.label}分析
                </button>
              ))}
            </div>
          )}

          {/* Persona + Health Score */}
          {(() => {
            const scoreTone = getScoreBadgeTone(activeReport.healthScore);
            return (
              <div className="glass-surface rounded-2xl p-3 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="text-2xl shrink-0">{activeReport.personaEmoji}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-semibold text-[var(--text-muted)]">
                      {activeReport.periodLabel} · AI 消费画像
                    </div>
                    <MarqueeText
                      text={activeReport.personaTitle}
                      className="text-sm font-extrabold text-[var(--text-primary)]"
                    />
                  </div>
                </div>
                <div className={`px-2.5 py-1.5 rounded-xl text-right shrink-0 ${scoreTone.bg}`}>
                  <div className={`text-sm font-extrabold tabular-nums leading-none ${scoreTone.text}`}>
                    {activeReport.healthScore}
                    <span className="text-[10px] font-semibold ml-0.5">分</span>
                  </div>
                  <div className={`text-[10px] font-semibold mt-0.5 ${scoreTone.text}`}>
                    {scoreTone.label}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Executive Summary */}
          <div className="glass-pill rounded-2xl p-3 text-xs text-[var(--text-primary)] leading-relaxed">
            {activeReport.summary}
          </div>

          {/* Highlights */}
          {activeReport.highlights.length > 0 && (
            <div className="glass-card rounded-2xl p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600">
                <TrendingUp size={13} />
                <span>消费亮点与优势</span>
              </div>
              <ul className="space-y-1.5">
                {activeReport.highlights.map((item, i) => (
                  <li
                    key={`hl-${i}`}
                    className="flex items-start gap-2 text-xs text-[var(--text-secondary)] leading-relaxed"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Risks & Anomalies */}
          {activeReport.risks.length > 0 && (
            <div className="glass-card rounded-2xl p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600">
                <ShieldAlert size={13} />
                <span>异常变动与冲动提醒</span>
              </div>
              <ul className="space-y-1.5">
                {activeReport.risks.map((item, i) => (
                  <li
                    key={`rk-${i}`}
                    className="flex items-start gap-2 text-xs text-[var(--text-secondary)] leading-relaxed"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Actionable Suggestions */}
          {activeReport.suggestions.length > 0 && (
            <div className="glass-card rounded-2xl p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-primary)]">
                <Lightbulb size={13} />
                <span>AI 省钱与预算建议</span>
              </div>
              <div className="space-y-1.5">
                {activeReport.suggestions.map((item, i) => (
                  <div
                    key={`sg-${i}`}
                    className="flex items-start gap-2 text-xs text-[var(--text-secondary)] leading-relaxed"
                  >
                    <span className="w-4 h-4 rounded-full bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] font-bold text-[10px] flex items-center justify-center mt-0.5 shrink-0">
                      {i + 1}
                    </span>
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Compact Quantitative Reference Strip (Engel + Satisfaction) */}
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div className="glass-surface rounded-2xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-muted)]">恩格尔系数</span>
              <span className="font-extrabold tabular-nums text-[var(--text-primary)]">
                {analytics.engelCoefficient}%
              </span>
            </div>
            <div className="glass-surface rounded-2xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-muted)]">冲动/后悔</span>
              <span className="font-extrabold tabular-nums text-amber-500">
                {formatMoney(analytics.impulseTotal, currency, hide)}
              </span>
            </div>
          </div>
        </div>
      ) : isConfigured ? (
        /* Configured, but no cached report yet for this view */
        <div className="glass-surface rounded-2xl p-4 text-center space-y-2.5">
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            {showingScopedMode
              ? isSyncing
                ? `正在生成「${currentPeriodLabel}」AI 消费分析报告...`
                : `尚未生成「${currentPeriodLabel}」AI 消费分析`
              : isSyncing
                ? '正在生成本月 / 本季 / 本年 AI 深度分析报告...'
                : '尚未生成 AI 消费分析报告'}
          </div>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            {showingScopedMode
              ? `将按当前所选周期（${currentPeriodLabel}）与账户范围（${accountScopeInfo.display}）单独生成诊断，并在本地缓存供导出复用。`
              : '仅上传脱敏后的月/季/年统计汇总与高频大额摘要，单次调用即可产出三周期结构化财务诊断。'}
          </p>
          {!isSyncing && (
            <button
              type="button"
              onClick={handleManualSync}
              className="accent-btn px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 spring-press"
            >
              <Sparkles size={13} />
              <span>
                {showingScopedMode ? `生成 ${currentPeriodLabel} AI 分析` : '立即同步今日分析'}
              </span>
            </button>
          )}
        </div>
      ) : (
        /* Not configured: Invite setup + collapsible local rule-based fallback */
        <div className="space-y-3">
          <div className="glass-surface rounded-2xl p-3.5 space-y-2.5 border border-[var(--glass-border-subtle)]">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  接入大模型 API，升级每日 AI 财务诊断
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  支持 DeepSeek、GPT、Gemini、Claude、通义千问等主流模型。每天首次打开自动分析本月、本季与本年消费结构。
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenAiConfig?.();
                }}
                className="accent-btn px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 spring-press"
              >
                <Settings2 size={13} />
                <span>去配置大模型 API</span>
              </button>
              <button
                type="button"
                onClick={() => setShowLegacyFallback((v) => !v)}
                className="glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1 spring-press"
              >
                <span>本地规则分析</span>
                {showLegacyFallback ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            </div>
          </div>

          <SmoothCollapse open={showLegacyFallback}>
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-2xl shrink-0">{analytics.persona.emoji}</span>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[var(--text-muted)] font-bold">
                      本地消费人格画像（未配置 AI 回退模式）
                    </div>
                    <MarqueeText
                      text={analytics.persona.title}
                      className="text-sm font-extrabold text-[var(--text-primary)]"
                    />
                  </div>
                </div>
                {cppInsight && (
                  <span className="glass-pill px-2 py-0.5 rounded-full text-[11px] text-emerald-500 font-semibold flex items-center gap-1 shrink-0">
                    <Cpu size={11} /> C++17 {cppInsight.engineTimeUs}μs
                  </span>
                )}
              </div>

              <p className="text-xs text-[var(--text-secondary)] leading-relaxed glass-pill rounded-2xl p-3">
                {analytics.persona.summary}
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="glass-card rounded-2xl p-3 space-y-1">
                  <div className="text-xs text-[var(--text-muted)]">恩格尔系数（饮食占比）</div>
                  <div className="text-xl font-extrabold tabular-nums text-[var(--text-primary)]">
                    {analytics.engelCoefficient}%
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] leading-snug">
                    {analytics.engelLabel}
                  </div>
                </div>

                <div className="glass-card rounded-2xl p-3 space-y-1">
                  <div className="text-xs text-[var(--text-muted)]">消费满意度 & 冲动复盘</div>
                  <div className="text-xl font-extrabold tabular-nums text-[var(--text-primary)]">
                    {analytics.worthRate !== null ? `${analytics.worthRate}% 超值` : '待评价'}
                  </div>
                  <div className="text-[11px] text-amber-500 font-medium">
                    冲动/后悔支出 {formatMoney(analytics.impulseTotal, currency, hide)}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1 glass-pill rounded-2xl p-2">
                {(Object.keys(SATISFACTION_META) as SatisfactionLevel[]).map((lvl) => {
                  const m = SATISFACTION_META[lvl];
                  return (
                    <div key={lvl} className="flex-1 text-center">
                      <div className="text-base">{m.emoji}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{m.label}</div>
                      <div className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
                        {analytics.satisfactionCounts[lvl]}
                      </div>
                    </div>
                  );
                })}
              </div>

              {analytics.latteFactor && (
                <div className="glass-card rounded-2xl p-3 flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                    <Coffee size={16} />
                  </div>
                  <div className="text-xs leading-relaxed">
                    <div className="font-bold text-[var(--text-primary)]">拿铁因子提醒</div>
                    <div className="text-[var(--text-secondary)]">
                      「{analytics.latteFactor.label}」小额高频消费达 {analytics.latteFactor.count} 次（共{' '}
                      {formatMoney(analytics.latteFactor.total, currency, hide)}），按此节奏年化约{' '}
                      <span className="font-bold text-amber-500">
                        {formatMoney(analytics.latteFactor.annualProjection, currency, hide)}
                      </span>
                      。
                    </div>
                  </div>
                </div>
              )}
            </div>
          </SmoothCollapse>
        </div>
      )}
    </div>
  );
};
