import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Download, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Segmented } from '../../components/ui/Segmented';
import { SwitchRow } from '../../components/ui/Switch';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { useUiStore } from '../../store/uiStore';
import { pushOverlayCloser } from '../../lib/backStack';
import { CHART_COLOR_PRESETS, getContrastText, normalizeHex } from '../../theme/palette';

const LINE_COLOR_ITEMS = [
  { key: 'radarCompare', label: '雷达对比虚线' },
  { key: 'primary', label: '图表主线' },
  { key: 'trendSecondary', label: '趋势双线副线' },
  { key: 'targetLine', label: '目标分参考线' },
  { key: 'avgLine', label: '历史平均线' },
  { key: 'bestLine', label: '历史最高/最佳线' },
];

const PANEL_TABS = [
  { value: 'switches', label: '显示开关' },
  { value: 'colors', label: '线条配色' },
];

function LineColorEditor({ label, current, isCustom, onChange, onReset }) {
  const [hexInput, setHexInput] = useState(current);

  useEffect(() => {
    setHexInput(current);
  }, [current]);

  const commitHex = () => {
    const norm = normalizeHex(hexInput);
    if (norm) {
      setHexInput(norm);
      onChange(norm);
    } else {
      setHexInput(current);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2 px-0.5 py-1">
        {CHART_COLOR_PRESETS.map((hex) => {
          const active = current.toUpperCase() === hex.toUpperCase();
          return (
            <button
              key={hex}
              type="button"
              title={hex}
              aria-label={`${label}设为 ${hex}`}
              aria-pressed={active}
              onClick={() => onChange(hex)}
              className={`flex h-5 w-5 items-center justify-center rounded-full border border-line/50 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                active ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface' : ''
              }`}
              style={{ backgroundColor: hex }}
            >
              {active && (
                <Check
                  size={11}
                  strokeWidth={3}
                  style={{ color: getContrastText(hex) }}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <label
          className="relative h-7 w-9 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-line shadow-xs"
          title={`自定义${label}颜色`}
          style={{ backgroundColor: current }}
        >
          <input
            type="color"
            aria-label={`选择${label}颜色`}
            value={current}
            onChange={(e) => {
              const norm = normalizeHex(e.target.value);
              if (norm) {
                setHexInput(norm);
                onChange(norm);
              }
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <input
          type="text"
          aria-label={`${label} Hex 色值`}
          value={hexInput}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => {
            const v = e.target.value;
            setHexInput(v);
            const norm = normalizeHex(v);
            if (norm) onChange(norm);
          }}
          onBlur={commitHex}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="field h-7 min-w-0 flex-1 px-2 font-mono text-xs uppercase"
        />
        {isCustom && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onReset}
            className="h-7 shrink-0 px-2 text-[11px]"
          >
            还原
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * 图表工具栏右侧「导出高清 PNG + 图表设置」：
 * - 桌面端：右上角紧凑气泡浮窗（防视口溢出，支持外部点击 / Esc / 切换 Tab 关闭）
 * - 移动端：挂载至 document.body 的底部半屏抽屉（脱离过渡舞台裁切，稳盖悬浮 Dock，保留主题变量）
 */
export function ChartTools({
  chartType,
  prefs,
  setPref,
  chartColors,
  resolvedColors,
  setChartColor,
  resetChartColors,
  isRank,
  isTrend,
  canExport,
  onExport,
}) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('switches');
  const [expandedColorKey, setExpandedColorKey] = useState(null);
  const isDesktop = useIsDesktop();
  const page = useUiStore((s) => s.page);
  const toast = useUiStore((s) => s.toast);
  const containerRef = useRef(null);

  // 跨页防残影：切换离开「成绩分析」Tab 时自动关闭浮窗或底部抽屉
  useEffect(() => {
    if (page !== 'dashboard') setOpen(false);
  }, [page]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    const unregisterBack = pushOverlayCloser(() => setOpen(false));
    window.addEventListener('keydown', onKey);

    let onDown = null;
    if (isDesktop) {
      onDown = (e) => containerRef.current && !containerRef.current.contains(e.target) && setOpen(false);
      document.addEventListener('pointerdown', onDown);
    }

    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKey);
      if (onDown) document.removeEventListener('pointerdown', onDown);
    };
  }, [open, isDesktop]);

  const orderedItems = useMemo(() => {
    if (chartType === 'radar') return LINE_COLOR_ITEMS;
    // 趋势图下将主线 / 副线 / 目标线排在最前
    const order = ['primary', 'trendSecondary', 'targetLine', 'avgLine', 'bestLine', 'radarCompare'];
    return order.map((k) => LINE_COLOR_ITEMS.find((i) => i.key === k)).filter(Boolean);
  }, [chartType]);

  const hasCustomColor = useMemo(
    () => Object.values(chartColors ?? {}).some((v) => !!v),
    [chartColors],
  );

  const exportDisabledReason =
    chartType === 'ring' ? '环形得分率视图暂不支持导出 PNG' : '暂无可导出的图表数据';
  const exportLabel = canExport ? '导出当前图表为高清 PNG' : exportDisabledReason;

  const reducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const segmentedTabs = (
    <Segmented
      value={activeTab}
      onChange={setActiveTab}
      options={PANEL_TABS}
      size="sm"
      className="w-full [&>button]:flex-1"
    />
  );

  const panelBody =
    activeTab === 'switches' ? (
      <div className="divide-y divide-line">
        <SwitchRow
          label="排名纵轴倒序"
          desc="第 1 名显示在最上方"
          checked={prefs.rankReverse}
          onChange={(v) => setPref('rankReverse', v)}
        />
        <SwitchRow
          label="显示数值标签"
          checked={prefs.showLabels}
          onChange={(v) => setPref('showLabels', v)}
          disabled={!isTrend}
        />
        <SwitchRow
          label="目标分参考线"
          desc={isRank ? '排名指标下自动隐藏' : '虚线高亮目标分'}
          checked={prefs.showTarget && !isRank}
          onChange={(v) => setPref('showTarget', v)}
          disabled={isRank || !isTrend}
        />
        <SwitchRow
          label="历史平均线 / 最高线"
          checked={prefs.showAvgMax}
          onChange={(v) => setPref('showAvgMax', v)}
          disabled={!isTrend}
        />
      </div>
    ) : (
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-fg-2">线条配色</span>
          <button
            type="button"
            disabled={!hasCustomColor}
            onClick={resetChartColors}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-accent transition hover:bg-accent-soft disabled:opacity-35"
          >
            <RotateCcw size={11} />
            恢复默认
          </button>
        </div>

        <div className="space-y-1.5">
          {orderedItems.map((item) => {
            const current = (resolvedColors?.[item.key] || '#3B82F6').toUpperCase();
            const isCustom = !!chartColors?.[item.key];
            const expanded = expandedColorKey === item.key;

            return (
              <div
                key={item.key}
                className="overflow-hidden rounded-xl border border-line bg-bg/45"
              >
                {/* 收起行仅做纯展示与展开/收起，严禁放入 <input type="color"> */}
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedColorKey((k) => (k === item.key ? null : item.key))}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-muted/60"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-xs font-medium text-fg">{item.label}</span>
                    {isCustom && (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                        title="已自定义"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-line"
                      style={{ backgroundColor: current }}
                    />
                    <span className="num font-mono text-[11px] uppercase text-fg-3">
                      {current}
                    </span>
                    <ChevronDown
                      size={14}
                      className={`shrink-0 text-fg-3 transition-transform duration-200 ${
                        expanded ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                <div
                  className="ui-collapse"
                  data-open={expanded ? 'true' : 'false'}
                  aria-hidden={!expanded}
                >
                  <div className="ui-collapse-inner">
                    <div className="border-t border-line bg-surface px-3 py-2.5">
                      <LineColorEditor
                        label={item.label}
                        current={current}
                        isCustom={isCustom}
                        onChange={(hex) => setChartColor(item.key, hex)}
                        onReset={() => setChartColor(item.key, '')}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );

  return (
    <div className="relative flex shrink-0 items-center gap-1" ref={containerRef}>
      {/* 外移的导出高清 PNG 按钮 */}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={exportLabel}
        aria-disabled={!canExport}
        data-disabled={!canExport ? 'true' : undefined}
        title={exportLabel}
        onClick={() => {
          if (!canExport) {
            toast(exportDisabledReason, 'info');
            return;
          }
          onExport?.();
        }}
        className={
          !canExport
            ? 'cursor-not-allowed opacity-40 hover:bg-transparent hover:text-fg-2 active:scale-100'
            : ''
        }
      >
        <Download size={16} />
      </Button>

      {/* 图表设置按钮 */}
      <Button
        variant={open ? 'secondary' : 'ghost'}
        size="icon-sm"
        onClick={() => setOpen((v) => !v)}
        aria-label="图表设置"
        aria-expanded={open}
        title="图表设置与线条配色"
      >
        <SlidersHorizontal size={16} />
      </Button>

      {/* 桌面端：紧凑气泡浮窗 */}
      {isDesktop && (
        <AnimatePresence>
          {open && (
            <motion.div
              role="dialog"
              aria-label="图表设置"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: reducedMotion ? 0.08 : 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="absolute right-0 top-10 z-30 flex max-h-[min(70dvh,460px)] w-[312px] max-w-[calc(100vw-2rem)] origin-top-right flex-col overflow-hidden rounded-2xl border border-line bg-surface/95 text-fg shadow-xl backdrop-blur-md"
            >
              <div className="shrink-0 border-b border-line p-3 pb-2.5">{segmentedTabs}</div>
              <div className="thin-scrollbar flex-1 overflow-y-auto px-3 py-2.5">{panelBody}</div>
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* 移动端：挂载至 document.body 的底部半屏抽屉（主题变量定义在 :root / html） */}
      {!isDesktop &&
        typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div className="fixed inset-0 z-50 flex items-end justify-center">
                <motion.div
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{ backgroundColor: 'rgba(0, 0, 0, 0.22)' }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reducedMotion ? 0.08 : 0.2 }}
                  onClick={() => setOpen(false)}
                />
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-label="图表设置"
                  initial={reducedMotion ? { opacity: 0 } : { y: '100%' }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { y: '100%' }}
                  transition={{ duration: reducedMotion ? 0.08 : 0.24, ease: [0.22, 1, 0.36, 1] }}
                  className="relative flex max-h-[52dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-line bg-surface text-fg shadow-2xl"
                >
                  <div className="shrink-0 border-b border-line px-4 pb-2.5 pt-2">
                    <div
                      aria-hidden="true"
                      className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-fg-3/30"
                    />
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">{segmentedTabs}</div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setOpen(false)}
                        aria-label="关闭图表设置"
                      >
                        <X size={16} />
                      </Button>
                    </div>
                  </div>
                  <div
                    className="thin-scrollbar flex-1 overflow-y-auto overscroll-contain px-4 pt-2.5"
                    style={{ paddingBottom: 'calc(0.875rem + env(safe-area-inset-bottom, 0px))' }}
                  >
                    {panelBody}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
