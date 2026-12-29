import { readFileSync } from 'node:fs';
import type { Job, TrackedApplication } from './types';
import { localDate, type Tracker } from './tracker';

export interface Profile {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  resumePath?: string;
  answers?: Record<string, string>;
}

export interface ApplyConfig {
  /** When false, applications are only drafted. Submission also needs a Greenhouse key. */
  autoSubmit: boolean;
  maxSubmissionsPerDay: number;
  greenhouseApiKey?: string;
}

interface GreenhouseQuestion {
  label: string;
  required: boolean;
  fields: { name: string; type: string }[];
}

interface ApplyResult {
  status: Extract<TrackedApplication['status'], 'submitted' | 'found' | 'failed'>;
  notes: string;
}

const KNOWN_FIELDS: Record<string, (p: Profile) => string | undefined> = {
  first_name: (p) => p.firstName,
  last_name: (p) => p.lastName,
  email: (p) => p.email,
  phone: (p) => p.phone,
};

export function submissionsToday(tracker: Tracker): number {
  const today = localDate();
  return tracker
    .all()
    .filter((r) => r.status === 'submitted' && r.appliedAt && localDate(r.appliedAt) === today).length;
}

/** Fetches the board's application questions and reports which required fields we cannot answer. */
export async function draftGreenhouse(job: Job, profile: Profile): Promise<{ missing: string[]; questions: GreenhouseQuestion[] }> {
  const res = await fetch(
    `https://boards-api.greenhouse.io/v1/boards/${job.boardToken}/jobs/${job.id.split('-').pop()}?questions=true`,
  );
  if (!res.ok) throw new Error(`Greenhouse job lookup failed: ${res.status}`);
  const data = (await res.json()) as { questions: GreenhouseQuestion[] };
  const missing: string[] = [];
  for (const q of data.questions) {
    if (!q.required) continue;
    const fieldName = q.fields[0]?.name ?? '';
    const known = KNOWN_FIELDS[fieldName]?.(profile) ?? profile.answers?.[fieldName] ?? (fieldName === 'resume' ? profile.resumePath : undefined);
    if (!known) missing.push(q.label);
  }
  return { missing, questions: data.questions };
}

export async function submitGreenhouse(job: Job, profile: Profile, apiKey: string): Promise<ApplyResult> {
  const jobId = job.id.split('-').pop();
  const { missing, questions } = await draftGreenhouse(job, profile);
  if (missing.length) {
    return { status: 'found', notes: `Needs manual answers: ${missing.join('; ')}` };
  }

  const form = new FormData();
  for (const q of questions) {
    const field = q.fields[0];
    if (!field) continue;
    if (field.name === 'resume' && profile.resumePath) {
      form.append('resume', new Blob([readFileSync(profile.resumePath)]), 'resume.pdf');
    } else if (KNOWN_FIELDS[field.name]) {
      const value = KNOWN_FIELDS[field.name](profile);
      if (value) form.append(field.name, value);
    } else if (profile.answers?.[field.name]) {
      form.append(field.name, profile.answers[field.name]);
    }
  }

  const res = await fetch(
    `https://boards-api.greenhouse.io/v1/boards/${job.boardToken}/jobs/${jobId}`,
    {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}` },
      body: form,
    },
  );
  if (!res.ok) return { status: 'failed', notes: `Submit returned HTTP ${res.status}` };
  return { status: 'submitted', notes: 'Submitted via Greenhouse Job Board API' };
}

/**
 * Applies to a job. Unsupported sources and missing keys leave the job as `found`
 * (Not Applied), so nothing is submitted unless every guard passes.
 */
export async function applyToJob(
  job: Job & { score: number },
  profile: Profile,
  tracker: Tracker,
  config: ApplyConfig,
): Promise<TrackedApplication> {
  if (tracker.isApplied(job.id)) {
    return tracker.get(job.id)!;
  }

  let result: ApplyResult;
  try {
    const canSubmit =
      config.autoSubmit &&
      job.source === 'greenhouse' &&
      Boolean(config.greenhouseApiKey) &&
      submissionsToday(tracker) < config.maxSubmissionsPerDay;

    if (canSubmit) {
      result = await submitGreenhouse(job, profile, config.greenhouseApiKey!);
    } else if (job.source !== 'greenhouse') {
      result = { status: 'found', notes: `No public apply API for ${job.source}; apply manually at ${job.url}` };
    } else if (!config.autoSubmit) {
      result = { status: 'found', notes: 'Not applied: AUTO_SUBMIT is off; review and apply manually' };
    } else {
      result = { status: 'found', notes: 'Not applied: daily cap reached or missing Greenhouse key' };
    }
  } catch (err) {
    result = { status: 'failed', notes: err instanceof Error ? err.message : String(err) };
  }

  return tracker.upsert({
    jobId: job.id,
    source: job.source,
    company: job.company,
    title: job.title,
    location: job.location,
    url: job.url,
    status: result.status,
    matchScore: job.score,
    notes: result.notes,
  });
}
