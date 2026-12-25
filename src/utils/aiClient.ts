import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type {
  AiAnalysisPeriodKey,
  AiAnalysisReports,
  AiApiFormat,
  AiConfig,
  AiPeriodReport,
  AiProviderId,
  AiTone,
  AppState,
  Transaction,
} from '../types';
import { computePeriodAnalytics } from './analytics';
import { buildAccountScopeLabel, filterTransactionsByAccounts } from './csv';
import { getBaseCurrencyCode, getCurrencySymbol } from './currency';
import { formatPeriodLabel, getPeriodRange, pad2, parseTxDate } from './date';

export interface AiProviderPreset {
  id: AiProviderId;
  name: string;
  shortName: string;
  apiFormat: AiApiFormat;
  defaultBaseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
  keyPlaceholder: string;
  hint: string;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    shortName: 'DeepSeek',
    apiFormat: 'openai-compatible',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-flash', 'deepseek-reasoner'],
    keyPlaceholder: 'sk-...',
    hint: '性价比极高，国内直连稳定，推荐 deepseek-chat',
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    shortName: 'GPT',
    apiFormat: 'openai-compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-5-mini'],
    keyPlaceholder: 'sk-...',
    hint: '支持官方 API 或任意 OpenAI 格式中转地址',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    apiFormat: 'gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    keyPlaceholder: 'AIza...',
    hint: '使用 Gemini 原生接口，支持自定义代理地址',
  },
  {
    id: 'claude',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    apiFormat: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-5',
    suggestedModels: ['claude-sonnet-4-5', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
    keyPlaceholder: 'sk-ant-...',
    hint: '使用 Anthropic Messages 接口，细腻洞察消费习惯',
  },
  {
    id: 'qwen',
    name: '通义千问 Qwen',
    shortName: '通义千问',
    apiFormat: 'openai-compatible',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    suggestedModels: ['qwen-plus', 'qwen-turbo', 'qwen-max'],
    keyPlaceholder: 'sk-...',
    hint: '阿里云百炼 OpenAI 兼容接口，国内直连快速',
  },
  {
    id: 'zhipu',
    name: '智谱清言 GLM',
    shortName: '智谱 GLM',
    apiFormat: 'openai-compatible',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    suggestedModels: ['glm-4-flash', 'glm-4-plus', 'glm-4-air'],
    keyPlaceholder: '输入智谱 API Key',
    hint: '国内直连，glm-4-flash 响应快且额度宽松',
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    shortName: '硅基流动',
    apiFormat: 'openai-compatible',
    defaultBaseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V3',
    suggestedModels: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-72B-Instruct'],
    keyPlaceholder: 'sk-...',
    hint: '聚合多款开源大模型，国内高速访问',
  },
  {
    id: 'custom',
    name: '自定义中转 / API',
    shortName: '自定义',
    apiFormat: 'openai-compatible',
    defaultBaseUrl: '',
    defaultModel: '',
    suggestedModels: [],
    keyPlaceholder: '输入 API Key',
    hint: '支持 One-API / New-API / OpenRouter / Ollama 等任意自定义地址',
  },
];

export function getAiProviderPreset(id?: AiProviderId): AiProviderPreset {
  return AI_PROVIDER_PRESETS.find((p) => p.id === id) || AI_PROVIDER_PRESETS[0];
}

export function formatSyncDateTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatSyncShortTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '—';
  const d = new Date(ts);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// ---------- Synchronous In-Flight Sentinel (for Android Force-Kill Detection) ----------

const AI_INFLIGHT_KEY = 'lumiledger_ai_sync_inflight_v1';

export interface AiInFlightMarker {
  token: string;
  attemptDate: string;
  startedAt: number;
}

export function markAiSyncInFlight(marker: AiInFlightMarker): void {
  try {
    localStorage.setItem(AI_INFLIGHT_KEY, JSON.stringify(marker));
  } catch {
    // Ignore storage quota errors
  }
}

