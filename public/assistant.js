const sessions = new Map();
const prompts = [
  ['Outdoor run','Can I go for an outdoor run today?'],
  ['Mumbai and Pune','Compare Mumbai and Pune air quality.'],
  ['Plan a low-exposure day','Plan a low-exposure day around my routine.'],
  ['Plan a family commute', 'We drive our child to school. What low-emission alternatives fit today’s air conditions?'],
  ['Find a walking window', 'When should I take a walk in the next 24 hours, and what forecast supports that choice?'],
  ['Improve indoor air', 'What can my family do about indoor air today, and when should we consider opening windows?']
];

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};

function style() {
  if (document.getElementById('aw-copilot-style') || document.querySelector('link[href$="/assistant.css"]')) return;
  const sheet = el('link');
  sheet.id = 'aw-copilot-style';
  sheet.rel = 'stylesheet';
  sheet.href = new URL('./assistant.css', import.meta.url).href;
  document.head.append(sheet);
}
function button(label, cls, fn) {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}
const sessionKey = ctx => [ctx.city.lat, ctx.city.lon, ctx.standard].join('|');
export function clearAssistantHistory() { sessions.clear(); }

function timeLabel(epoch, zone) {
  if (!Number.isFinite(epoch)) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {timeZone: zone || 'UTC', month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(epoch * 1000);
  } catch { return new Date(epoch * 1000).toISOString(); }
}
async function json(url, init = {}) {
  const r = await fetch(url, init);
  if (!r.ok) throw Error(r.status === 429 ? 'Request limit reached. Please retry shortly.' : 'Request failed (HTTP ' + r.status + ').');
  return r.json();
}

