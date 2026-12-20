# OpenCode usage

Adds OpenCode to Paseo's Usage list. It shows your OpenCode Go 5-hour, weekly and monthly usage and the spending caps (budgets) of your OpenCode Console workspace, which covers Zen pay-as-you-go models.

## How it works

The plugin asks your local opencode server for its usage limits by running `opencode api GET /api/experimental/usage/limits`, the route opencode documents in its API reference. opencode signs in to OpenCode Console and calls opencode.ai itself, so the plugin never reads, stores or sends a credential.

## Setup

- Install opencode on the daemon machine and sign in to OpenCode Console in opencode (`/connect`).
- The opencode server must be running (its background service, or any `opencode serve`).
- The plugin finds the CLI at `$OPENCODE_BIN`, then `~/.opencode/bin/opencode`, then `opencode` on the PATH.
- Requires Paseo 0.21.6 or later.

## What it shows

- **OpenCode Go (5-hour), (weekly) and (monthly)**: percent used and reset time for each Go limit. A limit that opencode reports as rate-limited turns red. Without a Go subscription it shows "OpenCode Go: Not subscribed".
- **Zen budget**: each Console budget as dollars spent against its cap, with its period and reset time. With no budgets it shows "Zen budget: No cap set".
- **Plan label**: the name of your OpenCode Console workspace.
- **Check privacy settings**: where to find the Console privacy settings (Settings > Privacy), which control whether paid models that train on request data are blocked. opencode has no API that reports this setting, so the plugin cannot show whether it is on or off.

## Data and permissions

- Runs one local command, `opencode api`, and reads its JSON output. It writes nothing and starts no other process.
- It never handles a key or token. The only data it keeps is the path of the opencode CLI and a hash of the workspace id, to tell accounts apart.
- Usage is refreshed at most every 10 minutes, plus whenever you select Refresh.

## Limits

- opencode does not report your Zen credit balance or whether auto top-up is on, so the plugin shows "Zen credits: Not reported by opencode". Check them in OpenCode Console.
- The usage route is marked experimental by opencode and may change; if it does, the plugin shows an error until it is updated.
- One account: the Console workspace opencode is signed in to on the daemon machine.
