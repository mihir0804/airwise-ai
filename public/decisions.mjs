const finite = Number.isFinite
const nonnegative = value => finite(value) && value >= 0
const positive = value => finite(value) && value > 0
export const activities = {
  walk: ['Walk', 0.65], cycle:['Cycling',0.8], run: ['Outdoor run', 0.8], commute: ['Commute', 0.75],
  work: ['Outdoor work', 0.7], windows: ['Window ventilation', 0.88], gym: ['Travel to the gym', 0.7]
}
export function rankHours(hours, {activity='walk', period='any', zone='UTC', now=Date.now()/1000, weight}={}) {
  const [ ,base] = activities[activity] || activities.walk
  const w = finite(weight) ? Math.max(.35, Math.min(.95, weight)) : base
  const clock = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:zone})
  return (hours||[]).filter(h => {
    if(!finite(h.time)||h.time<now||h.time>=now+86400||!nonnegative(h.pm25)) return false
    const local=+clock.format(h.time*1000)
    return period==='any'||(period==='morning'?local>=6&&local<12:period==='afternoon'?local>=12&&local<17:local>=17&&local<22)
  }).map(h=>{
    const costs = [
      [h.pm25/(h.pm25+35),w],
      [nonnegative(h.uv)?h.uv/11:null,(1-w)*.35],
      [finite(h.temp)?Math.abs(h.temp-22)/20:null,(1-w)*.35],
      [nonnegative(h.wind)?h.wind/50:null,(1-w)*.2],
      [nonnegative(h.precipitation)?h.precipitation/10:null,(1-w)*.1],
    ]
    // Withhold the advantage a row would otherwise gain from missing weather.
    const penalty = costs.reduce((s,[v,k])=>s+k*(v===null?1:Math.min(1,v)),0)
    return {...h,score:100*(1-penalty),coverage:costs.filter(([v])=>v!==null).length}
  }).sort((a,b)=>b.score-a.score||a.time-b.time)
}
export function indoorScenario({area,unit='m²',height,target,cadr,exchange,outdoor,penetration=1,source=0}){
  if(!positive(area)||!positive(height)||!positive(target)||!nonnegative(cadr)||!nonnegative(exchange)||!nonnegative(penetration)||penetration>1||!nonnegative(source))return null
  const volume=area*(unit==='ft²'?.09290304:1)*height, filter=cadr/volume
  const input = nonnegative(outdoor)? penetration*exchange*outdoor+source/volume:null
  return {volume,required:volume*target,filter,withFilter:input!==null&&exchange+filter>0?input/(exchange+filter):null,withoutFilter:input!==null&&exchange>0?input/exchange:null}
}
export function inhaledMass(concentration,minutes,breathing,penetration=1){
  return [concentration,minutes,breathing,penetration].every(nonnegative)&&penetration<=1 ? concentration*(minutes/60)*breathing*penetration : null
}
export function travelFootprint({km,occupants,co2,nox}){
  if(!nonnegative(km)||!Number.isInteger(occupants)||occupants<1||!nonnegative(co2)||!nonnegative(nox))return null
  return {co2:km*co2/occupants,nox:km*nox/occupants}
}
export function alignedHour(series, key){
  if(!series.length||series.some(d=>!d?.now||!finite(d.now.time)))return null
  const cutoff=Math.min(...series.map(d=>d.now.time))
  const maps=series.map(d=>new Map([...(d.hours||[]),d.now].filter(h=>h.time<=cutoff&&h.time>cutoff-86400&&finite(h[key])).map(h=>[h.time,h[key]])))
  const time=[...maps[0].keys()].filter(t=>maps.every(m=>m.has(t))).sort((a,b)=>b-a)[0]
  return time===undefined?null:{time,values:maps.map(m=>m.get(time))}
}
export function calendarEvent(start,summary){
  const stamp=t=>new Date(t*1000).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')
  const escape=s=>String(s).replaceAll('\\','\\\\').replace(/[\r\n]+/g,' ').replace(/([,;])/g,'\\$1')
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//AirWise//Daily Plan//EN','BEGIN:VEVENT','UID:'+crypto.randomUUID()+'@airwise','DTSTAMP:'+stamp(Date.now()/1000),'DTSTART:'+stamp(start),'DTEND:'+stamp(start+3600),'SUMMARY:'+escape(summary),'END:VEVENT','END:VCALENDAR',''].join('\r\n')
}

// Each block occupies one distinct model hour. Within its local time period,
// rank candidates by the existing activity-specific forecast score.
export function dailyBlocks(hours,{zone='UTC',now=Date.now()/1000,exercise='walk',priority='balanced'}={}){
  const used=new Set();
  const slots=[['Morning exercise',activities[exercise]?exercise:'walk','morning'],['Morning commute','commute','morning'],['Afternoon ventilation check','windows','afternoon'],['Evening indoor-air check','windows','evening']];
  return slots.map(([title,activity,period])=>{
    const eligible=rankHours(hours,{zone,now,activity,period,weight:priority==='air'?.95:undefined}).filter(h=>!used.has(h.time));
    // The evening check targets the greatest predicted particle load, so the
    // household can compare an indoor measurement before deciding about windows.
    if(period==='evening')eligible.sort((a,b)=>b.pm25-a.pm25||a.time-b.time);
    const hour=eligible[0]||null;
    if(hour)used.add(hour.time);
    return {title,activity,period,hour};
  });
}
