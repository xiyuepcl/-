import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  DEFAULT_CARD_COLLAPSE_MODE,
  DEFAULT_CARD_COLLAPSE_TIMEOUT,
  DEFAULT_PAGE_TRANSITION,
  DEFAULT_SCROLL_RESET_MODE,
  DEFAULT_SCROLL_RESET_TIMEOUT,
  PAGE_TRANSITION_KEYS,
  getPageTransitionDuration,
} from '../../store/defaults';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/uiStore';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { useMobileSwipeNav } from '../../hooks/useMobileSwipeNav';
import { dispatchCardCollapse, dispatchPaneVisible } from '../../lib/swipeDockBridge';

// 与底栏从左到右实际顺序一致：分析(0) -> 总表(1) -> 录入(2) -> 设置(3)
export const TAB_ORDER = ['dashboard', 'records', 'entry', 'settings'];
const TAB_INDEX = Object.fromEntries(TAB_ORDER.map((k, i) => [k, i]));

const INNER_CONTAINER_CLS =
  'mx-auto w-full max-w-6xl px-3.5 pt-2.5 pb-[calc(104px+env(safe-area-inset-bottom,0px))] md:px-8 md:pt-8 md:pb-10';

const MAX_STAGGER_ITEMS = 8;

const PageActiveContext = createContext(true);
export function usePageActive() {
  return useContext(PageActiveContext);
}

const MemoPageBody = memo(function MemoPageBody({ PageComp }) {
  return <PageComp />;
});

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/**
 * 智能展开当前视口内可见的一级卡片/功能区块：
 * - [data-pt-header="true"] 单独作为 headerEl 返回（仅纯淡入，零位移）
 * - .card 视为原子卡片单元，不递归进入其内部，避免双重动画
 * - <form> 或内部包含 .card 的结构性容器（如 OverviewCards 网格）自动展开其子项
 * - 采集视口内全部可见块（不再截断丢弃第 9 张起，避免提前闪现）
 * - 少于 2 个可见块时返回空数组，交由整页轻弹簧兜底
 */
function collectControlSpringTargets(scrollEl) {
  const innerEl = scrollEl?.firstElementChild;
  const pageRoot = innerEl?.firstElementChild;
  if (!pageRoot) return { headerEl: null, items: [] };

  const stageRect = scrollEl.getBoundingClientRect();
  const viewTop = stageRect.top - 40;
  const viewBottom = stageRect.bottom + 40;

  let headerEl = null;
  const items = [];
  const visit = (container) => {
    for (const child of Array.from(container.children)) {
      if (!child || child.nodeType !== 1 || child.offsetParent === null) continue;
      if (child.getAttribute('data-pt-header') === 'true') {
        headerEl = child;
        continue;
      }
      const r = child.getBoundingClientRect();
      if (r.height <= 0 || r.bottom <= viewTop || r.top >= viewBottom) continue;
      if (child.classList.contains('card')) {
        items.push(child);
      } else if (
        child.tagName === 'FORM' ||
        (child.children.length > 0 && child.querySelector('.card'))
      ) {
        visit(child);
      } else {
        items.push(child);
      }
    }
  };

  visit(pageRoot);
  if (items.length < 2) {
    return { headerEl: null, items: [] };
  }
  return { headerEl, items };
}

