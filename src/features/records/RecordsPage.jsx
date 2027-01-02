import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ArrowUpDown, Pencil, Plus, StickyNote, Table2, Trash2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/uiStore';
import { useMotionScale } from '../../theme/ThemeProvider';
import { tweenTransition } from '../../theme/motion';
import { computeExam, getEntry, isNum } from '../../lib/scoring';
import { fmtNum, fmtPct, subjectCell, totalCell } from '../../lib/format';
import { filterByType } from '../../lib/series';
import { Card, EmptyState, PageHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Segmented } from '../../components/ui/Segmented';
import { TypeBadge } from '../../components/ui/Badge';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { ExamDetailModal } from './ExamDetailModal';

const TYPE_FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'major', label: '大考' },
  { value: 'weekly', label: '周测' },
  { value: 'quiz', label: '小测' },
];

const SORT_FIELDS = [
  { value: 'date', label: '时间' },
  { value: 'scaled', label: '赋分总分' },
  { value: 'raw', label: '原始总分' },
];

const SORT_LABEL = { date: '时间', scaled: '赋分总分', raw: '原始总分' };

/** 紧凑双分单元格：如 560 (原538) / 待赋分 (原538) / 85 (原72) */
function DualScoreCell({ cell, bold = false }) {
  if (cell.empty) return <span className="text-fg-3">—</span>;
  return (
    <span className="num inline-flex flex-wrap items-baseline justify-end gap-x-1">
      <span className={`${bold ? 'font-semibold' : 'font-medium'} ${cell.pending ? 'text-warning' : 'text-fg'}`}>
        {cell.main}
      </span>
      {cell.sub && <span className="text-[11px] text-fg-3">({cell.sub})</span>}
    </span>
  );
}

function SortIcon({ active, dir }) {
  if (!active) return <ArrowUpDown size={12} className="shrink-0 opacity-45" aria-hidden="true" />;
  return dir === 'asc' ? (
    <ArrowUp size={12} className="shrink-0 text-accent" aria-hidden="true" />
  ) : (
    <ArrowDown size={12} className="shrink-0 text-accent" aria-hidden="true" />
  );
}