export function readAiSyncInFlight(): AiInFlightMarker | null {
  try {
    const raw = localStorage.getItem(AI_INFLIGHT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AiInFlightMarker;
    if (parsed && typeof parsed.token === 'string' && typeof parsed.startedAt === 'number') {
      return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

export function clearAiSyncInFlight(): void {
  try {
    localStorage.removeItem(AI_INFLIGHT_KEY);
  } catch {
    // Ignore
  }
}

// ---------- Endpoint URL Normalization & HTTP Layer ----------

function hasNonRootPath(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    return u.pathname.replace(/\/+$/, '').length > 0;
  } catch {
    return false;
  }
}

function resolveOpenAiEndpoint(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (!clean) return 'https://api.openai.com/v1/chat/completions';
  if (/\/chat\/completions$/i.test(clean)) return clean;
  if (!hasNonRootPath(clean)) return `${clean}/v1/chat/completions`;
  return `${clean}/chat/completions`;
}

function resolveGeminiEndpoint(baseUrl: string, model: string): string {
  const clean = (baseUrl.trim() || 'https://generativelanguage.googleapis.com/v1beta').replace(
    /\/+$/,
    ''
  );
  if (clean.includes(':generateContent')) return clean;
  const cleanModel = model.trim().replace(/^models\//, '') || 'gemini-2.5-flash';
  const baseWithVer = hasNonRootPath(clean) ? clean : `${clean}/v1beta`;
  if (/\/models$/i.test(baseWithVer)) {
    return `${baseWithVer}/${encodeURIComponent(cleanModel)}:generateContent`;
  }
  return `${baseWithVer}/models/${encodeURIComponent(cleanModel)}:generateContent`;
}

function resolveAnthropicEndpoint(baseUrl: string): string {
  const clean = (baseUrl.trim() || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
  if (/\/messages$/i.test(clean)) return clean;
  if (!hasNonRootPath(clean)) return `${clean}/v1/messages`;
  return `${clean}/messages`;
}

function isReasoningStyleModel(model: string): boolean {
  const m = model.trim().toLowerCase();
  return (
    m.includes('reasoner') ||
    m.includes('deepseek-r1') ||
    m.includes('thinking') ||
    /^o[1-9](-|$)/.test(m) ||
    /^gpt-5/.test(m)
  );
}

interface LlmCallResult {
  text: string;
  finishReason?: string;
  hadReasoningOnly?: boolean;
}

function extractOpenAiChoiceText(data: {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: string | Array<{ type?: string; text?: string }> | null;
      reasoning_content?: string | null;
    };
  }>;
}): { text: string; finishReason?: string; reasoningText: string } {
  const choice = data.choices?.[0];
  const rawContent = choice?.message?.content;
  let text = '';
  if (typeof rawContent === 'string') {
    text = rawContent.trim();
  } else if (Array.isArray(rawContent)) {
    text = rawContent
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  const reasoningText =
    typeof choice?.message?.reasoning_content === 'string'
      ? choice.message.reasoning_content.trim()
      : '';
  return { text, finishReason: choice?.finish_reason, reasoningText };
}

interface RawHttpResult {
  status: number;
  bodyText: string;
}

async function postJsonRequest(
  url: string,
  headers: Record<string, string>,
  payload: Record<string, unknown>,
  timeoutMs: number
): Promise<RawHttpResult> {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      method: 'POST',
      url,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      data: payload,
      connectTimeout: Math.min(25000, timeoutMs),
      readTimeout: timeoutMs,
    });
    const bodyText =
      typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? {});
    return { status: res.status, bodyText };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const bodyText = await res.text();
    return { status: res.status, bodyText };
  } finally {
    clearTimeout(timer);
  }
}