function getSlotClasses(type, dir, role, isDesktop, wholeFallback = false) {
  const isEnter = role === 'enter';

  switch (type) {
    case 'reduced-fade':
      return isEnter
        ? 'pt-pane pt-slot-enter pt-layer-top pt-reduced-enter'
        : 'pt-pane pt-slot-exit pt-layer-bottom pt-reduced-exit';

    case 'slide': {
      // 双端自适应：桌面端纵向 Y 轴 1:1 推屏，移动端横向 X 轴 1:1 推屏
      const p = isDesktop ? 'pt-slide-y' : 'pt-slide';
      if (dir === 'fwd') {
        return isEnter
          ? `pt-pane pt-slot-enter pt-layer-top ${p}-enter-fwd`
          : `pt-pane pt-slot-exit pt-layer-bottom ${p}-exit-fwd`;
      }
      return isEnter
        ? `pt-pane pt-slot-enter pt-layer-top ${p}-enter-bwd`
        : `pt-pane pt-slot-exit pt-layer-bottom ${p}-exit-bwd`;
    }

    case 'cover':
      if (dir === 'fwd') {
        return isEnter
          ? 'pt-pane pt-slot-enter pt-layer-top pt-cover-shadow pt-cover-enter-fwd'
          : 'pt-pane pt-slot-exit pt-layer-bottom pt-cover-dim-out pt-cover-exit-fwd';
      }
      return isEnter
        ? 'pt-pane pt-slot-enter pt-layer-bottom pt-cover-dim-in pt-cover-enter-bwd'
        : 'pt-pane pt-slot-exit pt-layer-top pt-cover-shadow pt-cover-exit-bwd';

    case 'card':
      if (dir === 'fwd') {
        return isEnter
          ? 'pt-pane pt-slot-enter pt-layer-top pt-cover-shadow pt-card-enter-fwd'
          : 'pt-pane pt-slot-exit pt-layer-bottom pt-card-dim-out pt-card-exit-fwd';
      }
      return isEnter
        ? 'pt-pane pt-slot-enter pt-layer-bottom pt-card-dim-in pt-card-enter-bwd'
        : 'pt-pane pt-slot-exit pt-layer-top pt-cover-shadow pt-card-exit-bwd';

    case 'fade-up':
      return isEnter
        ? 'pt-pane pt-slot-enter pt-layer-top pt-fade-up-enter'
        : 'pt-pane pt-slot-exit pt-layer-bottom pt-fade-up-exit';

    case 'fade-down':
      return isEnter
        ? 'pt-pane pt-slot-enter pt-layer-top pt-fade-down-enter'
        : 'pt-pane pt-slot-exit pt-layer-bottom pt-fade-down-exit';

    case 'zoom':
      if (dir === 'fwd') {
        return isEnter
          ? 'pt-pane pt-slot-enter pt-layer-bottom pt-zoom-enter-fwd'
          : 'pt-pane pt-slot-exit pt-layer-top pt-zoom-exit-fwd';
      }
      return isEnter
        ? 'pt-pane pt-slot-enter pt-layer-top pt-zoom-enter-bwd'
        : 'pt-pane pt-slot-exit pt-layer-bottom pt-zoom-exit-bwd';

    case 'fade-through':
      return isEnter
        ? 'pt-pane pt-slot-enter pt-layer-top pt-fade-through-enter'
        : 'pt-pane pt-slot-exit pt-layer-bottom pt-fade-through-exit';

    case 'blur':
      return isEnter
        ? 'pt-pane pt-slot-enter pt-layer-top pt-blur-enter'
        : 'pt-pane pt-slot-exit pt-layer-bottom pt-blur-exit';

    case 'control-spring':
      if (isEnter) {
        return wholeFallback
          ? 'pt-pane pt-slot-enter pt-layer-bottom pt-cs-enter pt-cs-whole-enter'
          : 'pt-pane pt-slot-enter pt-layer-bottom pt-cs-enter';
      }
      return 'pt-pane pt-slot-exit pt-layer-top pt-cs-exit';

    case 'flip':
      if (dir === 'fwd') {
        return isEnter
          ? 'pt-pane pt-slot-enter pt-layer-top pt-flip-face pt-flip-enter-fwd'
          : 'pt-pane pt-slot-exit pt-layer-bottom pt-flip-face pt-flip-exit-fwd';
      }
      return isEnter
        ? 'pt-pane pt-slot-enter pt-layer-top pt-flip-face pt-flip-enter-bwd'
        : 'pt-pane pt-slot-exit pt-layer-bottom pt-flip-face pt-flip-exit-bwd';

    case 'fade':
    default:
      return isEnter
        ? 'pt-pane pt-slot-enter pt-layer-top pt-fade-enter'
        : 'pt-pane pt-slot-exit pt-layer-bottom pt-fade-exit';
  }
}

/**
 * 懒加载保活 + 4 页独立滚动舞台 + 双引擎彻底解耦：
 * - 点击导航：走设置页 12 套预设引擎（其中 slide 在桌面端纵向推屏、移动端横向推屏）
 * - 移动端手指横滑：走独立 useMobileSwipeNav 1:1 跟手轨道，确认切页时 source='swipe' 跳过点击引擎，严禁二次动画
 * - 绝不使用 cloneNode：4 个页面组件实例常驻保活，ECharts Canvas 与录入页未提交草稿完好无损
 */
