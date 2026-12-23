import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { isReadOnly, workerArgs, WORKER_FLAGS } from './workers.mjs';
import { summarize } from './summary.mjs';
import { codexHome } from './wake.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILLS = join(HERE, '..', '..');
const THREAD = '01a29fa5-71bd-7dc3-850a-1ac039b10915';
const supported = { skip: !['linux', 'win32'].includes(process.platform), timeout: 40000 };
// The brief is a JSON script: { hold: file to wait for, status, exit, edit: file to write, error }.
const RELAY = String.raw`import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const argv = process.argv.slice(2), get = flag => argv[argv.lastIndexOf(flag) + 1];
const spec = JSON.parse(readFileSync(get('--brief'), 'utf8')), out = get('--out-dir'), cwd = get('--cd');
mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'received.json'), JSON.stringify(argv));
while (spec.hold && !existsSync(spec.hold)) await new Promise(r => setTimeout(r, 40));
if (spec.edit) writeFileSync(join(cwd, spec.edit), 'changed');
if (spec.usage) { console.error('relay: bad flag'); process.exit(2); }
const git = spawnSync('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' });
writeFileSync(join(out, 'result.json'), JSON.stringify({ status: spec.status ?? 'completed', sessionId: 'ses_1', finalMessage: 'worker report', error: spec.error,
  touchedFiles: git.status === 0 ? git.stdout.split(/\r?\n/).filter(Boolean) : null }));
process.exit(spec.exit ?? 0);`;
function setup() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'delegation-'))), work = join(root, 'work'), artifacts = join(root, 'artifacts');
  mkdirSync(join(work, 'nested'), { recursive: true }); mkdirSync(artifacts);
  const relays = {};
  for (const key of ['agy', 'claude', 'codex', 'kimi', 'opencode']) { const dir = join(root, 'skills', `${key}-delegate`, 'scripts'); mkdirSync(dir, { recursive: true }); relays[key] = join(dir, 'relay.mjs'); writeFileSync(relays[key], RELAY); }
  const log = join(root, 'wake.log'), fake = join(root, 'fake-codex.mjs');
  writeFileSync(fake, `import { appendFileSync } from 'node:fs'; appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n'); process.exit(Number(process.env.FAKE_CODEX_EXIT ?? 0));`);
  const registryFile = join(root, 'registry.json');
  writeFileSync(registryFile, JSON.stringify({ schema: 'codex-background.registry.v1', hostToolTimeoutSeconds: 180, stateDirectory: join(artifacts, 'state'), workspaceRoots: [work], artifactRoots: [artifacts], relays, codexCommand: [process.execPath, fake] }));
  return { root, work, artifacts, state: join(artifacts, 'state'), registryFile, wakes: () => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [] };
}
async function connect(s, { client = 'codex-mcp-client', env = {} } = {}) {
  const child = spawn(process.execPath, [join(HERE, 'server.mjs')], { env: { ...process.env, ...env, CODEX_BACKGROUND_REGISTRY: s.registryFile }, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const pending = new Map(); let id = 0;
  createInterface({ input: child.stdout }).on('line', line => { const m = JSON.parse(line); pending.get(m.id)?.(m); });
  const request = (method, params) => new Promise(done => { pending.set(++id, done); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  await request('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: client } });
  const closed = new Promise(done => child.once('close', done));
  return { child, closed, request, async tool(name, args, threadId = THREAD) {
    const { result } = await request('tools/call', { name, arguments: args, _meta: { threadId } });
    let value; try { value = JSON.parse(result.content[0].text); } catch { value = result.content[0].text; }
    return { isError: result.isError, value };
  }, async close() { child.stdin.end(); await closed; } };
}
const task = (spec = {}) => JSON.stringify(spec);
async function until(fn) { for (let i = 0; i < 400; i++) { if (fn()) return; await delay(50); } assert.fail('condition never held'); }
const delivery = (s, runId) => { try { return JSON.parse(readFileSync(join(s.state, runId, 'delivery.json'), 'utf8')); } catch { return {}; } };
async function using(options, body) { const s = setup(), c = await connect(s, options); try { await body(s, c); } finally { await c.close(); rmSync(s.root, { recursive: true, force: true, maxRetries: 5 }); } }

test('every mapped flag exists in the packaged relay, and every packaged relay is mapped', () => {
  const packaged = readdirSync(SKILLS).filter(name => name.endsWith('-delegate')).map(name => name.slice(0, -9));
  assert.ok(packaged.length); // An installed subset is valid too.
  for (const worker of packaged) {
    assert.ok(WORKER_FLAGS[worker], `${worker} is not mapped`);
    const source = readFileSync(join(SKILLS, `${worker}-delegate`, 'scripts', 'relay.mjs'), 'utf8');
    for (const flag of Object.values(WORKER_FLAGS[worker])) if (flag.startsWith('--')) assert.match(source, new RegExp(`["']${flag}["']`), `${worker} ${flag}`);
  }
});
test('options map to native flags, and unsupported or conflicting ones are refused', () => {
  assert.deepEqual(workerArgs('opencode', { provider: 'openai', model: 'some-model', effort: 'high' }, []), ['--model', 'openai/some-model', '--variant', 'high']);
  assert.deepEqual(workerArgs('opencode', { provider: 'openai', model: 'openai/some-model' }, []), ['--model', 'openai/some-model']);
  assert.deepEqual(workerArgs('agy', { readOnly: true, session: 'abc' }, []), ['--read-only', '--conversation', 'abc']);
  assert.throws(() => workerArgs('opencode', { provider: 'openai', model: 'google/x' }, []), /conflicts/);
  assert.throws(() => workerArgs('codex', { provider: 'openai' }, []), /no provider option/);
  assert.throws(() => workerArgs('kimi', { readOnly: true }, []), /no readOnly option/);
  assert.throws(() => workerArgs('codex', { model: 'a' }, ['--model=b']), /pass it once/);
  assert.throws(() => workerArgs('codex', { model: '--yolo' }, []), /Invalid model/);
  assert.throws(() => workerArgs('codex', { session: 'a', resumeLast: true }, []), /either/);
  assert.equal(isReadOnly('codex', ['--sandbox', 'read-only']), true);
  assert.equal(isReadOnly('codex', ['--read-only', '--sandbox', 'workspace-write']), false);
  assert.equal(isReadOnly('kimi', []), false);
  assert.equal(isReadOnly('agy', ['--read-only']), false);
});
test('summary separates worker failures from success and classifies them', () => {
  const base = { implementer: 'codex', exitCode: 1, adapterStatus: 'failed', errors: [], startedAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-01T00:00:02Z', stderrPath: 'missing' };
  const kind = (relay, change = {}) => summarize({ ...base, resultText: JSON.stringify(relay), ...change }).failure?.kind;
  assert.equal(kind({ status: 'failed', stderrTail: ['You have hit your usage limit'] }), 'quota');
  assert.equal(kind({ status: 'failed', error: 'Not logged in' }), 'authentication');
  assert.equal(kind({ status: 'codex_unavailable' }), 'worker_unavailable');
  assert.equal(kind({ status: 'timeout' }), 'timeout');
  assert.equal(kind({}, { adapterStatus: 'aborted' }), 'cancelled');
  assert.equal(kind({ status: 'completed', finalMessage: 'Fixed the 429 quota handler' }, { adapterStatus: 'completed', exitCode: 0 }), undefined);
  const ok = summarize({ ...base, adapterStatus: 'completed', exitCode: 0, dirtyBefore: [' M old.js'], resultText: JSON.stringify({ status: 'completed', touchedFiles: [' M old.js', '?? new.js'] }) });
  assert.deepEqual([ok.changedFiles, ok.dirtyBeforeRun, ok.actualModel, ok.durationMs, ok.reviewRequired], [['?? new.js'], [' M old.js'], null, 2000, true]);
  assert.equal(summarize({ ...base, resultText: JSON.stringify({ status: 'completed', readOnlyViolation: true }) }).readOnlyViolation, true);
});
test('Codex home comes from the bootstrap layout when the host strips CODEX_HOME', () => {
  const s = setup(), saved = process.env.CODEX_HOME; delete process.env.CODEX_HOME;
  try {
    const base = join(s.root, 'home', 'codex-background'); mkdirSync(base, { recursive: true });
    assert.equal(codexHome(join(base, 'registry.json')), undefined);
    writeFileSync(join(s.root, 'home', 'config.toml'), '');
    assert.equal(codexHome(join(base, 'registry.json')), join(s.root, 'home'));
  } finally { if (saved !== undefined) process.env.CODEX_HOME = saved; rmSync(s.root, { recursive: true, force: true }); }
});

for (const [implementer, extra] of [['agy', {}], ['codex', { model: 'm', effort: 'high' }], ['claude', {}], ['kimi', {}], ['opencode', { provider: 'openai', model: 'm' }]]) test(`${implementer} submits in place with defaults, wakes the thread once, and is collected once`, supported, () => using({}, async (s, c) => {
  const hold = join(s.root, `${implementer}.go`);
  const { value: ack } = await c.tool('delegate_submit', { implementer, workspace: s.work, task: task({ hold }), ...extra });
  assert.equal(ack.adapterStatus, 'submitted', JSON.stringify(ack)); assert.equal(ack.onCompletion, 'resumes_this_thread');
  assert.match(ack.runId, new RegExp(`^${implementer}-`));
  assert.equal((await c.tool('delegate_result', { runId: ack.runId })).value.adapterStatus, 'in_progress', 'the caller stays available');
  const before = s.wakes().length; writeFileSync(hold, '');
  await until(() => delivery(s, ack.runId).wake);
  assert.equal(delivery(s, ack.runId).wake.status, 'queued');
  assert.equal(s.wakes().length, before + 1);
  const wake = s.wakes().at(-1);
  assert.deepEqual(wake.slice(0, 4), ['queue', '--thread', THREAD, '--message']); assert.match(wake[4], new RegExp(ack.runId)); assert.doesNotMatch(wake[4], /worker report/);
  assert.deepEqual((await c.tool('delegate_result', {})).value.uncollected.map(run => run.runId), [ack.runId]);
  const { value } = await c.tool('delegate_result', { runId: ack.runId });
  assert.equal(value.adapterStatus, 'completed'); assert.equal(value.summary.worker, implementer); assert.equal(value.summary.sessionId, 'ses_1'); assert.deepEqual(value.summary.requested, extra);
  await until(() => delivery(s, ack.runId).collectedAt);
  assert.deepEqual((await c.tool('delegate_result', {})).value.uncollected, []);
  assert.deepEqual(readdirSync(s.work), ['nested'], 'no worktree, branch or artifact in the workspace');
}));
test('failed workers and relay usage errors also wake the thread with their reason', supported, () => using({}, async (s, c) => {
  for (const [spec, kind] of [[{ status: 'failed', exit: 1, error: 'usage limit reached' }, 'quota'], [{ usage: true }, 'usage']]) {
    const { value: ack } = await c.tool('delegate_submit', { implementer: 'codex', workspace: s.work, task: task(spec) });
    await until(() => delivery(s, ack.runId).wake);
    assert.match(s.wakes().at(-1)[4], /adapterStatus=failed/);
    const { value, isError } = await c.tool('delegate_result', { runId: ack.runId });
    assert.equal(isError, true); assert.equal(value.summary.failure.kind, kind);
  }
}));
test('no wake when the caller already has the result, opted out, or is not a Codex thread', supported, () => using({}, async (s, c) => {
  const submit = async (extra = {}, thread) => (await c.tool('delegate_submit', { implementer: 'codex', workspace: s.work, task: task({ hold: join(s.root, 'go') }), readOnly: true, ...extra }, thread)).value;
  const aborted = await submit(), waited = await submit(), quiet = await submit({ notify: 'none' }), foreign = await submit({}, 'not a thread');
  assert.equal(quiet.onCompletion, 'collect_with_delegate_result'); assert.equal(foreign.onCompletion, 'collect_with_delegate_result');
  assert.equal((await c.tool('delegate_abort', { runId: aborted.runId })).value.summary.failure.kind, 'cancelled');
  const wait = c.tool('delegate_wait', { runId: waited.runId }); writeFileSync(join(s.root, 'go'), '');
  assert.equal((await wait).value.adapterStatus, 'completed');
  await until(() => delivery(s, waited.runId).wake && delivery(s, aborted.runId).wake && delivery(s, foreign.runId).eventEmittedAt && delivery(s, quiet.runId).eventEmittedAt);
  assert.equal(delivery(s, waited.runId).wake.reason, 'already collected'); assert.deepEqual(s.wakes(), []);
}));
test('a failed wake is recorded and the result stays recoverable after a restart', supported, () => using({ env: { FAKE_CODEX_EXIT: '3' } }, async (s, c) => {
  const { value: ack } = await c.tool('delegate_submit', { implementer: 'agy', workspace: s.work, task: task() });
  await until(() => delivery(s, ack.runId).wake); assert.equal(delivery(s, ack.runId).wake.status, 'failed');
  await c.close();
  const next = await connect(s);
  try {
    assert.equal((await next.tool('delegate_result', {})).value.uncollected[0].runId, ack.runId);
    assert.equal((await next.tool('delegate_result', { runId: ack.runId })).value.adapterStatus, 'completed');
    assert.equal(s.wakes().length, 1, 'no retry loop');
  } finally { await next.close(); }
}));
test('writers in overlapping workspaces are refused across servers; readers and opted-in writers run', supported, () => using({}, async (s, c) => {
  const other = await connect(s), hold = join(s.root, 'go'), run = (client, extra) => client.tool('delegate_submit', { implementer: 'agy', workspace: s.work, task: task({ hold }), ...extra });
  try {
    const first = await run(c); assert.equal(first.isError, false);
    for (const client of [c, other]) for (const workspace of [s.work, join(s.work, 'nested')]) { const refused = await run(client, { workspace }); assert.equal(refused.isError, true); assert.match(refused.value, /already writing/); }
    assert.match((await run(other, { runId: 'later' })).value, /already writing/);
    assert.match((await run(other, { readOnly: true })).value, /already writing/, 'agy read-only can still write');
    assert.equal((await run(other, { implementer: 'codex', readOnly: true })).isError, false);
    assert.equal((await run(other, { allowSharedWrites: true })).isError, false);
    writeFileSync(hold, ''); await until(() => delivery(s, first.value.runId).eventEmittedAt);
    assert.equal((await run(other, { runId: 'later' })).isError, false, 'the claim is released, and a refused runId stays usable');
  } finally { await other.close(); }
}));
test('a crashed owner leaves recovery_required and does not block the workspace forever', supported, () => using({}, async (s, c) => {
  const { value: ack } = await c.tool('delegate_submit', { implementer: 'agy', workspace: s.work, task: task({ hold: join(s.root, 'never') }) });
  await until(() => existsSync(join(s.state, ack.runId, 'supervisor.json')) && existsSync(join(s.artifacts, 'runs', ack.runId, 'received.json')));
  const { pid } = JSON.parse(readFileSync(join(s.state, ack.runId, 'supervisor.json'), 'utf8'));
  const next = await connect(s);
  try {
    c.child.kill('SIGKILL'); await c.closed;
    const retry = () => next.tool('delegate_submit', { implementer: 'agy', workspace: s.work, task: task() });
    if (process.platform === 'linux') { // On Windows the worker tree dies with its server.
      assert.match((await retry()).value, /already writing/, 'a surviving worker still owns the workspace');
      process.kill(pid, 'SIGKILL');
    }
    await until(() => { try { process.kill(pid, 0); return false; } catch { return true; } });
    assert.equal((await next.tool('delegate_result', { runId: ack.runId })).value.adapterStatus, 'recovery_required');
    assert.equal((await retry()).isError, false);
  } finally { await next.close(); }
}));
test('duplicate, ambiguous and unsafe requests start nothing', supported, () => using({}, async (s, c) => {
  const base = { implementer: 'agy', workspace: s.work, task: task() };
  assert.equal((await c.tool('delegate_submit', { ...base, runId: 'once' })).isError, false);
  await until(() => delivery(s, 'once').wake);
  for (const [change, message] of [[{ runId: 'once' }, /never redispatch/], [{ brief: s.registryFile }, /exactly one/], [{ task: '  ' }, /nonempty/], [{ implementer: 'opencode' }, /no safe default model/], [{ implementer: 'gemini' }, /Registered: agy/], [{ workspace: s.root }, /outside configured/], [{ notify: 'loud' }, /notify/]]) {
    const refused = await c.tool('delegate_submit', { ...base, ...change }); assert.equal(refused.isError, true, JSON.stringify(change)); assert.match(refused.value, message);
  }
  assert.deepEqual(readdirSync(s.state).filter(name => !name.includes('claims')), ['once']);
}));

test('shell hosts: the command stays alive until the run closes, reports changes and exits by outcome', supported, async () => {
  const s = setup();
  try {
    spawnSync('git', ['init', '-q'], { cwd: s.work }); writeFileSync(join(s.work, 'mine.txt'), 'user edit');
    for (const file of readdirSync(HERE)) if (!file.includes('.test.')) cpSync(join(HERE, file), join(s.root, 'skills', 'codex-background', 'scripts', file));
    const env = { ...process.env, HOME: s.root, USERPROFILE: s.root, CODEX_HOME: join(s.root, 'no-codex') }; delete env.CODEX_BACKGROUND_REGISTRY;
    const run = (...args) => { const r = spawnSync(process.execPath, [join(s.root, 'skills', 'codex-background', 'scripts', 'delegate.mjs'), '--workspace', s.work, ...args], { env, encoding: 'utf8', windowsHide: true }); return { ...r, json: () => JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))) }; };
    const ok = run('--worker', 'codex', '--model', 'm', '--task', task({ edit: 'made.txt' }), '--run-id', 'cli');
    assert.equal(ok.status, 0, ok.stderr); assert.match(ok.stdout, /^Started codex run cli/);
    const value = ok.json(); assert.deepEqual(value.changedFiles, ['?? made.txt']); assert.deepEqual(value.dirtyBeforeRun, ['?? mine.txt']); assert.equal(value.finalMessage, 'worker report'); assert.deepEqual(value.requested, { model: 'm' });
    assert.equal(run('--result', 'cli').json().runId, 'cli');
    const failed = run('--worker', 'kimi', '--task', task({ exit: 1, status: 'failed', error: 'please log in' })); assert.equal(failed.status, 1); assert.equal(failed.json().failure.kind, 'authentication');
    const usage = run('--worker', 'kimi', '--read-only', '--task', 'x'); assert.equal(usage.status, 2); assert.match(usage.stderr, /no readOnly option/);
    assert.ok(run('--workers').json().opencode.includes('provider')); assert.deepEqual(run('--uncollected').json(), { uncollected: [] });
  } finally { rmSync(s.root, { recursive: true, force: true, maxRetries: 5 }); }
});
