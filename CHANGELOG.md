# Changelog

## 2.0.2 — source-managed Lovelace resource versioning and legacy frontend repair

- **Root cause confirmed from the November 30 dashboard screenshot:** the browser was rendering the exact RC6/RC7 navigation, not the v2.0.1 frontend, despite an installed v2.0.1 backend. The permission fix in v2.0.1 could not apply to old JavaScript.
- Correct the existing Water Treatment Lovelace resource via the integration's source-managed startup registration: normalize its observed leading tab character and update its URL from the unversioned `/water_treatment_monitor/water-treatment-card.js` to `/water_treatment_monitor/water-treatment-card.js?v=2.0.2`.
- Preserve the existing resource ID and all unrelated Lovelace resources. If the WTM resource is missing, register one module. If multiple or ambiguous WTM resources exist, refuse to write and log an error instead of risking duplicate scripts.
- Use Lovelace's supported storage collection API after explicitly loading stored resources; **never** edit `.storage` files. In YAML resource mode, do not attempt an automatic change.
- Add `frontend` and `lovelace` to integration dependencies so the Lovelace resource store is available at integration setup.
- The resource repair is a **persistent Home Assistant configuration change performed by the integration at startup after this release is installed**; it is intentionally limited to the integration's own resource, is documented here, and is not a direct assistant HA-MCP write.
- Keep the SQLite archive unchanged (schema 4): no changes to pump observations, pH, schedules, snapshots or data classification.
- Add regression tests for whitespace normalization, resource version bump, collection lazy-load safety, ambiguity, YAML mode, idempotent startup, and version consistency.

**Validation boundary:** After installation and a Core restart, inspect the resource URL and confirm the card visibly says `v2.0.2` with the new History and Admin tabs. An already-open client may still need to reload its browser document so it fetches the changed resource list. Do not interpret a correct HACS revision alone as proof the frontend changed.

## 2.0.1 — authenticated Admin tab and softener input visibility

- Fix Admin navigation being omitted when Home Assistant's `hass.user` context is populated *after* the custom card first renders. The original frontend only re-rendered on a well-pump state change, so administrator controls could remain hidden indefinitely.
- Read the `can_admin` capability from the authenticated `water_treatment_monitor/get` WebSocket response. It uses the same server-side Home Assistant user identity and role used by the integration's `@require_admin` write endpoints. This is not a browser-controlled privilege flag; the backend remains responsible for security.
- Re-evaluate the tab whenever the current Home Assistant user changes. On a session switch, invalidate old cached data/permissions and refresh from the authenticated connection; do not retain another user's Admin access.
- Display the **actual loaded frontend build number** beside Water Treatment so stale cached JavaScript can be distinguished from an unrecognized administrator role.
- Keep Overview's **Record softener %** shortcut and Admin's **Softener %**, Calcite, Big Blue, pH, and meter forms accessible to authenticated administrators. Keep History and non-admin viewing read-only.
- Add runtime-shaped WebSocket capability tests, frontend permission/render tests, and wire the new tests into GitHub Actions.
- This is a **source-only compatibility fix**: SQLite schema remains **4**, no changes to saved records, snapshots, schedules or devices, and **no silent Lovelace resource rewrites**. Existing registered dashboard resources stay untouched.
- The malformed leading whitespace previously observed in a persisted Lovelace resource is not created by this source, and a currently visible card does not establish it as the cause of a missing Admin tab. This release repairs the identifiable source-side permission/render weakness instead of treating manual HA configuration editing as the solution.

**Validation boundary:** Unit/mock WebSocket checks and JavaScript checks do not prove that a particular browser is displaying this build. Verify the `v2.0.1` label and Admin tab under a known HA administrator account after HACS update, restart and browser reload.

## 2.0.0 — accessible readings and durable water-treatment maintenance history

