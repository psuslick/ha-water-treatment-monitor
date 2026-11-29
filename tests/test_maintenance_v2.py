"""2.0.0: additive maintenance and meter data; legacy archive remains intact."""
from tempfile import TemporaryDirectory
import sqlite3
import zipfile
import io
import csv
import pytest
from test_archive import dbmod


def test_upgrade_3_to_4_retains_all_existing_records_and_audit():
    with TemporaryDirectory() as folder:
        a=dbmod.Archive(f'{folder}/data.sqlite3');a.initialize()
        a.bind_source('binary_sensor.existing')
        p=a.mutate_record('ph_tests','create',{'sampled':1700000050,'location':'treated','ph':7.2,'notes':'verified'},None,'admin')
        c=a.mutate_record('capacity_readings','create',{'observed':1700000060,'percent':35,'notes':'manual'},None,'admin')
        a.add_live_edge(1700000000,'on',reliable_start=True);a.add_live_edge(1700000110,'off')
        before=a.count().copy()
        with a.connect() as db:db.execute('PRAGMA user_version=3')
        a.initialize();a.initialize()
        with a.connect() as db:assert db.execute('PRAGMA user_version').fetchone()[0]==4
        for key,v in before.items():assert a.count()[key]==v, (key, v, a.count()[key])
        assert a.metadata()['pump_entity']=='binary_sensor.existing'
        assert a.list_records('ph_tests')[0]['id']==p['id']
        assert a.list_records('capacity_readings')[0]['id']==c['id']
        assert a.count()['pump_runs']==1


def test_new_maintenance_records_can_be_created_edited_and_searched():
    with TemporaryDirectory() as folder:
        a=dbmod.Archive(f'{folder}/data.sqlite3');a.initialize()
        t=1700000000
        add=a.mutate_record('calcite_additions','create',{'observed':t,'pounds':40,'notes':'test charge'},None,'admin')
        change=a.mutate_record('big_blue_changes','create',{'observed':t+30,'cartridge':'5 micron','notes':'routine'},None,'admin')
        meter=a.mutate_record('meter_readings','create',{'observed':t+45,'gallons':198,'reading_kind':'daily','notes':'Culligan daily display'},None,'admin')
        assert len(a.list_records('audit_log'))==3
        types={r['record_type']:r for r in a.history_page(t-1,t+100)['rows']}
        assert set(types)=={'Calcite Addition','Big Blue Filter Change','Water Meter Reading'}
        assert types['Calcite Addition']['value']=='40 lb'
        assert '198 gal' in types['Water Meter Reading']['value']
        assert a.history_page(t-1,t+100,record_type='Big Blue Filter Change')['total']==1
        assert a.history_page(t-1,t+100,search='routine')['total']==1
        rec=a.latest_entry('calcite_additions');assert rec['pounds']==40
        a.mutate_record('calcite_additions','update',{'observed':t,'pounds':50,'notes':'correction','updated':rec['updated']},add['id'],'admin')
        assert a.latest_entry('calcite_additions')['pounds']==50
        aud=a.list_records('audit_log');assert len(aud)==4
        update=next(x for x in aud if x['operation']=='update')
        assert '40' in update['before_json'] and '50' in update['after_json']
        assert a.latest_entry('big_blue_changes')['id']==change['id']
        assert a.latest_entry('meter_readings')['id']==meter['id']
        assert a.integrity()['ok']
        with zipfile.ZipFile(io.BytesIO(a.export_zip())) as z:
            for name in ('calcite_additions.csv','big_blue_changes.csv','meter_readings.csv'):
                assert name in z.namelist()
            calcite=list(csv.DictReader(io.StringIO(z.read('calcite_additions.csv').decode())))
            assert calcite[0]['pounds']=='50.0'


def test_invalid_maintenance_write_does_not_modify_archive():
    with TemporaryDirectory() as folder:
        a=dbmod.Archive(f'{folder}/data.sqlite3');a.initialize()
        with pytest.raises(sqlite3.IntegrityError):
            a.mutate_record('calcite_additions','create',{'observed':1700000000,'pounds':-1,'notes':''},None,'admin')
        with pytest.raises(sqlite3.IntegrityError):
            a.mutate_record('meter_readings','create',{'observed':1700000000,'gallons':25,'reading_kind':'not_mapped','notes':''},None,'admin')
        assert a.count()['calcite_additions']==0
        assert a.count()['meter_readings']==0
        assert len(a.list_records('audit_log'))==0
        with pytest.raises(ValueError):a.latest_entry('pump_runs')


def test_maintenance_request_replay_is_idempotent_with_existing_ph_receipts():
    with TemporaryDirectory() as folder:
        a=dbmod.Archive(f'{folder}/data.sqlite3');a.initialize()
        entries={
            'calcite_additions':{'observed':1700000000,'pounds':50,'notes':'top off'},
            'big_blue_changes':{'observed':1700000100,'cartridge':'5 micron','notes':'replaced'},
            'meter_readings':{'observed':1700000200,'gallons':1234,'reading_kind':'cumulative','notes':'controller'},
            'capacity_readings':{'observed':1700000300,'percent':70,'notes':'manual'},
        }
        for table,vals in entries.items():
            first=a.mutate_record(table,'create',vals,None,'admin','same-token')
            replay=a.mutate_record(table,'create',vals,None,'admin','same-token')
            assert replay=={'ok':True,'id':first['id'],'replayed':True}
            assert len(a.list_records(table))==1
            bad={**vals,'notes':'changed'}
            with pytest.raises(ValueError,match='already saved'):
                a.mutate_record(table,'create',bad,None,'admin','same-token')
        assert len(a.list_records('audit_log'))==4
        assert len([k for k in a.metadata() if k.startswith('record_submit:')])==4
