import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {project} from '../public/earth/render.js';

const camera={cx:350,cy:220,r:170,lon:72.88,lat:19.08};
test('The selected geographic coordinate projects to the camera center',()=>{
  const p=project(camera.lat,camera.lon,camera);
  assert.ok(Math.abs(p.x-camera.cx)<1e-8&&Math.abs(p.y-camera.cy)<1e-8&&Math.abs(p.z-1)<1e-8);
});
test('The opposite hemisphere is behind the globe',()=>{
  assert.ok(project(-camera.lat,camera.lon+180,camera).z<-.999999);
});
test('Equatorial east and north bearings project to the correct limbs',()=>{
  const v={...camera,lat:0,lon:0};
  assert.equal(project(0,90,v).x,v.cx+v.r);
  assert.equal(project(90,0,v).y,v.cy-v.r);
});
test('Mumbai regional exploration includes a Maharashtra label and first-order boundaries',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/earth/boundaries.json',import.meta.url),'utf8'));
  const state=data.states.find(([name])=>name==='Maharashtra');
  assert.ok(state&&state[1]>70&&state[1]<82&&state[2]>15&&state[2]<23);
  assert.ok(data.admin.length>10);
  assert.equal(data.countries.find(([name])=>name==='India')[3],'Asia');
});
