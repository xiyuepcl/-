import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Clock,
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
  Minimize2,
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
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { DEFAULT_AI_CONFIG, useAiConfigStore } from '../../store/aiConfigStore';
import { useUiStore } from '../../store/uiStore';
import {
  AI_AUTO_ADD_SUBJECT_MODES,
  AI_TEXT_AFTER_PARSE_MODES,
  CARD_COLLAPSE_MODES,
  CARD_COLLAPSE_TIMEOUTS,
  DEFAULT_CARD_COLLAPSE_MODE,
  DEFAULT_CARD_COLLAPSE_TIMEOUT,
  DEFAULT_PAGE_TRANSITION,
  DEFAULT_REFRESH_RATE_MODE,
  DEFAULT_SCROLL_RESET_MODE,
  DEFAULT_SCROLL_RESET_TIMEOUT,
  DEFAULT_SUBJECTS,
  DOCK_MATERIALS,
  MOBILE_FILTER_MODES,
  PAGE_TRANSITIONS,
  SCROLL_RESET_MODES,
  SCROLL_RESET_TIMEOUTS,
  getPageTransitionDuration,
} from '../../store/defaults';
import { ACCENTS, BASE, getContrastText, normalizeHex } from '../../theme/palette';
import { ANIMATION_SPEEDS, scaledMs } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { buildCsv } from '../../lib/csv';
import { buildBackup, mergeBackupData, parseBackup } from '../../lib/backup';
import { buildDropletDisplacementMap, supportsSvgBackdropFilter } from '../../lib/dropletDisplacement';
import { formatBaseUrlPreview, normalizeApiKey, testAiConnection } from '../../lib/aiClient';
import {
  applyNativeRefreshRateMode,
  buildRefreshRateOptions,
  getDisplayInfo,
  measureFpsOnce,
  resolveRefreshRateFallback,
} from '../../lib/displayRefresh';
import { downloadText } from '../../lib/download';
import { todayStr } from '../../lib/id';
import { fmtNum } from '../../lib/format';
import { isNum } from '../../lib/scoring';
import { usePageActive } from '../../components/layout/PageTransitionViewport';
import { Card, PageHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Segmented } from '../../components/ui/Segmented';
import { Switch } from '../../components/ui/Switch';
import { Badge } from '../../components/ui/Badge';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';

const THEME_MODES = [
  { value: 'light', label: '亮色模式', short: '亮色', icon: <Sun size={14} /> },
  { value: 'dark', label: '暗色模式', short: '暗色', icon: <Moon size={14} /> },
  { value: 'system', label: '跟随系统', short: '跟随系统', icon: <Monitor size={14} /> },
];

const APPEARANCE_TABS = [
  { value: 'theme', label: '主题配色' },
  { value: 'motion', label: '动效与帧率' },
  { value: 'interaction', label: '交互习惯' },
];

