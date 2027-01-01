// 胶囊弧面位移贴图生成器：为液态玻璃液滴生成边缘法线折射 PNG DataURL。

/**
 * 使用离屏 <canvas> 生成与激活态液滴像素尺寸一致的胶囊弧面位移贴图。
 * - 中心核心区保持中性灰 RGB(128, 128, 128)，保证图标与文字清晰无畸变
 * - 仅在边缘 bezel 宽度内按二次曲线写入向内取样的 X(R) / Y(G) 偏移，模拟凸透镜边缘弧面弯曲
 *
 * @param {number} width 激活态液滴宽度（px）
 * @param {number} height 激活态液滴高度（px）
 * @param {number} [bezel=12] 边缘弧面折射带宽度（px）
 * @returns {string} PNG DataURL
 */
export function buildDropletDisplacementMap(width, height, bezel = 12) {
  if (typeof document === 'undefined') return '';
  const w = Math.max(24, Math.round(width));
  const h = Math.max(24, Math.round(height));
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
        const mag = t * t;
        const nx = dx / distToSpine;
        const ny = dy / distToSpine;
        data[idx] = Math.min(255, Math.max(0, Math.round(128 - nx * mag * 127)));
        data[idx + 1] = Math.min(255, Math.max(0, Math.round(128 - ny * mag * 127)));
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}
