import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { SwitchRow } from '../../components/ui/Switch';
import { pushOverlayCloser } from '../../lib/backStack';
import { CHART_COLOR_PRESETS } from '../../theme/palette';
import { useMotionScale } from '../../theme/ThemeProvider';
import { tweenTransition } from '../../theme/motion';

const LINE_COLOR_ITEMS = [
  { key: 'radarCompare', label: '雷达对比虚线' },
  { key: 'primary', label: '图表主线' },
  { key: 'trendSecondary', label: '趋势双线副线' },
  { key: 'targetLine', label: '目标分参考线' },
  { key: 'avgLine', label: '历史平均线' },
  { key: 'bestLine', label: '历史最高/最佳线' },
];

/** 右上角折叠的图表工具、导出与线条配色面板 */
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
  const ref = useRef(null);
  const motionScale = useMotionScale();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    const unregisterBack = pushOverlayCloser(() => setOpen(false));
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      unregisterBack();
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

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

  return (
    <div className="relative shrink-0" ref={ref}>
      <Button
        variant={open ? 'secondary' : 'ghost'}
        size="icon-sm"
        onClick={() => setOpen((v) => !v)}
        aria-label="图表工具"
        title="图表工具与线条配色"
      >
        <SlidersHorizontal size={16} />
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={tweenTransition(motionScale, 0.18)}
            className="thin-scrollbar absolute right-0 top-10 z-30 max-h-[72dvh] w-[min(19.5rem,calc(100vw-2rem))] origin-top-right overflow-y-auto rounded-2xl border border-line bg-surface/95 p-3 shadow-xl backdrop-blur-md"
          >
            <Button variant="primary" size="sm" className="w-full" disabled={!canExport} onClick={onExport}>
              <Download size={14} />
              导出当前图表为高清 PNG
            </Button>
            {!canExport && <p className="mt-1.5 text-center text-[11px] text-fg-3">环形卡片视图或无数据时不支持导出</p>}

            <div className="mt-2 divide-y divide-line">
              <SwitchRow
                label="排名纵轴倒序"
                desc="第 1 名显示在最上方"
                checked={prefs.rankReverse}
                onChange={(v) => setPref('rankReverse', v)}
              />
              <SwitchRow label="显示数值标签" checked={prefs.showLabels} onChange={(v) => setPref('showLabels', v)} disabled={!isTrend} />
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

            {/* 图表线条配色 */}
            <div className="mt-3 border-t border-line pt-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-fg">图表线条配色</span>
                <button
                  type="button"
                  disabled={!hasCustomColor}
                  onClick={resetChartColors}
                  className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] text-accent transition hover:bg-accent-soft disabled:opacity-35"
                >
                  <RotateCcw size={11} />
                  恢复默认
                </button>
              </div>
              <div className="space-y-2.5">
                {orderedItems.map((item) => {
                  const current = resolvedColors?.[item.key] || '#3B82F6';
                  const isCustom = !!chartColors?.[item.key];
                  return (
                    <div key={item.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-fg-2">
                          {item.label}
                          {isCustom && <span className="ml-1 text-[10px] text-accent">已自定义</span>}
                        </span>
                        <label
                          className="relative flex h-5 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-line shadow-xs"
                          title={`自定义${item.label}颜色`}
                          style={{ backgroundColor: current }}
                        >
                          <input
                            type="color"
                            aria-label={`选择${item.label}颜色`}
                            value={current}
                            onChange={(e) => setChartColor(item.key, e.target.value)}
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                          />
                        </label>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {CHART_COLOR_PRESETS.slice(0, 6).map((hex) => {
                          const active = current.toUpperCase() === hex.toUpperCase();
                          return (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`${item.label}设为 ${hex}`}
                              aria-pressed={active}
                              onClick={() => setChartColor(item.key, hex)}
                              className={`h-4 w-4 rounded-full transition ${
                                active ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface' : 'hover:scale-110'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          );
                        })}
                        <span className="num ml-auto text-[10px] text-fg-3">{current}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
