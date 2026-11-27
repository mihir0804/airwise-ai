import {normalizeSensor,sensorFields,compareSensor} from './sensor-schema.js';

export function mountSensors(root,ctx){
 root.innerHTML=`<section class="aw-pane aw-space" aria-label="Room sensor bridge"><h2>Room sensor bridge</h2><p>Inspect device-reported indoor readings beside the outdoor model for the selected location.</p>
 <div class="aw-fields"><label>Input source<select name="source"><option value="json">Paste sensor JSON</option><option value="webhook">Private webhook</option><option value="socket">LAN WebSocket</option><option value="serial">USB serial</option><option value="simulate">Simulated stream</option></select></label></div>
 <div data-controls></div><p class="aw-small" data-status role="status">Waiting for input.</p>
 <section data-output hidden><h3 data-title></h3><p class="aw-small" data-time></p><dl class="aw-stat-row" data-values></dl><p data-comparison></p></section>
 <details><summary>ESP32 payload format and units</summary><p>Send one UTF-8 JSON object per message. USB serial uses newline-delimited JSON at 115200 baud. Include coordinates for outdoor comparison. A BME680 gas channel reports resistance in ohms.</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere" data-schema></pre></details></section>`;
 const select=root.querySelector('[name=source]'),controls=root.querySelector('[data-controls]'),status=root.querySelector('[data-status]'),out=root.querySelector('[data-output]');
 root.querySelector('[data-schema]').textContent=JSON.stringify({device_id:'room-node',source:'physical',timestamp:'<ISO time with timezone>',pm25_ug_m3:'<numeric PMS5003 reading>',temperature_c:'<numeric BME680 reading>',lat:'<optional latitude>',lon:'<optional longitude>'},null,2);
 let generation=0,release=()=>{},reading=null,origin='',refreshTimer=null;
 function stop(){generation++;release();release=()=>{};clearInterval(refreshTimer);refreshTimer=null}
 function showStatus(s){status.textContent=s}
 function showReading(){
   if(!reading)return;out.hidden=false;
   root.querySelector('[data-title]').textContent=reading.source==='simulated'?'Simulated · synthetic values':'Device-reported · '+origin;
   const stale=Date.now()-Date.parse(reading.timestamp)>15*60000;
   root.querySelector('[data-time]').textContent=reading.device_id+' · '+reading.timestamp+(stale?' · stale':'');
   const list=root.querySelector('[data-values]');list.replaceChildren();
   for(const [k,[label,unit]] of Object.entries(sensorFields))if(Number.isFinite(reading[k])){
     const dd=document.createElement('dd'),dt=document.createElement('dt'),group=document.createElement('div');dd.textContent=reading[k]+' '+unit;dt.textContent=label;group.append(dt,dd);list.append(group);
   }
   const d=compareSensor(reading,ctx.data);
   root.querySelector('[data-comparison]').textContent=d.reason||('Outdoor PM2.5 '+d.outdoor.toFixed(1)+' µg/m³ · Open-Meteo model hour '+new Date(d.time*1000).toISOString()+'. Indoor minus outdoor '+(d.delta>0?'+':'')+d.delta.toFixed(1)+' µg/m³. Device and selected coordinates differ by '+d.km.toFixed(1)+' km.');
 }
 function receive(raw,kind){
   if(typeof raw==='string'&&raw.length>8192)throw Error('Payload exceeds 8 KiB.');
   let value=raw;if(typeof raw==='string'){try{value=JSON.parse(raw)}catch{throw Error('Expected valid JSON. Check the payload format below.')}}
   const next=normalizeSensor(value);if(reading?.device_id===next.device_id&&next.timestamp<reading.timestamp){showStatus('Earlier reading ignored.');return}
   reading=next;origin=kind;showReading();showStatus('Reading received.');
 }
 function buttons(start){return '<div class="aw-actions"><button class="aw-primary" data-start>'+start+'</button><button data-stop disabled>Disconnect</button></div>'}
 function setup(){
   stop();reading=null;out.hidden=true;showStatus('Waiting for input.');
   const source=select.value;
   const content={
    json:'<label>Measurement payload<textarea rows="4" name="packet" placeholder="Paste your device JSON"></textarea></label><div class="aw-actions"><button class="aw-primary" data-start>Inspect payload</button></div>',
    webhook:'<p>Read the latest private device sample every ten seconds. The read token stays in this view for the connection.</p><label>Bridge read token<input name="readToken" type="password" autocomplete="off"></label>'+buttons('Connect to webhook'),
    socket:'<p>Connect to a real sensor gateway that publishes one JSON object per WebSocket text message. HTTPS pages require a secure gateway.</p><label>Gateway URL<input name="gateway" placeholder="wss://your-gateway.example/sensor"></label>'+buttons('Connect to gateway'),
    serial:'<p>Choose a USB serial port connected to a node that sends JSON lines.</p>'+buttons('Choose USB port'),
    simulate:'<p>Synthetic examples run on this device. They are excluded from outdoor comparisons and webhook storage.</p>'+buttons('Start simulation')
   };
   controls.innerHTML=content[source];
   const start=controls.querySelector('[data-start]'),end=controls.querySelector('[data-stop]');
   if(source==='serial'&&!navigator.serial){start.disabled=true;showStatus('Web Serial unavailable. Choose JSON, WebSocket or the webhook instead.')}
   function disconnected(message){stop();start.disabled=false;if(end)end.disabled=true;showStatus(message)}
   if(end)end.onclick=()=>disconnected('Disconnected. Last accepted reading remains visible.');
   start.onclick=async()=>{
     if(source==='json'){try{receive(controls.querySelector('[name=packet]').value,'imported JSON')}catch(e){showStatus(e.message)}return}
     stop();const current=generation;reading=null;out.hidden=true;start.disabled=true;end.disabled=false;
     const active=()=>generation===current;
     refreshTimer=setInterval(showReading,30000);
     try{
       if(source==='simulate'){
         const push=()=>receive({device_id:'simulation',source:'simulated',timestamp:new Date().toISOString(),pm25_ug_m3:Math.round((16+6*Math.sin(Date.now()/6000))*10)/10,temperature_c:24,humidity_pct:48},'simulation');
         push();const timer=setInterval(push,2000);release=()=>clearInterval(timer);return;
       }
       if(source==='webhook'){
         let token=controls.querySelector('[name=readToken]').value;controls.querySelector('[name=readToken]').value='';
         if(!token)throw Error('Enter the configured read token.');
         const abort=new AbortController();let timer;
         release=()=>{abort.abort();token='';clearTimeout(timer)};
         const poll=async()=>{
           try{
             const r=await fetch('/api/sensors/latest',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(12000)])});
             if(!active())return;const payload=await r.json();if(!active())return;if(!r.ok)throw Error(payload.error||'Bridge unavailable.');
             if(payload.reading)receive(payload.reading,'authenticated webhook');else showStatus('Connected. No device upload yet.');
             timer=setTimeout(poll,10000);
           }catch(e){if(active())disconnected(e.message)}
         };showStatus('Connecting…');await poll();return;
       }
       if(source==='socket'){
         let url;try{url=new URL(controls.querySelector('[name=gateway]').value)}catch{throw Error('Enter a WebSocket URL.')}
         if(!['ws:','wss:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error('Use a ws:// or wss:// gateway URL without credentials or query parameters.');
         if(location.protocol==='https:'&&url.protocol!=='wss:')throw Error('Use wss:// from the HTTPS app.');
         const ws=new WebSocket(url);release=()=>{ws.onclose=ws.onopen=ws.onerror=ws.onmessage=null;ws.close()};
         ws.onopen=()=>showStatus('Connected. Waiting for a JSON message.');ws.onerror=()=>disconnected('Gateway connection failed.');ws.onclose=()=>disconnected('Gateway disconnected.');
         ws.onmessage=e=>{if(!active())return;try{if(typeof e.data!=='string')throw Error('Gateway must send text frames.');receive(e.data,'gateway stream')}catch(err){showStatus(err.message)}};
         showStatus('Connecting…');return;
       }
       const port=await navigator.serial.requestPort();if(!active())return;
       await port.open({baudRate:115200});if(!active()){await port.close();return}
       const reader=port.readable.getReader();release=()=>{void reader.cancel().catch(()=>{})};
       const decoder=new TextDecoder();let buffer='';showStatus('USB connected. Waiting for JSON lines.');
       try{while(active()){
         const {value,done}=await reader.read();if(done||!active())break;
         buffer+=decoder.decode(value,{stream:true});
         const lines=buffer.split('\n');buffer=lines.pop();if(buffer.length>8192)throw Error('Serial input exceeds 8 KiB without a newline.');
         for(const line of lines)if(line.trim())try{receive(line,'USB serial')}catch(e){showStatus(e.message)}
       }}finally{reader.releaseLock();await port.close().catch(()=>{});if(active()){release=()=>{};disconnected('USB stream closed.')}}
     }catch(e){if(active())disconnected(e.message||'Connection failed.')}
   };
 }
 select.onchange=setup;setup();
 return ()=>{stop();select.onchange=null;controls.replaceChildren()};
}
