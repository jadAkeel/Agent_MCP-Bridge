/** Provider-neutral view of a closed run. The relay's own result.json stays untouched beside it. */
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
const FAILURES = [
  ['quota', /rate.?limit|quota|usage limit|too many requests|\b429\b|insufficient (credit|balance|funds)|out of credits/i],
  ['authentication', /unauthori[sz]ed|\b401\b|not logged in|not authenticated|authentication|invalid api key|please (log|sign) ?in|(auth|codex|kimi|claude) login/i],
];
export function tail(path, bytes = 2000) {
  let fd;
  try {
    fd = openSync(path, 'r');
    const size = fstatSync(fd).size, buffer = Buffer.alloc(Math.min(size, bytes));
    readSync(fd, buffer, 0, buffer.length, size - buffer.length);
    return buffer.toString('utf8').trim();
  } catch { return ''; } finally { if (fd !== undefined) closeSync(fd); }
}
function failure(outcome, relay) {
  const { adapterStatus } = outcome;
  const relayFailed = relay.status && relay.status !== 'completed';
  if (adapterStatus === 'completed' && !relayFailed) return null;
  const detail = [relay.error, relay.stderrTail, outcome.errors?.join('\n'), tail(outcome.stderrPath)].flat().filter(value => typeof value === 'string' && value).join('\n')
    .replace(/#< CLIXML\r?\n?|<Objs [\s\S]*?(<\/Objs>|$)/g, '').trim().slice(-2000); // Windows PowerShell progress noise from the job owner.
  let kind = 'failed';
  if (adapterStatus === 'aborted' || relay.status === 'aborted') kind = 'cancelled';
  else if (adapterStatus === 'adapter_timeout' || ['timeout', 'stalled'].includes(relay.status)) kind = 'timeout';
  else if (/_unavailable$/.test(relay.status ?? '')) kind = 'worker_unavailable';
  else kind = FAILURES.find(([, pattern]) => pattern.test(`${detail}\n${relay.finalMessage ?? ''}`))?.[0] ?? (outcome.exitCode === 2 && !relay.status ? 'usage' : 'failed');
  return { kind, detail };
}
export function summarize(outcome) {
  let relay = {};
  try { const parsed = JSON.parse(outcome.resultText); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) relay = parsed; } catch {}
  const touched = Array.isArray(relay.touchedFiles) ? relay.touchedFiles : null;
  const before = outcome.dirtyBefore;
  return {
    worker: outcome.implementer, workspace: outcome.workspace, readOnly: outcome.readOnly,
    // Relays report the model they were given. Only claim an actual model when a result names one.
    requested: outcome.requested ?? {}, actualModel: typeof relay.actualModel === 'string' ? relay.actualModel : null,
    sessionId: relay.sessionId ?? relay.threadId ?? relay.conversationId ?? null,
    workerStatus: relay.status ?? null, exitCode: outcome.exitCode ?? null,
    startedAt: outcome.startedAt, finishedAt: outcome.finishedAt, durationMs: Date.parse(outcome.finishedAt) - Date.parse(outcome.startedAt),
    changedFiles: touched && before ? touched.filter(line => !before.includes(line)) : touched,
    // Already modified before the run: the worker may or may not have edited these too.
    dirtyBeforeRun: touched && before ? touched.filter(line => before.includes(line)) : null,
    usage: relay.usage ?? null, cost: relay.totalCostUsd ?? relay.cost ?? null,
    // true: a run asked to be read-only changed files. null: the relay did not or could not check.
    readOnlyViolation: typeof relay.readOnlyViolation === 'boolean' ? relay.readOnlyViolation : null,
    failure: failure(outcome, relay),
    reviewRequired: true, verification: 'not verified: review the diff and rerun the checks',
  };
}
