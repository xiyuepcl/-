import { useId } from 'react';
import { motion } from 'framer-motion';

/** 分段选择器，选中块带共享布局动画 */
export function Segmented({ value, onChange, options, className = '', size = 'md' }) {
  const layoutId = useId();
  const pad = size === 'sm' ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-xs sm:text-[13px]';
  return (
    <div className={`inline-flex items-center gap-0.5 rounded-xl bg-muted p-0.5 ${className}`} role="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="tab"
            aria-selected={active}
            title={o.title}
            disabled={o.disabled}
            onClick={() => !active && onChange(o.value)}
            className={`relative whitespace-nowrap rounded-[10px] font-medium transition-colors disabled:opacity-40 ${pad} ${
              active ? 'text-fg' : 'text-fg-2 hover:text-fg'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-0 rounded-[10px] border border-line bg-surface shadow-sm"
                transition={{ type: 'spring', duration: 0.3, bounce: 0.12 }}
              />
            )}
            <span className="relative z-10 flex items-center justify-center gap-1">
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
