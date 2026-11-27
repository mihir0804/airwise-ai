import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyBlocks} from '../public/decisions.mjs';
const start=Date.UTC(2026,10,18,0)/1000;
const row=(hour,pm25)=>({time:start+hour*3600,pm25,uv:0,temp:22,wind:0,precipitation:0});
test('Four local-time blocks avoid collisions and retain individual forecast inputs',()=>{
 const rows=[row(7,10),row(8,17),row(13,25),row(14,20),row(18,36),row(19,100)];
 const plan=dailyBlocks(rows,{now:start,zone:'UTC',exercise:'run'});
 assert.deepEqual(plan.map(b=>b.hour.time),[7,8,14,19].map(h=>start+h*3600));
 assert.equal(plan[0].activity,'run');assert.equal(plan[3].hour.coverage,5);
});
test('Timing follows the selected timezone and missing concentrations withhold the block',()=>{
 const plan=dailyBlocks([row(2,12),row(9,null)],{now:start,zone:'Asia/Kolkata'});
 assert.equal(plan[0].hour.time,start+7200);assert.ok(plan.slice(1).every(b=>b.hour===null));
});
