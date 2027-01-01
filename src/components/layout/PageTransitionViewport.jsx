import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DEFAULT_PAGE_TRANSITION,
  PAGE_TRANSITIONS,
  PAGE_TRANSITION_KEYS,
} from '../../store/defaults';
import { useUiStore } from '../../store/uiStore';
import { scaledMs } from '../../theme/motion';

// 与底栏从左到右实际顺序一致：分析(0) -> 总表(1) -> 录入(2) -> 设置(3)
export const TAB_ORDER = ['dashboard', 'records', 'entry', 'settings'];
const TAB_INDEX = Object.fromEntries(TAB_ORDER.map((k, i) => [k, i]));
const PRESET_MAP = Object.fromEntries(PAGE_TRANSITIONS.map((t) => [t.key, t]));

const INNER_CONTAINER_CLS = 'mx-auto w-full max-w-6xl px-3.5 pt-2.5 md:px-8 md:pt-8';

function getSlotClasses(type, dir, role) {
  const isEnter = role === 'enter';

  switch (type) {
    case 'slide':
      if (dir === 'fwd') {
        return isEnter
          ? 'pt-slot-enter pt-layer-top pt-slide-enter-fwd'
          : 'pt-slot-exit pt-layer-bottom pt-slide-exit-fwd';
      }
      return isEnter
        ? 'pt-slot-enter pt-layer-bottom pt-slide-enter-bwd'
        : 'pt-slot-exit pt-layer-top pt-slide-exit-bwd';

    case 'cover':
      // 前进时入场页压顶，后退时离场页压顶揭露底层，避免穿帮
      if (dir === 'fwd') {
        return isEnter
          ? 'pt-slot-enter pt-layer-top pt-cover-shadow pt-cover-enter-fwd'
          : 'pt-slot-exit pt-layer-bottom pt-cover-exit-fwd';
      }
      return isEnter
        ? 'pt-slot-enter pt-layer-bottom pt-cover-enter-bwd'
        : 'pt-slot-exit pt-layer-top pt-cover-shadow pt-cover-exit-bwd';

    case 'flip':
      if (dir === 'fwd') {
        return isEnter
          ? 'pt-slot-enter pt-layer-top pt-flip-face pt-flip-enter-fwd'
          : 'pt-slot-exit pt-layer-bottom pt-flip-face pt-flip-exit-fwd';
      }
      return isEnter
        ? 'pt-slot-enter pt-layer-top pt-flip-face pt-flip-enter-bwd'
        : 'pt-slot-exit pt-layer-bottom pt-flip-face pt-flip-exit-bwd';

    case 'zoom':
      if (dir === 'fwd') {
        return isEnter
          ? 'pt-slot-enter pt-layer-top pt-zoom-enter-fwd'
          : 'pt-slot-exit pt-layer-bottom pt-zoom-exit-fwd';
      }
      return isEnter
        ? 'pt-slot-enter pt-layer-bottom pt-zoom-enter-bwd'
        : 'pt-slot-exit pt-layer-top pt-zoom-exit-bwd';

    case 'fade':
    default:
      return isEnter
        ? 'pt-slot-enter pt-layer-top pt-fade-enter'
        : 'pt-slot-exit pt-layer-bottom pt-fade-exit';
  }
}

/**
 * 多风格主页面切换动画视口：
 * - 仅包裹主内容区，严格隔离 fixed 悬浮 Dock 栏与全局弹窗
 * - 过渡期间临时挂载双槽位与 GPU 动画样式，结束后立即还原默认静态文档流，保护 sticky 与显存
 * - 严禁 cloneNode，保留活态 React / ECharts 离场层并记录 scrollY 施加负偏移防跳顶
 * - 使用递增事务 ID + setTimeout(duration + 28ms) 作为主清理机制，杜绝连点鬼影
 */
