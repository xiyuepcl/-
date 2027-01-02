// 统一图表长按查数 Tooltip 控制器：
// - 彻底关闭悬停与轻点弹窗，兼容手机触屏（240ms + 单次轻震）与桌面鼠标左键（180ms + 静默无震动）
// - 每个图表实例持有唯一 instanceId，隔离计时器、查数态与浮窗节点（同页多环图互不干扰）
// - 仅对内层 .fenji-tip-card 施加显隐动效，绝不改动外层 .fenji-tip-wrap 的内联 translate3d 坐标
import { triggerLongPressHaptic } from './haptics';

let nextInstanceSeq = 0;
let activeInspectCount = 0;

/** 供外层横滑引擎查询：当前是否有任意图表处于长按查数态 */
export function isChartInspecting() {
  return activeInspectCount > 0;
}

export function createChartInstanceId() {
  nextInstanceSeq += 1;
  return `ec-${nextInstanceSeq}`;
}

const ENTER_CLASS = 'is-tip-entering';
const GLIDE_CLASS = 'is-tip-gliding';
const NUDGE_CLASS = 'is-tip-nudge';
const LEAVING_CLASS = 'is-tip-leaving';
const ENTER_BASE_MS = 210;
const LEAVE_BASE_MS = 175;
const NUDGE_BASE_MS = 160;

function getEffectiveMotionScale() {
  if (typeof window === 'undefined') return 1;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 0.5;
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue('--motion-scale');
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0.5, Math.min(1.5, n));
}

/**
 * 在图表手势容器上挂载统一的长按查数 Tooltip 控制器：
 * @param {import('echarts').ECharts} chart
 * @param {HTMLElement} gestureEl - 接收按下/拖动事件的容器（如画布容器或整个环图卡片）
 * @param {Object} options
 * @param {HTMLElement} [options.chartEl] - ECharts canvas 宿主元素（默认等于 gestureEl）
 * @param {string} [options.instanceId] - 实例唯一 ID
 * @param {number} [options.touchDelayMs=240]
 * @param {number} [options.mouseDelayMs=180]
 * @param {number} [options.moveTolerance=8]
 * @param {boolean} [options.singleMetricFallback=false] - 单指标环图任意位置兜底显示 dataIndex 0
 * @param {(x: number, y: number) => void} [options.onTap] - 短按/轻点回调（不触发 Tooltip）
 */
