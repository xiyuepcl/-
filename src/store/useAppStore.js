// 业务数据状态（科目 / 考试 / 设置），自动持久化到 localStorage。
import { create } from 'zustand';
import {
  AI_AUTO_ADD_SUBJECT_KEYS,
  AI_TEXT_AFTER_PARSE_KEYS,
  cloneDefaultSettings,
  cloneDefaultSubjects,
  DEFAULT_CHART_COLORS,
  DEFAULT_SUBJECTS,
  DOCK_MATERIAL_KEYS,
  MOBILE_FILTER_MODE_KEYS,
  PAGE_TRANSITION_KEYS,
  REFRESH_RATE_MODE_KEYS,
  CARD_COLLAPSE_MODE_KEYS,
  CARD_COLLAPSE_TIMEOUTS,
  SCROLL_RESET_MODE_KEYS,
  SCROLL_RESET_TIMEOUTS,
  emptyDeletions,
} from './defaults';
import { loadState, saveState } from './storage';
import { normalizeState } from './normalize';
import { useUiStore } from './uiStore';
import { mergeBackupData } from '../lib/backup';
import { normalizeHex } from '../theme/palette';
import { ANIMATION_SPEED_KEYS } from '../theme/motion';
import { nowISO, uid } from '../lib/id';

const builtinOrder = (id) => {
  const i = DEFAULT_SUBJECTS.findIndex((s) => s.id === id);
  return i < 0 ? Infinity : i;
};

const pick = (s) => ({ subjects: s.subjects, exams: s.exams, settings: s.settings, meta: s.meta });
let timer = 0;
let lastSaveWarnTs = 0;
const persistNow = () => {
  const ok = saveState(pick(useAppStore.getState()));
  if (!ok) {
    const now = Date.now();
    if (now - lastSaveWarnTs > 5000) {
      lastSaveWarnTs = now;
      try {
        useUiStore
          .getState()
          .toast('本地存储空间不足，数据保存失败，请尽快导出 JSON 备份', 'error');
      } catch {
        /* ignore */
      }
    }
  }
  return ok;
};
const flushSave = () => {
  clearTimeout(timer);
  timer = 0;
  return persistNow();
};

