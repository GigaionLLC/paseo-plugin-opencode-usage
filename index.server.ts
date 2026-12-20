import type { PluginServerContext } from "@getpaseo/plugin/server";
import { hashAccountKey, unavailable, type UsageAccount, type UsageReport, type UsageScope } from "@getpaseo/plugin/server/usage";
import { z } from "zod";
import { describeFailure, readLimits, resolveOpencodeBin } from "./server/cli";
import { ResponseSchema, reportFromResponse } from "./server/report";

/** Paseo's built-in OpenCode provider. */
const PROVIDER_ID = "opencode";

/** What Paseo stores for an account: which CLI to ask. No credential. */
const AccountInput = z.object({ bin: z.string().min(1) });

async function read(bin: string): Promise<{ raw?: unknown; report: UsageReport }> {
  try {
    const raw = await readLimits(bin);
    return { raw, report: reportFromResponse(raw) };
  } catch (error) {
    return { report: unavailable({ kind: "no_quota", detail: describeFailure(error) }) };
  }
}

async function discover(scope: UsageScope): Promise<UsageAccount[]> {
  if (scope.kind === "session" && scope.provider !== PROVIDER_ID) return [];
  const bin = await resolveOpencodeBin(scope.kind === "session" ? { ...process.env, ...scope.env } : process.env);
  const { raw, report } = await read(bin);
  const parsed = ResponseSchema.safeParse(raw);
  const workspace = parsed.success ? parsed.data.data?.workspace : undefined;
  return [
    {
      // The Console workspace id is stable; with no workspace there is one local account.
      key: workspace ? hashAccountKey(workspace.id) : "opencode-local",
      label: workspace?.name ?? "OpenCode",
      harness: "OpenCode",
      provider: PROVIDER_ID,
      input: { bin },
      report,
    },
  ];
}

export default function contribute(server: PluginServerContext) {
  // Paseo removes registrations itself when the plugin stops.
  server.registerUsageSource({
    id: "opencode-usage",
    label: "OpenCode",
    providers: [PROVIDER_ID],
    input: AccountInput,
    cacheTtlMs: 10 * 60_000,
    discover,
    async fetch(rawInput) {
      const input = AccountInput.parse(rawInput);
      return (await read(input.bin)).report;
    },
  });
  return () => {};
}
