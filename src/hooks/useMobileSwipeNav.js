import { useEffect, useRef } from 'react';
import { hasOpenOverlay } from '../lib/backStack';
import { isChartInspecting } from '../lib/chartLongPress';
import { dispatchPaneVisible, publishSwipeDockState } from '../lib/swipeDockBridge';
import { useUiStore } from '../store/uiStore';

const SWIPE_ORDER = ['dashboard', 'records', 'entry', 'settings'];
const EDGE_GUARD_PX = 24;
const DEAD_ZONE_PX = 8;
const DIR_LOCK_RATIO = 1.0; // 45° 方向锁，兼容单手拇指弧线快划
const EDGE_DAMPING = 0.28;
const EDGE_MAX_PX = 60;
const COMMIT_DISTANCE_RATIO = 0.28;
const REVERSAL_CANCEL_SPEED = 0.30; // px/ms
const FLICK_MIN_SPEED = 0.30; // px/ms
const FLICK_MIN_DISTANCE = 24; // px
const SAMPLE_WINDOW_MS = 100;
const SPRING_BASE_OMEGA = 21.0; // rad/s，临界阻尼 ζ=1.0，与 LiquidDock (√480≈21.9 rad/s) 同拍
const SPRING_MAX_VELOCITY = 3200; // px/s 封顶，避免极快甩屏失控
const SPRING_POS_EPS = 0.35; // px
const SPRING_VEL_EPS = 6; // px/s
const SPRING_MAX_SEC = 0.9; // 后台切回兜底上限
const INTERRUPTABLE_TAIL_PX = 4;
const DESKTOP_MQ = '(min-width: 768px)';

// 移除 canvas 拦截：短滑时放行外层 4 页横滑切页；进入图表长按查数态时由 isChartInspecting() 实时锁定
const NO_SWIPE_SELECTOR =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [data-no-swipe], .dock-nav';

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
  el.style.animation = '';
  el.style.willChange = '';
  el.style.zIndex = '';
  el.style.pointerEvents = '';
  el.style.visibility = '';
}

function computeInstantVelocity(samples, now) {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  // 抬手前手指已停顿超过 100ms，视为非甩屏
  if (now - last.t > SAMPLE_WINDOW_MS) return 0;
  const cutoff = last.t - SAMPLE_WINDOW_MS;
  let first = samples[0];
  for (let i = 0; i < samples.length; i += 1) {
    if (samples[i].t >= cutoff) {
      first = samples[i];
      break;
    }
  }
  const dt = last.t - first.t;
  if (dt <= 0) return 0;
  return (last.x - first.x) / dt;
}

/**
 * 移动端 4 页独立跟手横滑引擎（完全独立于 12 套点击切页预设）：
 * - 原生 Touch Events + requestAnimationFrame + translate3d，零第三方依赖
 * - 始终走 1:1 同平面水平跟手轨道，松手由真实初速度驱动解析临界阻尼弹簧收尾（零过冲、零重排、与 Dock 同拍）
 * - 松手即刻提交 navigate（顶栏零滞后），source: 'swipe' 跳过二次动画
 * - 支持收尾弹簧期与点击切页过渡期随时打断、零重排读取内存实时偏移无缝接管
 * - 消除首帧强制同步重排（先发布 Dock 状态再写 DOM，且不撤销 contain）
 * - touchstart 预热相邻已挂载页合成层；仅在落位 finalize 后按需派发 dispatchPaneVisible
 */
