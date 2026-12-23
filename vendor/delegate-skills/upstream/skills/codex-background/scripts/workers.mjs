/** Structured run options -> each relay's own flags. Nothing is guessed: an unmapped option is refused. */
const std = { model: '--model', effort: '--effort', readOnly: '--read-only', session: '--session', resumeLast: '--resume-last' };
const omit = (...keys) => Object.fromEntries(Object.entries(std).filter(([key]) => !keys.includes(key)));
export const WORKER_FLAGS = Object.freeze({
  agy: { ...std, session: '--conversation' },
  aider: omit('effort', 'session'),
  claude: std,
  cline: { provider: '--provider', model: '--model', readOnly: '--plan' },
  codex: std,
  commandcode: { ...std, resumeLast: '--continue-last' },
  copilot: std,
  cursor: omit('effort'),
  grok: std,
  kimi: omit('effort', 'readOnly'),
  muse: omit('resumeLast'),
  omp: { ...std, provider: '--provider', effort: '--thinking' },
  opencode: { ...std, provider: 'model-prefix', effort: '--variant' },
  pi: { ...omit('effort'), provider: '--provider' },
  qoder: { model: '--model', session: '--resume', resumeLast: '--resume-last' },
  vibe: { readOnly: '--plan-only', session: '--session', resumeLast: '--resume-last' },
  warp: { model: '--model', session: '--conversation' },
  zcode: omit('model', 'effort'),
});
export const OPTION_KEYS = ['provider', 'model', 'effort', 'readOnly', 'session', 'resumeLast'];
const names = flag => arg => arg === flag || arg.startsWith(`${flag}=`);

export function workerArgs(worker, options, relayArgs) {
  const flags = WORKER_FLAGS[worker] ?? {};
  const chosen = {};
  for (const key of OPTION_KEYS) {
    const value = options[key];
    if (value === undefined || value === null || value === false) continue;
    if (['readOnly', 'resumeLast'].includes(key) ? value !== true : typeof value !== 'string' || !value.trim() || value.startsWith('-') || value.includes('\0')) throw Error(`Invalid ${key}`);
    if (!flags[key]) throw Error(`The ${worker} relay has no ${key} option. Supported: ${Object.keys(flags).join(', ') || 'none; use relayArgs'}. Nothing was started.`);
    if (relayArgs.some(names(flags[key]))) throw Error(`${key} is also set in relayArgs; pass it once`);
    chosen[key] = value;
  }
  if (chosen.session && chosen.resumeLast) throw Error('Use either session or resumeLast');
  if (flags.provider === 'model-prefix' && chosen.provider) {
    if (!chosen.model) throw Error(`${worker} selects its provider through the model; pass model too`);
    const slash = chosen.model.indexOf('/');
    if (slash < 0) chosen.model = `${chosen.provider}/${chosen.model}`;
    else if (chosen.model.slice(0, slash) !== chosen.provider) throw Error(`provider ${chosen.provider} conflicts with model ${chosen.model}`);
  }
  const args = [];
  for (const [key, value] of Object.entries(chosen)) {
    if (flags[key] === 'model-prefix') continue;
    args.push(flags[key]); if (value !== true) args.push(value);
  }
  return args;
}

/** Only a run known to be read-only skips the writer claim. Unknown means writer. */
export function isReadOnly(worker, args) {
  const after = flag => { const i = args.indexOf(flag); return i < 0 ? undefined : args[i + 1]; };
  if (args.some(arg => /^--(dangerously|yolo|force)/.test(arg))) return false;
  if (worker === 'agy') return false; // Its read-only run sandboxes the terminal, but the Edit tool can still write.
  if (['codex', 'grok'].includes(worker) && args.includes('--sandbox')) return after('--sandbox') === 'read-only';
  if (worker === 'opencode' && args.includes('--agent')) return after('--agent') === 'plan';
  if (worker === 'zcode' && args.includes('--mode')) return after('--mode') === 'plan';
  const flag = WORKER_FLAGS[worker]?.readOnly;
  return Boolean(flag && args.includes(flag));
}
