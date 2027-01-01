// AI 接口配置（物理隔离保存在独立的 localStorage 键中）。
// 业务数据备份导出、完全覆盖恢复或清空全部数据时，均绝不触碰本模块，确保 API Key 不泄露、不被清空。
import { create } from 'zustand';

export const AI_STORAGE_KEY = 'scoretrail:ai:v1';

export const DEFAULT_AI_CONFIG = Object.freeze({
  baseUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  apiKey: '',
});

// 仅开发模式（import.meta.env.DEV）允许从已被 .gitignore 忽略的 .env.local 读取回退密钥；
// 生产构建时 Rollup 会自动死代码剔除该分支，确保 dist/ 产物绝不包含任何密钥。
function getDevFallbackKey() {
  if (import.meta.env?.DEV) {
    return typeof import.meta.env.VITE_AI_API_KEY === 'string' ? import.meta.env.VITE_AI_API_KEY : '';
  }
  return '';
}

function loadAiConfig() {
  const devKey = getDevFallbackKey();
  try {
    const raw = localStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_CONFIG, apiKey: devKey, keyClearedByUser: false };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_AI_CONFIG, apiKey: devKey, keyClearedByUser: false };
    }
    const cleared = !!parsed.keyClearedByUser;
    const storedKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
    return {
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() ? parsed.baseUrl : DEFAULT_AI_CONFIG.baseUrl,
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model : DEFAULT_AI_CONFIG.model,
      apiKey: storedKey || (cleared ? '' : devKey),
      keyClearedByUser: cleared,
    };
  } catch {
    return { ...DEFAULT_AI_CONFIG, apiKey: devKey, keyClearedByUser: false };
  }
}

function saveAiConfig(cfg) {
  try {
    localStorage.setItem(
      AI_STORAGE_KEY,
      JSON.stringify({
        baseUrl: typeof cfg.baseUrl === 'string' ? cfg.baseUrl : DEFAULT_AI_CONFIG.baseUrl,
        model: typeof cfg.model === 'string' ? cfg.model : DEFAULT_AI_CONFIG.model,
        apiKey: typeof cfg.apiKey === 'string' ? cfg.apiKey : '',
        keyClearedByUser: !!cfg.keyClearedByUser,
      }),
    );
  } catch (err) {
    console.warn('[aiConfigStore] 保存 AI 配置失败', err);
  }
}

export const useAiConfigStore = create((set, get) => ({
  ...loadAiConfig(),

  setAiConfig: (patch) => {
    const prev = get();
    const apiKey = patch.apiKey !== undefined ? patch.apiKey : prev.apiKey;
    const keyClearedByUser =
      patch.apiKey !== undefined ? String(patch.apiKey).trim() === '' : prev.keyClearedByUser;
    const next = {
      baseUrl: patch.baseUrl !== undefined ? patch.baseUrl : prev.baseUrl,
      model: patch.model !== undefined ? patch.model : prev.model,
      apiKey,
      keyClearedByUser,
    };
    saveAiConfig(next);
    set(next);
  },

  resetEndpointDefaults: () => {
    const prev = get();
    const next = {
      baseUrl: DEFAULT_AI_CONFIG.baseUrl,
      model: DEFAULT_AI_CONFIG.model,
      apiKey: prev.apiKey, // 保留本机已填好的 API Key
      keyClearedByUser: prev.keyClearedByUser,
    };
    saveAiConfig(next);
    set(next);
  },
}));
