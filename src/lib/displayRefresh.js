// 显示刷新率原生桥接、动态档位构建与按需短时实测 FPS 采样工具。
// 浏览器端严禁使用 JS 跳帧伪造低刷新率（避免 3:2 抽帧抖动）。
import { DEFAULT_REFRESH_RATE_MODE, REFRESH_RATE_MODE_KEYS } from '../store/defaults';

const EMPTY_INFO = Object.freeze({
  native: false,
  supportedRates: [],
  maxRate: null,
  currentRate: null,
  savedMode: null,
  effectiveMode: null,
  effectiveRate: null,
  sdkInt: null,
});

function sanitizeMode(mode) {
  if (typeof mode === 'number' && Number.isFinite(mode)) {
    const s = String(Math.round(mode));
    return REFRESH_RATE_MODE_KEYS.includes(s) ? s : DEFAULT_REFRESH_RATE_MODE;
  }
  if (typeof mode === 'string') {
    const s = mode.trim();
    return REFRESH_RATE_MODE_KEYS.includes(s) ? s : DEFAULT_REFRESH_RATE_MODE;
  }
  return DEFAULT_REFRESH_RATE_MODE;
}

function normalizeDisplayInfo(raw) {
  if (!raw) return { ...EMPTY_INFO };
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { ...EMPTY_INFO };
    }
  }
  if (!obj || typeof obj !== 'object' || obj.native !== true) {
    return { ...EMPTY_INFO };
  }

  const rateSet = new Set();
  if (Array.isArray(obj.supportedRates)) {
    for (const r of obj.supportedRates) {
      const n = Math.round(Number(r));
      if (Number.isFinite(n) && n >= 45 && n <= 480) {
        rateSet.add(n);
      }
    }
  }
  const supportedRates = Array.from(rateSet).sort((a, b) => a - b);
  const rawMax = Math.round(Number(obj.maxRate));
  const maxRate =
    Number.isFinite(rawMax) && rawMax >= 45
      ? rawMax
      : supportedRates.length > 0
        ? supportedRates[supportedRates.length - 1]
        : 60;
  const rawCur = Math.round(Number(obj.currentRate));
  const currentRate = Number.isFinite(rawCur) && rawCur >= 1 ? rawCur : null;
  const rawEffRate = Math.round(Number(obj.effectiveRate));
  const effectiveRate = Number.isFinite(rawEffRate) && rawEffRate >= 1 ? rawEffRate : currentRate;
  const rawSdk = Math.round(Number(obj.sdkInt));
  const sdkInt = Number.isFinite(rawSdk) && rawSdk > 0 ? rawSdk : null;

  return {
    native: true,
    supportedRates,
    maxRate,
    currentRate,
    savedMode: typeof obj.savedMode === 'string' && obj.savedMode ? obj.savedMode : null,
    effectiveMode: typeof obj.effectiveMode === 'string' && obj.effectiveMode ? obj.effectiveMode : null,
    effectiveRate,
    sdkInt,
  };
}

/** 读取当前硬件显示刷新率信息（仅安卓原生 WebView 注入 window.AndroidDisplay 时返回 native: true） */
export function getDisplayInfo() {
  if (typeof window === 'undefined') return { ...EMPTY_INFO };
  try {
    const bridge = window.AndroidDisplay;
    if (bridge && typeof bridge.getDisplayInfo === 'function') {
      return normalizeDisplayInfo(bridge.getDisplayInfo());
    }
  } catch {
    /* 非安卓 WebView 或桥接异常安全降级 */
  }
  return { ...EMPTY_INFO };
}

/** 向安卓原生层应用目标刷新率档位；浏览器端静默 no-op，绝不做 JS 伪跳帧 */
export function applyNativeRefreshRateMode(mode) {
  const safeMode = sanitizeMode(mode);
  if (typeof window === 'undefined') return { ...EMPTY_INFO };
  try {
    const bridge = window.AndroidDisplay;
    if (bridge && typeof bridge.setRefreshRateMode === 'function') {
      const res = bridge.setRefreshRateMode(safeMode);
      return normalizeDisplayInfo(res);
    }
  } catch {
    /* 非安卓 WebView 或桥接异常安全降级 */
  }
  return getDisplayInfo();
}

/**
 * 动态构建刷新率选项列表：
 * - 安卓原生端：严守真实 supportedRates，不造假档、不重复（跟随系统 + 严格低于 maxRate 的真实离散档 + 最高（maxRateHz））
 * - 浏览器端：展示常见档位偏好（跟随系统 / 60Hz / 90Hz / 120Hz / 最高帧率），用于跨端保存与备份
 */
