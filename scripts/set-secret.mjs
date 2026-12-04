#!/usr/bin/env node
// npm run set-secret -- <VAR> [--generate] [--check]
//
// Puts one secret into .env without showing it: on the screen, in the shell history or in an
// AI agent's chat. The value comes from stdin when it is piped, else from the clipboard, else
// from a prompt that does not echo. For a variable with no known prefix, the prompt comes before
// the clipboard, because nothing can check that the clipboard holds the right value. Only
// "<VAR> set (<n> chars, from <source>)" is printed, never the value.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";

const DEFAULT_ENV_FILE = fileURLToPath(new URL("../.env", import.meta.url));
const MIN_CRON_SECRET_CHARS = 32;
// The agent accepts a deploy hook secret of 16+ characters; --generate makes 64.
const MIN_HOOK_SECRET_CHARS = 16;
const GENERATED = new Set(["CRON_SECRET", "DEPLOY_HOOK_SECRET"]);
const STDIN_WAIT_MS = 2000;
const CHECK_TIMEOUT_MS = 15000;

/** Known shapes. A variable not listed here gets no prefix check. */
const RULES = {
  QUIVER_AGENT_KEY: { prefixes: ["qvr_"], what: "a Quiver agent key" },
  ANTHROPIC_API_KEY: { prefixes: ["sk-ant-"], what: "an Anthropic API key" },
  OPENAI_API_KEY: { prefixes: ["sk-"], what: "an OpenAI API key" },
  GITHUB_TOKEN: { prefixes: ["github_pat_", "ghp_", "gho_", "ghs_"], what: "a GitHub token" },
  CRON_SECRET: { minLength: MIN_CRON_SECRET_CHARS },
  DEPLOY_HOOK_SECRET: { minLength: MIN_HOOK_SECRET_CHARS },
};

const USAGE = `Usage: npm run set-secret -- <VAR> [--generate] [--check]

  <VAR>        The variable to set in .env, such as QUIVER_AGENT_KEY.
  --generate   Make a random value (CRON_SECRET and DEPLOY_HOOK_SECRET only).
  --check      Test the key with its provider before saving it (ANTHROPIC_API_KEY).

The value is read from stdin when piped, else from the clipboard, else from a prompt.`;

export function parseArgs(argv) {
  const out = { name: null, check: false, generate: false, file: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") out.check = true;
    else if (arg === "--generate") out.generate = true;
    else if (arg === "--file") out.file = argv[++i] ?? null;
    else if (arg === "-h" || arg === "--help") throw new Error(USAGE);
    else if (arg.startsWith("-")) throw new Error(`Unknown option ${arg}.\n\n${USAGE}`);
    else if (out.name === null) out.name = arg;
    else throw new Error(`Give one variable at a time.\n\n${USAGE}`);
  }
  if (out.name === null) throw new Error(USAGE);
  if (!/^[A-Z_][A-Z0-9_]*$/.test(out.name)) {
    throw new Error(`"${out.name}" is not a variable name. Use capitals, digits and underscores, such as QUIVER_AGENT_KEY.`);
  }
  return out;
}

