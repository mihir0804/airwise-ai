import {aqiCategory} from './science.js';
const names={pm25:'PM2.5',pm10:'PM10',o3:'Ozone',co:'Carbon monoxide',no2:'Nitrogen dioxide',so2:'Sulphur dioxide'};
const fmt=(value,unit='')=>Number.isFinite(value)?Number(value.toFixed(1))+' '+unit:'Unavailable';
export function mountAirInsights(root,ctx){
  const row=ctx.data?.now,india=ctx.standard==='IN',detail=india?row?.cpcbDetails:row?.usDetails;
  const add=(tag,txt,parent=root)=>{const n=document.createElement(tag);n.textContent=txt;parent.append(n);return n};
  const articles=add('section','');articles.className='card pagegap';
  add('h2','What drives the index?',articles);
  if(!row){add('p','Pollutant attribution needs a modelled hour for the selected location.',articles);return}
  const idx=india?row.cpcb:row.aqi;
  add('p',(india?'CPCB-method estimate':'Provider US AQI')+' · '+fmt(idx)+' · '+aqiCategory(idx,ctx.standard),articles);
  const parts=detail?.subindices||{},keys=Object.keys(parts).sort((a,b)=>parts[b]-parts[a]);
  const dominant=keys.filter(k=>parts[k]===detail?.value).map(k=>names[k]||k).join(' and ');
  if(!india)add('p','Independent rolling US estimate · '+fmt(detail?.value)+' · '+keys.length+' of 6 pollutant windows available.',articles);
  if(dominant)add('p','Highest calculated sub-index · '+dominant+' ('+detail.value+').',articles);
  if(detail?.reason)add('p',detail.reason,articles);
  if(keys.length){
    const t=add('table','',articles);t.style.cssText='width:100%;text-align:left;font-size:13px';
    const header=t.createTHead().insertRow();
    for(const label of ['Pollutant','Window','Sub-index'])add('th',label,header);
    const body=t.createTBody();for(const k of keys){
      const tr=body.insertRow();add('td',names[k]||k,tr);
      const indiaWindow=k==='co'?'8 h':k==='o3'?(detail.means?.o3>208?'1 h':'8 h'):'24 h';
      add('td',india?indiaWindow:detail.periods[k],tr);add('td',String(parts[k]),tr);
    }
  }
  const method=add('details','',articles);add('summary','Method and source',method);
  add('p',india?'The maximum eligible sub-index sets the Indian estimate. At least three valid pollutant windows are required, including a particle fraction. Severe open-ended bands without a defined upper concentration are flagged.':'AirWise applies the May 2024 EPA breakpoints to complete trailing model windows. Gas conversions assume 25 °C and 1 atmosphere. A city’s official daily index uses daily statistics from monitoring sites; a current AirNow index can use NowCast weighting. The provider has its own reporting method.',method);
  const src=add('a',india?'CPCB AQI method ↗':'US EPA AQI technical guidance ↗',method);src.href=india?'https://airquality.cpcb.gov.in/ccr_docs/About_AQI.pdf':'https://document.airnow.gov/technical-assistance-document-for-the-reporting-of-daily-air-quailty.pdf';src.target='_blank';src.rel='noreferrer';
  add('h3','Weather context',articles);
  add('p','Modelled wind '+fmt(row.wind,'km/h')+' · from '+fmt(row.direction,'°')+' · relative humidity '+fmt(row.humidity,'%')+'. A single surface wind or humidity reading cannot establish an inversion or identify a pollution source.',articles);
  if(Number.isFinite(idx)&&((india&&idx>100)||(!india&&idx>100))){
    add('p','People with heart or lung conditions, older adults and children may be more sensitive to particle pollution. Check local public-health advisories before sustained outdoor exercise.',articles);
    const link=add('a','AirNow activity guidance for particles ↗',articles);link.href='https://www.airnow.gov/publications/activity-guides-publications/';link.target='_blank';link.rel='noreferrer';
  }
}
