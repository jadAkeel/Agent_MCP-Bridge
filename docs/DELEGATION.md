# Simple delegation

Hand one task to another CLI agent, keep talking, and get a report when it finishes. The worker edits a workspace
you already have. There is no worktree, branch, DAG or Bridge job, and you do not need to learn the managed Bridge.

> Delegate this to Antigravity.
> Ask OpenCode to implement this with openai/<model>, high effort, in the background.
> Ask Codex to review lib/queue read-only.
> Continue the previous worker session and fix the failing test.

For parallel writers in isolated worktrees with locks and reviewed integration, use
[managed Bridge](USER_GUIDE.md) by name instead.

## Set up

1. Install and sign in to each worker CLI you want. Installing skills does neither.
2. Copy the skills: `node bin/install.js --dry-run`, then without `--dry-run`. This adds `delegate`,
   `codex-background` and the `*-delegate` workers. Skills you have customized are refused, not overwritten.
3. **Codex only**: run `node "<codex skills>/codex-background/scripts/bootstrap.mjs"` once and restart Codex. It backs up
   `config.toml` before adding its server. **Claude Code** needs no registration.

`node "<skills>/codex-background/scripts/delegate.mjs" --workers` lists what is installed and what each supports.

## What happens

```text
you -> orchestrator -> starts worker, gives you a run ID -> you keep talking
                              worker closes -> result saved -> host starts a turn
                              orchestrator collects once, reviews the diff, tells you
```

| | Codex | Claude Code |
| --- | --- | --- |
| Start | `delegate_submit` (MCP) | `delegate.mjs` as a background Bash task |
| Completion signal | Server runs `codex queue` for the same thread, once | Native background-task notification |
| Wakes an idle, open session | Yes | Yes |
| Session closed before completion | The worker is stopped when Codex closes the server | The worker is stopped with the task |
| Thread closed but Codex still running | Message waits until you reopen the thread | Not applicable |
| Model calls while waiting | None | None |
| Cost of the automatic report | One ordinary turn | One ordinary turn |

MCP log notifications are also sent, but Codex does not show them to the model, so nothing relies on them.
In `codex exec` use the blocking `delegate_run`: the server closes with the turn.
In `claude -p` and other unattended runs, Claude Code puts a time limit on background commands.

## Workers and options

An option the worker's relay lacks is refused before anything starts. Nothing is substituted.

| Worker | provider | model | effort | read-only | continue by ID |
| --- | --- | --- | --- | --- | --- |
| opencode | prefix of `provider/model` | required on a fresh run | yes (variant) | yes | yes |
| agy | no | yes | low, medium, high | partial: terminal only, edits are detected afterwards | yes |
| codex | no | yes | yes | yes | yes |
| claude | no | yes | yes | yes | yes |
| kimi | no | yes | no | no | yes |
| cline | yes | yes | no | yes | no |
| omp | yes | yes | yes | yes | yes |
| pi | yes | yes | no | yes | yes |
| commandcode, copilot, grok, muse | no | yes | yes | yes | yes |
| cursor | no | yes | no | yes | yes |
| aider | no | yes | no | dry run | no |
| qoder, warp | no | yes | no | no | yes |
| vibe, zcode | no | no | no | yes | yes |

Model names are the CLI's own; ask it (`agy models`, for example). Results report the model you *requested*. An actual
model appears only if the CLI's result names one. Claude workers report usage and cost; most others do not.

Codex example:

```json
{ "implementer": "opencode", "provider": "openai", "model": "<model>", "effort": "high",
  "workspace": "C:/work/app", "task": "Fix the failing parser test. Do not commit." }
```

Claude Code, or any shell:

```sh
node "<skills>/codex-background/scripts/delegate.mjs" --worker agy --model "<model>" --workspace . --brief ../brief.txt
```

## Reading a result

`adapterStatus: completed` means the CLI exited cleanly. It never means the task was done correctly.
`summary` holds the worker, requested options, session ID, times, exit code, `changedFiles`, usage and cost when
exposed, and `failure.kind`: `quota`, `authentication`, `timeout`, `cancelled`, `worker_unavailable`, `usage` or `failed`.
Quota and authentication are recognized from the CLI's error text, so read `failure.detail` too.
`dirtyBeforeRun` lists files that were already modified; the worker may have changed them as well.
The worker's raw `result.json` is kept unchanged.

## Safety

- One writer at a time per overlapping workspace. A second is refused unless you allow shared writes for disjoint files.
  Bridge jobs, relays started directly and your own editor are not covered.
- A run ID starts at most one worker, even after a failure or restart.
- Workers and their descendants are stopped on cancel, timeout or host exit. No service, watcher or retry loop remains.
- A worker's permissions are its CLI's own. Antigravity's read-only run can still edit files, so it counts as a writer;
  `summary.readOnlyViolation` reports changes seen in Git. An Antigravity write run asks for its Auto mode, which
  approves edits in the workspace and sandboxed commands for that run only.

## When something is wrong

| Symptom | Do this |
| --- | --- |
| `delegate_submit` missing in Codex | Run the bootstrap with `--check`, then restart Codex |
| `worker_unavailable` | The CLI is not on the PATH the host sees. Check `<cli> --version` in a new terminal, then restart the host |
| "already writing in" | Wait for the named run, or use read-only |
| Worker finished, no report in Codex | Ask it to collect uncollected runs. `delivery.json` in the run's state directory says why the wake-up failed |
| `recovery_required` | The host died mid-run. Inspect the workspace diff before running again |
| macOS | Background ownership supports Windows and Linux only. Run the worker's own `relay.mjs` as a background task |

## How this is tested

```sh
npm run test:delegation
node tests/host-delegation-e2e.mjs codex  <absolute codex executable>
node tests/host-delegation-e2e.mjs claude <absolute claude executable>
```

The first uses fixture workers. The other two drive the real host binary against a scripted local model, with no account
or inference. They last passed on Windows 11 with Codex 0.180.0-alpha.5 and Claude Code 2.1.354 on 23 December 2026.
Background details are in [BACKGROUND](BACKGROUND.md); server configuration is in the installed `codex-background` skill.
