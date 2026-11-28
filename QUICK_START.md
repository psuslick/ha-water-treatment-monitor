# Water Treatment Monitor v2.0.0 RC10 — pH duplicate submission fix

**RC10 builds on RC9** and fixes repeated pH submission. The archive remains SQLite schema 3; the new request receipts use existing metadata storage. **No historical pH samples are automatically deleted or merged.** All RC9 timeline features remain.

## Before updating

- In Home Assistant, create and retain an **off-device backup** that includes `/config/water_treatment_monitor.sqlite3` and the relevant integration files. Never delete the database or remove/recreate the integration entry to perform an update.
- Your existing configured resource should remain `/water_treatment_monitor/water-treatment-card.js` — with **no leading tab or space**. Do not create a duplicate resource entry.

## Manual publication: GitHub and HACS only

1. Extract the complete RC10 ZIP supplied by the assistant.
2. Open your existing GitHub repository **psuslick/ha-water-treatment-monitor**. Upload the extracted repository contents, replacing their previous versions in the **repository root** (not the ZIP as a single file). Include `.github/workflows/validate.yml` and the full `custom_components/water_treatment_monitor/` tree.
3. Commit the replacement. Inspect **Actions → Validate integration** and confirm all three jobs (`local-tests`, `hacs`, `hassfest`) pass. Stop rather than publish on validation failure.
4. Publish a new **prerelease** tag `v2.0.0rc10` pointing to the validated commit. Do not move or overwrite older tags.
5. From Home Assistant's HACS/Marketplace, download the newly offered RC10 release. Do **not** remove the existing integration entry.
6. Perform a full **Home Assistant Core restart** to ensure the integration's static JavaScript is refreshed; do not restart or change the water-treatment equipment.
7. Open **Water Treatment** and hard-refresh the browser (`Ctrl+Shift+R`). If the old graph persists, check that the card's registered dashboard resource URL is correct and HACS updated the integration files. Do not add a duplicate resource.

## Verify the pH duplicate-prevention fix

1. Before installation: retain an off-device HA backup; optional CSV ZIP export is useful for comparing exact pH row IDs and counts. No existing duplicates are removed by this update.
2. After the restart/hard-refresh, open **Admin → Add a new record → Add pH measurement** (or legacy Entries view if it is still accessible) and use a real measured pH value only. Do **not** create test measurements in your production archive.
3. After one real save, verify the form is replaced by a confirmation identifying the saved record and a **Record another pH sample** button. The previous form should no longer accept a second Enter/click.
4. Use **Record another pH sample** only for an actually distinct sample. Verify that existing history, audit entries, and chart data remain present.
5. If you suspect a network retry, do not manually resubmit with a fresh form: use History to verify the original record first. Server-side retries with the same request token return the original record ID.
6. The 24 preexisting extra duplicate records from the November 11 export **remain**. Review them by unique ID before using existing admin Delete controls; deletion is audited and must be explicitly chosen by the operator.

## Verify the corrected timeline

1. In **Overview**, select a period containing genuine pump runs (e.g. **24 hours**).
2. Confirm the timeline contains eight separate labeled rows, with **time progressing horizontally** and each real event drawn as a colored rectangle/tick in its own lane.
3. Hover over a **short pump run**. A readable floating tooltip should show its original ON and OFF timestamps, measured duration, and context. Move a few pixels beside the bar; nearby hit detection should still find the record.
4. Select **Timeline zoom → 1 hour**, use **Earlier** until the desired run is visible, and hover again. A readable short-duration label should appear inside a block when it is sufficiently wide.
5. Click a colored event block to zoom directly around its time; keyboard focus followed by Enter also zooms. Navigate to **Analysis**, hover over a scatter point and daily chart bar; verify readable tooltips. If you have pH readings, verify pH chart points also show detail when displayed within the selected analysis range.
6. Check the neutralizer scheduled row against the real controller schedule. A scheduled block is **not evidence that the valve actuated**. The currently configured softener uses demand cadence and cannot predict fixed future regeneration dates from its schedule alone.
7. Confirm **History** stays read-only and **Admin** retains editable records with the same archive data. Confirm `sensor.water_treatment_archive_health` remains `healthy` and pump history is unchanged.

## Intentionally unavailable predictions

- **Suspected regeneration** is a reserved lane for a future calibrated retrospective detector. It currently reports that its model is unavailable rather than drawing speculative bars.
- **Proactive softener forecast** is a reserved lane until sufficient real controller-capacity measurements and predictive validation exist.
- The November 11 pH duplicates remain in the archive for operator review. RC10 prevents repeated saves of a single prepared pH entry.

**Rollback:** Because RC10 does not alter the schema version or rewrite records, returning to RC9 while retaining the schema-3 archive is supported as a code rollback. Previous request receipts may remain as harmless metadata. Preserve the original backup as insurance. This release is not runtime-verified on the operator's HA instance until the post-update checks succeed.

No install scripts, terminal commands, direct repository changes, or HA state writes are performed by the assistant.
