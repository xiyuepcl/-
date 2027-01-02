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

  const scaledDelta =
    comp.scaledTotal != null && prevScaled
      ? comp.scaledTotal - computeExam(prevScaled, subjects).scaledTotal
      : null;
  const rawDelta =
    comp.rawTotal != null && prevRaw
      ? comp.rawTotal - computeExam(prevRaw, subjects).rawTotal
      : null;
  const scaledPending = comp.hasScaledSubject && comp.scaledTotal == null;
  const compareName = scaledPending
    ? rawDelta != null
      ? prevRaw?.name ?? null
      : null
    : comp.hasScaledSubject
      ? scaledDelta != null
        ? prevScaled?.name ?? null
        : null
      : rawDelta != null
        ? prevRaw?.name ?? null
        : null;

  return {
    latest,
    comp,
    scaledDelta,
    rawDelta,
    compareName,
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
      <Card className="px-3.5 py-3 text-xs text-fg-2 md:p-5 md:text-sm">还没有任何考试记录，去「录入」页添加第一场考试吧。</Card>
    );
  }
  const { latest, comp } = d;
  const scaledPending = comp.hasScaledSubject && comp.scaledTotal == null;

  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
      {/* 赋分总分 */}
      <Card className="col-span-2 p-3 md:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-fg-3">
            <Sparkles size={13} className="shrink-0 text-accent" />
            <span className="truncate">{latest.name}</span>
            <TypeBadge type={latest.type} />
          </div>
          <span className="num shrink-0 text-[11px] text-fg-3 md:text-xs">{latest.date}</span>
        </div>
        <div className="mt-1.5 text-[11px] text-fg-2 md:mt-3 md:text-xs">{comp.hasScaledSubject ? '赋分总分' : '总分'}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 md:mt-1 md:gap-2.5">
          {scaledPending ? (
            <span className="text-2xl font-semibold tracking-tight text-warning md:text-4xl">待赋分</span>
          ) : (
            <span className="num text-2xl font-semibold tracking-tight md:text-4xl">{fmtNum(comp.scaledTotal ?? comp.rawTotal)}</span>
          )}
          {!scaledPending && <DeltaBadge delta={comp.hasScaledSubject ? d.scaledDelta : d.rawDelta} />}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-fg-3 md:mt-2 md:text-xs">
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
      <Card className="p-3 md:p-5">
        <div className="flex items-center gap-1.5 text-[11px] text-fg-3 md:text-xs">
          <Trophy size={13} className="text-accent" />
          年级排名
        </div>
        {d.rank != null ? (
          <div className="mt-1.5 flex flex-wrap items-baseline gap-1.5 md:mt-3 md:gap-2">
            <span className="num text-xl font-semibold md:text-3xl">{d.rank}</span>
            <span className="text-[11px] text-fg-3 md:text-xs">名</span>
            <DeltaBadge delta={d.rankDelta} unit="名" />
          </div>
        ) : (
          <div className="mt-1.5 text-lg font-semibold text-fg-3 md:mt-3 md:text-2xl">未公布</div>
        )}
        <div className="num mt-1 text-[11px] text-fg-3 md:mt-2 md:text-xs">
          {d.lastKnownRank ? `最近有效 第${d.lastKnownRank.rank}名` : `班级 ${d.classRank != null ? `第${d.classRank}名` : '—'}`}
        </div>
      </Card>

      {/* 得分率 */}
      <Card className="p-3 md:p-5">
        <div className="flex items-center gap-1.5 text-[11px] text-fg-3 md:text-xs">
          <Percent size={13} className="text-accent" />
          总分得分率
        </div>
        <div className="num mt-1.5 text-xl font-semibold md:mt-3 md:text-3xl">{fmtPct(comp.rate)}</div>
        <div className="num mt-1 text-[11px] text-fg-3 md:mt-2 md:text-xs">
          {comp.subjectCount} 科 · 满分 {fmtNum(comp.fullSum)}
          {comp.rateBasis === 'raw' && <span className="ml-1 text-warning">按原始分</span>}
        </div>
      </Card>
    </div>
  );
}
