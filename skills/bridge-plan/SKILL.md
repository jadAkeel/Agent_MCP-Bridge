---
name: bridge-plan
description: "Own the single assignment plan ONLY for explicitly requested managed Bridge work: direct fallback, Bridge Direct (single or parallel) or Bridge Queue (SQLite), dependencies, scopes/resources and acceptance. Reuse accepted general delegation decisions; do not plan simple standalone *-delegate CLI or native-agent work."
metadata:
  version: "1.0.0"
---

# Decide and divide

Input: the user's explicit Bridge request, relevant project state, constraints and actual available Bridge routes.
Output: selected Bridge path with rationale, bounded deliverables, real dependencies, ownership
and acceptance concerns. The coordinator owns the completed result.

## Responsibility and inputs

Own the managed Bridge assignment plan: apply accepted delegation decisions to the
supported Bridge mode, dependencies, ownership and acceptance. `bridge-orchestrator` owns
the conversation and worker identities; `bridge-execute` consumes the accepted plan.
Reuse existing coordination decisions instead of restarting the orchestrator on entry.
Use [coordination](../references/coordination.md) for the relationship with optional
`multi-agent-balanced` policy and the authoritative DAG record. General policy is
input, not another plan. Reuse an accepted route, project plan and ownership; refine
only missing Bridge assignments or assumptions that have actually changed. This
skill remains usable without personal coordination skills.

Read relevant instructions, current changes and real check commands once. Follow the
user's active engineering workflow; never activate disabled frameworks such as Superpowers or EGM.
Load only the selected managed `bridge-delegate-*` guide. Report missing required capabilities.
Plan one status record in the same Codex Desktop chat or its existing task
ledger: selected account profile, scope, workspace, transport, run or job ID and next review.
A dispatch receipt adds the actual identifier; never invent it during planning.

Use
the execution-ownership policy in [coordination](../references/coordination.md) before
choosing a Bridge mode. Small/simple work stays direct when delegation costs more; work needing
the whole-project context, tightly coupled decisions, and sensitive/critical/high-impact
implementation stays with the orchestrator. Medium tasks and independent difficult tasks
may qualify when bounded, non-critical and verifiable without repeating the work, with
benefit exceeding coordination costs. Difficulty and task count alone do not select a
mode. For managed Bridge work, use `get_opencode_bridge_status` before
first dispatch; refresh when state/configuration changes. Load transport details only
for the selected route, not every skill and reference on every job.

| Concern | Smallest useful Bridge path |
| --- | --- |
| Small/simple task, coupled/full-context work, or sensitive/critical/high-impact implementation | Orchestrator implements directly and owns the foundation and decisions |
| Bridge Direct (wait now): one eligible bounded task explicitly requested via Bridge | `run_opencode_agent` (isolated git worktree for writers) |
| Bridge Direct (wait now): multiple independent eligible tasks with disjoint resources | `validate_delegation_plan`, then `run_opencode_parallel` |
| Bridge Queue (background SQLite): long, background, or retryable batches explicitly requested via Bridge | `enqueue_opencode_job`, tracked with `list_opencode_jobs` / `get_opencode_job` / `cancel_opencode_job` |

Bridge execution uses only two modes — **Bridge Direct** (synchronous) and **Bridge Queue** (SQLite-backed asynchronous) — with managed OpenCode or explicitly enabled/allowlisted Codex (or explicitly accepted `unsandboxed-worktree` Pi for builder/debugger file edits). Load the selected `bridge-delegate-*` guide. No raw upstream relay runs beside bridge writers. A Claude or Antigravity MCP client is an orchestrator, not a managed worker.

Any delegation request that does NOT explicitly name Bridge — or that names an installed
standalone `*-delegate` skill (`opencode-delegate`, `codex-delegate`, `agy-delegate`, etc.) —
leaves this Bridge planning workflow immediately and uses that simple standalone `*-delegate`
skill directly (brief, relay or `delegate_submit`, and diff review). Do not promise or inject
Bridge locks, Scope Contracts, worktrees, health checks or integration receipts into standalone
delegation. Keep standalone workspaces disjoint from active Bridge writers.

Compare useful work with briefing, startup, repeated discovery, review and integration.
Group shared discovery; split coherent acceptance concerns. Do not create planner,
builder, reviewer and tester jobs for every small edit. Independent review is warranted
by risk or a required gate, not by a desire to fill available slots.

## DAG handoff

Classify the assignment using [coordination](../references/coordination.md) before
choosing sequential or parallel execution. Project-linked subtasks require the project
DAG even with one worker; truly standalone delegation needs only a brief/result record.

For project-linked work, record stable task IDs, predecessor edges, assigned worker/profile,
read/write/forbidden paths, shared resources, acceptance checks and review state. Include
an orchestrator-owned join for actual fan-in. Reuse the approved DAG and its task store;
when user/project rules require Beads, follow the installed `beads` skill and keep that
store authoritative. Do not create a second checklist with independent task statuses.
Do not create a DAG for a truly standalone assignment or duplicate an existing project DAG.

Record genuine predecessor file state. A dependency chain stays sequential. Schedule it
through supported calls; do not invent a `dependsOn` tool field. For related writers,
plan retained `continueWorktree` steps and one reviewed integration; no commit per step
is required. Explain the serial fallback when no subagents are used.

Own files AND databases, ports, caches, fixtures and generated outputs. File-disjoint
jobs can still conflict on resources. Shared manifests/lockfiles/schema/migrations and
bridge-designated serial paths have one serial owner. Start a dependent writer only
from the reviewed predecessor's actual files. Avoid readers racing relevant writers.

Write the compact [task/check contract](../references/contracts.md). Assign one executor
per check/input state before dispatch. Then hand the approved plan and pending work to
bridge-execute without repeating discovery. This skill grants no extra permissions.
