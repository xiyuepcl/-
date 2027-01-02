// 图表数据序列构建：趋势线（含缺失排名策略）与单场快照（饼 / 环 / 雷达）。
import { computeExam, getEntry, getFullMark, isNum, sortExamsAsc, subjectHasScore } from './scoring';
import { fmtNum } from './format';

export const METRIC_LABEL = { score: '分数', classRank: '班级排名', gradeRank: '年级排名' };

export const filterByType = (exams, typeFilter) =>
  typeFilter === 'all' ? exams : exams.filter((e) => e.type === typeFilter);

function pickByMode(mode, scaledS, rawS) {
  if (mode === 'raw') return [{ ...rawS, key: 'primary', primary: true }];
  if (mode === 'dual')
    return [
      { ...scaledS, key: 'primary', primary: true },
      { ...rawS, key: 'secondary', primary: false },
    ];
  return [{ ...scaledS, key: 'primary', primary: true }];
}

/**
 * 趋势序列。
 * - 缺失分数：始终为 null（图上跳过），绝不按 0 绘制。
 * - 缺失排名：skip → null；carry → 在「当前类型筛选后的序列」中按日期正序向前找最近有效排名，
 *   标记 carried=true，不修改原始数据、不参与统计摘要；最早一场缺失则安全回退为跳过。
 */
export function buildTrend({ exams, subjects, object, metric, basisMode, typeFilter, windowSize, rankMissingMode }) {
  const subject = object === 'total' ? null : subjects.find((s) => s.id === object) ?? null;
  const isRank = metric === 'classRank' || metric === 'gradeRank';
  const anyScaled = subjects.some((s) => s.scaled);
  const canDual = !isRank && (object === 'total' ? anyScaled : !!subject?.scaled);
  const mode = canDual ? basisMode : 'single';
  const base = { isRank, canDual, mode, subject };
  if (object !== 'total' && !subject) return { ...base, categories: [], series: [], statsValues: [] };

  const getRank = (exam) => {
    const src = object === 'total' ? exam.totalRanks : getEntry(exam, object);
    const v = src?.[metric];
    return isNum(v) ? v : null;
  };
  const hasScore = (exam) =>
    object === 'total' ? computeExam(exam, subjects).subjectCount > 0 : subjectHasScore(exam, subject);

  const seq = filterByType(sortExamsAsc(exams), typeFilter).filter((e) => hasScore(e) || (isRank && getRank(e) != null));
  const start = windowSize === 'all' ? 0 : Math.max(0, seq.length - Number(windowSize));
  const visible = seq.slice(start);
  const categories = visible.map((e) => ({ id: e.id, name: e.name, date: e.date, type: e.type, note: e.note }));

  let series;
  if (isRank) {
    const data = visible.map((exam, i) => {
      const v = getRank(exam);
      if (v != null) return { value: v };
      if (rankMissingMode === 'carry') {
        for (let j = start + i - 1; j >= 0; j--) {
          const pv = getRank(seq[j]);
          if (pv != null) return { value: pv, carried: true, from: seq[j].name };
        }
      }
      return { value: null };
    });
    series = [{ key: 'primary', name: METRIC_LABEL[metric], data, primary: true }];
  } else if (object === 'total') {
    const comps = visible.map((e) => computeExam(e, subjects));
    const scaledS = {
      key: 'scaled',
      name: anyScaled ? '赋分总分' : '总分',
      data: comps.map((c) => ({
        value: c.scaledTotal,
        pending: c.scaledTotal == null && c.scaledPending.length ? { kind: 'scaled', subjects: c.scaledPending } : null,
      })),
    };
    const rawS = {
      key: 'raw',
      name: '原始总分',
      data: comps.map((c) => ({
        value: c.rawTotal,
        pending: c.rawTotal == null && c.rawPending.length ? { kind: 'raw', subjects: c.rawPending } : null,
      })),
    };
    series = pickByMode(mode, scaledS, rawS);
  } else if (!subject.scaled) {
    series = [
      {
        key: 'primary',
        name: subject.name,
        data: visible.map((e) => ({ value: isNum(getEntry(e, subject.id).raw) ? getEntry(e, subject.id).raw : null })),
        primary: true,
      },
    ];
  } else {
    const scaledS = {
      key: 'scaled',
      name: `${subject.name}赋分`,
      data: visible.map((e) => {
        const en = getEntry(e, subject.id);
        return {
          value: isNum(en.scaled) ? en.scaled : null,
          pending: !isNum(en.scaled) && isNum(en.raw) ? { kind: 'scaled', subjects: [subject.name] } : null,
        };
      }),
    };
    const rawS = {
      key: 'raw',
      name: `${subject.name}原始分`,
      data: visible.map((e) => {
        const en = getEntry(e, subject.id);
        return {
          value: isNum(en.raw) ? en.raw : null,
          pending: !isNum(en.raw) && isNum(en.scaled) ? { kind: 'raw', subjects: [subject.name] } : null,
        };
      }),
    };
    series = pickByMode(mode, scaledS, rawS);
  }

  const primary = series.find((s) => s.primary);
  const statsValues = primary ? primary.data.filter((d) => isNum(d.value) && !d.carried).map((d) => d.value) : [];
  return { ...base, categories, series, statsValues, primaryName: primary?.name ?? '' };
}

