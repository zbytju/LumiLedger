import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, RotateCcw, Wallet, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { PeriodType } from '../types';
import { useBackHandler } from '../utils/backStack';
import { formatMoney } from '../utils/calculator';
import {
  buildAccountScopeLabel,
  buildPeriodExportFilename,
  exportPeriodWorkbookBase64,
  exportTransactionsToCsv,
  filterTransactionsByAccounts,
  filterTransactionsByPeriod,
} from '../utils/csv';
import { getBaseCurrencyCode } from '../utils/currency';
import { parseTxDate, toLocalDateKey } from '../utils/date';
import { saveAndShareBase64File, saveAndShareTextFile, triggerHaptic } from '../utils/nativeFile';
import { ModalPortal } from './ModalPortal';

interface ExportBillModalProps {
  open: boolean;
  onClose: () => void;
  initialPeriod?: PeriodType | 'all';
  initialDate?: string;
}

/**
 * 周期账单表格导出弹窗，支持按日/周/月/季/年/全部及自定义多选账户筛选导出 .xlsx 或 .csv
 */
export const ExportBillModal: React.FC<ExportBillModalProps> = ({
  open,
  onClose,
  initialPeriod = 'month',
  initialDate,
}) => {
  const { state, updateSettings, showToast } = useStore();
  const baseCode = getBaseCurrencyCode(state.settings);

  const [exportPeriod, setExportPeriod] = useState<PeriodType | 'all'>(initialPeriod);
  const [exportDate, setExportDate] = useState<string>(
    () => initialDate || toLocalDateKey(new Date())
  );
  const [exportFormat, setExportFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const prevOpenRef = useRef(false);

  useBackHandler(open, onClose);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setExportPeriod(initialPeriod);
      setExportDate(initialDate || toLocalDateKey(new Date()));
      setSelectedAccountIds([]);
    }
    prevOpenRef.current = open;
  }, [open, initialPeriod, initialDate]);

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

  const periodCandidates = useMemo(() => {
    const activeBookId = state.settings.activeBookId;
    if (exportPeriod === 'all') {
      return state.transactions.filter((t) => t.bookId === activeBookId);
    }
    return filterTransactionsByPeriod(
      state.transactions,
      exportPeriod,
      exportAnchor,
      activeBookId
    );
  }, [state.transactions, exportPeriod, exportAnchor, state.settings.activeBookId]);

  const perAccountCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of periodCandidates) {
      map.set(t.accountId, (map.get(t.accountId) || 0) + 1);
      if (t.type === 'transfer' && t.toAccountId && t.toAccountId !== t.accountId) {
        map.set(t.toAccountId, (map.get(t.toAccountId) || 0) + 1);
      }
    }
    return map;
  }, [periodCandidates]);

  const exportCandidates = useMemo(
    () => filterTransactionsByAccounts(periodCandidates, validSelectedAccountIds),
    [periodCandidates, validSelectedAccountIds]
  );

  const accountScope = useMemo(
    () => buildAccountScopeLabel(validSelectedAccountIds, state.accounts),
    [validSelectedAccountIds, state.accounts]
  );

  const { totalExpense, totalIncome } = useMemo(() => {
    let exp = 0;
    let inc = 0;
    for (const t of exportCandidates) {
      if (t.type === 'expense') exp += t.amount;
      else if (t.type === 'income') inc += t.amount;
    }
    return {
      totalExpense: Math.round(exp * 100) / 100,
      totalIncome: Math.round(inc * 100) / 100,
    };
  }, [exportCandidates]);

  const toggleAccount = (accId: string) => {
    triggerHaptic('light');
    setSelectedAccountIds((prev) =>
      prev.includes(accId) ? prev.filter((id) => id !== accId) : [...prev, accId]
    );
  };

  const handleRunExport = async () => {
    if (exportCandidates.length === 0) {
      showToast('所选周期与账户暂无可导出的账单记录', 'warning');
      return;
    }
    const activeBook = state.books.find((b) => b.id === state.settings.activeBookId);
    try {
      const filename = buildPeriodExportFilename(
        exportPeriod,
        exportAnchor,
        exportFormat,
        accountScope.fileTag
      );
      if (exportFormat === 'xlsx') {
        const b64 = exportPeriodWorkbookBase64({
          period: exportPeriod,
          anchor: exportAnchor,
          transactions: exportCandidates,
          categories: state.categories,
          accounts: state.accounts,
          tags: state.tags,
          baseCode,
          bookName: activeBook?.name || '日常账本',
          accountScopeText: isAccountFiltered ? accountScope.display : undefined,
        });
        await saveAndShareBase64File(filename, b64);
      } else {
        const csv = exportTransactionsToCsv(
          exportCandidates,
          state.categories,
          state.accounts,
          state.tags
        );
        await saveAndShareTextFile(filename, csv, 'text/csv;charset=utf-8');
      }
      updateSettings({ hasSyncedCloud: true });
      onClose();
      showToast(`已导出「${filename}」（共 ${exportCandidates.length} 笔）📊`, 'success');
    } catch (e) {
      showToast(`导出失败: ${String(e)}`, 'warning');
    }
  };

  return (
    <ModalPortal open={open} onClose={onClose}>
      <div className="w-full max-w-sm glass-sheet rounded-3xl p-4 space-y-3 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[var(--text-primary)]">导出周期账单表格</h3>
          <button type="button" onClick={onClose} aria-label="关闭导出弹窗">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[var(--text-secondary)]">导出周期</div>
          <div className="grid grid-cols-6 gap-1">
            {(
              [
                { id: 'day', label: '日' },
                { id: 'week', label: '周' },
                { id: 'month', label: '月' },
                { id: 'quarter', label: '季' },
                { id: 'year', label: '年' },
                { id: 'all', label: '全部' },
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

        {exportPeriod !== 'all' && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-secondary)] font-semibold shrink-0">
              所在参考日期
            </span>
            <input
              type="date"
              value={exportDate}
              onChange={(e) => setExportDate(e.target.value)}
              className="glass-input flex-1 rounded-xl px-2.5 py-1.5 text-sm"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Wallet size={13} className="text-[var(--accent-primary)] shrink-0" />
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                导出账户（可多选）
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
              全部账户 ({periodCandidates.length})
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
          <div className="text-xs font-semibold text-[var(--text-secondary)]">文件格式</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setExportFormat('xlsx')}
              className={`py-2 rounded-xl text-xs font-semibold spring-press ${
                exportFormat === 'xlsx'
                  ? 'accent-btn'
                  : 'glass-surface text-[var(--text-secondary)]'
              }`}
            >
              Excel 工作簿 (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => setExportFormat('csv')}
              className={`py-2 rounded-xl text-xs font-semibold spring-press ${
                exportFormat === 'csv'
                  ? 'accent-btn'
                  : 'glass-surface text-[var(--text-secondary)]'
              }`}
            >
              CSV 表格 (.csv)
            </button>
          </div>
        </div>

        <div className="glass-surface rounded-2xl p-3 text-xs space-y-1">
          <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
            <span className="shrink-0">账户范围</span>
            <b className="text-[var(--text-primary)] truncate text-right">{accountScope.display}</b>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>预计导出账单数</span>
            <b className="text-[var(--text-primary)] tabular-nums">{exportCandidates.length} 笔</b>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>期间总支出</span>
            <b className="text-[var(--text-primary)] tabular-nums">
              {formatMoney(totalExpense, state.settings.currency)}
            </b>
          </div>
          <div className="flex justify-between text-[var(--text-secondary)]">
            <span>期间总收入</span>
            <b className="text-emerald-600 tabular-nums">
              {formatMoney(totalIncome, state.settings.currency)}
            </b>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleRunExport()}
          className="w-full accent-btn py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 spring-press"
        >
          <Download size={15} />
          <span>立即导出表格</span>
        </button>
      </div>
    </ModalPortal>
  );
};
