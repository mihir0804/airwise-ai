import test from 'node:test';
import assert from 'node:assert/strict';
import {vectorShear,smogOutlook} from '../public/smog.js';
import {fetchEnvironment} from '../public/environment-data.js';

const start=360000;
const hour=(lead,patch={})=>({time:start+3600*lead,pm25:20,profileWind:4,wind:12,mixingHeight:250,surfaceTemp:-4,temp80:-2,profileDirection:0,wind80:4,direction80:180,...patch});
test('Outlook thresholds use concentrations, mixing evidence and a timestamp-aligned six-hour rise',()=>{
 const r=smogOutlook({now:{time:start},outlook:[hour(0),hour(6,{pm25:38}),hour(7,{pm25:42}),hour(12,{pm25:80,profileWind:18})]});
 assert.equal(r.length,72);assert.equal(r[6].flag,'Accumulation watch');assert.equal(r[6].delta,18);assert.equal(r[6].inversion,2);
 assert.equal(r[7].delta,null);assert.equal(r[7].flag,'Stagnation watch');assert.equal(r[12].flag,'No flag');
 assert.equal(r[1].flag,'Incomplete');assert.equal(r[1].inversion,null);
});
test('A missing profile permits only possible stagnation; missing PM2.5 disables flags',()=>{
 const [a,b]=smogOutlook({now:{time:start},outlook:[hour(0,{pm25:60,mixingHeight:null,temp80:null}),hour(1,{pm25:null})]});
 assert.equal(a.flag,'Possible stagnation');assert.equal(b.flag,'Incomplete');assert.deepEqual(smogOutlook(null),[]);
});
test('Vector shear retains directional changes and handles North wrap-around',()=>{
 assert.equal(vectorShear(12,0,12,360),0);assert.ok(Math.abs(vectorShear(12,0,12,180)-24/(3.6*70))<1e-10);
 assert.equal(vectorShear(null,null,3,180),null);
});
test('Long-range adapter extends coverage while keeping 24-hour consumers stable',async()=>{
 const stamps=Array.from({length:100},(_,i)=>start+(i-8)*3600);
 const responses=async url=>{
   const profile=url.pathname==='/v1/gfs',air=url.hostname.startsWith('air-');
   assert.equal(url.searchParams.get('forecast_days'),'4');
   const fields=profile?{temperature_2m:['°C',-4],temperature_80m:['°C',-2],boundary_layer_height:['m',250],wind_speed_10m:['km/h',5]}:air?{pm2_5:['µg/m³',40]}:{temperature_2m:['°C',-3]};
   return Response.json({timezone:'UTC',hourly:{time:stamps,...Object.fromEntries(Object.entries(fields).map(([k,[,v]])=>[k,stamps.map(()=>v)]))},hourly_units:Object.fromEntries(Object.entries(fields).map(([k,[u]])=>[k,u]))});
 };
 const data=await fetchEnvironment(19,73,{fetcher:responses,at:start*1000});
 assert.equal(data.hours.length,24);assert.equal(data.outlook.length,72);assert.equal(data.outlook[71].temp80,-2);assert.equal(data.outlook[0].pm25SixHoursEarlier,40);
 assert.equal(smogOutlook(data)[0].flag,'Stagnation watch');
});
