const HOUR=3600;
const finite=Number.isFinite;
const unitsForReadout=[['PM2.5','pm25','µg/m³'],['6 h PM2.5 change','delta','µg/m³'],['10 m wind','wind','km/h'],['Mixing depth','mixingHeight','m'],['2–80 m temperature difference','inversion','°C'],['10–80 m vector shear','shear','s⁻¹'],['2 m humidity','humidity','%']];

export function vectorShear(s0,d0,s1,d1){
  if(![s0,d0,s1,d1].every(finite)||Math.min(s0,s1)<0)return null;
  const angle=(d1-d0)*Math.PI/180;
  return Math.sqrt(Math.max(0,s0*s0+s1*s1-2*s0*s1*Math.cos(angle)))/(3.6*70);
}

// Analytical thresholds for triage. These are not a calibrated probability,
// an official definition of smog or an ambient exposure standard.
export function smogOutlook(data){
  const start=data?.now?.time;
  if(!finite(start))return [];
  const source=new Map((data.outlook||data.hours||[]).map(row=>[row.time,row]));
  return Array.from({length:72},(_,lead)=>{
    const time=start+lead*HOUR;
    const r=source.get(time)||{};
    const prior=source.get(time-6*HOUR)?.pm25??r.pm25SixHoursEarlier;
    const delta=finite(prior)&&finite(r.pm25)?r.pm25-prior:null;
    const inversion=finite(r.temp80)&&finite(r.surfaceTemp)?r.temp80-r.surfaceTemp:null;
    const shear=vectorShear(r.profileWind,r.profileDirection,r.wind80,r.direction80);
    const wind=finite(r.profileWind)?r.profileWind:r.wind;
    const shallow=finite(r.mixingHeight)?r.mixingHeight<=400:null;
    const warmCap=finite(inversion)?inversion>=0.5:null;
    const supported=finite(r.pm25)&&finite(wind)&&(shallow!==null||warmCap!==null);
    let flag='Incomplete';
    if(finite(r.pm25)&&finite(wind)){
      if(r.pm25>=35&&wind<=8&&(shallow||warmCap))flag=finite(delta)&&delta>=10?'Accumulation watch':'Stagnation watch';
      else if(r.pm25>=35&&wind<=8&&!supported)flag='Possible stagnation';
      else if(supported)flag='No flag';
    }
    return {...r,wind,time,lead,delta,inversion,shear,flag};
  });
}
const watch=r=>r.flag==='Stagnation watch'||r.flag==='Accumulation watch';
function localFormatter(zone){
  try{return new Intl.DateTimeFormat('en-IN',{timeZone:zone||'UTC',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}
  catch{return new Intl.DateTimeFormat('en-IN',{timeZone:'UTC',dateStyle:'short',timeStyle:'short'})}
}
function element(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;if(text!==undefined)node.textContent=text;
  return node;
}
export function mountSmog(root,ctx){
  const rows=smogOutlook(ctx.data),format=localFormatter(ctx.data?.timezone);
  const section=element('section','aw-module aw-space');
  const pane=element('div','aw-pane');section.append(pane);root.replaceChildren(section);
  pane.append(element('h2',null,'72-hour smog outlook'),element('p','aw-small','Hourly particle concentrations and lower-atmosphere mixing near '+ctx.city.name+'.'));
  if(!rows.some(r=>finite(r.pm25)||finite(r.wind))){
    pane.append(element('p','aw-info','The forecast has no usable hourly values for this location.'));return;
  }
  const forecastOrigin=ctx.data.now.time;
  const leadFromNow=r=>(r.time-Date.now()/1000)/HOUR;
  const headsUp=rows.find(r=>leadFromNow(r)>=12&&leadFromNow(r)<=24&&watch(r));
  const usable=rows.filter(r=>r.flag!=='Incomplete'&&r.flag!=='Possible stagnation').length;
  let summary;
  if(headsUp)summary='12–24 h watch · '+format.format(headsUp.time*1000)+' · '+headsUp.flag;
  else summary='12–24 h outlook · '+(rows.filter(r=>leadFromNow(r)>=12&&leadFromNow(r)<=24).some(r=>r.flag==='No flag')?'No watch in the assessed hours.':'Insufficient inputs for a watch.');
  pane.append(element('p','aw-info',summary),element('p','aw-small',usable+'/72 hours assessed with profile evidence · valid from '+format.format(forecastOrigin*1000)+' · '+(ctx.data.timezone||'UTC')+(ctx.data.stale?' · cached forecast':'')));
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 720 92');svg.setAttribute('role','img');
  svg.setAttribute('aria-label','Hourly PM2.5 trajectory. Use the slider below for exact values and missing data.');
  svg.style.cssText='display:block;width:100%;height:100px;margin-top:12px;background:#11242d;border-radius:8px';
  const values=rows.filter(r=>finite(r.pm25)).map(r=>r.pm25);
  const maximum=values.length?Math.max(...values):null;
  rows.forEach((r,i)=>{
    if(!finite(r.pm25))return;
    const bar=document.createElementNS(svg.namespaceURI,'rect');
    const h=Math.max(1,83*r.pm25/Math.max(1,maximum));
    for(const [k,v] of Object.entries({x:i*10+1,y:86-h,width:8,height:h,fill:watch(r)?'#ffb778':'#76cbbf'}))bar.setAttribute(k,String(v));
    const title=document.createElementNS(svg.namespaceURI,'title');title.textContent=format.format(r.time*1000)+' · '+r.pm25+' µg/m³ · '+r.flag;bar.append(title);svg.append(bar);
  });
  const cursor=document.createElementNS(svg.namespaceURI,'rect');
  for(const [k,v] of Object.entries({y:'0',width:'10',height:'90',fill:'none',stroke:'#fff','stroke-width':'1.5'}))cursor.setAttribute(k,v);
  svg.append(cursor);
  pane.append(svg,element('p','aw-small','PM2.5 (µg/m³), peak '+(finite(maximum)?maximum.toFixed(1):'unavailable')+' · amber bars indicate a watch. Gaps indicate missing values.'));
  const label=element('label',null,'Inspect forecast hour');
  const slider=element('input');slider.type='range';slider.min=0;slider.max=71;slider.value=headsUp?.lead??0;slider.style.width='100%';label.append(slider);pane.append(label);
  const focus=element('h3','aw-info'),stats=element('dl','aw-stat-row');pane.append(focus,stats);
  function select(index){
    const r=rows[index];cursor.setAttribute('x',String(index*10));slider.value=String(index);
    focus.textContent=format.format(r.time*1000)+' · '+r.flag;
    slider.setAttribute('aria-valuetext',focus.textContent);stats.replaceChildren();
    for(const [title,key,unit] of unitsForReadout){
      const item=element('div');item.append(element('dt',null,title),element('dd',null,finite(r[key])?r[key].toFixed(key==='shear'?3:1)+' '+unit:'Unavailable'));stats.append(item);
    }
  }
  slider.oninput=()=>select(Number(slider.value));
  svg.onclick=e=>{const bounds=svg.getBoundingClientRect();if(bounds.width)select(Math.min(71,Math.max(0,Math.floor(72*(e.clientX-bounds.left)/bounds.width))))};
  select(Number(slider.value));
  const details=element('details');details.append(element('summary',null,'Forecast method, sources and limits'));
  for(const copy of [
    'A watch requires forecast PM2.5 of at least 35 µg/m³, surface winds of at most 8 km/h, and either mixing depth at most 400 m or air at 80 m at least 0.5 °C warmer than at 2 m. A 6-hour PM2.5 rise of at least 10 µg/m³ adds an accumulation flag. These are exploratory thresholds. Their forecast skill has not been validated.',
    'Open-Meteo supplies CAMS particle estimates and NOAA weather profiles via the GFS endpoint. The two-height temperature contrast samples one layer. It cannot identify every inversion. Shear is the magnitude of the 10-to-80 m wind vector difference divided by 70 m. Relative humidity provides additional context. Weather and air-quality models have different grid sizes.',
    'Forecast times and bar heights describe grid cells. An official smog alert, personal exposure estimate and exact neighbourhood concentration each require different evidence.'
  ])details.append(element('p',null,copy));
  for(const [name,url] of [['Air-quality model','https://open-meteo.com/en/docs/air-quality-api'],['Weather profiles','https://open-meteo.com/en/docs/gfs-api'],['Temperature inversions','https://www.weather.gov/lmk/inversion']]){
    const a=element('a',null,name);a.href=url;a.target='_blank';a.rel='noreferrer';details.append(a,document.createTextNode(' · '));
  }
  pane.append(details);
  return ()=>{svg.onclick=null;slider.oninput=null};
}
