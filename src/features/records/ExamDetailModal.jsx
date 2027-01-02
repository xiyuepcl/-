import { useEffect, useRef, useState } from 'react';
import { Pencil, StickyNote, Trash2 } from 'lucide-react';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Badge, TypeBadge } from '../../components/ui/Badge';
import { computeExam, getEntry, getFullMark, isNum, subjectHasScore } from '../../lib/scoring';
import { fmtNum, fmtPct } from '../../lib/format';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/uiStore';

export function ExamDetailModal({ exam, subjects, open, onClose }) {
  const deleteExam = useAppStore((s) => s.deleteExam);
  const navigate = useUiStore((s) => s.navigate);
  const toast = useUiStore((s) => s.toast);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const lastExamRef = useRef(exam);
  if (exam) lastExamRef.current = exam;

  // 关闭或目标被删时重置内部确认弹窗状态，避免下次打开残留确认框
  useEffect(() => {
    if (!open || !exam) setConfirmOpen(false);
  }, [open, exam]);

  // 保留退场帧渲染内容，确保 Modal 的 AnimatePresence 退出动画完整播放
  const displayExam = exam ?? lastExamRef.current;
  if (!displayExam) return null;

  const comp = computeExam(displayExam, subjects);
  const hasNote = !!displayExam.note?.trim();

  const handleEdit = () => {
    onClose();
    navigate('entry', { editingExamId: displayExam.id });
  };

  const handleDelete = () => {
    deleteExam(displayExam.id);
    setConfirmOpen(false);
    onClose();
    toast('已删除考试记录');
  };

  return (
    <>
      <Modal
        open={open && Boolean(exam)}
        onClose={onClose}
        title={
          <div className="flex items-center gap-2">
            <span className="truncate">{displayExam.name}</span>
            <TypeBadge type={displayExam.type} />
            {displayExam.isSample && <Badge>示例</Badge>}
          </div>
        }
        maxWidth="md:max-w-2xl"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <Button variant="danger-soft" size="sm" onClick={() => setConfirmOpen(true)}>
              <Trash2 size={14} />
              删除记录
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>
                关闭
              </Button>
              <Button variant="primary" size="sm" onClick={handleEdit}>
                <Pencil size={14} />
                编辑 / 补录
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-3">
            <span className="num">考试日期：{displayExam.date}</span>
            {displayExam.updatedAt && <span className="num">更新于：{displayExam.updatedAt.slice(0, 16).replace('T', ' ')}</span>}
          </div>

          {/* 核心 3 格概览 */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-muted/40 p-3">
              <div className="text-[11px] text-fg-3">{comp.hasScaledSubject ? '双总分' : '总分'}</div>
              {comp.subjectCount === 0 ? (
                <div className="num mt-1 text-lg font-semibold text-fg-3">—</div>
              ) : comp.hasScaledSubject ? (
                <div className="mt-1 space-y-0.5">
                  <div className={`num text-lg font-semibold ${comp.scaledTotal == null ? 'text-warning' : 'text-fg'}`}>
                    {comp.scaledTotal != null ? fmtNum(comp.scaledTotal) : '待赋分'}
                  </div>
                  <div className="num text-xs text-fg-2">
                    原始 {comp.rawTotal != null ? fmtNum(comp.rawTotal) : `待补（缺${comp.rawPending.join('、')}）`}
                  </div>
                  {comp.scaledTotal == null && comp.scaledPending.length > 0 && (
                    <div className="text-[11px] text-warning">缺赋分：{comp.scaledPending.join('、')}</div>
                  )}
                </div>
              ) : (
                <div className="num mt-1 text-lg font-semibold">{fmtNum(comp.rawTotal)}</div>
              )}
            </div>

            <div className="rounded-xl border border-line bg-muted/40 p-3">
              <div className="text-[11px] text-fg-3">总分得分率</div>
              <div className="num mt-1 text-lg font-semibold">{fmtPct(comp.rate)}</div>
              <div className="num mt-0.5 text-xs text-fg-3">
                {comp.subjectCount} 科参考 · 满分快照和 {fmtNum(comp.fullSum)}
                {comp.rateBasis === 'raw' && <span className="ml-1 text-warning">按原始分</span>}
              </div>
            </div>

            <div className="rounded-xl border border-line bg-muted/40 p-3">
              <div className="text-[11px] text-fg-3">总分排名</div>
              <div className="mt-1 flex items-baseline gap-3">
                <div>
                  <span className="text-[11px] text-fg-3">班排 </span>
                  <span className="num text-base font-semibold">
                    {isNum(displayExam.totalRanks?.classRank) ? displayExam.totalRanks.classRank : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-fg-3">年排 </span>
                  <span className="num text-base font-semibold">
                    {isNum(displayExam.totalRanks?.gradeRank) ? displayExam.totalRanks.gradeRank : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 各科明细 */}
          <div>
            <div className="mb-2 text-xs font-medium text-fg-2">各科成绩明细</div>
            <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {subjects.map((s) => {
                const en = getEntry(displayExam, s.id);
                const full = getFullMark(displayExam, s);
                const hasScore = subjectHasScore(displayExam, s);
                const isCustomFull = full !== s.fullMark;
                const displayVal = s.scaled ? (isNum(en.scaled) ? en.scaled : en.raw) : en.raw;
                const rate = isNum(displayVal) && full > 0 ? displayVal / full : null;
                return (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm ${
                      hasScore ? 'bg-surface' : 'bg-muted/25 text-fg-3'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-medium">
                        <span>{s.name}</span>
                        {s.scaled && <Badge tone="accent">赋分</Badge>}
                        {isCustomFull && <Badge tone="warning">本场满分 {fmtNum(full)}</Badge>}
                      </div>
                      <div className="num mt-0.5 text-[11px] text-fg-3">
                        {hasScore ? (
                          <>
                            满分 {fmtNum(full)} · 得分率 {fmtPct(rate)}
                            {s.scaled && isNum(en.raw) && !isNum(en.scaled) ? ' · 暂按原始分' : ''}
                          </>
                        ) : (
                          '未录入分数'
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-4 text-right">
                      <div className="num">
                        {!hasScore ? (
                          <span className="text-fg-3">—</span>
                        ) : s.scaled ? (
                          <div>
                            <span className={`font-semibold ${!isNum(en.scaled) ? 'text-warning' : 'text-fg'}`}>
                              {isNum(en.scaled) ? fmtNum(en.scaled) : '待赋分'}
                            </span>
                            <span className="ml-1 text-xs text-fg-3">
                              (原{isNum(en.raw) ? fmtNum(en.raw) : '—'})
                            </span>
                          </div>
                        ) : (
                          <span className="font-semibold">{fmtNum(en.raw)}</span>
                        )}
                      </div>
                      <div className="num hidden w-24 text-xs text-fg-3 sm:block">
                        <div>班 {isNum(en.classRank) ? en.classRank : '—'}</div>
                        <div>年 {isNum(en.gradeRank) ? en.gradeRank : '—'}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 考后备注 */}
          {hasNote && (
            <div className="rounded-xl border border-accent/25 bg-accent-soft/50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-accent">
                <StickyNote size={14} />
                考后备注
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-fg-2">{displayExam.note}</p>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        danger
        title="确认删除考试记录？"
        message={`即将永久删除「${displayExam.name}」（${displayExam.date}），此操作无法撤销。`}
        confirmText="确认删除"
        onConfirm={handleDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
