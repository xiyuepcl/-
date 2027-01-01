import { ArrowDown, ArrowUp } from 'lucide-react';
import { fmtNum } from '../../lib/format';
import { isNum } from '../../lib/scoring';

const TONES = {
  accent: 'bg-accent-soft text-accent',
  neutral: 'bg-muted text-fg-2',
  warning: 'bg-warning/12 text-warning',
  success: 'bg-success/12 text-success',
  danger: 'bg-danger/12 text-danger',
};

export function Badge({ tone = 'neutral', className = '', children }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-none ${TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

const TYPE_TONE = { major: 'accent', weekly: 'neutral', quiz: 'neutral' };
const TYPE_TEXT = { major: '大考', weekly: '周测', quiz: '小测' };
export function TypeBadge({ type }) {
  return <Badge tone={TYPE_TONE[type] ?? 'neutral'}>{TYPE_TEXT[type] ?? type}</Badge>;
}

/**
 * 涨跌徽章。good = delta 为正时是否代表进步（分数 true；排名已在外部换算为“进步名次”）。
 */
export function DeltaBadge({ delta, unit = '', className = '' }) {
  if (!isNum(delta)) return null;
  if (delta === 0) return <Badge className={className}>持平</Badge>;
  const up = delta > 0;
  return (
    <Badge tone={up ? 'success' : 'danger'} className={`num ${className}`}>
      {up ? '+' : '−'}
      {fmtNum(Math.abs(delta))}
      {unit}
      {up ? <ArrowUp size={11} strokeWidth={2.5} /> : <ArrowDown size={11} strokeWidth={2.5} />}
    </Badge>
  );
}
