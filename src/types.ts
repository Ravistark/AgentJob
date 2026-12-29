export type JobSource =
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'workable'
  | 'smartrecruiters'
  | 'remoteok'
  | 'remotive'
  | 'arbeitnow'
  | 'himalayas'
  | 'jobicy'
  | 'workingnomads'
  | 'adzuna'
  | 'jsearch';

export interface Job {
  id: string;
  source: JobSource;
  company: string;
  title: string;
  location: string;
  url: string;
  description: string;
  postedAt?: string;
  /** Greenhouse board token, needed to submit applications. */
  boardToken?: string;
}

/** `found` = listed but not applied, `submitted` = applied, `failed` = attempt errored, `skipped` = manually skipped. */
export type ApplicationStatus = 'found' | 'submitted' | 'failed' | 'skipped';

export interface TrackedApplication {
  jobId: string;
  source: JobSource;
  company: string;
  title: string;
  location: string;
  url: string;
  status: ApplicationStatus;
  matchScore: number;
  /** ISO timestamp of when the agent first saw this job. */
  foundAt: string;
  appliedAt?: string;
  updatedAt: string;
  notes?: string;
}

export interface SearchCriteria {
  keywords: string[];
  locations?: string[];
  excludeKeywords?: string[];
}