/** 单场视图可选考试（按类型筛选、有任意分数），最新在前 */
export function snapshotExamList(exams, subjects, typeFilter) {
  return filterByType(sortExamsAsc(exams), typeFilter)
    .filter((e) => computeExam(e, subjects).subjectCount > 0)
    .reverse();
}

/** 单场各科明细：value / 满分快照 / 得分率；某口径缺失时回退另一口径并标记 fallback */
export function buildBreakdown(exam, subjects, basis) {
  const out = [];
  for (const s of subjects) {
    if (!subjectHasScore(exam, s)) continue;
    const full = getFullMark(exam, s);
    const en = getEntry(exam, s.id);
    let value;
    let fallback = null;
    if (!s.scaled) value = en.raw;
    else if (basis === 'raw') {
      if (isNum(en.raw)) value = en.raw;
      else {
        value = en.scaled;
        fallback = 'scaled';
      }
    } else if (isNum(en.scaled)) value = en.scaled;
    else {
      value = en.raw;
      fallback = 'raw';
    }
    out.push({ subject: s, value, full, rate: full > 0 ? value / full : null, fallback, raw: en.raw, scaled: en.scaled });
  }
  return out;
}

/** 取某科在指定口径下的严格分值（赋分口径不混入原始分） */
function getStrictScore(exam, subject, basis) {
  const en = getEntry(exam, subject.id);
  if (!subject.scaled) return isNum(en.raw) ? en.raw : null;
  if (basis === 'raw') return isNum(en.raw) ? en.raw : null;
  return isNum(en.scaled) ? en.scaled : null;
}

/**
 * 雷达图双层对比数据构建：
 * - prev：同筛选序列的上一场
 * - target：目标分 / 全局满分
 * - bestMajor：全局所有大考中当前口径总分最高的那一场（赋分口径全待赋分时回退原始分并提示）
 * - avgMajor：全局所有大考各科当前口径算术平均分（严格跳过该口径缺失场次，不混入原始分）
 */
