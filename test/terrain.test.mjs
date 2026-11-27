import test from 'node:test';
import assert from 'node:assert/strict';
import {elevation,hillshade,tileFrame} from '../public/earth/relief.js';
test('Terrarium decoder preserves signed and fractional metres',()=>{assert.equal(elevation(128,0,0),0);assert.equal(elevation(127,255,128),-.5);assert.equal(elevation(129,44,0),300)});
test('Flat DEM contributes no relief and a measured slope contributes shading',()=>{
 const pixels=Uint8ClampedArray.from([128,0,0,255,128,0,0,255,128,0,0,255,128,0,0,255]);
 assert.equal(hillshade(pixels,2,2,10)[3],0);pixels[5]=20;assert.ok(hillshade(pixels,2,2,10)[3]>0);
});
test('Tile extent uses the exact subpixel flight centre and wraps the dateline',()=>{
 const frame={lat:0,lon:179.99,zoom:9.5,width:375,height:650};const a=tileFrame(frame),b=tileFrame({...frame,lon:-180.01});
 assert.deepEqual(a.map(t=>t.key),b.map(t=>t.key));assert.ok(Math.abs(a[0].left-b[0].left)<1e-8);assert.ok(a.some(t=>t.left<=187.5&&t.left+t.size>=187.5));
});
