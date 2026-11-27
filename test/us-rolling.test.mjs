import {test} from 'node:test';import assert from 'node:assert/strict';
import {usRollingIndex} from '../public/science.js';
const toMass=(ppb,mw)=>ppb*mw/24.45;
const block=(fields,n=24)=>Array.from({length:n},(_,i)=>({time:3600*(i+1),...fields}));
const calc=series=>usRollingIndex(series,series.at(-1).time);
test('EPA worked example PM2.5, CO, ozone gives dominant ozone 126',()=>{
 const r=calc(block({pm25:35.9,co:toMass(8400,28.0101),o3:toMass(78.533,47.9982)}));
 assert.deepEqual(r.subindices,{pm25:102,co:90,o3:126});assert.deepEqual(r.dominant,['o3']);
});
test('higher applicable 1h ozone band and SO2 special mismatch',()=>{
 const series=block({o3:toMass(65,47.9982),so2:toMass(20,64.066)});
 series[23].o3=toMass(164,47.9982);series[23].so2=toMass(350,64.066);
 const r=calc(series);assert.equal(r.subindices.o3,150);assert.equal(r.subindices.so2,200);
 assert.equal(calc(block({so2:toMass(605,64.066)})).value,301);
});
test('US revised PM, NO2 and PM10 hazardous bands; partial windows stay absent',()=>{
 assert.equal(calc(block({pm25:325.4})).value,500);assert.equal(calc(block({pm25:350})).value,549);
 assert.equal(calc(block({pm10:425})).value,301);assert.equal(calc(block({no2:toMass(53,46.0055)},1)).value,50);
 assert.equal(calc(block({pm25:0},23)).value,null);assert.equal(calc(block({co:null})).value,null);
 assert.equal(calc(block({pm25:0})).value,0);
});
import {screenWindAngle} from '../public/globe.js';
test('meteorological wind from west points east on globe and map',()=>{
 for(const blend of [0,.5,1]){
  const view={lat:45,lon:20,blend};assert.ok(Math.abs(screenWindAngle(view,view,270))<1e-10);
  assert.ok(Math.abs(screenWindAngle(view,view,0)-90)<1e-10);
 }
});
