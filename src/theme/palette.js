// 外观基底色、5 套印象色与图表低饱和色板。ECharts（Canvas）只接收这里解析出的真实十六进制 / RGBA 值。
export const ACCENTS = [
  { key: 'cobalt', name: '钴蓝', hex: '#3B82F6' },
  { key: 'forest', name: '森绿', hex: '#10B981' },
  { key: 'aurora', name: '极光青', hex: '#06B6D4' },
  { key: 'lavender', name: '薰衣草紫', hex: '#8B5CF6' },
  { key: 'amber', name: '暖珀橙', hex: '#F59E0B' },
];
export const ACCENT_KEYS = ACCENTS.map((a) => a.key);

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

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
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
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

export function buildTheme(mode, accentKey) {
  const base = BASE[mode] ?? BASE.light;
  const accent = (ACCENTS.find((a) => a.key === accentKey) ?? ACCENTS[0]).hex;
  const isDark = mode === 'dark';
  return {
    mode,
    isDark,
    accentKey,
    accent,
    accentSoft: hexToRgba(accent, isDark ? 0.18 : 0.12),
    ...base,
    // 饼图 / 雷达低饱和协调色板：首色取降饱和的印象色，跟随印象色重绘
    palette: [mixHex(accent, isDark ? '#6B7280' : '#9CA3AF', 0.28), ...MUTED_PALETTE[mode]],
  };
}
