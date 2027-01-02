import { Plus } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/uiStore';
import { useMotionScale } from '../../theme/ThemeProvider';
import { useLiquidDockPhysics } from '../../hooks/useLiquidDockPhysics';

/** 定制圆润饱满的实心/半实心 SVG 图标（底层与高亮层 100% 共享同一几何，仅切换颜色） */
function DockDashboardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
      <rect x="3" y="3" width="8" height="10.5" rx="2.6" />
      <rect x="13" y="3" width="8" height="6.5" rx="2.6" opacity="0.92" />
      <rect x="13" y="11.5" width="8" height="9.5" rx="2.6" />
      <rect x="3" y="15.5" width="8" height="5.5" rx="2.4" opacity="0.92" />
    </svg>
  );
}

function DockRecordsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
      <path d="M5.6 3.5h12.8A2.6 2.6 0 0 1 21 6.1v2.1a.6.6 0 0 1-.6.6H3.6a.6.6 0 0 1-.6-.6V6.1a2.6 2.6 0 0 1 2.6-2.6Z" />
      <rect x="3" y="10.5" width="5.5" height="4.2" rx="1.4" opacity="0.9" />
      <rect x="10" y="10.5" width="11" height="4.2" rx="1.4" />
      <rect x="3" y="16.2" width="5.5" height="4.3" rx="1.4" opacity="0.9" />
      <rect x="10" y="16.2" width="11" height="4.3" rx="1.4" />
    </svg>
  );
}

function DockSettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10.32 3.1a1.75 1.75 0 0 1 3.36 0l.25 1.03a1.5 1.5 0 0 0 1.98 1.05l.99-.37a1.75 1.75 0 0 1 2.26 2.26l-.37.99a1.5 1.5 0 0 0 1.05 1.98l1.03.25a1.75 1.75 0 0 1 0 3.36l-1.03.25a1.5 1.5 0 0 0-1.05 1.98l.37.99a1.75 1.75 0 0 1-2.26 2.26l-.99-.37a1.5 1.5 0 0 0-1.98 1.05l-.25 1.03a1.75 1.75 0 0 1-3.36 0l-.25-1.03a1.5 1.5 0 0 0-1.98-1.05l-.99.37a1.75 1.75 0 0 1-2.26-2.26l.37-.99a1.5 1.5 0 0 0-1.05-1.98l-1.03-.25a1.75 1.75 0 0 1 0-3.36l1.03-.25a1.5 1.5 0 0 0 1.05-1.98l-.37-.99A1.75 1.75 0 0 1 7.1 4.81l.99.37a1.5 1.5 0 0 0 1.98-1.05l.25-1.03ZM12 8.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5Z"
      />
    </svg>
  );
}

const DOCK_TABS = [
  { key: 'dashboard', label: '分析', Icon: DockDashboardIcon },
  { key: 'records', label: '总表', Icon: DockRecordsIcon },
  { key: 'settings', label: '设置', Icon: DockSettingsIcon },
];

