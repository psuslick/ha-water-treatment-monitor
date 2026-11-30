/* Water Treatment Monitor 2.0.2 — independent local dashboard component.
   No CDN; data via authenticated HA WebSocket; never controls any equipment. */
const WTM_FRONTEND_VERSION='2.0.2';
const WTM_NS='http://www.w3.org/2000/svg';
// A token belongs to a single prepared pH entry, not to each network attempt.
// WebCrypto is available on most HA origins; use a random fallback for older browsers.
const phSubmissionToken=()=>{
  if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID();
  if(globalThis.crypto?.getRandomValues){
    const a=new Uint8Array(16);globalThis.crypto.getRandomValues(a);
    return Array.from(a,n=>n.toString(16).padStart(2,'0')).join('');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
};
const WTM_COLORS={ordinary:'#38a3ba',expected:'#798ced',manual:'#ce9a66',excluded:'#777e8d',testing:'#b18fe0',incomplete:'#e4aa57',suspected:'#e8b552',forecast:'#85bbd5',mixed:'#a27ed3',pump:'#e26e72',softener:'#798ced',neutralizer:'#39a77e'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const localInput=t=>{const d=new Date((t??Date.now()/1000)*1000);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
const stamp=v=>v?new Date(v*1000).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'Not recorded';
const duration=s=>s==null?'—':(s<60?`${Math.round(s)} s`:`${(s/60).toFixed(1)} min`);
const num=v=>v==null?'—':Number(v).toLocaleString();
const rel=v=>v?.toLowerCase().replace(/_/g,' ')||'unknown';
const fmtDate=d=>new Date(d*1000).toLocaleDateString(undefined,{month:'short',day:'numeric'});
const shortDuration=s=>s==null?'?':s<60?`${Math.round(s)}s`:`${Math.round(s/60)}m`;
const dims={w:1050,h:402,left:185,right:20,top:26,bottom:34};
const svgRect=(x,y,w,h,color,alpha=1,tip='')=>`<rect x="${x.toFixed(2)}" y="${y}" width="${Math.max(w,1.7).toFixed(2)}" height="${Math.max(h,1).toFixed(2)}" rx="3" fill="${color}" opacity="${alpha}" data-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}"><title>${esc(tip)}</title></rect>`;

class WaterTreatmentCard extends HTMLElement {
  setConfig(config){this.config=config||{};}
  set hass(hass){
    // HA can populate/change the current user after the first card render. A
    // pump-only change check left the Admin tab hidden until the pump cycled.
    // Use the authenticated WebSocket capability for authorization, but react
    // to changes in HA's user context so the view stays current.
    const user=hass?.user;
    const userKey=user ? `${user.id??''}:${user.is_admin===true}` : 'pending';
    const src=this.data?.source_entity;
    const state=src?hass?.states?.[src]?.state:null;
    const changed=this._lastState!==state||this._lastUserKey!==userKey;
    const userChanged=this._lastUserKey!==undefined&&this._lastUserKey!==userKey;
    this._hass=hass;
    this._lastState=state;
    this._lastUserKey=userKey;
    if(userChanged&&this.data&&this._connected){
      // A different login/role must not retain the previous session's admin
      // capability. The new get result is tied to this WebSocket connection.
      // Increment an epoch so a slow response from the old user cannot
      // overwrite this newer session's authenticated role.
      this._authEpoch=(this._authEpoch||0)+1;
      this.data=null;
      this.historyData=null;
      this.rowEdit=null;
      this.newRecordTable=null;
      this.refresh(false);
    }else if(changed&&this.data&&!this._shouldHoldForm())this.render();
  }
  connectedCallback(){
    if(this._connected)return;this._connected=true;
    if(!this._initialized){
      this.tab='overview';this.range=1;this.customStart=Date.now()/1000-7*86400;this.customEnd=Date.now()/1000;
      this.edit=null;this.rowEdit=null;this.historyData=null;this._phSaved=null;this.newRecordTable=null;
      this.histType='';this.histClass='';this.histSearch='';this.histSort='start';this.histDesc=true;this.histOffset=0;
      this.busy=false;this.data=null;this._formDirty=false;this.notice='';this.timelineZoom=0;this.timelineAnchor=null;this._timelineHits=[];this._initialized=true;
    }
    if(!this.shadowRoot)this.attachShadow({mode:'open'});
    if(!this._handlersBound){
      this.shadowRoot.addEventListener('click',e=>this.click(e));
      this.shadowRoot.addEventListener('input',e=>{const form=e.target?.closest?.('form[data-form]');if(form){this._formDirty=true;if(!this._mutationPending&&form.dataset.form!=='row-edit')delete form.dataset.requestId;}});
      this.shadowRoot.addEventListener('change',e=>this.change(e));
      this.shadowRoot.addEventListener('submit',e=>this.submit(e));
      this.shadowRoot.addEventListener('pointermove',e=>this.chartHover(e));
      this.shadowRoot.addEventListener('pointerout',e=>this.chartLeave(e));
      this.shadowRoot.addEventListener('focusin',e=>this.chartFocus(e));
      this.shadowRoot.addEventListener('focusout',e=>this.chartLeave(e));
      this.shadowRoot.addEventListener('keydown',e=>{const t=e.target?.closest?.('.wtm-timeline-item');if(t&&(e.key==='Enter'||e.key===' ')){e.preventDefault();this.zoomToTimelineEvent(t)}});
      this._handlersBound=true;
    }
    this.refresh();this.timer=setInterval(()=>{if(!this.busy)this.refresh(false)},60000);
  }
  disconnectedCallback(){clearInterval(this.timer);this._connected=false;}
  getCardSize(){return 14;}
  _shouldHoldForm(){return this._formDirty || !!this.shadowRoot?.activeElement?.closest?.('form[data-form]')}
  _unsavedOkay(){return !this._formDirty || confirm('Discard unsaved Water Treatment changes?')}
  _showFormError(message,table){
    const root=this.shadowRoot;
    if(!root)return;
    // The entries view has TWO forms. Errors must appear on the form that
    // failed, not silently under the unrelated manual-backwash form.
    const form=root.querySelector?.(`form[data-form="${table}"]`);
    if(form?.insertAdjacentHTML){
      form.querySelector?.('.wtm-form-error')?.remove();
      form.insertAdjacentHTML('afterbegin',`<div class="alert bad wtm-form-error" style="grid-column:1/-1">${esc(message)}</div>`);
    }
  }
  async call(type,extras={}) {if(!this._hass?.callWS)throw new Error('Home Assistant WebSocket not available');return this._hass.callWS({type:`water_treatment_monitor/${type}`,...extras});}
  async refresh(loading=true){if(this.busy && loading)return;if(loading)this.busy=true;const authEpoch=this._authEpoch||0;try{
    const end=this.range===0?this.customEnd:Math.floor(Date.now()/1000)+2;
    const start=this.range===0?this.customStart:end-this.range*86400;
    const result=await this.call('get',{start,end});
    if(authEpoch!==(this._authEpoch||0))return; // stale user-session response
    this.data=result;this.error='';
    if(this.tab==='history'||this.tab==='admin')await this.loadHistory();
  }catch(e){this.error=String(e?.message||e)}finally{this.busy=false;if(!this._shouldHoldForm())this.render();}}
  styles(){return `<style>
:host {display:block;--wtm-muted:var(--secondary-text-color,#8793a6);--wtm-fg:var(--primary-text-color,#e4e8ef);--wtm-bg:var(--card-background-color,#1b2430);--wtm-line:var(--divider-color,#384556);font-family:var(--paper-font-body1_-_font-family,system-ui,sans-serif);color:var(--wtm-fg)}
*{box-sizing:border-box}ha-card{padding:0;background:var(--wtm-bg);overflow:hidden} .shell{padding:18px 20px 22px;max-width:1400px;margin:auto}
.top{display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap}.title{font-size:24px;font-weight:750;letter-spacing:-.8px}.sub{font-size:12px;color:var(--wtm-muted)}
.tabs{display:flex;gap:5px;overflow:auto;padding:17px 0 13px;border-bottom:1px solid var(--wtm-line);margin-bottom:16px}.tab{background:transparent;border:0;color:var(--wtm-muted);border-radius:9px;font-weight:650;padding:10px 14px;cursor:pointer;white-space:nowrap}.tab.active{background:var(--primary-color,#448aff);color:white}
.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:12px 0 20px}.metric{border:1px solid var(--wtm-line);border-radius:13px;padding:14px;min-width:0}.metric strong{display:block;font-size:25px;margin:5px 0;font-variant-numeric:tabular-nums}.metric small{font-size:11px;color:var(--wtm-muted);line-height:1.5;display:block}.eyebrow{font-size:11px;font-weight:700;letter-spacing:.6px;color:var(--wtm-muted);text-transform:uppercase}
.pill{font-size:11px;border-radius:40px;padding:5px 8px;background:var(--secondary-background-color,#293543);white-space:nowrap}.on{color:#4ecdb0}.off{color:var(--wtm-muted)}.warn{color:#dba24a}.bad{color:#e26e72}
h3{font-size:16px;margin:10px 0 6px}.panel{border:1px solid var(--wtm-line);border-radius:14px;padding:15px;margin:12px 0}.hint{font-size:12px;color:var(--wtm-muted);line-height:1.6}.key{display:flex;align-items:center;gap:5px;font-size:11px}.legend{display:flex;flex-wrap:wrap;gap:12px;margin:7px 0 14px}.dot{width:9px;height:9px;border-radius:3px;display:inline-block}.controls{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.spacer{flex:1}.split{display:grid;grid-template-columns:1fr 1fr;gap:12px}.forms{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px} .field{display:flex;flex-direction:column;gap:4px;min-width:0}label{font-size:12px;color:var(--wtm-muted)}
input,select,textarea{width:100%;max-width:100%;color:var(--wtm-fg);background:var(--secondary-background-color,#222e3b);border:1px solid var(--wtm-line);padding:9px;border-radius:8px;font:inherit} textarea{resize:vertical;min-height:50px}
button{border:1px solid var(--wtm-line);border-radius:8px;background:var(--secondary-background-color,#293543);color:var(--wtm-fg);padding:9px 12px;cursor:pointer;font:inherit;font-size:12px}button.primary{background:var(--primary-color,#3987d8);color:white;border:0}button.danger{color:#e38f8f}button:disabled{opacity:.5;cursor:wait}.alert{background:var(--secondary-background-color,#293543);padding:11px 14px;border-radius:9px;font-size:12px;margin:10px 0}.tablewrap{overflow:auto;max-height:470px;border-radius:10px;border:1px solid var(--wtm-line)}table{width:100%;border-collapse:collapse;font-size:12px;text-align:left}th,td{padding:10px 12px;border-bottom:1px solid var(--wtm-line);white-space:nowrap}th{color:var(--wtm-muted);position:sticky;top:0;background:var(--wtm-bg);font-weight:650}svg{width:100%;height:auto;display:block}.desc{font-size:12px;color:var(--wtm-muted)}.actions{display:flex;gap:8px;flex-wrap:wrap;margin:11px 0 0}.actions button{margin-right:2px} .notice{border-left:3px solid #c69a4f;padding:6px 12px;margin:12px 0;font-size:12px;background:var(--secondary-background-color,#26303b)}.small{font-size:11px}.form-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.inputbox{min-width:0} .muted{color:var(--wtm-muted)}.sparkline{stroke:#38a3ba;fill:none;stroke-width:2}
.row-edit-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;padding:12px;background:var(--secondary-background-color,#222e3b);border-radius:10px}.editing{background:var(--secondary-background-color,#222e3b)}
th button{background:none;border:0;padding:0;text-align:left;color:inherit;font-weight:inherit;cursor:pointer}.history-controls{display:flex;flex-wrap:wrap;gap:9px;align-items:center;margin:14px 0}.history-controls input{width:200px}.history-controls select{width:185px}
.nowrap{white-space:nowrap}.dim{opacity:.7}.gridline{stroke:var(--wtm-line);stroke-width:1;opacity:.8}
.wtm-chart{position:relative;isolation:isolate;margin-top:10px}.wtm-chart svg{width:100%;height:auto;display:block}
.wtm-chart [data-tip]{cursor:help}.wtm-chart .wtm-timeline-item{cursor:zoom-in}.wtm-chart [data-tip]:focus-visible{outline:2px solid var(--primary-color,#448aff);outline-offset:2px}
.wtm-tooltip{position:absolute;z-index:30;max-width:min(330px,95%);min-width:200px;padding:10px 12px;border-radius:9px;border:1px solid var(--wtm-line);background:var(--primary-background-color,#151b24);color:var(--wtm-fg);white-space:pre-line;box-shadow:0 6px 22px #0009;font-size:12px;line-height:1.5;pointer-events:none;overflow-wrap:anywhere}
.wtm-tooltip[hidden]{display:none!important}.timeline-controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0 6px}.timeline-controls label{display:flex;gap:7px;align-items:center}.timeline-controls select{width:auto;padding:6px 9px}.timeline-controls button{padding:6px 10px}
.timeline-meta{font-size:11px;color:var(--wtm-muted);margin-top:4px}.timeline-note{font-size:11px;color:var(--wtm-muted);margin-top:8px;line-height:1.6}
@media (max-width:900px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.forms,.split{grid-template-columns:1fr}}
@media (max-width:520px){.metrics,.form-grid{grid-template-columns:1fr}.shell{padding:13px}.title{font-size:20px}}
</style>`}
  isAdmin(){
    // The backend authenticates connection.user and uses the same role for
    // @require_admin mutations. Do not depend solely on hass.user being ready.
    if(typeof this.data?.can_admin==='boolean')return this.data.can_admin;
    return !!this._hass?.user?.is_admin;
  }
  nav(){return `<div class="tabs">${[['overview','Overview'],['analysis','Analysis'],['history','History'],...(this.isAdmin()?[['admin','Admin']]:[])].map(([id,name])=>`<button class="tab ${this.tab===id?'active':''}" data-tab="${id}">${name}</button>`).join('')}</div>`}
  metric(name,val,foot){return `<div class="metric"><span class="eyebrow">${esc(name)}</span><strong>${esc(val)}</strong><small>${esc(foot)}</small></div>`}
  rangePicker(){return `<div class="controls"><span class="hint">Analysis range</span><select id="range" style="width:auto">${[[1,'24 hours'],[7,'7 days'],[30,'30 days'],[90,'90 days'],[365,'1 year'],[1825,'5 years'],[3650,'10 years'],[0,'Custom dates']].map(([n,label])=>`<option value="${n}" ${this.range===n?'selected':''}>${label}</option>`).join('')}</select>${this.range===0?`<label>From <input id="range-from" type="datetime-local" value="${localInput(this.customStart)}"></label><label>To <input id="range-to" type="datetime-local" value="${localInput(this.customEnd)}"></label><button data-action="apply-range">Apply</button>`:''}<button data-action="refresh">Refresh</button></div>`}
  status(){const state=this._hass?.states[this.data?.source_entity]?.state||this.data?.pump_state||'unavailable';const a=this.data?.archive||{};return `<span class="pill ${state==='on'?'on':state==='off'?'off':'bad'}">Well pump: ${esc(state.toUpperCase())}</span><span class="pill ${a.health?.ok?'on':'bad'}">Archive: ${a.health?.ok?'healthy':'check error'}</span>`}
  render(){if(!this.shadowRoot)return;let html=this.styles()+`<ha-card><div class="shell"><div class="top"><div><div class="title">Water Treatment <span class="small muted" title="Loaded frontend build">v${WTM_FRONTEND_VERSION}</span></div><div class="sub">Historic pump evidence, expected treatment windows and editable water-quality records</div></div><div class="controls">${this.data?this.status():''}</div></div>`;
    if(this.error)html+=`<div class="alert bad" role="alert">${esc(this.error)}. Check integration setup and logs.</div>`;
    if(this.notice)html+=`<div class="alert" role="status" aria-live="polite">${esc(this.notice)}</div>`;
    if(this.data){html+=this.nav()+this.rangePicker();if(this.tab==='overview')html+=this.overview();if(this.tab==='analysis')html+=this.analysis();if(this.tab==='schedules')html+=this.schedules();if(this.tab==='entries')html+=this.entries();if(this.tab==='archive')html+=this.archive();if(this.tab==='history')html+=this.history(false);if(this.tab==='admin')html+=this.isAdmin()?this.admin():'<div class="alert bad">Administrator access required.</div>';}else html+=`<div class="panel">${this.busy?'Reading the archive and Recorder backfill…':'No data received yet. Install/configure the Water Treatment Monitor integration first.'}</div>`;
    this.shadowRoot.innerHTML=html+'</div></ha-card>';
  }
  coverageSummary(key){const cov=this.data.coverage?.[key];const c=cov?.status||'no_archive';return c==='observed_window'?'Observed, not independently certified':c==='partial'?`Partial archive since ${stamp(cov.coverage_from)}`:c==='interrupted'?'Continuity interruption or excluded interval':'No usable archive period';}
  overview(){const d=this.data,a=d.archive,st=this._hass?.states[d.source_entity]?.state||d.pump_state,metrics=d.period_metrics||{};
    const met=Object.entries(metrics).map(([key,m])=>this.metric(`${key} average`,duration(m.mean_seconds),`${num(m.count)} usable relay intervals; ${num(m.excluded_count||0)} excluded · ${this.coverageSummary(key)}`)).join('');
    let last=a.health?.latest_run;
    return `<div class="metrics">${this.metric('Pump relay',String(st).toUpperCase(),st==='on'?`Reported ON for approximately ${duration(Math.max(0,Date.now()/1000-d.pump_last_changed))}; this is not a validated completed run`:`Last state change ${stamp(d.pump_last_changed)}`)}${this.metric('Last usable relay run',last?stamp(last):'Not archived',`Source: ${d.source_entity}`)}${this.metric('Archived relay intervals',num(a.counts.pump_runs),a.coverage_from?`Coverage recorded from ${stamp(a.coverage_from)}`:'Backfill pending or no available Recorder history')}${this.metric('Backfill',rel(a.backfill),a.last_backfill?`${a.last_backfill.new_edges} new edges in latest import`:'First import may be in progress')}</div>
    ${d.ph_reminder_days>0 && (!d.latest_ph || Date.now()/1000-d.latest_ph.sampled>d.ph_reminder_days*86400)?`<div class="notice">pH measurement reminder: ${d.latest_ph?'last recorded '+stamp(d.latest_ph.sampled):'no pH measurement recorded'}. Testing interval: ${d.ph_reminder_days} days. This is a dashboard reminder, not an alarm.</div>`:''}
    <section class="panel"><h3>Softener measurements and maintenance</h3>${this.maintenanceSummary()}</section>
    <h3>Average quality-qualified relay interval</h3><div class="metrics">${met}</div>
    <section class="panel"><h3>Pump activity against treatment schedule</h3><p class="hint">Expected periods are based on the schedule revision effective at each point in time; overlapping pump cycles are measurements, not proof of regeneration.</p>${this.timeline()}</section>
    <section class="panel"><h3>Backup health</h3>${this.backupSummary()}</section>
    <div class="split"><section class="panel"><h3>Expected window comparison</h3>${this.windowSummary()}</section><section class="panel"><h3>Recent relay intervals</h3>${this.runTable(8)}</section></div>`;
  }
  maintenanceSummary(){
    const latest=this.data?.latest_maintenance||{},capacity=latest.capacity,calcite=latest.calcite,filter=latest.big_blue,meter=latest.meter;
    const cap=capacity?Number(capacity.percent).toFixed(1)+'%':'Not recorded';
    const gal=meter?`${num(meter.gallons)} gal (${meter.reading_kind==='cumulative'?'total register':'controller daily'})`:'Not recorded';
    const rows=`<div class="metrics">${this.metric('Softener remaining',cap,capacity?'Read '+stamp(capacity.observed):'Needs manual Culligan reading')}
       ${this.metric('Calcite last added',calcite?num(calcite.pounds)+' lb':'Not recorded',calcite?stamp(calcite.observed):'No additions logged')}
       ${this.metric('Big Blue last changed',filter?stamp(filter.observed):'Not recorded',filter?.cartridge||'No cartridge replacement logged')}
       ${this.metric('Culligan meter',gal,meter?stamp(meter.observed):'No measured meter volume entered')}</div>`;
    const links=this.isAdmin()?`<div class="actions"><button data-action="new-record" data-table="capacity_readings">Record softener %</button>
      <button data-action="new-record" data-table="meter_readings">Record meter gallons</button>
      <button data-action="new-record" data-table="calcite_additions">Log calcite</button>
      <button data-action="new-record" data-table="big_blue_changes">Log filter change</button></div>`:'';
    return rows+links+'<p class="hint">Projected water consumption is not yet calibrated. Pump runtime is measured; gallons are not. The softener exhaustion and suspected-regeneration forecasts remain separate unfinished models.</p>';
  }
  windowSummary(){const a=this.data.analysis;const missing=a.windows.filter(w=>!w.runs_overlapping_window).length;return `<div class="metrics" style="grid-template-columns:1fr 1fr">${this.metric('Expected windows',num(a.window_count),'In selected range')}${this.metric('No pump overlap',num(missing),'Review; not a failed-regeneration verdict')}</div>${a.unresolved_windows.length?`<div class="notice">${a.unresolved_windows.length} scheduled times fall on ambiguous or nonexistent DST times and require physical-controller verification.</div>`:''}<p class="hint">A pressure tank can satisfy some demand without starting the pump. Check sensor availability and phase timings before investigating a missing overlap.</p>${Object.entries(a.treatment_baseline||{}).map(([equip,v])=>`<p class="hint"><strong>${esc(equip)}:</strong> ${v.sample_windows} comparable windows with pumping; median ${duration(v.median_pump_seconds)}, P90 ${duration(v.p90_pump_seconds)}. Provisional context, not calibrated acceptance limits.</p>`).join('')}` }
  chartWrap(svg,kind){return `<div class="wtm-chart" data-chart="${esc(kind)}">${svg}<div class="wtm-tooltip" hidden role="status"></div></div>`}
  timelineWindow(){
    const selected=this.data.selected,span=selected.end-selected.start,zoom=this.timelineZoom;
    if(!zoom||zoom>=span)return {start:selected.start,end:selected.end,span};
    const anchor=Math.max(selected.start+zoom,Math.min(selected.end,this.timelineAnchor??selected.end));
    return {start:anchor-zoom,end:anchor,span:zoom};
  }
  timelineAxisTime(at,span){
    const date=new Date(at*1000);
    const options=span<=48*3600?{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}
      :span<=60*86400?{month:'short',day:'numeric'}:{month:'short',year:'2-digit'};
    return date.toLocaleString(undefined,options);
  }
  chartHover(e){
    const chart=e.target?.closest?.('.wtm-chart');if(!chart)return;
    let tip=e.target?.closest?.('[data-tip]')?.getAttribute?.('data-tip');
    if(!tip&&chart.dataset.chart==='timeline')tip=this.timelineNearby(e,chart);
    if(!tip){this.hideChartTip(chart);return}
    this.showChartTip(chart,tip,e.clientX,e.clientY);
  }
  zoomToTimelineEvent(el){
    if(!this.data?.selected)return;
    const start=Number(el.dataset.start),end=Number(el.dataset.end);
    if(!Number.isFinite(start)||!Number.isFinite(end))return;
    const available=this.data.selected.end-this.data.selected.start;
    if(available<=3600)return;
    const zoom=3600,center=(start+end)/2;
    this.timelineZoom=zoom;
    this.timelineAnchor=Math.min(this.data.selected.end,Math.max(this.data.selected.start+zoom,center+zoom/2));
    this.render();
  }
  timelineNearby(e,chart){
    const svg=chart.querySelector?.('svg'),rect=svg?.getBoundingClientRect?.();
    if(!rect?.width||!rect?.height)return null;
    const x=(e.clientX-rect.left)*dims.w/rect.width;
    const y=(e.clientY-rect.top)*dims.h/rect.height;
    const tolerance=14*dims.w/rect.width;
    let best=null,bestDistance=Infinity;
    for(const item of (this._timelineHits||[])){
      if(y<item.y-6||y>item.y+24)continue;
      const distance=Math.max(item.x0-x, x-item.x1, 0);
      if(distance<=tolerance&&distance<bestDistance){best=item;bestDistance=distance}
    }
    return best?.tip||null;
  }
  showChartTip(chart,text,x,y){
    const tip=chart.querySelector?.('.wtm-tooltip');if(!tip)return;
    const rect=chart.getBoundingClientRect();
    tip.textContent=text;tip.hidden=false;
    const measured=tip.getBoundingClientRect();
    const left=Math.max(3,Math.min(rect.width-measured.width-3,x-rect.left+12));
    const top=Math.max(2,Math.min(rect.height-measured.height-2,y-rect.top-measured.height-10));
    tip.style.left=`${left}px`;tip.style.top=`${top}px`;
  }
  hideChartTip(chart){const tip=chart?.querySelector?.('.wtm-tooltip');if(tip)tip.hidden=true}
  chartFocus(e){
    const target=e.target?.closest?.('[data-tip]'),chart=target?.closest?.('.wtm-chart');
    if(!chart)return;
    const rect=target.getBoundingClientRect();
    this.showChartTip(chart,target.getAttribute('data-tip'),rect.left+rect.width/2,rect.top+rect.height/2);
  }
  chartLeave(e){
    const chart=e.target?.closest?.('.wtm-chart');
    if(!chart)return;
    const next=e.relatedTarget?.closest?.('.wtm-chart');
    if(next!==chart)this.hideChartTip(chart);
  }
  timeline(){
    const a=this.data.analysis,selected=this.data.selected;
    const view=this.timelineWindow(),lo=view.start,hi=view.end,span=view.span;
    const left=dims.left,width=dims.w-dims.left-dims.right;
    const x=t=>left+(t-lo)/span*width;
    const lanes=[
      {key:'softener',title:'Scheduled softener',y:38,color:WTM_COLORS.softener},
      {key:'neutralizer',title:'Scheduled neutralizer',y:76,color:WTM_COLORS.neutralizer},
      {key:'pump',title:'Observed pump runs',y:114,color:WTM_COLORS.pump},
      {key:'suspected',title:'Suspected regeneration',y:152,color:WTM_COLORS.suspected},
      {key:'testing',title:'Testing',y:190,color:WTM_COLORS.testing},
      {key:'incomplete',title:'Incomplete / gaps',y:228,color:WTM_COLORS.incomplete},
      {key:'forecast',title:'Softener exhaustion forecast',y:266,color:WTM_COLORS.forecast},
      {key:'manual',title:'Manual treatment reports',y:304,color:WTM_COLORS.manual},
    ];
    const byLane=Object.fromEntries(lanes.map(v=>[v.key,0]));
    this._timelineHits=[];
    const block=(lane,start,end,label,tip,color,alpha=1)=>{
      if(!Number.isFinite(start)||!Number.isFinite(end)||end<lo||start>hi)return '';
      const y=lanes.find(l=>l.key===lane)?.y??0;
      const x0=x(Math.max(start,lo)),x1=x(Math.min(Math.max(end,start),hi));
      const visible=Math.max(1.7,x1-x0);
      const str=`${label}\n${tip}`;
      this._timelineHits.push({y,x0,x1:x0+visible,tip:str});byLane[lane]++;
      const labelText=visible>Math.max(27,label.length*5.8+9)
        ?`<text x="${(x0+4).toFixed(2)}" y="${y+12}" font-size="10" fill="#fff" pointer-events="none">${esc(label)}</text>`:'';
      return `<g class="wtm-timeline-item" data-tip="${esc(str)}" data-start="${start}" data-end="${end}" tabindex="0" role="button" aria-label="${esc(str)}">`+
        `<rect x="${x0.toFixed(2)}" y="${y}" width="${visible.toFixed(2)}" height="18" rx="3" fill="${color}" opacity="${alpha}"/>${labelText}</g>`;
    };
    let svg=`<svg viewBox="0 0 ${dims.w} ${dims.h}" role="group" aria-label="Water treatment event timeline, time on horizontal axis and event categories on separate rows">`;
    for(let i=0;i<=6;i++){
      const at=lo+span*i/6;
      svg+=`<line class="gridline" x1="${x(at).toFixed(2)}" x2="${x(at).toFixed(2)}" y1="28" y2="328"/>`+
        `<text x="${x(at).toFixed(2)}" y="360" font-size="10" text-anchor="middle" fill="currentColor">${esc(this.timelineAxisTime(at,span))}</text>`;
    }
    for(const lane of lanes){svg+=`<text x="4" y="${lane.y+12}" fill="currentColor" font-size="11">${esc(lane.title)}</text>`+
      `<line class="gridline" x1="${left}" x2="${dims.w-dims.right}" y1="${lane.y+22}" y2="${lane.y+22}"/>`}
    const windows=(a.windows||[]).filter(w=>w?.start!=null&&w?.end!=null);
    for(const w of windows){
      if(w.equipment!=='softener'&&w.equipment!=='neutralizer')continue;
      const lane=w.equipment,tip=`Expected schedule only (not confirmed operation)\n${stamp(w.start)} to ${stamp(w.end)}\n${w.runs_overlapping_window??0} pump overlaps · ${w.pump_starts_inside_window??0} pump starts\nCoverage: ${w.quality||'unknown'}`;
      svg+=block(lane,w.start,w.end,`${Math.round((w.end-w.start)/60)}m`,tip,WTM_COLORS[lane],.78);
    }
    for(const w of a.manual||[]){
      if(!Number.isFinite(w.started)||!Number.isFinite(w.duration_min)||w.duration_min<=0)continue;
      svg+=block('manual',w.started,w.started+w.duration_min*60,`${w.equipment||'Manual'}`,
        `Manual report · ${stamp(w.started)}\nReported duration: ${duration(w.duration_min*60)}\nNot independently confirmed by relay`,WTM_COLORS.manual,.95);
    }
    for(const r of a.runs||[]){
      if(!Number.isFinite(r.started)||!Number.isFinite(r.stopped)||r.stopped<=r.started)continue;
      const tip=`Observed ON: ${stamp(r.started)}\nObserved OFF: ${stamp(r.stopped)}\nDuration: ${duration(r.seconds)}\nContext: ${rel(r.category)} · Quality: ${r.quality||'usable'}`;
      const cat=r.category;
      const color=cat==='testing'?WTM_COLORS.testing:cat==='ordinary'?WTM_COLORS.pump:(WTM_COLORS[cat]||WTM_COLORS.expected);
      svg+=block('pump',r.started,r.stopped,shortDuration(r.seconds),tip,color,.97);
      if(cat==='testing')svg+=block('testing',r.started,r.stopped,'Test',tip+'\nClassified Testing; excluded from normal statistics',WTM_COLORS.testing,.94);
    }
    // A missing OFF edge is a point-in-time observation, not a duration.
    for(const g of this.data.gaps_for_history||[]){
      if(!Number.isFinite(g.ts))continue;
      svg+=block('incomplete',g.ts,g.ts,'Gap',`Recorder or sensor coverage gap\n${stamp(g.ts)}\n${g.reason||'Unknown reason'}\nNo run duration inferred`,WTM_COLORS.incomplete,.95);
    }
    for(const e of this.data.unpaired||[]){
      if(!Number.isFinite(e.ts))continue;
      svg+=block('incomplete',e.ts,e.ts,'ON?',`Unpaired ON observation\n${stamp(e.ts)}\nOFF not observed; duration unknown`,WTM_COLORS.incomplete,.95);
    }
    // These rows intentionally remain empty until a calibrated, documented
    // detection/forecast model exists. Do not invent events from pump run frequency.
    const visible=Object.values(byLane).reduce((total,v)=>total+v,0);
    const status=(lane,description)=>`<text x="${left+8}" y="${lane.y+12}" font-size="10" fill="currentColor" opacity=".58">${esc(description)}</text>`;
    const softener=this.data.schedules?.find(w=>w.equipment==='softener');
    if(!byLane.softener)svg+=status(lanes[0],softener?.cadence==='demand'?'Demand-based; no fixed dates established':'No configured expected windows in this period');
    if(!byLane.neutralizer)svg+=status(lanes[1],'No configured expected windows in this period');
    if(!byLane.pump)svg+=status(lanes[2],'No completed pump runs in this view');
    svg+=status(lanes[3],'Detection model not yet calibrated; no inferred events shown');
    if(!byLane.testing)svg+=status(lanes[4],'No Testing runs in this view');
    if(!byLane.incomplete)svg+=status(lanes[5],'No recorded gaps in this view');
    svg+=status(lanes[6],!this.data.capacity?.length?'Needs timed softener capacity readings':'Forecast not yet calibrated; no projection generated');
    if(!byLane.manual)svg+=status(lanes[7],'No manual reports in this view');
    svg+='</svg>';
    const options=[['0','Full selected range'],['3600','1 hour'],['10800','3 hours'],['21600','6 hours'],['43200','12 hours'],['86400','24 hours'],['604800','7 days'],['2592000','30 days']]
      .filter(([seconds])=>seconds==='0'||Number(seconds)<selected.end-selected.start)
      .map(([seconds,label])=>`<option value="${seconds}" ${this.timelineZoom===Number(seconds)?'selected':''}>${label}</option>`).join('');
    const zoom=!!this.timelineZoom&&this.timelineZoom<selected.end-selected.start;
    const prevDisabled=!zoom||lo<=selected.start+1, nextDisabled=!zoom||hi>=selected.end-1;
    const controls=`<div class="timeline-controls"><label>Timeline zoom <select id="timeline-zoom" aria-label="Timeline zoom">${options}</select></label>`+
      `<button data-action="timeline-prev" ${prevDisabled?'disabled':''} aria-label="Earlier timeline period">Earlier</button>`+
      `<button data-action="timeline-next" ${nextDisabled?'disabled':''} aria-label="Later timeline period">Later</button>`+
      `<span class="timeline-meta">${esc(stamp(lo))} – ${esc(stamp(hi))} · ${visible} displayed event markers</span></div>`;
    const legend=`<div class="legend">${[['Observed pump',WTM_COLORS.pump],['Expected treatment',WTM_COLORS.softener],['Neutralizer schedule',WTM_COLORS.neutralizer],['Testing',WTM_COLORS.testing],['Missing evidence',WTM_COLORS.incomplete],['Manual report',WTM_COLORS.manual]].map(([t,c])=>`<span class="key"><i class="dot" style="background:${c}"></i>${esc(t)}</span>`).join('')}</div>`;
    return controls+this.chartWrap(svg,'timeline')+legend+`<div class="timeline-note">Hover near a bar, or tab to it, for its actual timestamps, duration and evidence. Click a bar to zoom around its event, or select an hour manually to read short-run labels. Testing records appear in both the measured-pump lane and Testing lane for classification visibility, but are counted only once. A blank suspected/forecast row means those models have not been validated, not that such events are impossible.${a.graph_sampled?' The run plot was sampled; use History for the complete archive.':''}</div>`;
  }
  async loadHistory(){
    if(!this.data)return;
    try{this.historyData=await this.call('history',{
      start:this.data.selected.start,end:this.data.selected.end,offset:this.histOffset,limit:50,
      sort:this.histSort,descending:this.histDesc,record_type:this.histType,
      classification:this.histClass,search:this.histSearch});this.historyError='';
    }catch(e){this.historyError=String(e?.message||e);this.historyData=null;}
  }
  history(admin=false){
    const d=this.historyData,cols=[['type','Record Type'],['classification','Classification'],['start','Date'],['start','Start Time'],['end','End Time'],['duration','Total Duration'],['confidence','Confidence Level'],['value','Value'],['notes','Notes']];
    const types=['','Pump Run','Schedule Revision','Manual Regeneration','pH Reading','Softener Capacity','Calcite Addition','Big Blue Filter Change','Water Meter Reading','Data Gap','Quality Annotation','Unpaired Pump ON'];
    const classes=['','Normal','Testing','Incomplete','Excluded','Review','Scheduled','Reported','Recorded'];
    const opts=(arr,current)=>arr.map(v=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(v||'All')}</option>`).join('');
    let html=`<section class="panel"><h3>${admin?'Admin records — inline editing':'Historical records'}</h3>
      <p class="hint">${admin?'Only one row can be edited at a time. Sensor observations and durations are immutable; changes are audited.':'Read-only historical record view. Classification identifies evidence quality, not proof of a valve action.'}</p>
      <div class="history-controls"><label>Record type <select id="hist-type">${opts(types,this.histType)}</select></label>
      <label>Classification <select id="hist-class">${opts(classes,this.histClass)}</select></label>
      <label>Search <input type="search" id="hist-search" value="${esc(this.histSearch)}" placeholder="Notes or equipment"></label>
      <button data-action="history-search">Apply filters</button><button data-action="history-reset">Reset</button></div>`;
    if(this.historyError)html+=`<div class="alert bad">${esc(this.historyError)}</div>`;
    if(!d)return html+'<p class="hint">Loading records…</p></section>';
    html+=`<div class="tablewrap"><table><thead><tr>${admin?'<th>Action</th>':''}${cols.map(([key,label])=>`<th><button data-hist-sort="${key}" title="Sort ${esc(label)}">${esc(label)}${this.histSort===key?(this.histDesc?' ▼':' ▲'):''}</button></th>`).join('')}</tr></thead><tbody>`;
    for(const r of d.rows){const id=r.source_table+'|'+r.record_id;const editing=admin&&this.rowEdit?.key===id;
      const canEdit=admin&&!['gaps','unpaired_edges'].includes(r.source_table);
      const color=r.classification==='Testing'?'#b18fe0':r.classification==='Incomplete'?'#e4aa57':r.classification==='Excluded'?'#a5a5ab':'inherit';
      const date=r.started_at?new Date(r.started_at*1000).toLocaleDateString():'—';
      const start=r.started_at?new Date(r.started_at*1000).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'—';
      const end=r.ended_at?new Date(r.ended_at*1000).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'—';
      const entry=[r.record_type,r.classification,date,start,end,r.seconds==null?'—':duration(r.seconds),r.confidence,r.value??'—',r.notes||'—'];
      const actions=canEdit?(editing?`<button title="Save changes" data-action="save-row">✓</button><button title="Cancel edit" data-action="cancel-row">×</button>`:`<button title="Edit record" data-action="edit-row" data-key="${esc(id)}">✎</button>`):'—';
      html+=`<tr class="${editing?'editing':''}">${admin?`<td class="nowrap">${actions}</td>`:''}${entry.map((v,i)=>`<td ${i===1?`style="color:${color}"`:''}>${esc(v)}</td>`).join('')}</tr>`;
      if(editing)html+=`<tr class="editing"><td colspan="${cols.length+1}">${this.inlineFields(r)}</td></tr>`;
    }
    html+='</tbody></table></div>';
    const lo=d.total?d.offset+1:0,hi=Math.min(d.total,d.offset+d.limit);
    html+=`<div class="history-controls"><span class="hint">${lo}–${hi} of ${d.total} matching records</span>
      <button data-action="history-prev" ${d.offset===0?'disabled':''}>Previous</button>
      <button data-action="history-next" ${d.offset+d.limit>=d.total?'disabled':''}>Next</button></div>`;
    return html+'</section>';
  }
  originalRecord(row){
    const src=row.source_table;
    if(src==='pump_runs')return row;
    const recs=src==='schedules'?this.data.schedules:src==='manual_runs'?this.data.manual:src==='ph_tests'?this.data.tests:src==='capacity_readings'?this.data.capacity:src==='calcite_additions'?this.data.calcite:src==='big_blue_changes'?this.data.filter_changes:src==='meter_readings'?this.data.meter_readings:src==='quality_ranges'?this.data.quality_ranges:[];
    return recs?.find(x=>String(x.id)===String(row.record_id));
  }
  inlineFields(row){
    const r=this.originalRecord(row);
    if(!r)return '<p class="hint">This record is not loaded for editing. Refresh or narrow the time range.</p>';
    const id=row.source_table;
    let f=[];
    if(id==='pump_runs'){
      const selected=(row.classification||'Normal').toLowerCase();
      f=[['classification','Classification','select',selected==='usable'?'normal':selected,[['normal','Normal'],['testing','Testing'],['excluded','Excluded'],['review','Review']]],
          ['notes','Notes','textarea',r.notes||'']];
    }else if(id==='ph_tests'){
      f=[['sampled','Sample date/time','datetime-local',localInput(r.sampled)],
        ['location','Water location','select',r.location,[['raw','Raw'],['treated','Treated']]],['ph','pH','number',r.ph],['notes','Notes','textarea',r.notes]];
    }else if(id==='manual_runs'){
      f=[['equipment','Equipment','select',r.equipment,[['softener','Softener'],['neutralizer','Neutralizer']]],
        ['started','Start date/time','datetime-local',localInput(r.started)],['duration_min','Minutes','number',r.duration_min],['notes','Notes','textarea',r.notes]];
    }else if(id==='capacity_readings'){
      f=[['observed','Reading date/time','datetime-local',localInput(r.observed)],['percent','Remaining %','number',r.percent],['notes','Notes','textarea',r.notes]];
    }else if(id==='calcite_additions'){
      f=[['observed','When added','datetime-local',localInput(r.observed)],['pounds','Calcite (lb)','number',r.pounds],['notes','Notes','textarea',r.notes]];
    }else if(id==='big_blue_changes'){
      f=[['observed','When replaced','datetime-local',localInput(r.observed)],['cartridge','Cartridge type (optional)','text',r.cartridge||''],['notes','Notes','textarea',r.notes]];
    }else if(id==='meter_readings'){
      f=[['observed','Reading timestamp','datetime-local',localInput(r.observed)],['reading_kind','Value meaning','select',r.reading_kind,[['daily','Daily usage'],['cumulative','Cumulative total']]],['gallons','Gallons','number',r.gallons],['notes','Notes','textarea',r.notes]];
    }else if(id==='schedules'){
      f=[['equipment','Equipment','select',r.equipment,[['softener','Softener'],['neutralizer','Neutralizer']]],
        ['effective','Effective date/time','datetime-local',localInput(r.effective)],['start_time','Controller clock','time',r.start_time],
        ['duration_min','Total minutes','number',r.duration_min],['stage_min','Initial phase minutes','number',r.stage_min],
        ['cadence','Recurrence','select',r.cadence,[['unknown','Unknown'],['demand','Demand'],['daily','Daily'],['interval','Every N days'],['weekdays','Weekdays']]],
        ['interval_days','N days','number',r.interval_days],['anchor_date','Anchor date','date',r.anchor_date||''],['weekdays','Weekdays 0–6','text',r.weekdays||''],['notes','Notes','textarea',r.notes||'']];
    }else if(id==='quality_ranges'){
      f=[['started','From','datetime-local',localInput(r.started)],['ended','Until','datetime-local',localInput(r.ended)],
        ['effect','Treatment','select',r.effect,[['exclude','Exclude'],['review','Review only']]],
        ['reason','Reason','select',r.reason,[['commissioning','Testing'],['unverified','Unverified'],['maintenance','Maintenance'],['other','Other']]],['notes','Notes','textarea',r.notes]];
    }
    return `<form class="row-fields" data-form="row-edit"><div class="row-edit-fields">${this.fields(f)}</div></form>
      <p class="hint">Use the ✓ icon in this row to save, or × to cancel. All changes are audited.</p>`;
  }
  admin(){return this.quickRecordPanel()+this.history(true)+
    `<section class="panel"><h3>Archive and backup controls</h3>${this.backupPanel()}</section>`}
  quickRecordPanel(){
    const defs=[['capacity_readings','Softener %'],['meter_readings','Culligan meter'],
      ['calcite_additions','Calcite added'],['big_blue_changes','Big Blue changed'],
      ['ph_tests','pH measurement'],['manual_runs','Manual backwash'],
      ['schedules','Controller schedule'],['quality_ranges','Quality annotation']];
    const type=this.newRecordTable;
    let out=`<section class="panel"><h3>Record readings and maintenance</h3>
      <p class="hint">These dated entries go into the permanent local archive. No device is controlled; no unmeasured water volume or controller capacity is assumed.</p><div class="actions">
      ${defs.map(([id,name])=>`<button type="button" data-action="new-record" data-table="${id}" class="${type===id?'primary':''}">${esc(name)}</button>`).join('')}</div>`;
    if(type){
      let fields=[];
      const observed=['observed','Date and time','datetime-local',localInput()];
      if(type==='capacity_readings')fields=[observed,['percent','Remaining capacity (%)','number',''],['notes','Notes','textarea','']];
      if(type==='meter_readings')fields=[observed,['reading_kind','Controller reading','select','daily', [['daily','Daily usage, gallons'],['cumulative','Cumulative meter total, gallons']]],['gallons','Displayed gallons','number',''],['notes','Notes / source','textarea','']];
      if(type==='calcite_additions')fields=[observed,['pounds','Calcite added (lb)','number',''],['notes','Notes','textarea','']];
      if(type==='big_blue_changes')fields=[observed,['cartridge','Cartridge type / model (optional)','text',''],['notes','Notes','textarea','']];
      if(type==='ph_tests')fields=[['sampled','Sample date/time','datetime-local',localInput()],['location','Sample location','select','treated',[['treated','Treated'],['raw','Raw']]],['ph','Measured pH','number',''],['notes','Notes','textarea','']];
      if(type==='manual_runs')fields=[['equipment','Equipment','select','softener',[['softener','Softener'],['neutralizer','Neutralizer']]],['started','Observed start','datetime-local',localInput()],['duration_min','Duration (minutes)','number',''],['notes','Notes','textarea','']];
      if(type==='schedules')fields=[['equipment','Equipment','select','softener',[['softener','Softener'],['neutralizer','Neutralizer']]],['effective','Effective date/time','datetime-local',localInput()],['start_time','Controller clock','time','01:30'],['duration_min','Cycle minutes','number',''],['stage_min','Initial stage minutes','number','0'],['cadence','Recurrence','select','unknown',[['unknown','Unknown'],['demand','Demand'],['daily','Daily'],['interval','Every N days'],['weekdays','Weekdays']]],['interval_days','Interval days','number','1'],['anchor_date','Anchor date, if applicable','date',''],['weekdays','Weekdays 0–6, if applicable','text',''],['notes','Evidence / notes','textarea','']];
      if(type==='quality_ranges')fields=[['started','From','datetime-local',localInput(Date.now()/1000-3600)],['ended','To','datetime-local',localInput()],['effect','Disposition','select','review',[['review','Review only'],['exclude','Exclude']]],['reason','Reason','select','unverified',[['unverified','Unverified'],['commissioning','Commissioning'],['maintenance','Maintenance'],['other','Other']]],['notes','Notes','textarea','']];
      out+=`<div class="panel"><h3>${esc(defs.find(d=>d[0]===type)?.[1]||type)}</h3>`;
      if(type==='meter_readings')out+='<p class="hint">Read the Culligan display. Daily usage is a displayed daily value; cumulative is the total register. These are not the same as whole-house well-pump gallons. No projected gallons will be shown until separately calibrated.</p>';
      if(type==='capacity_readings')out+='<p class="hint">Enter the percentage currently shown on the Culligan controller, with the time observed. These readings are retained for future forecast calibration.</p>';
      out+=(type==='ph_tests'&&this._phSaved)?this.phSavedConfirmation():
        `<form data-form="${esc(type)}" class="form-grid">${this.fields(fields)}<div class="actions"><button type="submit" class="primary">Save to archive</button><button type="button" data-action="new-close">Cancel</button></div></form>`;
      out+='</div>';
    }
    return out+'</section>';
  }
  addForms(){
    const ph=this.fields([['sampled','Sample date/time','datetime-local',localInput()],['location','Location','select','treated',[['treated','Treated'],['raw','Raw']]],['ph','pH','number',''],['notes','Notes','textarea','']]);
    const manual=this.fields([['equipment','Equipment','select','softener',[['softener','Softener'],['neutralizer','Neutralizer']]],['started','Start','datetime-local',localInput()],['duration_min','Duration (minutes)','number',60],['notes','Notes','textarea','']]);
    const capacity=this.fields([['observed','Reading time','datetime-local',localInput()],['percent','Remaining capacity (%)','number',''],['notes','Notes','textarea','']]);
    const schedule=this.fields([['equipment','Equipment','select','softener',[['softener','Softener'],['neutralizer','Neutralizer']]],['effective','Effective date/time','datetime-local',localInput()],['start_time','Controller start time','time','01:30'],['duration_min','Total cycle (minutes)','number',71],['stage_min','Initial phase (minutes)','number',10],['cadence','Recurrence','select','unknown',[['unknown','Unknown'],['demand','Demand'],['daily','Daily'],['interval','Every N days'],['weekdays','Weekdays']]],['interval_days','N days','number',1],['anchor_date','Anchor date','date',''],['weekdays','Weekdays 0–6','text',''],['notes','Notes','textarea','']]);
    const quality=this.fields([['started','From','datetime-local',localInput(Date.now()/1000-3600)],['ended','Until','datetime-local',localInput()],
      ['effect','Treatment of observations','select','exclude',[['exclude','Exclude from statistics'],['review','Review only']]],
      ['reason','Classification','select','commissioning',[['commissioning','Testing'],['unverified','Unverified'],['maintenance','Maintenance'],['other','Other']]],
      ['notes','Reason / evidence','textarea','']]);
    return `<p class="hint">Manual entries record observations or controller settings; they do not control equipment. Do not use example values without checking your controller.</p>
      ${[['ph_tests','Add pH measurement',ph],['capacity_readings','Add softener capacity reading',capacity],['manual_runs','Add reported regeneration',manual],['schedules','Add verified controller schedule revision',schedule],['quality_ranges','Add historical quality annotation',quality]].map(([id,label,fields])=>`<section class="panel"><h3>${label}</h3>${id==='ph_tests'&&this._phSaved?this.phSavedConfirmation():`<form data-form="${id}" class="form-grid">${fields}<div class="actions"><button type="submit" class="primary">Add record</button></div></form>`}</section>`).join('')}`;
  }
  backupSummary(){const h=this.data?.archive?.snapshot_status||{};
    const newest=h.newest_at?stamp(h.newest_at):'Not yet confirmed';
    return `<p class="hint">Last local snapshot: ${esc(newest)}; ${num(h.count)} retained; no automatic pruning.</p>`+
      (h.overdue||h.low_space||h.over_limit||h.last_error?`<div class="notice">Backup health needs attention: ${esc(h.last_error||'Check snapshot age and disk-space thresholds.')}</div>`:'');
  }
  backupPanel(){const d=this.data?.archive||{},h=d.snapshot_status||{};
    const gb=b=>b==null?'—':(b/1024**3).toFixed(2)+' GB';
    return `<div class="metrics">${this.metric('Local snapshots',num(h.count),'No snapshots are automatically deleted')}
      ${this.metric('Snapshot storage',gb(h.bytes),`Warning over ${h.max_snapshots_gb??10} GB`)}
      ${this.metric('Available disk space',gb(h.free_bytes),`Warning below ${h.min_free_gb??5} GB`)}
      ${this.metric('Latest snapshot',stamp(h.newest_at),h.last_error||'Consistent SQLite copy')}</div>
      ${h.low_space||h.over_limit||h.overdue||h.last_error?`<div class="alert bad">Backup health requires attention. Check persistent Home Assistant notifications and snapshots.</div>`:''}
      <div class="actions"><button data-action="backfill">Recover all Recorder history</button><button data-action="backup">Create SQLite snapshot</button><button data-action="export" class="primary">Export CSV ZIP</button></div>
      <p class="hint">Home Assistant backups are a separate system. Keep an off-device HA backup; local snapshots alone do not protect against drive failure.</p>`;
  }
  runTable(max){const rows=[...this.data.analysis.runs].reverse().slice(0,max);return this.table(['Ended','Seconds','Context','Quality'],rows.map(r=>[stamp(r.stopped),r.seconds.toFixed(1),rel(r.category),r.quality||'usable']));}
  table(headers,rows){if(!rows.length)return '<p class="hint">No records in this range. This is not evidence that no physical events occurred.</p>';
    return `<div class="tablewrap"><table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c && typeof c==='object' && c.html?c.html:esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`}
  analysis(){const a=this.data.analysis;const baseline=a.ordinary_baseline;return `<div class="metrics">${this.metric('Ordinary run median',duration(baseline.median_seconds),`${baseline.count} unexcluded ordinary relay intervals`)}${this.metric('Ordinary P90',duration(baseline.p90_seconds),'90th percentile, selected range')}${this.metric('Treatment windows',a.window_count,`${a.window_with_overlap} with observed pump overlap`)}${this.metric('Usable relay runs',num(a.total_runs),`${num(a.excluded_runs)} excluded; ${a.graph_sampled?'plot sampled':'all plotted'}`)}</div>
    ${a.graph_sampled?'<div class="notice">Scatter plot downsampled to 6,000 points. Daily totals, expected-window comparisons and aggregate statistics include all archived runs.</div>':''}
    <section class="panel"><h3>Run duration by event</h3><p class="hint">Recorded relay intervals, by stop time. Quality-excluded intervals, if any, are shown as gray capped markers; they do not set the plot scale or baselines.</p>${this.scatter()}</section>
    <section class="panel"><h3>Daily pump runtime by context</h3><p class="hint">Measured seconds are apportioned exactly across ordinary, expected and manual windows, and split at HA-local midnight. Excluded intervals are not included in the bars.</p>${this.dailyChart()}</section>
    <section class="panel"><h3>Ordinary-use anomaly candidates</h3><p class="hint">Visible only after at least 20 ordinary runs establish a provisional baseline. Short/long exceptions are statistical leads, not diagnosis or emergency alarms.</p>${this.table(['Completed','Review','Duration','Provisional boundary'],(a.ordinary_anomalies||[]).slice(-80).map(v=>[stamp(v.time),v.type,duration(v.seconds),duration(v.threshold)]))}</section>
    <section class="panel"><h3>Backwash window performance</h3>${this.table(['Start','Equipment','Starts inside','Runs overlapping','Total active','Initial stage','Quality','Comparison'],a.windows.slice(-100).map(w=>[stamp(w.start),w.equipment,String(w.pump_starts_inside_window),String(w.runs_overlapping_window),duration(w.pump_active_seconds),duration(w.stage_pump_active_seconds),w.quality,w.comparison]))}</section>
    <section class="panel"><h3>Expected cycles without recorded pump overlap</h3>${this.table(['Expected cycle','Equipment','Recorded overlaps','Coverage'],a.windows.filter(w=>!w.runs_overlapping_window).slice(-60).map(w=>[stamp(w.start),w.equipment,String(w.runs_overlapping_window),w.quality]))}</section>
    <section class="panel"><h3>Recorded softener capacity (%)</h3><p class="hint">Observed Culligan display readings only. Changes between samples are not assumed to be linear or to indicate a specific regeneration.</p>${this.capacityChart()}</section>
    <section class="panel"><h3>pH measurement trend</h3>${this.phChart()}</section>
    <section class="panel"><h3>Culligan meter readings</h3><p class="hint">Measured controller-display gallons, not inferred whole-house water volume. Daily and cumulative readings must not be combined as if they were the same units.</p>${this.table(['Recorded','Kind','Gallons','Notes'],(this.data.meter_readings||[]).map(r=>[stamp(r.observed),r.reading_kind,num(r.gallons),r.notes||'—']))}</section>
    <section class="panel"><h3>Projected water consumption</h3><p class="hint">Not calibrated. The relay records pump runtime, not flow. We need measured consumption paired with the pump-run history, plus verified treatment exclusions, before displaying an estimated gallon total or forecasting softener exhaustion.</p></section>`}
  scatter(){const rs=this.data.analysis.runs;if(!rs.length)return '<p class="hint">No paired relay intervals in the selected range. Try backfill or expand the range.</p>';
    const w=1050,h=260,l=62,t=22,bar=205,b=35,xmax=this.data.selected.end,xmin=this.data.selected.start,max=Math.max(60,...rs.filter(r=>r.quality!=='excluded').map(r=>r.seconds))*1.15;
    let s=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Pump run duration scatter plot">`;
    for(let i=0;i<=5;i++){const y=bar-i/5*(bar-t);s+=`<line x1="${l}" x2="1030" y1="${y}" y2="${y}" class="gridline"/><text x="${l-8}" y="${y+4}" fill="currentColor" text-anchor="end" font-size="10">${Math.round(max*i/5)}s</text>`}
    for(const r of rs){const x=l+(r.stopped-xmin)/(xmax-xmin)*968,y=bar-Math.min(r.seconds,max)/max*(bar-t),col=r.quality==='excluded'?WTM_COLORS.excluded:r.category==='ordinary'?WTM_COLORS.ordinary:r.category==='mixed'?WTM_COLORS.mixed:r.category==='manual'?WTM_COLORS.manual:WTM_COLORS.expected;
      s+=`<circle cx="${x}" cy="${y}" r="7" fill="${col}" opacity=".85" data-tip="${esc(stamp(r.stopped)+' · '+duration(r.seconds)+' · '+rel(r.category)+(r.quality==='excluded'?' · excluded from baseline':''))}" tabindex="0" aria-label="${esc(stamp(r.stopped)+' · '+duration(r.seconds)+' · '+rel(r.category))}"><title>${esc(stamp(r.stopped)+' · '+duration(r.seconds)+' · '+rel(r.category)+(r.quality==='excluded'?' · excluded from baseline':''))}</title></circle>`}
    const p90=this.data.analysis.ordinary_baseline.p90_seconds;
    if(p90!=null){const y=bar-p90/max*(bar-t);s+=`<line x1="${l}" x2="1030" y1="${y}" y2="${y}" stroke="#d3a852" stroke-dasharray="6,5"/><text x="1018" y="${y-7}" text-anchor="end" font-size="10" fill="#d3a852">Ordinary P90 ${esc(duration(p90))}</text>`}
    return this.chartWrap(s+'</svg>','scatter')}
  dailyChart(){const rows=this.data.analysis.daily;if(!rows.length)return '<p class="hint">No quality-qualified relay activity in this range.</p>';
    const max=Math.max(60,...rows.map(d=>d.ordinary+d.expected+d.manual));const width=1050,h=260,l=55,t=26,base=218;let s=`<svg viewBox="0 0 ${width} ${h}" role="img" aria-label="Daily pump runtime stacked bars">`;
    for(let i=0;i<5;i++){const y=base-i*(base-t)/4;s+=`<line class="gridline" x1="${l}" x2="1030" y1="${y}" y2="${y}"/><text x="${l-8}" y="${y+4}" text-anchor="end" font-size="10" fill="currentColor">${Math.round(max*i/4/60)}m</text>`}
    const gap=(1030-l)/rows.length,barW=Math.max(1,Math.min(32,gap*.78));for(let i=0;i<rows.length;i++){let y=base;const r=rows[i];for(const key of ['ordinary','expected','manual']){const size=r[key]/max*(base-t);y-=size;s+=svgRect(l+i*gap+gap/2-barW/2,y,barW,size,WTM_COLORS[key],.9,`${r.day}: ${key}: ${duration(r[key])}`)}}
    for(let i=0;i<rows.length;i+=Math.max(1,Math.ceil(rows.length/12))){s+=`<text x="${l+i*gap+gap/2}" y="241" text-anchor="middle" fill="currentColor" font-size="10">${esc(rows[i].day.slice(5))}</text>`}
    return this.chartWrap(s+'</svg>','daily')+`<div class="legend">${[['Ordinary',WTM_COLORS.ordinary],['Expected-window overlap',WTM_COLORS.expected],['Manual overlap',WTM_COLORS.manual]].map(([name,c])=>`<span class="key"><i class="dot" style="background:${c}"></i>${name}</span>`).join('')}</div>`}
  timeZoneNotice(){const browser=Intl.DateTimeFormat().resolvedOptions().timeZone;
    const controller=this.data?.timezone;
    return controller&&browser!==controller?`<div class="notice">Your browser time zone is ${esc(browser)}, but HA is ${esc(controller)}. Date/time inputs below use the browser time zone; controller start clocks and daily charts use HA time. Verify timestamp conversions before saving.</div>`:'';
  }
  fields(info){return info.map(([name,label,type,value,opts])=>`<div class="field"><label for="${name}">${esc(label)}</label>${type==='select'?`<select name="${name}" id="${name}">${opts.map(([val,text])=>`<option value="${esc(val)}" ${String(value)===String(val)?'selected':''}>${esc(text)}</option>`).join('')}</select>`:type==='textarea'?`<textarea name="${name}" id="${name}">${esc(value)}</textarea>`:`<input name="${name}" id="${name}" type="${type}" value="${esc(value??'')}" ${type==='number'?'step="any"':''} ${['anchor_date','weekdays','cartridge'].includes(name)?'':'required'}>`}</div>`).join('')}
  schedules(){const r=this.edit?.table==='schedules'?this.edit.record:null;
    const model={equipment:r?.equipment||'softener',effective:r?.effective||Date.now()/1000,start_time:r?.start_time||'02:00',duration_min:r?.duration_min||90,stage_min:r?.stage_min??0,cadence:r?.cadence||'unknown',interval_days:r?.interval_days||1,anchor_date:r?.anchor_date||'',weekdays:r?.weekdays||'',notes:r?.notes||''};
    const form=this.fields([['equipment','Equipment','select',model.equipment,[['softener','Water softener'],['neutralizer','Calcite neutralizer']]],['effective','Effective from (date/time)','datetime-local',localInput(model.effective)],['start_time','Controller start time (HA local)','time',model.start_time],['duration_min','Total active cycle (minutes)','number',model.duration_min],['stage_min','Initial backwash phase (minutes)','number',model.stage_min],['cadence','Actual recurrence','select',model.cadence,[['unknown','Unknown — no predicted runs'],['demand','Demand-triggered — no predicted dates'],['daily','Every day'],['interval','Every N days'],['weekdays','Selected weekdays']]],['interval_days','Every N days (if interval)','number',model.interval_days],['anchor_date','Known anchor date (if interval)','date',model.anchor_date],['weekdays','Weekdays 0=Mon … 6=Sun (comma-separated)','text',model.weekdays],['notes','Source / controller verification notes','textarea',model.notes]]);
    return `${this.timeZoneNotice()}<section class="panel"><h3>${r?'Correct historical schedule':'Record a new controller schedule revision'}</h3><p class="hint">Schedule revisions are committed in one operation. They describe the physical controller; these inputs do not change the controller. A new revision supersedes the preceding schedule from its effective time onward. Historical corrections have audit records.</p><form data-form="schedules" class="form-grid">${form}<div class="actions" style="grid-column:1/-1"><button class="primary" type="submit">${r?'Save correction':'Commit new revision'}</button>${r?'<button type="button" data-action="cancel-edit">Cancel edit</button>':''}</div></form></section>
    <section class="panel"><h3>Schedule history</h3>${this.recordTable('schedules')}</section><div class="notice">Never assume a demand-controlled softener ran on a specific date just because its controller has a preferred clock time. Use a manual-event entry for observed/reported runs.</div>`}
  phSavedConfirmation(){return `<div class="notice" role="status">pH sample saved as record #${Number(this._phSaved?.id)||'—'}. The entry is complete; recording another measurement requires a new form.</div><button type="button" data-action="ph-new">Record another pH sample</button>`;}
  entries(){const editM=this.edit?.table==='manual_runs'?this.edit.record:null;const editP=this.edit?.table==='ph_tests'?this.edit.record:null;
    const formM=this.fields([['equipment','Equipment','select',editM?.equipment||'softener',[['softener','Softener'],['neutralizer','Neutralizer']]],['started','Reported start','datetime-local',localInput(editM?.started)],['duration_min','Reported duration (min)','number',editM?.duration_min||60],['notes','Notes / evidence','textarea',editM?.notes||'']]);
    const formP=this.fields([['sampled','Sample date/time','datetime-local',localInput(editP?.sampled)],['location','Location','select',editP?.location||'treated',[['treated','Final treated'],['raw','Raw well']]],['ph','pH measurement','number',editP?.ph??''],['notes','Meter, calibration, notes','textarea',editP?.notes||'']]);
    return `${this.timeZoneNotice()}<div class="split"><section class="panel"><h3>${editM?'Correct manual backwash':'Record one-off manual backwash'}</h3><p class="hint">Reported event, not a valve state measurement.</p><form data-form="manual_runs" class="form-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">${formM}<div class="actions" style="grid-column:1/-1"><button type="submit" class="primary">${editM?'Update':'Add manual run'}</button>${editM?'<button type="button" data-action="cancel-edit">Cancel edit</button>':''}</div></form></section>
      <section class="panel"><h3>${editP?'Correct pH sample':'Record pH sample'}</h3><p class="hint">Date-specific samples. Multiple samples on a day are supported; editing changes only the selected record.</p>${this._phSaved&&!editP?this.phSavedConfirmation():`<form data-form="ph_tests" class="form-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">${formP}<div class="actions" style="grid-column:1/-1"><button type="submit" class="primary">${editP?'Update':'Record pH'}</button>${editP?'<button type="button" data-action="cancel-edit">Cancel edit</button>':''}</div></form>`}</section></div>
      <section class="panel"><h3>pH trend</h3>${this.phChart()}</section><section class="panel"><h3>Manual backwash records</h3>${this.recordTable('manual_runs')}</section><section class="panel"><h3>pH sample history</h3>${this.recordTable('ph_tests')}</section>`}
  capacityChart(){
    const rows=(this.data.capacity||[]).filter(r=>Number.isFinite(r.observed)&&Number.isFinite(r.percent)).sort((a,b)=>a.observed-b.observed);
    if(!rows.length)return '<p class="hint">No softener capacity readings in this time range. Use Admin → Softener % to enter an observed controller value.</p>';
    const {start:lo,end:hi}=this.data.selected;const w=1050,h=230,l=55,right=30,top=14,base=192;
    let svg=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Observed Culligan remaining-capacity percentage samples">`;
    for(let pct=0;pct<=100;pct+=20){const y=base-(pct/100)*(base-top);svg+=`<line class="gridline" x1="${l}" x2="${w-right}" y1="${y}" y2="${y}"/><text x="${l-8}" y="${y+4}" text-anchor="end" fill="currentColor" font-size="10">${pct}%</text>`;}
    for(const r of rows){const x=l+Math.max(0,Math.min(1,(r.observed-lo)/(hi-lo)))*(w-l-right),y=base-r.percent/100*(base-top);
      const tip=`Culligan remaining: ${Number(r.percent).toFixed(1)}%\nObserved: ${stamp(r.observed)}\n${r.notes||'Manual controller reading'}`;
      svg+=`<circle cx="${x}" cy="${y}" r="6" fill="${WTM_COLORS.softener}" data-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}"><title>${esc(tip)}</title></circle>`;
    }
    return this.chartWrap(svg+'</svg>','capacity');
  }
  phChart(){const rows=this.data.tests||[];if(!rows.length)return '<p class="hint">No saved pH samples in the selected range.</p>';
    const lo=this.data.selected.start,hi=this.data.selected.end,w=1050,h=230,l=55,right=30,top=14,base=192;
    let s=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Raw and treated pH history">`;
    for(let v=4;v<=10;v+=1){const y=base-(v-4)/6*(base-top);s+=`<line class="gridline" x1="${l}" x2="${w-right}" y1="${y}" y2="${y}"/><text x="${l-8}" y="${y+4}" text-anchor="end" font-size="10" fill="currentColor">${v}</text>`}
    for(const loc of ['raw','treated']){const vals=rows.filter(x=>x.location===loc&&x.ph>=4&&x.ph<=10).sort((a,b)=>a.sampled-b.sampled);if(!vals.length)continue;const col=loc==='raw'?'#d5a16c':'#36ad9d';
      let p=vals.map(v=>`${l+(v.sampled-lo)/(hi-lo)*(w-l-right)},${base-(v.ph-4)/6*(base-top)}`).join(' ');if(vals.length>1)s+=`<polyline points="${p}" fill="none" stroke="${col}" stroke-width="2"/>`;
      for(const v of vals){const x=l+(v.sampled-lo)/(hi-lo)*(w-l-right),y=base-(v.ph-4)/6*(base-top);s+=`<circle cx="${x}" cy="${y}" r="8" fill="${col}" data-tip="${esc(loc+' pH '+v.ph+' · '+stamp(v.sampled))}" tabindex="0" aria-label="${esc(loc+' pH '+v.ph+' · '+stamp(v.sampled))}"><title>${esc(loc+' pH '+v.ph+' · '+stamp(v.sampled))}</title></circle>`}}
    return this.chartWrap(s+'</svg>','ph')+'<p class="hint">For visual readability the plot shows pH 4–10; samples outside this range remain in the records below.</p>'}
  recordTable(table){const data=table==='schedules'?this.data.schedules:table==='quality_ranges'?this.data.quality_ranges:table==='ph_tests'?this.data.tests:this.data.manual;
    const columns=table==='schedules'?['Equipment','Effective','Start','Cadence','Duration','Actions']:table==='quality_ranges'?['From','Until','Effect','Reason','Notes','Actions']:table==='manual_runs'?['Equipment','Started','Minutes','Notes','Actions']:['Sampled','Location','pH','Notes','Actions'];
    const rows=data.slice().sort((a,b)=>(b.effective??b.started??b.sampled)-(a.effective??a.started??a.sampled)).slice(0,500).map(r=>{const actions=`<button data-action="edit" data-table="${table}" data-id="${r.id}">Edit</button> <button data-action="delete" class="danger" data-table="${table}" data-id="${r.id}">Delete</button>`;
      return table==='quality_ranges'?[stamp(r.started),stamp(r.ended),r.effect,r.reason,r.notes||'',{html:actions}]:table==='schedules'?[r.equipment,stamp(r.effective),r.start_time,r.cadence+ (r.cadence==='interval'?` (${r.interval_days}d)`:''),`${r.duration_min}m`,{html:actions}]:table==='manual_runs'?[r.equipment,stamp(r.started),String(r.duration_min),r.notes||'',{html:actions}]:[stamp(r.sampled),r.location,String(r.ph),r.notes||'',{html:actions}]});
    return this.table(columns,rows)}
  qualityEditor(){
    const r=this.edit?.table==='quality_ranges'?this.edit.record:null;
    const model={started:r?.started??Date.now()/1000-3600,ended:r?.ended??Date.now()/1000,
      effect:r?.effect||'exclude',reason:r?.reason||'unverified',notes:r?.notes||''};
    const form=this.fields([
      ['started','From','datetime-local',localInput(model.started)],
      ['ended','Until','datetime-local',localInput(model.ended)],
      ['effect','Treatment of observations','select',model.effect,[['exclude','Exclude from statistics'],['review','Review only; keep in statistics']]],
      ['reason','Evidence category','select',model.reason,[['commissioning','Commissioning/contact testing'],['unverified','Unverified telemetry'],['maintenance','Maintenance'],['other','Other']]],
      ['notes','Why this interval is annotated','textarea',model.notes]
    ]);
    return `<section class="panel"><h3>${r?'Correct quality annotation':'Annotate unreliable historical intervals'}</h3>
      <p class="hint">Keep raw relay edges permanently; excluded time ranges remove overlapping runs from baselines and computed period averages. Audit history records edits and deletion. Review-only ranges do not exclude statistics.</p>
      <form data-form="quality_ranges" class="form-grid">${form}<div class="actions" style="grid-column:1/-1"><button class="primary" type="submit">${r?'Update annotation':'Record annotation'}</button>${r?'<button type="button" data-action="cancel-edit">Cancel edit</button>':''}</div></form>
      <h3>Quality annotation history</h3>${this.recordTable('quality_ranges')}</section>`;
  }
  archive(){const d=this.data.archive,h=d.health,count=d.counts;return `<div class="metrics">${this.metric('Verified pump runs',num(count.pump_runs),`Earliest: ${stamp(h.earliest_run)}`)}${this.metric('Raw pump edges',num(count.pump_edges),'Stored even after Recorder purge')}${this.metric('Data health',h.ok?'Healthy':'ERROR',h.ok?'SQLite integrity check passed':h.result)}${this.metric('Database size',(h.file_bytes/1024/1024).toFixed(2)+' MB',`Sensor health gaps: ${num(count.gaps)}`)}</div>
      <section class="panel"><h3>Historical coverage</h3><p>Archive earliest supported observation: <strong>${stamp(d.coverage_from)}</strong></p>${d.import_floor?`<p>First accepted historical transition: <strong>${stamp(d.import_floor)}</strong> (verified-era import boundary). Earlier commissioning transitions are not stored in this archive.</p>`:""}<p class="hint">Period averages include only verified complete relay runs. A period is partial until observations span its beginning. HA restarts, sensor outages and missed transitions may interrupt continuity even within an archived period.</p><div class="notice">Recorder has a configurable purge period (commonly 10 days). Older relay transitions that were never archived cannot be recovered. Re-importing the same Recorder events is safe because edges are deduplicated.</div>
      <div class="actions"><button data-action="backfill">Re-run available Recorder backfill</button><button data-action="backup">Make consistent SQLite snapshot</button><button class="primary" data-action="export">Export complete history (CSV ZIP)</button></div><p class="hint">Last snapshot: ${esc(d.last_backup||'none')}. An on-device snapshot is not protection against NVMe failure. Include the archive in HA backups and retain an off-device copy.</p></section>
      ${this.qualityEditor()}
      <section class="panel"><h3>Data quality</h3><div class="metrics">${this.metric('Total relay intervals',num(count.pump_runs),'Includes any user-annotated intervals')}${this.metric('Manual backwashes',num(count.manual_runs),'User-reported')}${this.metric('Schedule revisions',num(count.schedules),'Historical controller settings')}${this.metric('Quality annotations',num(count.quality_ranges),'Editable audited ranges')}</div>${d.error?`<div class="alert bad">${esc(d.error)}</div>`:''}</section>`}
  async click(e){const event=e.target?.closest?.('.wtm-timeline-item');if(event){this.zoomToTimelineEvent(event);return;}const t=e.target.closest('button');if(!t)return;
    if(t.dataset.tab){if(!this._unsavedOkay())return;this._formDirty=false;this.tab=t.dataset.tab;this.edit=null;this.rowEdit=null;
      if(this.tab==='history'||this.tab==='admin')await this.loadHistory();this.render();return}
    const action=t.dataset.action;
    if(action==='refresh'){await this.refresh();return}
    if(action==='ph-new'){this._phSaved=null;this._formDirty=false;this.newRecordTable='ph_tests';this.render();return}
    if(action==='new-record'){
      if(!this.isAdmin()||!this._unsavedOkay())return;
      this._formDirty=false;this._phSaved=null;this.rowEdit=null;this.newRecordTable=t.dataset.table;this.tab='admin';
      await this.loadHistory();this.render();return;
    }
    if(action==='new-close'){
      if(!this._unsavedOkay())return;
      this._formDirty=false;this.newRecordTable=null;this.render();return;
    }
    if(action==='timeline-prev'||action==='timeline-next'){
      const view=this.timelineWindow(),shift=(action==='timeline-next'?1:-1)*view.span;
      this.timelineAnchor=Math.max(this.data.selected.start+view.span,Math.min(this.data.selected.end,view.end+shift));
      this.render();return;
    }
    if(action==='edit-row'){if(!this.isAdmin()||!this._unsavedOkay())return;
      const r=this.historyData?.rows.find(x=>x.source_table+'|'+x.record_id===t.dataset.key);
      if(!r)return;this._formDirty=false;this.rowEdit={key:t.dataset.key,record:r};this.render();return;}
    if(action==='cancel-row'){if(!this._unsavedOkay())return;this.rowEdit=null;this._formDirty=false;this.render();return;}
    if(action==='save-row'){await this.saveInlineRow();return;}
    if(action==='history-search'||action==='history-reset'){
      if(!this._unsavedOkay())return;this.rowEdit=null;this._formDirty=false;this.histOffset=0;
      this.histType=action==='history-reset'?'':this.shadowRoot.getElementById('hist-type')?.value||'';
      this.histClass=action==='history-reset'?'':this.shadowRoot.getElementById('hist-class')?.value||'';
      this.histSearch=action==='history-reset'?'':this.shadowRoot.getElementById('hist-search')?.value||'';
      await this.loadHistory();this.render();return;
    }
    if(t.dataset.histSort){if(!this._unsavedOkay())return;this.rowEdit=null;this._formDirty=false;
      const k=t.dataset.histSort;this.histDesc=k===this.histSort?!this.histDesc:true;this.histSort=k;this.histOffset=0;
      await this.loadHistory();this.render();return;
    }
    if(action==='history-prev'||action==='history-next'){if(!this._unsavedOkay())return;this.rowEdit=null;this._formDirty=false;
      this.histOffset=Math.max(0,this.histOffset+(action==='history-next'?50:-50));await this.loadHistory();this.render();return;
    }
    if(action==='apply-range'){this.timelineZoom=0;this.timelineAnchor=null;const root=this.shadowRoot;this.customStart=new Date(root.getElementById('range-from').value).getTime()/1000;this.customEnd=new Date(root.getElementById('range-to').value).getTime()/1000;await this.refresh();return}
    if(action==='cancel-edit'){if(!this._unsavedOkay())return;this._formDirty=false;this.edit=null;this.render();return}
    if(action==='edit'){if(!this._unsavedOkay())return;this._formDirty=false;const table=t.dataset.table,id=Number(t.dataset.id);const source=table==='schedules'?this.data.schedules:table==='quality_ranges'?this.data.quality_ranges:table==='ph_tests'?this.data.tests:this.data.manual;this.edit={table,record:source.find(r=>r.id===id)};this.tab=table==='schedules'?'schedules':table==='quality_ranges'?'archive':'entries';this.render();return}
    if(action==='delete'){if(!this._unsavedOkay())return;this._formDirty=false;const table=t.dataset.table,id=Number(t.dataset.id);if(!confirm('Delete this historical record? A copy of its prior content will remain in the audit log.'))return;await this.mutate(table,'delete',{},id);return}
    if(action==='backfill'){if(!confirm('Recover all historical pump observations still retained by Recorder (up to 30 years). Existing archive records are deduplicated and pre-cutoff tests remain labeled Testing. This may take time.'))return;await this.perform('backfill',{days:10950});return}
    if(action==='backup'){await this.perform('backup');return}
    if(action==='export'){try{this.busy=true;const res=await this.call('export');const binary=atob(res.base64);const array=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)array[i]=binary.charCodeAt(i);const url=URL.createObjectURL(new Blob([array],{type:'application/zip'}));const link=document.createElement('a');link.href=url;link.download=res.filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),12000);}catch(err){this.error=String(err?.message||err)}finally{this.busy=false;this.render()}return}
  }
  change(e){
    const form=e.target?.closest?.('form[data-form]');
    if(form){this._formDirty=true;if(!this._mutationPending&&form.dataset.form!=='row-edit')delete form.dataset.requestId;}
    if(e.target?.id==='timeline-zoom'){
      this.timelineZoom=Number(e.target.value);this.timelineAnchor=null;this.render();return;
    }
    if(e.target?.id==='range'){
      this.range=Number(e.target.value);this.timelineZoom=0;this.timelineAnchor=null;
      if(this.range===0)this.render();else this.refresh();
    }
  }
  async submit(e){const form=e.target.closest('form[data-form]');if(!form)return;e.preventDefault();const table=form.dataset.form;const vals=Object.fromEntries(new FormData(form));
    for(const key of ['effective','started','ended','sampled','observed'])if(vals[key]){
      vals[key]=new Date(vals[key]).getTime()/1000;
      if(!Number.isFinite(vals[key])){this._showFormError(`Invalid ${key} date/time`,table);return}
    }
    if(table==='schedules'){vals.start_time=vals.start_time.slice(0,5);vals.duration_min=Number(vals.duration_min);vals.stage_min=Number(vals.stage_min);vals.interval_days=Number(vals.interval_days)}
    if(table==='manual_runs')vals.duration_min=Number(vals.duration_min);
    for(const key of ['pounds','gallons'])if(key in vals){
      const raw=String(vals[key]).trim();vals[key]=raw===''?NaN:Number(raw);
      if(!Number.isFinite(vals[key])||vals[key]<0||(key==='pounds'&&vals[key]===0)){
        this._showFormError(`Enter a valid ${key==='pounds'?'positive calcite amount (lb)':'measured gallon reading'}.`,table);return;
      }
    }

    if(table==='capacity_readings'){
      const entered=String(vals.percent??'').trim();vals.percent=entered===''?NaN:Number(entered);
      if(!Number.isFinite(vals.percent)||vals.percent<0||vals.percent>100){this._showFormError('Enter an actual capacity reading from 0 through 100%.',table);return}
    }
    if(table==='ph_tests'){
      // Never turn an empty field into pH 0 (Number('') === 0).
      // No unmeasured default value should silently become a historical sample.
      const entered=String(vals.ph??'').trim();
      vals.ph=entered===''?NaN:Number(entered);
      if(!Number.isFinite(vals.ph) || vals.ph<0 || vals.ph>14){
        this._showFormError('Enter an actual measured pH value from 0 through 14.',table);return;
      }
    }
    const edit=this.edit?.table===table?this.edit.record:null;
    if(edit){vals.updated=edit.updated}
    if(!edit){
      if(table==='ph_tests'&&this._phSaved)return;
      // One prepared form = one durable request identity, even after a retry.
      form.dataset.requestId ||= phSubmissionToken();
      await this.mutate(table,'create',vals,undefined,form.dataset.requestId);
    }else await this.mutate(table,'update',vals,edit?.id);
  }
  async saveInlineRow(){
    if(!this.isAdmin()||!this.rowEdit||this._mutationPending)return;
    const row=this.rowEdit.record,source=this.originalRecord(row),form=this.shadowRoot.querySelector('form.row-fields');
    if(!source||!form){this.error='Selected record is unavailable for editing; refresh';this.render();return}
    const vals=Object.fromEntries(new FormData(form));
    for(const key of ['effective','started','ended','sampled','observed'])if(vals[key])vals[key]=new Date(vals[key]).getTime()/1000;
    for(const key of ['duration_min','stage_min','interval_days','ph','percent','pounds','gallons'])if(key in vals){
      if(String(vals[key]).trim()===''){this.error='Please provide a measured number; a blank value is not zero';this.render();return}
      vals[key]=Number(vals[key]);
    }
    this._mutationPending=true;
    try{
      if(row.source_table==='pump_runs'){
        await this.call('label_run',{started:row.started_at,stopped:row.ended_at,classification:vals.classification,notes:vals.notes||''});
      }else{
        vals.updated=source.updated;
        await this.call('mutate',{table:row.source_table,operation:'update',record_id:Number(row.record_id),values:vals});
      }
      this.rowEdit=null;this._formDirty=false;this.error='';this.notice='Record updated. Original sensor evidence and audit history were preserved.';
      await this.refresh(false);
    }catch(err){this.error=String(err?.message||err)}finally{this._mutationPending=false;this.render()}
  }
  async mutate(table,operation,values,record_id,request_id){
    // De-duplicate rapid clicks while the same write is still awaiting HA.
    if(this._mutationPending)return;
    this._mutationPending=true;
    try{
      this.busy=true;
      const payload={table,operation,values};if(record_id!=null)payload.record_id=record_id;
      if(operation==='create')payload.request_id=request_id||phSubmissionToken();
      const result=await this.call('mutate',payload);
      if(table==='ph_tests' && operation==='create')this._phSaved={id:result?.id};
      this._formDirty=false;this.edit=null;this.error='';
      if(operation==='create' && table!=='ph_tests')this.newRecordTable=null;
      if(table==='ph_tests' && operation!=='delete'){
        const when=values.sampled;
        const outside=Number.isFinite(when) && this.data?.selected &&
          (when<this.data.selected.start || when>this.data.selected.end);
        this.notice=`pH ${Number(values.ph).toFixed(2)} (${values.location}) saved to the permanent archive${result?.id?' as record #'+result.id:''}.`+
          (outside?' This sample is outside the selected analysis range; expand the range to see it on the graph.':'');
      }else if(table==='ph_tests' && operation==='delete'){
        this.notice='pH sample deleted from the active record store; its prior content remains in the audit log.';
      }else if(table==='schedules'){
        this.notice='Schedule revision saved. The history table has been refreshed.';
      }else if(table==='manual_runs'){
        this.notice='Manual backwash record saved. The history table has been refreshed.';
      }else{
        this.notice='Archive record saved.';
      }
      // A successful write MUST replace the obsolete form, even if Submit
      // retains keyboard focus. RC5 wrongly kept the stale form and invited a
      // second CREATE that violated UNIQUE(equipment,effective).
      this.shadowRoot?.activeElement?.blur?.();
      await this.refresh(false);
      this.render();
    }catch(err){this.error=String(err?.message||err);this._showFormError(this.error,table)}
    finally{
      this._mutationPending=false;this.busy=false;
      if(!this._shouldHoldForm())this.render();
    }
  }
  async perform(name,args={}){try{this.busy=true;const result=await this.call(name,args);this.error='';if(name==='backup')alert(`SQLite snapshot created: ${result.path}. Copy this file off the HA device for disaster recovery.`);await this.refresh(false);}catch(err){this.error=String(err?.message||err)}finally{this.busy=false;this.render()}}
}
customElements.define('water-treatment-monitor-card',WaterTreatmentCard);
window.customCards=window.customCards||[];
window.customCards.push({type:'water-treatment-monitor-card',name:'Water Treatment Monitor',description:'Durable well-pump monitoring, expected regeneration and editable pH history',preview:false});
