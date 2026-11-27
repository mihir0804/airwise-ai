import {normalizeSensor,sensorDevicePattern} from '../public/sensor-schema.js';
function sensorReply(body,status=200){
  return Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
export function sensorBridgeReady(env){
  return typeof env.SENSOR_WRITE_TOKEN==='string'&&env.SENSOR_WRITE_TOKEN.length>=24&&typeof env.SENSOR_READ_TOKEN==='string'&&env.SENSOR_READ_TOKEN.length>=24&&env.SENSOR_READ_TOKEN!==env.SENSOR_WRITE_TOKEN&&sensorDevicePattern.test(env.SENSOR_DEVICE_ID||'')&&!!(env.sensorStore||env.SENSOR_DB?.prepare);
}
export function d1SensorStore(db){
  return {
    async read(id){const row=await db.prepare('SELECT payload FROM sensor_latest WHERE device_id=?').bind(id).first();return row?JSON.parse(row.payload):null},
    async put(reading){
      await db.prepare('INSERT INTO sensor_latest(device_id, recorded_at, payload) VALUES(?,?,?) ON CONFLICT(device_id) DO UPDATE SET recorded_at=excluded.recorded_at,payload=excluded.payload WHERE excluded.recorded_at>sensor_latest.recorded_at')
       .bind(reading.device_id,reading.timestamp,JSON.stringify(reading)).run();
    }
  };
}
export async function sensorEndpoint(req,env,parseBody){
  const path=new URL(req.url).pathname;
  if(!['/api/sensors/latest','/api/sensors/ingest'].includes(path))return sensorReply({error:'Unknown bridge route.'},404);
  const upload=path.endsWith('/ingest');
  if(req.method!==(upload?'POST':'GET'))return sensorReply({error:'Unsupported method.'},405);
  if(!sensorBridgeReady(env))return sensorReply({error:'Private webhook storage and separate read/write credentials must be configured.'},503);
  if(req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin)return sensorReply({error:'Origin mismatch.'},403);
  const expected=upload?env.SENSOR_WRITE_TOKEN:env.SENSOR_READ_TOKEN;
  if(req.headers.get('authorization')!=='Bearer '+expected)return sensorReply({error:'Invalid bridge credential.'},401);
  const store=env.sensorStore||d1SensorStore(env.SENSOR_DB);
  if(!upload){const reading=await store.read(env.SENSOR_DEVICE_ID);return sensorReply({reading})}
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return sensorReply({error:'Use application/json.'},415);
  const raw=await parseBody(req,8192);
  let reading;
  try{reading=normalizeSensor(raw)}catch(e){return sensorReply({error:e.message},422)}
  if(reading.device_id!==env.SENSOR_DEVICE_ID)return sensorReply({error:'Unknown device.'},403);
  if(reading.source!=='physical')return sensorReply({error:'Use browser simulation for synthetic readings.'},422);
  await store.put(reading);return sensorReply({accepted:true},202);
}
