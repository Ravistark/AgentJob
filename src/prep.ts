export interface InterviewReport {
  company: string;
  date: string; // YYYY-MM
  source: string;
  topics: string[];
}

export interface PrepPlanDay {
  day: number;
  topics: string[];
}

/**
 * Ranks topics by how often they appear in reports, weighting recent reports higher.
 * Weight halves for each year of age.
 */
export function rankTopics(reports: InterviewReport[], now = new Date()): Array<{ topic: string; score: number }> {
  const scores = new Map<string, number>();
  for (const r of reports) {
    const ageYears = (now.getTime() - new Date(`${r.date}-01`).getTime()) / (365 * 24 * 3600 * 1000);
    const weight = Math.pow(0.5, Math.max(0, ageYears));
    for (const t of new Set(r.topics.map((x) => x.trim().toLowerCase()))) {
      scores.set(t, (scores.get(t) ?? 0) + weight);
    }
  }
  return [...scores.entries()]
    .map(([topic, score]) => ({ topic, score: Math.round(score * 100) / 100 }))
    .sort((a, b) => b.score - a.score);
}

/** Splits ranked topics across the given number of days, highest-value topics first. */
export function buildPlan(ranked: Array<{ topic: string }>, days: number, perDay = 3): PrepPlanDay[] {
  const plan: PrepPlanDay[] = [];
  for (let d = 0; d < days; d++) {
    const slice = ranked.slice(d * perDay, (d + 1) * perDay).map((r) => r.topic);
    if (slice.length === 0) break;
    plan.push({ day: d + 1, topics: slice });
  }
  return plan;
}
