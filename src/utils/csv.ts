import * as XLSX from 'xlsx';
import type {
  Account,
  Category,
  CurrencyCode,
  PeriodType,
  Tag,
  Transaction,
} from '../types';
import { formatPeriodLabel, getPeriodRange, pad2, parseTxDate, toLocalDateKey } from './date';
import { getCurrencySymbol } from './currency';

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportTransactionsToCsv(
  transactions: Transaction[],
  categories: Category[],
  accounts: Account[],
  tags: Tag[]
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));
  const tagMap = new Map(tags.map((t) => [t.id, t.name]));

  const header = ['日期', '类型', '分类', '金额', '账户', '转入账户', '标签', '满意度', '备注'];
  const rows = transactions
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((tx) => {
      const typeLabel = tx.type === 'expense' ? '支出' : tx.type === 'income' ? '收入' : '转账';
      const catName = tx.type === 'transfer' ? '账户互转' : catMap.get(tx.categoryId) || '其他';
      const accName = accMap.get(tx.accountId) || '默认账户';
      const toAccName = tx.toAccountId ? accMap.get(tx.toAccountId) || '' : '';
      const tagStr = tx.tagIds.map((id) => tagMap.get(id)).filter(Boolean).join('|');
      return [
        tx.date.slice(0, 10),
        typeLabel,
        catName,
        tx.amount.toFixed(2),
        accName,
        toAccName,
        tagStr,
        tx.satisfaction || '',
        tx.note,
      ]
        .map(escapeCsvCell)
        .join(',');
    });

  return '\uFEFF' + [header.join(','), ...rows].join('\n');
}

export function filterTransactionsByAccounts(
  transactions: Transaction[],
  selectedAccountIds?: string[]
): Transaction[] {
  if (!selectedAccountIds || selectedAccountIds.length === 0) {
    return transactions;
  }
  const idSet = new Set(selectedAccountIds);
  return transactions.filter(
    (t) =>
      idSet.has(t.accountId) ||
      (t.type === 'transfer' && Boolean(t.toAccountId) && idSet.has(t.toAccountId!))
  );
}

function sanitizeFilenameTag(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
}

export function buildAccountScopeLabel(
  selectedAccountIds: string[],
  accounts: Account[]
): { display: string; fileTag?: string } {
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const selected = selectedAccountIds
    .map((id) => accMap.get(id))
    .filter((a): a is Account => Boolean(a));
  if (selected.length === 0) {
    return { display: '全部账户', fileTag: undefined };
  }
  if (selected.length === 1) {
    const tag = sanitizeFilenameTag(selected[0].name);
    return {
      display: selected[0].name,
      fileTag: tag || undefined,
    };
  }
  const names = selected.map((a) => a.name);
  const tag = sanitizeFilenameTag(`${selected[0].name}等${selected.length}个账户`);
  return {
    display: names.join('、'),
    fileTag: tag || `${selected.length}accounts`,
  };
}

export function filterTransactionsByPeriod(
  transactions: Transaction[],
  period: PeriodType,
  anchor: Date,
  bookId: string
): Transaction[] {
  const { start, end } = getPeriodRange(period, anchor);
  return transactions.filter((t) => {
    if (t.bookId !== bookId) return false;
    const dt = parseTxDate(t.date);
    return dt >= start && dt <= end;
  });
}

export function buildPeriodExportFilename(
  period: PeriodType | 'all',
  anchor: Date,
  ext: 'xlsx' | 'csv',
  accountFileTag?: string
): string {
  const cleanTag = accountFileTag ? sanitizeFilenameTag(accountFileTag) : '';
  const tagSuffix = cleanTag ? `-${cleanTag}` : '';
  if (period === 'all') {
    return `流光记账-全部账单-${toLocalDateKey(new Date())}${tagSuffix}.${ext}`;
  }
  const y = anchor.getFullYear();
  const m = anchor.getMonth() + 1;
  if (period === 'day') {
    return `流光记账-日账单-${toLocalDateKey(anchor)}${tagSuffix}.${ext}`;
  }
  if (period === 'week') {
    const { start, end } = getPeriodRange('week', anchor);
    return `流光记账-周账单-${pad2(start.getMonth() + 1)}-${pad2(start.getDate())}至${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}${tagSuffix}.${ext}`;
  }
  if (period === 'month') {
    return `流光记账-月账单-${y}年${m}月${tagSuffix}.${ext}`;
  }
  if (period === 'quarter') {
    const q = Math.floor(anchor.getMonth() / 3) + 1;
    return `流光记账-季账单-${y}年Q${q}${tagSuffix}.${ext}`;
  }
  return `流光记账-年账单-${y}年${tagSuffix}.${ext}`;
}

