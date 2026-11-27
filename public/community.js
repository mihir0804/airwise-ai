// Periods use the selected city's clock. A decimal timezone offset (e.g. IST)
// can put a model hour on the half hour, so always format the source timestamps.
const messages={
 en:{locale:'en-IN',title:'Community air advisory',school:'For parents and school staff',society:'For residents and the housing committee',current:'Modelled conditions',assembly:'Morning assembly',outdoor:'Morning outdoor activities',window:'Afternoon ventilation check',low:'Lowest forecast PM2.5 among the available hours',high:'Elevated US AQI is forecast at this time. Review local advisories and consider moving the activity indoors.',review:'Check local air-quality advice again before the activity.',vent:'Compare this forecast with an indoor reading before opening windows. Follow the building’s ventilation requirements.',none:'An eligible future PM2.5 forecast is unavailable for this period.',source:'Open-Meteo / CAMS outdoor model grid. Conditions can differ at the school or building.',coverage:'Available PM2.5 forecast hours in the next 24 hours',cached:'Cached data. Refresh before circulating.',issued:'Prepared',retrieved:'Data retrieved',unavailable:'Unavailable'},
 mr:{locale:'mr-IN',title:'हवेच्या गुणवत्तेबाबत सूचना',school:'पालक आणि शाळेच्या कर्मचाऱ्यांसाठी',society:'रहिवासी आणि सोसायटीच्या व्यवस्थापन समितीसाठी',current:'मॉडेलनुसार हवेची सद्यस्थिती',assembly:'सकाळचा परिपाठ',outdoor:'सकाळचे मैदानी उपक्रम',window:'दुपारी खिडक्या उघडण्यापूर्वीची तपासणी',low:'उपलब्ध तासांपैकी या वेळी PM2.5 सर्वात कमी राहण्याचा अंदाज आहे',high:'या वेळी अमेरिकन पद्धतीचा वायू गुणवत्ता निर्देशांक वाढलेला राहण्याचा अंदाज आहे. स्थानिक सूचना तपासा आणि उपक्रम बंदिस्त जागेत घेण्याचा विचार करा.',review:'उपक्रम सुरू करण्यापूर्वी हवेच्या गुणवत्तेबाबतच्या स्थानिक सूचना पुन्हा तपासा.',vent:'खिडक्या उघडण्यापूर्वी हा अंदाज आणि खोलीतील हवेचे मोजमाप यांची तुलना करा. इमारतीतील खेळत्या हवेबाबतचे नियम पाळा.',none:'या कालावधीसाठी पुढील तासांचा PM2.5 अंदाज उपलब्ध नाही.',source:'Open-Meteo / CAMS च्या मॉडेलवर आधारित परिसराचा अंदाज. शाळा किंवा इमारतीजवळ प्रत्यक्ष परिस्थिती वेगळी असू शकते.',coverage:'पुढील २४ तासांपैकी PM2.5 चा अंदाज उपलब्ध असलेले तास',cached:'पूर्वी साठवलेली माहिती. सूचना पाठवण्यापूर्वी ताजी माहिती तपासा.',issued:'सूचना तयार केल्याची वेळ',retrieved:'माहिती मिळाल्याची वेळ',unavailable:'उपलब्ध नाही'},
 hi:{locale:'hi-IN',title:'वायु गुणवत्ता संबंधी सूचना',school:'अभिभावकों और स्कूल के कर्मचारियों के लिए',society:'निवासियों और सोसायटी की प्रबंधन समिति के लिए',current:'मॉडल के अनुसार हवा की मौजूदा स्थिति',assembly:'सुबह की प्रार्थना सभा',outdoor:'सुबह की बाहरी गतिविधियाँ',window:'दोपहर में खिड़कियाँ खोलने से पहले जाँच',low:'उपलब्ध घंटों में इस समय PM2.5 सबसे कम रहने का अनुमान है',high:'इस समय अमेरिकी पद्धति का वायु गुणवत्ता सूचकांक बढ़ा रहने का अनुमान है। स्थानीय निर्देश देखें और गतिविधि अंदर आयोजित करने पर विचार करें।',review:'गतिविधि शुरू करने से पहले स्थानीय वायु गुणवत्ता संबंधी निर्देश फिर से देखें।',vent:'खिड़कियाँ खोलने से पहले इस अनुमान की तुलना कमरे की हवा के माप से करें। इमारत में हवा के आवागमन संबंधी नियमों का पालन करें।',none:'इस अवधि के लिए आगामी घंटों का PM2.5 पूर्वानुमान उपलब्ध नहीं है।',source:'Open-Meteo / CAMS के मॉडल पर आधारित इलाके का अनुमान। स्कूल या इमारत के पास वास्तविक स्थिति अलग हो सकती है।',coverage:'अगले २४ घंटों में उपलब्ध PM2.5 पूर्वानुमान वाले घंटे',cached:'पहले सहेजी गई जानकारी। सूचना भेजने से पहले ताज़ा जानकारी जाँचें।',issued:'सूचना तैयार करने का समय',retrieved:'डेटा प्राप्त करने का समय',unavailable:'उपलब्ध नहीं'}
};
const valid=n=>Number.isFinite(n)&&n>=0;
function localHour(t,zone){return Number(new Intl.DateTimeFormat('en-GB',{hour:'numeric',hourCycle:'h23',timeZone:zone}).format(t*1000))}
function zoneName(zone){try{new Intl.DateTimeFormat('en',{timeZone:zone});return zone||'UTC'}catch{return 'UTC'}}
export function advisoryEvidence(data,now=Date.now()/1000){
 const zone=zoneName(data?.timezone);
 const chronological=[...new Map((data?.hours||[]).filter(h=>Number.isFinite(h?.time)&&h.time>=now&&h.time<now+86400&&valid(h.pm25)).map(h=>[h.time,h])).values()].sort((a,b)=>a.time-b.time);
 function best(start,end){return chronological.filter(h=>{const hour=localHour(h.time,zone);return hour>=start&&hour<end}).reduce((best,h)=>!best||h.pm25<best.pm25?h:best,null)}
 return {zone,coverage:chronological.length,morning:best(7,11),afternoon:best(12,17)};
}
export function composeAdvisory({city,data,standard='US',audience='school',organization='',languages=['mr','en'],now=Date.now()/1000}){
 const evidence=advisoryEvidence(data,now);
 const institution=String(organization).trim().slice(0,100);
 return [...new Set(languages)].filter(k=>messages[k]).map(k=>{
  const m=messages[k],fmt=n=>new Intl.NumberFormat(m.locale,{maximumFractionDigits:1}).format(n);
  const time=t=>Number.isFinite(t)?new Intl.DateTimeFormat(m.locale,{timeZone:evidence.zone,day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t*1000):m.unavailable;
  const idx=data?.now?.[standard==='IN'?'cpcb':'aqi'];
  const current=[valid(idx)?(standard==='IN'?'India NAQI':'US AQI')+' '+fmt(idx):'',valid(data?.now?.pm25)?'PM2.5 '+fmt(data.now.pm25)+' µg/m³':''].filter(Boolean).join(' · ')||m.unavailable;
  const report=(h,isWindow)=>{
   if(!h)return m.none;
   const timeSpan=time(h.time)+' – '+new Intl.DateTimeFormat(m.locale,{timeZone:evidence.zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format((h.time+3600)*1000);
   const reading=m.low+' · '+timeSpan+' · '+fmt(h.pm25)+' µg/m³.';
   if(isWindow)return reading+' '+m.vent;
   return reading+' '+(valid(h.aqi)&&h.aqi>=101?'US AQI '+fmt(h.aqi)+'. '+m.high:m.review);
  };
  const lines=[m.title+' · '+String(city?.name||m.unavailable),[institution,m[audience==='school'?'school':'society']].filter(Boolean).join(' · '),m.issued+' · '+time(now)+' ('+evidence.zone+')','',m.current+' · '+current+' · '+time(data?.now?.time),'',(audience==='school'?m.assembly:m.outdoor)+'\n'+report(evidence.morning,false),'',m.window+'\n'+report(evidence.afternoon,true),'',m.coverage+' · '+fmt(evidence.coverage)+'/24',m.source,m.retrieved+' · '+time(data?.fetchedAt?Date.parse(data.fetchedAt)/1000:null)];
  if(data?.stale)lines.push(m.cached);
  return lines.join('\n');
 }).join('\n\n──────────\n\n');
}
function printCircular(text,onError){
 const frame=document.createElement('iframe');
 frame.title='Printable community circular';
 Object.assign(frame.style,{position:'fixed',inset:'0 auto auto -10000px',width:'800px',height:'500px',border:'0'});
 document.body.append(frame);
 try{
  const doc=frame.contentDocument;doc.title='AirWise community advisory';
  const style=doc.createElement('style');style.textContent='@page{margin:18mm}body{margin:0;color:#111;font:12pt/1.5 system-ui,sans-serif}article{white-space:pre-wrap;overflow-wrap:anywhere}';doc.head.append(style);
  const content=doc.createElement('article');content.textContent=text;doc.body.append(content);
  const win=frame.contentWindow;win.addEventListener('afterprint',()=>frame.remove(),{once:true});win.focus();win.print();
 }catch{frame.remove();onError()}
}
export function mountCommunity(root,ctx){
 root.innerHTML=`<section class="aw-pane"><h2>Community advisory studio</h2><p>Prepare a local air-quality circular for a school or housing society. Marathi and English appear together by default.</p><div class="aw-fields"><label>Audience<select name="audience"><option value="school">School</option><option value="society">Housing society</option></select></label><label>Language<select name="languages"><option value="mr,en">मराठी + English</option><option value="hi,en">हिन्दी + English</option><option value="mr,hi">मराठी + हिन्दी</option><option value="en">English</option><option value="mr">मराठी</option><option value="hi">हिन्दी</option></select></label><label>School or society name (optional)<input maxlength="100" name="organization" placeholder="Institution name"></label></div><p class="aw-small">Uses your selected location’s model grid. Compares upcoming hours at 07:00–11:00 and 12:00–17:00 local time. Coverage counts available forecast hours. <a href="https://www.airnow.gov/publications/activity-guides/air-quality-and-outdoor-activity-guidance-for-schools/" target="_blank" rel="noreferrer">School activity guidance ↗</a></p><label>Review and edit circular<textarea name="circular" rows="15" style="display:block;width:100%;line-height:1.55;margin:8px 0 10px"></textarea></label><div class="aw-actions"><button type="button" class="aw-primary" data-copy>Copy for WhatsApp</button><button type="button" class="action" data-print>Print circular</button><button type="button" class="action" data-rebuild>Regenerate circular</button></div><p class="aw-small" role="status"></p></section>`;
 const q=s=>root.querySelector(s),draft=q('textarea'),feedback=q('[role=status]');let edited=false;
 function refresh(){draft.value=composeAdvisory({...ctx,languages:q('[name=languages]').value.split(','),audience:q('[name=audience]').value,organization:q('[name=organization]').value});edited=false;feedback.textContent=''}
 function changed(){if(edited){feedback.textContent='Your edits are preserved. Regenerate the circular to apply new settings.';return}refresh()}
 for(const control of root.querySelectorAll('select,input'))control.onchange=changed;
 draft.oninput=()=>{edited=true;feedback.textContent='Edited draft'};
 q('[data-rebuild]').onclick=()=>{if(!edited||confirm('Replace your edited circular with the current settings?'))refresh()};
 q('[data-copy]').onclick=async()=>{if(!draft.value.trim()){feedback.textContent='Enter a circular first.';return}try{await navigator.clipboard.writeText(draft.value);feedback.textContent='Circular copied. You can paste it into WhatsApp.'}catch{draft.focus();draft.select();feedback.textContent='The circular is selected. Use your device’s Copy command.'}};
 q('[data-print]').onclick=()=>{if(draft.value.trim())printCircular(draft.value,()=>{feedback.textContent='Printing is unavailable in this browser. Copy the circular to print it.'})};refresh();
}
