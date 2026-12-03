# gtm-stack

The starting point for a client's GTM agent stack. Each client gets a private copy of this template, which holds only that client's own files:

- `jobs/`: the jobs and their schedules
- `artemis.config.ts`: the agent config, with every value read from the environment
- `vercel.json` and `api/`: the Vercel host files
- [RUNBOOK.md](RUNBOOK.md): setup, schedules, updates and handover

The runner is [artemis-agent](https://github.com/built-for-devs/artemis-agent), pinned to a release tag in `package.json`. Skills come from the client's [Quiver](https://www.quivergtm.dev) workspace over MCP (`get_skill`), along with custom skills, rubrics and the integrations setting. None of those live in this repo.

Jobs run on a schedule in one of two ways:

- **Vercel:** hosted cron jobs, nothing to keep running.
- **Local:** launchd on macOS or cron on Linux, through `npm run schedule:local`.

## Quick start

Needs Node.js 22.18.0 or later.

```sh
gh repo create client-org/gtm-stack --private --template built-for-devs/gtm-stack --clone
cd gtm-stack
cp .env.example .env    # fill in QUIVER_MCP_URL, QUIVER_AGENT_KEY, ANTHROPIC_API_KEY
npm install
npm run jobs
npm run doctor
npm run run -- daily-review
```

Then turn on schedules with `npm run schedule:vercel` or `npm run schedule:local`. [RUNBOOK.md](RUNBOOK.md) walks through every step.

## Scripts

| Script | What it does |
|---|---|
| `npm run doctor` | Checks the config, Quiver, model keys, skills and host tooling. |
| `npm run jobs` | Lists the jobs the agent loads. |
| `npm run run -- <job>` | Runs one job now. Add `--force` to run it again the same day. |
| `npm run carryout` | Carries out decisions answered yes in Quiver. |
| `npm run schedule:vercel` | Writes `vercel.json` and `api/` for Vercel crons. |
| `npm run schedule:local` | Installs launchd (macOS) or cron (Linux) entries. Add `-- --uninstall` to remove them. |
| `npm run report-bug -- --dry-run` | Prints the bug report the agent would send for the last failed run. |
| `npm run typecheck` | Type checks the config and jobs. |

## More

- [RUNBOOK.md](RUNBOOK.md): set up a new client, schedules, bug reporting, updating, handover and troubleshooting.
- [jobs/README.md](jobs/README.md): add, schedule and remove jobs, and name custom ones.
- [artemis-agent README](https://github.com/built-for-devs/artemis-agent#readme): the full config and command reference.

## License

[MIT](LICENSE)
