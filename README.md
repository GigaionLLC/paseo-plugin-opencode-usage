# OpenCode usage for Paseo

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Paseo](https://img.shields.io/badge/Paseo-%E2%89%A5%200.21.6-informational)
![Runtime](https://img.shields.io/badge/runtime-server--only-lightgrey)

A [Paseo](https://paseo.sh) plugin that adds **OpenCode** to Paseo's **Usage** list: your **OpenCode Go** 5-hour, weekly and monthly limits, and the spending caps (**budgets**) of your OpenCode Console workspace, which apply to **Zen** pay-as-you-go models.

> **Status: internal testing, not in the Paseo plugin registry.** Tested live only with a signed-in Console workspace that has
> no OpenCode Go subscription and no budgets. The Go windows and budget bars are built from opencode's API schema and covered
> by unit tests, but have not been seen with real Go or budget data yet.
>
> **Plan:** this plugin will not be listed in the registry. Paseo already ships a built-in "OpenCode Go" usage source
> (`plugins/opencode-go-usage-source` in [getpaseo/paseo](https://github.com/getpaseo/paseo)), and a plugin cannot replace or hide
> it. Once tested with Go and a budget, the parts the built-in lacks (Console budgets, the credits note, the privacy row) are meant
> to be proposed upstream to that source, starting with a GitHub Discussion as Paseo's contributing guide asks.

<p align="center">
  <img src="assets/screenshots/1-no-go-no-budget.png" alt="The OpenCode card in Paseo's Usage list: workspace Personal, OpenCode Go Not subscribed, Zen budget No cap set, Zen credits Not reported by opencode (see Console), Check privacy settings opencode.ai/console → Settings → Privacy" width="720">
  <br><sub>Real screenshot from the Paseo app, 2026-12-20 (v0.1.1): signed in, no OpenCode Go subscription, no Zen budget.</sub>
</p>

## What it shows

| Item | When | Shown as |
|---|---|---|
| **OpenCode Go (5-hour)**, **(weekly)**, **(monthly)** | You have an OpenCode Go subscription | % used, reset time; red when opencode reports the limit as rate-limited |
| **OpenCode Go: Not subscribed** | No Go subscription | a text row |
| **Zen budget** | A Console budget is set | $ spent / $ cap, per period, with reset time |
| **Zen budget: No cap set** | No budgets | a text row |
| **Zen credits: Not reported by opencode** | Always, for now | a text row: opencode does not expose the balance or auto top-up yet |
| **Check privacy settings** | Always | a text row: where to check that models training on your data are blocked (opencode has no API for this setting) |
| Plan label | Always | the Console workspace name |

## Screenshots by situation

Every image here is a real screenshot of the plugin in the Paseo app, taken in the account state described. Situations not captured yet have no image.

| # | Situation | Account state when taken | Screenshot |
|---|---|---|---|
| 1 | Signed in, no Go, no Zen budget | Console workspace signed in; no OpenCode Go; no budgets; $0 Zen credits; auto top-up off (the last two are not visible to the plugin) | [1-no-go-no-budget.png](assets/screenshots/1-no-go-no-budget.png) (2026-12-20, v0.1.1) |
| 2 | OpenCode Go subscribed, under its limits | | not captured yet |
| 3 | OpenCode Go rate-limited (a window at 100%) | | not captured yet |
| 4 | Zen budget set, no Go | | not captured yet |
| 5 | OpenCode Go and a Zen budget | | not captured yet |
| 6 | Not signed in to OpenCode Console | | not captured yet |
| 7 | opencode server not running | | not captured yet |

## How it works

```mermaid
flowchart LR
    A["Paseo app<br/>Usage list"] -->|lists usage| B["Paseo daemon"]
    B -->|discover / fetch| C["opencode-usage<br/>(server plugin)"]
    C -->|"opencode api GET<br/>/api/experimental/usage/limits"| D["local opencode server"]
    D -->|signed-in Console session| E["opencode.ai<br/>Go usage + budgets"]
```

The plugin runs one command, `opencode api GET /api/experimental/usage/limits`, a route documented in [opencode's API reference](https://opencode.ai/docs/build/api). opencode answers with your workspace, your Go meters (`rolling`, `weekly`, `monthly`: `percent`, `limited`, `resetsAt`) and your budgets (`limit`, `spent`, `per`, `scope`, `resetsAt`). The plugin maps them to Paseo's usage format. Results are cached for 10 minutes; **Refresh** reads them again.

## Install

You need Paseo **0.21.6 or later**, plugins enabled on the daemon, and opencode installed and signed in to OpenCode Console (`/connect`) on the daemon machine, with its server running.

```bash
paseo plugin install github:GigaionLLC/paseo-plugin-opencode-usage
paseo plugin ls          # opencode-usage should be "running"
paseo usage --json       # the "opencode-usage" report
```

If opencode is not at `~/.opencode/bin/opencode` or on the daemon's PATH, set `OPENCODE_BIN` for the daemon.

## Security and privacy

- **No credentials.** The plugin never reads a key or token: opencode does the sign-in and talks to opencode.ai.
- **One read-only command.** It runs `opencode api GET …` and parses its JSON. It writes nothing.
- **Stored by Paseo:** only the CLI path and a hash of the workspace id.

Paseo plugins are trusted, unsandboxed code on the daemon. The source is three small files: [`index.server.ts`](index.server.ts) and [`server/`](server/).

## States

| You see | Meaning |
|---|---|
| Available | Usage was read. |
| No quota: "not signed in to an OpenCode Console workspace" | Run `/connect` in opencode and sign in to Console. |
| No quota: "The opencode server is not running" | Start opencode's background service or `opencode serve`. |
| No quota: "The opencode CLI was not found" | Install opencode, or set `OPENCODE_BIN`. |
| Error: "Unexpected opencode usage response" | opencode changed the experimental route; update the plugin. |

## Limits

- **Credits and auto top-up are not shown.** opencode's usage route does not include the Zen credit balance or the auto top-up setting. When it does, the plugin can show them.
- The route is experimental in opencode and may change.
- `paseo usage` (the table) prints only meters and dollar amounts, so with no Go subscription and no budgets its row shows `-`; `paseo usage --json` and the app show the text rows.

## Develop

```bash
git clone https://github.com/GigaionLLC/paseo-plugin-opencode-usage.git
cd paseo-plugin-opencode-usage
npm install
npm run typecheck
npm test                                   # no network, no opencode needed
paseo plugin install "$PWD"
paseo plugin reload opencode-usage
paseo plugin logs opencode-usage
```

| Path | What it is |
|---|---|
| `index.server.ts` | Registers the usage source: discovery and fetch |
| `server/cli.ts` | Finds the opencode CLI and runs `opencode api` |
| `server/report.ts` | Validates opencode's response and maps it to a Paseo usage report |
| `test/plugin.test.ts` | Mapping, error and CLI tests with a fake runner |
| `assets/screenshots/` | Real screenshots, one per situation (see above) |

## License

[MIT](LICENSE) © Gigaion, LLC