- The previous RC10 **softener capacity input was present but effectively hidden**: navigation no longer linked to the legacy Entries view, and Admin nested entry forms in a collapsed section. Place clearly labeled quick-entry controls at the top of **Admin** and add read-only latest readings on **Overview**. Non-admin users continue to have no create/edit actions.
- Add independent, permanent, audited **calcite additions** (timestamp, amount in pounds, notes) and **Big Blue filter changes** (timestamp, optional cartridge type, notes). Both participate in the unified History/Admin table, filtering, sorting, pagination, editor, CSV export and regular database snapshots.
- Add optional manual **Culligan meter display readings** with explicit `daily` or `cumulative` types and gallons; these are measurements from the controller, **not** fabricated pump-derived flow or whole-house water use.
- Restore pH trend visibility in Analysis and add a scatter/hover chart for manually observed softener remaining-capacity percentages, without interpolating an unobserved depletion curve.
- Add most recent softener %, calcite, Big Blue and Culligan meter reading summaries regardless of the currently selected graph range. Retain the unchanged time-axis event lanes and independently derived pump-run metrics.
- Add an **additive schema 3 → 4 upgrade** (`calcite_additions`, `big_blue_changes`, `meter_readings`); no prior tables, observations, history, audit rows or local snapshots are deleted or rotated. Create an off-device HA/SQLite backup before deploying; old code cannot read schema 4 without restoring schema-3 backup.
- Retain RC10 pH one-shot behavior and extend durable request-token idempotency to manually created records, including capacity, calcite, filter and meter entries. Provide new migration/history/export and frontend regression tests.
- **Not implemented:** gallons projected from pump runtime, a calibrated softener exhaustion forecast, automated softener/neutralizer suspected-regeneration detection, automated inference notifications, new physical sensors, or controller configuration changes. Source data/precision are insufficient to label those outcomes as actual measured events.


## 2.0.0 RC10 — one-shot pH submission and durable retry protection

- Resolve the reproducible *repeated-save opportunity* in the pH-entry UI: after a successful pH CREATE, replace the editable form with a saved record confirmation and an explicit **Record another pH sample** button. Both the legacy Entries view and the Admin create form follow the same one-shot rule. Existing measured samples and notes are not deleted or modified.
- Maintain a stable submission token on each prepared pH form. A retry of that specific CREATE uses the same token; changing form input after an error creates a new token. In-flight clicks are still guarded by the existing client lock.
- Add server-side, transactionally committed request receipts stored in the existing SQLite `metadata` table. A repeated token with identical normalized pH content returns the original record ID and adds no new sample or audit entry; using the same token with different content is rejected. Deliberately starting a new sample gets a different token, even when its value happens to match an earlier reading.
- Add backend retry/restart and old-archive compatibility tests plus frontend and Chromium one-shot submission tests. The Home Assistant archive remains **schema version 3**; no migration or destructive rewrite is required.
- **Existing duplicates are preserved for manual, audited review.** They are not silently deleted or excluded. This release prevents repeated writes from the same prepared form; it does not claim to identify the original November 11 browser action with certainty, or prevent intentional repeated entry from a newly opened form.
- No changes to pump backfill, monitoring, backup retention, timeline, or controller actions.


## 2.0.0 RC9 — interactive time-lane chart and reliable hover (frontend-only)

