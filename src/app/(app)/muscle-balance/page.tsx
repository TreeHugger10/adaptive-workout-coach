import type { Metadata } from 'next';
import { Card, CardBody, CardHeader, Stat } from '@/components/ui/card';
import { Alert } from '@/components/ui/feedback';
import {
  CoverageChart,
  MuscleCoverageTable,
} from '@/features/muscle-balance/coverage-chart';
import {
  COVERAGE_WINDOW_DAYS,
  PRIMARY_POINTS,
  RECENCY_BANDS,
  SECONDARY_POINTS,
  rankByNeed,
  summariseLevels,
} from '@/lib/workout-engine/coverage';
import { requireUser } from '@/server/auth/session';
import { repositories } from '@/server/repositories';
import { loadMuscleCoverage } from '@/server/services/context';
import { MUSCLE_GROUP_LABELS } from '@/types/domain';

export const metadata: Metadata = { title: 'Muscle balance' };

export default async function MuscleBalancePage() {
  const user = await requireUser();
  const repos = await repositories();
  const now = new Date();

  const coverage = await loadMuscleCoverage(repos, user.id, now);
  const levels = summariseLevels(coverage);
  const needs = rankByNeed(coverage).slice(0, 3);

  const hasData = coverage.some((score) => score.score > 0);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Muscle balance</h1>
        <p className="text-sm text-muted-foreground">
          How much each muscle group has been trained in the last {COVERAGE_WINDOW_DAYS} days,
          based on the exercises you actually completed.
        </p>
      </header>

      {/*
        Stated plainly and up front: this is a training-history summary, not a
        clinical assessment. The product does not score bodies.
      */}
      <Alert tone="info">
        This is a summary of your recent training, not a health or fitness assessment. It does
        not diagnose anything, and a group showing as &ldquo;low&rdquo; is not a problem to fix -
        it is simply what the next workout will lean toward.
      </Alert>

      {!hasData ? (
        <Card>
          <CardBody>
            <p className="text-sm text-muted-foreground">
              Nothing to show yet. Log a workout and this page fills in from the exercises you
              complete.
            </p>
          </CardBody>
        </Card>
      ) : (
        <>
          <Card>
            <CardBody>
              <dl className="grid grid-cols-2 gap-5 sm:grid-cols-4">
                <Stat label="Recently high" value={levels.high} />
                <Stat label="Recently moderate" value={levels.moderate} />
                <Stat label="Recently low" value={levels.low} />
                <Stat label="Not trained recently" value={levels.not_recent} />
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              as="h2"
              title="Recent coverage by muscle group"
              description="Grouped by region. Longer and darker means more recent training volume."
            />
            <CardBody>
              <CoverageChart scores={coverage} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              as="h2"
              title="What the next workout will favour"
              description="The three groups your recent sessions have covered least"
            />
            <CardBody>
              <ol className="space-y-2 text-sm">
                {needs.map((score, index) => (
                  <li key={score.muscleGroup} className="flex items-baseline gap-3">
                    <span className="tabular text-muted-foreground">{index + 1}.</span>
                    <span className="font-medium">
                      {MUSCLE_GROUP_LABELS[score.muscleGroup]}
                    </span>
                    <span className="text-muted-foreground">
                      {score.daysSinceLastTrained === null
                        ? 'not in the last two weeks'
                        : `last trained ${score.daysSinceLastTrained} day${
                            score.daysSinceLastTrained === 1 ? '' : 's'
                          } ago`}
                    </span>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>

          <Card>
            <CardHeader as="h2" title="All groups" description="The same data as a table" />
            <CardBody>
              <MuscleCoverageTable scores={coverage} />
            </CardBody>
          </Card>
        </>
      )}

      <Card>
        <CardHeader as="h2" title="How this is calculated" />
        <CardBody className="space-y-3 text-sm text-muted-foreground">
          <p>
            Every exercise you tick off credits its muscle groups:{' '}
            <strong className="text-foreground">+{PRIMARY_POINTS}</strong> for a primary mover
            and <strong className="text-foreground">+{SECONDARY_POINTS}</strong> for an assisting
            one, scaled by how many sets were prescribed.
          </p>
          <p>Older sessions count for less, on these bands:</p>
          <ul className="tabular list-inside list-disc space-y-0.5">
            {RECENCY_BANDS.map((band, index) => {
              const from = index === 0 ? 0 : (RECENCY_BANDS[index - 1]?.maxDays ?? 0) + 1;
              return (
                <li key={band.maxDays}>
                  {from}-{band.maxDays} days ago: {Math.round(band.weight * 100)}%
                </li>
              );
            })}
            <li>Over {COVERAGE_WINDOW_DAYS} days ago: not counted</li>
          </ul>
          <p>
            Nothing here is decided by a language model. The scoring is plain arithmetic in the
            workout engine, which is why the same history always gives the same answer.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
