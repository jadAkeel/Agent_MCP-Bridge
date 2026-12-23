# Background work and completion

The [shared policy](../skills/references/background.md) is installed with selected worker and coordination skills. The installer preserves provider selections and does not enable an extra service. For direct sessions, include the policy in your host's global instructions if desired. Existing local changes are protected by the setup inventory. Update with the same client and skill selection after checking the dry run. Preserve customized folders before reconciling conflicts.

| Route | Start and retain | Collect | Cancel |
| --- | --- | --- | --- |
| Native shell | Long independent commands can yield a session ID or use OpenCode shell `background: true` when supported | Use the host event or wait on the ID, then check exit and artifacts | Stop only the owned session |
| Native worker | Use the host's own task handle | Review its completion message and diff | Use host interrupt |
| Bridge Direct | Keep the one request pending, including parallel mode | Response or retained Run ID. Progress is scoped to the active request | Client request cancellation |
| Bridge Queue | Submit once with a stable idempotency key, keep repository and job ID | On a signal, call `get_opencode_job` with cwd and jobId. Check retry lineage, validation and evidence | `cancel_opencode_job`, then verify terminal state |
| Standalone worker from Codex | `delegate_submit` once, retain runId and live server | The server resumes the thread with `codex queue`; then `delegate_result` once. Review actual outputs | `delegate_abort` for live owned work |
| Standalone worker from Claude Code | `delegate.mjs` as a background Bash task | The task notification resumes the session; read its output once | Stop the background task |

## Connected clients

Servers use MCP logging notifications (`notifications/message`). Set the minimum level to info for all outcomes. A client can route these to its active orchestration loop. Treat notifications as hints and match IDs to outstanding assignments. No prompt, file paths, private report or credentials are sent in the data.

- `bridge.queue` sends jobId, status and retryPending after a local queue write succeeds. A failed attempt may have a successor. A restarted or different worker, an out-of-band cancellation, or a disconnected client can miss the event.
- `codex-background` sends runId and adapterStatus when a submitted relay closes. A completed relay does not certify the worker's changes. Codex 0.179.0 does not pass this log event to the model, so delivery uses `codex queue` instead: see [Simple delegation](DELEGATION.md#what-happens).
- If the host filters logging or does not deliver it to the model, collect at the next dependency boundary or active turn. A logging notification alone never schedules a new chat turn, guarantees a user notification or wakes an inactive conversation. Bridge Queue has no other signal yet. Keep the owning connection alive for submitted work. Never adopt stale PIDs or submit again based on silence.

Use independent batches without a tracker unless a DAG is selected or required. Reuse the project's tracker when applicable. Respect resource pressure, shared quotas and repository locks. The shell policy guides decisions. Existing admission, lease, cancellation and idempotency checks enforce managed execution limits.

## Verification

Run `node tests/review-tools-list-budget.js` for live stdio with an intentionally absent worker, `npm run test:packaging` for skill and client packaging and the [relay tests](../adapters/codex-background-submit/README.md) on a supported host. No provider inference is needed.
