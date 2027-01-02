import { useMotionScale } from '../../theme/ThemeProvider';
import { scaledMs } from '../../theme/motion';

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
      className={`relative inline-flex h-6 w-10 shrink-0 items-center justify-start rounded-full p-0.5 transition-colors disabled:opacity-40 ${
        checked ? 'bg-accent' : 'bg-line'
      }`}
    >
      <span
        className={`pointer-events-none block h-5 w-5 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
        style={{
          transitionDuration: `${scaledMs(200, motionScale)}ms`,
          transitionTimingFunction: 'cubic-bezier(0.22, 1.15, 0.36, 1)',
        }}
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
