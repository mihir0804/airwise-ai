import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {normalizeSensor,compareSensor} from '../public/sensor-schema.js';
import {fileSensorStore} from '../sensor/local-store.mjs';
import {d1SensorStore} from '../sensor/webhook.mjs';
import {handleApi} from '../api.mjs';
const sample=(at=Date.now())=>({device_id:'room-node',source:'physical',timestamp:new Date(at).toISOString(),pm25_ug_m3:12.3,temperature_c:21.4,lat:19.076,lon:72.88});
test('Sensor schema preserves units and zero and rejects invalid, unknown and future values',()=>{
 const s=sample();assert.equal(normalizeSensor({...s,pm25_ug_m3:0}).pm25_ug_m3,0);
 for(const extras of [{pm25_ug_m3:'12'},{humidity_pct:101},{pm2_5:10},{timestamp:new Date(Date.now()+600000).toISOString()},{source:'model'},{device_id:'../file'},{lat:NaN},{timestamp:'2026-04-01T08:15:00'}])assert.throws(()=>normalizeSensor({...s,...extras}));
});
test('Room readings compare only with matching nearby model hour and observed source',()=>{
 const time=Math.floor(Date.now()/3600000)*3600,at=time*1000+20000;
 const s=sample(at),data={lat:s.lat,lon:s.lon,now:{time,pm25:50}};
 assert.equal(compareSensor(s,data,at).delta,-37.7);
 assert.match(compareSensor({...s,source:'simulated'},data,at).reason,/Simulation/);
 assert.match(compareSensor(s,data,at+1000000).reason,/stale/);
 assert.match(compareSensor({...s,lat:18},data,at).reason,/5 km/);
 assert.match(compareSensor(s,{...data,now:{time:time-3600,pm25:50}},at).reason,/No outdoor/);
});
test('Private webhook authorizes separate read and write tokens and stores latest across restarts',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'airwise-sensors-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const env={SENSOR_DEVICE_ID:'room-node',SENSOR_WRITE_TOKEN:'w'.repeat(32),SENSOR_READ_TOKEN:'r'.repeat(32),sensorStore:fileSensorStore(dir)};
 const call=(path,opts,config=env)=>handleApi(new Request('https://example.com/api/sensors/'+path,opts),config);
 const headers=token=>({'Content-Type':'application/json',Authorization:'Bearer '+token});
 const upload=(body,token=env.SENSOR_WRITE_TOKEN)=>call('ingest',{method:'POST',headers:headers(token),body:JSON.stringify(body)});
 const sample1=sample(Date.now()-10000),sample2=sample();
 assert.equal((await call('latest',{},{})).status,503);assert.equal((await call('latest')).status,401);
 assert.equal((await upload(sample1,env.SENSOR_READ_TOKEN)).status,401);
 assert.equal((await call('latest',{headers:headers(env.SENSOR_WRITE_TOKEN)})).status,401);
 assert.equal((await upload({...sample1,source:'simulated'})).status,422);assert.equal((await upload({...sample1,device_id:'foreign'})).status,403);
 assert.equal((await upload(sample1)).status,202);
 await Promise.all([upload(sample2),upload(sample1),upload(sample2)]);
 const fresh=await call('latest',{headers:headers(env.SENSOR_READ_TOKEN)},{...env,sensorStore:fileSensorStore(dir)});
 assert.deepEqual((await fresh.json()).reading,sample2);assert.match(fresh.headers.get('cache-control'),/no-store/);
 assert.equal((await call('ingest',{method:'POST',headers:{...headers(env.SENSOR_WRITE_TOKEN),Origin:'https://other.example'},body:'{}'})).status,403);
 assert.equal((await call('ingest',{method:'POST',headers:headers(env.SENSOR_WRITE_TOKEN),body:'x'.repeat(9000)})).status,413);
});
test('Worker D1 statement handles duplicate and out-of-order packets using SQLite',async t=>{
 let sqlite;try{sqlite=await import('node:sqlite')}catch{t.skip('node:sqlite unavailable');return}
 const db=new sqlite.DatabaseSync(':memory:');t.after(()=>db.close());db.exec(await readFile(new URL('../sensor/schema.sql',import.meta.url),'utf8'));
 const store=d1SensorStore({prepare:sql=>({bind:(...values)=>({run:()=>db.prepare(sql).run(...values),first:()=>db.prepare(sql).get(...values)})})});
 assert.equal(await store.read('room-node'),null);const a=sample(Date.now()-5000),b=sample();await store.put(b);await store.put(a);await store.put(b);assert.deepEqual(await store.read('room-node'),b);
});
