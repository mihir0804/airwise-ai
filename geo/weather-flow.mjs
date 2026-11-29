import {parseFlow,readWeatherFlow} from '../public/weather-data.js';
import {hierarchyFromBoundaries} from './hierarchy.mjs';

const isLand=(lat,lon)=>!!hierarchyFromBoundaries(lat,lon).country;
export function flowRecords(payload,locations,kind){
  return parseFlow(payload,locations,kind,isLand);
}
export function fetchWeatherFlow(lat,lon,zoom,kind,key,fetcher=fetch){
  return readWeatherFlow(lat,lon,zoom,kind,key,fetcher,isLand);
}
export {flowGrid} from '../public/weather-data.js';
