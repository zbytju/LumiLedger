import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { AppSettings, CurrencyCode, ExchangeRatesState } from '../types';
import { formatMoney } from './calculator';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  flag: string;
}

export const CURRENCY_LIST: CurrencyMeta[] = [
  { code: 'CNY', symbol: '¥', name: '人民币', flag: '🇨🇳' },
  { code: 'USD', symbol: '$', name: '美元', flag: '🇺🇸' },
  { code: 'HKD', symbol: 'HK$', name: '港币', flag: '🇭🇰' },
  { code: 'EUR', symbol: '€', name: '欧元', flag: '🇪🇺' },
  { code: 'JPY', symbol: 'JP¥', name: '日元', flag: '🇯🇵' },
  { code: 'GBP', symbol: '£', name: '英镑', flag: '🇬🇧' },
  { code: 'TWD', symbol: 'NT$', name: '新台币', flag: '🇹🇼' },
  { code: 'KRW', symbol: '₩', name: '韩元', flag: '🇰🇷' },
  { code: 'SGD', symbol: 'S$', name: '新加坡元', flag: '🇸🇬' },
  { code: 'AUD', symbol: 'A$', name: '澳元', flag: '🇦🇺' },
  { code: 'CAD', symbol: 'C$', name: '加元', flag: '🇨🇦' },
];

export const DEFAULT_RATES_FROM_CNY: Record<CurrencyCode, number> = {
  CNY: 1,
  USD: 0.138,
  HKD: 1.075,
  EUR: 0.13,
  JPY: 21.1,
  GBP: 0.109,
  TWD: 4.48,
  KRW: 193.0,
  SGD: 0.185,
  AUD: 0.212,
  CAD: 0.194,
};

export function createDefaultExchangeRates(): ExchangeRatesState {
  return {
    base: 'CNY',
    rates: { ...DEFAULT_RATES_FROM_CNY },
    updatedAt: 0,
    source: 'fallback',
  };
}

export function inferCurrencyCode(symbolOrCode?: string): CurrencyCode {
  if (!symbolOrCode) return 'CNY';
  const upper = symbolOrCode.trim().toUpperCase();
  const byCode = CURRENCY_LIST.find((c) => c.code === upper);
  if (byCode) return byCode.code;
  const bySymbol = CURRENCY_LIST.find((c) => c.symbol.toUpperCase() === upper);
  if (bySymbol) return bySymbol.code;
  return 'CNY';
}

export function getBaseCurrencyCode(
  settings: Pick<AppSettings, 'currency' | 'baseCurrency'>
): CurrencyCode {
  if (settings.baseCurrency) return settings.baseCurrency;
  return inferCurrencyCode(settings.currency);
}

export function getCurrencyMeta(code?: CurrencyCode): CurrencyMeta {
  return CURRENCY_LIST.find((c) => c.code === code) || CURRENCY_LIST[0];
}

export function getCurrencySymbol(code?: CurrencyCode): string {
  return getCurrencyMeta(code).symbol;
}

export function getConversionRate(
  from: CurrencyCode,
  to: CurrencyCode,
  ratesFromCny?: Record<string, number>
): number {
  if (from === to) return 1;
  const rates = ratesFromCny || DEFAULT_RATES_FROM_CNY;
  const fromRate = rates[from] ?? DEFAULT_RATES_FROM_CNY[from] ?? 1;
  const toRate = rates[to] ?? DEFAULT_RATES_FROM_CNY[to] ?? 1;
  if (!Number.isFinite(fromRate) || !Number.isFinite(toRate) || fromRate <= 0 || toRate <= 0) {
    return 1;
  }
  return toRate / fromRate;
}

export function convertAmount(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  ratesFromCny?: Record<string, number>
): number {
  if (from === to) return Math.round(amount * 100) / 100;
  const rate = getConversionRate(from, to, ratesFromCny);
  return Math.round(amount * rate * 100) / 100;
}

export function formatCurrencyMoney(
  amount: number,
  code: CurrencyCode,
  hide = false
): string {
  return formatMoney(amount, getCurrencySymbol(code), hide);
}

async function httpGetJson(url: string): Promise<Record<string, unknown>> {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.get({
      url,
      connectTimeout: 7000,
      readTimeout: 7000,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status}`);
    }
    if (typeof res.data === 'string') {
      return JSON.parse(res.data) as Record<string, unknown>;
    }
    return (res.data || {}) as Record<string, unknown>;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLiveExchangeRates(): Promise<{
  ok: boolean;
  data?: ExchangeRatesState;
  error?: string;
}> {
  const endpoints = [
    'https://open.er-api.com/v6/latest/CNY',
    'https://api.frankfurter.app/latest?from=CNY',
  ];

  let lastErr = '';
  for (const url of endpoints) {
    try {
      const json = await httpGetJson(url);
      const rawRates = json.rates as Record<string, unknown> | undefined;
      if (rawRates && typeof rawRates.USD === 'number' && rawRates.USD > 0) {
        const merged: Record<string, number> = { ...DEFAULT_RATES_FROM_CNY, CNY: 1 };
        for (const item of CURRENCY_LIST) {
          const v = rawRates[item.code];
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
            merged[item.code] = v;
          }
        }
        return {
          ok: true,
          data: {
            base: 'CNY',
            rates: merged,
            updatedAt: Date.now(),
            source: 'live',
          },
        };
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    ok: false,
    error: lastErr || '暂时无法连接实时汇率服务，将继续使用本地基准汇率',
  };
}