export function renderAssistant(container, ctx) {
  style();
  const key = sessionKey(ctx);
  if (!sessions.has(key)) {
    if (sessions.size >= 16) sessions.delete(sessions.keys().next().value);
    sessions.set(key, []);
  }
  const turns = sessions.get(key);
  let disposed = false, active = null;
  const section = el('section','aw-assist');
  const lede = el('div','aw-lede');
  lede.append(el('h1','', 'AirWise AI'), el('p','', 'Ask about outdoor plans, indoor air or a lower-emission routine in ' + ctx.city.name + '.'));
  const chat = el('div','aw-chat');
  const head = el('div','aw-chat-head');
  const name = el('h3','', ctx.city.name + ' conversation');
  name.prepend(el('span','aw-signal'));
  const clear = button('Clear chat','aw-btn', () => {
    turns.length = 0;
    input.value = '';
    draw();
    input.focus();
  });
  head.append(name,clear);
  const thread = el('div','aw-thread');
  thread.setAttribute('role','log');
  thread.setAttribute('aria-label','Conversation');
  thread.setAttribute('aria-live','polite');
  const suggestions = el('div','aw-promptset');
  const choices = el('div','aw-prompts');
  const promptButtons = prompts.map(([label,q]) => {
    const b = button(label,'aw-ask',()=>ask(q));
    const arrow=el('span','','↗'); arrow.setAttribute('aria-hidden','true'); b.append(arrow); return b;
  });
  choices.append(...promptButtons);
  suggestions.append(el('h4','','Explore a question'),choices);
  const form=el('form','aw-form'), compose=el('div','aw-compose');
  const input=el('textarea'); input.rows=1; input.maxLength=1000; input.setAttribute('aria-label','Your question');
  input.placeholder='Ask about the air in ' + ctx.city.name + '…';
  const send=el('button','aw-send','Send'); send.type='submit';
  compose.append(input,send);
  const dataNote=el('p','aw-data-note');
  const stamp=timeLabel(ctx.data?.now?.time,ctx.data?.timezone);
  dataNote.textContent=(stamp ? 'Model time ' + stamp + '. ' : 'Local model time unavailable. ') + 'Your question and selected location go to the assistant. Avoid personal medical details.';
  const shared={};
  if(ctx.prefs?.dailyPlan?.activity)shared.activity=[ctx.prefs.dailyPlan.activity,ctx.prefs.dailyPlan.period].filter(Boolean).join(', ');
  if(ctx.prefs?.roomScenario){
    const room=ctx.prefs.roomScenario;
    shared.household=[Number.isFinite(room.area)&&room.area+' '+room.unit+' room',room.fuel&&room.fuel+' cooking',room.purifier&&'purifier '+room.purifier].filter(Boolean).join(', ');
  }
  const routine=ctx.prefs?.profile;
  if(routine){
    shared.commute=routine.commute;shared.activity=[shared.activity,routine.exercise].filter(Boolean).join(', ');
    shared.household=[shared.household,routine.children&&'children',routine.seniors&&'seniors',routine.sensitivity&&'respiratory sensitivity'].filter(Boolean).join(', ');
  }
  const consent=el('input'); consent.type='checkbox';
  if(Object.keys(shared).length){
    const label=el('label','aw-consent');label.append(consent,document.createTextNode('Share my saved routine and household settings with the assistant for this question.'));form.append(label);
  }
  form.append(compose,dataNote);
  form.addEventListener('submit',e=>{e.preventDefault();ask(input.value);});
  input.addEventListener('input',() => { send.disabled=!!active || !input.value.trim(); });
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}});
  chat.append(head,thread,suggestions,form);
  section.append(lede,chat); container.replaceChildren(section);
  function draw() {
    thread.replaceChildren();
    for (const t of turns) {
      const item=el('div','aw-turn '+(t.user?'user':''));
      item.append(el('small','',t.title),el('p',t.user?'':('aw-answer'+(t.error?' aw-error':'')),t.text));
      if (t.error) item.append(button('Retry','aw-btn',()=>{if(active)return; const at=turns.indexOf(t); if(at>=0)turns.splice(at,1); ask(t.question,false);}));
      thread.append(item);
    }
    if(active) thread.append(el('small','aw-note','Checking local context…'));
    clear.disabled = !!active || !turns.length;
    send.disabled=!!active || !input.value.trim();
    for(const b of promptButtons)b.disabled=!!active;
    thread.scrollTop=thread.scrollHeight;
  }
  async function ask(question,append=true) {
    const q=question.trim();
    if(active || !q || q.length>input.maxLength) return;
    active=new AbortController();
    if(append) turns.push({user:true,title:'You',text:q});
    input.value='';draw();
    const history=turns.slice(0,append?-1:undefined).filter(t=>!t.error).slice(-6).map(t=>({role:t.user?'user':'assistant',text:t.text.slice(0,1000)}));
    const timer=setTimeout(()=>active?.abort(),35000);
    try {
      const response=await json('/api/ask',{method:'POST',headers:{'Content-Type':'application/json'},signal:active.signal,body:JSON.stringify({city:{name:ctx.city.name,lat:ctx.city.lat,lon:ctx.city.lon},standard:ctx.standard,question:q,history,prefs:consent.checked?shared:undefined})});
      if(disposed)return;
      if(typeof response.answer!=='string'||!response.answer.trim())throw Error('The assistant returned an empty answer.');
      const title=response.mode==='gemini'?'Gemini · environmental assistant':'Local guidance · rules-based';
      const answerTime=timeLabel(response.sourceTime,ctx.data?.timezone);
      const note=[response.notice,answerTime && 'Model time '+answerTime].filter(Boolean).join(' · ');
      turns.push({title,text:[response.answer,note].filter(Boolean).join('\n\n')});
    } catch (err) {
      if(disposed)return;
      turns.push({title:'Assistant unavailable',text:err.name==='AbortError'?'The request timed out. Please retry.':err.message,question:q,error:true});
    } finally {
      clearTimeout(timer); active=null;
      if(!disposed){if(turns.length>40)turns.splice(0,turns.length-40);draw();}
    }
  }
  draw();
  return ()=>{disposed=true;active?.abort();};
}

