import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Cpu,
  Download,
  Edit3,
  FileSpreadsheet,
  Flame,
  GripVertical,
  Lock,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Tag as TagIcon,
  Trash2,
  Undo2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { AiConfigCard } from '../components/AiConfigCard';
import { CategoryIcon } from '../components/CategoryIcon';
import { ExportAnalyticsModal } from '../components/ExportAnalyticsModal';
import { ExportBillModal } from '../components/ExportBillModal';
import { MarqueeText } from '../components/MarqueeText';
import { ModalPortal } from '../components/ModalPortal';
import { SmoothCollapse } from '../components/SmoothCollapse';
import { useStore } from '../context/StoreContext';
import { COLOR_SWATCHES, ICON_CHOICES } from '../data/defaults';
import type {
  AchievementStatus,
  AppState,
  Category,
  CustomAchievement,
  ThemeId,
  Transaction,
} from '../types';
import { evaluateAchievements } from '../utils/analytics';
import { useBackHandler } from '../utils/backStack';
import {
  type CppEngineInfo,
  cppParseSmartCsv,
  getCppEngineInfo,
  runCppEngineSelfTest,
} from '../utils/cppEngine';
import { readBillFileAsCsvText } from '../utils/csv';
import { CURRENCY_LIST, getBaseCurrencyCode } from '../utils/currency';
import { calculateStreak, toLocalDateKey } from '../utils/date';
import { saveAndShareTextFile } from '../utils/nativeFile';
import { useDragReorder } from '../utils/useDragReorder';
import {
  downloadWebDavBackup,
  testWebDavConnection,
  uploadWebDavBackup,
} from '../utils/webdav';

const THEMES: Array<{ id: ThemeId; name: string; preview: string }> = [
  { id: 'aurora', name: '晨曦极光', preview: 'linear-gradient(135deg, #E0E7FF, #FBCFE8, #BAE6FD)' },
  { id: 'mint', name: '薄荷清风', preview: 'linear-gradient(135deg, #D1FAE5, #A7F3D0, #BAE6FD)' },
  { id: 'peach', name: '暖阳蜜桃', preview: 'linear-gradient(135deg, #FFEDD5, #FECDD3, #FEF08A)' },
  { id: 'nebula', name: '暗夜星云', preview: 'linear-gradient(135deg, #0F172A, #4338CA, #0E7490)' },
];

const ACH_EMOJIS = ['🏆', '🌟', '🧋', '💪', '📚', '💰', '🚴', '🧘', '🎯', '✈️', '🛍️', '🔥'];

const ACH_MODES: Array<{ id: CustomAchievement['mode']; label: string; unit: string }> = [
  { id: 'manual', label: '手动打卡达成', unit: '' },
  { id: 'txCount', label: '累计记账笔数', unit: '笔' },
  { id: 'streakDays', label: '连续打卡天数', unit: '天' },
  { id: 'savingsTotal', label: '心愿单总存款', unit: '元' },
];

