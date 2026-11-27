import test from 'node:test';
import assert from 'node:assert/strict';
import {hierarchyFromBoundaries,resolveHierarchy} from '../geo/hierarchy.mjs';
import {handleApi} from '../api.mjs';
for(const [label,lat,lon,country,region,continent] of [
 ['Tokyo',35.6762,139.6503,'Japan','Tokyo','Asia'],['Mumbai',19.076,72.8777,'India','Maharashtra','Asia'],
 ['Sydney',-33.8688,151.2093,'Australia','New South Wales','Oceania'],['Suva',-18.1416,178.4419,'Fiji','Central','Oceania']
])test(label+' coordinates resolve from real polygons',()=>{
 const h=hierarchyFromBoundaries(lat,lon);assert.deepEqual([h.country,h.region,h.continent],[country,region,continent]);
 for(const k of ['continentCenter','countryCenter','regionCenter'])assert.ok(Number.isFinite(h[k].lat)&&Number.isFinite(h[k].lon));
 assert.ok(h.regionOutline[0].length>=4);assert.equal(h.lat,lat);assert.equal(h.lon,lon);
});
test('Ocean coordinates and distant reverse hits cannot acquire a city',async()=>{
 const h=await resolveHierarchy(0,-140,async()=>Response.json({features:[{geometry:{type:'Point',coordinates:[0,0]},properties:{city:'Test'}}]}));
 assert.equal(h.country,null);assert.equal(h.city,null);assert.equal(h.regionCenter,null);
});
test('Reverse geocoding adds sourced city and locality, preserving exact destination coordinates',async()=>{
 const h=await resolveHierarchy(35.6762,139.6503,async()=>Response.json({features:[{geometry:{type:'Point',coordinates:[139.6495,35.6762]},properties:{city:'Tokyo',district:'Suginami',locality:'Izumi 2-chome'}}]}));
 assert.equal(h.city,'Tokyo');assert.equal(h.locality,'Izumi 2-chome');assert.match(h.sources.locality,/Photon/);assert.equal(h.lon,139.6503);
});
test('Unavailable provider retains polygon labels and returns missing locality',async()=>{
 const h=await resolveHierarchy(19.076,72.8777,async()=>{throw Error('offline')});assert.equal(h.region,'Maharashtra');assert.equal(h.localityStatus,'unavailable');assert.equal(h.city,null);
});
test('Hierarchy route validates incoming coordinates and HTTP method',async()=>{
 const bad=await handleApi(new Request('https://airwise.test/api/hierarchy?lat=400&lon=10'));assert.equal(bad.status,400);
 const post=await handleApi(new Request('https://airwise.test/api/hierarchy',{method:'POST'}));assert.equal(post.status,405);
});