/** Returns null when the value is fine, else a message that never contains the value. */
export function validateValue(name, value) {
  if (value.length === 0) return `${name} is empty. Copy the value again and rerun.`;
  if (/\s/.test(value)) return `${name} has a space or line break inside it. Copy only the key and rerun.`;
  if (value.includes("#")) return `${name} contains "#", which .env reads as a comment. Check you copied the right value.`;
  if (/["'`]/.test(value)) return `${name} contains a quote mark. Copy only the key, without quotes.`;
  const rule = RULES[name];
  if (rule?.prefixes && !rule.prefixes.some((p) => value.startsWith(p))) {
    const starts = rule.prefixes.join(" or ");
    return `${name} should be ${rule.what}, which starts with ${starts}. The value you gave does not. Copy the key again and rerun.`;
  }
  if (rule?.minLength && value.length < rule.minLength) {
    return `${name} needs ${rule.minLength} or more characters (it has ${value.length}). Run: npm run set-secret -- ${name} --generate`;
  }
  return null;
}

/** Sets NAME=value in .env text: replaces each existing NAME= line, or appends one. */
export function upsertEnv(text, name, value) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`);
  let found = false;
  const lines = text.split("\n").map((raw) => {
    const cr = raw.endsWith("\r") ? "\r" : "";
    const body = cr ? raw.slice(0, -1) : raw;
    if (!pattern.test(body)) return raw;
    found = true;
    return line + cr;
  });
  if (found) return lines.join("\n");
  const sep = text.length === 0 || text.endsWith("\n") ? "" : eol;
  return `${text}${sep}${line}${eol}`;
}

/** The file to write: a symlinked .env is written through to its target, so the link stays. */
export function resolveTarget(file) {
  return existsSync(file) ? realpathSync(file) : file;
}

/**
 * Writes the file through a temp file and a rename. The file is readable by the owner only
 * (mode 600) on macOS and Linux; Windows ignores the mode. The temp file is named
 * `<name>.tmp-<pid>`, so `.env.tmp-<pid>` is covered by the `.env.*` rule in .gitignore.
 */
export function writeEnvFile(file, text) {
  const target = resolveTarget(file);
  const tmp = join(dirname(target), `${basename(target)}.tmp-${process.pid}`);
  try {
    writeFileSync(tmp, text, { mode: 0o600, flag: "wx" });
    chmodSync(tmp, 0o600);
    renameSync(tmp, target);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * Runs fn while holding `<file>.lock`, made with an exclusive create, so two runs can't both
 * read the old file and lose one write.
 */
export function withLock(file, fn) {
  const lock = `${resolveTarget(file)}.lock`;
  try {
    writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
  } catch (err) {
    if (err.code === "EEXIST") {
      throw new Error(`Another set-secret is writing ${basename(file)} (${basename(lock)} exists). If none is running, delete ${lock} and rerun.`);
    }
    throw err;
  }
  try {
    return fn();
  } finally {
    rmSync(lock, { force: true });
  }
}

export function generateSecret() {
  return randomBytes(32).toString("hex");
}

/**
 * A live check of the key. ok: true accepted, false rejected, null not checked.
 * Messages never include the response body.
 */
export async function checkKey(name, value, fetchImpl = fetch) {
  if (name === "QUIVER_AGENT_KEY") {
    return { ok: null, message: "The Quiver key is not checked here. npm run doctor checks it." };
  }
  if (name !== "ANTHROPIC_API_KEY") return { ok: null, message: `No live check for ${name}.` };
  try {
    const res = await fetchImpl("https://api.anthropic.com/v1/models", {
      headers: { "x-api-key": value, "anthropic-version": "2023-06-01" },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (res.ok) return { ok: true, message: "Anthropic accepted the key." };
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: "Anthropic rejected the key. Create a new key in the Anthropic Console and run this again." };
    }
    return { ok: null, message: `Could not check the key: Anthropic answered HTTP ${res.status}.` };
  } catch {
    return { ok: null, message: "Could not reach Anthropic to check the key." };
  }
}

/** Reads piped stdin. Returns "" when nothing arrives, so an agent's empty stdin falls through. */
function readStdin() {
  return new Promise((resolve) => {
    const chunks = [];
    let timer = setTimeout(() => finish(), STDIN_WAIT_MS);
    const finish = () => {
      clearTimeout(timer);
      process.stdin.removeAllListeners("data").removeAllListeners("end");
      process.stdin.pause();
      resolve(Buffer.concat(chunks).toString("utf8"));
    };
    process.stdin.on("data", (c) => {
      chunks.push(c);
      clearTimeout(timer);
      timer = setTimeout(finish, STDIN_WAIT_MS);
    });
    process.stdin.on("end", finish);
    process.stdin.on("error", finish);
  });
}

const CLIPBOARD_READERS = {
  darwin: [["pbpaste", []]],
  linux: [
    ["wl-paste", ["--no-newline"]],
    ["xclip", ["-o", "-selection", "clipboard"]],
  ],
  win32: [["powershell", ["-NoProfile", "-Command", "Get-Clipboard -Raw"]]],
};

/** { value } from the first clipboard tool that works, or { missing: [...tools tried] }. */
function readClipboard() {
  const readers = CLIPBOARD_READERS[process.platform] ?? [];
  for (const [cmd, args] of readers) {
    const res = spawnSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    if (res.error || res.status !== 0) continue;
    return { value: res.stdout, tool: cmd };
  }
  return { missing: readers.map(([cmd]) => cmd) };
}

function clearClipboard() {
  if (process.platform !== "darwin") return false;
  const res = spawnSync("pbcopy", [], { input: "", stdio: ["pipe", "ignore", "ignore"] });
  return !res.error && res.status === 0;
}

/** Asks for the value without echoing what is typed or pasted. */
function promptHidden(name) {
  return new Promise((resolve) => {
    let muted = false;
    const output = new Writable({
      write(chunk, _enc, cb) {
        if (!muted) process.stderr.write(chunk);
        cb();
      },
    });
    const rl = createInterface({ input: process.stdin, output, terminal: true });
    // Ctrl-C: close readline (which puts the terminal back as it was) and stop.
    rl.on("SIGINT", () => {
      rl.close();
      process.stderr.write("\nStopped. Nothing was changed.\n");
      process.exit(130);
    });
    rl.question(`Paste ${name} and press Enter (nothing will show): `, (answer) => {
      rl.close();
      process.stderr.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

/** Where the value comes from, in order: --generate, piped stdin, clipboard, hidden prompt. */
async function readValue(opts) {
  if (opts.generate) {
    if (!GENERATED.has(opts.name)) {
      throw new Error(`--generate works only for ${[...GENERATED].join(" and ")}. ${opts.name} comes from its provider.`);
    }
    return { value: generateSecret(), source: "generated" };
  }
  if (!process.stdin.isTTY) {
    const piped = await readStdin();
    if (piped.trim()) return { value: piped, source: "stdin" };
  }
  // Nothing can check a variable with no known prefix, so ask for it rather than trust
  // whatever is on the clipboard.
  if (process.stdin.isTTY && !RULES[opts.name]?.prefixes) {
    return { value: await promptHidden(opts.name), source: "prompt" };
  }
  const clip = readClipboard();
  if (clip.value !== undefined && clip.value.trim()) return { value: clip.value, source: "clipboard" };
  if (process.stdin.isTTY) {
    if (clip.missing) {
      const tools = clip.missing.length ? clip.missing.join(" or ") : "a clipboard tool";
      process.stderr.write(`Can't read the clipboard here (${tools} not found).\n`);
    }
    return { value: await promptHidden(opts.name), source: "prompt" };
  }
  const why = clip.missing
    ? `no clipboard tool was found (tried ${clip.missing.join(", ") || "none for this system"})`
    : "the clipboard is empty";
  throw new Error(
    `No value for ${opts.name}: nothing was piped in and ${why}.\n` +
      `Copy the key and rerun, pipe it in, or run this in your own terminal to paste it at a hidden prompt.`,
  );
}

