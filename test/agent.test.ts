import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scoreJob, searchJobs } from '../src/search';
import { Tracker } from '../src/tracker';
import { mapArbeitnow, mapRemotive } from '../src/sources';
import { buildPlan, rankTopics } from '../src/prep';
import type { Job } from '../src/types';

const job = (over: Partial<Job>): Job => ({
  id: 'x',
  source: 'greenhouse',
  company: 'acme',
  title: 'Backend Engineer',
  location: 'Remote',
  url: 'https://example.com',
  description: '',
  ...over,
});

describe('scoreJob', () => {
  it('weights title matches above description matches', () => {
    const titleHit = scoreJob(job({ title: 'TypeScript Engineer' }), { keywords: ['typescript'] });
    const descHit = scoreJob(job({ description: 'uses typescript' }), { keywords: ['typescript'] });
    expect(titleHit).toBeGreaterThan(descHit);
  });

  it('ignores exclusion words that only appear in the description', () => {
    expect(scoreJob(job({ title: 'Full Stack Engineer', description: 'work with an architect team' }), { keywords: ['full stack'], excludeKeywords: ['architect'] })).toBeGreaterThan(0);
  });

  it('returns 0 for excluded keywords and locations outside the filter', () => {
    expect(scoreJob(job({ title: 'Principal Typescript Engineer' }), { keywords: ['typescript'], excludeKeywords: ['principal'] })).toBe(0);
    expect(scoreJob(job({ title: 'Typescript Engineer', location: 'Berlin' }), { keywords: ['typescript'], locations: ['remote'] })).toBe(0);
  });
});

describe('searchJobs', () => {
  it('drops jobs below the minimum score and sorts the rest', () => {
    const results = searchJobs(
      [job({ id: 'a', title: 'Java Dev' }), job({ id: 'b', title: 'TypeScript Dev' })],
      { keywords: ['typescript'] },
    );
    expect(results.map((r) => r.id)).toEqual(['b']);
  });
});

describe('Tracker', () => {
  const tmpFile = () => join(mkdtempSync(join(tmpdir(), 'tracker-')), 'apps.json');

  it('records found jobs as Not Applied and keeps the first-seen date', () => {
    const t = new Tracker(tmpFile());
    const first = t.recordFound({ ...job({ id: 'j1' }), score: 2 });
    const again = t.recordFound({ ...job({ id: 'j1', title: 'Renamed' }), score: 4 });
    expect(again.foundAt).toBe(first.foundAt);
    expect(again.matchScore).toBe(4);
    expect(again.status).toBe('found');
    expect(t.isApplied('j1')).toBe(false);
  });

  it('marks a job Applied only after a successful submission', () => {
    const t = new Tracker(tmpFile());
    t.recordFound({ ...job({ id: 'j2' }), score: 3 });
    t.upsert({ jobId: 'j2', source: 'greenhouse', company: 'acme', title: 'Engineer', location: 'Remote', url: 'u', status: 'submitted', matchScore: 3 });
    expect(t.isApplied('j2')).toBe(true);
    expect(t.toCsv()).toContain('"Applied"');
  });

  it('persists records and migrates legacy "drafted" rows to "found"', () => {
    const file = tmpFile();
    writeFileSync(file, JSON.stringify([{ jobId: 'old', source: 'remoteok', company: 'Co, Inc', title: 'Dev', url: 'u', status: 'drafted', matchScore: 4, updatedAt: '2026-01-02T10:00:00.000Z' }]));
    const reloaded = new Tracker(file);
    expect(reloaded.get('old')?.status).toBe('found');
    expect(reloaded.get('old')?.foundAt).toBe('2026-01-02T10:00:00.000Z');
    expect(reloaded.toCsv()).toContain('"Co, Inc"');
  });
});

describe('source mappers', () => {
  it('labels remote-only boards as Remote with their region', () => {
    const [j] = mapRemotive({ jobs: [{ id: 7, url: 'u', title: 'React Dev', company_name: 'Acme', candidate_required_location: 'India' }] });
    expect(j.id).toBe('remotive-7');
    expect(j.location).toBe('Remote (India)');
  });

  it('marks Arbeitnow postings as remote when the remote flag is set', () => {
    const [j] = mapArbeitnow({ data: [{ slug: 's', company_name: 'Co', title: 'Dev', url: 'u', remote: true, location: 'Berlin' }] });
    expect(j.location).toBe('Remote (Berlin)');
  });
});

describe('prep planning', () => {
  it('weights recent reports higher than old ones', () => {
    const now = new Date('2026-01-01');
    const ranked = rankTopics(
      [
        { company: 'a', date: '2025-12', source: '', topics: ['graphs'] },
        { company: 'b', date: '2019-01', source: '', topics: ['arrays', 'graphs'] },
      ],
      now,
    );
    expect(ranked[0].topic).toBe('graphs');
    expect(ranked.find((r) => r.topic === 'arrays')!.score).toBeLessThan(0.1);
  });

  it('splits ranked topics across days without exceeding perDay', () => {
    const plan = buildPlan([{ topic: 'a' }, { topic: 'b' }, { topic: 'c' }], 5, 2);
    expect(plan).toEqual([
      { day: 1, topics: ['a', 'b'] },
      { day: 2, topics: ['c'] },
    ]);
  });
});