export function buildRefreshRateOptions(displayInfo) {
  if (displayInfo?.native === true) {
    const rateSet = new Set();
    if (Array.isArray(displayInfo.supportedRates)) {
      for (const r of displayInfo.supportedRates) {
        const n = Math.round(Number(r));
        if (Number.isFinite(n) && n >= 45 && n <= 480) {
          rateSet.add(n);
        }
      }
    }
    const sorted = Array.from(rateSet).sort((a, b) => a - b);
    const rawMax = Math.round(Number(displayInfo.maxRate));
    const maxRate =
      Number.isFinite(rawMax) && rawMax >= 45
        ? rawMax
        : sorted.length > 0
          ? sorted[sorted.length - 1]
          : 60;

    const options = [{ value: 'auto', key: 'auto', label: '跟随系统' }];
    for (const r of sorted) {
      if (r < maxRate && REFRESH_RATE_MODE_KEYS.includes(String(r))) {
        options.push({ value: String(r), key: String(r), label: `${r}Hz` });
      }
    }
    options.push({ value: 'max', key: 'max', label: `最高（${maxRate}Hz）` });
    return options;
  }

  return [
    { value: 'auto', key: 'auto', label: '跟随系统' },
    { value: '60', key: '60', label: '60Hz' },
    { value: '90', key: '90', label: '90Hz' },
    { value: '120', key: '120', label: '120Hz' },
    { value: 'max', key: 'max', label: '最高帧率' },
  ];
}

/**
 * 校验跨设备备份载入的离散刷新率档位是否在当前硬件上存在；
 * 缺档时按就近原则（平距偏向更高刷新率）返回回退目标。
 */
export function resolveRefreshRateFallback(selectedMode, displayInfo) {
  if (
    !displayInfo?.native ||
    !selectedMode ||
    selectedMode === 'max' ||
    selectedMode === 'auto'
  ) {
    return { missing: false, matchedMax: false };
  }

  const req = Number(selectedMode);
  if (!Number.isFinite(req) || req <= 0) {
    return { missing: false, matchedMax: false };
  }

  const rates = Array.isArray(displayInfo.supportedRates) ? displayInfo.supportedRates : [];
  const maxRate = displayInfo.maxRate || (rates.length > 0 ? rates[rates.length - 1] : null);

  if (maxRate && Math.abs(maxRate - req) <= 1.5) {
    return { missing: false, matchedMax: true, requestedRate: req };
  }

  if (rates.some((r) => Math.abs(r - req) <= 1.5)) {
    return { missing: false, matchedMax: false, requestedRate: req };
  }

  let fallbackRate = displayInfo.effectiveRate || maxRate || 60;
  if (rates.length > 0) {
    let best = rates[0];
    let bestDiff = Math.abs(best - req);
    for (let i = 1; i < rates.length; i += 1) {
      const r = rates[i];
      const diff = Math.abs(r - req);
      if (diff < bestDiff || (Math.abs(diff - bestDiff) < 0.01 && r > best)) {
        best = r;
        bestDiff = diff;
      }
    }
    fallbackRate = best;
  }

  return {
    missing: true,
    matchedMax: false,
    requestedRate: req,
    fallbackRate,
  };
}

function median(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * 按需单次短时采样当前页面实测 FPS（基于帧间隔中位数抗偶发抖动）。
 * 结束、取消或页面切至后台时立即 cancelAnimationFrame，平时零常驻循环。
 */
export function measureFpsOnce({ durationMs = 900, warmupFrames = 2, signal } = {}) {
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') {
    return Promise.resolve(null);
  }
  if (signal?.aborted) {
    return Promise.resolve(null);
  }
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let rafId = 0;
    let done = false;
    let startTs = 0;
    let lastTs = 0;
    let frameCount = 0;
    const deltas = [];
    const hardCapMs = durationMs + 400;

    const cleanup = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      signal?.removeEventListener('abort', onAbort);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };

    const finish = (value) => {
      if (done) return;
      done = true;
      cleanup();
      resolve(value);
    };

    const onAbort = () => finish(null);
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        finish(null);
      }
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    const tick = (now) => {
      rafId = 0;
      if (done) return;
      if (signal?.aborted) {
        finish(null);
        return;
      }

      if (frameCount === 0) {
        startTs = now;
        lastTs = now;
      } else {
        const dt = now - lastTs;
        lastTs = now;
        if (frameCount > warmupFrames && dt > 0 && dt <= 250) {
          deltas.push(dt);
        }
      }
      frameCount += 1;

      const elapsed = now - startTs;
      if ((elapsed >= durationMs && deltas.length >= 5) || elapsed >= hardCapMs) {
        if (!deltas.length) {
          finish(null);
          return;
        }
        const med = median(deltas);
        const fps = med > 0 ? Math.min(480, Math.max(1, Math.round(1000 / med))) : null;
        finish(fps);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}
