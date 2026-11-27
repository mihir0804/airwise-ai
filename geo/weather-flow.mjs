import {providerJson,validCoordinates} from '../public/environment-data.js';
import {hierarchyFromBoundaries} from './hierarchy.mjs';

const surfaceVariables=['wind_speed_10m','wind_direction_10m','wind_gusts_10m','cloud_cover','precipitation'];
const cloudVariables=['cloud_cover_low','wind_speed_850hPa','wind_direction_850hPa'];
const temperatureVariables=['temperature_2m'];
const pollutionVariables=['us_aqi','pm2_5','pm10','nitrogen_dioxide','ozone','sulphur_dioxide','carbon_monoxide'];
const flowVariables={air:pollutionVariables,wind:surfaceVariables,cloud:cloudVariables,water:null,temperature:temperatureVariables};
const marineVariables=['ocean_current_velocity','ocean_current_direction','wave_height','wave_direction','sea_surface_temperature'];
const flowClamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const flowLongitude=x=>(x+540)%360-180;

export function flowGrid(lat,lon,zoom){
  const step=flowClamp(24/2**(zoom-3),.007,37);
  const lngStep=step/Math.max(.35,Math.cos(lat*Math.PI/180));
  const locations=new Map();
  for(let row=-1;row<=1;row++)for(let col=-2;col<=2;col++){
    const y=Number(flowClamp(lat+step*row,-85,85).toFixed(3)),x=Number(flowLongitude(lon+lngStep*col).toFixed(3));
    locations.set(y+','+x,{lat:y,lon:x});
  }
  return [...locations.values()];
}

export function flowRecords(payload,locations,kind){
  const rows=Array.isArray(payload)?payload:[payload];
  const fields=flowVariables[kind]??marineVariables;
  const expected={us_aqi:'index',...Object.fromEntries(pollutionVariables.slice(1).map(field=>[field,'µg/m³'])),temperature_2m:'°C',wind_speed_10m:'km/h',wind_direction_10m:'°',wind_gusts_10m:'km/h',cloud_cover:'%',precipitation:'mm',cloud_cover_low:'%',wind_speed_850hPa:'km/h',wind_direction_850hPa:'°',ocean_current_velocity:'km/h',ocean_current_direction:'°',wave_height:'m',wave_direction:'°',sea_surface_temperature:'°C'};
  return rows.flatMap((row,i)=>{
    const anchor=locations[i],current=row?.current,time=current?.time;
    if(!anchor||!validCoordinates(row?.latitude,row?.longitude)||!Number.isInteger(time))return [];
    if(kind==='water'){
      const separation=Math.hypot(row.latitude-anchor.lat,flowLongitude(row.longitude-anchor.lon)*Math.cos(anchor.lat*Math.PI/180));
      if(separation>.45||hierarchyFromBoundaries(row.latitude,row.longitude).country)return [];
    }
    const values=Object.fromEntries(fields.map(key=>{
      const raw=current[key],unit=expected[key],direction=key.includes('direction');
      const usable=(key==='us_aqi'?['index','USAQI','US AQI'].includes(row.current_units?.[key]):String(row.current_units?.[key]).replace('μ','µ')===unit)&&Number.isFinite(raw)&&(raw>=0||unit==='°C')&&(!direction||raw<=360)&&(unit!=='%'||raw<=100);
      return [key,usable?raw:null];
    }));
    if(kind==='air'){
      return Object.values(values).some(Number.isFinite)?[{...anchor,grid:{lat:row.latitude,lon:row.longitude},time,values}]:[];
    }
    if(kind==='temperature'){
      return values.temperature_2m===null?[]:[{...anchor,grid:{lat:row.latitude,lon:row.longitude},time,values}];
    }
    const [speed,direction]=kind==='wind'?surfaceVariables:kind==='cloud'?cloudVariables.slice(1):marineVariables;
    if(values[speed]===null||values[direction]===null||(kind==='cloud'&&values.cloud_cover_low===null))return [];
    const location=kind==='water'?{lat:row.latitude,lon:row.longitude}:anchor;
    return [{...location,grid:{lat:row.latitude,lon:row.longitude},time,speed:values[speed],bearing:(values[direction]+(kind==='water'?0:180))%360,values}];
  });
}

export async function fetchWeatherFlow(lat,lon,zoom,kind,key,fetcher=fetch){
  let locations=kind==='air'&&zoom>=9?[{lat,lon}]:flowGrid(lat,lon,zoom);
  if(kind==='water')locations=locations.filter(p=>!hierarchyFromBoundaries(p.lat,p.lon).country);
  if(!locations.length)return {points:[],kind};
  const host=kind==='water'?'marine-api.open-meteo.com':kind==='air'?'air-quality-api.open-meteo.com':'api.open-meteo.com';
  const path=kind==='water'?'marine':kind==='air'?'air-quality':kind==='cloud'?'gfs':'forecast';
  const url=new URL('https://'+(key?'customer-':'')+host+'/v1/'+path);
  const fields=flowVariables[kind]??marineVariables;
  url.search=new URLSearchParams({latitude:locations.map(p=>p.lat).join(','),longitude:locations.map(p=>p.lon).join(','),current:fields.join(','),timeformat:'unixtime'});
  if(key)url.searchParams.set('apikey',key);
  if(kind==='water')url.searchParams.set('cell_selection','sea');
  else if(kind!=='air')url.searchParams.set('cell_selection','nearest');
  return {kind,points:flowRecords(await providerJson(url,(resource)=>fetcher(resource,{signal:AbortSignal.timeout(6500)})),locations,kind)};
}
