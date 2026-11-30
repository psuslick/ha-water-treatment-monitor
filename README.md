# Water Treatment Monitor

**v2.0.2 — automatically repairs/version-busts the Water Treatment Lovelace resource so the browser loads the current History/Admin frontend. Preserves v2.0.0 softener and meter inputs, calcite/Big Blue maintenance history, and all RC10 data protections. Locally tested; live UI not yet verified.**

A local Home Assistant integration for tracking individual well-pump cycles, recording versions of softener and neutralizer regeneration schedules, comparing *expected* backwash windows with observed pump behavior, and logging pH samples.

## Key properties

- Monitors one user-selected binary sensor (`on` means energized). **Never starts or controls a pump or a treatment valve.**
- Archives individual ON/OFF observations and verified completed cycles in `/config/water_treatment_monitor.sqlite3` using indexed SQLite transactions. Preserves the original observation records for years unless manually removed or the storage fails.
- On initial setup, optionally sets the **commissioning/testing boundary** as an ISO 8601 timestamp with timezone offset. The integration preserves *all recoverable* historical observations, including those before this boundary, while automatically classifying pre-boundary completed runs as **Testing** and excluding them from normal pump statistics. No existing records are deleted. A manually reviewed run may be individually reclassified with an audit entry.
- Imports all available Recorder history on setup (up to a thirty-year query horizon), and deduplicates existing transitions. This can be a substantial one-time query; it cannot recover history already purged by Recorder. User-facing historical display supports up to thirty years. Future restarts remain deduplicated.
- Keeps editable, effective-dated water-softener and neutralizer schedules, manual regeneration events, timestamped pH measurements, and optional manually observed softener-capacity percentages, calcite additions (lb), Big Blue filter replacements, and Culligan meter display readings (daily or cumulative gallons), with correction audit history.
- A read-only **History** tab and admin-only **Admin** tab share an identical cross-record table with server-side sorting/filtering/search/pagination. Admin users can edit one row at a time; observed pump timestamps are immutable. Incomplete ON observations and data gaps are displayed without made-up durations.
- Graphs expected backwash times versus pump relay activity, pump starts *inside* a window versus runs *overlapping* it, active seconds per treatment phase, daily split runtimes, and per-run duration outliers. Expected does not mean confirmed; pressure-tank storage may allow regeneration without a pump start.
- Shows day/week/month/year statistics from the archive and flags incomplete observation coverage.
- Creates an automatic consistent local SQLite snapshot approximately weekly, retains **all** snapshots indefinitely with **no automatic pruning**, and supports manual snapshots and on-demand CSV ZIP export. Monitors backup directory usage and available disk space with configurable thresholds, dashboard health, and change-triggered persistent Home Assistant notifications. Off-device Home Assistant backups and their successful restores remain the operator's responsibility.
- Dashboard-only pH testing reminders (configurable interval; 0 disables).

## HACS installation (no scripts)

HACS only accepts a properly structured **public GitHub repository** for a custom repository. This deliverable is the repository source preconfigured for **https://github.com/psuslick/ha-water-treatment-monitor**. The repository upload, CI results, GitHub release, and HACS installation still need verification. No metadata edits or install scripts are required; see [PUBLISHING.md](PUBLISHING.md).

