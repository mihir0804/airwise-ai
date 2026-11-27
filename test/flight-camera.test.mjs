import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraAt,route,mercator,stageAt,thresholds,stops,wrapLng} from '../public/earth/camera.js';
import {project} from '../public/earth/render.js';
const city={lat:35.6762,lon:139.6503,hierarchy:{continentCenter:{lat:39,lon:88},countryCenter:{lat:36.2,lon:138.25},regionCenter:{lat:35.7,lon:139.5},countryBounds:[129,30,146,45],regionBounds:[138.94,35.49,139.92,35.9]}};
const anchors=route(city),position=p=>cameraAt(p,anchors,1000,650);
test('Temporal intervals are independent of geography and place anchors',()=>{
 thresholds.forEach((p,i)=>assert.equal(stageAt(p),i));
 assert.deepEqual(stops.map(p=>stageAt(p)),[0,1,2,3,4,5]);
 for(const [i,p] of stops.entries()){const v=position(p);assert.ok(Math.abs(v.lat-anchors[i].lat)<1e-6);assert.ok(Math.abs(wrapLng(v.lon-anchors[i].lon))<1e-6)}
});
test('Descent and ascent sample identical poses, monotonically increasing scale and no cuts at stage boundaries',()=>{
 const checkpoints=Array.from({length:501},(_,i)=>i/500),down=checkpoints.map(position),up=[...checkpoints].reverse().map(position).reverse();
 assert.deepEqual(down,up);assert.ok(down.every((v,i)=>!i||v.r>down[i-1].r));
 for(const p of [...stops.slice(1,-1),...thresholds.slice(1)]){const a=position(p-1e-7),b=position(p+1e-7);assert.ok(Math.abs(a.lat-b.lat)<.001);assert.ok(Math.abs(Math.log2(a.r/b.r))<.0001)}
});
test('Mercator and orthographic projection share horizontal and vertical scale at the handoff centre',()=>{
 const v=position(.51),at=mercator(v.lat,v.lon,v.zoom),dx=mercator(v.lat,v.lon+.0001,v.zoom),dy=mercator(v.lat+.0001,v.lon,v.zoom);
 assert.ok(Math.abs(project(v.lat,v.lon+.0001,v).x-v.cx-(dx[0]-at[0]))<1e-4);
 assert.ok(Math.abs(project(v.lat+.0001,v.lon,v).y-v.cy-(dy[1]-at[1]))<1e-4);
});
test('Dateline destinations take a short approach; polar areas retain geographic sphere',()=>{
 const edge=route({lat:-16,lon:-179.7,hierarchy:{regionCenter:{lat:-16.5,lon:179.7}}});const view=cameraAt(.61,edge,390,600);
 assert.ok(Math.abs(view.lon)>175);assert.equal(cameraAt(1,route({lat:89.1,lon:2}),390,600).blend,0);
});
