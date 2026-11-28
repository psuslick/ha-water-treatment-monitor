"""RC8 tests for forever-backup retention, archive migration and unified history."""
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import sqlite3
from test_archive import dbmod, analysis

def test_schema_2_upgrade_preserves_original_data_and_source_binding():
    with TemporaryDirectory() as t:
        a=dbmod.Archive(f'{t}/archive.sqlite3')
        a.initialize();a.bind_source('binary_sensor.pump')
        a.add_live_edge(1_700_000_000,'on',reliable_start=True)
        a.add_live_edge(1_700_000_125,'off')
        with a.connect() as conn:
            conn.execute('PRAGMA user_version=2')
        a.initialize()
        assert a.metadata()['pump_entity']=='binary_sensor.pump'
        assert a.count()['pump_runs']==1
        assert a.count()['pump_edges']==2
        with a.connect() as c:assert c.execute('PRAGMA user_version').fetchone()[0]==3
        assert a.count()['run_labels']==0
        assert a.count()['capacity_readings']==0

def test_run_labels_keep_measured_events_and_audit_and_adjust_metrics():
    with TemporaryDirectory() as t:
        a=dbmod.Archive(f'{t}/archive.sqlite3');a.initialize()
        x=1_700_000_000
        for i in range(3):
            on=x+i*400;a.add_live_edge(on,'on',reliable_start=True);a.add_live_edge(on+120,'off')
        assert a.run_metrics({'all':(x-1,x+86400)})['all']['count']==3
        a.label_run(x,x+120,'testing','commissioning', 'admin-1')
        vals=a.run_metrics({'all':(x-1,x+86400)})['all']
        assert (vals['count'],vals['testing_count'],vals['excluded_count'])==(2,1,1)
        assert a.count()['pump_runs']==3 and a.count()['pump_edges']==6
        assert a.all_runs(x-1,x+86400)[0]['quality']=='testing'
        assert a.history_page(x-1,x+86400,classification='Testing')['total']==1
        a.label_run(x,x+120,'normal','confirmed valid','admin-2')
        assert a.run_metrics({'all':(x-1,x+86400)})['all']['count']==3
        assert len(a.list_records('audit_log'))==2
        assert a.count()['pump_runs']==3

def test_history_sort_search_paging_and_admin_user_records():
    with TemporaryDirectory() as t:
        a=dbmod.Archive(f'{t}/archive.sqlite3');a.initialize()
        x=1_700_000_000
        for i in range(10):
            on=x+i*400;a.add_live_edge(on,'on',reliable_start=True);a.add_live_edge(on+100+i,'off')
        a.mutate_record('ph_tests','create',{'sampled':x+20,'location':'treated','ph':7.4,'notes':'meter'},None,'admin')
        a.mutate_record('capacity_readings','create',{'observed':x+25,'percent':43,'notes':'Culligan display'},None,'admin')
        first=a.history_page(x-1,x+86400,limit=5,sort='duration',descending=True)
        assert first['total']==12 and len(first['rows'])==5
        assert first['rows'][0]['seconds']==109
        second=a.history_page(x-1,x+86400,offset=5,limit=5)
        assert len(second['rows'])==5 and set(str(v['record_id']) for v in first['rows']).intersection(str(v['record_id']) for v in second['rows'])==set()
        assert a.history_page(x-1,x+86400,record_type='pH Reading')['total']==1
        assert a.history_page(x-1,x+86400,search='Culligan')['total']==1
        assert a.history_page(x-1,x+86400,classification='Incomplete')['total']==0

def test_unpaired_on_observation_remains_incomplete_without_invented_off():
    with TemporaryDirectory() as t:
        a=dbmod.Archive(f'{t}/archive.sqlite3');a.initialize()
        a.add_live_edge(1_700_000_000,'on',reliable_start=True)
        rows=a.history_page(1_699_999_999,1_700_000_050,classification='Incomplete')['rows']
        assert len(rows)==1
        assert rows[0]['record_type']=='Unpaired Pump ON'
        assert rows[0]['ended_at'] is None and rows[0]['seconds'] is None

def test_snapshot_storage_diagnostics_never_deletes_or_rotates():
    with TemporaryDirectory() as t:
        a=dbmod.Archive(f'{t}/archive.sqlite3');a.initialize()
        d=Path(t)/'snapshots'
        for i in range(15):a.snapshot(str(d/f'manual-{i}.sqlite3'))
        status=a.snapshot_storage(str(d))
        assert status['count']==15
        assert status['bytes']>0 and status['free_bytes']>0
        assert len(list(d.glob('*.sqlite3')))==15
        assert a.count()['pump_runs']==0

def test_testing_pre_cutoff_is_preserved_and_overrideable():
    with TemporaryDirectory() as t:
        a=dbmod.Archive(f'{t}/archive.sqlite3');a.initialize();a.bind_source('source')
        a.initialize_import_floor('source','2026-01-01T00:00:00+00:00')
        old=1_767_225_600.0-60
        a.import_recorder([(old,'on',False),(old+50,'off',False)],old-100,old+500)
        assert a.all_runs(old-5,old+100)[0]['quality']=='testing'
        assert a.run_metrics({'period':(old-5,old+100)})['period']['count']==0
        a.label_run(old,old+50,'normal','confirmed real','admin')
        assert a.run_metrics({'period':(old-5,old+100)})['period']['count']==1
