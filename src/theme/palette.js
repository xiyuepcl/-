// 外观基底色、12 套印象色、自定义配色派生与图表线条色板。
// ECharts（Canvas）只接收这里解析出的真实十六进制 / RGBA 值，绝不传递 var(...)。
export const ACCENTS = [
  { key: 'cobalt', name: '钴蓝', hex: '#3B82F6' },
  { key: 'indigo', name: '靛蓝', hex: '#6366F1' },
  { key: 'lavender', name: '薰衣草紫', hex: '#8B5CF6' },
  { key: 'orchid', name: '丁香紫', hex: '#D946EF' },
  { key: 'rose', name: '绯樱粉', hex: '#F43F5E' },
  { key: 'coral', name: '珊瑚红', hex: '#EF4444' },
  { key: 'sunset', name: '落日橘', hex: '#F97316' },
  { key: 'amber', name: '暖珀橙', hex: '#F59E0B' },
  { key: 'forest', name: '森绿', hex: '#10B981' },
  { key: 'mint', name: '青瓷绿', hex: '#14B8A6' },
  { key: 'aurora', name: '极光青', hex: '#06B6D4' },
  { key: 'slate', name: '石墨蓝', hex: '#475569' },
];
export const ACCENT_KEYS = ACCENTS.map((a) => a.key);

export const CHART_COLOR_PRESETS = [
  '#F97316',
  '#EF4444',
  '#EC4899',
  '#8B5CF6',
  '#3B82F6',
  '#06B6D4',
  '#10B981',
  '#EAB308',
];

export const BASE = {
  light: {
    bg: '#F7F8FA',
    surface: '#FFFFFF',
    border: '#E5E7EB',
    text: '#111827',
    text2: '#4B5563',
    text3: '#9CA3AF',
    muted: '#F1F3F6',
    secondary: '#94A3B8',
    success: '#059669',
    danger: '#E11D48',
    warning: '#D97706',
  },
  dark: {
    bg: '#0F1115',
    surface: '#181B21',
    border: '#2A2F3A',
    text: '#F3F4F6',
    text2: '#A1A7B3',
    text3: '#6B7280',
    muted: '#20242C',
    secondary: '#7C8799',
    success: '#34D399',
    danger: '#FB7185',
    warning: '#FBBF24',
  },
};

const MUTED_PALETTE = {
  light: ['#86B7A4', '#D6AE7B', '#A993C7', '#D59A9A', '#7FB3C4', '#B8B47E', '#9BA6B4', '#C7A0B8', '#8FA98F'],
  dark: ['#79AB97', '#C9A06D', '#9C86BB', '#C98C8C', '#72A6B8', '#ABA771', '#8E99A8', '#BA93AB', '#82A082'],
};

export function isValidHex(v) {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim());
}

/** 将 #RGB / RGB / #RRGGBB / RRGGBB 规整为大写 #RRGGBB，不合法返回 '' */
export function normalizeHex(v) {
  if (typeof v !== 'string') return '';
  let s = v.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    s = s
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return '';
  return `#${s.toUpperCase()}`;
}

function hexToRgb(hex) {
  const h = normalizeHex(hex) || '#3B82F6';
  const raw = h.slice(1);
  const n = parseInt(raw, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function hexToRgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** 两色按 t 混合，返回十六进制 */
export function mixHex(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** 基于 sRGB 相对亮度返回清晰的前景对比文字色 */
export function getContrastText(hex) {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.45 ? '#111827' : '#FFFFFF';
}

function isWarmHex(hex) {
  const [r, , b] = hexToRgb(hex);
  return r > 180 && r - b > 60;
}

function isPurpleHex(hex) {
  const [r, g, b] = hexToRgb(hex);
  return r > 100 && b > 180 && g < 130;
}

export function buildTheme(mode, accentKey, customAccent = '', customPalette = null) {
  const safeMode = mode === 'dark' ? 'dark' : 'light';
  const base = BASE[safeMode];
  const isDark = safeMode === 'dark';

  const resolvedCustomAccent = normalizeHex(customAccent);
  const accent =
    accentKey === 'custom' && resolvedCustomAccent
      ? resolvedCustomAccent
      : (ACCENTS.find((a) => a.key === accentKey) ?? ACCENTS[0]).hex;

  const customMode = customPalette?.[safeMode] ?? {};
  const customBg = normalizeHex(customMode.bg);
  const customSurface = normalizeHex(customMode.surface);
  const customText = normalizeHex(customMode.text);
  const hasCustomSurfaceOrText = Boolean(customBg || customSurface || customText);

  const bg = customBg || base.bg;
  const surface = customSurface || base.surface;
  const text = customText || base.text;

  // 若用户自定义了背景/卡片/主文字任一色值，则自动派生协调的次级文字、边框与浅底色
  const text2 = hasCustomSurfaceOrText ? mixHex(text, surface, 0.32) : base.text2;
  const text3 = hasCustomSurfaceOrText ? mixHex(text, surface, 0.56) : base.text3;
  const border = hasCustomSurfaceOrText ? mixHex(surface, text, isDark ? 0.16 : 0.13) : base.border;
  const muted = hasCustomSurfaceOrText ? mixHex(surface, text, isDark ? 0.08 : 0.055) : base.muted;

  return {
    mode: safeMode,
    isDark,
    accentKey,
    accent,
    accentSoft: hexToRgba(accent, isDark ? 0.18 : 0.12),
    accentContrast: getContrastText(accent),
    bg,
    surface,
    border,
    text,
    text2,
    text3,
    muted,
    secondary: base.secondary,
    success: base.success,
    danger: base.danger,
    warning: base.warning,
    // 饼图 / 雷达低饱和协调色板：首色取降饱和的印象色，跟随印象色重绘
    palette: [mixHex(accent, isDark ? '#6B7280' : '#9CA3AF', 0.28), ...MUTED_PALETTE[safeMode]],
  };
}

/** 解析图表线条颜色（用户自定义优先，否则使用高对比度默认色） */
export function resolveChartColors(theme, chartColors = {}) {
  const c = chartColors && typeof chartColors === 'object' ? chartColors : {};
  const primary = normalizeHex(c.primary) || theme.accent;
  const radarCompare =
    normalizeHex(c.radarCompare) || (isWarmHex(primary) ? '#06B6D4' : '#F97316');
  const trendSecondary =
    normalizeHex(c.trendSecondary) || (isPurpleHex(primary) ? '#F97316' : '#8B5CF6');
  const targetLine = normalizeHex(c.targetLine) || primary;
  const avgLine = normalizeHex(c.avgLine) || (theme.isDark ? '#94A3B8' : '#64748B');
  const bestLine = normalizeHex(c.bestLine) || theme.success;

  return {
    primary,
    radarCompare,
    trendSecondary,
    targetLine,
    avgLine,
    bestLine,
  };
}
