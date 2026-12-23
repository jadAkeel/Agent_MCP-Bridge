---
name: delegate
description: Hand one task to another CLI agent (OpenCode, Antigravity/agy, Codex, Claude Code, Kimi or any installed *-delegate worker) in an existing workspace, keep talking to the user, and report when it finishes. Use for "delegate this to X", "ask X to implement/review/investigate", "run it in the background and tell me", or "continue the previous worker session". No worktree, branch, DAG or Bridge job. Not for work the user asked for through Bridge by name, or small tasks to do inline.
license: ISC
---

# Delegate to a CLI worker

You stay the owner: write the brief, start one run, review what actually changed, report.

## 1. Settle the request

- **Worker and workspace**: the ones the user named. The worker edits that directory in place.
- **Model, provider, effort, access**: pass only what the user chose. Never substitute a model,
  account or permission. OpenCode needs a model on a fresh run; if none is known, ask.
  An option the worker lacks is refused with a reason: tell the user, do not work around it.
- **Read-only** for reviews and investigations. A worker without that mode is refused.
  Antigravity's is not a guarantee: its Edit tool can still write. Prefer another worker when nothing may change,
  or say so and check `readOnlyViolation` and the diff afterwards.
- **Brief**: self-contained. Goal, files or area, constraints, how to check it, what to report.
  Tell the worker not to commit, push or delegate further. The worker sees none of this chat.

Worker-specific details (permissions, models, briefs) are in its `<worker>-delegate` skill. Read it only when needed.

## 2. Start it

**Codex**: call `delegate_submit` with `implementer`, `workspace`, `task` and any of `model`,
`provider`, `effort`, `readOnly`, `session`. Tell the user the `runId`, then end the turn or do other work.
When the receipt says `resumes_this_thread`, completion starts a new turn here by itself.
If the tool is missing, follow the `codex-background` skill's setup.

**Claude Code**: run this with the Bash tool and `run_in_background: true`. Put a longer brief in a
file outside the repository and use `--brief <file>`.

```bash
node "<codex-background skill directory>/scripts/delegate.mjs" --worker opencode --model <provider/model> --workspace "<dir>" --task "<brief>"
```

The `codex-background` directory sits beside this skill's directory. `--workers` lists installed
workers and their options, `--help` the rest. The task's completion notification is the signal.

**Another host**: run the same command as that host's native background task. If it has none, run it in the foreground.

Never sleep, poll or read logs while waiting. Never start a second run because the first is quiet.
One writer per workspace: a second one is refused. Use `allowSharedWrites` / `--allow-shared-writes`
only when the files are disjoint. Do not edit the worker's files yourself meanwhile.

## 3. When it completes

1. Collect once: `delegate_result` with the `runId` (Codex), or read the background task's output (Claude Code).
2. `adapterStatus: completed` means the CLI exited cleanly, not that the task is done. Read the diff and
   rerun the relevant checks. `dirtyBeforeRun` files were already modified; the worker may have changed them too.
3. Tell the user: what changed, what you verified, what is unfinished. For a failure give
   `summary.failure` (quota, authentication, timeout, cancelled, worker_unavailable, usage) and do not retry on another model or account.
4. To fix or extend, start a new run with `session` set to the reported `sessionId` and a short delta brief.

Stop a run only when asked: `delegate_abort`, or stop the background task.
After an interruption, `delegate_result` without a `runId` (or `--uncollected`) lists runs nobody collected.
`recovery_required` means the owner died: inspect the workspace before deciding to run again.
