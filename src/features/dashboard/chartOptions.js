// ECharts option 构建器。所有颜色均来自 theme（真实 Hex/RGBA），禁止出现 var(...)。
import { EXAM_TYPE_LABEL } from '../../store/defaults';
import { fmtNum, fmtPct, fmtSigned, shorten } from '../../lib/format';
import { isNum } from '../../lib/scoring';
import { summarize } from '../../lib/stats';
import { hexToRgba } from '../../theme/palette';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const r1 = (v) => Math.round(v * 10) / 10;

export function tooltipBase(theme) {
  return {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    padding: [10, 12],
    textStyle: { color: theme.text, fontSize: 12 },
    confine: true,
    extraCssText: `border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,${theme.isDark ? 0.45 : 0.08});font-variant-numeric:tabular-nums;`,
  };
}

const dot = (c, hollow) =>
  `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;${
    hollow ? `border:1.5px dashed ${c};box-sizing:border-box` : `background:${c}`
  }"></span>`;
const row = (left, right, theme) =>
  `<div style="display:flex;align-items:center;justify-content:space-between;gap:18px;margin-top:5px"><span style="display:flex;align-items:center;color:${theme.text2}">${left}</span><span style="font-weight:600">${right}</span></div>`;
const head = (title, sub, theme) =>
  `<div style="font-weight:600;font-size:13px">${esc(title)}</div>${
    sub ? `<div style="color:${theme.text3};font-size:11px;margin-top:2px">${esc(sub)}</div>` : ''
  }`;
const small = (text, theme) => `<div style="color:${theme.text3};font-size:11px;margin-top:2px;padding-left:14px">${text}</div>`;

