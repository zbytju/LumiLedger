import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react';
import type { PeriodType } from '../types';
import {
  formatPeriodLabel,
  getCalendarDaysGrid,
  isSamePeriodAsToday,
  shiftPeriodAnchor,
  toLocalDateKey,
} from '../utils/date';
import { triggerHaptic } from '../utils/nativeFile';
import { useSwipeSwitch } from '../utils/useSwipeSwitch';
import { ModalPortal } from './ModalPortal';

export const PERIODS: Array<{ id: PeriodType; label: string }> = [
  { id: 'day', label: '日' },
  { id: 'week', label: '周' },
  { id: 'month', label: '月' },
  { id: 'quarter', label: '季' },
  { id: 'year', label: '年' },
];

interface PeriodBarProps {
  period: PeriodType;
  anchor: Date;
  onPeriodChange: (p: PeriodType) => void;
  onAnchorChange: (d: Date) => void;
}

export const PeriodBar: React.FC<PeriodBarProps> = ({
  period,
  anchor,
  onPeriodChange,
  onAnchorChange,
}) => {
  const isToday = isSamePeriodAsToday(period, anchor);
  const activeIdx = Math.max(0, PERIODS.findIndex((p) => p.id === period));
  const pillRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => ({
    year: anchor.getFullYear(),
    month: anchor.getMonth(),
  }));

  useEffect(() => {
    if (pickerOpen) {
      setViewMonth({ year: anchor.getFullYear(), month: anchor.getMonth() });
    }
  }, [pickerOpen, anchor]);

  const selectPeriod = (nextPeriod: PeriodType) => {
    if (nextPeriod === period) return;
    triggerHaptic('light');
    onPeriodChange(nextPeriod);
  };

  const stepPeriod = (delta: -1 | 1) => {
    const nextIdx = activeIdx + delta;
    if (nextIdx >= 0 && nextIdx < PERIODS.length) {
      selectPeriod(PERIODS[nextIdx].id);
    }
  };

  const { dragPreviewPx, handlers } = useSwipeSwitch({
    onPrev: () => stepPeriod(-1),
    onNext: () => stepPeriod(1),
  });

  const pickByClientX = (clientX: number) => {
    const el = pillRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rel = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    const idx = Math.min(PERIODS.length - 1, Math.max(0, Math.floor((rel / rect.width) * PERIODS.length)));
    selectPeriod(PERIODS[idx].id);
  };

  const todayKey = toLocalDateKey(new Date());
  const selectedKey = toLocalDateKey(anchor);
  const pickerCells = useMemo(
    () => getCalendarDaysGrid(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month]
  );

  const pickDateKey = (dk: string) => {
    const [y, m, d] = dk.split('-').map(Number);
    if (!y || !m || !d) return;
    triggerHaptic('light');
    onAnchorChange(new Date(y, m - 1, d));
    setPickerOpen(false);
  };

  const shiftPickerMonth = (delta: number) => {
    const next = new Date(viewMonth.year, viewMonth.month + delta, 1);
    setViewMonth({ year: next.getFullYear(), month: next.getMonth() });
  };

  return (
    <div
      className="space-y-2.5"
      data-no-tab-swipe="true"
    >
      {/* 5-granularity scrubbable & clickable sliding pill selector */}
      <div
        ref={pillRef}
        onTouchStart={(e) => {
          e.stopPropagation();
          scrubbingRef.current = true;
        }}
        onTouchMove={(e) => {
          e.stopPropagation();
          if (scrubbingRef.current && e.touches[0]) {
            pickByClientX(e.touches[0].clientX);
          }
        }}
        onTouchEnd={(e) => {
          e.stopPropagation();
          scrubbingRef.current = false;
        }}
        onWheel={handlers.onWheel}
        className="glass-card p-1 rounded-2xl relative grid grid-cols-5 touch-pan-y select-none"
      >
        <div
          className="absolute top-1 bottom-1 left-1 rounded-xl accent-btn shadow-md transition-transform duration-[440ms] ease-[cubic-bezier(0.22,1.12,0.36,1)]"
          style={{
            width: 'calc((100% - 8px) / 5)',
            transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
          }}
        />
        {PERIODS.map((p) => {
          const active = period === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPeriod(p.id)}
              className={`relative z-10 py-1.5 rounded-xl text-sm font-semibold transition-colors duration-300 ${
                active
                  ? 'text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Period navigation (clickable center date opens Date Picker; swipe switches 日/周/月/季/年) */}
      <div
        {...handlers}
        className="flex items-center justify-between px-1 touch-pan-y transition-transform duration-200 ease-out"
        style={
          dragPreviewPx !== 0
            ? { transform: `translate3d(${dragPreviewPx}px, 0, 0)` }
            : undefined
        }
      >
        <button
          type="button"
          onClick={() => onAnchorChange(shiftPeriodAnchor(period, anchor, -1))}
          className="glass-pill w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] spring-press"
          aria-label="上一周期"
        >
          <ChevronLeft size={18} />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="glass-pill px-3 py-1 rounded-full flex items-center gap-1.5 text-base font-bold tracking-tight text-[var(--text-primary)] spring-press"
            aria-label="选择日期"
          >
            <CalendarDays size={15} className="text-[var(--accent-primary)] shrink-0" />
            <span>{formatPeriodLabel(period, anchor)}</span>
          </button>
          {!isToday && (
            <button
              type="button"
              onClick={() => onAnchorChange(new Date())}
              className="glass-pill px-2.5 py-0.5 rounded-full text-xs font-medium text-[var(--accent-primary)] flex items-center gap-1 spring-press"
            >
              <RotateCcw size={11} />
              回到本期
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onAnchorChange(shiftPeriodAnchor(period, anchor, 1))}
          className="glass-pill w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] spring-press"
          aria-label="下一周期"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Interactive Date Picker Modal */}
      <ModalPortal open={pickerOpen} onClose={() => setPickerOpen(false)}>
        <div className="w-full max-w-sm glass-sheet rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--text-primary)]">选择日期</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => pickDateKey(todayKey)}
                className="glass-chip px-2.5 py-1 rounded-xl text-xs font-semibold text-[var(--accent-primary)] spring-press"
              >
                今天
              </button>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="glass-chip w-7 h-7 rounded-full flex items-center justify-center spring-press"
                aria-label="关闭"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Direct YYYY-MM-DD jump */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-secondary)] shrink-0">快速定位</span>
            <input
              type="date"
              value={selectedKey}
              onChange={(e) => {
                if (e.target.value) pickDateKey(e.target.value);
              }}
              className="glass-input flex-1 rounded-xl px-3 py-1.5 text-sm font-medium"
            />
          </div>

          {/* Month Header */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => shiftPickerMonth(-1)}
              className="glass-chip w-8 h-8 rounded-full flex items-center justify-center spring-press"
              aria-label="上个月"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-sm font-bold text-[var(--text-primary)]">
              {viewMonth.year}年{viewMonth.month + 1}月
            </span>
            <button
              type="button"
              onClick={() => shiftPickerMonth(1)}
              className="glass-chip w-8 h-8 rounded-full flex items-center justify-center spring-press"
              aria-label="下个月"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* Weekday labels */}
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-[var(--text-muted)]">
            {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1">
            {pickerCells.map((cell) => {
              const isSelected = cell.dateKey === selectedKey;
              const isCellToday = cell.dateKey === todayKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => pickDateKey(cell.dateKey)}
                  className={`h-9 rounded-xl text-xs font-semibold flex flex-col items-center justify-center spring-press ${
                    !cell.inMonth ? 'opacity-30' : ''
                  } ${
                    isSelected
                      ? 'accent-btn shadow-sm'
                      : isCellToday
                        ? 'glass-surface ring-1 ring-[var(--accent-primary)] text-[var(--accent-primary)]'
                        : 'hover:bg-white/25 text-[var(--text-primary)]'
                  }`}
                >
                  <span>{cell.day}</span>
                </button>
              );
            })}
          </div>
        </div>
      </ModalPortal>
    </div>
  );
};
