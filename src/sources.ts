import type { Job, JobSource, SearchCriteria } from './types';

/**
 * Public job-board sources only. LinkedIn and Wellfound are intentionally
 * not included because they prohibit automated scraping in their Terms of Service.
 */

const TIMEOUT_MS = 20_000;

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'AgentJob/1.0', ...headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Log only the path: query strings can contain API keys.
  if (!res.ok) throw new Error(`GET ${url.split('?')[0]} failed: ${res.status}`);
  return (await res.json()) as T;
}

/** Remote-only boards have no fixed office location, so we label jobs as remote. */
const remoteLocation = (detail?: string) => (detail ? `Remote (${detail})` : 'Remote');


function stripHtml(html: string): string {
  return html
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface GreenhouseJob {
  id: number;
  title: string;
  location: { name: string };
  absolute_url: string;
  updated_at: string;
  content?: string;
}

export async function fetchGreenhouse(boardToken: string): Promise<Job[]> {
  const data = await getJson<{ jobs: GreenhouseJob[] }>(
    `https://boards-api.greenhouse.io/v1/boards/${boardToken}/jobs?content=true`,
  );
  return data.jobs.map((j) => ({
    id: `gh-${boardToken}-${j.id}`,
    source: 'greenhouse' as const,
    company: boardToken,
    title: j.title,
    location: j.location?.name ?? '',
    url: j.absolute_url,
    description: stripHtml(j.content ?? ''),
    postedAt: j.updated_at,
    boardToken,
  }));
}

interface LeverPosting {
  id: string;
  text: string;
  hostedUrl: string;
  categories?: { location?: string };
  descriptionPlain?: string;
  createdAt?: number;
}

export async function fetchLever(company: string): Promise<Job[]> {
  const data = await getJson<LeverPosting[]>(
    `https://api.lever.co/v0/postings/${company}?mode=json`,
  );
  return data.map((p) => ({
    id: `lever-${company}-${p.id}`,
    source: 'lever' as const,
    company,
    title: p.text,
    location: p.categories?.location ?? '',
    url: p.hostedUrl,
    description: p.descriptionPlain ?? '',
    postedAt: p.createdAt ? new Date(p.createdAt).toISOString() : undefined,
  }));
}

interface RemoteOkJob {
  id?: string | number;
  position?: string;
  company?: string;
  location?: string;
  url?: string;
  description?: string;
  date?: string;
}

export async function fetchRemoteOk(): Promise<Job[]> {
  const data = await getJson<(RemoteOkJob | { legal?: string })[]>('https://remoteok.com/api');
  return data
    .filter((j): j is RemoteOkJob => 'position' in j && Boolean(j.position))
    .map((j) => ({
      id: `remoteok-${j.id}`,
      source: 'remoteok' as const,
      company: j.company ?? 'unknown',
      title: j.position ?? '',
      location: j.location || 'Remote',
      url: j.url ?? '',
      description: stripHtml(j.description ?? ''),
      postedAt: j.date,
    }));
}

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  candidate_required_location?: string;
  description?: string;
  publication_date?: string;
}

export function mapRemotive(data: { jobs: RemotiveJob[] }): Job[] {
  return data.jobs.map((j) => ({
    id: `remotive-${j.id}`,
    source: 'remotive' as const,
    company: j.company_name,
    title: j.title,
    location: remoteLocation(j.candidate_required_location),
    url: j.url,
    description: stripHtml(j.description ?? ''),
    postedAt: j.publication_date,
  }));
}

interface ArbeitnowJob {
  slug: string;
  company_name: string;
  title: string;
  description?: string;
  remote?: boolean | string;
  url: string;
  location?: string;
  created_at?: number;
}

export function mapArbeitnow(data: { data: ArbeitnowJob[] }): Job[] {
  return data.data.map((j) => {
    const isRemote = j.remote === true || j.remote === 'True';
    return {
      id: `arbeitnow-${j.slug}`,
      source: 'arbeitnow' as const,
      company: j.company_name,
      title: j.title,
      location: isRemote ? remoteLocation(j.location) : j.location ?? '',
      url: j.url,
      description: stripHtml(j.description ?? ''),
      postedAt: j.created_at ? new Date(j.created_at * 1000).toISOString() : undefined,
    };
  });
}

interface HimalayasJob {
  title: string;
  companyName: string;
  applicationLink?: string;
  guid: string;
  description?: string;
  pubDate?: string;
  locationRestrictions?: string[];
}

export function mapHimalayas(data: { jobs: HimalayasJob[] }): Job[] {
  return data.jobs.map((j) => ({
    id: `himalayas-${j.guid}`,
    source: 'himalayas' as const,
    company: j.companyName,
    title: j.title,
    location: remoteLocation(j.locationRestrictions?.join(', ')),
    url: j.applicationLink ?? j.guid,
    description: stripHtml(j.description ?? ''),
    postedAt: j.pubDate ? new Date(Number(j.pubDate) * 1000).toISOString() : undefined,
  }));
}

interface JobicyJob {
  id: number;
  url: string;
  jobTitle: string;
  companyName: string;
  jobGeo?: string;
  jobDescription?: string;
  pubDate?: string;
}