function niceStep(x) {
  if (!(x > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  const f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
function niceBounds(values, isRank) {
  const v = values.filter(isNum);
  if (!v.length) return { min: null, max: null, interval: null };
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const range = hi - lo || (isRank ? 4 : Math.max(10, hi * 0.1));
  let step = niceStep(range / 4);
  if (isRank) step = Math.max(1, Math.round(step));
  const min = Math.max(0, Math.floor((lo - step * 0.5) / step) * step);
  const max = Math.ceil((hi + step * 0.5) / step) * step;
  return { min, max, interval: step };
}

/** 折线 / 平滑曲线趋势图 */
export function buildTrendOption({ trend, theme, prefs, smooth, target, isDesktop }) {
  const { categories, series, isRank, mode } = trend;
  const n = categories.length;
  const inverse = isRank && prefs.rankReverse;
  const showTarget = !isRank && prefs.showTarget && isNum(target);
  const stats = summarize(trend.statsValues);

  const marks = [];
  if (showTarget) {
    marks.push({
      yAxis: target,
      lineStyle: { color: theme.accent, type: [6, 4], width: 1.5, opacity: 0.9 },
      label: { formatter: `目标 ${fmtNum(target)}`, color: theme.accent, position: 'insideEndTop', fontSize: 11 },
    });
  }
  if (prefs.showAvgMax && stats.count) {
    const best = isRank ? stats.min : stats.max;
    marks.push({
      yAxis: r1(stats.avg),
      lineStyle: { color: theme.text3, type: [4, 4], width: 1 },
      label: { formatter: `平均 ${fmtNum(stats.avg, 1)}`, color: theme.text3, position: 'insideStartTop', fontSize: 11 },
    });
    marks.push({
      yAxis: best,
      lineStyle: { color: theme.success, type: [4, 4], width: 1 },
      label: { formatter: `${isRank ? '最佳' : '最高'} ${fmtNum(best)}`, color: theme.success, position: 'insideStartTop', fontSize: 11 },
    });
  }

  const bounds = niceBounds(series.flatMap((s) => s.data.map((d) => d.value)).concat(marks.map((m) => m.yAxis)), isRank);
  const showSlider = n > 6;
  const startPct = n > 10 ? Math.round((1 - 10 / n) * 100) : 0;
  const nameById = Object.fromEntries(categories.map((c) => [c.id, c.name]));

  const seriesOpts = series.map((s) => {
    const color = s.primary ? theme.accent : theme.secondary;
    return {
      id: s.key,
      name: s.name,
      type: 'line',
      smooth: smooth ? 0.4 : false,
      connectNulls: true, // 缺失点直接跳过，相邻有效点相连
      symbol: 'circle',
      symbolSize: s.primary ? 7 : 6,
      showSymbol: true,
      z: s.primary ? 3 : 2,
      data: s.data.map((d, idx) => {
        const id = categories[idx]?.id;
        if (!isNum(d.value)) return { id, value: null };
        if (!d.carried) return { id, value: d.value };
        return {
          id,
          value: d.value,
          symbol: 'emptyCircle',
          symbolSize: 8,
          itemStyle: { color: theme.surface, borderColor: color, borderWidth: 1.5, borderType: 'dashed', opacity: 0.9 },
        };
      }),
      lineStyle: { width: s.primary ? 2.5 : 2, color, type: s.primary ? 'solid' : [6, 4] },
      itemStyle: { color, borderColor: theme.surface, borderWidth: 1.5 },
      areaStyle: s.primary
        ? {
            origin: inverse ? 'end' : 'start',
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: hexToRgba(theme.accent, theme.isDark ? 0.32 : 0.24) },
                { offset: 1, color: hexToRgba(theme.accent, 0) },
              ],
            },
          }
        : { opacity: 0 },
      label: {
        show: !!prefs.showLabels,
        position: inverse ? 'bottom' : 'top',
        distance: 6,
        color: theme.text2,
        fontSize: 11,
        formatter: (p) => fmtNum(isNum(p.value) ? p.value : p.value?.value),
      },
      emphasis: { focus: 'none', scale: 1.5 },
      markLine: { silent: true, symbol: 'none', animation: true, data: s.primary ? marks : [] },
      animationDuration: 600,
      animationDurationUpdate: 450,
      animationEasingUpdate: 'cubicOut',
    };
  });

  const dataZoom = [];
  if (isDesktop) {
    dataZoom.push({
      id: 'dzInside',
      type: 'inside',
      xAxisIndex: 0,
      start: startPct,
      end: 100,
      zoomOnMouseWheel: 'ctrl',
      moveOnMouseWheel: false,
      moveOnMouseMove: true,
      preventDefaultMouseMove: false,
    });
  }
  if (showSlider) {
    dataZoom.push({
      id: 'dzSlider',
      type: 'slider',
      xAxisIndex: 0,
      start: startPct,
      end: 100,
      height: 16,
      bottom: 6,
      borderColor: 'transparent',
      backgroundColor: hexToRgba(theme.text3, 0.08),
      fillerColor: hexToRgba(theme.accent, 0.16),
      handleStyle: { color: theme.accent, borderColor: theme.accent },
      moveHandleSize: 0,
      showDetail: false,
      brushSelect: false,
      dataBackground: { lineStyle: { color: theme.text3, opacity: 0.4 }, areaStyle: { color: theme.text3, opacity: 0.08 } },
      selectedDataBackground: { lineStyle: { color: theme.accent }, areaStyle: { color: theme.accent, opacity: 0.15 } },
    });
  }

  return {
    backgroundColor: 'transparent',
    animationDuration: 600,
    animationDurationUpdate: 420,
    animationEasingUpdate: 'cubicOut',
    grid: { left: 4, right: 16, top: 36, bottom: showSlider ? 40 : 6, containLabel: true },
    legend: {
      show: mode === 'dual',
      top: 0,
      right: 4,
      icon: 'roundRect',
      itemWidth: 14,
      itemHeight: 4,
      itemGap: 14,
      textStyle: { color: theme.text2, fontSize: 12 },
    },
    tooltip: {
      ...tooltipBase(theme),
      trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { color: theme.border, width: 1 } },
      formatter: (params) => {
        const arr = Array.isArray(params) ? params : [params];
        const idx = arr[0]?.dataIndex ?? categories.findIndex((c) => c.id === arr[0]?.axisValue);
        const cat = categories[idx];
        if (!cat) return '';
        let html = head(cat.name, `${cat.date} · ${EXAM_TYPE_LABEL[cat.type] ?? ''}`, theme);
        for (const s of series) {
          const d = s.data[idx];
          if (!d) continue;
          const color = s.primary ? theme.accent : theme.secondary;
          let val;
          if (isNum(d.value)) {
            val = `${fmtNum(d.value)}${isRank ? ' 名' : ''}`;
            if (d.carried) val += ` <span style="color:${theme.text3};font-weight:400;font-size:11px">沿用上次</span>`;
          } else if (d.pending) {
            val = `<span style="color:${theme.warning}">${d.pending.kind === 'scaled' ? '待赋分' : '待补原始分'}</span>`;
          } else {
            val = `<span style="color:${theme.text3};font-weight:400">${isRank ? '未公布' : '—'}</span>`;
          }
          html += row(dot(color, d.carried) + esc(s.name), val, theme);
          if (d.pending) html += small(`缺：${esc(d.pending.subjects.join('、'))}`, theme);
          if (d.carried && d.from) html += small(`来自「${esc(d.from)}」，不计入统计`, theme);
        }
        if (mode === 'dual') {
          const a = series[0]?.data[idx]?.value;
          const b = series[1]?.data[idx]?.value;
          if (isNum(a) && isNum(b)) {
            html += `<div style="margin-top:7px;padding-top:7px;border-top:1px dashed ${theme.border};display:flex;justify-content:space-between;gap:18px"><span style="color:${theme.text2}">赋分增益</span><span style="font-weight:600;color:${
              a - b >= 0 ? theme.success : theme.danger
            }">${fmtSigned(a - b)}</span></div>`;
          }
        }
        if (cat.note) html += `<div style="margin-top:6px;color:${theme.accent};font-size:11px">有考后备注 · 点击查看</div>`;
        return `<div style="min-width:160px">${html}</div>`;
      },
    },
    xAxis: {
      type: 'category',
      data: categories.map((c) => c.id),
      boundaryGap: n <= 2,
      axisLine: { lineStyle: { color: theme.border } },
      axisTick: { show: false },
      splitLine: { show: false }, // 隐藏纵向网格线
      axisLabel: {
        color: theme.text3,
        fontSize: 11,
        margin: 12,
        hideOverlap: true,
        formatter: (id) => shorten(nameById[id] ?? '', isDesktop ? 8 : 5),
      },
    },
    yAxis: {
      type: 'value',
      inverse,
      min: bounds.min,
      max: bounds.max,
      interval: bounds.interval,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: theme.text3, fontSize: 11, formatter: (v) => (isRank && v <= 0 ? '' : fmtNum(v)) },
      // 仅保留极淡的横向虚线
      splitLine: { show: true, lineStyle: { color: theme.border, type: [4, 4], opacity: theme.isDark ? 0.55 : 0.75 } },
    },
    dataZoom,
    series: seriesOpts,
  };
}