export const useAppStore = create((set, get) => ({
  ...loadState(),

  // ---------- 外观 / 主题 / 动效 ----------
  setThemeMode: (themeMode) => set((s) => ({ settings: { ...s.settings, themeMode } })),
  setAccent: (accent) => set((s) => ({ settings: { ...s.settings, accent } })),
  setCustomAccent: (hex) => {
    const norm = normalizeHex(hex);
    if (!norm) return;
    set((s) => ({ settings: { ...s.settings, accent: 'custom', customAccent: norm } }));
  },
  setCustomPaletteColor: (mode, field, hex) => {
    if (mode !== 'light' && mode !== 'dark') return;
    if (!['bg', 'surface', 'text'].includes(field)) return;
    const norm = hex ? normalizeHex(hex) : '';
    set((s) => ({
      settings: {
        ...s.settings,
        customPalette: {
          ...s.settings.customPalette,
          [mode]: {
            ...(s.settings.customPalette?.[mode] ?? { bg: '', surface: '', text: '' }),
            [field]: norm,
          },
        },
      },
    }));
  },
  resetCustomPalette: (mode) => {
    if (mode !== 'light' && mode !== 'dark') return;
    set((s) => ({
      settings: {
        ...s.settings,
        customPalette: {
          ...s.settings.customPalette,
          [mode]: { bg: '', surface: '', text: '' },
        },
      },
    }));
  },
  setAnimationSpeed: (animationSpeed) => {
    if (!ANIMATION_SPEED_KEYS.includes(animationSpeed)) return;
    set((s) => ({ settings: { ...s.settings, animationSpeed } }));
  },
  setPageTransition: (pageTransition) => {
    if (!PAGE_TRANSITION_KEYS.includes(pageTransition)) return;
    set((s) => ({ settings: { ...s.settings, pageTransition, pageTransitionV2: true } }));
    flushSave();
  },
  setScrollResetMode: (scrollResetMode) => {
    if (!SCROLL_RESET_MODE_KEYS.includes(scrollResetMode)) return;
    set((s) => ({ settings: { ...s.settings, scrollResetMode } }));
    flushSave();
  },
  setScrollResetTimeoutSec: (sec) => {
    const n = Number(sec);
    if (!SCROLL_RESET_TIMEOUTS.includes(n)) return;
    set((s) => ({ settings: { ...s.settings, scrollResetTimeoutSec: n } }));
    flushSave();
  },
  setCardCollapseMode: (cardCollapseMode) => {
    if (!CARD_COLLAPSE_MODE_KEYS.includes(cardCollapseMode)) return;
    set((s) => ({ settings: { ...s.settings, cardCollapseMode } }));
    flushSave();
  },
  setCardCollapseTimeoutSec: (sec) => {
    const n = Number(sec);
    if (!CARD_COLLAPSE_TIMEOUTS.includes(n)) return;
    set((s) => ({ settings: { ...s.settings, cardCollapseTimeoutSec: n } }));
    flushSave();
  },
  setDockMaterial: (dockMaterial) => {
    if (!DOCK_MATERIAL_KEYS.includes(dockMaterial)) return;
    set((s) => ({ settings: { ...s.settings, dockMaterial } }));
  },
  setRefreshRateMode: (refreshRateMode) => {
    const mode = typeof refreshRateMode === 'number' ? String(Math.round(refreshRateMode)) : refreshRateMode;
    if (!REFRESH_RATE_MODE_KEYS.includes(mode)) return;
    set((s) => ({ settings: { ...s.settings, refreshRateMode: mode } }));
    flushSave();
  },
  setMobileFilterDefault: (mobileFilterDefault) => {
    if (!MOBILE_FILTER_MODE_KEYS.includes(mobileFilterDefault)) return;
    set((s) => ({ settings: { ...s.settings, mobileFilterDefault } }));
  },
  setAiTextAfterParse: (aiTextAfterParse) => {
    if (!AI_TEXT_AFTER_PARSE_KEYS.includes(aiTextAfterParse)) return;
    set((s) => ({ settings: { ...s.settings, aiTextAfterParse } }));
  },
  setAiAutoAddSubjects: (aiAutoAddSubjects) => {
    if (!AI_AUTO_ADD_SUBJECT_KEYS.includes(aiAutoAddSubjects)) return;
    set((s) => ({ settings: { ...s.settings, aiAutoAddSubjects } }));
  },
  setRankMissingMode: (rankMissingMode) => set((s) => ({ settings: { ...s.settings, rankMissingMode } })),
  setChartPref: (key, value) =>
    set((s) => ({ settings: { ...s.settings, chartPrefs: { ...s.settings.chartPrefs, [key]: value } } })),
  setChartColor: (key, hex) => {
    if (!(key in DEFAULT_CHART_COLORS)) return;
    const norm = hex ? normalizeHex(hex) : '';
    set((s) => ({
      settings: {
        ...s.settings,
        chartColors: { ...(s.settings.chartColors ?? DEFAULT_CHART_COLORS), [key]: norm },
      },
    }));
  },
  resetChartColors: () =>
    set((s) => ({ settings: { ...s.settings, chartColors: { ...DEFAULT_CHART_COLORS } } })),
  setTarget: (key, value) =>
    set((s) => {
      const targets = { ...s.settings.targets };
      if (value == null) delete targets[key];
      else targets[key] = value;
      return { settings: { ...s.settings, targets } };
    }),

  // ---------- 科目 ----------
  addSubject: ({ name, fullMark, scaled }) => {
    const id = uid('subj_custom'); // 用户新增科目使用唯一 ID
    set((s) => ({ subjects: [...s.subjects, { id, name, fullMark, scaled: !!scaled }] }));
    return id;
  },
  restoreBuiltinSubject: (id) => {
    const def = DEFAULT_SUBJECTS.find((s) => s.id === id);
    if (!def || get().subjects.some((s) => s.id === id)) return;
    set((s) => {
      const list = [...s.subjects];
      let at = list.findIndex((x) => builtinOrder(x.id) > builtinOrder(id));
      if (at < 0) at = list.length;
      list.splice(at, 0, { ...def });
      const subjDel = { ...s.meta.deletions.subjects };
      delete subjDel[id];
      return { subjects: list, meta: { ...s.meta, deletions: { ...s.meta.deletions, subjects: subjDel } } };
    });
  },
  updateSubject: (id, patch) =>
    set((s) => {
      if (typeof patch?.name === 'string') {
        const clean = patch.name.trim();
        if (!clean || s.subjects.some((x) => x.id !== id && x.name.trim() === clean)) {
          return s;
        }
        patch = { ...patch, name: clean };
      }
      return { subjects: s.subjects.map((x) => (x.id === id ? { ...x, ...patch } : x)) };
    }),
  // 彻底删除：同时清除所有历史考试中该科的成绩与满分快照
  deleteSubject: (id) =>
    set((s) => {
      const t = nowISO();
      const exams = s.exams.map((e) => {
        const hasScore = !!e.scores?.[id];
        const hasFull = e.fullMarks && id in e.fullMarks;
        if (!hasScore && !hasFull) return e;
        const scores = { ...e.scores };
        delete scores[id];
        const fullMarks = { ...e.fullMarks };
        delete fullMarks[id];
        return { ...e, scores, fullMarks, updatedAt: hasScore ? t : e.updatedAt };
      });
      const targets = { ...s.settings.targets };
      delete targets[id];
      return {
        subjects: s.subjects.filter((x) => x.id !== id),
        exams,
        settings: { ...s.settings, targets },
        meta: { ...s.meta, deletions: { ...s.meta.deletions, subjects: { ...s.meta.deletions.subjects, [id]: t } } },
      };
    }),

  // ---------- 考试 ----------
  upsertExam: (exam) => {
    const t = nowISO();
    set((s) => {
      const idx = s.exams.findIndex((e) => e.id === exam.id);
      const next = { ...exam, updatedAt: t, createdAt: exam.createdAt || t };
      let meta = s.meta;
      if (s.meta?.deletions?.exams && exam.id in s.meta.deletions.exams) {
        const examsDel = { ...s.meta.deletions.exams };
        delete examsDel[exam.id];
        meta = { ...s.meta, deletions: { ...s.meta.deletions, exams: examsDel } };
      }
      return {
        exams: idx >= 0 ? s.exams.map((e, i) => (i === idx ? next : e)) : [...s.exams, next],
        meta,
      };
    });
  },
  deleteExam: (id) => {
    set((s) => ({
      exams: s.exams.filter((e) => e.id !== id),
      // 删除墓碑：防止已删记录被旧备份“复活”
      meta: { ...s.meta, deletions: { ...s.meta.deletions, exams: { ...s.meta.deletions.exams, [id]: nowISO() } } },
    }));
    flushSave();
  },

  // ---------- 数据维护 ----------
  clearSampleExams: () => {
    const n = get().exams.filter((e) => e.isSample).length;
    set((s) => ({ exams: s.exams.filter((e) => !e.isSample), meta: { ...s.meta, seeded: true } }));
    return n;
  },
  clearAllData: () =>
    set((s) => ({
      exams: [],
      subjects: cloneDefaultSubjects(),
      settings: {
        ...cloneDefaultSettings(),
        themeMode: s.settings.themeMode,
        accent: s.settings.accent,
        customAccent: s.settings.customAccent,
        customPalette: s.settings.customPalette,
        animationSpeed: s.settings.animationSpeed,
        pageTransition: s.settings.pageTransition,
        scrollResetMode: s.settings.scrollResetMode,
        scrollResetTimeoutSec: s.settings.scrollResetTimeoutSec,
        cardCollapseMode: s.settings.cardCollapseMode,
        cardCollapseTimeoutSec: s.settings.cardCollapseTimeoutSec,
        dockMaterial: s.settings.dockMaterial,
        refreshRateMode: s.settings.refreshRateMode,
        mobileFilterDefault: s.settings.mobileFilterDefault,
        aiTextAfterParse: s.settings.aiTextAfterParse,
        aiAutoAddSubjects: s.settings.aiAutoAddSubjects,
        chartColors: s.settings.chartColors,
      },
      meta: { seeded: true, deletions: emptyDeletions() },
    })),
  mergeBackup: (incomingState) => {
    const { state, stats } = mergeBackupData(get(), incomingState);
    set(() => state);
    return stats;
  },
  replaceAll: (data) => set(() => normalizeState(data)),
}));

// ---------- 自动持久化（防抖 + 页面隐藏时立即落盘） ----------
useAppStore.subscribe((s, prev) => {
  if (s.subjects === prev.subjects && s.exams === prev.exams && s.settings === prev.settings && s.meta === prev.meta) return;
  clearTimeout(timer);
  timer = setTimeout(() => persistNow(), 150);
});
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushSave());
}
saveState(pick(useAppStore.getState()));
