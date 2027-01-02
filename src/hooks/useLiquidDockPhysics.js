import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  buildDropletDisplacementMap,
  supportsSvgBackdropFilter,
} from '../lib/dropletDisplacement';
import { triggerDockSelectionHaptic } from '../lib/haptics';
import { dispatchScrollTopRequest, subscribeSwipeDock } from '../lib/swipeDockBridge';
import { useUiStore } from '../store/uiStore';

const REGULAR_KEYS = ['dashboard', 'records', 'settings'];
const DOCK_KEYS = ['dashboard', 'records', 'entry', 'settings'];
const DOCK_KEY_SET = new Set(DOCK_KEYS);
const EDGE_RUBBERBAND_DIVISOR = 32;
const EDGE_MAX_OFFSET = 5.5;
const DROPLET_BEZEL = 15;
const SHELL_BEZEL = 13;
const CORE_INSET_PX = 13.5;
const RING_HOLE_INSET_PX = 13.8;
const MAX_BG_REFRACT_SCALE = 22;
const MAX_FG_REFRACT_SCALE = 12;
const BG_DISP_R_RATIO = 0.91;
const BG_DISP_G_RATIO = 1.0;
const BG_DISP_B_RATIO = 1.09;
const JELLY_MIN = -0.14;
const JELLY_MAX = 0.26;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/**
 * 对称边缘橡皮筋钳制：
 * - [minX, maxX] 区间内 1:1 线性跟手
 * - 超出最左/最右目标中心后启用柔和 tanh 橡皮筋阻尼，硬上限 ±7.5px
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
 * 酷安级真·液态玻璃 Dock 物理引擎：
 * - 单一 rAF <=16ms 子步长积分 + Number.isFinite 兜底，收敛即停零空转
 * - 严格体积守恒果冻形变：sx = exp(jelly), sy = exp(-jelly)，直接烘焙进 width/height（严禁 transform: scale()）
 * - 三重对称物理驱动：高速拉宽压扁、中段急停/折返惯性纵向鼓圆、左右边缘侧向微漏与轻度横向外拉延展
 * - 双层 SVG 折射零逐帧属性抖动（缓存 1 位小数 scale 字符串，稳态拖拽 0 次属性写入）
 * - 居中 [ + ] 分离式消融：拖过/划过保持 100% 完整水晶滴折射色散，仅松手确认落位时收缩消融并触发 entryBump
 */
