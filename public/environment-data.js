import {cpcbIndex,usRollingIndex} from './science.js';
const airFields={pm25:'pm2_5',pm10:'pm10',aqi:'us_aqi',eaqi:'european_aqi',no2:'nitrogen_dioxide',so2:'sulphur_dioxide',co:'carbon_monoxide',o3:'ozone',uv:'uv_index'};
const weatherFields={temp:'temperature_2m',humidity:'relative_humidity_2m',wind:'wind_speed_10m',direction:'wind_direction_10m',weatherCode:'weather_code',precipitation:'precipitation'};
// Keep the vertical profile on one weather product. This prevents a temperature
// offset between two different forecast models from appearing as an inversion.
const profileFields={mixingHeight:'boundary_layer_height',surfaceTemp:'temperature_2m',temp80:'temperature_80m',profileWind:'wind_speed_10m',wind80:'wind_speed_80m',profileDirection:'wind_direction_10m',direction80:'wind_direction_80m'};
export const units={aqi:'US AQI',eaqi:'EU AQI',cpcb:'India AQI estimate',pm25:'µg/m³',pm10:'µg/m³',no2:'µg/m³',so2:'µg/m³',co:'µg/m³',o3:'µg/m³',temp:'°C',humidity:'%',wind:'km/h',direction:'°',uv:'UV index',precipitation:'mm',mixingHeight:'m',surfaceTemp:'°C',temp80:'°C',profileWind:'km/h',wind80:'km/h',profileDirection:'°',direction80:'°'};
export function validCoordinates(lat,lon){return Number.isFinite(lat)&&Math.abs(lat)<=90 && Number.isFinite(lon)&&Math.abs(lon)<=180;}
function validHourly(doc,fields) {
  const {hourly,hourly_units}=doc??{};
  if(!Array.isArray(hourly?.time) || !hourly.time.length || !hourly.time.every((time,i,a)=>Number.isInteger(time)&&time>0&&(!i||a[i-1]<time))) throw Error('Invalid provider timeline');
  if(!Object.values(fields).some(field=>Array.isArray(hourly[field])&&hourly[field].length===hourly.time.length)) throw Error('Missing provider variables');
  const rows=new Map();
  hourly.time.forEach((time,i)=>{
    const row={time};
    for(const [key,field] of Object.entries(fields)) {
      const x=hourly[field]?.[i];
      const expected=units[key];
      const actual=String(hourly_units?.[field]??'').replaceAll('μ','µ');
      const checkUnit=expected && !['aqi','eaqi','uv'].includes(key);
      const usable=Number.isFinite(x) && (['temp','surfaceTemp','temp80'].includes(key)||x>=0) && (!checkUnit||actual===expected)
        && (!['direction','profileDirection','direction80'].includes(key)||x<=360) && (key!=='humidity'||x<=100) && hourly[field].length===hourly.time.length;
      row[key]=usable?x:null;
    }
    rows.set(time,row);
  });
  return rows;
}
export async function providerJson(url,fetcher=fetch) {
  for(let i=0;i<2;i++){
    let response;
    try { response=await fetcher(url,{signal:AbortSignal.timeout(4000)}); }
    catch(error){if(i===1)throw error;}
    if(response?.ok) return response.json();
    if(response && (response.status===429 || response.status<500))throw Error('Provider HTTP '+response.status);
    if(i===1)throw Error('Provider unavailable');
    await new Promise(resolve=>setTimeout(resolve,150));
  }
}
export async function fetchEnvironment(lat,lon,{fetcher=fetch,at=Date.now(),apiKey}={}) {
  if(!validCoordinates(lat,lon))throw Error('Invalid coordinates');
  const urls=['https://air-quality-api.open-meteo.com/v1/air-quality','https://api.open-meteo.com/v1/forecast','https://api.open-meteo.com/v1/gfs'];
  const fields=[airFields,weatherFields,profileFields];
  const replies=await Promise.allSettled(urls.map(async (base,i)=>{
    const url=new URL(base);
    if(apiKey){url.hostname='customer-'+url.hostname;url.searchParams.set('apikey',apiKey);}
    for(const [k,v] of Object.entries({latitude:lat,longitude:lon,hourly:Object.values(fields[i]).join(','),timezone:'auto',timeformat:'unixtime',past_days:i===2?0:2,forecast_days:4}))url.searchParams.set(k,v);
    const doc=await providerJson(url,fetcher);
    const data=validHourly(doc,fields[i]);
    if(![...data.values()].some(r=>Object.keys(fields[i]).some(k=>Number.isFinite(r[k]))))throw Error('No usable provider values');
    return {data,timezone:doc.timezone,latitude:doc.latitude,longitude:doc.longitude};
  }));
  const [air,weather,profile]=replies.map(r=>r.status==='fulfilled'?r.value:null);
  if(!air&&!weather)throw Error('Air quality and weather providers are unavailable.');
  const times=[...new Set([...(air?.data.keys()??[]),...(weather?.data.keys()??[])])].sort((a,b)=>a-b);
  const blank=Object.fromEntries([...Object.keys(airFields),...Object.keys(weatherFields)].map(k=>[k,null]));
  const rows=times.map(time=>{
    const c=cpcbIndex(air?.data??[],time);
    return {...blank,...air?.data.get(time),...weather?.data.get(time),time,cpcb:c.value,cpcbDetails:c};
  });
  const epoch=at/1000;
  const now=rows.findLast(r=>r.time<=epoch && epoch-r.time<3600);
  if(!now)throw Error('Provider returned no model hour covering the current time.');
  now.usDetails=usRollingIndex(air?.data??[],now.time);
  const hours=rows.filter(r=>r.time>=now.time&&r.time<now.time+24*3600);
  const outlook=rows.filter(r=>r.time>=now.time&&r.time<now.time+72*3600).map(r=>({
    time:r.time,pm25:r.pm25,pm25SixHoursEarlier:air?.data.get(r.time-6*3600)?.pm25??null,wind:r.wind,temp:r.temp,humidity:r.humidity,...profile?.data.get(r.time)
  }));
  return {now,hours,outlook,timezone:air?.timezone??weather?.timezone??'UTC',units,lat,lon,fetchedAt:new Date(at).toISOString(),stale:false,
    providers:{air:air?'available':'unavailable',weather:weather?'available':'unavailable',profile:profile?'available':'unavailable'},warnings:[...(!air?['Air-quality provider unavailable.']:[]),...(!weather?['Weather provider unavailable.']:[])],
    attribution:'Open-Meteo · CAMS / Copernicus Atmosphere Monitoring Service',classification:'Modelled hourly conditions and forecast',
    grids:{air:air?{lat:air.latitude,lon:air.longitude}:null,weather:weather?{lat:weather.latitude,lon:weather.longitude}:null,profile:profile?{lat:profile.latitude,lon:profile.longitude}:null}};
}
export async function geocode(q,fetcher=fetch,apiKey) {
  const url=new URL('https://geocoding-api.open-meteo.com/v1/search');
  if(apiKey){url.hostname='customer-'+url.hostname;url.searchParams.set('apikey',apiKey);}
  url.searchParams.set('name',q);url.searchParams.set('count','8');url.searchParams.set('language','en');
  const doc=await providerJson(url,fetcher);
  if(!doc||typeof doc!=='object'||doc.error||('results'in doc&&!Array.isArray(doc.results)))throw Error('Invalid geocoding result.');
  return (doc.results??[]).filter(r=>validCoordinates(r.latitude,r.longitude)&&typeof r.name==='string').map(r=>({name:r.name,lat:r.latitude,lon:r.longitude,country:r.country??'',region:r.admin1??'',timezone:r.timezone??'UTC'}));
}
