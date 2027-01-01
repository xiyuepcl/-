// 零依赖「分迹」应用封面与图标生成器（纯 Node + zlib）
// 主题：星辉蓝 · 液态轨迹（对角多段蓝渐变 + 柔光面积曲线 + 星辉峰值）
// 生成：PWA 图标（4 枚）+ Android 启动图标/自适应前景（15 枚）+ Android 开屏封面（11 枚）
// 运行：node scripts/gen-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUB_DIR = join(ROOT, 'public');
const RES_DIR = join(ROOT, 'android', 'app', 'src', 'main', 'res');

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgba) {
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function savePNG(path, w, h, rgba) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, encodePNG(w, h, rgba));
}

// ---------- 数学与几何工具 ----------
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function cubicAt(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  return [
    uu * u * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + tt * t * p3[0],
    uu * u * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + tt * t * p3[1],
  ];
}

// 预采样平滑上升轨迹（三段三次贝塞尔）
const CURVE_SEGS = [
  [[0.20, 0.69], [0.29, 0.67], [0.35, 0.51], [0.44, 0.52]],
  [[0.44, 0.52], [0.51, 0.53], [0.53, 0.60], [0.60, 0.56]],
  [[0.60, 0.56], [0.68, 0.51], [0.72, 0.39], [0.78, 0.29]],
];
const TRAIL_PTS = [];
for (let s = 0; s < CURVE_SEGS.length; s++) {
  const [p0, p1, p2, p3] = CURVE_SEGS[s];
  const steps = 28;
  for (let i = s === 0 ? 0 : 1; i <= steps; i++) {
    TRAIL_PTS.push(cubicAt(p0, p1, p2, p3, i / steps));
  }
}

const TRAIL_START = [0.20, 0.69];
const TRAIL_MID = [0.44, 0.52];
const TRAIL_PEAK = [0.78, 0.29];
const BASELINE_Y = 0.78;
const STROKE_HALF = 0.034;

// 预构建 X -> Y 单调查找表用于高效填充面积带
const AREA_LUT_SIZE = 512;
const AREA_Y_LUT = new Float32Array(AREA_LUT_SIZE + 1);
const X_MIN = TRAIL_START[0];
const X_MAX = TRAIL_PEAK[0];
{
  let idx = 0;
  for (let i = 0; i <= AREA_LUT_SIZE; i++) {
    const x = X_MIN + ((X_MAX - X_MIN) * i) / AREA_LUT_SIZE;
    while (idx < TRAIL_PTS.length - 2 && TRAIL_PTS[idx + 1][0] < x) idx++;
    const a = TRAIL_PTS[idx];
    const b = TRAIL_PTS[idx + 1];
    const t = b[0] === a[0] ? 0 : clamp01((x - a[0]) / (b[0] - a[0]));
    AREA_Y_LUT[i] = lerp(a[1], b[1], t);
  }
}

function getAreaY(x) {
  if (x < X_MIN || x > X_MAX) return null;
  const f = ((x - X_MIN) / (X_MAX - X_MIN)) * AREA_LUT_SIZE;
  const i = Math.min(AREA_LUT_SIZE - 1, Math.floor(f));
  return lerp(AREA_Y_LUT[i], AREA_Y_LUT[i + 1], f - i);
}

