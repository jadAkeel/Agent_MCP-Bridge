#!/usr/bin/env node
/**
 * Delegate one task from any host that has a shell. Run it as the host's native background task:
 * the process stays alive while the worker runs and exits when the run closes, so the host's own
 * completion event delivers the result. Same runs, claims and cleanup as the MCP server.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { startServer } from './server.mjs';
import { WORKER_FLAGS } from './workers.mjs';

const HELP = `Usage: node delegate.mjs --worker <name> (--brief <file> | --task <text>) [options]

  --worker <name>        installed worker, e.g. opencode, agy, codex, claude, kimi
  --workspace <dir>      existing directory the worker runs in (default: current directory)
  --brief <file>         self-contained brief; use - for stdin
  --task <text>          the brief as text
  --model, --provider, --effort <value>
                         passed to the worker; an option it lacks is refused, never dropped
  --read-only            the worker's own read-only mode
  --session <id>         continue a worker session; --resume-last continues the latest one
  --timeout <seconds>    worker watchdog (default 3600)
  --run-id <id>          stable id; a second dispatch with the same id is refused
  --allow-shared-writes  permit a second writer in an overlapping workspace
  --relay-arg <arg>      extra worker-native flag, repeatable, e.g. --relay-arg=--no-auto
Other commands:
  --workers              list installed workers and the options each supports
  --result <run-id>      print a finished run again
  --uncollected          list runs whose results were never collected

Exit code: 0 the worker finished without error (review its changes); 1 it did not; 2 usage error.`;

function installedRelays() {
  const skills = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  return Object.fromEntries(readdirSync(skills).filter(name => name.endsWith('-delegate') && existsSync(join(skills, name, 'scripts', 'relay.mjs')))
    .map(name => [name.slice(0, -'-delegate'.length), join(skills, name, 'scripts', 'relay.mjs')]).filter(([key]) => /^[a-z][a-z0-9-]*$/.test(key)));
}
/** Share run state with a configured Codex server so writer claims hold across both hosts. */
function registryFor(workspace) {
  const configured = process.env.CODEX_BACKGROUND_REGISTRY || join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'codex-background', 'registry.json');
  let shared = null;
  if (existsSync(configured)) shared = JSON.parse(readFileSync(configured, 'utf8'));
  const base = join(homedir(), '.delegate-skills', 'background');
  if (!shared) mkdirSync(base, { recursive: true });
  return { schema: 'codex-background.registry.v1', hostToolTimeoutSeconds: 86400, workspaceRoots: [workspace],
    artifactRoots: shared?.artifactRoots ?? [base], stateDirectory: shared?.stateDirectory ?? join(base, 'state'),
    relays: process.env.CODEX_BACKGROUND_REGISTRY ? shared.relays : installedRelays() };
}
function connect(registry) {
  const input = new PassThrough(), output = new PassThrough(), pending = new Map();
  const server = startServer({ registry, input, output });
  createInterface({ input: output }).on('line', line => { const message = JSON.parse(line); pending.get(message.id)?.(message); });
  let id = 0;
  return { server, async tool(name, args) {
    const response = await new Promise(done => { pending.set(++id, done); input.write(`${JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })}\n`); });
    const text = response.result?.content[0].text ?? response.error.message;
    try { return JSON.parse(text); } catch { throw Error(text); }
  } };
}
function report(outcome) {
  const { runId, adapterStatus, summary, resultPath, stdoutPath, stderrPath, errors, resultText } = outcome;
  let finalMessage = null;
  try { finalMessage = JSON.parse(resultText).finalMessage ?? null; } catch {}
  console.log(JSON.stringify({ runId, adapterStatus, ...summary, finalMessage, errors, artifacts: { resultPath, stdoutPath, stderrPath } }, null, 2));
  return adapterStatus === 'completed' && !summary?.failure ? 0 : 1;
}

async function main() {
  const { values } = parseArgs({ options: {
    worker: { type: 'string' }, workspace: { type: 'string' }, brief: { type: 'string' }, task: { type: 'string' }, model: { type: 'string' }, provider: { type: 'string' },
    effort: { type: 'string' }, 'read-only': { type: 'boolean' }, session: { type: 'string' }, 'resume-last': { type: 'boolean' }, timeout: { type: 'string' },
    'run-id': { type: 'string' }, 'allow-shared-writes': { type: 'boolean' }, 'relay-arg': { type: 'string', multiple: true },
    workers: { type: 'boolean' }, result: { type: 'string' }, uncollected: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) { console.log(HELP); return 0; }
  const workspace = realpathSync(resolve(values.workspace ?? '.'));
  const registry = registryFor(workspace);
  if (values.workers) {
    console.log(JSON.stringify(Object.fromEntries(Object.keys(registry.relays).map(key => [key, Object.keys(WORKER_FLAGS[key] ?? {})])), null, 2));
    return 0;
  }
  if (!values.result && !values.uncollected) {
    if (!values.worker) throw Error('Pass --worker');
    if ((values.brief === undefined) === (values.task === undefined)) throw Error('Pass exactly one of --brief or --task');
  }
  const { server, tool } = connect(registry);
  try {
    if (values.uncollected) { console.log(JSON.stringify(await tool('delegate_result', {}), null, 2)); return 0; }
    if (values.result) return report(await tool('delegate_result', { runId: values.result }));
    const args = {
      implementer: values.worker, workspace, task: values.task ?? readFileSync(values.brief === '-' ? 0 : values.brief, 'utf8'), notify: 'none',
      model: values.model, provider: values.provider, effort: values.effort, readOnly: values['read-only'], session: values.session, resumeLast: values['resume-last'],
      relayTimeoutSeconds: values.timeout === undefined ? undefined : Number(values.timeout), runId: values['run-id'],
      allowSharedWrites: values['allow-shared-writes'], relayArgs: values['relay-arg'],
    };
    const { runId } = await tool('delegate_submit', args);
    console.log(`Started ${values.worker} run ${runId} in ${workspace}`);
    return report(await tool('delegate_wait', { runId }));
  } finally { await server.shutdown(); }
}
main().then(code => { process.exitCode = code; }, error => { console.error(error.message); process.exitCode = 2; });
