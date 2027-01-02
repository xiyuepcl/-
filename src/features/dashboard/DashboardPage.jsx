import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ChevronDown,
  CircleDot,
  Filter,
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
import { useMotionScale, useTheme } from '../../theme/ThemeProvider';
import { springTransition, tweenTransition } from '../../theme/motion';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { buildBreakdown, buildRadarCompare, buildTrend, snapshotExamList } from '../../lib/series';
import { isNum } from '../../lib/scoring';
import { summarize } from '../../lib/stats';
import { fmtNum, shorten } from '../../lib/format';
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
  { value: 'smooth', label: '平滑曲线', icon: <Activity size={13} className="hidden sm:block" /> },
  { value: 'line', label: '折线图', icon: <TrendingUp size={13} className="hidden sm:block" /> },
  { value: 'pie', label: '饼图', icon: <PieChart size={13} className="hidden sm:block" /> },
  { value: 'ring', label: '环形得分率', icon: <CircleDot size={13} className="hidden sm:block" /> },
  { value: 'radar', label: '雷达图', icon: <Radar size={13} className="hidden sm:block" /> },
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
  const setChartColor = useAppStore((s) => s.setChartColor);
  const resetChartColors = useAppStore((s) => s.resetChartColors);

  const dash = useUiStore((s) => s.dash);
  const setDash = useUiStore((s) => s.setDash);
  const navigate = useUiStore((s) => s.navigate);
  const toast = useUiStore((s) => s.toast);

  const theme = useTheme();
  const motionScale = useMotionScale();
  const isDesktop = useIsDesktop();
  const chartRef = useRef(null);

  const mobileFilterDefault = settings.mobileFilterDefault || 'collapsed';
  const [clickedExamId, setClickedExamId] = useState(null);
  const [dismissedSnapNoteId, setDismissedSnapNoteId] = useState(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(() => mobileFilterDefault === 'expanded');

  useEffect(() => {
    setMobileFiltersOpen(mobileFilterDefault === 'expanded');
  }, [mobileFilterDefault]);

  const objectMissing = dash.object !== 'total' && !subjects.some((s) => s.id === dash.object);
  const effectiveObject = objectMissing ? 'total' : dash.object;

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
        digits: 1,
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

  // 手机端单行筛选摘要文案
  const filterSummaryText = useMemo(() => {
    if (isTrend) {
      const objName =
        effectiveObject === 'total'
          ? '总分'
          : subjects.find((s) => s.id === effectiveObject)?.name ?? '总分';
      const metricName = METRICS.find((m) => m.value === dash.metric)?.label ?? '分数';
      const winName = WINDOWS.find((w) => w.value === dash.windowSize)?.label ?? '';
      const parts = [objName, typeLabel, metricName, winName];
      if (trend.canDual) {
        const b = dash.basisMode === 'dual' ? '双线对比' : dash.basisMode === 'raw' ? '原始分' : '赋分';
        parts.push(b);
      }
      return parts.filter(Boolean).join(' · ');
    }
    const examLabel = selectedExam ? shorten(selectedExam.name, 9) : typeLabel;
    const parts = [examLabel];
    if (anyScaled) parts.push(effectiveSnapBasis === 'raw' ? '原始分' : '赋分');
    if (dash.chartType === 'radar') {
      const cmpLabel = RADAR_COMPARE.find((r) => r.value === dash.radarCompare)?.label ?? '';
      if (cmpLabel) parts.push(cmpLabel);
    }
    return parts.filter(Boolean).join(' · ');
  }, [
    isTrend,
    effectiveObject,
    subjects,
    typeLabel,
    dash.metric,
    dash.windowSize,
    dash.basisMode,
    dash.radarCompare,
    dash.chartType,
    trend.canDual,
    selectedExam,
    anyScaled,
    effectiveSnapBasis,
  ]);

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
      setDash({ object: 'total', typeFilter: 'major' });
    } else {
      setDash({ object: obj });
    }
  };

  const fmtStatVal = (v, isStd = false) => {
    if (!isNum(v)) return '--';
    return `${fmtNum(v, isStd ? 1 : summaryInfo.digits)}${summaryInfo.suffix}`;
  };

  const filterControls = (
    <search aria-label="图表筛选条件" className="space-y-2.5 border-t border-line pt-3">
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
                      transition={springTransition(motionScale, 0.28, 0.12)}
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
    </search>
  );

  return (
    <div className="space-y-3 md:space-y-5">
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

      <Card className="p-3 md:p-5">
        {/* 五大图形切换栏 + 右上角工具 */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="no-scrollbar min-w-0 flex-1 overflow-x-auto">
            <Segmented
              value={dash.chartType}
              onChange={(v) => setDash({ chartType: v })}
              options={CHART_TYPES}
              size={isDesktop ? 'sm' : 'xs'}
              className="[&>button]:shrink-0"
            />
          </div>
          <ChartTools
            chartType={dash.chartType}
            prefs={settings.chartPrefs}
            setPref={setChartPref}
            chartColors={settings.chartColors}
            resolvedColors={theme.chartColors}
            setChartColor={setChartColor}
            resetChartColors={resetChartColors}
            isRank={isRank}
            isTrend={isTrend}
            canExport={canExport}
            onExport={handleExport}
          />
        </div>

        {/* 筛选区域：电脑端默认全展开，手机端收合为单行摘要栏以确保切换栏+图表+统计同屏显示 */}
        {isDesktop ? (
          <div className="mt-3.5">{filterControls}</div>
        ) : (
          <div className="mt-2.5">
            <button
              type="button"
              aria-expanded={mobileFiltersOpen}
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-muted/45 px-2.5 py-1.5 text-left text-[11px] transition active:bg-muted"
            >
              <span className="flex min-w-0 items-center gap-1.5 text-fg-2">
                <Filter size={12} className="shrink-0 text-accent" />
                <span className="truncate">{filterSummaryText}</span>
              </span>
              <span className="flex shrink-0 items-center gap-0.5 font-medium text-accent">
                {mobileFiltersOpen ? '收起' : '筛选'}
                <ChevronDown
                  size={13}
                  className={`transition-transform duration-200 ${mobileFiltersOpen ? 'rotate-180' : ''}`}
                />
              </span>
            </button>
            <AnimatePresence initial={false}>
              {mobileFiltersOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={tweenTransition(motionScale, 0.2)}
                  className="overflow-hidden"
                >
                  <div className="pt-2.5">{filterControls}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* 单场提示信息 */}
        {dash.chartType === 'radar' && radarResult.notice && (
          <p className="mt-2 text-[11px] text-fg-3">{radarResult.notice}</p>
        )}
        {!isTrend && hasBreakdownFallback && (
          <p className="mt-2 text-[11px] text-warning">带 * 或角标的科目在当前口径下暂无数据，已暂用另一口径展示。</p>
        )}

        {/* 图表主体区域 */}
        <div className="mt-2.5 md:mt-4">
          <AnimatePresence mode="wait" initial={false}>
            {isTrend ? (
              <motion.div
                key="trend"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={tweenTransition(motionScale, 0.2)}
              >
                {trendOption && trendHasRenderablePoint ? (
                  <EChart
                    ref={chartRef}
                    option={trendOption}
                    replaceMerge={TREND_REPLACE_MERGE}
                    className="h-[220px] w-full sm:h-[310px] md:h-[380px]"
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
                transition={tweenTransition(motionScale, 0.2)}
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
                transition={tweenTransition(motionScale, 0.2)}
              >
                <EChart ref={chartRef} option={pieOption} className="h-[230px] w-full sm:h-[320px] md:h-[360px]" />
              </motion.div>
            ) : dash.chartType === 'ring' ? (
              <motion.div
                key="ring"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={tweenTransition(motionScale, 0.2)}
              >
                <RingGrid items={breakdown} />
              </motion.div>
            ) : (
              <motion.div
                key="radar"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={tweenTransition(motionScale, 0.2)}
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
                  <EChart ref={chartRef} option={radarOption} className="h-[235px] w-full sm:h-[330px] md:h-[380px]" />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* 极简统计摘要条 */}
        <div className="mt-2.5 border-t border-line pt-2.5 md:mt-4 md:pt-3.5">
          <div className="grid grid-cols-4 gap-1.5 text-center sm:gap-3">
            <div className="rounded-xl bg-muted/60 px-1.5 py-1.5 sm:px-2 sm:py-2">
              <div className="text-[10px] text-fg-3 sm:text-[11px]">最高值</div>
              <div className="num mt-0.5 text-[13px] font-semibold text-fg sm:text-[15px]">
                {summaryInfo.stats.count ? fmtStatVal(summaryInfo.stats.max) : '--'}
              </div>
            </div>
            <div className="rounded-xl bg-muted/60 px-1.5 py-1.5 sm:px-2 sm:py-2">
              <div className="text-[10px] text-fg-3 sm:text-[11px]">最低值</div>
              <div className="num mt-0.5 text-[13px] font-semibold text-fg sm:text-[15px]">
                {summaryInfo.stats.count ? fmtStatVal(summaryInfo.stats.min) : '--'}
              </div>
            </div>
            <div className="rounded-xl bg-muted/60 px-1.5 py-1.5 sm:px-2 sm:py-2">
              <div className="text-[10px] text-fg-3 sm:text-[11px]">平均值</div>
              <div className="num mt-0.5 text-[13px] font-semibold text-fg sm:text-[15px]">
                {summaryInfo.stats.count ? fmtStatVal(summaryInfo.stats.avg) : '--'}
              </div>
            </div>
            <div className="rounded-xl bg-muted/60 px-1.5 py-1.5 sm:px-2 sm:py-2">
              <div className="text-[10px] text-fg-3 sm:text-[11px]">标准差</div>
              <div className="num mt-0.5 text-[13px] font-semibold text-fg sm:text-[15px]">
                {summaryInfo.stats.std != null ? fmtStatVal(summaryInfo.stats.std, true) : '--'}
              </div>
            </div>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-3 md:mt-2">
            <span>
              有效数据 {summaryInfo.stats.count} 个{summaryInfo.labelSuffix}
              {summaryInfo.stats.count < 2 ? ' · 样本不足 2 个时标准差显示 --' : ''}
            </span>
            {isRank && settings.rankMissingMode === 'carry' && hasCarried && (
              <span className="text-warning">沿用的排名不计入统计</span>
            )}
          </div>
        </div>

        {/* 备注联动（置于统计条下方，确保有备注时切换栏+图表+统计仍紧密同屏） */}
        <AnimatePresence initial={false}>
          {activeNoteExam && (
            <motion.div
              key={activeNoteExam.id}
              initial={{ opacity: 0, y: 6, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0, y: -4, height: 0 }}
              transition={tweenTransition(motionScale, 0.2)}
              className="overflow-hidden"
            >
              <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-accent/25 bg-accent-soft/60 px-3 py-2 text-xs md:mt-4 md:px-3.5 md:py-2.5">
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
      </Card>
    </div>
  );
}
