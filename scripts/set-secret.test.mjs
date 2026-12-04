// Tests for scripts/set-secret.mjs. No network: the live key check gets a fake fetch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, statSync, existsSync, readdirSync, symlinkSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { upsertEnv, validateValue, writeEnvFile, withLock, generateSecret, checkKey, parseArgs } from "./set-secret.mjs";

const SCRIPT = fileURLToPath(new URL("./set-secret.mjs", import.meta.url));
const QUIVER = "qvr_" + "a".repeat(40);
const ANTHROPIC = "sk-ant-api03-" + "b".repeat(60);

const tempDir = () => mkdtempSync(join(tmpdir(), "set-secret-"));

/** Runs the script with `input` piped to stdin and a `.env` in a fresh folder. */
function run(args, input, envText) {
  const dir = tempDir();
  const file = join(dir, ".env");
  if (envText !== undefined) writeFileSync(file, envText);
  const res = spawnSync(process.execPath, [SCRIPT, ...args, "--file", file], { input, encoding: "utf8" });
  return { ...res, file, dir };
}

test("upsertEnv replaces an existing line and keeps every other byte", () => {
  const before = "# comment\r\nQUIVER_MCP_URL=https://x.quivergtm.dev/api/mcp\r\nQUIVER_AGENT_KEY=qvr_old\r\n\r\nOTHER= keep  me \r\n";
  const after = upsertEnv(before, "QUIVER_AGENT_KEY", QUIVER);
  assert.equal(after, before.replace("QUIVER_AGENT_KEY=qvr_old", `QUIVER_AGENT_KEY=${QUIVER}`));
});

test("upsertEnv replaces an exported line and every duplicate", () => {
  const after = upsertEnv("export CRON_SECRET=a\nX=1\nCRON_SECRET = b\n", "CRON_SECRET", "c".repeat(32));
  assert.equal(after, `CRON_SECRET=${"c".repeat(32)}\nX=1\nCRON_SECRET=${"c".repeat(32)}\n`);
});

test("upsertEnv appends when the variable is missing or only commented out", () => {
  assert.equal(upsertEnv("A=1\n# CRON_SECRET=x\n", "CRON_SECRET", "v"), "A=1\n# CRON_SECRET=x\nCRON_SECRET=v\n");
  assert.equal(upsertEnv("A=1", "B", "v"), "A=1\nB=v\n");
  assert.equal(upsertEnv("", "B", "v"), "B=v\n");
  assert.equal(upsertEnv("A=1\r\n", "B", "v"), "A=1\r\nB=v\r\n");
});

test("upsertEnv does not touch a variable whose name only starts the same", () => {
  assert.equal(upsertEnv("QUIVER_AGENT_KEY_OLD=x\n", "QUIVER_AGENT_KEY", "v"), "QUIVER_AGENT_KEY_OLD=x\nQUIVER_AGENT_KEY=v\n");
});

test("validateValue checks the known prefixes and lengths", () => {
  assert.equal(validateValue("QUIVER_AGENT_KEY", QUIVER), null);
  assert.match(validateValue("QUIVER_AGENT_KEY", "sk-ant-abc"), /qvr_/);
  assert.equal(validateValue("ANTHROPIC_API_KEY", ANTHROPIC), null);
  assert.match(validateValue("ANTHROPIC_API_KEY", QUIVER), /sk-ant-/);
  assert.equal(validateValue("OPENAI_API_KEY", "sk-proj-abc"), null);
  assert.match(validateValue("OPENAI_API_KEY", "abc"), /sk-/);
  for (const ok of ["github_pat_abc", "ghp_abc", "gho_abc", "ghs_abc"]) assert.equal(validateValue("GITHUB_TOKEN", ok), null);
  assert.match(validateValue("GITHUB_TOKEN", "ghu_abc"), /github_pat_/);
  assert.equal(validateValue("CRON_SECRET", "x".repeat(32)), null);
  assert.match(validateValue("CRON_SECRET", "undefined"), /32/);
  assert.equal(validateValue("DEPLOY_HOOK_SECRET", "x".repeat(16)), null);
  assert.match(validateValue("DEPLOY_HOOK_SECRET", "x".repeat(15)), /16/);
  assert.equal(validateValue("SOME_OTHER_VAR", "anything"), null);
});

