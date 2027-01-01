import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { ThemeProvider, useMotionScale } from './theme/ThemeProvider';
import { AppShell } from './components/layout/AppShell';
import { PageTransitionViewport } from './components/layout/PageTransitionViewport';
import { Toaster } from './components/ui/Toaster';
import { useAppStore } from './store/useAppStore';
import { useUiStore } from './store/uiStore';
import { popOverlayCloser } from './lib/backStack';
import DashboardPage from './features/dashboard/DashboardPage';
import RecordsPage from './features/records/RecordsPage';
import EntryPage from './features/entry/EntryPage';
import SettingsPage from './features/settings/SettingsPage';

// 页面注册表：不依赖 URL 路由，Electron(file://) 与 Capacitor 下均可直接运行
const PAGES = {
  dashboard: DashboardPage,
  records: RecordsPage,
  entry: EntryPage,
  settings: SettingsPage,
};

function AppContent() {
  const page = useUiStore((s) => s.page);
  const editingExamId = useUiStore((s) => s.editingExamId);
  const pageTransition = useAppStore((s) => s.settings.pageTransition) || 'slide';
  const pageKey = page === 'entry' ? `entry:${editingExamId ?? 'new'}` : page;
  const motionScale = useMotionScale();

  return (
    <AppShell>
      <PageTransitionViewport
        page={page}
        pageKey={pageKey}
        pages={PAGES}
        transitionType={pageTransition}
        motionScale={motionScale}
      />
    </AppShell>
  );
}

export default function App() {
  const lastBackRef = useRef(0);

  // 安卓物理返回键 / 侧滑手势拦截：先关弹窗，再回上一级/首页，首页 2 秒内连按两次才退出
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let disposed = false;
    let listenerHandle = null;

    CapApp.addListener('backButton', () => {
      if (popOverlayCloser()) return;

      const ui = useUiStore.getState();
      if (ui.page !== 'dashboard') {
        if (ui.page === 'entry' && ui.editingExamId) {
          ui.navigate('records');
        } else {
          ui.navigate('dashboard');
        }
        return;
      }

      const now = Date.now();
      if (now - lastBackRef.current < 2000) {
        CapApp.exitApp();
      } else {
        lastBackRef.current = now;
        ui.toast('再按一次退出应用', 'info');
      }
    }).then((handle) => {
      if (disposed) handle.remove();
      else listenerHandle = handle;
    });

    return () => {
      disposed = true;
      listenerHandle?.remove();
    };
  }, []);

  return (
    <ThemeProvider>
      <AppContent />
      <Toaster />
    </ThemeProvider>
  );
}