const SUBJECT_TABS = [
  { value: 'list', label: '科目与满分' },
  { value: 'targets', label: '目标分设置' },
  { value: 'rank', label: '排名策略' },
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

/** 设置页底栏材质实时迷你预览条（选中 ios-liquid 时内置轻量 SVG 折射滤镜，直观看见周圈弯折） */
function DockMaterialPreview({ material, accentHex, borderHex }) {
  const canSvg = useMemo(() => supportsSvgBackdropFilter(), []);
  const previewMapUrl = useMemo(() => {
    if (material !== 'ios-liquid' || !canSvg) return '';
    return buildDropletDisplacementMap(242, 50, 10);
  }, [material, canSvg]);

  const useIosSvg = material === 'ios-liquid' && Boolean(previewMapUrl) && canSvg;

  return (
    <div className="relative mt-2.5 flex h-[76px] items-center justify-center overflow-hidden rounded-2xl border border-line bg-muted/40">
      {useIosSvg && (
        <svg
          aria-hidden="true"
          width="0"
          height="0"
          className="pointer-events-none fixed left-0 top-0 h-0 w-0 overflow-hidden"
        >
          <defs>
            <filter
              id="settings-ios-shell-refract"
              x="0"
              y="0"
              width="242"
              height="50"
              filterUnits="userSpaceOnUse"
              primitiveUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur
                in="SourceGraphic"
                stdDeviation="1.0"
                edgeMode="duplicate"
                result="pSoft"
              />
              <feColorMatrix in="pSoft" type="saturate" values="1.4" result="pVivid" />
              <feImage
                href={previewMapUrl}
                x="0"
                y="0"
                width="242"
                height="50"
                preserveAspectRatio="none"
                result="pMap"
              />
              <feDisplacementMap
                in="pVivid"
                in2="pMap"
                scale="9.5"
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
        </svg>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-80"
        style={{
          background: `radial-gradient(circle at 18% 45%, ${accentHex}5e, transparent 42%), radial-gradient(circle at 80% 55%, #F973164d, transparent 40%), linear-gradient(90deg, transparent 0%, ${accentHex}1c 50%, transparent 100%), repeating-linear-gradient(90deg, ${borderHex} 0 1px, transparent 1px 16px)`,
        }}
      />
      <div
        data-dock-material={material}
        className="dock-shell-bg relative flex h-[50px] w-[242px] items-center gap-1 px-1.5 py-1 text-[10.5px] font-semibold text-fg/85"
        style={
          useIosSvg
            ? { WebkitBackdropFilter: 'none', backdropFilter: 'url(#settings-ios-shell-refract)' }
            : undefined
        }
      >
        <span
          className={`relative flex h-[40px] w-[56px] shrink-0 items-center justify-center rounded-full text-accent ${
            material === 'liquid'
              ? 'border border-white/85 bg-white/10 shadow-[inset_0_1px_1.5px_rgba(255,255,255,0.9),inset_2px_0_3px_-1px_rgba(56,189,248,0.45),inset_-2px_0_3px_-1px_rgba(251,146,60,0.38),0_4px_12px_-3px_rgba(15,23,42,0.22)] dark:border-white/45 dark:bg-white/[0.04]'
              : material === 'ios-liquid'
                ? 'border border-white/80 bg-white/55 shadow-[inset_0_1px_1.2px_rgba(255,255,255,0.94),0_2px_8px_-2px_rgba(15,23,42,0.14)] dark:border-white/25 dark:bg-white/16'
                : material === 'blur'
                  ? 'border border-white/65 bg-white/25 shadow-[inset_0_1px_1px_rgba(255,255,255,0.7)] dark:border-white/25 dark:bg-white/12'
                  : 'bg-black/7 dark:bg-white/12'
          }`}
        >
          分析
        </span>
        <span className="flex h-[40px] w-[56px] shrink-0 items-center justify-center rounded-full">总表</span>
        <span className="dock-entry-btn mx-0.5 flex h-[34px] w-[46px] shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
          <Plus size={16} strokeWidth={2.7} />
        </span>
        <span className="flex h-[40px] w-[56px] shrink-0 items-center justify-center rounded-full">设置</span>
      </div>
    </div>
  );
}

/** 第一层：整卡可折叠（grid-template-rows: 0fr -> 1fr + opacity，预留安全内边距不裁剪阴影/描边） */
function SettingsAccordionCard({
  id,
  cardRef,
  icon: Icon,
  title,
  summary,
  open,
  onToggle,
  highlight = false,
  children,
}) {
  const [everOpened, setEverOpened] = useState(open);
  useEffect(() => {
    if (open && !everOpened) setEverOpened(true);
  }, [open, everOpened]);
  const shouldMountBody = open || everOpened;

  return (
    <div ref={cardRef} id={id} className="scroll-mt-16">
      <Card
        className={`transition-[border-color,box-shadow] duration-300 ${
          highlight
            ? 'border-accent ring-2 ring-accent/50 shadow-[0_0_0_4px_var(--accent-soft)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className={`flex w-full items-center justify-between gap-2.5 px-4 py-3.5 text-left transition-colors hover:bg-muted/35 md:px-5 ${
            open ? 'rounded-t-2xl' : 'rounded-2xl'
          }`}
        >
          <span className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Icon size={15} />
            </span>
            <span className="text-[14.5px] font-semibold text-fg">{title}</span>
          </span>
          <span className="flex min-w-0 items-center justify-end gap-1.5">
            {summary && (
              <span className="truncate text-right text-[11px] font-medium text-fg-3">
                {summary}
              </span>
            )}
            <ChevronDown
              size={16}
              className={`ui-collapse-chevron shrink-0 text-fg-3 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        <div className="ui-collapse" data-open={open ? 'true' : 'false'} aria-hidden={!open} inert={!open}>
          <div className="ui-collapse-inner">
            <div className="border-t border-line px-4 pb-4 pt-3.5 md:px-5 md:pb-5">
              {shouldMountBody ? children : null}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/** 第二层 A：长卡内部固定动效分段 Tab（弹簧滑块 + 18px 方向轻滑淡入 + 丝滑高度跟移，不随切页动效/速度变化） */
function CardTabbedSection({ value, onChange, tabs, ariaLabel, cardOpen, children }) {
  const activeIdx = Math.max(
    0,
    tabs.findIndex((t) => t.value === value),
  );

  const stageRef = useRef(null);
  const innerRef = useRef(null);
  const pendingTxRef = useRef(null);
  const heightTimerRef = useRef(0);
  const seqRef = useRef(0);
  const [animState, setAnimState] = useState({ dir: null, seq: 0 });

  const clearHeightStyles = () => {
    if (heightTimerRef.current) {
      window.clearTimeout(heightTimerRef.current);
      heightTimerRef.current = 0;
    }
    const stageEl = stageRef.current;
    if (stageEl) {
      stageEl.style.transition = '';
      stageEl.style.height = '';
      stageEl.style.overflow = '';
    }
  };

  const handleSelect = (nextVal) => {
    if (nextVal === value) return;
    const nextIdx = tabs.findIndex((t) => t.value === nextVal);
    if (nextIdx < 0) return;

    const fromH = stageRef.current?.getBoundingClientRect().height || 0;
    const dir = nextIdx > activeIdx ? 'fwd' : 'bwd';
    const seq = ++seqRef.current;
    pendingTxRef.current = { fromH, dir, seq };
    setAnimState({ dir, seq });
    onChange(nextVal);
  };

  useLayoutEffect(() => {
    const tx = pendingTxRef.current;
    if (!tx) return;
    pendingTxRef.current = null;

    const stageEl = stageRef.current;
    const innerEl = innerRef.current;
    if (!stageEl || !innerEl || prefersReducedMotion()) {
      clearHeightStyles();
      return;
    }

    if (heightTimerRef.current) {
      window.clearTimeout(heightTimerRef.current);
      heightTimerRef.current = 0;
    }

    stageEl.style.transition = 'none';
    stageEl.style.height = 'auto';
    const toH = innerEl.getBoundingClientRect().height;

    if (tx.fromH > 0 && toH > 0 && Math.abs(toH - tx.fromH) >= 1) {
      stageEl.style.height = `${tx.fromH.toFixed(2)}px`;
      stageEl.style.overflow = 'hidden';
      // 强制锁定起始高度后再写入目标高度过渡
      void stageEl.offsetHeight;
      stageEl.style.transition = 'height 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      stageEl.style.height = `${toH.toFixed(2)}px`;

      heightTimerRef.current = window.setTimeout(() => {
        if (seqRef.current === tx.seq) {
          clearHeightStyles();
        }
      }, 260);
    } else {
      clearHeightStyles();
    }
  }, [value]);

  useEffect(() => {
    if (!cardOpen) {
      pendingTxRef.current = null;
      seqRef.current += 1;
      clearHeightStyles();
      setAnimState({ dir: null, seq: 0 });
    }
  }, [cardOpen]);

  useEffect(() => {
    return () => {
      if (heightTimerRef.current) {
        window.clearTimeout(heightTimerRef.current);
        heightTimerRef.current = 0;
      }
    };
  }, []);

  const handleStageTransitionEnd = (e) => {
    if (e.target !== stageRef.current || e.propertyName !== 'height') return;
    clearHeightStyles();
  };

  return (
    <div className="space-y-4">
      <div
        data-no-swipe="true"
        onTouchStart={(e) => e.stopPropagation()}
        className="rounded-xl bg-muted/75 p-1"
      >
        <div
          role="tablist"
          aria-label={ariaLabel}
          className="relative grid"
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
        >
          <span
            aria-hidden="true"
            data-card-tab-pill="true"
            className="card-tab-pill pointer-events-none absolute inset-y-0 left-0 rounded-lg border border-line bg-surface shadow-xs"
            style={{
              width: `calc(100% / ${tabs.length})`,
              transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
            }}
          />
          {tabs.map((tab) => {
            const active = value === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelect(tab.value)}
                className={`relative z-10 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium transition-colors duration-200 ${
                  active ? 'text-fg' : 'text-fg-2 hover:text-fg'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        ref={stageRef}
        data-card-tab-stage="true"
        onTransitionEnd={handleStageTransitionEnd}
        className="-mx-2 px-2"
      >
        <div ref={innerRef}>
          <div
            key={value}
            data-card-tab-panel={value}
            data-card-tab-dir={animState.dir || undefined}
            className={
              animState.dir === 'fwd'
                ? 'card-tab-panel-fwd'
                : animState.dir === 'bwd'
                  ? 'card-tab-panel-bwd'
                  : ''
            }
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget && e.animationName.startsWith('card-tab-in-')) {
                setAnimState((curr) => (curr.dir ? { ...curr, dir: null } : curr));
              }
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/** 第二层 B：卡内轻量折叠条（仅用于非 Tab 卡片的低频选项或危险操作，严禁三层套娃） */
function InlineCollapse({ icon: Icon, title, summary, open, onToggle, danger = false, children }) {
  return (
    <div
      className={`overflow-hidden rounded-xl border ${
        danger ? 'border-danger/25 bg-danger/[0.03]' : 'border-line bg-muted/20'
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium transition ${
          danger ? 'text-danger hover:bg-danger/8' : 'text-fg hover:bg-muted/45'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Icon size={14} className={`shrink-0 ${danger ? 'text-danger' : 'text-accent'}`} />
          <span className="truncate">{title}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-fg-3">
          {summary}
          <ChevronDown
            size={15}
            className={`ui-collapse-chevron shrink-0 transition-transform duration-200 ${danger ? 'text-danger/70' : 'text-fg-3'} ${
              open ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>
      <div className="ui-collapse" data-open={open ? 'true' : 'false'} aria-hidden={!open} inert={!open}>
        <div className="ui-collapse-inner">
          <div className={`border-t px-3.5 pb-3.5 pt-3 ${danger ? 'border-danger/20' : 'border-line'}`}>
            {children}
          </div>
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

function SubjectRow({ subject, allSubjects, affectedCount, canDelete, onUpdate, onRequestDelete, onDuplicateName }) {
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
    if (trimmed !== subject.name) {
      if (allSubjects.some((s) => s.id !== subject.id && s.name.trim() === trimmed)) {
        setName(subject.name);
        onDuplicateName?.(trimmed);
        return;
      }
      onUpdate(subject.id, { name: trimmed });
    }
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
  const setScrollResetMode = useAppStore((s) => s.setScrollResetMode);
  const setScrollResetTimeoutSec = useAppStore((s) => s.setScrollResetTimeoutSec);
  const setCardCollapseMode = useAppStore((s) => s.setCardCollapseMode);
  const setCardCollapseTimeoutSec = useAppStore((s) => s.setCardCollapseTimeoutSec);
  const setDockMaterial = useAppStore((s) => s.setDockMaterial);
  const setRefreshRateMode = useAppStore((s) => s.setRefreshRateMode);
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
  const isPageActive = usePageActive();

  // 两层结构状态（临时 UI 状态，不写入 localStorage；所有顶层卡片默认收起）
  const [openCards, setOpenCards] = useState({
    appearance: false,
    subjects: false,
    ai: false,
    data: false,
  });
  const [appearanceTab, setAppearanceTab] = useState('theme');
  const [subjectTab, setSubjectTab] = useState('list');
  const [aiAdvancedOpen, setAiAdvancedOpen] = useState(false);
  const [dataDangerOpen, setDataDangerOpen] = useState(false);

  const toggleCard = (key) => setOpenCards((prev) => ({ ...prev, [key]: !prev[key] }));

  // 响应「卡片自动收纳」：统一收纳顶层 4 大卡与卡内折叠条，保留内部 Tab 选中态
  useEffect(() => {
    const onCollapse = (e) => {
      if (e?.detail?.page !== 'settings') return;
      const preserveAi = Boolean(e?.detail?.preserveAiCard);
      setOpenCards((prev) => {
        if (!prev.appearance && !prev.subjects && prev.ai === preserveAi && !prev.data) {
          return prev;
        }
        return {
          appearance: false,
          subjects: false,
          ai: preserveAi,
          data: false,
        };
      });
      setAiAdvancedOpen((prev) => (prev ? false : prev));
      setDataDangerOpen((prev) => (prev ? false : prev));
    };
    window.addEventListener('scoretrail:card-collapse', onCollapse);
    return () => window.removeEventListener('scoretrail:card-collapse', onCollapse);
  }, []);

  // 跨页锚点定位（从录入页「配置 AI」跳转：自动展开「AI 与导入」卡片并等待切页动画结束精准滚动高亮）
  const aiConfigCardRef = useRef(null);
  const [aiConfigHighlight, setAiConfigHighlight] = useState(false);

  useEffect(() => {
    if (settingsSection !== 'ai-config') return undefined;

    setOpenCards((prev) => (prev.ai ? prev : { ...prev, ai: true }));
    let settled = false;
    let fallbackTimer = 0;
    let innerTimer = 0;
    let raf1 = 0;
    let raf2 = 0;

    const doScroll = () => {
      if (settled) return;
      settled = true;
      window.removeEventListener('scoretrail:page-transition-end', doScroll);
      if (fallbackTimer) clearTimeout(fallbackTimer);

      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          innerTimer = setTimeout(() => {
            const cardEl = aiConfigCardRef.current;
            const scroller = cardEl?.closest('[data-pane-scroll]');
            if (cardEl && scroller) {
              const sRect = scroller.getBoundingClientRect();
              const cRect = cardEl.getBoundingClientRect();
              const targetTop = Math.max(
                0,
                scroller.scrollTop + (cRect.top - sRect.top) - Math.max(16, (sRect.height - cRect.height) / 2),
              );
              scroller.scrollTo({ top: targetTop, behavior: 'smooth' });
            }
            setAiConfigHighlight(true);
            clearSettingsSection();
          }, 230);
        });
      });
    };

    const lock = useUiStore.getState().transitionLock;
    if (lock === 'click') {
      window.addEventListener('scoretrail:page-transition-end', doScroll, { once: true });
      fallbackTimer = setTimeout(doScroll, 700);
    } else {
      doScroll();
    }

    return () => {
      settled = true;
      window.removeEventListener('scoretrail:page-transition-end', doScroll);
      clearTimeout(fallbackTimer);
      clearTimeout(innerTimer);
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [settingsSection, clearSettingsSection]);

  useEffect(() => {
    if (!aiConfigHighlight) return undefined;
    const t = setTimeout(() => setAiConfigHighlight(false), 1800);
    return () => clearTimeout(t);
  }, [aiConfigHighlight]);

  const activeMode = theme.mode; // 'light' | 'dark'
  const activeModePalette = settings.customPalette?.[activeMode] ?? { bg: '', surface: '', text: '' };
  const hasModeCustomPalette = Boolean(activeModePalette.bg || activeModePalette.surface || activeModePalette.text);

  const currentThemeModeObj = THEME_MODES.find((m) => m.value === settings.themeMode) ?? THEME_MODES[2];
  const currentSpeedObj = ANIMATION_SPEEDS.find((s) => s.key === settings.animationSpeed) ?? ANIMATION_SPEEDS[1];
  const currentPageTransition = settings.pageTransition || DEFAULT_PAGE_TRANSITION;
  const currentTransitionObj =
    PAGE_TRANSITIONS.find((t) => t.key === currentPageTransition) ??
    PAGE_TRANSITIONS.find((t) => t.key === DEFAULT_PAGE_TRANSITION) ??
    PAGE_TRANSITIONS[0];
  const currentTransitionMs = getPageTransitionDuration(currentTransitionObj.key, currentSpeedObj.scale);

  const currentScrollResetMode = settings.scrollResetMode || DEFAULT_SCROLL_RESET_MODE;
  const currentScrollResetObj =
    SCROLL_RESET_MODES.find((m) => m.key === currentScrollResetMode) ?? SCROLL_RESET_MODES[0];
  const currentScrollResetTimeout = SCROLL_RESET_TIMEOUTS.includes(settings.scrollResetTimeoutSec)
    ? settings.scrollResetTimeoutSec
    : DEFAULT_SCROLL_RESET_TIMEOUT;
  const scrollResetSummary =
    currentScrollResetMode === 'timed'
      ? `超时回顶 ${currentScrollResetTimeout}秒`
      : currentScrollResetObj.label;

  const currentCardCollapseMode = settings.cardCollapseMode || DEFAULT_CARD_COLLAPSE_MODE;
  const currentCardCollapseObj =
    CARD_COLLAPSE_MODES.find((m) => m.key === currentCardCollapseMode) ?? CARD_COLLAPSE_MODES[0];
  const currentCardCollapseTimeout = CARD_COLLAPSE_TIMEOUTS.includes(settings.cardCollapseTimeoutSec)
    ? settings.cardCollapseTimeoutSec
    : DEFAULT_CARD_COLLAPSE_TIMEOUT;
  const cardCollapseSummary =
    currentCardCollapseMode === 'timed'
      ? `超时收纳 ${currentCardCollapseTimeout}秒`
      : currentCardCollapseObj.label;

  let compactBehaviorSummary = '';
  if (currentScrollResetMode === 'always' && currentCardCollapseMode === 'always') {
    compactBehaviorSummary = '回顶/收纳';
  } else if (currentScrollResetMode === 'never' && currentCardCollapseMode === 'never') {
    compactBehaviorSummary = '保位/展开';
  } else if (
    currentScrollResetMode === 'timed' &&
    currentCardCollapseMode === 'timed' &&
    currentScrollResetTimeout === currentCardCollapseTimeout
  ) {
    compactBehaviorSummary = `超时${currentScrollResetTimeout}s`;
  } else {
    const sShort =
      currentScrollResetMode === 'timed'
        ? `超时${currentScrollResetTimeout}s顶`
        : currentScrollResetMode === 'never'
          ? '保位'
          : '回顶';
    const cShort =
      currentCardCollapseMode === 'timed'
        ? `超时${currentCardCollapseTimeout}s收`
        : currentCardCollapseMode === 'never'
          ? '不收'
          : '收纳';
    compactBehaviorSummary = `${sShort}/${cShort}`;
  }

  const currentDockMaterial = settings.dockMaterial || 'liquid';
  const currentDockObj = DOCK_MATERIALS.find((m) => m.key === currentDockMaterial) ?? DOCK_MATERIALS[0];
  const currentRefreshRateMode = settings.refreshRateMode || DEFAULT_REFRESH_RATE_MODE;
  const [displayInfo, setDisplayInfo] = useState(() => getDisplayInfo());
  const [measuredFps, setMeasuredFps] = useState(null);
  const [samplingFps, setSamplingFps] = useState(false);

  const refreshRateOptions = useMemo(() => buildRefreshRateOptions(displayInfo), [displayInfo]);
  const refreshRateFallback = useMemo(
    () => resolveRefreshRateFallback(currentRefreshRateMode, displayInfo),
    [currentRefreshRateMode, displayInfo],
  );
  const activeRefreshValue = useMemo(() => {
    if (displayInfo.native && refreshRateFallback.matchedMax) return 'max';
    if (refreshRateOptions.some((o) => o.value === currentRefreshRateMode)) return currentRefreshRateMode;
    return displayInfo.native ? 'max' : currentRefreshRateMode;
  }, [displayInfo.native, refreshRateFallback.matchedMax, refreshRateOptions, currentRefreshRateMode]);

  useEffect(() => {
    if (!isPageActive || !openCards.appearance || appearanceTab !== 'motion') {
      setSamplingFps(false);
      return undefined;
    }
    setDisplayInfo(getDisplayInfo());
    const controller = new AbortController();
    setSamplingFps(true);
    const delayTimer = window.setTimeout(() => {
      measureFpsOnce({ durationMs: 900, signal: controller.signal }).then((fps) => {
        if (controller.signal.aborted) return;
        setSamplingFps(false);
        if (fps != null) setMeasuredFps(fps);
      });
    }, 150);
    return () => {
      window.clearTimeout(delayTimer);
      controller.abort();
      setSamplingFps(false);
    };
  }, [isPageActive, openCards.appearance, appearanceTab, currentRefreshRateMode]);

  const handleSelectRefreshRate = (nextMode) => {
    setRefreshRateMode(nextMode);
    const updated = applyNativeRefreshRateMode(nextMode);
    setDisplayInfo(updated);
  };
  const currentMobileFilterDefault = settings.mobileFilterDefault || 'collapsed';
  const currentMobileFilterObj =
    MOBILE_FILTER_MODES.find((m) => m.key === currentMobileFilterDefault) ?? MOBILE_FILTER_MODES[0];
  const currentAiTextAfterParse = settings.aiTextAfterParse || 'clear';
  const currentAiTextAfterParseObj =
    AI_TEXT_AFTER_PARSE_MODES.find((m) => m.key === currentAiTextAfterParse) ?? AI_TEXT_AFTER_PARSE_MODES[0];
  const currentAiAutoAddSubjects = settings.aiAutoAddSubjects || 'auto';
  const currentAiAutoAddSubjectsObj =
    AI_AUTO_ADD_SUBJECT_MODES.find((m) => m.key === currentAiAutoAddSubjects) ?? AI_AUTO_ADD_SUBJECT_MODES[0];

  const activeAccentObj = ACCENTS.find((a) => a.key === settings.accent) ?? null;
  const accentSummaryLabel = settings.accent === 'custom' ? theme.accent : (activeAccentObj?.name ?? '钴蓝');
  const hasAiKey = !!normalizeApiKey(aiApiKey);

  // 顶层 4 张卡片右侧实时状态摘要（外观卡在手机端自动合并简写防换行，桌面端完整四段）
  const appearanceSummary = (
    <>
      <span className="sm:hidden">
        {`${currentThemeModeObj.short} · ${currentTransitionObj.label} · ${compactBehaviorSummary}`}
      </span>
      <span className="hidden sm:inline">
        {`${currentThemeModeObj.short} · ${currentTransitionObj.label} · ${scrollResetSummary} · ${cardCollapseSummary}`}
      </span>
    </>
  );
  const subjectsSummary = `已配置${subjects.length}科 · ${settings.rankMissingMode === 'carry' ? '沿用排名' : '缺排跳过'}`;
  const aiSummary = hasAiKey ? `已配置 · ${aiModel.trim() || DEFAULT_AI_CONFIG.model}` : '未配置密钥';
  const dataSummary = exams.length > 0 ? `共 ${exams.length} 场考试` : '暂无记录';

  // AI 配置交互状态（支持取消与竞态丢弃）
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState(null);
  const aiTestAbortRef = useRef(null);
  const aiTestSeqRef = useRef(0);

  const cancelAiTest = () => {
    aiTestSeqRef.current += 1;
    if (aiTestAbortRef.current) {
      aiTestAbortRef.current.abort();
      aiTestAbortRef.current = null;
    }
    setTestingAi(false);
  };

  useEffect(() => () => {
    aiTestSeqRef.current += 1;
    if (aiTestAbortRef.current) {
      aiTestAbortRef.current.abort();
      aiTestAbortRef.current = null;
    }
  }, []);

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
    cancelAiTest();
    const controller = new AbortController();
    aiTestAbortRef.current = controller;
    const seq = ++aiTestSeqRef.current;

    setTestingAi(true);
    setAiTestResult(null);
    try {
      const res = await testAiConnection({
        baseUrl: aiBaseUrl,
        model: aiModel,
        apiKey: aiApiKey,
        signal: controller.signal,
      });
      if (aiTestSeqRef.current !== seq) return;
      setAiTestResult({
        ok: true,
        message: `连接成功（${res.latencyMs}ms · 模型 ${res.model}）`,
      });
    } catch (err) {
      if (aiTestSeqRef.current !== seq || err?.kind === 'aborted') return;
      setAiTestResult({
        ok: false,
        message: err?.message || '连接测试失败，请检查配置。',
      });
    } finally {
      if (aiTestSeqRef.current === seq) {
        aiTestAbortRef.current = null;
        setTestingAi(false);
      }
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
      const res = await downloadText(
        `分迹备份-${todayStr()}.json`,
        JSON.stringify(backup, null, 2),
        'application/json;charset=utf-8',
      );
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
    <div className="space-y-3 md:space-y-3.5">
      <PageHeader title="设置" subtitle="点击任意卡片展开配置；首屏一屏掌握全部入口与当前状态" />

      {/* 1. 外观与交互（整卡可折叠 + 内部 3 Tab） */}
      <SettingsAccordionCard
        id="settings-appearance"
        icon={Palette}
        title="外观与交互"
        summary={appearanceSummary}
        open={openCards.appearance}
        onToggle={() => toggleCard('appearance')}
      >
        <CardTabbedSection
          value={appearanceTab}
          onChange={setAppearanceTab}
          tabs={APPEARANCE_TABS}
          ariaLabel="外观与交互分类"
          cardOpen={openCards.appearance}
        >
          {appearanceTab === 'theme' && (
            <div role="tabpanel" aria-label="主题配色" className="space-y-4">
              {/* 外观模式 */}
              <div>
                <div className="mb-2 text-xs font-medium text-fg-2">外观模式</div>
                <Segmented
                  value={settings.themeMode}
                  onChange={setThemeMode}
                  options={THEME_MODES}
                  className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
                />
              </div>

              {/* 印象色（12 套预设）：6×2 纯色圆点网格 */}
              <div className="border-t border-line pt-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-fg-2">印象色（12 套预设）</span>
                  <span className="num whitespace-nowrap text-[11px] font-medium text-accent">
                    {settings.accent === 'custom' ? `自定义 · ${theme.accent}` : accentSummaryLabel}
                  </span>
                </div>
                <div
                  className="mx-auto mt-1.5 grid max-w-[360px] grid-cols-6 justify-items-center gap-x-2.5 gap-y-3 px-2 py-2.5"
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
                <HexColorControl
                  label="自定义印象色"
                  value={settings.accent === 'custom' ? settings.customAccent : theme.accent}
                  fallbackHex="#3B82F6"
                  isCustom={settings.accent === 'custom'}
                  onChange={(hex) => setCustomAccent(hex)}
                  onReset={settings.accent === 'custom' ? () => setAccent('cobalt') : undefined}
                />
              </div>

              {/* 底栏材质（2×2 卡片网格，360px 零折行） */}
              <div className="border-t border-line pt-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
                    <Layers size={14} className="text-accent" />
                    底栏材质
                  </span>
                  <span className="text-[11px] text-fg-3">仅手机 / 窄屏悬浮 Dock</span>
                </div>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="底栏材质预设">
                  {DOCK_MATERIALS.map((m) => {
                    const active = currentDockMaterial === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDockMaterial(m.key)}
                        className={`flex items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                          active
                            ? 'border-accent bg-accent-soft text-fg'
                            : 'border-line bg-surface text-fg-2 hover:bg-muted hover:text-fg'
                        }`}
                      >
                        <span className="truncate">{m.label}</span>
                        {active && <Check size={13} strokeWidth={2.6} className="shrink-0 text-accent" />}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-fg-3">{currentDockObj.desc}</p>
                {openCards.appearance && (
                  <DockMaterialPreview
                    material={currentDockMaterial}
                    accentHex={theme.accent}
                    borderHex={theme.border}
                  />
                )}
              </div>

              {/* 进阶背景与文字配色（平铺展示于 Tab 内，严禁三层套娃） */}
              <div className="border-t border-line pt-3.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
                    <Sliders size={14} className="text-accent" />
                    进阶配色（{activeMode === 'dark' ? '暗色' : '亮色'}模式独立）
                    {hasModeCustomPalette && <Badge tone="accent">已定制</Badge>}
                  </span>
                  <button
                    type="button"
                    disabled={!hasModeCustomPalette}
                    onClick={() => {
                      resetCustomPalette(activeMode);
                      toast(`已恢复${activeMode === 'dark' ? '暗色' : '亮色'}模式默认配色`);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-accent transition hover:bg-accent-soft disabled:opacity-35"
                  >
                    <RotateCcw size={11} />
                    恢复默认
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
                <p className="mt-1.5 text-[11px] text-fg-3">
                  次级文字、边框与图表网格将根据自定义底色自动协调派生；亮暗两种模式各自独立保存。
                </p>
              </div>
            </div>
          )}

          {appearanceTab === 'motion' && (
            <div role="tabpanel" aria-label="动效与帧率" className="space-y-4">
              {/* 页面切换动画 12 套预设 */}
              <div>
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
                <p className="mt-1.5 min-h-[2rem] text-[11px] leading-4 text-fg-3">{currentTransitionObj.desc}</p>
              </div>

              {/* 动画速度三档 */}
              <div className="border-t border-line pt-3.5">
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
                  参考系统动画缩放倍率：当前 {currentSpeedObj.scale}x（页面过渡 {currentTransitionMs}ms / 图表动画{' '}
                  {scaledMs(600, currentSpeedObj.scale)}ms）
                </p>
              </div>

              {/* 屏幕刷新率（安卓原生硬件切档 + 按需短时 FPS 采样） */}
              <div
                data-no-swipe="true"
                onTouchStart={(e) => e.stopPropagation()}
                className="border-t border-line pt-3.5"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
                    <Monitor size={14} className="text-accent" />
                    屏幕刷新率
                  </span>
                  <span className="num text-[11px] text-fg-3">
                    {displayInfo.native
                      ? `硬件最高 ${displayInfo.maxRate}Hz · 实测 ${measuredFps != null ? `~${measuredFps} FPS` : samplingFps ? '采样中…' : '—'}`
                      : `当前实测 ${measuredFps != null ? `~${measuredFps} FPS` : samplingFps ? '采样中…' : '—'} · 仅安卓 App 切档`}
                  </span>
                </div>

                {refreshRateOptions.length <= 4 ? (
                  <Segmented
                    size="sm"
                    value={activeRefreshValue}
                    onChange={handleSelectRefreshRate}
                    options={refreshRateOptions.map((o) => ({ value: o.value, label: o.label }))}
                    ariaLabel="屏幕刷新率档位"
                    className="w-full sm:w-auto [&>button]:flex-auto sm:[&>button]:flex-none"
                  />
                ) : (
                  <div
                    role="group"
                    aria-label="屏幕刷新率档位"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {refreshRateOptions.map((opt) => {
                      const active = activeRefreshValue === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectRefreshRate(opt.value)}
                          className={`num whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            active
                              ? 'border-accent bg-accent-soft text-accent'
                              : 'border-line bg-surface text-fg-2 hover:bg-muted hover:text-fg'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {refreshRateFallback.missing && (
                  <p className="mt-2 rounded-lg border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-[11px] leading-relaxed text-warning">
                    当前设备不支持所选的 {refreshRateFallback.requestedRate}Hz（可能来自其他设备备份），已自动匹配最接近的{' '}
                    {refreshRateFallback.fallbackRate}Hz。
                  </p>
                )}

                <p className="mt-1.5 text-[11px] leading-relaxed text-fg-3">
                  {displayInfo.native
                    ? '系统省电模式或全局锁帧优先级高于应用设置；中低端机若发热掉帧可切至 90Hz 或在「主题配色」改用背景模糊底栏。'
                    : '浏览器端遵循显示器默认刷新率（不做 JS 伪跳帧），此处偏好仅作保存备份并在安卓 App 中生效。'}
                </p>
              </div>
            </div>
          )}

          {appearanceTab === 'interaction' && (
            <div role="tabpanel" aria-label="交互习惯" className="space-y-4">
              {/* 切页回顶策略（三模式 + 超时档位） */}
              <div data-no-swipe="true" onTouchStart={(e) => e.stopPropagation()}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
                    <Clock size={14} className="text-accent" />
                    切页回顶策略
                  </span>
                  <span className="num text-[11px] text-fg-3">{scrollResetSummary}</span>
                </div>
                <Segmented
                  value={currentScrollResetMode}
                  onChange={setScrollResetMode}
                  options={SCROLL_RESET_MODES.map((m) => ({ value: m.key, label: m.label }))}
                  className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
                />

                {/* 超时回顶秒数档位平滑展开 */}
                <div
                  className="ui-collapse"
                  data-open={currentScrollResetMode === 'timed' ? 'true' : 'false'}
                  aria-hidden={currentScrollResetMode !== 'timed'}
                  inert={currentScrollResetMode !== 'timed'}
                >
                  <div className="ui-collapse-inner">
                    <div className="flex flex-wrap items-center gap-2 pt-2.5">
                      <span className="text-[11px] font-medium text-fg-2">离开超过：</span>
                      <div
                        role="group"
                        aria-label="超时回顶秒数档位"
                        className="inline-flex flex-wrap items-center gap-1.5"
                      >
                        {SCROLL_RESET_TIMEOUTS.map((sec) => {
                          const active = currentScrollResetTimeout === sec;
                          return (
                            <button
                              key={sec}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setScrollResetTimeoutSec(sec)}
                              className={`num rounded-full border px-3 py-1 text-xs font-medium transition ${
                                active
                                  ? 'border-accent bg-accent-soft text-accent'
                                  : 'border-line bg-surface text-fg-2 hover:bg-muted hover:text-fg'
                              }`}
                            >
                              {sec}秒
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <p className="mt-1.5 text-[11px] text-fg-3">{currentScrollResetObj.desc}</p>
                <p className="mt-1 text-[11px] text-fg-3">
                  提示：无论处于哪种模式，轻点底部或侧边当前已激活的导航图标，均可随时平滑回到顶部。
                </p>
              </div>

              {/* 卡片自动收纳（三模式 + 超时档位） */}
              <div
                data-no-swipe="true"
                onTouchStart={(e) => e.stopPropagation()}
                className="border-t border-line pt-3.5"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
                    <Minimize2 size={14} className="text-accent" />
                    卡片自动收纳
                  </span>
                  <span className="num text-[11px] text-fg-3">{cardCollapseSummary}</span>
                </div>
                <Segmented
                  value={currentCardCollapseMode}
                  onChange={setCardCollapseMode}
                  options={CARD_COLLAPSE_MODES.map((m) => ({ value: m.key, label: m.label }))}
                  className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
                />

                {/* 超时收纳秒数档位平滑展开 */}
                <div
                  className="ui-collapse"
                  data-open={currentCardCollapseMode === 'timed' ? 'true' : 'false'}
                  aria-hidden={currentCardCollapseMode !== 'timed'}
                  inert={currentCardCollapseMode !== 'timed'}
                >
                  <div className="ui-collapse-inner">
                    <div className="flex flex-wrap items-center gap-2 pt-2.5">
                      <span className="text-[11px] font-medium text-fg-2">离开超过：</span>
                      <div
                        role="group"
                        aria-label="超时收纳秒数档位"
                        className="inline-flex flex-wrap items-center gap-1.5"
                      >
                        {CARD_COLLAPSE_TIMEOUTS.map((sec) => {
                          const active = currentCardCollapseTimeout === sec;
                          return (
                            <button
                              key={sec}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setCardCollapseTimeoutSec(sec)}
                              className={`num rounded-full border px-3 py-1 text-xs font-medium transition ${
                                active
                                  ? 'border-accent bg-accent-soft text-accent'
                                  : 'border-line bg-surface text-fg-2 hover:bg-muted hover:text-fg'
                              }`}
                            >
                              {sec}秒
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <p className="mt-1.5 text-[11px] text-fg-3">{currentCardCollapseObj.desc}</p>
                <p className="mt-1 text-[11px] text-fg-3">
                  范围：设置页卡片全覆盖；录入页空白折叠区自动收起、已填内容保留；分析页筛选栏回归默认状态。
                </p>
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
          )}
        </CardTabbedSection>
      </SettingsAccordionCard>

      {/* 2. 科目与分值（整卡可折叠 + 内部 3 Tab） */}
      <SettingsAccordionCard
        id="settings-subjects"
        icon={BookOpen}
        title="科目与分值"
        summary={subjectsSummary}
        open={openCards.subjects}
        onToggle={() => toggleCard('subjects')}
      >
        <CardTabbedSection
          value={subjectTab}
          onChange={setSubjectTab}
          tabs={SUBJECT_TABS}
          ariaLabel="科目与分值分类"
          cardOpen={openCards.subjects}
        >
          {subjectTab === 'list' && (
            <div role="tabpanel" aria-label="科目与满分" className="space-y-3">
              <p className="text-xs leading-relaxed text-fg-3">
                修改全局满分不会覆盖历史考试已存的满分快照；赋分制开关全局生效（关闭时保留已录赋分但隐藏）；删除科目将同步清除所有历史考试中该科成绩。
              </p>

              <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {subjects.map((s) => (
                  <SubjectRow
                    key={s.id}
                    subject={s}
                    allSubjects={subjects}
                    affectedCount={exams.filter((e) => !!e.scores?.[s.id]).length}
                    canDelete={subjects.length > 1}
                    onUpdate={updateSubject}
                    onRequestDelete={(subj, count) => setPendingDeleteSubj({ subj, count })}
                    onDuplicateName={() => toast('已存在同名科目，请换一个名称', 'error')}
                  />
                ))}
              </div>

              {missingBuiltins.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line bg-muted/35 px-3.5 py-2.5">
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

              <form onSubmit={handleAddSubject} noValidate className="border-t border-line pt-3.5">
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
            </div>
          )}

          {subjectTab === 'targets' && (
            <div role="tabpanel" aria-label="目标分设置" className="space-y-3">
              <p className="text-xs leading-relaxed text-fg-3">
                用于趋势图「目标分参考线」与雷达图「本次 vs 目标分」百分制叠加；排名指标下自动隐藏参考线。
              </p>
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
            </div>
          )}

          {subjectTab === 'rank' && (
            <div role="tabpanel" aria-label="排名策略" className="space-y-3">
              <p className="text-xs leading-relaxed text-fg-3">
                只影响未填或未公布班排 / 年排时趋势图的画法；缺失的分数始终自动跳过，绝不按 0 分计算。
              </p>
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
            </div>
          )}
        </CardTabbedSection>
      </SettingsAccordionCard>

      {/* 3. AI 与导入（整卡可折叠 + 底部卡内轻量折叠条） */}
      <SettingsAccordionCard
        id="settings-ai-config"
        cardRef={aiConfigCardRef}
        icon={Bot}
        title="AI 与导入"
        summary={aiSummary}
        open={openCards.ai}
        onToggle={() => toggleCard('ai')}
        highlight={aiConfigHighlight}
      >
        <div className="space-y-4">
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
                  cancelAiTest();
                  setAiConfig({ baseUrl: e.target.value });
                  if (aiTestResult) setAiTestResult(null);
                }}
                className="field font-mono text-xs md:text-[13px]"
              />
              <p className="mt-1 truncate text-[11px] text-fg-3">
                实际请求：{formatBaseUrlPreview(aiBaseUrl)}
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
                  cancelAiTest();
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
                    cancelAiTest();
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

          <div className="flex flex-wrap items-center justify-between gap-2.5">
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

          {/* 卡内轻量折叠条：高级选项与识别行为 */}
          <InlineCollapse
            icon={Sliders}
            title="高级选项"
            summary={`${currentAiTextAfterParseObj.label} · ${currentAiAutoAddSubjectsObj.label}`}
            open={aiAdvancedOpen}
            onToggle={() => setAiAdvancedOpen((v) => !v)}
          >
            <div className="space-y-4">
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
                  <span className="text-[11px] text-fg-3">同步写入「科目与分值」</span>
                </div>
                <Segmented
                  value={currentAiAutoAddSubjects}
                  onChange={setAiAutoAddSubjects}
                  options={AI_AUTO_ADD_SUBJECT_MODES.map((m) => ({ value: m.key, label: m.label }))}
                  className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
                />
                <p className="mt-1.5 text-[11px] text-fg-3">{currentAiAutoAddSubjectsObj.desc}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <span className="text-[11px] text-fg-3">
                  采用通用 OpenAI 兼容协议，默认适配 DeepSeek 官方接口；导出 JSON 备份时强制剔除 API Key。
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={endpointIsDefault}
                  onClick={() => {
                    cancelAiTest();
                    resetEndpointDefaults();
                    setAiTestResult(null);
                    toast('已恢复默认接口地址与模型名');
                  }}
                >
                  <RotateCcw size={13} />
                  恢复默认接口
                </Button>
              </div>
            </div>
          </InlineCollapse>
        </div>
      </SettingsAccordionCard>

      {/* 4. 数据与备份（整卡可折叠 + 底部危险操作折叠条） */}
      <SettingsAccordionCard
        id="settings-data"
        icon={Database}
        title="数据与备份"
        summary={dataSummary}
        open={openCards.data}
        onToggle={() => toggleCard('data')}
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-fg-3">
            导出 JSON 备份时已强制剔除 API Key 防泄露；导入支持多设备「智能合并」（自动对齐同名科目与按 updatedAt 更新）或保留本机密钥「完全覆盖」。
          </p>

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

          <InlineCollapse
            icon={AlertTriangle}
            title="危险操作"
            summary={sampleCount > 0 ? `含 ${sampleCount} 条示例` : '清空 / 重置'}
            open={dataDangerOpen}
            onToggle={() => setDataDangerOpen((v) => !v)}
            danger
          >
            <div className="space-y-3">
              {sampleCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-danger/15 pb-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-medium text-fg-2">
                      <span>旧版示例数据清理</span>
                      <Badge>{sampleCount} 条示例</Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-fg-3">
                      仅删除旧版预置的测试考试，你手动录入的考试与科目设置不受影响。
                    </p>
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

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-danger">清空全部数据</div>
                  <p className="mt-0.5 text-[11px] text-fg-2">
                    删除所有考试记录并将科目、目标分重置为初始默认值（保留当前外观主题、切页动效、刷新率、回顶与卡片收纳策略）。
                  </p>
                </div>
                <Button variant="danger-soft" size="sm" onClick={() => setConfirmClearAll(true)}>
                  <Trash2 size={14} />
                  清空全部数据
                </Button>
              </div>
            </div>
          </InlineCollapse>
        </div>
      </SettingsAccordionCard>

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
                  if (st.removedExams) parts.push(`同步移除 ${st.removedExams} 场`);
                  if (st.alignedSubjects) parts.push(`对齐同名科目 ${st.alignedSubjects} 个`);
                  if (st.addedSubjects) parts.push(`新增科目 ${st.addedSubjects} 个`);
                  if (st.removedSubjects) parts.push(`同步移除科目 ${st.removedSubjects} 个`);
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
                      {mergePreview.removedExams > 0 && (
                        <Badge tone="danger">同步移除 {mergePreview.removedExams} 场</Badge>
                      )}
                      {mergePreview.alignedSubjects > 0 && (
                        <Badge tone="warning">对齐同名科目 {mergePreview.alignedSubjects} 个</Badge>
                      )}
                      {mergePreview.addedSubjects > 0 && (
                        <Badge>新增科目 {mergePreview.addedSubjects} 个</Badge>
                      )}
                      {mergePreview.removedSubjects > 0 && (
                        <Badge tone="danger">同步移除科目 {mergePreview.removedSubjects} 个</Badge>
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
