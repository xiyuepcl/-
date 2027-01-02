import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import echarts from './echarts';
import { useMotionScale } from '../../theme/ThemeProvider';
import { scaledMs } from '../../theme/motion';
import { attachLongPressTooltip, createChartInstanceId } from '../../lib/chartLongPress';

/**
 * 统一 ECharts 容器封装：
 * - 为每个实例生成唯一 instanceId，隔离多图并发长按状态与浮窗节点
 * - 在 setOption 前无条件强制合并长按规范 tooltip 配置（关闭悬停/轻点触发、外层透明无阴影）
 * - 统一挂载公共控制器 attachLongPressTooltip：触屏 240ms (+轻震) / 桌面鼠标左键 180ms (静默)
 * - 支持 gestureTargetRef 将手势区扩展到外层卡片（如环形得分率卡片）
 */
const EChart = forwardRef(function EChart(
  { option, className = '', replaceMerge, onGridClick, gestureTargetRef, singleMetricFallback = false },
  ref,
) {
  const elRef = useRef(null);
  const chartRef = useRef(null);
  const clickRef = useRef(onGridClick);
  clickRef.current = onGridClick;
  const motionScale = useMotionScale();
  const scaleRef = useRef(motionScale);
  scaleRef.current = motionScale;
  const emitGridClickAtRef = useRef(() => {});
  const instanceId = useMemo(() => createChartInstanceId(), []);

  useEffect(() => {
    const el = elRef.current;
    // 安卓高分屏无损优化：DPR 上限钳制 2x（像素与显存显著下降，肉眼画质无损失）
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const chart = echarts.init(el, null, { renderer: 'canvas', devicePixelRatio: dpr });
    chartRef.current = chart;

    let lastW = el.clientWidth;
    let lastH = el.clientHeight;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (chart.isDisposed()) return;
        const w = el.clientWidth;
        const h = el.clientHeight;
        if (!w || !h || (w === lastW && h === lastH)) return;
        lastW = w;
        lastH = h;
        chart.resize({ animation: { duration: scaledMs(220, scaleRef.current), easing: 'cubicOut' } });
      });
    });
    ro.observe(el);
    const onOrientation = () => !chart.isDisposed() && chart.resize();
    window.addEventListener('orientationchange', onOrientation);
    let syncRaf = 0;
    const syncChartSize = () => {
      if (chart.isDisposed()) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w && h && (w !== lastW || h !== lastH || chart.getWidth() !== w || chart.getHeight() !== h)) {
        lastW = w;
        lastH = h;
        chart.resize();
      }
    };
    const scheduleSyncChartSize = () => {
      if (syncRaf) cancelAnimationFrame(syncRaf);
      syncRaf = requestAnimationFrame(() => {
        syncRaf = 0;
        syncChartSize();
      });
    };
    window.addEventListener('scoretrail:page-transition-end', scheduleSyncChartSize);
    window.addEventListener('scoretrail:pane-visible', scheduleSyncChartSize);

    let lastFire = { ts: 0, idx: -1 };
    const emitClick = (idx) => {
      const fn = clickRef.current;
      if (!fn || !Number.isFinite(idx)) return;
      const now = performance.now();
      if (now - lastFire.ts < 80 && lastFire.idx === idx) return;
      lastFire = { ts: now, idx };
      fn(idx);
    };

    emitGridClickAtRef.current = (offsetX, offsetY) => {
      if (!clickRef.current || chart.isDisposed()) return;
      try {
        const pt = [offsetX, offsetY];
        const coordSys = chart.getModel()?.getComponent('grid', 0)?.coordinateSystem;
        if (!coordSys) return;
        const rect = coordSys.getRect();
        // 放宽 16px 容差，避免精准点击最左/最右数据点边缘圆圈时被误判为超出 grid
        const pad = 16;
        if (
          pt[0] < rect.x - pad ||
          pt[0] > rect.x + rect.width + pad ||
          pt[1] < rect.y - pad ||
          pt[1] > rect.y + rect.height + pad
        ) {
          return;
        }
        const xVal = chart.convertFromPixel({ gridIndex: 0 }, pt)?.[0];
        const len = chart.getModel()?.getComponent('xAxis', 0)?.option?.data?.length ?? 0;
        if (Number.isFinite(xVal)) {
          const rounded = Math.round(xVal);
          const idx = len > 0 ? Math.max(0, Math.min(len - 1, rounded)) : rounded;
          emitClick(idx);
        }
      } catch {
        /* 非直角坐标系图表忽略 */
      }
    };

    return () => {
      cancelAnimationFrame(raf);
      if (syncRaf) cancelAnimationFrame(syncRaf);
      ro.disconnect();
      window.removeEventListener('orientationchange', onOrientation);
      window.removeEventListener('scoretrail:page-transition-end', scheduleSyncChartSize);
      window.removeEventListener('scoretrail:pane-visible', scheduleSyncChartSize);
      emitGridClickAtRef.current = () => {};
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  // 双端统一挂载公共长按查数控制器（桌面鼠标左键 180ms + 触屏 240ms）
  useEffect(() => {
    const chart = chartRef.current;
    const chartEl = elRef.current;
    const gestureEl = gestureTargetRef?.current || chartEl;
    if (!chart || !chartEl || !gestureEl) return undefined;
    return attachLongPressTooltip(chart, gestureEl, {
      chartEl,
      instanceId,
      touchDelayMs: 240,
      mouseDelayMs: 180,
      moveTolerance: 8,
      singleMetricFallback,
      onTap: (x, y) => emitGridClickAtRef.current(x, y),
    });
  }, [gestureTargetRef, instanceId, singleMetricFallback]);

  // 无条件强制合并公共 tooltip 规范，保证全站所有图表均不漏改
  const mergedOption = useMemo(() => {
    if (!option) return null;
    const baseTip =
      option.tooltip && !Array.isArray(option.tooltip) && typeof option.tooltip === 'object'
        ? option.tooltip
        : {};
    const extraClass = `fenji-tip-wrap fenji-tip-${instanceId}`;
    const mergedClass = baseTip.className ? `${baseTip.className} ${extraClass}` : extraClass;
    return {
      ...option,
      tooltip: {
        ...baseTip,
        triggerOn: 'none',
        enterable: false,
        confine: true,
        showDelay: 0,
        hideDelay: 0,
        transitionDuration: 0,
        backgroundColor: 'transparent',
        borderColor: 'transparent',
        borderWidth: 0,
        padding: 0,
        className: mergedClass,
        extraCssText: 'box-shadow:none;pointer-events:none;',
      },
    };
  }, [option, instanceId]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !mergedOption) return;
    chart.setOption(mergedOption, replaceMerge ? { replaceMerge } : { notMerge: true });
  }, [mergedOption, replaceMerge]);

  useImperativeHandle(ref, () => ({ getInstance: () => chartRef.current }), []);

  const hasSlider = useMemo(
    () => Array.isArray(option?.dataZoom) && option.dataZoom.some((z) => z?.type === 'slider'),
    [option],
  );

  return (
    <div
      ref={elRef}
      data-chart-instance={instanceId}
      data-has-slider={hasSlider ? 'true' : undefined}
      className={`select-none ${className}`}
      style={{
        touchAction: 'pan-y',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
      }}
    />
  );
});

export default EChart;