const SOURCE_LABEL = { stdin: "stdin", clipboard: "clipboard", prompt: "prompt", generated: "--generate" };

export async function main(argv) {
  const opts = parseArgs(argv);
  const file = opts.file ?? DEFAULT_ENV_FILE;
  const { value: raw, source } = await readValue(opts);
  const value = raw.trim();
  const problem = validateValue(opts.name, value);
  if (problem) throw new Error(problem);

  let checkNote = null;
  if (opts.check) {
    const result = await checkKey(opts.name, value);
    if (result.ok === false) throw new Error(`${result.message} .env was not changed.`);
    checkNote = result.message;
  }

  withLock(file, () => {
    const before = existsSync(file) ? readFileSync(file, "utf8") : "";
    writeEnvFile(file, upsertEnv(before, opts.name, value));
  });
  // Cleared only once the value is safely in .env, so a failed write leaves it to retry.
  const cleared = source === "clipboard" && clearClipboard();
  process.stdout.write(`${opts.name} set (${value.length} chars, from ${SOURCE_LABEL[source]})\n`);
  if (checkNote) process.stdout.write(`${checkNote}\n`);
  if (cleared) process.stdout.write("Clipboard cleared.\n");
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main(process.argv.slice(2)).catch((err) => {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = 1;
  });
}
