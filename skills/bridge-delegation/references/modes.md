# Choose a delegation mode

Mode describes how work is arranged. Worker describes which CLI/provider executes it.
Choose these separately; a catalog of CLI Skills does not make every CLI a managed
Bridge worker.

Assess ownership before selecting a mode. Keep small/simple work direct when handoff
costs more. Retain work needing the full project context or tightly coupled decisions,
and sensitive/critical/high-impact implementation. Medium tasks and independent difficult
tasks can qualify for delegation if bounded, non-critical and verifiable without redoing
the work, and if useful work outweighs coordination costs. Difficulty alone neither
requires nor forbids a worker. The orchestrator implements/reviews the shared foundation,
integrates branch outputs and verifies the combined state before a dependent DAG stage.

| Mode | Good fit | Execution and review |
| --- | --- | --- |
| Direct | Small/simple work with costly handoff; coupled/full-context work; sensitive/critical/high-impact implementation | Orchestrator implements directly and owns integration. |
| Simple standalone delegate (default when Bridge is not named) | Ordinary delegation requests ("delegate to OpenCode/Codex/AGY", or naming `*-delegate`) | Use the locally installed `*-delegate` relay or `delegate_submit` directly in an approved workspace; no Bridge tools, locks, worktrees or receipts. |
| Bridge Direct (explicit Bridge request — wait now) | One bounded task (`run_opencode_agent`) or disjoint parallel deliverables (`validate_delegation_plan` + `run_opencode_parallel`) | Writers use isolated git worktrees, Scope Contracts and reviewed `previewReceipt` integration. |
| Bridge Queue (explicit Bridge request — background SQLite) | Long, background, or retryable jobs needing persisted SQLite state | Use `enqueue_opencode_job` and track with `list_opencode_jobs` / `get_opencode_job` / `cancel_opencode_job`. |

## Managed worker choices

- **OpenCode:** managed profiles and the common Bridge executor. Use
  [the OpenCode guide](../library/bridge-delegate-opencode/SKILL.md).
- **Codex:** optional external runner, explicitly enabled and model-allowlisted. Use
  [the Codex guide](../library/bridge-delegate-codex/SKILL.md).
- **Pi:** optional, explicitly accepted unsandboxed-worktree file-editing route. Use
  [the Pi guide](../library/bridge-delegate-pi/SKILL.md).

An Antigravity Desktop, Claude Code or Cursor MCP client coordinates Bridge work without being a
managed worker. Independent delegate Skills are separate routes.

## Independent worker choices

The bundle includes the original delegate workflows for agy, aider, claude, cline, codex,
commandcode, copilot, cursor, grok, kimi, muse, omp, opencode, pi, qoder, vibe, warp and
zcode, plus the delegate-setup and codex-background helpers. Load the selected entry from
[the catalog](catalog.md). These names identify packaged workflows, not proof that every
CLI/provider is available or verified on the user's platform.

## Continuation, permissions and integration

Related managed writer steps can use a retained worktree with an explicit delta brief.
`continueWorktree` preserves files, not prior model-session memory. Independent relays
have their own continuation semantics.

Bridge routes share ownership, scope validation, worktree handling, cancellation/recovery
and receipt-bound integration where applicable. These controls are not a complete OS
sandbox. Independent relays retain their own controls; keep them away from resources
owned by active Bridge writers.

The coordinator reviews actual code and check evidence in every mode. Never infer
correctness from a worker's report, or authorize commits/provider spending merely by
installing a Skill. Choose mode and worker based on the task and real capacity; make
speed/cost claims only from comparable measured results.
