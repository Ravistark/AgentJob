# AgentJob

A TypeScript agent that searches public job boards, applies to matching roles, tracks applications, and builds an interview-prep plan.

A TypeScript agent that searches public job APIs and company job boards, tries to apply to matching roles, and keeps a datewise sheet of every job with Applied / Not Applied status.

Full documentation, including sources, commands, configuration, and daily automation: **[docs/AGENT_GUIDE.md](docs/AGENT_GUIDE.md)**.

Quick start:

```bash
npm install
npx tsx src/index.ts run 100 1    # search, apply where possible, export sheets
npm test
```

Auto-submission is off by default. Only Greenhouse has a public submit endpoint, and it needs a company-issued key. Personal files (`data/profile.json`, `data/applications.json`, and generated outputs) are git-ignored.
