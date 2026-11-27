import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInspectorChecks} from '../public/assistant.js';

const nowHour=Math.floor(Date.now()/3600000)*3600;
function setup(overrides={}) {
  const env={now:{time:nowHour,pm25:19,temp:21,aqi:52},hours:[{time:nowHour,pm25:19,temp:21}],providers:{air:'available',weather:'available'},fetchedAt:new Date().toISOString(),...overrides.env};
  const ctx={city:{name:'Pune',lat:18.52,lon:73.86},data:env,...overrides.ctx};
  const calls=[];
  const request=async url=>{
    calls.push(url);
    if(url.includes('/health'))return {ok:true,geminiConfigured:false,cacheTtlSeconds:300,...overrides.health};
    if(url.includes('/search'))return overrides.geo??[{name:'Pune',lat:18.52,lon:73.86}];
    return env;
  };
  return {tasks:createInspectorChecks(ctx,{rendered:()=>true,request}),calls};
}
test('Inspector checks source, geocoding, actual scientific modules, planner and timestamp reuse',async()=>{
  const {tasks,calls}=setup();assert.equal(tasks.length,12);
  const results=await Promise.all(tasks.slice(0,10).map(f=>f()));
  assert.deepEqual(results.map(v=>v.status),Array(10).fill('Passed'));
  assert.equal(calls.filter(u=>u.includes('/environment')).length,2);
});
test('Unconfigured Gemini is identified separately from a health failure',async()=>{
  assert.equal((await setup().tasks[10]()).status,'Not configured');
  assert.equal((await setup({health:{ok:false}}).tasks[10]()).status,'Failed');
});
test('Null local data and expired cache checks skip; bad coordinates and missing weather fail',async()=>{
  const {tasks}=setup({ctx:{data:null},env:{stale:true,providers:{air:'available',weather:'unavailable'}},geo:[{name:'Pune',lat:null,lon:73}]});
  const results=await Promise.all([1,2,7,8].map(n=>tasks[n]()));
  assert.deepEqual(results.map(v=>v.status),['Failed','Failed','Skipped','Skipped']);
});
test('Inspector rejects missing and unordered hourly timestamps',async()=>{
  const {tasks}=setup({env:{hours:[{time:nowHour,pm25:null,temp:9},{time:nowHour-3600,pm25:0,temp:1}]}});
  assert.equal((await tasks[3]()).status,'Failed');
});
