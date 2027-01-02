import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import echarts from './echarts';
import { useMotionScale } from '../../theme/ThemeProvider';
import { scaledMs } from '../../theme/motion';

/**
 * ECharts 容器：
 * - 绑定 ResizeObserver：拖动窗口 / 折叠侧边栏 / 横竖屏切换时自动 resize()，绝不裁切
 * - replaceMerge 模式下保留同 id 系列的过渡动画（如折线 ↔ 平滑曲线平滑形变）
 * - onGridClick：点击绘图区任意位置即可定位到最近的类目（手机端无需精确点中小圆点）
 */
const EChart = forwardRef(function EChart({ option, className = '', replaceMerge, onGridClick }, ref) {
  const elRef = useRef(null);
  const chartRef = useRef(null);
  const clickRef = useRef(onGridClick);
  clickRef.current = onGridClick;
  const motionScale = useMotionScale();
  const scaleRef = useRef(motionScale);
  scaleRef.current = motionScale;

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
        // 过滤首次 observe 无尺寸变化及纯纵向位移，避免打断正在进行的图表插值动画
        if (!w || !h || (w === lastW && h === lastH)) return;
        lastW = w;
        lastH = h;
        chart.resize({ animation: { duration: scaledMs(220, scaleRef.current), easing: 'cubicOut' } });
      });
    });
    ro.observe(el);
    const onOrientation = () => !chart.isDisposed() && chart.resize();
    window.addEventListener('orientationchange', onOrientation);
    const syncChartSize = () => {
      if (chart.isDisposed()) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w && h && (chart.getWidth() !== w || chart.getHeight() !== h)) {
        lastW = w;
        lastH = h;
        chart.resize();
      }
    };
    const onPaneVisible = () => requestAnimationFrame(syncChartSize);
    window.addEventListener('scoretrail:page-transition-end', syncChartSize);
    window.addEventListener('scoretrail:pane-visible', onPaneVisible);

    let lastFire = { ts: 0, idx: -1 };
    const emitClick = (idx) => {
      const fn = clickRef.current;
      if (!fn || !Number.isFinite(idx)) return;
      const now = performance.now();
      if (now - lastFire.ts < 80 && lastFire.idx === idx) return;
      lastFire = { ts: now, idx };
      fn(idx);
    };

    const onSeriesClick = (params) => {
      if (params?.componentType === 'series' && Number.isFinite(params.dataIndex)) {
        emitClick(params.dataIndex);
      }
    };
    chart.on('click', onSeriesClick);

    const zr = chart.getZr();
    const onClick = (e) => {
      if (!clickRef.current) return;
      try {
        const pt = [e.offsetX, e.offsetY];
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
    zr.on('click', onClick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('orientationchange', onOrientation);
      window.removeEventListener('scoretrail:page-transition-end', syncChartSize);
      window.removeEventListener('scoretrail:pane-visible', onPaneVisible);
      chart.off('click', onSeriesClick);
      zr.off('click', onClick);
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !option) return;
    chart.setOption(option, replaceMerge ? { replaceMerge } : { notMerge: true });
  }, [option, replaceMerge]);

  useImperativeHandle(ref, () => ({ getInstance: () => chartRef.current }), []);

  return <div ref={elRef} className={className} />;
});

export default EChart;