export function PageTransitionViewport({ page, pageKey, pages, transitionType, motionScale = 1 }) {
  const [state, setState] = useState(() => ({
    active: { page, key: pageKey },
    exiting: null,
    tx: null,
  }));

  const activeRef = useRef({ page, key: pageKey });
  const txIdRef = useRef(0);
  const timerRef = useRef(0);
  const transitionTypeRef = useRef(transitionType);
  transitionTypeRef.current = transitionType;
  const motionScaleRef = useRef(motionScale);
  motionScaleRef.current = motionScale;

  useLayoutEffect(() => {
    const prev = activeRef.current;
    if (pageKey === prev.key) return;

    const prevIdx = TAB_INDEX[prev.page] ?? 0;
    const nextIdx = TAB_INDEX[page] ?? 0;
    const rawType = transitionTypeRef.current;
    const type = PAGE_TRANSITION_KEYS.includes(rawType) ? rawType : DEFAULT_PAGE_TRANSITION;

    // 立即作废上一事务并清理旧定时器，防止快速连点/拖拽产生鬼影或残留离场层
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = 0;
    }
    const nextTxId = ++txIdRef.current;

    const shouldResetScroll = !(page === 'settings' && useUiStore.getState().settingsSection);

    // 无动画或同索引切换（如新建/编辑切换）：零延迟直切
    if (type === 'none' || nextIdx === prevIdx) {
      activeRef.current = { page, key: pageKey };
      setState({
        active: { page, key: pageKey },
        exiting: null,
        tx: null,
      });
      if (shouldResetScroll) window.scrollTo(0, 0);
      return;
    }

    // 记录离开瞬间滚动位置，防止 window.scrollTo(0, 0) 后离场画面闪回顶部
    const exitScrollY = shouldResetScroll
      ? window.scrollY || document.documentElement.scrollTop || 0
      : 0;

    const dir = nextIdx > prevIdx ? 'fwd' : 'bwd';
    const baseMs = PRESET_MAP[type]?.durationMs ?? 310;
    const durationMs = Math.max(80, scaledMs(baseMs, motionScaleRef.current));

    activeRef.current = { page, key: pageKey };
    setState({
      active: { page, key: pageKey },
      exiting: { page: prev.page, key: prev.key, scrollY: exitScrollY },
      tx: { id: nextTxId, type, dir, durationMs },
    });

    if (shouldResetScroll) window.scrollTo(0, 0);

    timerRef.current = window.setTimeout(() => {
      if (txIdRef.current !== nextTxId) return;
      timerRef.current = 0;
      setState((curr) =>
        curr.tx?.id === nextTxId ? { active: curr.active, exiting: null, tx: null } : curr,
      );
      // 动画结束后通知 ECharts 校准一次可能存在的尺寸偏差
      window.requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent('scoretrail:page-transition-end'));
      });
    }, durationMs + 28);
  }, [page, pageKey]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = 0;
      }
    };
  }, []);

  const { active, exiting, tx } = state;
  const isAnimating = Boolean(tx && exiting && exiting.key !== active.key);
  const ActivePage = pages[active.page] ?? pages.dashboard;
  const ExitPage = isAnimating ? (pages[exiting.page] ?? null) : null;

  const viewportClass = isAnimating
    ? `pt-viewport-active${tx.type === 'flip' ? ' pt-viewport-flip' : ''}`
    : undefined;
  const viewportStyle = isAnimating ? { '--pt-duration': `${tx.durationMs}ms` } : undefined;

  return (
    <div className={viewportClass} style={viewportStyle}>
      {isAnimating && ExitPage && (
        <div
          key={exiting.key}
          aria-hidden="true"
          data-pt-role="exit"
          data-pt-type={tx.type}
          data-pt-dir={tx.dir}
          className={getSlotClasses(tx.type, tx.dir, 'exit')}
        >
          <div
            className={INNER_CONTAINER_CLS}
            style={exiting.scrollY ? { marginTop: `-${exiting.scrollY}px` } : undefined}
          >
            <ExitPage />
          </div>
        </div>
      )}

      <div
        key={active.key}
        data-pt-role={isAnimating ? 'enter' : 'idle'}
        data-pt-type={isAnimating ? tx.type : undefined}
        data-pt-dir={isAnimating ? tx.dir : undefined}
        className={isAnimating ? getSlotClasses(tx.type, tx.dir, 'enter') : undefined}
      >
        <div className={INNER_CONTAINER_CLS}>
          <ActivePage />
        </div>
      </div>
    </div>
  );
}
