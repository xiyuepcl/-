// 数据结构防崩：所有从 localStorage / 备份文件读入的数据都先经过这里清洗。
import { ACCENT_KEYS, normalizeHex } from '../theme/palette';
import { ANIMATION_SPEED_KEYS } from '../theme/motion';
import {
  AI_AUTO_ADD_SUBJECT_KEYS,
  AI_TEXT_AFTER_PARSE_KEYS,
  cloneDefaultSettings,
  cloneDefaultSubjects,
  DEFAULT_CHART_COLORS,
  DEFAULT_CHART_PREFS,
  DOCK_MATERIAL_KEYS,
  EXAM_TYPES,
  LEGACY_PAGE_TRANSITION_MAP,
  MOBILE_FILTER_MODE_KEYS,
  PAGE_TRANSITION_KEYS,
  REFRESH_RATE_MODE_KEYS,
  CARD_COLLAPSE_MODE_KEYS,
  CARD_COLLAPSE_TIMEOUTS,
  SCROLL_RESET_MODE_KEYS,
  SCROLL_RESET_TIMEOUTS,
} from './defaults';
import { isValidDateStr, nowISO, todayStr } from '../lib/id';

const TYPE_KEYS = new Set(EXAM_TYPES.map((t) => t.key));

const toNum = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};
const nonNeg = (v) => {
  const n = toNum(v);
  return n != null && n >= 0 ? n : null;
};
const rankNum = (v) => {
  const n = toNum(v);
  return n != null && n >= 1 ? Math.round(n) : null;
};
const str = (v, max = 500) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
const isoOr = (v, fb) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : fb);
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

export function normalizeSubjects(list) {
  if (!Array.isArray(list)) return cloneDefaultSubjects();
  const seen = new Set();
  const out = [];
  for (const s of list) {
    if (!isObj(s) || typeof s.id !== 'string' || !s.id || seen.has(s.id)) continue;
    seen.add(s.id);
    const fm = toNum(s.fullMark);
    out.push({
      id: s.id,
      name: str(s.name, 20).trim() || '未命名',
      fullMark: fm != null && fm > 0 ? fm : 100,
      scaled: !!s.scaled,
    });
  }
  return out.length > 0 ? out : cloneDefaultSubjects();
}

export function normalizeEntry(e) {
  if (!isObj(e)) return null;
  const r = { raw: nonNeg(e.raw), scaled: nonNeg(e.scaled), classRank: rankNum(e.classRank), gradeRank: rankNum(e.gradeRank) };
  return Object.values(r).some((v) => v != null) ? r : null;
}

export function normalizeExam(x, subjectIds) {
  if (!isObj(x) || typeof x.id !== 'string' || !x.id) return null;
  const scores = {};
  if (isObj(x.scores)) {
    for (const [sid, e] of Object.entries(x.scores)) {
      if (subjectIds && !subjectIds.has(sid)) continue;
      const ne = normalizeEntry(e);
      if (ne) scores[sid] = ne;
    }
  }
  const fullMarks = {};
  if (isObj(x.fullMarks)) {
    for (const [sid, v] of Object.entries(x.fullMarks)) {
      if (subjectIds && !subjectIds.has(sid)) continue;
      const n = toNum(v);
      if (n != null && n > 0) fullMarks[sid] = n;
    }
  }
  const now = nowISO();
  return {
    id: x.id,
    name: str(x.name, 60).trim() || '未命名考试',
    date: isValidDateStr(x.date) ? x.date : todayStr(),
    type: TYPE_KEYS.has(x.type) ? x.type : 'major',
    scores,
    fullMarks,
    totalRanks: { classRank: rankNum(x.totalRanks?.classRank), gradeRank: rankNum(x.totalRanks?.gradeRank) },
    note: str(x.note, 2000),
    isSample: !!x.isSample,
    createdAt: isoOr(x.createdAt, isoOr(x.updatedAt, now)),
    updatedAt: isoOr(x.updatedAt, now),
  };
}

function normalizePaletteMode(raw) {
  const m = isObj(raw) ? raw : {};
  return {
    bg: normalizeHex(m.bg) || '',
    surface: normalizeHex(m.surface) || '',
    text: normalizeHex(m.text) || '',
  };
}

function normalizePageTransition(s, fallback) {
  const raw = s?.pageTransition;
  // 旧版「默认微动」的 key 曾叫 'fade'，通过一次性标记 pageTransitionV2 将存量 'fade' 迁移为 'fade-through'，
  // 用户此后新选的「纯淡入淡出 (fade)」因已带 pageTransitionV2: true 而保持 'fade'
  if (raw === 'fade' && s?.pageTransitionV2 !== true) {
    return 'fade-through';
  }
  if (typeof raw === 'string' && raw in LEGACY_PAGE_TRANSITION_MAP) {
    return LEGACY_PAGE_TRANSITION_MAP[raw];
  }
  return PAGE_TRANSITION_KEYS.includes(raw) ? raw : fallback;
}