interface ProfilePageProps {
  isActive?: boolean;
  openAiConfigSignal?: number;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  isActive = true,
  openAiConfigSignal = 0,
}) => {
  const {
    state,
    addCategory,
    updateCategory,
    deleteCategory,
    reorderCategories,
    resetDefaultCategories,
    canUndo,
    lastUndoLabel,
    undoLastAction,
    addTag,
    deleteTag,
    addBook,
    deleteBook,
    addTemplate,
    deleteTemplate,
    addCustomAchievement,
    updateCustomAchievement,
    deleteCustomAchievement,
    toggleManualAchievement,
    hideBuiltInAchievement,
    restoreAllBuiltInAchievements,
    updateSettings,
    updateWebDav,
    importTransactions,
    loadDemoDataset,
    replaceFullState,
    resetAllData,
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

  const [selectedAchId, setSelectedAchId] = useState<string | null>(null);
  const [showAchModal, setShowAchModal] = useState(false);
  const [editingAch, setEditingAch] = useState<CustomAchievement | null>(null);
  const [achTitle, setAchTitle] = useState('');
  const [achDesc, setAchDesc] = useState('');
  const [achIcon, setAchIcon] = useState('🏆');
  const [achColor, setAchColor] = useState('#6366F1');
  const [achMode, setAchMode] = useState<CustomAchievement['mode']>('manual');
  const [achTarget, setAchTarget] = useState('7');

  const [showCatManager, setShowCatManager] = useState(false);
  const [catTab, setCatTab] = useState<'expense' | 'income'>('expense');
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('Sparkles');
  const [newCatSwatchIdx, setNewCatSwatchIdx] = useState(0);

  const [showBookModal, setShowBookModal] = useState(false);
  const [newBookName, setNewBookName] = useState('');
  const [newTagName, setNewTagName] = useState('');

  const [tplName, setTplName] = useState('');
  const [tplAmt, setTplAmt] = useState('');
  const [tplCatId, setTplCatId] = useState(state.categories[0]?.id || 'cat-food');

  const [showPinModal, setShowPinModal] = useState(false);
  const [pinDraft, setPinDraft] = useState('');

  // Period Spreadsheet Export Modal state
  const [showExportModal, setShowExportModal] = useState(false);
  const [showSummaryExportModal, setShowSummaryExportModal] = useState(false);

  // WebDAV state
  const [showWebDav, setShowWebDav] = useState(false);
  const [davBusy, setDavBusy] = useState(false);
  const [davStatusMsg, setDavStatusMsg] = useState<string | null>(null);

  // CSV Preview state
  const [csvPreview, setCsvPreview] = useState<{
    source: string;
    transactions: Transaction[];
    skipped: number;
  } | null>(null);

  // C++17 Native Engine state
  const [engineInfo, setEngineInfo] = useState<CppEngineInfo | null>(null);
  const [selfTestResult, setSelfTestResult] = useState<string | null>(null);

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  useBackHandler(isActive && showWebDav, () => setShowWebDav(false));
  useBackHandler(isActive && Boolean(selectedAchId) && !showAchModal, () => setSelectedAchId(null));

  useEffect(() => {
    getCppEngineInfo().then(setEngineInfo);
  }, []);

  const streak = useMemo(() => calculateStreak(state.transactions), [state.transactions]);
  const achievements = useMemo(() => evaluateAchievements(state), [state]);
  const unlockedCount = useMemo(
    () => achievements.filter((a) => a.unlocked).length,
    [achievements]
  );
  const sortedManagedCats = useMemo(
    () =>
      state.categories
        .filter((c) => c.type === catTab)
        .sort((a, b) => a.order - b.order),
    [state.categories, catTab]
  );
  const catDrag = useDragReorder(sortedManagedCats.length, (from, to) =>
    reorderCategories(catTab, from, to)
  );
  const selectedAch: AchievementStatus | null = useMemo(
    () => achievements.find((a) => a.id === selectedAchId) || null,
    [achievements, selectedAchId]
  );

  const openCreateAch = () => {
    setEditingAch(null);
    setAchTitle('');
    setAchDesc('');
    setAchIcon('🏆');
    setAchColor('#6366F1');
    setAchMode('manual');
    setAchTarget('7');
    setShowAchModal(true);
  };

  const openEditAch = (ach: AchievementStatus) => {
    const raw = (state.customAchievements || []).find((c) => c.id === ach.id);
    if (!raw) return;
    setEditingAch(raw);
    setAchTitle(raw.title);
    setAchDesc(raw.desc);
    setAchIcon(raw.icon);
    setAchColor(raw.color);
    setAchMode(raw.mode);
    setAchTarget(String(raw.targetValue || 7));
    setShowAchModal(true);
  };

  const handleSaveAch = () => {
    if (!achTitle.trim()) {
      showToast('请输入成就徽章名称', 'warning');
      return;
    }
    const targetNum = Math.max(1, parseInt(achTarget, 10) || 1);
    if (editingAch) {
      updateCustomAchievement({
        ...editingAch,
        title: achTitle.trim().slice(0, 14),
        desc: achDesc.trim() || '我的专属成就目标',
        icon: achIcon || '🏆',
        color: achColor,
        mode: achMode,
        targetValue: achMode === 'manual' ? undefined : targetNum,
      });
    } else {
      addCustomAchievement({
        title: achTitle.trim().slice(0, 14),
        desc: achDesc.trim() || '我的专属成就目标',
        icon: achIcon || '🏆',
        color: achColor,
        mode: achMode,
        targetValue: achMode === 'manual' ? undefined : targetNum,
        manualUnlocked: false,
      });
    }
    setShowAchModal(false);
  };

  const handleSaveCategory = () => {
    if (!newCatName.trim()) {
      showToast('请输入分类名称', 'warning');
      return;
    }
    const sw = COLOR_SWATCHES[newCatSwatchIdx] || COLOR_SWATCHES[0];
    if (editingCat) {
      updateCategory({
        ...editingCat,
        name: newCatName.trim().slice(0, 10),
        icon: newCatIcon,
        color: sw.color,
        gradient: sw.gradient,
      });
      setEditingCat(null);
    } else {
      addCategory({
        name: newCatName.trim().slice(0, 10),
        type: catTab,
        icon: newCatIcon,
        color: sw.color,
        gradient: sw.gradient,
      });
    }
    setNewCatName('');
  };

  const handleExportJson = async () => {
    try {
      const payload = JSON.stringify(state, null, 2);
      await saveAndShareTextFile(
        `LumiLedger-Backup-${new Date().toISOString().slice(0, 10)}.json`,
        payload,
        'application/json'
      );
      updateSettings({ hasSyncedCloud: true });
      showToast('JSON 完整备份已导出', 'success');
    } catch (e) {
      showToast(`导出失败: ${String(e)}`, 'warning');
    }
  };

  const handleJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AppState;
      if (!parsed || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.categories)) {
        showToast('无效的备份 JSON 文件', 'warning');
        return;
      }
      replaceFullState(parsed);
    } catch {
      showToast('JSON 解析失败，请检查文件格式', 'warning');
    }
  };

  const handleCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await readBillFileAsCsvText(file);
      if (!text.trim()) {
        showToast('账单文件为空或无法解析', 'warning');
        return;
      }
      const res = await cppParseSmartCsv(
        text,
        state.categories,
        state.accounts,
        state.settings.activeBookId
      );
      if (res.transactions.length === 0) {
        showToast('未识别到有效的微信(.xlsx/.csv)/支付宝(.csv)/流光账单记录', 'warning');
        return;
      }
      setCsvPreview(res);
    } catch {
      showToast('账单文件读取失败，请确认是微信 .xlsx 或支付宝 .csv', 'warning');
    }
  };

  const handleTestWebDav = async () => {
    setDavBusy(true);
    setDavStatusMsg(null);
    const res = await testWebDavConnection(state.webdav);
    setDavBusy(false);
    setDavStatusMsg(res.message);
    showToast(res.message, res.ok ? 'success' : 'warning');
  };

  const handleUploadWebDav = async () => {
    setDavBusy(true);
    setDavStatusMsg(null);
    const res = await uploadWebDavBackup(state.webdav, state);
    setDavBusy(false);
    setDavStatusMsg(res.message);
    if (res.ok) {
      updateWebDav({ lastSyncAt: Date.now() });
      updateSettings({ hasSyncedCloud: true });
    }
    showToast(res.message, res.ok ? 'success' : 'warning');
  };

  const handleDownloadWebDav = async () => {
    setDavBusy(true);
    setDavStatusMsg(null);
    const res = await downloadWebDavBackup(state.webdav);
    setDavBusy(false);
    setDavStatusMsg(res.message);
    if (res.ok && res.data) {
      replaceFullState({
        ...res.data,
        webdav: { ...state.webdav, lastSyncAt: Date.now() },
      });
    } else {
      showToast(res.message, 'warning');
    }
  };

  const handleRunCppSelfTest = async () => {
    const res = await runCppEngineSelfTest();
    setSelfTestResult(
      `${res.ok ? '✅ 通过' : '❌ 失败'} · 算式测试=(18.5+21.5)÷2+5=${res.exprResult} · FNV1a=${res.checksum} · 耗时 ${res.latencyMs}ms · ABI=${res.info.abi}`
    );
    showToast('C++17 原生核心引擎自检完成', 'success');
  };

  const hiddenCount = (state.hiddenAchievementIds || []).length;

  return (
    <div className="space-y-3.5 pb-28">
      {/* Streak & Check-in Hero */}
      <div className="glass-card-strong rounded-3xl p-4 space-y-3.5 relative overflow-hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl accent-btn flex items-center justify-center shadow-md shrink-0">
              <Flame size={24} />
            </div>
            <div>
              <div className="text-base font-extrabold text-[var(--text-primary)]">
                连续记账 {streak.currentStreak} 天
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                最长连续 {streak.longestStreak} 天 · 累计记账 {streak.totalDays} 天 · {state.transactions.length} 笔
              </div>
            </div>
          </div>
        </div>

        {/* 7-day dots */}
        <div className="grid grid-cols-7 gap-1.5 pt-1">
          {streak.recent7Days.map((d) => (
            <div key={d.dateKey} className="flex flex-col items-center gap-1">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300 ${
                  d.active
                    ? 'accent-btn shadow-sm'
                    : 'glass-pill text-[var(--text-muted)]'
                }`}
              >
                {d.active ? '✓' : d.label}
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">{d.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Achievement Wall (Customizable + Add/Delete) */}
      <div className="glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
            <Award size={16} className="text-amber-500" />
            成就徽章墙 ({unlockedCount}/{achievements.length})
          </div>
          <div className="flex items-center gap-1.5">
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={restoreAllBuiltInAchievements}
                className="glass-pill px-2 py-1 rounded-xl text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-0.5 spring-press"
              >
                <RotateCcw size={11} /> 恢复默认
              </button>
            )}
            <button
              type="button"
              onClick={openCreateAch}
              className="accent-btn px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1 spring-press"
            >
              <Plus size={13} /> 自定义徽章
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {achievements.map((ach) => (
            <button
              key={ach.id}
              type="button"
              onClick={() => setSelectedAchId(selectedAchId === ach.id ? null : ach.id)}
              className={`relative rounded-2xl p-2 flex flex-col items-center gap-1 text-center spring-press ${
                ach.unlocked ? 'glass-card-strong' : 'glass-pill opacity-55 grayscale'
              } ${selectedAchId === ach.id ? 'ring-2 ring-[var(--accent-primary)]' : ''}`}
            >
              {ach.isCustom && (
                <span
                  className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: ach.color }}
                />
              )}
              <span className="text-xl leading-none">{ach.icon}</span>
              <MarqueeText
                text={ach.title}
                className="text-[11px] font-semibold text-[var(--text-primary)] w-full text-center"
              />
            </button>
          ))}
        </div>

        <SmoothCollapse open={Boolean(selectedAch)}>
          {selectedAch && (
            <div className="glass-surface rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="text-2xl shrink-0">{selectedAch.icon}</span>
                  <div className="min-w-0 flex-1">
                    <MarqueeText
                      text={`${selectedAch.title} ${selectedAch.unlocked ? '（已解锁）' : '（未解锁）'}`}
                      className="text-sm font-bold text-[var(--text-primary)]"
                    />
                    <MarqueeText
                      text={selectedAch.desc}
                      className="text-xs text-[var(--text-secondary)]"
                    />
                  </div>
                </div>
                <span className="text-xs font-bold text-[var(--accent-primary)] shrink-0">
                  {selectedAch.progressText}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-[var(--glass-border-subtle)]">
                {selectedAch.isCustom && selectedAch.mode === 'manual' && (
                  <button
                    type="button"
                    onClick={() => toggleManualAchievement(selectedAch.id)}
                    className="accent-btn px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1 spring-press"
                  >
                    <Check size={12} />
                    {selectedAch.unlocked ? '取消达成' : '标记已达成'}
                  </button>
                )}
                {selectedAch.isCustom && (
                  <button
                    type="button"
                    onClick={() => openEditAch(selectedAch)}
                    className="glass-chip px-2.5 py-1 rounded-xl text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1 spring-press"
                  >
                    <Edit3 size={12} /> 编辑
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    requestConfirm({
                      title: selectedAch.isCustom ? '确认删除徽章？' : '确认移除徽章？',
                      message: selectedAch.isCustom
                        ? `将删除自定义成就徽章「${selectedAch.title}」。`
                        : `将暂时隐藏默认徽章「${selectedAch.title}」，可随时点击「恢复默认」找回。`,
                      onConfirm: () => {
                        if (selectedAch.isCustom) {
                          deleteCustomAchievement(selectedAch.id);
                        } else {
                          hideBuiltInAchievement(selectedAch.id);
                        }
                        setSelectedAchId(null);
                      },
                    })
                  }
                  className="glass-chip px-2.5 py-1 rounded-xl text-xs font-semibold text-rose-500 flex items-center gap-1 spring-press"
                >
                  <Trash2 size={12} /> {selectedAch.isCustom ? '删除徽章' : '移除徽章'}
                </button>
              </div>
            </div>
          )}
        </SmoothCollapse>
      </div>

      {/* Themes & Personalization */}
      <div className="glass-card rounded-3xl p-4 space-y-3">
        <div className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
          <Palette size={16} className="text-[var(--accent-primary)]" />
          柔光玻璃主题与偏好
        </div>

        <div className="grid grid-cols-4 gap-2">
          {THEMES.map((th) => {
            const active = state.settings.theme === th.id;
            return (
              <button
                key={th.id}
                type="button"
                onClick={() => updateSettings({ theme: th.id })}
                className={`rounded-2xl p-1.5 flex flex-col items-center gap-1 spring-press ${
                  active ? 'ring-2 ring-[var(--accent-primary)] glass-card-strong' : 'glass-pill'
                }`}
              >
                <div className="w-full h-7 rounded-xl" style={{ background: th.preview }} />
                <span className="text-xs font-semibold text-[var(--text-primary)]">{th.name}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">默认本位币（汇率基准）</span>
            <button
              type="button"
              onClick={() => void refreshExchangeRates(false)}
              disabled={ratesLoading}
              className="text-[var(--accent-primary)] font-semibold inline-flex items-center gap-1 spring-press"
            >
              <RefreshCw size={11} className={ratesLoading ? 'animate-spin' : ''} />
              <span>{ratesLoading ? '更新汇率中' : '更新实时汇率'}</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {CURRENCY_LIST.slice(0, 8).map((c) => {
              const active = baseCode === c.code;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => updateSettings({ currency: c.symbol, baseCurrency: c.code })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 spring-press ${
                    active ? 'accent-btn' : 'glass-pill text-[var(--text-secondary)]'
                  }`}
                >
                  {c.symbol} {c.code}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-[var(--glass-border-subtle)]">
          <span className="text-[var(--text-secondary)] flex items-center gap-1.5 shrink-0">
            <Wallet size={14} /> 默认记账账户
          </span>
          <select
            aria-label="默认记账账户"
            value={effectiveDefaultAccountId}
            onChange={(e) => {
              const nextId = e.target.value;
              const acc = state.accounts.find((a) => a.id === nextId);
              updateSettings({ defaultAccountId: nextId });
              showToast(`已将「${acc?.name || '该账户'}」设为默认记账账户 ⭐`, 'success');
            }}
            className="glass-input rounded-xl px-2.5 py-1.5 text-xs font-semibold max-w-[170px]"
          >
            {state.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.currency && a.currency !== baseCode ? ` (${a.currency})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Default Multi-Select Accounts for Stats & Net Worth */}
        {(
          [
            {
              key: 'statsDefaultAccountIds' as const,
              title: '统计页默认统计账户',
              allLabel: '统计默认全部账户',
              itemPrefix: '统计默认账户',
            },
            {
              key: 'assetsDefaultAccountIds' as const,
              title: '资产净资产默认账户',
              allLabel: '净资产默认全部账户',
              itemPrefix: '净资产默认账户',
            },
          ] as const
        ).map((cfg) => {
          const validIds = (state.settings[cfg.key] || []).filter((id) =>
            state.accounts.some((a) => a.id === id)
          );
          const idSet = new Set(validIds);
          const isAll = validIds.length === 0;
          return (
            <div
              key={cfg.key}
              data-no-tab-swipe="true"
              className="space-y-1.5 pt-1.5 border-t border-[var(--glass-border-subtle)]"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)] font-medium">{cfg.title}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    isAll
                      ? 'glass-pill text-[var(--text-muted)]'
                      : 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                  }`}
                >
                  {isAll ? '全部账户' : `已选 ${validIds.length} 个账户`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                <button
                  type="button"
                  aria-label={cfg.allLabel}
                  aria-pressed={isAll}
                  onClick={() => updateSettings({ [cfg.key]: [] })}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 spring-press ${
                    isAll ? 'accent-btn' : 'glass-pill text-[var(--text-secondary)]'
                  }`}
                >
                  全部账户
                </button>
                {state.accounts.map((a) => {
                  const selected = idSet.has(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      aria-label={`${cfg.itemPrefix} ${a.name}`}
                      aria-pressed={selected}
                      onClick={() => {
                        const nextIds = selected
                          ? validIds.filter((id) => id !== a.id)
                          : [...validIds, a.id];
                        updateSettings({ [cfg.key]: nextIds });
                      }}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 inline-flex items-center gap-1 spring-press ${
                        selected ? 'accent-btn' : 'glass-pill text-[var(--text-secondary)]'
                      }`}
                    >
                      {selected ? (
                        <Check size={11} className="shrink-0" />
                      ) : (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: a.color }}
                        />
                      )}
                      <span>{a.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--glass-border-subtle)]">
          <span className="text-[var(--text-secondary)] flex items-center gap-1.5">
            <Lock size={14} /> 4位应用安全锁
          </span>
          <button
            type="button"
            onClick={() => {
              if (state.settings.pinEnabled) {
                updateSettings({ pinEnabled: false, pinCode: '' });
                showToast('已关闭应用密码锁');
              } else {
                setPinDraft('');
                setShowPinModal(true);
              }
            }}
            className={`px-3 py-1 rounded-xl text-xs font-semibold spring-press ${
              state.settings.pinEnabled ? 'bg-emerald-500/15 text-emerald-500' : 'glass-pill text-[var(--text-secondary)]'
            }`}
          >
            {state.settings.pinEnabled ? '已开启 (点击关闭)' : '点击设置'}
          </button>
        </div>
      </div>

      {/* Custom Categories, Tags, Books, Templates */}
      <div className="glass-card rounded-3xl p-4 space-y-2.5">
        <div className="text-sm font-bold text-[var(--text-primary)]">自定义分类 · 标签 · 多账本</div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingCat(null);
              setNewCatName('');
              setShowCatManager(true);
            }}
            className="glass-pill p-3 rounded-2xl flex items-center gap-2 text-left spring-press"
          >
            <Sparkles size={17} className="text-[var(--accent-primary)] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[var(--text-primary)]">分类与标签管理</div>
              <div className="text-xs text-[var(--text-muted)]">
                {state.categories.length} 分类 · {state.tags.length} 标签
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setShowBookModal(true)}
            className="glass-pill p-3 rounded-2xl flex items-center gap-2 text-left spring-press"
          >
            <BookOpen size={17} className="text-pink-500 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[var(--text-primary)]">多账本与模板</div>
              <div className="text-xs text-[var(--text-muted)]">
                {state.books.length} 账本 · {state.templates.length} 模板
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* AI LLM Data Analysis Configuration */}
      <AiConfigCard openSignal={openAiConfigSignal} />

      {/* WebDAV & Local Backup */}
      <div className="glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
            <Cloud size={16} className="text-sky-500" />
            WebDAV 云同步 & 本地备份
          </div>
          <button
            type="button"
            onClick={() => setShowWebDav((v) => !v)}
            className="glass-pill px-2.5 py-1 rounded-xl text-xs font-semibold text-[var(--accent-primary)] spring-press"
          >
            {showWebDav ? '收起 WebDAV' : '配置坚果云/WebDAV'}
          </button>
        </div>

        <SmoothCollapse open={showWebDav}>
          <div className="glass-surface rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                WebDAV 网盘同步（坚果云 / Nextcloud）
              </span>
              <button
                type="button"
                onClick={() =>
                  updateWebDav({
                    url: 'https://dav.jianguoyun.com/dav/',
                    remotePath: 'LumiLedger/backup.json',
                  })
                }
                className="text-xs text-[var(--accent-primary)] font-semibold underline shrink-0"
              >
                填入坚果云预设
              </button>
            </div>
            <input
              type="url"
              value={state.webdav.url}
              onChange={(e) => updateWebDav({ url: e.target.value })}
              placeholder="服务器地址 https://dav.jianguoyun.com/dav/"
              className="glass-input w-full rounded-xl px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={state.webdav.username}
                onChange={(e) => updateWebDav({ username: e.target.value })}
                placeholder="账号邮箱"
                className="glass-input rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="password"
                value={state.webdav.password}
                onChange={(e) => updateWebDav({ password: e.target.value })}
                placeholder="应用专用密码"
                className="glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <input
              type="text"
              value={state.webdav.remotePath}
              onChange={(e) => updateWebDav({ remotePath: e.target.value })}
              placeholder="远端路径 LumiLedger/backup.json"
              className="glass-input w-full rounded-xl px-3 py-2 text-xs"
            />

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={davBusy}
                onClick={handleTestWebDav}
                className="glass-card py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 spring-press"
              >
                <RefreshCw size={12} className={davBusy ? 'animate-spin' : ''} /> 测试
              </button>
              <button
                type="button"
                disabled={davBusy}
                onClick={handleUploadWebDav}
                className="accent-btn py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 spring-press"
              >
                <CloudUpload size={12} /> 上传备份
              </button>
              <button
                type="button"
                disabled={davBusy}
                onClick={handleDownloadWebDav}
                className="glass-card py-2 rounded-xl text-xs font-semibold text-emerald-500 flex items-center justify-center gap-1 spring-press"
              >
                <CloudDownload size={12} /> 下载恢复
              </button>
            </div>

            {state.webdav.lastSyncAt && (
              <div className="text-xs text-[var(--text-muted)]">
                上次同步日期：{toLocalDateKey(new Date(state.webdav.lastSyncAt))}
              </div>
            )}
            {davStatusMsg && (
              <div className="text-xs text-[var(--text-secondary)] bg-white/25 rounded-xl p-2">
                {davStatusMsg}
              </div>
            )}
          </div>
        </SmoothCollapse>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="glass-pill py-2.5 px-3 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 spring-press"
          >
            <Download size={14} /> 导出 JSON 备份
          </button>
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="glass-pill py-2.5 px-3 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 spring-press"
          >
            <Upload size={14} /> 恢复 JSON 备份
          </button>
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="glass-pill py-2.5 px-3 rounded-2xl text-xs font-semibold text-emerald-600 flex items-center justify-center gap-1.5 spring-press"
          >
            <FileSpreadsheet size={14} /> 导出日/周/月/季/年表格
          </button>
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="glass-pill py-2.5 px-3 rounded-2xl text-xs font-semibold text-[var(--accent-primary)] flex items-center justify-center gap-1.5 spring-press"
          >
            <Upload size={14} /> 微信/支付宝导入(.xlsx/.csv)
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowSummaryExportModal(true)}
          className="glass-pill w-full py-2.5 px-3 rounded-2xl text-xs font-semibold text-violet-600 flex items-center justify-center gap-1.5 spring-press"
        >
          <BarChart3 size={14} /> 导出统计汇总报告（图片 / PDF / 汇总表）
        </button>

        <input ref={jsonInputRef} type="file" accept=".json,application/json" className="hidden" onChange={handleJsonFile} />
        <input
          ref={csvInputRef}
          type="file"
          accept=".csv,.xlsx,.xls,text/csv,text/comma-separated-values,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          className="hidden"
          onChange={handleCsvFile}
        />

        <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-[var(--glass-border-subtle)] text-xs">
          <button
            type="button"
            onClick={loadDemoDataset}
            className="text-[var(--accent-primary)] font-semibold"
          >
            ✨ 重载演示数据
          </button>
          {canUndo && (
            <button
              type="button"
              onClick={() => undoLastAction()}
              className="glass-pill px-2.5 py-1 rounded-xl text-[var(--accent-primary)] font-semibold inline-flex items-center gap-1 spring-press"
            >
              <Undo2 size={12} /> 撤回：{lastUndoLabel || '上次删除'}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              requestConfirm({
                title: '确认清空全部账单数据？',
                message: '将清空当前所有账单、心愿单与周期规则并重置账户，建议先导出备份（清空后仍支持撤销）。',
                confirmLabel: '确认清空',
                tone: 'warning',
                onConfirm: () => resetAllData(),
              })
            }
            className="text-rose-500 font-semibold"
          >
            清空全部数据
          </button>
        </div>
      </div>

      {/* C++17 Native Core Engine Status Card */}
      <div className="glass-card rounded-3xl p-4 space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
            <Cpu size={15} className="text-emerald-500" />
            C++17 原生核心引擎
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
              engineInfo?.isNative
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'glass-pill text-[var(--text-secondary)]'
            }`}
          >
            {engineInfo?.isNative ? `JNI · ${engineInfo.abi}` : 'Web Preview Fallback'}
          </span>
        </div>
        <div className="text-xs text-[var(--text-secondary)]">
          {engineInfo?.engine || '正在检测原生引擎...'}
        </div>
        <button
          type="button"
          onClick={handleRunCppSelfTest}
          className="glass-pill w-full py-2 rounded-xl text-xs font-semibold text-[var(--accent-primary)] flex items-center justify-center gap-1.5 spring-press"
        >
          <Shield size={13} /> 运行 C++17 引擎自检
        </button>
        {selfTestResult && (
          <div className="text-xs text-[var(--text-secondary)] glass-pill rounded-xl p-2 break-all">
            {selfTestResult}
          </div>
        )}
      </div>

      {/* Category & Tag Manager Modal */}
      <ModalPortal open={showCatManager} onClose={() => setShowCatManager(false)} align="bottom">
        <div className="w-full max-w-md glass-sheet rounded-t-4xl p-4 max-h-[88vh] flex flex-col space-y-3 pb-safe">
          <div className="w-10 h-1 rounded-full bg-[var(--text-muted)]/30 mx-auto" />
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--text-primary)]">自定义分类与标签</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetDefaultCategories}
                className="glass-chip px-2.5 py-1 rounded-xl text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1 spring-press"
              >
                <RotateCcw size={11} /> 恢复默认
              </button>
              <button
                type="button"
                onClick={() => setShowCatManager(false)}
                className="glass-chip w-8 h-8 rounded-full flex items-center justify-center spring-press"
                aria-label="关闭"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Sliding Expense/Income Toggle */}
          <div className="glass-surface p-1 rounded-xl relative grid grid-cols-2 text-sm">
            <div
              className="absolute top-1 bottom-1 left-1 rounded-lg accent-btn transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1.12,0.36,1)]"
              style={{
                width: 'calc((100% - 8px) / 2)',
                transform: `translate3d(${catTab === 'expense' ? 0 : 100}%, 0, 0)`,
              }}
            />
            <button
              type="button"
              onClick={() => {
                setCatTab('expense');
                setEditingCat(null);
              }}
              className={`relative z-10 py-1.5 rounded-lg font-semibold transition-colors duration-300 ${
                catTab === 'expense' ? 'text-white' : 'text-[var(--text-secondary)]'
              }`}
            >
              支出分类
            </button>
            <button
              type="button"
              onClick={() => {
                setCatTab('income');
                setEditingCat(null);
              }}
              className={`relative z-10 py-1.5 rounded-lg font-semibold transition-colors duration-300 ${
                catTab === 'income' ? 'text-white' : 'text-[var(--text-secondary)]'
              }`}
            >
              收入分类
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3 pb-10">
            {/* Add / Edit category */}
            <div className="glass-surface rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                <span>{editingCat ? `正在编辑「${editingCat.name}」` : `新增${catTab === 'expense' ? '支出' : '收入'}分类`}</span>
                {editingCat && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCat(null);
                      setNewCatName('');
                    }}
                    className="text-[var(--accent-primary)]"
                  >
                    取消编辑
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="输入分类名称..."
                  className="glass-input flex-1 rounded-xl px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={handleSaveCategory}
                  className="accent-btn px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1 spring-press"
                >
                  {editingCat ? <Check size={14} /> : <Plus size={14} />}
                  {editingCat ? '保存' : '添加'}
                </button>
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                {ICON_CHOICES.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setNewCatIcon(ic)}
                    className={`p-1 rounded-xl shrink-0 ${newCatIcon === ic ? 'ring-2 ring-[var(--accent-primary)]' : ''}`}
                  >
                    <CategoryIcon icon={ic} gradient={COLOR_SWATCHES[newCatSwatchIdx].gradient} size="xs" />
                  </button>
                ))}
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar">
                {COLOR_SWATCHES.map((sw, idx) => (
                  <button
                    key={sw.color}
                    type="button"
                    onClick={() => setNewCatSwatchIdx(idx)}
                    className={`w-5 h-5 rounded-full shrink-0 ${newCatSwatchIdx === idx ? 'ring-2 ring-[var(--text-primary)] scale-110' : ''}`}
                    style={{ background: sw.gradient }}
                  />
                ))}
              </div>
            </div>

            {/* Existing Categories with drag-and-drop custom order */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1 text-xs text-[var(--text-muted)]">
                <span>点击分类可编辑</span>
                <span>按住右侧 ⋮⋮ 上下拖动排序</span>
              </div>
              <div ref={catDrag.listRef} className="space-y-1.5">
                {sortedManagedCats.map((c, idx) => (
                  <div
                    key={c.id}
                    data-drag-item="true"
                    style={catDrag.getItemStyle(idx)}
                    className="glass-surface rounded-2xl p-2 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(c);
                        setNewCatName(c.name);
                        setNewCatIcon(c.icon);
                        const swIdx = COLOR_SWATCHES.findIndex((sw) => sw.color === c.color);
                        if (swIdx !== -1) setNewCatSwatchIdx(swIdx);
                      }}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <CategoryIcon icon={c.icon} gradient={c.gradient} size="xs" />
                      <MarqueeText
                        text={c.name}
                        className="text-xs font-medium text-[var(--text-primary)] flex-1 min-w-0"
                      />
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirm({
                            title: '确认删除分类？',
                            message: `将移除分类「${c.name}」（关联的历史账单记录仍会保留）。`,
                            onConfirm: () => deleteCategory(c.id),
                          })
                        }
                        aria-label={`删除分类 ${c.name}`}
                        className="w-7 h-7 rounded-xl flex items-center justify-center text-rose-500 hover:bg-rose-500/10 spring-press"
                      >
                        <Trash2 size={14} />
                      </button>
                      {sortedManagedCats.length > 1 && (
                        <div
                          role="button"
                          tabIndex={0}
                          aria-label={`拖动分类 ${c.name}`}
                          {...catDrag.getHandleProps(idx)}
                          className="w-7 h-7 rounded-xl glass-chip flex items-center justify-center text-[var(--text-muted)] cursor-grab active:cursor-grabbing select-none"
                        >
                          <GripVertical size={14} />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Tags section */}
            <div className="glass-surface rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold flex items-center gap-1 text-[var(--text-primary)]">
                  <TagIcon size={14} /> 标签管理 ({state.tags.length})
                </div>
                <span className="text-xs text-[var(--text-muted)]">点击 × 删除标签</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="新标签名称"
                  className="glass-input flex-1 rounded-xl px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newTagName.trim()) return;
                    addTag(newTagName, COLOR_SWATCHES[state.tags.length % COLOR_SWATCHES.length].color);
                    setNewTagName('');
                  }}
                  className="accent-btn px-3 py-2 rounded-xl text-xs font-semibold spring-press"
                >
                  添加
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {state.tags.map((tg) => (
                  <span
                    key={tg.id}
                    className="pl-2.5 pr-1 py-1 rounded-full text-xs font-medium text-white inline-flex items-center gap-1 shadow-sm"
                    style={{ backgroundColor: tg.color }}
                  >
                    <span>#{tg.name}</span>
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
                      className="w-5 h-5 rounded-full bg-black/20 hover:bg-black/35 flex items-center justify-center spring-press"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>

      {/* Custom Achievement Create / Edit Modal via Portal */}
      <ModalPortal open={showAchModal} onClose={() => setShowAchModal(false)} align="bottom">
        <div className="w-full max-w-md glass-sheet rounded-t-4xl p-4 space-y-3 pb-safe max-h-[85vh] overflow-y-auto">
          <div className="w-10 h-1 rounded-full bg-[var(--text-muted)]/30 mx-auto" />
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              {editingAch ? '编辑成就徽章' : '创建自定义成就徽章'}
            </h3>
            <button type="button" onClick={() => setShowAchModal(false)}><X size={18} /></button>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={achIcon}
              onChange={(e) => setAchIcon(e.target.value)}
              className="glass-input w-12 text-center rounded-xl py-2 text-lg"
            />
            <input
              type="text"
              value={achTitle}
              onChange={(e) => setAchTitle(e.target.value)}
              placeholder="徽章名称（如：戒奶茶 7 天）"
              className="glass-input flex-1 rounded-xl px-3 py-2 text-sm"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {ACH_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setAchIcon(em)}
                className={`w-8 h-8 rounded-xl glass-chip text-base shrink-0 ${
                  achIcon === em ? 'ring-2 ring-[var(--accent-primary)]' : ''
                }`}
              >
                {em}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={achDesc}
            onChange={(e) => setAchDesc(e.target.value)}
            placeholder="达成条件描述（如：一周不点高糖奶茶省下买包钱）"
            className="glass-input w-full rounded-xl px-3 py-2 text-sm"
          />

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">解锁方式</div>
            <div className="grid grid-cols-2 gap-1.5">
              {ACH_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAchMode(m.id)}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all ${
                    achMode === m.id ? 'accent-btn' : 'glass-surface text-[var(--text-secondary)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {achMode !== 'manual' && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-secondary)]">目标数值：</span>
              <input
                type="number"
                value={achTarget}
                onChange={(e) => setAchTarget(e.target.value)}
                className="glass-input flex-1 rounded-xl px-3 py-1.5 text-sm tabular-nums"
              />
              <span className="text-xs text-[var(--text-muted)]">
                {ACH_MODES.find((m) => m.id === achMode)?.unit}
              </span>
            </div>
          )}

          <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
            {COLOR_SWATCHES.slice(0, 8).map((sw) => (
              <button
                key={sw.color}
                type="button"
                onClick={() => setAchColor(sw.color)}
                className={`w-6 h-6 rounded-full shrink-0 ${
                  achColor === sw.color ? 'ring-2 ring-[var(--text-primary)] scale-110' : ''
                }`}
                style={{ background: sw.gradient }}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={handleSaveAch}
            className="w-full accent-btn py-2.5 rounded-xl text-sm font-bold spring-press"
          >
            {editingAch ? '保存修改' : '添加到成就徽章墙'}
          </button>
        </div>
      </ModalPortal>

      {/* Multi-book & Template Modal via Portal */}
      <ModalPortal open={showBookModal} onClose={() => setShowBookModal(false)}>
        <div className="w-full max-w-sm glass-sheet rounded-3xl p-4 space-y-3 max-h-[82vh] overflow-y-auto overscroll-contain">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">多账本与快捷模板</h3>
            <button type="button" onClick={() => setShowBookModal(false)}><X size={18} /></button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newBookName}
              onChange={(e) => setNewBookName(e.target.value)}
              placeholder="新建账本（如：旅行账本 / 装修）"
              className="glass-input flex-1 rounded-xl px-3 py-1.5 text-sm"
            />
            <button
              type="button"
              onClick={() => {
                if (!newBookName.trim()) return;
                const created = addBook(newBookName);
                updateSettings({ activeBookId: created.id });
                setNewBookName('');
              }}
              className="accent-btn px-3 py-1.5 rounded-xl text-xs font-semibold spring-press"
            >
              创建
            </button>
          </div>
          <div className="space-y-1.5">
            {state.books.map((b) => (
              <div key={b.id} className="glass-surface rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => updateSettings({ activeBookId: b.id })}
                  className="font-semibold text-left flex-1 min-w-0"
                >
                  <MarqueeText
                    text={`${b.name}${state.settings.activeBookId === b.id ? '（当前）' : ''}`}
                  />
                </button>
                {state.books.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirm({
                        title: '确认删除账本？',
                        message: `将删除账本「${b.name}」及其名下所有账单记录！`,
                        onConfirm: () => deleteBook(b.id),
                      })
                    }
                    className="text-rose-500 p-1 shrink-0"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="text-xs font-bold pt-2 border-t border-[var(--glass-border-subtle)]">
            快捷闪记模板 ({state.templates.length})
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="text"
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="名称(如晚饭)"
              className="glass-input rounded-xl px-2 py-1.5 text-xs"
            />
            <input
              type="number"
              value={tplAmt}
              onChange={(e) => setTplAmt(e.target.value)}
              placeholder="金额"
              className="glass-input rounded-xl px-2 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                const amt = parseFloat(tplAmt);
                if (!tplName.trim() || !Number.isFinite(amt) || amt <= 0) {
                  showToast('请输入模板名称和大于0的金额', 'warning');
                  return;
                }
                addTemplate({
                  name: tplName.trim(),
                  type: 'expense',
                  amount: amt,
                  categoryId: tplCatId,
                  accountId: state.accounts[0]?.id || 'acc-wechat',
                  tagIds: [],
                  note: tplName.trim(),
                });
                setTplName('');
                setTplAmt('');
              }}
              className="accent-btn rounded-xl text-xs font-semibold spring-press"
            >
              + 模板
            </button>
          </div>
          <select
            value={tplCatId}
            onChange={(e) => setTplCatId(e.target.value)}
            className="glass-input w-full rounded-xl px-2.5 py-1.5 text-xs"
          >
            {state.categories
              .filter((c) => c.type === 'expense')
              .map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
          </select>
          <div className="space-y-1.5">
            {state.templates.map((tpl) => (
              <div key={tpl.id} className="glass-surface rounded-xl px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
                <MarqueeText
                  text={`${tpl.name} · ${state.settings.currency}${tpl.amount}`}
                  className="flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() =>
                    requestConfirm({
                      title: '确认删除快捷模板？',
                      message: `将删除快捷闪记模板「${tpl.name}」。`,
                      onConfirm: () => deleteTemplate(tpl.id),
                    })
                  }
                  className="text-rose-500 p-1 shrink-0"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </ModalPortal>

      {/* PIN Setup Modal via Portal */}
      <ModalPortal open={showPinModal} onClose={() => setShowPinModal(false)}>
        <div className="w-full max-w-xs glass-sheet rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">设置 4 位应用密码</h3>
            <button type="button" onClick={() => setShowPinModal(false)}><X size={18} /></button>
          </div>
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pinDraft}
            onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="输入 4 位数字"
            className="glass-input w-full rounded-xl px-3 py-2 text-center text-lg tracking-widest font-bold"
          />
          <button
            type="button"
            onClick={() => {
              if (pinDraft.length !== 4) {
                showToast('请输入 4 位数字密码', 'warning');
                return;
              }
              updateSettings({ pinEnabled: true, pinCode: pinDraft });
              setShowPinModal(false);
              showToast('安全密码锁已开启 🔒', 'success');
            }}
            className="w-full accent-btn py-2.5 rounded-xl text-sm font-bold spring-press"
          >
            确认开启
          </button>
        </div>
      </ModalPortal>

      {/* Smart CSV Import Preview Modal via Portal */}
      <ModalPortal open={Boolean(csvPreview)} onClose={() => setCsvPreview(null)}>
        {csvPreview && (
          <div className="w-full max-w-md glass-sheet rounded-3xl p-4 space-y-3 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                智能识别为 {csvPreview.source === 'wechat' ? '微信支付账单' : csvPreview.source === 'alipay' ? '支付宝账单' : '流光标准 CSV'}
              </h3>
              <button type="button" onClick={() => setCsvPreview(null)}><X size={18} /></button>
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              共解析出 <b>{csvPreview.transactions.length}</b> 笔有效收支记录（跳过 {csvPreview.skipped} 行），已自动匹配分类。
            </div>
            <div className="overflow-y-auto overscroll-contain space-y-1.5 flex-1">
              {csvPreview.transactions.slice(0, 20).map((t) => (
                <div key={t.id} className="glass-surface rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <MarqueeText text={t.note} className="font-medium flex-1 min-w-0" />
                    <span className="text-[11px] text-[var(--text-muted)] shrink-0">{t.date.slice(0, 10)}</span>
                  </div>
                  <span className={`font-bold tabular-nums shrink-0 ${t.type === 'income' ? 'text-emerald-500' : 'text-[var(--text-primary)]'}`}>
                    {t.type === 'income' ? '+' : '-'}{state.settings.currency}{t.amount}
                  </span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                importTransactions(csvPreview.transactions);
                setCsvPreview(null);
              }}
              className="w-full accent-btn py-2.5 rounded-xl text-sm font-bold spring-press"
            >
              确认全部导入 ({csvPreview.transactions.length} 笔)
            </button>
          </div>
        )}
      </ModalPortal>

      {/* Period Spreadsheet Export Modal (.xlsx / .csv) */}
      <ExportBillModal
        open={showExportModal}
        onClose={() => setShowExportModal(false)}
      />

      {/* Analytics Summary-Only Export Modal (.png / .pdf / .xlsx) */}
      <ExportAnalyticsModal
        open={showSummaryExportModal}
        onClose={() => setShowSummaryExportModal(false)}
      />
    </div>
  );
};
