import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ChevronDown, KeyRound, Loader2, Settings2, Sparkles, Wand2 } from 'lucide-react';
import { useAiConfigStore } from '../../store/aiConfigStore';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/uiStore';
import { normalizeApiKey, parseExamTextWithAi } from '../../lib/aiClient';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useMotionScale } from '../../theme/ThemeProvider';
import { tweenTransition } from '../../theme/motion';

/**
 * 录入页顶部「AI 一键填表」可展开/收起卡片面板。
 * 安全回填原则：绝不自动保存入库，仅将提取到的字段回填到下方表单并交由用户核对。
 */
export function AiFillSlot({ subjects, onApplyDraft, lastFilledCount = 0 }) {
  const baseUrl = useAiConfigStore((s) => s.baseUrl);
  const model = useAiConfigStore((s) => s.model);
  const apiKey = useAiConfigStore((s) => s.apiKey);
  const aiTextAfterParse = useAppStore((s) => s.settings.aiTextAfterParse) || 'clear';
  const aiAutoAddSubjects = useAppStore((s) => s.settings.aiAutoAddSubjects) || 'auto';
  const addSubject = useAppStore((s) => s.addSubject);

  const navigate = useUiStore((s) => s.navigate);
  const toast = useUiStore((s) => s.toast);
  const motionScale = useMotionScale();

  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null); // { kind, message }
  const [needKeyHint, setNeedKeyHint] = useState(false);
  const [downgradedTip, setDowngradedTip] = useState(false);

  const hasKey = !!normalizeApiKey(apiKey);

  const handleParse = async () => {
    setError(null);
    setDowngradedTip(false);

    if (!hasKey) {
      setNeedKeyHint(true);
      setOpen(true);
      toast('尚未配置 AI API Key，请先前往设置页填写', 'error');
      return;
    }

    if (!text.trim()) {
      setError({ kind: 'empty_input', message: '请先粘贴成绩条、表格或口述文字。' });
      return;
    }

    setLoading(true);
    try {
      const autoAdd = aiAutoAddSubjects === 'auto';
      const result = await parseExamTextWithAi({
        text,
        subjects,
        baseUrl,
        model,
        apiKey,
        autoAddSubjects: autoAdd,
      });

      const draftPatch = {
        ...result.draftPatch,
        scores: { ...(result.draftPatch?.scores ?? {}) },
        fullMarks: { ...(result.draftPatch?.fullMarks ?? {}) },
      };
      const filledKeys = [...(result.filledKeys ?? [])];
      const addedSubjectNames = [];

      if (autoAdd && result.pendingNewSubjects?.length > 0) {
        for (const ns of result.pendingNewSubjects) {
          const latest = useAppStore.getState().subjects;
          let targetSubj = latest.find((s) => s.name.trim() === ns.name.trim());
          if (!targetSubj) {
            const newId = addSubject({ name: ns.name, fullMark: ns.fullMark, scaled: ns.scaled });
            addedSubjectNames.push(ns.name);
            targetSubj = { id: newId, name: ns.name, fullMark: ns.fullMark, scaled: ns.scaled };
          }
          if (ns.scorePatch && Object.keys(ns.scorePatch).length > 0) {
            draftPatch.scores[targetSubj.id] = {
              ...(draftPatch.scores[targetSubj.id] ?? {}),
              ...ns.scorePatch,
            };
            for (const field of Object.keys(ns.scorePatch)) {
              const k = `score.${targetSubj.id}.${field}`;
              if (!filledKeys.includes(k)) filledKeys.push(k);
            }
          }
          if (ns.examFullMark) {
            draftPatch.fullMarks[targetSubj.id] = ns.examFullMark;
            const k = `fm.${targetSubj.id}`;
            if (!filledKeys.includes(k)) filledKeys.push(k);
          }
        }
      }

      if (Object.keys(draftPatch.scores).length === 0) delete draftPatch.scores;
      if (Object.keys(draftPatch.fullMarks).length === 0) delete draftPatch.fullMarks;

      setDowngradedTip(!!result.downgraded);
      setNeedKeyHint(false);
      onApplyDraft?.(draftPatch, filledKeys, {
        addedSubjectNames,
        latestSubjects: useAppStore.getState().subjects,
      });

      // 解析成功并回填后，按设置决定自动清空或保留文本（失败绝不清空）
      if (aiTextAfterParse === 'clear') {
        setText('');
      }
    } catch (err) {
      if (err?.kind === 'missing_key') {
        setNeedKeyHint(true);
      } else {
        setError({ kind: err?.kind ?? 'error', message: err?.message || '解析失败，请重试。' });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card overflow-hidden border-accent/25">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="ai-fill-slot-panel"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-muted/40"
      >
        <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-fg">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Sparkles size={14} />
          </span>
          <span>AI 一键填表</span>
          {lastFilledCount > 0 ? (
            <Badge tone="accent">已回填 {lastFilledCount} 项 · 请核对后保存</Badge>
          ) : hasKey ? (
            <Badge>{model?.trim() || 'deepseek-chat'}</Badge>
          ) : (
            <Badge tone="warning">未配置密钥</Badge>
          )}
        </span>
        <ChevronDown
          size={16}
          className={`shrink-0 text-fg-3 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id="ai-fill-slot-panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={tweenTransition(motionScale, 0.22, [0.22, 1, 0.36, 1])}
            className="overflow-hidden"
          >
            <div className="space-y-3 border-t border-line px-4 py-3.5">
              {/* 未配置 API Key 友好提示与快捷跳转 */}
              {(!hasKey || needKeyHint) && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-xs">
                  <div className="flex items-start gap-2 text-fg-2">
                    <KeyRound size={15} className="mt-0.5 shrink-0 text-warning" />
                    <span>
                      尚未配置 AI API Key。在设置页填入 DeepSeek 或任意 OpenAI 兼容密钥后，即可一键识别成绩单文字。
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate('settings', { section: 'ai-config' })}
                    className="border-warning/40 bg-surface text-fg hover:bg-muted"
                  >
                    去设置页配置
                  </Button>
                </div>
              )}

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="ai-raw-text" className="min-w-0 text-xs text-fg-2">
                    粘贴成绩条、表格或口述文字（仅回填表单，不会自动保存）
                  </label>
                  <button
                    type="button"
                    onClick={() => navigate('settings', { section: 'ai-config' })}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium text-accent transition hover:bg-accent-soft"
                  >
                    <Settings2 size={12} />
                    <span>配置 AI</span>
                  </button>
                </div>
                <textarea
                  id="ai-raw-text"
                  name="aiRawText"
                  rows={4}
                  value={text}
                  disabled={loading}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={'示例：\n高二下 3 月月考，语文 118 班排9 年排85，数学 134，英语 127，物理 82，化学原始分 76 赋分 89，生物赋分 86，总分班排 6 年排 58。数学选择性填空扣了 5 分。'}
                  className="field min-h-[108px] py-2.5 text-sm leading-relaxed"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/8 px-3 py-2 text-xs text-danger"
                >
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  <span className="leading-relaxed">{error.message}</span>
                </div>
              )}

              {downgradedTip && !error && (
                <p className="text-[11px] text-fg-3">
                  当前模型不支持严格 JSON 模式参数，已自动降级重试并完成解析。
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-fg-3">
                  未提及日期时默认使用今天 · 赋分制科目自动区分原始分与赋分
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={loading || !text}
                    onClick={() => {
                      setText('');
                      setError(null);
                      setDowngradedTip(false);
                    }}
                  >
                    清空文本
                  </Button>
                  <Button variant="primary" size="sm" disabled={loading} onClick={handleParse}>
                    {loading ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        正在调用 AI 解析…
                      </>
                    ) : (
                      <>
                        <Wand2 size={14} />
                        AI 解析并填表
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
