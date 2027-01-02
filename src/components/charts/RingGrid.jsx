import { useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { fmtNum, fmtPct } from '../../lib/format';
import { useMotionScale, useTheme } from '../../theme/ThemeProvider';
import { scaledSec } from '../../theme/motion';
import { buildRingOption } from '../../features/dashboard/chartOptions';
import EChart from './EChart';

function RingCard({ item, index, motionScale, theme }) {
  const cardRef = useRef(null);
  const option = useMemo(() => buildRingOption({ item, theme }), [item, theme]);

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: scaledSec(0.2, motionScale), delay: scaledSec(index * 0.03, motionScale) }}
      className="flex select-none items-center gap-2.5 rounded-2xl border border-line bg-surface p-2.5 md:gap-3 md:p-4"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', touchAction: 'pan-y' }}
    >
      <div className="relative h-[60px] w-[60px] shrink-0">
        <EChart
          option={option}
          gestureTargetRef={cardRef}
          singleMetricFallback
          className="h-[60px] w-[60px]"
        />
        <span className="num pointer-events-none absolute inset-0 flex items-center justify-center text-[13px] font-semibold">
          {fmtPct(item.rate, 0)}
        </span>
      </div>
      <div className="pointer-events-none min-w-0">
        <div className="flex items-center gap-1 truncate text-sm font-medium">
          {item.subject.name}
          {item.fallback && (
            <span className="rounded bg-warning/12 px-1 text-[10px] leading-4 text-warning">
              {item.fallback === 'raw' ? '原始' : '赋分'}
            </span>
          )}
        </div>
        <div className="num mt-1 text-[13px] text-fg-2">
          <span className="font-semibold text-fg">{fmtNum(item.value)}</span>
          <span className="text-fg-3"> / {fmtNum(item.full)}</span>
        </div>
        <div className="num mt-0.5 text-[11px] text-fg-3">得分率 {fmtPct(item.rate)}</div>
      </div>
    </motion.div>
  );
}

/** 环形得分率：响应式 ECharts 环图卡片网格（手机 2 列 / 电脑 3 列），各卡片长按查数完全隔离 */
export function RingGrid({ items }) {
  const motionScale = useMotionScale();
  const theme = useTheme();
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3">
      {items.map((it, i) => (
        <RingCard
          key={it.subject.id}
          item={it}
          index={i}
          motionScale={motionScale}
          theme={theme}
        />
      ))}
    </div>
  );
}
