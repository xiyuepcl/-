// 纯界面状态（不持久化业务数据）：当前页面、编辑目标、分析页筛选、Toast。
import { create } from 'zustand';

const SIDEBAR_KEY = 'scoretrail:ui:sidebar';
const readCollapsed = () => {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {
    return false;
  }
};

export const DEFAULT_DASH = {
  chartType: 'smooth', // line | smooth | pie | ring | radar
  object: 'total', // 'total' | subjectId
  metric: 'score', // score | classRank | gradeRank
  basisMode: 'scaled', // 趋势：scaled | raw | dual
  snapBasis: 'scaled', // 饼/环/雷达：scaled | raw
  typeFilter: 'major', // all | major | weekly | quiz（总分默认仅大考）
  windowSize: 'all', // 5 | 10 | 'all'
  radarCompare: 'prev', // prev | target
  selectedExamId: null,
};

let toastSeq = 0;

export const useUiStore = create((set, get) => ({
  page: 'dashboard',
  editingExamId: null,
  settingsSection: null,
  sidebarCollapsed: readCollapsed(),
  dash: { ...DEFAULT_DASH },
  toasts: [],

  navigate: (page, opts = {}) =>
    set({ page, editingExamId: opts.editingExamId ?? null, settingsSection: opts.section ?? null }),
  clearSettingsSection: () => set({ settingsSection: null }),
  toggleSidebar: () => {
    const v = !get().sidebarCollapsed;
    try {
      localStorage.setItem(SIDEBAR_KEY, v ? '1' : '0');
    } catch {
      /* ignore */
    }
    set({ sidebarCollapsed: v });
  },
  setDash: (patch) => set((s) => ({ dash: { ...s.dash, ...patch } })),
  toast: (message, kind = 'success') => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts, { id, message, kind }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 2600);
  },
}));
