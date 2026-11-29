// 2.0.0 maintenance and water-usage inputs remain usable and admin-only.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const filename='custom_components/water_treatment_monitor/frontend/water-treatment-card.js';
let Card;
class Element {attachShadow(){this.shadowRoot={innerHTML:'',activeElement:null,addEventListener(){}}};}
const context={HTMLElement:Element,customElements:{define(_name,cls){Card=cls}},window:{customCards:[]},Date,Math,Number,String,Intl,Blob,URL:{},clearInterval(){},setInterval(){},confirm(){return true},alert(){},console};
vm.runInNewContext(fs.readFileSync(filename,'utf8'),context);
const make=admin=>{
 const card=new Card();card.setConfig({});card.attachShadow();
 card._hass={user:{is_admin:admin},states:{'binary_sensor.pump':{state:'off'}}};
 card.data={source_entity:'binary_sensor.pump',pump_state:'off',selected:{start:1700000000,end:1700086400},archive:{counts:{pump_runs:0},health:{ok:true},backfill:'finished'},analysis:{runs:[],windows:[],manual:[],unresolved_windows:[],daily:[],ordinary_baseline:{count:0},treatment_baseline:{},window_count:0,window_with_overlap:0,ordinary_anomalies:[]},period_metrics:{},coverage:{},ph_reminder_days:30,latest_ph:null,schedules:[],capacity:[],tests:[],manual:[],quality_ranges:[],gaps_for_history:[],unpaired:[],latest_maintenance:{capacity:{observed:1700000000,percent:43},calcite:{observed:1700000001,pounds:50},big_blue:{observed:1700000002,cartridge:'5 micron'},meter:{observed:1700000003,gallons:198,reading_kind:'daily'}}};
 card.histSort='start';card.histDesc=true;card.histOffset=0;card.histType='';card.histClass='';card.histSearch='';
 card.historyData={offset:0,limit:50,total:0,rows:[]};return card;
};
(async()=>{
 const user=make(false);user.tab='overview';user.render();
 assert.match(user.shadowRoot.innerHTML,/Softener remaining/);
 assert.match(user.shadowRoot.innerHTML,/43\.0%/);
 assert.match(user.shadowRoot.innerHTML,/50 lb/);
 assert.match(user.shadowRoot.innerHTML,/Big Blue last changed/);
 assert.doesNotMatch(user.shadowRoot.innerHTML,/data-action="new-record"/);
 user.tab='history';user.render();assert.doesNotMatch(user.shadowRoot.innerHTML,/data-tab="admin"/);
 const admin=make(true);admin.tab='admin';admin.newRecordTable='capacity_readings';admin.render();
 assert.match(admin.shadowRoot.innerHTML,/name="percent"/);
 assert.match(admin.shadowRoot.innerHTML,/data-action="edit-row"|Admin records/);
 assert.match(admin.shadowRoot.innerHTML,/data-action="new-record" data-table="calcite_additions"/);
 admin.newRecordTable='calcite_additions';admin.render();assert.match(admin.shadowRoot.innerHTML,/name="pounds"/);
 admin.newRecordTable='big_blue_changes';admin.render();assert.match(admin.shadowRoot.innerHTML,/name="cartridge"/);
 assert.doesNotMatch(admin.shadowRoot.innerHTML,/name="cartridge"[^>]* required/);
 admin.newRecordTable='meter_readings';admin.render();assert.match(admin.shadowRoot.innerHTML,/name="reading_kind"/);
 assert.match(admin.shadowRoot.innerHTML,/name="gallons"/);
 admin.tab='overview';admin.render();
 admin.call=async()=>({offset:0,limit:50,total:0,rows:[]});
 await admin.click({target:{closest(selector){if(selector==='button')return {dataset:{action:'new-record',table:'capacity_readings'}};return null;}}});
 assert.equal(admin.tab,'admin');assert.equal(admin.newRecordTable,'capacity_readings');
 assert.match(admin.shadowRoot.innerHTML,/name="percent"/);
 console.log('2.0.0 maintenance UI: public read-only summary and admin-only visible quick input forms passed');
})().catch(e=>{console.error(e);process.exitCode=1});
