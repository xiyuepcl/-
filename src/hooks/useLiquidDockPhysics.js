import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { buildDropletDisplacementMap } from '../lib/dropletDisplacement';

const REGULAR_KEYS = ['dashboard', 'records', 'settings'];
const REGULAR_SET = new Set(REGULAR_KEYS);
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

  const pageRef = useRef(page);
  pageRef.current = page;
  const materialRef = useRef(material);
  materialRef.current = material;
  const motionScaleRef = useRef(motionScale);
  motionScaleRef.current = motionScale;

  const [dockSize, setDockSize] = useState({ w: 0, h: 0 });
  const [activeSize, setActiveSize] = useState({ w: 86, h: 60 });
  const [dropletMapUrl, setDropletMapUrl] = useState('');
  const [entryPressed, setEntryPressed] = useState(false);

  const mapUrlRef = useRef('');
  const activeSizeRef = useRef({ w: 86, h: 60 });
  const mapDimsRef = useRef({ w: 0, h: 0 });

  // 动态测算的轨道几何信息（由 ResizeObserver 与 useLayoutEffect 实时更新）
  const layoutRef = useRef({
    dockW: 0,
    dockH: 58,
    centers: {},
    minX: 0,
    maxX: 0,
    restW: 66,
    restH: 46,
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
    vis: REGULAR_SET.has(page) ? 1 : 0,
    vVis: 0,
    targetVis: REGULAR_SET.has(page) ? 1 : 0,
    rafId: 0,
    lastTs: 0,
    initialized: false,
  });

  // 指针交互与脉冲定时器状态
  const pointerRef = useRef({
    active: false,
    dragging: false,
    startedOnEntry: false,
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

  const getNearestRegularKey = useCallback((x) => {
    const { centers } = layoutRef.current;
    let bestKey = REGULAR_KEYS[0];
    let bestDist = Infinity;
    for (const key of REGULAR_KEYS) {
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
    const expandRaw = clamp(p.expand, 0, 1.06);
    const pUnit = clamp(p.expand, 0, 1);
    const vis = clamp(p.vis, 0, 1);

    // 1. 第一层：Dock 玻璃外壳联动呼吸微扩
    if (shellRef.current) {
      const shellScale = 1 + pUnit * 0.028;
      shellRef.current.style.transform = `scale(${shellScale.toFixed(4)})`;
    }

    // 2. 液滴当前插值尺寸与位置
    const curW = layout.restW + (layout.activeW - layout.restW) * expandRaw;
    const curH = layout.restH + (layout.activeH - layout.restH) * expandRaw;
    const curLeft = p.x - curW / 2;
    const curTop = (layout.dockH - curH) / 2;

    const stretch = Math.max(0, p.stretch);
    const velSx = 1 + stretch;
    const velSy = 1 - stretch * 0.45;

    // 3. 第三层外框：液滴定位 + 速度弹性微拉伸
    if (dropletRef.current) {
      dropletRef.current.style.width = `${curW.toFixed(2)}px`;
      dropletRef.current.style.height = `${curH.toFixed(2)}px`;
      dropletRef.current.style.transform = `translate3d(${curLeft.toFixed(2)}px, ${curTop.toFixed(2)}px, 0) scale(${velSx.toFixed(4)}, ${velSy.toFixed(4)})`;
      dropletRef.current.style.opacity = vis.toFixed(3);
    }

    // 4. 静止底托 ↔ 激活态水晶玻璃 交叉淡入淡出
    if (restBgRef.current) {
      restBgRef.current.style.opacity = (1 - pUnit).toFixed(3);
    }
    if (activeBgRef.current) {
      activeBgRef.current.style.opacity = pUnit.toFixed(3);
    }
    if (rimRef.current) {
      rimRef.current.style.opacity = pUnit.toFixed(3);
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

    // 7. 第二层防重影镂空：用 evenodd 胶囊孔遮掉液滴正下方的底层图标文字，避免透明折射时出现双影
    if (baseContentRef.current) {
      if (vis > 0.01 && layout.dockW > 0 && layout.dockH > 0) {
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
      const dt = rawDt * speedFactor;

      const layout = layoutRef.current;
      const pt = pointerRef.current;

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
      const targetStretch = pt.dragging
        ? Math.min(Math.abs(p.vx / 60) * 0.002 * 2.2, 0.08)
        : Math.min(Math.abs(p.vx / 60) * 0.002 * 1.4, 0.055);
      const aS = (targetStretch - p.stretch) * 420 - p.vStretch * 28;
      p.vStretch += aS * dt;
      p.stretch += p.vStretch * dt;

      // 显隐弹簧（在 entry 页时平滑隐退）
      const aV = (p.targetVis - p.vis) * 460 - p.vVis * 34;
      p.vVis += aV * dt;
      p.vis += p.vVis * dt;

      applyDom();

      const settledX = Math.abs(p.targetX - p.x) < 0.25 && Math.abs(p.vx) < 2;
      const settledE = Math.abs(p.targetExpand - p.expand) < 0.006 && Math.abs(p.vExpand) < 0.03;
      const settledS = Math.abs(targetStretch - p.stretch) < 0.002 && Math.abs(p.vStretch) < 0.02;
      const settledV = Math.abs(p.targetVis - p.vis) < 0.008 && Math.abs(p.vVis) < 0.04;

      if (settledX && settledE && settledS && settledV && !pt.active && !pt.pulseActive) {
        p.x = p.targetX;
        p.vx = 0;
        p.expand = p.targetExpand;
        p.vExpand = 0;
        p.stretch = 0;
        p.vStretch = 0;
        p.vis = p.targetVis;
        p.vVis = 0;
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
      const widths = [];
      let minX = Infinity;
      let maxX = -Infinity;

      for (const key of REGULAR_KEYS) {
        const el = tabRefs.current[key];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0) continue;
        const cx = r.left - navRect.left + r.width / 2;
        centers[key] = cx;
        widths.push(r.width);
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
      }

      if (widths.length === 0) return;

      const prevDockW = layoutRef.current.dockW;
      const restW = widths.reduce((a, b) => a + b, 0) / widths.length;
      const restH = Math.max(38, dockH - 12);
      const activeW = Math.round(restW + 20);
      const activeH = Math.round(dockH + 2);

      layoutRef.current = {
        dockW,
        dockH,
        centers,
        minX,
        maxX,
        restW,
        restH,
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
        const target = REGULAR_SET.has(curPage)
          ? (centers[curPage] ?? minX)
          : (centers.dashboard ?? minX);
        p.x = target;
        p.targetX = target;
        p.vx = 0;
        p.vis = REGULAR_SET.has(curPage) ? 1 : 0;
        p.targetVis = p.vis;
        p.initialized = true;
      } else if (!pointerRef.current.active && REGULAR_SET.has(curPage) && centers[curPage] != null) {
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

  // 外部路由变化（例如安卓物理返回键）同步液滴位置与脉冲
  useLayoutEffect(() => {
    const prevPage = prevPageRef.current;
    prevPageRef.current = page;
    if (prevPage === page) return;
    if (pointerRef.current.active) return;

    const layout = layoutRef.current;
    const p = physicsRef.current;
    if (!layout.ready) return;

    if (REGULAR_SET.has(page)) {
      const target = layout.centers[page];
      if (target == null) return;
      if (REGULAR_SET.has(prevPage) && p.vis > 0.1) {
        p.targetX = target;
        p.targetVis = 1;
        p.targetExpand = 1;
        startLoop();
        schedulePulseEnd(0);
      } else {
        p.x = target;
        p.vx = 0;
        p.targetX = target;
        p.targetVis = 1;
        p.targetExpand = 0;
        startLoop();
      }
    } else {
      clearPulse();
      p.targetExpand = 0;
      p.targetVis = 0;
      startLoop();
    }
  }, [page, startLoop, schedulePulseEnd, clearPulse]);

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

  const isInsideEntry = useCallback((clientX, clientY, tolerance = 0) => {
    const el = entryRef.current;
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return (
      clientX >= r.left - tolerance &&
      clientX <= r.right + tolerance &&
      clientY >= r.top - tolerance &&
      clientY <= r.bottom + tolerance
    );
  }, []);

  // 统一 Pointer Events 手势分流（触摸 + 鼠标）
  const onPointerDown = useCallback(
    (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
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

      // 1. 落在居中 [ + ] 主按钮上：先触发按压态，不立刻膨胀液滴
      if (isInsideEntry(e.clientX, e.clientY, 0)) {
        pt.startedOnEntry = true;
        pt.startKey = 'entry';
        setEntryPressed(true);
        return;
      }

      pt.startedOnEntry = false;
      const startKey = getNearestRegularKey(localX);
      pt.startKey = startKey;

      const startCenter = layout.centers[startKey] ?? clampTargetX(localX, layout.minX, layout.maxX);
      if (p.vis < 0.1) {
        p.x = startCenter;
        p.vx = 0;
      }

      // 2. 原地按住当前 Tab -> 立刻膨胀为玻璃透镜，外壳联动微扩
      // 3. 按下未选中 Tab -> 直接朝目标 Tab 发射并膨胀成液滴
      p.targetX = startCenter;
      p.targetExpand = 1;
      p.targetVis = 1;
      startLoop();
    },
    [measureAndSync, clearPulse, isInsideEntry, getNearestRegularKey, startLoop],
  );

  const onPointerMove = useCallback(
    (e) => {
      const pt = pointerRef.current;
      if (!pt.active || pt.pointerId !== e.pointerId) return;
      const navEl = navRef.current;
      if (!navEl) return;

      const navRect = navEl.getBoundingClientRect();
      const localX = e.clientX - navRect.left;
      const layout = layoutRef.current;
      const p = physicsRef.current;

      if (pt.startedOnEntry) {
        const dist = Math.hypot(e.clientX - pt.startClientX, e.clientY - pt.startClientY);
        if (dist >= 8) {
          // 移动超过 8px，取消 + 按钮点击，平滑切入横向拖拽选页模式
          pt.startedOnEntry = false;
          pt.dragging = true;
          setEntryPressed(false);
          if (p.vis < 0.1) {
            const clampedStart = clampTargetX(localX, layout.minX, layout.maxX);
            p.x = clampedStart;
            p.vx = 0;
          }
          p.targetX = clampTargetX(localX, layout.minX, layout.maxX);
          p.targetExpand = 1;
          p.targetVis = 1;
          startLoop();
        }
        return;
      }

      const dx = Math.abs(e.clientX - pt.startClientX);
      if (!pt.dragging && dx > 4) {
        pt.dragging = true;
      }
      if (!pt.dragging) return;

      p.targetX = clampTargetX(localX, layout.minX, layout.maxX);
      p.targetExpand = 1;
      p.targetVis = 1;
      startLoop();
    },
    [startLoop],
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

      const wasEntry = pt.startedOnEntry;
      const wasDragging = pt.dragging;
      const startKey = pt.startKey;
      const startX = pt.startClientX;
      const startY = pt.startClientY;
      const pulseStartTs = pt.pulseStartTs;

      pt.active = false;
      pt.dragging = false;
      pt.startedOnEntry = false;
      pt.pointerId = null;

      const p = physicsRef.current;
      const layout = layoutRef.current;
      const curPage = pageRef.current;

      // 分支 A：在 [ + ] 按钮上起手且未转为拖拽
      if (wasEntry) {
        setEntryPressed(false);
        const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
        if (!canceled && dist < 8 && isInsideEntry(e.clientX, e.clientY, 4)) {
          markSkipClick();
          navigate('entry');
          p.targetExpand = 0;
          p.targetVis = 0;
          startLoop();
        }
        return;
      }

      // 分支 B：手势取消
      if (canceled) {
        if (REGULAR_SET.has(curPage) && layout.centers[curPage] != null) {
          p.targetX = layout.centers[curPage];
          p.targetVis = 1;
        } else {
          p.targetVis = 0;
        }
        p.targetExpand = 0;
        startLoop();
        return;
      }

      // 分支 C：横向拖拽松手 -> 自动吸附到距离当前液滴中心最近的常规 Tab
      if (wasDragging) {
        markSkipClick();
        const nearestKey = getNearestRegularKey(p.x);
        if (layout.centers[nearestKey] != null) {
          p.targetX = layout.centers[nearestKey];
        }
        p.targetExpand = 0;
        p.targetVis = 1;
        if (nearestKey !== curPage) {
          navigate(nearestKey);
        }
        startLoop();
        return;
      }

      // 分支 D：短按常规 Tab
      if (startKey && REGULAR_SET.has(startKey)) {
        markSkipClick();
        if (startKey === curPage) {
          // 原地按住当前 Tab 后松手 -> 弹性回缩
          p.targetExpand = 0;
          p.targetVis = 1;
          startLoop();
        } else {
          // 短按切换未选中 Tab -> 维持总时长 ~190ms 脉冲后回缩
          if (layout.centers[startKey] != null) {
            p.targetX = layout.centers[startKey];
          }
          p.targetVis = 1;
          navigate(startKey);
          const elapsed = performance.now() - pulseStartTs;
          schedulePulseEnd(elapsed);
          startLoop();
        }
      }
    },
    [isInsideEntry, markSkipClick, navigate, getNearestRegularKey, schedulePulseEnd, startLoop],
  );

  const onPointerUp = useCallback((e) => finishPointer(e, false), [finishPointer]);
  const onPointerCancel = useCallback((e) => finishPointer(e, true), [finishPointer]);

  // 键盘 Enter / Space 激活（e.detail === 0）
  const handleTabClick = useCallback(
    (key, e) => {
      if (pointerRef.current.ignoreNextClick) return;
      if (e && e.detail !== 0) return;
      if (key === 'entry') {
        navigate('entry');
        return;
      }
      if (key === pageRef.current) return;
      const layout = layoutRef.current;
      const p = physicsRef.current;
      if (layout.ready && layout.centers[key] != null) {
        if (p.vis < 0.1) {
          p.x = layout.centers[key];
          p.vx = 0;
        }
        p.targetX = layout.centers[key];
        p.targetVis = 1;
        p.targetExpand = 1;
        startLoop();
        schedulePulseEnd(0);
      }
      navigate(key);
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
    },
    setTabRef,
    pointerHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    },
    handleTabClick,
    entryPressed,
    dockSize,
    activeSize,
    dropletMapUrl,
  };
}