const result=(status,detail)=>({status,detail});
const pass=detail=>result('Passed',detail), fail=detail=>result('Failed',detail), skip=detail=>result('Skipped',detail);
const evaluate=(ok,good,bad)=>ok?pass(good):fail(bad);
const isCoord=(lat,lon)=>Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180;
const suite = [
  ['Air quality feed', 'Checks that the selected coordinates returned modelled pollutant data.'],
  ['Weather feed','Checks the availability of local weather model data.'],
  ['Location search','Resolves a city name and validates the returned coordinates.'],
  ['Environmental data schema','Checks numeric fields and the hourly time axis.'],
  ['US PM2.5 breakpoint','Runs a daily-mean PM2.5 fixture at an EPA breakpoint.'],
  ['Indian AQI completeness','Checks particle coverage, sub-index interpolation and missing hours.'],
  ['Missing-data handling','Checks that null inputs cannot become zero-valued readings.'],
  ['Cache behaviour','Compares two retrieval timestamps inside the configured lifetime.'],
  ['Shared location','Compares the forecast in this view with a fresh request for its coordinates.'],
  ['Planner consistency','Ranks two controlled forecast hours and excludes a missing observation.'],
  ['AI backend configuration','Inspects server health and whether Gemini is configured.'],
  ['Browser storage and navigation','Exercises local storage and checks the visible application shell.']
];

export function createInspectorChecks(ctx,{signal,rendered,request=json}) {
    const url='/api/environment?'+new URLSearchParams({lat:ctx.city.lat,lon:ctx.city.lon});
    const opts={signal,cache:'no-store'};
    let airRequest,healthRequest,mathRequest;
    const env=()=>airRequest??=request(url,opts);
    const health=()=>healthRequest??=request('/api/health',opts);
    const science=()=>mathRequest??=import('./science.js');
    return [
      async()=>evaluate((await env()).providers?.air==='available','Air-quality data available for these coordinates.','Air-quality provider unavailable. Retry when the upstream service recovers.'),
      async()=>evaluate((await env()).providers?.weather==='available','Weather data available for these coordinates.','Weather provider unavailable. Retry when the upstream service recovers.'),
      async()=>{const data=await request('/api/search?q=Pune',opts); return evaluate(Array.isArray(data)&&data.some(v=>v.name&&isCoord(v.lat,v.lon)),'Pune search returned valid coordinates.','No valid coordinates returned. Check geocoding connectivity.');},
      async()=>{const d=await env();return evaluate(Array.isArray(d.hours)&&d.hours.length>0&&d.hours.every((h,i)=>Number.isFinite(h.time)&&(!i||h.time>d.hours[i-1].time)&&['pm25','temp'].every(k=>k in h&&(h[k]===null||Number.isFinite(h[k])))),'Hourly fields are typed and timestamps increase.','Hourly data are missing or fail the expected schema.');},
      async()=>{const {usPm25Index}=await science();return evaluate(usPm25Index(9)===50,'9.0 µg/m³ maps to a PM2.5 sub-index of 50.','Daily PM2.5 fixture failed. Inspect the breakpoint table.');},
      async()=>{const {cpcbIndex}=await science();const rows=Array.from({length:24},(_,i)=>({time:i*3600,pm25:30,pm10:50,no2:40}));return evaluate(cpcbIndex(rows,23*3600).value===50&&cpcbIndex(rows.slice(-2),23*3600).value===null,'Three pollutants pass with full coverage. Two hours are insufficient.','India AQI fixture failed. Review sub-indices and minimum averaging periods.');},
      async()=>{const {usPm25Index,cpcbIndex}=await science();return evaluate(usPm25Index(null)===null&&cpcbIndex([],0).value===null,'Missing US and Indian AQI inputs remain unavailable.','Missing values produced an index. Inspect null handling.');},
      async()=>{const [d,h]=await Promise.all([env(),health()]);if(d.stale||!d.fetchedAt)return skip('Fresh retrieval required to test cache reuse.');if(!Number.isFinite(h.cacheTtlSeconds)||h.cacheTtlSeconds<=0)return skip('A positive cache lifetime is required.');const age=Date.now()-Date.parse(d.fetchedAt);if(!Number.isFinite(age)||age<0||age>=h.cacheTtlSeconds*1000)return skip('Data fall outside the cache reuse interval.');const repeat=await request(url,opts);return evaluate(repeat.fetchedAt===d.fetchedAt,'Repeated retrieval reused the same timestamp within the '+h.cacheTtlSeconds+' s lifetime. Expiry is covered separately in server tests.','Two reads inside the cache lifetime returned different retrieval timestamps.');},
      async()=>{const d=await env();if(!ctx.data?.now||!d.now)return skip('Load environmental data for this city first.');if(ctx.data.now.time!==d.now.time)return skip('Forecast times changed between reads. Refresh the view and retry.');const match=['aqi','pm25','temp'].filter(k=>Number.isFinite(d.now[k]));if(!match.length)return skip('No comparable metrics available.');return evaluate(match.every(k=>d.now[k]===ctx.data.now[k]),'Shared view values match the selected coordinates and forecast time.','Shared data differ from a request for the selected coordinates.');},
      async()=>{const {rankHours}=await import('./decisions.mjs');const ranked=rankHours([{time:3600,pm25:6},{time:7200,pm25:88},{time:10800,pm25:null}],{now:0,zone:'UTC',activity:'run'});return evaluate(ranked.length===2&&ranked[0].time===3600,'Lower-PM2.5 hour ranked first. Missing PM2.5 was excluded.','Planner did not rank the forecast fixture as expected.');},
      async()=>{const h=await health();if(!h.ok)return fail('Server health check failed.');return h.geminiConfigured?pass('Server reports Gemini configuration present. Credential validity requires an actual conversation.'):result('Not configured','Server is reachable. Set a Gemini key and model to enable generative answers.');},
      async()=>{const k='airwise:diagnostic:'+crypto.randomUUID();try{localStorage.setItem(k,'ok');const stored=localStorage.getItem(k)==='ok';const nav=document.querySelector('nav,[role="navigation"]');return evaluate(stored&&rendered()&&!!nav,'Storage round trip, navigation landmark and inspector render passed.','Local storage, the active view or a navigation landmark is unavailable.');}finally{localStorage.removeItem(k);}}
    ];
}

