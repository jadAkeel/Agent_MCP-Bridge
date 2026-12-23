---
name: bridge-delegate-opencode
description: "Execute bounded Bridge Direct or Bridge Queue tasks with managed OpenCode ONLY when the user explicitly requests Agent MCP Bridge. Use after bridge-plan selects OpenCode; do not use for ordinary OpenCode delegation (use opencode-delegate instead)."
license: MIT
metadata:
  version: "1.0.0"
---

# Managed OpenCode Bridge delegate

Adapted from the reviewed delegate-skills brief/report workflow. Use the registered
`run_opencode_agent` (Bridge Direct) or `enqueue_opencode_job` (Bridge Queue) MCP tool;
do not launch relay.mjs.
The primary candidate is Windows + Codex + native OpenCode 2.4.2 pure, with managed
profiles and permissions. V1 1.18.32 and V2 Gemini 2.2.2 are separate compatibility
paths. Check the configured executable/version; qualification does not transfer to a
new binary, plugin profile or provider merely because it is installed.

Provide one task: goal/observable acceptance, input/predecessor decisions, owned files,
forbidden paths, invariants/resources, actual check commands with executor, stop/report
conditions. No whole conversation or inherited-memory assumption. A writer uses builder
or debugger, `write:true`, locks, allowedEdits, write Scope Contract and isolated worktree.
Read-only jobs use a managed reader and read scope. Preserve configured model and variant;
an explicit requirement must be authorized/allowlisted. Never add `--auto` or bypass flags.

Follow [coordination](../references/coordination.md) and
[verification](../references/verification.md). One sequential task at a time. For related
follow-ups use `continueWorktree` with a delta brief: this preserves files, not session
memory. The bridge does not resume the last global agent session.

Bridge Direct keeps the MCP request pending. Bridge Queue returns a job ID; save it and
inspect its result on a later turn without redispatching. Cancellation/disconnect uses the owned process supervisor;
confirm termination/quarantine before takeover. Fetch the exact Run id using
`get_opencode_job`, inspect preserved partial work and actual failure/permission/model
evidence; an exit zero alone is not success. Review source/tests and real check receipts.
Preview retained integration, inspect the patch and apply only with the exact reviewed
previewReceipt. Required combined checks remain pending until run. No automatic commits.
