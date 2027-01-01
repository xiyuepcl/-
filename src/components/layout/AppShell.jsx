import { motion } from 'framer-motion';
import { LayoutDashboard, PanelLeftClose, PanelLeftOpen, PenLine, Settings, Table2 } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';
import { useMotionScale } from '../../theme/ThemeProvider';
import { scaledMs, springTransition } from '../../theme/motion';

export const NAV_ITEMS = [
  { key: 'dashboard', label: '分析', full: '成绩分析', icon: LayoutDashboard },
  { key: 'records', label: '总表', full: '成绩总表', icon: Table2 },
  { key: 'entry', label: '录入', full: '录入成绩', icon: PenLine },
  { key: 'settings', label: '设置', full: '设置', icon: Settings },
];

function Logo({ compact }) {
  return (
    <div className="flex items-center gap-2.5 px-1">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-on-accent shadow-sm">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="4,16 9,11 13,14 20,7" />
        </svg>
      </span>
      {!compact && <div className="min-w-0 text-[16px] font-semibold tracking-tight">分迹</div>}
    </div>
  );
}

export function AppShell({ children }) {
  const page = useUiStore((s) => s.page);
  const navigate = useUiStore((s) => s.navigate);
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const motionScale = useMotionScale();
  const shellDuration = `${scaledMs(200, motionScale)}ms`;

  return (
    <div className="min-h-dvh bg-bg text-fg">
      {/* 桌面宽屏：左侧边栏 */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface px-3 py-5 transition-[width] md:flex ${
          collapsed ? 'w-[72px]' : 'w-60'
        }`}
        style={{
          transitionDuration: shellDuration,
          paddingTop: 'max(1.25rem, env(safe-area-inset-top))',
          paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
        }}
      >
        <Logo compact={collapsed} />
        <nav className="mt-8 flex flex-1 flex-col gap-1">
          {NAV_ITEMS.map((it) => {
            const active = page === it.key;
            return (
              <button
                key={it.key}
                type="button"
                title={collapsed ? it.full : undefined}
                onClick={() => navigate(it.key)}
                className={`relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
                  active ? 'text-accent' : 'text-fg-2 hover:bg-muted hover:text-fg'
                }`}
                style={{ transitionDuration: `${scaledMs(150, motionScale)}ms` }}
              >
                {active && (
                  <motion.span
                    layoutId="side-active"
                    className="absolute inset-0 rounded-xl bg-accent-soft"
                    transition={springTransition(motionScale, 0.3, 0.12)}
                  />
                )}
                <it.icon size={18} className="relative shrink-0" />
                {!collapsed && <span className="relative truncate">{it.full}</span>}
              </button>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={toggleSidebar}
          className="flex h-9 items-center gap-3 rounded-xl px-3 text-[13px] text-fg-3 transition-colors hover:bg-muted hover:text-fg"
          title={collapsed ? '展开侧边栏' : '收起侧边栏'}
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          {!collapsed && <span>收起侧边栏</span>}
        </button>
      </aside>

      {/* 手机竖屏：轻量毛玻璃顶部状态栏（避让刘海屏与系统状态栏） */}
      <header
        className="sticky top-0 z-30 border-b border-line/70 bg-surface/85 backdrop-blur-md md:hidden"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="flex h-10 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent text-on-accent">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="4,16 9,11 13,14 20,7" />
              </svg>
            </span>
            <span className="text-sm font-semibold tracking-tight">分迹</span>
          </div>
          <span className="text-xs font-medium text-fg-3">
            {NAV_ITEMS.find((it) => it.key === page)?.full ?? ''}
          </span>
        </div>
      </header>

      <main
        className={`transition-[padding] md:pb-10 ${collapsed ? 'md:pl-[72px]' : 'md:pl-60'}`}
        style={{
          transitionDuration: shellDuration,
          paddingBottom: 'calc(4.75rem + env(safe-area-inset-bottom))',
        }}
      >
        <div className="mx-auto w-full max-w-6xl px-3.5 pt-2.5 md:px-8 md:pt-8">{children}</div>
      </main>

      {/* 手机竖屏：底部导航（毛玻璃 + 避让底部手势小白条） */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/80 backdrop-blur-md md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          {NAV_ITEMS.map((it) => {
            const active = page === it.key;
            return (
              <button
                key={it.key}
                type="button"
                onClick={() => navigate(it.key)}
                className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-accent' : 'text-fg-3'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="bottom-active"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-accent"
                    transition={springTransition(motionScale, 0.3, 0.15)}
                  />
                )}
                <it.icon size={19} strokeWidth={active ? 2.3 : 2} />
                {it.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