- Replace the native-SVG-title-only timeline interaction with an explicit browser tooltip, available through pointer hover, near-bar hit detection, and keyboard focus. Tooltips show the actual event timestamps, measured duration, context, and evidence status. Extend usable hover/focus detail to the analysis scatter chart, daily runtime chart and pH points.
- Render the agreed **time-horizontal / event-type-vertical** eight-lane timeline: expected softener, expected neutralizer, measured pump runs, suspected regeneration, Testing, Incomplete/data gaps, proactive softener forecast and manually reported treatment events. Rectangular bars use distinct colors and inline duration/type labels when the time scale has enough space.
- Add click-to-zoom (also Enter/Space on a focused event), chart-local zoom (1, 3, 6, 12, 24 hours, 7 days, 30 days when within the selected range), earlier/later browsing, and real date **and time** axis labels for sub-two-day ranges. The selected period remains controlled by the existing analysis range.
- Make unavailable/unconfigured lanes explicit instead of leaving unlabelled blanks: demand-controlled softener schedules do **not** generate invented dates; uncalibrated retrospective and proactive predictions remain visibly unavailable, not falsely certified as absent.
- Preserve observed source transitions, archive schema 3, import behavior, schedule definitions, History/Admin tables, pH records, backup retention, and all backend behavior. This is a visualization correction with **no database migration**.
- Add RC9 timeline source tests and manual Chromium interaction testing with a locally mocked HA WebSocket response using operator-exported observations. Automated Python tests and existing frontend tests remain unchanged and must all pass.

**Limitations:** This release corrects the presentation and inspectability of the timeline. It does not assert a verified proactive softener exhaustion forecast, a dependable unexpected-regeneration classifier, or pH duplicate prevention. Those remain independent development issues; no fabricated event markers or inferred equipment faults are shipped.

## 2.0.0 RC8 — data preservation and History/Admin foundation

- Upgrade archive schema additively from 2 to 3. Existing pump observations, runs, schedules, pH and audit log remain untouched. Existing cutoff is now a Testing classification boundary; backfill preserves previously skipped available observations.
- Long-range Recorder backfill and 30-year historical analysis horizon; Recorder-purged observations still cannot be recovered.
- Audited per-run classifications (Normal, Testing, Excluded, Review) and manual softener capacity observations. Original pump timestamps remain immutable.
- Paginated, searchable, sortable History table; identical Admin table with single-row Save/Cancel editing, guarded by server-side administrator checks.
- Preserve weekly snapshots indefinitely, publish atomic backup copies and expose local snapshot disk/free-space status with change-triggered persistent HA alerts.
- Add dashboard pH-testing reminders, incomplete/unpaired observation reporting, and time-axis lanes reserved for future evidence-backed forecasts.
- Known gaps: automatic inferred regeneration classification/notifications, a calibrated proactive softener forecast, and 16 MiB CSV ZIP WebSocket transport limit. See TRADEOFFS.md.


## 2.0.0 RC7 — recovery, evidence handling and pH integrity

- Fix the confirmed `failed_unload` crash (`ConfigEntry.async_unload() missing 1 required positional argument: 'hass'`) by removing the nested config-entry unload call from `async_unload_entry`. Home Assistant performs `async_on_unload` cleanup after a successful platform unload.
- Keep platform unload failure semantics: when platform unload is rejected, keep the active manager and avoid writing a fictitious unload gap. Clear only this config entry's own manager after a successful unload.
- Fix Recorder backfill classification: the first state returned by a query is an anchor only when its state-change timestamp is at/before the query boundary; a genuine first state change after the boundary is no longer discarded as an anchor.
- Stop pre-filling the dashboard pH sample form with an invented value of 7. New pH samples start blank, and a blank pH cannot be coerced to a valid pH 0. Recorded values must be measured.
- Add runtime-shaped unload regression tests, Recorder boundary tests, and frontend pH validation tests. All pure local checks are part of the GitHub validation workflow.
- Update the GUI-only existing-installation recovery guide. RC6 installations in `failed_unload` should be updated via HACS then **fully restarted** to load RC7 code; do not remove the config entry.
- No SQLite schema migration, archive purge, change to pump binding/import cutoff, device control, repository write, or user-run install script.

**Validation boundary:** These source tests are not a replacement for Home Assistant runtime/SQLite durability validation. Release remains a candidate until the operator confirms a live restart, data backfill, pH capture, and archive integrity.

## 2.0.0 RC6 — form and callbacks fixes

- Fix dispatcher callback scheduling; refresh schedule form correctly after successful saves.
- Surface pH form errors on the correct card; show saved confirmation even outside selected date range.
- Optional configured input_button/input_number pH capture path and source tests.
