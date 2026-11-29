import {readWeatherFlow} from '../weather-data.js';
import {wrapLng,mercator} from './camera.js';
import {aqiCategory} from '../science.js';
import {project} from './render.js';

const layerInfo={
 wind:{color:'#8fffe1',note:'10 m wind · Open-Meteo Forecast'},
 cloud:{color:'#f0f5ff',note:'Low cloud cover · 850 hPa wind as a drift proxy · NOAA GFS'},
 temperature:{color:'#ffc275',note:'2 m air temperature · Open-Meteo Forecast · interpolated colours'},
 water:{color:'#65c3ff',note:'Surface ocean currents · Open-Meteo Marine'},
};
const compass=['N','NE','E','SE','S','SW','W','NW'];
const heading=b=>compass[Math.round(b/45)%8]+' '+Math.round(b%360)+'°';
const fmt=n=>n.toLocaleString(undefined,{maximumFractionDigits:1});

function plotted(point,view){
  const p=project(point.lat,point.lon,view);
  if(view.blend>0){
    const [x,y]=mercator(point.lat,point.lon,view.zoom);
    const [cx,cy]=mercator(view.lat,view.lon,view.zoom);
    const world=256*2**view.zoom,dx=x-cx;
    p.x+=(view.cx+dx-Math.round(dx/world)*world-p.x)*view.blend;
    p.y+=(view.cy+y-cy-p.y)*view.blend;
  }
  return p;
}
function tangent(sample,view,point){
  const theta=sample.bearing*Math.PI/180,lat=sample.lat*Math.PI/180,lon=sample.lon*Math.PI/180,d=.0005;
  const y=Math.asin(Math.sin(lat)*Math.cos(d)+Math.cos(lat)*Math.sin(d)*Math.cos(theta));
  const x=lon+Math.atan2(Math.sin(theta)*Math.sin(d)*Math.cos(lat),Math.cos(d)-Math.sin(lat)*Math.sin(y));
  const to=plotted({lat:y*180/Math.PI,lon:x*180/Math.PI},view);
  return Math.atan2(to.y-point.y,to.x-point.x);
}
function describe(kind,sample){
  const values=sample.values;
  if(kind==='temperature')return fmt(values.temperature_2m)+' °C';
  const vector=fmt(sample.speed)+' km/h '+(kind==='wind'?'from '+heading((sample.bearing+180)%360):'toward '+heading(sample.bearing));
  if(kind==='cloud')return fmt(values.cloud_cover_low)+'% low cloud · '+vector;
  if(kind==='water'){
    const wave=values.wave_height,from=values.wave_direction,sea=values.sea_surface_temperature;
    return vector+(Number.isFinite(wave)?' · waves '+fmt(wave)+' m':'')+(Number.isFinite(wave)&&Number.isFinite(from)?' from '+heading(from):'')+(Number.isFinite(sea)?' · sea '+fmt(sea)+' °C':'');
  }
  return vector+(Number.isFinite(values.wind_gusts_10m)?' · gusts '+fmt(values.wind_gusts_10m)+' km/h':'')+
    (Number.isFinite(values.precipitation)?' · rain '+fmt(values.precipitation)+' mm / interval':'');
}

// Interpolate vector components, not compass angles. Restrict the field to the
// neighbourhood of actual samples so the overlay fades out at the data edge.
export function interpolatedFlow(samples,x,y,radius){
  let east=0,south=0,weight=0;
  for(const {p,angle,sample} of samples){
    const d=Math.hypot(p.x-x,p.y-y);
    if(d>=radius)continue;
    const w=(1-d/radius)**2/(d*d+36);
    east+=Math.cos(angle)*sample.speed*w;
    south+=Math.sin(angle)*sample.speed*w;
    weight+=w;
  }
  return weight?[east/weight,south/weight]:null;
}
const severity=[
  [50,'#67e884','Good'],[100,'#f6dd58','Moderate'],[150,'#ffab54','Sensitive groups'],
  [200,'#ff6b64','Unhealthy'],[300,'#d995fa','Very unhealthy'],[Infinity,'#c24270','Hazardous'],
];
export function pollutionColor(value){
  return Number.isFinite(value)&&value>=0?severity.find(([upper])=>value<=upper)[1]:'#bac3d2';
}
function sampleAqi(samples,x,y,radius){
  let sum=0,weight=0;
  for(const {p,aqi} of samples){
    const distance=Math.hypot(p.x-x,p.y-y);
    if(distance>=radius)continue;
    const w=(1-distance/radius)**2/(distance*distance+36);
    sum+=aqi*w;weight+=w;
  }
  return weight>0?Math.round(sum/weight):null;
}
const pollutants=[
  ['pm2_5','PM₂.₅'],['pm10','PM₁₀'],['nitrogen_dioxide','NO₂'],
  ['ozone','O₃'],['sulphur_dioxide','SO₂'],['carbon_monoxide','CO'],
];
function nearestSample(points,view){
  const scale=Math.cos(view.lat*Math.PI/180);
  let nearest=null,min=Infinity;
  for(const p of points){
    const d=Math.hypot(p.lat-view.lat,wrapLng(p.lon-view.lon)*scale);
    if(d<min){nearest=p;min=d}
  }
  return nearest;
}
function streamlines(samples,w,h,radius){
  const trails=[],spacing=Math.max(22,Math.sqrt(w*h/620));
  for(let y=spacing*.55;y<h;y+=spacing)for(let x=spacing*.5;x<w;x+=spacing){
    const path=[];let px=x,py=y,sum=0;
    for(let step=0;step<17;step++){
      const vec=interpolatedFlow(samples,px,py,radius);
      const speed=vec&&Math.hypot(...vec);
      if(!speed||speed<.15||px<0||px>w||py<0||py>h)break;
      path.push([px,py]);sum+=speed;
      px+=vec[0]/speed*4;py+=vec[1]/speed*4;
    }
    if(path.length>4)trails.push({path,speed:sum/path.length,seed:(x*.19+y*.07)%1});
  }
  return trails;
}
const temperatureHue=degrees=>Math.max(0,Math.min(265,245-(degrees+20)*4.05));

