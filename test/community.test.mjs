import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advisoryEvidence,composeAdvisory} from '../public/community.js';
const t=Date.parse('2026-11-19T00:00:00Z')/1000;
const at=(hr,pm25,aqi)=>({time:t+hr*3600,pm25,aqi});
const data={timezone:'Asia/Kolkata',now:at(0,22,74),hours:[at(-1,1,1),at(2,53,101),at(3,31,103),at(4,null,2),at(7,17,64),at(8,12,60),at(25,1,2)],fetchedAt:new Date(t*1000).toISOString()};
test('Kalyan school windows follow local time, exclude missing values and past hours',()=>{
 const evidence=advisoryEvidence(data,t);assert.equal(evidence.coverage,4);assert.equal(evidence.morning.time,t+3*3600);assert.equal(evidence.afternoon.pm25,12);
});
test('Default bilingual circular includes dated model inputs, morning alert and ventilation check',()=>{
 const text=composeAdvisory({city:{name:'Dombivli'},data,organization:'Public School',now:t});for(const pattern of [/सकाळचा परिपाठ/,/Morning assembly/,/Public School/,/31 µg\/m³/,/08:30/,/US AQI 103/,/4\/24/,/CAMS/,/Asia\/Kolkata/])assert.match(text,pattern);
});
test('Missing forecasts withhold scheduled advice and distinguish unavailable data from zero',()=>{
 const text=composeAdvisory({city:{name:'Kalyan'},data:null,now:t,languages:['hi','en'],audience:'society'});assert.match(text,/निवासियों/);assert.match(text,/An eligible future PM2.5 forecast is unavailable/);assert.doesNotMatch(text,/0 µg\/m³|undefined|NaN/);
});
test('Stale warning survives Marathi-only distribution and tied forecasts keep earliest hour',()=>{
 const old={...data,stale:true,hours:[at(4,11),at(2,11)]};assert.equal(advisoryEvidence(old,t).morning.time,at(2).time);assert.match(composeAdvisory({data:old,now:t,languages:['mr']}),/पूर्वी साठवलेली/);
});
