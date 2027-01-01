import { motion } from 'framer-motion';
import { LayoutDashboard, PanelLeftClose, PanelLeftOpen, PenLine, Plus, Settings, Table2 } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';
import { useMotionScale } from '../../theme/ThemeProvider';
import { scaledMs, springTransition } from '../../theme/motion';
import { Button } from '../ui/Button';
import { LiquidDock } from './LiquidDock';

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
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
          <path d="M4.2 16.8C6.6 16.2 8.2 12.1 10.6 12.5C12.5 12.8 13.1 14.5 15 13.4C17 12.1 18.2 9.1 19.6 6.7" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="4.2" cy="16.8" r="1.5" fill="currentColor" />
          <path d="M19.6 4.1L20.35 6L22.25 6.75L20.35 7.5L19.6 9.4L18.85 7.5L16.95 6.75L18.85 6Z" fill="currentColor" />
        </svg>
      </span>
      {!compact && <div className="min-w-0 text-[16px] font-semibold tracking-tight">分迹</div>}
    </div>
  );
}

export function AppShell({ children }) {
  const page = useUiStore((s) => s.page);
  const editingExamId = useUiStore((s) => s.editingExamId);
  const navigate = useUiStore((s) => s.navigate);
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const motionScale = useMotionScale();
  const shellDuration = `${scaledMs(200, motionScale)}ms`;
  const mobileTitle =
    page === 'entry' && editingExamId
      ? '编辑成绩'
      : (NAV_ITEMS.find((it) => it.key === page)?.full ?? '');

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

      {/* 手机竖屏：纯净单行紧凑顶栏（主「录入」操作已移至底部悬浮胶囊实色按钮） */}
      <header
        className="sticky top-0 z-30 border-b border-line/70 bg-surface/85 backdrop-blur-md md:hidden"
        style={{ paddingTop: 'max(0px, calc(env(safe-area-inset-top) - 6px))' }}
      >
        <div className="flex h-11 items-center justify-between gap-2 px-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent text-on-accent">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" aria-hidden="true">
                <path d="M4.2 16.8C6.6 16.2 8.2 12.1 10.6 12.5C12.5 12.8 13.1 14.5 15 13.4C17 12.1 18.2 9.1 19.6 6.7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="4.2" cy="16.8" r="1.6" fill="currentColor" />
                <path d="M19.6 4.1L20.35 6L22.25 6.75L20.35 7.5L19.6 9.4L18.85 7.5L16.95 6.75L18.85 6Z" fill="currentColor" />
              </svg>
            </span>
            <span className="shrink-0 text-sm font-semibold tracking-tight">分迹</span>
            <span className="text-fg-3">·</span>
            <span className="truncate text-[13px] font-medium text-fg-2">{mobileTitle}</span>
          </div>
          {page === 'entry' && editingExamId && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 shrink-0 rounded-lg px-2.5 text-xs"
              onClick={() => navigate('entry')}
            >
              <Plus size={13} />
              新建
            </Button>
          )}
        </div>
      </header>

      <main
        className={`transition-[padding] md:pb-10 ${collapsed ? 'md:pl-[72px]' : 'md:pl-60'}`}
        style={{
          transitionDuration: shellDuration,
          paddingBottom: 'calc(104px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        {children}
      </main>

      {/* 手机竖屏：酷安风格悬浮胶囊 Dock 栏 */}
      <LiquidDock />
    </div>
  );
}
