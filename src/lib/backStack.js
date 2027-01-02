// 轻量 LIFO 浮层关闭栈：供安卓物理返回键 / 侧滑手势按打开顺序逐层关闭弹窗、抽屉与折叠浮层。
const stack = [];

/** 注册一个浮层关闭回调，返回注销函数 */
export function pushOverlayCloser(closeFn) {
  if (typeof closeFn !== 'function') return () => {};
  const entry = { close: closeFn };
  stack.push(entry);
  return () => {
    const idx = stack.lastIndexOf(entry);
    if (idx >= 0) stack.splice(idx, 1);
  };
}

/** 关闭最顶层浮层；若有浮层被关闭则返回 true */
export function popOverlayCloser() {
  const entry = stack.pop();
  if (!entry) return false;
  entry.close();
  return true;
}

/** 当前是否有弹窗、抽屉或气泡浮层处于打开状态 */
export function hasOpenOverlay() {
  return stack.length > 0;
}
