/** Resume the submitting Codex thread once, through Codex's own `codex queue`. No polling, no daemon. */
import { spawn, execFile } from 'node:child_process';
import { accessSync, constants, existsSync, readlinkSync, statSync } from 'node:fs';
import { basename, delimiter, dirname, isAbsolute, join } from 'node:path';

const isCodex = path => /^codex(\.exe)?$/i.test(basename(path.trim()));
/** The MCP server's parent is the running Codex host, so its binary always matches the session. */
function parentExecutable() {
  if (process.platform === 'linux') { try { return Promise.resolve(readlinkSync(`/proc/${process.ppid}/exe`)); } catch { return Promise.resolve(''); } }
  if (process.platform !== 'win32') return Promise.resolve('');
  const root = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  return new Promise(done => execFile(join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8;(Get-Process -Id ${process.ppid}).Path`],
    { windowsHide: true, timeout: 15000 }, (error, stdout) => done(error ? '' : stdout.trim())));
}
function onPath() {
  for (const directory of (process.env.PATH ?? process.env.Path ?? '').split(delimiter)) {
    const file = join(directory, process.platform === 'win32' ? 'codex.exe' : 'codex');
    try { if (isAbsolute(directory) && statSync(file).isFile()) { accessSync(file, constants.X_OK); return file; } } catch {}
  }
  return '';
}
export async function codexCommand(configured) {
  if (configured) return configured;
  const parent = await parentExecutable();
  if (parent && isCodex(parent)) return [parent];
  const found = onPath();
  return found ? [found] : null;
}
export function codexHome(registryFile) {
  if (process.env.CODEX_HOME) return process.env.CODEX_HOME; // Codex does not pass this to MCP servers by default.
  const home = dirname(dirname(registryFile));
  return basename(dirname(registryFile)) === 'codex-background' && existsSync(join(home, 'config.toml')) ? home : undefined;
}
export const wakeMessage = ({ runId, implementer, adapterStatus }) =>
  `[codex-background] Automatic completion event, not a new user request. Delegated run ${runId} (${implementer}) closed with adapterStatus=${adapterStatus}. `
  + `Call delegate_result once with runId ${runId}, review the actual changes against the brief, then tell the user the outcome. If you already reported this run, say so in one line and stop.`;

export async function wakeCodex({ threadId, outcome, configured, registryFile }) {
  const command = await codexCommand(configured);
  if (!command) return { status: 'failed', reason: 'No Codex executable found (parent process or PATH)' };
  const home = codexHome(registryFile);
  return new Promise(done => {
    const child = spawn(command[0], [...command.slice(1), 'queue', '--thread', threadId, '--message', wakeMessage(outcome)],
      { env: { ...process.env, ...(home ? { CODEX_HOME: home } : {}) }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { text = (text + chunk).slice(-1000); });
    const limit = setTimeout(() => { child.kill(); }, 30000);
    child.once('error', error => { clearTimeout(limit); done({ status: 'failed', reason: error.message }); });
    child.once('close', code => { clearTimeout(limit); done(code === 0 ? { status: 'queued' } : { status: 'failed', reason: `codex queue exited ${code}: ${text.trim()}` }); });
  });
}
