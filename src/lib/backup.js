// JSON 备份导出（强制剔除 API Key 防泄露）/ 严格校验 / 多设备智能合并
import { APP_ID, APP_VERSION, DEFAULT_SUBJECTS, SCHEMA_VERSION } from '../store/defaults';
import { normalizeState } from '../store/normalize';
import { nowISO } from './id';

const SENSITIVE_KEYS = new Set(['apiKey', 'api_key', 'apikey', 'aiKey', 'aiConfig', 'ai_config', 'aiSettings']);

function stripSecrets(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) continue;
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? stripSecrets(v) : v;
  }
  return out;
}

/** 构造防泄露备份对象：强制过滤并剔除任何 API Key 与 AI 配置字段 */
export function buildBackup({ subjects, exams, settings, meta }) {
  return {
    app: APP_ID,
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowISO(),
    data: {
      subjects,
      exams,
      settings: stripSecrets(settings),
      meta: stripSecrets(meta),
    },
  };
}

/** 严格校验备份 JSON 结构；非法文件直接抛错拦截，绝不触碰本地现有数据 */
export function parseBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('文件不是有效的 JSON 格式，导入已拦截');
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || obj.app !== APP_ID) {
    throw new Error('这不是「分迹」导出的合法备份文件');
  }
  if (typeof obj.schemaVersion !== 'number' || !Number.isFinite(obj.schemaVersion)) {
    throw new Error('备份文件缺少有效的版本号');
  }
  if (obj.schemaVersion > SCHEMA_VERSION) {
    throw new Error(`备份版本 v${obj.schemaVersion} 高于当前支持的 v${SCHEMA_VERSION}，请先升级应用`);
  }
  const d = obj.data;
  if (!d || typeof d !== 'object' || Array.isArray(d)) {
    throw new Error('备份内容结构异常（缺少 data 字段）');
  }
  if (!Array.isArray(d.subjects) || !Array.isArray(d.exams)) {
    throw new Error('备份内容缺少科目或考试数组');
  }
  if (d.subjects.length === 0) {
    throw new Error('备份文件中科目列表为空，导入已拦截');
  }
  for (const s of d.subjects) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !s.id.trim() || typeof s.name !== 'string') {
      throw new Error('备份中的科目记录格式不合法');
    }
  }
  for (const e of d.exams) {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !e.id.trim()) {
      throw new Error('备份中的考试记录格式不合法');
    }
  }

  const sanitizedData = { ...d, settings: stripSecrets(d.settings), meta: stripSecrets(d.meta) };
  const state = normalizeState(sanitizedData);
  return {
    state,
    summary: { exams: state.exams.length, subjects: state.subjects.length, exportedAt: obj.exportedAt ?? null },
  };
}

const parseTime = (iso) => {
  const t = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : 0;
};

const builtinOrder = (id) => {
  const i = DEFAULT_SUBJECTS.findIndex((s) => s.id === id);
  return i < 0 ? Infinity : i;
};

const latestIso = (a, b) => {
  if (!a) return b || null;
  if (!b) return a || null;
  return parseTime(a) >= parseTime(b) ? a : b;
};

const examUsesSubjectAfter = (exams, subjectId, tombTime) => {
  if (!Array.isArray(exams)) return false;
  for (const e of exams) {
    if (!e || parseTime(e.updatedAt) <= tombTime) continue;
    if (e.scores && e.scores[subjectId]) return true;
  }
  return false;
};

/**
 * 多设备智能合并纯函数：
 * 1. 双向按时间戳合并删除墓碑（meta.deletions）：本机已删的不被旧备份复活，对方较新的删除同步移除本地记录；
 * 2. 科目：固定 id 优先；不同设备自建的同名不同 id 科目自动对齐至本地 id 并同步重映射导入考试键；兜底至少保留 1 科；
 * 3. 考试：按 id 与 updatedAt 自动比对，本地缺少的直接补入，同一场考试保留 updatedAt 更新的一版。
 */