function extractApiErrorDetail(bodyText: string, status: number): string {
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string; type?: string; code?: string } | string;
      message?: string;
    };
    const msg =
      (typeof parsed.error === 'string' ? parsed.error : parsed.error?.message) ||
      parsed.message ||
      '';
    if (msg) {
      return `HTTP ${status}: ${msg.slice(0, 140)}`;
    }
  } catch {
    // Plain text response
  }
  if (status === 401 || status === 403) {
    return `认证失败 (HTTP ${status})，请检查 API Key 是否正确或有效`;
  }
  if (status === 404) {
    return `接口或模型不存在 (HTTP 404)，请检查 Base URL 与模型名称`;
  }
  if (status === 429) {
    return `请求过于频繁或额度不足 (HTTP 429)，请检查账户余额或限流`;
  }
  if (status >= 500) {
    return `模型服务端暂时异常 (HTTP ${status})，请稍后重试`;
  }
  return `请求失败 (HTTP ${status})`;
}

function formatNetworkError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/abort|timeout|timed out/i.test(msg)) {
    return '大模型响应超时，请检查网络连接或稍后重试';
  }
  if (!Capacitor.isNativePlatform() && /failed to fetch|network|cors/i.test(msg)) {
    return '浏览器预览环境可能受 CORS 跨域限制，打包安装到 Android 手机后将走原生网络直连大模型 API。';
  }
  return `网络请求异常：${msg.slice(0, 140)}`;
}

async function callLlmText(
  config: AiConfig,
  systemPrompt: string,
  userPrompt: string,
  options: { maxTokens: number; timeoutMs: number; expectJson?: boolean }
): Promise<LlmCallResult> {
  const apiKey = config.apiKey.trim();
  const model = config.model.trim();
  if (!apiKey) throw new Error('请先填写大模型 API Key');
  if (!model) throw new Error('请先填写或选择模型名称');

  const format = config.apiFormat || getAiProviderPreset(config.provider).apiFormat;

  if (format === 'gemini') {
    const url = resolveGeminiEndpoint(config.baseUrl, model);
    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: options.maxTokens,
      temperature: 0.4,
    };
    if (options.expectJson) {
      generationConfig.responseMimeType = 'application/json';
    }
    const payload = {
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig,
    };
    const res = await postJsonRequest(
      url,
      { 'x-goog-api-key': apiKey },
      payload,
      options.timeoutMs
    );
    if (res.status < 200 || res.status >= 300) {
      throw new Error(extractApiErrorDetail(res.bodyText, res.status));
    }
    const data = JSON.parse(res.bodyText) as {
      candidates?: Array<{
        finishReason?: string;
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    };
    const parts = data.candidates?.[0]?.content?.parts || [];
    const nonThoughtText = parts
      .filter((p) => !p.thought)
      .map((p) => p.text || '')
      .join('')
      .trim();
    const fallbackText = parts
      .map((p) => p.text || '')
      .join('')
      .trim();
    const text = nonThoughtText || fallbackText;
    const finishReason = data.candidates?.[0]?.finishReason;
    if (!text) {
      throw new Error(
        finishReason === 'MAX_TOKENS'
          ? 'Gemini 思考/输出超出长度限制 (MAX_TOKENS)，请重试'
          : `Gemini 未返回有效文本内容${finishReason ? ` (${finishReason})` : ''}`
      );
    }
    return { text, finishReason };
  }

  if (format === 'anthropic') {
    const url = resolveAnthropicEndpoint(config.baseUrl);
    const payload = {
      model,
      max_tokens: Math.min(options.maxTokens, 4096),
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    };
    const res = await postJsonRequest(
      url,
      {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      payload,
      options.timeoutMs
    );
    if (res.status < 200 || res.status >= 300) {
      throw new Error(extractApiErrorDetail(res.bodyText, res.status));
    }
    const data = JSON.parse(res.bodyText) as {
      stop_reason?: string;
      content?: Array<{ type?: string; text?: string }>;
    };
    const text =
      data.content
        ?.filter((c) => c.type === 'text' || typeof c.text === 'string')
        .map((c) => c.text || '')
        .join('')
        .trim() || '';
    if (!text) throw new Error('Claude 未返回有效文本内容');
    return { text, finishReason: data.stop_reason };
  }

  // Default: openai-compatible (DeepSeek, OpenAI GPT, Qwen, Zhipu, SiliconFlow, Custom)
  const url = resolveOpenAiEndpoint(config.baseUrl);
  const reasoning = isReasoningStyleModel(model);
  const basePayload: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    stream: false,
  };

  const buildAttemptPayload = (mode: 'rich' | 'minimal'): Record<string, unknown> => {
    const p: Record<string, unknown> = { ...basePayload };
    if (mode === 'rich') {
      if (!reasoning) {
        p.temperature = 0.35;
        p.max_tokens = options.maxTokens;
      }
      if (options.expectJson && !reasoning) {
        p.response_format = { type: 'json_object' };
      }
    }
    return p;
  };

  const headers = { Authorization: `Bearer ${apiKey}` };
  let res = await postJsonRequest(url, headers, buildAttemptPayload('rich'), options.timeoutMs);

  // Adaptive fallback 1: if provider rejects response_format / temperature / max_tokens with HTTP 400, retry minimal payload
  if (res.status === 400) {
    res = await postJsonRequest(url, headers, buildAttemptPayload('minimal'), options.timeoutMs);
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(extractApiErrorDetail(res.bodyText, res.status));
  }

  let parsedEnvelope = JSON.parse(res.bodyText) as {
    choices?: Array<{
      finish_reason?: string;
      message?: {
        content?: string | Array<{ type?: string; text?: string }> | null;
        reasoning_content?: string | null;
      };
    }>;
  };
  let extracted = extractOpenAiChoiceText(parsedEnvelope);

  // Adaptive fallback 2: thinking/hybrid models (e.g. deepseek-flash) may exhaust max_tokens inside reasoning_content
  // leaving content empty or truncated; retry once WITHOUT max_tokens & response_format so the server's full default limit applies.
  if ((!extracted.text || extracted.finishReason === 'length') && !reasoning) {
    const retryRes = await postJsonRequest(
      url,
      headers,
      buildAttemptPayload('minimal'),
      options.timeoutMs
    );
    if (retryRes.status >= 200 && retryRes.status < 300) {
      parsedEnvelope = JSON.parse(retryRes.bodyText);
      extracted = extractOpenAiChoiceText(parsedEnvelope);
    }
  }

  if (!extracted.text) {
    if (extracted.finishReason === 'length' || extracted.reasoningText) {
      throw new Error(
        `模型思考内容过长导致正文输出为空 (${extracted.finishReason || 'empty'})，建议重试或切换为 deepseek-chat`
      );
    }
    throw new Error(
      `模型返回内容为空 (${extracted.finishReason || 'no_content'})，请确认模型名称与接口格式正确`
    );
  }

  return {
    text: extracted.text,
    finishReason: extracted.finishReason,
  };
}

