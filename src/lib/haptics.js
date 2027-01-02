// 跨端安全的轻量触觉震动工具（异步 fire-and-forget，绝不阻塞 UI 渲染，也不抛出任何异常/警告）。
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

/**
 * 图表长按正式进入查数态并弹出 Tooltip 的那一瞬间调用一次：
 * - Capacitor 安卓原生端：调用 Haptics.impact({ style: ImpactStyle.Light })
 * - 手机网页端兜底：非原生且为触屏操作（isTouch === true）时调用 navigator.vibrate?.(10)
 * - 桌面端（Windows Electron / 桌面浏览器 / 鼠标操作）：直接静默跳过
 */
export function triggerLongPressHaptic(isTouch) {
  try {
    if (Capacitor.isNativePlatform()) {
      Promise.resolve(Haptics.impact({ style: ImpactStyle.Light })).catch(() => {});
      return;
    }
    if (isTouch === true && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
  } catch {
    /* 静默兜底：不支持震动的环境或权限限制下绝不抛错/警告 */
  }
}
