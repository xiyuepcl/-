import { isNum } from './scoring';

/** 统计摘要：有效点不足 2 个时标准差为 null（界面显示 --，绝不出现 NaN） */
export function summarize(values) {
  const v = (values || []).filter(isNum);
  const n = v.length;
  if (!n) return { count: 0, max: null, min: null, avg: null, std: null };
  const max = Math.max(...v);
  const min = Math.min(...v);
  const avg = v.reduce((a, b) => a + b, 0) / n;
  const std = n < 2 ? null : Math.sqrt(v.reduce((a, b) => a + (b - avg) ** 2, 0) / n);
  return { count: n, max, min, avg, std };
}
