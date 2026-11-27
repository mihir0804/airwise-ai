import {activities,rankHours,indoorScenario,inhaledMass,travelFootprint,alignedHour,calendarEvent,dailyBlocks} from './decisions.mjs'
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt=(v,n=1)=>Number.isFinite(v)?v.toLocaleString('en-IN',{maximumFractionDigits:n}):'—'
const opt=(v,items)=>items.map(([k,t])=>`<option value="${esc(k)}" ${String(k)===String(v)?'selected':''}>${esc(t)}</option>`).join('')
const select=(key,label,v,items)=>`<label>${label}<select name="${key}">${opt(v,items)}</select></label>`
const num=(key,label,value,min=0,max=1e7,step='any')=>`<label>${label}<input name="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${Number.isFinite(value)?value:''}" required></label>`
const stats=items=>`<dl class="aw-stat-row">${items.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
const box=(title,body)=>`<section class="aw-pane"><h2>${title}</h2>${body}</section>`
const details=(title,body)=>`<details><summary>${title}</summary><p>${body}</p></details>`
const empty=t=>`<p class="aw-empty aw-info">${esc(t)}</p>`
const stamp=(t,z='UTC',short=false)=>Number.isFinite(t)?new Intl.DateTimeFormat('en-GB',{timeZone:z,hour:'2-digit',minute:'2-digit',hourCycle:'h23',...(short?{}:{day:'numeric',month:'short'})}).format(t*1000):'Unavailable'
const header=(title,copy)=>`<h1>${title}</h1><p class="aw-intro">${copy}</p>`
const vals=form=>Object.fromEntries([...form.elements].filter(e=>e.name).map(e=>[e.name,e.type==='number'?e.valueAsNumber:e.value]))
const fields=contents=>`<div class="aw-fields">${contents}</div>`
const routineNotes = {
 cycle:'Consider a lower-traffic route or an indoor cycling session when local advice recommends reducing outdoor exertion.',
 walk: 'Choose a route away from busy intersections where practical. If the lowest-ranked exposure option still conflicts with local advice, move the walk indoors.',
 run: 'A vigorous run changes how much air you breathe. An indoor workout is an alternative when outdoor conditions are unsuitable.',
 commute: 'Compare this departure with your usual trip. Carpooling can share trip emissions when it replaces a separate vehicle journey.',
 work: 'If your schedule allows, move the most physically demanding outdoor task into the better-ranked hour.',
 windows: 'Check your indoor particle reading before opening windows. The outdoor model alone cannot tell whether ventilation will reduce particles inside.',
 gym: 'This ranks the outdoor trip to the gym. Conditions inside depend on the building and its ventilation.'
}
function plan(root,ctx){
 const exercise=({'Outdoor run':'run','Strength training':'gym','Indoor cardio':'gym','Cycling':'cycle','Walk':'walk'})[ctx.prefs?.profile?.exercise]||'walk';
 const defaults={activity:exercise,period:'any',priority:'balanced',...(ctx.prefs?.dailyPlan||{})},zone=ctx.data?.timezone||'UTC'
 root.innerHTML=header('Daily plan','Find a lower-pollution hour that fits your routine in '+esc(ctx.city.name)+'.')+`<div class="aw-layout">${box('Your routine',`<form>${fields(select('activity','Activity',defaults.activity,Object.entries(activities).map(([k,[l]])=>[k,l]))+select('period','Time of day',defaults.period,[['any','Next 24 hours'],['morning','Morning · 06–12'],['afternoon','Afternoon · 12–17'],['evening','Evening · 17–22']])+select('priority','Priority',defaults.priority,[['balanced','Activity-specific balance'],['air','Prioritise particle exposure']]))}</form>${details('How hours are ranked','PM2.5 is required. The default particle weight ranges from 65% for walks to 88% for ventilation, or 95% with particle priority. The particle penalty is PM2.5 ÷ (PM2.5 + 35), which preserves differences at high concentrations. Remaining weight is split 35% UV, 35% temperature departure from 22 °C, 20% wind and 10% precipitation. These heuristic penalties reach their maxima at UV 11, 20 °C departure, 50 km/h wind and 10 mm hourly precipitation. Missing weather receives the maximum penalty. The ranking compares forecast hours and does not establish a safe exposure level.')}`)}<section class="aw-pane" id="aw-window" aria-live="polite"></section></div><section class="aw-pane aw-space" id="aw-timeline"></section>`
 const schedule=document.createElement('section');schedule.className='aw-pane aw-space';root.append(schedule);
 const form=root.querySelector('form');let selected
 function draw(){
  const cfg=vals(form),all=rankHours(ctx.data?.hours,{...cfg,weight:cfg.priority==='air'?.95:undefined,zone})
  const win=root.querySelector('#aw-window'),tl=root.querySelector('#aw-timeline')
  const blocks=dailyBlocks(ctx.data?.hours,{zone,priority:cfg.priority,exercise:['walk','run','gym','cycle'].includes(cfg.activity)?cfg.activity:exercise});
  schedule.innerHTML='<h2>Next 24 hours · household schedule</h2><p class="aw-small">One-hour planning blocks in '+esc(zone)+'. Check the current conditions before starting.</p><div class="aw-blocks">'+blocks.map(({title,activity,period,hour})=>'<article><strong>'+esc(title)+'</strong>'+(hour?'<p>'+stamp(hour.time,zone)+' – '+stamp(hour.time+3600,zone,true)+'</p><p>'+fmt(hour.pm25)+' µg/m³ PM2.5 · UV '+fmt(hour.uv)+' · wind '+fmt(hour.wind)+' km/h</p><p>'+esc(period==='evening'?'Highest particle forecast this evening. Compare outdoor air with your indoor reading before deciding on windows.':routineNotes[activity])+'</p><small>Model inputs available '+hour.coverage+'/5</small>':'<p>No eligible model hour in this local period.</p>')+'</article>').join('')+'</div>';

  if(!all.length){win.innerHTML='<h2>Forecast window unavailable</h2>'+empty('A future hourly PM2.5 forecast is required for this activity and time period. Try another period or refresh conditions.');tl.hidden=true;return}
  tl.hidden=false;const best=all[0],h=all.find(h=>h.time===selected)||best
  win.innerHTML=`<h2>${h===best?'Highest-ranked hour':'Selected forecast hour'}</h2><div class="aw-readout">${stamp(h.time,zone,true)} <small>– ${stamp(h.time+3600,zone,true)}</small></div><p>${esc(activities[cfg.activity][0])} · ${stamp(h.time,zone)} · ${esc(zone)}</p>`+stats([['PM2.5',fmt(h.pm25)+' µg/m³'],['Temperature',fmt(h.temp)+' °C'],['UV index',fmt(h.uv)],['Wind',fmt(h.wind)+' km/h'],['Inputs available',h.coverage+'/5']])+`<p class="aw-info">${h===best?'This hour ranked first':'This hour scored '+fmt(h.score,0)+'/100'} across ${all.length} eligible hour${all.length===1?'':'s'} using the selected particle and weather weights. ${routineNotes[cfg.activity]}</p><p class="aw-small">${all[1]?'Alternative hour: '+stamp(all[1].time,zone)+', '+fmt(all[1].pm25)+' µg/m³ PM2.5. ':''}Source: Open-Meteo hourly model. ${ctx.data?.stale?'Cached forecast. ':''}Retrieved ${esc(ctx.data?.fetchedAt||'at an unavailable time')}.</p><div class="aw-actions"><button class="aw-primary" data-calendar>Export selected hour (.ics)</button></div>`
  tl.innerHTML='<h2>Hourly forecast</h2><p class="aw-small">Local time · modelled PM2.5 (µg/m³)</p><div class="aw-hours">'+[...all].sort((a,b)=>a.time-b.time).map(i=>`<button type="button" data-hour="${i.time}" aria-pressed="${h.time===i.time}"><small>${stamp(i.time,zone,true)}</small><b>${fmt(i.pm25)}</b></button>`).join('')+'</div>'
  win.querySelector('button').onclick=()=>{const u=URL.createObjectURL(new Blob([calendarEvent(h.time,activities[cfg.activity][0]+' in '+ctx.city.name)],{type:'text/calendar'}));const a=document.createElement('a');a.href=u;a.download='airwise-plan.ics';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
 }
 form.onchange=()=>{selected=null;ctx.savePrefs?.({dailyPlan:vals(form)});draw()}
 root.querySelector('#aw-timeline').onclick=e=>{const b=e.target.closest('[data-hour]');if(b){selected=+b.dataset.hour;draw();root.querySelector('[data-hour="'+selected+'"]')?.focus()}}
 draw()
}
function indoor(root,ctx){
 const d={area:20,unit:'m²',height:2.7,target:5,cadr:180,exchange:.5,penetration:.8,source:0,occupants:2,fuel:'electric',seal:'custom',purifier:'yes',...ctx.prefs?.roomScenario}
 const fuelGuidance={
  electric:'Even electric cooking can generate particles when food browns or burns. Lower the heat if food starts smoking and use a hood that exhausts outdoors when available.',
  gas:'Use an outdoor-vented range hood when cooking with gas. A particle filter can reduce airborne particles, but it does not replace exhausting gas combustion pollutants outdoors.',
  solid:'Burning solid fuel creates an indoor particle source that this calculator cannot infer. Prioritise controlling smoke at its source and exhausting it outdoors; enter a measured source rate if available.'
 }
 const pm=ctx.data?.now?.pm25
 const zone=ctx.data?.timezone||'UTC';
 const ventilation=rankHours(ctx.data?.hours,{activity:'windows',zone,weight:.95})[0];
 const family=ctx.prefs?.profile||{};
 const sensitive=[family.children,family.seniors,family.sensitivity].some(v=>v===true||['yes','asthma','respiratory'].includes(v));

 root.innerHTML=header('Indoor air','Size a purifier for your room and explore how outdoor particles could enter.')+`<div class="aw-layout">${box('Room & filtration',`<form>${fields(num('area','Floor area',d.area,.01)+select('unit','Area unit',d.unit,[['m²','Square metres'],['ft²','Square feet']])+num('height','Ceiling height (m)',d.height,.01)+num('target','Target air changes / h',d.target,.01)+select('purifier','Existing purifier',d.purifier,[['yes','Present'],['no','None']])+num('cadr','Purifier CADR (m³/h)',d.cadr)+num('occupants','Occupants',d.occupants,1,1000,1)+select('fuel','Cooking fuel',d.fuel,[['electric','Electric'],['gas','Gas'],['solid','Solid fuel']]))}<details><summary>Infiltration assumptions</summary>${fields(select('seal','Window seal scenario',d.seal,[['custom','Custom air exchange'],['tight','Tighter · assume 0.3/h'],['leaky','Leakier · assume 1.0/h']])+num('exchange','Outdoor air changes / h',d.exchange)+num('penetration','Particle penetration (0–1)',d.penetration,0,1)+num('source','Indoor particle source (µg/h)',d.source))}</details></form>`)}<section class="aw-pane" id="aw-indoor-result" aria-live="polite"></section></div>`
 const form=root.querySelector('form'),out=root.querySelector('#aw-indoor-result')
 function update(){
  const a=vals(form);form.elements.cadr.disabled=a.purifier==='no';form.elements.exchange.disabled=a.seal!=='custom'
  const model=indoorScenario({...a,cadr:a.purifier==='yes'?a.cadr:0,exchange:a.seal==='custom'?a.exchange:a.seal==='tight'?.3:1,outdoor:pm})
  if(!model||!form.checkValidity()){out.innerHTML=empty('Enter valid room dimensions and assumptions to calculate this scenario.');return}
  out.innerHTML='<h2>Target clean air delivery</h2><div class="aw-readout">'+fmt(model.required)+' <small>m³/h</small></div><p>For '+fmt(a.target)+' equivalent air changes per hour from filtration.</p>'+stats([['Room volume',fmt(model.volume)+' m³'],['Current filtration',fmt(model.filter)+' / h']])+'<h3>Estimated indoor PM2.5</h3>'+(Number.isFinite(pm)?stats([['Without filtration',fmt(model.withoutFilter)+' µg/m³'],['With entered filtration',fmt(model.withFilter)+' µg/m³'],['Outdoor model input',fmt(pm)+' µg/m³']]):empty('Outdoor PM2.5 is unavailable. Room sizing remains available.'))+`<p class="aw-small">Occupancy (${a.occupants}) and ${esc(a.fuel)} cooking are recorded as context. Set the source rate explicitly to model indoor particle generation. Filtration supplies clean-air equivalents and does not supply fresh air.</p><h3 class="aw-space">At home</h3><p class="aw-small">${fuelGuidance[a.fuel]} <a href="https://www.epa.gov/indoor-air-quality-iaq/strategies-improving-indoor-air-quality-while-cooking-infographic" target="_blank" rel="noreferrer">EPA cooking guidance</a>.</p>`+'<h3>Ventilation and dust</h3><p class="aw-small">'+(ventilation?'Recheck at '+stamp(ventilation.time,zone)+' ('+esc(zone)+'), when outdoor PM2.5 is forecast at '+fmt(ventilation.pm25)+' µg/m³. Compare with an indoor reading and check outdoor heat and local advisories before opening windows.':'An hourly particle forecast is needed to suggest a time for a ventilation check.')+' A damp mop or cloth helps avoid stirring settled dust. '+(sensitive?'Your household preferences flag sensitivity. Use the local advisory for sensitive groups when planning activities. ':'')+'<a href="https://www.epa.gov/wildfire-smoke-course/strategies-reduce-exposure-indoors" target="_blank" rel="noreferrer">EPA indoor smoke guidance</a>.</p>'+details('How this was calculated','Volume = floor area × height. Target CADR = volume × target air changes. Existing filtration = CADR ÷ volume. Steady-state indoor PM2.5 = (penetration × outdoor exchange × outdoor concentration + source ÷ volume) ÷ (outdoor exchange + filtration). Assumes a well-mixed room, steady sources and zero deposition. Leakage scenarios are editable assumptions. Actual room concentrations require indoor measurement.')
 }
 form.oninput=update;form.onchange=()=>{update();if(form.checkValidity())ctx.savePrefs?.({roomScenario:vals(form)})};update()
}
function impact(root,ctx){
 let mode='exposure';const saved={}
 root.innerHTML=header('Impact','Explore how changing one part of your day affects inhaled particles or emissions.')+'<div class="aw-actions aw-tabs"><button data-tab="exposure">Personal exposure</button><button data-tab="travel">Travel emissions</button><button data-tab="energy">Household energy</button><button data-tab="cooking">LPG to induction</button></div><div class="aw-layout aw-space" id="aw-impact"></div>'
 const section=root.querySelector('#aw-impact')
 function draw(){
  for(const btn of root.querySelectorAll('[data-tab]'))btn.setAttribute('aria-pressed',btn.dataset.tab===mode)
  let inputs='',explain='',heading=''
  const now=ctx.data?.now?.pm25
  if(mode==='exposure'){
   heading='Activity assumptions'
   inputs=num('before','Baseline PM2.5 (µg/m³)',now)+num('after','Alternative PM2.5 (µg/m³)',now)+num('duration','Baseline duration (min)',60)+num('alternativeDuration','Alternative duration (min)',30)+num('rate','Breathing rate (m³/h)',.6,.01)+num('penetration','Alternative fraction inhaled (0–1)',1,0,1)
   explain=(Number.isFinite(now)?'Both concentrations start at the current outdoor model value. ':'Enter concentrations from a sensor or forecast. ')+'Edit time, breathing rate or particle penetration for your scenario. The displayed breathing rate is an example assumption. Do not infer mask performance from its label alone.'
  }else if(mode==='travel'){
   heading='Compare two journeys'
   inputs=num('distance','Baseline distance (km)',12)+num('alternativeDistance','Alternative distance (km)',12)+num('beforeOccupants','Baseline occupants',1,1,1000,1)+num('afterOccupants','Alternative occupants',2,1,1000,1)+num('co2a','Baseline kg CO₂e / vehicle-km',.16322)+num('co2b','Alternative kg CO₂e / vehicle-km',.16322)+num('noxa','Baseline g NOₓ / vehicle-km',.06)+num('noxb','Alternative g NOₓ / vehicle-km',.06)
   explain='Default comparison: one person driving versus sharing the same petrol car with another traveller. Use actual distances and occupancy. For a bus, enter its vehicle-level factors and passenger count. For a trip avoided entirely, set the alternative distance to zero.'
  }else if(mode==='cooking'){
   heading='Equivalent cooking task';
   inputs=num('useful','Useful cooking heat (kWh)',1,.01)+num('oldEff','LPG stove efficiency (0–1)',.5,.01,1)+num('newEff','Induction efficiency (0–1)',.8,.01,1)+num('co2a','LPG kg CO₂e / kWh fuel',null)+num('co2b','Grid kg CO₂e / kWh electricity',null)+num('noxa','LPG g NOₓ / kWh fuel',null)+num('noxb','Grid g NOₓ / kWh electricity',null);
   explain='Compare the same amount of heat delivered to food. Efficiencies are editable scenario assumptions. Enter local fuel and electricity factors with consistent boundaries. Grid generation can shift emissions outside the home.';
  }else{
   heading='Energy assumptions'
   inputs=num('before','Baseline electricity (kWh)',5)+num('after','Alternative electricity (kWh)',3)+num('co2a','Baseline kg CO₂e / kWh',null)+num('co2b','Alternative kg CO₂e / kWh',null)+num('noxa','Baseline g NOₓ / kWh',null)+num('noxb','Alternative g NOₓ / kWh',null)
   explain='Enter factors from your electricity supplier or a regional inventory for each energy source and reporting year. Values are intentionally blank until you supply local factors.'
  }
  section.innerHTML=box(heading,'<form>'+fields(inputs)+'</form><p class="aw-small aw-info">'+explain+'</p>')+'<section class="aw-pane" id="aw-impact-result" aria-live="polite"></section>'
  const form=section.querySelector('form'),out=section.querySelector('#aw-impact-result');
  if(mode==='exposure'){
   const presets=document.createElement('div');presets.className='aw-actions';presets.innerHTML='<button type="button" data-preset="time">Shift workout time</button><button type="button" data-preset="mask">Respirator scenario</button><button type="button" data-preset="filter">Use room filtration</button>';form.before(presets);
   presets.onclick=e=>{
    const kind=e.target.closest('[data-preset]')?.dataset.preset;if(!kind)return;
    const edit=(name,value)=>form.elements[name].value=Number.isFinite(value)?Number(value.toFixed(3)):'';
    edit('penetration',1);edit('duration',60);edit('alternativeDuration',60);edit('rate',kind==='time'?1.5:.6);
    const best=rankHours(ctx.data?.hours,{activity:'run',zone:ctx.data?.timezone||'UTC',weight:.95})[0];
    if(kind==='time'){edit('before',now);edit('after',best?.pm25);section.querySelector('.aw-info').textContent=best?'Compare the present outdoor model with '+stamp(best.time,ctx.data?.timezone||'UTC')+' local. The example workout breathing rate is editable.':'Forecast unavailable. Enter two concentrations to compare timing.'}
    if(kind==='mask'){edit('before',now);edit('after',now);edit('penetration',null);section.querySelector('.aw-info').textContent='Enter the effective fraction inhaled under your chosen fit and leakage assumption. Use 0.2 for a hypothetical 20% penetration scenario. A certification value alone does not establish personal protection.'}
    if(kind==='filter'){const room=ctx.prefs?.roomScenario;const exchange=room?.seal==='tight'?.3:room?.seal==='leaky'?1:room?.exchange;const model=room&&indoorScenario({...room,exchange,outdoor:now,cadr:room.purifier==='no'?0:room.cadr});edit('before',model?.withoutFilter);edit('after',model?.withFilter);section.querySelector('.aw-info').textContent=model?'Uses your Indoor Air room scenario at the current modelled outdoor concentration. Both indoor values are steady-state estimates.':'Save room assumptions in Indoor Air or enter measured concentrations for each scenario.'}
    update();
   };
  }
  for(const [k,v] of Object.entries(saved[mode]||{}))form.elements[k].value=v
  function update(){
   const a=vals(form);saved[mode]=Object.fromEntries([...form.elements].map(e=>[e.name,e.value]))
   if(!form.checkValidity()){out.innerHTML='<h2>Scenario estimate</h2>'+empty('Complete the required inputs to calculate a result.');return}
   if(mode==='exposure'){
    const old=inhaledMass(a.before,a.duration,a.rate),next=inhaledMass(a.after,a.alternativeDuration,a.rate,a.penetration),delta=old-next
    out.innerHTML='<h2>Estimated '+(delta<0?'additional':'avoided')+' inhaled PM2.5</h2><div class="aw-readout">'+fmt(Math.abs(delta),2)+' <small>µg</small></div>'+stats([['Baseline mass',fmt(old,2)+' µg'],['Alternative mass',fmt(next,2)+' µg']])+details('How this was calculated','Concentration × breathing rate × duration in hours × fraction inhaled. Baseline penetration is 1. This estimates inhaled mass, not deposition in the lungs. <a href="https://www.epa.gov/system/files/documents/2025-01/efh-chapter06_508.pdf" target="_blank" rel="noreferrer">EPA Exposure Factors Handbook, chapter 6</a>.')
   }else{
    const beforeActivity=mode==='cooking'?a.useful/a.oldEff:a.before,afterActivity=mode==='cooking'?a.useful/a.newEff:a.after;
    const old=mode==='travel'?travelFootprint({km:a.distance,occupants:a.beforeOccupants,co2:a.co2a,nox:a.noxa}):{co2:beforeActivity*a.co2a,nox:beforeActivity*a.noxa}
    const next=mode==='travel'?travelFootprint({km:a.alternativeDistance,occupants:a.afterOccupants,co2:a.co2b,nox:a.noxb}):{co2:afterActivity*a.co2b,nox:afterActivity*a.noxb},carbon=old.co2-next.co2,nox=old.nox-next.nox
    out.innerHTML='<h2>Estimated '+(carbon<0?'additional':'avoided')+' emissions</h2><div class="aw-readout">'+fmt(Math.abs(carbon),3)+' <small>kg CO₂e</small></div>'+stats([['CO₂e difference',fmt(Math.abs(carbon)*1000,1)+' g'],['Baseline CO₂e',fmt(old.co2,3)+' kg'],['Alternative CO₂e',fmt(next.co2,3)+' kg'],['NOₓ '+(nox<0?'increase':'decrease'),fmt(Math.abs(nox),3)+' g']])+(mode==='travel'?details('Factors and boundaries','Per-traveller allocation = distance × vehicle factor ÷ occupants. Sharing only changes total vehicle emissions if another trip is displaced. The India petrol-car example uses 2.44829 kg CO₂e per litre at an assumed 15 km/L and the BS VI petrol-car NOₓ factor of 0.06 g/km. These are dated Indian inventory assumptions. Replace them for other fuels, fleets or regions. Manufacturing and upstream fuel emissions are excluded. <a href="https://gshp2.gov.in/sites/default/files/public_disclosure/GHG%20Inventory%2007.03.2017.pdf" target="_blank" rel="noreferrer">Gujarat inventory, table 2-2</a> · <a href="https://mpcb.gov.in/sites/default/files/Establishment%20of%20MPCB/Seniority%20list/2014/Mumbai_Final_El_%26_SA_Report_July_2024.pdf" target="_blank" rel="noreferrer">Mumbai inventory, BS VI factors</a>.'):details('How this was calculated','Each scenario uses its input kWh × the supplied source-specific emission factor. Cooking input energy = useful heat divided by stove efficiency. Avoided emissions = baseline emissions − alternative emissions. Use equivalent factor boundaries and document the reporting year.'))
   }
  }
  form.oninput=update;update()
 }
 root.onclick=e=>{const tab=e.target.closest('[data-tab]');if(tab){mode=tab.dataset.tab;draw()}};draw()
}
const cities=[
 ['Mumbai',19.076,72.8777],['Pune',18.5204,73.8567],['Delhi',28.6139,77.209],['Kalyan-Dombivli',19.235,73.13],['London',51.5072,-.1276],['Tokyo',35.6762,139.6503],['New York',40.7128,-74.006]
].map(([name,lat,lon])=>({name,lat,lon}))
const compareMetrics={pm25:['PM2.5','µg/m³'],pm10:['PM10','µg/m³'],no2:['NO₂','µg/m³'],o3:['Ozone','µg/m³'],temp:['Temperature','°C'],wind:['Wind','km/h'],direction:['Wind direction','°'],aqi:['US AQI','index'],cpcb:['India AQI estimate','index']}
const keyFor=c=>c.lat.toFixed(3)+','+c.lon.toFixed(3)
function compare(root,ctx){
 let alive=true;const entries=[],known=[...cities,...(Array.isArray(ctx.prefs?.saved)?ctx.prefs.saved.filter(c=>c&&Number.isFinite(c.lat)&&Number.isFinite(c.lon)):[])],colors=['#8dedcc','#ffbd83','#b6aaff','#81caff']
 let metric='pm25',pickedTime=null
 const dates=(h,d)=>stamp(h?.time,d?.timezone||'UTC')
 let requestId=0,queryTimer,searchController,results=[];
 root.innerHTML=header('Compare & insights','Compare modelled conditions at the same instant and inspect the hours ahead.')+'<section class="aw-pane"><h2>Comparison locations</h2><div id="aw-cities" class="aw-actions"></div><div class="aw-actions"><label>Add a city<select id="aw-select"></select></label><button id="aw-add">Add city</button></div><label class="aw-space">Search worldwide<input id="aw-world-search" type="search" maxlength="80" placeholder="City or region, e.g. Osaka"></label><p id="aw-world-status" class="aw-small" role="status"></p><div id="aw-world-results" class="aw-actions"></div></section><section class="aw-pane aw-space"><h2>Environmental comparison</h2><div class="aw-actions">'+select('metric','Forecast metric',metric,Object.entries(compareMetrics).filter(([k])=>!['aqi','cpcb'].includes(k)||k===(ctx.standard==='IN'?'cpcb':'aqi')).map(([k,[label]])=>[k,label]))+'</div><div id="aw-compare-data" aria-live="polite"></div></section>'
 const list=root.querySelector('#aw-cities'),selectCity=root.querySelector('#aw-select'),addBtn=root.querySelector('#aw-add'),out=root.querySelector('#aw-compare-data')
 const world=root.querySelector('#aw-world-search'),status=root.querySelector('#aw-world-status'),matches=root.querySelector('#aw-world-results');
 world.oninput=()=>{
  const q=world.value.trim(),revision=++requestId;clearTimeout(queryTimer);searchController?.abort();results=[];matches.replaceChildren();status.textContent='';
  if(q.length<2)return;
  status.textContent='Searching locations…';
  queryTimer=setTimeout(async()=>{
   searchController=new AbortController();
   try{
    const r=await fetch('/api/search?q='+encodeURIComponent(q),{signal:AbortSignal.any([searchController.signal,AbortSignal.timeout(18000)])});if(!r.ok)throw Error();
    const rows=await r.json();if(!alive||revision!==requestId)return;
    results=rows.filter(c=>typeof c.name==='string'&&Number.isFinite(c.lat)&&Number.isFinite(c.lon));
    status.textContent=results.length?'Choose a result to add to the comparison.':'No matching city or region.';
    matches.innerHTML=results.map((c,i)=>'<button data-world="'+i+'">'+esc([c.name,c.region,c.country].filter(Boolean).join(' · '))+'</button>').join('');
   }catch{if(alive&&revision===requestId)status.textContent='Global search is unavailable. Saved cities and shortcuts remain available.'}
  },250);
 };
 matches.onclick=e=>{const b=e.target.closest('[data-world]');if(!b)return;const c=results[+b.dataset.world];if(!c)return;
  if(entries.some(r=>keyFor(r.city)===keyFor(c))){status.textContent='This location is already in the comparison.';return}
  if(entries.length>=4){status.textContent='Remove one of the four selected cities first.';return}
  add(c);results=[];world.value='';matches.replaceChildren();status.textContent=c.name+' added.';
 };
 function draw(){
  if(!alive)return
  list.innerHTML=entries.map((r,i)=>`<span class="aw-chip"><b style="color:${colors[i]}">${esc(r.city.name)}</b>${i?'<button data-up="'+i+'" aria-label="Move '+esc(r.city.name)+' earlier">←</button>':''}<button data-remove="${i}" aria-label="Remove ${esc(r.city.name)}">×</button></span>`).join('')
  const choices=known.filter((c,i,a)=>a.findIndex(k=>keyFor(k)===keyFor(c))===i&&!entries.some(r=>keyFor(c)===keyFor(r.city)));selectCity.innerHTML=opt('',choices.map(c=>[keyFor(c),c.name]));addBtn.disabled=entries.length>=4||!choices.length
  if(!entries.length){out.innerHTML=empty('Add a city to inspect its conditions.');return}
  const [label,unit]=compareMetrics[metric],series=entries.map(e=>e.data),available=entries.filter(e=>e.data)
  const table=entries.map((e,i)=>{
   const h=e.data?.now,count=Object.keys(compareMetrics).filter(k=>Number.isFinite(h?.[k])).length
   return `<tr><th scope="row" style="color:${colors[i]}">${esc(e.city.name)}</th><td>${h?fmt(h[metric])+' '+unit:e.loading?'Loading…':'Unavailable'}</td><td>${h?dates(h,e.data)+' '+esc(e.data.timezone):'—'}</td><td>${h?count+'/9':'—'}</td></tr>`
  }).join('')
  const common=alignedHour(series,metric),comparable=['pm25','pm10','no2','o3'].includes(metric);let summary=''
  if(entries.length>=2&&common){
   const [a,b]=common.values
   summary=comparable&&a>0?`${entries[1].city.name} is ${fmt(Math.abs(b-a)/a*100)}% ${b>a?'higher':b<a?'lower':'different'} than ${entries[0].city.name} for ${label} at ${stamp(common.time)} UTC.`:`Aligned readings at ${stamp(common.time)} UTC: ${common.values.map((v,i)=>entries[i].city.name+' '+fmt(v)+' '+unit).join(' · ')}.`
   if(a===b&&comparable)summary=`${entries[0].city.name} and ${entries[1].city.name} have equal modelled ${label} at ${stamp(common.time)} UTC.`
  }else if(entries.length>=2)summary='A same-hour comparison requires an available value for each selected city.'
  out.innerHTML='<div class="aw-scroll"><table><thead><tr><th>City</th><th>'+label+'</th><th>Model hour (local)</th><th>Metrics present</th></tr></thead><tbody>'+table+'</tbody></table></div><p class="aw-small aw-info">'+esc(summary)+'</p>'+entries.filter(e=>e.error).map(e=>`<button data-retry="${entries.indexOf(e)}">Retry ${esc(e.city.name)}</button>`).join('')+'<div id="aw-trajectory"></div><p class="aw-small aw-info">Modelled hourly conditions · Open-Meteo and Copernicus CAMS. Each row displays its source hour in local time. The outlook uses UTC for alignment.</p>'
  const matrix=document.createElement('div');matrix.className='aw-scroll';
  const metrics=Object.entries(compareMetrics).filter(([k])=>!['aqi','cpcb'].includes(k)||k===(ctx.standard==='IN'?'cpcb':'aqi'));
  matrix.innerHTML='<h3>All current metrics</h3><table><thead><tr><th scope="col">Indicator</th>'+entries.map(e=>'<th scope="col">'+esc(e.city.name)+'</th>').join('')+'</tr></thead><tbody>'+metrics.map(([k,[name,unit]])=>'<tr><th scope="row">'+name+' ('+unit+')</th>'+entries.map(e=>'<td>'+fmt(e.data?.now?.[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  out.insertBefore(matrix,out.querySelector('#aw-trajectory'));
  const trajectory=out.querySelector('#aw-trajectory')
  const times=[...new Set(available.flatMap(e=>e.data.hours.filter(h=>Number.isFinite(h[metric])).map(h=>h.time)))].sort((a,b)=>a-b)
  if(!times.length){trajectory.innerHTML=empty('Forecast trajectories will appear when hourly data is available.');return}
  const points=entries.map(e=>e.data?.hours||[]),allValues=points.flat().map(h=>h[metric]).filter(Number.isFinite),lo=Math.min(...allValues),hi=Math.max(...allValues),[first,last]=[times[0],times.at(-1)]
  const x=t=>4+592*(t-first)/(last-first||1),y=v=>125-118*(v-lo)/(hi-lo||1)
  const paths=points.map((rows,i)=>{let prev=null;const d=rows.map(h=>{if(!Number.isFinite(h[metric])){prev=null;return ''}const op=prev!==null&&h.time-prev===3600?'L':'M';prev=h.time;return op+x(h.time).toFixed(2)+' '+y(h[metric]).toFixed(2)}).join(' ');return '<path d="'+d+'" stroke="'+colors[i]+'" stroke-width="2.4" fill="none" vector-effect="non-scaling-stroke"/>'}).join('')
  trajectory.innerHTML=`<h3>Hourly outlook · ${label}</h3><p class="aw-small">Range ${fmt(lo)}–${fmt(hi)} ${unit} · ${stamp(first)} to ${stamp(last)} UTC</p><svg class="aw-chart" viewBox="0 0 600 135" preserveAspectRatio="none" role="img" aria-label="Hourly ${label} forecast by city"><path d="M0 6H600M0 66H600M0 126H600" fill="none" stroke="#34515a" stroke-dasharray="4 5"/>${paths}<line id="aw-cursor" y1="0" y2="135" stroke="#dae9e3" stroke-dasharray="3 4"/></svg><label>Inspect forecast hour<input type="range" min="0" max="${times.length-1}" step="1" value="${Math.max(0,times.indexOf(pickedTime))}"></label><p id="aw-forecast-readout" class="aw-small"></p>`
  const range=trajectory.querySelector('input');function inspect(){pickedTime=times[+range.value];const line=trajectory.querySelector('#aw-cursor');line.setAttribute('x1',x(pickedTime));line.setAttribute('x2',x(pickedTime));trajectory.querySelector('#aw-forecast-readout').textContent=stamp(pickedTime)+' UTC · '+entries.map((e,i)=>e.city.name+' '+fmt(points[i].find(h=>h.time===pickedTime)?.[metric])+' '+unit).join(' · ')}
  range.oninput=inspect;trajectory.querySelector('svg').onpointerdown=e=>{const bounds=e.currentTarget.getBoundingClientRect();range.value=Math.round((times.length-1)*Math.max(0,Math.min(1,(e.clientX-bounds.left)/bounds.width)));inspect()};inspect()
  if(metric==='pm25'){const p=document.createElement('p');p.className='aw-small aw-info';p.textContent=available.map(e=>{const h=e.data.hours.filter(h=>h.time>=Date.now()/1000&&Number.isFinite(h.pm25)).sort((a,b)=>a.pm25-b.pm25)[0];return h?e.city.name+' lowest forecast PM2.5: '+fmt(h.pm25)+' µg/m³ at '+dates(h,e.data)+' local.':''}).filter(Boolean).join(' ');trajectory.append(p)}
 }
 async function load(row){row.loading=true;row.error=false;draw();try{row.data=await ctx.getEnvironment(row.city);if(!row.data?.now)throw Error()}catch{row.error=true;row.data=null}finally{row.loading=false;draw()}}
 function add(c,data){const row={city:c,data};entries.push(row);if(data)draw();else load(row)}
 addBtn.onclick=()=>{const c=known.find(c=>keyFor(c)===selectCity.value);if(c&&!entries.some(e=>keyFor(e.city)===keyFor(c))&&entries.length<4)add(c)}
 list.onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.remove!==undefined)entries.splice(+b.dataset.remove,1);else{const i=+b.dataset.up;[entries[i-1],entries[i]]=[entries[i],entries[i-1]]}draw()}
 out.onclick=e=>{const b=e.target.closest('[data-retry]');if(b)load(entries[+b.dataset.retry])}
 root.querySelector('[name=metric]').onchange=e=>{metric=e.target.value;draw()}
 add(ctx.city,ctx.data);add(cities.find(c=>c.name===(ctx.city.name==='Pune'?'Mumbai':'Pune')))
 return ()=>{alive=false;clearTimeout(queryTimer);searchController?.abort()}
}
export function renderModule(view,container,ctx){
 const root=document.createElement('section');root.className='aw-module';container.replaceChildren(root)
 return {plan,indoor,impact,compare}[view]?.(root,ctx)
}
