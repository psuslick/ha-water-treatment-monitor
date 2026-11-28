> **RC10 pH correction:** A submitted pH measurement is completed once and replaced by a confirmation. Durable per-request receipts prevent duplicate inserts on retry; RC9 interactive charts and timeline remain unchanged. Existing duplicate records are not automatically removed.

> **RC9 visual correction:** Eight horizontal event lanes, zoomable time axis, and reliable pointer/keyboard event tooltips. Proactive softener forecast and reactive suspected-regeneration classification remain uncalibrated and intentionally unpopulated; no fictional treatment events are rendered. No SQLite migration from RC8. See `QUICK_START.md` and `VALIDATION.md`.

# Water Treatment Monitor

**v2.0.0 RC10 — pH submission correction on top of RC9 interactive timeline — observational only, not production-verified.**

A local Home Assistant integration for tracking individual well-pump cycles, recording versions of softener and neutralizer regeneration schedules, comparing *expected* backwash windows with observed pump behavior, and logging pH samples.

## Key properties

- Monitors one user-selected binary sensor (`on` means energized). **Never starts or controls a pump or a treatment valve.**
- Archives individual ON/OFF observations and verified completed cycles in `/config/water_treatment_monitor.sqlite3` using indexed SQLite transactions. Preserves the original observation records for years unless manually removed or the storage fails.
- On initial setup, optionally sets the **commissioning/testing boundary** as an ISO 8601 timestamp with timezone offset. RC9 now preserves *all recoverable* historical observations, including those before this boundary, while automatically classifying pre-boundary completed runs as **Testing** and excluding them from normal pump statistics. No existing records are deleted. A manually reviewed run may be individually reclassified with an audit entry.
- Imports all available Recorder history on setup (up to a thirty-year query horizon), and deduplicates existing transitions. This can be a substantial one-time query; it cannot recover history already purged by Recorder. User-facing historical display supports up to thirty years. Future restarts remain deduplicated.
- Keeps editable, effective-dated water-softener and neutralizer schedules, manual regeneration events, timestamped pH measurements, and optional manually observed softener-capacity percentages, with correction audit history.
- A read-only **History** tab and admin-only **Admin** tab share an identical cross-record table with server-side sorting/filtering/search/pagination. Admin users can edit one row at a time; observed pump timestamps are immutable. Incomplete ON observations and data gaps are displayed without made-up durations.
- Graphs expected backwash times versus pump relay activity, pump starts *inside* a window versus runs *overlapping* it, active seconds per treatment phase, daily split runtimes, and per-run duration outliers. Expected does not mean confirmed; pressure-tank storage may allow regeneration without a pump start.
- Shows day/week/month/year statistics from the archive and flags incomplete observation coverage.
- Creates an automatic consistent local SQLite snapshot approximately weekly, retains **all** snapshots indefinitely with **no automatic pruning**, and supports manual snapshots and on-demand CSV ZIP export. Monitors backup directory usage and available disk space with configurable thresholds, dashboard health, and change-triggered persistent Home Assistant notifications. Off-device Home Assistant backups and their successful restores remain the operator's responsibility.
- Dashboard-only pH testing reminders (configurable interval; 0 disables).

## HACS installation (no scripts)

HACS only accepts a properly structured **public GitHub repository** for a custom repository. This deliverable is the repository source preconfigured for **https://github.com/psuslick/ha-water-treatment-monitor**. The repository upload, CI results, GitHub release, and HACS installation still need verification. No metadata edits or install scripts are required; see [PUBLISHING.md](PUBLISHING.md).

