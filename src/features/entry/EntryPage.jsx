import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, RotateCcw, StickyNote, Trash2, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/uiStore';
import { EXAM_TYPES } from '../../store/defaults';
import { computeExam, isNum } from '../../lib/scoring';
import { fmtNum, fmtPct } from '../../lib/format';
import { isValidDateStr, todayStr, uid } from '../../lib/id';
import { Card, PageHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Segmented } from '../../components/ui/Segmented';
import { Badge } from '../../components/ui/Badge';
import { Switch } from '../../components/ui/Switch';
import { ConfirmDialog } from '../../components/ui/Modal';
import { AiFillSlot } from './AiFillSlot';

const numToStr = (v) => (isNum(v) ? String(v) : '');

function buildInitialDraft(existing, subjects) {
  const fullMarks = {};
  const scores = {};
  for (const s of subjects) {
    fullMarks[s.id] = numToStr(existing?.fullMarks?.[s.id] ?? s.fullMark);
    const en = existing?.scores?.[s.id];
    scores[s.id] = {
      raw: numToStr(en?.raw),
      scaled: numToStr(en?.scaled),
      classRank: numToStr(en?.classRank),
      gradeRank: numToStr(en?.gradeRank),
    };
  }
  return {
    name: existing?.name ?? '',
    date: existing?.date ?? todayStr(),
    type: existing?.type ?? 'major',
    totalRanks: {
      classRank: numToStr(existing?.totalRanks?.classRank),
      gradeRank: numToStr(existing?.totalRanks?.gradeRank),
    },
    fullMarks,
    scores,
    note: existing?.note ?? '',
  };
}

function parseFullMark(str) {
  const s = String(str ?? '').trim();
  if (!s) return { value: null, error: '请填写满分' };
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return { value: null, error: '满分须大于 0' };
  return { value: n, error: null };
}

function parseScoreField(str, max) {
  const s = String(str ?? '').trim();
  if (!s) return { value: null, error: null };
  const n = Number(s);
  if (!Number.isFinite(n)) return { value: null, error: '请输入有效数字' };
  if (n < 0) return { value: null, error: '禁止输入负数' };
  if (isNum(max) && n > max) return { value: null, error: `不能超过本场满分 ${fmtNum(max)}` };
  return { value: n, error: null };
}

function parseRankField(str) {
  const s = String(str ?? '').trim();
  if (!s) return { value: null, error: null };
  if (!/^\d+$/.test(s) || Number(s) < 1) return { value: null, error: '排名须为 ≥1 的整数' };
  return { value: Number(s), error: null };
}

