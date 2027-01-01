import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LayoutDashboard, Plus, Settings, Table2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/uiStore';
import { buildCapsuleDisplacementMap, isSvgBackdropSupported } from '../../lib/liquidGlass';

const DOCK_TABS = [
  { key: 'dashboard', label: '分析', icon: LayoutDashboard },
  { key: 'records', label: '总表', icon: Table2 },
  { key: 'settings', label: '设置', icon: Settings },
];

/**
 * 酷安风格移动端悬浮胶囊 Dock 栏：
 * - 排布：分析 · 总表 · [ + ]（主题强调色实色胶囊按钮） · 设置
 * - 三档材质：liquid（动态 SVG 弧面折射）/ blur（20px 毛玻璃）/ translucent（无模糊极速滚动）
 * - 选中态弹簧滑块通过 DOM offsetLeft / offsetWidth 实时校准，自动避让实色主按钮
 */
export function FloatingDock() {
  const page = useUiStore((s) => s.page);
  const navigate = useUiStore((s) => s.navigate);
  const material = useAppStore((s) => s.settings.dockMaterial) || 'liquid';

  const svgSupported = useMemo(() => isSvgBackdropSupported(), []);
  const useSvgGlass = material === 'liquid' && svgSupported;

  const navRef = useRef(null);
  const tabRefs = useRef({});
  const dimsRef = useRef({ w: 0, h: 0 });
  const pillReadyRef = useRef(false);

  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [mapUrl, setMapUrl] = useState('');
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  const isRegularTab = page === 'dashboard' || page === 'records' || page === 'settings';

  // 每次切换 Tab 后立即测量实际 DOM 位置与宽度
  useLayoutEffect(() => {
    if (!isRegularTab) return;
    const activeEl = tabRefs.current[page];
    if (!activeEl) return;
    const left = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    if (width <= 0) return;

    if (!pillReadyRef.current) {
      setPill({ left, width, ready: false });
      const raf = requestAnimationFrame(() => {
        pillReadyRef.current = true;
        setPill({ left, width, ready: true });
      });
      return () => cancelAnimationFrame(raf);
    }
    setPill({ left, width, ready: true });
    return undefined;
  }, [page, isRegularTab]);

  // ResizeObserver 监听 Dock 真实像素尺寸：1:1 更新液态玻璃位移贴图 + 校准弹簧滑块
  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return undefined;

    let timer = 0;
    const syncLayout = () => {
      const rect = navEl.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w < 16 || h < 16) return;

      const curPage = useUiStore.getState().page;
      const activeEl = tabRefs.current[curPage];
      if (activeEl && activeEl.offsetWidth > 0) {
        const left = activeEl.offsetLeft;
        const width = activeEl.offsetWidth;
        if (!pillReadyRef.current) {
          setPill({ left, width, ready: false });
          requestAnimationFrame(() => {
            pillReadyRef.current = true;
            setPill({ left, width, ready: true });
          });
        } else {
          setPill({ left, width, ready: true });
        }
      }

      if (useSvgGlass && (dimsRef.current.w !== w || dimsRef.current.h !== h)) {
        dimsRef.current = { w, h };
        setDims({ w, h });
        setMapUrl(buildCapsuleDisplacementMap(w, h, 14));
      }
    };

    const scheduleSync = () => {
      clearTimeout(timer);
      timer = setTimeout(syncLayout, 80);
    };

    syncLayout();
    const ro = new ResizeObserver(scheduleSync);
    ro.observe(navEl);
    window.addEventListener('resize', scheduleSync);

    return () => {
      clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener('resize', scheduleSync);
    };
  }, [useSvgGlass]);

  const setTabRef = (key) => (el) => {
    if (el) tabRefs.current[key] = el;
    else delete tabRefs.current[key];
  };

  const renderRegularTab = (it) => {
    const active = page === it.key;
    const Icon = it.icon;
    return (
      <button
        key={it.key}
        ref={setTabRef(it.key)}
        type="button"
        role="tab"
        aria-selected={active}
        onClick={() => navigate(it.key)}
        className={`relative z-10 flex h-full flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors duration-200 ${
          active ? 'text-accent' : 'text-fg-2 hover:text-fg'
        }`}
      >
        <Icon size={20} strokeWidth={active ? 2.35 : 1.95} />
        <span className="leading-none">{it.label}</span>
      </button>
    );
  };

  const entryActive = page === 'entry';

  return (
    <>
      {/* 隐藏 SVG 液态玻璃滤镜：尺寸为 0，仅在 Chromium 且选中 liquid 档时激活折射 */}
      {useSvgGlass && dims.w > 0 && dims.h > 0 && mapUrl && (
        <svg
          aria-hidden="true"
          className="pointer-events-none fixed left-0 top-0 h-0 w-0 overflow-hidden md:hidden"
          width="0"
          height="0"
        >
          <defs>
            <filter
              id="dock-liquid-glass"
              x="0"
              y="0"
              width={dims.w}
              height={dims.h}
              filterUnits="userSpaceOnUse"
              primitiveUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                href={mapUrl}
                x="0"
                y="0"
                width={dims.w}
                height={dims.h}
                preserveAspectRatio="none"
                result="dispMap"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="dispMap"
                scale="16"
                xChannelSelector="R"
                yChannelSelector="G"
                result="displaced"
              />
              <feGaussianBlur in="displaced" stdDeviation="2.5" result="blurred" />
              <feColorMatrix in="blurred" type="saturate" values="1.45" />
            </filter>
          </defs>
        </svg>
      )}

      {/* 底部渐隐遮罩：信息流滚过 Dock 背后时平滑过渡 */}
      <div
        aria-hidden="true"
        className="dock-fade-mask pointer-events-none fixed inset-x-0 bottom-0 z-30 md:hidden"
        style={{ height: 'calc(88px + env(safe-area-inset-bottom, 0px))' }}
      />

      {/* 悬浮胶囊 Dock 栏（仅移动端/窄屏显示，桌面宽屏使用左侧边栏） */}
      <nav
        ref={navRef}
        aria-label="主导航"
        data-dock-material={material}
        data-svg-glass={useSvgGlass && !!mapUrl ? 'true' : 'false'}
        className="dock-capsule fixed left-1/2 z-40 h-[62px] -translate-x-1/2 p-[6px] md:hidden"
        style={{
          bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
          width: 'min(calc(100vw - 28px), 372px)',
        }}
      >
        <div role="tablist" className="relative flex h-full w-full items-center gap-1">
          {/* 底层弹簧胶囊滑块 */}
          <span
            aria-hidden="true"
            data-ready={pill.ready ? 'true' : 'false'}
            className="dock-slider-pill pointer-events-none absolute inset-y-0 left-0 rounded-full"
            style={{
              width: pill.width ? `${pill.width}px` : '0px',
              transform: `translate3d(${pill.left}px, 0, 0)`,
              opacity: isRegularTab && pill.width > 0 ? 1 : 0,
            }}
          />

          {/* 左侧：分析 · 总表 */}
          {renderRegularTab(DOCK_TABS[0])}
          {renderRegularTab(DOCK_TABS[1])}

          {/* 高频主操作：主题强调色实色胶囊按钮（新建录入成绩） */}
          <button
            type="button"
            aria-label="录入新成绩"
            aria-pressed={entryActive}
            onClick={() => navigate('entry')}
            className={`dock-entry-btn relative z-10 mx-1 flex h-[46px] w-[58px] shrink-0 items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_6px_16px_-4px_var(--accent-primary)] ${
              entryActive ? 'ring-2 ring-accent/40 ring-offset-2 ring-offset-surface/70' : ''
            }`}
          >
            <Plus size={22} strokeWidth={2.6} />
          </button>

          {/* 右侧：设置 */}
          {renderRegularTab(DOCK_TABS[2])}
        </div>
      </nav>
    </>
  );
}
