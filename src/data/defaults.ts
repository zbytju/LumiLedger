import type {
  Account,
  AchievementDef,
  AiAnalysisState,
  AiConfig,
  AppState,
  Category,
  LedgerBook,
  QuickTemplate,
  RecurringRule,
  SatisfactionLevel,
  SavingsGoal,
  Tag,
  Transaction,
} from '../types';
import { createDefaultExchangeRates } from '../utils/currency';

export const DEFAULT_EXPENSE_CATEGORIES: Category[] = [
  { id: 'cat-food', name: '吃饭餐饮', type: 'expense', icon: 'Utensils', color: '#F97316', gradient: 'linear-gradient(135deg, #FB923C, #F97316)', isCustom: false, order: 1 },
  { id: 'cat-coffee', name: '奶茶咖啡', type: 'expense', icon: 'Coffee', color: '#A855F7', gradient: 'linear-gradient(135deg, #C084FC, #9333EA)', isCustom: false, order: 2 },
  { id: 'cat-transport', name: '交通出行', type: 'expense', icon: 'Car', color: '#0EA5E9', gradient: 'linear-gradient(135deg, #38BDF8, #0284C7)', isCustom: false, order: 3 },
  { id: 'cat-daily', name: '日用生活', type: 'expense', icon: 'ShoppingBasket', color: '#10B981', gradient: 'linear-gradient(135deg, #34D399, #059669)', isCustom: false, order: 4 },
  { id: 'cat-shopping', name: '购物服饰', type: 'expense', icon: 'ShoppingBag', color: '#EC4899', gradient: 'linear-gradient(135deg, #F472B6, #DB2777)', isCustom: false, order: 5 },
  { id: 'cat-housing', name: '住房水电', type: 'expense', icon: 'Home', color: '#6366F1', gradient: 'linear-gradient(135deg, #818CF8, #4F46E5)', isCustom: false, order: 6 },
  { id: 'cat-fun', name: '娱乐休闲', type: 'expense', icon: 'Gamepad2', color: '#8B5CF6', gradient: 'linear-gradient(135deg, #A78BFA, #7C3AED)', isCustom: false, order: 7 },
  { id: 'cat-health', name: '医疗健康', type: 'expense', icon: 'HeartPulse', color: '#EF4444', gradient: 'linear-gradient(135deg, #F87171, #DC2626)', isCustom: false, order: 8 },
  { id: 'cat-study', name: '学习提升', type: 'expense', icon: 'BookOpen', color: '#14B8A6', gradient: 'linear-gradient(135deg, #2DD4BF, #0D9488)', isCustom: false, order: 9 },
  { id: 'cat-social', name: '人情社交', type: 'expense', icon: 'Gift', color: '#F43F5E', gradient: 'linear-gradient(135deg, #FB7185, #E11D48)', isCustom: false, order: 10 },
  { id: 'cat-pet', name: '宠物伙伴', type: 'expense', icon: 'Cat', color: '#F59E0B', gradient: 'linear-gradient(135deg, #FBBF24, #D97706)', isCustom: false, order: 11 },
  { id: 'cat-travel', name: '旅行度假', type: 'expense', icon: 'Plane', color: '#06B6D4', gradient: 'linear-gradient(135deg, #22D3EE, #0891B2)', isCustom: false, order: 12 },
  { id: 'cat-digital', name: '数码电子', type: 'expense', icon: 'Smartphone', color: '#3B82F6', gradient: 'linear-gradient(135deg, #60A5FA, #2563EB)', isCustom: false, order: 13 },
  { id: 'cat-fitness', name: '运动健身', type: 'expense', icon: 'Dumbbell', color: '#22C55E', gradient: 'linear-gradient(135deg, #4ADE80, #16A34A)', isCustom: false, order: 14 },
  { id: 'cat-beauty', name: '美妆护肤', type: 'expense', icon: 'Sparkles', color: '#E879F9', gradient: 'linear-gradient(135deg, #F0ABFC, #C026D3)', isCustom: false, order: 15 },
  { id: 'cat-other', name: '其他支出', type: 'expense', icon: 'MoreHorizontal', color: '#64748B', gradient: 'linear-gradient(135deg, #94A3B8, #475569)', isCustom: false, order: 16 },
];

