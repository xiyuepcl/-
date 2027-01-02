// ECharts option 构建器。所有颜色均来自 theme（真实 Hex/RGBA），禁止出现 var(...)。
import { EXAM_TYPE_LABEL } from '../../store/defaults';
import { fmtNum, fmtPct, fmtSigned, shorten } from '../../lib/format';
import { isNum } from '../../lib/scoring';
import { summarize } from '../../lib/stats';
import { hexToRgba, resolveChartColors } from '../../theme/palette';
import { scaledMs } from '../../theme/motion';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const r1 = (v) => Math.round(v * 10) / 10;

export function tooltipBase(theme, { appendToBody = false } = {}) {
  return {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    borderWidth: 0,
    padding: 0,
    textStyle: { color: theme.text, fontSize: 12 },
    confine: true,
    enterable: false,
    // 彻底关闭原生悬停与轻点弹窗，全部交由公共长按查数控制器 attachLongPressTooltip 驱动
    triggerOn: 'none',
    extraCssText: 'box-shadow:none;pointer-events:none;',
    ...(appendToBody ? { appendToBody: true } : {}),
  };
}

/** 统一内层卡片包裹：显隐缩放动效仅作用于 .fenji-tip-card，严禁改动外层 translate3d 坐标 */
export function wrapTipCard(innerHtml, theme) {
  const shadow = `0 10px 30px rgba(0,0,0,${theme.isDark ? 0.45 : 0.1})`;
  return `<div class="fenji-tip-card" style="background:${theme.surface};border:1px solid ${theme.border};border-radius:12px;padding:10px 12px;color:${theme.text};font-size:12px;line-height:1.4;box-shadow:${shadow};font-variant-numeric:tabular-nums;">${innerHtml}</div>`;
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
  const colors = theme.chartColors ?? resolveChartColors(theme);
  const scale = theme.motionScale ?? 1;
  const animDur = scaledMs(600, scale);
  const animUpdateDur = scaledMs(420, scale);

  const n = categories.length;
  const inverse = isRank && prefs.rankReverse;
  const showTarget = !isRank && prefs.showTarget && isNum(target);
  const stats = summarize(trend.statsValues);

  const marks = [];
  if (showTarget) {
    marks.push({
      yAxis: target,
      lineStyle: { color: colors.targetLine, type: [6, 4], width: 1.8, opacity: 0.95 },
      label: { formatter: `目标 ${fmtNum(target)}`, color: colors.targetLine, position: 'insideEndTop', fontSize: 11 },
    });
  }
  if (prefs.showAvgMax && stats.count) {
    const best = isRank ? stats.min : stats.max;
    marks.push({
      yAxis: r1(stats.avg),
      lineStyle: { color: colors.avgLine, type: [4, 4], width: 1.4, opacity: 0.95 },
      label: { formatter: `平均 ${fmtNum(stats.avg, 1)}`, color: colors.avgLine, position: 'insideStartTop', fontSize: 11 },
    });
    marks.push({
      yAxis: best,
      lineStyle: { color: colors.bestLine, type: [4, 4], width: 1.4, opacity: 0.95 },
      label: { formatter: `${isRank ? '最佳' : '最高'} ${fmtNum(best)}`, color: colors.bestLine, position: 'insideStartTop', fontSize: 11 },
    });
  }

  const bounds = niceBounds(series.flatMap((s) => s.data.map((d) => d.value)).concat(marks.map((m) => m.yAxis)), isRank);
  const showSlider = n > 6;
  const startPct = n > 10 ? Math.round((1 - 10 / n) * 100) : 0;
  const nameById = Object.fromEntries(categories.map((c) => [c.id, c.name]));

  const seriesOpts = series.map((s) => {
    const color = s.primary ? colors.primary : colors.trendSecondary;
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
          itemStyle: { color: theme.surface, borderColor: color, borderWidth: 1.5, borderType: 'dashed', opacity: 0.95 },
        };
      }),
      lineStyle: { width: s.primary ? 2.5 : 2.2, color, type: s.primary ? 'solid' : [6, 4] },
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
                { offset: 0, color: hexToRgba(colors.primary, theme.isDark ? 0.32 : 0.24) },
                { offset: 1, color: hexToRgba(colors.primary, 0) },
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
      animationDuration: animDur,
      animationDurationUpdate: animUpdateDur,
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
      fillerColor: hexToRgba(colors.primary, 0.16),
      handleStyle: { color: colors.primary, borderColor: colors.primary },
      moveHandleSize: 0,
      showDetail: false,
      brushSelect: false,
      dataBackground: { lineStyle: { color: theme.text3, opacity: 0.4 }, areaStyle: { color: theme.text3, opacity: 0.08 } },
      selectedDataBackground: { lineStyle: { color: colors.primary }, areaStyle: { color: colors.primary, opacity: 0.15 } },
    });
  }

  return {
    backgroundColor: 'transparent',
    animationDuration: animDur,
    animationDurationUpdate: animUpdateDur,
    animationEasingUpdate: 'cubicOut',
    grid: { left: 4, right: 14, top: isDesktop ? 34 : 26, bottom: showSlider ? 38 : 4, containLabel: true },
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
          const color = s.primary ? colors.primary : colors.trendSecondary;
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
        if (cat.note) html += `<div style="margin-top:6px;color:${colors.primary};font-size:11px">有考后备注 · 轻点数据点查看</div>`;
        return wrapTipCard(`<div style="min-width:160px">${html}</div>`, theme);
      },
    },
    xAxis: {
      type: 'category',
      data: categories.map((c) => c.id),
      boundaryGap: n <= 2,
      axisLine: { lineStyle: { color: theme.border } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: {
        color: theme.text3,
        fontSize: 11,
        margin: isDesktop ? 12 : 8,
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
      splitLine: { show: true, lineStyle: { color: theme.border, type: [4, 4], opacity: theme.isDark ? 0.55 : 0.75 } },
    },
    dataZoom,
    series: seriesOpts,
  };
}

