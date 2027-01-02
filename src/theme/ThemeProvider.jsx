import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { DEFAULT_REFRESH_RATE_MODE } from '../store/defaults';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { applyNativeRefreshRateMode } from '../lib/displayRefresh';
import { buildTheme, getContrastText, hexToRgba, resolveChartColors } from './palette';
import { getMotionScale } from './motion';

const defaultBaseTheme = buildTheme('light', 'cobalt');
const ThemeCtx = createContext({
  ...defaultBaseTheme,
  chartColors: resolveChartColors(defaultBaseTheme, {}),
  motionScale: 1.0,
  animationSpeed: 'balanced',
});

/**
 * 主题中枢：
 * - UI：写入 html.dark 类、基底/印象色/对比色 CSS 变量与 --motion-scale
 * - 图表：通过 context 向 ECharts 提供真实十六进制色值与动画倍率
 */
export function ThemeProvider({ children }) {
  const themeMode = useAppStore((s) => s.settings.themeMode);
  const accentKey = useAppStore((s) => s.settings.accent);
  const customAccent = useAppStore((s) => s.settings.customAccent);
  const customPalette = useAppStore((s) => s.settings.customPalette);
  const animationSpeed = useAppStore((s) => s.settings.animationSpeed);
  const refreshRateMode = useAppStore((s) => s.settings.refreshRateMode) || DEFAULT_REFRESH_RATE_MODE;
  const chartColorsPref = useAppStore((s) => s.settings.chartColors);

  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const mode = themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode;

  const value = useMemo(() => {
    const base = buildTheme(mode, accentKey, customAccent, customPalette);
    const chartColors = resolveChartColors(base, chartColorsPref);
    const motionScale = getMotionScale(animationSpeed);
    return {
      ...base,
      chartColors,
      motionScale,
      animationSpeed: animationSpeed || 'balanced',
    };
  }, [mode, accentKey, customAccent, customPalette, animationSpeed, chartColorsPref]);

  const first = useRef(true);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (!first.current) root.classList.add('theme-switching');
    root.classList.toggle('dark', value.isDark);
    root.style.colorScheme = value.isDark ? 'dark' : 'light';

    root.style.setProperty('--bg', value.bg);
    root.style.setProperty('--surface', value.surface);
    root.style.setProperty('--border', value.border);
    root.style.setProperty('--text', value.text);
    root.style.setProperty('--text-2', value.text2);
    root.style.setProperty('--text-3', value.text3);
    root.style.setProperty('--muted', value.muted);
    root.style.setProperty('--accent-primary', value.accent);
    root.style.setProperty('--accent-soft', value.accentSoft);
    root.style.setProperty('--accent-contrast', value.accentContrast);
    root.style.setProperty('--motion-scale', String(value.motionScale));
    root.style.setProperty('--dock-mask-start', hexToRgba(value.bg, 0.94));
    root.style.setProperty('--dock-mask-mid', hexToRgba(value.bg, 0.52));

    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', value.bg);
    try {
      const isLightSurface = getContrastText(value.surface) === '#111827';
      if (typeof window.AndroidSystemBars?.setSystemBars === 'function') {
        window.AndroidSystemBars.setSystemBars(isLightSurface, value.bg);
      } else {
        window.AndroidSystemBars?.setAppearance?.(isLightSurface);
      }
    } catch {
      /* 非安卓 WebView 环境忽略 */
    }
    first.current = false;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        raf2 = 0;
        root.classList.remove('theme-switching');
      });
    });
    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      root.classList.remove('theme-switching');
    };
  }, [value]);

  useEffect(() => {
    applyNativeRefreshRateMode(refreshRateMode);
  }, [refreshRateMode]);

  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);
export const useMotionScale = () => useContext(ThemeCtx).motionScale ?? 1.0;
