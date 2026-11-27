import test from 'node:test';
import assert from 'node:assert/strict';
import {locateDevice} from '../public/earth/location.js';
test('Permission grant uses the reported coordinates without rounding',()=>{
 let selected;locateDevice({service:{getCurrentPosition:ok=>ok({coords:{latitude:-33.865143,longitude:151.2099}})},accept:c=>selected=c,manual:assert.fail});
 assert.deepEqual(selected,{name:'Device location',lat:-33.865143,lon:151.2099});
});
test('Denial, missing GPS and invalid coordinates open manual selection',()=>{
 for(const service of [null,{getCurrentPosition:(_,fail)=>fail({code:1})},{getCurrentPosition:ok=>ok({coords:{latitude:111,longitude:2}})}]){
 let message;locateDevice({service,accept:assert.fail,manual:m=>message=m});assert.match(message,/Search a city/);
 }
});
