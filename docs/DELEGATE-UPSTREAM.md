# Preserve the author's delegate workflows

The original skills come from
[amElnagdy/delegate-skills](https://github.com/amElnagdy/delegate-skills), pinned at
[`3aa72d681a79e2a9d09bd9a316353003ae1cb4a7`](https://github.com/amElnagdy/delegate-skills/tree/3aa72d681a79e2a9d09bd9a316353003ae1cb4a7/skills).
Files under `vendor/delegate-skills/upstream/skills/` preserve that revision with the
MIT-licensed background submission for every worker (`delegate_submit`, `delegate_result`, thread
resume, worker options, workspace claims and the `delegate.mjs` command), OpenCode 2.x
`--standalone` and check-receipt extensions applied to `codex-background` and
`opencode-delegate` (submission extension also documented in
[adapters/codex-background-submit](../adapters/codex-background-submit/README.md)).
The installer adds attribution and license files separately.

Any ordinary delegation request that does not explicitly name Bridge defaults to the
corresponding standalone skill (such as `opencode-delegate` or `codex-delegate`):
prepare a bounded brief, invoke its relay or `delegate_submit`, interpret its result,
and review the actual changes. Its selected workspace and permissions govern execution.
Agent MCP Bridge does not add a mandatory worktree, locks or integration receipts to it.
For Codex background orchestration, `codex-background` provides both the completion wait
(`delegate_run`) and immediate submission (`delegate_submit`), after which the server resumes the
thread for one result lookup (`delegate_result`). See [Simple delegation](DELEGATION.md).

The `bridge-delegate-*` guides are separately named adaptations used **only** when the
user explicitly requests Bridge. Their managed Direct and Queue execution keep Bridge's
existing worktrees, locks and reviewed integration. Installing Bridge never routes ordinary
delegation into Bridge adaptations. Keep independent jobs away from files and resources
owned by active Bridge jobs.

## Installation and updates

`node bin/install.js` installs `--standalone-delegates all` by default (use
`--standalone-delegates none` or explicit keys to override); the selection
retains the standalone scripts, references and helper relationships. `--delegates` selects
managed Bridge guides and is a separate option. Existing local modifications must be
backed up and reviewed before replacing a personal installation. Installation does not
itself start a provider job, configure accounts, bootstrap a service or authorize commits.

The two documented compatibility extensions are reproducible from the pinned upstream skills with the [reviewed patch](../adapters/codex-background-submit/opencode-submit.patch). Apply it once to a clean upstream staging directory and compare all files with the vendored tree. The public installation already includes these changes. Setup adds a link to a shared background brief at render time. The marketplace archive keeps nested entrypoints exact and includes the policy once in its root.

Keep other compatibility changes and local routing preferences out of the vendored originals.
If a new runtime needs a change, review an upstream update or maintain a distinctly named
adapter with its own documented compatibility; do not silently patch the original skill.
An upstream update must review the new revision, compare the complete file inventory and
contents, preserve MIT notices, and regenerate `skill-package-manifest.json`.

Verify local packaging with:

```powershell
node bin/skill-package.js --check
node --test tests/skill-package.test.js
```

These checks establish packaging fidelity and integrity, not successful inference or
provider authentication. Follow each original skill's platform and provider requirements.
