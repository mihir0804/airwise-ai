import test from 'node:test';
import assert from 'node:assert/strict';
import {cpcbIndex,usPm25Index,aqiCategory} from '../public/science.js';
import {fetchEnvironment,geocode} from '../public/environment-data.js';
import {createCache,handleApi} from '../api.mjs';
const hours=Array.from({length:48},(_,i)=>({time:3600*(i+1),pm25:30,pm10:50,no2:40}));
test('EPA PM2.5 24-hour breakpoint rounding and truncation',()=>{
  for(const [x,y] of [[0,0],[9.09,50],[9.1,51],[35.4,100],[35.5,101],[225.4,300],[325.4,500],[350,null],[null,null],[-1,null]])assert.equal(usPm25Index(x),y);
});
test('CPCB 24-hour mean at published 45 µg/m³ example',()=>{
  const r=cpcbIndex(hours.map(row=>({...row,pm25:45})),hours.at(-1).time);
  assert.equal(r.value,75);assert.equal(r.dominant,'pm25');assert.equal(r.category,'Satisfactory');
});
test('CPCB insufficient coverage, missing PM, open bands and duplicate hours',()=>{
  assert.equal(cpcbIndex(hours.slice(-15),hours.at(-1).time).value,null);
  assert.equal(cpcbIndex(hours.slice(-16),hours.at(-1).time).value,50);
  assert.equal(cpcbIndex(Array(24).fill(hours[0]),hours[0].time).value,null);
  assert.equal(cpcbIndex(hours.map(({time})=>({time,no2:10,co:200,so2:3})),hours.at(-1).time).value,null);
  assert.equal(cpcbIndex(hours.map(r=>({...r,pm25:300})),hours.at(-1).time).value,null);
});
test('CPCB only preceding hours are used, CO converts from µg/m³ to mg/m³',()=>{
  const r=cpcbIndex(hours.map((r,i)=>({...r,co:i<=23?2000:34000})),hours[23].time);
  assert.equal(r.value,100);assert.equal(r.dominant,'co');assert.equal(r.means.co,2);
  assert.equal(aqiCategory(125,'us'),'Unhealthy for sensitive groups');assert.equal(aqiCategory(125,'CPCB'),'Moderately polluted');
});
test('Cache coalesces in-flight requests, expires, serves stale then recovers',async()=>{
  let clock=0,loads=0;const cache=createCache(4,()=>clock);
  const load=async()=>{loads++;return {id:loads,warnings:[]};};
  const [a,b]=await Promise.all([cache('x',4,load),cache('x',4,load)]);assert.deepEqual(a,b);assert.equal(loads,1);
  clock=3;assert.deepEqual(a,await cache('x',4,load));clock=8;
  assert.equal((await cache('x',4,async()=>{throw Error();},true)).stale,true);
  assert.equal((await cache('x',4,load)).id,2);
});
const fetcher=async url=>{
  const air=url.host.startsWith('air-quality');
  const fields=air?['pm2_5','pm10','nitrogen_dioxide','us_aqi']:['temperature_2m','wind_speed_10m'];
  const unitList=air?['μg/m³','μg/m³','μg/m³','USAQI']:['°C','km/h'];
  return Response.json({timezone:'Asia/Kolkata',hourly:{time:hours.map(r=>r.time),...Object.fromEntries(fields.map(k=>[k,hours.map(()=>20)]))},hourly_units:Object.fromEntries(fields.map((k,i)=>[k,unitList[i]]))});
};
test('Time-joins separate providers, preserves nulls, units and timestamp',async()=>{
  const result=await fetchEnvironment(19,73,{fetcher,at:hours[23].time*1000});
  assert.equal(result.now.temp,20);assert.equal(result.now.pm25,20);assert.equal(result.now.o3,null);
  assert.equal(result.hours.length,24);assert.equal(result.now.time,hours[23].time);assert.equal(result.timezone,'Asia/Kolkata');assert.equal(result.providers.weather,'available');
});
test('Weather outage preserves validated pollutant data',async()=>{
  const result=await fetchEnvironment(19,73,{at:hours[23].time*1000,fetcher:url=>url.host.startsWith('air-')?fetcher(url):Promise.resolve(new Response('',{status:429}))});
  assert.equal(result.now.temp,null);assert.equal(result.now.pm25,20);assert.equal(result.providers.weather,'unavailable');
});
test('Entirely invalid results fail honestly',async()=>{
  await assert.rejects(fetchEnvironment(19,73,{fetcher:async()=>Response.json({})}),/providers are unavailable/);
  await assert.rejects(geocode('Paris',async()=>Response.json({results:'broken'})),/Invalid geocoding/);
});
test('Geocoding validates coordinates and preserves administrative disambiguation',async()=>{
  const result=await geocode('Pune',async()=>Response.json({results:[{name:'Pune',latitude:18.5,longitude:73.8,admin1:'Maharashtra',country:'India'},{name:'Bad',latitude:null,longitude:12}]}));
  assert.equal(result.length,1);assert.equal(result[0].region,'Maharashtra');
});
test('API validates configuration, method, coordinates and POST boundaries',async()=>{
  const req=(path,init)=>handleApi(new Request('https://airwise.example/api/'+path,init),{});
  assert.equal((await(await req('health')).json()).geminiConfigured,false);
  assert.equal((await req('environment?lat=&lon=0')).status,400);
  assert.equal((await req('search?q=a')).status,400);
  assert.equal((await req('ask')).status,405);
  assert.equal((await req('ask',{method:'POST',headers:{origin:'https://other.example'},body:'{}'})).status,403);
  assert.equal((await req('ask',{method:'POST',body:'text'})).status,415);
  assert.equal((await req('ask',{method:'POST',headers:{'content-type':'application/json'},body:'x'.repeat(17000)})).status,413);
});
test('A fresh upstream forecast grounds local, Gemini, and invalid-key answers',async()=>{
  const original=globalThis.fetch;
  const base=Math.floor(Date.now()/3600000)*3600-86400;
  const at=Array.from({length:72},(_,i)=>base+i*3600);
  let geminiOutcome='ok',geminiPayload;
  globalThis.fetch=async(url,opts)=>{
    if(String(url).includes('generativelanguage.googleapis.com')){
      if(geminiOutcome==='error')return new Response('',{status:403});
      geminiPayload=JSON.parse(opts.body);
      return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({answer:'Model-backed test response.'})}]}}]});
    }
    const doc=await(await fetcher(url)).json();
    doc.hourly.time=at;
    for(const key of Object.keys(doc.hourly).filter(k=>k!=='time'))doc.hourly[key]=at.map(()=>25);
    return Response.json(doc);
  };
  try{
    const q={city:{lat:18.52,lon:73.85,name:'Pune'},question:'When can I walk outdoors?',standard:'IN'};
    const send=async(env={})=>(await handleApi(new Request('https://airwise.example/api/ask',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(q)}),env)).json();
    const local=await send();assert.equal(local.mode,'local');assert.match(local.answer,/Pune/);assert.match(local.answer,/CPCB/);assert.match(local.answer,/25 µg\/m³/);
    const env={GEMINI_API_KEY:'test-only',GEMINI_MODEL:'test-only'};
    const generative=await send(env);assert.equal(generative.mode,'gemini');assert.equal(generative.answer,'Model-backed test response.');
    const context=JSON.parse(geminiPayload.contents[0].parts[0].text).context;
    assert.equal(context.current.pm25,25);assert.equal(context.hours.length,24);assert.equal(context.standard,'IN');
    geminiOutcome='error';const fallback=await send(env);assert.equal(fallback.mode,'local');assert.match(fallback.notice,/temporarily unavailable/);assert.equal(fallback.sourceTime,local.sourceTime);
  }finally{globalThis.fetch=original;}
});