test("validateValue refuses empty values, inner whitespace and characters .env can't hold", () => {
  assert.match(validateValue("X", ""), /empty/);
  assert.match(validateValue("X", "a b"), /space/);
  assert.match(validateValue("X", "a\nb"), /space/);
  assert.match(validateValue("X", "a#b"), /#/);
  assert.match(validateValue("X", 'a"b'), /quote/);
});

test("validateValue messages never contain the value", () => {
  const secret = "sk-ant-" + "z".repeat(40) + " tail";
  for (const name of ["QUIVER_AGENT_KEY", "ANTHROPIC_API_KEY", "CRON_SECRET", "X"]) {
    const msg = validateValue(name, secret) ?? "";
    assert.ok(!msg.includes("zzzz"), `${name}: ${msg}`);
  }
});

test("writeEnvFile writes atomically with mode 600 and leaves no temp file", () => {
  const dir = tempDir();
  const file = join(dir, ".env");
  writeFileSync(file, "A=1\n", { mode: 0o644 });
  writeEnvFile(file, "A=1\nB=2\n");
  assert.equal(readFileSync(file, "utf8"), "A=1\nB=2\n");
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(readdirSync(dir), [".env"]);
});

test("writeEnvFile writes through a symlinked .env and keeps the link", { skip: process.platform === "win32" }, () => {
  const dir = tempDir();
  const target = join(dir, "real.env");
  const link = join(dir, ".env");
  writeFileSync(target, "A=1\n");
  symlinkSync(target, link);
  writeEnvFile(link, "A=2\n");
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.equal(readFileSync(target, "utf8"), "A=2\n");
});

test("withLock refuses while another run holds the lock, and releases it after", () => {
  const dir = tempDir();
  const file = join(dir, ".env");
  writeFileSync(`${file}.lock`, "123");
  assert.throws(() => withLock(file, () => assert.fail("ran under someone else's lock")), /Another set-secret/);
  const other = join(tempDir(), ".env");
  assert.equal(withLock(other, () => "done"), "done");
  assert.ok(!existsSync(`${other}.lock`));
});

test("the temp and lock file names are covered by the .gitignore rule for .env.*", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  for (const name of [".env.tmp-123", ".env.lock"]) {
    const res = spawnSync("git", ["check-ignore", "-q", name], { cwd: root });
    if (res.error) return; // git not available
    assert.equal(res.status, 0, `${name} is not ignored`);
  }
});

test("generateSecret makes 64 hex characters", () => {
  const a = generateSecret();
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, generateSecret());
});

test("parseArgs reads the name and flags, and rejects bad names", () => {
  assert.deepEqual(parseArgs(["QUIVER_AGENT_KEY", "--check"]), { name: "QUIVER_AGENT_KEY", check: true, generate: false, file: null });
  assert.throws(() => parseArgs([]), /Usage/);
  assert.throws(() => parseArgs(["lower-case"]), /name/);
  assert.throws(() => parseArgs(["A", "--nope"]), /Unknown option/);
});

test("checkKey reports Anthropic's answer without the response body", async () => {
  let seen;
  const fake = (status) => async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ error: { message: "secret-body" } }), { status });
  };
  const ok = await checkKey("ANTHROPIC_API_KEY", ANTHROPIC, fake(200));
  assert.deepEqual(ok, { ok: true, message: "Anthropic accepted the key." });
  assert.equal(seen.url, "https://api.anthropic.com/v1/models");
  assert.equal(seen.init.headers["x-api-key"], ANTHROPIC);
  const bad = await checkKey("ANTHROPIC_API_KEY", ANTHROPIC, fake(401));
  assert.equal(bad.ok, false);
  assert.match(bad.message, /^Anthropic rejected the key/);
  assert.ok(!bad.message.includes("secret-body"));
  const down = await checkKey("ANTHROPIC_API_KEY", ANTHROPIC, async () => { throw new Error("offline"); });
  assert.equal(down.ok, null);
});