// ---------- Connection Test ----------

export async function testAiConnection(
  config: AiConfig
): Promise<{ ok: boolean; message: string; latencyMs?: number }> {
  const start = Date.now();
  try {
    const reply = await callLlmText(
      config,
      '你是一个连接测试助手。请直接回复两个字母：OK',
      '请回复 OK',
      { maxTokens: 256, timeoutMs: 25000, expectJson: false }
    );
    const latencyMs = Date.now() - start;
    const preview = reply.text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().slice(0, 30);
    return {
      ok: true,
      latencyMs,
      message: `连接成功（${latencyMs}ms）· 模型响应：${preview || 'OK'}`,
    };
  } catch (err) {
    const message =
      err instanceof Error &&
      (/HTTP \d+|认证失败|接口或模型|请求过于频繁|模型服务端|请先填写|未返回|返回内容为空|思考内容过长|长度限制/.test(
        err.message
      ))
        ? err.message
        : formatNetworkError(err);
    return { ok: false, message };
  }
}

// ---------- Privacy-Safe Multi-Period Summary + Representative Notes Digest ----------

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildPeriodDigest(
  period: AiAnalysisPeriodKey,
  now: Date,
  scopedTransactions: Transaction[],
  state: AppState
) {
  const analytics = computePeriodAnalytics(
    scopedTransactions,
    period,
    now,
    state.categories,
    state.tags,
    state.settings.activeBookId
  );

  const catMap = new Map(state.categories.map((c) => [c.id, c.name]));
  const { start, end } = getPeriodRange(period, now);
  const periodExpenses = scopedTransactions.filter((t) => {
    if (t.bookId !== state.settings.activeBookId || t.type !== 'expense') return false;
    const dt = parseTxDate(t.date);
    return dt >= start && dt <= end;
  });

  // Top 5 largest single expenses (note truncated for privacy & token budget)
  const topSingleExpenses = analytics.topExpenses.slice(0, 5).map((tx) => ({
    date: tx.date.slice(0, 10),
    category: catMap.get(tx.categoryId) || '未分类',
    amount: round2(tx.amount),
    note: (tx.note || '').trim().slice(0, 24) || undefined,
    satisfaction: tx.satisfaction,
  }));

  // High-frequency note/item patterns (occurring >= 2 times)
  const freqMap = new Map<string, { count: number; total: number; category: string }>();
  for (const tx of periodExpenses) {
    const cleanNote = (tx.note || '').trim().replace(/\s+/g, ' ').slice(0, 18);
    if (!cleanNote) continue;
    const catName = catMap.get(tx.categoryId) || '未分类';
    const key = `${catName}::${cleanNote}`;
    const prev = freqMap.get(key) || { count: 0, total: 0, category: catName };
    prev.count += 1;
    prev.total += tx.amount;
    freqMap.set(key, prev);
  }
  const highFreqPatterns = Array.from(freqMap.entries())
    .filter(([, v]) => v.count >= 2)
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 5)
    .map(([key, v]) => ({
      item: key.split('::')[1],
      category: v.category,
      count: v.count,
      total: round2(v.total),
    }));

  // Representative impulse / regret expenses (up to 3)
  const impulseSamples = periodExpenses
    .filter((t) => t.satisfaction === 'impulse' || t.satisfaction === 'regret')
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3)
    .map((tx) => ({
      date: tx.date.slice(0, 10),
      category: catMap.get(tx.categoryId) || '未分类',
      amount: round2(tx.amount),
      note: (tx.note || '').trim().slice(0, 20) || undefined,
      feeling: tx.satisfaction === 'regret' ? '后悔' : '冲动',
    }));

  return {
    period,
    label: formatPeriodLabel(period, now),
    txCount: analytics.count,
    expense: round2(analytics.expense),
    income: round2(analytics.income),
    balance: round2(analytics.balance),
    savingsRatePct: analytics.savingsRate,
    prevExpense: round2(analytics.prevExpense),
    expenseDeltaPct: analytics.expenseDeltaPct,
    prevIncome: round2(analytics.prevIncome),
    incomeDeltaPct: analytics.incomeDeltaPct,
    avgDailyExpense: round2(analytics.avgDailyExpense),
    avgPerExpenseTx: round2(analytics.avgPerExpenseTx),
    medianExpenseTx: round2(analytics.medianExpenseTx),
    projectedExpense: analytics.projectedExpense !== null ? round2(analytics.projectedExpense) : null,
    isProjectedComparison: analytics.isProjectedComparison,
    elapsedDays: analytics.elapsedDays,
    activeSpendDays: analytics.activeSpendDays,
    noSpendDays: analytics.noSpendDays,
    totalPeriodDays: analytics.totalPeriodDays,
    engelPct: analytics.engelCoefficient,
    worthRatePct: analytics.worthRate,
    impulseTotal: round2(analytics.impulseTotal),
    workdayAvgDaily: round2(analytics.workdayAvgDaily),
    weekendAvgDaily: round2(analytics.weekendAvgDaily),
    latteFactor: analytics.latteFactor
      ? {
          label: analytics.latteFactor.label,
          count: analytics.latteFactor.count,
          total: round2(analytics.latteFactor.total),
          annualProjection: round2(analytics.latteFactor.annualProjection),
        }
      : null,
    topExpenseCategories: analytics.expenseByCategory.slice(0, 8).map((c) => ({
      name: c.category.name,
      amount: round2(c.amount),
      pct: c.percentage,
      count: c.count,
      avgPerTx: round2(c.avgPerTx),
      deltaPct: c.deltaPct,
    })),
    risingCategories: analytics.expenseMovers.rising.slice(0, 3).map((m) => ({
      name: m.category.name,
      deltaAmount: round2(m.deltaAmount),
      deltaPct: m.deltaPct,
    })),
    fallingCategories: analytics.expenseMovers.falling.slice(0, 3).map((m) => ({
      name: m.category.name,
      deltaAmount: round2(m.deltaAmount),
      deltaPct: m.deltaPct,
    })),
    topIncomeCategories: analytics.incomeByCategory.slice(0, 4).map((c) => ({
      name: c.category.name,
      amount: round2(c.amount),
      pct: c.percentage,
    })),
    topTags: analytics.tagBreakdown.slice(0, 5).map((t) => ({
      name: t.tag.name,
      amount: round2(t.amount),
      count: t.count,
    })),
    topSingleExpenses,
    highFreqPatterns,
    impulseSamples,
  };
}

