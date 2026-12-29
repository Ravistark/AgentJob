import type { Job, SearchCriteria } from './types';

/** Scores a job by keyword hits: title matches count 3x, description matches 1x. */
export function scoreJob(job: Job, criteria: SearchCriteria): number {
  const title = job.title.toLowerCase();
  const desc = job.description.toLowerCase();
  const excluded = (criteria.excludeKeywords ?? []).some((k) => title.includes(k.toLowerCase()));
  if (excluded) return 0;

  let score = 0;
  for (const kw of criteria.keywords) {
    const k = kw.toLowerCase();
    if (title.includes(k)) score += 3;
    if (desc.includes(k)) score += 1;
  }
  if (criteria.locations?.length) {
    const loc = job.location.toLowerCase();
    const ok = criteria.locations.some((l) => loc.includes(l.toLowerCase()));
    if (!ok) return 0;
  }
  return score;
}

export function searchJobs(jobs: Job[], criteria: SearchCriteria, minScore = 1): Array<Job & { score: number }> {
  return jobs
    .map((job) => ({ ...job, score: scoreJob(job, criteria) }))
    .filter((j) => j.score >= minScore)
    .sort((a, b) => b.score - a.score);
}
