import { useEffect, useRef } from 'react';
import { hasOpenOverlay } from '../lib/backStack';
import { dispatchPaneVisible, publishSwipeDockState } from '../lib/swipeDockBridge';
import { useUiStore } from '../store/uiStore';

const SWIPE_ORDER = ['dashboard', 'records', 'entry', 'settings'];
const EDGE_GUARD_PX = 24;
const DEAD_ZONE_PX = 10;
const DIR_LOCK_RATIO = 1.25;
const EDGE_DAMPING = 0.28;
const EDGE_MAX_PX = 60;
const COMMIT_DISTANCE_RATIO = 0.28;
const REVERSAL_CANCEL_SPEED = 0.35; // px/ms
const FLICK_MIN_SPEED = 0.45; // px/ms
const FLICK_MIN_DISTANCE = 40; // px
const SAMPLE_WINDOW_MS = 100;
const SETTLE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const DESKTOP_MQ = '(min-width: 768px)';

const NO_SWIPE_SELECTOR =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [data-no-swipe], canvas, .dock-nav';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function isBlockingOverlayOpen() {
  if (hasOpenOverlay()) return true;
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector('[role="dialog"][aria-modal="true"], [data-swipe-block="true"]'),
  );
}

/** 检查触点祖先链中是否存在在当前滑动方向上仍可继续横向滚动的容器 */
function shouldYieldToHorizontalScroll(target, boundaryEl, dx) {
  let node = target && target.nodeType === 1 ? target : null;
  while (node && node !== boundaryEl) {
    const cs = window.getComputedStyle(node);
    const ox = cs.overflowX;
    if ((ox === 'auto' || ox === 'scroll') && node.scrollWidth > node.clientWidth + 1) {
      if (dx > 0 && node.scrollLeft > 1) return true;
      if (dx < 0 && node.scrollLeft + node.clientWidth < node.scrollWidth - 1) return true;
    }
    node = node.parentElement;
  }
  return false;
}

function findTouchById(touchList, id) {
  if (!touchList || id == null) return null;
  for (let i = 0; i < touchList.length; i += 1) {
    if (touchList[i].identifier === id) return touchList[i];
  }
  return null;
}

function clearPaneInlineStyles(el) {
  if (!el) return;
  el.style.transform = '';
  el.style.transition = '';
  el.style.willChange = '';
  el.style.zIndex = '';
  el.style.pointerEvents = '';
  el.style.visibility = '';
  el.style.contain = '';
}

function computeInstantVelocity(samples, now) {
  if (samples.length < 2) return 0;
  // 仅取最近 80~100ms 窗口内的首尾样本，杜绝全程平均速度稀释甩动意图
  const cutoff = now - SAMPLE_WINDOW_MS;
  let first = samples[0];
  for (let i = 0; i < samples.length; i += 1) {
    if (samples[i].t >= cutoff) {
      first = samples[i];
      break;
    }
  }
  const last = samples[samples.length - 1];
  const dt = last.t - first.t;
  if (dt <= 0) return 0;
  return (last.x - first.x) / dt;
}

/**
 * 移动端 4 页独立跟手横滑引擎（完全独立于 12 套点击切页预设）：
 * - 原生 Touch Events + requestAnimationFrame + translate3d，零第三方依赖
 * - 始终走 1:1 同平面水平跟手轨道，松手落位后以 source: 'swipe' 更新 Tab，杜绝二次动画
 * - 严格防护：边缘 24px 让权、控件/画布让权、横向滚动条方向让权、浮层拦截、双指/touchcancel 平滑弹回、跨断点复位
 */