1. In HACS, open the menu → **Custom repositories**. Add the real GitHub repository URL and choose **Integration**. Download the selected version. A prerelease may require enabling prerelease downloads. [HACS documentation](https://hacs.dev/docs/faq/custom_repositories/).
2. Restart Home Assistant. Open **Settings → Devices & services → Add integration → Water Treatment Monitor**.
3. Select the pump **binary sensor**. If some of the sensor's historical states were commissioning tests, enter the **commissioning/testing boundary timestamp**, e.g. `2026-01-01T12:00:00-05:00`. Leave it blank **only when all recoverable history can be treated as valid**. Timestamp must include the timezone offset. This timestamp is retained as a Testing classification boundary. Existing configured values are not changed by RC9.
4. Confirm the integration starts and the initial Recorder backfill status finishes before trusting baseline statistics.
5. Once, under **Settings → Dashboards → Resources**, register the JavaScript module `/water_treatment_monitor/water-treatment-card.js`. There is no separate frontend file to install, and future code updates use the same URL. If a stale card appears after an update, refresh the browser cache.
6. Once, create a **Water Treatment** dashboard in UI storage mode and paste [`water_treatment_dashboard.yaml`](water_treatment_dashboard.yaml) into its raw configuration editor. HACS **does not automatically create or update the Lovelace dashboard**.
7. Save actual controller schedules in the card (or mark `demand` / `unknown` if future dates cannot be predicted). Record manual cycles only where you have independent evidence. Enter pH results from measured samples.
8. Complete [`VALIDATION.md`](VALIDATION.md) before declaring the integration operational.

**Do not enable old Water Treatment YAML monitoring automations simultaneously.** Older Local Calendar records are not automatically migrated into the SQLite archive. This integration does not delete or modify them.

## HACS versus manual installation

HACS installs and updates only the files under `/config/custom_components/water_treatment_monitor/`. Because the frontend code is bundled there, it updates with Python code. The dashboard YAML is a **one-time manual import** and still needs intentional manual layout updates. The SQLite archive and snapshots live elsewhere in `/config`, so normal HACS code updates do not replace them. A future integration version **could migrate the database schema**, so take a verified off-device backup before updating. HACS itself is not a data backup system.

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

All publishing and installation steps are graphical; **you do not run setup scripts or terminal commands**. The `tests/` directory is for GitHub-hosted automated validation only. This is a pre-release developer build. Standalone tests, compilation and packaging checks are useful but do **not** prove Home Assistant runtime compatibility or safe years-long retention. No change to any existing HA installation is implied by this repository.

### Existing pH input-button helper (optional; retained from RC7)

The Water Treatment card has its own independent timestamped pH entry form. A pre-existing Home Assistant input_button only records its press timestamp unless something listens for it. To enable it as an alternative entry path without an automation or YAML: select a button helper and numeric pH input together under **Water Treatment Monitor → Configure**. A button press records a **treated-water** pH sample with timestamp and audit entry. Configure no helpers to disable this path. Changing options reloads the integration; the database is preserved.

Errors in the dashboard pH form display next to the pH form; successful saves show explicit confirmation even when the historical sample is outside the selected chart range. The form leaves new pH readings **blank** until an actual measured value is entered; it never assumes a normal value.

**RC9 compatibility note:** The RC6 unload hook called `ConfigEntry.async_unload()` recursively and could leave the integration in `failed_unload` after saving pH options. RC7 removes the recursive call; Home Assistant runs `entry.async_on_unload` cleanup automatically after a successful platform unload. Because RC6 may already be wedged, **perform a full Home Assistant Core restart after installing RC9**. The existing options, pump binding, and SQLite archive are not recreated or deleted. Review `QUICK_START.md` for live checks.

## RC9 scope, decisions and unresolved topics

**Implemented:** Additive schema-3 migration (run labels and capacity samples), full available Recorder import (30-year lookback cap), automatic Testing classification before the existing commissioning timestamp, individual audited pump-run labels, incomplete ON observations in History, read-only History versus administrator Admin tables, server-side filter/sort/page, manual capacity readings, unlimited retention of weekly local snapshots, disk space and backup health alerts, and dashboard pH reminders. The 8-lane timeline has genuine time-of-day ticks, near-bar pointer tooltips, keyboard focus and click-to-zoom; it deliberately leaves uncalibrated suspected-regeneration and proactive-exhaustion lanes explicitly unavailable rather than inventing inferred events.

**Not yet implemented or verified:** an accurate softener capacity forecast; confident softener-versus-neutralizer identification from pump timing alone; proactive persistent notifications for inferred events; a validated physical-controller regeneration-time change; a dedicated historical data-quality approval workflow beyond manual classification; controller-phase telemetry, pressure/flow sensing and PumpSaver integration. These need operational calibration and/or additional physical evidence; RC9 must not present speculative diagnoses as measured facts.

**Important limitations:** Existing backups include only what Home Assistant's configured backup covers; inspect off-device restore paths. The CSV ZIP export API has a 16 MiB transport limit, so a very large archive may eventually require a separate streaming/export design. A local snapshot is not an off-device backup. Initial full Recorder backfill may be slow on installations with unusually long Recorder retention; it is automatically deduplicated. This is not an independent failure protection system for well equipment.

**Upgrade safety:** RC8 previously migrated the dedicated SQLite database from schema 2 to 3. RC9 makes **no schema or data changes**. A code rollback to RC8 retains schema-3 compatibility. Downgrading to RC7 is not supported without a matching older database backup. Preserve an off-device backup before every update.


### RC10 pH submission safety

A saved manual pH entry is a one-shot action: the form is replaced by a confirmation, and another measurement requires selecting **Record another pH sample**. The server stores a transactionally consistent request receipt for an individual submission to make retries safe. Identical values are allowed for deliberately distinct samples. Existing pH records are never automatically deleted or consolidated.