/** 饼图：选定考试各科占总分比例 */
export function buildPieOption({ items, theme, isDesktop }) {
  const scale = theme.motionScale ?? 1;
  return {
    backgroundColor: 'transparent',
    tooltip: {
      ...tooltipBase(theme),
      trigger: 'item',
      formatter: (p) => {
        const it = items[p.dataIndex];
        if (!it) return '';
        const fb = it.fallback ? `<span style="color:${theme.warning};font-weight:400">（${it.fallback === 'raw' ? '暂用原始分' : '暂用赋分'}）</span>` : '';
        return wrapTipCard(
          head(it.subject.name, null, theme) +
            row('得分', `${fmtNum(it.value)} / ${fmtNum(it.full)}${fb}`, theme) +
            row('占总分', `${p.percent}%`, theme) +
            row('得分率', fmtPct(it.rate), theme),
          theme,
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
      itemGap: isDesktop ? 14 : 10,
      textStyle: { color: theme.text2, fontSize: isDesktop ? 12 : 11 },
      pageIconColor: theme.text2,
      pageIconInactiveColor: theme.border,
      pageTextStyle: { color: theme.text3 },
    },
    series: [
      {
        id: 'pie',
        type: 'pie',
        radius: ['0%', isDesktop ? '64%' : '56%'],
        center: ['50%', isDesktop ? '45%' : '44%'],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: theme.surface, borderWidth: 2, borderRadius: 6 },
        label: { color: theme.text2, fontSize: 11, lineHeight: 14, formatter: '{b}\n{d}%' },
        labelLine: { length: 7, length2: 6, lineStyle: { color: theme.border } },
        emphasis: { scale: true, scaleSize: 6 },
        animationDuration: scaledMs(600, scale),
        data: items.map((it, i) => ({
          name: it.fallback ? `${it.subject.name}*` : it.subject.name,
          value: it.value,
          itemStyle: { color: theme.palette[i % theme.palette.length] },
        })),
      },
    ],
  };
}

/** 雷达图：统一百分制得分率；对比虚线默认醒目且支持自由调色 */
export function buildRadarOption({ items, compare, theme, isDesktop }) {
  const colors = theme.chartColors ?? resolveChartColors(theme);
  const scale = theme.motionScale ?? 1;
  const cur = items.map((it) => (isNum(it.rate) ? Math.min(100, r1(it.rate * 100)) : 0));
  const cmpVals = compare ? items.map((it) => compare.rates[it.subject.id]) : null;
  const data = [
    {
      name: '本次',
      value: cur,
      symbol: 'circle',
      symbolSize: 6,
      lineStyle: { color: colors.primary, width: 2.2 },
      itemStyle: { color: colors.primary, borderColor: theme.surface, borderWidth: 1.5 },
      areaStyle: { color: hexToRgba(colors.primary, theme.isDark ? 0.24 : 0.16) },
    },
  ];
  if (cmpVals) {
    data.push({
      name: compare.label,
      value: cmpVals.map((r) => (isNum(r) ? Math.min(100, r1(r * 100)) : '-')),
      symbol: 'diamond',
      symbolSize: 6,
      lineStyle: { color: colors.radarCompare, width: 2.5, type: [7, 5], cap: 'round' },
      itemStyle: { color: colors.radarCompare, borderColor: theme.surface, borderWidth: 1.5 },
      areaStyle: { color: hexToRgba(colors.radarCompare, theme.isDark ? 0.12 : 0.08) },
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
      itemGap: 16,
      textStyle: { color: theme.text2, fontSize: isDesktop ? 12 : 11 },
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
        return wrapTipCard(`<div style="min-width:210px">${html}</div>`, theme);
      },
    },
    radar: {
      indicator: items.map((it) => ({ name: it.subject.name, min: 0, max: 100 })),
      radius: isDesktop ? '66%' : '62%',
      center: ['50%', cmpVals ? (isDesktop ? '47%' : '45%') : '50%'],
      splitNumber: 4,
      axisName: { color: theme.text2, fontSize: isDesktop ? 12 : 11 },
      splitLine: { lineStyle: { color: theme.border } },
      splitArea: { show: false },
      axisLine: { lineStyle: { color: theme.border } },
    },
    series: [{ id: 'radar', type: 'radar', data, animationDuration: scaledMs(600, scale) }],
  };
}

/** 单指标环形得分率小图（供 RingGrid 使用，appendToBody 防 60px 裁剪） */
export function buildRingOption({ item, theme }) {
  const colors = theme.chartColors ?? resolveChartColors(theme);
  const scale = theme.motionScale ?? 1;
  const pct = isNum(item.rate) ? Math.min(1, Math.max(0, item.rate)) : 0;
  const val = Math.round(pct * 1000) / 10;
  const rest = Math.max(0, Math.round((100 - val) * 10) / 10);

  return {
    backgroundColor: 'transparent',
    tooltip: {
      ...tooltipBase(theme, { appendToBody: true }),
      trigger: 'item',
      formatter: () => {
        const fb = item.fallback
          ? ` <span style="color:${theme.warning};font-weight:400">(${item.fallback === 'raw' ? '暂用原始分' : '暂用赋分'})</span>`
          : '';
        let html = head(item.subject.name, null, theme);
        html += row('得分', `${fmtNum(item.value)} / ${fmtNum(item.full)}${fb}`, theme);
        html += row('得分率', fmtPct(item.rate), theme);
        if (item.subject.scaled && (isNum(item.raw) || isNum(item.scaled))) {
          html += row(
            '原始 / 赋分',
            `${isNum(item.raw) ? fmtNum(item.raw) : '—'} / ${isNum(item.scaled) ? fmtNum(item.scaled) : '待赋分'}`,
            theme,
          );
        }
        return wrapTipCard(`<div style="min-width:155px">${html}</div>`, theme);
      },
    },
    series: [
      {
        id: `ring-${item.subject.id}`,
        type: 'pie',
        radius: ['78%', '98%'],
        center: ['50%', '50%'],
        startAngle: 90,
        silent: false,
        avoidLabelOverlap: false,
        label: { show: false },
        labelLine: { show: false },
        emphasis: { scale: true, scaleSize: 2 },
        animationDuration: scaledMs(650, scale),
        animationEasing: 'cubicOut',
        data: [
          {
            value: val > 0 ? val : 0.0001,
            name: item.subject.name,
            itemStyle: {
              color: val > 0 ? colors.primary : theme.muted,
              borderRadius: val >= 99.9 ? 0 : 99,
            },
          },
          {
            value: rest,
            name: '未得',
            silent: true,
            tooltip: { show: false },
            emphasis: { disabled: true },
            itemStyle: { color: theme.muted },
          },
        ],
      },
    ],
  };
}