/** 饼图：选定考试各科占总分比例 */
export function buildPieOption({ items, theme, isDesktop }) {
  return {
    backgroundColor: 'transparent',
    tooltip: {
      ...tooltipBase(theme),
      trigger: 'item',
      formatter: (p) => {
        const it = items[p.dataIndex];
        if (!it) return '';
        const fb = it.fallback ? `<span style="color:${theme.warning};font-weight:400">（${it.fallback === 'raw' ? '暂用原始分' : '暂用赋分'}）</span>` : '';
        return (
          head(it.subject.name, null, theme) +
          row('得分', `${fmtNum(it.value)} / ${fmtNum(it.full)}${fb}`, theme) +
          row('占总分', `${p.percent}%`, theme) +
          row('得分率', fmtPct(it.rate), theme)
        );
      },
    },
    legend: {
      bottom: 0,
      left: 'center',
      type: 'scroll',
      icon: 'circle',
      itemWidth: 8,
      itemHeight: 8,
      itemGap: 14,
      textStyle: { color: theme.text2, fontSize: 12 },
      pageIconColor: theme.text2,
      pageIconInactiveColor: theme.border,
      pageTextStyle: { color: theme.text3 },
    },
    series: [
      {
        id: 'pie',
        type: 'pie',
        radius: ['0%', isDesktop ? '64%' : '56%'],
        center: ['50%', '45%'],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: theme.surface, borderWidth: 2, borderRadius: 6 },
        label: { color: theme.text2, fontSize: 11, lineHeight: 15, formatter: '{b}\n{d}%' },
        labelLine: { length: 8, length2: 8, lineStyle: { color: theme.border } },
        emphasis: { scale: true, scaleSize: 6 },
        animationDuration: 600,
        data: items.map((it, i) => ({
          name: it.fallback ? `${it.subject.name}*` : it.subject.name,
          value: it.value,
          itemStyle: { color: theme.palette[i % theme.palette.length] },
        })),
      },
    ],
  };
}