export function exportPeriodWorkbookBase64(params: {
  period: PeriodType | 'all';
  anchor: Date;
  transactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  tags: Tag[];
  baseCode: CurrencyCode;
  bookName: string;
  accountScopeText?: string;
}): string {
  const {
    period,
    anchor,
    transactions,
    categories,
    accounts,
    tags,
    baseCode,
    bookName,
    accountScopeText,
  } = params;

  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));
  const tagMap = new Map(tags.map((t) => [t.id, t.name]));
  const baseSym = getCurrencySymbol(baseCode);

  let totalExp = 0;
  let totalInc = 0;
  const catExpenseMap = new Map<string, { name: string; count: number; amount: number }>();

  const sortedTx = transactions
    .slice()
    .sort((a, b) => b.date.slice(0, 10).localeCompare(a.date.slice(0, 10)));

  for (const tx of sortedTx) {
    if (tx.type === 'expense') {
      totalExp += tx.amount;
      const cname = catMap.get(tx.categoryId) || '其他';
      const cur = catExpenseMap.get(tx.categoryId) || { name: cname, count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += tx.amount;
      catExpenseMap.set(tx.categoryId, cur);
    } else if (tx.type === 'income') {
      totalInc += tx.amount;
    }
  }

  const periodTitle =
    period === 'all' ? '全部周期' : formatPeriodLabel(period, anchor);
  const scopeTitleSuffix = accountScopeText ? ` · ${accountScopeText}` : '';

  const sheet1Rows: Array<Array<string | number>> = [
    [`流光记账 · ${bookName} · ${periodTitle}${scopeTitleSuffix}`],
    [
      `总支出: ${baseSym}${totalExp.toFixed(2)}`,
      `总收入: ${baseSym}${totalInc.toFixed(2)}`,
      `结余: ${baseSym}${(totalInc - totalExp).toFixed(2)}`,
      `共 ${sortedTx.length} 笔`,
    ],
    [],
    [
      '日期',
      '收/支',
      '分类',
      `金额(${baseCode})`,
      '原币种',
      '原币金额',
      '汇率',
      '账户',
      '转入账户',
      '标签',
      '满意度',
      '备注',
    ],
    ...sortedTx.map((tx) => {
      const typeLabel = tx.type === 'expense' ? '支出' : tx.type === 'income' ? '收入' : '转账';
      const catName = tx.type === 'transfer' ? '账户互转' : catMap.get(tx.categoryId) || '其他';
      const accName = accMap.get(tx.accountId) || '默认账户';
      const toAccName = tx.toAccountId ? accMap.get(tx.toAccountId) || '' : '';
      const tagStr = tx.tagIds.map((id) => tagMap.get(id)).filter(Boolean).join('|');
      const origCode = tx.currency || baseCode;
      const origAmt = tx.originalAmount ?? tx.amount;
      const rate = tx.exchangeRate ?? 1;
      return [
        tx.date.slice(0, 10),
        typeLabel,
        catName,
        Number(tx.amount.toFixed(2)),
        origCode,
        Number(origAmt.toFixed(2)),
        rate,
        accName,
        toAccName,
        tagStr,
        tx.satisfaction || '',
        tx.note,
      ];
    }),
  ];

  const catSummaryRows = Array.from(catExpenseMap.values())
    .sort((a, b) => b.amount - a.amount)
    .map((item, idx) => {
      const pct = totalExp > 0 ? Math.round((item.amount / totalExp) * 1000) / 10 : 0;
      return [
        idx + 1,
        item.name,
        item.count,
        Number(item.amount.toFixed(2)),
        `${pct}%`,
      ];
    });

  const sheet2Rows: Array<Array<string | number>> = [
    [`${periodTitle} · 分类支出汇总${accountScopeText ? `（${accountScopeText}）` : ''}`],
    [],
    ['排名', '分类', '笔数', `支出总额(${baseCode})`, '占比(%)'],
    ...catSummaryRows,
    ['合计', `${catSummaryRows.length} 个分类`, sortedTx.filter((t) => t.type === 'expense').length, Number(totalExp.toFixed(2)), totalExp > 0 ? '100%' : '0%'],
  ];

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Rows);
  ws1['!cols'] = [
    { wch: 12 },
    { wch: 8 },
    { wch: 14 },
    { wch: 13 },
    { wch: 9 },
    { wch: 12 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 10 },
    { wch: 24 },
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(sheet2Rows);
  ws2['!cols'] = [
    { wch: 8 },
    { wch: 18 },
    { wch: 10 },
    { wch: 16 },
    { wch: 10 },
  ];

  XLSX.utils.book_append_sheet(wb, ws1, '账单明细');
  XLSX.utils.book_append_sheet(wb, ws2, '分类支出汇总');

  return XLSX.write(wb, { bookType: 'xlsx', type: 'base64' }) as string;
}