export function useMobileSwipeNav({
  stageRef,
  paneRefs,
  activePage,
  ensureMounted,
  ensureMountedSync,
  isDesktop,
  motionScale = 1,
  interruptClickTransition,
  onSwipeTouchStart,
  onSwipeCommit,
  onSwipeSettled,
}) {
  const activePageRef = useRef(activePage);
  activePageRef.current = activePage;
  const ensureMountedRef = useRef(ensureMounted);
  ensureMountedRef.current = ensureMounted;
  const ensureMountedSyncRef = useRef(ensureMountedSync);
  ensureMountedSyncRef.current = ensureMountedSync;
  const isDesktopRef = useRef(isDesktop);
  isDesktopRef.current = isDesktop;
  const motionScaleRef = useRef(motionScale);
  motionScaleRef.current = motionScale;
  const interruptClickTransitionRef = useRef(interruptClickTransition);
  interruptClickTransitionRef.current = interruptClickTransition;
  const onSwipeTouchStartRef = useRef(onSwipeTouchStart);
  onSwipeTouchStartRef.current = onSwipeTouchStart;
  const onSwipeCommitRef = useRef(onSwipeCommit);
  onSwipeCommitRef.current = onSwipeCommit;
  const onSwipeSettledRef = useRef(onSwipeSettled);
  onSwipeSettledRef.current = onSwipeSettled;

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
      baseDx: 0,
      interruptedBaseDx: 0,
      dragDelta: 0,
      effectiveDx: 0,
      renderDx: 0,
      edgeDampedRatio: 0,
      samples: [],
      rafId: 0,
      settleRafId: 0,
      settleVx: 0,
      settledOnce: false,
      hasPaintedDragFrame: false,
      interruptedSettle: false,
      settleFromKey: null,
      settleNeighborKey: null,
      settleNeighborSide: 0,
      settleCommitted: false,
      settleTargetKey: null,
      warmedKeys: [],
    };

    const stopRaf = () => {
      if (gesture.rafId) {
        cancelAnimationFrame(gesture.rafId);
        gesture.rafId = 0;
      }
    };

    const stopSettleRaf = () => {
      if (gesture.settleRafId) {
        cancelAnimationFrame(gesture.settleRafId);
        gesture.settleRafId = 0;
      }
      gesture.settleVx = 0;
    };

    const warmAdjacentPanes = (fromIndex) => {
      const nextWarmed = [];
      const indices = [fromIndex, fromIndex - 1, fromIndex + 1];
      for (const idx of indices) {
        if (idx < 0 || idx >= SWIPE_ORDER.length) continue;
        const key = SWIPE_ORDER[idx];
        const el = paneRefs.current[key];
        if (!el) continue;
        el.style.willChange = 'transform';
        nextWarmed.push(key);
      }
      // 释放之前已预热但不再相邻的页面
      for (const prevKey of gesture.warmedKeys) {
        if (!nextWarmed.includes(prevKey) && prevKey !== gesture.fromKey && prevKey !== gesture.neighborKey) {
          const el = paneRefs.current[prevKey];
          if (el) el.style.willChange = '';
        }
      }
      gesture.warmedKeys = nextWarmed;
    };

    const clearWarmedPanes = (keepKeys) => {
      const keep = keepKeys ? new Set(keepKeys) : null;
      const remaining = [];
      for (const key of gesture.warmedKeys) {
        if (keep && keep.has(key)) {
          remaining.push(key);
          continue;
        }
        const el = paneRefs.current[key];
        if (el) el.style.willChange = '';
      }
      gesture.warmedKeys = remaining;
    };

    const resetNeighbor = () => {
      if (gesture.neighborKey) {
        const oldEl = paneRefs.current[gesture.neighborKey];
        clearPaneInlineStyles(oldEl);
        gesture.neighborKey = null;
        gesture.neighborSide = 0;
      }
    };

    const clearSettleMeta = () => {
      gesture.settleFromKey = null;
      gesture.settleNeighborKey = null;
      gesture.settleNeighborSide = 0;
      gesture.settleCommitted = false;
      gesture.settleTargetKey = null;
      gesture.interruptedSettle = false;
    };

    const hardReset = (releaseLock = true) => {
      stopRaf();
      stopSettleRaf();
      const fromEl = gesture.fromKey ? paneRefs.current[gesture.fromKey] : null;
      const neighborEl = gesture.neighborKey ? paneRefs.current[gesture.neighborKey] : null;
      const sFromEl = gesture.settleFromKey ? paneRefs.current[gesture.settleFromKey] : null;
      const sNeighborEl = gesture.settleNeighborKey ? paneRefs.current[gesture.settleNeighborKey] : null;
      clearPaneInlineStyles(fromEl);
      clearPaneInlineStyles(neighborEl);
      if (sFromEl !== fromEl) clearPaneInlineStyles(sFromEl);
      if (sNeighborEl !== neighborEl) clearPaneInlineStyles(sNeighborEl);
      clearWarmedPanes();

      gesture.mode = 'idle';
      gesture.touchId = null;
      gesture.startTarget = null;
      gesture.fromKey = null;
      gesture.fromIndex = -1;
      gesture.neighborKey = null;
      gesture.neighborSide = 0;
      gesture.baseDx = 0;
      gesture.interruptedBaseDx = 0;
      gesture.dragDelta = 0;
      gesture.effectiveDx = 0;
      gesture.renderDx = 0;
      gesture.edgeDampedRatio = 0;
      gesture.samples = [];
      gesture.settledOnce = false;
      gesture.hasPaintedDragFrame = false;
      clearSettleMeta();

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
      const w = gesture.stageWidth || window.innerWidth;
      if (!fromEl || w <= 0) return;

      const dx = gesture.renderDx;
      const neighborKey = gesture.neighborKey;
      const neighborSide = gesture.neighborSide;
      const progress = neighborKey && neighborSide !== 0 ? clamp(-dx / w, -1, 1) : 0;

      // 先通知 Dock 测量与更新（此时本帧页面 DOM 尚未写入，彻底避免强制同步重排）
      publishSwipeDockState({
        phase: 'drag',
        fromIndex: gesture.fromIndex,
        fromKey,
        toIndex: neighborKey ? SWIPE_ORDER.indexOf(neighborKey) : gesture.fromIndex,
        toKey: neighborKey ?? fromKey,
        progress,
        edgeDampedRatio: gesture.edgeDampedRatio,
      });

      // 不修改 contain 属性，避免触发整页样式/布局重算
      fromEl.style.transition = 'none';
      fromEl.style.willChange = 'transform';
      fromEl.style.visibility = 'visible';
      fromEl.style.pointerEvents = 'none';
      fromEl.style.zIndex = '20';
      fromEl.style.transform = `translate3d(${dx.toFixed(2)}px, 0, 0)`;

      if (neighborKey && neighborSide !== 0) {
        const neighborEl = paneRefs.current[neighborKey];
        if (neighborEl) {
          const offset = dx + neighborSide * w;
          neighborEl.style.transition = 'none';
          neighborEl.style.willChange = 'transform';
          neighborEl.style.visibility = 'visible';
          neighborEl.style.pointerEvents = 'none';
          neighborEl.style.zIndex = '18';
          neighborEl.style.transform = `translate3d(${offset.toFixed(2)}px, 0, 0)`;
        } else {
          // 首次懒挂载该页的第 1 帧 DOM 尚未提交，补排下一帧立刻贴边显形
          scheduleDragFrame();
        }
      }

      gesture.hasPaintedDragFrame = true;
    };

    const scheduleDragFrame = () => {
      if (gesture.rafId) return;
      gesture.rafId = requestAnimationFrame(applyDragFrame);
    };

    const settleSwipe = (commit, releaseSpeed = 0) => {
      const canSettleFromPending = gesture.mode === 'pending' && gesture.interruptedSettle;
      if (gesture.mode !== 'horizontal' && !canSettleFromPending) return;
      stopRaf();
      stopSettleRaf();

      const localFromKey = gesture.fromKey;
      const localNeighborKey = gesture.neighborKey;
      const localNeighborSide = gesture.neighborSide;
      const w = gesture.stageWidth || stageEl.getBoundingClientRect().width || window.innerWidth;
      const localFromEl = localFromKey ? paneRefs.current[localFromKey] : null;
      const localNeighborEl = localNeighborKey ? paneRefs.current[localNeighborKey] : null;

      const canCommit = Boolean(commit && localNeighborKey && localNeighborSide !== 0 && localNeighborEl);
      const fromTargetX = canCommit ? -localNeighborSide * w : 0;
      const neighborTargetX = canCommit ? 0 : localNeighborSide * w;

      const x0 = gesture.renderDx;
      const e0 = x0 - fromTargetX;
      const v0 = clamp(releaseSpeed * 1000, -SPRING_MAX_VELOCITY, SPRING_MAX_VELOCITY);
      const speedTowardTarget = e0 !== 0 ? Math.max(0, -Math.sign(e0) * v0) : 0;
      // 临界阻尼解析频率：继承松手真实初速度 v0，保证与 Dock 同拍且 0% 过冲
      const omega = Math.max(
        SPRING_BASE_OMEGA,
        (speedTowardTarget / Math.max(Math.abs(e0), 16)) * 1.05,
      );
      const B = v0 + omega * e0;
      const speedScale = 1 / clamp(motionScaleRef.current || 1, 0.5, 1.5);
      const estDurationMs = Math.round(clamp((4.8 / omega / speedScale) * 1000, 160, 340));

      const targetKey = canCommit ? localNeighborKey : localFromKey;

      // 极快单次甩屏可能在首帧 rAF 执行前就 touchend：先补发一次 drag，确保 Dock 同步进入跟手/收尾
      if (!gesture.hasPaintedDragFrame && localFromKey) {
        const progress = localNeighborKey && localNeighborSide !== 0 ? clamp(-x0 / w, -1, 1) : 0;
        publishSwipeDockState({
          phase: 'drag',
          fromIndex: gesture.fromIndex,
          fromKey: localFromKey,
          toIndex: localNeighborKey ? SWIPE_ORDER.indexOf(localNeighborKey) : gesture.fromIndex,
          toKey: localNeighborKey ?? localFromKey,
          progress,
          edgeDampedRatio: gesture.edgeDampedRatio,
        });
      }

      gesture.mode = 'settling';
      gesture.settledOnce = false;
      gesture.interruptedSettle = false;
      gesture.settleFromKey = localFromKey;
      gesture.settleNeighborKey = localNeighborKey;
      gesture.settleNeighborSide = localNeighborSide;
      gesture.settleCommitted = canCommit;
      gesture.settleTargetKey = targetKey;
      gesture.settleVx = v0;

      // 立即通知 Dock 恢复原有二阶阻尼弹簧弹性落位（并在 commit 前同步 prevPageRef 防二次脉冲）
      publishSwipeDockState({
        phase: 'settle',
        targetKey,
        committed: canCommit,
        durationMs: estDurationMs,
      });

      const finalize = () => {
        if (gesture.settledOnce) return;
        gesture.settledOnce = true;
        stopSettleRaf();

        clearPaneInlineStyles(localFromEl);
        clearPaneInlineStyles(localNeighborEl);
        clearWarmedPanes();

        gesture.mode = 'idle';
        gesture.touchId = null;
        gesture.startTarget = null;
        gesture.fromKey = null;
        gesture.fromIndex = -1;
        gesture.neighborKey = null;
        gesture.neighborSide = 0;
        gesture.baseDx = 0;
        gesture.interruptedBaseDx = 0;
        gesture.dragDelta = 0;
        gesture.effectiveDx = 0;
        gesture.renderDx = 0;
        gesture.edgeDampedRatio = 0;
        gesture.samples = [];
        gesture.hasPaintedDragFrame = false;
        clearSettleMeta();

        if (useUiStore.getState().transitionLock === 'swipe') {
          useUiStore.getState().setTransitionLock(null);
        }

        requestAnimationFrame(() => {
          dispatchPaneVisible(targetKey);
          if (canCommit && localFromKey && localFromKey !== targetKey) {
            onSwipeSettledRef.current?.(localFromKey);
          }
        });
      };

      const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      if (reduced || !localFromEl || Math.abs(e0) < 0.5) {
        if (canCommit && localNeighborKey) {
          onSwipeCommitRef.current?.(localFromKey, localNeighborKey);
          useUiStore.getState().navigate(localNeighborKey, { source: 'swipe' });
        }
        finalize();
        return;
      }

      // 全程 rAF 解析弹簧驱动，彻底消除松手强制重排与 CSS 曲线急刹
      localFromEl.style.transition = 'none';
      localFromEl.style.willChange = 'transform';
      localFromEl.style.visibility = 'visible';
      localFromEl.style.pointerEvents = 'none';
      localFromEl.style.zIndex = canCommit ? '18' : '20';
      localFromEl.style.transform = `translate3d(${x0.toFixed(2)}px, 0, 0)`;

      if (localNeighborEl && localNeighborSide !== 0) {
        localNeighborEl.style.transition = 'none';
        localNeighborEl.style.willChange = 'transform';
        localNeighborEl.style.visibility = 'visible';
        localNeighborEl.style.pointerEvents = 'none';
        localNeighborEl.style.zIndex = canCommit ? '20' : '18';
        localNeighborEl.style.transform = `translate3d(${(x0 + localNeighborSide * w).toFixed(2)}px, 0, 0)`;
      }

      // 松手即刻提交目标页（source: 'swipe' 跳过二次动画），手机顶栏标题 0ms 延迟与页面同步切换
      if (canCommit && localNeighborKey) {
        onSwipeCommitRef.current?.(localFromKey, localNeighborKey);
        useUiStore.getState().navigate(localNeighborKey, { source: 'swipe' });
      }

      const startTs = performance.now();
      const sign0 = Math.sign(e0);
      const stepSettle = (now) => {
        gesture.settleRafId = 0;
        if (gesture.mode !== 'settling' || gesture.settledOnce) return;

        const rawSec = Math.max(0, (now - startTs) / 1000);
        const t = rawSec * speedScale;
        const exp = Math.exp(-omega * t);
        const e = (e0 + B * t) * exp;
        const v = (B - omega * (e0 + B * t)) * exp;

        // 零过冲兜底：若微小初距高速冲过零点则立即贴合终点收尾
        const crossed = sign0 !== 0 && Math.sign(e) === -sign0;
        if (crossed || (Math.abs(e) < SPRING_POS_EPS && Math.abs(v) < SPRING_VEL_EPS) || rawSec >= SPRING_MAX_SEC) {
          gesture.renderDx = fromTargetX;
          gesture.settleVx = 0;
          localFromEl.style.transform = `translate3d(${fromTargetX.toFixed(2)}px, 0, 0)`;
          if (localNeighborEl && localNeighborSide !== 0) {
            localNeighborEl.style.transform = `translate3d(${neighborTargetX.toFixed(2)}px, 0, 0)`;
          }
          finalize();
          return;
        }

        const curX = fromTargetX + e;
        gesture.renderDx = curX;
        gesture.settleVx = v;
        localFromEl.style.transform = `translate3d(${curX.toFixed(2)}px, 0, 0)`;
        if (localNeighborEl && localNeighborSide !== 0) {
          localNeighborEl.style.transform = `translate3d(${(curX + localNeighborSide * w).toFixed(2)}px, 0, 0)`;
        }
        gesture.settleRafId = requestAnimationFrame(stepSettle);
      };

      gesture.settleRafId = requestAnimationFrame(stepSettle);
    };

    const onTouchStart = (e) => {
      if (isDesktopRef.current || mq?.matches) return;

      // 拖拽或打断中途出现第二根手指：立即取消并平稳弹回
      if (e.touches.length > 1) {
        if (gesture.mode === 'horizontal' || (gesture.mode === 'pending' && gesture.interruptedSettle)) {
          settleSwipe(false, 0);
        } else if (gesture.mode === 'pending') {
          clearWarmedPanes();
          gesture.mode = 'rejected';
        }
        return;
      }

      if (isChartInspecting()) return;

      const touch = e.changedTouches[0];
      if (!touch) return;

      // 边缘 24px 让权给系统侧滑返回
      const vw = window.innerWidth;
      if (touch.clientX < EDGE_GUARD_PX || touch.clientX > vw - EDGE_GUARD_PX) return;

      // 弹窗 / 半屏抽屉 / 浮层打开时禁止横滑
      if (isBlockingOverlayOpen()) return;

      // 控件放行
      const target = e.target;
      if (target && typeof target.closest === 'function' && target.closest(NO_SWIPE_SELECTOR)) {
        return;
      }

      // ECharts 底部 dataZoom 滑块手势让权，防止拖动缩放条误触发页面横滑
      if (target && typeof target.closest === 'function') {
        const sliderHost = target.closest('[data-has-slider="true"]');
        if (sliderHost && touch.clientY >= sliderHost.getBoundingClientRect().bottom - 38) {
          return;
        }
      }

      // 收尾弹簧期随时打断并接管内存中的实时精确偏移（零 getComputedStyle 重排）
      if (gesture.mode === 'settling') {
        const anchorKey =
          gesture.settleTargetKey ||
          (gesture.settleCommitted ? gesture.settleNeighborKey : gesture.settleFromKey);
        const otherKey = gesture.settleCommitted ? gesture.settleFromKey : gesture.settleNeighborKey;
        const otherSide = gesture.settleCommitted
          ? -gesture.settleNeighborSide
          : gesture.settleNeighborSide;
        const anchorEl = anchorKey ? paneRefs.current[anchorKey] : null;
        const otherEl = otherKey ? paneRefs.current[otherKey] : null;
        const w = gesture.stageWidth || stageEl.getBoundingClientRect().width || vw;
        const liveAnchorX = gesture.settleCommitted
          ? gesture.renderDx + gesture.settleNeighborSide * w
          : gesture.renderDx;

        stopSettleRaf();
        stopRaf();

        if (!anchorKey || Math.abs(liveAnchorX) < INTERRUPTABLE_TAIL_PX) {
          const prevOtherKey = otherKey;
          const prevAnchorKey = anchorKey;
          // 肉眼已基本停稳：清理旧内联样式，直接开启全新一次横滑，并补发 pane-visible 与离屏收纳通知
          clearPaneInlineStyles(anchorEl);
          clearPaneInlineStyles(otherEl);
          clearWarmedPanes();
          clearSettleMeta();
          gesture.mode = 'idle';
          if (useUiStore.getState().transitionLock === 'swipe') {
            useUiStore.getState().setTransitionLock(null);
          }

          if (prevAnchorKey) {
            requestAnimationFrame(() => {
              dispatchPaneVisible(prevAnchorKey);
              if (prevOtherKey && prevOtherKey !== prevAnchorKey) {
                onSwipeSettledRef.current?.(prevOtherKey);
              }
            });
          }

          const freshFromKey = anchorKey || activePageRef.current;
          gesture.mode = 'pending';
          gesture.touchId = touch.identifier;
          gesture.startX = touch.clientX;
          gesture.startY = touch.clientY;
          gesture.startTarget = target;
          gesture.stageWidth = w;
          gesture.fromKey = freshFromKey;
          gesture.fromIndex = SWIPE_ORDER.indexOf(freshFromKey);
          gesture.neighborKey = null;
          gesture.neighborSide = 0;
          gesture.baseDx = 0;
          gesture.interruptedBaseDx = 0;
          gesture.dragDelta = 0;
          gesture.effectiveDx = 0;
          gesture.renderDx = 0;
          gesture.edgeDampedRatio = 0;
          gesture.hasPaintedDragFrame = false;
          gesture.samples = [];
          pushSample(performance.now(), touch.clientX);
          warmAdjacentPanes(gesture.fromIndex);
          onSwipeTouchStartRef.current?.(gesture.fromIndex);
          return;
        }

        // 仍在飞行中：冻结两页当前实时偏移，无缝接管后续拖动
        if (anchorEl) {
          anchorEl.style.transition = 'none';
          anchorEl.style.visibility = 'visible';
          anchorEl.style.pointerEvents = 'none';
          anchorEl.style.zIndex = '20';
          anchorEl.style.willChange = 'transform';
          anchorEl.style.transform = `translate3d(${liveAnchorX.toFixed(2)}px, 0, 0)`;
        }
        if (otherEl && otherSide !== 0) {
          otherEl.style.transition = 'none';
          otherEl.style.visibility = 'visible';
          otherEl.style.pointerEvents = 'none';
          otherEl.style.zIndex = '18';
          otherEl.style.willChange = 'transform';
          otherEl.style.transform = `translate3d(${(liveAnchorX + otherSide * w).toFixed(2)}px, 0, 0)`;
        }

        gesture.mode = 'pending';
        gesture.interruptedSettle = true;
        gesture.settleFromKey = null;
        gesture.settleNeighborKey = null;
        gesture.settleNeighborSide = 0;
        gesture.settleCommitted = false;
        gesture.settleTargetKey = null;
        gesture.settledOnce = false;
        gesture.touchId = touch.identifier;
        gesture.startX = touch.clientX;
        gesture.startY = touch.clientY;
        gesture.startTarget = target;
        gesture.stageWidth = w;
        gesture.fromKey = anchorKey;
        gesture.fromIndex = SWIPE_ORDER.indexOf(anchorKey);
        gesture.neighborKey = otherKey && otherSide !== 0 ? otherKey : null;
        gesture.neighborSide = otherKey && otherSide !== 0 ? otherSide : 0;
        gesture.baseDx = liveAnchorX;
        gesture.interruptedBaseDx = liveAnchorX;
        gesture.dragDelta = 0;
        gesture.effectiveDx = liveAnchorX;
        gesture.renderDx = liveAnchorX;
        gesture.edgeDampedRatio = 0;
        gesture.hasPaintedDragFrame = true;
        gesture.samples = [];
        pushSample(performance.now(), touch.clientX);
        warmAdjacentPanes(gesture.fromIndex);
        return;
      }

      if (gesture.mode !== 'idle') return;
      // 仅拦截异常并发 swipe；允许在 click 切页动画未结束时进入 pending 并在横滑锁定时打断接管
      if (useUiStore.getState().transitionLock === 'swipe') return;

      const stageWidth = stageEl.getBoundingClientRect().width || vw;
      gesture.mode = 'pending';
      gesture.touchId = touch.identifier;
      gesture.startX = touch.clientX;
      gesture.startY = touch.clientY;
      gesture.startTarget = target;
      gesture.stageWidth = stageWidth;
      gesture.fromKey = activePageRef.current;
      gesture.fromIndex = SWIPE_ORDER.indexOf(gesture.fromKey);
      gesture.neighborKey = null;
      gesture.neighborSide = 0;
      gesture.baseDx = 0;
      gesture.interruptedBaseDx = 0;
      gesture.dragDelta = 0;
      gesture.effectiveDx = 0;
      gesture.renderDx = 0;
      gesture.edgeDampedRatio = 0;
      gesture.hasPaintedDragFrame = false;
      gesture.interruptedSettle = false;
      gesture.samples = [];
      pushSample(performance.now(), touch.clientX);
      // 读完 stageWidth 后再预热相邻已挂载页合成层并轻检逾期离屏收纳/回顶（touchmove 期间零重排）
      warmAdjacentPanes(gesture.fromIndex);
      onSwipeTouchStartRef.current?.(gesture.fromIndex);
    };

    const onTouchMove = (e) => {
      if (gesture.mode === 'idle' || gesture.mode === 'rejected' || gesture.mode === 'settling') {
        return;
      }

      // 拖拽中途出现双指：立即按取消平滑弹回
      if (e.touches.length > 1) {
        if (gesture.mode === 'horizontal' || (gesture.mode === 'pending' && gesture.interruptedSettle)) {
          if (e.cancelable) e.preventDefault();
          settleSwipe(false, 0);
        } else {
          clearWarmedPanes();
          gesture.mode = 'rejected';
        }
        return;
      }

      const touch = findTouchById(e.touches, gesture.touchId);
      if (!touch) return;

      const dx = touch.clientX - gesture.startX;
      const dy = touch.clientY - gesture.startY;
      const now = performance.now();

      // pending 阶段也持续更新采样，避免死区内短暂停顿或旧时间戳稀释快甩速度
      pushSample(now, touch.clientX);

      if (gesture.mode === 'pending') {
        if (isChartInspecting()) {
          if (gesture.interruptedSettle) {
            settleSwipe(false, 0);
          } else {
            clearWarmedPanes();
            gesture.mode = 'rejected';
          }
          return;
        }
        if (Math.abs(dx) < DEAD_ZONE_PX && Math.abs(dy) < DEAD_ZONE_PX) {
          return;
        }
        // 45° 方向锁：|dx| >= |dy| * 1.0 即锁定为水平翻页
        if (Math.abs(dx) < Math.abs(dy) * DIR_LOCK_RATIO) {
          if (gesture.interruptedSettle) {
            settleSwipe(false, 0);
          } else {
            clearWarmedPanes();
            gesture.mode = 'rejected';
          }
          return;
        }
        // 横向可滚动容器方向让权：内部仍可朝滑动方向滚动则本次触摸全程放行
        if (shouldYieldToHorizontalScroll(gesture.startTarget, stageEl, dx)) {
          if (gesture.interruptedSettle) {
            settleSwipe(false, 0);
          } else {
            clearWarmedPanes();
            gesture.mode = 'rejected';
          }
          return;
        }

        // 若打断的是点击切页过渡动画，先中止其定时器与动画类再接管
        if (useUiStore.getState().transitionLock === 'click') {
          interruptClickTransitionRef.current?.();
          const fromEl = gesture.fromKey ? paneRefs.current[gesture.fromKey] : null;
          if (fromEl) fromEl.style.animation = 'none';
        }

        // 进入水平跟手翻页态并加互斥锁
        gesture.mode = 'horizontal';
        gesture.interruptedSettle = false;
        gesture.stageWidth = stageEl.getBoundingClientRect().width || window.innerWidth;
        useUiStore.getState().setTransitionLock('swipe');
      }

      // 水平翻页态下彻底阻止浏览器竖向滚动，杜绝斜向漂移
      if (e.cancelable) e.preventDefault();

      // 扣除起手死区消除越过 8px 瞬间的跳动
      const dragDelta = Math.abs(dx) <= DEAD_ZONE_PX ? 0 : dx - Math.sign(dx) * DEAD_ZONE_PX;
      const totalDx = gesture.baseDx + dragDelta;
      gesture.dragDelta = dragDelta;
      gesture.effectiveDx = totalDx;

      const w = gesture.stageWidth || window.innerWidth;
      const curIdx = gesture.fromIndex;
      const wantSide = totalDx < 0 ? 1 : totalDx > 0 ? -1 : 0;
      const targetIdx = curIdx + wantSide;
      const hasNeighbor = wantSide !== 0 && targetIdx >= 0 && targetIdx < SWIPE_ORDER.length;

      if (!hasNeighbor) {
        // 首尾页阻尼（0.28 倍、封顶 ±60px）或刚好回到原点
        if (gesture.neighborKey) {
          resetNeighbor();
        }
        if (wantSide !== 0) {
          const damped = Math.sign(totalDx) * Math.min(Math.abs(totalDx) * EDGE_DAMPING, EDGE_MAX_PX);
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
          // 极早期启动尚未完成空闲预挂载时，同步补挂目标页保证同帧可见且快甩 100% 提交
          if (!paneRefs.current[nextNeighborKey]) {
            if (ensureMountedSyncRef.current) ensureMountedSyncRef.current(nextNeighborKey);
            else ensureMountedRef.current(nextNeighborKey);
          }
        }
        gesture.renderDx = clamp(totalDx, -w, w);
        gesture.edgeDampedRatio = 0;
      }

      scheduleDragFrame();
    };

    const onTouchEnd = (e) => {
      if (gesture.mode === 'idle' || gesture.mode === 'settling') return;
      const touch = findTouchById(e.changedTouches, gesture.touchId);
      if (!touch) return;

      if (gesture.mode === 'pending') {
        if (gesture.interruptedSettle) {
          settleSwipe(false, 0);
        } else {
          clearWarmedPanes();
          gesture.mode = 'idle';
          gesture.touchId = null;
          gesture.startTarget = null;
          gesture.samples = [];
        }
        return;
      }

      if (gesture.mode !== 'horizontal') {
        clearWarmedPanes();
        gesture.mode = 'idle';
        gesture.touchId = null;
        gesture.startTarget = null;
        gesture.samples = [];
        return;
      }

      const now = performance.now();
      const lastSample = gesture.samples[gesture.samples.length - 1];
      // 避免安卓抬手时同坐标晚 16~40ms 的零位移尾巴稀释真实甩屏速度
      if (!lastSample || Math.abs(touch.clientX - lastSample.x) >= 1) {
        pushSample(now, touch.clientX);
      }
      const vx = computeInstantVelocity(gesture.samples, now);
      const totalDx = gesture.effectiveDx;
      const dragDelta = gesture.dragDelta;
      const w = gesture.stageWidth || stageEl.getBoundingClientRect().width || window.innerWidth;

      const absTotal = Math.abs(totalDx);
      const reversingFast =
        absTotal > 0 && Math.sign(vx) === -Math.sign(totalDx) && Math.abs(vx) > REVERSAL_CANCEL_SPEED;
      const opposingInterruptedDrag =
        gesture.interruptedBaseDx !== 0 &&
        Math.abs(dragDelta) >= 16 &&
        Math.sign(dragDelta) === -Math.sign(totalDx);
      const slowPass =
        absTotal >= w * COMMIT_DISTANCE_RATIO && !reversingFast && !opposingInterruptedDrag;
      const flickPass =
        Math.abs(vx) >= FLICK_MIN_SPEED &&
        Math.abs(dragDelta) >= FLICK_MIN_DISTANCE &&
        Math.sign(vx) === Math.sign(totalDx);

      const commit = Boolean(gesture.neighborKey) && (slowPass || flickPass);
      settleSwipe(commit, vx);
    };

    const onTouchCancel = () => {
      if (gesture.mode === 'horizontal' || (gesture.mode === 'pending' && gesture.interruptedSettle)) {
        settleSwipe(false, 0);
      } else if (gesture.mode !== 'settling') {
        clearWarmedPanes();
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