function getToneInstruction(tone: AiTone): string {
  if (tone === 'strict') {
    return '语气风格：犀利坦诚的理性财务教练，直击浪费和冲动消费痛点，给出量化省钱动作，但不冒犯。';
  }
  if (tone === 'warm') {
    return '语气风格：温和鼓励的贴心财务伙伴，先肯定做得好的消费习惯，再温柔提醒风险与改进点。';
  }
  return '语气风格：专业清晰、客观友好的个人财务顾问，基于真实数字给出精准洞察与可执行建议。';
}

// ---------- Robust JSON Parsing & Normalization ----------

function repairCommonJsonIssues(input: string): string {
  // 1. Escape raw newlines / carriage returns / tabs that appear inside quoted JSON strings
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        // skip raw CR inside string
      } else if (ch === '\t') {
        out += ' ';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') inString = true;
      out += ch;
    }
  }
  // 2. Remove trailing commas before closing } or ]
  return out.replace(/,\s*([}\]])/g, '$1');
}

function tryParseJsonCandidate(candidate: string): Record<string, Record<string, unknown>> | null {
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('{')) return null;
  for (const variant of [trimmed, repairCommonJsonIssues(trimmed)]) {
    try {
      const parsed = JSON.parse(variant);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, Record<string, unknown>>;
      }
    } catch {
      // try next variant
    }
  }
  return null;
}