test("checkKey skips the Quiver key and points to doctor", async () => {
  const res = await checkKey("QUIVER_AGENT_KEY", QUIVER, async () => assert.fail("no network"));
  assert.equal(res.ok, null);
  assert.match(res.message, /npm run doctor/);
});

test("the script reads stdin, writes .env and prints only the name and length", () => {
  const before = "QUIVER_MCP_URL=https://acme.quivergtm.dev/api/mcp\nQUIVER_AGENT_KEY=qvr_your_agent_key\nANTHROPIC_API_KEY=x\n";
  const res = run(["QUIVER_AGENT_KEY"], `  ${QUIVER}\n`, before);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout.trim(), `QUIVER_AGENT_KEY set (${QUIVER.length} chars, from stdin)`);
  assert.ok(!res.stdout.includes(QUIVER) && !res.stderr.includes(QUIVER));
  assert.equal(readFileSync(res.file, "utf8"), before.replace("qvr_your_agent_key", QUIVER));
  if (process.platform !== "win32") assert.equal(statSync(res.file).mode & 0o777, 0o600);
});

test("the script creates .env when it is missing", () => {
  const res = run(["ANTHROPIC_API_KEY"], ANTHROPIC);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(readFileSync(res.file, "utf8"), `ANTHROPIC_API_KEY=${ANTHROPIC}\n`);
});

test("the script refuses while another run holds the lock", () => {
  const dir = tempDir();
  const file = join(dir, ".env");
  writeFileSync(file, "A=1\n");
  writeFileSync(`${file}.lock`, "1");
  const res = spawnSync(process.execPath, [SCRIPT, "QUIVER_AGENT_KEY", "--file", file], { input: QUIVER, encoding: "utf8" });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /Another set-secret/);
  assert.ok(!res.stderr.includes(QUIVER));
  assert.equal(readFileSync(file, "utf8"), "A=1\n");
});

test("the script refuses a wrong prefix, leaves .env alone and never prints the value", () => {
  const res = run(["QUIVER_AGENT_KEY"], ANTHROPIC, "A=1\n");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /qvr_/);
  assert.ok(!res.stdout.includes(ANTHROPIC) && !res.stderr.includes(ANTHROPIC));
  assert.equal(readFileSync(res.file, "utf8"), "A=1\n");
});

test("the script refuses a value with a line break inside", () => {
  const res = run(["QUIVER_AGENT_KEY"], `${QUIVER}\n${QUIVER}\n`, "A=1\n");
  assert.equal(res.status, 1);
  assert.ok(!res.stderr.includes(QUIVER));
  assert.equal(readFileSync(res.file, "utf8"), "A=1\n");
});

test("--generate writes a 64-character secret without printing it", () => {
  const res = run(["CRON_SECRET", "--generate"], "", "A=1\n");
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout.trim(), "CRON_SECRET set (64 chars, from --generate)");
  const value = readFileSync(res.file, "utf8").match(/^CRON_SECRET=([0-9a-f]{64})$/m)?.[1];
  assert.ok(value);
  assert.ok(!res.stdout.includes(value));
});

test("--generate is refused for keys that come from a provider", () => {
  const res = run(["ANTHROPIC_API_KEY", "--generate"], "", "A=1\n");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /--generate/);
  assert.deepEqual(readdirSync(res.dir), [".env"]);
});

test("--check on the Quiver key writes it and says doctor checks it", () => {
  const res = run(["QUIVER_AGENT_KEY", "--check"], QUIVER, "");
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /QUIVER_AGENT_KEY set/);
  assert.match(res.stdout, /npm run doctor/);
  assert.ok(!res.stdout.includes(QUIVER));
});