export function normalizeSettings(s) {
  const d = cloneDefaultSettings();
  if (!isObj(s)) return d;
  const targets = {};
  const src = isObj(s.targets) ? s.targets : d.targets;
  for (const [k, v] of Object.entries(src)) {
    const n = nonNeg(v);
    if (n != null) targets[k] = n;
  }
  const chartPrefs = { ...DEFAULT_CHART_PREFS };
  if (isObj(s.chartPrefs)) {
    for (const k of Object.keys(chartPrefs)) if (typeof s.chartPrefs[k] === 'boolean') chartPrefs[k] = s.chartPrefs[k];
  }
  const chartColors = { ...DEFAULT_CHART_COLORS };
  if (isObj(s.chartColors)) {
    for (const k of Object.keys(chartColors)) chartColors[k] = normalizeHex(s.chartColors[k]) || '';
  }
  const accent =
    s.accent === 'custom' || ACCENT_KEYS.includes(s.accent) ? s.accent : d.accent;
  const customPalette = {
    light: normalizePaletteMode(s.customPalette?.light),
    dark: normalizePaletteMode(s.customPalette?.dark),
  };
  const rawScrollTimeout = toNum(s.scrollResetTimeoutSec);
  const scrollResetTimeoutSec =
    rawScrollTimeout != null && SCROLL_RESET_TIMEOUTS.includes(rawScrollTimeout)
      ? rawScrollTimeout
      : d.scrollResetTimeoutSec;
  const rawCollapseTimeout = toNum(s.cardCollapseTimeoutSec);
  const cardCollapseTimeoutSec =
    rawCollapseTimeout != null && CARD_COLLAPSE_TIMEOUTS.includes(rawCollapseTimeout)
      ? rawCollapseTimeout
      : d.cardCollapseTimeoutSec;
  const rawRefreshMode =
    typeof s.refreshRateMode === 'number' && Number.isFinite(s.refreshRateMode)
      ? String(Math.round(s.refreshRateMode))
      : typeof s.refreshRateMode === 'string'
        ? s.refreshRateMode.trim()
        : '';
  const refreshRateMode = REFRESH_RATE_MODE_KEYS.includes(rawRefreshMode)
    ? rawRefreshMode
    : d.refreshRateMode;
  return {
    themeMode: ['light', 'dark', 'system'].includes(s.themeMode) ? s.themeMode : d.themeMode,
    accent,
    customAccent: normalizeHex(s.customAccent) || d.customAccent,
    customPalette,
    animationSpeed: ANIMATION_SPEED_KEYS.includes(s.animationSpeed) ? s.animationSpeed : d.animationSpeed,
    pageTransition: normalizePageTransition(s, d.pageTransition),
    pageTransitionV2: true,
    scrollResetMode: SCROLL_RESET_MODE_KEYS.includes(s.scrollResetMode) ? s.scrollResetMode : d.scrollResetMode,
    scrollResetTimeoutSec,
    cardCollapseMode: CARD_COLLAPSE_MODE_KEYS.includes(s.cardCollapseMode) ? s.cardCollapseMode : d.cardCollapseMode,
    cardCollapseTimeoutSec,
    dockMaterial: DOCK_MATERIAL_KEYS.includes(s.dockMaterial) ? s.dockMaterial : d.dockMaterial,
    refreshRateMode,
    mobileFilterDefault: MOBILE_FILTER_MODE_KEYS.includes(s.mobileFilterDefault) ? s.mobileFilterDefault : d.mobileFilterDefault,
    aiTextAfterParse: AI_TEXT_AFTER_PARSE_KEYS.includes(s.aiTextAfterParse) ? s.aiTextAfterParse : d.aiTextAfterParse,
    aiAutoAddSubjects: AI_AUTO_ADD_SUBJECT_KEYS.includes(s.aiAutoAddSubjects) ? s.aiAutoAddSubjects : d.aiAutoAddSubjects,
    rankMissingMode: s.rankMissingMode === 'carry' ? 'carry' : 'skip',
    targets,
    chartPrefs,
    chartColors,
  };
}

function normalizeDeletions(d) {
  const pick = (m) => {
    const out = {};
    if (isObj(m)) for (const [k, v] of Object.entries(m)) if (typeof v === 'string') out[k] = v;
    return out;
  };
  return { exams: pick(d?.exams), subjects: pick(d?.subjects) };
}

export function normalizeState(raw) {
  const subjects = normalizeSubjects(raw?.subjects);
  const ids = new Set(subjects.map((s) => s.id));
  const seen = new Set();
  const exams = [];
  for (const x of Array.isArray(raw?.exams) ? raw.exams : []) {
    const e = normalizeExam(x, ids);
    if (e && !seen.has(e.id)) {
      seen.add(e.id);
      exams.push(e);
    }
  }
  return {
    subjects,
    exams,
    settings: normalizeSettings(raw?.settings),
    meta: { seeded: true, deletions: normalizeDeletions(raw?.meta?.deletions) },
  };
}
