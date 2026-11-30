"""Water Treatment Monitor, observational only. No actuator services."""
from __future__ import annotations

import asyncio
import logging
import datetime
import time
from datetime import timedelta
from functools import partial
from pathlib import Path

from homeassistant.components.http import StaticPathConfig
from homeassistant.components import persistent_notification
from homeassistant.components.recorder import get_instance, history
from homeassistant.core import HomeAssistant, callback
from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.util import dt as dt_util
from homeassistant.config_entries import ConfigEntry

from .const import DOMAIN, DB_FILENAME, SIGNAL_UPDATE
from .db import Archive
from .analysis import recorder_edge_rows
from . import websocket
from .frontend_resource import async_ensure_frontend_resource

_LOGGER=logging.getLogger(__name__)
PLATFORMS=["sensor"]


class Monitor:
    def __init__(self,hass:HomeAssistant,entry:ConfigEntry) -> None:
        self.hass=hass
        self.entry=entry
        self.pump_entity=entry.data["pump_entity"]
        self.ph_button=entry.options.get("ph_button")
        self.ph_value=entry.options.get("ph_value")
        self.archive=Archive(hass.config.path(DB_FILENAME))
        self.write_lock=asyncio.Lock()
        self.last_error=None
        self.backfill_state="not_started"
        self.last_backfill=None
        self.health_data={}
        self.snapshot_status={}

    async def initialize(self):
        await self.hass.async_add_executor_job(self.archive.initialize)
        await self.hass.async_add_executor_job(self.archive.bind_source,self.pump_entity)
        await self.hass.async_add_executor_job(self.archive.initialize_import_floor,self.pump_entity,self.entry.data.get("import_start"))
        await self.hass.async_add_executor_job(self.archive.add_gap,time.time(),"HA integration setup; telemetry continuity not independently verified")
        self.health_data=await self.hass.async_add_executor_job(self.archive.integrity)

    @callback
    def on_event(self,event) -> None:
        entity_id=event.data.get("entity_id")
        if self.ph_button and self.ph_value and entity_id==self.ph_button:
            before=event.data.get("old_state")
            after=event.data.get("new_state")
            # input_button.press changes the timestamp state; startup/restoration
            # must never create a fabricated pH sample.
            if not before or not after or before.state==after.state or after.state in ("unknown","unavailable"):
                return
            reading=self.hass.states.get(self.ph_value)
            try:
                ph=float(reading.state) if reading else float("nan")
            except (TypeError,ValueError):
                ph=float("nan")
            if not (0 <= ph <= 14):
                self.last_error="pH helper button pressed, but selected pH helper has no valid 0–14 value. Nothing saved."
                _LOGGER.warning(self.last_error)
                return
            # Capture the value immediately so later slider changes cannot alter
            # which measurement this particular button press records.
            self.entry.async_create_background_task(
                self.hass,self.record_ph_helper(after.last_changed.timestamp(),round(ph,2)),
                "water_treatment_ph_helper_record"
            )
            return
        if entity_id!=self.pump_entity:
            return
        before=event.data.get("old_state")
        after=event.data.get("new_state")
        if after is None or (before and before.state==after.state):
            return
        state=after.state
        if state not in ("on","off","unknown","unavailable"):
            return
        reliable=bool(state=="on" and before and before.state=="off")
        # A background task is scoped to the config entry and never blocks HA event loop.
        self.entry.async_create_background_task(self.hass,self.record_edge(after.last_changed.timestamp(),state,reliable),"water_treatment_record_edge")

    async def record_ph_helper(self,when:float,ph:float):
        """Durably capture an explicitly pressed legacy helper as treated water."""
        try:
            async with self.write_lock:
                await self.hass.async_add_executor_job(
                    self.archive.mutate_record,"ph_tests","create",
                    {"sampled":when,"location":"treated","ph":ph,
                     "notes":"Captured from configured Home Assistant pH helper button"},
                    None,"home_assistant:ph_button"
                )
            self.last_error=None
            async_dispatcher_send(self.hass,SIGNAL_UPDATE)
        except Exception:
            _LOGGER.exception("pH helper button sample could not be stored")
            self.last_error="pH helper button could not save reading; review Home Assistant logs"

    async def record_edge(self,when:float,state:str,reliable:bool):
        try:
            async with self.write_lock:
                await self.hass.async_add_executor_job(self.archive.add_live_edge,when,state,"live",reliable)
            async_dispatcher_send(self.hass,SIGNAL_UPDATE)
        except Exception:
            _LOGGER.exception("Failed to persist pump edge")
            self.last_error="Pump event write failed. Check HA logs and archive health."

    async def maybe_weekly_snapshot(self):
        """Automatic crash-consistent weekly snapshots; NEVER prune any backups."""
        try:
            async with self.write_lock:
                meta=await self.hass.async_add_executor_job(self.archive.metadata)
                if time.time()-float(meta.get("last_auto_snapshot_at",0))<7*86400:
                    return
                folder=Path(self.hass.config.path("water_treatment_snapshots"))
                name="auto-"+datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")+".sqlite3"
                await self.hass.async_add_executor_job(self.archive.snapshot,str(folder/name))
                await self.hass.async_add_executor_job(self.archive.set_meta,"last_auto_snapshot_at",str(time.time()))
                if self.last_error and "snapshot" in self.last_error.lower():self.last_error=None
                # No automatic pruning: user requires indefinite snapshot retention.
        except Exception:
            _LOGGER.exception("Failed to create weekly Water Treatment archive snapshot")
            self.last_error="Automatic local archive snapshot failed; check HA logs"
        finally:
            await self.update_snapshot_health()

    async def update_snapshot_health(self):
        """Daily disk/snapshot diagnostics; persistent alerts use stable IDs."""
        try:
            folder=self.hass.config.path("water_treatment_snapshots")
            status=await self.hass.async_add_executor_job(self.archive.snapshot_storage,folder)
            status["last_error"]=self.last_error if self.last_error and "snapshot" in self.last_error.lower() else None
            status["max_snapshots_gb"]=float(self.entry.options.get("snapshot_warn_gb",10))
            status["min_free_gb"]=float(self.entry.options.get("free_warn_gb",5))
            status["over_limit"]=status["bytes"]>status["max_snapshots_gb"]*1024**3
            status["low_space"]=status["free_bytes"]<status["min_free_gb"]*1024**3
            status["overdue"]=not status["newest_at"] or time.time()-status["newest_at"]>8*86400
            self.snapshot_status=status
            warnings=[]
            if status["over_limit"]:warnings.append(f'Snapshots use {status["bytes"]/1024**3:.2f} GB; warning threshold {status["max_snapshots_gb"]} GB.')
            if status["low_space"]:warnings.append(f'Only {status["free_bytes"]/1024**3:.2f} GB free; warning threshold {status["min_free_gb"]} GB.')
            if status["overdue"]:warnings.append('No successful SQLite snapshot found in the last eight days.')
            if status["last_error"]:warnings.append(status["last_error"])
            # Alert on changes only, even across Home Assistant restarts. The
            # stable ID prevents duplicates; acknowledgment is not overridden
            # by the next daily check of an unchanged condition.
            signature="|".join([key for key in ("over_limit","low_space","overdue","last_error") if status.get(key)])
            meta=await self.hass.async_add_executor_job(self.archive.metadata)
            if signature!=meta.get("backup_alert_state",""):
                if warnings:
                    persistent_notification.async_create(self.hass,"\n".join(warnings),
                        title="Water Treatment Monitor — backup attention",notification_id="wtm_backup_health")
                else:
                    persistent_notification.async_dismiss(self.hass,"wtm_backup_health")
                await self.hass.async_add_executor_job(self.archive.set_meta,"backup_alert_state",signature)
            async_dispatcher_send(self.hass,SIGNAL_UPDATE)
        except Exception:
            _LOGGER.exception("Unable to inspect Water Treatment snapshot storage")
            self.snapshot_status={"last_error":"Unable to inspect backup storage"}


    async def backfill(self,days:int=10950) -> dict:
        if not 1<=days<=10950:
            raise ValueError("Backfill lookback must be 1–10950 days; Recorder may retain less")
        self.backfill_state="running"
        until=dt_util.utcnow()
        since=until-timedelta(days=days)
        try:
            # Official Recorder executor, not direct SQL access into HA's database.
            instance=get_instance(self.hass)
            rows_map=await instance.async_add_executor_job(partial(
                history.get_significant_states,self.hass,since,until,
                entity_ids=[self.pump_entity],include_start_time_state=True,
                significant_changes_only=True,minimal_response=False,
                no_attributes=True))
            rows=recorder_edge_rows(rows_map.get(self.pump_entity,[]), since.timestamp())
            async with self.write_lock:
                result=await self.hass.async_add_executor_job(self.archive.import_recorder,rows,since.timestamp(),until.timestamp())
            result["history_state_rows"]=len(rows)
            self.backfill_state="finished"; self.last_backfill=result
            self.health_data=await self.hass.async_add_executor_job(self.archive.integrity)
            async_dispatcher_send(self.hass,SIGNAL_UPDATE)
            return result
        except Exception as exc:
            self.backfill_state="failed"
            self.last_error=f"Recorder backfill failed: {exc}"
            _LOGGER.exception("Recorder backfill failed")
            raise


