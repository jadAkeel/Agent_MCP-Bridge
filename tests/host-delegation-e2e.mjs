#!/usr/bin/env node
/**
 * Opt-in acceptance on a real host binary with a scripted local model: no account, no inference.
 *   node tests/host-delegation-e2e.mjs codex  <absolute codex executable>
 *   node tests/host-delegation-e2e.mjs claude <absolute claude executable>
 * Proves the whole path: submit -> turn ends -> host idle -> worker closes -> the host starts a turn
 * by itself -> one result retrieval -> a user-visible report. A user turn in between shows availability.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const [host, executable] = process.argv.slice(2);
if (!["codex", "claude"].includes(host) || !path.isAbsolute(executable ?? "")) { console.error("Usage: node tests/host-delegation-e2e.mjs codex|claude <absolute executable>"); process.exit(2); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lab = realpathSync(mkdtempSync(path.join(tmpdir(), "host-e2e-")));
const fwd = value => value.replaceAll("\\", "/");
const work = path.join(lab, "work"), home = path.join(lab, "home"), skills = path.join(lab, "skills"), go = path.join(lab, "go");
for (const directory of [work, home, path.join(skills, "agy-delegate", "scripts")]) mkdirSync(directory, { recursive: true });
cpSync(path.join(ROOT, "vendor/delegate-skills/upstream/skills/codex-background"), path.join(skills, "codex-background"), { recursive: true });
// Fixture worker: waits for the test to release it, then edits the workspace in place.
writeFileSync(path.join(skills, "agy-delegate", "scripts", "relay.mjs"), `import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const get = flag => process.argv[process.argv.indexOf(flag) + 1]; const out = get("--out-dir"); mkdirSync(out, { recursive: true });
while (!existsSync(${JSON.stringify(go)})) await new Promise(r => setTimeout(r, 50));
writeFileSync(get("--cd") + "/worker.txt", "done");
writeFileSync(out + "/result.json", JSON.stringify({ status: "completed", finalMessage: "WORKER_FINAL_MESSAGE", touchedFiles: null }));`);

const requests = [], wait = ms => new Promise(done => setTimeout(done, ms));
async function until(check, what, ms = 25000) { const start = Date.now(); while (!check()) { if (Date.now() - start > ms) throw Error(`Timed out: ${what}`); await wait(50); } }
// Everything since the last model message: hosts may append their own context after the user text.
const lastText = input => JSON.stringify(input.slice(input.findLastIndex(item => item.role === "assistant" || item.type === "function_call") + 1));
let steps, sequence = 0;
const server = http.createServer((request, response) => {
  let body = ""; request.on("data", chunk => { body += chunk; }); request.on("end", () => {
    const parsed = body ? JSON.parse(body) : {}, items = parsed.input ?? parsed.messages;
    if (!items || request.url.includes("count_tokens")) { response.writeHead(200, { "content-type": "application/json" }); response.end(JSON.stringify({ models: [], data: [], input_tokens: 1 })); return; }
    const main = host === "codex" || (parsed.tools?.length ?? 0) > 0;
    const move = main ? steps(lastText(items), items) : { text: "side request" };
    if (main) requests.push({ at: Date.now(), last: lastText(items), move });
    response.writeHead(200, { "content-type": "text/event-stream" });
    const emit = event => response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`), n = ++sequence;
    if (host === "codex") {
      const item = move.tool ? { type: "function_call", id: `f${n}`, call_id: `c${n}`, namespace: "mcp__codex_background", name: move.tool, arguments: JSON.stringify(move.args) }
        : { type: "message", id: `m${n}`, role: "assistant", content: [{ type: "output_text", text: move.text }] };
      emit({ type: "response.created", response: { id: `r${n}` } }); emit({ type: "response.output_item.done", output_index: 0, item });
      emit({ type: "response.completed", response: { id: `r${n}`, usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } });
    } else {
      emit({ type: "message_start", message: { id: `m${n}`, type: "message", role: "assistant", model: parsed.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      emit({ type: "content_block_start", index: 0, content_block: move.tool ? { type: "tool_use", id: `toolu_${n}`, name: move.tool, input: {} } : { type: "text", text: "" } });
      emit({ type: "content_block_delta", index: 0, delta: move.tool ? { type: "input_json_delta", partial_json: JSON.stringify(move.args) } : { type: "text_delta", text: move.text } });
      emit({ type: "content_block_stop", index: 0 }); emit({ type: "message_delta", delta: { stop_reason: move.tool ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }); emit({ type: "message_stop" });
    }
    response.end();
  });
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(CLAUDE|ANTHROPIC|OPENAI|CODEX)|TOKEN|SECRET|API_KEY/i.test(key)));
let child, stderr = "";
const start = (args, extra) => { child = spawn(executable, args, { cwd: work, env: { ...env, ...extra }, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }); child.stderr.on("data", data => { stderr = (stderr + data).slice(-3000); }); };
const write = value => child.stdin.write(`${JSON.stringify(value)}\n`);

try {
  let say, turns, reports, runDirectory;
  if (host === "codex") {
    writeFileSync(path.join(home, "config.toml"), `model = "scripted"\nmodel_provider = "scripted"\napproval_policy = "never"\nsandbox_mode = "danger-full-access"\n[model_providers.scripted]\nname = "scripted"\nbase_url = "${base}/v1"\nwire_api = "responses"\nrequires_openai_auth = false\n[features]\nplugins = false\n`); // No plugin catalog download.
    const setup = spawnSync(process.execPath, [path.join(skills, "codex-background/scripts/bootstrap.mjs"), "--codex-home", home, "--workspace-root", work], { env, encoding: "utf8" });
    assert.equal(setup.status, 0, setup.stdout + setup.stderr);
    runDirectory = path.join(home, "codex-background", "state");
    steps = last => /DELEGATE_NOW/.test(last) ? { tool: "delegate_submit", args: { implementer: "agy", workspace: fwd(work), task: "write worker.txt", runId: "host-e2e" } }
      : /WORKER_FINAL_MESSAGE/.test(last) ? { text: "REPORTED_TO_USER" } : /resumes_this_thread/.test(last) ? { text: "STARTED" } : /Automatic completion event/.test(last) ? { tool: "delegate_result", args: { runId: "host-e2e" } } : { text: "STILL_AVAILABLE" };
    start(["app-server"], { CODEX_HOME: home });
    const events = [], pending = new Map(); let id = 0;
    createInterface({ input: child.stdout }).on("line", line => { const m = JSON.parse(line); if (m.id !== undefined && !m.method) pending.get(m.id)?.(m); else events.push(m); });
    const call = (method, params) => new Promise(done => { pending.set(++id, done); write({ jsonrpc: "2.0", id, method, params }); });
    await call("initialize", { clientInfo: { name: "host-e2e", version: "1" }, capabilities: { experimentalApi: true } }); write({ jsonrpc: "2.0", method: "initialized" });
    const { result, error } = await call("thread/start", { cwd: work }); assert.ok(result, JSON.stringify(error));
    say = text => call("turn/start", { threadId: result.thread.id, input: [{ type: "text", text }] });
    turns = () => events.filter(event => event.method === "turn/completed").length;
    reports = () => JSON.stringify(events.filter(event => event.method === "item/completed"));
  } else {
    const command = `"${fwd(process.execPath)}" "${fwd(skills)}/codex-background/scripts/delegate.mjs" --worker agy --task "write worker.txt" --run-id host-e2e`;
    runDirectory = path.join(lab, ".delegate-skills", "background", "state");
    steps = last => /DELEGATE_NOW/.test(last) ? { tool: "Bash", args: { command, run_in_background: true, description: "Delegate to agy" } }
      : /task-notification/.test(last) ? { tool: "Read", args: { file_path: /<output-file>(.*?)<\/output-file>/.exec(JSON.parse(`"${/task-notification[\s\S]*/.exec(last)[0].replace(/"[\s\S]*$/, "").replace(/\\$/, "")}"`))?.[1] ?? "missing" } }
      : /WORKER_FINAL_MESSAGE/.test(last) ? { text: "REPORTED_TO_USER" } : /running in background|background with ID/i.test(last) ? { text: "STARTED" } : { text: "STILL_AVAILABLE" };
    start(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--model", "claude-scripted", "--allowedTools", "Bash,Read", "--strict-mcp-config", "--setting-sources", ""],
      { ANTHROPIC_BASE_URL: base, ANTHROPIC_API_KEY: "local-fixture", CLAUDE_CONFIG_DIR: home, HOME: lab, USERPROFILE: lab, CODEX_HOME: path.join(lab, "no-codex"), CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", ...(process.env.CLAUDE_CODE_GIT_BASH_PATH ? { CLAUDE_CODE_GIT_BASH_PATH: process.env.CLAUDE_CODE_GIT_BASH_PATH } : {}) });
    const events = []; createInterface({ input: child.stdout }).on("line", line => { try { events.push(JSON.parse(line)); } catch {} });
    say = text => write({ type: "user", message: { role: "user", content: text } });
    turns = () => events.filter(event => event.type === "result").length;
    reports = () => JSON.stringify(events.filter(event => event.type === "assistant"));
  }
  const started = Date.now();
  say("DELEGATE_NOW"); await until(() => turns() >= 1, "submission turn");
  assert.match(reports(), /STARTED/); assert.equal(existsSync(path.join(work, "worker.txt")), false, "the turn ended while the worker was still running");
  say("are you there?"); await until(() => turns() >= 2, "ordinary turn during the run"); assert.match(reports(), /STILL_AVAILABLE/);
  await wait(3000); const idle = requests.length; await wait(3000);
  assert.equal(requests.length, idle, "no model call while idle: nothing polls"); assert.equal(turns(), 2);
  const released = Date.now(); writeFileSync(go, "");
  await until(() => /REPORTED_TO_USER/.test(reports()) && turns() >= 3, "automatic report after completion");
  const reportedMs = Date.now() - released; await wait(3000);
  assert.equal(turns(), 3, "exactly one automatic turn"); assert.equal(requests.length - idle, 2, "one retrieval and one report");
  assert.equal(readFileSync(path.join(work, "worker.txt"), "utf8"), "done"); assert.deepEqual(readdirSync(work), ["worker.txt"], "no worktree or branch");
  const outcome = JSON.parse(readFileSync(path.join(runDirectory, "host-e2e", "outcome.json"), "utf8")); assert.equal(outcome.adapterStatus, "completed");
  const delivery = JSON.parse(readFileSync(path.join(runDirectory, "host-e2e", "delivery.json"), "utf8")); assert.ok(delivery.collectedAt);
  if (host === "codex") assert.equal(delivery.wake.status, "queued");
  console.log(JSON.stringify({ host, version: spawnSync(executable, ["--version"], { encoding: "utf8", env }).stdout.trim(), automaticTurns: 1, modelCallsWhileIdle: 0, modelCallsAfterCompletion: 2, completionToReportMs: reportedMs, totalMs: Date.now() - started, delivery }, null, 2));
} catch (error) {
  console.error(error.message, "\nrequests:", JSON.stringify(requests.map(({ last, move }) => [last.slice(-500), move])).slice(0, 5000), "\nstderr:", stderr); process.exitCode = 1;
} finally {
  const closed = new Promise(done => child ? child.once("exit", done) : done()); child?.stdin.end();
  await Promise.race([closed, wait(5000).then(() => { if (child.exitCode === null) { if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" }); else child.kill("SIGKILL"); } return closed; })]);
  server.closeAllConnections(); server.close(); rmSync(lab, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  process.exit(); // A host grandchild may still hold an inherited pipe.
}
