import { ChevronDown } from 'lucide-react';

export function Select({ value, onChange, options, className = '', ariaLabel }) {
  return (
    <label className={`relative inline-flex items-center ${className}`}>
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-full max-w-[14rem] appearance-none truncate rounded-xl border border-line bg-surface pl-3 pr-8 text-xs font-medium text-fg outline-none transition focus:border-accent sm:text-[13px]"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-2.5 text-fg-3" />
    </label>
  );
}