export function useLiquidDockPhysics({ page, navigate, material, motionScale }) {
  const navRef = useRef(null);
  const shellRef = useRef(null);
  const baseContentRef = useRef(null);
  const dropletRef = useRef(null);
  const restBgRef = useRef(null);
  const backdropGlassRef = useRef(null);
  const activeBgRef = useRef(null);
  const refractWrapRef = useRef(null);
  const refractRef = useRef(null);
  const magnifyRef = useRef(null);
  const cloneRef = useRef(null);
  const coreRef = useRef(null);
  const coreMagnifyRef = useRef(null);
  const coreCloneRef = useRef(null);
  const rimRef = useRef(null);

  const bgFilterRef = useRef(null);
  const bgFeImageRef = useRef(null);
  const bgDispRRef = useRef(null);
  const bgDispGRef = useRef(null);
  const bgDispBRef = useRef(null);
  const fgFilterRef = useRef(null);
  const fgFeImageRef = useRef(null);
  const fgDispRef = useRef(null);

  const tabRefs = useRef({});
  const entryRef = useRef(null);
  const entryCloneRef = useRef(null);
  const entryCoreCloneRef = useRef(null);

  const pageRef = useRef(page);
  pageRef.current = page;
  const materialRef = useRef(material);
  materialRef.current = material;
  const motionScaleRef = useRef(motionScale);
  motionScaleRef.current = motionScale;

  const canSvgBackdropRef = useRef(false);
  useEffect(() => {
    canSvgBackdropRef.current = supportsSvgBackdropFilter();
  }, []);

  const [dockSize, setDockSize] = useState({ w: 0, h: 0 });
  const [activeSize, setActiveSize] = useState({ w: 102, h: 70 });
  const [dropletMapUrl, setDropletMapUrl] = useState('');
  const [shellMapUrl, setShellMapUrl] = useState('');
  const [swipePreviewPage, setSwipePreviewPage] = useState(null);

  const mapUrlRef = useRef('');
  const shellMapUrlRef = useRef('');
  const activeSizeRef = useRef({ w: 102, h: 70 });
  const mapDimsRef = useRef({ w: 0, h: 0 });
  const shellMapDimsRef = useRef({ w: 0, h: 0 });

  // DOM 写入缓存：避免稳态拖拽每帧重复写入相同的 SVG scale/filter 属性
  const domCacheRef = useRef({
    bgScaleR: '',
    bgScaleG: '',
    bgScaleB: '',
    fgScale: '',
    filterW: 0,
    filterH: 0,
    backdropMode: '',
    fgFilterMode: '',
    shellBackdropMode: '',
    coreActive: false,
    dropletOpacityStr: '',
  });

  // 4 页横滑轻盈亮环模式接管（关闭重型 SVG 折射保 60fps）
  const swipeOverrideRef = useRef({
    active: false,
    measured: false,
    x: 0,
    width: 76,
    height: 48,
    entryBlend: 0,
    glow: 0,
    previewKey: null,
  });

  // 动态测算的轨道几何信息
  const layoutRef = useRef({
    dockW: 0,
    dockH: 60,
    centers: {},
    slots: {},
    minX: 0,
    maxX: 0,
    restW: 76,
    restH: 48,
    entryW: 58,
    entryH: 42,
    activeW: 102,
    activeH: 70,
    ready: false,
  });

  // 二阶阻尼弹簧物理状态
  const physicsRef = useRef({
    x: 0,
    vx: 0,
    prevVx: 0,
    targetX: 0,
    expand: 0,
    vExpand: 0,
    targetExpand: 0,
    jelly: 0,
    vJelly: 0,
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

  // 指针交互与脉冲状态
  const pointerRef = useRef({
    active: false,
    dragging: false,
    pointerId: null,
    pointerType: 'mouse',
    startClientX: 0,
    startClientY: 0,
    startKey: null,
    hoverKey: null,
    pulseStartTs: 0,
    pulseTimer: 0,
    pulseActive: false,
    skipClickTimer: 0,
    ignoreNextClick: false,
  });

  const prevPageRef = useRef(page);

  const setRafStatus = useCallback((running) => {
    const el = navRef.current;
    if (!el) return;
    const next = running ? 'running' : 'idle';
    if (el.dataset.dockRaf !== next) {
      el.dataset.dockRaf = next;
    }
  }, []);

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

  const syncShellBackdrop = useCallback(() => {
    const shellEl = shellRef.current;
    if (!shellEl) return;
    const cache = domCacheRef.current;
    const wantSvgShell =
      materialRef.current === 'ios-liquid' &&
      Boolean(shellMapUrlRef.current) &&
      canSvgBackdropRef.current;
    const nextMode = wantSvgShell ? 'svg' : 'css';
    if (cache.shellBackdropMode === nextMode) return;
    cache.shellBackdropMode = nextMode;
    if (wantSvgShell) {
      shellEl.style.webkitBackdropFilter = 'none';
      shellEl.style.backdropFilter = 'url(#dock-shell-refract)';
    } else {
      shellEl.style.webkitBackdropFilter = '';
      shellEl.style.backdropFilter = '';
    }
  }, []);

  const updateSvgFilters = useCallback((mode, bgScale, fgScale = 0, curW = 0, curH = 0) => {
    const cache = domCacheRef.current;

    if (mode === 'liquid-svg') {
      // userSpaceOnUse 同系坐标：仅在整数宽高真正变化时写入（稳态拖拽 0 次属性抖动）
      const qW = Math.max(32, Math.round(curW));
      const qH = Math.max(32, Math.round(curH));
      if (cache.filterW !== qW || cache.filterH !== qH) {
        cache.filterW = qW;
        cache.filterH = qH;
        const wStr = String(qW);
        const hStr = String(qH);
        if (bgFilterRef.current) {
          bgFilterRef.current.setAttribute('width', wStr);
          bgFilterRef.current.setAttribute('height', hStr);
        }
        if (bgFeImageRef.current) {
          bgFeImageRef.current.setAttribute('width', wStr);
          bgFeImageRef.current.setAttribute('height', hStr);
        }
        if (fgFilterRef.current) {
          fgFilterRef.current.setAttribute('width', wStr);
          fgFilterRef.current.setAttribute('height', hStr);
        }
        if (fgFeImageRef.current) {
          fgFeImageRef.current.setAttribute('width', wStr);
          fgFeImageRef.current.setAttribute('height', hStr);
        }
      }

      const sR = (bgScale * BG_DISP_R_RATIO).toFixed(1);
      const sG = (bgScale * BG_DISP_G_RATIO).toFixed(1);
      const sB = (bgScale * BG_DISP_B_RATIO).toFixed(1);
      const sF = fgScale.toFixed(1);

      if (bgDispRRef.current && cache.bgScaleR !== sR) {
        cache.bgScaleR = sR;
        bgDispRRef.current.setAttribute('scale', sR);
      }
      if (bgDispGRef.current && cache.bgScaleG !== sG) {
        cache.bgScaleG = sG;
        bgDispGRef.current.setAttribute('scale', sG);
      }
      if (bgDispBRef.current && cache.bgScaleB !== sB) {
        cache.bgScaleB = sB;
        bgDispBRef.current.setAttribute('scale', sB);
      }
      if (fgDispRef.current && cache.fgScale !== sF) {
        cache.fgScale = sF;
        fgDispRef.current.setAttribute('scale', sF);
      }
      if (backdropGlassRef.current && cache.backdropMode !== 'svg') {
        cache.backdropMode = 'svg';
        backdropGlassRef.current.style.webkitBackdropFilter = 'none';
        backdropGlassRef.current.style.backdropFilter = 'url(#dock-backdrop-refract)';
      }
      if (refractRef.current && cache.fgFilterMode !== 'svg') {
        cache.fgFilterMode = 'svg';
        refractRef.current.style.filter = 'url(#dock-fg-refract)';
      }
      return;
    }

    if (cache.bgScaleR !== '0') {
      cache.bgScaleR = '0';
      bgDispRRef.current?.setAttribute('scale', '0');
    }
    if (cache.bgScaleG !== '0') {
      cache.bgScaleG = '0';
      bgDispGRef.current?.setAttribute('scale', '0');
    }
    if (cache.bgScaleB !== '0') {
      cache.bgScaleB = '0';
      bgDispBRef.current?.setAttribute('scale', '0');
    }
    if (cache.fgScale !== '0') {
      cache.fgScale = '0';
      fgDispRef.current?.setAttribute('scale', '0');
    }
    if (refractRef.current && cache.fgFilterMode !== 'none') {
      cache.fgFilterMode = 'none';
      refractRef.current.style.filter = 'none';
    }

    if (backdropGlassRef.current) {
      if (mode === 'liquid-fallback' && cache.backdropMode !== 'liquid-fallback') {
        cache.backdropMode = 'liquid-fallback';
        backdropGlassRef.current.style.webkitBackdropFilter = 'blur(1px) saturate(145%)';
        backdropGlassRef.current.style.backdropFilter = 'blur(1px) saturate(145%)';
      } else if (mode === 'blur-glass' && cache.backdropMode !== 'blur-glass') {
        cache.backdropMode = 'blur-glass';
        backdropGlassRef.current.style.webkitBackdropFilter = 'blur(4px) saturate(140%)';
        backdropGlassRef.current.style.backdropFilter = 'blur(4px) saturate(140%)';
      } else if (mode === 'none' && cache.backdropMode !== 'none') {
        cache.backdropMode = 'none';
        backdropGlassRef.current.style.webkitBackdropFilter = 'none';
        backdropGlassRef.current.style.backdropFilter = 'none';
      }
    }
  }, []);

  // 将当前物理状态 1:1 写入 DOM（绝不对持有 backdrop-filter 的 .dock-droplet 施加 scale()）
  const applyDom = useCallback(() => {
    const layout = layoutRef.current;
    if (!layout.ready || layout.dockW <= 0 || layout.dockH <= 0) return;

    const p = physicsRef.current;
    const sw = swipeOverrideRef.current;
    const cache = domCacheRef.current;

    if (sw.active) {
      const entryBlend = clamp(sw.entryBlend, 0, 1);
      const glow = clamp(sw.glow, 0, 1);
      const curW = sw.width;
      const curH = sw.height;
      const curLeft = sw.x - curW / 2;
      const curTop = (layout.dockH - curH) / 2;
      const entryFade = clamp(glow / 0.14, 0, 1);
      const dropletOpacity = 1 - entryBlend * (1 - entryFade);

      if (shellRef.current) {
        shellRef.current.style.transform = `scale(${(1 + glow * 0.012).toFixed(4)})`;
      }
      if (dropletRef.current) {
        dropletRef.current.style.width = `${curW.toFixed(2)}px`;
        dropletRef.current.style.height = `${curH.toFixed(2)}px`;
        dropletRef.current.style.transform = `translate3d(${curLeft.toFixed(2)}px, ${curTop.toFixed(2)}px, 0)`;
        const opStr = dropletOpacity >= 0.999 ? '' : dropletOpacity.toFixed(3);
        if (cache.dropletOpacityStr !== opStr) {
          cache.dropletOpacityStr = opStr;
          dropletRef.current.style.opacity = opStr;
        }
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
      if (entryRef.current) entryRef.current.style.transform = '';
      if (entryCloneRef.current) entryCloneRef.current.style.transform = '';
      if (entryCoreCloneRef.current) entryCoreCloneRef.current.style.transform = '';
      if (cloneRef.current) {
        cloneRef.current.style.transform = `translate3d(${(-curLeft).toFixed(2)}px, ${(-curTop).toFixed(2)}px, 0)`;
      }
      if (magnifyRef.current) {
        magnifyRef.current.style.transform = `scale(${(1 + glow * 0.03).toFixed(4)})`;
      }
      if (cache.coreActive) {
        cache.coreActive = false;
        if (refractWrapRef.current) refractWrapRef.current.style.clipPath = 'none';
        if (coreRef.current) coreRef.current.style.display = 'none';
      }

      syncShellBackdrop();
      updateSvgFilters('none', 0);

      if (baseContentRef.current) {
        if (dropletOpacity >= 0.99) {
          const cx0 = sw.x - curW / 2;
          const cy0 = layout.dockH / 2 - curH / 2;
          const r = Math.min(curW, curH) / 2;
          const outerX0 = -28;
          const outerY0 = -28;
          const outerX1 = layout.dockW + 28;
          const outerY1 = layout.dockH + 28;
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

    const expandRaw = clamp(p.expand, 0, 1.16);
    const pUnit = clamp(p.expand, 0, 1);
    const entryBlend = clamp(p.entryBlend, 0, 1);

    // 第一层：外壳联动呼吸微扩
    if (shellRef.current) {
      const shellScale = 1 + pUnit * 0.024;
      shellRef.current.style.transform =
        pUnit > 0.0005 ? `scale(${shellScale.toFixed(4)})` : '';
    }

    // 体积守恒果冻形变（sx * sy === 1），直接烘焙进 width / height，严禁 transform: scale()
    const sx = Math.exp(p.jelly);
    const sy = Math.exp(-p.jelly);
    const curRestW = layout.restW + (layout.entryW - layout.restW) * entryBlend;
    const curRestH = layout.restH + (layout.entryH - layout.restH) * entryBlend;
    const baseW = curRestW + (layout.activeW - curRestW) * expandRaw;
    const baseH = curRestH + (layout.activeH - curRestH) * expandRaw;
    const curW = baseW * sx;
    const curH = baseH * sy;
    const curLeft = p.x - curW / 2;
    const curTop = (layout.dockH - curH) / 2;

    // 仅在真正确认落位 [ + ] 的收缩末段平滑消融（拖拽划过时 entryBlend===0，保持 100% 完整水晶滴）
    const entryFade = clamp(pUnit / 0.14, 0, 1);
    const dropletOpacity = 1 - entryBlend * (1 - entryFade);

    if (dropletRef.current) {
      dropletRef.current.style.width = `${curW.toFixed(2)}px`;
      dropletRef.current.style.height = `${curH.toFixed(2)}px`;
      dropletRef.current.style.transform = `translate3d(${curLeft.toFixed(2)}px, ${curTop.toFixed(2)}px, 0)`;
      const opStr = dropletOpacity >= 0.999 ? '' : dropletOpacity.toFixed(3);
      if (cache.dropletOpacityStr !== opStr) {
        cache.dropletOpacityStr = opStr;
        dropletRef.current.style.opacity = opStr;
      }
      dropletRef.current.dataset.curW = curW.toFixed(2);
      dropletRef.current.dataset.curH = curH.toFixed(2);
    }

    if (restBgRef.current) {
      restBgRef.current.style.opacity = ((1 - pUnit) * (1 - entryBlend)).toFixed(3);
    }
    if (activeBgRef.current) {
      activeBgRef.current.style.opacity = pUnit.toFixed(3);
    }
    if (rimRef.current) {
      rimRef.current.style.opacity = pUnit.toFixed(3);
    }

    // 居中 [ + ] 汇入弹性承接反馈（同步作用底层、折射外圈与原生核心副本）
    const entryTransform =
      Math.abs(p.entryBump) > 0.0004 ? `scale(${(1 + p.entryBump).toFixed(4)})` : '';
    if (entryRef.current) entryRef.current.style.transform = entryTransform;
    if (entryCloneRef.current) entryCloneRef.current.style.transform = entryTransform;
    if (entryCoreCloneRef.current) entryCoreCloneRef.current.style.transform = entryTransform;

    // 副本层反向平移像素锁死（直接对齐烘焙后的 curLeft / curTop，亚像素级零漂移）
    const revTranslate = `translate3d(${(-curLeft).toFixed(2)}px, ${(-curTop).toFixed(2)}px, 0)`;
    const magScale = pUnit > 0.0005 ? `scale(${(1 + pUnit * 0.04).toFixed(4)})` : '';
    if (cloneRef.current) cloneRef.current.style.transform = revTranslate;
    if (magnifyRef.current) magnifyRef.current.style.transform = magScale;

    syncShellBackdrop();

    // 双区前景光学折射分流：中心原生锐利无滤镜 + 外圈 ~14px 强弯月面真折射（liquid 与 ios-liquid 共用）
    const mat = materialRef.current;
    const isLiquidOptics = mat === 'liquid' || mat === 'ios-liquid';
    const useDualZone =
      isLiquidOptics && pUnit > 0.01 && Boolean(mapUrlRef.current) && canSvgBackdropRef.current;

    if (useDualZone) {
      updateSvgFilters(
        'liquid-svg',
        pUnit * MAX_BG_REFRACT_SCALE,
        pUnit * MAX_FG_REFRACT_SCALE,
        curW,
        curH,
      );
      if (refractWrapRef.current) {
        const hi = RING_HOLE_INSET_PX;
        const hw = Math.max(0, curW - hi * 2);
        const hh = Math.max(0, curH - hi * 2);
        if (hw > 1 && hh > 1) {
          const hr = Math.min(hw, hh) / 2;
          const hLeft = hi + hr;
          const hRight = hi + hw - hr;
          const hBot = hi + hh;
          refractWrapRef.current.style.clipPath = `path(evenodd, "M -4 -4 H ${(curW + 4).toFixed(2)} V ${(curH + 4).toFixed(2)} H -4 Z M ${hLeft.toFixed(2)} ${hi.toFixed(2)} H ${hRight.toFixed(2)} A ${hr.toFixed(2)} ${hr.toFixed(2)} 0 0 1 ${hRight.toFixed(2)} ${hBot.toFixed(2)} H ${hLeft.toFixed(2)} A ${hr.toFixed(2)} ${hr.toFixed(2)} 0 0 1 ${hLeft.toFixed(2)} ${hi.toFixed(2)} Z")`;
        } else {
          refractWrapRef.current.style.clipPath = 'none';
        }
      }
      if (coreRef.current) {
        if (!cache.coreActive) {
          cache.coreActive = true;
          coreRef.current.style.display = '';
          coreRef.current.style.clipPath = `inset(${CORE_INSET_PX}px round 9999px)`;
        }
      }
      if (coreCloneRef.current) coreCloneRef.current.style.transform = revTranslate;
      if (coreMagnifyRef.current) coreMagnifyRef.current.style.transform = magScale;
    } else {
      if (cache.coreActive) {
        cache.coreActive = false;
        if (refractWrapRef.current) refractWrapRef.current.style.clipPath = 'none';
        if (coreRef.current) coreRef.current.style.display = 'none';
      }
      if (pUnit > 0.01) {
        if (isLiquidOptics) {
          updateSvgFilters('liquid-fallback', 0);
        } else if (mat === 'blur') {
          updateSvgFilters('blur-glass', 0);
        } else {
          updateSvgFilters('none', 0);
        }
      } else {
        updateSvgFilters('none', 0);
      }
    }

    // 底层精确 evenodd 镂空：跨越水滴边界时一刀切半变色、零重影；末段消融进 [ + ] 时提前撤去
    if (baseContentRef.current) {
      if (dropletOpacity >= 0.99) {
        const cx0 = p.x - curW / 2;
        const cy0 = layout.dockH / 2 - curH / 2;
        const r = Math.min(curW, curH) / 2;
        const outerX0 = -28;
        const outerY0 = -28;
        const outerX1 = layout.dockW + 28;
        const outerY1 = layout.dockH + 28;
        const rightArcX = cx0 + curW - r;
        const leftArcX = cx0 + r;
        const botY = cy0 + curH;
        baseContentRef.current.style.clipPath = `path(evenodd, "M ${outerX0} ${outerY0} H ${outerX1} V ${outerY1} H ${outerX0} Z M ${leftArcX.toFixed(2)} ${cy0.toFixed(2)} H ${rightArcX.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${rightArcX.toFixed(2)} ${botY.toFixed(2)} H ${leftArcX.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${leftArcX.toFixed(2)} ${cy0.toFixed(2)} Z")`;
      } else {
        baseContentRef.current.style.clipPath = 'none';
      }
    }
    },
    [syncShellBackdrop, updateSvgFilters],
  );

  const startLoop = useCallback(() => {
    const p = physicsRef.current;
    if (p.rafId) return;
    p.lastTs = performance.now();
    setRafStatus(true);

    const step = (now) => {
      const rawDt = Math.min(0.032, Math.max(0.001, (now - p.lastTs) / 1000));
      p.lastTs = now;
      const speedFactor = 1 / clamp(motionScaleRef.current || 1, 0.4, 2);
      const totalDt = rawDt * speedFactor;
      const subSteps = Math.max(1, Math.min(8, Math.ceil(totalDt / 0.016)));
      const dt = totalDt / subSteps;

      const layout = layoutRef.current;
      const pt = pointerRef.current;
      const reduced = prefersReducedMotion();
      let targetJelly = 0;

      for (let s = 0; s < subSteps; s += 1) {
        // 1. 水平跟随弹簧（恢复灵动水感追随惯性，左右完全对称）
        const kX = pt.dragging ? 600 : 440;
        const dX = pt.dragging ? 36 : 28;
        const aX = (p.targetX - p.x) * kX - p.vx * dX;
        const prevVx = p.vx;
        p.vx += aX * dt;
        p.x += p.vx * dt;

        // 对称撞边硬墙（直接清零外冲速度，防止反弹速度误触发边缘鼓圆）
        if (layout.ready) {
          const hardMin = layout.minX - EDGE_MAX_OFFSET;
          const hardMax = layout.maxX + EDGE_MAX_OFFSET;
          if (p.x < hardMin) {
            p.x = hardMin;
            p.vx = 0;
          } else if (p.x > hardMax) {
            p.x = hardMax;
            p.vx = 0;
          }
        }

        // 2. 按下破界扩张弹簧（恢复 ζ≈0.52 灵动按下弹跳）
        const expanding = p.targetExpand > 0.5;
        const kE = expanding ? 540 : 460;
        const dE = expanding ? (reduced ? 46 : 24) : (reduced ? 44 : 32);
        const aE = (p.targetExpand - p.expand) * kE - p.vExpand * dE;
        p.vExpand += aE * dt;
        p.expand += p.vExpand * dt;

        // 3. 专属体积守恒水感果冻纵横比弹簧（恢复 ζ≈0.43 饱满 Q 弹水波）
        if (reduced) {
          p.jelly = 0;
          p.vJelly = 0;
        } else {
          const pUnitNow = clamp(p.expand, 0, 1);
          const absVx = Math.abs(p.vx);

          // 计算左右对称边缘外漏深度
          let overLeft = 0;
          let overRight = 0;
          if (layout.ready) {
            overLeft = Math.max(0, layout.minX - p.x);
            overRight = Math.max(0, p.x - layout.maxX);
          }
          const overDepth = Math.max(overLeft, overRight);

          // 驱动 A：双向高速拉伸（恢复饱满水感拉宽压扁）
          const speedStretch =
            Math.tanh(Math.max(0, absVx - 60) / 850) * (pt.dragging ? 0.25 : 0.18);

          // 驱动 B：中段急停 / 折返惯性挤压（饱满 Q 弹，边缘侧漏区让位给轻度外拉延展）
          const accel = (p.vx - prevVx) / Math.max(dt, 1e-4);
          const isDecelOrReverse = prevVx * accel < 0 || Math.sign(p.vx) !== Math.sign(prevVx);
          if (overDepth <= 1 && isDecelOrReverse && Math.abs(accel) > 1200 && pUnitNow > 0.25) {
            const decelMag = Math.min(1, (Math.abs(accel) - 1200) / 9000);
            p.vJelly -= decelMag * 3.4 * dt * 60;
          }

          // 驱动 C：左右对称边缘微拉张力（保持 ~10px 清爽侧漏同时带柔韧水感）
          const edgeRatio = EDGE_MAX_OFFSET > 0 ? clamp(overDepth / EDGE_MAX_OFFSET, 0, 1) : 0;
          const edgeStretch = edgeRatio * 0.04;
          const rawTargetJelly = Math.max(speedStretch, edgeStretch);
          // 静止收拢时强制归零保证几何端正
          const jellyFade = pt.active || pUnitNow >= 0.15 ? 1 : clamp(pUnitNow / 0.15, 0, 1);
          targetJelly = clamp(rawTargetJelly * jellyFade, JELLY_MIN, JELLY_MAX);

          const aJ = (targetJelly - p.jelly) * 340 - p.vJelly * 16;
          p.vJelly += aJ * dt;
          p.jelly += p.vJelly * dt;
          if (p.jelly < JELLY_MIN) {
            p.jelly = JELLY_MIN;
            if (p.vJelly < 0) p.vJelly = -p.vJelly * 0.25;
          } else if (p.jelly > JELLY_MAX) {
            p.jelly = JELLY_MAX;
            if (p.vJelly > 0) p.vJelly = -p.vJelly * 0.25;
          }
        }

        // 4. 居中 [ + ] 静止尺寸与融合权重（拖拽期间始终保持 0）
        const aB = (p.targetEntryBlend - p.entryBlend) * 620 - p.vEntryBlend * 50;
        p.vEntryBlend += aB * dt;
        p.entryBlend += p.vEntryBlend * dt;

        // 5. 液滴汇入 [ + ] 瞬间的弹性承接反馈（scale 1 -> 1.035 -> 1）
        if (
          p.entryMergePending &&
          p.targetEntryBlend > 0.5 &&
          p.targetExpand < 0.5 &&
          p.expand <= 0.24 &&
          layout.centers.entry != null &&
          Math.abs(p.x - layout.centers.entry) < 12
        ) {
          p.entryMergePending = false;
          p.vEntryBump = reduced ? 0 : 1.65;
        }
        const aBump = -p.entryBump * 520 - p.vEntryBump * 26;
        p.vEntryBump += aBump * dt;
        p.entryBump += p.vEntryBump * dt;

        p.prevVx = p.vx;
      }

      // 有限值安全兜底
      if (
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.vx) ||
        !Number.isFinite(p.expand) ||
        !Number.isFinite(p.vExpand) ||
        !Number.isFinite(p.jelly) ||
        !Number.isFinite(p.vJelly) ||
        !Number.isFinite(p.entryBlend) ||
        !Number.isFinite(p.vEntryBlend) ||
        !Number.isFinite(p.entryBump) ||
        !Number.isFinite(p.vEntryBump)
      ) {
        p.x = Number.isFinite(p.targetX) ? p.targetX : layout.minX || 0;
        p.vx = 0;
        p.prevVx = 0;
        p.expand = p.targetExpand;
        p.vExpand = 0;
        p.jelly = 0;
        p.vJelly = 0;
        p.entryBlend = p.targetEntryBlend;
        p.vEntryBlend = 0;
        p.entryBump = 0;
        p.vEntryBump = 0;
        p.entryMergePending = false;
        p.rafId = 0;
        applyDom();
        setRafStatus(false);
        return;
      }

      applyDom();

      const settledX = Math.abs(p.targetX - p.x) < 0.25 && Math.abs(p.vx) < 2;
      const settledE = Math.abs(p.targetExpand - p.expand) < 0.005 && Math.abs(p.vExpand) < 0.025;
      const settledJ = Math.abs(targetJelly - p.jelly) < 0.002 && Math.abs(p.vJelly) < 0.015;
      const settledB =
        Math.abs(p.targetEntryBlend - p.entryBlend) < 0.005 && Math.abs(p.vEntryBlend) < 0.03;
      const settledBump = Math.abs(p.entryBump) < 0.0008 && Math.abs(p.vEntryBump) < 0.005;

      if (
        settledX &&
        settledE &&
        settledJ &&
        settledB &&
        settledBump &&
        !pt.active &&
        !pt.pulseActive
      ) {
        p.x = p.targetX;
        p.vx = 0;
        p.prevVx = 0;
        p.expand = p.targetExpand;
        p.vExpand = 0;
        p.jelly = 0;
        p.vJelly = 0;
        p.entryBlend = p.targetEntryBlend;
        p.vEntryBlend = 0;
        p.entryBump = 0;
        p.vEntryBump = 0;
        p.entryMergePending = false;
        p.rafId = 0;
        applyDom();
        setRafStatus(false);
        return;
      }

      p.rafId = requestAnimationFrame(step);
    };

    p.rafId = requestAnimationFrame(step);
  }, [applyDom, setRafStatus]);

  const schedulePulseEnd = useCallback(
    (alreadyElapsedMs = 0, targetKey = null) => {
      clearPulse();
      const totalMs = Math.round(210 * clamp(motionScaleRef.current || 1, 0.5, 1.5));
      const remain = Math.max(0, totalMs - alreadyElapsedMs);
      const finishPulse = () => {
        if (pointerRef.current.active) return;
        const p = physicsRef.current;
        const endKey = targetKey ?? pageRef.current;
        const toEntry = endKey === 'entry';
        p.targetExpand = 0;
        p.targetEntryBlend = toEntry ? 1 : 0;
        p.entryMergePending = toEntry;
        startLoop();
      };
      if (remain <= 8) {
        finishPulse();
        return;
      }
      pointerRef.current.pulseActive = true;
      pointerRef.current.pulseTimer = setTimeout(() => {
        pointerRef.current.pulseTimer = 0;
        pointerRef.current.pulseActive = false;
        finishPulse();
      }, remain);
    },
    [clearPulse, startLoop],
  );

  // 动态测算 4 槽中心与尺寸，并按需生成斯涅尔定律弯月面位移贴图（拖拽中绝不重建 canvas）
  const measureAndSync = useCallback(
    (forceSnap = false) => {
      const navEl = navRef.current;
      if (!navEl) return;
      const navRect = navEl.getBoundingClientRect();
      const p = physicsRef.current;
      const baseNavLeft = navRect.left;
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
        const left = r.left - baseNavLeft;
        const cx = left + r.width / 2;
        centers[key] = cx;
        slots[key] = { left, width: r.width, height: r.height, center: cx };
        widths.push(r.width);
      }

      if (widths.length === 0) return;

      let entryW = 58;
      let entryH = 42;
      const entryEl = entryRef.current;
      if (entryEl) {
        const r = entryEl.getBoundingClientRect();
        entryW = entryEl.offsetWidth || r.width || 58;
        entryH = entryEl.offsetHeight || r.height || 42;
        if (r.width > 0) {
          const left = r.left - baseNavLeft;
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
      const restH = Math.max(40, dockH - 12);
      const activeW = Math.round(restW + 26);
      const activeH = Math.round(dockH + 10);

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

      if (materialRef.current === 'liquid' || materialRef.current === 'ios-liquid') {
        if (
          mapDimsRef.current.w !== activeW ||
          mapDimsRef.current.h !== activeH ||
          !mapUrlRef.current
        ) {
          mapDimsRef.current = { w: activeW, h: activeH };
          const url = buildDropletDisplacementMap(activeW, activeH, DROPLET_BEZEL);
          mapUrlRef.current = url;
          setDropletMapUrl(url);
        }
      }
      if (materialRef.current === 'ios-liquid') {
        const sw = Math.round(dockW);
        const sh = Math.round(dockH);
        if (
          sw >= 48 &&
          sh >= 24 &&
          (shellMapDimsRef.current.w !== sw ||
            shellMapDimsRef.current.h !== sh ||
            !shellMapUrlRef.current)
        ) {
          shellMapDimsRef.current = { w: sw, h: sh };
          const sUrl = buildDropletDisplacementMap(sw, sh, SHELL_BEZEL);
          shellMapUrlRef.current = sUrl;
          setShellMapUrl(sUrl);
        }
      }

      const curPage = pageRef.current;
      const widthChanged = Math.abs(prevDockW - dockW) > 0.5;
      if (!p.initialized || forceSnap) {
        const target = centers[curPage] ?? centers.dashboard ?? minX;
        const onEntry = curPage === 'entry';
        p.x = target;
        p.targetX = target;
        p.vx = 0;
        p.prevVx = 0;
        p.jelly = 0;
        p.vJelly = 0;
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
      setRafStatus(Boolean(p.rafId));
    },
    [applyDom, setRafStatus],
  );

  useLayoutEffect(() => {
    measureAndSync(true);
  }, [measureAndSync]);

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

  useEffect(() => {
    // 切换材质时重置 DOM 滤镜缓存以立即生效
    domCacheRef.current.backdropMode = '';
    domCacheRef.current.fgFilterMode = '';
    domCacheRef.current.shellBackdropMode = '';
    domCacheRef.current.coreActive = false;
    domCacheRef.current.filterW = 0;
    domCacheRef.current.filterH = 0;
    if (material === 'liquid' || material === 'ios-liquid') {
      const { activeW, activeH, dockW, dockH } = layoutRef.current;
      if (
        activeW > 0 &&
        activeH > 0 &&
        (mapDimsRef.current.w !== activeW || mapDimsRef.current.h !== activeH || !mapUrlRef.current)
      ) {
        mapDimsRef.current = { w: activeW, h: activeH };
        const url = buildDropletDisplacementMap(activeW, activeH, DROPLET_BEZEL);
        mapUrlRef.current = url;
        setDropletMapUrl(url);
      }
      if (material === 'ios-liquid') {
        const sw = Math.round(dockW);
        const sh = Math.round(dockH);
        if (
          sw >= 48 &&
          sh >= 24 &&
          (shellMapDimsRef.current.w !== sw ||
            shellMapDimsRef.current.h !== sh ||
            !shellMapUrlRef.current)
        ) {
          shellMapDimsRef.current = { w: sw, h: sh };
          const sUrl = buildDropletDisplacementMap(sw, sh, SHELL_BEZEL);
          shellMapUrlRef.current = sUrl;
          setShellMapUrl(sUrl);
        }
      }
    }
    syncShellBackdrop();
    applyDom();
  }, [material, syncShellBackdrop, applyDom]);

  // 4 页横滑轻盈亮环联动（关闭重型 SVG 折射保 60fps）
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
            setRafStatus(false);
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
          const nudge = clamp(-swState.edgeDampedRatio * 3, -3, 3);
          sw.x = clamp(fromSlot.center + nudge, layout.minX - 3, layout.maxX + 3);
          sw.width = swState.fromKey === 'entry' ? layout.entryW : layout.restW;
          sw.height = swState.fromKey === 'entry' ? layout.entryH : layout.restH;
          sw.entryBlend = swState.fromKey === 'entry' ? 1 : 0;
          sw.glow = Math.min(Math.abs(swState.edgeDampedRatio) * 0.35, 0.35);
          if (sw.previewKey !== null) {
            sw.previewKey = null;
            setSwipePreviewPage(null);
          }
        } else {
          const fromRestW = swState.fromKey === 'entry' ? layout.entryW : fromSlot.width;
          const toRestW = swState.toKey === 'entry' ? layout.entryW : toSlot.width;
          const fromRestH = swState.fromKey === 'entry' ? layout.entryH : layout.restH;
          const toRestH = swState.toKey === 'entry' ? layout.entryH : layout.restH;
          const fromEntry = swState.fromKey === 'entry' ? 1 : 0;
          const toEntry = swState.toKey === 'entry' ? 1 : 0;

          const glow = Math.sin(absP * Math.PI);
          const puff = glow * 0.5 + absP * 0.15;
          sw.x = fromSlot.center + (toSlot.center - fromSlot.center) * absP;
          sw.width = fromRestW + (toRestW - fromRestW) * absP + puff * 10;
          sw.height = fromRestH + (toRestH - fromRestH) * absP + puff * 5;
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

        const targetKey = swState.targetKey;
        if (DOCK_KEY_SET.has(targetKey)) {
          prevPageRef.current = targetKey;
        }
        setSwipePreviewPage(swState.committed ? targetKey : null);

        if (wasActive && layout.ready && layout.centers[targetKey] != null) {
          const toEntry = targetKey === 'entry';
          p.x = lastX;
          p.vx = 0;
          p.prevVx = 0;
          p.jelly = 0;
          p.vJelly = 0;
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

      if (sw.active || sw.measured || sw.previewKey !== null) {
        sw.active = false;
        sw.measured = false;
        sw.previewKey = null;
        setSwipePreviewPage(null);
        applyDom();
      }
    });
  }, [measureAndSync, clearPulse, applyDom, startLoop, setRafStatus]);

  // 外部路由变化同步液滴脉冲（脉冲期间保持完整水晶滴，落位后再消融进 [ + ]）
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
      p.targetX = target;
      p.targetEntryBlend = 0;
      p.targetExpand = 1;
      p.entryMergePending = false;
      startLoop();
      schedulePulseEnd(0, page);
    }
  }, [page, startLoop, schedulePulseEnd]);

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

  // 统一 Pointer Events 手势分流（触摸拖拽跨槽触发安卓轻震，输入合并至 rAF 绝不在 move 内写 DOM）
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
      const p = physicsRef.current;
      const localX = e.clientX - navRect.left;
      const pt = pointerRef.current;
      const layout = layoutRef.current;

      pt.active = true;
      pt.dragging = false;
      pt.pointerId = e.pointerId;
      pt.pointerType = e.pointerType || 'mouse';
      pt.startClientX = e.clientX;
      pt.startClientY = e.clientY;
      pt.pulseStartTs = performance.now();

      const startKey = getNearestKey(localX);
      pt.startKey = startKey;
      pt.hoverKey = startKey;

      const startCenter = layout.centers[startKey] ?? clampTargetX(localX, layout.minX, layout.maxX);
      p.targetX = startCenter;
      p.targetExpand = 1;
      // 按下瞬间强制保持完整水晶滴（离开 [ + ] 从中心膨出；按在 [ + ] 上也不预先消融）
      p.targetEntryBlend = 0;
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
      const p = physicsRef.current;
      const localX = e.clientX - navRect.left;
      const layout = layoutRef.current;

      const clampedX = clampTargetX(localX, layout.minX, layout.maxX);
      const hoverKey = getNearestKey(clampedX);

      // 触摸跨槽位触发单次轻触微震动（去重防连震，桌面端静默）
      if (hoverKey !== pt.hoverKey) {
        pt.hoverKey = hoverKey;
        triggerDockSelectionHaptic(pt.pointerType === 'touch');
      }

      // 拖拽期间强制保持完整水晶滴强折射与色散，划过 [ + ] 绝不消融
      p.targetX = clampedX;
      p.targetExpand = 1;
      p.targetEntryBlend = 0;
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
      pt.hoverKey = null;

      const p = physicsRef.current;
      const layout = layoutRef.current;
      const curPage = pageRef.current;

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

      if (startKey && DOCK_KEY_SET.has(startKey)) {
        markSkipClick();
        const toEntry = startKey === 'entry';
        if (startKey === curPage) {
          if (layout.centers[startKey] != null) {
            p.targetX = layout.centers[startKey];
          }
          p.targetExpand = 0;
          p.targetEntryBlend = toEntry ? 1 : 0;
          p.entryMergePending = toEntry;
          startLoop();
          dispatchScrollTopRequest(startKey);
        } else {
          if (layout.centers[startKey] != null) {
            p.targetX = layout.centers[startKey];
          }
          p.targetEntryBlend = 0;
          p.entryMergePending = false;
          prevPageRef.current = startKey;
          navigate(startKey, { source: 'click' });
          const elapsed = performance.now() - pulseStartTs;
          schedulePulseEnd(elapsed, startKey);
          startLoop();
        }
      }
    },
    [markSkipClick, navigate, getNearestKey, schedulePulseEnd, startLoop],
  );

  const onPointerUp = useCallback((e) => finishPointer(e, false), [finishPointer]);
  const onPointerCancel = useCallback((e) => finishPointer(e, true), [finishPointer]);

  // 键盘 Enter / Space 激活（e.detail === 0）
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
      if (layout.ready && layout.centers[key] != null) {
        p.targetX = layout.centers[key];
        p.targetEntryBlend = 0;
        p.targetExpand = 1;
        p.entryMergePending = false;
        startLoop();
        schedulePulseEnd(0, key);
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
      backdropGlassRef,
      activeBgRef,
      refractWrapRef,
      refractRef,
      magnifyRef,
      cloneRef,
      coreRef,
      coreMagnifyRef,
      coreCloneRef,
      rimRef,
      bgFilterRef,
      bgFeImageRef,
      bgDispRRef,
      bgDispGRef,
      bgDispBRef,
      fgFilterRef,
      fgFeImageRef,
      fgDispRef,
      entryRef,
      entryCloneRef,
      entryCoreCloneRef,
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
    shellMapUrl,
  };
}
