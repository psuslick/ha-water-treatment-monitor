# RC10 validation — focused pH duplicate-submission correction

**Source:** Complete RC9 baseline with a focused pH frontend + WebSocket + database mutation safeguard. All existing telemetry, display, and backup functionality remains. SQLite stays at schema 3 and all existing sample rows remain intact.

## Local automated validation

- `python -m pytest -q tests`: 34 tests passed (includes new persisted-request-receipt, replay, changed-payload conflict, and legacy-data-preservation cases).
- `node --check` of the custom dashboard JavaScript: passed.
- `node tests/test_frontend.cjs`: passed.
- `node tests/test_timeline.cjs`: passed.
- `node tests/test_ph_submission.cjs`: passed.
- Chromium real DOM test using a local HA WebSocket mock: two rapid form submissions produce **one** mutation; after saving, the original pH form is replaced by confirmation; **Record another pH sample** is required to unlock new entry.
- No full HA integration runtime or actual network-disconnection simulation was performed; browser-level source tests and mock requests cannot prove all live behavior.

## Manual post-deployment checks

1. GitHub Actions local-tests, hacs, and hassfest jobs pass on the uploaded commit. Prerelease tag matches the validated commit.
2. Confirm HACS download, Core restart, browser hard refresh, and JavaScript resource correctness.
3. Confirm Archive Health remains healthy, pump history/counts and snapshot health unchanged, and History/Admin sorting/filtering still function.
4. At the next **genuine** pH measurement, submit once; verify the confirmation replaces the form and the new record exists once in the archive and audit.
5. Confirm the prior 24 duplicate extras have **not** been auto-deleted. Use the separate duplicate review report for a deliberate cleanup decision.
6. Check HA Core logs for new Water Treatment Monitor errors.

**Rollback:** RC9 code may be restored without a SQLite schema rollback. Receipt metadata is additive and ignored by RC9. Preserve independent HA backups nonetheless.
