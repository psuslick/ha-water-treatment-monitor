# RC10 tradeoffs and known limitations

## Preserved architecture and data

- The SQLite archive remains schema 3 as established in RC8. RC9 modifies only the custom-card JavaScript, adds tests/documentation, and updates the integration version string. Existing history, pump transitions, classification audit, schedule revisions, pH readings and backups are unchanged.
- A complete Home Assistant backup retained off the Pi is still required before deployment. Code-only upgrades should not alter SQLite, but unforeseen install/restoration errors remain possible.
- The visualization is observational. A schedule window does not prove a regeneration occurred; a pump ON/OFF interval measures running time but not flow volume, pump pressure, or cause.

## Hover, zoom, and time-scale decisions

- The timeline renders accurately positioned event rectangles at all zooms. Individual 1–3 minute pump runs necessarily become thin ticks at day/week/month scales. The RC9 per-lane proximity tooltip uses a 14 CSS-pixel hit tolerance for easier inspection while preserving true time-axis positions; zoom to 1 hour for readable block labels.
- The tooltip uses real DOM/pointer/focus events instead of relying solely on inconsistent native SVG `<title>` behavior. There are no external frontend libraries or cloud CDNs.
- Timeline zoom is bounded to the selected analysis range. Use the outer analysis range selector to include older dates, then narrow the chart with local zoom and earlier/later controls.
- The browser renders local date/time labels. If the browser timezone differs from HA's timezone, the existing controller timezone warning applies; verify timestamps when editing.

## Prediction/data gaps

- The current softener is configured as `demand`, so future scheduled starts cannot honestly be plotted from that configuration alone.
- Neutralizer schedules can be displayed as expectations. Pump overlaps and repeated short-interval sequences may support **investigation** but cannot uniquely identify equipment without corroborating valve-state/flow data. No automatic treatment classifier, persistence/override, or notification rule is added in RC9.
- Neither proactive capacity forecasts nor responsive suspected-event markers are populated until models can be validated against observations. Those lanes remain visible and explicitly marked unavailable.
- RC10 adds one-shot pH submission and backend retry receipts. Existing pH duplicate records are preserved for manual audited correction; no historical record is silently deleted. Historical CSV export remains WebSocket-size-limited; SQLite snapshot retains the full archive.

## Release/publication

- The operator publishes the complete repository ZIP to GitHub and uses HACS to update. No direct GitHub or HA writes are performed in this task.
- Browser testing is with a local mock HA WebSocket and real exported observation structure, not a live Home Assistant browser session; running RC9 is **not VERIFIED** until the operator's post-update checks succeed.


## RC10 — pH duplicate prevention scope

Submission retries for the same client-generated pH entry are idempotent; legitimate distinct samples may have identical timestamps and values. The server does not globally forbid equal values because such a restriction can erase valid independent measurements. The exact initiating browser action for the November 11, 2026 duplicate bursts is unproven; the specific repeated-save opportunity is eliminated. Historical duplicates remain for audited manual review; no automatic deletions or archival purges. Retry receipts are persisted as lightweight namespaced metadata, avoiding a schema migration.
