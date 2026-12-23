import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the Desktop orchestrator and planning skill require the same dispatch workflow and keep simple delegates outside Bridge", () => {
  const sources = [
    "../codex/agents/principal-engineer-orchestrator.toml",
    "../skills/bridge-plan/SKILL.md",
  ];
  for (const source of sources) {
    const policy = readFileSync(new URL(source, import.meta.url), "utf8");
    for (const requirement of [
      /never activate disabled frameworks such as Superpowers/i,
      /multi-agent-balanced/,
      /opencode-delegate/,
      /codex-delegate/,
      /agy-delegate/,
      /delegate_submit/,
      /same Codex Desktop chat/,
      /selected account profile/,
      /run or job ID/,
    ]) {
      assert.match(policy, requirement, source);
    }
  }
  const serverSource = readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.match(serverSource, /Simple delegation stays outside Bridge/);
  assert.match(serverSource, /ONLY when the user explicitly requests Bridge/);
});
