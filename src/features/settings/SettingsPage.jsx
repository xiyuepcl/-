import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Database,
  Eye,
  EyeOff,
  FileJson,
  FileSpreadsheet,
  Filter,
  Gauge,
  GitMerge,
  Layers,
  Loader2,
  Monitor,
  Moon,
  Palette,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sun,
  Target,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { DEFAULT_AI_CONFIG, useAiConfigStore } from '../../store/aiConfigStore';
import { useUiStore } from '../../store/uiStore';
import {
  AI_AUTO_ADD_SUBJECT_MODES,
  AI_TEXT_AFTER_PARSE_MODES,
  DEFAULT_SUBJECTS,
  DOCK_MATERIALS,
  MOBILE_FILTER_MODES,
  PAGE_TRANSITIONS,
  getPageTransitionDuration,
} from '../../store/defaults';
import { ACCENTS, BASE, getContrastText, normalizeHex } from '../../theme/palette';
import { ANIMATION_SPEEDS, scaledMs } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { buildCsv } from '../../lib/csv';
import { buildBackup, mergeBackupData, parseBackup } from '../../lib/backup';
import { normalizeBaseUrl, testAiConnection } from '../../lib/aiClient';
import { downloadText } from '../../lib/download';
import { todayStr } from '../../lib/id';
import { fmtNum } from '../../lib/format';
import { isNum } from '../../lib/scoring';
import { Card, PageHeader, SectionTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Segmented } from '../../components/ui/Segmented';
import { Switch } from '../../components/ui/Switch';
import { Badge } from '../../components/ui/Badge';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';

const THEME_MODES = [
  { value: 'light', label: '亮色模式', icon: <Sun size={14} /> },
  { value: 'dark', label: '暗色模式', icon: <Moon size={14} /> },
  { value: 'system', label: '跟随系统', icon: <Monitor size={14} /> },
];

const RANK_MODES = [
  {
    value: 'skip',
    title: '直接跳过（默认）',
    desc: '没公布排名的场次直接略过，把前后有排名的场次连起来。例如第 2 次小测没出班排，折线会从第 1 次直接连到第 3 次。',
  },
  {
    value: 'carry',
    title: '沿用上次排名',
    desc: '暂时用前一次的排名顶上，让折线保持连续（首次就缺排名时仍跳过）。例如第 2 次没出班排，会先按第 1 次的排名画图并标出“沿用上次”；不会改动原记录，也不计入平均、最高等统计。',
  },
];

const PALETTE_FIELDS = [
  { key: 'bg', label: '页面背景色' },
  { key: 'surface', label: '卡片底色' },
  { key: 'text', label: '主文字色' },
];

