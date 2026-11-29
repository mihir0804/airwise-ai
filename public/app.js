import {fetchEnvironment} from './environment-data.js';
import {resolveView,mountSubnav,loadTool} from './workspace-tools.js';
import {mountJourney} from './journey.js';
import {locateDevice} from './earth/location.js';
import {renderModule} from './modules.js';
import {renderAssistant,renderInspector} from './assistant.js';
const $=s=>document.querySelector(s);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={earth:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M3 12h18 M12 3c5 5 5 13 0 18-5-5-5-13 0-18',explore:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M16 8l-3 6-5 2 2-6z',env:'M3 16l5-6 4 3 7-9 M3 20h18',compare:'M4 20h16 M6 16V9 M12 16V4 M18 16v-5',plan:'M3 6h18v15H3z M7 3v6 M17 3v6 M3 11h18',ai:'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z',indoor:'M2 11L12 3l10 8 M5 10v11h14V10 M10 21v-7h4v7',impact:'M20 3C9 3 3 8 5 16s16 3 15-13z M4 21L16 9',settings:'M4 7h16 M4 17h16 M8 4v6 M15 14v6',qa:'M2 12h5l3-7 4 14 3-7h5',pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',search:'M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0 M15 15l6 6',arrow:'M4 12h15 M14 7l5 5-5 5'};
const icon=k=>'<svg class="sym" aria-hidden="true" viewBox="0 0 24 24"><path d="'+(paths[k]||paths.earth)+'"/></svg>';
const nav={earth:'Earth Experience',explore:'Explore',env:'My Environment',compare:'Compare & Insights',plan:'Daily Plan',ai:'Air Quality Guide',indoor:'Indoor Air',impact:'Impact',qa:'System inspector'};
const cities=[['Mumbai',19.076,72.8777,'India','Maharashtra'],['Kalyan-Dombivli',19.235,73.13,'India','Maharashtra'],['Pune',18.5204,73.8567,'India','Maharashtra'],['Delhi',28.6139,77.209,'India','Delhi'],['London',51.5072,-.1276,'United Kingdom','England'],['New York',40.7128,-74.006,'United States','New York'],['Tokyo',35.6762,139.6503,'Japan','Tokyo']].map(([name,lat,lon,country,region])=>({name,lat,lon,country,region}));
const validCity=c=>c&&typeof c.name==='string'&&Number.isFinite(c.lat)&&Math.abs(c.lat)<=90&&Number.isFinite(c.lon)&&Math.abs(c.lon)<=180;
let prefs={};try{prefs=JSON.parse(localStorage.getItem('airwise.prefs'))||{}}catch{}
let city=validCity(prefs.home)?prefs.home:cities[0],data=null,status='loading',error='',metric='aqi',stage=0,view,dispose,rev=0,dlgRev=0,searchTimer;
let renderVersion=0;
let origin=validCity(prefs.home)?'saved':'example',progress=0,gpsRequest=0;
const modelFields={no2:['Nitrogen dioxide','µg/m³'],so2:['Sulphur dioxide','µg/m³'],co:['Carbon monoxide','µg/m³'],eaqi:['European AQI','index'],humidity:['Relative humidity','%'],direction:['Wind direction','°']};
const metrics={aqi:['AQI','index'],pm25:['PM2.5','µg/m³'],pm10:['PM10','µg/m³'],o3:['Ozone','µg/m³'],temp:['Temperature','°C'],wind:['Wind','km/h'],uv:['UV','index']};
const standard=()=>prefs.standard==='IN'?'IN':'US';
const val=k=>data?.now?.[k==='aqi'&&standard()==='IN'?'cpcb':k];
const fmt=n=>Number.isFinite(n)?Number(n.toFixed(1)).toLocaleString():'—';
const locTime=t=>Number.isFinite(t)?new Date(t*1000).toLocaleString('en-IN',{timeZone:data?.timezone||'UTC',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Unavailable';
function savePrefs(p){prefs={...prefs,...p};try{localStorage.setItem('airwise.prefs',JSON.stringify(prefs))}catch{notify('Preferences are available for this session only.')}document.body.classList.toggle('light',prefs.theme==='light')}
function notify(s){$('#toast').textContent=s;setTimeout(()=>{if($('#toast').textContent===s)$('#toast').textContent=''},3000)}
savePrefs({});
const inFlight=new Map();
function getEnvironment({lat,lon}){
 const url='/api/environment?'+new URLSearchParams({lat,lon});
 if(!inFlight.has(url)){
   const hosted=fetch(url,{signal:AbortSignal.timeout(9000)}).catch(()=>null);
   const result=hosted.then(async response=>{
     if(!response||response.status>=500)return fetchEnvironment(lat,lon);
     const data=await response.json();
     if(!response.ok||!data.now)throw Error(data.error||'Environmental service unavailable');
     if(data.providers?.air!=='unavailable')return data;
     try{
       const direct=await fetchEnvironment(lat,lon);
       if(direct.providers.air==='available')return direct;
     }catch{/* Retain the validated weather data from the server. */}
     return data;
   });
   inFlight.set(url,result.finally(()=>inFlight.delete(url)));
 }
 return inFlight.get(url);
}
function ctx(){return {city,data,standard:standard(),prefs,savePrefs,getEnvironment}}
function setCity(c,source='selected'){
 if(!validCity(c))return;
 gpsRequest++;city={...c};origin=source;
 if(source!=='gps')savePrefs({recent:[city,...(prefs.recent||[]).filter(x=>x.name!==city.name)].slice(0,6)});
 if($('#dialog').open)$('#dialog').close();refresh();
}
function requestDevice(){
 const request=++gpsRequest;notify('Requesting device location…');
 locateDevice({service:navigator.geolocation,accept:c=>{if(request===gpsRequest)setCity(c,'gps')},manual:message=>{if(request!==gpsRequest)return;search();$('#searchState').textContent=message}});
}
async function resolveHierarchy(target,version){
 const endpoint='/api/hierarchy?lat='+target.lat+'&lon='+target.lon;
 let fullApplied=false;
 async function load(full){
   try {
     const response=await fetch(endpoint+(full?'':'&detail=boundaries'),{signal:AbortSignal.timeout(15000)});
     if(!response.ok)return;
     const h=await response.json();
     if(version!==rev||(!full&&fullApplied))return;
     if(full)fullApplied=true;
     city={...city,hierarchy:h};
     if(origin==='gps')city.name=h.city||h.locality||'Device location';
     if(view==='earth'||view==='explore')render();
   }catch{/* Retain verified names from the currently selected geocoding result. */}
 }
 await Promise.all([load(false),load(true)]);
}
async function refresh(){
 const version=++rev;status='loading';error='';data=null;render();
 const target=city;void resolveHierarchy(target,version);
 try{const next=await getEnvironment(target);if(version!==rev)return;data=next;status=next.stale?'cached':'modelled'}
 catch(e){if(version!==rev)return;status='offline';error=e.message}
 render();
}
const word=()=>({loading:'Retrieving data',offline:'Data unavailable',modelled:'Modelled conditions',cached:'Cached conditions'}[status]);
function sidebar(){const button=(k,title=nav[k])=>'<button class="nav '+(view===k?'active':'')+'" '+(view===k?'aria-current="page"':'')+' data-go="'+k+'">'+icon(k)+esc(title)+'</button>';$('#side').innerHTML='<div class="brand"><svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><circle cx="20" cy="20" r="13" stroke="#77e9ca" stroke-width="2"/><ellipse cx="20" cy="20" rx="19" ry="6" transform="rotate(-38 20 20)" stroke="#77e9ca" stroke-width="2"/><path d="M14 23l5-11 7 13" stroke="#77e9ca" stroke-width="2"/></svg>AirWise</div><div class="label">Workspace</div>'+Object.keys(nav).slice(0,8).map(k=>button(k)).join('')+'<div class="push"></div><div class="label navgroup">Utilities</div>'+button('settings','Profile & privacy')+button('qa')+'<div class="localtag"><span class="dot"></span> Environmental atlas</div>';$('#crumb').textContent=nav[view];$('#footLoc').textContent=city.name+' · '+city.lat.toFixed(2)+'°, '+city.lon.toFixed(2)+'°'}
function intro(title,sub){return '<div class="intro"><div><div class="eyebrow">Atmospheric intelligence</div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div><button class="action" data-act="location">'+icon('pin')+esc(city.name)+' ⌄</button></div>'}
function metricRows(keys){return keys.map(k=>'<div class="metricrow"><span>'+metrics[k][0]+'</span><span>'+(Number.isFinite(val(k))?fmt(val(k)):'Unavailable')+' <small>'+metrics[k][1]+'</small></span></div>').join('')}
function provenance(){return '<details><summary>Data provenance</summary><p>Open-Meteo · CAMS atmospheric models and numerical weather forecasts. Times use '+esc(data?.timezone||'the provider timezone when available')+'.</p><p>Model valid time · '+esc(locTime(data?.now?.time))+'<br>Retrieved · '+esc(data?.fetchedAt||'Unavailable')+'</p>'+((data?.warnings||[]).map(w=>'<p>'+esc(w)+'</p>').join(''))+'<a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" rel="noreferrer">Air quality documentation ↗</a></details>'}
function dailyLinks(){return '<section class="strips"><h2>Plan with your air</h2><div class="toolsGrid">'+[['plan','Daily plan','Find a lower-exposure hour'],['indoor','Indoor air','Size your room filtration'],['impact','Impact calculator','Compare your commute choices']].map(([k,t,d])=>'<button data-go="'+k+'" class="strip"><span class="tileicon">'+icon(k)+'</span><span><strong>'+t+'</strong><small>'+d+'</small></span><span class="arrow">↗</span></button>').join('')+'</div></section>'}
function flightContext(){return {city,origin,progress,data,status,metric,value:val(metric),unit:metrics[metric][1],standard:standard(),motion:prefs.motion!==false&&!matchMedia('(prefers-reduced-motion: reduce)').matches}}
function renderEarth(){
 dispose=mountJourney($('#main'),flightContext(),{progress:(p,i)=>{progress=p;stage=i},select:setCity,environment:getEnvironment,layer:k=>{metric=k;render()},motion:render});
}
function renderEnv(){const h=(data?.hours||[]).filter(x=>x.time>=Date.now()/1000-3600).slice(0,24);$('#main').innerHTML=intro('My Environment','Current conditions and hourly forecasts for your selected location.')+'<section class="card"><div class="split"><h2>'+esc(city.name)+'</h2><button class="action" data-act="refresh">Refresh data</button></div><p class="note" role="status">'+esc(word())+' · '+esc(error||locTime(data?.now?.time))+'</p>'+metricRows(Object.keys(metrics))+Object.entries(modelFields).map(([k,[name,unit]])=>'<div class="metricrow"><span>'+name+'</span><span>'+(Number.isFinite(data?.now?.[k])?fmt(data.now[k])+' '+unit:'Unavailable')+'</span></div>').join('')+provenance()+'</section><section class="card pagegap"><h2>Hourly PM2.5 forecast</h2><p class="note">Concentration in µg/m³ · '+esc(data?.timezone||'Forecast unavailable')+'</p><div class="scroll hours">'+(h.length?h.map(x=>'<div>'+esc(locTime(x.time))+'<strong>'+fmt(x.pm25)+'</strong></div>').join(''):'Hourly values appear when the provider returns a forecast.')+'</div></section>'}
function render(){
 const {view:next,tool}=resolveView(location.hash,nav);
 const ticket=++renderVersion;
 $('#stdTop').textContent=standard()==='US'?'US AQI':'India NAQI';
 $('#motionTop').textContent=prefs.motion===false||matchMedia('(prefers-reduced-motion: reduce)').matches?'Motion off':'Motion on';
 if((next==='earth'||next==='explore')&&next===view&&dispose?.update){dispose.update(flightContext());$('#footLoc').textContent=city.name;return}
 dispose?.();dispose=null;view=next;document.body.classList.toggle('in-flight',view==='earth'||view==='explore');sidebar();
 const main=$('#main');main.replaceChildren();
 if(tool!=='overview'){
   const pane=document.createElement('section');pane.className='aw-module extra-tool';pane.setAttribute('aria-busy','true');main.append(pane);pane.textContent='Loading…';
   loadTool(tool).then(mount=>{
     if(ticket!==renderVersion)return;pane.textContent='';pane.removeAttribute('aria-busy');const release=mount(pane,ctx());if(typeof release==='function')dispose=release;
   }).catch(error=>{console.error('AirWise tool failed:',tool,error);if(ticket===renderVersion){pane.removeAttribute('aria-busy');pane.textContent='This tool could not load. Refresh the page to retry.'}});
 }else if(view==='earth'||view==='explore')renderEarth();
 else if(view==='env'){
   renderEnv();const extra=document.createElement('section');extra.className='pagegap';main.append(extra);
   import('./air-insights.js').then(({mountAirInsights})=>{if(ticket===renderVersion)mountAirInsights(extra,ctx())}).catch(()=>{if(ticket===renderVersion)extra.textContent='AQI interpretation unavailable.'});
 }else if(view==='ai')dispose=renderAssistant(main,ctx());
 else if(view==='qa'){dispose=renderInspector(main,ctx());environmentBlueprint(main)}
 else dispose=renderModule(view,main,ctx());
 mountSubnav(main,view,tool);
 if(typeof dispose!=='function')dispose=null;
}
function environmentBlueprint(root){
 const details=document.createElement('details');details.className='card';details.innerHTML='<summary>Deployment blueprint and backend routes</summary><pre>Loading configuration template…</pre><p>GET /api/environment and /api/search retrieve modelled conditions and city coordinates. GET /api/hierarchy resolves geographic boundaries. POST /api/ask validates the request and generates forecast-based guidance on the server. Configuration values shown here are example settings.</p>';
 root.append(details);
 fetch('/env-blueprint.txt').then(r=>r.ok?r.text():Promise.reject()).then(t=>details.querySelector('pre').textContent=t).catch(()=>details.querySelector('pre').textContent='Configuration template unavailable.');
}
function go(k){document.body.classList.remove('menu');if(k==='settings'){profile();return}if(!Object.hasOwn(nav,k))return;location.hash=k;window.scrollTo(0,0)}
function openDialog(title,body){const d=$('#dialog');++dlgRev;d.innerHTML='<div class="dialogHead"><h2>'+title+'</h2><button class="icon" data-act="close" aria-label="Close dialog">✕</button></div>'+body;if(!d.open)d.showModal()}
function search(){openDialog('Find a location','<input id="locationQuery" placeholder="Search cities or latitude, longitude" aria-label="Search cities or coordinates"><p class="note" id="searchState">Saved locations and city shortcuts</p><div id="results"></div><button class="action pagegap" data-act="gps">'+icon('pin')+' Use my location</button>');const input=$('#locationQuery');const initial=[...(prefs.saved||[]),...(prefs.recent||[]),...cities].filter(validCity).filter((c,i,a)=>a.findIndex(x=>x.name===c.name)===i);function results(rows){const root=$('#results');root.innerHTML=rows.map((c,i)=>'<button class="result" data-index="'+i+'">'+esc(c.name)+'<small>'+esc([c.region,c.country].filter(Boolean).join(', ')||c.lat.toFixed(3)+', '+c.lon.toFixed(3))+'</small></button>').join('');root.onclick=e=>{const b=e.target.closest('[data-index]');if(b)setCity(rows[Number(b.dataset.index)])}}results(initial);input.focus();input.oninput=()=>{clearTimeout(searchTimer);const token=++dlgRev,q=input.value.trim(),local=initial.filter(c=>c.name.toLowerCase().includes(q.toLowerCase()));results(local);const coord=q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);if(coord&&validCity({name:q,lat:+coord[1],lon:+coord[2]})){results([{name:q,lat:+coord[1],lon:+coord[2]}]);$('#searchState').textContent='Coordinates';return}$('#searchState').textContent=q.length<2?'Saved locations and city shortcuts':'Searching…';if(q.length<2)return;searchTimer=setTimeout(async()=>{try{const r=await fetch('/api/search?q='+encodeURIComponent(q),{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error();const rows=await r.json();if(token!==dlgRev)return;const all=[...local,...rows].filter(validCity).filter((c,i,a)=>a.findIndex(x=>x.name===c.name&&Math.abs(x.lat-c.lat)<.12)===i);results(all);$('#searchState').textContent=all.length?'Select a location':'No locations found'}catch{if(token===dlgRev)$('#searchState').textContent='Online search unavailable. City shortcuts and coordinates still work.'}},300)}}
function profileFields(){
 const s=prefs.profile||{};
 const options=(list,value)=>list.map(t=>'<option '+(t===value?'selected':'')+'>'+esc(t)+'</option>').join('');
 return '<fieldset class="household"><legend>Daily routine</legend><label>Usual commute <select id="houseCommute">'+options(['Unspecified','Suburban rail','Bus','Carpool','Car','Two-wheeler','Walk'],s.commute)+'</select></label><label>Exercise <select id="houseExercise">'+options(['Unspecified','Outdoor run','Walk','Strength training','Cycling','Indoor cardio'],s.exercise)+'</select></label><p class="note">Optional household details are saved on this device only when you choose Save routine.</p>'+[['children','Children'],['seniors','Seniors'],['sensitivity','Respiratory sensitivity']].map(([k,t])=>'<label><input id="house-'+k+'" type="checkbox" '+(s[k]?'checked':'')+'> '+t+'</label>').join('')+'<button class="action" data-act="routine">Save routine</button></fieldset>';
}
function profile(){openDialog('Profile & privacy','<div class="prefs"><p class="note">Preferences stay in this browser. Location access runs only when you select “Explore My Location”. Selected coordinates are sent to the geocoder and environmental providers.</p><label>AQI standard <select id="prefStandard"><option value="US">US AQI</option><option value="IN">India NAQI</option></select></label><label>Appearance <select id="prefTheme"><option value="dark">Night atlas</option><option value="light">Day atlas</option></select></label><label><input id="prefMotion" type="checkbox"> Allow globe motion</label><p>Home · '+esc(prefs.home?.name||'Unset')+'</p>'+profileFields()+'<button class="action" data-act="home">Set '+esc(city.name)+' as home</button><button class="action" data-act="saveCity">Save city</button><button class="action" data-act="export">Export settings</button><button class="action" data-act="clear">Clear local data</button></div>');$('#prefStandard').value=standard();$('#prefTheme').value=prefs.theme||'dark';$('#prefMotion').checked=prefs.motion!==false;$('#prefStandard').onchange=e=>{savePrefs({standard:e.target.value});render()};$('#prefTheme').onchange=e=>savePrefs({theme:e.target.value});$('#prefMotion').onchange=e=>{savePrefs({motion:e.target.checked});render()}}
document.addEventListener('click',e=>{if(document.body.classList.contains('menu')&&!e.target.closest('#side,#menu'))document.body.classList.remove('menu');const goBtn=e.target.closest('[data-go]'),layer=e.target.closest('[data-layer]');if(goBtn){go(goBtn.dataset.go);return}if(layer){metric=layer.dataset.layer;render();return}const a=e.target.closest('[data-act]')?.dataset.act;if(a==='sources'){
 const grid=data?.grids?.[['temp','wind'].includes(metric)?'weather':'air'];
 const anchor=grid&&Number.isFinite(grid.lat)&&Number.isFinite(grid.lon)?grid.lat.toFixed(3)+'°, '+grid.lon.toFixed(3)+'°':'Unavailable';
 openDialog('Environmental data sources','<p class="note">Destination · '+esc(city.name)+'<br>Model grid centre · '+esc(anchor)+'<br>Model valid time · '+esc(locTime(data?.now?.time))+'</p><p>Open-Meteo returns hourly values for the selected coordinates. CAMS air-quality forecasts use approximately 11 km cells in its European model and 45 km cells in its global atmospheric composition model. Global native forecast steps are three hours. The API selects the domain automatically.</p><p>Weather model resolution varies by location and provider. Street geometry and terrain have separate sources and scales. Geographic anchor samples describe individual model cells.</p><p><a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" rel="noreferrer">Open-Meteo and CAMS documentation ↗</a></p>');
 }if(a==='routine'){savePrefs({profile:{commute:$('#houseCommute').value,exercise:$('#houseExercise').value,children:$('#house-children').checked,seniors:$('#house-seniors').checked,sensitivity:$('#house-sensitivity').checked}});notify('Routine saved on this device');render()}if(a==='location')search();if(a==='close')$('#dialog').close();if(a==='refresh')refresh();if(a==='standard'){savePrefs({standard:standard()==='US'?'IN':'US'});render()}if(a==='home'){savePrefs({home:city});profile()}if(a==='saveCity'){savePrefs({saved:[city,...(prefs.saved||[]).filter(c=>c.name!==city.name)].slice(0,30)});notify('City saved')}if(a==='clear'&&confirm('Clear all AirWise preferences and saved locations on this browser?')){for(const k of Object.keys(localStorage))if(k.startsWith('airwise'))localStorage.removeItem(k);Object.keys(sessionStorage).filter(k=>k.toLowerCase().startsWith('airwise')).forEach(k=>sessionStorage.removeItem(k));prefs={};location.reload()}if(a==='export'){const url=URL.createObjectURL(new Blob([JSON.stringify(prefs,null,2)],{type:'application/json'}));const l=document.createElement('a');l.href=url;l.download='airwise-preferences.json';l.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}if(a==='gps')requestDevice()});
$('#dialog').onclose=()=>{++dlgRev;clearTimeout(searchTimer)};$('#menu').onclick=()=>document.body.classList.toggle('menu');$('#settings').onclick=profile;$('#stdTop').onclick=()=>{savePrefs({standard:standard()==='US'?'IN':'US'});render()};$('#motionTop').onclick=()=>{savePrefs({motion:prefs.motion===false});render()};$('#searchTop').onclick=search;document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i));document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search()}if(e.key==='Escape')document.body.classList.remove('menu')});window.addEventListener('hashchange',render);refresh();