export function mergeBackupData(localState, incomingState) {
  const localSubjects = Array.isArray(localState?.subjects) ? localState.subjects : [];
  const incomingSubjects = Array.isArray(incomingState?.subjects) ? incomingState.subjects : [];
  const localExams = Array.isArray(localState?.exams) ? localState.exams : [];
  const incomingExams = Array.isArray(incomingState?.exams) ? incomingState.exams : [];

  const localExamDel = localState?.meta?.deletions?.exams ?? {};
  const incExamDel = incomingState?.meta?.deletions?.exams ?? {};
  const localSubjDel = localState?.meta?.deletions?.subjects ?? {};
  const incSubjDel = incomingState?.meta?.deletions?.subjects ?? {};

  // 先合并考试删除墓碑（保留更晚的删除时间戳）
  const mergedExamDel = { ...localExamDel };
  for (const [eid, ts] of Object.entries(incExamDel)) {
    if (typeof ts !== 'string') continue;
    const winner = latestIso(mergedExamDel[eid], ts);
    if (winner) mergedExamDel[eid] = winner;
  }

  // 先合并科目删除墓碑（保留更晚的删除时间戳）
  const mergedSubjDel = { ...localSubjDel };
  for (const [sid, ts] of Object.entries(incSubjDel)) {
    if (typeof ts !== 'string') continue;
    const winner = latestIso(mergedSubjDel[sid], ts);
    if (winner) mergedSubjDel[sid] = winner;
  }

  // 本地科目先按对方删除墓碑检查是否应同步移除（若本地有更晚修改使用该科则保留；至少保留 1 科）
  const keptLocalSubjects = [];
  const removedSubjectIds = new Set();
  let removedSubjects = 0;

  for (const s of localSubjects) {
    const incDelAt = incSubjDel[s.id];
    const shouldRemove =
      typeof incDelAt === 'string' &&
      !examUsesSubjectAfter(localExams, s.id, parseTime(incDelAt));
    if (shouldRemove) {
      removedSubjectIds.add(s.id);
      removedSubjects++;
      continue;
    }
    keptLocalSubjects.push({ ...s });
  }

  // 兜底：若对方墓碑清空了全部本地科目且未带来新科目，至少保留首个本地科目
  const mergedSubjects = keptLocalSubjects;
  const byId = new Map(mergedSubjects.map((s) => [s.id, s]));
  const byName = new Map(mergedSubjects.map((s) => [s.name.trim(), s]));
  const subjectIdMap = new Map();

  let addedSubjects = 0;
  let alignedSubjects = 0;

  for (const inc of incomingSubjects) {
    const cleanName = inc.name.trim();
    if (byId.has(inc.id)) {
      subjectIdMap.set(inc.id, inc.id);
      continue;
    }
    // 防复活：若本机已删除该科目且导入备份中无更新考试使用该科，跳过不复活
    const localDelAt = localSubjDel[inc.id];
    if (typeof localDelAt === 'string') {
      if (!examUsesSubjectAfter(incomingExams, inc.id, parseTime(localDelAt))) {
        removedSubjectIds.add(inc.id);
        continue;
      }
      // 有更新的考试使用该科，允许恢复并清除旧墓碑
      delete mergedSubjDel[inc.id];
    }
    // 若刚才因对方墓碑移除了本地同名同 ID 科目，同样不从对方复活
    if (removedSubjectIds.has(inc.id)) {
      continue;
    }

    const sameNameLocal = byName.get(cleanName);
    if (sameNameLocal) {
      // 同名不同 ID 的自建科目自动对齐到同一科目，彻底防止重复
      subjectIdMap.set(inc.id, sameNameLocal.id);
      alignedSubjects++;
      continue;
    }
    const copy = { ...inc, name: cleanName || inc.name };
    if (builtinOrder(copy.id) !== Infinity) {
      let at = mergedSubjects.findIndex((x) => builtinOrder(x.id) > builtinOrder(copy.id));
      if (at < 0) at = mergedSubjects.length;
      mergedSubjects.splice(at, 0, copy);
    } else {
      mergedSubjects.push(copy);
    }
    byId.set(copy.id, copy);
    byName.set(cleanName, copy);
    subjectIdMap.set(inc.id, copy.id);
    addedSubjects++;
  }

  // 最终兜底：确保至少保留 1 个科目（不违反系统不变量）
  if (mergedSubjects.length === 0 && localSubjects.length > 0) {
    const rescue = { ...localSubjects[0] };
    mergedSubjects.push(rescue);
    byId.set(rescue.id, rescue);
    byName.set(rescue.name.trim(), rescue);
    subjectIdMap.set(rescue.id, rescue.id);
    removedSubjectIds.delete(rescue.id);
    delete mergedSubjDel[rescue.id];
    removedSubjects = Math.max(0, removedSubjects - 1);
  }

  // 重映射导入考试中的 scores 与 fullMarks 键，并清理已被删除科目的键
  const stripRemovedFromExam = (exam) => {
    if (removedSubjectIds.size === 0) return exam;
    let changed = false;
    const scores = { ...(exam.scores ?? {}) };
    const fullMarks = { ...(exam.fullMarks ?? {}) };
    for (const sid of removedSubjectIds) {
      if (sid in scores) {
        delete scores[sid];
        changed = true;
      }
      if (sid in fullMarks) {
        delete fullMarks[sid];
        changed = true;
      }
    }
    return changed ? { ...exam, scores, fullMarks } : exam;
  };

  const remapExam = (exam) => {
    const scores = {};
    if (exam.scores && typeof exam.scores === 'object') {
      for (const [sid, entry] of Object.entries(exam.scores)) {
        if (removedSubjectIds.has(sid)) continue;
        const targetId = subjectIdMap.get(sid) ?? sid;
        if (removedSubjectIds.has(targetId)) continue;
        if (!scores[targetId]) {
          scores[targetId] = { ...entry };
        } else {
          // 键冲突时合并非空分值
          scores[targetId] = {
            raw: scores[targetId].raw ?? entry.raw ?? null,
            scaled: scores[targetId].scaled ?? entry.scaled ?? null,
            classRank: scores[targetId].classRank ?? entry.classRank ?? null,
            gradeRank: scores[targetId].gradeRank ?? entry.gradeRank ?? null,
          };
        }
      }
    }
    const fullMarks = {};
    if (exam.fullMarks && typeof exam.fullMarks === 'object') {
      for (const [sid, fm] of Object.entries(exam.fullMarks)) {
        if (removedSubjectIds.has(sid)) continue;
        const targetId = subjectIdMap.get(sid) ?? sid;
        if (removedSubjectIds.has(targetId)) continue;
        if (fullMarks[targetId] === undefined) fullMarks[targetId] = fm;
      }
    }
    return { ...exam, scores, fullMarks };
  };

  // 本地考试：先按对方墓碑同步移除较旧记录
  const examMap = new Map();
  let removedExams = 0;
  for (const localExam of localExams) {
    const incDelAt = incExamDel[localExam.id];
    if (typeof incDelAt === 'string' && parseTime(incDelAt) > parseTime(localExam.updatedAt)) {
      removedExams++;
      continue;
    }
    examMap.set(localExam.id, stripRemovedFromExam(localExam));
  }

  let addedExams = 0;
  let updatedExams = 0;
  let keptLocalExams = 0;

  for (const rawExam of incomingExams) {
    const remapped = remapExam(rawExam);
    const tombAt = mergedExamDel[remapped.id];
    if (typeof tombAt === 'string') {
      if (parseTime(tombAt) >= parseTime(remapped.updatedAt)) {
        // 墓碑更新或同时：跳过不复活
        continue;
      }
      // 导入记录比删除墓碑更新：采纳并清除旧墓碑
      delete mergedExamDel[remapped.id];
    }

    const localExam = examMap.get(remapped.id);
    if (!localExam) {
      examMap.set(remapped.id, remapped);
      addedExams++;
    } else if (parseTime(remapped.updatedAt) > parseTime(localExam.updatedAt)) {
      examMap.set(remapped.id, remapped);
      updatedExams++;
    } else {
      keptLocalExams++;
    }
  }

  // 合并目标分：保留本地已有设置，清理已删科目，补入新增科目/缺失键的目标分
  const mergedTargets = { ...(localState?.settings?.targets ?? {}) };
  for (const sid of removedSubjectIds) {
    delete mergedTargets[sid];
  }
  if (incomingState?.settings?.targets && typeof incomingState.settings.targets === 'object') {
    for (const [k, v] of Object.entries(incomingState.settings.targets)) {
      if (k !== 'total' && removedSubjectIds.has(k)) continue;
      const targetKey = k === 'total' ? 'total' : subjectIdMap.get(k) ?? k;
      if (targetKey !== 'total' && removedSubjectIds.has(targetKey)) continue;
      if (mergedTargets[targetKey] === undefined) mergedTargets[targetKey] = v;
    }
  }

  const mergedState = normalizeState({
    subjects: mergedSubjects,
    exams: Array.from(examMap.values()),
    settings: {
      ...(localState?.settings ?? {}),
      targets: mergedTargets,
    },
    meta: {
      ...(localState?.meta ?? {}),
      seeded: true,
      deletions: {
        exams: mergedExamDel,
        subjects: mergedSubjDel,
      },
    },
  });

  return {
    state: mergedState,
    stats: {
      addedExams,
      updatedExams,
      keptLocalExams,
      removedExams,
      addedSubjects,
      alignedSubjects,
      removedSubjects,
    },
  };
}