/** 雷达图：统一百分制得分率；支持「本次 vs 上次 / 目标」双层叠加 */
export function buildRadarOption({ items, compare, theme, isDesktop }) {
  const cur = items.map((it) => (isNum(it.rate) ? Math.min(100, r1(it.rate * 100)) : 0));
  const cmpVals = compare ? items.map((it) => compare.rates[it.subject.id]) : null;
  const data = [
    {
      name: '本次',
      value: cur,
      symbol: 'circle',
      symbolSize: 5,
      lineStyle: { color: theme.accent, width: 2 },
      itemStyle: { color: theme.accent },
      areaStyle: { color: hexToRgba(theme.accent, theme.isDark ? 0.28 : 0.2) },
    },
  ];
  if (cmpVals) {
    data.push({
      name: compare.label,
      value: cmpVals.map((r) => (isNum(r) ? Math.min(100, r1(r * 100)) : '-')),
      symbol: 'circle',
      symbolSize: 4,
      lineStyle: { color: theme.secondary, width: 1.5, type: [5, 4] },
      itemStyle: { color: theme.secondary },
      areaStyle: { color: hexToRgba(theme.secondary, 0.1) },
    });
  }
  return {
    backgroundColor: 'transparent',
    legend: {
      show: !!cmpVals,
      bottom: 0,
      icon: 'roundRect',
      itemWidth: 14,
      itemHeight: 4,
      textStyle: { color: theme.text2, fontSize: 12 },
    },
    tooltip: {
      ...tooltipBase(theme),
      trigger: 'item',
      formatter: () => {
        let html = head('得分率对比（百分制）', compare ? `本次 vs ${compare.subtitle || compare.label}` : null, theme);
        items.forEach((it, i) => {
          const c = cmpVals ? cmpVals[i] : undefined;
          const detail = compare?.details?.[it.subject.id];
          const curText = `${fmtPct(it.rate)} (${fmtNum(it.value)})`;
          const right = `${curText}${
            cmpVals
              ? ` <span style="color:${theme.text3};font-weight:400">/ ${
                  isNum(c) ? `${fmtPct(c)}${detail ? ` (${esc(detail)})` : ''}` : esc(compare.missingText)
                }</span>`
              : ''
          }`;
          html += row(esc(it.subject.name), right, theme);
        });
        return `<div style="min-width:210px">${html}</div>`;
      },
    },
    radar: {
      indicator: items.map((it) => ({ name: it.subject.name, min: 0, max: 100 })),
      radius: isDesktop ? '66%' : '60%',
      center: ['50%', cmpVals ? '47%' : '50%'],
      splitNumber: 4,
      axisName: { color: theme.text2, fontSize: 12 },
      splitLine: { lineStyle: { color: theme.border } },
      splitArea: { show: false },
      axisLine: { lineStyle: { color: theme.border } },
    },
    series: [{ id: 'radar', type: 'radar', data, animationDuration: 600 }],
  };
}
