const VARIANTS = {
  primary: 'bg-accent text-on-accent hover:brightness-105 active:brightness-95',
  secondary: 'bg-muted text-fg hover:bg-line/70',
  outline: 'border border-line bg-surface text-fg hover:bg-muted',
  ghost: 'text-fg-2 hover:bg-muted hover:text-fg',
  danger: 'bg-danger text-white hover:brightness-105 active:brightness-95',
  'danger-soft': 'bg-danger/10 text-danger hover:bg-danger/15',
};
const SIZES = {
  sm: 'h-8 gap-1.5 px-3 text-xs',
  md: 'h-10 gap-2 px-4 text-sm',
  icon: 'h-9 w-9',
  'icon-sm': 'h-8 w-8',
};

export function Button({ variant = 'secondary', size = 'md', className = '', children, type = 'button', ...rest }) {
  return (
    <button
      type={type}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-xl font-medium transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