function extractBalancedJsonObjects(text: string): string[] {
  const results: string[] = [];
  let inString = false;
  let escaped = false;
  let depth = 0;
  let start = -1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        results.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return results;
}

function parseLlmJsonObject(raw: string): Record<string, Record<string, unknown>> | null {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim();

  // 1. Direct parse
  const direct = tryParseJsonCandidate(cleaned);
  if (direct && (direct.month || direct.quarter || direct.year)) return direct;

  // 2. Markdown code fences
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let m: RegExpExecArray | null;
  while ((m = fenceRegex.exec(cleaned)) !== null) {
    const parsed = tryParseJsonCandidate(m[1] || '');
    if (parsed && (parsed.month || parsed.quarter || parsed.year)) return parsed;
  }

  // 3. Balanced top-level JSON objects
  const objects = extractBalancedJsonObjects(cleaned);
  for (const objStr of objects) {
    const parsed = tryParseJsonCandidate(objStr);
    if (parsed && (parsed.month || parsed.quarter || parsed.year)) return parsed;
  }

  // 4. Fallback slice from first { to last }
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first >= 0 && last > first) {
    const parsed = tryParseJsonCandidate(cleaned.slice(first, last + 1));
    if (parsed) return parsed;
  }

  return direct;
}

function toStringList(val: unknown, maxLen = 4): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((s) => s.length > 0)
    .slice(0, maxLen);
}