export function mapJobicy(data: { jobs: JobicyJob[] }): Job[] {
  return data.jobs.map((j) => ({
    id: `jobicy-${j.id}`,
    source: 'jobicy' as const,
    company: j.companyName,
    title: j.jobTitle,
    location: remoteLocation(j.jobGeo),
    url: j.url,
    description: stripHtml(j.jobDescription ?? ''),
    postedAt: j.pubDate,
  }));
}

interface WorkingNomadsJob {
  url: string;
  title: string;
  description?: string;
  company_name: string;
  location?: string;
  pub_date?: string;
}

export function mapWorkingNomads(data: WorkingNomadsJob[]): Job[] {
  return data.map((j) => ({
    id: `workingnomads-${j.url}`,
    source: 'workingnomads' as const,
    company: j.company_name,
    title: j.title,
    location: remoteLocation(j.location),
    url: j.url,
    description: stripHtml(j.description ?? ''),
    postedAt: j.pub_date,
  }));
}

interface AshbyJob {
  id: string;
  title: string;
  location?: string;
  isRemote?: boolean;
  jobUrl: string;
  descriptionPlain?: string;
  publishedAt?: string;
}

export async function fetchAshby(boardName: string): Promise<Job[]> {
  const data = await getJson<{ jobs: AshbyJob[] }>(
    `https://api.ashbyhq.com/posting-api/job-board/${boardName}`,
  );
  return data.jobs.map((j) => ({
    id: `ashby-${boardName}-${j.id}`,
    source: 'ashby' as const,
    company: boardName,
    title: j.title,
    location: j.location || (j.isRemote ? 'Remote' : ''),
    url: j.jobUrl,
    description: j.descriptionPlain ?? '',
    postedAt: j.publishedAt,
  }));
}

interface WorkableJob {
  shortcode: string;
  title: string;
  city?: string;
  country?: string;
  telecommuting?: boolean;
  url?: string;
  application_url?: string;
  description?: string;
  published_on?: string;
}

export async function fetchWorkable(account: string): Promise<Job[]> {
  const data = await getJson<{ jobs: WorkableJob[] }>(
    `https://apply.workable.com/api/v1/widget/accounts/${account}?details=true`,
  );
  return data.jobs.map((j) => ({
    id: `workable-${account}-${j.shortcode}`,
    source: 'workable' as const,
    company: account,
    title: j.title,
    location: [j.city, j.country].filter(Boolean).join(', ') || (j.telecommuting ? 'Remote' : ''),
    url: j.url ?? j.application_url ?? '',
    description: stripHtml(j.description ?? ''),
    postedAt: j.published_on,
  }));
}

interface SmartRecruitersPosting {
  id: string;
  name: string;
  releasedDate?: string;
  location?: { city?: string; country?: string; remote?: boolean; fullLocation?: string };
}

export async function fetchSmartRecruiters(company: string): Promise<Job[]> {
  const data = await getJson<{ content: SmartRecruitersPosting[] }>(
    `https://api.smartrecruiters.com/v1/companies/${company}/postings?limit=100`,
  );
  return data.content.map((p) => {
    const loc = p.location;
    const place = loc?.fullLocation ?? [loc?.city, loc?.country].filter(Boolean).join(', ');
    return {
      id: `smartrecruiters-${company}-${p.id}`,
      source: 'smartrecruiters' as const,
      company,
      title: p.name,
      location: loc?.remote ? remoteLocation(place) : place,
      url: `https://jobs.smartrecruiters.com/${company}/${p.id}`,
      description: '',
      postedAt: p.releasedDate,
    };
  });
}

interface AdzunaJob {
  id: string;
  title: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  redirect_url: string;
  description?: string;
  created?: string;
}

/** Adzuna covers India (country `in`). Requires a free ADZUNA_APP_ID and ADZUNA_APP_KEY. */
export async function fetchAdzuna(appId: string, appKey: string, keywords: string[]): Promise<Job[]> {
  const params = new URLSearchParams({
    app_id: appId,
    app_key: appKey,
    what_or: keywords.join(' '),
    results_per_page: '50',
    'content-type': 'application/json',
  });
  const data = await getJson<{ results: AdzunaJob[] }>(
    `https://api.adzuna.com/v1/api/jobs/in/search/1?${params}`,
  );
  return data.results.map((j) => ({
    id: `adzuna-${j.id}`,
    source: 'adzuna' as const,
    company: j.company?.display_name ?? 'unknown',
    title: stripHtml(j.title),
    location: j.location?.display_name ?? '',
    url: j.redirect_url,
    description: stripHtml(j.description ?? ''),
    postedAt: j.created,
  }));
}

interface JSearchJob {
  job_id: string;
  job_title: string;
  employer_name: string;
  job_city?: string;
  job_country?: string;
  job_is_remote?: boolean;
  job_apply_link?: string;
  job_description?: string;
  job_posted_at_datetime_utc?: string;
}

