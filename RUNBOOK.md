# Runbook: set up a client stack

This guide takes a new client from nothing to scheduled jobs. Follow the steps in order. Each command runs from the root of the client's copy of this repo unless the step says otherwise.

> **Setting this up with an AI coding agent?** Never paste keys into the chat. Copy the key, then run `npm run set-secret -- QUIVER_AGENT_KEY` yourself (or let the agent run it: it reads your clipboard and prints only the length). The agent never needs to see a key. Also deny the agent read access to `.env` in its permissions. In Claude Code, add `"Read(./.env)"` and `"Read(./.env.*)"` to `permissions.deny` in `.claude/settings.json`.

**You need:**

- A GitHub account with permission to create repositories in the client's GitHub organization.
- Admin access to the client's Quiver workspace (or permission to create one).
- A model provider account for the client (Anthropic by default).
- Node.js 22.18.0 or later and npm. Check with `node -v`.
- The GitHub CLI (`gh`) signed in, for the commands in step 1. Check with `gh auth status`.
- For Vercel: a Vercel account in the client's team. For local schedules: the macOS or Linux computer that will run the jobs. Every script also runs on Windows, but local schedules need launchd or cron.

**Contents:**
[1. Make the client's copy](#1-make-the-clients-copy) ·
[2. Quiver workspace and agent key](#2-quiver-workspace-and-agent-key) ·
[3. Model keys](#3-model-keys) ·
[4. Check env, install, doctor](#4-check-env-install-doctor) ·
[5. Run each job once](#5-run-each-job-once) ·
[6. Turn on schedules](#6-turn-on-schedules) ·
[Switching hosts](#switching-hosts) ·
[+ Treg (optional add-on)](#-treg-optional-add-on) ·
[Product repos](#product-repos) ·
[7. Bug reporting](#7-bug-reporting) ·
[8. Updating](#8-updating) ·
[9. Handing over](#9-handing-over) ·
[10. Troubleshooting](#10-troubleshooting)

---

## 1. Make the client's copy

Create the copy inside the client's GitHub organization, so the client owns it from day one.

**In the browser:** open https://github.com/built-for-devs/gtm-stack, click **Use this template** → **Create a new repository**, choose the client's organization as the owner, name it (for example `gtm-stack`), select **Private**, then click **Create repository**.

Then clone it. Run this in an empty folder; it puts the repo in the folder you are in:

```sh
gh repo clone client-org/gtm-stack .
```

**Or from the terminal** (replace `client-org` with the client's GitHub organization). This creates the repo and clones it into a new `gtm-stack/` folder inside the folder you are in, then moves you into it:

```sh
gh repo create client-org/gtm-stack --private --template built-for-devs/gtm-stack --clone
cd gtm-stack
```

Already in an empty folder you want to use? Create the repo without `--clone`, then clone it into this folder:

```sh
gh repo create client-org/gtm-stack --private --template built-for-devs/gtm-stack
gh repo clone client-org/gtm-stack .
```

Either way, you are now in the repo's root folder. Make your `.env` now, so the keys in steps 2 and 3 have somewhere to go:

```sh
cp .env.example .env
```

Open `.env` in an editor. `.env` is gitignored. Never commit it.

**Putting keys in `.env`.** Paste each key into `.env` as the step says, or copy it and run:

```sh
npm run set-secret -- QUIVER_AGENT_KEY
```

`set-secret` reads the key from your clipboard (or from stdin when you pipe it in, or from a hidden prompt), checks that it looks like that kind of key, writes it into `.env` and prints only the length and where the value came from, such as `QUIVER_AGENT_KEY set (52 chars, from clipboard)`. On macOS and Linux, `.env` is then readable only by you (mode 600). For a variable it can't check, such as a secret you made yourself, it asks at a hidden prompt rather than read the clipboard when you run it in a terminal. Run by an agent, with no terminal, it reads the clipboard and says so. On macOS it clears the clipboard once the key is saved. It works before `npm install`. Add `--check` to `ANTHROPIC_API_KEY` to test the key with Anthropic before it is saved. Use `--generate` for `CRON_SECRET` and `DEPLOY_HOOK_SECRET` to make a random value.

Pick a short lowercase prefix for the client, such as `acme`. Custom jobs for this client are named `jobs/<prefix>-<name>.ts`. See [jobs/README.md](jobs/README.md#naming-custom-jobs).

## 2. Quiver workspace and agent key

1. Sign in to Quiver at https://www.quivergtm.dev and open the client's workspace, or create one. A workspace with the slug `acme` lives at `https://acme.quivergtm.dev`.
2. Note the workspace's MCP URL: `https://<slug>.quivergtm.dev/api/mcp`. Put it in `.env` now as `QUIVER_MCP_URL`.
3. Make sure the workspace's marketing context is filled in. For the stock jobs, that means these sections:
   - **Positioning:** positioning statement, product category, core problem, business model.
   - **Messaging:** messaging pillars and key differentiators.
   - **Competitors:** the competitive landscape and why alternatives fall short.
   - **Voice:** brand voice, words to use, words to avoid, customer language. If content goes out under someone's name, also add that person's [author voice](#author-voices).
   - **Proof points**, **hypotheses**, **objections**, **switching dynamics**, **learnings** and **AI visibility**.
   - **Audiences**, or at least an ICP. `weekly-report` writes for the audience `buyers`.

   A job still runs when a section is empty, but has less to work with, and `npm run doctor` shows a `WARN` line for it. [What each job needs and makes](#what-each-job-needs-and-makes) shows which job reads which section. Bug report redaction also uses the names in the context.
4. Go to **Settings → API tokens**. Under **Create a token**, type a **Name** (for example `artemis agent`), choose **Agent MCP key**, and click **Create token**. Only workspace admins see the **Agent MCP key** option.
5. Copy the key. It starts with `qvr_` and is shown only once. Paste it into `.env` now as `QUIVER_AGENT_KEY`, or run `npm run set-secret -- QUIVER_AGENT_KEY` while it is on your clipboard.

Use an **Agent MCP key**, not a **Personal MCP key**. The agent role can read the workspace, load skills, save drafts, raise decisions and record runs. It cannot change marketing context, answer decisions or change settings, so people stay in charge of what goes out.

Custom skills, rubrics, author voices and the integrations setting live in this Quiver workspace. None of them are stored in this repo.

### Author voices

An author voice says how one named person writes: who they are to the reader, their phrases, their sentence patterns, and the words they use and avoid. It sits on top of the company's voice. Add one for each person whose name goes on published content. Skip this if everything goes out under the company's name.

Add a voice in one of three ways:

- **Write it in Quiver**, on the **Author Voices** card of the **Context** page.
- **Import a Markdown file** from the same card. See [Move a voice file into Quiver](#move-a-voice-file-into-quiver) for the headings it looks for.
- **Have Artemis draft it.** Update the Artemis plugin in Claude Code first, because older copies can't draft author voices. With the plugin connected to the client's workspace, give it at least three pieces the person wrote themselves. Ask it to draft an author voice from them and propose it to Quiver's context. A workspace member or admin reads the proposal and accepts it on the **Context** page.

Give the voice the same name as the person's byline (upper and lower case don't matter), so Artemis can match a piece to its author's voice.

[CLAUDE.md](CLAUDE.md) tells AI coding agents working in this repo which voice to use, and which rule wins when the author and the company disagree. Scheduled jobs don't read that file, and artemis-agent v0.4.1 can't load author voices, so jobs draft in the company's voice. Edit a job's draft into the author's voice before it goes out under their name. Check the release notes for author voices when you [update the agent](#8-updating).

#### Move a voice file into Quiver

If the client's repo already has a voice file for someone:

1. In Quiver, open the **Context** page. On the **Author Voices** card, choose **Import from Markdown**, then paste the text or choose the file. Don't use the **Import** button for the whole page. The import looks for these headings: **Identity**, **Signature phrases**, **Sentence patterns**, **Vocabulary, use**, **Vocabulary, avoid**, **Banned phrases**, **Story domain** and **Before and after** (a table with Before, After and Why columns). Only a name, a slug and an identity are required.
2. Check the parts listed under **Needs a place**, which matched no section. Each one goes into Identity unless you choose another section or **Leave out**. Leave out rules that apply to everyone, and put them in the company's voice instead.
3. Choose **Add voice**, then save a new context version. The voice isn't saved until you do.
4. Compare the saved voice with the file, and check the name matches the person's byline.
5. If the repo has no `CLAUDE.md`, copy [the template's](https://github.com/built-for-devs/gtm-stack/blob/main/CLAUDE.md). If it has one, add the **Author voices** section from the template's.
6. Search the repo for the old file's name and update anything that still points to it, such as agent instructions, jobs or scripts.
7. Delete the file from the repo and commit, so there is only one copy to keep current. Git history keeps the old one.

## 3. Model keys

The default provider is Anthropic. Create an API key in the client's Anthropic Console account (https://console.anthropic.com, **API Keys**) so usage is billed to the client. Paste it into `.env` now as `ANTHROPIC_API_KEY`, or copy it and run this, which also tests the key with Anthropic:

```sh
npm run set-secret -- ANTHROPIC_API_KEY --check
```

"Anthropic rejected the key" means the key is wrong or disabled; create a new one.

To use another provider, set `ARTEMIS_MODEL_PROVIDER` to `openai`, `google` or `openrouter`, set that provider's key (`OPENAI_API_KEY`, `GEMINI_API_KEY` or `OPENROUTER_API_KEY`), and set the three model names (`ARTEMIS_MODEL_DESIGN`, `ARTEMIS_MODEL_DRAFT`, `ARTEMIS_MODEL_JUDGE`) to that provider's models. `npm run doctor` reports a model it has no price for.

Spend is capped at $2 per run and $20 per day by default. Change it with `ARTEMIS_SPEND_PER_JOB_USD` and `ARTEMIS_SPEND_PER_DAY_USD`.

## 4. Check env, install, doctor

1. Check that `.env` has the three required values from steps 2 and 3: `QUIVER_MCP_URL`, `QUIVER_AGENT_KEY` and `ANTHROPIC_API_KEY` (or your provider's key).

2. Set `ARTEMIS_TIMEZONE` to the client's IANA timezone, such as `America/New_York`. Leave `ARTEMIS_HOST` unset in `.env`; the schedule scripts in step 6 set it.

   `artemis.config.ts` reads every value from the environment, and loads `.env` when the file exists. A variable already set in your shell wins over `.env`.

3. Install. This downloads `artemis-agent` at the pinned tag from GitHub and builds it:

   ```sh
   npm install
   ```

4. List the jobs the agent loads:

   ```sh
   npm run jobs
   ```

5. Check everything:

   ```sh
   npm run doctor
   ```

   `doctor` prints one line per check, at one of three levels:

   - `ok`: fine.
   - `WARN`: worth fixing, but every job still runs. For example, a job's audience the workspace doesn't have, an empty context section a job reads, or a short `CRON_SECRET`.
   - `FAIL`: a job can't run until you fix it. For example, a personal key instead of an Agent MCP key, a model key the provider rejects, or a job's skill missing from Quiver.

   It exits 1 only when there is a `FAIL` line. Fix every `FAIL` before you run a job or turn on schedules; `WARN` lines don't block that. Each `WARN` and `FAIL` line says what's wrong and what to do; see also [Troubleshooting](#10-troubleshooting). A new workspace usually shows `WARN context` lines for empty sections. Fill them in Quiver when you can.

## 5. Run each job once

Run every job by hand before you schedule anything:

```sh
npm run run -- daily-review
npm run run -- weekly-report
npm run run -- social-pipeline
npm run run -- context-health
npm run run -- os-health
npm run run -- product-sync   # after Product repos below; skips until then
```

Each command prints the run's `status`, `run_id`, its finding and `usage` (model calls, tokens and cost, by model). Then check the results in the client's Quiver workspace:

- **Agent activity** shows each run, its status and its cost.
- **Decisions** shows anything the run wants a person to approve, with the draft it saved.

A job runs once per day by default. To run it again the same day, add `--force`:

```sh
npm run run -- daily-review --force
```

Local run logs are in `runs/<job>/<run_id>.jsonl`. To print one:

```sh
npx artemis logs <run_id>
```

**Tokens and cost.** Quiver's **Agent activity** page shows each run's tokens and cost. `npm run report` shows spend by job. The local log has every model call. On Vercel there is no `runs/` folder: the same log lines go to the project's **Logs** page, so search there for the run ID.

### What each job needs and makes

The default setup connects **no data sources**. Every step in this runbook works without them. Three of the stock jobs do their full work from Quiver alone, and `product-sync` needs the client's product repos. `daily-review` and `weekly-report` are about numbers, so without a data source they say what is missing and do little. To add analytics, Search Console and social data later, see [+ Treg](#-treg-optional-add-on).

| Job | Reads from the Quiver context | Audience | When those sections are empty | With no data sources connected |
|---|---|---|---|---|
| `daily-review` | Voice, hypotheses. Also Quiver's metric history, tasks, decisions and the Strategy artifact. | None | It still runs. Nothing in the context is required. | It reviews Quiver's own metric history. With no metrics there either, it ends with a short "nothing new" line, saves no draft and raises no decision. A first run on a new workspace took 15 seconds and cost about $0.20. |
| `weekly-report` | Voice, AI visibility. Also metrics, the performance log, the calendar, campaigns, decisions, tasks and the Strategy artifact. | `buyers` (set in `jobs/weekly-report.ts`) | No AI visibility runs: that part says "no run recorded" and the report goes on. No `buyers` audience: see [Troubleshooting](#10-troubleshooting). | No scorecard. The run says it needs an analytics source and a Strategy artifact with measures, and stops there. |
| `social-pipeline` | Positioning, messaging, voice, proof points, hypotheses, learnings. Also the content calendar, content, research and quotes. | None set. With no audiences in Quiver, it writes for the ICP. | A claim with no source in Quiver is cut. An empty calendar slot is reported as empty, not filled. | Full output: a week of LinkedIn and X drafts saved in Quiver for review, and a "Ship it?" decision. |
| `context-health` | Positioning, audiences, messaging, competitors, voice, proof points, hypotheses, objections, switching dynamics, learnings, AI visibility. Also proposals, memories, artifacts, research, quotes and competitors. | None | It checks whatever is filled in. | Full output: a report of contradictions, stale facts and duplicates, saved for review, with one decision per fix. On a schedule, a week with nothing serious ends with "nothing new". |
| `product-sync` | Positioning, messaging, competitors, proof points, hypotheses, objections, learnings. Also the client's product repos: README, docs and the past week's releases. | None | It compares the repos with whatever is filled in, and proposes what is missing. | Not affected by data sources. Without `ARTEMIS_PRODUCT_REPOS` and `GITHUB_TOKEN` it skips and says why. With them: context proposals for a person to accept in Quiver, or nothing when context already matches. |
| `os-health` | No context sections. Reads Quiver's run records, decisions, performance log, artifacts, tasks and memories. | None | Not affected. With no runs or decisions in the last 28 days, it says so and stops. | Full output: a report on failing and noisy jobs and unused skills, with one decision per fix. |

## 6. Turn on schedules

Choose one host per client: **Vercel** (hosted, nothing needs to stay on) or **local** (a computer the client or you keep on). Do not turn on both, or every job runs twice.

### Answered decisions: carry-out

Both hosts also schedule `carryout`. It carries out the decisions people answer **yes** in Quiver. Nothing is published unless a person approved it.

**What carry-out does in this stack:**

- Sends bug reports a person approved (see [Bug reporting](#7-bug-reporting)).
- Resumes a paused job when its decision is answered.
- Runs the job's skill again for an approved fix, such as creating a task or filing research in Quiver.
- Opens an approved GitHub pull request, only when `GITHUB_TOKEN` and `ARTEMIS_WATCH_REPOS` are set, and only to the watched repos. The token needs write access on those repos.

It does **not** post to LinkedIn or X or send email. A yes on a social post or an email does not publish it: copy the text from the decision or its draft in Quiver and publish it by hand. artemis-agent supports LinkedIn, X and email connectors (`LINKEDIN_TOKEN` and `LINKEDIN_AUTHOR_URN`, `X_TOKEN`, `RESEND_API_KEY` and `ARTEMIS_EMAIL_FROM`), but this repo's `artemis.config.ts` does not read them. An approved action for a connector that isn't set up fails with `connector <name> is not configured in artemis.config.ts`.

**How often it runs.** Every `ARTEMIS_CARRYOUT_EVERY_MINUTES` minutes (default 30). The minimum is 11: a lower value is raised to 11, and `doctor` shows a `WARN carryout` line. The interval is rounded up to an even schedule, so 11 runs every 12 minutes. On Vercel Hobby, carry-out runs at most every 15 minutes.

### Option A: Vercel

**Plan limits:**

| | Hobby | Pro and Enterprise |
|---|---|---|
| Schedule frequency | Every 15 minutes at most, with up to 15 minutes of jitter. | Down to every minute. |
| Function length | 300 seconds | 800 seconds |
| Jobs left out | Jobs that run more often than every 15 minutes, and jobs with `hosted: false` | Jobs with `hosted: false` |
| Carry-out | Every `ARTEMIS_CARRYOUT_EVERY_MINUTES`, at most every 15 minutes | Every `ARTEMIS_CARRYOUT_EVERY_MINUTES` |

Vercel's Hobby plan is for personal, non-commercial use. Use Pro for client work. Enterprise: use `enterprise` (it gets Pro's limits).

**Job timeouts.** Vercel stops a function at the plan's limit, with no chance to report back. So the agent gives each run a deadline: the job's `timeoutSec` or 40 seconds before the limit, whichever comes first, counted from when Vercel started the function. It keeps those 40 seconds to save what it has and close the run. When time runs short, it skips the redraft or review, keeps its best draft and adds a note.

Set each hosted job's `timeoutSec` to the limit less 40 seconds or lower: 260 on Hobby, 760 on Pro and Enterprise. The stock jobs ship with 240 for Hobby. On Pro or Enterprise, raise `timeoutSec` in `jobs/*.ts` up to 760, especially for `social-pipeline`: when its first draft scores low it writes a second one, which makes the run longer. `npm run doctor:vercel` warns about a job above 260 on Hobby (760 on Pro and Enterprise) and fails one above the limit itself (`WARN` or `FAIL vercel job timeouts`).

It also prints one `ok vercel carry-out reruns` line. When carry-out reruns a job (for an answered decision), it starts the rerun only when the cycle has the job's `timeoutSec` free, and it is sure of time to record the rerun only when `timeoutSec` is 170 or lower on Hobby (670 on Pro and Enterprise). The line lists the jobs above that. With the stock 240-second jobs on Hobby it lists all five. That is not a problem: their reruns run when a cycle has the time, and otherwise wait for the next cycle.

**Steps:**

1. In `.env`, set `ARTEMIS_VERCEL_PLAN` (`hobby`, `pro` or `enterprise`) and `ARTEMIS_TIMEZONE` to the values the Vercel project will use. Then make the cron secret, which step 2 checks and step 5 copies into Vercel:

   ```sh
   npm run set-secret -- CRON_SECRET --generate
   ```
2. Write the Vercel host files and check the output:

   ```sh
   npm run schedule:vercel -- --dry-run
   npm run schedule:vercel
   ```

   This writes `vercel.json` (one Vercel Schedule per job plus carry-out, named `artemis-<job>`, in `ARTEMIS_TIMEZONE`), `api/cron/[job].js` and `api/hooks/deploy.js`. Each schedule calls the job's route with `GET`, and Vercel sends `CRON_SECRET` with it as a Bearer token. The template ships these files written for `UTC` and `hobby`, so rerun this whenever the timezone, plan or jobs change.

   Then run the checks as Vercel will see them. This sets `ARTEMIS_HOST=vercel` for the one command, and checks `CRON_SECRET` and each job's timeout against the plan:

   ```sh
   npm run doctor:vercel
   ```

   Fix any `FAIL` line before you go on.

3. Commit and push:

   ```sh
   git add vercel.json api
   git commit -m "chore: schedule jobs on vercel"
   git push
   ```

4. In Vercel, click **Add New…** → **Project**, import the client's repo, leave **Framework Preset** as **Other**, and leave the build and output settings empty (`vercel.json` sets them).
5. Before the first deploy, open **Environment Variables** and add these for **Production**:

   | Variable | Value |
   |---|---|
   | `ARTEMIS_HOST` | `vercel` |
   | `CRON_SECRET` | The secret you made in step 1 (32 or more characters). To paste it here, open `.env` in your editor and copy the text after `CRON_SECRET=` on that line. |
   | `QUIVER_MCP_URL` | The workspace MCP URL |
   | `QUIVER_AGENT_KEY` | The agent key |
   | `ANTHROPIC_API_KEY` | The model key (or your provider's key and `ARTEMIS_MODEL_PROVIDER`) |
   | `ARTEMIS_VERCEL_PLAN` | `hobby`, `pro` or `enterprise`, the same as in step 1 |
   | `ARTEMIS_TIMEZONE` | The same as in step 1 |

   Add any other variable from `.env.example` you changed, such as spend caps or `ARTEMIS_BUG_REPORTS`.

6. Click **Deploy**.
7. In the project's **Schedules** page, check that every job is listed as `artemis-<job>`. Click **Run Schedule** on `artemis-carryout` to test it. This is safe: it only acts on decisions people have answered. Then look for the run in Quiver's **Agent activity** page. Function logs are under **Logs**.

   If you test a job instead and it is refused as `already_ran_today`, Vercel is working: the job already ran today, by hand in step 5. To run it again the same day, call its route with the secret and `?force=1`:

   ```sh
   curl -H "Authorization: Bearer $CRON_SECRET" "https://<project>.vercel.app/api/cron/daily-review?force=1"
   ```

   `?force=1` works only with the secret, and never starts a job that is still running.

**From the terminal.** Steps 4 to 6 can also be done with the Vercel CLI (`npm i -g vercel`, then `vercel login`). Run these from the repo's root folder. Replace `<project>` with the Vercel project name, and `client-org/gtm-stack` with the client's repo:

```sh
vercel project add <project>
vercel link --yes --project <project>
git checkout -- .gitignore
```

`vercel link` adds `.env*` to the end of `.gitignore`. That line comes after the template's `!.env.example`, so it ignores `.env.example` again. `git checkout -- .gitignore` undoes the edit; the template's own rules already ignore `.env`, `.env.local` and `.vercel/`. `vercel link` also writes a `.env.local` with a Vercel token. The agent does not read it, and it stays out of git.

Then add the Production variables. This reads each value from `.env` and sends it on stdin, so no value is printed or ends up in your shell history. It needs a POSIX shell: macOS, Linux, or Git Bash or WSL on Windows. In PowerShell, add the variables in the dashboard (step 5) instead:

```sh
printf %s vercel | vercel env add ARTEMIS_HOST production
for name in CRON_SECRET QUIVER_MCP_URL QUIVER_AGENT_KEY ANTHROPIC_API_KEY ARTEMIS_VERCEL_PLAN ARTEMIS_TIMEZONE; do
  if grep -q "^$name=" .env; then
    grep "^$name=" .env | tail -n 1 | cut -d= -f2- | tr -d '\r\n' | vercel env add "$name" production
  else
    echo "$name is not in .env: set it first"
  fi
done
```

Add any other variable you changed to the list, such as `ARTEMIS_BUG_REPORTS` or `TREG_TOKEN`. Then connect the repo and deploy:

```sh
vercel git connect https://github.com/client-org/gtm-stack.git --yes
vercel deploy --prod
```

After this, every push to the main branch deploys. Check the result with step 7.

**Keep `public/`.** `vercel.json` sets `outputDirectory` to `public`, which holds only `robots.txt` and `.gitkeep`. It stops Vercel serving the repo root, so the config and job files are never public. Do not delete the folder.

Vercel picks the Node.js version from `engines.node` in `package.json`. If a deploy fails with a TypeScript or type stripping error, set **Settings → Build and Deployment → Node.js Version** to `24.x`.

Schedules run in `ARTEMIS_TIMEZONE`, daylight saving included. Rerun steps 2 and 3 only when the jobs, the plan or the timezone change.

#### Turn off Vercel schedules

To stop every schedule but keep the project, remove the schedules and function files the install wrote, then commit and push:

```sh
npm run schedule:vercel -- --uninstall
git add -A vercel.json api
git commit -m "chore: remove vercel schedules"
git push
```

Vercel stops the schedules on the next production deploy. To stop everything, delete the project instead: in Vercel, open the project, **Settings → General**, **Delete Project**.

#### The deploy hook

The install also writes `api/hooks/deploy.js`, the route `POST /api/hooks/deploy`. A GitHub webhook can call it when the client merges or deploys, and it runs the job whose `webhook` is `"deploy"` (the `change-pipeline` job from artemis-agent). It checks the `X-Hub-Signature-256` header against `DEPLOY_HOOK_SECRET`. It answers `503` while `DEPLOY_HOOK_SECRET` is not set, so it stays off by default. With the secret set, a missing or wrong signature gets `401`. To turn it on:

1. Copy `jobs/change-pipeline.ts` from [artemis-agent](https://github.com/built-for-devs/artemis-agent/tree/main/jobs) into `jobs/`, change its imports to `from "artemis-agent"`, and set its `timeoutSec` below the plan's function limit: `240` on Hobby, up to `760` on Pro and Enterprise. It ships with 600, and the deploy hook runs it on Vercel even though it is `hosted: false`. `doctor` doesn't check `hosted: false` jobs, so a long run would be stopped early. Commit it.
2. Add these to the Vercel project's **Environment Variables** and redeploy:
   - `DEPLOY_HOOK_SECRET`: 16 or more characters; 32 or more is better. Make one with `npm run set-secret -- DEPLOY_HOOK_SECRET --generate` (or `openssl rand -hex 32`) and copy it from the `DEPLOY_HOOK_SECRET=` line in `.env`.
   - `ARTEMIS_WATCH_REPOS`: the repos to watch, comma-separated, such as `client-org/website,client-org/docs`. If watched repos are set but `DEPLOY_HOOK_SECRET` is not, `doctor` warns that the hook is off.
   - `GITHUB_TOKEN`: a token that can read those repos.
3. In each watched repo on GitHub, **Settings → Webhooks → Add webhook**: set **Payload URL** to `https://<project>.vercel.app/api/hooks/deploy`, **Content type** to `application/json`, **Secret** to the same `DEPLOY_HOOK_SECRET`, and pick the events **Pushes**, **Pull requests** and **Deployment statuses**.

### Option B: local schedules

On macOS this installs one launchd agent per job in `~/Library/LaunchAgents/`. On Linux it adds one managed block to your crontab.

1. Clone the client's repo onto the computer that will run the jobs. Make its `.env` there (`cp .env.example .env`, then the keys from steps 2 and 3, or `npm run set-secret`), then do step 4 there (`npm install`, `npm run doctor`).
2. Preview, then install:

   ```sh
   npm run schedule:local -- --dry-run
   npm run schedule:local
   ```

**Where secrets come from.** Each scheduled run starts your login shell (`$SHELL -lc`), changes to the repo folder and runs the agent. The agent reads secrets from:

- the repo's `.env` file, which `artemis.config.ts` loads on every run, or
- environment variables exported in your login profile (`~/.zprofile` on macOS with zsh, `~/.bash_profile` or `~/.profile` on Linux). These win over `.env`.

No secret is written into a plist or the crontab.

**Keep the computer on.** A job runs only when the computer is awake at its time. If a Mac was asleep, launchd runs the missed job when it wakes; if it was shut down, the job is skipped. Cron skips missed jobs.

**Logs:** each run writes `runs/<job>/<run_id>.jsonl`. launchd's output goes to `runs/launchd/`, cron's to `runs/cron.log`.

**Reinstall** after you change a job's schedule, add a job, move the repo folder, or change `ARTEMIS_TIMEZONE`, and when daylight saving time starts or ends:

```sh
npm run schedule:local
```

**Uninstall** everything the install wrote:

```sh
npm run schedule:local -- --uninstall
```

### Switching hosts

Turn off the old host before you turn on the new one, so no job runs twice.

**Vercel to local:**

1. Turn off the Vercel schedules and push, as in [Turn off Vercel schedules](#turn-off-vercel-schedules), or delete the Vercel project.
2. On the computer that will run the jobs, make `.env` as in step 1, do step 4, then `npm run schedule:local`.

**Local to Vercel:**

1. On the computer that runs the jobs: `npm run schedule:local -- --uninstall`.
2. Follow [Option A](#option-a-vercel) from step 1.

## + Treg (optional add-on)

Skip this section for the default setup. Add Treg when the client wants `daily-review` and `weekly-report` to read real numbers.

**What it is.** Treg (https://treg.to) is a paid data service. With a Treg token, jobs that ask for analytics, Search Console or social data get it through Treg. Without one, they run without it, as described in [What each job needs and makes](#what-each-job-needs-and-makes).

**What it costs.** Treg is prepaid. Each call is billed at the price Treg lists for it, from the team's credit. A new Treg account gets $1.00 of credit once. When the credit runs out, Treg answers `402`: the job pauses and Quiver gets one decision saying so. Top up in Treg, then run `npm run doctor`, which resumes the job.

**Which jobs get better:**

- `daily-review`: reads analytics, Search Console and social numbers, flags unusual moves and records each number in Quiver.
- `weekly-report`: fills the weekly scorecard from analytics and Search Console.

The other stock jobs do not use Treg.

**Set it up:**

1. Create a Treg account and team at https://treg.to, and add credit.
2. Connect the client's own accounts in Treg, such as Google Analytics and Search Console.
3. Make a token for the agent. A team admin runs `treg org agent-new gtm-stack`, which prints the token once.
4. Put it in `.env` as `TREG_TOKEN`, or copy it and run `npm run set-secret -- TREG_TOKEN`. `TREG_ORG` is needed only with a personal sign-in token, not an agent token.
5. On Vercel, add `TREG_TOKEN` to the project's **Environment Variables** and redeploy.
6. Run `npm run doctor`. The `treg` line shows whether Treg is configured.

## Product repos

Connect the client's code repos so the agent's drafts and the Quiver context match what the product really does. This is part of the standard setup: a stack that can't read the product drifts from it. Quiver's guide is [Connect your product repos](https://www.quivergtm.dev/docs/quiver/product-repos).

**Seed the context on day one.** In each product repo, open Claude Code with the Artemis plugin connected to the client's workspace and run the `product-marketing` skill (for example, "Use product-marketing to draft our marketing context from this repo"). It saves what it finds as context proposals. Accept, edit or dismiss each one in Quiver's **Context** page. This needs no token and no change to this repo.

**Weekly updates with `product-sync`.** The `product-sync` job ships in `jobs/` and reads each product repo's README, docs and the past week's releases every Wednesday at 06:00, and proposes context updates, such as a new proof point or a stale claim to correct. A person accepts or rejects each one in Quiver; the agent never changes context itself.

1. Create a fine-grained GitHub token (**Settings → Developer settings → Personal access tokens → Fine-grained tokens**). A fine-grained token covers repos of one owner, and the agent takes one `GITHUB_TOKEN`, so keep every product repo under one owner (the client's organization). Give it access to only the product repos, with these repository permissions, all read-only: **Contents**, **Pull requests** and **Metadata**.
2. Copy it and run:

   ```sh
   npm run set-secret -- GITHUB_TOKEN
   ```

3. In `.env`, set `ARTEMIS_PRODUCT_REPOS` to the repos, comma-separated: `client-org/api,client-org/docs`.

   `product-sync` doesn't need `ARTEMIS_PRODUCT_SITES`. Set it only for a job that reads repos and also fetches pages, such as `agent-readiness`: it lists the client's own domains (`acme.dev`), the only sites such a job may fetch. Leave it unset otherwise. A value that isn't a domain the client owns, such as `vercel.app`, makes the config invalid and stops every job.
4. Check it:

   ```sh
   npm run doctor
   ```

   `doctor` shows `WARN github product repos` until both the repos and the token are set. `product-sync` needs a Quiver that serves the `product-sync` skill and lets agent keys propose context updates. If `doctor` shows `FAIL` for either, update Quiver before running it.
5. Run it once by hand and review its proposals in Quiver's **Context** page:

   ```sh
   npm run run -- product-sync
   ```

6. On Vercel, add `GITHUB_TOKEN` and `ARTEMIS_PRODUCT_REPOS` (and `ARTEMIS_PRODUCT_SITES` if you set it) to the project's **Environment Variables**, and redeploy. Locally, run `npm run schedule:local`.

**What is sent to the model provider.** The text of every file, pull request and release the model reads from those repos is sent to the client's model provider as part of the run, with anything shaped like a credential stripped first. Only the repos in `ARTEMIS_PRODUCT_REPOS` (and any watched repos) can be read. The agent never reads anything under `.github/`, `.env` files, or key and secret files such as `*.pem`, `*.key` and `id_rsa*`. Run logs record tool names and sizes, never repo text. Quiver gets only the proposals and the run summary.

Without `GITHUB_TOKEN`, `product-sync` skips and says why, and the other jobs run as before.

**How much it covers.** `product-sync` ships with `timeoutSec: 240` for Hobby, which should cover a few repos a run. That is an estimate, not measured. If its runs stop early, list fewer repos, or use Pro or Enterprise and raise its `timeoutSec` up to 760. Each run looks back 7 days for releases. If a week's run is missed or fails, that week's releases are not picked up by a later run; run it by hand with `npm run run -- product-sync --force` the same week.

## 7. Bug reporting

When a run hits what looks like a product bug, the agent drafts a report for Built for Devs. Bugs are unexpected Quiver tool errors, crashes and programming errors inside the agent. Expected refusals, spend caps, rate limits, network problems and errors from this repo's own job code are not reported.

**What it sends.** Before anything leaves, the report is redacted: secrets, keys, emails, phone numbers, IP addresses, file paths, the client's domains, quoted text, and the product, company, customer and competitor names from the Quiver context are stripped. Then a leak scan runs, and any hit blocks the report. Prompts and model output are never part of a report.

**Ask mode (the default).** Each report becomes a decision in Quiver's **Decisions** page: "Report this bug to Built for Devs?", with the redacted report as its summary. A person reads it. A **yes** sends it on the next carry-out; a **no** sends nothing. Repeats of the same bug are grouped, and at most 10 reports a day are raised (`ARTEMIS_BUG_REPORTS_PER_DAY`).

**Other modes.** Set `ARTEMIS_BUG_REPORTS` (in `.env` and, on Vercel, in the project's environment variables):

| Value | What happens |
|---|---|
| `ask` | A Quiver decision first. Sends the redacted message too, because a person reviews it. |
| `auto` | Sends without asking, with structured fields only: error type and code, tool, skill and job names, the agent's own stack frames, versions and a fingerprint. Never the error message. |
| `off` | Nothing is captured or sent. |

**Check it:**

```sh
npm run doctor
npm run report-bug -- --dry-run
```

`doctor` shows the mode and whether the Quiver workspace accepts reports. `report-bug --dry-run` prints exactly what would be sent for the last failed local run, and sends nothing.

**On Vercel.** `report-bug --dry-run` reads the local `runs/` logs, so it can't see Vercel runs. Use Quiver instead. In ask mode, each report shows up in the **Decisions** page. A run that held a report back says so in its finding on the **Agent activity** page ("Bug reports held back by the privacy check"), on any host. For more detail, open the Vercel project's **Logs** and search for the run ID. Tokens and cost per run show in Quiver's **Agent activity** page.

## 8. Updating

The agent is pinned to a release tag in `package.json`:

```json
"artemis-agent": "github:built-for-devs/artemis-agent#v0.4.1"
```

To update:

1. Read the release notes for the new tag, for example:

   ```sh
   gh release view v0.4.1 --repo built-for-devs/artemis-agent
   ```

2. Install the new tag. This updates both `package.json` and `package-lock.json`. Editing the tag in `package.json` and running a plain `npm install` keeps the old version, because the lockfile pins it:

   ```sh
   npm install "artemis-agent@github:built-for-devs/artemis-agent#v0.4.1"
   npm run jobs
   npm run typecheck
   npm run doctor
   ```

3. Write the host files again, because a release can change them:
   - Vercel: `npm run schedule:vercel`
   - Local: `npm run schedule:local`
4. Commit and push:

   ```sh
   git add package.json package-lock.json vercel.json api
   git commit -m "chore: update artemis-agent"
   git push
   ```

   On a local-only stack, `vercel.json` and `api` have no changes and `git add` skips them.

To go back, install the previous tag the same way and repeat the same steps.

### Why `package.json` has `overrides`

`package.json` pins `@stablelib/ed25519` to `^2.1.1` under `overrides`. An older version arrives through the Anthropic SDK that artemis-agent uses, and `npm audit` flags it (GHSA-x3ff-w252-2g7j). The override makes npm install the fixed version. Keep it while `npm audit` without it still reports the advisory; check by removing it, running `npm install` and `npm audit`, then putting it back if the advisory returns.

## 9. Handing over

The client owns everything from the start: the repo is in their GitHub organization, the Quiver workspace is theirs, and the model, Vercel and Quiver accounts are billed to them. To hand over fully and remove Built for Devs:

1. **GitHub:** in the repo, **Settings → Collaborators and teams**, remove Built for Devs people and teams.
2. **Quiver:** in **Settings → Team**, remove Built for Devs members. In **Settings → API tokens**, the client creates a new agent key and revokes the old one.
3. **Model keys:** the client creates a new key in their provider account and deletes the old one.
4. **Put the new keys in place:** in the Vercel project's **Environment Variables** (then redeploy), or in `.env` (`npm run set-secret -- <VAR>`) or the login profile on the local computer.
5. **Vercel:** in the team's **Settings → Members**, remove Built for Devs people. Make sure the project is in the client's team.
6. **Run `npm run doctor`** with the new keys and check that no line is `FAIL`.

Bug reports in `ask` mode go to Built for Devs only when someone at the client answers yes. Set `ARTEMIS_BUG_REPORTS=off` to stop them entirely.

## 10. Troubleshooting

Start with `npm run doctor`. Every `WARN` and `FAIL` line names the service, what's wrong and what to do. Only `FAIL` lines stop a job.

| Symptom | Fix |
|---|---|
| `artemis config is invalid` | Read the `- path: message` lines first: each names the setting that is wrong and why. A trailing list of unset environment variables can include optional ones that are fine to leave unset. |
| A value in `.env` is ignored | A variable exported in the shell wins over `.env`, even when it is empty. Check with `printenv QUIVER_AGENT_KEY`; if it prints an empty line, run `unset QUIVER_AGENT_KEY` (and remove the `export` from your profile). |
| `artemis config is invalid` naming `quiver.key` or `models.keys` | `QUIVER_AGENT_KEY` or the provider's key is not set. Check `.env`, or the Vercel project's environment variables. |
| `artemis config is invalid` naming `models.spend` or `carryout` | A number variable such as `ARTEMIS_SPEND_PER_JOB_USD` is not a number, or the per-job cap is above the per-day cap. |
| `timezone must be an IANA zone` | Use a name like `America/New_York` or `Europe/London` in `ARTEMIS_TIMEZONE`. |
| `FAIL quiver key: Can't reach Quiver with the agent key: auth quiver` (401) | The key is wrong, revoked, or not an MCP key. Create an **Agent MCP key** in **Settings → API tokens**, and check `QUIVER_MCP_URL` ends in `/api/mcp`. |
| `FAIL quiver key: This is a personal key.` | The key acts as a person, so the agent could answer its own decisions. A workspace admin creates an **Agent MCP key** in **Settings → API tokens**. |
| `FAIL quiver tools the jobs need: ...` | The line names the job and the tool. If it is `product-sync` and `propose_context_update`, your Quiver doesn't let agent keys propose context updates yet: move `jobs/product-sync.ts` back out of `jobs/` until it does. Anything else: remove that tool from the job, or ask Built for Devs to update Quiver. |
| `FAIL <provider> model key: <Provider> rejected the key` | The provider refused the key, or it has a space or line break in it. Create or copy the key again and set it with `npm run set-secret`. A `WARN` here means doctor couldn't reach the provider, or the key is a spare no job uses. |
| `FAIL skills job skills in Quiver: missing: ...` | The workspace does not serve a skill a job names. Check the job's `skill:` name, or remove the job. For `product-sync`, move the job back out of `jobs/` until your Quiver serves that skill. |
| `... is TypeScript, and Node.js ... does not strip types` | Node is older than 22.18.0. Upgrade Node. On Vercel, set the Node.js version to `24.x`. |
| `npm install` fails to fetch `artemis-agent` | The machine cannot reach GitHub, or the tag in `package.json` does not exist. Check the tag on https://github.com/built-for-devs/artemis-agent/releases. |
| A run is refused as `already_ran_today` | It already ran today. Add `--force` to run it by hand again. On Vercel, call `/api/cron/<job>?force=1` with `Authorization: Bearer $CRON_SECRET`. |
| **Retry now** on a failed run doesn't start the job on Vercel | Carry-out starts the retry at the project's production URL (`VERCEL_PROJECT_PRODUCTION_URL`, which Vercel sets) with `?force=1` and `CRON_SECRET`. If that isn't set, add `vercel: { url: "https://<project>.vercel.app" }` to `artemis.config.ts`: an https origin with no path. Without either, carry-out runs the retry itself. |
| A run is refused as `locked` | Another run of the job is in progress. Wait for it to finish. |
| A run is refused as `paused`, or a job shows `failed: auth <service>` | Fix that service's key, then run `npm run doctor`, which resumes the job when the key works. |
| `WARN context job audiences: ...` | A job names an audience the workspace doesn't have, such as `buyers`. The run does not stop. When the workspace has no audiences, it writes for the ICP instead. Add the audience in Quiver → Context, or change the job's `audience`. |
| `WARN context sections the jobs read: ...` | A section a job's skill reads is empty. The job runs, but its output is thinner. Fill it in under Quiver → Context. See [What each job needs and makes](#what-each-job-needs-and-makes). |
| A run fails with `spend cap reached` | Raise `ARTEMIS_SPEND_PER_JOB_USD` or `ARTEMIS_SPEND_PER_DAY_USD`, or wait for the next day. |
| `POST /api/hooks/deploy` answers `503` | The deploy hook is off: `DEPLOY_HOOK_SECRET` is not set. Set it (16+ characters) and redeploy. See [the deploy hook](#the-deploy-hook). |
| `POST /api/hooks/deploy` answers `401` | The secret is set, but the webhook's signature is missing or doesn't match it. Set the same `DEPLOY_HOOK_SECRET` as the GitHub webhook's **Secret**. |
| `WARN webhook deploy hook secret: ...` | `ARTEMIS_WATCH_REPOS` is set but `DEPLOY_HOOK_SECRET` is not, so the hook answers `503`. Set the secret, or remove the watched repos. |
| `FAIL vercel job timeouts: ...` | A hosted job's `timeoutSec` is longer than the plan's function limit (300 s on Hobby, 800 s on Pro and Enterprise), so a long run is cut off. Set it to 260 or less on Hobby, 760 or less on Pro and Enterprise, or set `ARTEMIS_VERCEL_PLAN` to the plan the team is on. Check again with `npm run doctor:vercel`. |
| `WARN vercel job timeouts: ...` | A hosted job's `timeoutSec` is inside the limit but within 40 s of it. The agent keeps 40 s to finish cleanly, so a run still going then ends early with a note. Set it to 260 or less on Hobby (760 on Pro and Enterprise). Carry-out won't rerun such a job. |
| `ok vercel carry-out reruns: reruns of ... run when the cycle has their timeoutSec free; ...` | Not a problem. These jobs' `timeoutSec` is above 170 s on Hobby (670 s on Pro and Enterprise), so carry-out reruns them only when a cycle has that much time free. Lower `timeoutSec` to 170 (670) only if you rely on reruns. |
| A failed run says `Stopped at <step>: the job ran out of time (Vercel Hobby allows 300 s)` | The run hit its deadline before it had a draft, and ended cleanly. Its decision offers **Pause this job** and **Dismiss**, not **Retry now**, because a retry would hit the same limit. Move to Pro or Enterprise and raise the job's `timeoutSec`, or give the job less work. |
| `WARN` or `FAIL vercel CRON_SECRET: ...` | `FAIL`: it's empty or a placeholder such as `undefined`. `WARN`: shorter than 32 characters, or not set where doctor runs (`npm run doctor:vercel` reads it from `.env`). Make one with `npm run set-secret -- CRON_SECRET --generate`, set the same value in the Vercel project and redeploy. |
| `WARN carryout carry-out interval: ...` | `ARTEMIS_CARRYOUT_EVERY_MINUTES` is below 11, so 11 is used. Set it to 11 or more. |
| `WARN github product repos: ...` | `ARTEMIS_PRODUCT_REPOS` is set but `GITHUB_TOKEN` is not, so the repos can't be read. Other jobs are not affected. See [Product repos](#product-repos). |
| `WARN host launchctl found` or `crontab found` | Only needed for local schedules. Ignore it on a machine that doesn't run them. |
| A job never runs on Vercel | Check the project's **Schedules** page. On Hobby, jobs that run more often than every 15 minutes and `hosted: false` jobs are left out. Check `CRON_SECRET` is set; without it every scheduled call is rejected. |
| A Vercel schedule runs at the wrong hour | Rerun `npm run schedule:vercel` with the right `ARTEMIS_TIMEZONE`, commit and push. |
| A local job never runs | Check `npm run schedule:local -- --dry-run` lists it, the computer was awake, and the logs in `runs/launchd/` or `runs/cron.log`. |
| A local job fails with config errors but `npm run doctor` passes | The scheduler's login shell does not see your variables. Keep them in the repo's `.env`, or export them in the login profile, not only in an interactive shell file such as `~/.zshrc`. |

Still stuck? Open an issue at https://github.com/built-for-devs/artemis-agent/issues with the `doctor` output, the run's error and the host. Issues are public: do not paste keys or workspace content.
