import test from 'node:test'
import assert from 'node:assert/strict'
import {rankHours,indoorScenario,inhaledMass,travelFootprint,alignedHour,calendarEvent} from '../public/decisions.mjs'
const complete={pm25:10,temp:22,wind:0,precipitation:0,uv:0}
test('ranks genuine future hours and preserves missing-data coverage',()=>{
 const rows=rankHours([{time:0,...complete},{time:3600,...complete},{time:7200,pm25:10},{time:10800,pm25:null},{time:90000,...complete}],{now:1})
 assert.deepEqual(rows.map(h=>[h.time,h.coverage]),[[3600,5],[7200,1]])
})
test('uses local clock for activity timing and ignores invalid PM2.5',()=>{
 const h=Date.parse('2026-11-18T01:00:00Z')/1000
 assert.equal(rankHours([{...complete,time:h},{...complete,time:h+36000},{...complete,pm25:-1,time:h+3600}],{now:h,zone:'Asia/Kolkata',period:'morning'})[0].time,h)
 assert.equal(rankHours([{time:h,pm25:null}],{now:h}).length,0)
})
test('room calculations respond to area units, ceiling height and filtration',()=>{
 const inputs={area:20,height:3,cadr:120,target:5,exchange:1,penetration:.5,source:0,outdoor:30}
 const result=indoorScenario(inputs)
 assert.deepEqual(result,{volume:60,required:300,filter:2,withFilter:5,withoutFilter:15})
 assert.equal(indoorScenario({...inputs,height:4}).required,400)
 assert.ok(Math.abs(indoorScenario({...inputs,unit:'ft²',area:20/.09290304}).volume-60)<1e-10)
 assert.equal(indoorScenario({...inputs,outdoor:null}).withFilter,null)
 assert.equal(indoorScenario({...inputs,exchange:0,cadr:0}).withFilter,null)
 assert.equal(indoorScenario({...inputs,height:0}),null)
})
test('inhaled exposure and transport emissions are distinct unit-correct estimates',()=>{
 assert.equal(inhaledMass(30,30,.6,.5),4.5)
 assert.equal(inhaledMass(null,30,.6,.5),null)
 assert.equal(inhaledMass(30,30,.6,1.1),null)
 assert.deepEqual(travelFootprint({km:12,occupants:2,co2:.2,nox:.06}),{co2:1.2000000000000002,nox:.36})
 assert.equal(travelFootprint({km:12,occupants:0,co2:.2,nox:.06}),null)
})
test('city comparisons use only exact shared timestamps with finite values',()=>{
 const a={now:{time:7200,pm25:30},hours:[{time:3600,pm25:20}]},b={now:{time:3600,pm25:0},hours:[]}
 assert.deepEqual(alignedHour([a,b],'pm25'),{time:3600,values:[20,0]})
 assert.equal(alignedHour([a,{...b,now:{time:3601,pm25:4}}],'pm25'),null)
})
test('calendar export uses UTC, one-hour duration, and escapes user location text',()=>{
 const text=calendarEvent(3600,'Walk in A,B;C\nNext')
 assert.match(text,/DTSTART:19700101T010000Z\r\nDTEND:19700101T020000Z/)
 assert.ok(text.includes('SUMMARY:Walk in A\\,B\\;C Next'))
})
test('planner distinguishes two severe particle forecasts above 100 µg/m³',()=>{
 const hours=[{...complete,time:3600,pm25:400},{...complete,time:7200,pm25:150}]
 assert.equal(rankHours(hours,{now:0})[0].time,7200)
})
