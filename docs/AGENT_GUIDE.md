# AgentJob Guide

AgentJob is a TypeScript agent that searches public job APIs, tries to apply to matching roles, and keeps a datewise sheet of every job with Applied / Not Applied status.

## What it does

1. **Search.** Pulls jobs from public job APIs and company board APIs in parallel. A failing source is logged and skipped; the others still run.
2. **Match.** Scores each job against `data/criteria.json`. Title matches score 3, description matches score 1. Jobs with excluded title keywords (for example "principal") are dropped. Jobs must match a location (remote, India, and so on).
3. **Apply.** For each new match, the agent tries to submit an application. Only Greenhouse has a public submit endpoint, and it needs a company-issued key. Everything else is recorded as **Not Applied** with a link so you can apply manually.
4. **Track.** Every job is saved in `data/applications.json`. A job is recorded once, and its first-seen date is kept.
5. **Sheet.** Writes a master sheet and one sheet per day.

Auto-apply is off by default (`AUTO_SUBMIT` is not `1`). Nothing is submitted unless every guard passes.

## Sources

| Source | Type | Key needed | Notes |
|---|---|---|---|
| Greenhouse boards | Company board API | No | Groww, Druva. Only source with a submit endpoint. |
| Lever boards | Company board API | No | PocketFM, Fampay. No public apply API. |
| Ashby boards | Company board API | No | Add tokens to `data/companies.json`. |
| Workable boards | Company board API | No | Add tokens to `data/companies.json`. |
| SmartRecruiters | Company board API | No | Add company IDs to `data/companies.json`. |
| RemoteOK | Public API | No | |
| Remotive | Public API | No | Rate-limited. Keep manual runs low. |
| Arbeitnow | Public API | No | |
| Himalayas | Public API | No | |
| Jobicy | Public API | No | |
| Working Nomads | Public API | No | |
| Adzuna | Aggregator API (India) | `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Enabled only when both are set. |
| JSearch | Aggregator API (Google Jobs, LinkedIn, Indeed) | `RAPIDAPI_KEY` | Enabled only when set. One call per `jsearchQueries` entry. |

Not used: LinkedIn and Wellfound (their terms prohibit scraping), and The Muse (returns 403).

## Applied vs Not Applied

- **Applied:** the agent submitted the application. Applied At is set to the submission time.
- **Not Applied:** the job was found but not submitted. The Notes column explains why (no public apply API, `AUTO_SUBMIT` off, daily cap reached, and so on). The URL leads to the application page.

## Sheets

- `data/tracksheet.csv`: all jobs, sorted by Date Found, then match score.
- `data/sheets/YYYY-MM-DD.csv`: jobs first found on that day (local time).

Columns: Date Found, Applied, Applied At, Status, Match Score, Company, Title, Location, Source, URL, Notes.

## Commands

Run from `/Users/ravikumar/Projects/AgentJob`.

```bash
npm install                                   # first time only
npx tsx src/index.ts search                   # search and record matches, no submissions
npx tsx src/index.ts apply 5 1                # try to apply to up to 5 new matches (min score 1)
npx tsx src/index.ts run 100 1                # search + apply + export sheets (the daily command)
npx tsx src/index.ts track                    # re-export the sheets from saved data
npx tsx src/index.ts prep 14                  # 14-day interview prep plan -> data/prep-plan.json
npm run typecheck                             # TypeScript check
npm test                                      # unit tests
```

Arguments: `apply [limit=5] [minScore=1]`, `run [limit=100] [minScore=1]`, `prep [days]`.

## Configuration

Files in `data/` (personal files are git-ignored):

- `criteria.json`: keywords, locations, excluded title keywords.
- `companies.json`: board tokens for Greenhouse, Lever, Ashby, Workable, SmartRecruiters; toggles for public APIs; `jsearchQueries`. Start from `companies.example.json`.
- `profile.json`: your details and `resumePath`. Start from `profile.example.json`.
- `interview-reports.json`: interview questions you exported manually (LeetCode Discuss has no public API).

Environment variables:

| Variable | Purpose |
|---|---|
| `AUTO_SUBMIT=1` | Allow real submissions. Off by default. |
| `GREENHOUSE_API_KEY` | Company-issued Greenhouse Job Board key. Required for submission. |
| `MAX_SUBMISSIONS_PER_DAY` | Daily cap on submissions. Default 10. |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Enables the Adzuna source. |
| `RAPIDAPI_KEY` | Enables the JSearch source. |

Put keys in `data/.env` (git-ignored). `scripts/daily.sh` loads it.

## Daily automation (macOS)

`scripts/daily.sh` runs `run 100 1` and appends output to `data/logs/daily.log`. A launchd job runs it every day at 10:00:

- Plist: `~/Library/LaunchAgents/com.ravikumar.agentjob.daily.plist`
- Label: `com.ravikumar.agentjob.daily`

```bash
launchctl list | grep agentjob                                               # check it is loaded
launchctl unload ~/Library/LaunchAgents/com.ravikumar.agentjob.daily.plist   # stop
launchctl load ~/Library/LaunchAgents/com.ravikumar.agentjob.daily.plist     # start
tail -f data/logs/daily.log                                                  # watch the log
```

Reload the job only if the plist changes.

## Known limits

- Most job boards have no public apply endpoint, so the Applied column stays "Not Applied" for them.
- Submission needs a Greenhouse company key. Without it, nothing is submitted.
- Some public APIs rate-limit requests. Keep manual runs infrequent.
- Field mappings for Workable, SmartRecruiters, Ashby, Adzuna, and JSearch come from their documentation and are not all verified against live responses. Check the errors list printed after each run.
- Submitting applications may breach some sites' terms. Use `AUTO_SUBMIT` only where you have permission.
