// Concentration means and index subcomponents use independently dated source tables.
// CPCB, About National Air Quality Index (2015); US EPA AQI TAD, May 2024.
const indiaBands = [[0,50],[51,100],[101,200],[201,300],[301,400]];
const indiaUpper = {
  pm25:[30,60,90,120,250], pm10:[50,100,250,350,430],
  no2:[40,80,180,280,400], so2:[40,80,380,800,1600],
  co:[1,2,10,17,34], o3:[50,100,168,208,748],
};
const valid = value => Number.isFinite(value) && value >= 0;
function interpolate(x,low,high,outLow,outHigh) {
  return Math.round(outLow + (x-low) * (outHigh-outLow)/(high-low));
}
export function usPm25Index(mean24h) {
  if (!valid(mean24h)) return null;
  const x=Math.floor(mean24h*10)/10;
  const bands=[[0,9,0,50],[9.1,35.4,51,100],[35.5,55.4,101,150],[55.5,125.4,151,200],[125.5,225.4,201,300],[225.5,325.4,301,500]];
  const band=bands.find(([lo,hi])=>x>=lo && x<=hi);
  return band ? interpolate(x,...band) : null;
}
export function aqiCategory(value,standard='us') {
  if (!valid(value)) return 'Unavailable';
  const india=/cpcb|india|naqi|^in$/i.test(standard);
  const limits=india?[50,100,200,300,400]:[50,100,150,200,300];
  const labels=india?['Good','Satisfactory','Moderately polluted','Poor','Very poor','Severe']:['Good','Moderate','Unhealthy for sensitive groups','Unhealthy','Very unhealthy','Hazardous'];
  const i=limits.findIndex(limit=>value<=limit);
  return labels[i<0?5:i];
}
function windowMean(byTime,end,key,length,minimum) {
  let sum=0,count=0;
  for (let i=0;i<length;i++) {
    const x=byTime.get(end-i*3600)?.[key];
    if(valid(x)){sum+=x;count++;}
  }
  return count>=minimum ? sum/count : null;
}
export function cpcbIndex(rows,endTime) {
  const byTime=rows instanceof Map?rows:new Map((rows??[]).map(r=>[r.time,r]));
  const subindices={}, means={}, beyond=[];
  for (const [key,bounds] of Object.entries(indiaUpper)) {
    const short=key==='co'||key==='o3';
    let mean=windowMean(byTime,endTime,key,short?8:24,short?8:16);
    if(mean===null) continue;
    // High ozone bands use hourly concentrations. Preserve an explicit unavailable
    // result where the hourly and rolling values fall on opposite methods.
    if(key==='o3'){
      const hourly=byTime.get(endTime)?.o3;
      if(valid(hourly) && Math.round(hourly)>208) mean=hourly;
      else if(Math.round(mean)>208){beyond.push('o3 averaging mismatch');continue;}
    }
    const step=key==='co' ? 0.1 : 1;
    if(key==='co') mean/=1000; // incoming CO is µg/m³
    const x=Math.round(mean/step)*step;
    means[key]=mean;
    const i=bounds.findIndex(b=>x<=b+1e-9);
    if(i<0) {beyond.push(key);continue;}
    subindices[key]=interpolate(x,i?bounds[i-1]+step:0,bounds[i],...indiaBands[i]);
  }
  const keys=Object.keys(subindices);
  const incomplete=keys.length<3 || !(keys.includes('pm25')||keys.includes('pm10'));
  const reason=beyond.length?'Open-ended or unresolved pollutant band: '+beyond.join(', '):incomplete?'Requires three valid pollutant windows including PM2.5 or PM10.':null;
  const value=reason?null:Math.max(...Object.values(subindices));
  return {value,category:aqiCategory(value,'cpcb'),dominant:value===null?null:keys.find(k=>subindices[k]===value),subindices,means,reason};
}

// Input concentrations are truncated in the pollutant-specific reporting unit.
// Each concentration bound below is an integer in the least reported digit.
const epaIndexUpper=[50,100,150,200,300,500];
const epaUpper={
  pm25:[90,354,554,1254,2254,3254],pm10:[54,154,254,354,424,604],
  co:[44,94,124,154,304,504],no2:[53,100,360,649,1249,2049],
  o3Eight:[54,70,85,105,200],o3One:[null,null,164,204,404,604],
  so2One:[35,75,185,304],so2Day:[null,null,null,null,604,1004]
};
function epaSub(key,integer) {
  if(!valid(integer))return null;
  const bands=epaUpper[key],minimum=key==='o3One'?125:key==='so2Day'?305:0;
  if(integer<minimum)return null;
  for(let i=0;i<bands.length;i++){
    if(bands[i]===null)continue;
    if(integer<=bands[i] || i===5){
      const lo=bands[i-1]==null?minimum:bands[i-1]+1;
      return interpolate(integer,lo,bands[i],i?epaIndexUpper[i-1]+1:0,epaIndexUpper[i]);
    }
  }
  return null;
}
const molecularWeight={o3:47.9982,co:28.0101,no2:46.0055,so2:64.066};
function toPpb(mean,key){return valid(mean)?mean*24.45/molecularWeight[key]:null}
function whole(x,factor=1){return valid(x)?Math.floor(x*factor+1e-9):null}
export function usRollingIndex(rows,endTime){
  const byTime=rows instanceof Map?rows:new Map((rows||[]).map(row=>[row.time,row]));
  const hour=byTime.get(endTime)||{},subindices={},periods={};
  const include=(key,value,window)=>{if(valid(value)){subindices[key]=value;periods[key]=window}};
  const mean=(key,n)=>windowMean(byTime,endTime,key,n,n);
  include('pm25',epaSub('pm25',whole(mean('pm25',24),10)),'24 h');
  include('pm10',epaSub('pm10',whole(mean('pm10',24))),'24 h');
  include('no2',epaSub('no2',whole(toPpb(hour.no2,'no2'))),'1 h');
  include('co',epaSub('co',whole(toPpb(mean('co',8),'co'),.01)),'8 h');
  const ozone8=whole(toPpb(mean('o3',8),'o3')),ozone1=whole(toPpb(hour.o3,'o3'));
  const ozoneShort=epaSub('o3One',ozone1),ozoneLong=epaSub('o3Eight',ozone8);
  const ozone=valid(ozoneLong)&&valid(ozoneShort)?Math.max(ozoneLong,ozoneShort):ozoneLong??ozoneShort;
  include('o3',ozone,ozoneShort===ozone?'1 h':'8 h');
  const day=whole(toPpb(mean('so2',24),'so2')),one=whole(toPpb(hour.so2,'so2'));
  if(day!==null&&day>=305)include('so2',epaSub('so2Day',day),'24 h');
  else if(one!==null&&one>=305&&day!==null)include('so2',200,'1 h / 24 h rule');
  else include('so2',epaSub('so2One',one),'1 h');
  const keys=Object.keys(subindices),value=keys.length?Math.max(...Object.values(subindices)):null;
  return {value,subindices,periods,dominant:keys.filter(k=>subindices[k]===value),coverage:keys.length,category:aqiCategory(value)};
}