/** JSearch aggregates postings from Google Jobs, LinkedIn and Indeed. Requires RAPIDAPI_KEY. */
export async function fetchJSearch(apiKey: string, query: string): Promise<Job[]> {
  const params = new URLSearchParams({ query, page: '1', num_pages: '1', country: 'in', date_posted: 'week' });
  const data = await getJson<{ data: JSearchJob[] }>(`https://jsearch.p.rapidapi.com/search?${params}`, {
    'X-RapidAPI-Key': apiKey,
    'X-RapidAPI-Host': 'jsearch.p.rapidapi.com',
  });
  return data.data.map((j) => {
    const place = [j.job_city, j.job_country].filter(Boolean).join(', ');
    return {
      id: `jsearch-${j.job_id}`,
      source: 'jsearch' as const,
      company: j.employer_name,
      title: j.job_title,
      location: j.job_is_remote ? remoteLocation(place) : place,
      url: j.job_apply_link ?? '',
      description: stripHtml(j.job_description ?? ''),
      postedAt: j.job_posted_at_datetime_utc,
    };
  });
}

export interface SourceConfig {
  greenhouse: string[];
  lever: string[];
  ashby: string[];
  workable: string[];
  smartrecruiters: string[];
  remoteok: boolean;
  remotive: boolean;
  arbeitnow: boolean;
  himalayas: boolean;
  jobicy: boolean;
  workingnomads: boolean;
  /** Queries sent to JSearch; used only when RAPIDAPI_KEY is set. */
  jsearchQueries: string[];
}

export interface CollectResult {
  jobs: Job[];
  /** Number of jobs returned per source label, e.g. "remotive": 120. */
  counts: Record<string, number>;
  errors: string[];
}

/** Fetches every enabled source in parallel. One failing source never stops the others. */
export async function collectJobs(
  config: SourceConfig,
  env: NodeJS.ProcessEnv,
  criteria: SearchCriteria,
): Promise<CollectResult> {
  const tasks: Array<[string, () => Promise<Job[]>]> = [
    ...(config.greenhouse ?? []).map((c): [string, () => Promise<Job[]>] => [`greenhouse:${c}`, () => fetchGreenhouse(c)]),
    ...(config.lever ?? []).map((c): [string, () => Promise<Job[]>] => [`lever:${c}`, () => fetchLever(c)]),
    ...(config.ashby ?? []).map((c): [string, () => Promise<Job[]>] => [`ashby:${c}`, () => fetchAshby(c)]),
    ...(config.workable ?? []).map((c): [string, () => Promise<Job[]>] => [`workable:${c}`, () => fetchWorkable(c)]),
    ...(config.smartrecruiters ?? []).map((c): [string, () => Promise<Job[]>] => [`smartrecruiters:${c}`, () => fetchSmartRecruiters(c)]),
  ];
  if (config.remoteok) tasks.push(['remoteok', fetchRemoteOk]);
  if (config.remotive) tasks.push(['remotive', () => getJson<{ jobs: RemotiveJob[] }>('https://remotive.com/api/remote-jobs').then(mapRemotive)]);
  if (config.arbeitnow) tasks.push(['arbeitnow', () => getJson<{ data: ArbeitnowJob[] }>('https://www.arbeitnow.com/api/job-board-api').then(mapArbeitnow)]);
  if (config.himalayas) tasks.push(['himalayas', () => getJson<{ jobs: HimalayasJob[] }>('https://himalayas.app/jobs/api?limit=100').then(mapHimalayas)]);
  if (config.jobicy) {
    tasks.push(['jobicy', async () => {
      const [india, all] = await Promise.all([
        getJson<{ jobs: JobicyJob[] }>('https://jobicy.com/api/v2/remote-jobs?geo=india&count=50'),
        getJson<{ jobs: JobicyJob[] }>('https://jobicy.com/api/v2/remote-jobs?count=50'),
      ]);
      return mapJobicy({ jobs: [...india.jobs, ...all.jobs] });
    }]);
  }
  if (config.workingnomads) tasks.push(['workingnomads', () => getJson<WorkingNomadsJob[]>('https://www.workingnomads.com/api/exposed_jobs/').then(mapWorkingNomads)]);
  if (env.ADZUNA_APP_ID && env.ADZUNA_APP_KEY) {
    tasks.push(['adzuna', () => fetchAdzuna(env.ADZUNA_APP_ID!, env.ADZUNA_APP_KEY!, criteria.keywords)]);
  }
  if (env.RAPIDAPI_KEY) {
    for (const q of config.jsearchQueries ?? []) tasks.push([`jsearch:${q}`, () => fetchJSearch(env.RAPIDAPI_KEY!, q)]);
  }

  const settled = await Promise.allSettled(tasks.map(([, run]) => run()));
  const byId = new Map<string, Job>();
  const counts: Record<string, number> = {};
  const errors: string[] = [];
  settled.forEach((result, i) => {
    const label = tasks[i][0];
    if (result.status === 'rejected') {
      errors.push(`${label}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
      return;
    }
    counts[label] = result.value.length;
    for (const job of result.value) byId.set(job.id, job);
  });
  return { jobs: [...byId.values()], counts, errors };
}