export function renderInspector(container,ctx) {
  style();
  const section=el('section','aw-inspect'),head=el('div','aw-lede');
  head.append(el('h1','','Environment inspector'),el('p','','Test the feeds, calculations and browser features used by AirWise for '+ctx.city.name+'.'));
  const box=el('div','aw-checks'),top=el('div','aw-check-top'),list=el('ol');
  const summary=el('strong','','12 checks available');
  summary.setAttribute('aria-live','polite');
  const run=button('Run checks','aw-send',execute);
  const nodes=suite.map(([title,desc])=>{
    const item=el('li','aw-check'),left=el('div');
    const detail=el('small','',desc),status=el('span','aw-chip','Ready');
    left.append(el('strong','',title),detail); item.append(left,status); list.append(item);
    return {status,detail};
  });
  top.append(summary,run);box.append(top,list);section.append(head,box);container.replaceChildren(section);
  let disposed=false,controller=null;
  async function execute() {
    if(controller)return;
    const start=performance.now();
    controller=new AbortController();
    const signal=controller.signal;
    const timer=setTimeout(()=>controller?.abort(),30000);
    run.disabled=true;summary.textContent='Checking '+ctx.city.name+'…';
    const tasks=createInspectorChecks(ctx,{signal,rendered:()=>section.isConnected});
    const results=await Promise.all(tasks.map(async (test,i)=>{
      const t=performance.now();
      nodes[i].status.textContent='Checking';nodes[i].status.className='aw-chip';
      let r;
      try{r=await test();}catch(err){r=fail(err.name==='AbortError'?'Check timed out. Try again.':String(err.message||'Check failed.'));}
      if(!disposed){nodes[i].status.textContent=r.status;nodes[i].status.className='aw-chip '+(r.status==='Passed'?'pass':r.status==='Failed'?'fail':'skip');nodes[i].detail.textContent=r.detail+' · '+Math.round(performance.now()-t)+' ms';}
      return r;
    }));
    clearTimeout(timer);controller=null;
    if(disposed)return;
    const parts=['Passed','Failed','Skipped','Not configured'].map(status=>[status,results.filter(r=>r.status===status).length]).filter(([,n])=>n).map(([status,n])=>n+' '+status.toLowerCase());
    summary.textContent=parts.join(' · ')+' · '+((performance.now()-start)/1000).toFixed(1)+' s';run.textContent='Run again';run.disabled=false;
  }
  return ()=>{disposed=true;controller?.abort();};
}