function AppearanceCollapse({ icon: Icon, title, summary, open, onToggle, children }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 bg-muted/35 px-3.5 py-2.5 text-left text-xs font-medium text-fg transition hover:bg-muted/60"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Icon size={14} className="shrink-0 text-accent" />
          <span className="truncate">{title}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-fg-3">
          {summary}
          <ChevronDown
            size={15}
            className={`shrink-0 text-fg-3 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>
      <div className="ui-collapse" data-open={open ? 'true' : 'false'} aria-hidden={!open}>
        <div className="ui-collapse-inner">
          <div className="border-t border-line p-3.5">{children}</div>
        </div>
      </div>
    </div>
  );
}

function HexColorControl({ label, value, fallbackHex, isCustom, onChange, onReset }) {
  const [text, setText] = useState(value || fallbackHex);

  useEffect(() => {
    setText(value || fallbackHex);
  }, [value, fallbackHex]);

  const commit = () => {
    const norm = normalizeHex(text);
    if (norm) {
      setText(norm);
      onChange(norm);
    } else {
      setText(value || fallbackHex);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface/60 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <label
          className="relative h-7 w-7 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-line shadow-xs"
          style={{ backgroundColor: value || fallbackHex }}
          title={`选择${label}`}
        >
          <input
            type="color"
            aria-label={`选择${label}`}
            value={value || fallbackHex}
            onChange={(e) => {
              const norm = normalizeHex(e.target.value);
              if (norm) {
                setText(norm);
                onChange(norm);
              }
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <div className="min-w-0">
          <div className="text-xs font-medium text-fg">{label}</div>
          <div className="text-[10px] text-fg-3">{isCustom ? '已自定义' : '跟随默认'}</div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <input
          type="text"
          aria-label={`${label} Hex 色值`}
          value={text}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            const norm = normalizeHex(v);
            if (norm) onChange(norm);
          }}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="field h-8 w-[88px] px-2 font-mono text-xs uppercase"
        />
        {onReset && (
          <Button
            variant="ghost"
            size="sm"
            disabled={!isCustom}
            onClick={onReset}
            className="h-8 px-2 text-[11px]"
          >
            还原
          </Button>
        )}
      </div>
    </div>
  );
}

function SubjectRow({ subject, affectedCount, canDelete, onUpdate, onRequestDelete }) {
  const [name, setName] = useState(subject.name);
  const [full, setFull] = useState(String(subject.fullMark));
  const [fullErr, setFullErr] = useState(false);

  useEffect(() => setName(subject.name), [subject.name]);
  useEffect(() => {
    setFull(String(subject.fullMark));
    setFullErr(false);
  }, [subject.fullMark]);

  const commitName = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(subject.name);
      return;
    }
    if (trimmed !== subject.name) onUpdate(subject.id, { name: trimmed });
  };

  const commitFull = () => {
    const n = Number(full.trim());
    if (!Number.isFinite(n) || n <= 0) {
      setFullErr(true);
      setFull(String(subject.fullMark));
      setTimeout(() => setFullErr(false), 1200);
      return;
    }
    setFullErr(false);
    if (n !== subject.fullMark) onUpdate(subject.id, { fullMark: n });
  };

  return (
    <div className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      {/* 科目名 + 满分（手机端第一行，电脑端左侧） */}
      <div className="flex items-center gap-2 sm:min-w-0 sm:flex-1">
        <label htmlFor={`subj-name-${subject.id}`} className="sr-only">
          科目名称
        </label>
        <input
          id={`subj-name-${subject.id}`}
          type="text"
          maxLength={20}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="field h-9 min-w-0 flex-1 font-medium sm:max-w-[140px]"
        />
        <label htmlFor={`subj-full-${subject.id}`} className="sr-only">
          {subject.name}默认满分
        </label>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="whitespace-nowrap text-xs text-fg-3">满分</span>
          <input
            id={`subj-full-${subject.id}`}
            type="text"
            inputMode="decimal"
            value={full}
            aria-invalid={fullErr}
            onChange={(e) => {
              setFull(e.target.value);
              const n = Number(e.target.value.trim());
              setFullErr(e.target.value.trim() !== '' && (!Number.isFinite(n) || n <= 0));
            }}
            onBlur={commitFull}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className={`field num h-9 w-[72px] shrink-0 text-center ${fullErr ? 'field-error' : ''}`}
          />
        </div>
      </div>

      {/* 赋分制开关 + 删除（手机端第二行两端对齐，电脑端右侧） */}
      <div className="flex items-center justify-between gap-3 sm:shrink-0 sm:justify-end">
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-xs text-fg-2">赋分制</span>
          <Switch
            checked={subject.scaled}
            onChange={(v) => onUpdate(subject.id, { scaled: v })}
            ariaLabel={`${subject.name}赋分制开关`}
          />
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={!canDelete}
          title={canDelete ? `删除${subject.name}（涉及 ${affectedCount} 场历史考试）` : '至少保留一个科目'}
          aria-label={`删除${subject.name}`}
          onClick={() => onRequestDelete(subject, affectedCount)}
          className="text-fg-3 hover:bg-danger/10 hover:text-danger"
        >
          <Trash2 size={15} />
        </Button>
      </div>
    </div>
  );
}

function TargetInput({ id, label, maxHint, value, onCommit }) {
  const [text, setText] = useState(isNum(value) ? String(value) : '');
  const [err, setErr] = useState(null);

  useEffect(() => {
    setText(isNum(value) ? String(value) : '');
    setErr(null);
  }, [value]);

  const handleBlur = () => {
    const t = text.trim();
    if (!t) {
      setErr(null);
      if (value != null) onCommit(null);
      return;
    }
    const n = Number(t);
    if (!Number.isFinite(n) || n < 0) {
      setErr('请输入 ≥0 的数字');
      return;
    }
    setErr(null);
    if (n !== value) onCommit(n);
  };

  return (
    <div>
      <label htmlFor={id} className="mb-1 flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-fg-2">{label}</span>
        <span className="num text-[11px] text-fg-3">{maxHint}</span>
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="留空不设参考线"
        value={text}
        aria-invalid={!!err}
        onChange={(e) => {
          setText(e.target.value);
          const t = e.target.value.trim();
          const n = Number(t);
          setErr(t !== '' && (!Number.isFinite(n) || n < 0) ? '请输入 ≥0 的数字' : null);
        }}
        onBlur={handleBlur}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className={`field num h-9 ${err ? 'field-error' : ''}`}
      />
      {err && <p className="mt-1 text-[11px] text-danger">{err}</p>}
    </div>
  );
}

export default function SettingsPage() {
  const subjects = useAppStore((s) => s.subjects);
  const exams = useAppStore((s) => s.exams);
  const settings = useAppStore((s) => s.settings);
  const meta = useAppStore((s) => s.meta);

  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const setAccent = useAppStore((s) => s.setAccent);
  const setCustomAccent = useAppStore((s) => s.setCustomAccent);
  const setCustomPaletteColor = useAppStore((s) => s.setCustomPaletteColor);
  const resetCustomPalette = useAppStore((s) => s.resetCustomPalette);
  const setAnimationSpeed = useAppStore((s) => s.setAnimationSpeed);
  const setPageTransition = useAppStore((s) => s.setPageTransition);
  const setDockMaterial = useAppStore((s) => s.setDockMaterial);
  const setMobileFilterDefault = useAppStore((s) => s.setMobileFilterDefault);
  const setAiTextAfterParse = useAppStore((s) => s.setAiTextAfterParse);
  const setAiAutoAddSubjects = useAppStore((s) => s.setAiAutoAddSubjects);
  const setRankMissingMode = useAppStore((s) => s.setRankMissingMode);
  const setTarget = useAppStore((s) => s.setTarget);
  const addSubject = useAppStore((s) => s.addSubject);
  const restoreBuiltinSubject = useAppStore((s) => s.restoreBuiltinSubject);
  const updateSubject = useAppStore((s) => s.updateSubject);
  const deleteSubject = useAppStore((s) => s.deleteSubject);
  const clearSampleExams = useAppStore((s) => s.clearSampleExams);
  const clearAllData = useAppStore((s) => s.clearAllData);
  const mergeBackup = useAppStore((s) => s.mergeBackup);
  const replaceAll = useAppStore((s) => s.replaceAll);

  const aiBaseUrl = useAiConfigStore((s) => s.baseUrl);
  const aiModel = useAiConfigStore((s) => s.model);
  const aiApiKey = useAiConfigStore((s) => s.apiKey);
  const setAiConfig = useAiConfigStore((s) => s.setAiConfig);
  const resetEndpointDefaults = useAiConfigStore((s) => s.resetEndpointDefaults);

  const toast = useUiStore((s) => s.toast);
  const settingsSection = useUiStore((s) => s.settingsSection);
  const clearSettingsSection = useUiStore((s) => s.clearSettingsSection);
  const theme = useTheme();

  // 跨页锚点定位（如从录入页「配置 AI」跳转并高亮此卡片）
  const aiConfigCardRef = useRef(null);
  const [aiConfigHighlight, setAiConfigHighlight] = useState(false);

  useEffect(() => {
    if (settingsSection !== 'ai-config') return undefined;

    let scrollTimer = 0;
    let raf1 = 0;
    let raf2 = 0;

    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        scrollTimer = setTimeout(() => {
          aiConfigCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setAiConfigHighlight(true);
          clearSettingsSection();
        }, 80);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(scrollTimer);
    };
  }, [settingsSection, clearSettingsSection]);

  useEffect(() => {
    if (!aiConfigHighlight) return undefined;
    const t = setTimeout(() => setAiConfigHighlight(false), 1800);
    return () => clearTimeout(t);
  }, [aiConfigHighlight]);

  // 外观折叠栏状态（纯临时 UI 状态，不写入 localStorage，默认全部收起）
  const [themeSectionOpen, setThemeSectionOpen] = useState(false);
  const [motionSectionOpen, setMotionSectionOpen] = useState(false);
  const [dockSectionOpen, setDockSectionOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const activeMode = theme.mode; // 'light' | 'dark'
  const activeModePalette = settings.customPalette?.[activeMode] ?? { bg: '', surface: '', text: '' };
  const hasModeCustomPalette = Boolean(activeModePalette.bg || activeModePalette.surface || activeModePalette.text);

  const currentSpeedObj = ANIMATION_SPEEDS.find((s) => s.key === settings.animationSpeed) ?? ANIMATION_SPEEDS[1];
  const currentPageTransition = settings.pageTransition || 'slide';
  const currentTransitionObj = PAGE_TRANSITIONS.find((t) => t.key === currentPageTransition) ?? PAGE_TRANSITIONS[0];
  const currentTransitionMs = getPageTransitionDuration(currentTransitionObj.key, currentSpeedObj.scale);
  const currentDockMaterial = settings.dockMaterial || 'liquid';
  const currentDockObj = DOCK_MATERIALS.find((m) => m.key === currentDockMaterial) ?? DOCK_MATERIALS[0];
  const currentMobileFilterDefault = settings.mobileFilterDefault || 'collapsed';
  const currentMobileFilterObj = MOBILE_FILTER_MODES.find((m) => m.key === currentMobileFilterDefault) ?? MOBILE_FILTER_MODES[0];
  const currentAiTextAfterParse = settings.aiTextAfterParse || 'clear';
  const currentAiTextAfterParseObj =
    AI_TEXT_AFTER_PARSE_MODES.find((m) => m.key === currentAiTextAfterParse) ?? AI_TEXT_AFTER_PARSE_MODES[0];
  const currentAiAutoAddSubjects = settings.aiAutoAddSubjects || 'auto';
  const currentAiAutoAddSubjectsObj =
    AI_AUTO_ADD_SUBJECT_MODES.find((m) => m.key === currentAiAutoAddSubjects) ?? AI_AUTO_ADD_SUBJECT_MODES[0];

  const activeAccentObj = ACCENTS.find((a) => a.key === settings.accent) ?? null;
  const accentSummaryLabel = settings.accent === 'custom' ? theme.accent : (activeAccentObj?.name ?? '钴蓝');
  const motionSummaryLabel = `${currentSpeedObj.scale.toFixed(1)}x · ${currentTransitionObj.label}`;

  // AI 配置交互状态
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState(null);

  // 新增科目表单
  const [newName, setNewName] = useState('');
  const [newFull, setNewFull] = useState('100');
  const [newScaled, setNewScaled] = useState(false);
  const [newErr, setNewErr] = useState('');

  // 二次确认对话框
  const [pendingDeleteSubj, setPendingDeleteSubj] = useState(null);
  const [confirmClearSample, setConfirmClearSample] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [pendingRestore, setPendingRestore] = useState(null);
  const [importMode, setImportMode] = useState('merge');

  const fileRef = useRef(null);

  const mergePreview = useMemo(() => {
    if (!pendingRestore) return null;
    return mergeBackupData({ subjects, exams, settings, meta }, pendingRestore.state).stats;
  }, [pendingRestore, subjects, exams, settings, meta]);

  const endpointIsDefault =
    aiBaseUrl.trim() === DEFAULT_AI_CONFIG.baseUrl && aiModel.trim() === DEFAULT_AI_CONFIG.model;

  const handleTestAi = async () => {
    setTestingAi(true);
    setAiTestResult(null);
    try {
      const res = await testAiConnection({ baseUrl: aiBaseUrl, model: aiModel, apiKey: aiApiKey });
      setAiTestResult({
        ok: true,
        message: `连接成功（${res.latencyMs}ms · 模型 ${res.model}）`,
      });
    } catch (err) {
      setAiTestResult({
        ok: false,
        message: err?.message || '连接测试失败，请检查配置。',
      });
    } finally {
      setTestingAi(false);
    }
  };

  const missingBuiltins = useMemo(
    () => DEFAULT_SUBJECTS.filter((d) => !subjects.some((s) => s.id === d.id)),
    [subjects],
  );

  const globalFullSum = useMemo(
    () => subjects.reduce((acc, s) => acc + (isNum(s.fullMark) ? s.fullMark : 0), 0),
    [subjects],
  );

  const sampleCount = useMemo(() => exams.filter((e) => e.isSample).length, [exams]);

  const handleAddSubject = (e) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setNewErr('请输入科目名称');
      return;
    }
    if (subjects.some((s) => s.name === trimmed)) {
      setNewErr('已存在同名科目');
      return;
    }
    const fm = Number(newFull.trim());
    if (!Number.isFinite(fm) || fm <= 0) {
      setNewErr('默认满分须为大于 0 的数字');
      return;
    }
    addSubject({ name: trimmed, fullMark: fm, scaled: newScaled });
    setNewName('');
    setNewFull('100');
    setNewScaled(false);
    setNewErr('');
    toast(`已添加科目「${trimmed}」`);
  };

  const handleExportCsv = async () => {
    try {
      const csv = buildCsv(exams, subjects);
      const res = await downloadText(`分迹成绩表-${todayStr()}.csv`, csv, 'text/csv;charset=utf-8');
      if (!res?.canceled) {
        toast(res?.native ? '已调起系统分享保存 CSV' : '已导出 CSV 表格');
      }
    } catch (err) {
      toast(err instanceof Error ? `导出失败：${err.message}` : '导出 CSV 失败', 'error');
    }
  };

  const handleExportJson = async () => {
    try {
      const backup = buildBackup({ subjects, exams, settings, meta });
      const res = await downloadText(`分迹备份-${todayStr()}.json`, JSON.stringify(backup, null, 2), 'application/json;charset=utf-8');
      if (!res?.canceled) {
        toast(res?.native ? '已调起系统分享保存 JSON 备份' : '已导出 JSON 备份');
      }
    } catch (err) {
      toast(err instanceof Error ? `导出失败：${err.message}` : '导出 JSON 失败', 'error');
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackup(text);
      setImportMode('merge');
      setPendingRestore({ ...parsed, filename: file.name });
    } catch (err) {
      toast(err instanceof Error ? err.message : '备份文件解析失败', 'error');
    }
  };

  return (
    <div className="space-y-4 md:space-y-5">
      <PageHeader title="设置" subtitle="外观主题、动画速度、科目满分、目标分数与数据备份" />

      {/* 1. 外观、主题配色与动画速度 */}
      <Card className="p-4 md:p-5">
        <SectionTitle
          icon={Palette}
          title="外观与主题配色"
          desc="内置 12 套预设印象色与自由调色盘，即时生效无闪烁；ECharts 图表将同步重绘。"
        />

        <div className="space-y-4">
          {/* 外观模式（常驻单行展示，不折叠） */}
          <div>
            <div className="mb-2 text-xs font-medium text-fg-2">外观模式</div>
            <Segmented value={settings.themeMode} onChange={setThemeMode} options={THEME_MODES} className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none" />
          </div>

          {/* 3 条统一风格独立折叠栏（默认全部收起） */}
          <div className="space-y-2.5">
            {/* 折叠栏 1：主题配色 */}
            <AppearanceCollapse
              icon={Palette}
              title="主题配色"
              summary={
                <>
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0 rounded-full border border-line"
                    style={{ backgroundColor: theme.accent }}
                  />
                  <span className="num text-fg-2">{accentSummaryLabel}</span>
                </>
              }
              open={themeSectionOpen}
              onToggle={() => setThemeSectionOpen((v) => !v)}
            >
              <div className="space-y-3.5">
                {/* ① 印象色（12 套预设）：6×2 纯色圆点网格 */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-fg-2">印象色（12 套预设）</span>
                    <span className="num whitespace-nowrap text-[11px] font-medium text-accent">
                      {settings.accent === 'custom' ? `自定义 · ${theme.accent}` : accentSummaryLabel}
                    </span>
                  </div>
                  <div
                    className="mx-auto mt-1.5 grid max-w-[360px] grid-cols-6 justify-items-center gap-x-2.5 gap-y-3 px-1.5 py-2"
                    role="group"
                    aria-label="12 套预设印象色"
                  >
                    {ACCENTS.map((a) => {
                      const active = settings.accent === a.key;
                      return (
                        <button
                          key={a.key}
                          type="button"
                          title={a.name}
                          aria-label={a.name}
                          aria-pressed={active}
                          onClick={() => setAccent(a.key)}
                          className={`flex h-9 w-9 items-center justify-center rounded-full border border-line/50 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                            active
                              ? 'scale-[1.04] ring-2 ring-accent ring-offset-2 ring-offset-surface'
                              : ''
                          }`}
                          style={{ backgroundColor: a.hex }}
                        >
                          {active && (
                            <Check
                              size={16}
                              strokeWidth={3}
                              style={{ color: getContrastText(a.hex) }}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ② 自定义印象色 */}
                <HexColorControl
                  label="自定义印象色"
                  value={settings.accent === 'custom' ? settings.customAccent : theme.accent}
                  fallbackHex="#3B82F6"
                  isCustom={settings.accent === 'custom'}
                  onChange={(hex) => setCustomAccent(hex)}
                  onReset={settings.accent === 'custom' ? () => setAccent('cobalt') : undefined}
                />

                {/* ③ 进阶自定义配色（二级子折叠栏，默认收起） */}
                <AppearanceCollapse
                  icon={Sliders}
                  title="进阶自定义配色（背景 / 卡片 / 文字）"
                  summary={hasModeCustomPalette ? <Badge tone="accent">已定制</Badge> : null}
                  open={advancedOpen}
                  onToggle={() => setAdvancedOpen((v) => !v)}
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-3">
                      <span>
                        当前编辑：<strong className="text-fg-2">{activeMode === 'dark' ? '暗色模式' : '亮色模式'}</strong>
                        （两种模式独立保存，次级文字与边框自动协调派生）
                      </span>
                      <button
                        type="button"
                        disabled={!hasModeCustomPalette}
                        onClick={() => {
                          resetCustomPalette(activeMode);
                          toast(`已恢复${activeMode === 'dark' ? '暗色' : '亮色'}模式默认配色`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-accent transition hover:bg-accent-soft disabled:opacity-35"
                      >
                        <RotateCcw size={11} />
                        恢复当前模式默认
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                      {PALETTE_FIELDS.map((f) => {
                        const rawVal = activeModePalette[f.key] || '';
                        return (
                          <HexColorControl
                            key={f.key}
                            label={f.label}
                            value={rawVal}
                            fallbackHex={BASE[activeMode][f.key]}
                            isCustom={!!rawVal}
                            onChange={(hex) => setCustomPaletteColor(activeMode, f.key, hex)}
                            onReset={() => setCustomPaletteColor(activeMode, f.key, '')}
                          />
                        );
                      })}
                    </div>
                  </div>
                </AppearanceCollapse>
              </div>
            </AppearanceCollapse>

            {/* 折叠栏 2：动画与切页 */}
            <AppearanceCollapse
              icon={ArrowLeftRight}
              title="动画与切页"
              summary={<span className="num text-fg-2">{motionSummaryLabel}</span>}
              open={motionSectionOpen}
              onToggle={() => setMotionSectionOpen((v) => !v)}
            >
              <div className="space-y-4">
                {/* 动画速度三档 */}
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
                      <Gauge size={14} className="text-accent" />
                      动画速度
                    </span>
                    <span className="num text-[11px] text-fg-3">{currentSpeedObj.desc}</span>
                  </div>
                  <Segmented
                    value={settings.animationSpeed || 'balanced'}
                    onChange={setAnimationSpeed}
                    options={ANIMATION_SPEEDS.map((s) => ({ value: s.key, label: s.label }))}
                    className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
                  />
                  <p className="num mt-1.5 text-[11px] text-fg-3">
                    参考手机系统动画缩放倍率：当前 {currentSpeedObj.scale}x（页面过渡 {currentTransitionMs}ms / 图表动画 {scaledMs(600, currentSpeedObj.scale)}ms）
                  </p>
                </div>

                {/* 页面切换动画 12 套预设（2 列 × 6 行网格） */}
                <div className="border-t border-line pt-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
                      <ArrowLeftRight size={14} className="text-accent" />
                      页面切换动画
                    </span>
                    <span className="num text-[11px] text-fg-3">
                      {currentTransitionObj.label} · {currentTransitionMs}ms
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="页面切换动画预设">
                    {PAGE_TRANSITIONS.map((t) => {
                      const active = currentPageTransition === t.key;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setPageTransition(t.key)}
                          className={`flex items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                            active
                              ? 'border-accent bg-accent-soft text-fg'
                              : 'border-line bg-surface text-fg-2 hover:bg-muted hover:text-fg'
                          }`}
                        >
                          <span className="truncate">{t.label}</span>
                          {active && <Check size={13} strokeWidth={2.6} className="shrink-0 text-accent" />}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] text-fg-3">{currentTransitionObj.desc}</p>
                </div>
              </div>
            </AppearanceCollapse>

            {/* 折叠栏 3：底栏材质 */}
            <AppearanceCollapse
              icon={Layers}
              title="底栏材质"
              summary={<span className="text-fg-2">{currentDockObj.label}</span>}
              open={dockSectionOpen}
              onToggle={() => setDockSectionOpen((v) => !v)}
            >
              <div>
                <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-fg-3">
                  <span>悬浮导航栏质感</span>
                  <span>仅手机 / 窄屏悬浮 Dock</span>
                </div>
                <Segmented
                  value={currentDockMaterial}
                  onChange={setDockMaterial}
                  options={DOCK_MATERIALS.map((m) => ({ value: m.key, label: m.label }))}
                  className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
                />
                <p className="mt-1.5 text-[11px] text-fg-3">{currentDockObj.desc}</p>
                {/* 材质对比预览条（手机与电脑双端均展示，直观呈现三档差异） */}
                <div className="relative mt-3 flex h-16 items-center justify-center overflow-hidden rounded-2xl border border-line bg-muted/40">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-65"
                    style={{
                      background: `radial-gradient(circle at 22% 50%, ${theme.accent}44, transparent 42%), radial-gradient(circle at 75% 50%, #F9731638, transparent 40%), repeating-linear-gradient(90deg, ${theme.border} 0 1px, transparent 1px 18px)`,
                    }}
                  />
                  <div
                    data-dock-material={currentDockMaterial}
                    className="dock-shell-bg relative flex h-[46px] w-fit items-center gap-1 px-1.5 py-1 text-[10.5px] font-medium text-fg-2"
                  >
                    <span className="flex h-full w-13 items-center justify-center rounded-full bg-black/7 text-accent dark:bg-white/12">分析</span>
                    <span className="flex h-full w-13 items-center justify-center rounded-full">总表</span>
                    <span className="dock-entry-btn mx-0.5 flex h-8 w-11 items-center justify-center rounded-full bg-accent text-on-accent">
                      <Plus size={15} strokeWidth={2.5} />
                    </span>
                    <span className="flex h-full w-13 items-center justify-center rounded-full">设置</span>
                  </div>
                </div>
              </div>
            </AppearanceCollapse>
          </div>

          {/* 首页筛选栏默认状态 */}
          <div className="border-t border-line pt-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
                <Filter size={14} className="text-accent" />
                首页筛选栏默认状态
              </span>
              <span className="text-[11px] text-fg-3">仅手机 / 窄屏成绩分析页</span>
            </div>
            <Segmented
              value={currentMobileFilterDefault}
              onChange={setMobileFilterDefault}
              options={MOBILE_FILTER_MODES.map((m) => ({ value: m.key, label: m.label }))}
              className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
            />
            <p className="mt-1.5 text-[11px] text-fg-3">{currentMobileFilterObj.desc}</p>
          </div>
        </div>
      </Card>

      {/* 2. 缺失排名处理策略 */}
      <Card className="p-4 md:p-5">
        <SectionTitle
          icon={AlertTriangle}
          title="缺失排名处理策略"
          desc="只影响未填或未公布班排 / 年排时趋势图的画法；缺失的分数始终自动跳过，绝不按 0 分计算。"
        />
        <div role="radiogroup" aria-label="缺失排名处理策略" className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {RANK_MODES.map((m) => {
            const active = settings.rankMissingMode === m.value;
            return (
              <label
                key={m.value}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                  active ? 'border-accent bg-accent-soft/55' : 'border-line bg-surface hover:bg-muted/40'
                }`}
              >
                <input
                  type="radio"
                  name="rankMissingMode"
                  value={m.value}
                  checked={active}
                  onChange={() => setRankMissingMode(m.value)}
                  className="mt-1 h-4 w-4 accent-[var(--accent-primary)]"
                />
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-fg">{m.title}</span>
                  <span className="mt-1 block text-xs leading-relaxed text-fg-2">{m.desc}</span>
                </span>
              </label>
            );
          })}
        </div>
      </Card>

      {/* 3. 科目与满分管理 */}
      <Card className="p-4 md:p-5">
        <SectionTitle
          icon={BookOpen}
          title="科目与满分管理"
          desc="修改全局满分不会覆盖历史考试已存的满分快照；赋分制开关全局生效（关闭时保留已录赋分但隐藏）；删除科目将同步清除所有历史考试中该科成绩。"
        />

        <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
          {subjects.map((s) => (
            <SubjectRow
              key={s.id}
              subject={s}
              affectedCount={exams.filter((e) => !!e.scores?.[s.id]).length}
              canDelete={subjects.length > 1}
              onUpdate={updateSubject}
              onRequestDelete={(subj, count) => setPendingDeleteSubj({ subj, count })}
            />
          ))}
        </div>

        {missingBuiltins.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line bg-muted/35 px-3.5 py-2.5">
            <span className="text-xs text-fg-3">一键恢复默认科目：</span>
            {missingBuiltins.map((d) => (
              <Button
                key={d.id}
                size="sm"
                variant="outline"
                onClick={() => {
                  restoreBuiltinSubject(d.id);
                  toast(`已恢复默认科目「${d.name}」`);
                }}
              >
                <RotateCcw size={12} />
                {d.name}
              </Button>
            ))}
          </div>
        )}

        {/* 新增自定义科目（手机两行整齐排布，电脑单行） */}
        <form onSubmit={handleAddSubject} noValidate className="mt-4 border-t border-line pt-4">
          <div className="mb-2 text-xs font-medium text-fg-2">新增自定义科目</div>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="flex items-center gap-2 sm:flex-none">
              <label htmlFor="new-subj-name" className="sr-only">
                新科目名称
              </label>
              <input
                id="new-subj-name"
                type="text"
                maxLength={20}
                placeholder="科目名，如 地理"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (newErr) setNewErr('');
                }}
                className="field h-9 min-w-0 flex-1 sm:w-36 sm:flex-none"
              />
              <label htmlFor="new-subj-full" className="sr-only">
                新科目默认满分
              </label>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="whitespace-nowrap text-xs text-fg-3">满分</span>
                <input
                  id="new-subj-full"
                  type="text"
                  inputMode="decimal"
                  value={newFull}
                  onChange={(e) => {
                    setNewFull(e.target.value);
                    if (newErr) setNewErr('');
                  }}
                  className="field num h-9 w-[72px] shrink-0 text-center"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 sm:justify-start">
              <div className="flex items-center gap-2">
                <span className="whitespace-nowrap text-xs text-fg-2">赋分制</span>
                <Switch checked={newScaled} onChange={setNewScaled} ariaLabel="新科目赋分制" />
              </div>
              <Button type="submit" variant="primary" size="sm" className="h-9 shrink-0">
                <Plus size={14} />
                添加科目
              </Button>
            </div>
          </div>
          {newErr && <p className="mt-1.5 text-xs text-danger">{newErr}</p>}
        </form>
      </Card>

      {/* 4. 目标分设置 */}
      <Card className="p-4 md:p-5">
        <SectionTitle
          icon={Target}
          title="目标分设置"
          desc="用于趋势图「目标分参考线」与雷达图「本次 vs 目标分」百分制叠加；排名指标下自动隐藏参考线。"
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          <TargetInput
            id="target-total"
            label="总分目标"
            maxHint={`全局满分和 ${fmtNum(globalFullSum)}`}
            value={settings.targets?.total}
            onCommit={(v) => setTarget('total', v)}
          />
          {subjects.map((s) => (
            <TargetInput
              key={s.id}
              id={`target-${s.id}`}
              label={s.name}
              maxHint={`/ ${fmtNum(s.fullMark)}`}
              value={settings.targets?.[s.id]}
              onCommit={(v) => setTarget(s.id, v)}
            />
          ))}
        </div>
      </Card>

      {/* 5. AI 智能填表配置 */}
      <div ref={aiConfigCardRef} id="settings-ai-config" className="scroll-mt-16">
        <Card
          className={`p-4 transition-all duration-500 md:p-5 ${
            aiConfigHighlight
              ? 'border-accent ring-2 ring-accent/50 shadow-[0_0_0_4px_var(--accent-soft)]'
              : ''
          }`}
        >
        <SectionTitle
          icon={Bot}
          title="AI 智能填表配置"
          desc="采用通用 OpenAI 兼容协议，默认适配 DeepSeek 官方接口；配置独立保存在本机浏览器，导出 JSON 备份时强制剔除 API Key。"
          right={
            !endpointIsDefault && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  resetEndpointDefaults();
                  setAiTestResult(null);
                  toast('已恢复默认接口地址与模型名');
                }}
              >
                <RotateCcw size={13} />
                恢复默认
              </Button>
            )
          }
        />

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <div>
            <label htmlFor="ai-base-url" className="mb-1.5 block text-xs font-medium text-fg-2">
              API Base URL
            </label>
            <input
              id="ai-base-url"
              name="aiBaseUrl"
              type="text"
              autoComplete="off"
              spellCheck={false}
              placeholder={DEFAULT_AI_CONFIG.baseUrl}
              value={aiBaseUrl}
              onChange={(e) => {
                setAiConfig({ baseUrl: e.target.value });
                if (aiTestResult) setAiTestResult(null);
              }}
              className="field font-mono text-xs md:text-[13px]"
            />
            <p className="mt-1 truncate text-[11px] text-fg-3">
              实际请求：{normalizeBaseUrl(aiBaseUrl)}
            </p>
          </div>

          <div>
            <label htmlFor="ai-model" className="mb-1.5 block text-xs font-medium text-fg-2">
              模型名称
            </label>
            <input
              id="ai-model"
              name="aiModel"
              type="text"
              autoComplete="off"
              spellCheck={false}
              placeholder={DEFAULT_AI_CONFIG.model}
              value={aiModel}
              onChange={(e) => {
                setAiConfig({ model: e.target.value });
                if (aiTestResult) setAiTestResult(null);
              }}
              className="field font-mono text-xs md:text-[13px]"
            />
            <p className="mt-1 text-[11px] text-fg-3">默认 deepseek-chat，也可填入中转站支持的模型名。</p>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="ai-api-key" className="mb-1.5 block text-xs font-medium text-fg-2">
              API Key
            </label>
            <div className="relative">
              <input
                id="ai-api-key"
                name="aiApiKey"
                type={showApiKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                placeholder="sk-..."
                value={aiApiKey}
                onChange={(e) => {
                  setAiConfig({ apiKey: e.target.value });
                  if (aiTestResult) setAiTestResult(null);
                }}
                className="field pr-11 font-mono text-xs md:text-[13px]"
              />
              <button
                type="button"
                aria-pressed={showApiKey}
                aria-label={showApiKey ? '隐藏 API Key' : '显示 API Key'}
                title={showApiKey ? '隐藏 API Key' : '显示 API Key'}
                onClick={() => setShowApiKey((v) => !v)}
                className="absolute inset-y-0 right-1 my-auto flex h-8 w-8 items-center justify-center rounded-lg text-fg-3 transition hover:bg-muted hover:text-fg"
              >
                {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <p className="mt-1 flex items-center gap-1 text-[11px] text-fg-3">
              <ShieldCheck size={12} className="shrink-0 text-success" />
              密钥仅保存在当前设备 localStorage，导出备份或完全覆盖恢复均不会泄露或清空此密钥。
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <Button variant="outline" size="sm" disabled={testingAi} onClick={handleTestAi}>
            {testingAi ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                正在测试连接…
              </>
            ) : (
              <>
                <Plug size={14} />
                测试连接
              </>
            )}
          </Button>
          {aiTestResult && (
            <div
              role="status"
              className={`min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                aiTestResult.ok
                  ? 'border-success/30 bg-success/10 text-success'
                  : 'border-danger/30 bg-danger/8 text-danger'
              }`}
            >
              {aiTestResult.message}
            </div>
          )}
        </div>

        {/* AI 识别行为开关（样式与「首页筛选栏默认状态」保持一致） */}
        <div className="mt-4 space-y-4 border-t border-line pt-4">
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
                <RotateCcw size={14} className="text-accent" />
                AI 解析后文本处理
              </span>
              <span className="text-[11px] text-fg-3">录入页 AI 一键填表</span>
            </div>
            <Segmented
              value={currentAiTextAfterParse}
              onChange={setAiTextAfterParse}
              options={AI_TEXT_AFTER_PARSE_MODES.map((m) => ({ value: m.key, label: m.label }))}
              className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
            />
            <p className="mt-1.5 text-[11px] text-fg-3">{currentAiTextAfterParseObj.desc}</p>
          </div>

          <div className="border-t border-line pt-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
                <BookOpen size={14} className="text-accent" />
                自动添加缺失科目
              </span>
              <span className="text-[11px] text-fg-3">同步写入「科目与满分管理」</span>
            </div>
            <Segmented
              value={currentAiAutoAddSubjects}
              onChange={setAiAutoAddSubjects}
              options={AI_AUTO_ADD_SUBJECT_MODES.map((m) => ({ value: m.key, label: m.label }))}
              className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
            />
            <p className="mt-1.5 text-[11px] text-fg-3">{currentAiAutoAddSubjectsObj.desc}</p>
          </div>
        </div>
        </Card>
      </div>

      {/* 6. 数据导出、恢复与清理 */}
      <Card className="p-4 md:p-5">
        <SectionTitle
          icon={Database}
          title="数据导出、备份与清理"
          desc="导出 JSON 备份时已强制剔除 API Key 防泄露；导入支持多设备「智能合并」（自动对齐同名科目与按 updatedAt 更新）或保留本机密钥「完全覆盖」。"
        />

        <div className="flex flex-wrap gap-2.5">
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <FileSpreadsheet size={15} />
            导出 CSV 表格
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportJson}>
            <FileJson size={15} />
            导出 JSON 备份
          </Button>
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload size={15} />
            导入 JSON 备份
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>

        {/* 仅在旧版本遗留了示例数据时才显示清理按钮 */}
        {sampleCount > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-fg-2">
                <span>旧版示例数据清理</span>
                <Badge>{sampleCount} 条示例</Badge>
              </div>
              <p className="mt-0.5 text-[11px] text-fg-3">仅删除旧版预置的测试考试，你手动录入的考试与科目设置不受影响。</p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmClearSample(true)}
            >
              清空示例数据 ({sampleCount})
            </Button>
          </div>
        )}

        {/* 危险区 */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger/5 p-3.5">
          <div>
            <div className="text-xs font-semibold text-danger">危险操作 · 清空全部数据</div>
            <p className="mt-0.5 text-[11px] text-fg-2">
              删除所有考试记录并将科目、目标分重置为初始默认值（保留当前外观主题、配色与动画速度）。
            </p>
          </div>
          <Button variant="danger-soft" size="sm" onClick={() => setConfirmClearAll(true)}>
            <Trash2 size={14} />
            清空全部数据
          </Button>
        </div>
      </Card>

      {/* 删除科目二次确认 */}
      <ConfirmDialog
        open={!!pendingDeleteSubj}
        danger
        title={`彻底删除科目「${pendingDeleteSubj?.subj.name ?? ''}」？`}
        message={
          pendingDeleteSubj ? (
            <div className="space-y-1.5">
              <p>
                此操作将同时清除 <strong className="text-fg">{pendingDeleteSubj.count}</strong>{' '}
                场历史考试中「{pendingDeleteSubj.subj.name}」的成绩，历史考试总分会相应重算且无法撤销。
              </p>
              <p className="text-xs text-fg-3">
                若为默认内置科目，后续可在设置页一键恢复科目定义（但已清除的历史分数无法自动找回）。
              </p>
            </div>
          ) : null
        }
        confirmText="确认彻底删除"
        onConfirm={() => {
          const name = pendingDeleteSubj.subj.name;
          deleteSubject(pendingDeleteSubj.subj.id);
          setPendingDeleteSubj(null);
          toast(`已彻底删除科目「${name}」`);
        }}
        onCancel={() => setPendingDeleteSubj(null)}
      />

      {/* 清空示例数据确认 */}
      <ConfirmDialog
        open={confirmClearSample}
        title="清空旧版示例数据？"
        message={`将移除 ${sampleCount} 条旧版预置示例考试，保留你自己录入的所有考试记录和科目设置。`}
        confirmText="确认清空示例"
        onConfirm={() => {
          const n = clearSampleExams();
          setConfirmClearSample(false);
          toast(`已清空 ${n} 条示例数据`);
        }}
        onCancel={() => setConfirmClearSample(false)}
      />

      {/* 清空全部数据确认 */}
      <ConfirmDialog
        open={confirmClearAll}
        danger
        title="确认清空全部本地数据？"
        message="这将删除全部考试记录并重置科目与目标分，建议先导出 JSON 备份。此操作无法撤销！"
        confirmText="确认全部清空"
        onConfirm={() => {
          clearAllData();
          setConfirmClearAll(false);
          toast('已清空全部数据并重置默认值');
        }}
        onCancel={() => setConfirmClearAll(false)}
      />

      {/* 导入 JSON 备份（智能合并 / 完全覆盖） */}
      <Modal
        open={!!pendingRestore}
        onClose={() => setPendingRestore(null)}
        title="导入 JSON 备份"
        maxWidth="md:max-w-lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingRestore(null)}>
              取消
            </Button>
            <Button
              variant={importMode === 'overwrite' ? 'danger' : 'primary'}
              onClick={() => {
                if (!pendingRestore) return;
                if (importMode === 'merge') {
                  const st = mergeBackup(pendingRestore.state);
                  const parts = [];
                  if (st.addedExams) parts.push(`新增 ${st.addedExams} 场`);
                  if (st.updatedExams) parts.push(`更新 ${st.updatedExams} 场`);
                  if (st.alignedSubjects) parts.push(`对齐同名科目 ${st.alignedSubjects} 个`);
                  if (st.addedSubjects) parts.push(`新增科目 ${st.addedSubjects} 个`);
                  toast(parts.length ? `合并完成：${parts.join('，')}` : '合并完成，本地数据已是最新版本');
                } else {
                  replaceAll(pendingRestore.state);
                  toast('已覆盖恢复备份数据（本机 AI API Key 已保留）');
                }
                setPendingRestore(null);
              }}
            >
              {importMode === 'merge' ? '开始智能合并' : '确认完全覆盖'}
            </Button>
          </>
        }
      >
        {pendingRestore && (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-muted/40 p-3 text-xs">
              <div className="truncate font-medium text-fg">{pendingRestore.filename}</div>
              <div className="num mt-1 text-fg-3">
                内含 {pendingRestore.summary.exams} 场考试 · {pendingRestore.summary.subjects} 个科目
                {pendingRestore.summary.exportedAt
                  ? ` · 导出于 ${pendingRestore.summary.exportedAt.slice(0, 16).replace('T', ' ')}`
                  : ''}
              </div>
            </div>

            <div role="radiogroup" aria-label="选择导入方式" className="space-y-2.5">
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                  importMode === 'merge'
                    ? 'border-accent bg-accent-soft/55'
                    : 'border-line bg-surface hover:bg-muted/40'
                }`}
              >
                <input
                  type="radio"
                  name="backupImportMode"
                  value="merge"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                  className="mt-1 h-4 w-4 accent-[var(--accent-primary)]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-fg">
                    <GitMerge size={14} className="text-accent" />
                    <span>智能合并</span>
                    <Badge tone="accent">推荐</Badge>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-fg-2">
                    科目按固定 ID 与同名自建科目自动对齐并重映射分数键（防止重复科目）；考试按 id 与 updatedAt 自动补缺并保留较新一版。
                  </p>
                  {mergePreview && (
                    <div className="num mt-2 flex flex-wrap gap-1.5">
                      <Badge tone="success">新增 {mergePreview.addedExams} 场</Badge>
                      <Badge tone="accent">更新 {mergePreview.updatedExams} 场</Badge>
                      <Badge>保留本地 {mergePreview.keptLocalExams} 场</Badge>
                      {mergePreview.alignedSubjects > 0 && (
                        <Badge tone="warning">对齐同名科目 {mergePreview.alignedSubjects} 个</Badge>
                      )}
                      {mergePreview.addedSubjects > 0 && (
                        <Badge>新增科目 {mergePreview.addedSubjects} 个</Badge>
                      )}
                    </div>
                  )}
                </div>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                  importMode === 'overwrite'
                    ? 'border-danger/60 bg-danger/5'
                    : 'border-line bg-surface hover:bg-muted/40'
                }`}
              >
                <input
                  type="radio"
                  name="backupImportMode"
                  value="overwrite"
                  checked={importMode === 'overwrite'}
                  onChange={() => setImportMode('overwrite')}
                  className="mt-1 h-4 w-4 accent-[var(--danger)]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold text-fg">
                    <RefreshCw size={14} className="text-danger" />
                    <span>完全覆盖</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-fg-2">
                    清空当前本地成绩、科目与常规设置并替换为备份文件；
                    <strong className="text-fg">本机已填好的 AI API Key 将严格保留，不会被清空。</strong>
                  </p>
                </div>
              </label>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
