import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { buildDropletDisplacementMap } from '../lib/dropletDisplacement';
import { dispatchScrollTopRequest, subscribeSwipeDock } from '../lib/swipeDockBridge';
import { useUiStore } from '../store/uiStore';

const REGULAR_KEYS = ['dashboard', 'records', 'settings'];
const DOCK_KEYS = ['dashboard', 'records', 'entry', 'settings'];
const DOCK_KEY_SET = new Set(DOCK_KEYS);
const EDGE_RUBBERBAND_DIVISOR = 55;
const EDGE_MAX_OFFSET = 3;
const DROPLET_BEZEL = 10;
const MAX_REFRACT_SCALE = 13;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * 边缘中心点严格钳制：
 * - [minX, maxX] 区间内线性跟手
 * - 超出最左/最右常规 Tab 中心时启用强非线性 tanh 橡皮筋阻尼，硬上限 ±3px
 */
export function clampTargetX(pointerX, minX, maxX) {
  if (pointerX < minX) {
    return minX + Math.tanh((pointerX - minX) / EDGE_RUBBERBAND_DIVISOR) * EDGE_MAX_OFFSET;
  }
  if (pointerX > maxX) {
    return maxX + Math.tanh((pointerX - maxX) / EDGE_RUBBERBAND_DIVISOR) * EDGE_MAX_OFFSET;
  }
  return pointerX;
}

/**
 * 酷安「液态玻璃」Dock 二阶阻尼弹簧物理引擎 + 统一 Pointer Events 手势分流 Hook
 * - 拖拽与动画全程直接操作 DOM style，零 React 重渲染开销
 * - 闲置收敛后自动停止 requestAnimationFrame，零空转耗电
 */
