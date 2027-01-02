import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useMotionScale } from '../../theme/ThemeProvider';
import { scaledMs } from '../../theme/motion';

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/**
 * 分段选择器：纯容器局部相对坐标滑块（offsetLeft / offsetTop / offsetWidth / offsetHeight）
 * - 彻底避免 framer-motion layoutId 按视口绝对坐标投影导致的纵向漂移 Bug
 * - 仅对 transform / width 施加过渡（绝不对 top / height 过渡），物理锁定在轨道内
 * - 仅当 value 真正变化时触发横向弹簧滑动；外部重渲染、描述换行或 ResizeObserver 瞬时贴合
 */
export function Segmented({
  value,
  onChange,
  options,
  className = '',
  size = 'md',
  ariaLabel,
  accent = false,
  pillAttr,
}) {
  const motionScale = useMotionScale();
  const containerRef = useRef(null);
  const pillRef = useRef(null);
  const btnRefs = useRef({});
  const prevValueRef = useRef(value);
  const readyRef = useRef(false);

  const syncPill = useCallback(
    (animate) => {
      const pillEl = pillRef.current;
      const activeKey = String(value);
      const btnEl = btnRefs.current[activeKey];
      if (!pillEl) return;

      if (!btnEl || btnEl.offsetWidth <= 0 || btnEl.offsetHeight <= 0) {
        pillEl.style.opacity = '0';
        return;
      }

      const left = btnEl.offsetLeft;
      const top = btnEl.offsetTop;
      const width = btnEl.offsetWidth;
      const height = btnEl.offsetHeight;
      const shouldAnimate = animate && readyRef.current && !prefersReducedMotion();
      const durMs = scaledMs(240, motionScale);

      pillEl.style.transition = shouldAnimate
        ? `transform ${durMs}ms cubic-bezier(0.22, 1.15, 0.36, 1), width ${durMs}ms cubic-bezier(0.22, 1.15, 0.36, 1)`
        : 'none';
      pillEl.style.top = `${top}px`;
      pillEl.style.height = `${height}px`;
      pillEl.style.width = `${width}px`;
      pillEl.style.transform = `translate3d(${left}px, 0, 0)`;
      pillEl.style.opacity = '1';
      readyRef.current = true;
    },
    [value, motionScale],
  );

  const optionsKey = options
    .map((o) => `${o.value}:${typeof o.label === 'string' ? o.label : ''}`)
    .join('|');

  useLayoutEffect(() => {
    const valueChanged = prevValueRef.current !== value;
    prevValueRef.current = value;
    syncPill(valueChanged);
  }, [value, optionsKey, syncPill]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const onResize = () => syncPill(false);
    const ro = new ResizeObserver(onResize);
    ro.observe(el);
    window.addEventListener('resize', onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [syncPill]);

  const pad =
    size === 'xs'
      ? 'px-1.5 py-1 text-[11px] sm:px-2 sm:text-xs'
      : size === 'sm'
        ? 'px-2 py-1 text-xs'
        : 'px-2.5 py-1.5 text-xs sm:text-[13px]';

  const pillBorderCls = accent ? 'border-accent/40' : 'border-line';
  const activeTextCls = accent ? 'text-accent' : 'text-fg';

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center gap-0.5 rounded-xl bg-muted p-0.5 ${className}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        data-segmented-pill="true"
        data-pill={pillAttr}
        className={`pointer-events-none absolute left-0 top-0 rounded-[10px] border bg-surface opacity-0 shadow-sm ${pillBorderCls}`}
        style={{ willChange: 'transform, width' }}
      />
      {options.map((o) => {
        const key = String(o.value);
        const active = o.value === value;
        return (
          <button
            key={key}
            ref={(el) => {
              if (el) btnRefs.current[key] = el;
              else delete btnRefs.current[key];
            }}
            type="button"
            role="tab"
            aria-selected={active}
            title={o.title}
            disabled={o.disabled}
            onClick={() => !active && onChange(o.value)}
            className={`relative z-10 whitespace-nowrap rounded-[10px] font-medium transition-colors disabled:opacity-40 ${pad} ${
              active ? activeTextCls : 'text-fg-2 hover:text-fg'
            }`}
          >
            <span className={`flex items-center justify-center ${size === 'xs' ? 'gap-0 sm:gap-1' : 'gap-1'}`}>
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
