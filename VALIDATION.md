# v2.0.2 frontend resource regression checklist

Before publishing, ensure all Python and JavaScript tests pass, including `test_frontend_resource.py` and version consistency assertions. No script-based user installation is required.

After installing v2.0.2 through HACS/Marketplace and restarting HA Core:

- Read back the **existing** Lovelace resource by ID. Expected URL: `/water_treatment_monitor/water-treatment-card.js?v=2.0.2`, type `module`. It must no longer have a leading tab and must keep the same resource ID.
- The unrelated `/local/community/ha-cards/ha-cards.js` resource must remain unchanged. There should be exactly one WTM resource.
- The dashboard should render `Water Treatment v2.0.2` and **Overview · Analysis · History · Admin** for an HA administrator; History but not Admin for non-admin users.
- Overview displays the softener maintenance summaries; Admin exposes `Softener %`, calcite addition, Big Blue change and Culligan meter inputs.
- `sensor.water_treatment_archive_health` remains healthy and original pump/pH records intact.
- If a browser remains on the RC7 UI after the resource URL changes, reload that browser page to request the current JS; this is not a dashboard configuration change. If it persists, investigate the network response and browser frontend caching before another source release.
- If Home Assistant resource mode is YAML or multiple WTM resources exist, startup logs identify that condition and no unsafe automatic modification occurs.

**Safety:** Installing this package makes one intended, documented HA resource URL update on startup (or creates one if absent). Do not edit the underlying `.storage` files. v2.0.2 contains no archive schema migration or pump actuation.

---

# v2.0.1 — Validation and constraints

**Automated checks:** `python -m pytest -q tests`; `node --check` on the integration frontend; `node tests/test_frontend.cjs`; `node tests/test_timeline.cjs`; `node tests/test_ph_submission.cjs`; `node tests/test_maintenance_ui.cjs`; `node tests/test_admin_visibility.cjs`. GitHub Actions also runs HACS and hassfest validations; their results must be verified by the publishing user.

**Schema safety:** The existing v2.0.0 synthetic schema-3 archive migration tests still verify preservation of pump edges/runs, pH records, capacity readings, metadata and audit history. New tables are additive, must export correctly with CSV and have replay-safe transaction receipts; the local snapshot archive is not pruned. A live SQLite backup and restore remain necessary before deployment.

**UI behavior:** Admin gets always-visible buttons for Softener %, Culligan meter, Calcite added and Big Blue changed. History and Admin retain matching sortable/filterable tables; non-admin cannot mutate through WebSocket, and frontend has no edit controls. pH and capacity trends display measured samples only. Values outside the selected date range remain retrievable by expanding History.

**No claim of gallons measurement or operational forecast:** The relay measures pump ON/OFF, not flow. The volume and capacity models require independent calibration. Retrospective inferred regenerations and proactive predictions remain explicitly unavailable. The physical controller is never actuated.

**Post-install verification:** See QUICK_START.md. No Home Assistant deployment, GitHub publish, source-validation workflow, or production record write is performed by this source-build operation.

**Administrator display regression:** `tests/test_admin_websocket_capability.py` executes the actual `ws_get` handler body with authenticated administrator/non-administrator test connections. `tests/test_admin_visibility.cjs` checks that WebSocket permission takes precedence over delayed browser user data, verifies late user changes trigger a fresh lookup, and confirms a different logged-in user cannot inherit the previous admin capability. The HA frontend version label must be `v2.0.1` after deployment.

**Persistent resource boundary:** The pre-existing Lovelace resource configuration is not changed by this release. A resource URL with a leading tab remains an independent storage issue; because the user can already view the custom Water Treatment card, that URL is not demonstrated to be the reason the Admin tab was hidden.
