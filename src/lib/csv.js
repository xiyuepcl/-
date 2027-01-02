// CSV 导出：总分拆「赋分总分」「原始总分」，赋分制科目拆「原始分」「赋分」。
import { EXAM_TYPE_LABEL } from '../store/defaults';
import { computeExam, getEntry, getFullMark, isNum, sortExamsAsc } from './scoring';
import { fmtNum, fmtPct } from './format';

const cell = (v) => {
  let s = v == null ? '' : String(v);
  // 防 Excel/WPS 公式解析乱码（如 "-12 失误" 变 #NAME?）及 CSV 公式注入；纯数字/负数保留原样
  if (s && /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s.trim())) {
    s = `'${s}`;
  }
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const n = (v) => (isNum(v) ? fmtNum(v) : '');

export function buildCsv(exams, subjects) {
  const header = ['考试名称', '考试类型', '考试日期', '赋分总分', '原始总分', '总分得分率', '总分满分', '总分班排', '总分年排'];
  for (const s of subjects) {
    if (s.scaled) header.push(`${s.name}原始分`, `${s.name}赋分`);
    else header.push(s.name);
    header.push(`${s.name}满分`, `${s.name}班排`, `${s.name}年排`);
  }
  header.push('备注', '最后修改');

  const rows = sortExamsAsc(exams).map((e) => {
    const c = computeExam(e, subjects);
    const r = [
      e.name,
      EXAM_TYPE_LABEL[e.type] ?? e.type,
      e.date,
      c.scaledTotal != null ? n(c.scaledTotal) : c.scaledPending.length ? '待赋分' : '',
      c.rawTotal != null ? n(c.rawTotal) : c.rawPending.length ? '待补原始分' : '',
      c.rate != null ? fmtPct(c.rate, 2) : '',
      c.subjectCount ? n(c.fullSum) : '',
      n(e.totalRanks?.classRank),
      n(e.totalRanks?.gradeRank),
    ];
    for (const s of subjects) {
      const en = getEntry(e, s.id);
      if (s.scaled) r.push(n(en.raw), n(en.scaled));
      else r.push(n(en.raw));
      r.push(fmtNum(getFullMark(e, s)), n(en.classRank), n(en.gradeRank));
    }
    r.push(e.note || '', e.updatedAt || '');
    return r;
  });

  return `\uFEFF${[header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}`;
}
