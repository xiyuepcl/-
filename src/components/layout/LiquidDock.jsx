import { LayoutDashboard, Plus, Settings, Table2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/uiStore';
import { useMotionScale } from '../../theme/ThemeProvider';
import { useLiquidDockPhysics } from '../../hooks/useLiquidDockPhysics';

const DOCK_TABS = [
  { key: 'dashboard', label: '分析', icon: LayoutDashboard },
  { key: 'records', label: '总表', icon: Table2 },
  { key: 'settings', label: '设置', icon: Settings },
];

/**
 * 酷安「液态玻璃（Liquid Glass）」三层叠放交互式悬浮 Dock 栏
 * - 外层 <nav> 严格保持 overflow: visible，确保激活态液滴突破上下边界膨胀不被裁切
 * - 第一层：独立 Dock 玻璃外壳背景层（overflow: hidden 圆角裁切、毛玻璃、细描边、呼吸微扩）
 * - 第二层：底层常规导航内容层（中性未选中色 + 居中主题强调色 [ + ] 按钮，带动态镂空防重影）
 * - 第三层：顶层液态玻璃液滴透镜层（反向位移像素锁死的高亮强调色副本 + 放大 + SVG 弧面折射）
 */
export function LiquidDock() {
  const page = useUiStore((s) => s.page);
  const navigate = useUiStore((s) => s.navigate);
  const material = useAppStore((s) => s.settings.dockMaterial) || 'liquid';
  const motionScale = useMotionScale();

  const {
    refs,
    setTabRef,
    pointerHandlers,
    handleTabClick,
    entryPressed,
    dockSize,
    activeSize,
    dropletMapUrl,
  } = useLiquidDockPhysics({
    page,
    navigate,
    material,
    motionScale,
  });

  const entryActive = page === 'entry';

  const renderRegularButton = (it, variant) => {
    const isHighlight = variant === 'highlight';
    const Icon = it.icon;

    if (isHighlight) {
      return (
        <span
          key={it.key}
          className="flex h-full w-[66px] shrink-0 flex-col items-center justify-center gap-[2px] rounded-full text-[10.5px] font-medium text-accent"
        >
          <Icon size={19} strokeWidth={2.35} />
          <span className="leading-none">{it.label}</span>
        </span>
      );
    }

    return (
      <button
        key={it.key}
        ref={setTabRef(it.key)}
        type="button"
        role="tab"
        aria-selected={page === it.key}
        onClick={(e) => handleTabClick(it.key, e)}
        className="flex h-full w-[66px] shrink-0 flex-col items-center justify-center gap-[2px] rounded-full text-[10.5px] font-medium text-fg/75 transition-colors hover:text-fg dark:text-fg/80"
      >
        <Icon size={19} strokeWidth={2.2} />
        <span className="leading-none">{it.label}</span>
      </button>
    );
  };

  const renderEntryButton = (variant) => {
    const isHighlight = variant === 'highlight';
    const scaleCls = entryPressed ? 'scale-[0.92]' : '';
    const ringCls = entryActive ? 'ring-2 ring-accent/40 ring-offset-2 ring-offset-surface/70' : '';

    if (isHighlight) {
      return (
        <span
          className={`dock-entry-btn mx-[2px] flex h-[40px] w-[54px] shrink-0 items-center justify-center rounded-full bg-accent text-on-accent ${ringCls} ${scaleCls}`}
        >
          <Plus size={20} strokeWidth={2.5} />
        </span>
      );
    }

    return (
      <button
        ref={refs.entryRef}
        type="button"
        aria-label="录入新成绩"
        aria-pressed={entryActive}
        onClick={(e) => handleTabClick('entry', e)}
        className={`dock-entry-btn mx-[2px] flex h-[40px] w-[54px] shrink-0 items-center justify-center rounded-full bg-accent text-on-accent ${ringCls} ${scaleCls}`}
      >
        <Plus size={20} strokeWidth={2.5} />
      </button>
    );
  };

  const renderSlots = (variant) => (
    <>
      {renderRegularButton(DOCK_TABS[0], variant)}
      {renderRegularButton(DOCK_TABS[1], variant)}
      {renderEntryButton(variant)}
      {renderRegularButton(DOCK_TABS[2], variant)}
    </>
  );

  return (
    <>
      {/* 全局隐藏 SVG 弧面折射滤镜（绝不使用 display:none，确保滤镜可被 CSS filter 引用） */}
      {material === 'liquid' && dropletMapUrl && (
        <svg
          aria-hidden="true"
          width="0"
          height="0"
          className="pointer-events-none fixed left-0 top-0 h-0 w-0 overflow-hidden md:hidden"
        >
          <defs>
            <filter
              ref={refs.filterRef}
              id="dock-droplet-refract"
              x="0"
              y="0"
              width={activeSize.w}
              height={activeSize.h}
              filterUnits="userSpaceOnUse"
              primitiveUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                ref={refs.feImageRef}
                href={dropletMapUrl}
                x="0"
                y="0"
                width={activeSize.w}
                height={activeSize.h}
                preserveAspectRatio="none"
                result="dropletMap"
              />
              <feDisplacementMap
                ref={refs.feDispRef}
                in="SourceGraphic"
                in2="dropletMap"
                scale="0"
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
        </svg>
      )}

      {/* 最外层 Dock 容器：fit-content 紧凑居中，强制 overflow: visible 保障液滴突破上下边界膨胀完整呈现 */}
      <nav
        ref={refs.navRef}
        aria-label="主导航"
        {...pointerHandlers}
        className="dock-nav fixed left-1/2 z-40 h-[58px] -translate-x-1/2 md:hidden"
        style={{
          bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
          width: 'fit-content',
          maxWidth: 'calc(100vw - 24px)',
        }}
      >
        {/* 第一层：Dock 玻璃外壳背景层（独立绝对定位子层，overflow: hidden 负责圆角与毛玻璃裁切） */}
        <div
          ref={refs.shellRef}
          aria-hidden="true"
          data-dock-material={material}
          className="dock-shell-bg pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-full"
        />

        {/* 第二层：底层常规导航内容层（未选中中性色 + 主题强调色 [ + ] 主按钮） */}
        <div
          ref={refs.baseContentRef}
          role="tablist"
          className="relative z-10 flex h-full w-fit items-center gap-1 px-[6px] py-[5px]"
        >
          {renderSlots('base')}
        </div>

        {/* 第三层：顶层「液态玻璃液滴透镜层」（覆盖在内容层之上，双层同步变色 + 放大 + SVG 弧面折射） */}
        <div
          ref={refs.dropletRef}
          aria-hidden="true"
          data-dock-material={material}
          className="dock-droplet pointer-events-none absolute left-0 top-0 z-30 rounded-full"
        >
          {/* 静止态低调半透明底托 */}
          <div
            ref={refs.restBgRef}
            className="dock-droplet-rest-bg pointer-events-none absolute inset-0 rounded-full"
          />

          {/* 液滴内部圆角裁切容器 */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
            {/* 激活态高透水晶玻璃底色 */}
            <div
              ref={refs.activeBgRef}
              className="dock-droplet-active-bg pointer-events-none absolute inset-0"
              style={{ opacity: 0 }}
            />

            {/* SVG 弧面折射层（静止态自动关闭滤镜） */}
            <div ref={refs.refractRef} className="pointer-events-none absolute inset-0">
              {/* 中心微放大透镜层 */}
              <div ref={refs.magnifyRef} className="pointer-events-none absolute inset-0 origin-center">
                {/* 像素级锁死的强调色高亮副本层 */}
                <div
                  ref={refs.cloneRef}
                  className="pointer-events-none absolute left-0 top-0 flex items-center gap-1 px-[6px] py-[5px]"
                  style={{
                    width: dockSize.w ? `${dockSize.w}px` : '100%',
                    height: dockSize.h ? `${dockSize.h}px` : '100%',
                  }}
                >
                  {renderSlots('highlight')}
                </div>
              </div>
            </div>
          </div>

          {/* 激活态 3D 玻璃亮环、顶部/底部高光内阴影与边缘极微冷暖色散光晕 */}
          <div
            ref={refs.rimRef}
            className="dock-droplet-rim pointer-events-none absolute inset-0 rounded-full"
            style={{ opacity: 0 }}
          />
        </div>
      </nav>
    </>
  );
}