export const DEFAULT_INCOME_CATEGORIES: Category[] = [
  { id: 'inc-salary', name: '工资薪水', type: 'income', icon: 'Briefcase', color: '#10B981', gradient: 'linear-gradient(135deg, #34D399, #059669)', isCustom: false, order: 1 },
  { id: 'inc-bonus', name: '奖金绩效', type: 'income', icon: 'Award', color: '#F59E0B', gradient: 'linear-gradient(135deg, #FBBF24, #D97706)', isCustom: false, order: 2 },
  { id: 'inc-invest', name: '理财收益', type: 'income', icon: 'TrendingUp', color: '#6366F1', gradient: 'linear-gradient(135deg, #818CF8, #4F46E5)', isCustom: false, order: 3 },
  { id: 'inc-side', name: '兼职副业', type: 'income', icon: 'Zap', color: '#0EA5E9', gradient: 'linear-gradient(135deg, #38BDF8, #0284C7)', isCustom: false, order: 4 },
  { id: 'inc-redpack', name: '红包礼金', type: 'income', icon: 'Gift', color: '#F43F5E', gradient: 'linear-gradient(135deg, #FB7185, #E11D48)', isCustom: false, order: 5 },
  { id: 'inc-refund', name: '报销退税', type: 'income', icon: 'RotateCcw', color: '#14B8A6', gradient: 'linear-gradient(135deg, #2DD4BF, #0D9488)', isCustom: false, order: 6 },
];

export const DEFAULT_TAGS: Tag[] = [
  { id: 'tag-daily', name: '日常', color: '#6366F1' },
  { id: 'tag-party', name: '聚餐', color: '#F97316' },
  { id: 'tag-reimburse', name: '报销', color: '#10B981' },
  { id: 'tag-work', name: '工作', color: '#0EA5E9' },
  { id: 'tag-weekend', name: '周末', color: '#EC4899' },
  { id: 'tag-impulse', name: '剁手', color: '#F43F5E' },
  { id: 'tag-travel', name: '旅行', color: '#06B6D4' },
  { id: 'tag-sub', name: '订阅', color: '#8B5CF6' },
];

export const DEFAULT_ACCOUNTS: Account[] = [
  { id: 'acc-wechat', name: '微信零钱', type: 'ewallet', balance: 2480.5, icon: 'MessageCircle', color: '#10B981', includeInTotal: true },
  { id: 'acc-alipay', name: '支付宝', type: 'ewallet', balance: 5360.0, icon: 'Wallet', color: '#0EA5E9', includeInTotal: true },
  { id: 'acc-cmb', name: '招商银行卡', type: 'bank', balance: 28500.0, icon: 'Landmark', color: '#6366F1', includeInTotal: true },
  { id: 'acc-cash', name: '现金钱包', type: 'cash', balance: 620.0, icon: 'Banknote', color: '#F59E0B', includeInTotal: true },
  { id: 'acc-credit', name: '招商信用卡', type: 'credit', balance: -1850.0, icon: 'CreditCard', color: '#F43F5E', includeInTotal: true },
];

export const DEFAULT_BOOKS: LedgerBook[] = [
  { id: 'book-default', name: '日常账本', icon: 'BookHeart', color: '#6366F1' },
];

export const DEFAULT_TEMPLATES: QuickTemplate[] = [
  { id: 'tpl-breakfast', name: '元气早餐', type: 'expense', amount: 15, categoryId: 'cat-food', accountId: 'acc-wechat', tagIds: ['tag-daily'], note: '早餐豆浆油条/包子' },
  { id: 'tpl-coffee', name: '冰美式/拿铁', type: 'expense', amount: 22, categoryId: 'cat-coffee', accountId: 'acc-alipay', tagIds: ['tag-work'], note: '瑞幸/库迪续命咖啡' },
  { id: 'tpl-metro', name: '地铁通勤', type: 'expense', amount: 5, categoryId: 'cat-transport', accountId: 'acc-alipay', tagIds: ['tag-work'], note: '上下班地铁' },
  { id: 'tpl-lunch', name: '工作日午餐', type: 'expense', amount: 32, categoryId: 'cat-food', accountId: 'acc-wechat', tagIds: ['tag-daily', 'tag-work'], note: '午间简餐' },
];