const BILL_HEADER_HINT = /交易时间|交易创建时间|付款时间|收\/支|资金状态|金额|日期/;

function isExcelFile(fileName: string, buf: Uint8Array): boolean {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return true;
  if (buf.length >= 4) {
    // ZIP (.xlsx): PK\x03\x04
    if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) return true;
    // OLE2 (.xls): D0 CF 11 E0
    if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) return true;
  }
  return false;
}

function decodeChineseText(buf: Uint8Array): string {
  // Strip UTF-8 BOM if present
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(buf.subarray(3));
  }

  let utf8Text = '';
  let utf8Valid = false;
  try {
    utf8Text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    utf8Valid = true;
  } catch {
    utf8Valid = false;
  }

  if (utf8Valid && BILL_HEADER_HINT.test(utf8Text)) {
    return utf8Text;
  }

  // Fallback to GB18030 / GBK (Alipay official CSV default encoding)
  for (const enc of ['gb18030', 'gbk'] as const) {
    try {
      const gbText = new TextDecoder(enc).decode(buf);
      if (BILL_HEADER_HINT.test(gbText) || !utf8Valid) {
        return gbText;
      }
    } catch {
      // Try next encoding
    }
  }

  return utf8Valid ? utf8Text : new TextDecoder('utf-8').decode(buf);
}

/**
 * Reads a WeChat (.xlsx/.xls/.csv), Alipay (GBK/UTF-8 .csv), or LumiLedger (.csv)
 * bill file and normalizes it into UTF-8 CSV text for the smart parser.
 */
export async function readBillFileAsCsvText(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (isExcelFile(file.name, buf)) {
    const wb = XLSX.read(buf, { type: 'array', cellDates: false });
    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName];
      if (!ws) continue;
      const csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false });
      if (csv && csv.trim().length > 0) return csv;
    }
    return '';
  }
  return decodeChineseText(buf);
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') {
        result.push(cur.replace(/\u3000/g, ' ').trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  result.push(cur.replace(/\u3000/g, ' ').trim());
  return result;
}

const KEYWORD_TO_CAT: Array<[RegExp, string]> = [
  [/瑞幸|星巴克|库迪|喜茶|奈雪|霸王茶姬|茶百道|蜜雪|咖啡|奶茶/, 'cat-coffee'],
  [/美团|饿了么|麦当劳|肯德基|海底捞|餐饮|食堂|饭|面|火锅|烧烤|早餐|午餐|晚餐|外卖/, 'cat-food'],
  [/滴滴|高德打车|地铁|公交|铁路|12306|加油|停车|高速|共享单车|哈啰|青桔|出行/, 'cat-transport'],
  [/盒马|沃尔玛|永辉|山姆|便利店|7-11|全家|罗森|超市|日用/, 'cat-daily'],
  [/淘宝|天猫|京东|拼多多|得物|优衣库|ZARA|服饰|鞋/, 'cat-shopping'],
  [/房租|物业|电费|水费|燃气|宽带|话费/, 'cat-housing'],
  [/电影|猫眼|淘票票|腾讯视频|爱奇艺|网易云|QQ音乐|Steam|游戏|娱乐/, 'cat-fun'],
  [/医院|药店|体检|医疗|挂号|买药/, 'cat-health'],
  [/课程|书店|得到|知乎|学习|教育/, 'cat-study'],
  [/猫|狗|宠物/, 'cat-pet'],
  [/机票|酒店|携程|飞猪|民宿|旅行/, 'cat-travel'],
  [/Apple|苹果|华为|小米|数码|iCloud/, 'cat-digital'],
  [/健身|瑜伽|Keep|游泳|运动/, 'cat-fitness'],
  [/工资|薪资|发薪/, 'inc-salary'],
  [/奖金|绩效/, 'inc-bonus'],
  [/理财|分红|利息|余额宝/, 'inc-invest'],
  [/红包|转账收入/, 'inc-redpack'],
  [/退款|报销/, 'inc-refund'],
];

function matchCategoryByText(text: string, type: 'expense' | 'income', categories: Category[]): string {
  const byName = categories.find((c) => c.type === type && text.includes(c.name));
  if (byName) return byName.id;

  for (const [regex, catId] of KEYWORD_TO_CAT) {
    if (regex.test(text)) {
      const target = categories.find((c) => c.id === catId && c.type === type);
      if (target) return target.id;
    }
  }
  return type === 'expense' ? 'cat-other' : 'inc-side';
}

