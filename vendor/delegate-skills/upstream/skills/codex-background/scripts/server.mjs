#!/usr/bin/env node
/** Background delegation host. Registered relays retain all implementer behavior. */
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { finished } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { summarize } from './summary.mjs';
import { wakeCodex } from './wake.mjs';
import { isReadOnly, OPTION_KEYS, workerArgs } from './workers.mjs';

const ID = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,80}$' };
const COMMON_FLAGS = ['--brief', '--cd', '--out-dir', '--timeout'];
const GRACE_MS = 15000;
const DELIVERY_MARGIN_MS = 30000;
const MAX_TIMER_MS = 2147483647;
const DEFAULT_TIMEOUT_S = 3600;
const THREAD = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function onlyKeys(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) throw Error('Unexpected object fields');
}
function absolute(value) {
  if (typeof value !== 'string' || value.includes('\0') || !isAbsolute(value)) throw Error('Paths must be absolute');
  return resolve(value);
}
function futurePath(value) {
  let parent = absolute(value);
  const parts = [];
  while (!existsSync(parent)) { parts.unshift(basename(parent)); parent = dirname(parent); }
  return join(realpathSync(parent), ...parts);
}
function within(path, roots) {
  return roots.some(root => { const r = relative(root, path); return r === '' || (r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r)); });
}
function directories(values) {
  if (!Array.isArray(values) || !values.length) throw Error('Configure nonempty root arrays');
  return values.map(value => { const path = realpathSync(absolute(value)); if (!statSync(path).isDirectory()) throw Error('Configured root is not a directory'); return path; });
}
function readRegistry(file, settings) {
  if (!['win32', 'linux'].includes(process.platform)) throw Error('Safe ownership requires Windows or Linux; other hosts are unsupported');
  if (process.platform === 'linux' && !existsSync('/usr/bin/cc')) throw Error('Linux ownership requires the system C compiler at /usr/bin/cc');
  if (!file && !settings) throw Error('Missing CODEX_BACKGROUND_REGISTRY: configure the codex-background MCP server registry first');
  const registry = settings ?? JSON.parse(readFileSync(absolute(file), 'utf8'));
  onlyKeys(registry, ['schema', 'hostToolTimeoutSeconds', 'stateDirectory', 'workspaceRoots', 'artifactRoots', 'relays', 'codexCommand']);
  const { codexCommand } = registry;
  if (codexCommand !== undefined && (!Array.isArray(codexCommand) || !codexCommand.length || codexCommand.some(part => typeof part !== 'string' || !part) || !isAbsolute(codexCommand[0]))) throw Error('codexCommand must be an array starting with an absolute executable path');
  if (registry.schema !== 'codex-background.registry.v1') throw Error('Unsupported registry schema');
  const budgetMs = registry.hostToolTimeoutSeconds * 1000;
  if (!Number.isInteger(registry.hostToolTimeoutSeconds) || budgetMs <= DELIVERY_MARGIN_MS + 1000 || budgetMs > MAX_TIMER_MS) throw Error('Invalid host tool timeout');
  const workspaceRoots = directories(registry.workspaceRoots);
  const artifactRoots = directories(registry.artifactRoots);
  const stateDirectory = futurePath(registry.stateDirectory);
  if (!within(stateDirectory, artifactRoots)) throw Error('State directory is outside artifact roots');
  if (!registry.relays || typeof registry.relays !== 'object' || Array.isArray(registry.relays) || !Object.keys(registry.relays).length) throw Error('Configure an explicit relay registry');
  const relays = new Map();
  for (const [key, value] of Object.entries(registry.relays)) {
    if (!/^[a-z][a-z0-9-]*$/.test(key)) throw Error('Invalid implementer key');
    const path = realpathSync(absolute(value));
    if (!statSync(path).isFile() || basename(path) !== 'relay.mjs' || basename(dirname(path)) !== 'scripts' || basename(dirname(dirname(path))) !== `${key}-delegate`) throw Error(`Invalid registered relay for ${key}`);
    relays.set(key, path);
  }
  return { budgetMs, workspaceRoots, artifactRoots, stateDirectory, relays, codexCommand };
}
function validId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(value)) throw Error('Invalid runId');
}
function persist(path, value) {
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, JSON.stringify(value, null, 2), { mode: 0o600 });
  renameSync(temporary, path);
}
function opaqueResult(path) {
  const bytes = readFileSync(path);
  const text = bytes.toString('utf8');
  const utf8 = Buffer.from(text).equals(bytes);
  return { resultPath: path, resultEncoding: utf8 ? 'utf8' : 'base64', resultText: utf8 ? text : bytes.toString('base64') };
}
function toolResult(outcome) {
  return { content: [{ type: 'text', text: JSON.stringify(outcome) }], isError: outcome.adapterStatus !== 'completed' };
}
function receipt(runId, adapterStatus, extra = {}) {
  return { content: [{ type: 'text', text: JSON.stringify({ runId, adapterStatus, ...extra }) }], isError: false };
}
function readJson(path) { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; } }
function alive(pid) {
  if (!Number.isInteger(pid)) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } // Probe only; never signal.
}
function dirtyFiles(workspace) {
  const status = spawnSync('git', ['--no-optional-locks', 'status', '--porcelain'], { cwd: workspace, encoding: 'utf8', windowsHide: true, timeout: 5000 });
  return status.status === 0 ? status.stdout.split(/\r?\n/).filter(Boolean) : null;
}

