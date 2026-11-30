"""Keep this integration's Lovelace JavaScript resource current.

The frontend script is bundled with the integration and served through a
registered static path.  HACS/Marketplace updates an *integration*, not a
separately installed Lovelace card: without a versioned resource URL, browsers
may continue using an old JavaScript module after the backend is upgraded.

Only this integration's exact resource is touched.  Other resources and the
user's dashboard layout are never modified.  YAML-mode resources are left alone.
"""
from __future__ import annotations

import logging
from urllib.parse import urlsplit

_LOGGER = logging.getLogger(__name__)

CARD_PATH = "/water_treatment_monitor/water-treatment-card.js"
CARD_VERSION = "2.0.2"
CARD_URL = f"{CARD_PATH}?v={CARD_VERSION}"


def is_our_resource(url: object) -> bool:
    """Match our local card URL, including an old leading-whitespace typo.

    Do not match other hosts, /local copies, or look-alike files.
    """
    if not isinstance(url, str):
        return False
    value = url.strip()
    if not value:
        return False
    try:
        parts = urlsplit(value)
    except ValueError:
        return False
    return not parts.scheme and not parts.netloc and parts.path == CARD_PATH


async def async_ensure_frontend_resource(hass) -> str:
    """Repair/register the single storage-mode Lovelace module.

    Uses Lovelace's public in-process collection, which validates, persists and
    broadcasts updates.  In HA 2026.11, async_get_info() ensures the collection
    has loaded its existing resources BEFORE async_items()/writes. Never modify
    .storage files directly; never remove resources or resolve ambiguities by
    deleting anything.
    """
    lovelace = hass.data.get("lovelace")
    if lovelace is None:
        _LOGGER.warning("Lovelace is unavailable; Water Treatment frontend resource not registered")
        return "unavailable"
    if getattr(lovelace, "resource_mode", None) != "storage":
        _LOGGER.info("Lovelace resources are not storage-managed; cannot update frontend resource automatically")
        return "external_resource_mode"

    try:
        resources = lovelace.resources
        # Essential: 2026.11 resource collection can be lazily loaded. A read
        # before any write avoids replacing other dashboard resource entries.
        await resources.async_get_info()
        existing = resources.async_items()
        ours = [record for record in existing if is_our_resource(record.get("url"))]
        if len(ours) > 1:
            _LOGGER.error(
                "Multiple Water Treatment Lovelace resources registered; no automatic change made. "
                "Resolve duplicates explicitly to avoid loading the same custom element twice"
            )
            return "ambiguous_duplicates"
        if ours:
            record = ours[0]
            if record.get("url") == CARD_URL and record.get("type") == "module":
                return "current"
            await resources.async_update_item(
                record["id"], {"url": CARD_URL, "res_type": "module"}
            )
            _LOGGER.info(
                "Updated Water Treatment Lovelace resource %s to %s (was %r)",
                record["id"], CARD_URL, record.get("url"),
            )
            return "updated"
        # Never create a second resource next to a suspicious preexisting
        # variant that we cannot safely identify as ours.
        if any("water-treatment-card.js" in str(r.get("url", "")) for r in existing):
            _LOGGER.error(
                "A nonstandard Water Treatment resource exists; will not create another "
                "resource automatically"
            )
            return "ambiguous_nonstandard"
        await resources.async_create_item({"url": CARD_URL, "res_type": "module"})
        _LOGGER.info("Registered Water Treatment Lovelace resource %s", CARD_URL)
        return "created"
    except Exception:
        # A dashboard-resource issue must not prevent pump observations from
        # being recorded. The failure is visible in the HA error log.
        _LOGGER.exception("Could not synchronize Water Treatment Lovelace resource")
        return "error"
