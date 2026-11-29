# v2.0.0 — Validation and constraints

**Automated checks:** `python -m pytest -q tests`; `node --check` on the integration frontend; `node tests/test_frontend.cjs`; `node tests/test_timeline.cjs`; `node tests/test_ph_submission.cjs`; `node tests/test_maintenance_ui.cjs`. GitHub Actions also runs HACS and hassfest validations; their results must be verified by the publishing user.

**Schema safety:** Synthetic schema-3 archive migration preserves pump edges/runs, pH records, capacity readings, metadata and audit history. New tables are additive, must export correctly with CSV and have replay-safe transaction receipts; the local snapshot archive is not pruned. A live SQLite backup and restore remain necessary before deployment.

**UI behavior:** Admin gets always-visible buttons for Softener %, Culligan meter, Calcite added and Big Blue changed. History and Admin retain matching sortable/filterable tables; non-admin cannot mutate through WebSocket, and frontend has no edit controls. pH and capacity trends display measured samples only. Values outside the selected date range remain retrievable by expanding History.

**No claim of gallons measurement or operational forecast:** The relay measures pump ON/OFF, not flow. The volume and capacity models require independent calibration. Retrospective inferred regenerations and proactive predictions remain explicitly unavailable. The physical controller is never actuated.

**Post-install verification:** See QUICK_START.md. No Home Assistant deployment, GitHub publish, source-validation workflow, or production record write is performed by this source-build operation.
