import test from 'node:test';
import assert from 'node:assert/strict';
import {intervalMass,workoutWindows,corridorMass} from '../public/exposure-tools.js';

const rows=[{time:0,pm25:20,no2:5},{time:3600,pm25:40,no2:10},{time:7200,pm25:10,no2:null}];

test('Interval crosses a model hour with correct litre-to-m³ conversion',()=>{
 const x=intervalMass(rows,1800,60,20,.5);
 assert.equal(x.pm25,18);assert.equal(x.no2,9);
});
test('A missing hour invalidates a whole interval and absent NO₂ only affects that pollutant',()=>{
 assert.deepEqual(intervalMass([rows[0],rows[2]],1800,90,30),{pm25:null,no2:null});
 const partial=intervalMass(rows,7200,10,20);assert.ok(Math.abs(partial.pm25-2)<1e-12);assert.equal(partial.no2,null);
});
test('A cross-hour cardio and strength session credits each block separately and indoor NO₂ stays unknown',()=>{
 const inputs={cardioMinutes:60,strengthMinutes:30,cardioRate:40,strengthRate:20,inside:true,particlePercent:50};
 const x=workoutWindows(rows,inputs,0)[0];
 assert.equal(x.cardio,24);assert.equal(x.strength,12);assert.equal(x.pm25,36);assert.equal(x.no2,null);
 assert.deepEqual(workoutWindows(rows,{...inputs,particlePercent:101},0),[]);
});
test('A corridor follows successive time and place samples and a mask only lowers PM',()=>{
 const b=[{time:0,pm25:100,no2:100},{time:3600,pm25:50,no2:12}];
 const x=corridorMass([rows,b],1800,60,20,100,50);
 assert.equal(x.pm25,21);assert.equal(x.no2,10.2);
 assert.deepEqual(corridorMass([rows,b.slice(0,1)],1800,60,20,100,50),{pm25:null,no2:null});
});
test('Invalid duration and penetration are rejected; clean air retains a genuine zero',()=>{
 assert.equal(corridorMass([],10,60,15,80,0),null);
 assert.equal(corridorMass([rows],10,60,15,80,110),null);
 assert.deepEqual(intervalMass([{time:0,pm25:0,no2:0}],0,10,12),{pm25:0,no2:0});
});