export function useLiquidDockPhysics({ page, navigate, material, motionScale }) {
  const navRef = useRef(null);
  const shellRef = useRef(null);
  const baseContentRef = useRef(null);
  const dropletRef = useRef(null);
  const restBgRef = useRef(null);
  const activeBgRef = useRef(null);
  const refractRef = useRef(null);
  const magnifyRef = useRef(null);
  const cloneRef = useRef(null);
  const rimRef = useRef(null);
  const filterRef = useRef(null);
  const feImageRef = useRef(null);
  const feDispRef = useRef(null);
  const tabRefs = useRef({});
  const entryRef = useRef(null);
  const entryCloneRef = useRef(null);

  const pageRef = useRef(page);
  pageRef.current = page;
  const materialRef = useRef(material);
  materialRef.current = material;
  const motionScaleRef = useRef(motionScale);
  motionScaleRef.current = motionScale;

  const [dockSize, setDockSize] = useState({ w: 0, h: 0 });
  const [activeSize, setActiveSize] = useState({ w: 86, h: 60 });
  const [dropletMapUrl, setDropletMapUrl] = useState('');
  const [swipePreviewPage, setSwipePreviewPage] = useState(null);

  const mapUrlRef = useRef('');
  const activeSizeRef = useRef({ w: 86, h: 60 });
  const mapDimsRef = useRef({ w: 0, h: 0 });

  // 页面横滑期间接管水滴位置、宽度与轻盈亮环（零 React 逐帧重渲染，关闭 SVG 折射保 60fps）
  const swipeOverrideRef = useRef({
    active: false,
    measured: false,
    x: 0,
    width: 66,
    height: 46,
    entryBlend: 0,
    glow: 0,
    previewKey: null,
  });

  // 动态测算的轨道几何信息（由 ResizeObserver 与 useLayoutEffect 实时更新）
  const layoutRef = useRef({
    dockW: 0,
    dockH: 58,
    centers: {},
    slots: {},
    minX: 0,
    maxX: 0,
    restW: 66,
    restH: 46,
    entryW: 54,
    entryH: 40,
    activeW: 86,
    activeH: 60,
    ready: false,
  });

  // 二阶阻尼弹簧物理状态
  const physicsRef = useRef({
    x: 0,
    vx: 0,
    targetX: 0,
    expand: 0,
    vExpand: 0,
    targetExpand: 0,
    stretch: 0,
    vStretch: 0,
    entryBlend: page === 'entry' ? 1 : 0,
    vEntryBlend: 0,
    targetEntryBlend: page === 'entry' ? 1 : 0,
    entryBump: 0,
    vEntryBump: 0,
    entryMergePending: false,
    rafId: 0,
    lastTs: 0,
    initialized: false,
  });

  // 指针交互与脉冲定时器状态
  const pointerRef = useRef({
    active: false,
    dragging: false,
    pointerId: null,
    startClientX: 0,
    startClientY: 0,
    startKey: null,
    pulseStartTs: 0,
    pulseTimer: 0,
    pulseActive: false,
    skipClickTimer: 0,
    ignoreNextClick: false,
  });

  const prevPageRef = useRef(page);

  const clearPulse = useCallback(() => {
    const pt = pointerRef.current;
    if (pt.pulseTimer) {
      clearTimeout(pt.pulseTimer);
      pt.pulseTimer = 0;
    }
    pt.pulseActive = false;
  }, []);

  const getNearestKey = useCallback((x) => {
    const { centers } = layoutRef.current;
    let bestKey = DOCK_KEYS[0];
    let bestDist = Infinity;
    for (const key of DOCK_KEYS) {
      const c = centers[key];
      if (c == null) continue;
      const d = Math.abs(x - c);
      if (d < bestDist) {
        bestDist = d;
        bestKey = key;
      }
    }
    return bestKey;
  }, []);

  // 将当前物理状态 1:1 写入三层 DOM（外壳微扩、液滴形变与放大、反向锁死副本、SVG 折射、底层防重影镂空）
  const applyDom = useCallback(() => {
    const layout = layoutRef.current;
    if (!layout.ready || layout.dockW <= 0 || layout.dockH <= 0) return;

    const p = physicsRef.current;
    const sw = swipeOverrideRef.current;

    if (sw.active) {
      // 横滑轻盈亮环跟手模式：1:1 插值位置与宽度，微膨并亮起轮廓，关闭 SVG 弧面折射保 60fps
      const entryBlend = clamp(sw.entryBlend, 0, 1);
      const glow = clamp(sw.glow, 0, 1);
      const curW = sw.width;
      const curH = sw.height;
      const curLeft = sw.x - curW / 2;
      const curTop = (layout.dockH - curH) / 2;
      const entryFade = clamp(glow / 0.12, 0, 1);
      const dropletOpacity = 1 - entryBlend * (1 - entryFade);

      if (shellRef.current) {
        shellRef.current.style.transform = `scale(${(1 + glow * 0.012).toFixed(4)})`;
      }
      if (dropletRef.current) {
        dropletRef.current.style.width = `${curW.toFixed(2)}px`;
        dropletRef.current.style.height = `${curH.toFixed(2)}px`;
        dropletRef.current.style.transform = `translate3d(${curLeft.toFixed(2)}px, ${curTop.toFixed(2)}px, 0)`;
        dropletRef.current.style.opacity = dropletOpacity.toFixed(3);
      }
      if (restBgRef.current) {
        restBgRef.current.style.opacity = ((1 - glow) * (1 - entryBlend)).toFixed(3);
      }
      if (activeBgRef.current) {
        activeBgRef.current.style.opacity = (glow * 0.88).toFixed(3);
      }
      if (rimRef.current) {
        rimRef.current.style.opacity = (glow * 0.92).toFixed(3);
      }
      if (entryRef.current) {
        entryRef.current.style.transform = '';
      }
      if (entryCloneRef.current) {
        entryCloneRef.current.style.transform = '';
      }
      if (cloneRef.current) {
        cloneRef.current.style.transform = `translate3d(${(-curLeft).toFixed(2)}px, ${(-curTop).toFixed(2)}px, 0)`;
      }
      if (magnifyRef.current) {
        magnifyRef.current.style.transform = `scale(${(1 + glow * 0.035).toFixed(4)})`;
      }
      if (feDispRef.current) {
        feDispRef.current.setAttribute('scale', '0');
      }
      if (refractRef.current) {
        refractRef.current.style.filter = 'none';
      }
      if (baseContentRef.current) {
        if (dropletOpacity >= 0.99 && layout.dockW > 0 && layout.dockH > 0) {
          const cx0 = sw.x - curW / 2;
          const cy0 = layout.dockH / 2 - curH / 2;
          const r = Math.min(curW, curH) / 2;
          const outerX0 = -24;
          const outerY0 = -24;
          const outerX1 = layout.dockW + 24;
          const outerY1 = layout.dockH + 24;
          const rightArcX = cx0 + curW - r;
          const leftArcX = cx0 + r;
          const botY = cy0 + curH;
          baseContentRef.current.style.clipPath = `path(evenodd, "M ${outerX0} ${outerY0} H ${outerX1} V ${outerY1} H ${outerX0} Z M ${leftArcX.toFixed(2)} ${cy0.toFixed(2)} H ${rightArcX.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${rightArcX.toFixed(2)} ${botY.toFixed(2)} H ${leftArcX.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${leftArcX.toFixed(2)} ${cy0.toFixed(2)} Z")`;
        } else {
          baseContentRef.current.style.clipPath = 'none';
        }
      }
      return;
    }

    const expandRaw = clamp(p.expand, 0, 1.06);
    const pUnit = clamp(p.expand, 0, 1);
    const entryBlend = clamp(p.entryBlend, 0, 1);

    // 1. 第一层：Dock 玻璃外壳联动呼吸微扩
    if (shellRef.current) {
      const shellScale = 1 + pUnit * 0.028;
      shellRef.current.style.transform = `scale(${shellScale.toFixed(4)})`;
    }

    // 2. 液滴当前插值尺寸与位置（在蓝色 [ + ] 按钮上动态对齐其实测静止尺寸，常规 Tab 保持 66×46px）
    const curRestW = layout.restW + (layout.entryW - layout.restW) * entryBlend;
    const curRestH = layout.restH + (layout.entryH - layout.restH) * entryBlend;
    const curW = curRestW + (layout.activeW - curRestW) * expandRaw;
    const curH = curRestH + (layout.activeH - curRestH) * expandRaw;
    const curLeft = p.x - curW / 2;
    const curTop = (layout.dockH - curH) / 2;

    const stretch = Math.max(0, p.stretch);
    const velSx = 1 + stretch;
    const velSy = 1 - stretch * 0.45;

    // 缩进 / 融出蓝色 [ + ] 按钮末段平滑消融，避免静止态残留生硬灰边
    const entryFade = clamp(pUnit / 0.12, 0, 1);
    const dropletOpacity = 1 - entryBlend * (1 - entryFade);

    // 3. 第三层外框：液滴定位 + 速度弹性微拉伸
    if (dropletRef.current) {
      dropletRef.current.style.width = `${curW.toFixed(2)}px`;
      dropletRef.current.style.height = `${curH.toFixed(2)}px`;
      dropletRef.current.style.transform = `translate3d(${curLeft.toFixed(2)}px, ${curTop.toFixed(2)}px, 0) scale(${velSx.toFixed(4)}, ${velSy.toFixed(4)})`;
      dropletRef.current.style.opacity = dropletOpacity.toFixed(3);
    }

    // 4. 静止底托 ↔ 激活态水晶玻璃 交叉淡入淡出（目标为 [ + ] 时静止底托同步消隐至 0）
    if (restBgRef.current) {
      restBgRef.current.style.opacity = ((1 - pUnit) * (1 - entryBlend)).toFixed(3);
    }
    if (activeBgRef.current) {
      activeBgRef.current.style.opacity = pUnit.toFixed(3);
    }
    if (rimRef.current) {
      rimRef.current.style.opacity = pUnit.toFixed(3);
    }

    // 蓝色 [ + ] 按钮在液滴汇入瞬间的克制弹性承接反馈（同步作用于底层与副本层）
    const entryTransform =
      Math.abs(p.entryBump) > 0.0004 ? `scale(${(1 + p.entryBump).toFixed(4)})` : '';
    if (entryRef.current) {
      entryRef.current.style.transform = entryTransform;
    }
    if (entryCloneRef.current) {
      entryCloneRef.current.style.transform = entryTransform;
    }

    // 5. 副本层反向位移像素级锁死 + 中心透镜微放大
    if (cloneRef.current) {
      cloneRef.current.style.transform = `translate3d(${(-curLeft).toFixed(2)}px, ${(-curTop).toFixed(2)}px, 0)`;
    }
    if (magnifyRef.current) {
      const magScale = 1 + pUnit * 0.075;
      magnifyRef.current.style.transform = `scale(${magScale.toFixed(4)})`;
    }

    // 6. 动态 SVG 弧面折射（静止态归零/关闭滤镜零开销）
    const useRefract =
      materialRef.current === 'liquid' && Boolean(mapUrlRef.current) && pUnit > 0.005;
    if (useRefract) {
      const wStr = curW.toFixed(2);
      const hStr = curH.toFixed(2);
      if (filterRef.current) {
        filterRef.current.setAttribute('width', wStr);
        filterRef.current.setAttribute('height', hStr);
      }
      if (feImageRef.current) {
        feImageRef.current.setAttribute('width', wStr);
        feImageRef.current.setAttribute('height', hStr);
      }
      if (feDispRef.current) {
        feDispRef.current.setAttribute('scale', (pUnit * MAX_REFRACT_SCALE).toFixed(2));
      }
      if (refractRef.current) {
        refractRef.current.style.filter = 'url(#dock-droplet-refract)';
      }
    } else {
      if (feDispRef.current) {
        feDispRef.current.setAttribute('scale', '0');
      }
      if (refractRef.current) {
        refractRef.current.style.filter = 'none';
      }
    }

    // 7. 第二层防重影镂空：仅在液滴完全不透明时挖孔；末段融进 [ + ] 时提前撤去避免透底与裁切光晕
    if (baseContentRef.current) {
      if (dropletOpacity >= 0.99 && layout.dockW > 0 && layout.dockH > 0) {
        const effW = curW * velSx;
        const effH = curH * velSy;
        const cx0 = p.x - effW / 2;
        const cy0 = layout.dockH / 2 - effH / 2;
        const r = Math.min(effW, effH) / 2;
        const outerX0 = -24;
        const outerY0 = -24;
        const outerX1 = layout.dockW + 24;
        const outerY1 = layout.dockH + 24;
        const rightArcX = cx0 + effW - r;
        const leftArcX = cx0 + r;
        const botY = cy0 + effH;
        baseContentRef.current.style.clipPath = `path(evenodd, "M ${outerX0} ${outerY0} H ${outerX1} V ${outerY1} H ${outerX0} Z M ${leftArcX.toFixed(2)} ${cy0.toFixed(2)} H ${rightArcX.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${rightArcX.toFixed(2)} ${botY.toFixed(2)} H ${leftArcX.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${leftArcX.toFixed(2)} ${cy0.toFixed(2)} Z")`;
      } else {
        baseContentRef.current.style.clipPath = 'none';
      }
    }
  }, []);

  const startLoop = useCallback(() => {
    const p = physicsRef.current;
    if (p.rafId) return;
    p.lastTs = performance.now();

    const step = (now) => {
      const rawDt = Math.min(0.032, Math.max(0.001, (now - p.lastTs) / 1000));
      p.lastTs = now;
      const speedFactor = 1 / clamp(motionScaleRef.current || 1, 0.4, 2);
      const totalDt = rawDt * speedFactor;
      const subSteps = Math.max(1, Math.min(8, Math.ceil(totalDt / 0.016)));
      const dt = totalDt / subSteps;

      const layout = layoutRef.current;
      const pt = pointerRef.current;
      let targetStretch = 0;

      // 子步长防发散积分（增强 0.5x 低帧率下拆成 <=16ms 子步，60fps 1.0x 时仅 1 步，手感 100% 一致）
      for (let s = 0; s < subSteps; s += 1) {
        // X 轴二阶阻尼弹簧
        const kX = pt.dragging ? 640 : 480;
        const dX = pt.dragging ? 42 : 34;
        const aX = (p.targetX - p.x) * kX - p.vx * dX;
        p.vx += aX * dt;
        p.x += p.vx * dt;

        // 高速甩动时再次硬钳制在 [minX - 5, maxX + 5]
        if (layout.ready) {
          const hardMin = layout.minX - EDGE_MAX_OFFSET;
          const hardMax = layout.maxX + EDGE_MAX_OFFSET;
          if (p.x < hardMin) {
            p.x = hardMin;
            if (p.vx < 0) p.vx = 0;
          } else if (p.x > hardMax) {
            p.x = hardMax;
            if (p.vx > 0) p.vx = 0;
          }
        }

        // 扩张度弹簧 (0 -> 1)
        const kE = p.targetExpand > 0.5 ? 520 : 460;
        const dE = p.targetExpand > 0.5 ? 30 : 32;
        const aE = (p.targetExpand - p.expand) * kE - p.vExpand * dE;
        p.vExpand += aE * dt;
        p.expand += p.vExpand * dt;

        // 速度微拉伸弹簧
        targetStretch = pt.dragging
          ? Math.min(Math.abs(p.vx / 60) * 0.002 * 2.2, 0.08)
          : Math.min(Math.abs(p.vx / 60) * 0.002 * 1.4, 0.055);
        const aS = (targetStretch - p.stretch) * 420 - p.vStretch * 28;
        p.vStretch += aS * dt;
        p.stretch += p.vStretch * dt;

        // 目标为 [ + ] 时的静止尺寸与底托融合权重（临界阻尼，无过冲）
        const aB = (p.targetEntryBlend - p.entryBlend) * 620 - p.vEntryBlend * 50;
        p.vEntryBlend += aB * dt;
        p.entryBlend += p.vEntryBlend * dt;

        // 液滴汇入蓝色 [ + ] 按钮瞬间触发一次极克制的弹性落位反馈（scale 1 -> 1.03 -> 1）
        if (
          p.entryMergePending &&
          p.targetEntryBlend > 0.5 &&
          p.targetExpand < 0.5 &&
          p.expand <= 0.22 &&
          layout.centers.entry != null &&
          Math.abs(p.x - layout.centers.entry) < 10
        ) {
          p.entryMergePending = false;
          p.vEntryBump = 1.35;
        }

        const aBump = -p.entryBump * 520 - p.vEntryBump * 28;
        p.vEntryBump += aBump * dt;
        p.entryBump += p.vEntryBump * dt;
      }

      // 有限值安全兜底：防止极端异常数值造成 rAF 死循环
      if (
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.vx) ||
        !Number.isFinite(p.expand) ||
        !Number.isFinite(p.vExpand) ||
        !Number.isFinite(p.stretch) ||
        !Number.isFinite(p.vStretch) ||
        !Number.isFinite(p.entryBlend) ||
        !Number.isFinite(p.vEntryBlend) ||
        !Number.isFinite(p.entryBump) ||
        !Number.isFinite(p.vEntryBump)
      ) {
        p.x = Number.isFinite(p.targetX) ? p.targetX : layout.minX || 0;
        p.vx = 0;
        p.expand = p.targetExpand;
        p.vExpand = 0;
        p.stretch = 0;
        p.vStretch = 0;
        p.entryBlend = p.targetEntryBlend;
        p.vEntryBlend = 0;
        p.entryBump = 0;
        p.vEntryBump = 0;
        p.entryMergePending = false;
        p.rafId = 0;
        applyDom();
        return;
      }

      applyDom();

      const settledX = Math.abs(p.targetX - p.x) < 0.25 && Math.abs(p.vx) < 2;
      const settledE = Math.abs(p.targetExpand - p.expand) < 0.006 && Math.abs(p.vExpand) < 0.03;
      const settledS = Math.abs(targetStretch - p.stretch) < 0.002 && Math.abs(p.vStretch) < 0.02;
      const settledB =
        Math.abs(p.targetEntryBlend - p.entryBlend) < 0.005 && Math.abs(p.vEntryBlend) < 0.03;
      const settledBump = Math.abs(p.entryBump) < 0.0008 && Math.abs(p.vEntryBump) < 0.005;

      if (settledX && settledE && settledS && settledB && settledBump && !pt.active && !pt.pulseActive) {
        p.x = p.targetX;
        p.vx = 0;
        p.expand = p.targetExpand;
        p.vExpand = 0;
        p.stretch = 0;
        p.vStretch = 0;
        p.entryBlend = p.targetEntryBlend;
        p.vEntryBlend = 0;
        p.entryBump = 0;
        p.vEntryBump = 0;
        p.entryMergePending = false;
        p.rafId = 0;
        applyDom();
        return;
      }

      p.rafId = requestAnimationFrame(step);
    };

    p.rafId = requestAnimationFrame(step);
  }, [applyDom]);

  const schedulePulseEnd = useCallback(
    (alreadyElapsedMs = 0) => {
      clearPulse();
      const totalMs = Math.round(190 * clamp(motionScaleRef.current || 1, 0.5, 1.5));
      const remain = Math.max(0, totalMs - alreadyElapsedMs);
      if (remain <= 8) {
        physicsRef.current.targetExpand = 0;
        startLoop();
        return;
      }
      pointerRef.current.pulseActive = true;
      pointerRef.current.pulseTimer = setTimeout(() => {
        pointerRef.current.pulseTimer = 0;
        pointerRef.current.pulseActive = false;
        if (!pointerRef.current.active) {
          physicsRef.current.targetExpand = 0;
          startLoop();
        }
      }, remain);
    },
    [clearPulse, startLoop],
  );

  // 动态测算常规 Tab 中心点与液滴尺寸，并按需生成胶囊弧面位移贴图
  const measureAndSync = useCallback(
    (forceSnap = false) => {
      const navEl = navRef.current;
      if (!navEl) return;
      const navRect = navEl.getBoundingClientRect();
      const dockW = navRect.width;
      const dockH = navRect.height;
      if (dockW < 24 || dockH < 24) return;

      const centers = {};
      const slots = {};
      const widths = [];
      let minX = Infinity;
      let maxX = -Infinity;

      for (const key of REGULAR_KEYS) {
        const el = tabRefs.current[key];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0) continue;
        const left = r.left - navRect.left;
        const cx = left + r.width / 2;
        centers[key] = cx;
        slots[key] = { left, width: r.width, height: r.height, center: cx };
        widths.push(r.width);
      }

      if (widths.length === 0) return;

      // 正式测算并纳入居中蓝色 [ + ] 按钮（宽高取 offsetWidth/offsetHeight，避免弹性缩放污染静止尺寸）
      let entryW = 54;
      let entryH = 40;
      const entryEl = entryRef.current;
      if (entryEl) {
        const r = entryEl.getBoundingClientRect();
        entryW = entryEl.offsetWidth || r.width || 54;
        entryH = entryEl.offsetHeight || r.height || 40;
        if (r.width > 0) {
          const left = r.left - navRect.left;
          const cx = left + r.width / 2;
          centers.entry = cx;
          slots.entry = { left, width: entryW, height: entryH, center: cx };
        }
      }

      for (const key of DOCK_KEYS) {
        const cx = centers[key];
        if (cx == null) continue;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
      }

      const prevDockW = layoutRef.current.dockW;
      const restW = widths.reduce((a, b) => a + b, 0) / widths.length;
      const restH = Math.max(38, dockH - 12);
      const activeW = Math.round(restW + 20);
      const activeH = Math.round(dockH + 2);

      layoutRef.current = {
        dockW,
        dockH,
        centers,
        slots,
        minX,
        maxX,
        restW,
        restH,
        entryW,
        entryH,
        activeW,
        activeH,
        ready: true,
      };

      const exactDockW = Math.round(dockW * 100) / 100;
      const exactDockH = Math.round(dockH * 100) / 100;
      setDockSize((prev) =>
        prev.w === exactDockW && prev.h === exactDockH ? prev : { w: exactDockW, h: exactDockH },
      );

      if (activeSizeRef.current.w !== activeW || activeSizeRef.current.h !== activeH) {
        activeSizeRef.current = { w: activeW, h: activeH };
        setActiveSize({ w: activeW, h: activeH });
      }

      if (materialRef.current === 'liquid') {
        if (mapDimsRef.current.w !== activeW || mapDimsRef.current.h !== activeH || !mapUrlRef.current) {
          mapDimsRef.current = { w: activeW, h: activeH };
          const url = buildDropletDisplacementMap(activeW, activeH, DROPLET_BEZEL);
          mapUrlRef.current = url;
          setDropletMapUrl(url);
        }
      }

      const curPage = pageRef.current;
      const p = physicsRef.current;
      const widthChanged = Math.abs(prevDockW - dockW) > 0.5;
      if (!p.initialized || forceSnap) {
        const target = centers[curPage] ?? centers.dashboard ?? minX;
        const onEntry = curPage === 'entry';
        p.x = target;
        p.targetX = target;
        p.vx = 0;
        p.entryBlend = onEntry ? 1 : 0;
        p.targetEntryBlend = p.entryBlend;
        p.vEntryBlend = 0;
        p.entryBump = 0;
        p.vEntryBump = 0;
        p.entryMergePending = false;
        p.initialized = true;
      } else if (!pointerRef.current.active && DOCK_KEY_SET.has(curPage) && centers[curPage] != null) {
        p.targetX = centers[curPage];
        if (widthChanged) {
          p.x = centers[curPage];
          p.vx = 0;
        }
      }

      applyDom();
    },
    [applyDom],
  );

  // 首帧绘制前同步测量，避免初始闪动
  useLayoutEffect(() => {
    measureAndSync(true);
  }, [measureAndSync]);

  // 监听尺寸变化与材质切换
  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return undefined;

    const onResize = () => measureAndSync(false);
    measureAndSync(false);
    const ro = new ResizeObserver(onResize);
    ro.observe(navEl);
    if (baseContentRef.current) ro.observe(baseContentRef.current);
    window.addEventListener('resize', onResize);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [material, measureAndSync]);

  // 切换至 liquid 材质后补生成位移贴图并刷新 DOM
  useEffect(() => {
    if (material === 'liquid') {
      const { activeW, activeH } = layoutRef.current;
      if (activeW > 0 && activeH > 0 && (mapDimsRef.current.w !== activeW || mapDimsRef.current.h !== activeH || !mapUrlRef.current)) {
        mapDimsRef.current = { w: activeW, h: activeH };
        const url = buildDropletDisplacementMap(activeW, activeH, DROPLET_BEZEL);
        mapUrlRef.current = url;
        setDropletMapUrl(url);
      }
    }
    applyDom();
  }, [material, applyDom]);

  // 订阅页面横滑实时状态：1:1 插值水滴位置与宽度，轻盈亮环跟手，松手交还弹簧弹性落位
  useEffect(() => {
    return subscribeSwipeDock((swState) => {
      const sw = swipeOverrideRef.current;
      const p = physicsRef.current;

      if (swState.phase === 'drag') {
        if (!sw.measured) {
          measureAndSync(false);
          clearPulse();
          if (p.rafId) {
            cancelAnimationFrame(p.rafId);
            p.rafId = 0;
          }
          sw.measured = true;
        }

        const layout = layoutRef.current;
        if (!layout.ready) return;
        const fromSlot = layout.slots[swState.fromKey];
        const toSlot = layout.slots[swState.toKey] ?? fromSlot;
        if (!fromSlot || !toSlot) return;

        sw.active = true;
        const absP = clamp(Math.abs(swState.progress || 0), 0, 1);

        if (swState.edgeDampedRatio) {
          // 首尾页阻尼拉动：严格钳制在 Dock 内边距边界内做极轻微同向微移
          const nudge = clamp(-swState.edgeDampedRatio * EDGE_MAX_OFFSET, -EDGE_MAX_OFFSET, EDGE_MAX_OFFSET);
          sw.x = clamp(fromSlot.center + nudge, layout.minX - EDGE_MAX_OFFSET, layout.maxX + EDGE_MAX_OFFSET);
          sw.width = swState.fromKey === 'entry' ? layout.entryW : layout.restW;
          sw.height = swState.fromKey === 'entry' ? layout.entryH : layout.restH;
          sw.entryBlend = swState.fromKey === 'entry' ? 1 : 0;
          sw.glow = Math.min(Math.abs(swState.edgeDampedRatio) * 0.35, 0.35);
          if (sw.previewKey !== null) {
            sw.previewKey = null;
            setSwipePreviewPage(null);
          }
        } else {
          // 正常翻页：依据 getBoundingClientRect() 实测按钮中心与宽度线性插值
          const fromRestW = swState.fromKey === 'entry' ? layout.entryW : fromSlot.width;
          const toRestW = swState.toKey === 'entry' ? layout.entryW : toSlot.width;
          const fromRestH = swState.fromKey === 'entry' ? layout.entryH : layout.restH;
          const toRestH = swState.toKey === 'entry' ? layout.entryH : layout.restH;
          const fromEntry = swState.fromKey === 'entry' ? 1 : 0;
          const toEntry = swState.toKey === 'entry' ? 1 : 0;

          // 按进度轻盈微膨（中间最饱满，两端无缝回归按钮尺寸）
          const glow = Math.sin(absP * Math.PI);
          const puff = glow * 0.5 + absP * 0.15;
          sw.x = fromSlot.center + (toSlot.center - fromSlot.center) * absP;
          sw.width = fromRestW + (toRestW - fromRestW) * absP + puff * 8;
          sw.height = fromRestH + (toRestH - fromRestH) * absP + puff * 4;
          sw.entryBlend = fromEntry + (toEntry - fromEntry) * absP;
          sw.glow = Math.max(glow * 0.85, absP > 0.02 ? 0.25 : 0);

          const nextPreview = absP > 0.5 ? swState.toKey : swState.fromKey;
          if (sw.previewKey !== nextPreview) {
            sw.previewKey = nextPreview;
            setSwipePreviewPage(nextPreview);
          }
        }

        applyDom();
        return;
      }

      if (swState.phase === 'settle') {
        const layout = layoutRef.current;
        const wasActive = sw.active;
        const lastX = sw.x;
        const lastEntryBlend = sw.entryBlend;
        const lastGlow = sw.glow;

        sw.active = false;
        sw.measured = false;
        sw.previewKey = null;

        // 提前同步 prevPageRef，防止后续 navigate(targetKey, { source: 'swipe' }) 触发二次脉冲
        const targetKey = swState.targetKey;
        if (DOCK_KEY_SET.has(targetKey)) {
          prevPageRef.current = targetKey;
        }
        // 已确认切页时保留目标高亮直至 page 状态真正落位，避免收尾 180~260ms 内回闪
        setSwipePreviewPage(swState.committed ? targetKey : null);

        if (wasActive && layout.ready && layout.centers[targetKey] != null) {
          const toEntry = targetKey === 'entry';
          p.x = lastX;
          p.vx = 0;
          p.expand = clamp(lastGlow * 0.5, 0, 0.55);
          p.vExpand = 0;
          p.entryBlend = lastEntryBlend;
          p.vEntryBlend = 0;
          p.targetX = layout.centers[targetKey];
          p.targetExpand = 0;
          p.targetEntryBlend = toEntry ? 1 : 0;
          p.entryMergePending = Boolean(toEntry && swState.committed);
          startLoop();
        }
        return;
      }

      // phase === 'idle'
      if (sw.active || sw.measured || sw.previewKey !== null) {
        sw.active = false;
        sw.measured = false;
        sw.previewKey = null;
        setSwipePreviewPage(null);
        applyDom();
      }
    });
  }, [measureAndSync, clearPulse, applyDom, startLoop]);

  // 外部路由变化（例如安卓物理返回键、页内直达链接）同步液滴位置与脉冲
  useLayoutEffect(() => {
    setSwipePreviewPage((prev) => (prev !== null ? null : prev));
    const prevPage = prevPageRef.current;
    prevPageRef.current = page;
    if (prevPage === page) return;
    if (pointerRef.current.active || swipeOverrideRef.current.active) return;

    const layout = layoutRef.current;
    const p = physicsRef.current;
    if (!layout.ready) return;

    if (DOCK_KEY_SET.has(page)) {
      const target = layout.centers[page];
      if (target == null) return;
      const toEntry = page === 'entry';
      p.targetX = target;
      p.targetEntryBlend = toEntry ? 1 : 0;
      p.targetExpand = 1;
      p.entryMergePending = toEntry;
      startLoop();
      schedulePulseEnd(0);
    }
  }, [page, startLoop, schedulePulseEnd]);

  // 卸载清理
  useEffect(() => {
    return () => {
      clearPulse();
      if (pointerRef.current.skipClickTimer) clearTimeout(pointerRef.current.skipClickTimer);
      if (physicsRef.current.rafId) cancelAnimationFrame(physicsRef.current.rafId);
    };
  }, [clearPulse]);

  const markSkipClick = useCallback(() => {
    const pt = pointerRef.current;
    pt.ignoreNextClick = true;
    if (pt.skipClickTimer) clearTimeout(pt.skipClickTimer);
    pt.skipClickTimer = setTimeout(() => {
      pt.ignoreNextClick = false;
      pt.skipClickTimer = 0;
    }, 80);
  }, []);

  // 统一 Pointer Events 手势分流（触摸 + 鼠标，[ + ] 按钮完全纳入统一轨道）
  const onPointerDown = useCallback(
    (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (useUiStore.getState().transitionLock === 'swipe' || swipeOverrideRef.current.active) return;
      const navEl = navRef.current;
      if (!navEl) return;

      measureAndSync(false);
      clearPulse();
      try {
        navEl.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }

      const navRect = navEl.getBoundingClientRect();
      const localX = e.clientX - navRect.left;
      const pt = pointerRef.current;
      const p = physicsRef.current;
      const layout = layoutRef.current;

      pt.active = true;
      pt.dragging = false;
      pt.pointerId = e.pointerId;
      pt.startClientX = e.clientX;
      pt.startClientY = e.clientY;
      pt.pulseStartTs = performance.now();

      const startKey = getNearestKey(localX);
      pt.startKey = startKey;

      const startCenter = layout.centers[startKey] ?? clampTargetX(localX, layout.minX, layout.maxX);
      p.targetX = startCenter;
      p.targetExpand = 1;
      p.targetEntryBlend = startKey === 'entry' ? 1 : 0;
      p.entryMergePending = false;
      startLoop();
    },
    [measureAndSync, clearPulse, getNearestKey, startLoop],
  );

  const onPointerMove = useCallback(
    (e) => {
      const pt = pointerRef.current;
      if (!pt.active || pt.pointerId !== e.pointerId) return;
      const navEl = navRef.current;
      if (!navEl) return;

      const dx = Math.abs(e.clientX - pt.startClientX);
      if (!pt.dragging && dx > 4) {
        pt.dragging = true;
      }
      if (!pt.dragging) return;

      const navRect = navEl.getBoundingClientRect();
      const localX = e.clientX - navRect.left;
      const layout = layoutRef.current;
      const p = physicsRef.current;

      const clampedX = clampTargetX(localX, layout.minX, layout.maxX);
      const hoverKey = getNearestKey(clampedX);
      p.targetX = clampedX;
      p.targetExpand = 1;
      p.targetEntryBlend = hoverKey === 'entry' ? 1 : 0;
      p.entryMergePending = false;
      startLoop();
    },
    [getNearestKey, startLoop],
  );

  const finishPointer = useCallback(
    (e, canceled = false) => {
      const pt = pointerRef.current;
      if (!pt.active || pt.pointerId !== e.pointerId) return;

      try {
        navRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }

      const wasDragging = pt.dragging;
      const startKey = pt.startKey;
      const pulseStartTs = pt.pulseStartTs;

      pt.active = false;
      pt.dragging = false;
      pt.pointerId = null;

      const p = physicsRef.current;
      const layout = layoutRef.current;
      const curPage = pageRef.current;

      // 分支 A：手势取消 -> 回弹至当前页面目标
      if (canceled) {
        const backToEntry = curPage === 'entry';
        if (DOCK_KEY_SET.has(curPage) && layout.centers[curPage] != null) {
          p.targetX = layout.centers[curPage];
        }
        p.targetExpand = 0;
        p.targetEntryBlend = backToEntry ? 1 : 0;
        p.entryMergePending = backToEntry;
        startLoop();
        return;
      }

      // 分支 B：横向拖拽松手 -> 自动吸附到距离当前液滴中心最近的轨道项（含蓝色 [ + ] 按钮）
      if (wasDragging) {
        markSkipClick();
        const nearestKey = getNearestKey(p.x);
        const toEntry = nearestKey === 'entry';
        if (layout.centers[nearestKey] != null) {
          p.targetX = layout.centers[nearestKey];
        }
        p.targetExpand = 0;
        p.targetEntryBlend = toEntry ? 1 : 0;
        p.entryMergePending = toEntry;
        if (nearestKey !== curPage) {
          prevPageRef.current = nearestKey;
          navigate(nearestKey, { source: 'click' });
        }
        startLoop();
        return;
      }

      // 分支 C：短按任一轨道项（含蓝色 [ + ] 按钮）
      if (startKey && DOCK_KEY_SET.has(startKey)) {
        markSkipClick();
        const toEntry = startKey === 'entry';
        if (startKey === curPage) {
          // 原地按住当前项后松手 -> 弹性回缩（在 [ + ] 上顺滑融回按钮）
          if (layout.centers[startKey] != null) {
            p.targetX = layout.centers[startKey];
          }
          p.targetExpand = 0;
          p.targetEntryBlend = toEntry ? 1 : 0;
          p.entryMergePending = toEntry;
          startLoop();
          dispatchScrollTopRequest(startKey);
        } else {
          // 短按切换至目标项 -> 维持总时长 ~190ms 连续流动脉冲后回缩/融进
          if (layout.centers[startKey] != null) {
            p.targetX = layout.centers[startKey];
          }
          p.targetEntryBlend = toEntry ? 1 : 0;
          p.entryMergePending = toEntry;
          prevPageRef.current = startKey;
          navigate(startKey, { source: 'click' });
          const elapsed = performance.now() - pulseStartTs;
          schedulePulseEnd(elapsed);
          startLoop();
        }
      }
    },
    [markSkipClick, navigate, getNearestKey, schedulePulseEnd, startLoop],
  );

  const onPointerUp = useCallback((e) => finishPointer(e, false), [finishPointer]);
  const onPointerCancel = useCallback((e) => finishPointer(e, true), [finishPointer]);

  // 键盘 Enter / Space 激活（e.detail === 0），[ + ] 与常规 Tab 走统一物理驱动
  const handleTabClick = useCallback(
    (key, e) => {
      if (pointerRef.current.ignoreNextClick) return;
      if (useUiStore.getState().transitionLock === 'swipe' || swipeOverrideRef.current.active) return;
      if (e && e.detail !== 0) return;
      if (key === pageRef.current) {
        dispatchScrollTopRequest(key);
        return;
      }
      const layout = layoutRef.current;
      const p = physicsRef.current;
      const toEntry = key === 'entry';
      if (layout.ready && layout.centers[key] != null) {
        p.targetX = layout.centers[key];
        p.targetEntryBlend = toEntry ? 1 : 0;
        p.targetExpand = 1;
        p.entryMergePending = toEntry;
        startLoop();
        schedulePulseEnd(0);
      }
      prevPageRef.current = key;
      navigate(key, { source: 'click' });
    },
    [navigate, startLoop, schedulePulseEnd],
  );

  const setTabRef = useCallback(
    (key) => (el) => {
      if (el) tabRefs.current[key] = el;
      else delete tabRefs.current[key];
    },
    [],
  );

  return {
    refs: {
      navRef,
      shellRef,
      baseContentRef,
      dropletRef,
      restBgRef,
      activeBgRef,
      refractRef,
      magnifyRef,
      cloneRef,
      rimRef,
      filterRef,
      feImageRef,
      feDispRef,
      entryRef,
      entryCloneRef,
    },
    setTabRef,
    pointerHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    },
    handleTabClick,
    displayPage: swipePreviewPage ?? page,
    dockSize,
    activeSize,
    dropletMapUrl,
  };
}
