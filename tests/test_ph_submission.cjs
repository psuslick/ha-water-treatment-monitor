const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../custom_components/water_treatment_monitor/frontend/water-treatment-card.js'),'utf8');
const cardDefs={};
class FakeCard {attachShadow(){this.shadowRoot={innerHTML:'',activeElement:null,addEventListener(){},querySelector(){return null}};return this.shadowRoot}}
const context={HTMLElement:FakeCard,customElements:{define(k,c){cardDefs[k]=c;}},window:{customCards:[]},Date,Intl,Number,Math,Array,Uint8Array,String,Set,Map,URL,console,confirm:()=>true,setInterval,clearInterval};
vm.createContext(context);vm.runInContext(source,context);
const Cls=cardDefs['water-treatment-monitor-card'];
(async()=>{
  const c=new Cls();c.attachShadow();c.setConfig({});
  c.tab='entries';c.range=1;c.data={selected:{start:100,end:200},schedules:[],manual:[],tests:[],capacity:[],quality_ranges:[],gaps_for_history:[]};
  c._hass={user:{is_admin:true}};c._formDirty=false;c._mutationPending=false;c.edit=null;c.error='';
  c.render=()=>{};c.refresh=async()=>{};
  const sends=[];
  c.call=async(type,payload)=>{sends.push({type,payload});return {id:42,ok:true}};
  const values={sampled:1728849600,location:'treated',ph:7.3,notes:'first entry'};
  await c.mutate('ph_tests','create',values,undefined,'fixed-request-42');
  assert.equal(sends.length,1);
  assert.equal(sends[0].payload.request_id,'fixed-request-42');
  assert.equal(c._phSaved.id,42);
  assert.match(c.phSavedConfirmation(),/Record another pH sample/);
  assert.doesNotMatch(c.entries(),/data-form="ph_tests"/,'saved form must not remain directly submittable');
  c._phSaved=null;
  assert.match(c.entries(),/data-form="ph_tests"/,'explicitly starting another re-enables creation');
  console.log('RC10 frontend pH one-shot confirmation and request token passed');
})().catch(e=>{console.error(e);process.exitCode=1});
