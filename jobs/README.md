# Jobs

Each file in this folder is one job: a skill, a schedule and the tools the skill may use. The `artemis-agent` package loads every job file here when it starts.

```sh
npm run jobs
```

This prints the config file and jobs folder in use, then one line per job.

## What ships here

| Job | Skill | Schedule | Needs |
|---|---|---|---|
| `daily-review` | `daily-review` | `daily 07:30` | Quiver |
| `weekly-report` | `weekly-report` | `weekly 1 09:45` (Monday) | Quiver |
| `social-pipeline` | `social-pipeline` | `weekly 4 10:00` (Thursday) | Quiver |
| `context-health` | `context-health` | `weekly 5 15:00` (Friday) | Quiver |
| `os-health` | `os-health` | `weekly 5 16:00` (Friday) | Quiver |
| `product-sync` | `product-sync` | `weekly 3 06:00` (Wednesday) | Quiver, product repos, `GITHUB_TOKEN` |

These are copies of stock jobs from [artemis-agent](https://github.com/built-for-devs/artemis-agent/tree/main/jobs), with their imports changed to `from "artemis-agent"`. Only `product-sync` needs a connector key: it reads the client's product repos with `GITHUB_TOKEN`, and skips with a reason until the repos and token are set. Jobs that ask for `analytics.read`, `searchConsole.read` or `social.read` get that data only when `TREG_TOKEN` is set, and run without it otherwise. What each job reads and makes, with and without data, is in [RUNBOOK.md](../RUNBOOK.md#what-each-job-needs-and-makes).

`weekly-report` writes for the audience `buyers`. Change `audience` to a slug from the client's Quiver workspace. When the workspace has no audiences, the run writes for the ICP instead. When the workspace has audiences but not that one, the run goes on without an audience. It does not stop.

Times are in the config's timezone (`ARTEMIS_TIMEZONE`, default `UTC`).

Each stock job's `timeoutSec` is 240, below Vercel Hobby's 300-second function limit, so a run can save its result before Vercel stops it. The agent stops each run 40 seconds before the plan's limit to finish cleanly, so keep `timeoutSec` at 260 or less on Hobby. On Pro or Enterprise, raise it up to 760 (their limit is 800 seconds), especially for `social-pipeline`: when its first draft scores low it writes a second one, and that makes the run longer.

`product-sync` reads the client's product repos every Wednesday and proposes context updates for a person to accept. Set it up in [RUNBOOK.md](../RUNBOOK.md#product-repos).

## Jobs call skills by name

A job names its skill with `skill:`. At run time the agent calls Quiver's `get_skill` with that name and gets the skill, the workspace's rubric and the integrations setting from the client's Quiver workspace. No skill text lives in this repo.

- A stock skill comes from the Artemis catalog the Quiver deployment serves.
- A custom skill is one the client's Quiver workspace has added. A job uses it the same way, by its name.
- Rubrics and integrations are set in Quiver, not here.
- Author voices are in Quiver too, but scheduled jobs don't load them yet and write in the company's voice. See [RUNBOOK.md](../RUNBOOK.md#author-voices).

`npm run doctor` checks that every job's skill is in the workspace's skill list.

## Naming custom jobs

Name a job written for this client `jobs/<client>-<name>.ts`, with the same `<client>-<name>` as its `name:`. For example, a client with the prefix `acme` and a launch tracker:

```
jobs/acme-launch-tracker.ts    name: "acme-launch-tracker"
```

The prefix keeps the client's jobs apart from stock jobs, so a stock job can be copied in or compared without a name clash. Job and skill names are kebab-case: lowercase letters, digits and single hyphens.

## Add a job

1. Create `jobs/<client>-<name>.ts`:

   ```ts
   import { defineJob, localDate } from "artemis-agent";

   export default defineJob({
     name: "acme-launch-tracker",
     skill: "acme-launch-tracker",
     schedule: "weekly 2 09:00",
     tools: ["quiver.read", "quiver.saveArtifact"],
     timeoutSec: 240,
     hosted: true,
     pre: async (ctx) => ({ date: localDate(ctx.now, ctx.timezone) }),
   });
   ```

2. Check that it loads and type checks:

   ```sh
   npm run jobs
   npm run typecheck
   ```

3. Run it once by hand and read the result in Quiver:

   ```sh
   npm run run -- acme-launch-tracker
   ```

To copy another stock job from artemis-agent, copy its file here and change every import from `../src/...` to `from "artemis-agent"`. The package exports `defineJob`, `localDate`, `lastFullWeek`, `pollRepos` and `GitHubConnector`.

### Fields

| Field | Meaning |
|---|---|
| `name` | The job's name, used by `npm run run -- <name>` and in Quiver's run history. |
| `skill` | The Quiver skill to load. |
| `schedule` | `daily HH:MM`, `weekly <0-7> HH:MM` (1 is Monday, 0 and 7 are Sunday), `every <n>m` or `every <n>h`. |
| `tools` | Tool scopes the skill may use, such as `quiver.read`, `quiver.saveArtifact`, `quiver.saveContent`, `quiver.tasks`, `quiver.metrics`. |
| `timeoutSec` | The run's time limit. On Vercel, keep it below the plan's function limit, not at it: 260 or less on Hobby (the stock jobs use 240), 760 or less on Pro and Enterprise. `npm run doctor:vercel` warns about a hosted job above that and fails one above the limit itself. |
| `hosted` | `true` lets it run on Vercel. `false` keeps it to local schedules. |
| `audience` | Optional. The Quiver audience slug to write for. |
| `pre` | Optional. Returns facts for the prompt, or `{ skip: "reason" }` to end the run early. |

The full list of tool scopes is in the [artemis-agent README](https://github.com/built-for-devs/artemis-agent#jobs).

## Schedule a job

A new or changed schedule takes effect after the schedule install runs again:

- **Vercel:** `npm run schedule:vercel`, then commit `vercel.json` and push.
- **Local:** `npm run schedule:local`.

On Vercel Hobby, jobs that run more often than every 15 minutes and jobs with `hosted: false` are left out. See [RUNBOOK.md](../RUNBOOK.md#6-turn-on-schedules).

## Remove a job

- **Vercel:** delete the file, run `npm run schedule:vercel`, commit `vercel.json` and push.
- **Local on Linux:** delete the file and run `npm run schedule:local`. The managed crontab block is rewritten without it.
- **Local on macOS:** launchd entries are written per job, so remove them first while the file still exists, then reinstall:

  ```sh
  npm run schedule:local -- --uninstall
  rm jobs/acme-launch-tracker.ts
  npm run schedule:local
  ```

## Helper files

Files whose names start with `_` or `.` are not loaded as jobs, and neither are `*.test.*`, `*.spec.*` and `*.d.ts` files. Put shared code in a helper such as `jobs/_helpers.ts` and import it with the `.ts` extension:

```ts
import { nextMonday } from "./_helpers.ts";
```

Job files are TypeScript that Node runs without a build step, so they use erasable syntax only: no `enum`, no `namespace`, no constructor parameter properties, and type-only imports marked with `type`.
