"""Regression checks for source-managed, cache-busted Lovelace resources.

Tests the real implementation against an HA-shaped storage collection double.
No test writes a user's actual Lovelace configuration.
"""
import asyncio
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import SimpleNamespace

MODULE_PATH = Path(__file__).parents[1] / 'custom_components/water_treatment_monitor/frontend_resource.py'
spec = spec_from_file_location('wtm_resource_under_test', MODULE_PATH)
module = module_from_spec(spec)
spec.loader.exec_module(module)


class Collection:
    def __init__(self, records):
        self.records = [dict(r) for r in records]
        self.events=[]
        self.loaded=False
    async def async_get_info(self):
        self.loaded=True
        self.events.append(('read',))
        return {'resources':len(self.records)}
    def async_items(self):
        assert self.loaded, 'resource collection must load before reading'
        return list(self.records)
    async def async_update_item(self, item_id, updates):
        assert self.loaded, 'resource collection must load before updating'
        self.events.append(('update',item_id,updates))
        entry=next(r for r in self.records if r['id']==item_id)
        entry.update({k:v for k,v in updates.items() if k!='res_type'})
        if 'res_type' in updates: entry['type']=updates['res_type']
    async def async_create_item(self, values):
        assert self.loaded, 'resource collection must load before creating'
        self.events.append(('create',values))
        self.records.append({'id':'new','url':values['url'],'type':values['res_type']})


def hass_for(records, mode='storage'):
    store=Collection(records)
    return SimpleNamespace(data={'lovelace':SimpleNamespace(resource_mode=mode,resources=store)}),store


def test_recognizes_old_tab_prefixed_resource_only():
    assert module.is_our_resource('\t/water_treatment_monitor/water-treatment-card.js')
    assert module.is_our_resource('/water_treatment_monitor/water-treatment-card.js?v=2.0.1')
    assert not module.is_our_resource('/local/water-treatment-card.js')
    assert not module.is_our_resource('https://another.host/water_treatment_monitor/water-treatment-card.js')
    assert not module.is_our_resource('/water_treatment_monitor/water-treatment-card.js.bad')


def test_repairs_malformed_url_preserves_id_and_all_other_resources():
    unrelated={'id':'unrelated','type':'module','url':'/local/community/ha-cards/ha-cards.js'}
    old={'id':'3795cefe3c254c1186f02ed2a66c1226','type':'module','url':'\t/water_treatment_monitor/water-treatment-card.js'}
    hass,store=hass_for([unrelated,old])
    assert asyncio.run(module.async_ensure_frontend_resource(hass))=='updated'
    assert store.records[0]==unrelated
    assert store.records[1]['id']==old['id']
    assert store.records[1]['url']==module.CARD_URL
    assert store.events[0]==('read',)
    assert store.events[1][0]=='update'
    assert store.events[1][1]==old['id']
    assert not any(x[0]=='create' for x in store.events)


def test_unchanged_resource_never_writes_or_duplicates():
    hass,store=hass_for([{'id':'one','type':'module','url':module.CARD_URL}])
    assert asyncio.run(module.async_ensure_frontend_resource(hass))=='current'
    assert [x[0] for x in store.events]==['read']


def test_upgrades_version_and_module_type():
    hass,store=hass_for([{'id':'one','type':'js','url':'/water_treatment_monitor/water-treatment-card.js?v=2.0.1'}])
    assert asyncio.run(module.async_ensure_frontend_resource(hass))=='updated'
    assert store.records[0]['type']=='module'
    assert store.records[0]['url']==module.CARD_URL


def test_creates_only_if_no_candidate_exists():
    hass,store=hass_for([])
    assert asyncio.run(module.async_ensure_frontend_resource(hass))=='created'
    assert len(store.records)==1 and store.records[0]['url']==module.CARD_URL


def test_ambiguous_resources_are_not_modified():
    a={'id':'1','url':module.CARD_PATH,'type':'module'}
    b={'id':'2','url':'\t'+module.CARD_PATH,'type':'module'}
    hass,store=hass_for([a,b])
    assert asyncio.run(module.async_ensure_frontend_resource(hass))=='ambiguous_duplicates'
    assert [x[0] for x in store.events]==['read']
    hass,store=hass_for([{'id':'3','url':'/custom/water-treatment-card.js','type':'module'}])
    assert asyncio.run(module.async_ensure_frontend_resource(hass))=='ambiguous_nonstandard'
    assert [x[0] for x in store.events]==['read']


def test_yaml_mode_no_writes():
    hass,store=hass_for([],mode='yaml')
    assert asyncio.run(module.async_ensure_frontend_resource(hass))=='external_resource_mode'
    assert store.events==[]


def test_no_lovelace_no_writes():
    assert asyncio.run(module.async_ensure_frontend_resource(SimpleNamespace(data={})))=='unavailable'


def test_embedded_versions_match():
    import json
    root=MODULE_PATH.parents[2]
    manifest=json.loads((root/'custom_components/water_treatment_monitor/manifest.json').read_text())
    javascript=(root/'custom_components/water_treatment_monitor/frontend/water-treatment-card.js').read_text()
    assert manifest['version']==module.CARD_VERSION
    assert f"WTM_FRONTEND_VERSION='{module.CARD_VERSION}'" in javascript
