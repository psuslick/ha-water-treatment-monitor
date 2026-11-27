# Changelog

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
