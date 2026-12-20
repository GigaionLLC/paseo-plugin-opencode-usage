import { access, constants } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { execCommand } from "@getpaseo/plugin/server";

/** The local opencode server route that reports Go and Console usage (opencode docs: build/api). */
export const LIMITS_PATH = "/api/experimental/usage/limits";
const TIMEOUT_MS = 20_000;

/**
 * Find the opencode CLI: `$OPENCODE_BIN`, then the installer's default `~/.opencode/bin/opencode`
 * (not on the Paseo daemon's PATH by default), then `opencode` on the PATH.
 */
export async function resolveOpencodeBin(env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const fromEnv = env.OPENCODE_BIN?.trim();
  if (fromEnv) return fromEnv;
  const installed = join(homedir(), ".opencode", "bin", "opencode");
  try {
    await access(installed, constants.X_OK);
    return installed;
  } catch {
    return "opencode";
  }
}

export type Runner = (bin: string, args: string[]) => Promise<{ stdout: string; stderr: string }>;

export const defaultRunner: Runner = (bin, args) =>
  execCommand(bin, args, { timeout: TIMEOUT_MS, maxBuffer: 1024 * 1024 });

/**
 * Ask the running opencode server for usage limits through `opencode api`. opencode owns the login
 * and the calls to opencode.ai, so this plugin never reads or sends a credential.
 */
export async function readLimits(bin: string, run: Runner = defaultRunner): Promise<unknown> {
  const { stdout } = await run(bin, ["api", "GET", LIMITS_PATH]);
  return JSON.parse(stdout);
}

/** A short, credential-free reason from a failed `opencode api` call. */
export function describeFailure(error: unknown): string {
  const err = error as { code?: unknown; stderr?: unknown; message?: unknown; killed?: unknown; signal?: unknown };
  if (err?.code === "ENOENT") return "The opencode CLI was not found (set OPENCODE_BIN).";
  if (err?.killed || err?.signal === "SIGTERM") return "opencode did not answer in time.";
  const text = typeof err?.stderr === "string" && err.stderr ? err.stderr : String(err?.message ?? "");
  if (/could not reach server|ECONNREFUSED/i.test(text)) return "The opencode server is not running.";
  if (error instanceof SyntaxError) return "opencode returned output that is not JSON.";
  const first = text.split("\n").find((line) => line.trim()) ?? "unknown error";
  return `opencode api failed: ${first.trim().slice(0, 160)}`;
}
