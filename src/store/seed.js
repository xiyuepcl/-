// 首次打开时的示例数据：2 次大考 + 1 次仅考语数理的周测。
// 覆盖：化生原始分与赋分、局部周测得分率、一处故意留空的年级排名（12 月月考总分年排）、一条考后备注。
import { nowISO } from '../lib/id';

const FULL = { subj_chinese: 150, subj_math: 150, subj_english: 150, subj_physics: 100, subj_chemistry: 100, subj_biology: 100 };
const e = (raw, classRank = null, gradeRank = null, scaled = null) => ({ raw, scaled, classRank, gradeRank });

export function createSampleExams() {
  const t = nowISO();
  return [
    {
      id: 'sample_exam_midterm',
      name: '高二上 期中考试',
      date: '2026-11-06',
      type: 'major',
      scores: {
        subj_chinese: e(112, 15, 120),
        subj_math: e(121, 10, 98),
        subj_english: e(128, 6, 55),
        subj_physics: e(76, 14, 130),
        subj_chemistry: e(72, 11, 102, 85),
        subj_biology: e(68, 16, 140, 82),
      },
      fullMarks: { ...FULL },
      totalRanks: { classRank: 12, gradeRank: 86 },
      note: '',
      isSample: true,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'sample_exam_week12',
      name: '第 12 周周测',
      date: '2026-11-27',
      type: 'weekly',
      scores: {
        subj_chinese: e(105, 18, 150),
        subj_math: e(128, 5, 41),
        subj_physics: e(81, 9, 88),
      },
      fullMarks: { ...FULL },
      totalRanks: { classRank: 9, gradeRank: 70 },
      note: '',
      isSample: true,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'sample_exam_dec',
      name: '高二上 12 月月考',
      date: '2026-12-18',
      type: 'major',
      scores: {
        subj_chinese: e(118, 10, 92),
        subj_math: e(132, 4, 35),
        subj_english: e(125, 8, 70),
        subj_physics: e(83, 9, 95),
        subj_chemistry: e(78, 7, 80, 90),
        subj_biology: e(70, 13, 121, 85),
      },
      fullMarks: { ...FULL },
      totalRanks: { classRank: 7, gradeRank: null }, // 故意留空：年级排名未公布
      note: '数学压轴题思路正确但计算失误丢了 6 分；物理实验题表述要更规范。化学赋分后提升明显，继续保持。',
      isSample: true,
      createdAt: t,
      updatedAt: t,
    },
  ];
}
