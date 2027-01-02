export function Card({ className = '', children, ...rest }) {
  return (
    <div className={`card ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div data-pt-header="true" className="hidden items-end justify-between gap-3 md:flex">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[13px] text-fg-3">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ icon: Icon, title, desc, right }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="flex items-start gap-2.5">
        {Icon && (
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Icon size={15} />
          </span>
        )}
        <div>
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {desc && <p className="mt-0.5 text-xs leading-relaxed text-fg-3">{desc}</p>}
        </div>
      </div>
      {right}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, desc, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-5 py-8 text-center md:px-6 md:py-14">
      {Icon && (
        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-fg-3">
          <Icon size={22} />
        </span>
      )}
      <p className="text-sm font-medium">{title}</p>
      {desc && <p className="mt-1 max-w-xs text-xs text-fg-3">{desc}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
