// 2.0.1 regression: the authenticated WebSocket response controls Admin UI;
// HA user context changes re-fetch data even when the pump does not change.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('custom_components/water_treatment_monitor/frontend/water-treatment-card.js','utf8');
let Card;
class Element {
  attachShadow(){this.shadowRoot={innerHTML:'',activeElement:null,addEventListener(){}};}
}
const context={HTMLElement:Element,customElements:{define(_name,cls){Card=cls}},window:{customCards:[]},Date,Math,Number,String,Intl,Blob,URL:{},clearInterval(){},setInterval(){},confirm(){return true},alert(){},console};
vm.runInNewContext(source,context);
const card=new Card();card.attachShadow();card.setConfig({});
card.data={source_entity:'binary_sensor.pump',can_admin:true,archive:{counts:{pump_runs:0},health:{ok:true},backfill:'finished'},selected:{start:1700000000,end:1700086400}};
card._hass={states:{'binary_sensor.pump':{state:'off'}}};
assert.equal(card.isAdmin(),true,'HA may not have populated hass.user yet; WebSocket is authoritative');
assert.match(card.nav(),/data-tab="admin"/);
card.data.can_admin=false;
card._hass.user={id:'any-user',is_admin:true};
assert.equal(card.isAdmin(),false,'hass.user must never override a denial from the WebSocket');
assert.doesNotMatch(card.nav(),/data-tab="admin"/);
card.data.can_admin=true;
card._hass.user={id:'some-user',is_admin:false};
assert.equal(card.isAdmin(),true,'authenticated WebSocket role must permit admin despite stale hass.user');
assert.match(card.nav(),/data-tab="admin"/);
card.render=()=>{card.renderCount=(card.renderCount||0)+1};
card._lastState='off';card._lastUserKey='pending';card._connected=true;
card.refresh=()=>{card.refreshCount=(card.refreshCount||0)+1;return Promise.resolve()};
card.hass={states:{'binary_sensor.pump':{state:'off'}},user:{id:'admin-user',is_admin:true}};
assert.equal(card.refreshCount,1,'late-arriving HA user context forces a fresh authorization lookup');
assert.equal(card.data,null,'stale session capabilities must be invalidated');
card.data={source_entity:'binary_sensor.pump',can_admin:true};
card.hass={states:{'binary_sensor.pump':{state:'off'}},user:{id:'admin-user',is_admin:true}};
assert.equal(card.refreshCount,1,'unchanged session and state do not trigger redundant fetch');
card.hass={states:{'binary_sensor.pump':{state:'off'}},user:{id:'ordinary-user',is_admin:false}};
assert.equal(card.refreshCount,2,'switching users without changing the pump revokes old capability');
assert.equal(card.data,null,'old admin capability is cleared when the user changes');
// A read initiated under the old role must not reinstate stale permissions
// after a new WebSocket request has refreshed the session.
const staleCard=new Card();staleCard.attachShadow();staleCard.range=1;staleCard.tab='overview';staleCard.busy=false;staleCard._connected=true;
staleCard._hass={states:{}};staleCard.data=null;staleCard.render=()=>{};
let finishOld;
staleCard.call=()=>new Promise(resolve=>{finishOld=resolve;});
(async()=>{
 const stale=staleCard.refresh(false);
 staleCard._authEpoch=1;
 finishOld({can_admin:true,source_entity:'binary_sensor.pump'});
 await stale;
 assert.equal(staleCard.data,null,'stale async results must not restore admin capability');
 })().catch(error=>{console.error(error);process.exitCode=1});
assert.match(source,/WTM_FRONTEND_VERSION='2\.0\.1'/);
console.log('2.0.1 frontend authorization and late user-update tests passed');
