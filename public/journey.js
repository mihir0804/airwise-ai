// The flight HUD stays mounted while the renderer scrubs and while provider requests settle.
import {mountGlobe} from './globe.js';
import {airPanelMarkup,mountWeatherFlow} from './earth/weather-flow.js';
const stages=['Global Earth','Continent','Country','State / Region','City','Local Area'];
const stops=[0,.225,.375,.525,.70,1];
const layerNames={aqi:'AQI',pm25:'PM2.5',pm10:'PM10',o3:'Ozone',temp:'Temperature',wind:'Wind',uv:'UV'};
const number=n=>Number.isFinite(n)?n.toLocaleString('en-IN',{maximumFractionDigits:1}):'—';
function degree(v,positive,negative){return Math.abs(v).toFixed(3)+'° '+(v>=0?positive:negative)}
export function mountJourney(host, initial, actions){
  host.innerHTML=`<section class="flight" aria-label="Earth Experience">
    <div class="flight-head"><div><p class="flight-kicker">Environmental atlas</p><h1>Earth Experience</h1></div><div class="flight-actions"><button class="flight-gps" data-act="gps">◎ &nbsp;Explore My Location</button><button class="flight-exit" data-go="env">Exit journey ↗</button></div></div>
    <div class="flight-window"><div id="globe"></div><div id="weather-canvas"></div><div class="weather-flow-status" id="weather-status" role="status" hidden></div>${airPanelMarkup()}
      <div class="flight-hud"><span id="flight-stage"></span><strong id="flight-place"></strong><span id="flight-detail"></span><span id="flight-sample"></span></div>
      <div class="flight-layer"><label for="flight-layer">Atmospheric layer</label><select id="flight-layer">${Object.entries(layerNames).map(([k,s])=>'<option value="'+k+'">'+s+'</option>').join('')}</select><label for="weather-flow">Weather flow</label><select id="weather-flow"><option value="">Off</option><option value="wind">Wind · pollution colour</option><option value="cloud">Cloud drift</option><option value="water">Ocean currents</option><option value="temperature">Temperature map</option></select></div>
    </div>
    <div class="flight-console"><div class="flight-track"><span class="flight-kicker">Flight path</span><span id="flight-percent"></span><span class="flight-hint">Scroll or swipe to descend</span><input type="range" id="flight-slider" min="0" max="1000" step="1" aria-label="Camera journey progress"><div class="flight-stages">${stages.map((s,i)=>'<button data-stop="'+i+'">'+s+'</button>').join('')}</div></div>
    <div class="flight-destination"><span id="dest-label" class="flight-kicker"></span><button data-act="location" id="dest-name"></button><span id="dest-coordinates"></span></div>
    <div class="flight-measure"><button class="flight-kicker" id="metric-heading" data-act="sources" aria-label="View environmental data sources and resolution"></button><strong id="metric-reading"></strong><span id="metric-time"></span></div></div>
  </section>`;
  const find=id=>host.querySelector('#'+id);
  const globe=find('globe'),slider=find('flight-slider'),select=find('flight-layer'),buttons=[...host.querySelectorAll('[data-stop]')];
  let context=initial,p=initial.progress||0,stage=-1,engine,rangeTick=-1,sampleTimer,sampleKey='',sampleVersion=0;
  const samples=new Map();
  function contextualSample(){
    const h=context.city.hierarchy||{},anchor=[null,h.continentCenter,h.countryCenter,h.regionCenter][stage];
    const output=find('flight-sample');
    const key=anchor&&Number.isFinite(anchor.lat)&&Number.isFinite(anchor.lon)?[stage,anchor.lat,anchor.lon,context.metric,context.standard].join('|'):'';
    if(key===sampleKey)return;
    sampleKey=key;const version=++sampleVersion;clearTimeout(sampleTimer);output.textContent='';
    if(!key)return;
    sampleTimer=setTimeout(async()=>{
      const coords=anchor.lat+','+anchor.lon;
      try{
        let d=samples.get(coords);
        if(!d||Date.now()-Date.parse(d.fetchedAt)>300000){
          d=await actions.environment(anchor);if(samples.size>16)samples.clear();samples.set(coords,d);
        }
        if(version!==sampleVersion)return;
        const field=context.metric==='aqi'&&context.standard==='IN'?'cpcb':context.metric;
        const value=d.now?.[field];if(!Number.isFinite(value))return;
        output.textContent=layerNames[context.metric]+' '+number(value)+' '+context.unit+' · sample at '+degree(anchor.lat,'N','S')+', '+degree(anchor.lon,'E','W');
        output.title='Open-Meteo model grid · '+new Date(d.now.time*1000).toISOString()+' · geographic anchor sample';
      }catch{/* Destination telemetry remains independently available. */}
    },550);
  }
  function label(){
    const {city}=context,h=city.hierarchy||{};
    const names=['Earth',h.continent,h.country||city.country,h.region||city.region,h.city||city.name,h.locality||city.name];
    find('flight-stage').textContent=stages[stage]||stages[0];
    find('flight-place').textContent=names[stage]||'Selected coordinates';
    find('flight-detail').textContent=[
      'NASA Earth imagery · global view',
      'Continental geography · destination forecast below',
      'Country boundaries · destination forecast below',
      'Regional geography · destination forecast below',
      'City context · modelled grid conditions',
      h.sources?.locality?'Locality · © OpenStreetMap via Photon · model grid readings':'Selected vicinity · model grid readings'
    ][stage]||'';
    buttons.forEach((b,i)=>b.setAttribute('aria-current',i===stage?'step':'false'));contextualSample();
  }
  function updateProgress(value,index){
    p=value;
    const n=Math.round(value*1000);if(Number(slider.value)!==n)slider.value=n;
    const percent=Math.round(value*100)+'%';if(find('flight-percent').textContent!==percent)find('flight-percent').textContent=percent;
    if(rangeTick!==n){slider.setAttribute('aria-valuetext',percent+' · '+stages[index]);rangeTick=n}
    if(index!==stage){
      const animate=stage>=0&&context.motion;stage=index;label();
      if(animate)find('flight-place').animate?.([{opacity:.45,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'ease-out'});
    }actions.progress(value,index);
  }
  const overlay=mountWeatherFlow(find('weather-canvas'),find('weather-status'),host.querySelector('.flight-air'));
  const flowSelect=find('weather-flow');flowSelect.value='wind';overlay.setContext(context.city,context.data);overlay.set('wind',context.motion);flowSelect.onchange=()=>overlay.set(flowSelect.value,context.motion);
  function options(){return {city:context.city,metric:context.metric,value:context.value,unit:context.unit,standard:context.standard,windDirection:context.data?.now?.direction,motion:context.motion,onCity:actions.select,onProgress:updateProgress,onCamera:overlay.update}}
  function hud(){
    const c=context.city,m=context.metric;
    find('dest-label').textContent=context.origin==='gps'?'Device location':context.origin==='example'?'Featured destination':'Selected destination';
    find('dest-name').textContent=c.name+' ⌄';find('dest-coordinates').textContent=degree(c.lat,'N','S')+'  '+degree(c.lon,'E','W');
    find('metric-heading').textContent=(m==='aqi'?(context.standard==='IN'?'India AQI':'US AQI'):layerNames[m])+' · destination';
    find('metric-reading').textContent=number(context.value)+(Number.isFinite(context.value)&&m!=='aqi'?' '+context.unit:'');
    const t=context.data?.now?.time;
    find('metric-time').textContent=Number.isFinite(context.value)&&Number.isFinite(t)?'Open-Meteo · '+new Date(t*1000).toLocaleString('en-GB',{timeZone:context.data.timezone||'UTC',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZoneName:'short'})+(context.data.stale?' · cached':''):(context.status==='loading'?'Retrieving model data…':'Model value unavailable');
    const grid=context.data?.grids?.[['temp','wind'].includes(m)?'weather':'air'];
    find('metric-time').title=(context.data?.attribution||'Open-Meteo')+(grid&&Number.isFinite(grid.lat)?' · model grid centre '+grid.lat.toFixed(3)+', '+grid.lon.toFixed(3):' · model grid for the selected coordinates');
    select.value=m;
    host.querySelector('.flight-hint').textContent=context.motion?'Scroll or swipe to descend':'Choose a stage to navigate';
    label();
  }
  engine=mountGlobe(globe,{...options(),progress:p});updateProgress(p,[.15,.3,.45,.6,.8].filter(x=>p>=x).length);hud();
  slider.oninput=()=>engine.setProgress(Number(slider.value)/1000);
  buttons.forEach((b,i)=>b.onclick=()=>engine.setProgress(stops[i],{animate:context.motion}));
  select.onchange=()=>actions.layer(select.value);
  const motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
  motionQuery.addEventListener('change',actions.motion);
  const cleanup=()=>{++sampleVersion;clearTimeout(sampleTimer);motionQuery.removeEventListener('change',actions.motion);overlay.destroy();engine()};
  cleanup.update=next=>{context=next;overlay.setContext(context.city,context.data);overlay.set(flowSelect.value,context.motion);engine.update(options());hud()};
  return cleanup;
}
