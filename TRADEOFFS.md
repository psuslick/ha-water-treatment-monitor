# RC7 tradeoffs and compatibility

- **No data migration:** SQLite `SCHEMA = 2` remains unchanged. HACS replaces code, not `/config/water_treatment_monitor.sqlite3`. Always create a checked off-device backup before upgrading.
- **Core integration lifecycle:** The recursive `ConfigEntry.async_unload()` call was removed, leaving Home Assistant to invoke registered `async_on_unload` listeners. RC6's wedged `failed_unload` condition can persist until a full Core restart after the code is updated.
- **Recorder anchor policy:** The first row of a query is considered an anchor only if its `last_changed` is at/before the query start; otherwise its reported state-change timestamp is a transition. This recovers first real ON edges without fabricating runs whose ON predated the history window. Recorder gaps remain epistemic limits and cannot be inferred away.
- **pH truthfulness:** The blank default requires an actual sample rather than an assumed 7.0. Empty input is rejected before saving. The independent optional HA number/button helper still accepts whichever valid numeric value was entered there; the operator must not record its default 4.0 as a real measurement.
- **History/display:** Chart analysis ranges filter visible historical samples but do not remove archived records. Late backdated samples need an analysis range covering their timestamp. A healthy archive sensor only verifies SQLite integrity, not completeness of every physical pump run.
- **Unknown schedules:** Demand/unknown controller cadence never creates fictitious expected regeneration windows.
- **Frontend resource:** The resource URL is stored in Home Assistant and is **not** modified by a code update; if it contains leading whitespace, correct it once under Settings → Dashboards → Resources.
- **Publication:** Full source ZIP is delivered for manual GitHub upload. No direct repo edits, HA writes, user-run installation scripts, or cloud services are required by the integration.
