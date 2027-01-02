// 斯涅尔定律弯月面位移贴图生成器：为酷安级真·液态玻璃液滴生成高精度凸面弧面法线折射贴图。

const DEFAULT_IOR = 1.5;
const PROFILE_EXPONENT = 2.45;
const PROFILE_EDGE_SCALE = 0.9;
const MAX_CHANNEL_AMP = 124; // 避开 8-bit 0/255 硬截断与双线性采样边缘锯齿

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function rawSnellDeflection(u, ior) {
  const ue = clamp(u, 0, 1) * PROFILE_EDGE_SCALE;
  if (ue <= 1e-6) return 0;
  const up = Math.pow(ue, PROFILE_EXPONENT);
  const oneMinus = Math.max(1e-5, 1 - up);
  // 超椭圆穹顶剖面斜率 s(u) = d(1 - (1 - u^p)^(1/p))/du = u^(p-1) * (1 - u^p)^(1/p - 1)
  const slope = Math.pow(ue, PROFILE_EXPONENT - 1) * Math.pow(oneMinus, 1 / PROFILE_EXPONENT - 1);
  const theta1 = Math.atan(slope);
  const sinT2 = clamp(Math.sin(theta1) / ior, -1, 1);
  const theta2 = Math.asin(sinT2);
  const delta = theta1 - theta2;
  return Math.tan(Math.max(0, delta));
}

const NORM_DENOM_CACHE = new Map();
function getNormDenom(ior) {
  let d = NORM_DENOM_CACHE.get(ior);
  if (!d) {
    d = rawSnellDeflection(1, ior) || 1;
    NORM_DENOM_CACHE.set(ior, d);
  }
  return d;
}

/**
 * 计算距胶囊边界 distFromEdge 处的归一化斯涅尔定律弯月面位移强度 [0, 1]：
 * - 中心核心区（distFromEdge >= safeBezel）严格返回 0，保证 ~52–58% 清晰无畸变阅读区
 * - 边缘弯月面折射带内呈陡峭平滑的凸水晶折射曲线，外缘 1px 安全钳制防采样锯齿
 */
export function computeMeniscusDisplacement(distFromEdge, safeBezel, ior = DEFAULT_IOR) {
  if (!Number.isFinite(distFromEdge) || !Number.isFinite(safeBezel) || safeBezel <= 0) return 0;
  if (distFromEdge >= safeBezel) return 0;
  const clampedEdge = Math.max(0, distFromEdge);
  const u = clamp((safeBezel - clampedEdge) / safeBezel, 0, 1);
  const norm = rawSnellDeflection(u, ior) / getNormDenom(ior);
  const maxMag = 0.97;
  return clamp(norm * maxMag, 0, maxMag);
}

/**
 * 运行时探测当前内核是否支持 Chromium backdrop-filter: url(#svg)。
 * Safari / Firefox 平滑降级为轻透高光 + 极微 blur，绝不黑屏或消失。
 */
export function supportsSvgBackdropFilter() {
  if (typeof window === 'undefined' || typeof CSS === 'undefined' || typeof CSS.supports !== 'function') {
    return false;
  }
  try {
    const cssOk =
      CSS.supports('backdrop-filter', 'url(#dock-backdrop-refract)') ||
      CSS.supports('-webkit-backdrop-filter', 'url(#dock-backdrop-refract)');
    if (!cssOk) return false;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    // Firefox / Safari 对 CSS backdrop-filter 引用 SVG 滤镜存在兼容性限制，仅在 Blink/Chromium 启用
    if (/Firefox\//i.test(ua)) return false;
    if (/Safari\//i.test(ua) && !/(Chrome|Chromium|Edg|OPR|Android|wv)/i.test(ua)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * 使用离屏 <canvas> 生成 2x 超采样斯涅尔定律弯月面位移贴图 PNG DataURL。
 * - 默认 bezel = 15px、oversample = 2（消除斜弧边阶梯锯齿，细腻度翻倍）
 * - 胶囊边界外侧像素保持边缘饱和法线，防止 feImage 双线性插值产生外缘锯齿或透出中性灰
 */
export function buildDropletDisplacementMap(width, height, bezel = 15, oversample = 2) {
  if (typeof document === 'undefined') return '';
  const scale = Math.max(1, Math.min(2, Math.round(oversample) || 1));
  const w = Math.max(32, Math.round(width)) * scale;
  const h = Math.max(32, Math.round(height)) * scale;
  const r = h / 2;
  const x0 = r;
  const x1 = Math.max(r, w - r);
  const cy = h / 2;
  const safeBezel = Math.max(1, Math.min(bezel * scale, r * 0.65));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y += 1) {
    const py = y + 0.5;
    const dy = py - cy;
    for (let x = 0; x < w; x += 1) {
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
        const mag = computeMeniscusDisplacement(distFromEdge, safeBezel, DEFAULT_IOR);
        const nx = dx / distToSpine;
        const ny = dy / distToSpine;
        data[idx] = Math.min(255, Math.max(0, Math.round(128 - nx * mag * MAX_CHANNEL_AMP)));
        data[idx + 1] = Math.min(255, Math.max(0, Math.round(128 - ny * mag * MAX_CHANNEL_AMP)));
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}