export function useMobileSwipeNav({ stageRef, paneRefs, activePage, ensureMounted, isDesktop }) {
  const activePageRef = useRef(activePage);
  activePageRef.current = activePage;
  const ensureMountedRef = useRef(ensureMounted);
  ensureMountedRef.current = ensureMounted;
  const isDesktopRef = useRef(isDesktop);
  isDesktopRef.current = isDesktop;

  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return undefined;

    const mq = window.matchMedia?.(DESKTOP_MQ);

    const gesture = {
      mode: 'idle', // 'idle' | 'pending' | 'horizontal' | 'rejected' | 'settling'
      touchId: null,
      startX: 0,
      startY: 0,
      startTarget: null,
      stageWidth: 0,
      fromKey: null,
      fromIndex: -1,
      neighborKey: null,
      neighborSide: 0, // -1 (left prev) | 1 (right next) | 0 (none)
      effectiveDx: 0,
      renderDx: 0,
      edgeDampedRatio: 0,
      samples: [],
      rafId: 0,
      settleTimer: 0,
      cleanupTransitionEnd: null,
      settledOnce: false,
    };

    const stopRaf = () => {
      if (gesture.rafId) {
        cancelAnimationFrame(gesture.rafId);
        gesture.rafId = 0;
      }
    };

    const clearSettleListeners = () => {
      if (gesture.settleTimer) {
        window.clearTimeout(gesture.settleTimer);
        gesture.settleTimer = 0;
      }
      if (gesture.cleanupTransitionEnd) {
        gesture.cleanupTransitionEnd();
        gesture.cleanupTransitionEnd = null;
      }
    };

    const resetNeighbor = () => {
      if (gesture.neighborKey) {
        const oldEl = paneRefs.current[gesture.neighborKey];
        clearPaneInlineStyles(oldEl);
        gesture.neighborKey = null;
        gesture.neighborSide = 0;
      }
    };

    const hardReset = (releaseLock = true) => {
      stopRaf();
      clearSettleListeners();
      const fromEl = gesture.fromKey ? paneRefs.current[gesture.fromKey] : null;
      const neighborEl = gesture.neighborKey ? paneRefs.current[gesture.neighborKey] : null;
      clearPaneInlineStyles(fromEl);
      clearPaneInlineStyles(neighborEl);

      gesture.mode = 'idle';
      gesture.touchId = null;
      gesture.startTarget = null;
      gesture.fromKey = null;
      gesture.fromIndex = -1;
      gesture.neighborKey = null;
      gesture.neighborSide = 0;
      gesture.effectiveDx = 0;
      gesture.renderDx = 0;
      gesture.edgeDampedRatio = 0;
      gesture.samples = [];
      gesture.settledOnce = false;

      publishSwipeDockState({ phase: 'idle' });
      if (releaseLock && useUiStore.getState().transitionLock === 'swipe') {
        useUiStore.getState().setTransitionLock(null);
      }
    };

    const pushSample = (t, x) => {
      gesture.samples.push({ t, x });
      const pruneBefore = t - (SAMPLE_WINDOW_MS + 40);
      while (gesture.samples.length > 2 && gesture.samples[0].t < pruneBefore) {
        gesture.samples.shift();
      }
    };

    const applyDragFrame = () => {
      gesture.rafId = 0;
      if (gesture.mode !== 'horizontal') return;

      const fromKey = gesture.fromKey;
      const fromEl = fromKey ? paneRefs.current[fromKey] : null;
      const w = gesture.stageWidth || stageEl.getBoundingClientRect().width || window.innerWidth;
      if (!fromEl || w <= 0) return;

      const dx = gesture.renderDx;
      fromEl.style.transition = 'none';
      fromEl.style.willChange = 'transform';
      fromEl.style.visibility = 'visible';
      fromEl.style.pointerEvents = 'none';
      fromEl.style.zIndex = '20';
      fromEl.style.contain = 'none';
      fromEl.style.transform = `translate3d(${dx.toFixed(2)}px, 0, 0)`;

      const neighborKey = gesture.neighborKey;
      const neighborSide = gesture.neighborSide;
      if (neighborKey && neighborSide !== 0) {
        const neighborEl = paneRefs.current[neighborKey];
        if (neighborEl) {
          const offset = dx + neighborSide * w;
          neighborEl.style.transition = 'none';
          neighborEl.style.willChange = 'transform';
          neighborEl.style.visibility = 'visible';
          neighborEl.style.pointerEvents = 'none';
          neighborEl.style.zIndex = '18';
          neighborEl.style.contain = 'none';
          neighborEl.style.transform = `translate3d(${offset.toFixed(2)}px, 0, 0)`;
        } else {
          // 首次懒挂载该页的第 1 帧 DOM 尚未提交，补排下一帧立刻贴边显形
          scheduleDragFrame();
        }
      }

      const progress = neighborKey && neighborSide !== 0 ? clamp(-dx / w, -1, 1) : 0;
      publishSwipeDockState({
        phase: 'drag',
        fromIndex: gesture.fromIndex,
        fromKey,
        toIndex: neighborKey ? SWIPE_ORDER.indexOf(neighborKey) : gesture.fromIndex,
        toKey: neighborKey ?? fromKey,
        progress,
        edgeDampedRatio: gesture.edgeDampedRatio,
      });
    };

    const scheduleDragFrame = () => {
      if (gesture.rafId) return;
      gesture.rafId = requestAnimationFrame(applyDragFrame);
    };

    const settleSwipe = (commit) => {
      if (gesture.mode !== 'horizontal') return;
      stopRaf();
      clearSettleListeners();

      const fromKey = gesture.fromKey;
      const neighborKey = gesture.neighborKey;
      const neighborSide = gesture.neighborSide;
      const w = gesture.stageWidth || stageEl.getBoundingClientRect().width || window.innerWidth;
      const fromEl = fromKey ? paneRefs.current[fromKey] : null;
      const neighborEl = neighborKey ? paneRefs.current[neighborKey] : null;

      const canCommit = Boolean(commit && neighborKey && neighborSide !== 0 && neighborEl);
      const fromTargetX = canCommit ? -neighborSide * w : 0;
      const neighborTargetX = canCommit ? 0 : neighborSide * w;

      const remainDist = Math.abs(fromTargetX - gesture.renderDx);
      const remainRatio = clamp(w > 0 ? remainDist / w : 1, 0, 1);
      const durationMs = Math.round(180 + remainRatio * 80);

      gesture.mode = 'settling';
      gesture.settledOnce = false;

      // 立即通知 Dock 恢复原有二阶阻尼弹簧弹性落位（并在 commit 前同步 prevPageRef 防二次脉冲）
      const targetKey = canCommit ? neighborKey : fromKey;
      publishSwipeDockState({
        phase: 'settle',
        targetKey,
        committed: canCommit,
        durationMs,
      });

      const finalize = () => {
        if (gesture.settledOnce) return;
        gesture.settledOnce = true;
        clearSettleListeners();

        // 先切换目标页（source: 'swipe' 跳过点击动效引擎），再彻底清理临时内联样式
        if (canCommit && neighborKey) {
          useUiStore.getState().navigate(neighborKey, { source: 'swipe' });
        }

        clearPaneInlineStyles(fromEl);
        clearPaneInlineStyles(neighborEl);

        gesture.mode = 'idle';
        gesture.touchId = null;
        gesture.startTarget = null;
        gesture.fromKey = null;
        gesture.fromIndex = -1;
        gesture.neighborKey = null;
        gesture.neighborSide = 0;
        gesture.effectiveDx = 0;
        gesture.renderDx = 0;
        gesture.edgeDampedRatio = 0;
        gesture.samples = [];

        if (useUiStore.getState().transitionLock === 'swipe') {
          useUiStore.getState().setTransitionLock(null);
        }

        requestAnimationFrame(() => {
          dispatchPaneVisible(targetKey);
        });
      };

      if (!fromEl || remainDist < 0.5) {
        finalize();
        return;
      }

      // 若之前 rAF 还没冲刷最后一次拖拽位移，先同步落笔当前帧再开启 transition
      fromEl.style.transition = 'none';
      fromEl.style.transform = `translate3d(${gesture.renderDx.toFixed(2)}px, 0, 0)`;
      if (neighborEl && neighborSide !== 0) {
        neighborEl.style.transition = 'none';
        neighborEl.style.visibility = 'visible';
        neighborEl.style.zIndex = canCommit ? '20' : '18';
        fromEl.style.zIndex = canCommit ? '18' : '20';
        neighborEl.style.transform = `translate3d(${(gesture.renderDx + neighborSide * w).toFixed(2)}px, 0, 0)`;
      }
      // 强制一次 reflow 确保浏览器识别起始矩阵，再平滑进入收尾曲线
      void fromEl.getBoundingClientRect();

      const onTransitionEnd = (e) => {
        if (e.target !== fromEl || e.propertyName !== 'transform') return;
        finalize();
      };
      fromEl.addEventListener('transitionend', onTransitionEnd);
      gesture.cleanupTransitionEnd = () => fromEl.removeEventListener('transitionend', onTransitionEnd);

      // 兜底定时器：duration + 80ms，确保位移极小或系统丢帧时绝不卡死
      gesture.settleTimer = window.setTimeout(finalize, durationMs + 80);

      const transitionVal = `transform ${durationMs}ms ${SETTLE_EASING}`;
      fromEl.style.willChange = 'transform';
      fromEl.style.transition = transitionVal;
      fromEl.style.transform = `translate3d(${fromTargetX.toFixed(2)}px, 0, 0)`;

      if (neighborEl && neighborSide !== 0) {
        neighborEl.style.willChange = 'transform';
        neighborEl.style.transition = transitionVal;
        neighborEl.style.transform = `translate3d(${neighborTargetX.toFixed(2)}px, 0, 0)`;
      }
    };

    const onTouchStart = (e) => {
      if (isDesktopRef.current || mq?.matches) return;

      // 拖拽中途出现第二根手指：立即取消并平稳弹回
      if (e.touches.length > 1) {
        if (gesture.mode === 'horizontal') {
          settleSwipe(false);
        } else if (gesture.mode === 'pending') {
          gesture.mode = 'rejected';
        }
        return;
      }

      if (gesture.mode !== 'idle') return;
      if (useUiStore.getState().transitionLock !== null) return;

      const touch = e.changedTouches[0];
      if (!touch) return;

      // 边缘 24px 让权给系统侧滑返回
      const vw = window.innerWidth;
      if (touch.clientX < EDGE_GUARD_PX || touch.clientX > vw - EDGE_GUARD_PX) return;

      // 弹窗 / 半屏抽屉 / 浮层打开时禁止横滑
      if (isBlockingOverlayOpen()) return;

      // 控件与 ECharts 画布放行
      const target = e.target;
      if (target && typeof target.closest === 'function' && target.closest(NO_SWIPE_SELECTOR)) {
        return;
      }

      gesture.mode = 'pending';
      gesture.touchId = touch.identifier;
      gesture.startX = touch.clientX;
      gesture.startY = touch.clientY;
      gesture.startTarget = target;
      gesture.stageWidth = stageEl.getBoundingClientRect().width || vw;
      gesture.fromKey = activePageRef.current;
      gesture.fromIndex = SWIPE_ORDER.indexOf(gesture.fromKey);
      gesture.neighborKey = null;
      gesture.neighborSide = 0;
      gesture.effectiveDx = 0;
      gesture.renderDx = 0;
      gesture.edgeDampedRatio = 0;
      gesture.samples = [];
      pushSample(performance.now(), touch.clientX);
    };

    const onTouchMove = (e) => {
      if (gesture.mode === 'idle' || gesture.mode === 'rejected' || gesture.mode === 'settling') {
        return;
      }

      // 拖拽中途出现双指：立即按取消平滑弹回
      if (e.touches.length > 1) {
        if (gesture.mode === 'horizontal') {
          if (e.cancelable) e.preventDefault();
          settleSwipe(false);
        } else {
          gesture.mode = 'rejected';
        }
        return;
      }

      const touch = findTouchById(e.touches, gesture.touchId);
      if (!touch) return;

      const dx = touch.clientX - gesture.startX;
      const dy = touch.clientY - gesture.startY;
      const now = performance.now();

      if (gesture.mode === 'pending') {
        if (Math.abs(dx) < DEAD_ZONE_PX && Math.abs(dy) < DEAD_ZONE_PX) {
          return;
        }
        // 一次性方向锁：仅当 |dx| > |dy| * 1.25 才锁定为水平翻页
        if (Math.abs(dx) <= Math.abs(dy) * DIR_LOCK_RATIO) {
          gesture.mode = 'rejected';
          return;
        }
        // 横向可滚动容器方向让权：内部仍可朝滑动方向滚动则本次触摸全程放行
        if (shouldYieldToHorizontalScroll(gesture.startTarget, stageEl, dx)) {
          gesture.mode = 'rejected';
          return;
        }

        // 进入水平跟手翻页态并加互斥锁
        gesture.mode = 'horizontal';
        gesture.stageWidth = stageEl.getBoundingClientRect().width || window.innerWidth;
        useUiStore.getState().setTransitionLock('swipe');
      }

      // 水平翻页态下彻底阻止浏览器竖向滚动，杜绝斜向漂移
      if (e.cancelable) e.preventDefault();

      pushSample(now, touch.clientX);

      // 扣除起手死区消除越过 10px 瞬间的跳动
      const effectiveDx = Math.abs(dx) <= DEAD_ZONE_PX ? 0 : dx - Math.sign(dx) * DEAD_ZONE_PX;
      gesture.effectiveDx = effectiveDx;

      const w = gesture.stageWidth || window.innerWidth;
      const curIdx = gesture.fromIndex;
      const wantSide = effectiveDx < 0 ? 1 : effectiveDx > 0 ? -1 : 0;
      const targetIdx = curIdx + wantSide;
      const hasNeighbor = wantSide !== 0 && targetIdx >= 0 && targetIdx < SWIPE_ORDER.length;

      if (!hasNeighbor) {
        // 首尾页阻尼（0.28 倍、封顶 ±60px）或刚好回到原点
        if (gesture.neighborKey) {
          resetNeighbor();
        }
        if (wantSide !== 0) {
          const damped = Math.sign(effectiveDx) * Math.min(Math.abs(effectiveDx) * EDGE_DAMPING, EDGE_MAX_PX);
          gesture.renderDx = damped;
          gesture.edgeDampedRatio = clamp(damped / EDGE_MAX_PX, -1, 1);
        } else {
          gesture.renderDx = 0;
          gesture.edgeDampedRatio = 0;
        }
      } else {
        const nextNeighborKey = SWIPE_ORDER[targetIdx];
        if (gesture.neighborKey !== nextNeighborKey) {
          resetNeighbor();
          gesture.neighborKey = nextNeighborKey;
          gesture.neighborSide = wantSide;
          ensureMountedRef.current(nextNeighborKey);
          // 显形下一帧派发通知，按需触发隐藏态 ECharts 自检 resize()
          requestAnimationFrame(() => {
            if (gesture.neighborKey === nextNeighborKey) {
              dispatchPaneVisible(nextNeighborKey);
            }
          });
        }
        gesture.renderDx = clamp(effectiveDx, -w, w);
        gesture.edgeDampedRatio = 0;
      }

      scheduleDragFrame();
    };

    const onTouchEnd = (e) => {
      if (gesture.mode === 'idle' || gesture.mode === 'settling') return;
      const touch = findTouchById(e.changedTouches, gesture.touchId);
      if (!touch) return;

      if (gesture.mode !== 'horizontal') {
        gesture.mode = 'idle';
        gesture.touchId = null;
        gesture.startTarget = null;
        gesture.samples = [];
        return;
      }

      const now = performance.now();
      pushSample(now, touch.clientX);
      const vx = computeInstantVelocity(gesture.samples, now);
      const eff = gesture.effectiveDx;
      const w = gesture.stageWidth || stageEl.getBoundingClientRect().width || window.innerWidth;

      const absEff = Math.abs(eff);
      const reversingFast =
        absEff > 0 && Math.sign(vx) === -Math.sign(eff) && Math.abs(vx) > REVERSAL_CANCEL_SPEED;
      const slowPass = absEff >= w * COMMIT_DISTANCE_RATIO && !reversingFast;
      const flickPass =
        Math.abs(vx) >= FLICK_MIN_SPEED &&
        absEff >= FLICK_MIN_DISTANCE &&
        Math.sign(vx) === Math.sign(eff);

      const commit = Boolean(gesture.neighborKey) && (slowPass || flickPass);
      settleSwipe(commit);
    };

    const onTouchCancel = () => {
      if (gesture.mode === 'horizontal') {
        settleSwipe(false);
      } else if (gesture.mode !== 'settling') {
        gesture.mode = 'idle';
        gesture.touchId = null;
        gesture.startTarget = null;
        gesture.samples = [];
      }
    };

    // 跨断点或窗口剧变：立即中断并彻底复位未完成的拖拽状态
    const onBreakpointOrResize = () => {
      if (mq?.matches && gesture.mode !== 'idle') {
        hardReset(true);
      } else if (gesture.mode === 'horizontal' || gesture.mode === 'settling') {
        const nextW = stageEl.getBoundingClientRect().width;
        if (Math.abs(nextW - gesture.stageWidth) > 40) {
          hardReset(true);
        }
      }
    };

    stageEl.addEventListener('touchstart', onTouchStart, { passive: true });
    stageEl.addEventListener('touchmove', onTouchMove, { passive: false });
    stageEl.addEventListener('touchend', onTouchEnd, { passive: true });
    stageEl.addEventListener('touchcancel', onTouchCancel, { passive: true });
    mq?.addEventListener?.('change', onBreakpointOrResize);
    window.addEventListener('resize', onBreakpointOrResize);

    return () => {
      stageEl.removeEventListener('touchstart', onTouchStart);
      stageEl.removeEventListener('touchmove', onTouchMove);
      stageEl.removeEventListener('touchend', onTouchEnd);
      stageEl.removeEventListener('touchcancel', onTouchCancel);
      mq?.removeEventListener?.('change', onBreakpointOrResize);
      window.removeEventListener('resize', onBreakpointOrResize);
      if (gesture.mode !== 'idle') {
        hardReset(true);
      }
    };
  }, [stageRef, paneRefs]);
}
