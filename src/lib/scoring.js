// 成绩核心计算：双总分、满分快照、得分率。全部为纯函数。
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const round2 = (v) => Math.round(v * 100) / 100;

const EMPTY_ENTRY = Object.freeze({ raw: null, scaled: null, classRank: null, gradeRank: null });
export const getEntry = (exam, subjectId) => exam?.scores?.[subjectId] ?? EMPTY_ENTRY;

/** 当次满分快照；快照缺失（如后来新增的科目）时回退全局满分 */
export function getFullMark(exam, subject) {
  const v = exam?.fullMarks?.[subject.id];
  if (isNum(v) && v > 0) return v;
  return isNum(subject.fullMark) && subject.fullMark > 0 ? subject.fullMark : 100;
}

/** 该科在本场是否有任何分数（赋分科：原始分或赋分任一即可） */
export function subjectHasScore(exam, subject) {
  const e = getEntry(exam, subject.id);
  return subject.scaled ? isNum(e.raw) || isNum(e.scaled) : isNum(e.raw);
}

export function sortExamsAsc(exams) {
  return [...exams].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id),
  );
}

const cache = new WeakMap();

/**
 * 计算单场考试的双总分。
 * - 原始总分：非赋分科分数 + 赋分科原始分；若有赋分科只填了赋分 → null（待补原始分）
 * - 赋分总分：非赋分科分数 + 赋分科赋分；若有赋分科填了原始分但赋分留空 → null（待赋分）
 * - 得分率分母：当次实际有分数科目的满分快照之和
 */
export function computeExam(exam, subjects) {
  const hit = cache.get(exam);
  if (hit && hit.subjects === subjects) return hit.result;

  let raw = 0;
  let scaled = 0;
  let fullSum = 0;
  let count = 0;
  let hasScaledSubject = false;
  const rawPending = [];
  const scaledPending = [];

  for (const s of subjects) {
    if (!subjectHasScore(exam, s)) continue;
    const e = getEntry(exam, s.id);
    count++;
    fullSum += getFullMark(exam, s);
    if (!s.scaled) {
      raw += e.raw;
      scaled += e.raw;
      continue;
    }
    hasScaledSubject = true;
    if (isNum(e.raw)) raw += e.raw;
    else rawPending.push(s.name);
    if (isNum(e.scaled)) scaled += e.scaled;
    else scaledPending.push(s.name);
  }

  const rawTotal = count && !rawPending.length ? round2(raw) : null;
  const scaledTotal = count && !scaledPending.length ? round2(scaled) : null;
  const rawRate = rawTotal != null && fullSum > 0 ? rawTotal / fullSum : null;
  const scaledRate = scaledTotal != null && fullSum > 0 ? scaledTotal / fullSum : null;

  // 得分率跟随口径：默认赋分；待赋分时回退原始分
  let rate = null;
  let rateBasis = null;
  if (scaledRate != null) {
    rate = scaledRate;
    rateBasis = hasScaledSubject ? 'scaled' : 'plain';
  } else if (rawRate != null) {
    rate = rawRate;
    rateBasis = 'raw';
  }

  const result = {
    rawTotal,
    scaledTotal,
    rawPartial: round2(raw),
    scaledPartial: round2(scaled),
    rawPending,
    scaledPending,
    fullSum: round2(fullSum),
    subjectCount: count,
    hasScaledSubject,
    rawRate,
    scaledRate,
    rate,
    rateBasis,
  };
  cache.set(exam, { subjects, result });
  return result;
}
