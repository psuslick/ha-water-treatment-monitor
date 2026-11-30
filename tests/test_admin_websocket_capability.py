"""2.0.1: test the real WebSocket get handler with HA-shaped doubles.

The release tests do not import Home Assistant itself, so these check the
handler body and admin decorator, not the full production frontend.
"""
import ast
import asyncio
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

SOURCE = Path(__file__).parents[1] / 'custom_components' / 'water_treatment_monitor' / 'websocket.py'


def ws_get_function():
    tree = ast.parse(SOURCE.read_text(encoding='utf-8'))
    fn = next(node for node in tree.body if isinstance(node, ast.AsyncFunctionDef) and node.name == 'ws_get')
    fn.decorator_list = []
    module = ast.Module(body=[fn], type_ignores=[])
    ast.fix_missing_locations(module)
    dt = datetime.now(timezone.utc)
    class Archive:
        def all_runs(self,*a):return []
        def list_records(self,*a):return []
        def latest_entry(self,*a):return None
        def unpaired_on_markers(self,*a):return []
        def run_metrics(self,*a):return {}
        def metadata(self,*a):return {'coverage_from':1700000000}
        def count(self,*a):return {'pump_runs':0}
        def latest_ph(self,*a):return None
        def integrity(self,*a):return {'ok':True}
    manager = SimpleNamespace(hass=SimpleNamespace(states={}),pump_entity='binary_sensor.pump',archive=Archive(),entry=SimpleNamespace(options={}),backfill_state='finished',last_backfill=None,last_error=None)
    scope={'dt_util':SimpleNamespace(utcnow=lambda:dt),'timedelta':timedelta,
           'manager':lambda hass:manager,'periods_now':lambda now,tz:{'day':(1700000000,1700086400)},
           'analyze':lambda *args:{'runs':[]},'coverage_for_periods':lambda *args:{},
           '_LOGGER':logging.getLogger('wtm_test')}
    exec(compile(module,str(SOURCE),'exec'),scope)
    return scope['ws_get']


class FakeConnection:
    def __init__(self,is_admin):
        self.user=SimpleNamespace(is_admin=is_admin) if is_admin is not None else None
        self.result=None
    def send_result(self,_id,result):self.result=result
    def send_error(self,_id,code,message):raise AssertionError(f'WebSocket handler failed: {code}: {message}')


async def get_for(is_admin):
    conn=FakeConnection(is_admin)
    hass=SimpleNamespace(config=SimpleNamespace(time_zone='America/New_York'),states={})
    async def job(fn,*args):return fn(*args)
    hass.async_add_executor_job=job
    await ws_get_function()(hass,conn,{'id':1,'start':1700000000,'end':1700003600})
    return conn.result


def test_authenticated_ws_capability_tracks_admin_true_and_false():
    assert asyncio.run(get_for(True))['can_admin'] is True
    assert asyncio.run(get_for(False))['can_admin'] is False
    assert asyncio.run(get_for(None))['can_admin'] is False


def test_write_handlers_retain_server_side_require_admin():
    tree=ast.parse(SOURCE.read_text(encoding='utf-8'))
    for fn_name in ('ws_mutate','ws_label_run','ws_backfill','ws_backup','ws_export'):
        fn=next(node for node in tree.body if isinstance(node, ast.AsyncFunctionDef) and node.name==fn_name)
        assert any(isinstance(dec, ast.Attribute) and dec.attr=='require_admin' for dec in fn.decorator_list), fn_name
