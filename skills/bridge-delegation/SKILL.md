---
name: agent-mcp-bridge
description: "Choose and coordinate coding delegation: simple standalone *-delegate CLI skills by default, or explicitly requested Agent MCP Bridge (Bridge Direct or SQLite Bridge Queue) with isolated worktrees and reviewed integration."
license: ISC AND MIT
compatibility: Managed execution targets Windows + Codex + OpenCode 2.4.2 pure, Node.js >=22.13.0 and Git. V1 1.18.32 and V2 Gemini 2.2.2 are separate compatibility paths. Provider access requires explicit authorization. Independent delegates require their own CLIs and prerequisites.
metadata:
  version: "0.1.0-rc.2"
---

# Agent MCP Bridge: Flexible Delegation

Help the user choose how to delegate, carry out bounded work, and review the actual
result. Match the route to the task, available tools, dependencies and user-selected
models. The coordinator remains responsible for the outcome.

## Guide boundaries

This `agent-mcp-bridge` skill is the public product guide, stored in the source folder
`skills/bridge-delegation`. Its packaged library keeps four separate responsibilities:
`bridge-orchestrator` owns coordination and worker tracking, `bridge-plan` owns assignment
planning, `bridge-execute` owns execution and reviewed integration, and `bridge-learn`
owns incident investigation. Open only the stage needed for the current task.

Optional personal `multi-agent-balanced` guidance supplies general coordination policy;
these Bridge skills supply product-specific procedures. Reuse one plan, DAG and evidence
record rather than running both workflows independently. No personal skill, Superpowers
or other engineering framework is required by this package. Honor the user's active
workflow and disabled-framework choices. Personal skill paths and accounts are not
installed or changed by this guide.

Use these guides only while assessing or carrying out delegation and its review,
not as a mandatory workflow for ordinary direct edits. Before dispatch, project-linked
subtasks require the project DAG even for one worker; a truly standalone deliverable
uses a brief/result record without a DAG. Both require scoped work and result review.

## 1. Establish the available route

Inspect project instructions, relevant source, existing edits and actual check commands.
Use [setup](references/setup.md) if the local runtime or selected CLI is missing.
Marketplace Skill delivery supplies instructions and supporting material; local runtime
installation and provider sign-in are separate steps.

For managed work, discover the registered Bridge MCP tools and call
`get_opencode_bridge_status` before first dispatch. A healthy server does not establish
that a provider/model can perform a task. Preserve the user's provider, model, effort
and permissions. Confirm an unverified authorized route with one useful bounded task
before parallel dispatch.

## 2. Choose the smallest useful execution mode

First choose execution ownership. Keep small/simple tasks direct when handoff costs more.
The orchestrator retains work needing the whole-project context or tightly coupled
decisions, and sensitive/critical/high-impact implementation. It establishes the shared
foundation and owns branch integration and DAG stage transitions. Medium tasks and
independent difficult tasks can qualify when bounded, non-critical and verifiable without
repeating the work, with benefit exceeding handoff, synchronization and review costs.
Difficulty or a single task alone is not a reason to delegate. Release dependent work
only from the reviewed combined predecessor state.

Read the [mode guide](references/modes.md), then use
[Bridge planning](library/bridge-plan/SKILL.md) to define ownership and acceptance.

| Task shape | Route |
| --- | --- |
| Small/simple task with costly handoff, coupled/full-context work, or sensitive/critical/high-impact implementation | Orchestrator executes directly |
| Eligible delegation request that does NOT explicitly name Bridge (or names `*-delegate`) | The corresponding simple standalone `*-delegate` workflow (outside Bridge) |
| Explicit Bridge request where you wait for completion now (single or disjoint parallel tasks) | **Bridge Direct** (`run_opencode_agent` or `validate_delegation_plan` + `run_opencode_parallel`) |
| Explicit Bridge request needing background execution, durable SQLite state, or model retries | **Bridge Queue** (`enqueue_opencode_job` + `list_opencode_jobs` / `get_opencode_job`) |

Use the [delegate catalog](references/catalog.md) to load only the selected guide.
Ordinary delegation without naming Bridge defaults to the simple standalone `*-delegate`
skills (`opencode-delegate`, `codex-delegate`, `claude-delegate`, `agy-delegate`, etc.),
which run their own relays or `delegate_submit` directly without Bridge tools, locks,
worktrees or receipts. Managed Bridge routes run ONLY when the user explicitly names
Bridge. Keep their workspaces and resource ownership distinct.

## 3. Execute the agreed work

Follow [Bridge execution](library/bridge-execute/SKILL.md) for managed work. Give each
worker a compact brief with the goal, observable acceptance, relevant inputs, owned and
forbidden paths, shared resources, actual checks, stop conditions and report requirements.
Managed writers require an isolated worktree, explicit ownership and a write Scope
Contract. Use the registered tool schemas rather than inventing arguments.

For an independent route, follow its original guide using the separately installed
local Skill/scripts and a user-approved workspace. Reference files delivered by a
marketplace are not evidence that executable files exist on the user's disk. Ask for
missing prerequisites instead of constructing a local path to a remotely loaded file.

## 4. Review and integrate

Inspect the actual diff, untracked files and tests. A worker's report or zero exit is not
acceptance. Reuse matching check receipts; run missing behavioral checks in an authorized
environment. For Bridge worktrees, preview integration, inspect the patch, and apply with
the same contract and exact reviewed preview receipt. Independent routes use their own
review/landing procedure and do not acquire Bridge receipts.

Preserve unrelated edits and partial results. Follow supported cancellation/recovery
before takeover. Commits, pushes, publication, account changes and provider spending
require the user's applicable authorization. Never silently change model or permissions.

## 5. Report the result

State the selected mode and worker, changed behavior/files, actual checks, integration
state and remaining work. Use [Bridge learning](library/bridge-learn/SKILL.md) when a
completed or interrupted run provides useful evidence. Read
[compatibility](references/compatibility.md) before making support or performance claims.
