export const sensorDevicePattern=/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/;
export const sensorFields={
  pm25_ug_m3:['PM2.5','µg/m³',0,10000],
  pm10_ug_m3:['PM10','µg/m³',0,10000],
  temperature_c:['Temperature','°C',-80,100],
  humidity_pct:['Relative humidity','%',0,100],
  pressure_hpa:['Pressure','hPa',100,1200],
  gas_resistance_ohm:['Gas resistance','Ω',0,1e10]
};
export function normalizeSensor(input,now=Date.now()){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Expected one JSON object.');
  if(!sensorDevicePattern.test(typeof input.device_id==='string'?input.device_id:''))throw Error('Invalid device_id.');
  if(!['physical','simulated'].includes(input.source))throw Error('Set source to physical or simulated.');
  if(typeof input.timestamp!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(Z|[+-]\d\d:\d\d)$/.test(input.timestamp))throw Error('Provide an ISO timestamp with a time zone.');
  const time=Date.parse(input.timestamp);
  if(!Number.isFinite(time)||time>now+60000)throw Error('Invalid or future device timestamp.');
  const clean={device_id:input.device_id,source:input.source,timestamp:new Date(time).toISOString()};
  const keys=Object.keys(input);
  const known=['device_id','source','timestamp','lat','lon',...Object.keys(sensorFields)];
  if(keys.some(k=>!known.includes(k)))throw Error('Unknown field or unit. Use the field names in the payload example.');
  let count=0;
  for(const [key,[label,unit,min,max]] of Object.entries(sensorFields)){
    if(input[key]==null)continue;
    if(!Number.isFinite(input[key])||input[key]<min||input[key]>max)throw Error(label+' must be a numeric value within '+min+'–'+max+' '+unit+'.');
    clean[key]=input[key];count++;
  }
  if(!count)throw Error('Supply at least one valid measurement.');
  if(input.lat!=null||input.lon!=null){
    if(!Number.isFinite(input.lat)||Math.abs(input.lat)>90||!Number.isFinite(input.lon)||Math.abs(input.lon)>180)throw Error('Supply both valid coordinates or omit both.');
    clean.lat=input.lat;clean.lon=input.lon;
  }
  return clean;
}
export function compareSensor(reading,data,now=Date.now()){
  if(!reading)return {reason:'Waiting for a reading.'};
  if(reading.source!=='physical')return {reason:'Simulation is excluded from measured comparisons.'};
  const at=Date.parse(reading.timestamp);
  if(Math.abs(now-at)>15*60000)return {reason:'Reading is stale (over 15 minutes old).'};
  if(!Number.isFinite(reading.pm25_ug_m3))return {reason:'This payload has no PM2.5 measurement.'};
  if(![reading.lat,reading.lon,data?.lat,data?.lon].every(Number.isFinite))return {reason:'Device coordinates and an outdoor model are required to compare.'};
  const rad=Math.PI/180;
  const h=Math.sin((reading.lat-data.lat)*rad/2)**2+Math.cos(reading.lat*rad)*Math.cos(data.lat*rad)*Math.sin((reading.lon-data.lon)*rad/2)**2;
  const km=12742*Math.asin(Math.min(1,Math.sqrt(h)));
  if(km>5)return {reason:'Device is over 5 km from the selected location. Select its city or exact coordinates.'};
  const row=[data.now,...(data.hours||[])].find(r=>r&&at>=r.time*1000&&at<(r.time+3600)*1000&&Number.isFinite(r.pm25));
  if(!row)return {reason:'No outdoor PM2.5 model value for the device hour.'};
  return {outdoor:row.pm25,delta:reading.pm25_ug_m3-row.pm25,time:row.time,km};
}