1. In HACS, open the menu → **Custom repositories**. Add the real GitHub repository URL and choose **Integration**. Download the selected version. A prerelease may require enabling prerelease downloads. [HACS documentation](https://hacs.dev/docs/faq/custom_repositories/).
2. Restart Home Assistant. Open **Settings → Devices & services → Add integration → Water Treatment Monitor**.
3. Select the pump **binary sensor**. If some of the sensor's historical states were commissioning tests, enter the **commissioning/testing boundary timestamp**, e.g. `2026-01-01T12:00:00-05:00`. Leave it blank **only when all recoverable history can be treated as valid**. Timestamp must include the timezone offset. This timestamp is retained as a Testing classification boundary. Existing configured values are not changed by this update.
4. Confirm the integration starts and the initial Recorder backfill status finishes before trusting baseline statistics.
5. **The integration manages its own Lovelace module resource in storage mode.** On startup it updates a previously registered `/water_treatment_monitor/water-treatment-card.js` resource (even with the observed leading whitespace) to `/water_treatment_monitor/water-treatment-card.js?v=2.0.2` via the Home Assistant resource collection API. This is a persistent configuration change limited to this integration's own resource; unrelated resources remain untouched. YAML resource mode still requires manual administration. A previously open browser may need a document reload to fetch the new resource list.
6. Once, create a **Water Treatment** dashboard in UI storage mode and paste [`water_treatment_dashboard.yaml`](water_treatment_dashboard.yaml) into its raw configuration editor. HACS **does not automatically create or update the Lovelace dashboard**.
7. Save actual controller schedules in the card (or mark `demand` / `unknown` if future dates cannot be predicted). Record manual cycles only where you have independent evidence. Enter pH results from measured samples.
8. Complete [`VALIDATION.md`](VALIDATION.md) before declaring the integration operational.

**Do not enable old Water Treatment YAML monitoring automations simultaneously.** Older Local Calendar records are not automatically migrated into the SQLite archive. This integration does not delete or modify them.

## HACS versus manual installation

HACS installs and updates only the files under `/config/custom_components/water_treatment_monitor/`. Because the frontend code is bundled there, it updates with Python code. The dashboard YAML is a **one-time manual import** and still needs intentional manual layout updates. The SQLite archive and snapshots live elsewhere in `/config`, so normal HACS code updates do not replace them. **Version 2.0.0 migrated SQLite schema 3 to 4; version 2.0.2 preserves schema 4 unchanged**, so take and retain a verified off-device backup before updating. HACS itself is not a data backup system.

On a manual installation, copy **only** `custom_components/water_treatment_monitor/` to the matching directory in your HA `/config/`, restart and complete steps 2 onward. Do not copy repository tests, workflows or the README into HA.

## Historical and correctness limits

- Sensor relay continuity is an assumption, not independent verification that a motor ran. Availability gaps and partial ON intervals should not be treated as complete pump cycles.
- Archives are never automatically purged, but without an off-device copy they are vulnerable to disk loss or filesystem corruption.
- An expected backwash with zero pump starts is a **review candidate**, not proof the controller failed.
- Demand-based regeneration and unknown recurrence do not generate fictitious scheduled windows.
- Averages over incomplete periods are labeled as partial; they are not historical estimates of data not observed.
- Graph timestamps use browser-local time; recurrence and daily aggregation use the Home Assistant timezone. When traveling, check timestamps carefully.
- Updates are designed to preserve previously archived observations. A configuration-entry change to a different source is refused rather than silently combining data.

## Project layout

```text
custom_components/water_treatment_monitor/
  __init__.py config_flow.py const.py db.py analysis.py sensor.py websocket.py
  manifest.json strings.json translations/en.json
  frontend/water-treatment-card.js
  brand/icon.png
hacs.json
water_treatment_dashboard.yaml
.github/workflows/validate.yml
```

All publishing and installation steps are graphical; **you do not run setup scripts or terminal commands**. The `tests/` directory is for GitHub-hosted automated validation only. This is a locally validated source release awaiting deployment. Standalone tests, compilation and packaging checks are useful but do **not** prove Home Assistant runtime compatibility or safe years-long retention. No change to any existing HA installation is implied by this repository.

### Existing pH input-button helper (optional; retained from RC7)

The Water Treatment card has its own independent timestamped pH entry form. A pre-existing Home Assistant input_button only records its press timestamp unless something listens for it. To enable it as an alternative entry path without an automation or YAML: select a button helper and numeric pH input together under **Water Treatment Monitor → Configure**. A button press records a **treated-water** pH sample with timestamp and audit entry. Configure no helpers to disable this path. Changing options reloads the integration; the database is preserved.

Errors in the dashboard pH form display next to the pH form; successful saves show explicit confirmation even when the historical sample is outside the selected chart range. The form leaves new pH readings **blank** until an actual measured value is entered; it never assumes a normal value.

**Compatibility note:** The RC6 unload hook called `ConfigEntry.async_unload()` recursively and could leave the integration in `failed_unload` after saving pH options. RC7 removes the recursive call; Home Assistant runs `entry.async_on_unload` cleanup automatically after a successful platform unload. Because RC6 may already be wedged, **perform a full Home Assistant Core restart after installing v2.0.2**. The existing options, pump binding, and SQLite archive are not recreated or deleted. Review `QUICK_START.md` for live checks.

## v2.0.0 scope and remaining work

**Available now in source:** preserved pump observations and audit history; 30-year Recorder query horizon (limited by actual Recorder retention), classifications, History and Admin tables, long-lived SQLite snapshots and space alerts, visible admin entry controls, recorded softener percentage trend, pH trend, calcite-addition logs in pounds, Big Blue replacement logs, and manual Culligan water-meter readings distinguished as daily/cumulative. See [FEATURE_STATUS.md](FEATURE_STATUS.md) for exact feature-by-feature status.

**Not yet implemented:** projected household gallons from pump runtime; proactive softener capacity-exhaustion predictions; reliable reactive classification of unscheduled softener/neutralizer cycles; inferred-event alerts; pressure, flow and PumpSaver telemetry; restoration of delayed-demand behavior on the physical Culligan controller. These are not safe to infer solely from a binary pump relay or a handful of manual readings.

**Important limitations:** Home Assistant's backup configuration must actually include the archive and produce recoverable off-device backups. A local snapshot is not protection against NVMe failure. The CSV ZIP WebSocket export remains subject to a 16 MiB payload limit. The current 8-lane timeline deliberately leaves uncalibrated suspected/forecast rows marked unavailable.

**Rollback:** v2.0.0 migrates schema 3 → 4. To revert to RC10 or earlier, restore the **pre-upgrade SQLite database** from an off-device backup along with the old integration code. Simply replacing the code after migration is unsupported. No records, old pH duplicates, or backups are automatically deleted.

### pH submission protection retained from RC10

Manual pH submission is one-shot, and the new maintenance/capacity forms also reset after a successful save. All create requests use stable retry tokens: the form is replaced by confirmation and another sample requires an explicit new action. The server stores a transactionally consistent request receipt to make retries safe. Deliberately distinct measurements may share the same pH value. Existing duplicate records are not silently consolidated or removed.

## v2.0.2 — Source-managed frontend refresh

Your November 30 screenshot showed RC7 navigation while Home Assistant reported v2.0.1 installed. On startup, this integration now locates its previously registered storage-mode Lovelace resource and updates the URL to `/water_treatment_monitor/water-treatment-card.js?v=2.0.2`. It also normalizes the observed leading-tab URL typo. The update preserves the resource ID, other resources, and dashboard structure, and uses the supported Lovelace resource storage API. If multiple matching resources exist, it refuses to choose; YAML-mode resources are not changed. This intentionally updates the WTM resource configuration after you install and start this release. To verify, check resource readback and the `v2.0.2` frontend version label. An already-open browser may need to reload its document.

### Historical v2.0.1 notes (superseded for frontend resource handling)

## v2.0.1 — Admin tab is resolved from the authenticated user

The Water Treatment card previously decided visibility using `hass.user.is_admin` but re-rendered mainly when the pump state changed. If the HA user was populated later, Admin and **Record softener %** could remain invisible even for an administrator. The WebSocket `get` response now includes `can_admin` derived from `connection.user.is_admin`; the card uses that server-provided value and reacts to user-context changes. The backend still independently enforces `require_admin` on all write endpoints.

The card displays its frontend version (`v2.0.1`) next to its title for troubleshooting. In v2.0.1, frontend resource handling was unchanged. **This limitation is addressed in v2.0.2** by source-managed, targeted resource URL registration. Manual Home Assistant resource edits are not part of the upgrade procedure. No schema migration, archive changes, device actions or data creation are required.
