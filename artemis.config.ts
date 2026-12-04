// Agent config for this stack. Every value comes from the environment through env(), so this
// file holds no secrets and is committed. See .env.example for the full list of variables.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, env } from "artemis-agent";

// Local runs read a .env next to this file when there is one. Variables already set in the
// environment (a login profile, the Vercel project) win over the file.
const dotenv = fileURLToPath(new URL(".env", import.meta.url));
if (existsSync(dotenv)) process.loadEnvFile(dotenv);

type Provider = "anthropic" | "openai" | "google" | "openrouter";
type Host = "local" | "vercel";
type BugMode = "ask" | "auto" | "off";

/** A comma-separated list from the environment, or an empty list when the variable is unset. */
const list = (name: string): string[] =>
  (env(name) ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

/** A number from the environment, or the fallback when the variable is unset. */
const num = (name: string, fallback: number): number => {
  const raw = env(name);
  return raw === undefined ? fallback : Number(raw);
};

export default defineConfig({
  // Quiver: the client's workspace MCP endpoint and its agent key (Settings → API tokens).
  quiver: {
    url: env("QUIVER_MCP_URL") ?? "https://www.quivergtm.dev/api/mcp",
    key: env("QUIVER_AGENT_KEY") ?? "",
  },

  // Models: one provider, a model per tier, the provider's key and the spend caps in USD.
  models: {
    provider: (env("ARTEMIS_MODEL_PROVIDER") as Provider | undefined) ?? "anthropic",
    design: env("ARTEMIS_MODEL_DESIGN") ?? "claude-opus-5-5",
    draft: env("ARTEMIS_MODEL_DRAFT") ?? "claude-sonnet-5-5",
    judge: env("ARTEMIS_MODEL_JUDGE") ?? "claude-haiku-5-5",
    keys: {
      anthropic: env("ANTHROPIC_API_KEY"),
      openai: env("OPENAI_API_KEY"),
      google: env("GEMINI_API_KEY"),
      openrouter: env("OPENROUTER_API_KEY"),
    },
    spend: {
      perJobUsd: num("ARTEMIS_SPEND_PER_JOB_USD", 2),
      perDayUsd: num("ARTEMIS_SPEND_PER_DAY_USD", 20),
    },
  },

  // Where schedules run: "vercel" (hosted crons) or "local" (launchd on macOS, cron on Linux).
  host: (env("ARTEMIS_HOST") as Host | undefined) ?? "local",
  // Enterprise gets Pro's limits.
  vercel: { plan: (env("ARTEMIS_VERCEL_PLAN") as "hobby" | "pro" | "enterprise" | undefined) ?? "hobby" },

  // IANA zone for every job schedule. Re-run the schedule install after changing it.
  timezone: env("ARTEMIS_TIMEZONE") ?? "UTC",

  // How often answered Quiver decisions are carried out: 11 minutes or more (a lower value is
  // raised to 11). Vercel Hobby runs it at most every 15 minutes.
  carryout: { everyMinutes: num("ARTEMIS_CARRYOUT_EVERY_MINUTES", 30) },

  // Product bugs the agent hits: "ask" raises a Quiver decision before anything is sent.
  bugReports: {
    mode: (env("ARTEMIS_BUG_REPORTS") as BugMode | undefined) ?? "ask",
    maxPerDay: num("ARTEMIS_BUG_REPORTS_PER_DAY", 10),
  },

  // Optional: Treg paid data (analytics, Search Console, social). Jobs run without it.
  treg: { token: env("TREG_TOKEN"), org: env("TREG_ORG") },

  // Optional: GitHub token for jobs that read repos (product-sync, change-pipeline).
  connectors: { github: env("GITHUB_TOKEN") },

  // Optional: the client's product repos (owner/name) the agent may read, and the client's own
  // domains, the only sites a job that reads repos may fetch pages from.
  product: { repos: list("ARTEMIS_PRODUCT_REPOS"), sites: list("ARTEMIS_PRODUCT_SITES") },

  // Optional: repos the change-pipeline watches. The deploy hook (/api/hooks/deploy) answers 503
  // until DEPLOY_HOOK_SECRET is set.
  watch: { repos: list("ARTEMIS_WATCH_REPOS"), deployHookSecret: env("DEPLOY_HOOK_SECRET") },

  // Optional: a Slack-compatible webhook for run summaries.
  notify: { webhook: env("ARTEMIS_NOTIFY_WEBHOOK") },
});
