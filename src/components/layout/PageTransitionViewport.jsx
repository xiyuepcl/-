import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DEFAULT_PAGE_TRANSITION,
  PAGE_TRANSITION_KEYS,
  getPageTransitionDuration,
} from '../../store/defaults';
import { useUiStore } from '../../store/uiStore';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { useMobileSwipeNav } from '../../hooks/useMobileSwipeNav';
import { dispatchPaneVisible } from '../../lib/swipeDockBridge';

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

function isVisibleBlock(el) {
  return Boolean(
    el &&
      el.nodeType === 1 &&
      el.offsetParent !== null &&
      el.getBoundingClientRect().height > 0,
  );
}

/**
 * 智能展开一级卡片/功能区块（最多取前 8 个可见块）：
 * - .card 视为原子卡片单元，不递归进入其内部，避免双重动画
 * - <form> 或内部包含 .card 的结构性容器（如 OverviewCards 网格）自动展开其子项
 * - 少于 2 个可见块时返回空数组，交由整页轻弹簧兜底
 */
function collectControlSpringTargets(scrollEl) {
  const innerEl = scrollEl?.firstElementChild;
  const pageRoot = innerEl?.firstElementChild;
  if (!pageRoot) return [];

  const out = [];
  const visit = (container) => {
    for (const child of Array.from(container.children)) {
      if (out.length >= MAX_STAGGER_ITEMS) return;
      if (!isVisibleBlock(child)) continue;
      if (child.classList.contains('card')) {
        out.push(child);
      } else if (
        child.tagName === 'FORM' ||
        (child.children.length > 0 && child.querySelector('.card'))
      ) {
        visit(child);
      } else {
        out.push(child);
      }
    }
  };

  visit(pageRoot);
  return out.length >= 2 ? out : [];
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
  const isDesktop = useIsDesktop();

  // 懒加载保活：仅挂载已访问或被横滑拉出的页面
  const [mountedPages, setMountedPages] = useState(() => ({ [page]: true }));
  const ensureMounted = useCallback((key) => {
    setMountedPages((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  const [state, setState] = useState(() => ({
    active: page,
    exiting: null,
    tx: null,
  }));

  const stageRef = useRef(null);
  const paneRefs = useRef({});
  const scrollRefs = useRef({});
  const activeRef = useRef(page);
  const txIdRef = useRef(0);
  const timerRef = useRef(0);
  const staggerElsRef = useRef([]);
  const lastStaggerElRef = useRef(null);
  const transitionTypeRef = useRef(transitionType);
  transitionTypeRef.current = transitionType;
  const motionScaleRef = useRef(motionScale);
  motionScaleRef.current = motionScale;
  const isDesktopRef = useRef(isDesktop);
  isDesktopRef.current = isDesktop;

  const clearStaggerStyles = useCallback(() => {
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

  // 接入独立移动端横滑引擎
  useMobileSwipeNav({
    stageRef,
    paneRefs,
    activePage: state.active,
    ensureMounted,
    isDesktop,
    motionScale,
    interruptClickTransition,
  });

  const finishTransaction = useCallback(
    (expectedTxId) => {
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
      });
    },
    [clearStaggerStyles],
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
      exitMs = Math.max(85, Math.min(140, Math.round(110 * scale)));
      stepMs = scale <= 0.65 ? 26 : scale >= 1.35 ? 30 : 28;
      baseDelayMs = Math.round(exitMs * 0.35);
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
        isDesktop: isDesktopRef.current,
        durationMs,
        exitMs,
        stepMs,
        baseDelayMs,
        wholeFallback: false,
      },
    });

    timerRef.current = window.setTimeout(() => {
      finishTransaction(nextTxId);
    }, fallbackTimeoutMs);
  }, [page, navSeq, ensureMounted, clearStaggerStyles, finishTransaction]);

  // 灵动错峰：新页挂载显形后采集前 8 个可见一级卡片/功能块并注入递增 delay
  useLayoutEffect(() => {
    const tx = state.tx;
    if (!tx || tx.type !== 'control-spring' || txIdRef.current !== tx.id) return;

    clearStaggerStyles();
    const targets = collectControlSpringTargets(scrollRefs.current[state.active]);

    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = 0;
    }

    if (targets.length === 0) {
      setState((curr) =>
        curr.tx?.id === tx.id ? { ...curr, tx: { ...curr.tx, wholeFallback: true } } : curr,
      );
      timerRef.current = window.setTimeout(() => {
        finishTransaction(tx.id);
      }, tx.baseDelayMs + tx.durationMs + 80);
      return;
    }

    targets.forEach((el, i) => {
      el.style.animationDelay = `${tx.baseDelayMs + i * tx.stepMs}ms`;
      el.classList.add('pt-cs-item');
    });
    staggerElsRef.current = targets;
    lastStaggerElRef.current = targets[targets.length - 1];

    const totalMs = tx.baseDelayMs + (targets.length - 1) * tx.stepMs + tx.durationMs + 80;
    timerRef.current = window.setTimeout(() => {
      finishTransaction(tx.id);
    }, totalMs);
  }, [state.tx?.id, state.active, clearStaggerStyles, finishTransaction]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = 0;
      }
      clearStaggerStyles();
      if (useUiStore.getState().transitionLock === 'click') {
        useUiStore.getState().setTransitionLock(null);
      }
    };
  }, [clearStaggerStyles]);

  const handleEnterAnimationEnd = (e) => {
    const tx = state.tx;
    if (!tx || txIdRef.current !== tx.id) return;

    if (tx.type === 'control-spring' && !tx.wholeFallback) {
      if (e.target === lastStaggerElRef.current && e.animationName === 'pt-cs-item-in') {
        finishTransaction(tx.id);
      }
      return;
    }

    if (e.target !== e.currentTarget) return;
    if (!e.animationName || !e.animationName.startsWith('pt-')) return;
    finishTransaction(tx.id);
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