export function attachLongPressTooltip(chart, gestureEl, options = {}) {
  if (!chart || !gestureEl) return () => {};

  const chartEl = options.chartEl || gestureEl;
  const instanceId = options.instanceId || createChartInstanceId();
  const touchDelayMs = options.touchDelayMs ?? 240;
  const mouseDelayMs = options.mouseDelayMs ?? 180;
  const moveTolerance = options.moveTolerance ?? 8;
  const singleMetricFallback = Boolean(options.singleMetricFallback);
  const onTap = options.onTap;

  const tipClass = `fenji-tip-${instanceId}`;

  const state = {
    mode: 'idle', // 'idle' | 'pending' | 'active' | 'canceled'
    inputKind: null, // 'touch' | 'mouse'
    touchId: null,
    startClientX: 0,
    startClientY: 0,
    lastChartX: 0,
    lastChartY: 0,
    holdTimer: 0,
    enterTimer: 0,
    nudgeTimer: 0,
    hideTimer: 0,
    glideRafId: 0,
    rafId: 0,
    lastTipSig: '',
    lastTouchEndTs: 0,
    windowBound: false,
    countedActive: false,
    highlighted: null, // { seriesIndex, dataIndex }
  };

  const setInspectActive = (on) => {
    if (on && !state.countedActive) {
      state.countedActive = true;
      activeInspectCount += 1;
    } else if (!on && state.countedActive) {
      state.countedActive = false;
      activeInspectCount = Math.max(0, activeInspectCount - 1);
    }
  };

  const clearHoldTimer = () => {
    if (state.holdTimer) {
      window.clearTimeout(state.holdTimer);
      state.holdTimer = 0;
    }
  };

  const clearEnterTimer = () => {
    if (state.enterTimer) {
      window.clearTimeout(state.enterTimer);
      state.enterTimer = 0;
    }
  };

  const clearNudgeTimer = () => {
    if (state.nudgeTimer) {
      window.clearTimeout(state.nudgeTimer);
      state.nudgeTimer = 0;
    }
  };

  const stopGlideRaf = () => {
    if (state.glideRafId) {
      window.cancelAnimationFrame(state.glideRafId);
      state.glideRafId = 0;
    }
  };

  const clearHideTimer = () => {
    if (state.hideTimer) {
      window.clearTimeout(state.hideTimer);
      state.hideTimer = 0;
    }
  };

  const stopRaf = () => {
    if (state.rafId) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
  };

  const findTipWrap = () => {
    return (
      chartEl.querySelector(`.${tipClass}`) ||
      (typeof document !== 'undefined' ? document.querySelector(`.${tipClass}`) : null)
    );
  };

  const toChartPoint = (clientX, clientY) => {
    const r = chartEl.getBoundingClientRect();
    return {
      x: clientX - r.left,
      y: clientY - r.top,
    };
  };

  const findTouch = (list, id) => {
    if (!list || id == null) return null;
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].identifier === id) return list[i];
    }
    return null;
  };

  const extractDataIndexFromTarget = (displayable) => {
    let cur = displayable;
    while (cur) {
      const innerKey = Object.keys(cur).find((k) => k.startsWith('__ec_inner_'));
      if (innerKey && cur[innerKey] && Number.isFinite(cur[innerKey].dataIndex)) {
        return {
          seriesIndex: Number.isFinite(cur[innerKey].seriesIndex) ? cur[innerKey].seriesIndex : 0,
          dataIndex: cur[innerKey].dataIndex,
        };
      }
      cur = cur.parent;
    }
    return null;
  };

  const syncHighlight = (next) => {
    if (chart.isDisposed()) return;
    const prev = state.highlighted;
    if (prev && next && prev.seriesIndex === next.seriesIndex && prev.dataIndex === next.dataIndex) {
      return;
    }
    try {
      if (prev) {
        chart.dispatchAction({
          type: 'downplay',
          seriesIndex: prev.seriesIndex,
          dataIndex: prev.dataIndex,
        });
      }
      if (next) {
        chart.dispatchAction({
          type: 'highlight',
          seriesIndex: next.seriesIndex,
          dataIndex: next.dataIndex,
        });
      }
    } catch {
      /* ignore */
    }
    state.highlighted = next || null;
  };

  const clearHighlight = () => {
    if (!state.highlighted || chart.isDisposed()) {
      state.highlighted = null;
      return;
    }
    try {
      chart.dispatchAction({
        type: 'downplay',
        seriesIndex: state.highlighted.seriesIndex,
        dataIndex: state.highlighted.dataIndex,
      });
    } catch {
      /* ignore */
    }
    state.highlighted = null;
  };

  const hideTipNow = () => {
    if (chart.isDisposed()) return;
    try {
      chart.dispatchAction({ type: 'hideTip' });
      chart.dispatchAction({ type: 'updateAxisPointer', currTrigger: 'leave' });
    } catch {
      /* ignore */
    }
    clearHighlight();
  };

  const showTipAt = (cx, cy) => {
    if (chart.isDisposed()) return;
    try {
      const model = chart.getModel?.();
      const seriesList = model?.getSeries?.() ?? [];
      const primaryType = seriesList[0]?.subType;

      // 单指标环形得分率小图：先尝试精准命中，未命中细环描边时自动兜底 dataIndex 0
      if (singleMetricFallback) {
        const hoverRes = chart.getZr?.()?.handler?.findHover?.(cx, cy);
        const info = extractDataIndexFromTarget(hoverRes?.target);
        const target =
          info && info.dataIndex === 0 ? info : { seriesIndex: 0, dataIndex: 0 };
        syncHighlight(target);
        chart.dispatchAction({
          type: 'showTip',
          seriesIndex: target.seriesIndex,
          dataIndex: target.dataIndex,
        });
        return;
      }

      // 雷达图：优先按 (x, y) 命中顶点；落在多边形内部或空白边缘未命中时兜底主序列
      if (primaryType === 'radar') {
        const hoverRes = chart.getZr?.()?.handler?.findHover?.(cx, cy);
        const info = extractDataIndexFromTarget(hoverRes?.target);
        if (info) {
          syncHighlight(info);
          chart.dispatchAction({
            type: 'showTip',
            seriesIndex: info.seriesIndex,
            dataIndex: info.dataIndex,
          });
        } else {
          const fallback = { seriesIndex: 0, dataIndex: 0 };
          syncHighlight(fallback);
          chart.dispatchAction({
            type: 'showTip',
            seriesIndex: fallback.seriesIndex,
            dataIndex: fallback.dataIndex,
          });
        }
        return;
      }

      // 多扇区饼图 / 环图：优先按 (x, y) 精准命中并高亮扇区，支持拖动平滑切换
      if (primaryType === 'pie') {
        const hoverRes = chart.getZr?.()?.handler?.findHover?.(cx, cy);
        const info = extractDataIndexFromTarget(hoverRes?.target);
        if (info) {
          syncHighlight(info);
          chart.dispatchAction({
            type: 'showTip',
            seriesIndex: info.seriesIndex,
            dataIndex: info.dataIndex,
          });
          return;
        }
        clearHighlight();
        chart.dispatchAction({ type: 'showTip', x: cx, y: cy });
        return;
      }

      // 坐标轴类图表（折线 / 平滑曲线 / 柱状图等）：将坐标钳制到 grid 绘图区内丝滑切点
      const coordSys = model?.getComponent?.('grid', 0)?.coordinateSystem;
      if (coordSys) {
        const rect = coordSys.getRect();
        const clampedX = Math.max(rect.x + 1, Math.min(rect.x + rect.width - 1, cx));
        const clampedY = Math.max(rect.y + 1, Math.min(rect.y + rect.height - 1, cy));
        chart.dispatchAction({ type: 'showTip', x: clampedX, y: clampedY });
        return;
      }

      chart.dispatchAction({ type: 'showTip', x: cx, y: cy });
    } catch {
      /* ignore */
    }
  };

  const readTipSig = (wrap) => {
    if (!wrap) return '';
    // 仅以内容文本作为切点签名：真正切换新场次/新扇区时才触发一次微呼吸，同一点内微移零抖动
    return wrap.textContent || '';
  };

  const triggerNudge = (wrap) => {
    if (!wrap) return;
    clearNudgeTimer();
    const nudgeMs = Math.round(NUDGE_BASE_MS * getEffectiveMotionScale());
    wrap.classList.remove(NUDGE_CLASS);
    void wrap.offsetWidth;
    wrap.classList.add(NUDGE_CLASS);
    state.nudgeTimer = window.setTimeout(() => {
      state.nudgeTimer = 0;
      const w = findTipWrap();
      if (w) w.classList.remove(NUDGE_CLASS);
    }, nudgeMs + 25);
  };

  const applyEnterClass = () => {
    clearEnterTimer();
    const wrap = findTipWrap();
    if (!wrap) return;
    const enterMs = Math.round(ENTER_BASE_MS * getEffectiveMotionScale());
    wrap.classList.remove(LEAVING_CLASS, GLIDE_CLASS, NUDGE_CLASS, ENTER_CLASS);
    // 确保浏览器识别新的入场动画起点
    void wrap.offsetWidth;
    wrap.classList.add(ENTER_CLASS);
    state.enterTimer = window.setTimeout(() => {
      state.enterTimer = 0;
      const w = findTipWrap();
      if (w) w.classList.remove(ENTER_CLASS);
    }, enterMs + 25);
  };

  const scheduleEnableGlide = () => {
    stopGlideRaf();
    // 双 rAF 确保首次弹出帧已按真实坐标绘制完毕，随后再启用 145ms 切点丝滑滑移
    state.glideRafId = window.requestAnimationFrame(() => {
      state.glideRafId = window.requestAnimationFrame(() => {
        state.glideRafId = 0;
        if (state.mode !== 'active') return;
        const wrap = findTipWrap();
        if (wrap) wrap.classList.add(GLIDE_CLASS);
      });
    });
  };

  const scheduleLeaveHide = () => {
    clearEnterTimer();
    clearNudgeTimer();
    stopGlideRaf();
    clearHideTimer();
    const wrap = findTipWrap();
    if (wrap) {
      wrap.classList.remove(ENTER_CLASS, NUDGE_CLASS, GLIDE_CLASS);
      wrap.classList.add(LEAVING_CLASS);
    }
    const hideDelayMs = Math.round(LEAVE_BASE_MS * getEffectiveMotionScale()) + 15;
    state.hideTimer = window.setTimeout(() => {
      state.hideTimer = 0;
      hideTipNow();
      // 保留 LEAVING_CLASS 直到下一次进入查数态时再移除，彻底杜绝隐藏前夕 opacity 0->1 反弹闪现
    }, hideDelayMs);
  };

  const enterInspectMode = () => {
    if (state.mode !== 'pending') return;
    // 快速重按保护：取消上一次尚未完成的退场与滑移，保证原地弹性弹出零飞入
    clearHideTimer();
    clearEnterTimer();
    clearNudgeTimer();
    stopGlideRaf();
    const prevWrap = findTipWrap();
    if (prevWrap) {
      prevWrap.classList.remove(LEAVING_CLASS, GLIDE_CLASS, NUDGE_CLASS);
    }

    state.mode = 'active';
    setInspectActive(true);

    showTipAt(state.lastChartX, state.lastChartY);
    const wrap = findTipWrap();
    state.lastTipSig = readTipSig(wrap);
    applyEnterClass();
    scheduleEnableGlide();

    // 唯一震动时机：长按到达阈值正式弹出 Tooltip 那一瞬间（桌面鼠标静默跳过）
    triggerLongPressHaptic(state.inputKind === 'touch');
  };

  const scheduleMoveTip = () => {
    if (state.rafId) return;
    state.rafId = window.requestAnimationFrame(() => {
      state.rafId = 0;
      if (state.mode !== 'active') return;
      showTipAt(state.lastChartX, state.lastChartY);
      const wrap = findTipWrap();
      const sig = readTipSig(wrap);
      if (sig && sig !== state.lastTipSig) {
        state.lastTipSig = sig;
        if (wrap && !wrap.classList.contains(ENTER_CLASS)) {
          triggerNudge(wrap);
        }
      }
    });
  };

  const unbindWindow = () => {
    if (!state.windowBound) return;
    state.windowBound = false;
    window.removeEventListener('pointerup', onGlobalEnd, true);
    window.removeEventListener('pointercancel', onGlobalCancel, true);
    window.removeEventListener('mouseup', onGlobalMouseUp, true);
    window.removeEventListener('mousemove', onGlobalMouseMove, true);
    window.removeEventListener('touchend', onGlobalTouchEnd, true);
    window.removeEventListener('touchcancel', onGlobalCancel, true);
    window.removeEventListener('blur', onGlobalCancel);
  };

  const bindWindow = () => {
    if (state.windowBound) return;
    state.windowBound = true;
    window.addEventListener('pointerup', onGlobalEnd, true);
    window.addEventListener('pointercancel', onGlobalCancel, true);
    window.addEventListener('mouseup', onGlobalMouseUp, true);
    window.addEventListener('mousemove', onGlobalMouseMove, true);
    window.addEventListener('touchend', onGlobalTouchEnd, true);
    window.addEventListener('touchcancel', onGlobalCancel, true);
    window.addEventListener('blur', onGlobalCancel);
  };

  const finishInteraction = (allowTap, endX, endY) => {
    const prevMode = state.mode;
    const prevKind = state.inputKind;

    clearHoldTimer();
    stopRaf();
    unbindWindow();
    setInspectActive(false);

    if (prevKind === 'touch') {
      state.lastTouchEndTs = performance.now();
    }

    state.mode = 'idle';
    state.inputKind = null;
    state.touchId = null;

    if (prevMode === 'active') {
      // 松手立刻启动平滑退场动效，170ms 后再 hideTip，绝不震动
      scheduleLeaveHide();
    } else if (prevMode === 'pending' && allowTap && typeof onTap === 'function') {
      onTap(endX, endY);
    }
  };

  const onGlobalEnd = (e) => {
    if (state.mode === 'idle') {
      unbindWindow();
      return;
    }
    if (state.inputKind === 'mouse' && e.pointerType === 'touch') return;
    if (state.inputKind === 'touch' && e.pointerType === 'mouse') return;
    if (state.inputKind === 'mouse' && typeof e.clientX === 'number') {
      const pt = toChartPoint(e.clientX, e.clientY);
      finishInteraction(true, pt.x, pt.y);
      return;
    }
    finishInteraction(true, state.lastChartX, state.lastChartY);
  };

  const onGlobalMouseUp = (e) => {
    if (state.inputKind !== 'mouse') return;
    const pt = toChartPoint(e.clientX, e.clientY);
    finishInteraction(true, pt.x, pt.y);
  };

  const onGlobalTouchEnd = (e) => {
    if (state.inputKind !== 'touch') return;
    const touch = findTouch(e.changedTouches, state.touchId);
    if (!touch && state.touchId !== null) return;
    const pt = touch ? toChartPoint(touch.clientX, touch.clientY) : { x: state.lastChartX, y: state.lastChartY };
    finishInteraction(true, pt.x, pt.y);
  };

  const onGlobalCancel = () => {
    if (state.mode === 'idle') {
      unbindWindow();
      return;
    }
    finishInteraction(false, state.lastChartX, state.lastChartY);
  };

  const onGlobalMouseMove = (e) => {
    if (state.inputKind !== 'mouse') return;
    if (state.mode === 'idle' || state.mode === 'canceled') return;

    const pt = toChartPoint(e.clientX, e.clientY);
    state.lastChartX = pt.x;
    state.lastChartY = pt.y;

    if (state.mode === 'pending') {
      const dist = Math.hypot(e.clientX - state.startClientX, e.clientY - state.startClientY);
      if (dist > moveTolerance) {
        clearHoldTimer();
        state.mode = 'canceled';
      }
      return;
    }

    // 查数态：阻止默认选中文字与 dataZoom 拖拽冲突，丝滑更新提示框
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    scheduleMoveTip();
  };

  const isInSliderZone = (clientY) => {
    if (chartEl.dataset?.hasSlider !== 'true') return false;
    return clientY >= chartEl.getBoundingClientRect().bottom - 38;
  };

  const onTouchStart = (e) => {
    if (e.touches.length !== 1) {
      if (state.mode !== 'idle') finishInteraction(false, state.lastChartX, state.lastChartY);
      return;
    }
    const touch = e.changedTouches[0];
    if (!touch) return;
    if (isInSliderZone(touch.clientY)) return;

    clearHoldTimer();
    stopRaf();
    const pt = toChartPoint(touch.clientX, touch.clientY);
    state.mode = 'pending';
    state.inputKind = 'touch';
    state.touchId = touch.identifier;
    state.startClientX = touch.clientX;
    state.startClientY = touch.clientY;
    state.lastChartX = pt.x;
    state.lastChartY = pt.y;
    bindWindow();

    state.holdTimer = window.setTimeout(() => {
      state.holdTimer = 0;
      enterInspectMode();
    }, touchDelayMs);
  };

  const onTouchMove = (e) => {
    if (state.inputKind !== 'touch') return;
    if (state.mode === 'idle' || state.mode === 'canceled') return;
    if (e.touches.length !== 1) {
      finishInteraction(false, state.lastChartX, state.lastChartY);
      return;
    }
    const touch = findTouch(e.touches, state.touchId);
    if (!touch) return;

    const pt = toChartPoint(touch.clientX, touch.clientY);
    state.lastChartX = pt.x;
    state.lastChartY = pt.y;

    if (state.mode === 'pending') {
      const dist = Math.hypot(touch.clientX - state.startClientX, touch.clientY - state.startClientY);
      if (dist > moveTolerance) {
        // 未达阈值前位移 > 8px：立刻取消长按，完全放行上下滚屏与左右滑切页
        clearHoldTimer();
        state.mode = 'canceled';
      }
      return;
    }

    // 查数态：阻止冒泡和默认滚动，严防带跑滚动或切页，严禁重复震动
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    scheduleMoveTip();
  };

  const onMouseDown = (e) => {
    // 仅响应鼠标左键，且屏蔽移动端触控结束后的兼容模拟 mousedown
    if (e.button !== 0) return;
    if (performance.now() - state.lastTouchEndTs < 600) return;
    if (isInSliderZone(e.clientY)) return;

    clearHoldTimer();
    stopRaf();
    const pt = toChartPoint(e.clientX, e.clientY);
    state.mode = 'pending';
    state.inputKind = 'mouse';
    state.touchId = null;
    state.startClientX = e.clientX;
    state.startClientY = e.clientY;
    state.lastChartX = pt.x;
    state.lastChartY = pt.y;
    bindWindow();

    state.holdTimer = window.setTimeout(() => {
      state.holdTimer = 0;
      enterInspectMode();
    }, mouseDelayMs);
  };

  const onContextMenu = (e) => {
    e.preventDefault();
  };

  gestureEl.addEventListener('touchstart', onTouchStart, { passive: true });
  gestureEl.addEventListener('touchmove', onTouchMove, { passive: false });
  gestureEl.addEventListener('mousedown', onMouseDown);
  gestureEl.addEventListener('contextmenu', onContextMenu);

  return () => {
    clearHoldTimer();
    clearEnterTimer();
    clearNudgeTimer();
    clearHideTimer();
    stopGlideRaf();
    stopRaf();
    unbindWindow();
    setInspectActive(false);
    hideTipNow();
    const wrap = findTipWrap();
    if (wrap) {
      wrap.classList.remove(ENTER_CLASS, GLIDE_CLASS, NUDGE_CLASS, LEAVING_CLASS);
    }
    clearHighlight();
    gestureEl.removeEventListener('touchstart', onTouchStart);
    gestureEl.removeEventListener('touchmove', onTouchMove);
    gestureEl.removeEventListener('mousedown', onMouseDown);
    gestureEl.removeEventListener('contextmenu', onContextMenu);
  };
}