function normalizePeriodReport(
  raw: Record<string, unknown> | undefined,
  period: AiAnalysisPeriodKey,
  fallbackLabel: string
): AiPeriodReport {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const rawScore = Number(obj.healthScore);
  const healthScore = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(100, Math.round(rawScore)))
    : 75;

  const personaTitle =
    typeof obj.personaTitle === 'string' && obj.personaTitle.trim()
      ? obj.personaTitle.trim().slice(0, 20)
      : '平衡型生活家';

  const personaEmoji =
    typeof obj.personaEmoji === 'string' && obj.personaEmoji.trim()
      ? obj.personaEmoji.trim().slice(0, 4)
      : '✨';

  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim()
      : '该周期已纳入 AI 消费分析，建议持续记录每一笔收支以获得更精准的趋势洞察。';

  const highlights = toStringList(obj.highlights, 3);
  const risks = toStringList(obj.risks, 3);
  const suggestions = toStringList(obj.suggestions, 3);

  return {
    period,
    periodLabel: fallbackLabel,
    personaTitle,
    personaEmoji,
    healthScore,
    summary,
    highlights:
      highlights.length > 0 ? highlights : ['保持了记账习惯，账目结构清晰可见'],
    risks: risks.length > 0 ? risks : ['暂无显著异常支出，继续留意高频小额消费'],
    suggestions:
      suggestions.length > 0
        ? suggestions
        : ['为高频支出分类设定合理预算上限，定期复盘结余率'],
  };
}