/**
 * 酷安级真·液态玻璃（Liquid Glass）三层叠放交互式悬浮 Dock 栏
 * - 外层 <nav> 严格保持 overflow: visible，保障上下大幅破界液滴不被裁切
 * - 第一层：独立玻璃外壳背景层（blur(10px) saturate(175%) 高通透轻磨砂 + 柔影厚边）
 * - 第二层：底层实心高对比导航内容层 + 居中主题色 [ + ] 胶囊按钮（带精确 evenodd 镂空防重影）
 * - 第三层：破界水晶液滴双区透镜（背景三通道 RGB 色散折射 + 外圈 ~14px 弯月面前景折射 + 中心原生锐利核心 + 3D 弧面光影）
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
    displayPage,
    dockSize,
    dropletMapUrl,
    shellMapUrl,
  } = useLiquidDockPhysics({
    page,
    navigate,
    material,
    motionScale,
  });

  const entryActive = displayPage === 'entry';
  const useLiquidSvg = material === 'liquid' || material === 'ios-liquid';
  const shellW = Math.round(dockSize.w) || 316;
  const shellH = Math.round(dockSize.h) || 60;

  const renderRegularButton = (it, variant) => {
    const isHighlight = variant === 'highlight' || variant === 'highlight-core';
    const Icon = it.Icon;
    const slotCls =
      'flex h-[48px] w-[76px] max-[356px]:w-[68px] shrink-0 flex-col items-center justify-center gap-[2px] rounded-full text-[10.5px] font-semibold';

    if (isHighlight) {
      return (
        <span key={it.key} className={`${slotCls} text-accent`}>
          <Icon />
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
        aria-selected={displayPage === it.key}
        onClick={(e) => handleTabClick(it.key, e)}
        className={`${slotCls} text-[rgba(17,24,39,0.9)] transition-colors hover:text-fg dark:text-[rgba(243,244,246,0.9)]`}
      >
        <Icon />
        <span className="leading-none">{it.label}</span>
      </button>
    );
  };

  const renderEntryButton = (variant) => {
    const isHighlight = variant === 'highlight' || variant === 'highlight-core';
    const activeAttr = entryActive ? 'true' : 'false';
    const entryCls =
      'dock-entry-btn mx-[2px] flex h-[42px] w-[58px] max-[356px]:w-[52px] shrink-0 items-center justify-center rounded-full bg-accent text-on-accent';

    if (isHighlight) {
      return (
        <span
          ref={variant === 'highlight-core' ? refs.entryCoreCloneRef : refs.entryCloneRef}
          data-active={activeAttr}
          className={entryCls}
        >
          <Plus size={22} strokeWidth={2.7} />
        </span>
      );
    }

    return (
      <button
        ref={refs.entryRef}
        type="button"
        role="tab"
        aria-selected={entryActive}
        aria-label="录入新成绩"
        data-active={activeAttr}
        onClick={(e) => handleTabClick('entry', e)}
        className={entryCls}
      >
        <Plus size={22} strokeWidth={2.7} />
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
      {/* 全局隐藏光学 SVG 滤镜（绝不使用 display:none，确保 filter / backdrop-filter 可稳定引用） */}
      {useLiquidSvg && (dropletMapUrl || shellMapUrl) && (
        <svg
          aria-hidden="true"
          width="0"
          height="0"
          className="pointer-events-none fixed left-0 top-0 h-0 w-0 overflow-hidden md:hidden"
        >
          <defs>
            {/* 1. 液滴背景与外壳边线折射滤镜：userSpaceOnUse 同系零错位 + 三通道 RGB 棱镜色散（B=1.15, G=1.00, R=0.85） */}
            {dropletMapUrl && (
              <filter
                ref={refs.bgFilterRef}
                id="dock-backdrop-refract"
                x="0"
                y="0"
                width="102"
                height="70"
                filterUnits="userSpaceOnUse"
                primitiveUnits="userSpaceOnUse"
                colorInterpolationFilters="sRGB"
              >
                <feImage
                  ref={refs.bgFeImageRef}
                  href={dropletMapUrl}
                  x="0"
                  y="0"
                  width="102"
                  height="70"
                  preserveAspectRatio="none"
                  result="dropletMap"
                />
                <feDisplacementMap
                  ref={refs.bgDispRRef}
                  in="SourceGraphic"
                  in2="dropletMap"
                  scale="0"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="dispR"
                />
                <feColorMatrix
                  in="dispR"
                  type="matrix"
                  values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="chanR"
                />
                <feDisplacementMap
                  ref={refs.bgDispGRef}
                  in="SourceGraphic"
                  in2="dropletMap"
                  scale="0"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="dispG"
                />
                <feColorMatrix
                  in="dispG"
                  type="matrix"
                  values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="chanG"
                />
                <feDisplacementMap
                  ref={refs.bgDispBRef}
                  in="SourceGraphic"
                  in2="dropletMap"
                  scale="0"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="dispB"
                />
                <feColorMatrix
                  in="dispB"
                  type="matrix"
                  values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                  result="chanB"
                />
                <feBlend in="chanR" in2="chanG" mode="screen" result="rg" />
                <feBlend in="rg" in2="chanB" mode="screen" />
              </filter>
            )}

            {/* 2. 液滴外圈 ~14px 前景弯月面单路折射滤镜（零透明边缘黑晕，与中心原生高清层无缝拼接） */}
            {dropletMapUrl && (
              <filter
                ref={refs.fgFilterRef}
                id="dock-fg-refract"
                x="0"
                y="0"
                width="102"
                height="70"
                filterUnits="userSpaceOnUse"
                primitiveUnits="userSpaceOnUse"
                colorInterpolationFilters="sRGB"
              >
                <feImage
                  ref={refs.fgFeImageRef}
                  href={dropletMapUrl}
                  x="0"
                  y="0"
                  width="102"
                  height="70"
                  preserveAspectRatio="none"
                  result="dropletMapFg"
                />
                <feDisplacementMap
                  ref={refs.fgDispRef}
                  in="SourceGraphic"
                  in2="dropletMapFg"
                  scale="0"
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            )}

            {/* 3. iOS 26 苹果液态玻璃外壳：微柔焦 + 饱和度增强 + 整条底栏周圈 13px 斯涅尔弯月面折射与微色散 */}
            {material === 'ios-liquid' && shellMapUrl && (
              <filter
                id="dock-shell-refract"
                x="0"
                y="0"
                width={shellW}
                height={shellH}
                filterUnits="userSpaceOnUse"
                primitiveUnits="userSpaceOnUse"
                colorInterpolationFilters="sRGB"
              >
                <feGaussianBlur
                  in="SourceGraphic"
                  stdDeviation="1.2"
                  edgeMode="duplicate"
                  result="softBg"
                />
                <feColorMatrix
                  in="softBg"
                  type="saturate"
                  values="1.38"
                  result="vividBg"
                />
                <feImage
                  href={shellMapUrl}
                  x="0"
                  y="0"
                  width={shellW}
                  height={shellH}
                  preserveAspectRatio="none"
                  result="shellMap"
                />
                <feDisplacementMap
                  in="vividBg"
                  in2="shellMap"
                  scale="13.5"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="sDispR"
                />
                <feColorMatrix
                  in="sDispR"
                  type="matrix"
                  values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="sChanR"
                />
                <feDisplacementMap
                  in="vividBg"
                  in2="shellMap"
                  scale="15"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="sDispG"
                />
                <feColorMatrix
                  in="sDispG"
                  type="matrix"
                  values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="sChanG"
                />
                <feDisplacementMap
                  in="vividBg"
                  in2="shellMap"
                  scale="16.5"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="sDispB"
                />
                <feColorMatrix
                  in="sDispB"
                  type="matrix"
                  values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                  result="sChanB"
                />
                <feBlend in="sChanR" in2="sChanG" mode="screen" result="sRG" />
                <feBlend in="sRG" in2="sChanB" mode="screen" />
              </filter>
            )}
          </defs>
        </svg>
      )}

      {/* 最外层 Dock 容器：约 316×60px 居中胶囊，强制 overflow: visible 保障上下 ~5px 破界 */}
      <nav
        ref={refs.navRef}
        aria-label="主导航"
        data-dock-raf="idle"
        data-dock-material={material}
        {...pointerHandlers}
        className="dock-nav fixed left-1/2 z-40 h-[60px] -translate-x-1/2 md:hidden"
        style={{
          bottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
          width: 'fit-content',
          maxWidth: 'calc(100vw - 24px)',
        }}
      >
        {/* 第一层：Dock 玻璃外壳背景层 */}
        <div
          ref={refs.shellRef}
          aria-hidden="true"
          data-dock-material={material}
          className="dock-shell-bg pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-full"
        />

        {/* 第二层：底层实心高对比导航内容层 + 居中主题色 [ + ] */}
        <div
          ref={refs.baseContentRef}
          role="tablist"
          className="relative z-10 flex h-full w-fit items-center gap-[4px] px-[7px] py-[6px]"
        >
          {renderSlots('base')}
        </div>

        {/* 第三层：顶层破界水晶液滴透镜层 */}
        <div
          ref={refs.dropletRef}
          aria-hidden="true"
          data-dock-material={material}
          className="dock-droplet pointer-events-none absolute left-0 top-0 z-30 rounded-full"
        >
          {/* 静止态低对比半透明底托 */}
          <div
            ref={refs.restBgRef}
            className="dock-droplet-rest-bg pointer-events-none absolute inset-0 rounded-full"
          />

          {/* 背景与外壳边线透视折射层（直接子层，确保 backdrop-filter 完整采样页面与外壳） */}
          <div ref={refs.backdropGlassRef} className="dock-droplet-backdrop" />

          {/* 液滴内部圆角裁切容器 */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
            {/* 激活态纯水通透内衬（零乳白雾膜） */}
            <div
              ref={refs.activeBgRef}
              className="dock-droplet-active-bg pointer-events-none absolute inset-0"
              style={{ opacity: 0 }}
            />

            {/* 双区前景 - 外圈折射环（激活态经 evenodd 镂空仅保留外圈 ~14px 强弯月面折射） */}
            <div ref={refs.refractWrapRef} className="pointer-events-none absolute inset-0">
              <div ref={refs.refractRef} className="pointer-events-none absolute inset-0">
                {/* 中心透镜微放大层 */}
                <div ref={refs.magnifyRef} className="pointer-events-none absolute inset-0 origin-center">
                  {/* 像素级反向锁死的高亮强调色副本层 */}
                  <div
                    ref={refs.cloneRef}
                    className="pointer-events-none absolute left-0 top-0 flex items-center gap-[4px] px-[7px] py-[6px]"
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

            {/* 双区前景 - 中心原生高清层（无任何 SVG 滤镜，小字与图标 100% 锐利） */}
            <div
              ref={refs.coreRef}
              className="pointer-events-none absolute inset-0"
              style={{ display: 'none' }}
            >
              <div ref={refs.coreMagnifyRef} className="pointer-events-none absolute inset-0 origin-center">
                <div
                  ref={refs.coreCloneRef}
                  className="pointer-events-none absolute left-0 top-0 flex items-center gap-[4px] px-[7px] py-[6px]"
                  style={{
                    width: dockSize.w ? `${dockSize.w}px` : '100%',
                    height: dockSize.h ? `${dockSize.h}px` : '100%',
                  }}
                >
                  {renderSlots('highlight-core')}
                </div>
              </div>
            </div>
          </div>

          {/* 45° 定向菲涅尔双弧玻璃高光、内深度与悬浮投影 */}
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
