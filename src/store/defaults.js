// 全局常量与默认数据。默认 6 科使用写死的固定 ID，保证多设备合并时不重复。
export const SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'scoretrail:data:v1';
export const APP_ID = 'ScoreTrail';
export const APP_VERSION = '2.1';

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
  { key: 'liquid', label: '液态玻璃', desc: '酷安轻磨砂外壳 + 双区强折射水晶液滴，中心锐利边缘弯折' },
  { key: 'ios-liquid', label: '苹果液态', desc: 'iOS 26 级通透折射水晶外壳（整条底栏周圈弯月面折射与亮银高光）+ 强折射液滴' },
  { key: 'blur', label: '背景模糊', desc: '18px 磨砂毛玻璃 + 破界清透高光液滴与果冻物理，关闭 SVG 折射' },
  { key: 'translucent', label: '半透明', desc: '关闭实时模糊与 SVG 滤镜，保留破界与果冻物理，极速省电' },
]);
export const DOCK_MATERIAL_KEYS = DOCK_MATERIALS.map((m) => m.key);

export const REFRESH_RATE_MODES = Object.freeze([
  { key: 'auto', label: '跟随系统' },
  { key: '60', label: '60Hz' },
  { key: '90', label: '90Hz' },
  { key: '120', label: '120Hz' },
  { key: '144', label: '144Hz' },
  { key: '165', label: '165Hz' },
  { key: 'max', label: '最高帧率' },
]);
export const REFRESH_RATE_MODE_KEYS = Object.freeze(['max', 'auto', '60', '90', '120', '144', '165']);
export const DEFAULT_REFRESH_RATE_MODE = 'max';

export const MOBILE_FILTER_MODES = Object.freeze([
  { key: 'collapsed', label: '默认收起', desc: '收合为单行摘要栏，首屏同屏展示切换栏、图表与统计' },
  { key: 'expanded', label: '默认展开', desc: '进入分析页直接展开全部筛选控件，方便高频切换维度' },
]);
export const MOBILE_FILTER_MODE_KEYS = MOBILE_FILTER_MODES.map((m) => m.key);

export const AI_TEXT_AFTER_PARSE_MODES = Object.freeze([
  { key: 'clear', label: '自动清空', desc: '解析成功并回填表单后自动清空输入框，解析失败时仍保留原文本防丢失' },
  { key: 'keep', label: '保留文本', desc: '解析完成后保留原文，方便对照核查或补充修改后再次解析' },
]);
export const AI_TEXT_AFTER_PARSE_KEYS = AI_TEXT_AFTER_PARSE_MODES.map((m) => m.key);

export const AI_AUTO_ADD_SUBJECT_MODES = Object.freeze([
  { key: 'auto', label: '自动添加', desc: '识别到未建科目时自动推断满分与赋分制并加入「科目与满分管理」，当场回填分数' },
  { key: 'ignore', label: '仅匹配已有', desc: '只提取当前科目列表中已有的科目，忽略未建立的科目防止误加' },
]);
export const AI_AUTO_ADD_SUBJECT_KEYS = AI_AUTO_ADD_SUBJECT_MODES.map((m) => m.key);

export const PAGE_TRANSITIONS = Object.freeze([
  {
    key: 'slide',
    label: '平行滑动',
    durationMs: 310,
    minMs: 165,
    desc: '移动端左右、桌面端上下紧贴同平面 1:1 同步推屏，零重叠、零视差、零缩放',
  },
  {
    key: 'cover',
    label: '视差层叠',
    durationMs: 340,
    minMs: 175,
    desc: '顶层新页带柔和侧影滑入覆盖，底层旧页慢速退后 -28% 并轻微压暗，正反镜像',
  },
  {
    key: 'card',
    label: '景深卡片',
    durationMs: 360,
    minMs: 180,
    desc: '底层旧页退缩至 0.90 缩放并渐显 16px 圆角与压暗，顶层新页带阴影完整滑入',
  },
  {
    key: 'fade-up',
    label: '上滑浮现',
    durationMs: 300,
    minMs: 165,
    desc: '旧页向上轻退淡出，新页从下方 32px 轻盈托举浮现，层次清晰',
  },
  {
    key: 'fade-down',
    label: '下滑落入',
    durationMs: 300,
    minMs: 165,
    desc: '旧页向下轻落淡出，新页从上方 -32px 柔和沉落归位',
  },
  {
    key: 'zoom',
    label: '纵深穿行',
    durationMs: 340,
    minMs: 225,
    desc: 'Z 轴纵深穿梭：正向旧页放大散开、新页由深处放大归位，反向严格镜像退回',
  },
  {
    key: 'fade-through',
    label: '先出后进',
    durationMs: 380,
    minMs: 240,
    desc: '前 35% 旧页原地纯淡出，后 65% 新页由 0.94 放大淡入，杜绝两页文字重叠发花',
  },
  {
    key: 'blur',
    label: '柔焦渐变',
    durationMs: 340,
    minMs: 225,
    desc: '6px 柔焦景深虚化切换与轻微缩放落位，过渡结束立即清除滤镜保清晰',
  },
  {
    key: 'fade',
    label: '纯淡入淡出',
    durationMs: 260,
    minMs: 155,
    desc: '零位移、零缩放，双页原地平滑交叉淡化，克制纯粹',
  },
  {
    key: 'control-spring',
    label: '灵动错峰',
    durationMs: 360,
    minMs: 245,
    desc: '旧页轻快淡出后，新页前 8 个卡片自上而下错开 28ms 依次弹簧弹入（默认）',
  },
  {
    key: 'flip',
    label: '3D 立体翻页',
    durationMs: 360,
    minMs: 230,
    desc: '1200px 景深轴心微幅立体翻正，兼顾空间层次感与阅读清晰度',
  },
  {
    key: 'none',
    label: '无动画',
    durationMs: 0,
    minMs: 0,
    desc: '瞬间直切，跳过离场层与过渡动画，零延迟响应',
  },
]);
export const PAGE_TRANSITION_KEYS = PAGE_TRANSITIONS.map((t) => t.key);
export const DEFAULT_PAGE_TRANSITION = 'control-spring';