export async function requestDailyAiAnalysis(
  state: AppState,
  now = new Date()
): Promise<{
  ok: boolean;
  reports?: AiAnalysisReports;
  accountScope: string;
  error?: string;
}> {
  const cfg = state.aiConfig;
  if (!cfg || !cfg.apiKey.trim()) {
    return { ok: false, accountScope: '全部账户', error: '尚未配置大模型 API Key' };
  }

  const validDefaultAccIds = (state.settings.statsDefaultAccountIds || []).filter((id) =>
    state.accounts.some((a) => a.id === id)
  );
  const scopedTx = filterTransactionsByAccounts(state.transactions, validDefaultAccIds);
  const scopeInfo = buildAccountScopeLabel(validDefaultAccIds, state.accounts);

  const baseCode = getBaseCurrencyCode(state.settings);
  const currencySymbol = getCurrencySymbol(baseCode);
  const activeBook = state.books.find((b) => b.id === state.settings.activeBookId);

  const monthDigest = buildPeriodDigest('month', now, scopedTx, state);
  const quarterDigest = buildPeriodDigest('quarter', now, scopedTx, state);
  const yearDigest = buildPeriodDigest('year', now, scopedTx, state);

  const catMap = new Map(state.categories.map((c) => [c.id, c.name]));
  const budgetSummary = {
    period: state.budget.period,
    totalAmount: state.budget.totalAmount,
    categoryLimits: Object.entries(state.budget.categoryLimits || {})
      .filter(([, lim]) => lim > 0)
      .slice(0, 6)
      .map(([cid, lim]) => ({ category: catMap.get(cid) || cid, limit: lim })),
  };

  const goalsSummary = state.savingsGoals.slice(0, 4).map((g) => ({
    name: g.name,
    current: round2(g.currentAmount),
    target: round2(g.targetAmount),
    pct: g.targetAmount > 0 ? Math.round((g.currentAmount / g.targetAmount) * 100) : 0,
    deadline: g.deadline || undefined,
  }));

  const dataBundle = {
    today: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`,
    bookName: activeBook?.name || '日常账本',
    accountScope: scopeInfo.display,
    currency: `${baseCode} (${currencySymbol})`,
    budget: budgetSummary,
    savingsGoals: goalsSummary,
    periods: {
      month: monthDigest,
      quarter: quarterDigest,
      year: yearDigest,
    },
  };

  const systemPrompt = [
    '你是“流光记账 (LumiLedger)”内置的资深个人财务分析专家。',
    getToneInstruction(cfg.tone || 'balanced'),
    '请根据用户提供的「本月、本季、本年」统计汇总与高频/大额代表性消费摘要，一次性分别生成 month、quarter、year 三个维度的结构化消费诊断报告。',
    '严格要求：',
    '1. 必须仅输出一个合法的 JSON 对象（不要输出任何 Markdown 解释文字，避免冗长思考，直接输出标准 JSON；字符串内不得出现未转义的双引号或换行符）。',
    '2. JSON 顶层结构必须严格为：{"month": {...}, "quarter": {...}, "year": {...}}。',
    '3. 每个周期对象包含字段：',
    '   - personaTitle (字符串，4~10字，贴合该周期消费特征的人格称号)',
    '   - personaEmoji (单个代表性 Emoji)',
    '   - healthScore (0~100整数，结合储蓄率、冲动占比、预算达成与消费结构综合评分)',
    '   - summary (字符串，50~100字，引用具体金额/占比/环比/代表性备注给出精准总评)',
    '   - highlights (字符串数组，2~3条，每条16~40字，突出正面亮点或控制良好的类目)',
    '   - risks (字符串数组，1~3条，每条16~40字，指出增长过快分类、高频小额拿铁因子或冲动消费提醒)',
    '   - suggestions (字符串数组，2~3条，每条16~42字，给出具体可落地的预算/省钱/攒钱建议)',
    '4. 如果某个周期 txCount 为 0，请客观说明该周期暂无记录，healthScore 给 80，并给出轻量化记账起步建议，不要编造不存在的数字。',
    '5. 当周期字段 isProjectedComparison 为 true 时，表示该周期尚未结束，expenseDeltaPct、topExpenseCategories[].deltaPct 与 rising/fallingCategories 均为「按当前日均推算的期末预估支出」对比上期完整周期的环比结果，点评环比时请注明按预估口径。',
    '6. 全文使用简体中文，金额单位与输入币种保持一致。',
  ].join('\n');

  const userPrompt = `请直接返回符合上述结构的 JSON 对象。以下是用户截至 ${dataBundle.today} 的账本消费统计摘要（JSON）：\n${JSON.stringify(dataBundle)}`;

  try {
    const llmRes = await callLlmText(cfg, systemPrompt, userPrompt, {
      maxTokens: 8192,
      timeoutMs: 90000,
      expectJson: true,
    });
    const parsed = parseLlmJsonObject(llmRes.text);
    if (!parsed || (!parsed.month && !parsed.quarter && !parsed.year)) {
      if (llmRes.finishReason === 'length' || llmRes.finishReason === 'MAX_TOKENS') {
        return {
          ok: false,
          accountScope: scopeInfo.display,
          error: '大模型输出被长度截断导致 JSON 不完整，请重试或切换为 deepseek-chat',
        };
      }
      const snippet = llmRes.text.replace(/\s+/g, ' ').slice(0, 48);
      return {
        ok: false,
        accountScope: scopeInfo.display,
        error: `大模型返回内容解析失败（非标准 JSON${snippet ? `：${snippet}…` : ''}），请点击重新同步或更换模型`,
      };
    }

    const reports: AiAnalysisReports = {
      month: normalizePeriodReport(parsed.month, 'month', monthDigest.label),
      quarter: normalizePeriodReport(parsed.quarter, 'quarter', quarterDigest.label),
      year: normalizePeriodReport(parsed.year, 'year', yearDigest.label),
    };

    return {
      ok: true,
      reports,
      accountScope: scopeInfo.display,
    };
  } catch (err) {
    const error =
      err instanceof SyntaxError
        ? '大模型返回内容解析失败（非标准 JSON），请点击重新同步或更换模型'
        : err instanceof Error &&
            /HTTP \d+|认证失败|接口或模型|请求过于频繁|模型服务端|请先填写|未返回|返回内容为空|思考内容过长|长度限制/.test(
              err.message
            )
          ? err.message
          : formatNetworkError(err);
    return {
      ok: false,
      accountScope: scopeInfo.display,
      error,
    };
  }
}
