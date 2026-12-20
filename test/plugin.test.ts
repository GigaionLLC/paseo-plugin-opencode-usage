import assert from "node:assert/strict";
import { test } from "node:test";
import { describeFailure, readLimits, resolveOpencodeBin } from "../server/cli";
import { reportFromResponse } from "../server/report";

const WORKSPACE = { id: "org_TEST", name: "Personal", usageURL: "https://opencode.ai/console/org_TEST/activity/overview" };
const RESET = Date.parse("2027-01-01T00:00:00Z");

test("signed in, no Go, no budgets (the shape opencode returned 2026-12-20)", () => {
  const report = reportFromResponse({ location: { directory: "/home/u" }, data: { workspace: WORKSPACE, budgets: [] } });
  assert.equal(report.status, "available");
  if (report.status !== "available") return;
  assert.equal(report.planLabel, "Personal");
  assert.deepEqual(report.windows, []);
  assert.equal(report.balances, undefined);
  assert.deepEqual(
    report.details?.map((d) => [d.label, d.value]),
    [
      ["OpenCode Go", "Not subscribed"],
      ["Zen budget", "No cap set"],
      ["Zen credits", "Not reported by opencode (see Console)"],
      ["Check privacy settings", "opencode.ai/console → Settings → Privacy"],
    ],
  );
});

test("Go windows and Zen budgets map to windows and USD balances", () => {
  const report = reportFromResponse({
    data: {
      workspace: WORKSPACE,
      go: {
        rolling: { percent: 34.456, limited: false, resetsAt: RESET },
        weekly: { percent: 12, limited: false, resetsAt: RESET },
        monthly: { percent: 100, limited: true, resetsAt: RESET },
      },
      budgets: [
        { id: "b1", limit: 50, spent: 7.404, scope: "workspace", per: "month", coverage: "all", models: [], vendors: [], picked: false, shared: true, resetsAt: RESET },
        { id: "b2", limit: 10, spent: 9.5, scope: "member", per: "week", coverage: "all", models: [{ providerID: "opencode", modelID: "m", name: "M", spent: 9.5 }], vendors: [], picked: false, shared: false, resetsAt: RESET },
      ],
      futureField: { balance: 12.5 },
    },
  });
  assert.equal(report.status, "available");
  if (report.status !== "available") return;
  assert.deepEqual(
    report.windows.map((w) => [w.id, w.label, w.shortLabel, w.usedPct, w.remainingPct, w.resetsAt, w.tone]),
    [
      ["go-5h", "OpenCode Go (5-hour)", "5h", 34.5, 65.5, "2027-01-01T00:00:00.000Z", report.windows[0].tone],
      ["go-week", "OpenCode Go (weekly)", "wk", 12, 88, "2027-01-01T00:00:00.000Z", report.windows[1].tone],
      ["go-month", "OpenCode Go (monthly)", "mo", 100, 0, "2027-01-01T00:00:00.000Z", "danger"],
    ],
  );
  assert.equal(report.windows[0].durationSeconds, 18000);
  assert.deepEqual(
    report.balances?.map((b) => [b.label, b.used, b.limit, b.remaining, b.unit]),
    [
      ["Zen budget (monthly)", 7.4, 50, 42.6, "usd"],
      ["Zen budget (weekly, member)", 9.5, 10, 0.5, "usd"],
    ],
  );
  assert.deepEqual(report.details?.find((d) => d.id === "go-limited")?.value, "Rate-limited (mo)");
  assert.equal(report.details?.some((d) => d.value === "Not subscribed"), false);
  assert.equal(report.details?.some((d) => d.value === "No cap set"), false);
});

test("not signed in is no_quota with a how-to", () => {
  const report = reportFromResponse({ location: {}, data: null });
  assert.equal(report.status === "unavailable" && report.problem.kind, "no_quota");
});

test("an unexpected shape is an error, not a throw", () => {
  assert.equal(reportFromResponse({ data: { workspace: "x" } }).status, "error");
  assert.equal(reportFromResponse("nope").status, "error");
});

test("readLimits runs `opencode api GET <limits>` and parses JSON", async () => {
  const calls: string[][] = [];
  const raw = await readLimits("/bin/oc", async (bin, args) => {
    calls.push([bin, ...args]);
    return { stdout: JSON.stringify({ data: null }), stderr: "" };
  });
  assert.deepEqual(calls, [["/bin/oc", "api", "GET", "/api/experimental/usage/limits"]]);
  assert.deepEqual(raw, { data: null });
});

test("failures become short reasons", async () => {
  assert.match(describeFailure(Object.assign(new Error("spawn"), { code: "ENOENT" })), /not found/);
  assert.match(describeFailure({ stderr: "Error: Could not reach server at http://127.0.0.1:4096: ECONNREFUSED" }), /not running/);
  assert.match(describeFailure({ killed: true }), /in time/);
  await assert.rejects(readLimits("x", async () => ({ stdout: "not json", stderr: "" })), SyntaxError);
  assert.match(describeFailure(new SyntaxError("x")), /not JSON/);
});

test("binary resolution prefers OPENCODE_BIN", async () => {
  assert.equal(await resolveOpencodeBin({ OPENCODE_BIN: "/opt/oc" }), "/opt/oc");
  assert.ok((await resolveOpencodeBin({})).endsWith("opencode"));
});

test("a Go window just under its limit never reads as 100%", () => {
  const report = reportFromResponse({
    data: {
      workspace: WORKSPACE,
      go: {
        rolling: { percent: 99.6, limited: false, resetsAt: RESET },
        weekly: { percent: 97, limited: true, resetsAt: RESET },
        monthly: { percent: 100, limited: false, resetsAt: RESET },
      },
      budgets: [],
    },
  });
  assert.equal(report.status, "available");
  if (report.status !== "available") return;
  assert.deepEqual(report.windows.map((w) => [w.usedPct, w.remainingPct]), [[99.4, 0.6], [100, 0], [100, 0]]);
});