function distToTrail(px, py) {
  let minD2 = Infinity;
  for (let i = 0; i < TRAIL_PTS.length - 1; i++) {
    const a = TRAIL_PTS[i];
    const b = TRAIL_PTS[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - a[0]) * dx + (py - a[1]) * dy) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = a[0] + dx * t - px;
    const cy = a[1] + dy * t - py;
    const d2 = cx * cx + cy * cy;
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

// 圆角矩形 / 圆形 SDF（负值在内部）
function sdfRoundRect(x, y, r) {
  if (r <= 0) return Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) - 0.5;
  const qx = Math.abs(x - 0.5) - (0.5 - r);
  const qy = Math.abs(y - 0.5) - (0.5 - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

// 4 角星辉 SDF：超椭圆星形（|x|^p + |y|^p <= R^p，p≈0.44 呈现修长锋利的 ✦ 闪耀星芒）
function sparkleCoverage(dx, dy, outerR, _innerR, aa) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax > outerR + aa || ay > outerR + aa) return 0;
  // 旋转/归一化到 [0, 1] 并计算平滑梯度距离，避免中心与尖角抗锯齿失真
  const p = 0.44;
  const invR = 1 / outerR;
  const u = Math.max(ax * invR, 1e-6);
  const v = Math.max(ay * invR, 1e-6);
  const f = Math.pow(u, p) + Math.pow(v, p) - 1;
  // 用数值梯度估算欧氏 SDF 距离
  const du = p * Math.pow(u, p - 1) * invR;
  const dv = p * Math.pow(v, p - 1) * invR;
  const gradLen = Math.hypot(du, dv);
  const sdf = gradLen > 1e-6 ? f / gradLen : f * outerR;
  return 1 - smoothstep(-aa, aa, sdf);
}

// 预乘 RGBA 混合（把 [r,g,b,a] 叠到累加器 [R,G,B,A] 上，a ∈ [0,1]）
function blendOver(dst, r, g, b, a) {
  if (a <= 0.0005) return;
  const sa = clamp01(a);
  const da = dst[3];
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  dst[0] = (r * sa + dst[0] * da * (1 - sa)) / outA;
  dst[1] = (g * sa + dst[1] * da * (1 - sa)) / outA;
  dst[2] = (b * sa + dst[2] * da * (1 - sa)) / outA;
  dst[3] = outA;
}

// 多段对角渐变：#38BDF8 (0) -> #2563EB (0.52) -> #1E3A8A (1)
const BG_S0 = [0x38, 0xbd, 0xf8];
const BG_S1 = [0x25, 0x63, 0xeb];
const BG_S2 = [0x1e, 0x3a, 0x8a];

function sampleIconBackground(x, y) {
  const t = clamp01((x + y) * 0.5);
  let r, g, b;
  if (t <= 0.52) {
    const u = t / 0.52;
    r = lerp(BG_S0[0], BG_S1[0], u);
    g = lerp(BG_S0[1], BG_S1[1], u);
    b = lerp(BG_S0[2], BG_S1[2], u);
  } else {
    const u = (t - 0.52) / 0.48;
    r = lerp(BG_S1[0], BG_S2[0], u);
    g = lerp(BG_S1[1], BG_S2[1], u);
    b = lerp(BG_S1[2], BG_S2[2], u);
  }

  // 左上柔光辉晕（#BAE6FD）
  const dTL = Math.hypot(x - 0.22, y - 0.16);
  const gTL = Math.pow(clamp01(1 - dTL / 0.58), 2.1) * 0.34;
  r = lerp(r, 0xba, gTL);
  g = lerp(g, 0xe6, gTL);
  b = lerp(b, 0xfd, gTL);

  // 右下靛蓝微光（#6366F1）
  const dBR = Math.hypot(x - 0.84, y - 0.86);
  const gBR = Math.pow(clamp01(1 - dBR / 0.55), 2.0) * 0.28;
  r = lerp(r, 0x63, gBR);
  g = lerp(g, 0x66, gBR);
  b = lerp(b, 0xf1, gBR);

  // 3 条极细水平精密刻度线（rgba(255,255,255,0.085)）
  if (x >= 0.14 && x <= 0.86) {
    const lineHalf = 0.0042;
    for (const ly of [0.34, 0.52, 0.70]) {
      const dl = Math.abs(y - ly);
      if (dl < lineHalf * 2.2) {
        const edgeFade = smoothstep(0.14, 0.22, x) * (1 - smoothstep(0.78, 0.86, x));
        const cov = (1 - smoothstep(0, lineHalf * 1.9, dl)) * 0.085 * edgeFade;
        r = lerp(r, 255, cov);
        g = lerp(g, 255, cov);
        b = lerp(b, 255, cov);
      }
    }
  }

  return [r, g, b];
}

