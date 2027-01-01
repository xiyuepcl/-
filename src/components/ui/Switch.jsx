import { motion } from 'framer-motion';
import { useMotionScale } from '../../theme/ThemeProvider';
import { springTransition } from '../../theme/motion';

export function Switch({ checked, onChange, disabled, ariaLabel }) {
  const motionScale = useMotionScale();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-40 ${
        checked ? 'bg-accent' : 'bg-line'
      } ${checked ? 'justify-end' : 'justify-start'}`}
    >
      <motion.span
        layout
        transition={springTransition(motionScale, 0.25, 0.2)}
        className="h-5 w-5 rounded-full bg-white shadow-sm"
      />
    </button>
  );
}

/** 带标题与说明的开关行 */
export function SwitchRow({ label, desc, checked, onChange, disabled }) {
  return (
    <label className={`flex items-center justify-between gap-3 py-2 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium">{label}</span>
        {desc && <span className="mt-0.5 block text-[11px] leading-snug text-fg-3">{desc}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} disabled={disabled} ariaLabel={label} />
    </label>
  );
}
