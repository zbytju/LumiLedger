import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { createDefaultAiAnalysis, createDefaultAiConfig } from '../data/defaults';
import type { AiApiFormat, AiProviderId, AiTone } from '../types';
import {
  AI_PROVIDER_PRESETS,
  formatSyncDateTime,
  getAiProviderPreset,
  testAiConnection,
} from '../utils/aiClient';
import { triggerHaptic } from '../utils/nativeFile';
import { SmoothCollapse } from './SmoothCollapse';

interface AiConfigCardProps {
  openSignal?: number;
}

const API_FORMAT_OPTIONS: Array<{ id: AiApiFormat; label: string }> = [
  { id: 'openai-compatible', label: 'OpenAI 兼容' },
  { id: 'gemini', label: 'Gemini 原生' },
  { id: 'anthropic', label: 'Claude 原生' },
];

const TONE_OPTIONS: Array<{ id: AiTone; label: string; desc: string }> = [
  { id: 'balanced', label: '专业均衡', desc: '客观财务顾问' },
  { id: 'strict', label: '犀利省钱', desc: '直击冲动痛点' },
  { id: 'warm', label: '温和鼓励', desc: '贴心陪伴鼓励' },
];

export const AiConfigCard: React.FC<AiConfigCardProps> = ({ openSignal = 0 }) => {
  const {
    state,
    updateAiConfig,
    aiSyncing,
    syncAiAnalysis,
    clearAiReport,
    showToast,
  } = useStore();

  const cfg = state.aiConfig || createDefaultAiConfig();
  const analysis = state.aiAnalysis || createDefaultAiAnalysis();
  const preset = getAiProviderPreset(cfg.provider);

  const [expanded, setExpanded] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openSignal > 0) {
      setExpanded(true);
      window.setTimeout(() => {
        cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 180);
    }
  }, [openSignal]);

  const handleSelectProvider = (providerId: AiProviderId) => {
    triggerHaptic('light');
    const nextPreset = getAiProviderPreset(providerId);
    setTestResult(null);
    updateAiConfig({
      provider: providerId,
      apiFormat: nextPreset.apiFormat,
      baseUrl: nextPreset.defaultBaseUrl || cfg.baseUrl,
      model: nextPreset.defaultModel || cfg.model,
    });
  };

  const handleTest = async () => {
    if (testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testAiConnection(cfg);
      setTestResult({ ok: res.ok, message: res.message });
      showToast(res.message, res.ok ? 'success' : 'warning');
    } finally {
      setTesting(false);
    }
  };

  const handleSyncNow = async () => {
    if (aiSyncing) return;
    if (!cfg.apiKey.trim()) {
      showToast('请先填入 API Key', 'warning');
      return;
    }
    if (!cfg.enabled) {
      updateAiConfig({ enabled: true });
    }
    triggerHaptic('light');
    await syncAiAnalysis({ force: true, silent: false });
  };

  const isSyncing = aiSyncing || analysis.status === 'syncing';
  const isConfigured = Boolean(cfg.enabled && cfg.apiKey.trim());

  return (
    <div ref={cardRef} className="glass-card rounded-3xl p-4 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Bot size={16} className="text-[var(--accent-primary)] shrink-0" />
          <span className="text-sm font-bold text-[var(--text-primary)] truncate">
            AI 大模型数据分析
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
              isConfigured
                ? 'bg-emerald-500/15 text-emerald-600'
                : 'glass-pill text-[var(--text-muted)]'
            }`}
          >
            {isConfigured ? preset.shortName : '未启用'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setExpanded((v) => !v);
          }}
          className="glass-pill px-2.5 py-1 rounded-xl text-xs font-semibold text-[var(--accent-primary)] spring-press shrink-0"
        >
          {expanded ? '收起配置' : '配置模型 API'}
        </button>
      </div>

      {/* Compact sync summary strip */}
      <div className="glass-surface rounded-2xl px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          {isSyncing ? (
            <>
              <RefreshCw size={12} className="animate-spin text-[var(--accent-primary)] shrink-0" />
              <span className="font-semibold text-[var(--accent-primary)] truncate">
                正在同步月/季/年 AI 分析...
              </span>
            </>
          ) : analysis.status === 'failed' ? (
            <>
              <AlertTriangle size={12} className="text-rose-500 shrink-0" />
              <span className="font-semibold text-rose-500 truncate">
                {analysis.interrupted ? '上次同步中断失败' : '同步失败'} ·{' '}
                {formatSyncDateTime(analysis.lastAttemptAt)}
              </span>
            </>
          ) : analysis.status === 'success' && analysis.lastSuccessAt ? (
            <>
              <CheckCircle2 size={12} className="text-emerald-500 shrink-0" />
              <span className="text-[var(--text-secondary)] truncate">
                已同步 · {formatSyncDateTime(analysis.lastSuccessAt)}
              </span>
            </>
          ) : (
            <>
              <Clock size={12} className="text-[var(--text-muted)] shrink-0" />
              <span className="text-[var(--text-muted)] truncate">
                支持 DeepSeek / GPT / Gemini 等主流 API
              </span>
            </>
          )}
        </div>

        {cfg.apiKey.trim() && (
          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void handleSyncNow()}
            className="text-[var(--accent-primary)] font-bold shrink-0 inline-flex items-center gap-1 spring-press disabled:opacity-50"
          >
            <RefreshCw size={11} className={isSyncing ? 'animate-spin' : ''} />
            <span>{analysis.status === 'failed' ? '重试' : '同步'}</span>
          </button>
        )}
      </div>

      <SmoothCollapse open={expanded}>
        <div className="glass-surface rounded-2xl p-3 space-y-3">
          {/* Enable & Auto Daily Sync toggles */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                updateAiConfig({ enabled: !cfg.enabled });
              }}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-semibold flex items-center justify-between gap-1 whitespace-nowrap spring-press ${
                cfg.enabled
                  ? 'bg-emerald-500/15 text-emerald-600'
                  : 'glass-card text-[var(--text-secondary)]'
              }`}
            >
              <span>启用 AI 分析</span>
              <span className="text-[10px] font-bold shrink-0">{cfg.enabled ? '已开' : '关闭'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                updateAiConfig({ autoDailySync: !cfg.autoDailySync });
              }}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-semibold flex items-center justify-between gap-1 whitespace-nowrap spring-press ${
                cfg.autoDailySync
                  ? 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                  : 'glass-card text-[var(--text-secondary)]'
              }`}
            >
              <span>每日自动同步</span>
              <span className="text-[10px] font-bold shrink-0">{cfg.autoDailySync ? '开启' : '手动'}</span>
            </button>
          </div>

          {/* Provider Preset Grid */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
              选择模型厂商（点击自动填充官方地址）
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {AI_PROVIDER_PRESETS.map((p) => {
                const active = cfg.provider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectProvider(p.id)}
                    className={`py-1.5 px-1 rounded-xl text-[11px] font-semibold truncate spring-press ${
                      active ? 'accent-btn' : 'glass-card text-[var(--text-secondary)]'
                    }`}
                  >
                    {p.shortName}
                  </button>
                );
              })}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">{preset.hint}</div>
          </div>

          {/* Base URL */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">
              API 地址 (Base URL，支持官方或中转站)
            </label>
            <input
              type="url"
              value={cfg.baseUrl}
              onChange={(e) => updateAiConfig({ baseUrl: e.target.value })}
              placeholder={preset.defaultBaseUrl || 'https://api.example.com/v1'}
              className="glass-input w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          {/* API Key */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">
              API Key（仅保存在本机设备）
            </label>
            <div className="relative flex items-center">
              <input
                type={showKey ? 'text' : 'password'}
                value={cfg.apiKey}
                onChange={(e) => updateAiConfig({ apiKey: e.target.value })}
                placeholder={preset.keyPlaceholder}
                className="glass-input w-full rounded-xl pl-3 pr-9 py-2 text-xs font-mono"
              />
              <button
                type="button"
                aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          {/* Model Name + Suggested Chips */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">
              模型名称 (Model)
            </label>
            <input
              type="text"
              value={cfg.model}
              onChange={(e) => updateAiConfig({ model: e.target.value })}
              placeholder={preset.defaultModel || '例如 deepseek-chat / gpt-4o-mini'}
              className="glass-input w-full rounded-xl px-3 py-2 text-xs font-mono"
            />
            {preset.suggestedModels.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {preset.suggestedModels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      updateAiConfig({ model: m });
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-semibold spring-press ${
                      cfg.model === m
                        ? 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                        : 'glass-pill text-[var(--text-muted)]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* API Protocol Format (especially helpful for Custom / Proxies) */}
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-[var(--text-secondary)]">接口协议格式</div>
            <div className="grid grid-cols-3 gap-1.5">
              {API_FORMAT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    updateAiConfig({ apiFormat: opt.id });
                  }}
                  className={`py-1.5 rounded-xl text-[11px] font-semibold spring-press ${
                    cfg.apiFormat === opt.id
                      ? 'accent-btn'
                      : 'glass-card text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tone Selector */}
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-[var(--text-secondary)]">分析报告风格</div>
            <div className="grid grid-cols-3 gap-1.5">
              {TONE_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    updateAiConfig({ tone: t.id });
                  }}
                  className={`py-1.5 px-1 rounded-xl text-center spring-press ${
                    (cfg.tone || 'balanced') === t.id
                      ? 'accent-btn'
                      : 'glass-card text-[var(--text-secondary)]'
                  }`}
                >
                  <div className="text-[11px] font-bold">{t.label}</div>
                  <div className="text-[9px] opacity-80">{t.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              disabled={testing || isSyncing}
              onClick={() => void handleTest()}
              className="glass-card py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 spring-press disabled:opacity-50"
            >
              <PlugZap size={13} className={testing ? 'animate-pulse text-[var(--accent-primary)]' : ''} />
              <span>{testing ? '测试连接中...' : '测试 API 连接'}</span>
            </button>

            <button
              type="button"
              disabled={isSyncing || testing}
              onClick={() => void handleSyncNow()}
              className="accent-btn py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 spring-press disabled:opacity-60"
            >
              <Sparkles size={13} className={isSyncing ? 'animate-spin' : ''} />
              <span>{isSyncing ? '正在同步...' : '立即同步月/季/年'}</span>
            </button>
          </div>

          {testResult && (
            <div
              className={`rounded-xl px-2.5 py-2 text-[11px] leading-snug ${
                testResult.ok
                  ? 'bg-emerald-500/15 text-emerald-600'
                  : 'bg-rose-500/12 text-rose-600'
              }`}
            >
              {testResult.message}
            </div>
          )}

          {/* Privacy & Sync Details Footer */}
          <div className="pt-1 border-t border-[var(--glass-border-subtle)] space-y-1.5 text-[10px] text-[var(--text-muted)]">
            <div className="flex items-start gap-1.5 leading-relaxed">
              <ShieldCheck size={12} className="text-emerald-500 mt-0.5 shrink-0" />
              <span>
                每天首次打开 App 时自动调用 1 次，一次性分析当前月/季/年统计汇总与高频大额代表性备注（不传完整流水）。若中途强杀后台将标记同步失败并保留上次报告，避免重复消耗额度。
              </span>
            </div>
            {(analysis.reports || analysis.status !== 'idle') && (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span>
                  {analysis.lastSuccessAt
                    ? `上次成功：${formatSyncDateTime(analysis.lastSuccessAt)}`
                    : `上次尝试：${formatSyncDateTime(analysis.lastAttemptAt)}`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    clearAiReport();
                  }}
                  className="text-rose-500 inline-flex items-center gap-1 font-semibold spring-press"
                >
                  <Trash2 size={11} />
                  <span>清空分析缓存</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </SmoothCollapse>
    </div>
  );
};
