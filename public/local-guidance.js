import {aqiCategory} from './science.js';

export function localAnswer(question,data,city,standard) {
  const answer=[];
  const india=/cpcb|india|naqi|^in$/i.test(standard);
  const idx=data?.now?.[india?'cpcb':'aqi'];
  if(data) {
    const stamp=new Date(data.now.time*1000).toLocaleString('en-GB',{timeZone:data.timezone,month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
    answer.push(city.name+' · '+stamp+' ('+data.timezone+'). '+(Number.isFinite(idx)?(india?'Modelled CPCB-method estimate ':'Open-Meteo US AQI ')+Math.round(idx)+' ('+aqiCategory(Math.round(idx),standard)+').':'An index is unavailable for the selected standard.'));
    if(data.stale)answer.push('Refresh failed. These figures come from a cached forecast.');
  }else answer.push('Current environmental data for '+city.name+' is unavailable.');
  if(/run|exercise|outdoor|sport|walk|window|ventilat|school|commut|cleaner|time|pm2|exposure/i.test(question)){
    const now=Date.now()/1000;
    const candidates=(data?.hours??[]).filter(r=>Number.isFinite(r.pm25)&&r.time>=now && r.time<now+86400);
    const evening=/evening|tonight/i.test(question), morning=/morning/i.test(question);
    const localDay=data?new Intl.DateTimeFormat('en-CA',{timeZone:data.timezone,year:'numeric',month:'2-digit',day:'2-digit'}):null;
    const todayOnly=/tonight|today|this evening|this morning/i.test(question);
    const scoped=candidates.filter(r=>{
      if(todayOnly&&localDay.format(r.time*1000)!==localDay.format(now*1000))return false;
      const h=Number(new Intl.DateTimeFormat('en-GB',{hour:'numeric',hourCycle:'h23',timeZone:data.timezone}).format(r.time*1000));
      return (!evening||h>=17&&h<=21)&&(!morning||h>=6&&h<=10);
    });
    const best=scoped.sort((a,b)=>a.pm25-b.pm25)[0];
    if(best){
      const t=new Intl.DateTimeFormat('en-GB',{weekday:'short',hour:'2-digit',minute:'2-digit',timeZone:data.timezone}).format(best.time*1000);
      answer.push('Of the available '+(evening?'evening ':morning?'morning ':'')+'hours ahead, '+t+' local time has the lowest forecast PM2.5 at '+best.pm25+' µg/m³. This compares particle concentrations only. Check the weather, local advisories and your own needs when choosing an activity.');
    }else answer.push('There are no usable PM2.5 forecast hours for this request, so an outdoor time cannot be ranked.');
  }
  if(/purif|room|indoor|window|ventilat/i.test(question))answer.push('In Indoor Air, enter floor area and ceiling height to estimate the clean-air delivery rate for your room. Outdoor model readings do not measure indoor air.');
  if(/commut|school|car|bus|emission|train/i.test(question))answer.push('Compare a shared school trip or public transport in Impact. Emissions savings depend on trip distance, occupancy and emission factors. A lower-emissions trip can still involve pollution exposure.');
  if(/why|cause|source/i.test(question))answer.push('City-level concentrations alone cannot identify which source caused a change. Local emissions inventories or source-apportionment studies are needed.');
  if(answer.length===1)answer.push('Use Daily Plan to compare forecast windows, Indoor Air to size a purifier, or Impact to compare travel choices.');
  return answer.join('\n\n');
}