async function loadFlow(ticket,signal){
  const hosted=await fetch('/api/weather-flow?'+ticket,{
    signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])
  }).catch(()=>null);
  if(hosted?.ok)return hosted.json();
  const query=new URLSearchParams(ticket),kind=query.get('kind');
  if(signal.aborted||kind==='water'||hosted&&hosted.status<500)throw Error('Weather layer unavailable');
  const fetcher=(url,options)=>fetch(url,{...options,signal:AbortSignal.any([signal,options.signal])});
  return readWeatherFlow(Number(query.get('lat')),Number(query.get('lon')),Number(query.get('zoom')),kind,undefined,fetcher);
}

export function airPanelMarkup(){
  return '<details class="flight-air" open><summary>Area air quality</summary><div class="flight-air-body"><strong data-aqi-reading>US AQI unavailable</strong><small data-aqi-location></small><small data-aqi-source>Waiting for model data…</small><dl>'+pollutants.map(([field,label])=>'<div><dt>'+label+'</dt><dd data-pollutant="'+field+'">Unavailable</dd></div>').join('')+'</dl><div class="flight-aqi-key" aria-label="Wind trail colour legend">'+severity.map(([upper,color,label],i)=>'<span style="--severity:'+color+'" title="'+label+'">'+(i===0?'0–50':i===5?'301+':(severity[i-1][0]+1)+'–'+upper)+'</span>').join('')+'</div><small>Wind colour · US AQI · grey means no AQI data. CAMS resolution ~45 km globally and ~11 km in Europe.</small></div></details>';
}
export function mountWeatherFlow(container,status,airPanel){
  const canvas=document.createElement('canvas');
  canvas.className='weather-flow-canvas';canvas.setAttribute('aria-hidden','true');container.append(canvas);
  const ctx=canvas.getContext('2d');
  const reading=airPanel.querySelector('[data-aqi-reading]');
  const location=airPanel.querySelector('[data-aqi-location]');
  const sourceInfo=airPanel.querySelector('[data-aqi-source]');
  const pollutantCells=[...airPanel.querySelectorAll('[data-pollutant]')];
  let pollution=[],pollutionProjected=[],airKey='',airRequest,airTimer,city,environment;
  function useDestination(){
    if(!city||!environment?.now||environment.stale||!camera)return false;
    const distance=Math.hypot(city.lat-camera.lat,wrapLng(city.lon-camera.lon)*Math.cos(camera.lat*Math.PI/180));
    const grid=environment.grids?.air;
    if(distance>.025||!Number.isFinite(grid?.lat)||!Number.isFinite(grid?.lon)||!Number.isFinite(environment.now.aqi))return false;
    const row=environment.now;
    pollution=[{lat:city.lat,lon:city.lon,grid,time:row.time,values:{
      us_aqi:row.aqi,pm2_5:row.pm25,pm10:row.pm10,nitrogen_dioxide:row.no2,ozone:row.o3,sulphur_dioxide:row.so2,carbon_monoxide:row.co,
    }}];
    updateAirPanel('');layout();paint();return true;
  }
  function updateAirPanel(message){
    const sample=nearestSample(pollution,camera),value=sample?.values.us_aqi;
    reading.textContent=Number.isFinite(value)?Math.round(value)+' · '+aqiCategory(Math.round(value)):'US AQI unavailable';
    reading.style.color=pollutionColor(value);
    location.textContent=camera.lat.toFixed(3)+'°, '+camera.lon.toFixed(3)+'° · map centre';
    sourceInfo.textContent=sample?'Open-Meteo · CAMS model grid near '+sample.grid.lat.toFixed(2)+'°, '+sample.grid.lon.toFixed(2)+'° · '+new Date(sample.time*1000).toISOString().replace('T',' ').slice(0,16)+' UTC':message;
    for(const cell of pollutantCells){
      const value=sample?.values[cell.dataset.pollutant];
      cell.textContent=Number.isFinite(value)?fmt(value)+' µg/m³':'Unavailable';
    }
  }
  function queryAir(query){
    const ticket=String(query);
    if(ticket===airKey)return;
    airKey=ticket;clearTimeout(airTimer);airRequest?.abort();
    pollution=[];pollutionProjected=[];
    if(!useDestination())updateAirPanel('Loading modelled air quality…');
    airTimer=setTimeout(async()=>{
      const request=new AbortController();airRequest=request;
      try{
        const data=await loadFlow(ticket,request.signal);
        if(request.signal.aborted||ticket!==airKey)return;
        pollution=data.points;
        if(!pollution.length&&useDestination())return;
        updateAirPanel('No air quality model values returned for this area.');
        layout();paint();
      }catch{if(ticket===airKey&&!request.signal.aborted&&!useDestination())updateAirPanel('Air quality feed unavailable. Try zooming or changing location.')}
    },350);
  }
  let camera,layer='',motion=true,points=[],id=0,key='',job,abort,previous=0,placed=[],trails=[],lastLayout=0;
  const summarize=(message='')=>{status.textContent=message;status.hidden=!message};
  function layout(){
    if(!layer||!camera)return;
    const shown=new Set();
    placed=points.flatMap(sample=>{
      const p=plotted(sample,camera);
      if(p.z<=0||p.x<8||p.x>camera.w-8||p.y<8||p.y>camera.h-8)return [];
      const bucket=Math.round(p.x/52)+','+Math.round(p.y/44);
      if(shown.has(bucket))return [];shown.add(bucket);
      return [{sample,p,angle:layer==='temperature'?0:tangent(sample,camera,p)}];
    });
    if(layer==='wind'){
      const radius=Math.min(235,Math.max(75,camera.h*.25));
      pollutionProjected=pollution.filter(p=>Number.isFinite(p.values.us_aqi)).map(sample=>({p:plotted(sample,camera),aqi:sample.values.us_aqi})).filter(sample=>sample.p.z>0);
      trails=streamlines(placed,camera.w,camera.h,radius).map(trail=>({
        ...trail,colors:trail.path.map(([x,y])=>pollutionColor(sampleAqi(pollutionProjected,x,y,radius)))
      }));
    }
  }
  function render(now){
    id=0;
    if(!ctx||!camera||!layer)return;
    if(motion&&now-previous<32){id=requestAnimationFrame(render);return}
    previous=now;
    const {w,h}=camera,ratio=Math.min(2,window.devicePixelRatio||1);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    const color=layerInfo[layer].color;
    if(layer==='wind'){
      for(const {path,speed,seed,colors} of trails){
        const strength=Math.min(1,speed/65);
        const head=motion?Math.floor(((now*(.00036+strength*.00105)+seed)%1)*path.length):path.length-1;
        ctx.lineWidth=1.6;ctx.lineCap='round';
        for(let i=Math.max(1,head-7);i<=head;i++){
          ctx.strokeStyle=colors[i];ctx.globalAlpha=Math.max(.15,1-(head-i)*.12);
          ctx.beginPath();ctx.moveTo(...path[i-1]);ctx.lineTo(...path[i]);ctx.stroke();
        }
      }
      ctx.globalAlpha=1;
    }
    for(const {p,sample,angle} of layer==='wind'&&trails.length?[]:placed){
      if(layer==='temperature'){
        const hue=temperatureHue(sample.values.temperature_2m);
        const radius=Math.max(85,Math.min(230,camera.h*.31));
        const gradient=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,radius);
        gradient.addColorStop(0,'hsl('+hue+' 91% 52% / .52)');
        gradient.addColorStop(1,'hsl('+hue+' 91% 52% / 0)');
        ctx.fillStyle=gradient;ctx.fillRect(p.x-radius,p.y-radius,radius*2,radius*2);continue;
      }
      const intensity=Math.min(1,sample.speed/(layer==='water'?5:50));
      const extent=(layer==='water'?12:18)+intensity*(layer==='water'?40:48);
      const phase=motion&&sample.speed>0?(now*(.00012+intensity*.001)+Math.abs(sample.lon+sample.lat)*.17)%1:.65;
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(angle);
      if(layer==='cloud'){
        const opacity=sample.values.cloud_cover_low/100;
        if(!opacity){ctx.restore();continue}
        for(let i=0;i<4;i++){
          const offset=i*23-35+phase*14,cy=Math.sin(i*7)*9;
          const fog=ctx.createRadialGradient(offset,cy,1,offset,cy,32);
          fog.addColorStop(0,'rgba(225,240,255,'+opacity*.65+')');fog.addColorStop(1,'rgba(225,240,255,0)');
          ctx.fillStyle=fog;ctx.fillRect(offset-33,cy-33,66,66);
        }
      }
      const pointColor=layer==='wind'?pollutionColor(sampleAqi(pollutionProjected,p.x,p.y,Math.max(75,camera.h*.25))):color;
      ctx.strokeStyle=pointColor;ctx.lineWidth=1.7;ctx.shadowColor='#062534';ctx.shadowBlur=4;
      if(sample.speed===0){ctx.beginPath();ctx.arc(0,0,2.2,0,Math.PI*2);ctx.stroke();ctx.restore();continue}
      const arrow=extent*(phase-.5);
      const trail=ctx.createLinearGradient(arrow-extent/2,0,arrow,0);
      trail.addColorStop(0,'transparent');trail.addColorStop(1,pointColor);
      ctx.strokeStyle=trail;
      ctx.beginPath();ctx.moveTo(arrow-extent/2,0);ctx.lineTo(arrow,0);ctx.stroke();
      ctx.strokeStyle=pointColor;ctx.beginPath();
      ctx.moveTo(arrow-6,-4);ctx.lineTo(arrow+1,0);ctx.lineTo(arrow-6,4);ctx.stroke();ctx.restore();
    }
    if(motion&&layer!=='temperature'&&placed.length&&!document.hidden)id=requestAnimationFrame(render);
  }
  const paint=()=>{if(!id)id=requestAnimationFrame(render)};
  function invalidate(){
    clearTimeout(job);abort?.abort();points=[];placed=[];trails=[];paint();
  }
  function update(view){
    camera=view;
    const now=performance.now();
    if(now-lastLayout>90){lastLayout=now;layout();paint()}
    const z=Math.max(2,Math.min(16,Math.floor(view.zoom)));
    const step=Math.max(.003,6/2**(z-3));
    const lat=Math.max(-85,Math.min(85,Math.round(view.lat/step)*step)).toFixed(4);
    const lon=wrapLng(Math.round(view.lon/step)*step).toFixed(4);
    const query=new URLSearchParams({kind:'air',lat,lon,zoom:z});
    queryAir(query);
    if(!layer)return;
    query.set('kind',layer);
    if(String(query)===key)return;
    key=String(query);const ticket=key;clearTimeout(job);abort?.abort();
    summarize(layerInfo[layer].note+' · loading model samples…');
    job=setTimeout(async()=>{
      const source=layer;
      const request=new AbortController();abort=request;
      try{
        const data=await loadFlow(ticket,request.signal);
        if(ticket!==key||request.signal.aborted)return;
        points=data.points;layout();paint();
        const nearest=[...points].sort((a,b)=>Math.hypot(a.lat-view.lat,wrapLng(a.lon-view.lon)*Math.cos(view.lat*Math.PI/180))-Math.hypot(b.lat-view.lat,wrapLng(b.lon-view.lon)*Math.cos(view.lat*Math.PI/180)))[0];
        summarize(layerInfo[source].note+' · '+(nearest?describe(source,nearest)+(source==='wind'?' · colour shows modelled US AQI':'')+' · '+new Date(nearest.time*1000).toISOString().replace('T',' ').slice(0,16)+' UTC':source==='water'?'No ocean samples at this scale. Zoom out to include offshore water.':'No valid model samples at this scale.'));
      }catch{if(ticket===key&&!request.signal.aborted){points=[];placed=[];trails=[];paint();summarize(layerInfo[source].note+' · data unavailable. Change scale or try again.')}}
    },375);
  }
  return {update,setContext(place,data){city=place;environment=data;if(!pollution.length)useDestination()},set(next,animate){
    motion=animate;
    if(next===layer){paint();return}
    layer=next;key='';invalidate();canvas.hidden=!layer;
    if(layer&&camera)update(camera);else summarize('');
  },destroy(){key='';airKey='';clearTimeout(airTimer);airRequest?.abort();invalidate();cancelAnimationFrame(id);canvas.remove()}};
}
