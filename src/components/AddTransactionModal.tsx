import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Delete,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { COLOR_SWATCHES, ICON_CHOICES, SATISFACTION_META } from '../data/defaults';
import type { CurrencyCode, SatisfactionLevel, Transaction, TransactionType } from '../types';
import { useBackHandler } from '../utils/backStack';
import { evaluateExpression } from '../utils/calculator';
import { cppEvaluateExpression } from '../utils/cppEngine';
import {
  CURRENCY_LIST,
  getBaseCurrencyCode,
  getConversionRate,
  getCurrencySymbol,
} from '../utils/currency';
import { toLocalDateKey } from '../utils/date';
import { CategoryIcon } from './CategoryIcon';
import { MarqueeText } from './MarqueeText';
import { ModalPortal } from './ModalPortal';
import { SmoothCollapse } from './SmoothCollapse';

interface AddTransactionModalProps {
  open: boolean;
  editingTx: Transaction | null;
  defaultDate?: string;
  onClose: () => void;
}

const TX_TABS: Array<{ id: TransactionType; label: string }> = [
  { id: 'expense', label: '支出' },
  { id: 'income', label: '收入' },
  { id: 'transfer', label: '转账' },
];

export const AddTransactionModal: React.FC<AddTransactionModalProps> = ({
  open,
  editingTx,
  defaultDate,
  onClose,
}) => {
  const {
    state,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    addCategory,
    deleteCategory,
    moveCategory,
    addTag,
    deleteTag,
    addTemplate,
    updateSettings,
    requestConfirm,
    refreshExchangeRates,
    ratesLoading,
    showToast,
  } = useStore();

  const baseCode = getBaseCurrencyCode(state.settings);
  const effectiveDefaultAccountId =
    state.accounts.find((a) => a.id === state.settings.defaultAccountId)?.id ||
    state.accounts[0]?.id ||
    '';

  const [txType, setTxType] = useState<TransactionType>('expense');
  const [expr, setExpr] = useState('');
  const [txCurrency, setTxCurrency] = useState<CurrencyCode>(baseCode);
  const [customRate, setCustomRate] = useState('');
  const [categoryId, setCategoryId] = useState('cat-food');
  const [accountId, setAccountId] = useState(state.accounts[0]?.id || 'acc-wechat');
  const [toAccountId, setToAccountId] = useState(state.accounts[1]?.id || 'acc-alipay');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [date, setDate] = useState(() => toLocalDateKey(new Date()));
  const [note, setNote] = useState('');
  const [satisfaction, setSatisfaction] = useState<SatisfactionLevel | undefined>('good');
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);

  const [showNewCat, setShowNewCat] = useState(false);
  const [manageMode, setManageMode] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('🍕');
  const [newCatSwatchIdx, setNewCatSwatchIdx] = useState(0);

  const [showNewTag, setShowNewTag] = useState(false);
  const [newTagName, setNewTagName] = useState('');

  const wasOpenRef = useRef(false);

  useBackHandler(open && showNewCat, () => setShowNewCat(false));
  useBackHandler(open && showNewTag, () => setShowNewTag(false));
  useBackHandler(open && manageMode, () => setManageMode(false));

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    if (editingTx) {
      const editCur = editingTx.currency || baseCode;
      setTxType(editingTx.type);
      setTxCurrency(editCur);
      setExpr(String(editingTx.originalAmount ?? editingTx.amount));
      setCustomRate(
        editCur !== baseCode && editingTx.exchangeRate
          ? String(editingTx.exchangeRate)
          : ''
      );
      setCategoryId(editingTx.categoryId);
      setAccountId(editingTx.accountId);
      setToAccountId(editingTx.toAccountId || state.accounts[1]?.id || state.accounts[0]?.id || '');
      setTagIds(editingTx.tagIds);
      setDate(editingTx.date.slice(0, 10));
      setNote(editingTx.note);
      setSatisfaction(editingTx.satisfaction);
      setSaveAsTemplate(false);
    } else {
      const initAcc =
        state.accounts.find((a) => a.id === effectiveDefaultAccountId) || state.accounts[0];
      const fallbackToAcc = state.accounts.find((a) => a.id !== initAcc?.id) || initAcc;
      setTxType('expense');
      setTxCurrency(initAcc?.currency || baseCode);
      setCustomRate('');
      setExpr('');
      const firstExp = [...state.categories]
        .filter((c) => c.type === 'expense')
        .sort((a, b) => a.order - b.order)[0];
      setCategoryId(firstExp?.id || 'cat-food');
      setAccountId(initAcc?.id || 'acc-wechat');
      setToAccountId(fallbackToAcc?.id || '');
      setTagIds([]);
      setDate(defaultDate ? defaultDate.slice(0, 10) : toLocalDateKey(new Date()));
      setNote('');
      setSatisfaction('good');
      setSaveAsTemplate(false);
    }
    setShowNewCat(false);
    setShowNewTag(false);
    setManageMode(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingTx, defaultDate]);

  const filteredCategories = useMemo(
    () =>
      state.categories
        .filter((c) => c.type === (txType === 'income' ? 'income' : 'expense'))
        .sort((a, b) => a.order - b.order),
    [state.categories, txType]
  );

  const handleSelectTxType = (nextType: TransactionType) => {
    setTxType(nextType);
    setShowNewCat(false);
    if (nextType === 'transfer') return;
    const nextList = state.categories
      .filter((c) => c.type === (nextType === 'income' ? 'income' : 'expense'))
      .sort((a, b) => a.order - b.order);
    if (!nextList.some((c) => c.id === categoryId) && nextList[0]) {
      setCategoryId(nextList[0].id);
    }
  };

  const liveAmount = useMemo(() => evaluateExpression(expr) ?? 0, [expr]);
  const activeTabIdx = TX_TABS.findIndex((t) => t.id === txType);
  const liveRate = useMemo(
    () => getConversionRate(txCurrency, baseCode, state.exchangeRates?.rates),
    [txCurrency, baseCode, state.exchangeRates]
  );
  const parsedCustomRate = parseFloat(customRate);
  const effectiveRate =
    txCurrency === baseCode
      ? 1
      : Number.isFinite(parsedCustomRate) && parsedCustomRate > 0
        ? parsedCustomRate
        : liveRate;
  const convertedBaseAmount =
    txCurrency === baseCode
      ? liveAmount
      : Math.round(liveAmount * effectiveRate * 100) / 100;

  const appendExpr = (token: string) => {
    const isOp = ['+', '-', '×', '÷'].includes(token);
    if (isOp && expr === '') return;
    if (isOp && ['+', '-', '×', '÷'].includes(expr.slice(-1))) {
      setExpr((prev) => prev.slice(0, -1) + token);
      return;
    }
    if (token === '.') {
      const parts = expr.split(/[+\-×÷]/);
      const lastNum = parts[parts.length - 1] || '';
      if (lastNum.includes('.')) return;
      if (lastNum === '') {
        setExpr((prev) => prev + '0.');
        return;
      }
    }
    setExpr((prev) => (prev.length >= 24 ? prev : prev + token));
  };

  const handleSave = async (keepOpen: boolean) => {
    const computed = await cppEvaluateExpression(expr);
    const amount = computed ?? 0;
    if (amount <= 0) {
      showToast('请输入大于 0 的金额', 'warning');
      return;
    }
    if (txType === 'transfer' && accountId === toAccountId) {
      showToast('转出和转入账户不能相同', 'warning');
      return;
    }

    let effectiveCategoryId = categoryId;
    if (txType !== 'transfer' && showNewCat && newCatName.trim()) {
      const swatch = COLOR_SWATCHES[newCatSwatchIdx] || COLOR_SWATCHES[0];
      const created = addCategory({
        name: newCatName.trim().slice(0, 10),
        type: txType === 'income' ? 'income' : 'expense',
        icon: newCatIcon,
        color: swatch.color,
        gradient: swatch.gradient,
      });
      effectiveCategoryId = created.id;
      setCategoryId(created.id);
      setNewCatName('');
      setShowNewCat(false);
    }

    const baseAmount =
      txCurrency === baseCode
        ? amount
        : Math.round(amount * effectiveRate * 100) / 100;

    const payload: Omit<Transaction, 'id' | 'createdAt'> = {
      bookId: state.settings.activeBookId,
      type: txType,
      amount: baseAmount,
      currency: txCurrency,
      originalAmount: amount,
      exchangeRate: txCurrency === baseCode ? 1 : Number(effectiveRate.toFixed(6)),
      categoryId: txType === 'transfer' ? 'transfer' : effectiveCategoryId,
      accountId,
      toAccountId: txType === 'transfer' ? toAccountId : undefined,
      tagIds,
      date: date.slice(0, 10),
      note: note.trim(),
      satisfaction: txType === 'expense' ? satisfaction : undefined,
    };

    if (editingTx) {
      updateTransaction({ ...editingTx, ...payload });
      onClose();
      return;
    }

    addTransaction(payload);

    if (saveAsTemplate && txType !== 'transfer') {
      const cat = state.categories.find((c) => c.id === effectiveCategoryId);
      addTemplate({
        name: note.trim() || cat?.name || newCatName.trim() || '快捷记账',
        type: txType,
        amount: baseAmount,
        categoryId: effectiveCategoryId,
        accountId,
        tagIds,
        note: note.trim(),
      });
    }

    if (keepOpen) {
      setExpr('');
      setNote('');
      setTagIds([]);
      setSaveAsTemplate(false);
      showToast('已记一笔，继续下一笔 ✨', 'success');
    } else {
      onClose();
    }
  };

  const handleCreateCustomCat = () => {
    if (!newCatName.trim()) {
      showToast('请输入分类名称', 'warning');
      return;
    }
    const swatch = COLOR_SWATCHES[newCatSwatchIdx] || COLOR_SWATCHES[0];
    const created = addCategory({
      name: newCatName.trim().slice(0, 10),
      type: txType === 'income' ? 'income' : 'expense',
      icon: newCatIcon,
      color: swatch.color,
      gradient: swatch.gradient,
    });
    setCategoryId(created.id);
    setNewCatName('');
    setShowNewCat(false);
  };

  const handleCreateTag = () => {
    const clean = newTagName.trim().replace(/^#/, '');
    if (!clean) return;
    const swatch = COLOR_SWATCHES[state.tags.length % COLOR_SWATCHES.length];
    const created = addTag(clean.slice(0, 12), swatch.color);
    setTagIds((prev) => [...prev, created.id]);
    setNewTagName('');
    setShowNewTag(false);
  };

  const toggleTag = (id: string) => {
    setTagIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <ModalPortal open={open} onClose={onClose} align="bottom">
      <div className="w-full max-w-md glass-sheet rounded-t-4xl pt-3 pb-safe px-4 max-h-[93vh] flex flex-col">
        {/* Top handle + Sliding Segmented Type Switcher + Close */}
        <div className="w-10 h-1 rounded-full bg-[var(--text-muted)]/30 mx-auto mb-2.5" />
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="glass-surface p-1 rounded-2xl relative grid grid-cols-3 w-44 shrink-0">
            <div
              className="absolute top-1 bottom-1 left-1 rounded-xl accent-btn transition-transform duration-[440ms] ease-[cubic-bezier(0.22,1.12,0.36,1)]"
              style={{
                width: 'calc((100% - 8px) / 3)',
                transform: `translate3d(${activeTabIdx * 100}%, 0, 0)`,
              }}
            />
            {TX_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTxType(tab.id)}
                className={`relative z-10 py-1.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors duration-300 ${
                  txType === tab.id ? 'text-white' : 'text-[var(--text-secondary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {txType !== 'transfer' && (
              <button
                type="button"
                onClick={() => setManageMode((v) => !v)}
                className={`glass-chip px-2.5 h-8 rounded-full flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 spring-press ${
                  manageMode
                    ? 'ring-2 ring-rose-400 text-rose-500'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <SlidersHorizontal size={14} className="shrink-0" />
                <span>{manageMode ? '完成' : '管理'}</span>
              </button>
            )}
            {editingTx && (
              <button
                type="button"
                onClick={() =>
                  requestConfirm({
                    title: '确认删除该笔账单？',
                    message: `删除后账户余额将自动回退，记录将从「明细」移除。`,
                    onConfirm: () => {
                      deleteTransaction(editingTx.id);
                      onClose();
                    },
                  })
                }
                className="glass-chip w-8 h-8 rounded-full flex items-center justify-center text-rose-500 spring-press"
                aria-label="删除"
              >
                <Trash2 size={16} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="glass-chip w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] spring-press"
              aria-label="关闭"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Amount & Multi-Currency Display */}
        <div className="glass-surface rounded-2xl px-3.5 py-2.5 mb-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <select
                aria-label="选择币种"
                value={txCurrency}
                onChange={(e) => {
                  setTxCurrency(e.target.value as CurrencyCode);
                  setCustomRate('');
                }}
                className="glass-chip rounded-xl px-2 py-1 text-xs font-bold text-[var(--text-primary)] outline-none shrink-0"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
              <div className="text-xs text-[var(--text-muted)] min-w-0 max-w-[115px]">
                <MarqueeText text={expr && /[+\-×÷]/.test(expr) ? `算式: ${expr}` : '输入金额'} />
              </div>
            </div>
            <div className="text-right shrink-0">
              <span
                className="text-lg font-bold mr-1 transition-colors duration-300"
                style={{
                  color:
                    txType === 'income'
                      ? 'var(--income-color)'
                      : txType === 'expense'
                        ? 'var(--expense-color)'
                        : 'var(--accent-primary)',
                }}
              >
                {getCurrencySymbol(txCurrency)}
              </span>
              <span className="text-3xl font-extrabold tabular-nums tracking-tight text-[var(--text-primary)]">
                {expr && !/[+\-×÷]$/.test(expr) && !/[+\-×÷]/.test(expr)
                  ? expr
                  : liveAmount > 0
                    ? liveAmount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
                    : '0.00'}
              </span>
            </div>
          </div>

          {txCurrency !== baseCode && (
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--glass-border-subtle)] text-xs">
              <span className="text-[var(--text-secondary)] tabular-nums truncate">
                1 {txCurrency} ≈ {effectiveRate.toFixed(4)} {baseCode} · 折合{' '}
                <b className="text-[var(--accent-primary)]">
                  {getCurrencySymbol(baseCode)}
                  {convertedBaseAmount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}
                </b>
              </span>
              <button
                type="button"
                onClick={() => void refreshExchangeRates(false)}
                disabled={ratesLoading}
                className="glass-chip px-2 py-0.5 rounded-lg text-[11px] font-semibold text-[var(--accent-primary)] inline-flex items-center gap-1 shrink-0 spring-press"
              >
                <RefreshCw size={11} className={ratesLoading ? 'animate-spin' : ''} />
                <span>实时汇率</span>
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Middle Section */}
        <div className="overflow-y-auto overscroll-contain no-scrollbar space-y-3 pb-3 flex-1 min-h-0">
          {/* Categories OR Transfer Accounts with smooth tabSwitch */}
          <div key={txType} className="animate-tab-switch">
            {txType === 'transfer' ? (
              <div className="glass-surface rounded-2xl p-3 flex items-center justify-between gap-2">
                <div className="flex-1">
                  <div className="text-xs text-[var(--text-muted)] mb-1">转出账户</div>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="glass-input w-full rounded-xl px-2.5 py-2 text-sm font-medium"
                  >
                    {state.accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
                <ArrowRight size={18} className="text-[var(--accent-primary)] mt-4 shrink-0" />
                <div className="flex-1">
                  <div className="text-xs text-[var(--text-muted)] mb-1">转入账户</div>
                  <select
                    value={toAccountId}
                    onChange={(e) => setToAccountId(e.target.value)}
                    className="glass-input w-full rounded-xl px-2.5 py-2 text-sm font-medium"
                  >
                    {state.accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div>
                <div className="grid grid-cols-4 gap-2">
                  {filteredCategories.map((cat, idx) => {
                    const selected = categoryId === cat.id;
                    return (
                      <div key={cat.id} className="relative">
                        <button
                          type="button"
                          onClick={() => setCategoryId(cat.id)}
                          className={`w-full flex flex-col items-center gap-1 py-2 px-1 rounded-2xl spring-press ${
                            selected
                              ? 'glass-surface ring-2 ring-[var(--accent-primary)]'
                              : 'hover:bg-white/20'
                          }`}
                        >
                          <CategoryIcon icon={cat.icon} gradient={cat.gradient} color={cat.color} size="sm" />
                          <MarqueeText
                            text={cat.name}
                            className="text-xs font-medium text-[var(--text-primary)] w-full text-center"
                          />
                        </button>
                        {manageMode && filteredCategories.length > 1 && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                requestConfirm({
                                  title: '确认删除分类？',
                                  message: `将移除支出/收入分类「${cat.name}」（已记账单不受影响）。`,
                                  onConfirm: () => {
                                    if (cat.id === categoryId) {
                                      const nextCat = filteredCategories.find((c) => c.id !== cat.id);
                                      if (nextCat) setCategoryId(nextCat.id);
                                    }
                                    deleteCategory(cat.id);
                                  },
                                })
                              }
                              aria-label={`删除 ${cat.name}`}
                              className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-sm spring-press"
                            >
                              <X size={11} />
                            </button>
                            <div className="flex items-center justify-center gap-1 mt-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveCategory(cat.id, 'up')}
                                aria-label={`前移 ${cat.name}`}
                                className="glass-chip w-6 h-5 rounded-md flex items-center justify-center text-[var(--text-secondary)] disabled:opacity-25 spring-press"
                              >
                                <ChevronLeft size={12} />
                              </button>
                              <button
                                type="button"
                                disabled={idx === filteredCategories.length - 1}
                                onClick={() => moveCategory(cat.id, 'down')}
                                aria-label={`后移 ${cat.name}`}
                                className="glass-chip w-6 h-5 rounded-md flex items-center justify-center text-[var(--text-secondary)] disabled:opacity-25 spring-press"
                              >
                                <ChevronRight size={12} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setShowNewCat((v) => !v)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-2xl glass-chip spring-press"
                  >
                    <div className="w-9 h-9 rounded-xl border border-dashed border-[var(--accent-primary)] flex items-center justify-center text-[var(--accent-primary)]">
                      <Plus
                        size={17}
                        className={`transition-transform duration-300 ease-out ${showNewCat ? 'rotate-45' : ''}`}
                      />
                    </div>
                    <span className="text-xs text-[var(--accent-primary)] font-medium">
                      {showNewCat ? '收起' : '自定义'}
                    </span>
                  </button>
                </div>

                <SmoothCollapse open={showNewCat}>
                  <div className="glass-surface rounded-2xl p-3 mt-2 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        placeholder="新分类名称（如：露营、手办）"
                        className="glass-input flex-1 rounded-xl px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={handleCreateCustomCat}
                        className="accent-btn px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1 spring-press"
                      >
                        <Check size={14} /> 添加
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                      {ICON_CHOICES.map((ic) => (
                        <button
                          key={ic}
                          type="button"
                          onClick={() => setNewCatIcon(ic)}
                          className={`p-1 rounded-xl shrink-0 transition-transform ${
                            newCatIcon === ic ? 'ring-2 ring-[var(--accent-primary)] bg-white/40 scale-105' : ''
                          }`}
                        >
                          <CategoryIcon
                            icon={ic}
                            gradient={COLOR_SWATCHES[newCatSwatchIdx].gradient}
                            size="xs"
                          />
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                      {COLOR_SWATCHES.map((sw, idx) => (
                        <button
                          key={sw.color}
                          type="button"
                          onClick={() => setNewCatSwatchIdx(idx)}
                          className={`w-5 h-5 rounded-full shrink-0 transition-transform ${
                            newCatSwatchIdx === idx ? 'ring-2 ring-offset-1 ring-[var(--text-primary)] scale-110' : ''
                          }`}
                          style={{ background: sw.gradient }}
                        />
                      ))}
                    </div>
                  </div>
                </SmoothCollapse>
              </div>
            )}
          </div>

          {/* Account (with Default Account toggle) & Date row (YYYY-MM-DD only) */}
          <div className="grid grid-cols-2 gap-2">
            {txType !== 'transfer' && (
              <div className="flex items-center gap-1 min-w-0">
                <select
                  aria-label="选择账户"
                  value={accountId}
                  onChange={(e) => {
                    const nextAccId = e.target.value;
                    setAccountId(nextAccId);
                    if (!editingTx) {
                      const accObj = state.accounts.find((a) => a.id === nextAccId);
                      if (accObj) {
                        setTxCurrency(accObj.currency || baseCode);
                        setCustomRate('');
                      }
                    }
                  }}
                  className="glass-input flex-1 min-w-0 rounded-xl px-2.5 py-2 text-sm font-medium"
                >
                  {state.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.id === effectiveDefaultAccountId ? '⭐ ' : '💳 '}
                      {a.name}
                      {a.currency && a.currency !== baseCode ? ` (${a.currency})` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="设为默认账户"
                  title={
                    accountId === effectiveDefaultAccountId
                      ? '当前已为默认账户'
                      : '将当前账户设为默认账户'
                  }
                  onClick={() => {
                    const curAcc = state.accounts.find((a) => a.id === accountId);
                    updateSettings({ defaultAccountId: accountId });
                    showToast(
                      `已将「${curAcc?.name || '该账户'}」设为默认记账账户 ⭐`,
                      'success'
                    );
                  }}
                  className={`glass-chip px-2 h-[38px] rounded-xl flex items-center gap-0.5 text-[11px] font-semibold shrink-0 spring-press ${
                    accountId === effectiveDefaultAccountId
                      ? 'text-amber-500 ring-1 ring-amber-400/50'
                      : 'text-[var(--accent-primary)]'
                  }`}
                >
                  <Star
                    size={13}
                    className={
                      accountId === effectiveDefaultAccountId
                        ? 'fill-amber-400 text-amber-400'
                        : ''
                    }
                  />
                  {accountId !== effectiveDefaultAccountId && <span>设默认</span>}
                </button>
              </div>
            )}
            <div className={`relative flex items-center ${txType === 'transfer' ? 'col-span-2' : ''}`}>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={`glass-input w-full rounded-xl px-2.5 py-2 text-sm ${
                  date !== toLocalDateKey(new Date()) ? 'ring-2 ring-[var(--accent-primary)]/50' : ''
                }`}
              />
              {date !== toLocalDateKey(new Date()) && (
                <span className="pointer-events-none absolute right-8 px-1.5 py-0.5 rounded-md text-[10px] font-bold accent-btn">
                  补记
                </span>
              )}
            </div>
          </div>

          {/* Tags */}
          <div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {state.tags.map((tg) => {
                const active = tagIds.includes(tg.id);
                return (
                  <div
                    key={tg.id}
                    className={`rounded-full text-xs font-medium shrink-0 inline-flex items-center spring-press ${
                      active ? 'text-white shadow-sm' : 'glass-chip text-[var(--text-secondary)]'
                    }`}
                    style={active ? { backgroundColor: tg.color } : undefined}
                  >
                    <button
                      type="button"
                      onClick={() => toggleTag(tg.id)}
                      className="pl-2.5 pr-1.5 py-1"
                    >
                      #{tg.name}
                    </button>
                    {manageMode ? (
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirm({
                            title: '确认删除标签？',
                            message: `将移除标签 #${tg.name}，并从关联账单中清理。`,
                            onConfirm: () => deleteTag(tg.id),
                          })
                        }
                        aria-label={`删除标签 ${tg.name}`}
                        className="pr-2 pl-0.5 py-1 text-rose-500 hover:text-rose-600"
                      >
                        <X size={12} />
                      </button>
                    ) : (
                      <span className="pr-1" />
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => setShowNewTag((v) => !v)}
                className="glass-chip px-2.5 py-1 rounded-full text-xs font-medium text-[var(--accent-primary)] shrink-0 spring-press"
              >
                {showNewTag ? '收起' : '+ 标签'}
              </button>
            </div>
            <SmoothCollapse open={showNewTag}>
              <div className="flex items-center gap-2 mt-1.5">
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="输入新标签名"
                  className="glass-input flex-1 rounded-xl px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={handleCreateTag}
                  className="accent-btn px-3 py-2 rounded-xl text-xs font-semibold spring-press"
                >
                  添加
                </button>
              </div>
            </SmoothCollapse>
          </div>

          {/* Satisfaction Picker (Expense only) */}
          {txType === 'expense' && (
            <div className="flex items-center justify-between gap-1 glass-surface rounded-2xl p-1.5">
              {(Object.keys(SATISFACTION_META) as SatisfactionLevel[]).map((lvl) => {
                const m = SATISFACTION_META[lvl];
                const active = satisfaction === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setSatisfaction(active ? undefined : lvl)}
                    className={`flex-1 py-1 rounded-xl text-xs font-medium flex flex-col items-center transition-all duration-300 ease-[cubic-bezier(0.22,1.12,0.36,1)] ${
                      active ? 'shadow-sm ring-1 ring-white/70 scale-[1.04]' : 'opacity-70'
                    }`}
                    style={active ? { backgroundColor: m.bg, color: m.color } : undefined}
                  >
                    <span className="text-base leading-tight">{m.emoji}</span>
                    <span className="text-xs">{m.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Note + Template toggle */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="写点备注（如：和朋友聚餐 / 拿铁）..."
              className="glass-input flex-1 rounded-xl px-3 py-2 text-sm"
            />
            {!editingTx && txType !== 'transfer' && (
              <button
                type="button"
                onClick={() => setSaveAsTemplate((v) => !v)}
                className={`px-3 py-2 rounded-xl text-xs font-medium shrink-0 spring-press ${
                  saveAsTemplate ? 'accent-btn' : 'glass-chip text-[var(--text-secondary)]'
                }`}
              >
                存模板
              </button>
            )}
          </div>
        </div>

        {/* Built-in Calculator Numpad */}
        <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-[var(--glass-border-subtle)]">
          {['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-'].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => appendExpr(k)}
              className="glass-surface h-11 rounded-xl text-base font-semibold text-[var(--text-primary)] spring-press"
            >
              {k}
            </button>
          ))}
          <button
            type="button"
            onClick={() => appendExpr('.')}
            className="glass-surface h-11 rounded-xl text-base font-semibold text-[var(--text-primary)] spring-press"
          >
            .
          </button>
          <button
            type="button"
            onClick={() => appendExpr('0')}
            className="glass-surface h-11 rounded-xl text-base font-semibold text-[var(--text-primary)] spring-press"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setExpr((prev) => prev.slice(0, -1))}
            className="glass-surface h-11 rounded-xl flex items-center justify-center text-[var(--text-secondary)] spring-press"
            aria-label="退格"
          >
            <Delete size={19} />
          </button>
          <button
            type="button"
            onClick={() => appendExpr('+')}
            className="glass-surface h-11 rounded-xl text-base font-semibold text-[var(--accent-primary)] spring-press"
          >
            +
          </button>

          {!editingTx ? (
            <>
              <button
                type="button"
                onClick={() => handleSave(true)}
                className="col-span-2 glass-surface h-11 rounded-xl text-sm font-bold text-[var(--accent-primary)] spring-press"
              >
                再记一笔
              </button>
              <button
                type="button"
                onClick={() => handleSave(false)}
                className="col-span-2 accent-btn h-11 rounded-xl text-sm font-bold spring-press"
              >
                完成保存
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleSave(false)}
              className="col-span-4 accent-btn h-11 rounded-xl text-sm font-bold spring-press"
            >
              保存修改
            </button>
          )}
        </div>
      </div>
    </ModalPortal>
  );
};
