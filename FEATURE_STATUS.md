# v2.0.2 frontend delivery status

The November 30 screenshot proved that an RC6/RC7 frontend continued to render while the v2.0.1 backend was installed. v2.0.2 introduces source-managed, versioned Lovelace resource registration in storage mode. The old leading-tab URL is repaired on startup; this requires live verification after deployment.

All previous feature statuses below remain unchanged. No pump or water-treatment functionality was added in this patch.

---

# Feature status after v2.0.1 source build

| Agreed feature | Implementation / evidence | Status |
|---|---|---|
| Pump ON/OFF observations and completed runs | Source sensor + SQLite archive, metrics | Implemented; verify live after HACS update |
| Distinguish Testing, Incomplete, normal | Classification and unpaired ON with no invented duration | Implemented |
| Historical backfill and indefinite data retention | Recorder imports, permanent archive, SQLite snapshots, no auto-prune | Implemented; source availability limits recoverable history |
| History and Admin tables, sort/filter, row edit | Admin-only audited changes and read-only History; v2.0.1 resolves Admin navigation from authenticated WebSocket user | Source fix tested; verify visibility live |
| pH measurement, trend and testing reminder | pH form, audit, trend accessible in Analysis | Implemented |
| Softener remaining capacity entry and trend | Dated manual readings, quick form, Overview summary, Analysis scatter | Implemented; no automatic reading |
| Calcite neutralizer additions | Timestamp, pounds, notes; historical table/edit/audit | New in v2.0.0 |
| Big Blue filter replacements | Timestamp, optional cartridge and notes; history/edit/audit | New in v2.0.0 |
| Culligan water-meter readings | Manual daily or cumulative gallons, labeled with source | New in v2.0.0 |
| Projected daily/annual water consumption | Requires trustworthy calibration against measured volumes; never claim relay duration directly measures gallons | **Not implemented** |
| Proactive softener capacity-exhaustion forecast | Reserved timeline lane, capacity observations supported | **Not implemented; calibration deferred** |
| Reactive suspected neutralizer/softener regeneration | Reserved timeline lane; schedule/pump overlaps available | **Not implemented; inference design deferred** |
| Notifications for inferred regenerations and actionable health | Backup notifications exist; automatic treatment anomaly notices do not | **Partially implemented** |
| Pump health and leak/short-cycle analysis | Basic run-duration baselines; no confirmed mechanical diagnosis | **Partial; further design needed** |
| Culligan delayed-demand regeneration settings | Physical controller must be investigated; HA must not automatically change | **Deferred** |
| Real pressure, flow and PumpSaver telemetry | No additional sensor source integrated | **Not implemented** |
| Backup protections | Automatic on-device snapshots without pruning; HA backup/off-device independent | Implemented; verify off-device restore |
| Big Blue replacement reminder / calcite refill prediction | User requested logging, not interval/threshold model | **Not implemented** |
| Large CSV export beyond WebSocket 16 MiB | On-demand export has size limit | **Not implemented** |

**Prior v2.0.1 state (archived):** This section describes the original v2.0.1 candidate. v2.0.2 is the newer proposed frontend-resource fix and remains unverified live until deployed. No physical controller changes.
