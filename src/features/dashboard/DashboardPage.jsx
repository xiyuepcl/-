import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  CircleDot,
  Pencil,
  PieChart,
  Plus,
  Radar,
  StickyNote,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/uiStore';
import { EXAM_TYPE_LABEL } from '../../store/defaults';
import { useTheme } from '../../theme/ThemeProvider';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { buildBreakdown, buildRadarCompare, buildTrend, snapshotExamList } from '../../lib/series';
import { isNum } from '../../lib/scoring';
import { summarize } from '../../lib/stats';
import { fmtNum } from '../../lib/format';
import { downloadDataUrl } from '../../lib/download';
import { todayStr } from '../../lib/id';
import { Card, EmptyState, PageHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Segmented } from '../../components/ui/Segmented';
import { Select } from '../../components/ui/Select';
import { TypeBadge } from '../../components/ui/Badge';
import EChart from '../../components/charts/EChart';
import { RingGrid } from '../../components/charts/RingGrid';
import { OverviewCards } from './OverviewCards';
import { ChartTools } from './ChartTools';
import { buildPieOption, buildRadarOption, buildTrendOption } from './chartOptions';

const CHART_TYPES = [
  { value: 'smooth', label: '平滑曲线', icon: <Activity size={14} /> },
  { value: 'line', label: '折线图', icon: <TrendingUp size={14} /> },
  { value: 'pie', label: '饼图', icon: <PieChart size={14} /> },
  { value: 'ring', label: '环形得分率', icon: <CircleDot size={14} /> },
  { value: 'radar', label: '雷达图', icon: <Radar size={14} /> },
];

const TYPE_FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'major', label: '仅大考' },
  { value: 'weekly', label: '周测' },
  { value: 'quiz', label: '小测' },
];

const METRICS = [
  { value: 'score', label: '分数' },
  { value: 'classRank', label: '班级排名' },
  { value: 'gradeRank', label: '年级排名' },
];

const WINDOWS = [
  { value: '5', label: '近 5 次' },
  { value: '10', label: '近 10 次' },
  { value: 'all', label: '全部' },
];

const TREND_BASIS = [
  { value: 'scaled', label: '仅看赋分' },
  { value: 'raw', label: '仅看原始分' },
  { value: 'dual', label: '双线对比' },
];

const SNAP_BASIS = [
  { value: 'scaled', label: '赋分口径' },
  { value: 'raw', label: '原始分口径' },
];

const RADAR_COMPARE = [
  { value: 'prev', label: 'vs 上次' },
  { value: 'target', label: 'vs 目标分' },
  { value: 'bestMajor', label: 'vs 大考最高' },
  { value: 'avgMajor', label: 'vs 大考均分' },
];

const CHART_LABEL = {
  smooth: '平滑曲线',
  line: '折线图',
  pie: '饼图',
  ring: '环形得分率',
  radar: '雷达图',
};

const TREND_REPLACE_MERGE = ['series', 'dataZoom'];

