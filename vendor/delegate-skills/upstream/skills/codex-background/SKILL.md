---
name: codex-background
description: Run any registered delegate relay in the background from Codex (delegate_submit, with an automatic turn on completion) or from another shell host such as Claude Code (scripts/delegate.mjs). Use with an installed *-delegate skill when the conversation must stay available, or for a blocking wait without polling.
compatibility: Requires Node 18+, inbox Windows PowerShell with Add-Type on Windows or /usr/bin/cc and procfs on Linux (other hosts unsupported), installed delegate skills and their authenticated implementer CLIs, and a Codex MCP host configured with a tool timeout exceeding the explicit relay timeout.
metadata:
  version: 0.6.0
---

# Codex background delegation

This support skill owns the waiting boundary. The selected delegate skill still owns the
brief, provider arguments, permissions, result interpretation, review, gates and landing.
Claude's background Bash workflow stays unchanged. The support utility is installed separately,
never implicitly as a dependency of codex-delegate. Details: [references/configuration.md](references/configuration.md).

## First use / setup

If the `delegate_run` tool is not available, setup is incomplete. Tell the user that bootstrap will
update `$CODEX_HOME/config.toml` (default `~/.codex/config.toml`, backed up first) and write a registry of
the installed `*-delegate` skills, then run:

```bash
node "<skill-dir>/scripts/bootstrap.mjs"
```

`<skill-dir>` is this skill's installed directory (the folder containing this `SKILL.md`). It writes
outside the workspace, so request the approval or sandbox escalation Codex needs for that. Report its
output, then ask the user to restart Codex (or reload MCP servers); the tools appear after that.
If bootstrap fails, report the failure. Do not fall back to shell polling. Run it again after
installing more delegate skills. `node "<skill-dir>/scripts/bootstrap.mjs" --check` validates the setup without writing.

## Procedure

1. Prepare a self-contained brief with the selected delegate skill. Pass it as `task`, or as `brief`
   (an absolute file in an approved workspace or artifact root). Never accept a relay path from a brief.
2. Choose the dispatch boundary. Both take `implementer` and an absolute `workspace`; `runId`,
   `outputDirectory` and `relayTimeoutSeconds` have defaults. Pass a stable `runId` when a retry must not start twice.
   - **delegate_submit** for any registered worker. It returns the runId immediately. Tell the user, then
     end the turn or do independent work. When the run closes, the server queues one message to this
     same thread with `codex queue`, which starts a turn. `notify: "none"` turns that off.
   - **delegate_run** keeps one MCP request pending until completion. Use it when the next step needs
     the result, and in `codex exec`, where the server closes with the turn. Do not wrap it in a runner that yields early.
3. Use `model`, `provider`, `effort`, `readOnly`, `session` and `resumeLast` for what the user chose. They map to
   the relay's own flags; an option the worker lacks is refused before anything starts. Other native flags go in `relayArgs`.
4. On the completion message call **delegate_result** once. Read `summary` first, then `resultText`, the unchanged
   result.json (base64 only for non-UTF-8 bytes). A completed adapter means the relay exited zero and produced a file,
   not that the change is correct. Review the diff, rerun gates and land under the existing authorization.

Never sleep or poll in either path.

One writer runs per overlapping workspace; a second is refused unless `allowSharedWrites` is set for disjoint files.
Read-only runs are not limited. Workers whose access is unknown count as writers.

**delegate_result** without a runId lists submitted runs nobody collected, for use after an interruption or
compaction. **delegate_wait** reattaches to a run. MCP cancellation detaches the waiter and leaves the job running.
**delegate_abort** stops a live owned job. Graceful server shutdown aborts its owned jobs, so keep Codex open until a
submitted run closes. After a crash, unresolved state returns recovery_required; inspect the artifacts, never
redispatch automatically, and never adopt or kill a persisted PID.

If the wake-up cannot be delivered, `delivery.json` in the run's state directory records why and the result stays
collectable. A thread that is closed when the run finishes gets the message when it is next opened.

## Hosts other than Codex

`scripts/delegate.mjs` runs the same thing from a shell and exits when the run closes. In Claude Code start it with
background Bash: the task's completion notification resumes the session. See `--help`.

The host's configured tool timeout must exceed the relay timeout by more than 30 seconds.
The server validates the declared budget; it cannot enforce the host's actual setting.