export default function RecordsPage() {
  const exams = useAppStore((s) => s.exams);
  const subjects = useAppStore((s) => s.subjects);
  const deleteExam = useAppStore((s) => s.deleteExam);
  const navigate = useUiStore((s) => s.navigate);
  const toast = useUiStore((s) => s.toast);
  const motionScale = useMotionScale();

  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('date');
  const [sortDir, setSortDir] = useState('desc');
  const [detailExamId, setDetailExamId] = useState(null);
  const [noteExam, setNoteExam] = useState(null);
  const [pendingDeleteExam, setPendingDeleteExam] = useState(null);

  const handleConfirmDelete = () => {
    if (!pendingDeleteExam) return;
    const targetId = pendingDeleteExam.id;
    setPendingDeleteExam(null);
    if (detailExamId === targetId) setDetailExamId(null);
    if (noteExam?.id === targetId) setNoteExam(null);
    deleteExam(targetId);
    toast('已删除考试记录');
  };

  const detailExam = useMemo(
    () => (detailExamId ? exams.find((e) => e.id === detailExamId) ?? null : null),
    [exams, detailExamId],
  );

  const rows = useMemo(() => {
    const filtered = filterByType(exams, typeFilter).map((exam) => ({
      exam,
      comp: computeExam(exam, subjects),
    }));
    const factor = sortDir === 'asc' ? 1 : -1;
    return filtered.sort((a, b) => {
      if (sortBy === 'date') {
        return (
          factor *
          (a.exam.date.localeCompare(b.exam.date) ||
            (a.exam.createdAt || '').localeCompare(b.exam.createdAt || ''))
        );
      }
      const va = sortBy === 'scaled' ? a.comp.scaledTotal : a.comp.rawTotal;
      const vb = sortBy === 'scaled' ? b.comp.scaledTotal : b.comp.rawTotal;
      const aNull = va == null;
      const bNull = vb == null;
      // 缺失值（待赋分 / 待补原始分）始终排在有效值末尾
      if (aNull !== bNull) return aNull ? 1 : -1;
      if (aNull && bNull) return b.exam.date.localeCompare(a.exam.date);
      if (va !== vb) return factor * (va - vb);
      return b.exam.date.localeCompare(a.exam.date);
    });
  }, [exams, subjects, typeFilter, sortBy, sortDir]);

  const handleSortHeader = (field) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('desc');
    }
  };

  const sortAnnouncement = `已按${SORT_LABEL[sortBy]}${sortDir === 'asc' ? '升序' : '降序'}排列，共 ${rows.length} 条记录`;
  const totalSortActive = sortBy === 'scaled' || sortBy === 'raw';

  return (
    <div className="space-y-4 md:space-y-5">
      <PageHeader
        title="成绩总表"
        subtitle={`共 ${exams.length} 场记录 · 点击任意考试查看详情、编辑或删除`}
        actions={
          <Button variant="primary" size="sm" onClick={() => navigate('entry')}>
            <Plus size={15} />
            录入成绩
          </Button>
        }
      />

      {/* 筛选与排序工具栏 */}
      <Card className="p-3.5 md:p-4">
        <search aria-label="筛选与排序考试" className="flex flex-wrap items-center justify-between gap-2.5">
          <Segmented value={typeFilter} onChange={setTypeFilter} options={TYPE_FILTERS} size="sm" />
          <div className="flex items-center gap-1.5">
            <Segmented
              value={sortBy}
              onChange={(v) => {
                setSortBy(v);
                setSortDir('desc');
              }}
              options={SORT_FIELDS}
              size="sm"
            />
            <Button
              variant="outline"
              size="sm"
              className="px-2.5"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              aria-label={`切换为${sortDir === 'asc' ? '降序' : '升序'}`}
              title={sortDir === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'}
            >
              {sortDir === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
              <span className="hidden sm:inline">{sortDir === 'asc' ? '升序' : '降序'}</span>
            </Button>
          </div>
        </search>
        <p role="status" className="sr-only">
          {sortAnnouncement}
        </p>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={Table2}
            title={exams.length ? '当前筛选条件下没有考试记录' : '还没有任何考试记录'}
            desc={exams.length ? '可以切换筛选为「全部」查看历次成绩。' : '去「录入」页添加你的第一场考试吧。'}
            action={
              exams.length ? (
                <Button size="sm" variant="outline" onClick={() => setTypeFilter('all')}>
                  查看全部
                </Button>
              ) : (
                <Button size="sm" variant="primary" onClick={() => navigate('entry')}>
                  去录入成绩
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <>
          {/* 桌面宽屏：语义化横向滚动表格 */}
          <Card className="hidden overflow-hidden md:block">
            <div tabIndex={0} role="region" aria-label="历次考试成绩总表" className="thin-scrollbar overflow-x-auto">
              <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
                <caption className="sr-only">历次考试成绩总表</caption>
                <thead>
                  <tr className="bg-muted/60 text-xs font-medium text-fg-2">
                    <th
                      scope="col"
                      className="sticky left-0 z-20 min-w-[215px] border-b border-line bg-muted px-4 py-3 text-left"
                    >
                      考试名称
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortBy === 'date' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className="border-b border-line text-left"
                    >
                      <button
                        type="button"
                        aria-description="可排序"
                        onClick={() => handleSortHeader('date')}
                        className="flex h-full w-full items-center gap-1 whitespace-nowrap px-3 py-3 text-left outline-none transition hover:text-fg focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                      >
                        日期
                        <SortIcon active={sortBy === 'date'} dir={sortDir} />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={totalSortActive ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className="border-b border-line text-right"
                    >
                      <button
                        type="button"
                        aria-description="可排序"
                        onClick={() => handleSortHeader(sortBy === 'raw' ? 'raw' : 'scaled')}
                        className="flex h-full w-full items-center justify-end gap-1 whitespace-nowrap px-3 py-3 text-right outline-none transition hover:text-fg focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                      >
                        {sortBy === 'raw' ? '总分（原始）' : '总分'}
                        <SortIcon active={totalSortActive} dir={sortDir} />
                      </button>
                    </th>
                    <th scope="col" className="whitespace-nowrap border-b border-line px-3 py-3 text-right">
                      班排 / 年排
                    </th>
                    {subjects.map((s) => (
                      <th key={s.id} scope="col" className="whitespace-nowrap border-b border-line px-3 py-3 text-right">
                        {s.name}
                      </th>
                    ))}
                    <th scope="col" className="w-16 whitespace-nowrap border-b border-line px-3 py-3 text-center">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ exam, comp }) => {
                    const hasNote = !!exam.note?.trim();
                    const tc = totalCell(comp);
                    return (
                      <tr
                        key={exam.id}
                        tabIndex={0}
                        onClick={() => setDetailExamId(exam.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setDetailExamId(exam.id);
                          }
                        }}
                        className="group cursor-pointer outline-none transition-colors hover:bg-muted/40 focus-visible:bg-accent-soft/40"
                      >
                        <th
                          scope="row"
                          className="sticky left-0 z-10 border-b border-line bg-surface px-4 py-3 text-left font-medium transition-colors group-hover:bg-muted"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="max-w-[180px] truncate text-fg">{exam.name}</span>
                            {hasNote && (
                              <button
                                type="button"
                                title="查看考后备注"
                                aria-label={`查看「${exam.name}」的考后备注`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setNoteExam(exam);
                                }}
                                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-accent transition hover:bg-accent-soft"
                              >
                                <StickyNote size={13} />
                              </button>
                            )}
                            <TypeBadge type={exam.type} />
                          </div>
                        </th>
                        <td className="num whitespace-nowrap border-b border-line px-3 py-3 text-xs text-fg-2">
                          {exam.date}
                        </td>
                        <td className="whitespace-nowrap border-b border-line px-3 py-3 text-right">
                          <div>
                            <DualScoreCell cell={tc} bold />
                          </div>
                          {comp.subjectCount > 0 && (
                            <div className="num mt-0.5 text-[11px] text-fg-3">
                              {fmtPct(comp.rate)} · {comp.subjectCount}科
                            </div>
                          )}
                        </td>
                        <td className="num whitespace-nowrap border-b border-line px-3 py-3 text-right text-xs text-fg-2">
                          <span>{isNum(exam.totalRanks?.classRank) ? exam.totalRanks.classRank : '—'}</span>
                          <span className="mx-1 text-fg-3">/</span>
                          <span>{isNum(exam.totalRanks?.gradeRank) ? exam.totalRanks.gradeRank : '—'}</span>
                        </td>
                        {subjects.map((s) => {
                          const sc = subjectCell(exam, s);
                          const en = getEntry(exam, s.id);
                          const hasRank = isNum(en.classRank) || isNum(en.gradeRank);
                          return (
                            <td key={s.id} className="whitespace-nowrap border-b border-line px-3 py-3 text-right">
                              <div>
                                <DualScoreCell cell={sc} />
                              </div>
                              {hasRank && (
                                <div className="num mt-0.5 text-[10px] text-fg-3">
                                  班{isNum(en.classRank) ? en.classRank : '—'} 年{isNum(en.gradeRank) ? en.gradeRank : '—'}
                                </div>
                              )}
                            </td>
                          );
                        })}
                        <td className="whitespace-nowrap border-b border-line px-2 py-3 text-center">
                          <button
                            type="button"
                            title={`删除「${exam.name}」`}
                            aria-label={`删除「${exam.name}」的成绩记录`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setPendingDeleteExam(exam);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-danger/[0.06] text-danger/75 transition hover:bg-danger/15 hover:text-danger active:scale-95 active:bg-danger/20 dark:bg-danger/10 dark:text-danger/80 dark:hover:bg-danger/22 dark:hover:text-danger"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* 手机竖屏：卡片列表（底部流式操作栏放置删除按钮，绝不遮挡最后一科分数） */}
          <div className="space-y-3 md:hidden">
            <AnimatePresence initial={false}>
              {rows.map(({ exam, comp }) => {
                const hasNote = !!exam.note?.trim();
                const tc = totalCell(comp);
                const takenSubjects = subjects.filter((s) => !subjectCell(exam, s).empty);
                return (
                  <motion.div
                    key={exam.id}
                    initial={false}
                    exit={{ opacity: 0, height: 0, marginTop: 0, scale: 0.97, overflow: 'hidden' }}
                    transition={tweenTransition(motionScale, 0.2)}
                    className="origin-top"
                  >
                    <Card
                      role="button"
                      tabIndex={0}
                      data-exam-card={exam.id}
                      onClick={() => setDetailExamId(exam.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDetailExamId(exam.id);
                        }
                      }}
                      className="cursor-pointer px-4 pb-2.5 pt-3.5 transition-colors active:bg-muted/35"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[15px] font-semibold text-fg">{exam.name}</span>
                            {hasNote && (
                              <button
                                type="button"
                                title="查看考后备注"
                                aria-label={`查看「${exam.name}」的考后备注`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setNoteExam(exam);
                                }}
                                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent"
                              >
                                <StickyNote size={13} />
                              </button>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-xs text-fg-3">
                            <TypeBadge type={exam.type} />
                            <span className="num">{exam.date}</span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-base">
                            <DualScoreCell cell={tc} bold />
                          </div>
                          <div className="num mt-0.5 text-[11px] text-fg-3">
                            得分率 {fmtPct(comp.rate)}
                          </div>
                        </div>
                      </div>

                      <div className="num mt-2.5 flex items-center gap-3 text-xs text-fg-2">
                        <span>班排 {isNum(exam.totalRanks?.classRank) ? exam.totalRanks.classRank : '—'}</span>
                        <span>年排 {isNum(exam.totalRanks?.gradeRank) ? exam.totalRanks.gradeRank : '—'}</span>
                        <span className="text-fg-3">满分 {fmtNum(comp.fullSum)}</span>
                      </div>

                      {takenSubjects.length > 0 && (
                        <div
                          data-subject-grid={exam.id}
                          className="mt-3 grid grid-cols-3 gap-1.5 border-t border-line pt-2.5"
                        >
                          {takenSubjects.map((s) => {
                            const sc = subjectCell(exam, s);
                            return (
                              <div
                                key={s.id}
                                data-subject-cell={s.id}
                                className="rounded-lg bg-muted/50 px-2 py-1.5 text-xs"
                              >
                                <div className="text-[11px] text-fg-3">{s.name}</div>
                                <div className="mt-0.5 text-left">
                                  <span className={`num font-medium ${sc.pending ? 'text-warning' : 'text-fg'}`}>
                                    {sc.main}
                                  </span>
                                  {sc.sub && <span className="num ml-1 text-[10px] text-fg-3">({sc.sub})</span>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* 底部流式操作栏：与科目网格保持约 10px 紧凑间距，绝不遮挡任何学科分数 */}
                      <div className="mt-2.5 flex items-center justify-end border-t border-line/60 pt-2">
                        <button
                          type="button"
                          data-delete-btn={exam.id}
                          aria-label={`删除「${exam.name}」的成绩记录`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingDeleteExam(exam);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          className="inline-flex h-7 items-center gap-1 rounded-lg bg-danger/[0.07] px-2.5 text-xs font-medium text-danger/80 transition hover:bg-danger/15 hover:text-danger active:scale-[0.97] active:bg-danger/20 dark:bg-danger/12 dark:text-danger/85 dark:hover:bg-danger/22 dark:hover:text-danger"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>删除</span>
                        </button>
                      </div>
                    </Card>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        </>
      )}

      {/* 删除考试记录二次确认弹窗（移动端卡片与桌面端表格共用） */}
      <ConfirmDialog
        open={!!pendingDeleteExam}
        danger
        title="确认删除考试记录？"
        message={
          pendingDeleteExam
            ? `确认删除「${pendingDeleteExam.name}」（${pendingDeleteExam.date}）的成绩记录？删除后无法恢复。`
            : ''
        }
        confirmText="确认删除"
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteExam(null)}
      />

      {/* 考试详情弹窗 */}
      <ExamDetailModal
        exam={detailExam}
        subjects={subjects}
        open={!!detailExam}
        onClose={() => setDetailExamId(null)}
      />

      {/* 无感备注浮层 */}
      <Modal
        open={!!noteExam}
        onClose={() => setNoteExam(null)}
        title={
          <div className="flex items-center gap-2">
            <StickyNote size={16} className="text-accent" />
            <span className="truncate">{noteExam?.name} · 考后备注</span>
          </div>
        }
        maxWidth="md:max-w-md"
        footer={
          noteExam && (
            <>
              <Button variant="ghost" size="sm" onClick={() => setNoteExam(null)}>
                关闭
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const id = noteExam.id;
                  setNoteExam(null);
                  navigate('entry', { editingExamId: id });
                }}
              >
                <Pencil size={13} />
                编辑备注
              </Button>
            </>
          )
        }
      >
        {noteExam && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-fg-3">
              <TypeBadge type={noteExam.type} />
              <span className="num">{noteExam.date}</span>
            </div>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg-2">{noteExam.note}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
