import { createContext, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { buildTheme } from './palette';

const ThemeCtx = createContext(buildTheme('light', 'cobalt'));

/**
 * 主题中枢：
 * - UI：写入 html.dark 类与 --accent-primary / --accent-soft CSS 变量
 * - 图表：通过 context 向 ECharts 提供真实十六进制色值（Canvas 不识别 var(...)）
 */
export function ThemeProvider({ children }) {
  const themeMode = useAppStore((s) => s.settings.themeMode);
  const accentKey = useAppStore((s) => s.settings.accent);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const mode = themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode;
  const theme = useMemo(() => buildTheme(mode, accentKey), [mode, accentKey]);
  const first = useRef(true);

  useLayoutEffect(() => {
    const root = document.documentElement;
    // 切换瞬间禁用过渡，避免各元素颜色先后渐变造成“闪烁”
    if (!first.current) root.classList.add('theme-switching');
    root.classList.toggle('dark', theme.isDark);
    root.style.colorScheme = theme.isDark ? 'dark' : 'light';
    root.style.setProperty('--accent-primary', theme.accent);
    root.style.setProperty('--accent-soft', theme.accentSoft);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bg);
    first.current = false;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
    return () => cancelAnimationFrame(id);
  }, [theme]);

  return <ThemeCtx.Provider value={theme}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);
