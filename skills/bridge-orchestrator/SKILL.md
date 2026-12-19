---
name: bridge-orchestrator
description: "Track worker identities, handoffs and saved-job status ONLY for explicitly requested managed Bridge work in Codex Desktop. bridge-plan owns Bridge assignments and bridge-execute owns dispatch, review and integration. Do not load for simple *-delegate CLI delegation or native subagents."
---

# Bridge Orchestrator

Use this skill ONLY when the user explicitly requests managed Bridge work (for example naming Bridge, `bridge-plan`, Bridge Direct/Queue, or a Bridge MCP tool). Ordinary delegation requests that do not name Bridge — or requests naming `opencode-delegate`, `codex-delegate`, `agy-delegate` or another `*-delegate` skill — stay simple and outside Bridge: use that standalone `*-delegate` skill directly without Bridge tools, locks, worktrees or receipts. Native agents also use their own coordination guidance. Keep Bridge worker status in the same Codex Desktop chat.

## Responsibility and handoffs

Use this skill only to assess, plan, supervise or review delegation through an explicitly
requested Bridge workflow. Ordinary direct code edits and simple standalone `*-delegate`
tasks do not use this coordination stack. Skills do not themselves authorize external dispatch.

Own Bridge coordination and worker identity throughout the current conversation. Use
`bridge-plan` to prepare or update Bridge assignments, `bridge-execute` to run an approved
Bridge plan, and `bridge-learn` only when Bridge incidents warrant investigation. These are stages
of one Bridge task, not separate coordinators. A status question needs the saved job lookup,
not a fresh planning cycle. See [coordination](../references/coordination.md) for
shared rules, optional personal skills and the DAG record.

## Decide and prepare

1. Confirm that the user explicitly requested Bridge. If the user asked for delegation without naming Bridge, leave this workflow immediately and run the simple standalone `*-delegate` skill directly.
2. Reuse accepted general delegation decisions. If the decision is unresolved, optional `multi-agent-balanced` supplies general policy; `bridge-plan` applies that policy to one Bridge assignment plan. Without that personal skill, use the packaged execution-ownership guidance. Never run both as separate planners. Keep tightly coupled, sensitive or shared-foundation work with the coordinator.
3. Load only the selected managed `bridge-delegate-*` guide (`bridge-delegate-opencode`, `bridge-delegate-codex` or `bridge-delegate-pi`) for the requested Bridge worker. Follow its real permissions, profile support, workspace ownership and cleanup rules.
4. Follow the user's active engineering workflow for software changes. Reuse approved decisions and meaningful verification. Do not activate a disabled framework (such as Superpowers or EGM) or require an optional personal skill merely because it is installed.
5. Build a concise brief for each Bridge worker with the goal, acceptance check, input revision, selected account profile, owned and forbidden paths, shared resources, required tools, commands and report format. A profile provides that CLI's own account and compatible user customizations. Do not silently change profiles, models, permissions or transports.
6. Before Bridge dispatch, put project-linked subtasks in the existing project DAG, even for one worker; truly standalone tasks need no DAG. Start dependent work only from inspected and accepted predecessor results. Parallel jobs need independent file scopes and shared resources.

## Track every worker

As soon as a Bridge tool returns a dispatch receipt, save the worker name, mode, selected profile, workspace and run or job ID in the current Codex Desktop conversation. Keep one identifier per worker plus a group identifier if available. For a queue, record the durable job ID.

When the user asks what happened, look up the saved identifier through the same Bridge tool and report the latest observed state and the worker's actual result. A dispatch receipt is not a completion report. If the Bridge reports interrupted, missing or recovery required, report that state and use its recovery procedure. Never redispatch just because a result was not immediately available.

## Review and finish

Inspect worker output, actual changed files, tests and permissions. The coordinator owns final review, dependency joins and integration. Preserve partial results and respect cancellation and cleanup. Report which profile and worker ran, their result, checks and any remaining verification. Do not claim completion from a worker's own success message.
