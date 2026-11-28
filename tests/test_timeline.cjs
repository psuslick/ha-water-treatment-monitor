'use strict';
const vm=require('node:vm');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../custom_components/water_treatment_monitor/frontend/water-treatment-card.js'),'utf8');
let Card;
const context={
 window:{customCards:[]},customElements:{define(_n,C){Card=C}},
 HTMLElement:class {attachShadow(){this.shadowRoot={addEventListener(){},innerHTML:''};return this.shadowRoot}},
 Date,Math,Number,String,Intl,URL:{},Blob,console,confirm(){return false},alert(){},setTimeout(){},clearTimeout(){},setInterval(){return 1},clearInterval(){}
};
vm.runInNewContext(script,context);
const c=new Card();c.setConfig({});c.attachShadow();
const start=1795737600,end=start+86400;
c.data={selected:{start,end},schedules:[{equipment:'softener',cadence:'demand'}],capacity:[],gaps_for_history:[{ts:start+30000,reason:'integration restart'}],unpaired:[{ts:start+60000}],analysis:{
 runs:[{started:start+1000,stopped:start+1120,seconds:120,category:'ordinary',quality:'usable'},
       {started:start+12000,stopped:start+12120,seconds:120,category:'testing',quality:'testing'}],
 windows:[{equipment:'neutralizer',start:start+16000,end:start+16960,quality:'provisional',runs_overlapping_window:3,pump_starts_inside_window:3}],
 manual:[],graph_sampled:false}};
c.timelineZoom=0;c.timelineAnchor=null;
let html=c.timeline();
for(const name of ['Scheduled softener','Scheduled neutralizer','Observed pump runs','Suspected regeneration','Testing','Incomplete / gaps','Softener exhaustion forecast','Manual treatment reports']){
 assert.ok(html.includes(name),`Missing required lane: ${name}`);
}
assert.match(html,/id="timeline-zoom"/);
assert.match(html,/data-chart="timeline"/);
assert.match(html,/data-tip="/);
assert.match(html,/Expected schedule only/);
assert.match(html,/Observed OFF: /);
assert.match(html,/Demand-based; no fixed dates established/);
assert.match(html,/Detection model not yet calibrated/);
assert.match(html,/Needs timed softener capacity readings/);
assert.match(html,/Testing records appear in both/);
assert.ok(c._timelineHits.length>=5,'Timeline should register real event and missing-observation targets');
const hit=c._timelineHits.find(hit=>hit.tip.includes('Observed ON'));
assert.ok(hit);
const svg={getBoundingClientRect(){return {left:0,top:0,width:1050,height:402}}};
const chart={querySelector(selector){return selector==='svg'?svg:null}};
const tip=c.timelineNearby({clientX:hit.x0+5,clientY:hit.y+9},chart);
assert.ok(tip.includes('Observed ON'),'Pointer near short bar should recover its data');
assert.equal(c.timelineNearby({clientX:hit.x0+150,clientY:hit.y+9},chart),null,'Unrelated hover should not fabricate an event');
assert.ok(c.timelineAxisTime(start,86400).includes(':'),'Short ranges must show clock time, not repeated date-only ticks');
const tooltip={hidden:true,textContent:'',style:{},getBoundingClientRect(){return {width:210,height:70}}};
const chartBox={getBoundingClientRect(){return {left:0,top:0,width:1050,height:402}},querySelector(selector){return selector==='.wtm-tooltip'?tooltip:null}};
c.showChartTip(chartBox,'Observed ON: sample',100,100);
assert.equal(tooltip.hidden,false);assert.equal(tooltip.textContent,'Observed ON: sample');
c.hideChartTip(chartBox);assert.equal(tooltip.hidden,true);
c.timelineZoom=3600;c.timelineAnchor=start+7000;
assert.equal(c.timelineWindow().span,3600);
html=c.timeline();assert.ok(html.includes('1 hour'));
console.log('RC9 timeline tests passed: eight lanes, correct axis, real hover targets, focus/tooltip helpers, no invented predictions and bounded zoom');