async def async_setup(hass:HomeAssistant,config:dict)->bool:
    hass.data.setdefault(DOMAIN,{"manager":None})
    frontend=Path(__file__).parent / "frontend" / "water-treatment-card.js"
    await hass.http.async_register_static_paths([
        StaticPathConfig("/water_treatment_monitor/water-treatment-card.js",str(frontend),False)
    ])
    websocket.register(hass)
    # HACS updates integration files, but not our manually registered Lovelace
    # script. Keep this one storage-mode resource versioned and current.
    hass.data[DOMAIN]["frontend_resource_status"] = await async_ensure_frontend_resource(hass)
    return True


async def async_setup_entry(hass:HomeAssistant,entry:ConfigEntry)->bool:
    manager=Monitor(hass,entry)
    await manager.initialize()
    hass.data[DOMAIN]["manager"]=manager
    unsub=hass.bus.async_listen(EVENT_STATE_CHANGED,manager.on_event)
    entry.async_on_unload(unsub)
    async def refresh(_now):
        async_dispatcher_send(hass,SIGNAL_UPDATE)
    entry.async_on_unload(async_track_time_interval(hass,refresh,timedelta(minutes=2)))
    async def weekly_check(_now):
        await manager.maybe_weekly_snapshot()
    entry.async_on_unload(async_track_time_interval(hass,weekly_check,timedelta(hours=24)))
    await hass.config_entries.async_forward_entry_setups(entry,PLATFORMS)
    # Listener registered before backfill so transition edges are never missed.
    async def bootstrap():
        try:
            await manager.backfill()
        finally:
            await manager.maybe_weekly_snapshot()
    entry.async_create_background_task(hass,bootstrap(),"water_treatment_initial_backfill")
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload the sensor platform; HA itself runs async_on_unload callbacks.

    Never call entry.async_unload() here: that method starts another config
    entry unload and requires hass. Recursing from this callback left the
    entry in FAILED_UNLOAD, preventing pH options from being applied.
    """
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False

    manager = hass.data.get(DOMAIN, {}).get("manager")
    if manager is not None and manager.entry is entry:
        try:
            await hass.async_add_executor_job(
                manager.archive.add_gap, time.time(), "Integration unloaded"
            )
        except Exception:
            _LOGGER.exception("Unable to record integration unload gap")
        hass.data[DOMAIN]["manager"] = None
    return True
