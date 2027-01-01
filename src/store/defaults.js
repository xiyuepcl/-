// 全局常量与默认数据。默认 6 科使用写死的固定 ID，保证多设备合并时不重复。
export const SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'scoretrail:data:v1';
export const APP_ID = 'ScoreTrail';
export const APP_VERSION = '0.1.0';

export const EXAM_TYPES = [
  { key: 'major', label: '大考' },
  { key: 'weekly', label: '周测' },
  { key: 'quiz', label: '小测' },
];
export const EXAM_TYPE_LABEL = Object.fromEntries(EXAM_TYPES.map((t) => [t.key, t.label]));

export const DEFAULT_SUBJECTS = Object.freeze([
  { id: 'subj_chinese', name: '语文', fullMark: 150, scaled: false },
  { id: 'subj_math', name: '数学', fullMark: 150, scaled: false },
  { id: 'subj_english', name: '英语', fullMark: 150, scaled: false },
  { id: 'subj_physics', name: '物理', fullMark: 100, scaled: false },
  { id: 'subj_chemistry', name: '化学', fullMark: 100, scaled: true },
  { id: 'subj_biology', name: '生物', fullMark: 100, scaled: true },
]);
export const BUILTIN_SUBJECT_IDS = DEFAULT_SUBJECTS.map((s) => s.id);

export const DEFAULT_TARGETS = Object.freeze({
  total: 650,
  subj_chinese: 120,
  subj_math: 135,
  subj_english: 135,
  subj_physics: 85,
  subj_chemistry: 90,
  subj_biology: 88,
});

export const DEFAULT_CHART_PREFS = Object.freeze({
  rankReverse: true, // 排名纵轴倒序（第 1 名在最上方）
  showLabels: false, // 节点数值标签
  showTarget: true, // 目标分参考线
  showAvgMax: false, // 历史平均线 / 最高线
});

export const cloneDefaultSubjects = () => DEFAULT_SUBJECTS.map((s) => ({ ...s }));
export const cloneDefaultSettings = () => ({
  themeMode: 'system', // 'light' | 'dark' | 'system'
  accent: 'cobalt',
  rankMissingMode: 'skip', // 'skip' | 'carry'
  targets: { ...DEFAULT_TARGETS },
  chartPrefs: { ...DEFAULT_CHART_PREFS },
});
export const emptyDeletions = () => ({ exams: {}, subjects: {} });
