# Design tradeoffs and open work — v2.0.1

- **Data continuity over convenience:** This release creates three new durable maintenance/meter tables and upgrades the existing schema from 3 to 4 without dropping any historical record. Back up off-device first. Restoring RC10 requires its original schema-3 backup; normal downgrade in place is unsafe.
- **Input visibility:** The old capacity-entry form was hidden behind a collapsed Admin section and legacy invisible Entries route. Admin now has visible type-specific buttons and records one input form at a time. Overview displays the most recent readings without relying on the date-range filter.
- **Manual media amounts:** Calcite additions are recorded in pounds; this is not a sensor measurement or an inference of remaining neutralizer media. Big Blue dates are maintenance observations, not reminders unless configured later.
- **Meter readings:** The Culligan may present daily usage and cumulative gallons. The input explicitly differentiates these. Neither represents verified whole-house water volume; bypass and treatment regeneration affect scope. No flow conversion from relay seconds is guessed.
- **Unfinished models:** Proactive softener exhaustion and reactive unexpected regeneration detection are distinct and both still require calibrated observations. Their timeline lanes stay visible but marked unavailable. Direct pressure/flow/PumpSaver instrumentation remains outside the integration's observational role.
- **Source of truth:** Raw pump transitions remain immutable; manually recorded maintenance is audited and create-request retries are idempotent. CSV export retains the existing WebSocket-size limit. Existing automatic SQLite snapshots remain indefinite; no snapshot deletion or pruning is introduced.
- **No effect on physical equipment:** The integration does not control softener settings, pump, neutralizer, or filter.

This source release is locally testable but not live deployment-verified. The operator publishes it to GitHub and installs it through HACS.

- **Administrator UX:** Backend authenticated capability avoids relying solely on a late-initialized `hass.user` field. UI updates on user/role change. This improves visibility but makes no claim that user authorization, browser caching, and existing Lovelace resources can be fully observed from source tests alone. The existing persisted dashboard resources are not edited by the integration.
