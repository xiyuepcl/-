// 全局常量与默认数据。默认 6 科使用写死的固定 ID，保证多设备合并时不重复。
export const SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'scoretrail:data:v1';
export const APP_ID = 'ScoreTrail';
export const APP_VERSION = '0.2.0';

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

export const DEFAULT_TARGETS = Object.freeze({});

export const DEFAULT_CHART_PREFS = Object.freeze({
  rankReverse: true, // 排名纵轴倒序（第 1 名在最上方）
  showLabels: false, // 节点数值标签
  showTarget: true, // 目标分参考线
  showAvgMax: false, // 历史平均线 / 最高线
});

export const DEFAULT_CHART_COLORS = Object.freeze({
  primary: '',
  radarCompare: '',
  trendSecondary: '',
  targetLine: '',
  avgLine: '',
  bestLine: '',
});

export const DEFAULT_CUSTOM_PALETTE = Object.freeze({
  light: Object.freeze({ bg: '', surface: '', text: '' }),
  dark: Object.freeze({ bg: '', surface: '', text: '' }),
});

export const DOCK_MATERIALS = Object.freeze([
  { key: 'liquid', label: '液态玻璃', desc: '动态弧面折射 + 玻璃高光（非 Chromium 自动降级模糊）' },
  { key: 'blur', label: '背景模糊', desc: '20px 高饱和实时毛玻璃' },
  { key: 'translucent', label: '半透明', desc: '关闭实时模糊，滚动更轻快省电' },
]);
export const DOCK_MATERIAL_KEYS = DOCK_MATERIALS.map((m) => m.key);

export const cloneDefaultSubjects = () => DEFAULT_SUBJECTS.map((s) => ({ ...s }));
export const cloneDefaultSettings = () => ({
  themeMode: 'system', // 'light' | 'dark' | 'system'
  accent: 'cobalt', // ACCENT_KEYS | 'custom'
  customAccent: '#3B82F6',
  customPalette: {
    light: { bg: '', surface: '', text: '' },
    dark: { bg: '', surface: '', text: '' },
  },
  animationSpeed: 'balanced', // 'elegant' | 'balanced' | 'enhanced'
  dockMaterial: 'liquid', // 'liquid' | 'blur' | 'translucent'
  rankMissingMode: 'skip', // 'skip' | 'carry'
  targets: {},
  chartPrefs: { ...DEFAULT_CHART_PREFS },
  chartColors: { ...DEFAULT_CHART_COLORS },
});
export const emptyDeletions = () => ({ exams: {}, subjects: {} });
