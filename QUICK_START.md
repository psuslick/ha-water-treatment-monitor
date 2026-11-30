# Water Treatment Monitor v2.0.2 — GUI-only upgrade

This is an integration and frontend-resource repair patch to v2.0.1. **The source ZIP does not change GitHub or Home Assistant itself.** Never remove/recreate the existing integration to install it.

## Before updating: non-negotiable data protection

1. In Home Assistant, create an **off-device backup** and confirm it includes `/config/water_treatment_monitor.sqlite3` and any relevant app data. The SQLite archive is in `/config`, separate from HACS integration code. Use an HA backup and retain it off-device before upgrading. This patch retains the current schema-4 archive; no database migration is required when upgrading from v2.0.1.
2. Do not delete existing pH records, the integration config entry, old database or local snapshots. Version 2.0.0 already migrated the archive **additively from schema 3 to 4**. This 2.0.2 patch makes **no schema changes**.
3. **On startup the integration will update its own existing Lovelace resource in Home Assistant storage**, replacing the verified leading-tab URL with `/water_treatment_monitor/water-treatment-card.js?v=2.0.2`. This is a narrowly scoped persistent resource change made by the installed integration, not a change to any other resource or your dashboard layout. In YAML resource mode no automatic repair is attempted. No manual resource edits are required for the observed storage-mode setup.

## Publish in GitHub, install in HACS (no scripts)

1. Extract this entire source ZIP locally. Open your existing public GitHub repository **psuslick/ha-water-treatment-monitor**, use its web upload controls to replace the repo files with the extracted contents (not the ZIP itself or a containing folder). Preserve the `.github/workflows/validate.yml` and `custom_components/water_treatment_monitor/` paths.
2. Commit. Inspect **Actions → Validate integration**; confirm `local-tests`, `hacs`, and `hassfest` succeed before releasing.
3. Create a **new release** and new tag `v2.0.2` from that commit. Version in `manifest.json` is `2.0.2`. Do **not** overwrite the historical RC10 tag. Mark as ordinary release rather than a prerelease if the validation passed.
4. Download/update through **HACS/Marketplace**, then fully **restart Home Assistant Core**. Do not restart the well pump or treatment controllers.
5. Refresh the Water Treatment dashboard browser cache. Confirm archive health reports `healthy` and saved pump/pH history survives.

## Verify Admin visibility is fixed

1. After HACS installation, **fully restart Home Assistant Core**, then reopen the existing Water Treatment dashboard. Use a browser reload if it was already open.
2. Verify the card title displays **Water Treatment v2.0.2**. That identifies the *frontend* build, not just the installed HACS backend revision.
3. With a Home Assistant administrator account, the card's internal tabs should be **Overview · Analysis · History · Admin**. The backend sends an authenticated `can_admin` flag; if the role becomes available late, the card refreshes rather than remaining stuck in non-admin mode.
4. Choose **Admin → Softener %**. Enter an *actual* observed capacity reading only if you have one. Saving a test/fabricated value is not necessary for UI verification.
5. A non-admin account should see **Overview · Analysis · History** and should not be offered edit controls. Server-side `require_admin` continues to protect mutations.
6. If the browser does **not** show `v2.0.2`, check the Home Assistant log for the Water Treatment resource synchronization error and verify the resource URL using a read-only HA inspection. Reload the browser document once to pick up the changed resource list; do not edit or recreate the archive or dashboard.

## Verify the existing inputs

1. Under **Overview**, find **Softener measurements and maintenance**. Existing readings appear there independent of the graph's date range; new installations display `Not recorded`, not guessed values.
2. Use **Admin** (available to HA administrators) and its visible **Record readings and maintenance** buttons. Choose **Softener %** and enter the actual remaining percent displayed by the Culligan controller and the timestamp observed. Do not input an unmeasured value.
3. **Calcite added** — enter the date/time added, the actual amount in **pounds**, and optional notes. These events are additions to the neutralizer; they do not estimate remaining media. A successful save closes the entry form, requiring a new selection to add another event.
4. **Big Blue changed** — enter the replacement date/time, optional cartridge type/model, and notes. Do not confuse cartridge replacement with a backwash.
5. Optional **Culligan meter** — choose whether the displayed gallons represent **daily usage** or the **cumulative total**. The two are not interchangeable. These readings will support later calibration; they do not turn pump runtime into actual gallons yet.
6. Verify each save appears in **History** (read-only), with the same record and an Edit icon in **Admin**. History filters and sorting remain available. If records are outside the current date range, expand it before concluding they were lost.
7. Under **Analysis**, confirm **Recorded softener capacity (%)** and **pH measurement trend** are visible. Neither draws invented readings or an unvalidated gallon forecast.
8. Use Admin's **Export CSV ZIP** to confirm the three new CSV tables appear. Existing `ph_tests.csv`, pump history and audit log must remain unchanged by the migration.

## Pending design work (not part of this release)

- Calibrated volume model based on actual Culligan metering and pump timing, excluding known treatment windows; **no estimated gallons are emitted yet**.
- Softener exhaustion forecast (proactive), suspected-treatment-cycle detector (reactive), classification confidence and corresponding persistent notifications.
- Verification of Culligan delayed-demand regeneration settings; no physical equipment programming is performed by this integration.
- Longer-term pump-health baselines, optional pressure/flow/PumpSaver telemetry, and large-archive CSV streaming above the existing 16 MiB transport limit.

**Rollback:** v2.0.2 does not migrate the database. If reverting its code to v2.0.1, also revert the Lovelace resource URL/version to one matching the deployed code, using the backed-up HA configuration or an explicitly authorized resource change. v2.0.0 previously migrated SQLite schema 3 to 4; RC10 downgrade requires a pre-v2.0.0 database backup. Live behavior can be verified only after installation.
