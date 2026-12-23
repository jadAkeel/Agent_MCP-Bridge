# Agent MCP Bridge

Agent MCP Bridge is a local Node.js server that lets Codex and Claude Code delegate coding tasks to OpenCode through the Model Context Protocol (MCP). It keeps concurrent edits in separate Git worktrees and stores job progress in SQLite.

Suppose one worker updates a parser while another writes tests. Each gets a list of files it can edit. The bridge checks their changes against those lists and lets the reviewer inspect each patch before it reaches the target branch.

[Quick start](#quick-start) · [Installation](#install) · [Integration guide](docs/USER_GUIDE.md#9-reviewing-and-integrating-changes) · [CI results](https://github.com/jadAkeel/Agent_MCP-Bridge/actions/workflows/ci.yml)

## Just want to delegate one task?

Ask Codex or Claude Code to "delegate this to Antigravity" or "ask OpenCode to implement this in the background".
The worker runs in your existing workspace, you keep talking, and the orchestrator reviews and reports when it
finishes. No worktree, queue or Bridge setup is involved. Start with [Simple delegation](docs/DELEGATION.md).

The rest of this page covers the managed Bridge, for isolated and parallel work.

## How a change moves through the bridge

1. **Set the scope.** The client names the files the worker can change, protected paths and the validation command. The [scope checks](lib/scope-contract.js) reject edits outside the contract.
2. **Run the task.** The [queue](lib/queue/store.js) records job state. Project locks coordinate overlapping work, and provider limits apply across clients. Each writer works in a [separate checkout](lib/worktrees.js).
3. **Review the patch.** A [dry run](lib/integration-preview.js) produces a patch and a single-use receipt. The reviewer can inspect the diff before approving it.
4. **Apply and validate.** The [integration step](lib/integration-apply.js) checks the receipt and rejects stale previews. Validation runs against the resulting changes.

For longer jobs, the [queue worker](#unattended-runs) supports retries, fallback models, provider pauses and optional automatic integration for eligible new files. See [batch controls](docs/USER_GUIDE.md#long-batches-in-the-queue) for the conditions.

Use trusted repositories. Read lists guide workers, while edit checks enforce the allowed paths. A Git worktree does not provide operating-system isolation. Review the [safety model](docs/USER_GUIDE.md#4-the-safety-model) before enabling workers.

## Requirements

- Node.js 22.13 or newer
- Git
- For the primary Windows + Codex path: OpenCode **2.4.2**, `--profile pure`, and an explicit native executable. Run that executable with `--version`; a shell shortcut or an installed Desktop update may select a different version. Provider sign-in and model availability are checked separately before a real job.
- Compatibility paths: OpenCode **1.18.32** remains supported; V2 Gemini remains pinned to **2.2.2** with its reviewed plugin package. The pure 2.4.2 target does not qualify newer binaries or plugins.
- One MCP client: Codex CLI, Claude Code, or explicitly selected Cursor or Antigravity Desktop (`antigravity` / `agy`). Multiple clients can coexist; one is enough. Desktop client acceptance is tracked separately from configuration support.

The default planner, builder, debugger, architect, reviewer and tester are configured for `opencode/muse-spark-1.3-contributor-free` in the pure profile. Signing in to Claude Code does not sign OpenCode in to a provider. Gemini is optional; it needs the Gemini setup profile and OpenCode provider sign-in.

That default is a profile setting, not proof of current model availability for your account.
Confirm the route before live work; any alternative model must be explicitly selected and
authorized. Health checks and a literal-response smoke do not qualify file-tool or writer integration behavior.

Python is no longer needed: the bridge reads its TOML entry itself (log.md B-176).

The installer targets Windows 11, Linux and macOS. Native verification status and
remaining platform limits are recorded in [CROSS-PLATFORM](docs/CROSS-PLATFORM.md);
a CI matrix definition alone is not a passing native check.

## Install

The source is available on GitHub. After installing Node, Git, a supported OpenCode version
and at least one supported client, obtain a source checkout and run the installer.
These commands work in PowerShell (Windows 11) or a terminal (Linux/macOS):

```powershell
git clone https://github.com/jadAkeel/Agent_MCP-Bridge.git
cd Agent_MCP-Bridge
node bin/install.js --interactive --client codex --profile pure --opencode-executable "C:/Tools/OpenCode/opencode.exe"
```

Replace the executable path with your native OpenCode 2.4.2 binary. Preview the same
selection with `--dry-run` instead of `--interactive`. The installer shows the exact
client/runtime/skill changes before approval; it does not sign in or run a model.
For the complete first-read, first-write and Queue walkthrough, start with
[Onboarding](docs/ONBOARDING.md#windows--codex--opencode-242-pure).

For a guided choice in a terminal, run `node bin/install.js` (or `--interactive`).
Choose orchestrator(s): Codex, Claude Code, Cursor, Antigravity (`antigravity` or `agy`), or a comma-separated combination;
then bridge workers/guides and any original independent delegate skills. Destinations
and changes are displayed before one installation approval. No login, model selection,
optional worker CLI installation or background-MCP bootstrap runs as an install side effect.
For unattended use, `--yes` uses explicit flags/defaults without questions:

```powershell
node bin/install.js --yes --client agy
node bin/install.js --yes --client cursor --standalone-delegates claude,cursor,pi
node bin/install.js --yes --client codex,agy --workers opencode,codex
```

OpenCode remains the required admission/runtime prerequisite. `--workers opencode,pi`
adds the Pi bridge guide and records the runner with safety `deny`. Enabling Pi requires
explicit acceptance with `--pi-safety unsandboxed-worktree` (or the chooser confirmation).
It has no OS sandbox, supports builder/debugger file edits only and needs its CLI/auth/exact
model allowlist separately. Pi does not support the legacy Light option. [Pi worker](docs/pi-worker.md).
Cursor-only setup needs no Codex/Claude CLI. Actual desktop/model-driven use remains a
separate smoke check.

This prepares lockfile dependencies, managed bridge registration, `bridge-orchestrator`, `bridge-plan`,
`bridge-execute`, `bridge-learn`, the selected supported bridge delegate guides, and by default `all`
standalone `*-delegate` skills (use `--standalone-delegates none` or a subset to override). Default bridge delegate:
OpenCode; choose `--delegates opencode,codex,pi` or `none`. Optional worker selection defaults
its matching guides unless explicitly overridden. Codex delegation still requires explicit
runner/model authorization. `--client codex|claude|both|cursor|all` or a client list selects clients. Use `--dry-run` for
a write-free preview. `--yes` authorizes only the displayed installation changes.

Standalone `*-delegate` skills are installed by default (`--standalone-delegates all`), or select a subset or `none` explicitly:

```powershell
node bin/install.js --yes
# Or select a subset or none (the client CLIs can be installed/authenticated later):
node bin/install.js --yes --standalone-delegates claude,cursor,kimi
node bin/install.js --yes --standalone-delegates none
node bin/skill-package.js --list
```

`all` adds 18 standalone CLI delegate skills plus `delegate-setup`, `codex-background` (background submission for
every worker) and the short [`delegate`](docs/DELEGATION.md) entry point. The vendored skills are pinned under MIT. Their relays run independently: they do **not** inherit
bridge locks, scope enforcement, worktrees or integration receipts. Setup copies files;
it does not configure a fleet, bootstrap another MCP server, install/authenticate these
CLIs or run a provider task. Read the selected skill's own platform/permission caveats.
Codex background use needs separate authorized `codex-background` setup. Existing differing
personal skills are refused, never silently replaced. [Selection and boundaries](docs/ONBOARDING.md#independent-original-delegate-skills).

Ordinary delegation requests that do **not** explicitly name Bridge default to the simple
standalone `*-delegate` workflow (`opencode-delegate`, `codex-delegate`, `agy-delegate`, etc.):
write a brief, run its relay (or `delegate_submit` via `codex-background`), and review the diff.
Managed Bridge (`bridge-*` skills and `run_opencode_agent` / `run_opencode_parallel` / Bridge queue)
is used **only** when the user explicitly requests Bridge by name. See the [upstream preservation policy](docs/DELEGATE-UPSTREAM.md).

The installer checks versions and local doctor/health, never reads sign-in credentials or
launches inference. It reports sign-in as unknown/needs-auth and requests a client restart.
Sign in through the normal client/provider flow. Live inference smoke is a separate action.
Custom homes, ownership/conflicts, backups and safe rollback are in
[ONBOARDING](docs/ONBOARDING.md#package-installation-windows-linux-and-macos).

The skills have separate responsibilities: `bridge-orchestrator` owns coordination and
worker status, `bridge-plan` owns assignments and the dependency DAG, `bridge-execute`
owns execution and reviewed integration, and `bridge-learn` handles meaningful incidents.
The marketplace `agent-mcp-bridge` entry is the public guide to those workflows.
Optional personal `multi-agent-balanced` supplies general policy, not a second plan;
`delegation-retrospective` can analyze the same incident evidence without another review.
Project-linked delegated subtasks use the documented project DAG even with one worker;
truly standalone assignments use a brief/result record without a DAG. Both require scope,
tracking and coordinator review. User/project instructions choose the authoritative tracker
(including Beads where required) and active engineering workflow. These guides apply to
delegation, not every direct edit. No Superpowers or other framework is required.

The installer includes the `bridge-orchestrator` skill in the selected host's skills folder,
alongside the managed planning and execution guides. It teaches Codex Desktop to choose a
worker, apply the runner-specific guidance, and keep each run or job ID available for follow-up.
The lower-level `npm run setup` remains available after dependencies are installed. It
checks prerequisites, previews its changes for approval, creates the isolated
runtime, registers the installed client (Codex, Claude Code, or both) with the real server hash, copies managed agents/skills, and runs
the doctor and health smoke. Re-running a completed setup changes nothing. Use
`npm run setup -- --yes` for non-interactive approval, `--dry-run` for a write-free preview, or
`--client codex|claude|both` to choose the clients instead of detecting them (`--skip-claude-code` still means Codex only).
The bridge's canonical MCP entry always lives in `~/.codex/config.toml`, even on a machine without Codex: the doctor, the smoke and `release:activate` read it, and the Claude Code entry is built from it. Defaults and the optional Gemini profile are in
[docs/REFERENCE.md](docs/REFERENCE.md#one-command-setup). The manual explanation of steps 3–8
remains in [docs/ONBOARDING.md](docs/ONBOARDING.md). Run `npm test` to verify the clone separately.
The `agent-mcp-bridge` bin entry is ready for a future `npx` release; this package is still private and unpublished.

## Quick start

1. Open Codex (or Claude Code) in your project, which must be a Git repository with at least one commit.
2. Setup installs the `bridge-orchestrator` skill and the managed planning/execution guides for the selected client. The bridge also sends its delegation workflow in the MCP handshake (log.md B-177). The optional Codex agent profile `principal-engineer-orchestrator` remains available in `codex/agents/`.
3. Run `npm run doctor -- --cwd <project>` from the Bridge folder. Check the registration,
   configured server/release, native OpenCode executable/version and integrity results.
4. After choosing an available model/account and explicitly authorizing a real job, ask:
   *"Use Bridge Direct to review README.md only, without edits, using the authorized model."*
   A healthy doctor or tool listing alone does not prove this provider-backed journey.

The public skills keep small/simple work direct when handoff costs more, and retain work
needing the full project context or tightly coupled decisions, plus sensitive/critical/
high-impact implementation, with the orchestrator. Medium tasks and independent difficult
tasks can qualify when bounded, non-critical and verifiable without repeating the work,
and when useful work outweighs coordination costs. Difficulty alone does not decide
delegation. For eligible
managed work, choose **Bridge Direct** to wait for one job or an independent parallel
batch, or **Bridge Queue** for durable background jobs, retries and later result lookup.
Both retain the applicable locks, scopes, writer worktrees and reviewed integration.
The orchestrator verifies combined predecessor output before starting dependent work.
Legacy `executionMode: "light"` and pipeline tools remain compatibility interfaces;
the normal tool catalogue exposes the 18 Direct/Queue tools.
The [delegate audit](docs/DELEGATE-AUDIT.md) records the pinned upstream review and limits.
Skills guide model decisions; they do not prove model adherence or create an OS sandbox.

## Marketplace Skill package

The English marketplace entrypoint combines mode selection, setup guidance and the
attributed delegate reference library. Build a local submission ZIP with
`npm run package:agensi`. The ZIP contains a root `SKILL.md`, complete references/scripts,
and ISC/MIT notices; it does not include the separate Bridge Node runtime or provider access.

See [packaging instructions](docs/AGENSI-PACKAGING.md),
[listing draft](docs/AGENSI-LISTING.md) and
[submission verification](docs/AGENSI-SUBMISSION-RESULTS-2026-10-18.md).
Marketplace approval and fresh-user/provider acceptance are tracked separately from
local package integrity.

## Daily commands

Run these from `<bridge-dir>`.

| Command | Purpose |
| --- | --- |
| `npm run doctor -- --cwd <project>` | Fast health check, no model call |
| `npm run smoke:live:health` | Start the bridge like the client does, without a model call |
| `npm run smoke:live` | The same, plus one tiny real job |
| `npm run smoke:live -- --read-file --model provider/model@variant --config <absolute-config.toml>` | One explicitly selected read-only job must read a fresh file fact; requires installed server/lib/release pins and preserves the fixture |
| `npm run smoke:live:health -- --require-pins --config <absolute-config.toml>` | Health check with candidate pin validation, no model call |
| `npm run gc` / `npm run gc:apply` | List or remove leftover worktrees and dead databases |
| `npm run tui` | Terminal dashboard for pipelines and jobs |
| `npm run incidents` | Summarize recurring warnings and errors from the operations log |
| `npm run issues` | Print the issue log: one line per job failure, rebuilt from the operations log |
| `npm run faults -- --prompt` | List the bridge's own faults (crashes, handlers that threw) as a task for your coding assistant |
| `npm run worker -- --repo <project> --status` | Show the unattended queue worker of a repository and its queue counts |
| `npm run release:activate -- --sync-clients` | Re-pin the `server.js` and plugin-manifest hashes and copy the Codex entry to Claude Code |
| `npm run release:activate` | Run the release gate, build, activate, and verify a new release in one step |
| `npm test` | Full self-test suite |
| `npm run test:packaging` | Skill integrity, installer selections, diagnostics and marketplace ZIP regression checks |
| `npm run package:agensi` | Build the English marketplace submission in a new `dist/agensi/` directory |
| `npm run test:smoke` / `npm run test:command-boundary` | Isolated fake-MCP smoke controls and native literal-argv boundaries; no provider inference |
| `npm run test:property` | Generated queue scheduling, retry, lock/lease ownership, and provider-wait checks (fast-check; also in `npm test`) |
| `npm run test:mutation` | Check provider-wait and scheduler tests against temporary code mutations in those modules (Stryker) |
| `npm run test:mutation:retry` | Check retry properties against scoped retry-policy mutations (Stryker; [evidence and limits](docs/RETRY-PROPERTY-MUTATION.md)) |
| `npm run test:mutation:locks` | Check lock conflict, release, expiry, and heartbeat assertions against scoped mutations (Stryker; [quality plan](docs/QUALITY-ROUND-2026-10-16.md)) |
| `npm run test:mutation:leases` | Check durable queue renewal, reacquisition, and wait-probe assertions against scoped mutations ([coverage](docs/QUEUE-LEASE-PROPERTIES.md)) |
| `npm run test:release` | Release gate: `npm test`, concurrency test, audit, health smoke; writes a receipt |

`npm test` runs the commands retained in `test:commands`, with eight syntax workers
and three suite workers (at most two of the four longest suites at once, leaving
capacity for medium and short checks). Timing-sensitive suites run alone after the parallel
suites finish. Each command has a 15-minute timeout; failures do not stop the
remaining checks. Logs, durations, timeout diagnostics and `report.json` are in
`.test-logs/`. The report includes setup, profile preparation, cleanup and whole-run
time. Runtime profiles and shared test TEMP live in a private directory outside
Git; profile copying uses a bounded pool, refuses links and excludes auth/account
files and credential environment values. Metadata checks do not need operator
OAuth. Generated credential files are scrubbed on success or failure before any
non-credential fixture is retained. The existing skip summary
still reports required and optional skips. The robustness harness uses its own
empty XDG configuration regardless of the caller's shell.

Property and mutation tools require development dependencies (`npm ci`). They run
local fixtures without an LLM or provider credentials. Mutation testing is a separate,
slower command with two workers; its score applies only to the selected modules.
See [property/mutation testing](docs/PROPERTY-MUTATION-TESTING.md) for replay commands,
reports and coverage limits, and [reliability coverage](docs/RELIABILITY-COVERAGE.md)
for the existing crash/recovery and cross-process checks.

When the log destination is writable and below its daily cap, errors are recorded in `<state-dir>/logs/bridge-YYYY-MM-DD.jsonl` (default `~/.codex/codex-opencode-mcp/logs/`), one redacted JSON line each with a readable `summary`: refused tool calls, failed agent runs, MCP validation errors, bridge crashes, and failures of `npm run setup`, `doctor`, `smoke:live`, `release:activate` and `test:release`. `npm run incidents` groups them, and job failures also appear in `<state-dir>/logs/issues.md`. URL passwords are redacted. Logging is best effort: when a bridge runtime incident cannot be persisted, one redacted `ops_log_write_failed` diagnostic with the incident goes to stderr per continuous failure episode, even with `CODEX_OPENCODE_LOG_LEVEL=off`. `CODEX_OPENCODE_OPS_LOG=off` intentionally disables persistence and this fallback.

## Background work and completion

[Choose a route and collect results](docs/BACKGROUND.md). Direct calls stay synchronous. Queue submissions and the OpenCode relay can signal completion to a connected MCP client. Installed worker guidance covers native command yielding, safe overlap and cleanup.

## Unattended runs

A bridge lives only as long as its MCP client, so a batch of hundreds of queued jobs used to need a client open for hours. `npm run worker -- --repo <project> --enqueue jobs.jsonl --env-from codex` runs the bridge's own queue for one repository without a client: write one `enqueue_opencode_job` input per line (each with an `idempotencyKey`), start the worker, add more jobs to it while it runs with `--add more-jobs.jsonl`, watch it with `list_opencode_jobs` or `--status`, and stop it with `--stop` (`--now` cancels the running jobs) or Ctrl+C; jobs a stopped worker leaves behind stay parked for the next worker until `--release` hands them to the clients; `--until-empty` exits when the queue is done. Retries, fallback models, pauses and auto-integration work as in a client ([USER_GUIDE section 8](docs/USER_GUIDE.md#unattended-runs-queue-worker), [REFERENCE](docs/REFERENCE.md#queue-worker-binqueue-workerjs)).

## Status

The primary candidate is Windows with Codex and OpenCode 2.4.2 pure. See [native verification](docs/PLATFORM-VERIFICATION.md) for dated results. Each candidate needs its own release checks.

The maintainer uses the bridge with Codex and Claude Code on Windows 11. The [CI matrix](https://github.com/jadAkeel/Agent_MCP-Bridge/actions/workflows/ci.yml) runs automated checks on Windows, Linux and macOS. Check individual jobs for the Node.js version you use.

The [18 November run](https://github.com/jadAkeel/Agent_MCP-Bridge/actions/runs/44406114614) passed eight of nine jobs. The Windows job on Node.js 24 reported an MCP request timeout during the robustness suite. Automated checks do not establish that a new user can complete setup with a live provider on every platform.

The [portable release test](tests/review-b037-portable-release.js) covers building a release from a fresh clone. See [onboarding](docs/ONBOARDING.md) for switching from a checkout to a pinned release.

## Documentation

- [docs/ONBOARDING.md](docs/ONBOARDING.md): a new operator's setup, from prerequisites to a first reviewed change, restarts and rollback.
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md): how it works, daily use, troubleshooting, releases.
- [docs/REFERENCE.md](docs/REFERENCE.md): Scope Contract rules, tool behavior, and every configuration variable.
- [docs/ORCHESTRATOR-DAG.md](docs/ORCHESTRATOR-DAG.md): Beads dependencies, verified joins, and standalone OpenCode Light.
- [log.md](log.md): every problem found in real use, with its cause and fix.
- [docs/archive/](docs/archive/): historical audits and design notes. They are not current.

## Layout

| Path | Contents |
| --- | --- |
| `server.js` | The MCP bridge |
| `bin/` | Operator tools: doctor, gc, smoke, release, TUI, end-to-end tests |
| `tests/` | Self-test suite and pipeline tests |
| `opencode/` | Managed OpenCode agent profiles (`agents/`), skills (`skills/`), and reviewed config and plugin manifest |
| `codex/` | Codex agent profiles (`agents/`, including `principal-engineer-orchestrator`), rules, and the example MCP entry |
| `claude/` | A copy of the Claude Code delegation rules |
| `docs/` | Onboarding, user guide, reference, and the archive |
| `log.md` | Problem log |

The bridge is a coordination boundary, not an operating-system sandbox. Do not point it at untrusted repositories.

## License

ISC; see [LICENSE](LICENSE).
