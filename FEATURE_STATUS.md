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

**Release state:** Proposed source-built v2.0.1, not deployed or verified on Home Assistant. No physical controller changes.