export const SCROLL_RESET_MODES = Object.freeze([
  { key: 'always', label: '切页回顶', desc: '每次切换到其他页面均从顶部开始。' },
  { key: 'timed', label: '超时回顶', desc: '离开该页超过设定秒数后，再次切回时自动回到顶部；未超时则保留上次浏览位置。' },
  { key: 'never', label: '保持位置', desc: '始终记住并停留在各页上次浏览位置。' },
]);
export const SCROLL_RESET_MODE_KEYS = SCROLL_RESET_MODES.map((m) => m.key);
export const DEFAULT_SCROLL_RESET_MODE = 'always';

export const SCROLL_RESET_TIMEOUTS = Object.freeze([5, 10, 15, 20]);
export const DEFAULT_SCROLL_RESET_TIMEOUT = 10;

export const CARD_COLLAPSE_MODES = Object.freeze([
  { key: 'always', label: '切页收纳', desc: '每次切离并再次进入页面时，自动收纳已展开的卡片。' },
  { key: 'timed', label: '超时收纳', desc: '离开该页超过设定秒数后，再次切回时自动收纳；未超时则保持展开状态。' },
  { key: 'never', label: '保持展开', desc: '始终记忆并保留各页卡片的展开状态，不自动收纳。' },
]);
export const CARD_COLLAPSE_MODE_KEYS = CARD_COLLAPSE_MODES.map((m) => m.key);
export const DEFAULT_CARD_COLLAPSE_MODE = 'always';

export const CARD_COLLAPSE_TIMEOUTS = Object.freeze([5, 10, 15, 20]);
export const DEFAULT_CARD_COLLAPSE_TIMEOUT = 10;

export const LEGACY_PAGE_TRANSITION_MAP = Object.freeze({
  micro: 'fade-through',
  default: 'fade-through',
  'fade-micro': 'fade-through',
});

const PAGE_TRANSITION_MAP = Object.fromEntries(PAGE_TRANSITIONS.map((t) => [t.key, t]));

/**
 * 计算切页动效实际耗时：联动全局动画速度倍率，并按预设保留最低可见时长下限
 * （增强 0.5x 下：平面位移类 155~180ms，空间/多阶段类 225~245ms）
 */
export function getPageTransitionDuration(key, motionScale = 1) {
  const preset = PAGE_TRANSITION_MAP[key] ?? PAGE_TRANSITION_MAP[DEFAULT_PAGE_TRANSITION];
  if (!preset || preset.key === 'none' || preset.durationMs <= 0) return 0;
  const scaled = Math.round(preset.durationMs * motionScale);
  return Math.max(preset.minMs ?? 155, scaled);
}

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
  pageTransition: DEFAULT_PAGE_TRANSITION,
  pageTransitionV2: true,
  scrollResetMode: DEFAULT_SCROLL_RESET_MODE, // 'always' | 'timed' | 'never'
  scrollResetTimeoutSec: DEFAULT_SCROLL_RESET_TIMEOUT, // 5 | 10 | 15 | 20
  cardCollapseMode: DEFAULT_CARD_COLLAPSE_MODE, // 'always' | 'timed' | 'never'
  cardCollapseTimeoutSec: DEFAULT_CARD_COLLAPSE_TIMEOUT, // 5 | 10 | 15 | 20
  dockMaterial: 'liquid', // 'liquid' | 'blur' | 'translucent'
  refreshRateMode: DEFAULT_REFRESH_RATE_MODE, // 'max' | 'auto' | '60' | '90' | '120' | '144' | '165'
  mobileFilterDefault: 'collapsed', // 'collapsed' | 'expanded'
  aiTextAfterParse: 'clear', // 'clear' | 'keep'
  aiAutoAddSubjects: 'auto', // 'auto' | 'ignore'
  rankMissingMode: 'skip', // 'skip' | 'carry'
  targets: {},
  chartPrefs: { ...DEFAULT_CHART_PREFS },
  chartColors: { ...DEFAULT_CHART_COLORS },
});
export const emptyDeletions = () => ({ exams: {}, subjects: {} });