export function startServer({ registryFile = process.env.CODEX_BACKGROUND_REGISTRY, registry: settings, input = process.stdin, output = process.stdout } = {}) {
  const registry = readRegistry(registryFile, settings);
  const jobs = new Map();
  const active = new Set();
  const cancelled = new Set();
  const artifactRoot = registry.artifactRoots[0].replaceAll('\\', '/');
  const maxTimeout = Math.floor((registry.budgetMs - DELIVERY_MARGIN_MS - 1) / 1000);
  const idSchema = { type: 'object', properties: { runId: ID }, required: ['runId'], additionalProperties: false };
  const runSchema = {
    type: 'object', additionalProperties: false,
    required: ['implementer', 'workspace'],
    properties: {
      runId: ID, implementer: { type: 'string', enum: [...registry.relays.keys()] },
      task: { type: 'string', description: 'The self-contained brief as text. Pass exactly one of task or brief.' },
      brief: { type: 'string', description: `Absolute existing brief file in approved roots, e.g. ${artifactRoot}/briefs/<runId>.txt.` },
      workspace: { type: 'string', description: 'Absolute existing directory the worker runs in, as is. No worktree or branch is created.' },
      outputDirectory: { type: 'string', description: `Absolute fresh relay artifact directory. Default ${artifactRoot}/runs/<runId>.` },
      relayTimeoutSeconds: { type: 'integer', minimum: 1, maximum: maxTimeout, default: Math.min(DEFAULT_TIMEOUT_S, maxTimeout) },
      provider: { type: 'string' }, model: { type: 'string' }, effort: { type: 'string', description: 'Reasoning effort or variant, in the worker\'s own vocabulary.' },
      readOnly: { type: 'boolean', description: 'Use the worker\'s own read-only mode. Refused for workers without one.' },
      session: { type: 'string', description: 'Continue this worker session (summary.sessionId of an earlier run).' }, resumeLast: { type: 'boolean' },
      allowSharedWrites: { type: 'boolean', description: 'Allow a second writer in an overlapping workspace. Only when their files are disjoint.' },
      relayArgs: { type: 'array', items: { type: 'string' }, default: [] },
    },
  };
  const tools = [
    { name: 'delegate_run', description: 'Codex only: invoke a registered existing delegate relay. This request stays pending until relay closure. Do not poll or read progress logs; review the opaque result and rerun gates before landing.', inputSchema: runSchema, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
    { name: 'delegate_wait', description: 'Reattach after an interrupted wait; never redispatch. Wait for a live owned job, recover a persisted terminal outcome, or report recovery_required for unresolved state.', inputSchema: idSchema, annotations: { readOnlyHint: true, openWorldHint: false } },
    { name: 'delegate_abort', description: 'Explicitly terminate only a live job owned by this server. Cancelling a wait alone does not abort delegation. Never kill an old PID after restart.', inputSchema: idSchema, annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } },
  ];
  tools.push(
    { name: 'delegate_submit', description: 'Start any registered worker and return its runId immediately. In Codex, completion starts a turn in this same thread, so end the turn or do independent work; never poll. Omit runId to have one generated; reuse a runId to make a retry safe.', inputSchema: { ...runSchema, properties: { ...runSchema.properties, notify: { type: 'string', enum: ['auto', 'none'], default: 'auto', description: 'none: do not resume this thread on completion.' } } }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
    { name: 'delegate_result', description: 'Collect a run once, after its completion event or on a later turn. Returns in_progress without logs, the terminal outcome, or recovery_required. Without runId, lists submitted runs whose results were never collected. Do not redispatch or poll.', inputSchema: { ...idSchema, required: [] }, annotations: { readOnlyHint: true, openWorldHint: false } },
  );
  let transportOpen = true;
  let hostName = '';
  const terminal = new WeakMap(); // Tool result -> runId, marked collected once its response is sent.
  const deliveries = new Set();
  const levels = ['debug', 'info', 'notice', 'warning', 'error', 'critical', 'alert', 'emergency'];
  let minimumLevel = 'info';
  const send = value => { if (transportOpen && !output.destroyed && !output.writableEnded) output.write(`${JSON.stringify(value)}\n`); };

  const claimsDirectory = join(registry.stateDirectory, 'workspace-claims');
  const deliveryPath = runId => join(registry.stateDirectory, runId, 'delivery.json');
  function recordDelivery(runId, change) {
    try { persist(deliveryPath(runId), { ...readJson(deliveryPath(runId)), ...change }); } catch {} // Evidence only; the outcome is already durable.
  }
  /** One live writer per overlapping workspace, across every server sharing this state directory. */
  function claimWorkspace(spec) {
    mkdirSync(claimsDirectory, { recursive: true });
    const own = join(claimsDirectory, `${spec.runId}.json`);
    persist(own, { runId: spec.runId, workspace: spec.workspace, serverPid: process.pid });
    for (const name of readdirSync(claimsDirectory).filter(entry => entry.endsWith('.json'))) {
      const file = join(claimsDirectory, name), other = readJson(file);
      if (file === own || !other || !(within(spec.workspace, [other.workspace]) || within(other.workspace, [spec.workspace]))) continue;
      const directory = join(registry.stateDirectory, other.runId);
      const live = !existsSync(join(directory, 'outcome.json')) && (alive(other.serverPid) || alive(readJson(join(directory, 'supervisor.json'))?.pid));
      if (!live) { rmSync(file, { force: true }); continue; }
      rmSync(own, { force: true });
      throw Object.assign(Error(`Run ${other.runId} is already writing in ${other.workspace}. Wait for it, use readOnly, or pass allowSharedWrites when the files are disjoint. Nothing was started.`), { workspaceBusy: true });
    }
    return own;
  }

  function prepare(args) {
    onlyKeys(args, Object.keys(runSchema.properties));
    if (!registry.relays.has(args.implementer)) throw Error(`Implementer is not registered. Registered: ${[...registry.relays.keys()].join(', ')}`);
    args = { ...args };
    args.runId ??= `${args.implementer}-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '')}-${randomBytes(3).toString('hex')}`;
    validId(args.runId);
    args.outputDirectory ??= join(registry.artifactRoots[0], 'runs', args.runId);
    args.relayTimeoutSeconds ??= Math.min(DEFAULT_TIMEOUT_S, maxTimeout);
    if ((args.task === undefined) === (args.brief === undefined)) throw Error('Pass exactly one of task or brief');
    if (args.task !== undefined && (typeof args.task !== 'string' || !args.task.trim())) throw Error('task must be nonempty text');
    if (args.allowSharedWrites !== undefined && typeof args.allowSharedWrites !== 'boolean') throw Error('Invalid allowSharedWrites');
    const workspace = realpathSync(absolute(args.workspace));
    const runDirectory = join(registry.stateDirectory, args.runId);
    if (existsSync(runDirectory)) throw Error(`runId ${args.runId} already used; collect it with delegate_result, never redispatch`);
    const brief = args.task === undefined ? realpathSync(absolute(args.brief)) : join(runDirectory, 'brief.txt');
    const outputDirectory = futurePath(args.outputDirectory);
    if (!statSync(workspace).isDirectory() || !within(workspace, registry.workspaceRoots)) throw Error('Workspace is outside configured roots');
    if (args.task === undefined && (!statSync(brief).isFile() || !within(brief, [...registry.workspaceRoots, ...registry.artifactRoots]))) throw Error('Brief is outside configured roots');
    if (!within(outputDirectory, registry.artifactRoots) || within(outputDirectory, [registry.stateDirectory])) throw Error('Output must be in artifact roots and outside adapter state');
    if (existsSync(outputDirectory)) throw Error('Use a fresh output directory');
    const timeoutMs = args.relayTimeoutSeconds * 1000;
    if (!Number.isInteger(args.relayTimeoutSeconds) || timeoutMs <= 0 || timeoutMs + DELIVERY_MARGIN_MS >= registry.budgetMs) throw Error('Host timeout must exceed relay timeout by more than thirty seconds');
    let relayArgs = args.relayArgs ?? [];
    if (!Array.isArray(relayArgs) || relayArgs.some(arg => typeof arg !== 'string' || arg.includes('\0'))) throw Error('relayArgs must be a string array');
    for (const arg of relayArgs) if (COMMON_FLAGS.some(flag => arg === flag || arg.startsWith(`${flag}=`))) throw Error('Common flags must use structured inputs');
    // Extra workspace access is checked without changing the relay-native argument array.
    for (let i = 0; i < relayArgs.length; i++) {
      if (relayArgs[i].startsWith('--add-dir=')) throw Error('Use a separate --add-dir value');
      if (relayArgs[i] === '--add-dir') {
        const value = relayArgs[++i];
        if (!value || !within(realpathSync(resolve(workspace, value)), registry.workspaceRoots)) throw Error('Extra workspace is outside configured roots');
      }
    }
    relayArgs = [...workerArgs(args.implementer, args, relayArgs), ...relayArgs];
    if (args.implementer === 'opencode' && !relayArgs.some(arg => /^--(model|session|resume-last|lane)(=|$)/.test(arg))) throw Error('OpenCode has no safe default model: pass model as provider/model, or continue a session. Nothing was started.');
    const relayPath = registry.relays.get(args.implementer);
    if (realpathSync(relayPath) !== relayPath) throw Error('Registered relay identity changed; reload the registry');
    const argv = [...relayArgs, '--brief', brief, '--cd', workspace, '--out-dir', outputDirectory, '--timeout', `${args.relayTimeoutSeconds}s`];
    const requested = Object.fromEntries(OPTION_KEYS.filter(key => args[key]).map(key => [key, args[key]]));
    return { requested, readOnly: isReadOnly(args.implementer, relayArgs), allowSharedWrites: args.allowSharedWrites === true, task: args.task, brief, runId: args.runId, implementer: args.implementer, workspace, outputDirectory, runDirectory, relayPath, argv, timeoutMs };
  }

  async function terminate(job) {
    if (job.anchorExited) return job.cleanup; // Native parent-death cleanup owns the tree now; never signal an old PID.
    if (job.exited || job.ownerExited || job.child.exitCode !== null) return;
    if (process.platform === 'win32') {
      await new Promise((resolveStop, rejectStop) => {
        const systemRoot = process.env.SystemRoot || process.env.WINDIR;
        if (!systemRoot) { rejectStop(Error('Windows system directory is unavailable')); return; }
        const killer = spawn(join(systemRoot, 'System32', 'taskkill.exe'), ['/PID', String(job.child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        const limit = setTimeout(() => { killer.kill(); rejectStop(Error('Process-tree termination timed out')); }, 5000);
        killer.once('error', error => { clearTimeout(limit); rejectStop(error); });
        killer.once('exit', code => { clearTimeout(limit); if (code === 0 || job.ownerExited) resolveStop(); else rejectStop(Error(`Process-tree termination failed (${code})`)); });
      });
    } else {
      try { process.kill(-job.child.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
      // Sweep the owned process group even if its parent exits before a stubborn descendant.
      await new Promise(resolveGrace => setTimeout(resolveGrace, 3500));
      if (job.anchorExited) { await job.cleanup; return; } // Never signal a recycled group ID.
      try { process.kill(-job.child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    }
  }
  function stop(job, reason) {
    if (job.anchorExited) return job.cleanup;
    if (job.exited || job.ownerExited) return job.termination ?? Promise.resolve();
    if (!job.termination) {
      job.stopReason = reason;
      job.termination = terminate(job);
      job.termination.catch(error => { job.errors.push(error.message); });
    }
    return job.termination;
  }

  function launch(args, submission = {}) {
    if (closing) throw Error('Server is shutting down; no new delegation is accepted');
    const spec = prepare(args);
    mkdirSync(registry.stateDirectory, { recursive: true });
    mkdirSync(join(registry.stateDirectory, 'output-claims'), { recursive: true });
    mkdirSync(spec.runDirectory); // Exclusive durable run claim, including across server instances.
    const removeClaim = () => { if (spec.workspaceClaim) rmSync(spec.workspaceClaim, { force: true }); };
    const outputKey = createHash('sha256').update(process.platform === 'win32' ? spec.outputDirectory.toLowerCase() : spec.outputDirectory).digest('hex');
    const claim = join(registry.stateDirectory, 'output-claims', outputKey);
    const manifest = { runId: spec.runId, implementer: spec.implementer, workspace: spec.workspace, readOnly: spec.readOnly, requested: spec.requested, ...submission, startedAt: new Date().toISOString(), outputDirectory: spec.outputDirectory, resultPath: join(spec.outputDirectory, 'result.json'), stdoutPath: join(spec.runDirectory, 'stdout.log'), stderrPath: join(spec.runDirectory, 'stderr.log'), phase: 'claimed' };
    try {
      if (!spec.readOnly && !spec.allowSharedWrites) spec.workspaceClaim = claimWorkspace(spec);
      if (spec.task !== undefined) writeFileSync(spec.brief, spec.task, { flag: 'wx', mode: 0o600 });
      manifest.dirtyBefore = dirtyFiles(spec.workspace);
      writeFileSync(claim, spec.runId, { flag: 'wx', mode: 0o600 }); persist(join(spec.runDirectory, 'run.json'), manifest);
    } catch (error) {
      removeClaim();
      if (error.workspaceBusy) { rmSync(spec.runDirectory, { recursive: true, force: true }); throw error; } // Still empty: keep the runId usable.
      persist(join(spec.runDirectory, 'outcome.json'), { ...manifest, submitted: false, adapterStatus: 'failed', error: error.message });
      throw error;
    }
    const stdout = createWriteStream(manifest.stdoutPath, { flags: 'wx', mode: 0o600 });
    const stderr = createWriteStream(manifest.stderrPath, { flags: 'wx', mode: 0o600 });
    const stdoutDone = finished(stdout).catch(error => error);
    const stderrDone = finished(stderr).catch(error => error);
    const ownerSpec = join(spec.runDirectory, 'owner-spec.json');
    persist(ownerSpec, { node: process.execPath, relayPath: spec.relayPath, argv: spec.argv, workspace: spec.workspace, runDirectory: spec.runDirectory });
    const child = spawn(process.execPath, [fileURLToPath(new URL('./supervisor.mjs', import.meta.url)), ownerSpec], { cwd: spec.workspace, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    const job = { child, errors: [], stopReason: null, termination: null, ownerExited: false, anchorExited: false, cleanup: Promise.resolve(), exited: false };
    jobs.set(spec.runId, job);
    const guard = setTimeout(() => { stop(job, 'adapter_timeout').catch(() => {}); }, spec.timeoutMs + GRACE_MS);
    child.once('error', error => { job.errors.push(error.message); });
    child.once('exit', () => {
      job.anchorExited = true;
      clearTimeout(guard);
      job.cleanup = (async () => {
        if (process.platform === 'linux' && existsSync(join(spec.runDirectory, 'owner-ready.json'))) {
          const deadline = Date.now() + 5000;
          while (!existsSync(join(spec.runDirectory, 'owner-closed.json'))) {
            if (Date.now() >= deadline) throw Error('Linux ownership cleanup was not confirmed after supervisor exit');
            await new Promise(resolveCleanup => setTimeout(resolveCleanup, 20));
          }
        }
        job.ownerExited = true;
      })();
      job.cleanup.catch(error => { job.errors.push(error.message); });
      const drain = setTimeout(() => { if (!job.exited) { child.stdout.destroy(); child.stderr.destroy(); stdout.end(); stderr.end(); } }, 1000);
      drain.unref();
    });
    for (const [source, target] of [[child.stdout, stdout], [child.stderr, stderr]]) {
      target.once('error', () => { source.unpipe(target); source.resume(); });
      source.pipe(target);
    }
    job.done = new Promise(resolveDone => child.once('close', async (exitCode, signal) => {
      clearTimeout(guard);
      if (job.termination) await job.termination.catch(() => {});
      await job.cleanup.catch(() => {});
      job.exited = true;
      stdout.end(); stderr.end();
      for (const error of await Promise.all([stdoutDone, stderrDone])) if (error) job.errors.push(error.message);
      let result = {};
      try { result = opaqueResult(manifest.resultPath); } catch (error) { job.errors.push(error.message); }
      let relayExit = { exitCode, signal };
      try { relayExit = JSON.parse(readFileSync(join(spec.runDirectory, 'relay-exit.json'), 'utf8')); } catch {}
      try {
        const owner = JSON.parse(readFileSync(join(spec.runDirectory, 'owner-outcome.json'), 'utf8'));
        if (owner.error) job.errors.push(owner.error);
        if (process.platform === 'win32' && owner.ownerExitCode !== relayExit.exitCode && !job.stopReason) job.errors.push('Windows job owner did not close normally');
      } catch { if (!job.stopReason) job.errors.push('Ownership supervisor exited without a terminal outcome'); }
      const outcome = { ...manifest, ...result, ...relayExit, phase: 'closed', adapterStatus: job.stopReason || (exitCode === 0 && relayExit.exitCode === 0 && !job.errors.length ? 'completed' : 'failed'), errors: job.errors, finishedAt: new Date().toISOString() };
      outcome.summary = summarize(outcome);
      delete outcome.dirtyBefore;
      try { persist(join(spec.runDirectory, 'outcome.json'), outcome); } catch (error) { outcome.adapterStatus = 'failed'; outcome.errors.push(error.message); }
      removeClaim();
      job.outcome = outcome;
      resolveDone(outcome);
    }));
    return { runId: spec.runId, done: job.done };
  }
  /** After the outcome is durable: tell the connected client, then resume the thread if nobody collected it. */
  async function deliver(outcome) {
    const { runId, adapterStatus, threadId } = outcome;
    const level = adapterStatus === 'completed' ? 'info' : 'warning';
    if (transportOpen && levels.indexOf(level) >= levels.indexOf(minimumLevel)) {
      send({ jsonrpc: '2.0', method: 'notifications/message', params: { logger: 'codex-background', level, data: { runId, adapterStatus } } });
      recordDelivery(runId, { eventEmittedAt: new Date().toISOString() });
    }
    if (!threadId) return;
    await new Promise(settle => setTimeout(settle, 250)); // Let a pending wait or abort response go out first.
    let wake;
    if (readJson(deliveryPath(runId))?.collectedAt) wake = { status: 'skipped', reason: 'already collected' };
    else if (closing || !transportOpen) wake = { status: 'skipped', reason: 'host connection closed' };
    else wake = await wakeCodex({ threadId, outcome, configured: registry.codexCommand, registryFile });
    recordDelivery(runId, { wake: { ...wake, at: new Date().toISOString() } });
  }
  function uncollected() {
    const runs = [];
    for (const name of existsSync(registry.stateDirectory) ? readdirSync(registry.stateDirectory) : []) {
      const run = readJson(join(registry.stateDirectory, name, 'run.json'));
      if (!run?.submitted || readJson(deliveryPath(name))?.collectedAt) continue;
      const outcome = readJson(join(registry.stateDirectory, name, 'outcome.json'));
      runs.push({ runId: name, worker: run.implementer, workspace: run.workspace, startedAt: run.startedAt, threadId: run.threadId ?? null,
        adapterStatus: outcome?.adapterStatus ?? (jobs.has(name) ? 'in_progress' : 'running_elsewhere_or_recovery_required') });
    }
    return runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 20);
  }
  function collect(outcome) { const result = toolResult(outcome); terminal.set(result, outcome.runId); return result; }

  async function callTool(name, args, meta) {
    if (name === 'delegate_run') return collect(await launch(args).done);
    if (name === 'delegate_submit') {
      const { notify = 'auto', ...run } = args ?? {};
      if (!['auto', 'none'].includes(notify)) throw Error('Invalid notify');
      const threadId = meta?.threadId ?? meta?.['x-codex-turn-metadata']?.thread_id;
      const canWake = notify === 'auto' && hostName === 'codex-mcp-client' && THREAD.test(threadId ?? '');
      const { runId, done } = launch(run, { submitted: true, ...(canWake ? { threadId } : {}) });
      const delivery = done.then(deliver).catch(() => {}).finally(() => deliveries.delete(delivery));
      deliveries.add(delivery);
      return receipt(runId, 'submitted', { onCompletion: canWake ? 'resumes_this_thread' : 'collect_with_delegate_result' });
    }
    if (name === 'delegate_result' && args?.runId === undefined) {
      onlyKeys(args ?? {}, []);
      return { content: [{ type: 'text', text: JSON.stringify({ uncollected: uncollected() }) }], isError: false };
    }
    onlyKeys(args, ['runId']); validId(args.runId);
    const job = jobs.get(args.runId);
    if (name === 'delegate_wait' || name === 'delegate_result') {
      if (job) {
        if (name === 'delegate_wait') return collect(await job.done);
        return job.outcome ? collect(job.outcome) : receipt(args.runId, 'in_progress');
      }
      const runDirectory = join(registry.stateDirectory, args.runId);
      if (existsSync(join(runDirectory, 'outcome.json'))) return collect(JSON.parse(readFileSync(join(runDirectory, 'outcome.json'), 'utf8')));
      if (!existsSync(runDirectory)) throw Error('Unknown runId');
      return toolResult({ runId: args.runId, adapterStatus: 'recovery_required', runDirectory, errors: ['No persisted terminal outcome or live owned job; inspect artifacts, never redispatch automatically or adopt an old PID.'] });
    }
    if (name === 'delegate_abort') {
      if (!job) throw Error('Abort only applies to a live job owned by this server');
      await stop(job, 'aborted');
      return collect(await job.done);
    }
    throw Error('Unknown tool');
  }

  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on('line', line => {
    let request;
    try { request = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } }); return; }
    if (!request || typeof request !== 'object' || Array.isArray(request)) { send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }); return; }
    if (request.method === 'notifications/cancelled') { if (active.has(request.params?.requestId)) cancelled.add(request.params.requestId); return; }
    if (!Object.hasOwn(request, 'id')) return;
    if (active.has(request.id)) { send({ jsonrpc: '2.0', id: request.id, error: { code: -32600, message: 'Duplicate request ID' } }); return; }
    active.add(request.id);
    (async () => {
      if (request.method === 'initialize') {
        hostName = request.params?.clientInfo?.name ?? '';
        return { protocolVersion: request.params?.protocolVersion || '2024-11-05', capabilities: { tools: {}, logging: {} }, serverInfo: { name: 'codex-background', version: '0.6.0' }, instructions: `Delegate to a registered CLI worker inside an existing workspace; no worktree, branch or Bridge job. Use delegate_submit with implementer, workspace and task (plus model, provider, effort, readOnly or session when the user chose them), tell the user the runId, then end the turn or do independent work. Completion starts a new turn in this thread: call delegate_result once, review the real diff and report. Never sleep or poll. After an interruption, delegate_result without runId lists uncollected runs. delegate_run is the blocking form; delegate_wait reattaches; delegate_abort stops a live owned job. A submitted run needs this server to stay connected until it closes. A completed run is not a verified change. Artifacts live under ${artifactRoot}.` };
      }
      if (request.method === 'logging/setLevel') {
        if (!levels.includes(request.params?.level)) throw Error('Invalid logging level');
        minimumLevel = request.params.level;
        return {};
      }
      if (request.method === 'ping') return {};
      if (request.method === 'tools/list') return { tools };
      if (request.method === 'tools/call') {
        try { return await callTool(request.params?.name, request.params?.arguments, request.params?._meta); }
        catch (error) { return { content: [{ type: 'text', text: error.message }], isError: true }; }
      }
      throw Error('Unknown method');
    })().then(result => {
      if (cancelled.has(request.id)) return;
      send({ jsonrpc: '2.0', id: request.id, result });
      if (transportOpen && terminal.has(result)) recordDelivery(terminal.get(result), { collectedAt: new Date().toISOString() });
    }, error => { if (!cancelled.has(request.id)) send({ jsonrpc: '2.0', id: request.id, error: { code: -32601, message: error.message } }); }).finally(() => { active.delete(request.id); cancelled.delete(request.id); });
  });
  let closing;
  function shutdown() {
    closing ??= Promise.allSettled([...jobs.values()].map(async job => { await stop(job, 'aborted'); await job.done; })).then(() => Promise.allSettled([...deliveries])).then(() => { lines.close(); });
    return closing;
  }
  lines.once('close', () => { transportOpen = false; shutdown().catch(() => {}); });
  output.once('error', () => { transportOpen = false; shutdown().catch(() => {}); });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { shutdown().finally(() => { process.exitCode = 128; }); });
  return { shutdown };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { startServer(); } catch (error) { process.stderr.write(`${error.message}\nTo configure codex-background, run: node "${fileURLToPath(new URL('./bootstrap.mjs', import.meta.url))}"\n`); process.exitCode = 1; }
}
