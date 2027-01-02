// 零 React 重渲染的 Swipe <-> LiquidDock 60fps 实时通信通道，以及保活面板显形通知。

let currentState = { phase: 'idle' };
const listeners = new Set();

/**
 * 发布横滑进度或收尾状态：
 * - { phase: 'drag', fromIndex, fromKey, toIndex, toKey, progress, edgeDampedRatio }
 * - { phase: 'settle', targetKey, committed, durationMs }
 * - { phase: 'idle' }
 */
export function publishSwipeDockState(nextState) {
  currentState = nextState || { phase: 'idle' };
  for (const listener of listeners) {
    try {
      listener(currentState);
    } catch {
      /* ignore */
    }
  }
}

export function subscribeSwipeDock(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSwipeDockState() {
  return currentState;
}

/** 通知某保活页面即将显形/已完成落位（供 ECharts 等组件按需自检 resize） */
export function dispatchPaneVisible(pageKey) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('scoretrail:pane-visible', { detail: { page: pageKey } }));
}

/** 通知当前激活页平滑滚动回顶部（由底部 Dock 或桌面侧边栏同 Tab 轻点触发） */
export function dispatchScrollTopRequest(pageKey) {
  if (typeof window === 'undefined' || !pageKey) return;
  window.dispatchEvent(new CustomEvent('scoretrail:scroll-top-request', { detail: { page: pageKey } }));
}

/** 通知目标保活页在第 0 帧静默收纳可折叠面板（共享 PageTransitionViewport 的 lastLeaveAt） */
export function dispatchCardCollapse(pageKey, detail = {}) {
  if (typeof window === 'undefined' || !pageKey) return;
  window.dispatchEvent(
    new CustomEvent('scoretrail:card-collapse', { detail: { page: pageKey, ...detail } }),
  );
}
