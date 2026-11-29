# Water Treatment Monitor v2.0.0 — GUI-only update

This is the first stable-numbered package after RC10. **The source ZIP does not change GitHub or Home Assistant itself.** Never remove/recreate the existing integration to install it.

## Before updating: non-negotiable data protection

1. In Home Assistant, create an **off-device backup** and confirm it includes `/config/water_treatment_monitor.sqlite3` and any relevant app data. The SQLite archive is in `/config`, separate from HACS integration code. Use an HA backup and retain it off-device before upgrading. A previous v3 archive is needed to roll back to RC10 after the schema-4 migration.
2. Do not delete existing pH records, the integration config entry, old database or local snapshots. The v2.0.0 code migrates the existing archive **additively from schema 3 to 4** on first setup.
3. Confirm the existing dashboard JavaScript resource remains exactly `/water_treatment_monitor/water-treatment-card.js` (no leading whitespace), type **JavaScript Module**. Do not add a duplicate resource.

## Publish in GitHub, install in HACS (no scripts)

1. Extract this entire source ZIP locally. Open your existing public GitHub repository **psuslick/ha-water-treatment-monitor**, use its web upload controls to replace the repo files with the extracted contents (not the ZIP itself or a containing folder). Preserve the `.github/workflows/validate.yml` and `custom_components/water_treatment_monitor/` paths.
2. Commit. Inspect **Actions → Validate integration**; confirm `local-tests`, `hacs`, and `hassfest` succeed before releasing.
3. Create a **new release** and new tag `v2.0.0` from that commit. Version in `manifest.json` is `2.0.0`. Do **not** overwrite the historical RC10 tag. Mark as ordinary release rather than a prerelease if the validation passed.
4. Download/update through **HACS/Marketplace**, then fully **restart Home Assistant Core**. Do not restart the well pump or treatment controllers.
5. Refresh the Water Treatment dashboard browser cache. Confirm archive health reports `healthy` and saved pump/pH history survives.

## Verify the newly accessible inputs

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

**Rollback:** Restore your pre-upgrade schema-3 database from the retained off-device backup *together with* RC10 code. Simply downgrading the code after schema 4 is applied is not supported. This release has been validated locally, but only a post-HACS restart and data review can verify live behavior.
