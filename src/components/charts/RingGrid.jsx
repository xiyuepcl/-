import { motion } from 'framer-motion';
import { fmtNum, fmtPct } from '../../lib/format';
import { isNum } from '../../lib/scoring';
import { useMotionScale, useTheme } from '../../theme/ThemeProvider';
import { scaledSec, tweenTransition } from '../../theme/motion';

function Ring({ rate, color, size = 60, stroke = 6, motionScale = 1 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = isNum(rate) ? Math.min(1, Math.max(0, rate)) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - p) }}
          transition={tweenTransition(motionScale, 0.7, [0.22, 1, 0.36, 1])}
        />
      </svg>
      <span className="num absolute inset-0 flex items-center justify-center text-[13px] font-semibold">
        {fmtPct(rate, 0)}
      </span>
    </div>
  );
}

/** 环形得分率：轻量纯 SVG 响应式卡片网格（手机 2 列 / 电脑 3 列，无长按弹窗） */
export function RingGrid({ items }) {
  const motionScale = useMotionScale();
  const theme = useTheme();
  const ringColor = theme.chartColors?.primary || 'var(--accent-primary)';
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3">
      {items.map((it, i) => (
        <motion.div
          key={it.subject.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: scaledSec(0.2, motionScale), delay: scaledSec(i * 0.03, motionScale) }}
          className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-2.5 md:gap-3 md:p-4"
        >
          <Ring rate={it.rate} color={ringColor} motionScale={motionScale} />
          <div className="min-w-0">
            <div className="flex items-center gap-1 truncate text-sm font-medium">
              {it.subject.name}
              {it.fallback && (
                <span className="rounded bg-warning/12 px-1 text-[10px] leading-4 text-warning">
                  {it.fallback === 'raw' ? '原始' : '赋分'}
                </span>
              )}
            </div>
            <div className="num mt-1 text-[13px] text-fg-2">
              <span className="font-semibold text-fg">{fmtNum(it.value)}</span>
              <span className="text-fg-3"> / {fmtNum(it.full)}</span>
            </div>
            <div className="num mt-0.5 text-[11px] text-fg-3">得分率 {fmtPct(it.rate)}</div>
          </div>
        </motion.div>
      ))}
    </div>
  );
}