export const SATISFACTION_META: Record<SatisfactionLevel, { label: string; emoji: string; color: string; bg: string }> = {
  worth: { label: '超值', emoji: '🤩', color: '#10B981', bg: 'rgba(16, 185, 129, 0.14)' },
  good: { label: '满意', emoji: '🙂', color: '#0EA5E9', bg: 'rgba(14, 165, 233, 0.14)' },
  neutral: { label: '一般', emoji: '😐', color: '#64748B', bg: 'rgba(100, 116, 139, 0.14)' },
  impulse: { label: '冲动', emoji: '😅', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.14)' },
  regret: { label: '后悔', emoji: '😭', color: '#F43F5E', bg: 'rgba(244, 63, 94, 0.14)' },
};

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'ach-first', title: '初露锋芒', desc: '记下你的第 1 笔账单', icon: '✨', color: '#6366F1' },
  { id: 'ach-streak-7', title: '坚持一周', desc: '连续记账打卡满 7 天', icon: '🔥', color: '#F97316' },
  { id: 'ach-streak-30', title: '记账达人', desc: '连续记账打卡满 30 天', icon: '👑', color: '#F59E0B' },
  { id: 'ach-count-100', title: '百笔里程碑', desc: '累计记录超过 100 笔账单', icon: '💎', color: '#0EA5E9' },
  { id: 'ach-budget', title: '预算守卫者', desc: '本月支出控制在总预算以内', icon: '🛡️', color: '#10B981' },
  { id: 'ach-wishlist', title: '攒钱小能手', desc: '创建心愿单并完成存入', icon: '🐷', color: '#EC4899' },
  { id: 'ach-rational', title: '理性消费官', desc: '满意度评价中“满意/超值”超 60%', icon: '🧠', color: '#8B5CF6' },
  { id: 'ach-no-impulse', title: '零冲动周', desc: '本周内没有冲动或后悔消费', icon: '🧘', color: '#14B8A6' },
  { id: 'ach-custom-cat', title: '自定义玩家', desc: '创建至少 1 个专属自定义分类', icon: '🎨', color: '#F43F5E' },
  { id: 'ach-tags', title: '标签整理师', desc: '使用标签分类记账达 5 笔以上', icon: '🏷️', color: '#3B82F6' },
  { id: 'ach-multi-acc', title: '资产规划师', desc: '管理 3 个以上账户或 2 个以上账本', icon: '🏦', color: '#6366F1' },
  { id: 'ach-cloud', title: '云端守护者', desc: '完成 1 次数据备份导出或 WebDAV 同步', icon: '☁️', color: '#06B6D4' },
];

export const COLOR_SWATCHES = [
  { color: '#6366F1', gradient: 'linear-gradient(135deg, #818CF8, #4F46E5)' },
  { color: '#EC4899', gradient: 'linear-gradient(135deg, #F472B6, #DB2777)' },
  { color: '#F97316', gradient: 'linear-gradient(135deg, #FB923C, #EA580C)' },
  { color: '#10B981', gradient: 'linear-gradient(135deg, #34D399, #059669)' },
  { color: '#0EA5E9', gradient: 'linear-gradient(135deg, #38BDF8, #0284C7)' },
  { color: '#8B5CF6', gradient: 'linear-gradient(135deg, #A78BFA, #7C3AED)' },
  { color: '#F43F5E', gradient: 'linear-gradient(135deg, #FB7185, #E11D48)' },
  { color: '#F59E0B', gradient: 'linear-gradient(135deg, #FBBF24, #D97706)' },
  { color: '#14B8A6', gradient: 'linear-gradient(135deg, #2DD4BF, #0D9488)' },
  { color: '#3B82F6', gradient: 'linear-gradient(135deg, #60A5FA, #2563EB)' },
  { color: '#E879F9', gradient: 'linear-gradient(135deg, #F0ABFC, #C026D3)' },
  { color: '#64748B', gradient: 'linear-gradient(135deg, #94A3B8, #475569)' },
];

export const ICON_CHOICES = [
  'Utensils', 'Coffee', 'Car', 'ShoppingBasket', 'ShoppingBag', 'Home',
  'Gamepad2', 'HeartPulse', 'BookOpen', 'Gift', 'Cat', 'Plane',
  'Smartphone', 'Dumbbell', 'Sparkles', 'Music', 'Camera', 'Film',
  'Briefcase', 'Award', 'TrendingUp', 'Zap', 'Baby', 'Wine',
  '🍕', '🍜', '🧋', '🚕', '🛍️', '🎮', '✈️', '💊', '📚', '🐱', '💡', '💐',
];