// 在标准化前景坐标 (ux, uy) ∈ [0,1]^2 上绘制徽标主体（含柔光面积带、阴影、曲线、节点与峰值星辉）
function compositeEmblem(dst, ux, uy, aa) {
  // 1. 曲线下方柔光渐隐面积带（#E0F2FE -> transparent，左右两端柔和羽化避免硬切边）
  const ay = getAreaY(ux);
  if (ay !== null && uy >= ay - aa && uy <= BASELINE_Y + aa) {
    const topCov = smoothstep(ay - aa, ay + aa, uy);
    const botCov = 1 - smoothstep(BASELINE_Y - 0.06, BASELINE_Y, uy);
    const vFade = clamp01(1 - (uy - 0.29) / (BASELINE_Y - 0.29));
    const xFade =
      smoothstep(X_MIN - 0.005, X_MIN + 0.07, ux) *
      (1 - smoothstep(X_MAX - 0.09, X_MAX, ux));
    const aArea = topCov * botCov * xFade * (0.02 + 0.34 * Math.pow(vFade, 1.45));
    blendOver(dst, 0xe0, 0xf2, 0xfe, aArea);
  }

  // 2. 曲线柔和投影（#0F172A，下移 +0.026）
  const dShadow = distToTrail(ux, uy - 0.026);
  const shCov = Math.pow(clamp01(1 - dShadow / (STROKE_HALF + 0.062)), 1.9) * 0.23;
  blendOver(dst, 0x0f, 0x17, 0x2a, shCov);

  // 3. 峰值星辉外圈柔光晕
  const dPeak = Math.hypot(ux - TRAIL_PEAK[0], uy - TRAIL_PEAK[1]);
  const haloCov = Math.pow(clamp01(1 - dPeak / 0.175), 2.1) * 0.48;
  blendOver(dst, 0xff, 0xff, 0xff, haloCov);

  // 4. 白色平滑轨迹曲线
  const dTrail = distToTrail(ux, uy);
  const curveCov = 1 - smoothstep(STROKE_HALF - aa, STROKE_HALF + aa, dTrail);
  blendOver(dst, 255, 255, 255, curveCov);

  // 5. 起点节点（白环 + 钴蓝实芯）
  const dStart = Math.hypot(ux - TRAIL_START[0], uy - TRAIL_START[1]);
  const startOuter = 1 - smoothstep(0.046 - aa, 0.046 + aa, dStart);
  blendOver(dst, 255, 255, 255, startOuter);
  const startInner = 1 - smoothstep(0.021 - aa, 0.021 + aa, dStart);
  blendOver(dst, 0x25, 0x63, 0xeb, startInner);

  // 6. 中段节点（白环 + 天蓝实芯）
  const dMid = Math.hypot(ux - TRAIL_MID[0], uy - TRAIL_MID[1]);
  const midOuter = 1 - smoothstep(0.038 - aa, 0.038 + aa, dMid);
  blendOver(dst, 255, 255, 255, midOuter);
  const midInner = 1 - smoothstep(0.016 - aa, 0.016 + aa, dMid);
  blendOver(dst, 0x38, 0xbd, 0xf8, midInner);

  // 7. 峰值锋利 4 角星辉 ✦ + 柔和发光核心
  const starSh = sparkleCoverage(ux - TRAIL_PEAK[0], uy - TRAIL_PEAK[1] - 0.018, 0.132, 0, aa * 1.4);
  blendOver(dst, 0x0f, 0x17, 0x2a, starSh * 0.20);
  const starCov = sparkleCoverage(ux - TRAIL_PEAK[0], uy - TRAIL_PEAK[1], 0.128, 0, aa * 1.0);
  blendOver(dst, 255, 255, 255, starCov);
  const starCore = 1 - smoothstep(0.020 - aa, 0.020 + aa, dPeak);
  blendOver(dst, 255, 255, 255, starCore);
}

