import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Job, TrackedApplication } from './types';

/** Local calendar date as YYYY-MM-DD. */
export function localDate(d: Date | string = new Date()): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const SHEET_HEADER = [
  'Date Found',
  'Applied',
  'Applied At',
  'Status',
  'Match Score',
  'Company',
  'Title',
  'Location',
  'Source',
  'URL',
  'Notes',
];

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export function sheetRow(r: TrackedApplication): string[] {
  return [
    localDate(r.foundAt),
    r.status === 'submitted' ? 'Applied' : 'Not Applied',
    r.appliedAt ? localDate(r.appliedAt) : '',
    r.status,
    String(r.matchScore),
    r.company,
    r.title,
    r.location,
    r.source,
    r.url,
    r.notes ?? '',
  ];
}

/** JSON-file backed application tracker. Every job the agent finds is recorded, applied or not. */
export class Tracker {
  private records = new Map<string, TrackedApplication>();

  constructor(private readonly file: string) {
    if (existsSync(file)) {
      const items = JSON.parse(readFileSync(file, 'utf8')) as Array<Omit<Partial<TrackedApplication>, 'status'> & { status: string }>;
      for (const r of items) {
        // Older records used `drafted` for "not applied yet".
        const status = r.status === 'drafted' ? 'found' : r.status;
        const updatedAt = r.updatedAt ?? new Date().toISOString();
        this.records.set(r.jobId!, {
          ...(r as TrackedApplication),
          status: status as TrackedApplication['status'],
          location: r.location ?? '',
          foundAt: r.foundAt ?? updatedAt,
          updatedAt,
        });
      }
    }
  }

  /** Records a job the agent found. Existing records keep their status and first-seen date. */
  recordFound(job: Job & { score: number }): TrackedApplication {
    const existing = this.records.get(job.id);
    const now = new Date().toISOString();
    const record: TrackedApplication = existing
      ? { ...existing, title: job.title, location: job.location, url: job.url, matchScore: job.score, updatedAt: now }
      : {
          jobId: job.id,
          source: job.source,
          company: job.company,
          title: job.title,
          location: job.location,
          url: job.url,
          status: 'found',
          matchScore: job.score,
          foundAt: now,
          updatedAt: now,
        };
    this.records.set(job.id, record);
    return record;
  }

  upsert(record: Omit<TrackedApplication, 'updatedAt' | 'foundAt'>): TrackedApplication {
    const now = new Date().toISOString();
    const existing = this.records.get(record.jobId);
    const full: TrackedApplication = {
      ...record,
      foundAt: existing?.foundAt ?? now,
      updatedAt: now,
      appliedAt: record.status === 'submitted' ? now : existing?.appliedAt,
    };
    this.records.set(record.jobId, full);
    this.save();
    return full;
  }

  get(jobId: string): TrackedApplication | undefined {
    return this.records.get(jobId);
  }

  isApplied(jobId: string): boolean {
    return this.records.get(jobId)?.status === 'submitted';
  }

  all(): TrackedApplication[] {
    return [...this.records.values()];
  }

  save(): void {
    writeFileSync(this.file, JSON.stringify(this.all(), null, 2));
  }

  /** Rows sorted by date found (oldest first), then by match score (highest first). */
  rows(): TrackedApplication[] {
    return this.all().sort(
      (a, b) => a.foundAt.localeCompare(b.foundAt) || b.matchScore - a.matchScore || a.company.localeCompare(b.company),
    );
  }

  toCsv(rows: TrackedApplication[] = this.rows()): string {
    const lines = rows.map((r) => sheetRow(r).map(csvCell).join(','));
    return [SHEET_HEADER.map(csvCell).join(','), ...lines].join('\n');
  }
}

/**
 * Writes the master sheet (all jobs, datewise) to `<dataDir>/tracksheet.csv`
 * and one sheet per day to `<dataDir>/sheets/YYYY-MM-DD.csv`.
 */
export function exportSheets(tracker: Tracker, dataDir: string): { master: string; daily: string[] } {
  const rows = tracker.rows();
  const master = join(dataDir, 'tracksheet.csv');
  writeFileSync(master, tracker.toCsv(rows));

  const sheetsDir = join(dataDir, 'sheets');
  rmSync(sheetsDir, { recursive: true, force: true });
  mkdirSync(sheetsDir, { recursive: true });
  const byDay = new Map<string, TrackedApplication[]>();
  for (const r of rows) {
    const day = localDate(r.foundAt);
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  const daily: string[] = [];
  for (const [day, dayRows] of byDay) {
    const file = join(sheetsDir, `${day}.csv`);
    writeFileSync(file, tracker.toCsv(dayRows));
    daily.push(file);
  }
  return { master, daily };
}

