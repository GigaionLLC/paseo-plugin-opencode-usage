import {
  toneFromUsedPct,
  unavailable,
  windowFromUsedPct,
  type UsageBalance,
  type UsageDetail,
  type UsageReport,
  type UsageWindow,
} from "@getpaseo/plugin/server/usage";
import { z } from "zod";

// UsageLimits.* from opencode's OpenAPI document (opencode.ai/docs/openapi.json). Loose objects:
// opencode may add fields (a credit balance, auto top-up) and this must keep working when it does.
const MeterSchema = z.looseObject({
  percent: z.number(),
  limited: z.boolean(),
  resetsAt: z.number(), // ms since the Unix epoch
});

const BudgetSchema = z.looseObject({
  id: z.string(),
  limit: z.number(),
  spent: z.number(),
  scope: z.string(),
  per: z.string(),
  models: z.array(z.looseObject({ name: z.string(), spent: z.number().optional() })).default([]),
  shared: z.boolean().optional(),
  resetsAt: z.number(),
});

const InfoSchema = z.looseObject({
  workspace: z.looseObject({ id: z.string(), name: z.string(), usageURL: z.string().optional() }),
  go: z
    .looseObject({ rolling: MeterSchema, weekly: MeterSchema, monthly: MeterSchema })
    .nullish(),
  budgets: z.array(BudgetSchema),
});

/** `opencode api` wraps the route's answer: `{ location, data }`, data null when not signed in. */
export const ResponseSchema = z.looseObject({ data: InfoSchema.nullable() });
export type Info = z.infer<typeof InfoSchema>;

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function iso(ms: number): string | null {
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
}

const GO_WINDOWS = [
  { key: "rolling", id: "go-5h", label: "OpenCode Go (5-hour)", shortLabel: "5h", durationSeconds: 5 * 3600 },
  { key: "weekly", id: "go-week", label: "OpenCode Go (weekly)", shortLabel: "wk", durationSeconds: 7 * 86400 },
  { key: "monthly", id: "go-month", label: "OpenCode Go (monthly)", shortLabel: "mo", durationSeconds: undefined },
] as const;

function perLabel(per: string): string {
  return { month: "monthly", week: "weekly", day: "daily" }[per] ?? per;
}

/** Map opencode's usage limits to a Paseo usage report. Exported for tests. */
export function toReport(info: Info): UsageReport {
  const windows: UsageWindow[] = [];
  const balances: UsageBalance[] = [];
  const details: UsageDetail[] = [];

  if (info.go) {
    for (const spec of GO_WINDOWS) {
      const meter = info.go[spec.key];
      // Paseo shows whole percents (Math.round): below the limit, never report a value that rounds to 100.
      const pct = meter.limited || meter.percent >= 100 ? 100 : Math.min(round(Math.max(0, meter.percent), 1), 99.4);
      const window = windowFromUsedPct({
        id: spec.id,
        label: spec.label,
        shortLabel: spec.shortLabel,
        summary: true,
        utilizationPct: pct,
        resetsAt: iso(meter.resetsAt),
        ...(spec.durationSeconds ? { durationSeconds: spec.durationSeconds } : {}),
        tone: meter.limited ? "danger" : toneFromUsedPct(pct),
      });
      windows.push({ ...window, remainingPct: round(Math.max(0, 100 - pct), 1) });
    }
    const limited = GO_WINDOWS.filter((spec) => info.go?.[spec.key].limited).map((spec) => spec.shortLabel);
    if (limited.length) {
      details.push({ id: "go-limited", label: "OpenCode Go", value: `Rate-limited (${limited.join(", ")})`, tone: "danger" });
    }
  } else {
    details.push({ id: "go", label: "OpenCode Go", value: "Not subscribed" });
  }

  if (info.budgets.length) {
    for (const budget of info.budgets) {
      const scope = budget.scope && budget.scope !== "workspace" ? `, ${budget.scope}` : "";
      const used = round(budget.spent, 2);
      const limit = round(budget.limit, 2);
      const pct = limit > 0 ? (used / limit) * 100 : null;
      balances.push({
        id: `zen-budget-${budget.id}`,
        label: `Zen budget (${perLabel(budget.per)}${scope})`,
        shortLabel: "zen",
        unit: "usd",
        limit,
        used,
        remaining: round(Math.max(0, limit - used), 2),
        resetsAt: iso(budget.resetsAt),
        tone: toneFromUsedPct(pct),
      });
    }
  } else {
    details.push({ id: "zen-cap", label: "Zen budget", value: "No cap set" });
  }

  // opencode does not report the credit balance or auto top-up yet; say so instead of guessing.
  details.push({ id: "zen-credits", label: "Zen credits", value: "Not reported by opencode (see Console)" });
  // opencode exposes no API for the Console privacy (training / retention) setting; point at it instead.
  details.push({ id: "privacy", label: "Check privacy settings", value: "opencode.ai/console → Settings → Privacy" });

  return {
    status: "available",
    planLabel: info.workspace.name,
    windows,
    ...(balances.length ? { balances } : {}),
    details,
  };
}

/** Parse `opencode api` output into a report. Exported for tests. */
export function reportFromResponse(raw: unknown): UsageReport {
  const parsed = ResponseSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", error: "Unexpected opencode usage response." };
  if (!parsed.data.data) {
    return unavailable({
      kind: "no_quota",
      detail: "opencode is not signed in to an OpenCode Console workspace (run /connect in opencode).",
    });
  }
  return toReport(parsed.data.data);
}
