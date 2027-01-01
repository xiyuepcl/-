// 动态弧面位移贴图生成器与 Chromium SVG backdrop-filter 兼容性检测

/**
 * 仅在 Chromium / Blink 内核（Chrome、Edge、Electron、Android WebView）返回 true。
 * Safari 与 Firefox 对 backdrop-filter: url(#svg-filter) 支持不完整或会变白板，统一安全降级为标准毛玻璃。
 */
export function isSvgBackdropSupported() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return false;
  const hasBackdrop =
    CSS.supports('backdrop-filter', 'blur(2px)') ||
    CSS.supports('-webkit-backdrop-filter', 'blur(2px)');
  if (!hasBackdrop) return false;

  const ua = navigator.userAgent || '';
  const isFirefox = /Firefox\//i.test(ua);
  const isSafariOnly = /Safari\//i.test(ua) && !/(Chrome|Chromium|Edg|OPR|Brave|CriOS|Electron)\//i.test(ua);
  if (isFirefox || isSafariOnly) return false;

  const isChromium = /(Chrome|Chromium|Edg|OPR|Electron)\//i.test(ua) || /; wv\)/i.test(ua);
  return isChromium;
}

/**
 * 生成与胶囊 Dock 真实像素尺寸 1:1 对齐的 PNG 位移贴图 DataURL。
 * - 中心平整区域保持中性灰 RGB(128,128,128)，确保图标与文字清晰无畸变
 * - 仅在边缘 bezel 宽度内按二次衰减曲线 t*t 计算外法线偏移写入 R(X) 与 G(Y) 通道
 */
export function buildCapsuleDisplacementMap(width, height, bezel = 14) {
  if (typeof document === 'undefined') return '';
  const w = Math.max(16, Math.round(width));
  const h = Math.max(16, Math.round(height));
  const r = h / 2;
  const x0 = r;
  const x1 = Math.max(r, w - r);
  const cy = h / 2;
  const safeBezel = Math.max(1, Math.min(bezel, r));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const py = y + 0.5;
    const dy = py - cy;
    for (let x = 0; x < w; x++) {
      const px = x + 0.5;
      // 投影到胶囊中心线段上
      const cx = px < x0 ? x0 : px > x1 ? x1 : px;
      const dx = px - cx;
      const distToSpine = Math.hypot(dx, dy);
      const distFromEdge = r - distToSpine;
      const idx = (y * w + x) * 4;

      if (distFromEdge >= safeBezel || distToSpine === 0) {
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      } else {
        const clampedEdge = Math.max(0, distFromEdge);
        const t = (safeBezel - clampedEdge) / safeBezel;
        const mag = t * t; // 二次衰减模拟玻璃倒角透镜折射
        const nx = dx / distToSpine;
        const ny = dy / distToSpine;
        data[idx] = Math.min(255, Math.max(0, Math.round(128 + nx * mag * 127)));
        data[idx + 1] = Math.min(255, Math.max(0, Math.round(128 + ny * mag * 127)));
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}
