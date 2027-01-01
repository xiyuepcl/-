// 全局常量与默认数据。默认 6 科使用写死的固定 ID，保证多设备合并时不重复。
export const SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'scoretrail:data:v1';
export const APP_ID = 'ScoreTrail';
export const APP_VERSION = '1.5';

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
  { key: 'liquid', label: '液态玻璃', desc: '轻模糊高通透外壳 + 液滴弧面折射透镜 + 玻璃亮环与微色散' },
  { key: 'blur', label: '背景模糊', desc: '18px 磨砂毛玻璃 + 液滴膨胀变色，关闭位移折射' },
  { key: 'translucent', label: '半透明', desc: '关闭实时模糊与 SVG 滤镜，轻透底色更省电' },
]);
export const DOCK_MATERIAL_KEYS = DOCK_MATERIALS.map((m) => m.key);

export const MOBILE_FILTER_MODES = Object.freeze([
  { key: 'collapsed', label: '默认收起', desc: '收合为单行摘要栏，首屏同屏展示切换栏、图表与统计' },
  { key: 'expanded', label: '默认展开', desc: '进入分析页直接展开全部筛选控件，方便高频切换维度' },
]);
export const MOBILE_FILTER_MODE_KEYS = MOBILE_FILTER_MODES.map((m) => m.key);

export const PAGE_TRANSITIONS = Object.freeze([
  { key: 'slide', label: '平滑滑动', durationMs: 310, desc: '类似手机桌面左右推屏，带轻微视差与淡出，自然顺手（默认）' },
  { key: 'cover', label: '层叠翻页', durationMs: 320, desc: '原生卡片覆盖质感，前进滑入压顶、后退顶层滑出揭露底层' },
  { key: 'flip', label: '3D 立体翻页', durationMs: 340, desc: '1200px 景深轴心微幅立体翻正，兼顾层次感与阅读清晰度' },
  { key: 'zoom', label: '缩放淡入', durationMs: 300, desc: '轻盈景深缩放落位，前进收拢入场、后退反向浮出' },
  { key: 'fade', label: '默认微动', durationMs: 280, desc: '保留原版柔和淡入淡出与极轻微上浮，干净克制' },
  { key: 'none', label: '无动画', durationMs: 0, desc: '跳过过渡与离场层，零延迟极速直切页面' },
]);
export const PAGE_TRANSITION_KEYS = PAGE_TRANSITIONS.map((t) => t.key);
export const DEFAULT_PAGE_TRANSITION = 'slide';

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
  pageTransition: DEFAULT_PAGE_TRANSITION, // 'slide' | 'cover' | 'flip' | 'zoom' | 'fade' | 'none'
  dockMaterial: 'liquid', // 'liquid' | 'blur' | 'translucent'
  mobileFilterDefault: 'collapsed', // 'collapsed' | 'expanded'
  rankMissingMode: 'skip', // 'skip' | 'carry'
  targets: {},
  chartPrefs: { ...DEFAULT_CHART_PREFS },
  chartColors: { ...DEFAULT_CHART_COLORS },
});
export const emptyDeletions = () => ({ exams: {}, subjects: {} });
