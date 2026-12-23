# Background submission adapter

This adapter lets `codex-background` submit any registered `*-delegate` relay. `delegate_submit` returns a run ID after dispatch, the server resumes the submitting Codex thread when the run closes, and `delegate_result` returns the outcome. `delegate.mjs` offers the same run to shell hosts such as Claude Code. The original blocking tools remain available. [Simple delegation](../../docs/DELEGATION.md) is the user guide.

The packaged skills already include this extension. For upstream synchronization only, apply [the adapter patch](opencode-submit.patch) to a dedicated local copy of the pinned standalone skills. The [upstream guide](../../docs/DELEGATE-UPSTREAM.md) identifies the compatible revision and explains how to install those skills. Use PowerShell with absolute paths to the checkout and the local skills directory.

The patch includes portions of the upstream skills under their [MIT license](../../vendor/delegate-skills/LICENSE).

```powershell
$patch = Join-Path $bridgeCheckout 'adapters/codex-background-submit/opencode-submit.patch'
Push-Location $localSkillsDirectory
try {
    git apply --check $patch
    if ($LASTEXITCODE -ne 0) { throw 'The local skills do not match the adapter base.' }
    git apply $patch
    if ($LASTEXITCODE -ne 0) { throw 'Could not apply the adapter.' }
} finally {
    Pop-Location
}
```

Use the installed support skill's setup instructions for the existing registry. Keep the MCP helper disabled while idle. Start or temporarily enable it for authorized work and reload the MCP connection to discover the adapter tools. Keep the owning server available while any caller has a live job, pending request, or uncollected result. The final caller stops the idle instance and restores the disabled configuration after verifying shared ownership. Closing the owning connection can abort a live job.

Save the run ID after `delegate_submit`, continue independent work, and use `delegate_result` once when the completion message starts a turn, or at the join. Review the terminal report and actual diff, rerun required checks, and integrate under the applicable repository policy. The patch file keeps its original name.

To verify the patched copy, run `node --test codex-background/scripts/server.test.mjs codex-background/scripts/delegation.test.mjs` from the skills directory. Once active work is collected and its helper is idle, rollback uses `git apply -R --check` and `git apply -R` from the same directory.
