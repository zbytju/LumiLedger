export type PeriodType = 'day' | 'week' | 'month' | 'quarter' | 'year';

export type TransactionType = 'expense' | 'income' | 'transfer';

export type SatisfactionLevel = 'worth' | 'good' | 'neutral' | 'impulse' | 'regret';

export type ThemeId = 'aurora' | 'mint' | 'peach' | 'nebula';

export type AccountType = 'cash' | 'ewallet' | 'bank' | 'credit' | 'investment';

export type CurrencyCode =
  | 'CNY'
  | 'USD'
  | 'HKD'
  | 'EUR'
  | 'JPY'
  | 'GBP'
  | 'TWD'
  | 'KRW'
  | 'SGD'
  | 'AUD'
  | 'CAD';

export interface ExchangeRatesState {
  base: 'CNY';
  rates: Record<string, number>;
  updatedAt: number;
  source: 'live' | 'fallback';
}

export interface Transaction {
  id: string;
  bookId: string;
  type: TransactionType;
  amount: number;
  currency?: CurrencyCode;
  originalAmount?: number;
  exchangeRate?: number;
  categoryId: string;
  accountId: string;
  toAccountId?: string;
  tagIds: string[];
  /** ISO local datetime string: YYYY-MM-DDTHH:mm */
  date: string;
  note: string;
  satisfaction?: SatisfactionLevel;
  createdAt: number;
}

export interface Category {
  id: string;
  name: string;
  type: 'expense' | 'income';
  /** lucide icon key or emoji character */
  icon: string;
  color: string;
  gradient: string;
  isCustom: boolean;
  order: number;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
  currency?: CurrencyCode;
  icon: string;
  color: string;
  includeInTotal: boolean;
}

export interface LedgerBook {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export interface BudgetConfig {
  period: 'week' | 'month' | 'quarter' | 'year';
  totalAmount: number;
  categoryLimits: Record<string, number>;
}

export interface SavingsRecord {
  id: string;
  amount: number;
  date: string;
  note: string;
  accountId?: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  icon: string;
  color: string;
  targetAmount: number;
  currentAmount: number;
  deadline?: string;
  note?: string;
  accountId?: string;
  records: SavingsRecord[];
}

export interface RecurringRule {
  id: string;
  name: string;
  type: 'expense' | 'income';
  amount: number;
  categoryId: string;
  accountId: string;
  cycle: PeriodType;
  dayOfCycle: number;
  nextRunDate: string; // YYYY-MM-DD
  autoRecord: boolean;
  enabled: boolean;
  note: string;
}

export interface QuickTemplate {
  id: string;
  name: string;
  type: 'expense' | 'income';
  amount: number;
  categoryId: string;
  accountId: string;
  tagIds: string[];
  note: string;
}

export interface WebDavConfig {
  url: string;
  username: string;
  password: string;
  remotePath: string;
  lastSyncAt?: number;
  autoSync: boolean;
}

export type AiProviderId =
  | 'deepseek'
  | 'openai'
  | 'gemini'
  | 'claude'
  | 'qwen'
  | 'zhipu'
  | 'siliconflow'
  | 'custom';

export type AiApiFormat = 'openai-compatible' | 'gemini' | 'anthropic';

export type AiTone = 'balanced' | 'strict' | 'warm';

export type AiAnalysisPeriodKey = 'month' | 'quarter' | 'year';

export type AiSyncStatus = 'idle' | 'syncing' | 'success' | 'failed';

export interface AiConfig {
  enabled: boolean;
  provider: AiProviderId;
  apiFormat: AiApiFormat;
  baseUrl: string;
  apiKey: string;
  model: string;
  tone: AiTone;
  autoDailySync: boolean;
  /** undefined = follow statsDefaultAccountIds; [] = all accounts; non-empty = selected account IDs */
  accountIds?: string[];
}

export interface AiPeriodReport {
  period: PeriodType;
  periodLabel: string;
  personaTitle: string;
  personaEmoji: string;
  healthScore: number;
  summary: string;
  highlights: string[];
  risks: string[];
  suggestions: string[];
}

export interface AiAnalysisReports {
  month: AiPeriodReport;
  quarter: AiPeriodReport;
  year: AiPeriodReport;
}

export interface AiScopedReportCacheEntry {
  cacheKey: string;
  bookId: string;
  period: PeriodType;
  periodStartKey: string;
  periodLabel: string;
  accountIds: string[];
  accountScope: string;
  providerLabel: string;
  model: string;
  syncedAt: number;
  report: AiPeriodReport;
}

export interface AiAnalysisState {
  status: AiSyncStatus;
  lastAttemptDate?: string;
  lastAttemptAt?: number;
  lastSuccessDate?: string;
  lastSuccessAt?: number;
  lastError?: string;
  interrupted?: boolean;
  activeSyncToken?: string;
  reportProviderLabel?: string;
  reportModel?: string;
  reportBookId?: string;
  reportAccountIds?: string[];
  reportAccountScope?: string;
  reports?: AiAnalysisReports;
  scopedCache?: Record<string, AiScopedReportCacheEntry>;
}

export interface AppSettings {
  theme: ThemeId;
  currency: string;
  baseCurrency?: CurrencyCode;
  defaultAccountId?: string;
  statsDefaultAccountIds?: string[];
  assetsDefaultAccountIds?: string[];
  hideAmounts: boolean;
  pinEnabled: boolean;
  pinCode: string;
  activeBookId: string;
  hasLoadedDemo: boolean;
  hasSyncedCloud: boolean;
}

export interface CustomAchievement {
  id: string;
  title: string;
  desc: string;
  icon: string;
  color: string;
  mode: 'manual' | 'txCount' | 'streakDays' | 'savingsTotal';
  targetValue?: number;
  manualUnlocked?: boolean;
  createdAt: number;
}

export interface AppState {
  version: number;
  transactions: Transaction[];
  categories: Category[];
  tags: Tag[];
  accounts: Account[];
  books: LedgerBook[];
  budget: BudgetConfig;
  savingsGoals: SavingsGoal[];
  recurringRules: RecurringRule[];
  templates: QuickTemplate[];
  customAchievements: CustomAchievement[];
  hiddenAchievementIds: string[];
  webdav: WebDavConfig;
  aiConfig?: AiConfig;
  aiAnalysis?: AiAnalysisState;
  exchangeRates?: ExchangeRatesState;
  settings: AppSettings;
}

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
  color: string;
}

export interface AchievementStatus extends AchievementDef {
  unlocked: boolean;
  progress: number; // 0..100
  progressText: string;
  isCustom?: boolean;
  mode?: CustomAchievement['mode'];
  targetValue?: number;
  manualUnlocked?: boolean;
}
