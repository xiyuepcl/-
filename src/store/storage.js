// localStorage 读写层（唯一接触 localStorage 的业务模块，方便日后替换为 Electron/Capacitor 原生存储）
import { cloneDefaultSettings, cloneDefaultSubjects, emptyDeletions, SCHEMA_VERSION, STORAGE_KEY } from './defaults';
import { normalizeState } from './normalize';
import { createSampleExams } from './seed';
import { nowISO } from '../lib/id';

function freshState() {
  return {
    subjects: cloneDefaultSubjects(),
    exams: createSampleExams(),
    settings: cloneDefaultSettings(),
    meta: { seeded: true, deletions: emptyDeletions() },
  };
}

export function loadState() {
  let text = null;
  try {
    text = localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    console.warn('[storage] localStorage 不可用，使用内存数据', err);
    return freshState();
  }
  if (!text) return freshState();
  try {
    return normalizeState(JSON.parse(text));
  } catch (err) {
    // 数据损坏：先备份原文，避免被覆盖丢失
    console.warn('[storage] 数据解析失败，已备份原始内容', err);
    try {
      localStorage.setItem(`${STORAGE_KEY}:corrupt:${Date.now()}`, text);
    } catch {
      /* ignore */
    }
    return freshState();
  }
}

export function saveState({ subjects, exams, settings, meta }) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ schemaVersion: SCHEMA_VERSION, savedAt: nowISO(), subjects, exams, settings, meta }),
    );
    return true;
  } catch (err) {
    console.warn('[storage] 保存失败', err);
    return false;
  }
}