/**
 * 渲染图标 RGBA Buffer（使用解析 AA + 适度超采样）
 * @param {object} opts
 * @param {number} opts.size 输出像素边长
 * @param {number} opts.radius 圆角比例（0=直角满版，0.22=squircle，0.5=纯圆）
 * @param {boolean} [opts.transparentBg=false] 透明背景（Android 自适应前景层）
 * @param {number} [opts.emblemScale=1] 主体缩放比例
 * @param {boolean} [opts.bevel=false] 是否叠加极细顶部玻璃高光内描边
 */
function renderIcon({ size, radius, transparentBg = false, emblemScale = 1, bevel = false }) {
  const buf = Buffer.alloc(size * size * 4);
  const ss = size <= 192 ? 3 : 2;
  const invSize = 1 / size;
  const aaBase = 1.15 / (size * emblemScale);
  const invScale = 1 / emblemScale;
  const pxAa = 1.1 / size;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let sumR = 0, sumG = 0, sumB = 0, sumA = 0;
      for (let sy = 0; sy < ss; sy++) {
        const y = (py + (sy + 0.5) / ss) * invSize;
        for (let sx = 0; sx < ss; sx++) {
          const x = (px + (sx + 0.5) / ss) * invSize;
          const dst = [0, 0, 0, 0];

          if (!transparentBg) {
            const sdf = sdfRoundRect(x, y, radius);
            const mask = radius > 0 ? 1 - smoothstep(-pxAa * 0.7, pxAa * 0.7, sdf) : 1;
            if (mask <= 0.001) continue;

            const [br, bg, bb] = sampleIconBackground(x, y);
            dst[0] = br;
            dst[1] = bg;
            dst[2] = bb;
            dst[3] = mask;

            // 主体
            const ux = (x - 0.5) * invScale + 0.5;
            const uy = (y - 0.5) * invScale + 0.5;
            const emb = [0, 0, 0, 0];
            compositeEmblem(emb, ux, uy, aaBase);
            // 用底色裁剪主体alpha，确保圆角外绝不溢出
            blendOver(dst, emb[0], emb[1], emb[2], emb[3]);
            dst[3] = mask;

            // 顶部极细液态玻璃高光内描边
            if (bevel && radius > 0) {
              const innerDist = -sdf;
              const ringW = Math.max(0.004, 1.8 / size);
              if (innerDist >= 0 && innerDist <= ringW * 2.2) {
                const topFactor = clamp01(1 - y * 1.15);
                const ringCov = (1 - smoothstep(0, ringW * 1.8, Math.abs(innerDist - ringW * 0.5))) * (0.08 + 0.36 * topFactor);
                blendOver(dst, 255, 255, 255, ringCov);
                dst[3] = mask;
              }
            }
          } else {
            const ux = (x - 0.5) * invScale + 0.5;
            const uy = (y - 0.5) * invScale + 0.5;
            if (ux >= -0.05 && ux <= 1.05 && uy >= -0.05 && uy <= 1.05) {
              compositeEmblem(dst, ux, uy, aaBase);
            }
          }

          const a = dst[3];
          sumR += dst[0] * a;
          sumG += dst[1] * a;
          sumB += dst[2] * a;
          sumA += a;
        }
      }

      const n = ss * ss;
      const outA = sumA / n;
      const o = (py * size + px) * 4;
      if (outA > 0.001) {
        buf[o] = Math.round(clamp01(sumR / sumA / 255) * 255);
        buf[o + 1] = Math.round(clamp01(sumG / sumA / 255) * 255);
        buf[o + 2] = Math.round(clamp01(sumB / sumA / 255) * 255);
        buf[o + 3] = Math.round(clamp01(outA) * 255);
      }
    }
  }
  return buf;
}

