import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, SlidersHorizontal } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { SwitchRow } from '../../components/ui/Switch';
import { pushOverlayCloser } from '../../lib/backStack';

/** 右上角折叠的图表工具与设置面板 */
export function ChartTools({ prefs, setPref, isRank, isTrend, canExport, onExport }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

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

  return (
    <div className="relative" ref={ref}>
      <Button
        variant={open ? 'secondary' : 'ghost'}
        size="icon"
        onClick={() => setOpen((v) => !v)}
        aria-label="图表工具"
        title="图表工具与设置"
      >
        <SlidersHorizontal size={17} />
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="absolute right-0 top-11 z-30 w-[min(18rem,calc(100vw-2.5rem))] origin-top-right rounded-2xl border border-line bg-surface/95 p-3 shadow-xl backdrop-blur-md"
          >
            <Button variant="primary" size="sm" className="w-full" disabled={!canExport} onClick={onExport}>
              <Download size={14} />
              导出当前图表为高清 PNG
            </Button>
            {!canExport && <p className="mt-1.5 text-center text-[11px] text-fg-3">环形卡片视图不支持导出</p>}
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
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
