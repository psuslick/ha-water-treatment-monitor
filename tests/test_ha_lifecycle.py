"""Exercise the integration unload callback with HA-shaped test doubles.

This exercises the real function body without importing Home Assistant (the
standalone release tests do not install HA itself). It does not replace a live
reload check on the user's running HA instance.
"""
from __future__ import annotations

import ast
import asyncio
import logging
import time
from pathlib import Path
from types import SimpleNamespace


SOURCE = Path(__file__).parents[1] / "custom_components" / "water_treatment_monitor" / "__init__.py"


def unload_function():
    tree = ast.parse(SOURCE.read_text(encoding="utf-8"))
    fn = next(node for node in tree.body if isinstance(node, ast.AsyncFunctionDef) and node.name == "async_unload_entry")
    # Compile the original callback body with postponed annotations; HA modules
    # and __init__'s optional runtime dependencies are not needed for this test.
    module = ast.Module(body=[ast.ImportFrom(module="__future__", names=[ast.alias(name="annotations")], level=0), fn], type_ignores=[])
    ast.fix_missing_locations(module)
    scope = {
        "DOMAIN": "water_treatment_monitor",
        "PLATFORMS": ["sensor"],
        "time": time,
        "_LOGGER": logging.getLogger("test.water_treatment_monitor"),
    }
    exec(compile(module, str(SOURCE), "exec"), scope)
    return scope["async_unload_entry"]


class FakeEntry:
    """Any direct entry.async_unload invocation is an erroneous recursive unload."""
    def async_unload(self, *args, **kwargs):
        raise AssertionError("Integration must not initiate a nested config-entry unload")


class FakeConfigEntries:
    def __init__(self, success):
        self.success = success
        self.calls = []

    async def async_unload_platforms(self, entry, platforms):
        self.calls.append((entry, list(platforms)))
        return self.success


class FakeHass:
    def __init__(self, manager, success=True):
        self.data = {"water_treatment_monitor": {"manager": manager}}
        self.config_entries = FakeConfigEntries(success)

    async def async_add_executor_job(self, callback, *args):
        return callback(*args)


def test_unload_delegates_listener_cleanup_to_ha_without_recursive_call():
    entry = FakeEntry()
    gaps = []
    manager = SimpleNamespace(entry=entry, archive=SimpleNamespace(add_gap=lambda when, reason: gaps.append((when, reason))))
    hass = FakeHass(manager)
    assert asyncio.run(unload_function()(hass, entry)) is True
    assert hass.config_entries.calls == [(entry, ["sensor"])]
    assert hass.data["water_treatment_monitor"]["manager"] is None
    assert len(gaps) == 1 and gaps[0][1] == "Integration unloaded"


def test_failed_platform_unload_keeps_manager_and_does_not_write_false_gap():
    entry = FakeEntry()
    gaps = []
    manager = SimpleNamespace(entry=entry, archive=SimpleNamespace(add_gap=lambda *_: gaps.append(True)))
    hass = FakeHass(manager, success=False)
    assert asyncio.run(unload_function()(hass, entry)) is False
    assert hass.data["water_treatment_monitor"]["manager"] is manager
    assert gaps == []


def test_unload_does_not_clear_a_different_entrys_manager():
    old_entry, other_entry = FakeEntry(), FakeEntry()
    manager = SimpleNamespace(entry=other_entry, archive=SimpleNamespace(add_gap=lambda *_: None))
    hass = FakeHass(manager)
    assert asyncio.run(unload_function()(hass, old_entry)) is True
    assert hass.data["water_treatment_monitor"]["manager"] is manager