function normalizeDateYmd(raw: string): string {
  const cleaned = raw.replace(/\u3000/g, ' ').trim().replace(/\//g, '-');
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    const serial = parseFloat(cleaned);
    if (serial > 20000 && serial < 90000) {
      const dt = new Date((serial - 25569) * 86400000 + 43200000);
      if (!Number.isNaN(dt.getTime())) {
        return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
      }
    }
  }
  const m = cleaned.match(/^(\d{4}-\d{1,2}-\d{1,2})/);
  if (m) {
    const parts = m[1].split('-');
    return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export interface ParsedCsvResult {
  source: 'wechat' | 'alipay' | 'lumiledger' | 'generic';
  transactions: Transaction[];
  skipped: number;
}

export function parseSmartCsv(
  csvText: string,
  categories: Category[],
  accounts: Account[],
  activeBookId: string
): ParsedCsvResult {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\u3000/g, ' ').trim())
    .filter(Boolean);

  let headerIdx = -1;
  let source: ParsedCsvResult['source'] = 'generic';

  for (let i = 0; i < Math.min(lines.length, 80); i++) {
    const line = lines[i];
    if (
      line.includes('交易时间') &&
      line.includes('收/支') &&
      (line.includes('交易类型') || line.includes('当前状态') || line.includes('支付方式'))
    ) {
      headerIdx = i;
      source = 'wechat';
      break;
    }
    if (
      (line.includes('交易时间') || line.includes('交易创建时间') || line.includes('付款时间')) &&
      (line.includes('收/支') || line.includes('资金状态'))
    ) {
      headerIdx = i;
      source = 'alipay';
      break;
    }
    if ((line.includes('日期') || line.includes('时间')) && line.includes('类型') && line.includes('金额')) {
      headerIdx = i;
      source = 'lumiledger';
      break;
    }
  }

  if (headerIdx === -1) {
    return { source: 'generic', transactions: [], skipped: lines.length };
  }

  const headers = parseCsvLine(lines[headerIdx]);
  const idxOf = (...candidates: string[]) => {
    for (const c of candidates) {
      const idx = headers.findIndex((h) => h.includes(c));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const dateCol = idxOf('交易时间', '交易创建时间', '付款时间', '日期', '时间');
  const typeCol = idxOf('收/支', '资金状态', '类型');
  const amtCol = idxOf('金额(元)', '金额（元）', '金额');
  const catCol = idxOf('交易分类', '交易类型', '分类');
  const counterpartyCol = idxOf('交易对方', '商户');
  const itemCol = idxOf('商品说明', '商品名称', '商品', '备注');
  const accCol = idxOf('收/付款方式', '支付方式', '账户');
  const statusCol = idxOf('交易状态', '当前状态');

  const defaultAccId = accounts[0]?.id || 'acc-wechat';
  const parsed: Transaction[] = [];
  let skipped = 0;

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 3) {
      skipped++;
      continue;
    }

    const status = statusCol >= 0 ? cols[statusCol] || '' : '';
    if (status && /交易关闭|已全额退款|已撤销/.test(status)) {
      skipped++;
      continue;
    }

    const rawType = cols[typeCol] || '';
    let txType: 'expense' | 'income' | null = null;
    if (rawType.includes('支出')) txType = 'expense';
    else if (rawType.includes('收入')) txType = 'income';
    else {
      skipped++;
      continue;
    }

    const rawAmt = (cols[amtCol] || '').replace(/[¥￥$,\s]/g, '');
    const amount = Math.abs(parseFloat(rawAmt));
    if (!Number.isFinite(amount) || amount <= 0) {
      skipped++;
      continue;
    }

    const date = normalizeDateYmd(cols[dateCol] || '');
    const noteParts = [cols[counterpartyCol], cols[itemCol]].filter(
      (s) => s && s !== '/' && s !== '-'
    );
    const note = Array.from(new Set(noteParts)).join(' · ').slice(0, 60) || '账单导入';

    const matchSource = `${cols[catCol] || ''} ${note}`;
    const categoryId = matchCategoryByText(matchSource, txType, categories);

    const accHint = cols[accCol] || '';
    const matchedAcc =
      accounts.find((a) => accHint && (accHint.includes(a.name) || a.name.includes(accHint))) ||
      (source === 'wechat'
        ? accounts.find((a) => a.name.includes('微信'))
        : source === 'alipay'
          ? accounts.find((a) => a.name.includes('支付宝'))
          : undefined);

    parsed.push({
      id: `imp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      bookId: activeBookId,
      type: txType,
      amount: Math.round(amount * 100) / 100,
      categoryId,
      accountId: matchedAcc?.id || defaultAccId,
      tagIds: [],
      date,
      note,
      createdAt: Date.now() + i,
    });
  }

  return { source, transactions: parsed, skipped };
}
