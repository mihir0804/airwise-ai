import test from 'node:test';
import assert from 'node:assert/strict';
import {flowGrid,flowRecords} from '../geo/weather-flow.mjs';
const location={lat:19,lon:72};
const time=1795250700;
function row(fields,units,loc=location){return {latitude:loc.lat,longitude:loc.lon,current:{time,...fields},current_units:units}}
test('wind bearing reverses meteorological from direction and preserves zero',()=>{
  const r=row({wind_speed_10m:0,wind_direction_10m:270},{wind_speed_10m:'km/h',wind_direction_10m:'°'});
  assert.deepEqual(flowRecords(r,[location],'wind').map(p=>[p.speed,p.bearing]),[[0,90]]);
  r.current_units.wind_speed_10m='mph';
  assert.deepEqual(flowRecords(r,[location],'wind'),[]);
});
test('cloud layer uses pressure-level wind and requires actual coverage',()=>{
  const r=row({cloud_cover_low:45,wind_speed_850hPa:22,wind_direction_850hPa:90},{cloud_cover_low:'%',wind_speed_850hPa:'km/h',wind_direction_850hPa:'°'});
  assert.equal(flowRecords(r,[location],'cloud')[0].bearing,270);
  r.current.cloud_cover_low=null;
  assert.deepEqual(flowRecords(r,[location],'cloud'),[]);
});
test('current direction is already a toward bearing, and inland cells are rejected',()=>{
  const r=row({ocean_current_velocity:1,ocean_current_direction:220},{ocean_current_velocity:'km/h',ocean_current_direction:'°'});
  assert.equal(flowRecords(r,[location],'water')[0].bearing,220);
  const inland={lat:19,lon:75};
  assert.deepEqual(flowRecords({...r,longitude:75},[inland],'water'),[]);
});
test('sampling grid wraps longitude and narrows as the viewer descends',()=>{
  const world=flowGrid(0,179.99,2),local=flowGrid(0,179.99,16);
  assert.equal(local.length,15);
  assert.ok(world.some(p=>p.lon<0));
  assert.ok(Math.max(...local.map(p=>Math.abs(p.lat)))<.02);
});

test('temperature preserves sub-zero values and rejects a missing unit',()=>{
  const r=row({temperature_2m:-12.4},{temperature_2m:'°C'});
  assert.equal(flowRecords(r,[location],'temperature')[0].values.temperature_2m,-12.4);
  r.current_units.temperature_2m='°F';
  assert.deepEqual(flowRecords(r,[location],'temperature'),[]);
});
test('vector interpolation crosses north smoothly and stops beyond sampled coverage',async()=>{
  const {interpolatedFlow}=await import('../public/earth/weather-flow.js');
  const samples=[-.1,.1].map((n,i)=>({p:{x:i*10,y:0},angle:-Math.PI/2+n,sample:{speed:30}}));
  const v=interpolatedFlow(samples,5,0,20);
  assert.ok(Math.abs(v[0])<.001&&v[1]<-29);
  assert.equal(interpolatedFlow(samples,60,0,20),null);
});
test('pollution colours match category edges and distinguish missing readings',async()=>{
  const {pollutionColor}=await import('../public/earth/weather-flow.js');
  assert.notEqual(pollutionColor(null),pollutionColor(0));
  for(const edge of [50,100,150,200,300])assert.notEqual(pollutionColor(edge),pollutionColor(edge+1));
  const value=row({us_aqi:155,pm2_5:26},{us_aqi:'USAQI',pm2_5:'μg/m³'});
  const sample=flowRecords(value,[location],'air')[0];
  assert.equal(sample.values.us_aqi,155);
  assert.equal(sample.values.pm2_5,26);
  assert.equal(sample.values.pm10,null);
});
