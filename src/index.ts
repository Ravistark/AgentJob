import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectJobs, type SourceConfig } from './sources';
import { searchJobs } from './search';
import { exportSheets, Tracker, localDate } from './tracker';
import { applyToJob, type Profile } from './apply';
import { buildPlan, rankTopics, type InterviewReport } from './prep';
import type { SearchCriteria } from './types';

const DATA = join(process.cwd(), 'data');
const readJson = <T>(name: string, fallback: T): T => {
  const p = join(DATA, name);
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : fallback;
};

const DEFAULT_SOURCES: SourceConfig = {
  greenhouse: [],
  lever: [],
  ashby: [],
  workable: [],
  smartrecruiters: [],
  remoteok: true,
  remotive: true,
  arbeitnow: true,
  himalayas: true,
  jobicy: true,
  workingnomads: true,
  jsearchQueries: [],
};

/** Finds jobs from every enabled source, records all matches in the tracker, and returns the matches. */
async function searchAndRecord(tracker: Tracker, criteria: SearchCriteria, minScore: number) {
  const config = { ...DEFAULT_SOURCES, ...readJson<Partial<SourceConfig>>('companies.json', {}) };
  const { jobs, counts, errors } = await collectJobs(config, process.env, criteria);
  const matches = searchJobs(jobs, criteria, minScore);
  const newToday = matches.filter((m) => !tracker.get(m.id)).length;
  for (const m of matches) tracker.recordFound(m);
  tracker.save();
  console.log(`Sources: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  for (const e of errors) console.warn(`source failed: ${e}`);
  console.log(`Fetched ${jobs.length} jobs, ${matches.length} matched (score >= ${minScore}), ${newToday} new`);
  return matches;
}

async function applyToMatches(tracker: Tracker, matches: ReturnType<typeof searchJobs>, limit: number) {
  const profile = readJson<Profile>('profile.json', null as unknown as Profile);
  if (!profile) throw new Error('Create data/profile.json first (see data/profile.example.json)');
  const pending = matches.filter((j) => !tracker.isApplied(j.id)).slice(0, limit);
  for (const job of pending) {
    const rec = await applyToJob(job, profile, tracker, {
      autoSubmit: process.env.AUTO_SUBMIT === '1',
      maxSubmissionsPerDay: Number(process.env.MAX_SUBMISSIONS_PER_DAY ?? 10),
      greenhouseApiKey: process.env.GREENHOUSE_API_KEY,
    });
    console.log(`${rec.status.padEnd(10)} ${rec.company} — ${rec.title}: ${rec.notes}`);
  }
  const applied = tracker.all().filter((r) => r.status === 'submitted').length;
  console.log(`Applied so far: ${applied} of ${tracker.all().length} tracked jobs`);
}

async function main() {
  const [command = 'help', ...args] = process.argv.slice(2);
  const tracker = new Tracker(join(DATA, 'applications.json'));
  const criteria = readJson<SearchCriteria>('criteria.json', { keywords: ['typescript'] });

  if (command === 'search') {
    const minScore = Number(args[0] ?? 1);
    const matches = await searchAndRecord(tracker, criteria, minScore);
    console.table(matches.slice(0, 25).map((j) => ({ score: j.score, company: j.company, title: j.title, location: j.location, source: j.source })));
    return;
  }

  if (command === 'apply') {
    const limit = Number(args[0] ?? 5);
    const minScore = Number(args[1] ?? 1);
    const matches = await searchAndRecord(tracker, criteria, minScore);
    await applyToMatches(tracker, matches, limit);
    return;
  }

  if (command === 'run') {
    // The full daily pipeline: search, apply to new matches, then export the sheets.
    const limit = Number(args[0] ?? 100);
    const minScore = Number(args[1] ?? 1);
    console.log(`=== run ${localDate()} limit=${limit} minScore=${minScore} ===`);
    const matches = await searchAndRecord(tracker, criteria, minScore);
    await applyToMatches(tracker, matches, limit);
    const sheets = exportSheets(tracker, DATA);
    console.log(`Sheets: ${sheets.master} (${sheets.daily.length} daily files)`);
    return;
  }

  if (command === 'track') {
    const sheets = exportSheets(tracker, DATA);
    console.log(`Wrote ${tracker.all().length} rows to ${sheets.master} and ${sheets.daily.length} daily sheets in data/sheets/`);
    return;
  }

  if (command === 'prep') {
    const days = Number(args[0] ?? 14);
    const reports = readJson<InterviewReport[]>('interview-reports.json', []);
    if (reports.length === 0) throw new Error('No data/interview-reports.json found');
    const ranked = rankTopics(reports);
    const plan = buildPlan(ranked, days);
    const out = join(DATA, 'prep-plan.json');
    writeFileSync(out, JSON.stringify({ topTopics: ranked.slice(0, 20), plan }, null, 2));
    console.log(`Plan for ${plan.length} days written to ${out}`);
    return;
  }

  console.log('Usage: agentjob <search [minScore]|apply [limit] [minScore]|run [limit] [minScore]|track|prep [days]>');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