export default function EntryPage() {
  const subjects = useAppStore((s) => s.subjects);
  const exams = useAppStore((s) => s.exams);
  const addSubject = useAppStore((s) => s.addSubject);
  const upsertExam = useAppStore((s) => s.upsertExam);
  const deleteExam = useAppStore((s) => s.deleteExam);

  const editingExamId = useUiStore((s) => s.editingExamId);
  const clearEditingExam = useUiStore((s) => s.clearEditingExam);
  const navigate = useUiStore((s) => s.navigate);
  const toast = useUiStore((s) => s.toast);

  const existingExam = useMemo(
    () => (editingExamId ? exams.find((e) => e.id === editingExamId) ?? null : null),
    [editingExamId, exams],
  );
  const isEditing = !!existingExam;

  const [draft, setDraft] = useState(() => buildInitialDraft(existingExam, subjects));
  // AI 识别的暂存新科目（点击保存考试时才正式写入 useAppStore，避免污染科目表）
  const [pendingSubjects, setPendingSubjects] = useState([]);
  // 考后备注默认收起（仅编辑模式且原本已有备注时自动展开）
  const [noteOpen, setNoteOpen] = useState(() => !!(existingExam?.note?.trim()));
  const [editingFullIds, setEditingFullIds] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [aiFilled, setAiFilled] = useState({});

  const allSubjects = useMemo(
    () => (pendingSubjects.length > 0 ? [...subjects, ...pendingSubjects] : subjects),
    [subjects, pendingSubjects],
  );

  // 保活模式：切换「新建 ↔ 编辑」时暂存未提交新建草稿，横滑切走/半途拉出弹回绝不丢稿
  const newDraftCacheRef = useRef(null);
  const prevEditingIdRef = useRef(editingExamId ?? null);
  const draftStateRef = useRef(null);
  const touchedFullMarksRef = useRef(new Set());
  const dateTouchedRef = useRef(false);
  draftStateRef.current = {
    draft,
    noteOpen,
    editingFullIds,
    aiFilled,
    pendingSubjects,
    touchedFullMarks: new Set(touchedFullMarksRef.current),
    dateTouched: dateTouchedRef.current,
  };
  const subjectsRef = useRef(subjects);
  subjectsRef.current = subjects;
  const allSubjectsRef = useRef(allSubjects);
  allSubjectsRef.current = allSubjects;
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;

  // 若正在编辑的考试在总表/合并备份中被删除，自动退回新建模式防悬空
  useEffect(() => {
    if (editingExamId && !existingExam) {
      clearEditingExam();
    }
  }, [editingExamId, existingExam, clearEditingExam]);

  // 跨午夜回到新建模式时自动刷新今天日期（未手动修改过日期时）
  useEffect(() => {
    const onPaneVisible = (e) => {
      if (e?.detail?.page !== 'entry') return;
      if (isEditingRef.current || dateTouchedRef.current) return;
      const today = todayStr();
      setDraft((prev) => (prev.date === today ? prev : { ...prev, date: today }));
    };
    window.addEventListener('scoretrail:pane-visible', onPaneVisible);
    return () => window.removeEventListener('scoretrail:pane-visible', onPaneVisible);
  }, []);

  // 响应「卡片自动收纳」：仅收起空备注与未偏离全局满分（且无校验错误）的满分编辑栏
  useEffect(() => {
    const onCollapse = (e) => {
      if (e?.detail?.page !== 'entry') return;
      const snap = draftStateRef.current;
      if (!snap) return;
      if (!snap.draft?.note?.trim()) {
        setNoteOpen(false);
      }
      setEditingFullIds((prev) => {
        const curKeys = Object.keys(prev).filter((k) => prev[k]);
        if (curKeys.length === 0) return prev;
        let changed = false;
        const next = { ...prev };
        for (const sid of curKeys) {
          const subj = allSubjectsRef.current.find((s) => s.id === sid);
          if (!subj) continue;
          const fmStr = String(snap.draft?.fullMarks?.[sid] ?? subj.fullMark).trim();
          const fmNum = Number(fmStr);
          const isValid = fmStr !== '' && Number.isFinite(fmNum) && fmNum > 0;
          const isDefault = isValid && fmNum === subj.fullMark;
          if (isDefault) {
            delete next[sid];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    };
    window.addEventListener('scoretrail:card-collapse', onCollapse);
    return () => window.removeEventListener('scoretrail:card-collapse', onCollapse);
  }, []);

  useEffect(() => {
    const prevId = prevEditingIdRef.current;
    const nextId = editingExamId ?? null;
    if (prevId === nextId) return;
    prevEditingIdRef.current = nextId;

    // 离开新建模式时缓存未提交的新建草稿
    if (prevId === null && nextId !== null) {
      newDraftCacheRef.current = draftStateRef.current;
    }

    if (nextId === null) {
      const cached = newDraftCacheRef.current;
      if (cached) {
        setDraft(cached.draft);
        setNoteOpen(cached.noteOpen);
        setEditingFullIds(cached.editingFullIds);
        setAiFilled(cached.aiFilled);
        setPendingSubjects(cached.pendingSubjects ?? []);
        touchedFullMarksRef.current = new Set(cached.touchedFullMarks ?? []);
        dateTouchedRef.current = Boolean(cached.dateTouched);
      } else {
        setDraft(buildInitialDraft(null, subjects));
        setNoteOpen(false);
        setEditingFullIds({});
        setAiFilled({});
        setPendingSubjects([]);
        touchedFullMarksRef.current = new Set();
        dateTouchedRef.current = false;
      }
    } else {
      const targetExam = exams.find((e) => e.id === nextId) ?? null;
      setDraft(buildInitialDraft(targetExam, subjects));
      setNoteOpen(Boolean(targetExam?.note?.trim()));
      setEditingFullIds({});
      setAiFilled({});
      setPendingSubjects([]);
      touchedFullMarksRef.current = new Set();
      dateTouchedRef.current = Boolean(targetExam);
    }

    setSubmitted(false);
    setNameTouched(false);
    setConfirmDeleteOpen(false);

    const scroller = document.querySelector('[data-pane-scroll="entry"]');
    if (scroller) scroller.scrollTop = 0;
  }, [editingExamId, exams, subjects]);

  // 设置页变更科目时非破坏性补齐缺失键，且新建模式下自动同步未手改的全局满分
  useEffect(() => {
    setDraft((prev) => {
      let changed = false;
      const nextFullMarks = { ...prev.fullMarks };
      const nextScores = { ...prev.scores };
      for (const s of subjects) {
        const expectedFm = numToStr(s.fullMark);
        if (nextFullMarks[s.id] === undefined) {
          nextFullMarks[s.id] = expectedFm;
          changed = true;
        } else if (
          !isEditingRef.current &&
          !touchedFullMarksRef.current.has(s.id) &&
          nextFullMarks[s.id] !== expectedFm
        ) {
          nextFullMarks[s.id] = expectedFm;
          changed = true;
        }
        if (!nextScores[s.id]) {
          nextScores[s.id] = { raw: '', scaled: '', classRank: '', gradeRank: '' };
          changed = true;
        }
      }
      return changed ? { ...prev, fullMarks: nextFullMarks, scores: nextScores } : prev;
    });

    // 若设置页已手动添加与暂存新科同名的科目，自动清理对应暂存占位并保持数据不丢
    setPendingSubjects((prev) => {
      if (prev.length === 0) return prev;
      const existingNames = new Set(subjects.map((s) => s.name.trim()));
      const filtered = prev.filter((ps) => !existingNames.has(ps.name.trim()));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [subjects]);

  const clearAiMark = useCallback((key) => {
    setAiFilled((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const aiFilledCount = useMemo(() => Object.keys(aiFilled).length, [aiFilled]);
  const aiInputCls = (key, err) =>
    err ? 'field-error' : aiFilled[key] ? 'border-accent/65 bg-accent-soft/20 ring-1 ring-accent/20' : '';

  const fieldRefs = useRef({});
  const registerRef = (key) => (el) => {
    if (el) fieldRefs.current[key] = el;
    else delete fieldRefs.current[key];
  };

  // 第二阶段 AI 智能填表安全回填接口（缺失科目先暂存为待确认新科卡片，点击保存考试时再正式写入科目列表）
  const handleApplyDraft = useCallback(
    (incoming, filledKeys = [], meta = {}) => {
      if (!incoming || typeof incoming !== 'object') return;
      const existingSubjects = useAppStore.getState().subjects;
      const pendingNew = Array.isArray(meta?.pendingNewSubjects) ? meta.pendingNewSubjects : [];
      const dateExtracted = Boolean(meta?.dateExtracted);

      const nextMarks = {};
      for (const k of filledKeys) nextMarks[k] = true;

      const addedPendingList = [];
      const mergedScoresPatch = { ...(incoming.scores ?? {}) };
      const mergedFullMarksPatch = { ...(incoming.fullMarks ?? {}) };
      const newPendingNames = [];

      if (pendingNew.length > 0) {
        setPendingSubjects((prevPending) => {
          const nextPending = [...prevPending];
          for (const ns of pendingNew) {
            const cleanName = String(ns.name ?? '').trim();
            if (!cleanName) continue;
            const existSubj = existingSubjects.find((s) => s.name.trim() === cleanName);
            let targetSubj = existSubj ?? nextPending.find((s) => s.name.trim() === cleanName);
            if (!targetSubj) {
              targetSubj = {
                id: `tmp_subj_${uid('ai')}`,
                name: cleanName,
                fullMark: ns.fullMark,
                scaled: Boolean(ns.scaled),
                isPendingAi: true,
              };
              nextPending.push(targetSubj);
              addedPendingList.push(targetSubj);
              newPendingNames.push(cleanName);
            }
            if (ns.scorePatch && Object.keys(ns.scorePatch).length > 0) {
              mergedScoresPatch[targetSubj.id] = {
                ...(mergedScoresPatch[targetSubj.id] ?? {}),
                ...ns.scorePatch,
              };
              for (const field of Object.keys(ns.scorePatch)) {
                nextMarks[`score.${targetSubj.id}.${field}`] = true;
              }
            }
            if (ns.examFullMark) {
              mergedFullMarksPatch[targetSubj.id] = ns.examFullMark;
              nextMarks[`fm.${targetSubj.id}`] = true;
              touchedFullMarksRef.current.add(targetSubj.id);
            }
          }
          return nextPending;
        });
      }

      const targetSubjects = [...existingSubjects, ...addedPendingList];
      if (dateExtracted) {
        dateTouchedRef.current = true;
      }

      setDraft((prev) => {
        const nextScores = { ...prev.scores };
        const nextFullMarks = { ...prev.fullMarks };

        for (const s of targetSubjects) {
          if (nextFullMarks[s.id] === undefined) {
            nextFullMarks[s.id] = numToStr(s.fullMark);
          }
          if (!nextScores[s.id]) {
            nextScores[s.id] = { raw: '', scaled: '', classRank: '', gradeRank: '' };
          }
        }

        // 同时应用暂存新科的分数与满分
        for (const [sid, inc] of Object.entries(mergedScoresPatch)) {
          if (!inc) continue;
          const prevEn = nextScores[sid] ?? { raw: '', scaled: '', classRank: '', gradeRank: '' };
          nextScores[sid] = {
            raw: inc.raw !== undefined ? numToStr(inc.raw) : prevEn.raw ?? '',
            scaled: inc.scaled !== undefined ? numToStr(inc.scaled) : prevEn.scaled ?? '',
            classRank: inc.classRank !== undefined ? numToStr(inc.classRank) : prevEn.classRank ?? '',
            gradeRank: inc.gradeRank !== undefined ? numToStr(inc.gradeRank) : prevEn.gradeRank ?? '',
          };
        }
        for (const [sid, fmVal] of Object.entries(mergedFullMarksPatch)) {
          if (isNum(fmVal) && fmVal > 0) {
            nextFullMarks[sid] = String(fmVal);
            touchedFullMarksRef.current.add(sid);
          }
        }

        const shouldUpdateDate =
          dateExtracted && typeof incoming.date === 'string' && isValidDateStr(incoming.date);
        return {
          name: typeof incoming.name === 'string' ? incoming.name : prev.name,
          date: shouldUpdateDate ? incoming.date : (isValidDateStr(prev.date) ? prev.date : todayStr()),
          type: incoming.type && EXAM_TYPES.some((t) => t.key === incoming.type) ? incoming.type : prev.type,
          totalRanks: {
            classRank:
              incoming.totalRanks?.classRank !== undefined
                ? numToStr(incoming.totalRanks.classRank)
                : prev.totalRanks.classRank,
            gradeRank:
              incoming.totalRanks?.gradeRank !== undefined
                ? numToStr(incoming.totalRanks.gradeRank)
                : prev.totalRanks.gradeRank,
          },
          fullMarks: nextFullMarks,
          scores: nextScores,
          note: typeof incoming.note === 'string' ? incoming.note : prev.note,
        };
      });

      const expandIds = {};
      for (const [sid, fmVal] of Object.entries(mergedFullMarksPatch)) {
        if (isNum(fmVal) && fmVal > 0) {
          expandIds[sid] = true;
        }
      }
      if (Object.keys(expandIds).length > 0) {
        setEditingFullIds((prev) => ({ ...prev, ...expandIds }));
      }
      if (incoming.note?.trim()) setNoteOpen(true);

      setAiFilled(nextMarks);
      const totalFilled = Object.keys(nextMarks).length;
      if (newPendingNames.length > 0) {
        toast(`AI 已填入 ${totalFilled} 项数据，并暂存新科：${newPendingNames.join('、')}（点击保存后加入科目表）`);
      } else {
        toast(`AI 已填入 ${totalFilled} 项数据，请核对无误后点击保存`);
      }
    },
    [toast],
  );

  const handleRemovePendingSubject = useCallback((tempId) => {
    setPendingSubjects((prev) => prev.filter((ps) => ps.id !== tempId));
    setDraft((prev) => {
      const nextScores = { ...prev.scores };
      const nextFullMarks = { ...prev.fullMarks };
      delete nextScores[tempId];
      delete nextFullMarks[tempId];
      return { ...prev, scores: nextScores, fullMarks: nextFullMarks };
    });
    setAiFilled((prev) => {
      const next = {};
      for (const [k, v] of Object.entries(prev)) {
        if (k === `fm.${tempId}` || k.startsWith(`score.${tempId}.`)) continue;
        next[k] = v;
      }
      return next;
    });
    setEditingFullIds((prev) => {
      if (!prev[tempId]) return prev;
      const next = { ...prev };
      delete next[tempId];
      return next;
    });
    touchedFullMarksRef.current.delete(tempId);
  }, []);

  const handleTogglePendingScaled = useCallback((tempId, nextScaled) => {
    setPendingSubjects((prev) =>
      prev.map((ps) => (ps.id === tempId ? { ...ps, scaled: nextScaled } : ps)),
    );
  }, []);

  // 实时解析与校验（覆盖已存科目与待确认 AI 暂存新科）
  const validation = useMemo(() => {
    const errors = {};
    const parsedFullMarks = {};
    const parsedScores = {};

    const nameErr = !draft.name.trim() ? '请填写考试名称' : null;
    if (nameErr && (submitted || nameTouched)) errors.name = nameErr;
    const dateErr = !isValidDateStr(draft.date) ? '请选择有效日期（YYYY-MM-DD）' : null;
    if (dateErr) errors.date = dateErr;

    const totalClass = parseRankField(draft.totalRanks.classRank);
    const totalGrade = parseRankField(draft.totalRanks.gradeRank);
    if (totalClass.error) errors['total.classRank'] = totalClass.error;
    if (totalGrade.error) errors['total.gradeRank'] = totalGrade.error;

    for (const s of allSubjects) {
      const fmStr = draft.fullMarks[s.id] ?? String(s.fullMark);
      const fm = parseFullMark(fmStr);
      if (fm.error) errors[`fm.${s.id}`] = fm.error;
      const effectiveMax = fm.value ?? s.fullMark;
      parsedFullMarks[s.id] = effectiveMax;

      const cur = draft.scores[s.id] ?? { raw: '', scaled: '', classRank: '', gradeRank: '' };
      const raw = parseScoreField(cur.raw, effectiveMax);
      const scaled = s.scaled ? parseScoreField(cur.scaled, effectiveMax) : { value: null, error: null };
      const cr = parseRankField(cur.classRank);
      const gr = parseRankField(cur.gradeRank);

      if (raw.error) errors[`score.${s.id}.raw`] = raw.error;
      if (scaled.error) errors[`score.${s.id}.scaled`] = scaled.error;
      if (cr.error) errors[`score.${s.id}.classRank`] = cr.error;
      if (gr.error) errors[`score.${s.id}.gradeRank`] = gr.error;

      // 隐藏赋分保留保护：全局关闭赋分制时，原记录若曾录过赋分且本场保留数据则原样保留
      const preservedScaled =
        !s.scaled && isNum(existingExam?.scores?.[s.id]?.scaled) ? existingExam.scores[s.id].scaled : null;
      const finalScaled = s.scaled ? scaled.value : preservedScaled;

      const hasAny =
        isNum(raw.value) || isNum(finalScaled) || isNum(cr.value) || isNum(gr.value);
      if (hasAny) {
        parsedScores[s.id] = {
          raw: raw.value,
          scaled: finalScaled,
          classRank: cr.value,
          gradeRank: gr.value,
        };
      }
    }

    const previewExam = {
      id: '__preview__',
      scores: parsedScores,
      fullMarks: parsedFullMarks,
    };
    const comp = computeExam(previewExam, allSubjects);

    return {
      errors,
      rawNameErr: nameErr,
      parsedFullMarks,
      parsedScores,
      totalRanks: { classRank: totalClass.value, gradeRank: totalGrade.value },
      comp,
      hasAnyData:
        Object.keys(parsedScores).length > 0 ||
        isNum(totalClass.value) ||
        isNum(totalGrade.value),
    };
  }, [draft, allSubjects, existingExam, submitted, nameTouched]);

  const setScoreField = (sid, field, val) =>
    setDraft((prev) => ({
      ...prev,
      scores: {
        ...prev.scores,
        [sid]: { ...prev.scores[sid], [field]: val },
      },
    }));

  const setFullMarkField = (sid, val) => {
    touchedFullMarksRef.current.add(sid);
    setDraft((prev) => ({
      ...prev,
      fullMarks: { ...prev.fullMarks, [sid]: val },
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitted(true);
    setNameTouched(true);

    const allErrorKeys = [];
    if (validation.rawNameErr) allErrorKeys.push('name');
    if (!isValidDateStr(draft.date)) allErrorKeys.push('date');
    for (const k of Object.keys(validation.errors)) {
      if (!allErrorKeys.includes(k)) allErrorKeys.push(k);
    }

    if (allErrorKeys.length > 0) {
      const firstKey = allErrorKeys[0];
      const targetEl = fieldRefs.current[firstKey];
      if (targetEl) {
        targetEl.focus({ preventScroll: true });
        const scroller = document.querySelector('[data-pane-scroll="entry"]');
        if (scroller) {
          const sRect = scroller.getBoundingClientRect();
          const tRect = targetEl.getBoundingClientRect();
          const targetTop = Math.max(0, scroller.scrollTop + (tRect.top - sRect.top) - sRect.height * 0.35);
          scroller.scrollTo({ top: targetTop, behavior: 'smooth' });
        }
      }
      toast('请先修正标红项', 'error');
      return;
    }

    if (!validation.hasAnyData) {
      toast('请至少录入一科分数或排名', 'error');
      return;
    }

    // 校验通过即将入库：把仍在列表中的 AI 暂存新科正式写入 useAppStore 并重映射临时 ID
    const idRemap = {};
    const committedSubjectNames = [];
    if (pendingSubjects.length > 0) {
      for (const ps of pendingSubjects) {
        if (!validation.parsedScores[ps.id]) continue;
        const latestSubjects = useAppStore.getState().subjects;
        const existing = latestSubjects.find((s) => s.name.trim() === ps.name.trim());
        if (existing) {
          idRemap[ps.id] = existing.id;
        } else {
          const fmVal = validation.parsedFullMarks[ps.id] || ps.fullMark;
          const realId = addSubject({ name: ps.name, fullMark: fmVal, scaled: ps.scaled });
          idRemap[ps.id] = realId;
          committedSubjectNames.push(ps.name);
        }
      }
    }

    const finalScores = {};
    for (const [sid, en] of Object.entries(validation.parsedScores)) {
      const realId = idRemap[sid] ?? sid;
      finalScores[realId] = en;
    }

    // 仅写入已录入成绩科目（或相对全局满分有显式自定义的科目）的 fullMarks 快照，杜绝未考科目误标警告
    const latestSubjectMap = new Map(useAppStore.getState().subjects.map((s) => [s.id, s]));
    const finalFullMarks = {};
    for (const [sid, fmVal] of Object.entries(validation.parsedFullMarks)) {
      const realId = idRemap[sid] ?? sid;
      if (finalScores[realId]) {
        finalFullMarks[realId] = fmVal;
      } else {
        const globalFm = latestSubjectMap.get(realId)?.fullMark;
        if (isNum(globalFm) && fmVal !== globalFm && touchedFullMarksRef.current.has(sid)) {
          finalFullMarks[realId] = fmVal;
        }
      }
    }

    const payload = {
      id: existingExam?.id ?? uid('exam'),
      name: draft.name.trim(),
      date: draft.date,
      type: draft.type,
      scores: finalScores,
      fullMarks: finalFullMarks,
      totalRanks: validation.totalRanks,
      note: draft.note.trim(),
      isSample: existingExam?.isSample ?? false,
      createdAt: existingExam?.createdAt,
    };

    upsertExam(payload);
    const addedHint =
      committedSubjectNames.length > 0 ? `（已新增科目：${committedSubjectNames.join('、')}）` : '';
    toast(`${isEditing ? '已更新考试成绩' : '已保存新考试成绩'}${addedHint}`);

    setPendingSubjects([]);
    touchedFullMarksRef.current = new Set();
    dateTouchedRef.current = false;
    if (isEditing) {
      navigate('records', { source: 'click', editingExamId: null });
    } else {
      newDraftCacheRef.current = null;
      setDraft(buildInitialDraft(null, useAppStore.getState().subjects));
      setNoteOpen(false);
      setEditingFullIds({});
      setAiFilled({});
      setSubmitted(false);
      setNameTouched(false);
      const scroller = document.querySelector('[data-pane-scroll="entry"]');
      if (scroller) scroller.scrollTop = 0;
      navigate('dashboard', { source: 'click', editingExamId: null });
    }
  };

  const handleDelete = () => {
    if (!existingExam) return;
    deleteExam(existingExam.id);
    setConfirmDeleteOpen(false);
    toast('已删除考试记录');
    navigate('records', { source: 'click', editingExamId: null });
  };

  const { comp, errors } = validation;

  return (
    <div className="space-y-4 md:space-y-5">
      <PageHeader
        title={isEditing ? '编辑 / 补录成绩' : '录入成绩'}
        subtitle={
          isEditing
            ? `正在编辑「${existingExam.name}」 · 所有字段均支持分批补录`
            : '支持留空分批补录、单场临时调整满分及双总分实时核算'
        }
        actions={
          isEditing && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => navigate('entry', { editingExamId: null })}>
                <Plus size={14} />
                新建一场
              </Button>
              <Button variant="danger-soft" size="sm" onClick={() => setConfirmDeleteOpen(true)}>
                <Trash2 size={14} />
                删除
              </Button>
            </div>
          )
        }
      />

      {/* 第二阶段 AI 一键智能填表 */}
      <AiFillSlot
        subjects={subjects}
        editingExamId={editingExamId}
        onApplyDraft={handleApplyDraft}
        lastFilledCount={aiFilledCount}
      />

      <form onSubmit={handleSubmit} noValidate aria-label="考试成绩录入表单" className="space-y-4">
        {/* 基本信息 */}
        <Card className="p-4 md:p-5">
          <div className="mb-3.5 text-sm font-semibold">基本信息</div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label htmlFor="exam-name" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-fg-2">
                <span>
                  考试名称 <span className="text-danger">*</span>
                </span>
                {aiFilled.name && <Badge tone="accent">AI</Badge>}
              </label>
              <input
                ref={registerRef('name')}
                id="exam-name"
                name="name"
                type="text"
                maxLength={60}
                placeholder="例如：高二下 3 月月考"
                value={draft.name}
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? 'exam-name-err' : undefined}
                onBlur={() => setNameTouched(true)}
                onChange={(e) => {
                  clearAiMark('name');
                  setDraft((prev) => ({ ...prev, name: e.target.value }));
                }}
                className={`field ${aiInputCls('name', errors.name)}`}
              />
              {errors.name && (
                <p id="exam-name-err" className="mt-1 text-[11px] text-danger">
                  {errors.name}
                </p>
              )}
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="exam-date" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-fg-2">
                <span>
                  考试日期 <span className="text-danger">*</span>
                </span>
                {aiFilled.date && <Badge tone="accent">AI</Badge>}
              </label>
              <input
                ref={registerRef('date')}
                id="exam-date"
                name="date"
                type="date"
                value={draft.date}
                aria-invalid={!!errors.date}
                aria-describedby={errors.date ? 'exam-date-err' : undefined}
                onChange={(e) => {
                  clearAiMark('date');
                  dateTouchedRef.current = true;
                  setDraft((prev) => ({ ...prev, date: e.target.value }));
                }}
                className={`field num ${aiInputCls('date', errors.date)}`}
              />
              {errors.date && (
                <p id="exam-date-err" className="mt-1 text-[11px] text-danger">
                  {errors.date}
                </p>
              )}
            </div>

            <div className="sm:col-span-4">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-fg-2">
                <span>考试类型</span>
                {aiFilled.type && <Badge tone="accent">AI</Badge>}
              </span>
              <Segmented
                value={draft.type}
                onChange={(v) => {
                  clearAiMark('type');
                  setDraft((prev) => ({ ...prev, type: v }));
                }}
                options={EXAM_TYPES.map((t) => ({ value: t.key, label: t.label }))}
                className="h-10 w-full justify-between"
              />
            </div>
          </div>

          {/* 总分排名 */}
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 sm:max-w-sm">
            <div>
              <label htmlFor="total-class-rank" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-fg-2">
                <span>总分班级排名</span>
                {aiFilled['total.classRank'] && <Badge tone="accent">AI</Badge>}
              </label>
              <input
                ref={registerRef('total.classRank')}
                id="total-class-rank"
                name="totalClassRank"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="选填"
                value={draft.totalRanks.classRank}
                aria-invalid={!!errors['total.classRank']}
                aria-describedby={errors['total.classRank'] ? 'total-cr-err' : undefined}
                onChange={(e) => {
                  clearAiMark('total.classRank');
                  setDraft((prev) => ({
                    ...prev,
                    totalRanks: { ...prev.totalRanks, classRank: e.target.value },
                  }));
                }}
                className={`field num ${aiInputCls('total.classRank', errors['total.classRank'])}`}
              />
              {errors['total.classRank'] && (
                <p id="total-cr-err" className="mt-1 text-[11px] text-danger">
                  {errors['total.classRank']}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="total-grade-rank" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-fg-2">
                <span>总分年级排名</span>
                {aiFilled['total.gradeRank'] && <Badge tone="accent">AI</Badge>}
              </label>
              <input
                ref={registerRef('total.gradeRank')}
                id="total-grade-rank"
                name="totalGradeRank"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="选填"
                value={draft.totalRanks.gradeRank}
                aria-invalid={!!errors['total.gradeRank']}
                aria-describedby={errors['total.gradeRank'] ? 'total-gr-err' : undefined}
                onChange={(e) => {
                  clearAiMark('total.gradeRank');
                  setDraft((prev) => ({
                    ...prev,
                    totalRanks: { ...prev.totalRanks, gradeRank: e.target.value },
                  }));
                }}
                className={`field num ${aiInputCls('total.gradeRank', errors['total.gradeRank'])}`}
              />
              {errors['total.gradeRank'] && (
                <p id="total-gr-err" className="mt-1 text-[11px] text-danger">
                  {errors['total.gradeRank']}
                </p>
              )}
            </div>
          </div>
        </Card>

        {/* 实时双总分与得分率预览条 */}
        <Card className="border-accent/25 bg-accent-soft/45 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {comp.hasScaledSubject ? (
                <>
                  <div>
                    <div className="text-[11px] text-fg-3">赋分总分预览</div>
                    <div
                      className={`num text-lg font-semibold ${
                        comp.scaledTotal == null && comp.scaledPending.length ? 'text-warning' : 'text-fg'
                      }`}
                    >
                      {comp.scaledTotal != null
                        ? fmtNum(comp.scaledTotal)
                        : comp.scaledPending.length
                          ? '待赋分'
                          : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-fg-3">原始总分预览</div>
                    <div
                      className={`num text-lg font-semibold ${
                        comp.rawTotal == null && comp.rawPending.length ? 'text-warning' : 'text-fg'
                      }`}
                    >
                      {comp.rawTotal != null
                        ? fmtNum(comp.rawTotal)
                        : comp.rawPending.length
                          ? '待补原始分'
                          : '—'}
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <div className="text-[11px] text-fg-3">总分预览</div>
                  <div className="num text-lg font-semibold">
                    {comp.rawTotal != null ? fmtNum(comp.rawTotal) : '—'}
                  </div>
                </div>
              )}
              <div>
                <div className="text-[11px] text-fg-3">总分得分率</div>
                <div className="num text-lg font-semibold text-accent">{fmtPct(comp.rate)}</div>
              </div>
            </div>
            <div className="num text-right text-xs text-fg-2">
              <div>
                已填 {comp.subjectCount} 科 · 本场满分和 {fmtNum(comp.fullSum)}
                {comp.rateBasis === 'raw' && <span className="ml-1 text-warning">（按原始分）</span>}
              </div>
              {comp.scaledPending.length > 0 && (
                <div className="mt-0.5 text-[11px] text-warning">缺赋分：{comp.scaledPending.join('、')}</div>
              )}
              {comp.rawPending.length > 0 && (
                <div className="mt-0.5 text-[11px] text-warning">缺原始分：{comp.rawPending.join('、')}</div>
              )}
              {aiFilledCount > 0 && (
                <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-accent">
                  <span>含 {aiFilledCount} 项 AI 回填，请核对后保存</span>
                  <button
                    type="button"
                    onClick={() => setAiFilled({})}
                    className="underline decoration-accent/50 hover:opacity-80"
                  >
                    清除标记
                  </button>
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* 各科成绩录入卡片网格（含 AI 暂存待确认新科） */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {allSubjects.map((s) => {
            const isPendingAi = Boolean(s.isPendingAi);
            const cur = draft.scores[s.id] ?? { raw: '', scaled: '', classRank: '', gradeRank: '' };
            const fmStr = draft.fullMarks[s.id] ?? String(s.fullMark);
            const fmNum = Number(fmStr);
            const isCustomFull = Number.isFinite(fmNum) && fmNum > 0 && fmNum !== s.fullMark;
            const showFullEditor = !!editingFullIds[s.id] || !!errors[`fm.${s.id}`];

            const rawErr = errors[`score.${s.id}.raw`];
            const scaledErr = errors[`score.${s.id}.scaled`];
            const crErr = errors[`score.${s.id}.classRank`];
            const grErr = errors[`score.${s.id}.gradeRank`];
            const fmErr = errors[`fm.${s.id}`];

            return (
              <Card
                key={s.id}
                data-pending-subject={isPendingAi ? s.name : undefined}
                className={`p-4 ${isPendingAi ? 'border-accent/45 bg-accent-soft/15' : ''}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[15px] font-semibold">{s.name}</span>
                    {isPendingAi && <Badge tone="accent">AI 新科 · 保存时加入</Badge>}
                    {s.scaled && <Badge tone="accent">赋分制</Badge>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-expanded={showFullEditor}
                      onClick={() =>
                        setEditingFullIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                      }
                      className={`num rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                        isCustomFull
                          ? 'border-warning/40 bg-warning/10 text-warning'
                          : 'border-line bg-muted/50 text-fg-2 hover:bg-muted'
                      }`}
                    >
                      {isCustomFull ? `本场满分 ${fmStr}（全局 ${s.fullMark}）` : `满分 ${fmStr || s.fullMark}`}
                    </button>
                    {isPendingAi && (
                      <button
                        type="button"
                        aria-label={`移除暂存新科${s.name}`}
                        title={`移除暂存新科「${s.name}」`}
                        onClick={() => handleRemovePendingSubject(s.id)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-fg-3 transition hover:bg-danger/12 hover:text-danger"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
                {isPendingAi && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-surface/75 px-2.5 py-1.5 text-[11px] text-fg-2">
                    <span>保存本场考试时加入「科目与分值」</span>
                    <div className="flex items-center gap-1.5">
                      <span>赋分制</span>
                      <Switch
                        checked={Boolean(s.scaled)}
                        onChange={(v) => handleTogglePendingScaled(s.id, v)}
                        ariaLabel={`暂存新科${s.name}赋分制开关`}
                      />
                    </div>
                  </div>
                )}

                {/* 单场临时修改某科卷面满分 */}
                <div
                  className="ui-collapse"
                  data-open={showFullEditor ? 'true' : 'false'}
                  aria-hidden={!showFullEditor}
                  inert={!showFullEditor}
                >
                  <div className="ui-collapse-inner">
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl bg-muted/60 px-3 py-2">
                      <label htmlFor={`fm-${s.id}`} className="flex items-center gap-1 text-xs text-fg-2">
                        <span>本场卷面满分</span>
                        {aiFilled[`fm.${s.id}`] && <Badge tone="accent">AI</Badge>}
                      </label>
                      <input
                        ref={registerRef(`fm.${s.id}`)}
                        id={`fm-${s.id}`}
                        name={`fullMark_${s.id}`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={fmStr}
                        aria-invalid={!!fmErr}
                        onChange={(e) => {
                          clearAiMark(`fm.${s.id}`);
                          setFullMarkField(s.id, e.target.value);
                        }}
                        className={`field num h-8 w-24 text-xs ${aiInputCls(`fm.${s.id}`, fmErr)}`}
                      />
                      {isCustomFull && (
                        <button
                          type="button"
                          onClick={() => setFullMarkField(s.id, String(s.fullMark))}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-accent hover:bg-accent-soft"
                        >
                          <RotateCcw size={11} />
                          恢复全局 {s.fullMark}
                        </button>
                      )}
                      {fmErr && <p className="w-full text-[11px] text-danger">{fmErr}</p>}
                    </div>
                  </div>
                </div>

                {/* 分数输入 */}
                <div className={`mt-3 grid gap-2.5 ${s.scaled ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  <div>
                    <label htmlFor={`score-${s.id}-raw`} className="mb-1 flex items-center gap-1.5 text-xs text-fg-2">
                      <span>{s.scaled ? '原始分' : '分数'}</span>
                      {aiFilled[`score.${s.id}.raw`] && <Badge tone="accent">AI</Badge>}
                    </label>
                    <input
                      ref={registerRef(`score.${s.id}.raw`)}
                      id={`score-${s.id}-raw`}
                      name={`${s.id}_raw`}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder={s.scaled ? '卷面原始分' : '留空跳过'}
                      value={cur.raw}
                      aria-invalid={!!rawErr}
                      aria-describedby={rawErr ? `err-${s.id}-raw` : undefined}
                      onChange={(e) => {
                        clearAiMark(`score.${s.id}.raw`);
                        setScoreField(s.id, 'raw', e.target.value);
                      }}
                      className={`field num ${aiInputCls(`score.${s.id}.raw`, rawErr)}`}
                    />
                    {rawErr && (
                      <p id={`err-${s.id}-raw`} className="mt-1 text-[11px] text-danger">
                        {rawErr}
                      </p>
                    )}
                  </div>

                  {s.scaled && (
                    <div>
                      <label htmlFor={`score-${s.id}-scaled`} className="mb-1 flex items-center gap-1.5 text-xs text-fg-2">
                        <span>赋分</span>
                        {aiFilled[`score.${s.id}.scaled`] && <Badge tone="accent">AI</Badge>}
                      </label>
                      <input
                        ref={registerRef(`score.${s.id}.scaled`)}
                        id={`score-${s.id}-scaled`}
                        name={`${s.id}_scaled`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="未出可留空"
                        value={cur.scaled}
                        aria-invalid={!!scaledErr}
                        aria-describedby={scaledErr ? `err-${s.id}-scaled` : undefined}
                        onChange={(e) => {
                          clearAiMark(`score.${s.id}.scaled`);
                          setScoreField(s.id, 'scaled', e.target.value);
                        }}
                        className={`field num ${aiInputCls(`score.${s.id}.scaled`, scaledErr)}`}
                      />
                      {scaledErr && (
                        <p id={`err-${s.id}-scaled`} className="mt-1 text-[11px] text-danger">
                          {scaledErr}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* 单科排名 */}
                <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor={`rank-${s.id}-cr`} className="mb-1 flex items-center gap-1 text-[11px] text-fg-3">
                      <span>班级排名</span>
                      {aiFilled[`score.${s.id}.classRank`] && <Badge tone="accent">AI</Badge>}
                    </label>
                    <input
                      ref={registerRef(`score.${s.id}.classRank`)}
                      id={`rank-${s.id}-cr`}
                      name={`${s.id}_classRank`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="选填"
                      value={cur.classRank}
                      aria-invalid={!!crErr}
                      aria-describedby={crErr ? `err-${s.id}-cr` : undefined}
                      onChange={(e) => {
                        clearAiMark(`score.${s.id}.classRank`);
                        setScoreField(s.id, 'classRank', e.target.value);
                      }}
                      className={`field num h-9 text-xs ${aiInputCls(`score.${s.id}.classRank`, crErr)}`}
                    />
                    {crErr && (
                      <p id={`err-${s.id}-cr`} className="mt-1 text-[11px] text-danger">
                        {crErr}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor={`rank-${s.id}-gr`} className="mb-1 flex items-center gap-1 text-[11px] text-fg-3">
                      <span>年级排名</span>
                      {aiFilled[`score.${s.id}.gradeRank`] && <Badge tone="accent">AI</Badge>}
                    </label>
                    <input
                      ref={registerRef(`score.${s.id}.gradeRank`)}
                      id={`rank-${s.id}-gr`}
                      name={`${s.id}_gradeRank`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="选填"
                      value={cur.gradeRank}
                      aria-invalid={!!grErr}
                      aria-describedby={grErr ? `err-${s.id}-gr` : undefined}
                      onChange={(e) => {
                        clearAiMark(`score.${s.id}.gradeRank`);
                        setScoreField(s.id, 'gradeRank', e.target.value);
                      }}
                      className={`field num h-9 text-xs ${aiInputCls(`score.${s.id}.gradeRank`, grErr)}`}
                    />
                    {grErr && (
                      <p id={`err-${s.id}-gr`} className="mt-1 text-[11px] text-danger">
                        {grErr}
                      </p>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>

        {/* 无感备注折叠区域（表单最底部，默认收起） */}
        <Card className="overflow-hidden">
          <button
            type="button"
            aria-expanded={noteOpen}
            aria-controls="exam-note-panel"
            onClick={() => setNoteOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left text-sm font-medium transition hover:bg-muted/40"
          >
            <span className="flex items-center gap-2 text-fg-2">
              <StickyNote size={16} className={draft.note.trim() ? 'text-accent' : 'text-fg-3'} />
              <span>考后备注</span>
              {aiFilled.note && <Badge tone="accent">AI</Badge>}
              <span className="text-xs font-normal text-fg-3">
                {draft.note.trim() ? '已填写' : '选填，默认收起'}
              </span>
            </span>
            <ChevronDown
              size={16}
              className={`ui-collapse-chevron shrink-0 text-fg-3 transition-transform duration-200 ${noteOpen ? 'rotate-180' : ''}`}
            />
          </button>
          <div
            id="exam-note-panel"
            className="ui-collapse"
            data-open={noteOpen ? 'true' : 'false'}
            aria-hidden={!noteOpen}
            inert={!noteOpen}
          >
            <div className="ui-collapse-inner">
              <div className="border-t border-line px-4 py-3.5">
                <label htmlFor="exam-note" className="sr-only">
                  考后备注内容
                </label>
                <textarea
                  id="exam-note"
                  name="note"
                  rows={3}
                  maxLength={2000}
                  placeholder="记录本次发挥情况、失分原因或后续复习重点..."
                  value={draft.note}
                  onChange={(e) => {
                    clearAiMark('note');
                    setDraft((prev) => ({ ...prev, note: e.target.value }));
                  }}
                  className={`field min-h-[96px] py-2.5 leading-relaxed ${aiInputCls('note', null)}`}
                />
              </div>
            </div>
          </div>
        </Card>

        {/* 提交栏 */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          {isEditing && (
            <Button
              variant="danger-soft"
              className="mr-auto md:hidden"
              onClick={() => setConfirmDeleteOpen(true)}
            >
              <Trash2 size={14} />
              删除
            </Button>
          )}
          <Button variant="ghost" onClick={() => navigate(isEditing ? 'records' : 'dashboard', { editingExamId: null })}>
            取消
          </Button>
          <Button variant="primary" type="submit">
            {isEditing ? '保存修改' : '保存考试成绩'}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDeleteOpen}
        danger
        title="确认删除本场考试？"
        message={`即将永久删除「${existingExam?.name ?? ''}」，此操作无法撤销。`}
        confirmText="确认删除"
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
