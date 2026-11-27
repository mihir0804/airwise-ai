import {inhaledMass} from './decisions.mjs';

const available=n=>Number.isFinite(n)&&n>=0;
const percent=n=>available(n)&&n<=100;
const format=n=>Number.isFinite(n)?n.toLocaleString('en-IN',{maximumFractionDigits:2}):'Unavailable';
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const local=(t,zone)=>new Intl.DateTimeFormat('en-IN',{timeZone:zone,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t*1000);
const numeric=(name,label,value,min,max)=>`<label>${label}<input type="number" name="${name}" value="${value}" min="${min}" max="${max}" step="any" required></label>`;
const select=(name,label,opts)=>`<label>${label}<select name="${name}">${opts.map(([v,t])=>`<option value="${safe(v)}">${safe(t)}</option>`).join('')}</select></label>`;
const panel=(title,body)=>`<section class="aw-pane"><h2>${title}</h2>${body}</section>`;
const explanation=s=>`<details><summary>Assumptions and sources</summary><p>${s}</p></details>`;
const massLabel=x=>Number.isFinite(x)?format(x)+' µg':'Unavailable';
const chosen=(form,k)=>form.elements.namedItem(k);
const read=(form,k)=>chosen(form,k).valueAsNumber;
const blank=msg=>`<p class="aw-small aw-space">${safe(msg)}</p>`;

// Integrate concentration across every intersecting forecast bin. A gap invalidates only that pollutant.
export function intervalMass(rows,start,minutes,litresPerMinute,factor=1){
  if(!Number.isFinite(start)||!available(minutes)||!available(litresPerMinute)||!available(factor))return null;
  const end=start+minutes*60, result={pm25:0,no2:0};
  if(minutes===0)return result;
  let cursor=start;
  for(const row of rows){
    if(!Number.isFinite(row.time)||row.time+3600<=cursor)continue;
    if(row.time>cursor||cursor>=end)break;
    const next=Math.min(end,row.time+3600),duration=(next-cursor)/60;
    for(const key of ['pm25','no2']){
      if(!available(row[key])||result[key]===null){result[key]=null;continue}
      result[key]+=inhaledMass(row[key],duration,litresPerMinute*.06)*(key==='pm25'?factor:1);
    }
    cursor=next;
  }
  return cursor>=end?result:{pm25:null,no2:null};
}
export function workoutWindows(rows,{cardioMinutes,strengthMinutes,cardioRate,strengthRate,inside,particlePercent},start=Date.now()/1000){
  if(![cardioMinutes,strengthMinutes,cardioRate,strengthRate].every(available)||cardioMinutes+strengthMinutes<=0||!percent(particlePercent))return [];
  return rows.filter(h=>h.time>=start&&h.time<start+86400).map(h=>{
    const a=intervalMass(rows,h.time,cardioMinutes,cardioRate,inside?particlePercent/100:1);
    const b=intervalMass(rows,h.time+cardioMinutes*60,strengthMinutes,strengthRate,inside?particlePercent/100:1);
    const pm25=a.pm25!==null&&b.pm25!==null?a.pm25+b.pm25:null;
    const no2=inside||a.no2===null||b.no2===null?null:a.no2+b.no2;
    return {time:h.time,pm25,no2,cardio:a.pm25,strength:b.pm25};
  });
}
function table(head,body){return `<div class="aw-scroll"><table><thead><tr>${head.map(x=>'<th scope="col">'+x+'</th>').join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div>`}
export function mountWorkout(root,ctx){
  root.classList.add('aw-module');const rows=ctx.data?.hours||[],zone=ctx.data?.timezone||'UTC';
  root.innerHTML=panel('Workout respiratory load',`<p class="aw-subline">Compare a cardio block followed by strength work in ${safe(ctx.city.name)}. Adjust breathing rates and duration for the session you want to model.</p><form><div class="aw-fields">${select('location','Workout location',[['out','Outdoor'],['in','Indoor with particle filtration']])}${select('goal','Rank by lowest estimated mass',[['pm25','PM2.5'],['no2','NO₂']])}${numeric('cardio','Treadmill or cycling (min)',30,0,240)}${numeric('strength','Strength block (min)',20,0,240)}${numeric('cardioRate','Cardio breathing (L/min)',40,1,250)}${numeric('strengthRate','Strength breathing (L/min)',20,1,250)}${numeric('ratio','Assumed indoor PM2.5 (% of outdoors)',50,0,100)}${numeric('target','Personal comparison target (µg PM2.5 per session)',25,.01,10000)}</div></form><div data-output aria-live="polite"></div>${explanation('Each block integrates hourly model concentration × breathing rate × time. Breathing rates, the indoor particle fraction and the comparison target are editable scenario inputs. The target has no clinical or regulatory meaning. A HEPA model requires a room-specific concentration estimate or measurement; particle filtration alone cannot establish indoor NO₂. The estimated inhaled mass is distinct from deposited dose. <a href="https://www.epa.gov/expobox/exposure-factors-handbook-chapter-6" target="_blank" rel="noreferrer">EPA inhalation factors ↗</a>')}`);
  const form=root.querySelector('form'),out=root.querySelector('[data-output]');
  function draw(){
    const inside=chosen(form,'location').value==='in',goal=chosen(form,'goal');
    chosen(form,'ratio').disabled=!inside;
    goal.querySelector('[value="no2"]').disabled=inside;if(inside)goal.value='pm25';
    if(!form.checkValidity()){out.innerHTML=blank('Enter a valid duration, breathing rate and comparison target.');return}
    const cfg={cardioMinutes:read(form,'cardio'),strengthMinutes:read(form,'strength'),cardioRate:read(form,'cardioRate'),strengthRate:read(form,'strengthRate'),inside,particlePercent:read(form,'ratio')};
    const key=goal.value,target=read(form,'target');
    const windows=workoutWindows(rows,cfg).filter(x=>available(x[key])).sort((a,b)=>a[key]-b[key]||a.time-b.time);
    if(!windows.length){out.innerHTML=blank('No complete future forecast window is available for these inputs. A session needs positive duration and pollutant coverage for every hour it overlaps.');return}
    const best=windows[0],outdoor=intervalMass(rows,best.time,cfg.cardioMinutes,cfg.cardioRate).pm25,second=intervalMass(rows,best.time+cfg.cardioMinutes*60,cfg.strengthMinutes,cfg.strengthRate).pm25;
    const total=available(outdoor)&&available(second)?outdoor+second:null;
    const limit=available(total)&&total>0?Math.min(100,100*target/total):null;
    out.innerHTML=`<h3 class="aw-space">Lowest modelled ${key==='no2'?'NO₂':'PM2.5'} session</h3><div class="aw-readout">${massLabel(best[key])}</div><p>${safe(local(best.time,zone))} – ${safe(local(best.time+60*(cfg.cardioMinutes+cfg.strengthMinutes),zone))} · ${safe(zone)}</p><p class="aw-small">PM2.5 by block · cardio ${massLabel(best.cardio)} · strength ${massLabel(best.strength)}. ${limit===null?'':`To stay within your entered PM2.5 target at this time, indoor concentration must average at most ${format(limit)}% of the modelled outdoor level, assuming the same proportional reduction in each hour.`}</p>`+
    table(['Candidate start','PM2.5 inhaled','NO₂ inhaled'],windows.slice(0,5).map(x=>`<tr><td>${safe(local(x.time,zone))}</td><td>${massLabel(x.pm25)}</td><td>${massLabel(x.no2)}</td></tr>`))+`<p class="aw-small">Open-Meteo model for ${safe(ctx.city.name)} · ${safe(ctx.data?.fetchedAt||'retrieval time unavailable')}. Ranking covers ${windows.length} eligible hourly starts. Indoor NO₂ requires a separate indoor measurement or model.</p>`;
  }
  form.oninput=draw;draw();return ()=>{form.oninput=null};
}
const station=(name,lat,lon)=>({name,lat,lon});
const kalyan=station('Kalyan Junction',19.23582,73.13081),dombivli=station('Dombivli',19.218433,73.086718),thane=station('Thane',19.18611,72.97583),airoli=station('Airoli',19.1586,72.9994);
const corridors=[[kalyan,dombivli,thane],[dombivli,thane,airoli],[kalyan,dombivli,thane,airoli]];
const modes=['AC local train','Open-window suburban train','Two-wheeler','Auto-rickshaw','Recirculated-air cab'];
export function corridorMass(series,start,minutes,breathing,particlePercent,maskReduction){
  if(!series.length||!available(minutes)||minutes===0||!available(breathing)||!available(particlePercent)||!percent(maskReduction))return null;
  const result={pm25:0,no2:0},per=minutes/series.length;
  for(const [i,rows] of series.entries()){
    const part=intervalMass(rows,start+i*per*60,per,breathing,particlePercent/100*(1-maskReduction/100));
    for(const key of ['pm25','no2'])result[key]=result[key]===null||part[key]===null?null:result[key]+part[key];
  }
  return result;
}
export function mountCommute(root,ctx){
  root.classList.add('aw-module');
  const labels=corridors.map((points,i)=>[i,points[0].name+' → '+points.at(-1).name]);
  root.innerHTML=panel('MMR commute corridor',`<p class="aw-subline">Compare five transport scenarios against the same departure and outdoor model route. Enter trip observations to distinguish vehicle interiors.</p><form><div class="aw-fields">${select('route','Corridor',labels)}${select('departure','Departure · India time',[['','Load corridor first']])}${numeric('breathing','Breathing rate (L/min)',12,1,250)}</div><div class="aw-scroll"><table><thead><tr><th>Mode</th><th>Trip minutes</th><th>Inside / outdoor PM2.5 (%)</th><th>Effective mask reduction (%)</th></tr></thead><tbody>${modes.map((m,i)=>`<tr><th scope="row">${m}</th>${[['duration',45,1,360],['fraction',100,0,500],['mask',0,0,100]].map(([k,v,lo,hi])=>`<td><input type="number" name="${k+i}" aria-label="${m} ${k}" min="${lo}" max="${hi}" value="${v}" step="any" required></td>`).join('')}</tr>`).join('')}</tbody></table></div></form><button class="aw-primary" type="button" data-fetch>Load corridor forecast</button><div data-output aria-live="polite"></div>${explanation('The model divides trip time equally between station-area sample points and integrates overlapping hourly bins along the route. The points approximate a corridor for both road and rail travel. Individual roads, cabins and train carriages can differ substantially. Default particle fractions are neutral across modes until you enter observed or scenario-specific values. A mask reduction represents your assumed effective reduction including fit and leakage; N95/FFP2 designations alone do not determine it. The estimate applies no mask protection to NO₂. <a href="https://www.cdc.gov/niosh/ppe/respirators/ffr.html" target="_blank" rel="noreferrer">NIOSH particulate respirators ↗</a> · <a href="https://rb.indianrailways.gov.in/uploads/directorate/civil_engg/pdf/2022/CR%20CSTM%20Mumbai%20Divn%20Map%202022.pdf" target="_blank" rel="noreferrer">Central Railway route map ↗</a>')}`);
  const form=root.querySelector('form'),out=root.querySelector('[data-output]'),refresh=root.querySelector('[data-fetch]'),departure=chosen(form,'departure');
  let series=[],points=[],retrieved=[],version=0;
  function draw(){
    if(!series.length){out.innerHTML=blank('Load the selected corridor to retrieve aligned hourly forecasts.');return}
    if(!form.checkValidity()){out.innerHTML=blank('Enter valid trip and exposure assumptions for every mode.');return}
    const start=Number(departure.value);
    if(!start){out.innerHTML=blank('No shared future departure hour exists across the selected model samples.');return}
    const masses=modes.map((mode,i)=>[mode,corridorMass(series,start,read(form,'duration'+i),read(form,'breathing'),read(form,'fraction'+i),read(form,'mask'+i))]);
    out.innerHTML=`<h3 class="aw-space">Estimated inhaled mass · ${safe(local(start,'Asia/Kolkata'))} IST</h3>`+table(['Mode','Trip PM2.5','Ambient NO₂ scenario¹'],masses.map(([mode,x])=>`<tr><th scope="row">${mode}</th><td>${massLabel(x?.pm25)}</td><td>${massLabel(x?.no2)}</td></tr>`))+
    `<p class="aw-small">¹ NO₂ uses outdoor model concentrations throughout. Cabin NO₂ is unknown. Shared model grid cells can produce identical values at neighbouring stops. A missing forecast bin makes that pollutant unavailable.</p><details><summary>Corridor samples and timestamps</summary>${points.map((p,i)=>`<p>${safe(p.name)} · ${p.lat}°, ${p.lon}° · Open-Meteo CAMS · retrieved ${safe(retrieved[i]||'unknown')}</p>`).join('')}</details>`;
  }
  async function load(){
    const token=++version;points=corridors[Number(chosen(form,'route').value)];series=[];refresh.disabled=true;departure.replaceChildren();out.innerHTML=blank('Retrieving corridor forecasts…');
    try{
      const docs=await Promise.all(points.map(p=>ctx.getEnvironment(p)));if(token!==version)return;
      series=docs.map(d=>d.hours||[]);retrieved=docs.map(d=>d.fetchedAt);
      const now=Date.now()/1000;
      const times=series[0].map(x=>x.time).filter(t=>t>=now&&t<now+86400&&series.every(rows=>rows.some(h=>h.time===t)));
      for(const t of times)departure.add(new Option(local(t,'Asia/Kolkata'),String(t)));draw();
    }catch{if(token===version)out.innerHTML=blank('A corridor provider request failed. Retry when all sample points are available.')}
    finally{if(token===version)refresh.disabled=false}
  }
  refresh.onclick=load;form.oninput=e=>{if(e.target===chosen(form,'route')){++version;series=[];departure.replaceChildren();refresh.disabled=false;}draw()};draw();
  return ()=>{++version;form.oninput=null;refresh.onclick=null};
}
