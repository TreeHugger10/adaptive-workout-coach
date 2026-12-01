import { cn } from '@/lib/utils';
import {
  COVERAGE_LEVEL_LABELS,
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUP_REGION,
  MUSCLE_REGION_LABELS,
  MUSCLE_REGIONS,
  type CoverageLevel,
  type MuscleCoverageScore,
  type MuscleRegion,
} from '@/types/domain';

/**
 * Muscle-coverage chart.
 *
 * Form: the data's job is magnitude per category, so it is a horizontal bar
 * chart - categories read as labels, bars share one baseline, and long muscle
 * names do not need rotating.
 *
 * Colour: a single-hue sequential ramp, because coverage is an ordered
 * magnitude ("how much recent training"), not a good/bad judgement. A
 * red-to-green scale would imply clinical scoring, which this product
 * explicitly does not do. "Not trained recently" is an absence rather than a
 * low value, so it draws an empty outline instead of a fill.
 *
 * Accessibility: every row states its level in text next to the bar, so
 * identity is never carried by colour alone, and `MuscleCoverageTable` offers
 * the same data as a real table.
 */

const FILL: Record<CoverageLevel, string> = {
  not_recent: 'border border-dashed border-border bg-transparent',
  low: 'bg-coverage-low',
  moderate: 'bg-coverage-moderate',
  high: 'bg-coverage-high',
};

/** A floor so a tiny-but-real value is still visible as a mark. */
const MIN_VISIBLE_PERCENT = 4;

function barWidth(score: MuscleCoverageScore): number {
  if (score.score <= 0) return 100; // Empty outline spans the track.
  return Math.max(MIN_VISIBLE_PERCENT, Math.round(score.normalized * 100));
}

function recencyText(score: MuscleCoverageScore): string {
  if (score.daysSinceLastTrained === null) return 'No sessions in the last 14 days';
  if (score.daysSinceLastTrained === 0) return 'Trained today';
  if (score.daysSinceLastTrained === 1) return 'Trained yesterday';
  return `Trained ${score.daysSinceLastTrained} days ago`;
}

function CoverageRow({ score }: { score: MuscleCoverageScore }) {
  const label = MUSCLE_GROUP_LABELS[score.muscleGroup];
  const width = barWidth(score);

  return (
    <div
      className="grid grid-cols-[7.5rem_1fr] items-center gap-x-3 gap-y-1 sm:grid-cols-[9rem_1fr_9rem]"
      title={`${label}: ${COVERAGE_LEVEL_LABELS[score.level]}. ${recencyText(score)}.`}
    >
      <span className="truncate text-sm text-foreground">{label}</span>

      <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={cn('h-full rounded-full transition-[width]', FILL[score.level])}
          style={{ width: `${width}%` }}
        />
      </div>

      {/* The level in words, so the bar is never the only signal. */}
      <span className="col-span-2 text-xs text-muted-foreground sm:col-span-1 sm:text-right">
        {COVERAGE_LEVEL_LABELS[score.level]}
      </span>
    </div>
  );
}

export function CoverageChart({
  scores,
  className,
}: {
  scores: readonly MuscleCoverageScore[];
  className?: string;
}) {
  const byRegion = new Map<MuscleRegion, MuscleCoverageScore[]>();
  for (const score of scores) {
    const region = MUSCLE_GROUP_REGION[score.muscleGroup];
    const list = byRegion.get(region) ?? [];
    list.push(score);
    byRegion.set(region, list);
  }

  return (
    <div className={cn('space-y-6', className)}>
      {MUSCLE_REGIONS.map((region) => {
        const rows = byRegion.get(region) ?? [];
        if (rows.length === 0) return null;

        return (
          <div key={region} className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {MUSCLE_REGION_LABELS[region]}
            </h3>
            {/* 2px of surface between adjacent bars keeps the marks separate. */}
            <div className="space-y-2">
              {rows.map((score) => (
                <CoverageRow key={score.muscleGroup} score={score} />
              ))}
            </div>
          </div>
        );
      })}

      <CoverageKey />
    </div>
  );
}

export function CoverageKey() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
      <span className="font-medium">Recent training volume</span>
      {(['not_recent', 'low', 'moderate', 'high'] as const).map((level) => (
        <span key={level} className="inline-flex items-center gap-1.5">
          <span
            className={cn('h-2.5 w-5 rounded-full', FILL[level])}
            aria-hidden="true"
          />
          {COVERAGE_LEVEL_LABELS[level]}
        </span>
      ))}
    </div>
  );
}

/**
 * The same data as a table.
 *
 * Required rather than optional: it is the fallback when colour is unavailable
 * (print, forced colours) and the fastest way to read exact recency.
 */
export function MuscleCoverageTable({ scores }: { scores: readonly MuscleCoverageScore[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          Recent training coverage by muscle group, over the last 14 days
        </caption>
        <thead>
          <tr className="border-b border-border text-left">
            <th scope="col" className="py-2 pr-4 font-medium">
              Muscle group
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Region
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Recent coverage
            </th>
            <th scope="col" className="py-2 font-medium">
              Last trained
            </th>
          </tr>
        </thead>
        <tbody>
          {scores.map((score) => (
            <tr key={score.muscleGroup} className="border-b border-border/60">
              <th scope="row" className="py-2 pr-4 font-normal">
                {MUSCLE_GROUP_LABELS[score.muscleGroup]}
              </th>
              <td className="py-2 pr-4 text-muted-foreground">
                {MUSCLE_REGION_LABELS[MUSCLE_GROUP_REGION[score.muscleGroup]]}
              </td>
              <td className="py-2 pr-4">{COVERAGE_LEVEL_LABELS[score.level]}</td>
              <td className="tabular py-2 text-muted-foreground">
                {score.daysSinceLastTrained === null
                  ? 'Over 14 days'
                  : score.daysSinceLastTrained === 0
                    ? 'Today'
                    : `${score.daysSinceLastTrained}d ago`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Compact variant for the dashboard: the four least-covered groups. */
export function CoverageSnapshot({ scores }: { scores: readonly MuscleCoverageScore[] }) {
  return (
    <div className="space-y-2">
      {scores.map((score) => (
        <CoverageRow key={score.muscleGroup} score={score} />
      ))}
    </div>
  );
}