export function buildRadarCompare({ mode, selectedExam, prevExam, exams, subjects, targets, basis, typeLabel }) {
  if (!selectedExam) return { compare: null, notice: null };

  if (mode === 'target') {
    const rates = {};
    const details = {};
    let hasAnyTarget = false;
    for (const s of subjects) {
      const t = targets?.[s.id];
      if (isNum(t) && s.fullMark > 0) {
        rates[s.id] = t / s.fullMark;
        details[s.id] = `目标${fmtNum(t)}`;
        hasAnyTarget = true;
      } else {
        rates[s.id] = null;
        details[s.id] = null;
      }
    }
    if (!hasAnyTarget) {
      return {
        compare: null,
        notice: '尚未在设置页配置任何科目的目标分，暂无法叠加目标参考线。',
      };
    }
    return {
      compare: { label: '目标得分率', subtitle: '目标得分率', rates, details, missingText: '未设目标' },
      notice: null,
    };
  }

  if (mode === 'prev') {
    if (!prevExam) {
      return {
        compare: null,
        notice: typeLabel ? `当前已是「${typeLabel}」范围内最早一场，暂无上次考试可叠加。` : '暂无上次考试可叠加。',
      };
    }
    const prevItems = buildBreakdown(prevExam, subjects, basis);
    const prevMap = Object.fromEntries(prevItems.map((it) => [it.subject.id, it]));
    const rates = {};
    const details = {};
    for (const s of subjects) {
      const it = prevMap[s.id];
      rates[s.id] = it ? it.rate : null;
      details[s.id] = it && isNum(it.value) ? fmtNum(it.value) : null;
    }
    return {
      compare: {
        label: `上次 · ${prevExam.name}`,
        subtitle: `上次 · ${prevExam.name}`,
        rates,
        details,
        missingText: '上次未考',
      },
      notice: null,
    };
  }

  const majors = sortExamsAsc(exams).filter((e) => e.type === 'major' && computeExam(e, subjects).subjectCount > 0);
  if (!majors.length) {
    return {
      compare: null,
      notice: mode === 'bestMajor' ? '目前尚无有效大考记录可供对比。' : '目前尚无大考记录可计算大考均分。',
    };
  }

  if (mode === 'bestMajor') {
    const pickBest = (useRaw) => {
      let bestExam = null;
      let bestTotal = -Infinity;
      for (const e of majors) {
        const c = computeExam(e, subjects);
        const total = useRaw ? c.rawTotal : c.scaledTotal;
        if (!isNum(total)) continue;
        // 并列最高时取日期较近的一场（majors 已按日期正序排列，使用 >=）
        if (total >= bestTotal) {
          bestTotal = total;
          bestExam = e;
        }
      }
      return bestExam ? { bestExam, bestTotal } : null;
    };

    let effectiveBasis = basis;
    let fallbackToRaw = false;
    let found = pickBest(basis === 'raw');
    if (!found && basis !== 'raw') {
      found = pickBest(true);
      if (found) {
        effectiveBasis = 'raw';
        fallbackToRaw = true;
      }
    }
    if (!found) {
      return { compare: null, notice: '目前尚无有效大考总分可供对比。' };
    }

    const { bestExam, bestTotal } = found;
    const rates = {};
    const details = {};
    for (const s of subjects) {
      const score = getStrictScore(bestExam, s, effectiveBasis);
      const full = getFullMark(bestExam, s);
      if (isNum(score) && full > 0) {
        rates[s.id] = score / full;
        details[s.id] = fmtNum(score);
      } else {
        rates[s.id] = null;
        details[s.id] = null;
      }
    }

    const basisNote = fallbackToRaw ? '（暂按原始总分）' : '';
    const isSelf = bestExam.id === selectedExam.id;
    const notice = isSelf
      ? `当前场次即为目前大考最高总分（${bestExam.name} · ${fmtNum(bestTotal)} 分）${basisNote}`
      : fallbackToRaw
        ? `当前大考均待赋分，已暂按原始总分对比最高场「${bestExam.name}」（${fmtNum(bestTotal)} 分）。`
        : null;

    return {
      compare: {
        label: `大考最高 · ${bestExam.name}`,
        subtitle: `大考最高 · ${bestExam.name}（总分 ${fmtNum(bestTotal)}）${basisNote}`,
        rates,
        details,
        missingText: effectiveBasis === 'scaled' ? '待赋分/未考' : '最高场未考',
      },
      notice,
    };
  }

  // avgMajor：大考各科均分（严格跟随口径，跳过该口径缺失场次）
  const rates = {};
  const details = {};
  let validSubjectCount = 0;
  for (const s of subjects) {
    let scoreSum = 0;
    let rateSum = 0;
    let cnt = 0;
    for (const e of majors) {
      const score = getStrictScore(e, s, basis);
      const full = getFullMark(e, s);
      if (isNum(score) && full > 0) {
        scoreSum += score;
        rateSum += score / full;
        cnt++;
      }
    }
    if (cnt > 0) {
      rates[s.id] = rateSum / cnt;
      details[s.id] = `均${fmtNum(scoreSum / cnt, 1)}`;
      validSubjectCount++;
    } else {
      rates[s.id] = null;
      details[s.id] = null;
    }
  }

  if (!validSubjectCount) {
    return {
      compare: null,
      notice: basis === 'raw' ? '目前尚无大考原始分记录可计算均分。' : '目前大考尚无已出赋分记录可计算赋分均分。',
    };
  }

  return {
    compare: {
      label: `大考均分（${majors.length}场）`,
      subtitle: `大考各科均分（共 ${majors.length} 场大考）`,
      rates,
      details,
      missingText: basis === 'raw' ? '无原始分' : '无赋分记录',
    },
    notice: null,
  };
}
