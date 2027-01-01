import { useMemo } from 'react';
import { Percent, Trophy, Sparkles } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Badge, DeltaBadge, TypeBadge } from '../../components/ui/Badge';
import { computeExam, isNum, sortExamsAsc } from '../../lib/scoring';
import { fmtNum, fmtPct } from '../../lib/format';

/** 概览：最近一次大考（无大考则取最近一次考试，并与同类型上一场对比） */
function computeOverview(exams, subjects) {
  const list = sortExamsAsc(exams).filter((e) => computeExam(e, subjects).subjectCount > 0);
  if (!list.length) return null;
  const majors = list.filter((e) => e.type === 'major');
  const pool = majors.length ? majors : list.filter((e) => e.type === list[list.length - 1].type);
  const latest = pool[pool.length - 1];
  const before = pool.slice(0, -1).reverse();
  const comp = computeExam(latest, subjects);

  const prevScaled = before.find((e) => computeExam(e, subjects).scaledTotal != null);
  const prevRaw = before.find((e) => computeExam(e, subjects).rawTotal != null);
  const prevRank = before.find((e) => isNum(e.totalRanks?.gradeRank));
  const rank = latest.totalRanks?.gradeRank;

  return {
    latest,
    comp,
    scaledDelta: comp.scaledTotal != null && prevScaled ? comp.scaledTotal - computeExam(prevScaled, subjects).scaledTotal : null,
    rawDelta: comp.rawTotal != null && prevRaw ? comp.rawTotal - computeExam(prevRaw, subjects).rawTotal : null,
    compareName: prevScaled?.name ?? prevRaw?.name ?? null,
    rank: isNum(rank) ? rank : null,
    rankDelta: isNum(rank) && prevRank ? prevRank.totalRanks.gradeRank - rank : null, // 正数 = 进步
    lastKnownRank: isNum(rank) ? null : prevRank ? { rank: prevRank.totalRanks.gradeRank, name: prevRank.name } : null,
    classRank: latest.totalRanks?.classRank ?? null,
  };
}

export function OverviewCards({ exams, subjects }) {
  const d = useMemo(() => computeOverview(exams, subjects), [exams, subjects]);

  if (!d) {
    return (
      <Card className="p-5 text-sm text-fg-3">还没有任何考试记录，去「录入」页添加第一场考试吧。</Card>
    );
  }
  const { latest, comp } = d;
  const scaledPending = comp.hasScaledSubject && comp.scaledTotal == null;

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {/* 赋分总分 */}
      <Card className="col-span-2 p-4 md:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs text-fg-3">
            <Sparkles size={14} className="shrink-0 text-accent" />
            <span className="truncate">{latest.name}</span>
            <TypeBadge type={latest.type} />
          </div>
          <span className="num shrink-0 text-xs text-fg-3">{latest.date}</span>
        </div>
        <div className="mt-3 text-xs text-fg-2">{comp.hasScaledSubject ? '赋分总分' : '总分'}</div>
        <div className="mt-1 flex flex-wrap items-center gap-2.5">
          {scaledPending ? (
            <span className="text-3xl font-semibold tracking-tight text-warning md:text-4xl">待赋分</span>
          ) : (
            <span className="num text-3xl font-semibold tracking-tight md:text-4xl">{fmtNum(comp.scaledTotal ?? comp.rawTotal)}</span>
          )}
          {!scaledPending && <DeltaBadge delta={comp.hasScaledSubject ? d.scaledDelta : d.rawDelta} />}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-fg-3">
          {comp.hasScaledSubject && (
            <span className="num flex items-center gap-1.5">
              原始 {comp.rawTotal != null ? fmtNum(comp.rawTotal) : '待补'}
              {scaledPending && <DeltaBadge delta={d.rawDelta} />}
            </span>
          )}
          {scaledPending && <Badge tone="warning">缺 {comp.scaledPending.join('、')} 赋分</Badge>}
          {d.compareName && <span className="truncate">较「{d.compareName}」</span>}
        </div>
      </Card>

      {/* 年级排名 */}
      <Card className="p-4 md:p-5">
        <div className="flex items-center gap-1.5 text-xs text-fg-3">
          <Trophy size={14} className="text-accent" />
          年级排名
        </div>
        {d.rank != null ? (
          <div className="mt-3 flex flex-wrap items-baseline gap-2">
            <span className="num text-2xl font-semibold md:text-3xl">{d.rank}</span>
            <span className="text-xs text-fg-3">名</span>
            <DeltaBadge delta={d.rankDelta} unit="名" />
          </div>
        ) : (
          <div className="mt-3 text-xl font-semibold text-fg-3 md:text-2xl">未公布</div>
        )}
        <div className="num mt-2 text-xs text-fg-3">
          {d.lastKnownRank ? `最近有效 第${d.lastKnownRank.rank}名` : `班级 ${d.classRank != null ? `第${d.classRank}名` : '—'}`}
        </div>
      </Card>

      {/* 得分率 */}
      <Card className="p-4 md:p-5">
        <div className="flex items-center gap-1.5 text-xs text-fg-3">
          <Percent size={14} className="text-accent" />
          总分得分率
        </div>
        <div className="num mt-3 text-2xl font-semibold md:text-3xl">{fmtPct(comp.rate)}</div>
        <div className="num mt-2 text-xs text-fg-3">
          {comp.subjectCount} 科 · 满分 {fmtNum(comp.fullSum)}
          {comp.rateBasis === 'raw' && <span className="ml-1 text-warning">按原始分</span>}
        </div>
      </Card>
    </div>
  );
}