export default function DashboardPage() {
  const subjects = useAppStore((s) => s.subjects);
  const exams = useAppStore((s) => s.exams);
  const settings = useAppStore((s) => s.settings);
  const setChartPref = useAppStore((s) => s.setChartPref);

  const dash = useUiStore((s) => s.dash);
  const setDash = useUiStore((s) => s.setDash);
  const navigate = useUiStore((s) => s.navigate);
  const toast = useUiStore((s) => s.toast);

  const theme = useTheme();
  const isDesktop = useIsDesktop();
  const chartRef = useRef(null);

  const [clickedExamId, setClickedExamId] = useState(null);
  const [dismissedSnapNoteId, setDismissedSnapNoteId] = useState(null);

  const objectMissing = dash.object !== 'total' && !subjects.some((s) => s.id === dash.object);
  const effectiveObject = objectMissing ? 'total' : dash.object;

  // 若当前选中的单科已被删除，安全回退为总分（默认仅大考）
  useEffect(() => {
    if (objectMissing) {
      setDash({ object: 'total', typeFilter: 'major' });
    }
  }, [objectMissing, setDash]);

  useEffect(() => {
    setClickedExamId(null);
  }, [dash.chartType, dash.typeFilter, effectiveObject, dash.metric, dash.windowSize]);

  const isTrend = dash.chartType === 'line' || dash.chartType === 'smooth';
  const isRank = isTrend && (dash.metric === 'classRank' || dash.metric === 'gradeRank');
  const anyScaled = useMemo(() => subjects.some((s) => s.scaled), [subjects]);
  const effectiveSnapBasis = anyScaled ? dash.snapBasis : 'raw';

  // 趋势图数据
  const trend = useMemo(
    () =>
      buildTrend({
        exams,
        subjects,
        object: effectiveObject,
        metric: dash.metric,
        basisMode: dash.basisMode,
        typeFilter: dash.typeFilter,
        windowSize: dash.windowSize,
        rankMissingMode: settings.rankMissingMode,
      }),
    [exams, subjects, effectiveObject, dash.metric, dash.basisMode, dash.typeFilter, dash.windowSize, settings.rankMissingMode],
  );

  const hasCarried = useMemo(
    () => trend.series.some((s) => s.data.some((d) => d.carried)),
    [trend],
  );

  const targetValue = useMemo(() => {
    const raw = effectiveObject === 'total' ? settings.targets?.total : settings.targets?.[effectiveObject];
    return isNum(raw) ? raw : null;
  }, [effectiveObject, settings.targets]);

  const trendHasRenderablePoint = useMemo(
    () => trend.series.some((s) => s.data.some((d) => isNum(d.value))),
    [trend],
  );

  const trendOption = useMemo(() => {
    if (!isTrend || !trend.categories.length) return null;
    return buildTrendOption({
      trend,
      theme,
      prefs: settings.chartPrefs,
      smooth: dash.chartType === 'smooth',
      target: targetValue,
      isDesktop,
    });
  }, [isTrend, trend, theme, settings.chartPrefs, dash.chartType, targetValue, isDesktop]);

  // 单场快照数据（饼图 / 环形 / 雷达）
  const snapExams = useMemo(
    () => snapshotExamList(exams, subjects, dash.typeFilter),
    [exams, subjects, dash.typeFilter],
  );

  const selectedIndex = useMemo(() => {
    if (!snapExams.length) return -1;
    const i = snapExams.findIndex((e) => e.id === dash.selectedExamId);
    return i >= 0 ? i : 0;
  }, [snapExams, dash.selectedExamId]);

  const selectedExam = selectedIndex >= 0 ? snapExams[selectedIndex] : null;
  const prevExam = selectedIndex >= 0 ? snapExams[selectedIndex + 1] ?? null : null;

  const breakdown = useMemo(
    () => (selectedExam ? buildBreakdown(selectedExam, subjects, effectiveSnapBasis) : []),
    [selectedExam, subjects, effectiveSnapBasis],
  );

  const hasBreakdownFallback = useMemo(() => breakdown.some((it) => !!it.fallback), [breakdown]);

  const typeLabel = TYPE_FILTERS.find((t) => t.value === dash.typeFilter)?.label ?? '';

  const radarResult = useMemo(() => {
    if (dash.chartType !== 'radar' || !selectedExam) return { compare: null, notice: null };
    return buildRadarCompare({
      mode: dash.radarCompare,
      selectedExam,
      prevExam,
      exams,
      subjects,
      targets: settings.targets,
      basis: effectiveSnapBasis,
      typeLabel,
    });
  }, [dash.chartType, dash.radarCompare, selectedExam, prevExam, exams, subjects, settings.targets, effectiveSnapBasis, typeLabel]);

  const radarCompare = radarResult.compare;

  const pieOption = useMemo(() => {
    if (dash.chartType !== 'pie' || !breakdown.length) return null;
    return buildPieOption({ items: breakdown, theme, isDesktop });
  }, [dash.chartType, breakdown, theme, isDesktop]);

  const radarOption = useMemo(() => {
    if (dash.chartType !== 'radar' || breakdown.length < 3) return null;
    return buildRadarOption({ items: breakdown, compare: radarCompare, theme, isDesktop });
  }, [dash.chartType, breakdown, radarCompare, theme, isDesktop]);

  // 统计摘要
  const summaryInfo = useMemo(() => {
    if (isTrend) {
      return {
        stats: summarize(trend.statsValues),
        suffix: isRank ? '名' : '',
        digits: isRank ? 1 : 1,
        labelSuffix: isRank ? '（越小越好）' : '',
      };
    }
    if (dash.chartType === 'pie') {
      return {
        stats: summarize(breakdown.map((i) => i.value)),
        suffix: '',
        digits: 1,
        labelSuffix: '（各科得分）',
      };
    }
    return {
      stats: summarize(breakdown.filter((i) => isNum(i.rate)).map((i) => i.rate * 100)),
      suffix: '%',
      digits: 1,
      labelSuffix: '（各科得分率）',
    };
  }, [isTrend, isRank, trend.statsValues, dash.chartType, breakdown]);

  const activeNoteExam = useMemo(() => {
    if (isTrend) {
      if (!clickedExamId) return null;
      const cat = trend.categories.find((c) => c.id === clickedExamId);
      return cat?.note?.trim() ? cat : null;
    }
    if (!selectedExam?.note?.trim()) return null;
    if (dismissedSnapNoteId === selectedExam.id) return null;
    return selectedExam;
  }, [isTrend, clickedExamId, trend.categories, selectedExam, dismissedSnapNoteId]);

  const hasRenderableChart = isTrend
    ? !!trendOption && trendHasRenderablePoint
    : dash.chartType === 'pie'
      ? !!pieOption
      : dash.chartType === 'radar'
        ? !!radarOption
        : false;

  const canExport = dash.chartType !== 'ring' && hasRenderableChart;

  const handleExport = async () => {
    const inst = chartRef.current?.getInstance?.();
    if (!inst) return;
    try {
      const url = inst.getDataURL({
        type: 'png',
        pixelRatio: 3,
        backgroundColor: theme.surface,
      });
      const res = await downloadDataUrl(`分迹-${CHART_LABEL[dash.chartType] ?? '图表'}-${todayStr()}.png`, url);
      if (!res?.canceled) {
        toast(res?.native ? '已调起系统分享保存图表 PNG' : '已导出高清图表 PNG');
      }
    } catch (err) {
      toast(err instanceof Error ? `导出失败：${err.message}` : '导出图表失败', 'error');
    }
  };

  const handleSelectObject = (obj) => {
    if (obj === 'total') {
      // 查看「总分」趋势时默认选中「仅大考」
      setDash({ object: 'total', typeFilter: 'major' });
    } else {
      setDash({ object: obj });
    }
  };

  const fmtStatVal = (v, isStd = false) => {
    if (!isNum(v)) return '--';
    return `${fmtNum(v, isStd ? 1 : summaryInfo.digits)}${summaryInfo.suffix}`;
  };

  return (
    <div className="space-y-4 md:space-y-5">
      <PageHeader
        title="成绩分析"
        subtitle="多维趋势追踪、双总分对比与偏科诊断"
        actions={
          <Button variant="primary" size="sm" onClick={() => navigate('entry')}>
            <Plus size={15} />
            录入成绩
          </Button>
        }
      />

      <OverviewCards exams={exams} subjects={subjects} />

      <Card className="p-4 md:p-5">
        {/* 五大图形切换栏 + 右上角工具 */}
        <div className="flex items-center justify-between gap-2">
          <div className="no-scrollbar min-w-0 flex-1 overflow-x-auto">
            <Segmented
              value={dash.chartType}
              onChange={(v) => setDash({ chartType: v })}
              options={CHART_TYPES}
              size="sm"
            />
          </div>
          <ChartTools
            prefs={settings.chartPrefs}
            setPref={setChartPref}
            isRank={isRank}
            isTrend={isTrend}
            canExport={canExport}
            onExport={handleExport}
          />
        </div>

        {/* 筛选与范围控制 */}
        <search aria-label="图表筛选条件" className="mt-3.5 space-y-2.5 border-t border-line pt-3.5">
          {/* 趋势图对象切换固定在第一行：消除纵向跳变与 overflow 裁切，滑块纯水平丝滑滑动 */}
          {isTrend && (
            <div className="no-scrollbar overflow-x-auto">
              <div
                className="inline-flex items-center gap-0.5 rounded-xl bg-muted p-0.5"
                role="tablist"
                aria-label="切换分析对象"
              >
                {[{ id: 'total', name: '总分' }, ...subjects].map((item) => {
                  const active = effectiveObject === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSelectObject(item.id)}
                      className={`relative shrink-0 whitespace-nowrap rounded-[10px] px-2.5 py-1 text-xs font-medium transition-colors ${
                        active ? 'text-accent' : 'text-fg-2 hover:text-fg'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="trend-object-pill"
                          data-pill="trend-object"
                          className="absolute inset-0 rounded-[10px] border border-accent/40 bg-surface shadow-sm"
                          transition={{ type: 'spring', duration: 0.28, bounce: 0.12 }}
                        />
                      )}
                      <span className="relative z-10">{item.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              value={dash.typeFilter}
              onChange={(v) => {
                setDash({ typeFilter: v });
                setDismissedSnapNoteId(null);
              }}
              options={TYPE_FILTERS}
              size="sm"
            />

            {isTrend ? (
              <>
                <Segmented
                  value={dash.metric}
                  onChange={(v) => setDash({ metric: v })}
                  options={METRICS}
                  size="sm"
                />
                <Segmented
                  value={dash.windowSize}
                  onChange={(v) => setDash({ windowSize: v })}
                  options={WINDOWS}
                  size="sm"
                />
                {/* 始终保留占位，非赋分科或排名指标下柔和禁用而不卸载，确保切换任意科目 0 高度跳变 */}
                <div
                  className={`transition-opacity duration-150 ${trend.canDual ? '' : 'opacity-40'}`}
                  title={trend.canDual ? undefined : '当前科目或指标无需切换赋分口径'}
                >
                  <Segmented
                    value={trend.canDual ? dash.basisMode : 'raw'}
                    onChange={(v) => trend.canDual && setDash({ basisMode: v })}
                    options={TREND_BASIS.map((o) => ({
                      ...o,
                      disabled: !trend.canDual,
                      title: trend.canDual ? undefined : '当前科目或指标无需切换赋分口径',
                    }))}
                    size="sm"
                  />
                </div>
              </>
            ) : (
              <>
                {snapExams.length > 0 && (
                  <Select
                    ariaLabel="选择查看的考试"
                    value={selectedExam?.id ?? ''}
                    onChange={(v) => {
                      setDash({ selectedExamId: v });
                      setDismissedSnapNoteId(null);
                    }}
                    options={snapExams.map((e) => ({ value: e.id, label: `${e.name} (${e.date})` }))}
                  />
                )}
                {anyScaled && (
                  <Segmented
                    value={effectiveSnapBasis}
                    onChange={(v) => setDash({ snapBasis: v })}
                    options={SNAP_BASIS}
                    size="sm"
                  />
                )}
                {dash.chartType === 'radar' && (
                  <div className="no-scrollbar max-w-full overflow-x-auto">
                    <Segmented
                      value={dash.radarCompare}
                      onChange={(v) => setDash({ radarCompare: v })}
                      options={RADAR_COMPARE}
                      size="sm"
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* 单场雷达图提示信息 */}
          {dash.chartType === 'radar' && radarResult.notice && (
            <p className="text-[11px] text-fg-3">{radarResult.notice}</p>
          )}
          {!isTrend && hasBreakdownFallback && (
            <p className="text-[11px] text-warning">带 * 或角标的科目在当前口径下暂无数据，已暂用另一口径展示。</p>
          )}
        </search>

        {/* 图表主体区域 */}
        <div className="mt-4">
          <AnimatePresence mode="wait" initial={false}>
            {isTrend ? (
              <motion.div
                key="trend"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
              >
                {trendOption && trendHasRenderablePoint ? (
                  <EChart
                    ref={chartRef}
                    option={trendOption}
                    replaceMerge={TREND_REPLACE_MERGE}
                    className="h-[300px] w-full sm:h-[340px] md:h-[380px]"
                    onGridClick={(idx) => {
                      const cat = trend.categories[idx];
                      setClickedExamId(cat?.note?.trim() ? cat.id : null);
                    }}
                  />
                ) : (
                  <EmptyState
                    icon={TrendingUp}
                    title={trend.categories.length ? '当前口径下暂无有效数据点' : '当前筛选条件下暂无考试记录'}
                    desc={
                      trend.categories.length
                        ? '可尝试切换赋分/原始分口径，或在录入页补充缺失的分数或排名。'
                        : '试试切换考试类型为「全部」，或录入一场新的考试。'
                    }
                    action={
                      dash.typeFilter !== 'all' ? (
                        <Button size="sm" variant="outline" onClick={() => setDash({ typeFilter: 'all' })}>
                          查看全部考试
                        </Button>
                      ) : (
                        <Button size="sm" variant="primary" onClick={() => navigate('entry')}>
                          去录入成绩
                        </Button>
                      )
                    }
                  />
                )}
              </motion.div>
            ) : !selectedExam || !breakdown.length ? (
              <motion.div
                key="snap-empty"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
              >
                <EmptyState
                  icon={PieChart}
                  title="当前筛选条件下暂无考试记录"
                  desc="切换为「全部」考试类型，或录入一场新的考试后再查看单场分析。"
                  action={
                    dash.typeFilter !== 'all' ? (
                      <Button size="sm" variant="outline" onClick={() => setDash({ typeFilter: 'all' })}>
                        查看全部考试
                      </Button>
                    ) : (
                      <Button size="sm" variant="primary" onClick={() => navigate('entry')}>
                        去录入成绩
                      </Button>
                    )
                  }
                />
              </motion.div>
            ) : dash.chartType === 'pie' ? (
              <motion.div
                key="pie"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
              >
                <EChart ref={chartRef} option={pieOption} className="h-[320px] w-full sm:h-[360px]" />
              </motion.div>
            ) : dash.chartType === 'ring' ? (
              <motion.div
                key="ring"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
              >
                <RingGrid items={breakdown} />
              </motion.div>
            ) : (
              <motion.div
                key="radar"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
              >
                {breakdown.length < 3 ? (
                  <EmptyState
                    icon={Radar}
                    title={`「${selectedExam.name}」仅录入 ${breakdown.length} 科，无法绘制雷达图`}
                    desc="雷达图至少需要 3 科成绩才能形成多维对比，建议切换为环形得分率视图。"
                    action={
                      <Button size="sm" variant="primary" onClick={() => setDash({ chartType: 'ring' })}>
                        切换环形得分率
                      </Button>
                    }
                  />
                ) : (
                  <EChart ref={chartRef} option={radarOption} className="h-[330px] w-full sm:h-[380px]" />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* 备注联动（仅当选中/点击考试存在备注时显示，无备注绝不占位） */}
        <AnimatePresence initial={false}>
          {activeNoteExam && (
            <motion.div
              key={activeNoteExam.id}
              initial={{ opacity: 0, y: 6, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0, y: -4, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-accent/25 bg-accent-soft/60 px-3.5 py-2.5 text-xs">
                <StickyNote size={15} className="mt-0.5 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-medium text-fg">
                    <span>{activeNoteExam.name}</span>
                    <TypeBadge type={activeNoteExam.type} />
                    <span className="num font-normal text-fg-3">
                      {activeNoteExam.date} · {EXAM_TYPE_LABEL[activeNoteExam.type] ?? ''}
                    </span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed text-fg-2">{activeNoteExam.note}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    title="编辑这场考试与备注"
                    aria-label="编辑备注"
                    onClick={() => navigate('entry', { editingExamId: activeNoteExam.id })}
                  >
                    <Pencil size={13} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    title="收起备注"
                    aria-label="收起备注"
                    onClick={() =>
                      isTrend ? setClickedExamId(null) : setDismissedSnapNoteId(activeNoteExam.id)
                    }
                  >
                    <X size={14} />
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 极简统计摘要条 */}
        <div className="mt-4 border-t border-line pt-3.5">
          <div className="grid grid-cols-4 gap-2 text-center sm:gap-3">
            <div className="rounded-xl bg-muted/60 px-2 py-2">
              <div className="text-[11px] text-fg-3">最高值</div>
              <div className="num mt-0.5 text-sm font-semibold text-fg sm:text-[15px]">
                {summaryInfo.stats.count ? fmtStatVal(summaryInfo.stats.max) : '--'}
              </div>
            </div>
            <div className="rounded-xl bg-muted/60 px-2 py-2">
              <div className="text-[11px] text-fg-3">最低值</div>
              <div className="num mt-0.5 text-sm font-semibold text-fg sm:text-[15px]">
                {summaryInfo.stats.count ? fmtStatVal(summaryInfo.stats.min) : '--'}
              </div>
            </div>
            <div className="rounded-xl bg-muted/60 px-2 py-2">
              <div className="text-[11px] text-fg-3">平均值</div>
              <div className="num mt-0.5 text-sm font-semibold text-fg sm:text-[15px]">
                {summaryInfo.stats.count ? fmtStatVal(summaryInfo.stats.avg) : '--'}
              </div>
            </div>
            <div className="rounded-xl bg-muted/60 px-2 py-2">
              <div className="text-[11px] text-fg-3">标准差</div>
              <div className="num mt-0.5 text-sm font-semibold text-fg sm:text-[15px]">
                {summaryInfo.stats.std != null ? fmtStatVal(summaryInfo.stats.std, true) : '--'}
              </div>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-3">
            <span>
              有效数据 {summaryInfo.stats.count} 个{summaryInfo.labelSuffix}
              {summaryInfo.stats.count < 2 ? ' · 样本不足 2 个时标准差显示 --' : ''}
            </span>
            {isRank && settings.rankMissingMode === 'carry' && hasCarried && (
              <span className="text-warning">虚拟沿用点未计入统计</span>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
