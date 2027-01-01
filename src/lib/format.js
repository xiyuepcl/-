import { getEntry, isNum } from './scoring';

export function fmtNum(v, digits = 2) {
  if (!isNum(v)) return '—';
  const p = 10 ** digits;
  return String(Math.round(v * p) / p);
}

export function fmtPct(r, digits = 1) {
  return isNum(r) ? `${(r * 100).toFixed(digits)}%` : '--';
}

export function fmtSigned(d, digits = 2) {
  if (!isNum(d)) return '—';
  const s = fmtNum(Math.abs(d), digits);
  return d > 0 ? `+${s}` : d < 0 ? `−${s}` : '±0';
}

export function shorten(s, n) {
  const a = Array.from(s || '');
  return a.length > n ? `${a.slice(0, n).join('')}…` : a.join('');
}

/** 总分列紧凑双分：560 (原538) / 待赋分 (原538) */
export function totalCell(c) {
  if (!c.subjectCount) return { main: '—', sub: null, pending: false, empty: true };
  if (!c.hasScaledSubject) return { main: fmtNum(c.rawTotal), sub: null, pending: false };
  return {
    main: c.scaledTotal != null ? fmtNum(c.scaledTotal) : '待赋分',
    sub: c.rawTotal != null ? `原${fmtNum(c.rawTotal)}` : '原待补',
    pending: c.scaledTotal == null,
  };
}

/** 单科紧凑双分：85 (原72) */
export function subjectCell(exam, subject) {
  const e = getEntry(exam, subject.id);
  if (!subject.scaled) return { main: isNum(e.raw) ? fmtNum(e.raw) : '—', sub: null, empty: !isNum(e.raw) };
  if (!isNum(e.raw) && !isNum(e.scaled)) return { main: '—', sub: null, empty: true };
  return {
    main: isNum(e.scaled) ? fmtNum(e.scaled) : '待赋分',
    sub: isNum(e.raw) ? `原${fmtNum(e.raw)}` : '原—',
    pending: !isNum(e.scaled),
  };
}