/**
 * 渲染 Android 开屏封面 PNG（浅色底 #F7F8FA + 柔光氛围 + 轻波趋势线 + 居中新徽标与弥散阴影）
 */
function renderSplash(w, h) {
  const isPort = h >= w;
  const minDim = Math.min(w, h);
  const badgeSize = Math.max(72, Math.round(minDim * 0.27));
  const badge = renderIcon({
    size: badgeSize,
    radius: 0.23,
    transparentBg: false,
    emblemScale: 1,
    bevel: true,
  });

  const cx = w * 0.5;
  const cy = h * (isPort ? 0.45 : 0.48);
  const half = badgeSize * 0.5;
  const bx0 = Math.round(cx - half);
  const by0 = Math.round(cy - half);

  // 预计算底部两条极淡氛围趋势曲线 Y
  const wave1 = new Float32Array(w);
  const wave2 = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const t = x / w;
    wave1[x] = h * (0.88 - 0.14 * Math.pow(t, 1.35) + 0.025 * Math.sin(t * Math.PI * 2.2));
    wave2[x] = h * (0.93 - 0.10 * Math.pow(t, 1.25) - 0.02 * Math.sin(t * Math.PI * 2.6 + 0.8));
  }
  const strokeW = Math.max(1.4, minDim * 0.0028);

  const buf = Buffer.alloc(w * h * 4);
  const shCy = cy + badgeSize * 0.14;
  const shRx = badgeSize * 0.56;
  const shRy = badgeSize * 0.52;
  const ringR = badgeSize * 0.57;

  for (let y = 0; y < h; y++) {
    const yn = y / h;
    for (let x = 0; x < w; x++) {
      const xn = x / w;

      // 基底 #F7F8FA
      let r = 0xf7;
      let g = 0xf8;
      let b = 0xfa;

      // 右上天蓝氛围光晕（10%）
      const dTR = Math.hypot((xn - 0.86) * (w / minDim), (yn - 0.12) * (h / minDim));
      const gTR = Math.pow(clamp01(1 - dTR / 0.85), 2.1) * 0.11;
      r = lerp(r, 0x38, gTR);
      g = lerp(g, 0xbd, gTR);
      b = lerp(b, 0xf8, gTR);

      // 左下靛蓝氛围光晕（7%）
      const dBL = Math.hypot((xn - 0.14) * (w / minDim), (yn - 0.88) * (h / minDim));
      const gBL = Math.pow(clamp01(1 - dBL / 0.80), 2.1) * 0.075;
      r = lerp(r, 0x63, gBL);
      g = lerp(g, 0x66, gBL);
      b = lerp(b, 0xf1, gBL);

      // 底部极淡趋势线装饰
      const dw1 = Math.abs(y - wave1[x]);
      if (dw1 < strokeW * 2.4) {
        const c1 = (1 - smoothstep(0, strokeW * 2, dw1)) * 0.055;
        r = lerp(r, 0x25, c1);
        g = lerp(g, 0x63, c1);
        b = lerp(b, 0xeb, c1);
      }
      const dw2 = Math.abs(y - wave2[x]);
      if (dw2 < strokeW * 2.4) {
        const c2 = (1 - smoothstep(0, strokeW * 2, dw2)) * 0.045;
        r = lerp(r, 0x38, c2);
        g = lerp(g, 0xbd, c2);
        b = lerp(b, 0xf8, c2);
      }

      // 徽标外柔白光环
      const dCenter = Math.hypot(x - cx, y - cy);
      if (dCenter < ringR * 1.12) {
        const aura = Math.pow(clamp01(1 - dCenter / (ringR * 1.12)), 1.6) * 0.65;
        r = lerp(r, 255, aura);
        g = lerp(g, 255, aura);
        b = lerp(b, 255, aura);
      }

      // 徽标弥散钴蓝投影
      const dxSh = (x - cx) / shRx;
      const dySh = (y - shCy) / shRy;
      const dSh = Math.hypot(dxSh, dySh);
      if (dSh < 1.38) {
        const sh = Math.pow(clamp01(1 - dSh / 1.38), 2.3) * 0.20;
        r = lerp(r, 0x1d, sh);
        g = lerp(g, 0x4e, sh);
        b = lerp(b, 0xd8, sh);
      }

      // 合成居中圆角徽标
      const lx = x - bx0;
      const ly = y - by0;
      if (lx >= 0 && lx < badgeSize && ly >= 0 && ly < badgeSize) {
        const bo = (ly * badgeSize + lx) * 4;
        const ba = badge[bo + 3] / 255;
        if (ba > 0) {
          r = lerp(r, badge[bo], ba);
          g = lerp(g, badge[bo + 1], ba);
          b = lerp(b, badge[bo + 2], ba);
        }
      }

      const o = (y * w + x) * 4;
      buf[o] = Math.round(clamp01(r / 255) * 255);
      buf[o + 1] = Math.round(clamp01(g / 255) * 255);
      buf[o + 2] = Math.round(clamp01(b / 255) * 255);
      buf[o + 3] = 255;
    }
  }
  return buf;
}