export function PageTransitionViewport({ page, pages, transitionType, motionScale = 1 }) {
  const navSeq = useUiStore((s) => s.navSeq);
  const scrollResetMode = useAppStore((s) => s.settings.scrollResetMode) || DEFAULT_SCROLL_RESET_MODE;
  const scrollResetTimeoutSec =
    useAppStore((s) => s.settings.scrollResetTimeoutSec) || DEFAULT_SCROLL_RESET_TIMEOUT;
  const cardCollapseMode = useAppStore((s) => s.settings.cardCollapseMode) || DEFAULT_CARD_COLLAPSE_MODE;
  const cardCollapseTimeoutSec =
    useAppStore((s) => s.settings.cardCollapseTimeoutSec) || DEFAULT_CARD_COLLAPSE_TIMEOUT;
  const isDesktop = useIsDesktop();

  // 首屏优先渲染当前页，首绘后在浏览器空闲帧逐个静默预挂载其余 3 页
  const [mountedPages, setMountedPages] = useState(() => ({ [page]: true }));
  const ensureMounted = useCallback((key) => {
    setMountedPages((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);
  const ensureMountedSync = useCallback((key) => {
    if (paneRefs.current[key]) return;
    flushSync(() => {
      setMountedPages((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    let idleId = 0;
    let timerId = 0;
    const queue = TAB_ORDER.filter((k) => k !== page);
    let idx = 0;

    const scheduleNext = (delay = 40) => {
      if (cancelled || idx >= queue.length) return;
      timerId = window.setTimeout(() => {
        timerId = 0;
        if (cancelled || idx >= queue.length) return;
        const mountOne = () => {
          idleId = 0;
          if (cancelled || idx >= queue.length) return;
          const nextKey = queue[idx++];
          setMountedPages((prev) => (prev[nextKey] ? prev : { ...prev, [nextKey]: true }));
          if (idx < queue.length) scheduleNext(40);
        };
        if (typeof window.requestIdleCallback === 'function') {
          idleId = window.requestIdleCallback(mountOne, { timeout: 220 });
        } else {
          mountOne();
        }
      }, delay);
    };

    scheduleNext(50);
    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
      if (idleId && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
    };
  }, []);

  const [state, setState] = useState(() => ({
    active: page,
    exiting: null,
    tx: null,
  }));

  const stageRef = useRef(null);
  const paneRefs = useRef({});
  const scrollRefs = useRef({});
  const scrollMemoryRef = useRef({
    savedScrollTop: {},
    lastLeaveAt: {},
  });
  const activeRef = useRef(page);
  const txIdRef = useRef(0);
  const timerRef = useRef(0);
  const staggerHeaderRef = useRef(null);
  const staggerElsRef = useRef([]);
  const lastStaggerElRef = useRef(null);
  const transitionTypeRef = useRef(transitionType);
  transitionTypeRef.current = transitionType;
  const motionScaleRef = useRef(motionScale);
  motionScaleRef.current = motionScale;
  const isDesktopRef = useRef(isDesktop);
  isDesktopRef.current = isDesktop;
  const scrollResetModeRef = useRef(scrollResetMode);
  scrollResetModeRef.current = scrollResetMode;
  const scrollResetTimeoutSecRef = useRef(scrollResetTimeoutSec);
  scrollResetTimeoutSecRef.current = scrollResetTimeoutSec;
  const cardCollapseModeRef = useRef(cardCollapseMode);
  cardCollapseModeRef.current = cardCollapseMode;
  const cardCollapseTimeoutSecRef = useRef(cardCollapseTimeoutSec);
  cardCollapseTimeoutSecRef.current = cardCollapseTimeoutSec;
  const noTransRafRefs = useRef({});
  const didCollapsePageRef = useRef({});
  const offscreenTimersRef = useRef({});

  const cancelOffscreenTimers = useCallback((key) => {
    const entry = offscreenTimersRef.current[key];
    if (!entry) return;
    if (entry.scroll) window.clearTimeout(entry.scroll);
    if (entry.collapse) window.clearTimeout(entry.collapse);
    delete offscreenTimersRef.current[key];
  }, []);

  const clearNoCollapseRafs = useCallback((targetKey) => {
    const prev = noTransRafRefs.current[targetKey];
    if (!prev) return;
    if (prev.r1) cancelAnimationFrame(prev.r1);
    if (prev.r2) cancelAnimationFrame(prev.r2);
    if (prev.r3) cancelAnimationFrame(prev.r3);
    delete noTransRafRefs.current[targetKey];
  }, []);

  const shouldResetScrollForTarget = useCallback((targetKey, now = Date.now()) => {
    const mode = scrollResetModeRef.current || DEFAULT_SCROLL_RESET_MODE;
    if (mode === 'always') return true;
    if (mode === 'never') return false;
    const leftAt = scrollMemoryRef.current.lastLeaveAt[targetKey];
    if (leftAt == null) return true;
    const timeoutSec = scrollResetTimeoutSecRef.current || DEFAULT_SCROLL_RESET_TIMEOUT;
    return now - leftAt >= timeoutSec * 1000;
  }, []);

  const shouldCollapseCardsForTarget = useCallback((targetKey, now = Date.now()) => {
    const mode = cardCollapseModeRef.current || DEFAULT_CARD_COLLAPSE_MODE;
    if (mode === 'never') return false;
    const leftAt = scrollMemoryRef.current.lastLeaveAt[targetKey];
    if (leftAt == null) return false;
    if (mode === 'always') return true;
    const timeoutSec = cardCollapseTimeoutSecRef.current || DEFAULT_CARD_COLLAPSE_TIMEOUT;
    return now - leftAt >= timeoutSec * 1000;
  }, []);

  const clampScrollContainer = useCallback((targetKey) => {
    const el = scrollRefs.current[targetKey];
    if (!el) return;
    const saved = scrollMemoryRef.current.savedScrollTop[targetKey];
    if (el.scrollTop <= 0 && (typeof saved !== 'number' || saved <= 0)) return;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    if (el.scrollTop > maxTop) {
      el.scrollTop = maxTop;
    }
    if (typeof saved === 'number' && saved > maxTop) {
      scrollMemoryRef.current.savedScrollTop[targetKey] = maxTop;
    }
  }, []);

  const runSilentCollapse = useCallback(
    (targetKey, { preserveAi = false, syncFlush = false } = {}) => {
      const scrollEl = scrollRefs.current[targetKey];
      if (!scrollEl) {
        didCollapsePageRef.current[targetKey] = false;
        return false;
      }

      if (targetKey === 'dashboard') {
        const filterEl = scrollEl.querySelector('[data-dashboard-filter="true"]');
        const wantOpen =
          (useAppStore.getState().settings.mobileFilterDefault || 'collapsed') === 'expanded';
        const isOpen = filterEl?.getAttribute('data-open') === 'true';
        if (!filterEl || isOpen === wantOpen) {
          didCollapsePageRef.current[targetKey] = false;
          return false;
        }
      } else {
        const hasOpenCollapse = Boolean(scrollEl.querySelector('.ui-collapse[data-open="true"]'));
        if (!preserveAi && !hasOpenCollapse) {
          didCollapsePageRef.current[targetKey] = false;
          return false;
        }
      }

      didCollapsePageRef.current[targetKey] = true;
      clearNoCollapseRafs(targetKey);
      // 写在静态 className 的 scrollEl 自定义 data 属性上，绝不会被 React 的 paneClass 重写覆盖
      scrollEl.setAttribute('data-no-collapse', 'true');

      const opts = preserveAi ? { preserveAiCard: true } : {};

      if (syncFlush) {
        flushSync(() => {
          dispatchCardCollapse(targetKey, opts);
        });
        // 同步锁定 0fr 布局后再在下一帧恢复手动过渡
        void scrollEl.offsetHeight;
        const entry = { r1: 0, r2: 0, r3: 0 };
        entry.r1 = requestAnimationFrame(() => {
          delete noTransRafRefs.current[targetKey];
          scrollRefs.current[targetKey]?.removeAttribute('data-no-collapse');
          clampScrollContainer(targetKey);
        });
        noTransRafRefs.current[targetKey] = entry;
      } else {
        dispatchCardCollapse(targetKey, opts);
        const entry = { r1: 0, r2: 0, r3: 0 };
        entry.r1 = requestAnimationFrame(() => {
          entry.r2 = requestAnimationFrame(() => {
            const curEl = scrollRefs.current[targetKey];
            if (curEl) void curEl.offsetHeight;
            entry.r3 = requestAnimationFrame(() => {
              delete noTransRafRefs.current[targetKey];
              scrollRefs.current[targetKey]?.removeAttribute('data-no-collapse');
              clampScrollContainer(targetKey);
            });
          });
        });
        noTransRafRefs.current[targetKey] = entry;
      }
      return true;
    },
    [clampScrollContainer, clearNoCollapseRafs],
  );

  const applySilentCollapseIfNeeded = useCallback(
    (targetKey, now = Date.now(), { syncFlush = false } = {}) => {
      if (!shouldCollapseCardsForTarget(targetKey, now)) {
        didCollapsePageRef.current[targetKey] = false;
        return false;
      }
      const preserveAi =
        targetKey === 'settings' && useUiStore.getState().settingsSection === 'ai-config';
      return runSilentCollapse(targetKey, { preserveAi, syncFlush });
    },
    [shouldCollapseCardsForTarget, runSilentCollapse],
  );

  const resetOffscreenScroll = useCallback((targetKey) => {
    const el = scrollRefs.current[targetKey];
    if (el && el.scrollTop !== 0) {
      el.scrollTop = 0;
    }
    scrollMemoryRef.current.savedScrollTop[targetKey] = 0;
  }, []);

  // 在旧页彻底隐藏后于离屏后台执行收纳/回顶，让下次进场与手滑全程零渲染零重排
  const scheduleOffscreenHousekeeping = useCallback(
    (exitedKey) => {
      if (!exitedKey || exitedKey === activeRef.current) return;
      cancelOffscreenTimers(exitedKey);

      const entry = { scroll: 0, collapse: 0 };
      const sMode = scrollResetModeRef.current || DEFAULT_SCROLL_RESET_MODE;
      const cMode = cardCollapseModeRef.current || DEFAULT_CARD_COLLAPSE_MODE;

      if (sMode === 'always') {
        resetOffscreenScroll(exitedKey);
      } else if (sMode === 'timed') {
        const ms = (scrollResetTimeoutSecRef.current || DEFAULT_SCROLL_RESET_TIMEOUT) * 1000;
        entry.scroll = window.setTimeout(() => {
          if (offscreenTimersRef.current[exitedKey]) {
            offscreenTimersRef.current[exitedKey].scroll = 0;
          }
          if (exitedKey === activeRef.current) return;
          resetOffscreenScroll(exitedKey);
        }, ms);
      }

      if (cMode === 'always') {
        runSilentCollapse(exitedKey, { syncFlush: true });
      } else if (cMode === 'timed') {
        const ms = (cardCollapseTimeoutSecRef.current || DEFAULT_CARD_COLLAPSE_TIMEOUT) * 1000;
        entry.collapse = window.setTimeout(() => {
          if (offscreenTimersRef.current[exitedKey]) {
            offscreenTimersRef.current[exitedKey].collapse = 0;
          }
          if (exitedKey === activeRef.current) return;
          runSilentCollapse(exitedKey, { syncFlush: true });
        }, ms);
      }

      if (entry.scroll || entry.collapse) {
        offscreenTimersRef.current[exitedKey] = entry;
      }
    },
    [cancelOffscreenTimers, resetOffscreenScroll, runSilentCollapse],
  );

  const prepareTargetScroll = useCallback(
    (targetKey, now = Date.now()) => {
      const el = scrollRefs.current[targetKey];
      if (!el) return;
      if (shouldResetScrollForTarget(targetKey, now)) {
        if (el.scrollTop !== 0) el.scrollTop = 0;
      } else {
        const saved = scrollMemoryRef.current.savedScrollTop[targetKey];
        if (typeof saved === 'number' && Math.abs(el.scrollTop - saved) > 0.5) {
          el.scrollTop = saved;
        }
      }
    },
    [shouldResetScrollForTarget],
  );

  const recordLeavePage = useCallback((fromKey, now = Date.now()) => {
    if (!fromKey) return;
    const el = scrollRefs.current[fromKey];
    if (el) {
      scrollMemoryRef.current.savedScrollTop[fromKey] = el.scrollTop;
    }
    scrollMemoryRef.current.lastLeaveAt[fromKey] = now;
  }, []);

  const clearStaggerStyles = useCallback(() => {
    if (staggerHeaderRef.current) {
      staggerHeaderRef.current.classList.remove('pt-cs-head');
      staggerHeaderRef.current.style.animationDelay = '';
      staggerHeaderRef.current.style.opacity = '';
      staggerHeaderRef.current = null;
    }
    for (const el of staggerElsRef.current) {
      el.classList.remove('pt-cs-item');
      el.style.animationDelay = '';
      el.style.willChange = '';
      el.style.transform = '';
      el.style.opacity = '';
    }
    staggerElsRef.current = [];
    lastStaggerElRef.current = null;
  }, []);

  const interruptClickTransition = useCallback(() => {
    if (useUiStore.getState().transitionLock !== 'click') return;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = 0;
    }
    txIdRef.current += 1;
    clearStaggerStyles();
    setState((curr) => (curr.tx ? { active: curr.active, exiting: null, tx: null } : curr));
    useUiStore.getState().setTransitionLock(null);
  }, [clearStaggerStyles]);

  // touchstart 阶段轻检左右相邻页：若因 OS 休眠导致后台定时收纳/回顶逾期未跑，提前补做（touchmove 期间零重排）
  const handleSwipeTouchStart = useCallback(
    (fromIndex) => {
      const now = Date.now();
      for (const idx of [fromIndex - 1, fromIndex + 1]) {
        if (idx < 0 || idx >= TAB_ORDER.length) continue;
        const neighborKey = TAB_ORDER[idx];
        if (!paneRefs.current[neighborKey]) continue;
        applySilentCollapseIfNeeded(neighborKey, now, { syncFlush: true });
        if (shouldResetScrollForTarget(neighborKey, now)) {
          resetOffscreenScroll(neighborKey);
        } else {
          prepareTargetScroll(neighborKey, now);
        }
        clampScrollContainer(neighborKey);
      }
    },
    [applySilentCollapseIfNeeded, shouldResetScrollForTarget, resetOffscreenScroll, prepareTargetScroll, clampScrollContainer],
  );

  const handleSwipeCommit = useCallback(
    (fromKey, toKey) => {
      cancelOffscreenTimers(toKey);
      recordLeavePage(fromKey);
    },
    [cancelOffscreenTimers, recordLeavePage],
  );

  const handleSwipeSettled = useCallback(
    (exitedKey) => {
      if (exitedKey && exitedKey !== activeRef.current) {
        scheduleOffscreenHousekeeping(exitedKey);
      }
    },
    [scheduleOffscreenHousekeeping],
  );

  // 接入独立移动端横滑引擎
  useMobileSwipeNav({
    stageRef,
    paneRefs,
    activePage: state.active,
    ensureMounted,
    ensureMountedSync,
    isDesktop,
    motionScale,
    interruptClickTransition,
    onSwipeTouchStart: handleSwipeTouchStart,
    onSwipeCommit: handleSwipeCommit,
    onSwipeSettled: handleSwipeSettled,
  });

  // 同 Tab 轻点平滑回顶（覆盖底部 Dock 与桌面侧边栏）
  useEffect(() => {
    const onScrollTopReq = (e) => {
      const reqPage = e?.detail?.page;
      if (!reqPage || reqPage !== activeRef.current) return;
      if (useUiStore.getState().transitionLock === 'swipe') return;
      const el = scrollRefs.current[reqPage];
      if (!el) return;
      if (el.scrollTop > 0) {
        el.scrollTo({
          top: 0,
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        });
      }
      scrollMemoryRef.current.savedScrollTop[reqPage] = 0;
    };
    window.addEventListener('scoretrail:scroll-top-request', onScrollTopReq);
    return () => window.removeEventListener('scoretrail:scroll-top-request', onScrollTopReq);
  }, []);

  const finishTransaction = useCallback(
    (expectedTxId, exitedKey) => {
      if (txIdRef.current !== expectedTxId) return;
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = 0;
      }
      clearStaggerStyles();
      setState((curr) =>
        curr.tx?.id === expectedTxId ? { active: curr.active, exiting: null, tx: null } : curr,
      );
      if (useUiStore.getState().transitionLock === 'click') {
        useUiStore.getState().setTransitionLock(null);
      }
      window.requestAnimationFrame(() => {
        dispatchPaneVisible(activeRef.current);
        window.dispatchEvent(new CustomEvent('scoretrail:page-transition-end'));
        if (exitedKey && exitedKey !== activeRef.current) {
          scheduleOffscreenHousekeeping(exitedKey);
        }
      });
    },
    [clearStaggerStyles, scheduleOffscreenHousekeeping],
  );

  // 点击/程序导航切页动效引擎（横滑 source === 'swipe' 严格跳过，杜绝二次动画）
  useLayoutEffect(() => {
    ensureMounted(page);
    const prevPage = activeRef.current;
    if (page === prevPage) return;

    const uiState = useUiStore.getState();

    // 移动端横滑确认切页：彻底跳过 12 套点击动效引擎
    if (uiState.navSource === 'swipe') {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = 0;
      }
      clearStaggerStyles();
      activeRef.current = page;
      setState({ active: page, exiting: null, tx: null });
      return;
    }

    // 离开旧页时仅记录其滚动位置与时间戳（严禁拉回顶部或折叠旧页，防止滑出期间闪跳塌陷）
    // 正常情况下目标页已在隐藏后后台收好/归顶；此处取消目标页待办定时器并做一次零开销安全兜底
    const now = Date.now();
    cancelOffscreenTimers(page);
    recordLeavePage(prevPage, now);
    applySilentCollapseIfNeeded(page, now, { syncFlush: false });
    prepareTargetScroll(page, now);

    const prevIdx = TAB_INDEX[prevPage] ?? 0;
    const nextIdx = TAB_INDEX[page] ?? 0;
    const rawType = transitionTypeRef.current;
    const type = PAGE_TRANSITION_KEYS.includes(rawType) ? rawType : DEFAULT_PAGE_TRANSITION;

    // 立即作废上一轮点击事务并清理定时器与错峰样式，支持快速连点无缝转向
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = 0;
    }
    clearStaggerStyles();
    const nextTxId = ++txIdRef.current;

    if (type === 'none' || nextIdx === prevIdx) {
      activeRef.current = page;
      setState({ active: page, exiting: null, tx: null });
      if (uiState.transitionLock === 'click') {
        uiState.setTransitionLock(null);
      }
      window.requestAnimationFrame(() => {
        dispatchPaneVisible(page);
        window.dispatchEvent(new CustomEvent('scoretrail:page-transition-end'));
        scheduleOffscreenHousekeeping(prevPage);
      });
      return;
    }

    const dir = nextIdx > prevIdx ? 'fwd' : 'bwd';
    const scale = motionScaleRef.current;
    const reduced = prefersReducedMotion();
    const effectiveType = reduced ? 'reduced-fade' : type;
    const durationMs = reduced ? 120 : getPageTransitionDuration(type, scale);

    let exitMs = 0;
    let stepMs = 0;
    let baseDelayMs = 0;
    let fallbackTimeoutMs = durationMs + 80;

    if (effectiveType === 'control-spring') {
      exitMs = Math.max(75, Math.min(120, Math.round(95 * scale)));
      stepMs = scale <= 0.65 ? 26 : scale >= 1.35 ? 30 : 28;
      baseDelayMs = Math.round(exitMs * 0.72);
      fallbackTimeoutMs = baseDelayMs + (MAX_STAGGER_ITEMS - 1) * stepMs + durationMs + 80;
    }

    activeRef.current = page;
    uiState.setTransitionLock('click');
    setState({
      active: page,
      exiting: prevPage,
      tx: {
        id: nextTxId,
        type: effectiveType,
        dir,
        exitedKey: prevPage,
        isDesktop: isDesktopRef.current,
        durationMs,
        exitMs,
        stepMs,
        baseDelayMs,
        wholeFallback: false,
      },
    });

    timerRef.current = window.setTimeout(() => {
      finishTransaction(nextTxId, prevPage);
    }, fallbackTimeoutMs);
  }, [
    page,
    navSeq,
    ensureMounted,
    clearStaggerStyles,
    finishTransaction,
    cancelOffscreenTimers,
    scheduleOffscreenHousekeeping,
    recordLeavePage,
    applySilentCollapseIfNeeded,
    prepareTargetScroll,
  ]);

  // 与「保持位置」组合兼容：仅在真正触发收纳或有非零滚动时夹紧 scrollTop，避免动画中段多余重排
  useLayoutEffect(() => {
    if (!didCollapsePageRef.current[state.active]) {
      const el = scrollRefs.current[state.active];
      if (!el || el.scrollTop <= 0) return;
    }
    didCollapsePageRef.current[state.active] = false;
    clampScrollContainer(state.active);
  }, [state.active, state.tx?.id, clampScrollContainer]);

  // 灵动错峰：新页标题纯淡入零位移，视口内全部可见卡片按递增 delay 柔和位移入场（第 9+ 与第 8 批同步）
  useLayoutEffect(() => {
    const tx = state.tx;
    if (!tx || tx.type !== 'control-spring' || txIdRef.current !== tx.id) return;

    clearStaggerStyles();
    const { headerEl, items } = collectControlSpringTargets(scrollRefs.current[state.active]);

    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = 0;
    }

    if (items.length === 0) {
      setState((curr) =>
        curr.tx?.id === tx.id ? { ...curr, tx: { ...curr.tx, wholeFallback: true } } : curr,
      );
      timerRef.current = window.setTimeout(() => {
        finishTransaction(tx.id, tx.exitedKey);
      }, tx.baseDelayMs + tx.durationMs + 80);
      return;
    }

    if (headerEl) {
      headerEl.style.animationDelay = `${tx.baseDelayMs}ms`;
      headerEl.classList.add('pt-cs-head');
      staggerHeaderRef.current = headerEl;
    }

    let maxDelay = tx.baseDelayMs;
    items.forEach((el, i) => {
      const delay = tx.baseDelayMs + Math.min(i, MAX_STAGGER_ITEMS - 1) * tx.stepMs;
      if (delay > maxDelay) maxDelay = delay;
      el.style.animationDelay = `${delay}ms`;
      el.classList.add('pt-cs-item');
    });
    staggerElsRef.current = items;
    lastStaggerElRef.current = items[items.length - 1];

    const totalMs = maxDelay + tx.durationMs + 80;
    timerRef.current = window.setTimeout(() => {
      finishTransaction(tx.id, tx.exitedKey);
    }, totalMs);
  }, [state.tx?.id, state.active, clearStaggerStyles, finishTransaction]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = 0;
      }
      for (const key of Object.keys(offscreenTimersRef.current)) {
        cancelOffscreenTimers(key);
      }
      for (const entry of Object.values(noTransRafRefs.current)) {
        if (entry?.r1) cancelAnimationFrame(entry.r1);
        if (entry?.r2) cancelAnimationFrame(entry.r2);
        if (entry?.r3) cancelAnimationFrame(entry.r3);
      }
      noTransRafRefs.current = {};
      clearStaggerStyles();
      if (useUiStore.getState().transitionLock === 'click') {
        useUiStore.getState().setTransitionLock(null);
      }
    };
  }, [clearStaggerStyles, cancelOffscreenTimers]);

  const handleEnterAnimationEnd = (e) => {
    const tx = state.tx;
    if (!tx || txIdRef.current !== tx.id) return;

    if (tx.type === 'control-spring' && !tx.wholeFallback) {
      if (e.animationName === 'pt-cs-head-in' && e.target === staggerHeaderRef.current) {
        e.target.classList.remove('pt-cs-head');
        e.target.style.animationDelay = '';
        e.target.style.opacity = '';
        staggerHeaderRef.current = null;
        return;
      }
      if (e.animationName === 'pt-cs-item-in' && staggerElsRef.current.includes(e.target)) {
        const doneEl = e.target;
        doneEl.classList.remove('pt-cs-item');
        doneEl.style.animationDelay = '';
        doneEl.style.willChange = '';
        doneEl.style.transform = '';
        doneEl.style.opacity = '';
        staggerElsRef.current = staggerElsRef.current.filter((el) => el !== doneEl);
        if (doneEl === lastStaggerElRef.current) {
          finishTransaction(tx.id, tx.exitedKey);
        }
      }
      return;
    }

    if (e.target !== e.currentTarget) return;
    if (!e.animationName || !e.animationName.startsWith('pt-')) return;
    finishTransaction(tx.id, tx.exitedKey);
  };

  const { active, exiting, tx } = state;
  const isAnimating = Boolean(tx && exiting && exiting !== active);

  let viewportClass = 'pt-viewport';
  if (isAnimating) {
    viewportClass = 'pt-viewport pt-viewport-active';
    if (tx.type === 'flip') viewportClass += ' pt-viewport-flip';
    else if (tx.type === 'card') viewportClass += ' pt-viewport-card';
  }

  const viewportStyle = isAnimating
    ? {
        '--pt-duration': `${tx.durationMs}ms`,
        ...(tx.type === 'control-spring'
          ? { '--pt-cs-exit': `${tx.exitMs}ms`, '--pt-cs-base-delay': `${tx.baseDelayMs}ms` }
          : {}),
      }
    : undefined;

  return (
    <div ref={stageRef} className={viewportClass} style={viewportStyle}>
      {TAB_ORDER.map((key) => {
        if (!mountedPages[key]) return null;
        const PageComp = pages[key];
        if (!PageComp) return null;

        const isActive = key === active;
        const isExit = isAnimating && key === exiting;

        let paneClass = 'pt-pane pt-pane-hidden';
        let role = 'hidden';
        if (isActive && isAnimating) {
          paneClass = getSlotClasses(tx.type, tx.dir, 'enter', tx.isDesktop, tx.wholeFallback);
          role = 'enter';
        } else if (isActive) {
          paneClass = 'pt-pane pt-pane-idle';
          role = 'idle';
        } else if (isExit) {
          paneClass = getSlotClasses(tx.type, tx.dir, 'exit', tx.isDesktop);
          role = 'exit';
        }

        return (
          <div
            key={key}
            ref={(el) => {
              if (el) paneRefs.current[key] = el;
              else delete paneRefs.current[key];
            }}
            aria-hidden={!isActive}
            inert={!isActive}
            data-page={key}
            data-pt-role={role}
            data-pt-type={isActive && isAnimating ? tx.type : isExit ? tx.type : undefined}
            data-pt-dir={isActive && isAnimating ? tx.dir : isExit ? tx.dir : undefined}
            className={paneClass}
            onAnimationEnd={isActive && isAnimating ? handleEnterAnimationEnd : undefined}
          >
            <div
              ref={(el) => {
                if (el) scrollRefs.current[key] = el;
                else delete scrollRefs.current[key];
              }}
              data-pane-scroll={key}
              className="pt-pane-scroll thin-scrollbar"
            >
              <div className={INNER_CONTAINER_CLS}>
                <PageActiveContext.Provider value={isActive}>
                  <MemoPageBody PageComp={PageComp} />
                </PageActiveContext.Provider>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