export function createDefaultAiConfig(): AiConfig {
  return {
    enabled: false,
    provider: 'deepseek',
    apiFormat: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
    tone: 'balanced',
    autoDailySync: true,
  };
}

export function createDefaultAiAnalysis(): AiAnalysisState {
  return {
    status: 'idle',
  };
}

export function createInitialState(): AppState {
  return {
    version: 1,
    transactions: [],
    categories: [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES],
    tags: DEFAULT_TAGS,
    accounts: DEFAULT_ACCOUNTS,
    books: DEFAULT_BOOKS,
    budget: {
      period: 'month',
      totalAmount: 4500,
      categoryLimits: {
        'cat-food': 1400,
        'cat-coffee': 350,
        'cat-transport': 400,
        'cat-shopping': 800,
        'cat-fun': 500,
      },
    },
    savingsGoals: [],
    recurringRules: [],
    templates: DEFAULT_TEMPLATES,
    customAchievements: [],
    hiddenAchievementIds: [],
    webdav: {
      url: 'https://dav.jianguoyun.com/dav/',
      username: '',
      password: '',
      remotePath: 'LumiLedger/backup.json',
      autoSync: false,
    },
    aiConfig: createDefaultAiConfig(),
    aiAnalysis: createDefaultAiAnalysis(),
    exchangeRates: createDefaultExchangeRates(),
    settings: {
      theme: 'aurora',
      currency: '¥',
      baseCurrency: 'CNY',
      defaultAccountId: 'acc-wechat',
      statsDefaultAccountIds: [],
      assetsDefaultAccountIds: [],
      hideAmounts: false,
      pinEnabled: false,
      pinCode: '',
      activeBookId: 'book-default',
      hasLoadedDemo: false,
      hasSyncedCloud: false,
    },
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateTime(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatDateOnly(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function generateDemoData(): {
  transactions: Transaction[];
  savingsGoals: SavingsGoal[];
  recurringRules: RecurringRule[];
} {
  const now = new Date();
  const txList: Transaction[] = [];
  let seq = 1;

  const pushTx = (
    daysAgo: number,
    hour: number,
    minute: number,
    type: 'expense' | 'income',
    amount: number,
    categoryId: string,
    accountId: string,
    note: string,
    tagIds: string[] = [],
    satisfaction?: SatisfactionLevel
  ) => {
    const dt = new Date(now);
    dt.setDate(dt.getDate() - daysAgo);
    dt.setHours(hour, minute, 0, 0);
    txList.push({
      id: `demo-tx-${seq++}`,
      bookId: 'book-default',
      type,
      amount: Math.round(amount * 100) / 100,
      categoryId,
      accountId,
      tagIds,
      date: formatDateTime(dt),
      note,
      satisfaction,
      createdAt: dt.getTime(),
    });
  };

  // Today (so Day view is rich)
  pushTx(0, 8, 25, 'expense', 14.5, 'cat-food', 'acc-wechat', '楼下现磨豆浆+煎饼', ['tag-daily'], 'worth');
  pushTx(0, 9, 10, 'expense', 5, 'cat-transport', 'acc-alipay', '早高峰地铁通勤', ['tag-work'], 'neutral');
  pushTx(0, 12, 18, 'expense', 36, 'cat-food', 'acc-wechat', '番茄肥牛滑蛋饭', ['tag-daily', 'tag-work'], 'good');
  pushTx(0, 14, 40, 'expense', 19.9, 'cat-coffee', 'acc-alipay', '生椰拿铁（大杯去冰）', ['tag-work'], 'worth');

  // Recent 1..28 days (vivid Week & Month view + streak)
  const dailyNotes: Array<{
    cat: string;
    note: string;
    min: number;
    max: number;
    acc: string;
    tags: string[];
    sat: SatisfactionLevel;
    hr: number;
  }> = [
    { cat: 'cat-food', note: '轻食沙拉午餐', min: 28, max: 45, acc: 'acc-wechat', tags: ['tag-daily'], sat: 'good', hr: 12 },
    { cat: 'cat-food', note: '晚饭麻辣烫/面条', min: 24, max: 52, acc: 'acc-alipay', tags: ['tag-daily'], sat: 'good', hr: 19 },
    { cat: 'cat-coffee', note: '霸王茶姬伯牙绝弦', min: 18, max: 26, acc: 'acc-wechat', tags: ['tag-daily'], sat: 'worth', hr: 15 },
    { cat: 'cat-transport', note: '地铁/公交通勤', min: 4, max: 8, acc: 'acc-alipay', tags: ['tag-work'], sat: 'neutral', hr: 8 },
    { cat: 'cat-daily', note: '盒马鲜生买水果牛奶', min: 35, max: 88, acc: 'acc-alipay', tags: ['tag-daily'], sat: 'worth', hr: 20 },
  ];

  for (let d = 1; d <= 26; d++) {
    // Breakfast/Lunch + Commute
    const itemA = dailyNotes[d % dailyNotes.length];
    const amtA = itemA.min + ((d * 13) % (itemA.max - itemA.min + 1));
    pushTx(d, itemA.hr, (d * 7) % 55, 'expense', amtA, itemA.cat, itemA.acc, itemA.note, itemA.tags, itemA.sat);

    const itemB = dailyNotes[(d + 2) % dailyNotes.length];
    const amtB = itemB.min + ((d * 19) % (itemB.max - itemB.min + 1));
    pushTx(d, 18, (d * 11) % 55, 'expense', amtB, itemB.cat, itemB.acc, itemB.note, itemB.tags, itemB.sat);

    if (d % 3 === 0) {
      pushTx(d, 15, 20, 'expense', 22, 'cat-coffee', 'acc-alipay', '瑞幸生酪拿铁', ['tag-work'], 'good');
    }
    if (d === 2) {
      pushTx(d, 20, 15, 'expense', 168, 'cat-food', 'acc-credit', '和朋友聚餐吃火锅', ['tag-party', 'tag-weekend'], 'worth');
    }
    if (d === 4) {
      pushTx(d, 21, 5, 'expense', 239, 'cat-shopping', 'acc-credit', '直播间冲动买的卫衣', ['tag-impulse'], 'impulse');
    }
    if (d === 6) {
      pushTx(d, 16, 45, 'expense', 68, 'cat-fun', 'acc-wechat', '周末IMAX电影票', ['tag-weekend'], 'worth');
    }
    if (d === 8) {
      pushTx(d, 11, 30, 'expense', 128, 'cat-pet', 'acc-alipay', '猫粮与冻干囤货', ['tag-daily'], 'worth');
    }
    if (d === 10) {
      pushTx(d, 10, 0, 'income', 14800, 'inc-salary', 'acc-cmb', '本月工资到账', ['tag-work'], 'worth');
    }
    if (d === 11) {
      pushTx(d, 9, 30, 'expense', 1850, 'cat-housing', 'acc-cmb', '本月房租及物业水电', ['tag-daily'], 'neutral');
    }
    if (d === 14) {
      pushTx(d, 19, 40, 'expense', 99, 'cat-study', 'acc-alipay', '电子书与专业课程订阅', ['tag-sub'], 'worth');
    }
    if (d === 17) {
      pushTx(d, 22, 10, 'expense', 156, 'cat-beauty', 'acc-credit', '深夜刷到种草的护肤品', ['tag-impulse'], 'regret');
    }
    if (d === 20) {
      pushTx(d, 14, 15, 'income', 360, 'inc-invest', 'acc-alipay', '基金理财分红收益', [], 'worth');
    }
    if (d === 22) {
      pushTx(d, 17, 50, 'expense', 89, 'cat-fitness', 'acc-wechat', '瑜伽/健身周卡', ['tag-daily'], 'worth');
    }
  }

  // Spread across the past 11 months so Quarter & Year views are also full
  for (let m = 1; m <= 10; m++) {
    const daysOffset = m * 30 + 3;
    pushTx(daysOffset, 10, 0, 'income', 14500 + (m % 3) * 400, 'inc-salary', 'acc-cmb', `${m}个月前工资`, ['tag-work'], 'worth');
    pushTx(daysOffset + 1, 9, 30, 'expense', 1850, 'cat-housing', 'acc-cmb', '房租水电物业', ['tag-daily'], 'neutral');
    pushTx(daysOffset + 2, 12, 30, 'expense', 1280 + (m % 4) * 140, 'cat-food', 'acc-wechat', '月度餐饮汇总补录', ['tag-daily'], 'good');
    pushTx(daysOffset + 4, 15, 20, 'expense', 420 + (m % 3) * 180, 'cat-shopping', 'acc-credit', '换季衣物与日用品', ['tag-weekend'], m % 2 === 0 ? 'good' : 'impulse');
    pushTx(daysOffset + 5, 18, 10, 'expense', 260 + (m % 5) * 45, 'cat-transport', 'acc-alipay', '月度交通出行', ['tag-work'], 'neutral');
    if (m % 2 === 0) {
      pushTx(daysOffset + 7, 14, 0, 'expense', 520, 'cat-fun', 'acc-wechat', '周末短途周边游', ['tag-travel', 'tag-weekend'], 'worth');
      pushTx(daysOffset + 8, 16, 0, 'income', 880, 'inc-side', 'acc-alipay', '设计/咨询兼职收入', [], 'worth');
    }
  }

  const nextMonth = new Date(now);
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  nextMonth.setDate(1);

  const deadline1 = new Date(now);
  deadline1.setMonth(deadline1.getMonth() + 5);

  const deadline2 = new Date(now);
  deadline2.setMonth(deadline2.getMonth() + 3);

  const savingsGoals: SavingsGoal[] = [
    {
      id: 'goal-kyoto',
      name: '京都秋日旅行基金',
      icon: '✈️',
      color: '#0EA5E9',
      targetAmount: 12000,
      currentAmount: 7800,
      deadline: formatDateOnly(deadline1),
      note: '机票+温泉旅馆+美食预算',
      records: [
        { id: 'sr-1', amount: 4000, date: formatDateOnly(new Date(now.getTime() - 86400000 * 32)), note: '年终奖先存一笔' },
        { id: 'sr-2', amount: 3800, date: formatDateOnly(new Date(now.getTime() - 86400000 * 10)), note: '本月定投存入' },
      ],
    },
    {
      id: 'goal-phone',
      name: '换新旗舰手机',
      icon: '📱',
      color: '#8B5CF6',
      targetAmount: 6999,
      currentAmount: 4200,
      deadline: formatDateOnly(deadline2),
      note: '少喝奶茶就能很快攒够',
      records: [
        { id: 'sr-3', amount: 2200, date: formatDateOnly(new Date(now.getTime() - 86400000 * 25)), note: '初始攒钱' },
        { id: 'sr-4', amount: 2000, date: formatDateOnly(new Date(now.getTime() - 86400000 * 5)), note: '发工资转入' },
      ],
    },
    {
      id: 'goal-emergency',
      name: '安全感应急备用金',
      icon: '🛡️',
      color: '#10B981',
      targetAmount: 30000,
      currentAmount: 21500,
      note: '覆盖 6 个月基础生活费',
      records: [
        { id: 'sr-5', amount: 21500, date: formatDateOnly(new Date(now.getTime() - 86400000 * 40)), note: '长期储蓄底仓' },
      ],
    },
  ];

  const recurringRules: RecurringRule[] = [
    {
      id: 'rec-rent',
      name: '月度房租物业',
      type: 'expense',
      amount: 1850,
      categoryId: 'cat-housing',
      accountId: 'acc-cmb',
      cycle: 'month',
      dayOfCycle: 5,
      nextRunDate: formatDateOnly(nextMonth),
      autoRecord: true,
      enabled: true,
      note: '每月固定房租+物业',
    },
    {
      id: 'rec-icloud',
      name: '云空间存储订阅',
      type: 'expense',
      amount: 21,
      categoryId: 'cat-digital',
      accountId: 'acc-alipay',
      cycle: 'month',
      dayOfCycle: 15,
      nextRunDate: formatDateOnly(nextMonth),
      autoRecord: true,
      enabled: true,
      note: '200GB 云盘自动续费',
    },
    {
      id: 'rec-music',
      name: '音乐黑胶会员',
      type: 'expense',
      amount: 15,
      categoryId: 'cat-fun',
      accountId: 'acc-wechat',
      cycle: 'month',
      dayOfCycle: 20,
      nextRunDate: formatDateOnly(nextMonth),
      autoRecord: false,
      enabled: true,
      note: '流媒体音乐会员',
    },
    {
      id: 'rec-salary',
      name: '每月薪资入账',
      type: 'income',
      amount: 14800,
      categoryId: 'inc-salary',
      accountId: 'acc-cmb',
      cycle: 'month',
      dayOfCycle: 10,
      nextRunDate: formatDateOnly(nextMonth),
      autoRecord: false,
      enabled: true,
      note: '税后固定工资',
    },
  ];

  return { transactions: txList, savingsGoals, recurringRules };
}