const t0 = Date.now();
let count = 0;

// 1. PWA 图标（4 枚）
const pwaJobs = [
  ['pwa-192.png', 192, 0.22, 1.0, true],
  ['pwa-512.png', 512, 0.22, 1.0, true],
  ['pwa-maskable-512.png', 512, 0, 0.78, false],
  ['apple-touch-icon.png', 180, 0, 0.96, false],
];
for (const [name, size, radius, emblemScale, bevel] of pwaJobs) {
  savePNG(join(PUB_DIR, name), size, size, renderIcon({ size, radius, emblemScale, bevel }));
  count++;
  console.log('✓ public/' + name);
}

// 2. Android 启动图标与自适应前景（15 枚）
const mipmaps = [
  ['mipmap-mdpi', 48, 108],
  ['mipmap-hdpi', 72, 162],
  ['mipmap-xhdpi', 96, 216],
  ['mipmap-xxhdpi', 144, 324],
  ['mipmap-xxxhdpi', 192, 432],
];
for (const [dir, iconSize, fgSize] of mipmaps) {
  savePNG(
    join(RES_DIR, dir, 'ic_launcher.png'),
    iconSize,
    iconSize,
    renderIcon({ size: iconSize, radius: 0.22, emblemScale: 1.0, bevel: true }),
  );
  savePNG(
    join(RES_DIR, dir, 'ic_launcher_round.png'),
    iconSize,
    iconSize,
    renderIcon({ size: iconSize, radius: 0.5, emblemScale: 0.92, bevel: true }),
  );
  // Android 自适应安全区为 66/108 ≈ 0.611，主体缩放至 0.62 确保任意桌面蒙版不裁切
  savePNG(
    join(RES_DIR, dir, 'ic_launcher_foreground.png'),
    fgSize,
    fgSize,
    renderIcon({ size: fgSize, radius: 0, transparentBg: true, emblemScale: 0.62, bevel: false }),
  );
  count += 3;
  console.log(`✓ android/res/${dir} (launcher, round, foreground)`);
}

// 3. Android 开屏封面（11 枚，严格对齐现有尺寸）
const splashes = [
  ['drawable', 480, 320],
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
];
for (const [dir, w, h] of splashes) {
  savePNG(join(RES_DIR, dir, 'splash.png'), w, h, renderSplash(w, h));
  count++;
  console.log(`✓ android/res/${dir}/splash.png (${w}x${h})`);
}

console.log(`\n🎉 已生成 ${count} 张封面与图标资源，耗时 ${((Date.now() - t0) / 1000).toFixed(2)}s`);
