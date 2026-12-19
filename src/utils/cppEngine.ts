import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Account, Category, Transaction } from '../types';
import { evaluateExpression } from './calculator';
import { type ParsedCsvResult, parseSmartCsv } from './csv';

interface LumiCppEnginePlugin {
  getEngineInfo(): Promise<{ json: string }>;
  evaluateExpression(options: { expr: string }): Promise<{ result: number }>;
  analyzePeriod(options: { payloadJson: string }): Promise<{ json: string }>;
  parseSmartCsv(options: { csvText: string }): Promise<{ json: string }>;
  computeChecksum(options: { data: string }): Promise<{ checksum: string }>;
}

const LumiCppEngine = registerPlugin<LumiCppEnginePlugin>('LumiCppEngine');

export interface CppEngineInfo {
  engine: string;
  cppStandard: number;
  abi: string;
  version: string;
  isNative: boolean;
}

export interface CppPeriodAnalytics {
  expense: number;
  income: number;
  balance: number;
  count: number;
  avgDailyExpense: number;
  engelCoefficient: number;
  engelLabel: string;
  worthRate: number;
  impulseTotal: number;
  peakWeekday: string;
  personaTitle: string;
  personaEmoji: string;
  latteFactor: {
    label: string;
    count: number;
    total: number;
    annualProjection: number;
  } | null;
  engineTimeUs: number;
}

export async function getCppEngineInfo(): Promise<CppEngineInfo> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { json } = await LumiCppEngine.getEngineInfo();
      const parsed = JSON.parse(json) as Omit<CppEngineInfo, 'isNative'>;
      return { ...parsed, isNative: true };
    } catch {
      // Fallback below
    }
  }
  return {
    engine: 'LumiLedger TS Fallback (APK 将启用 C++17 NDK liblumiledger_core.so)',
    cppStandard: 201703,
    abi: 'web-preview',
    version: '1.0.0',
    isNative: false,
  };
}

export async function cppEvaluateExpression(expr: string): Promise<number | null> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { result } = await LumiCppEngine.evaluateExpression({ expr });
      return Number.isFinite(result) ? result : null;
    } catch {
      // Fallback to TS evaluator
    }
  }
  return evaluateExpression(expr);
}

export async function cppAnalyzePeriod(
  transactions: Transaction[],
  categories: Category[],
  daysSpan: number
): Promise<CppPeriodAnalytics | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const foodCategoryIds = categories
      .filter((c) => c.id === 'cat-food' || c.id === 'cat-coffee' || /餐|吃|饭|食|咖啡|奶茶/.test(c.name))
      .map((c) => c.id);
    const categoryNames: Record<string, string> = {};
    for (const c of categories) categoryNames[c.id] = c.name;

    const payloadJson = JSON.stringify({
      daysSpan,
      foodCategoryIds,
      categoryNames,
      transactions: transactions.map((t) => ({
        type: t.type,
        amount: t.amount,
        categoryId: t.categoryId,
        date: t.date,
        satisfaction: t.satisfaction || '',
      })),
    });

    const { json } = await LumiCppEngine.analyzePeriod({ payloadJson });
    return JSON.parse(json) as CppPeriodAnalytics;
  } catch {
    return null;
  }
}

export async function cppParseSmartCsv(
  csvText: string,
  categories: Category[],
  accounts: Account[],
  activeBookId: string
): Promise<ParsedCsvResult> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { json } = await LumiCppEngine.parseSmartCsv({ csvText });
      const raw = JSON.parse(json) as {
        source: ParsedCsvResult['source'];
        skipped: number;
        transactions: Array<{
          type: 'expense' | 'income';
          amount: number;
          categoryId: string;
          date: string;
          note: string;
          accountHint: string;
        }>;
      };
      const defaultAccId = accounts[0]?.id || 'acc-wechat';
      const transactions: Transaction[] = raw.transactions.map((item, idx) => {
        const matchedAcc =
          accounts.find(
            (a) => item.accountHint && (item.accountHint.includes(a.name) || a.name.includes(item.accountHint))
          ) ||
          (raw.source === 'wechat'
            ? accounts.find((a) => a.name.includes('微信'))
            : raw.source === 'alipay'
              ? accounts.find((a) => a.name.includes('支付宝'))
              : undefined);
        return {
          id: `imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          bookId: activeBookId,
          type: item.type,
          amount: item.amount,
          categoryId: categories.some((c) => c.id === item.categoryId)
            ? item.categoryId
            : item.type === 'expense'
              ? 'cat-other'
              : 'inc-side',
          accountId: matchedAcc?.id || defaultAccId,
          tagIds: [],
          date: item.date,
          note: item.note,
          createdAt: Date.now() + idx,
        };
      });
      return { source: raw.source, transactions, skipped: raw.skipped };
    } catch {
      // Fallback below
    }
  }
  return parseSmartCsv(csvText, categories, accounts, activeBookId);
}

export async function cppComputeChecksum(data: string): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { checksum } = await LumiCppEngine.computeChecksum({ data });
      return checksum;
    } catch {
      // Fallback below
    }
  }
  // FNV-1a 32-bit JS fallback for web preview
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) {
    h ^= data.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export async function runCppEngineSelfTest(): Promise<{
  ok: boolean;
  info: CppEngineInfo;
  exprResult: number | null;
  checksum: string;
  latencyMs: number;
}> {
  const t0 = performance.now();
  const info = await getCppEngineInfo();
  const exprResult = await cppEvaluateExpression('(18.5 + 21.5) ÷ 2 + 5');
  const checksum = await cppComputeChecksum('LumiLedger-C++17-Verify');
  const latencyMs = Math.round((performance.now() - t0) * 100) / 100;
  return {
    ok: exprResult === 25,
    info,
    exprResult,
    checksum,
    latencyMs,
  };
}
