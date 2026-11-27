import {createRenderer,createCanvasRenderer,project} from './earth/render.js';

import {route,cameraAt,stageAt,stops,bound,interpolatePlace,wrapLng} from './earth/camera.js';
import {attachRelief} from './earth/relief.js';
const root=new URL('./earth/',import.meta.url);
let texturePromise,geoPromise;
const layerNames={aqi:'AQI',pm25:'PM2.5',pm10:'PM10',o3:'Ozone',temp:'Temperature',wind:'Wind speed',uv:'UV index'};
const layerColors={pm25:'#d8a6f4',pm10:'#ffa272',o3:'#e9c66c',temp:'#f89e78',wind:'#85d8e7',uv:'#bfa5ff'};
function geoData(){
  if(!geoPromise)geoPromise=fetch(new URL('boundaries.json',root)).then(r=>{if(!r.ok)throw Error('Boundaries unavailable');return r.json();}).then(data=>{
    for(const k of ['lines','admin'])data[k]=data[k].map(points=>{
      const lat=points.map(p=>p[1]);return {points,south:Math.min(...lat),north:Math.max(...lat)};
    });return data;
  }).catch(e=>{geoPromise=undefined;throw e;});return geoPromise;
}
function overlay(c,v,geo){
  const labels=v.level===3?geo.states:geo.countries;
  const phiRange=65/Math.max(1,v.r/v.h);
  for(const [lines,color] of [[geo.lines,'rgba(133,207,227,.52)'],...(v.level===3?[[geo.admin,'rgba(191,207,215,.50)']]:[])]){
    c.strokeStyle=color;c.lineWidth=.8;c.beginPath();
    for(const {points,south,north} of lines){
      if(north<v.lat-phiRange||south>v.lat+phiRange)continue;
      let previous=false;
      for(const [lon,lat] of points){const p=project(lat,lon,v);
        if(p.z<=0){previous=false;continue;}
        if(previous)c.lineTo(p.x,p.y);else c.moveTo(p.x,p.y);previous=true;
      }
    }c.stroke();
  }
  c.font='500 '+(v.level===1?9:11)+'px system-ui,sans-serif';c.textAlign='center';c.fillStyle='#a5c9d5';c.strokeStyle='#0c1928';c.lineWidth=2.5;
  const used=[];
  for(const [name,lon,lat] of labels){
    if(!name||Math.abs(lat-v.lat)>phiRange)continue;const p=project(lat,lon,v);
    if(p.z<.25||p.x<28||p.x>v.w-28||p.y<23||p.y>v.h-29||used.some(q=>Math.abs(q.x-p.x)<90&&Math.abs(q.y-p.y)<28))continue;
    used.push(p);const str=name.toUpperCase();c.strokeText(str,p.x,p.y);c.fillText(str,p.x,p.y);
  }
}

function texture(){
  if(!texturePromise)texturePromise=new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>{texturePromise=undefined;reject(Error('Earth texture unavailable'));};i.src=new URL('atlas.webp',root);});
  return texturePromise;
}
function stylesheet(){
  if(document.getElementById('aw-earth-style'))return;
  const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('globe.css',root);link.id='aw-earth-style';document.head.append(link);
}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const wrap=v=>((v+540)%360+360)%360-180;
const mercator=(lat,lon,z)=>{
 const size=256*2**z,phi=clamp(lat,-85.0511,85.0511)*Math.PI/180;
 return [(lon+180)/360*size,(1-Math.asinh(Math.tan(phi))/Math.PI)/2*size];
};
function accent(metric,v,standard){
 if(!Number.isFinite(v)||!String(metric).toLowerCase().includes('aqi'))return [.35,.75,.9];
 const hex=standard==='IN'?(v<=50?'64b864':v<=100?'a3cb71':v<=200?'f4d665':v<=300?'eb9e65':v<=400?'e26965':'ab5964'):(v<=50?'77c797':v<=100?'f2c267':v<=150?'f39865':v<=200?'ee736e':v<=300?'be83d8':'b56f8c');
 return [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255);
}
// Project one local model vector onto the spherical tangent plane, then blend
// that orientation into the north-up Mercator map's east/north basis.
export function screenWindAngle(city,view,fromDegrees){
 const rad=Math.PI/180,to=(fromDegrees+180)*rad;
 const east=Math.sin(to),north=Math.cos(to),lat=city.lat*rad,c=view.lat*rad,dl=(city.lon-view.lon)*rad;
 const ex=east*Math.cos(dl)-north*Math.sin(lat)*Math.sin(dl);
 const up=east*Math.sin(c)*Math.sin(dl)+north*(Math.cos(lat)*Math.cos(c)+Math.sin(lat)*Math.sin(c)*Math.cos(dl));
 const blend=view.blend||0;
 return Math.atan2(-up*(1-blend)-north*blend,ex*(1-blend)+east*blend)/rad;
}
function instrument(ink,v,geo,outline){
 const d=Math.min(devicePixelRatio||1,2);
 if(ink.width!==Math.round(v.w*d)||ink.height!==Math.round(v.h*d)){ink.width=Math.round(v.w*d);ink.height=Math.round(v.h*d);}
 const c=ink.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,v.w,v.h);
 let seed=4631;const rand=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
 for(let i=0;i<Math.min(320,v.w*v.h/2100);i++){
   const x=rand()*v.w,y=rand()*v.h,rad=rand(),opacity=rand();
   if(Math.hypot(x-v.cx,y-v.cy)<v.r+1)continue;
   c.fillStyle='rgba(189,221,244,'+(.16+opacity*.47)+')';c.fillRect(x,y,.45+rad*1.1,.45+rad*1.1);
 }
 if(v.level!==0){
   if(geo)overlay(c,v,geo);
   if(Array.isArray(outline)){
     c.strokeStyle='rgba(163,241,221,.89)';c.lineWidth=1.7;c.beginPath();
     for(const ring of outline){let connected=false;for(const pair of ring){const p=project(pair[1],pair[0],v);if(p.z<=0){connected=false;continue}if(connected)c.lineTo(p.x,p.y);else c.moveTo(p.x,p.y);connected=true}}
     c.stroke();
   }
   return;
 }
 c.save();c.translate(v.cx,v.cy); c.lineWidth=.8;
 for(const [radius,color] of [[1.09,'rgba(127,199,229,.16)'],[1.14,'rgba(127,199,229,.07)']]){
   c.beginPath();c.strokeStyle=color;c.arc(0,0,v.r*radius,0,2*Math.PI);c.stroke();
 }
 for(let i=0;i<96;i++){const a=i*2*Math.PI/96,n=i%8===0?6:2.7;
   c.strokeStyle=i%8===0?'rgba(129,209,239,.5)':'rgba(102,177,201,.24)';c.beginPath();c.moveTo(Math.cos(a)*v.r*1.09,Math.sin(a)*v.r*1.09);c.lineTo(Math.cos(a)*(v.r*1.09+n),Math.sin(a)*(v.r*1.09+n));c.stroke();}
 c.rotate(-.32);c.strokeStyle='rgba(91,193,219,.26)';c.beginPath();c.ellipse(0,0,v.r*1.36,v.r*.38,0,0,Math.PI);c.stroke();
 c.strokeStyle='rgba(150,222,243,.10)';c.beginPath();c.ellipse(0,0,v.r*1.36,v.r*.38,0,Math.PI,Math.PI*1.77);c.stroke();c.restore();
}
export function mountGlobe(container,options){
 stylesheet();
 let cfg=options,anchors=route(cfg.city),progress=bound(cfg.progress||0),target=progress;
 let frame=0,dead=false,renderer,geo,drag,priorTime=0,lastProgress=-1,lastReported=-1,retarget=null,lastCamera=null,idleYaw=0,touched=false;
 const host=document.createElement('div');host.className='aw-orbit';
 host.innerHTML='<canvas class="aw-orbit-canvas" tabindex="0" aria-label="Interactive Earth. Scroll to descend or use the arrow keys to change stage."></canvas><div class="aw-orbit-local"><div class="aw-orbit-local-plane"></div></div><canvas class="aw-orbit-ink" aria-hidden="true"></canvas><div class="aw-orbit-markers"></div><div class="aw-orbit-caption"><span></span><span></span></div>';
 container.replaceChildren(host);
 const find=s=>host.querySelector(s);
 let canvas=find('.aw-orbit-canvas');
 const local=find('.aw-orbit-local'),plane=find('.aw-orbit-local-plane'),ink=find('.aw-orbit-ink'),markers=find('.aw-orbit-markers'),caption=find('.aw-orbit-caption').children;
 const relief=attachRelief(local),controller=new AbortController(),events={signal:controller.signal};
 host.style.touchAction='none';
 const tiles=new Map();let tileZoom=-1,tileStatus='',activeKeys=new Set(),tileTimer=0,lastPlacement,wideZoom=-1;
 const active=document.createElement('button');active.className='aw-spot';active.type='button';active.setAttribute('aria-current','location');
 const dot=document.createElement('i'),name=document.createElement('span');active.append(dot,name);markers.append(active);
 const windCue=document.createElement('div');windCue.setAttribute('aria-hidden','true');
 windCue.style.cssText='position:absolute;width:56px;height:20px;color:#b6f0ff;pointer-events:none;transform-origin:0 50%;filter:drop-shadow(0 1px 2px #18394e)';
 windCue.innerHTML='<svg width="56" height="20" viewBox="0 0 56 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 4h31m-5-3 5 3-5 3M6 10h45m-5-3 5 3-5 3M12 16h25m-5-3 5 3-5 3"/></svg>';markers.append(windCue);
 function paintSoon(){if(!dead&&!frame)frame=requestAnimationFrame(draw)}
 function report(state){
   if(state===tileStatus)return;tileStatus=state;
   if(state==='orbit'){caption[0].textContent='NASA Blue Marble / Black Marble · Natural Earth';caption[1].textContent='Historical imagery';return}
   caption[0].innerHTML='<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a> · <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Mapzen terrain</a>';
   caption[1].textContent=state;
 }
 function keyOf(z,x,y){const n=2**z;return z+'/'+((x%n+n)%n)+'/'+y}
 function tileLayout(v,z){
   const center=mercator(v.lat,v.lon,z),s=2**(v.zoom-z),n=2**z;
   const x0=Math.floor((center[0]-v.cx/s)/256),x1=Math.floor((center[0]+(v.w-v.cx)/s)/256);
   const y0=Math.max(0,Math.floor((center[1]-v.cy/s)/256)),y1=Math.min(n-1,Math.floor((center[1]+(v.h-v.cy)/s)/256)),list=[];
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)list.push({key:keyOf(z,x,y),x,y,z,left:(x*256-center[0])*s+v.cx,top:(y*256-center[1])*s+v.cy,size:256*s});
   return list;
 }
 function requestTiles(){
   if(dead||!lastPlacement)return;
   for(const place of lastPlacement){
     if(tiles.has(place.key))continue;
     const img=document.createElement('img');img.alt='';img.decoding='async';img.referrerPolicy='strict-origin-when-cross-origin';img.style.display='none';
     const tile={img,ready:false,failed:false};tiles.set(place.key,tile);
     img.onload=()=>{if(!dead){tile.ready=true;paintSoon()}};img.onerror=()=>{if(!dead){tile.failed=true;paintSoon()}};
     img.src='https://tile.openstreetmap.org/'+place.key+'.png';plane.append(img);
   }
   paintSoon();
 }
 function positionTile(tile,p,layer){
   if(!tile?.ready)return;const s=tile.img.style;s.display='block';s.width=s.height=(p.size+.4)+'px';s.transform='translate3d('+p.left+'px,'+p.top+'px,0)';s.zIndex=String(layer);
 }
 function map(v){
   const z=Math.max(0,Math.min(17,Math.floor(v.zoom)));
   lastPlacement=tileLayout(v,z);
   const key=lastPlacement.map(t=>t.key).join('|');
   if(key!==host.dataset.tileSet){
     host.dataset.tileSet=key;clearTimeout(tileTimer);tileTimer=setTimeout(requestTiles,100);
     if(tileZoom!==z){wideZoom=tileZoom;tileZoom=z}
   }
   for(const tile of tiles.values())tile.img.style.display='none';
   activeKeys=new Set(lastPlacement.map(t=>t.key));
   if(wideZoom>=0&&Math.abs(wideZoom-z)<=2){
     for(const t of tileLayout(v,wideZoom)){const item=tiles.get(t.key);if(item?.ready){activeKeys.add(t.key);positionTile(item,t,0)}}
   }
   let ready=0,failed=0;
   for(const p of lastPlacement){const t=tiles.get(p.key);if(t?.ready){ready++;positionTile(t,p,1)}else if(t?.failed)failed++}
   if(tiles.size>72)for(const [k,t] of tiles){if(tiles.size<=52)break;if(!activeKeys.has(k)){t.img.onload=t.img.onerror=null;t.img.remove();tiles.delete(k)}}
   report(failed&&ready===0?'Street tiles unavailable · satellite overview':ready===lastPlacement.length?'Street cartography · terrain where available':'Loading local map detail');
   relief.draw({lat:v.lat,lon:v.lon,zoom:v.zoom,width:v.w,height:v.h,cx:v.cx,cy:v.cy,opacity:v.blend});
   return ready===lastPlacement.length;
 }
 function draw(time){
   frame=0;if(dead||!host.clientWidth||!host.clientHeight)return;
   const dt=Math.min(50,Math.max(1,priorTime?time-priorTime:16));priorTime=time;
   if(Math.abs(target-progress)>.000025)progress+= (target-progress)*(1-Math.exp(-dt/75));else progress=target;
   const v=cameraAt(progress,anchors,host.clientWidth,host.clientHeight);
   if(!touched&&progress===0&&cfg.motion&&renderer?.type==='WebGL'){idleYaw=wrapLng(idleYaw+dt*.0007)}
   v.lon=wrapLng(v.lon+idleYaw*Math.max(0,1-progress/.15)**2);
   if(retarget){const f=bound((time-retarget.time)/420),k=f*f*(3-2*f),c=interpolatePlace(retarget.pose,v,k);Object.assign(v,c);if(f>=1)retarget=null}
   cfg.onCamera?.(v);
   lastCamera={...v};v.accent=accent(cfg.metric,cfg.value,cfg.standard);
   local.style.opacity=String(v.blend);
   const complete=v.blend>0?map(v):false;
   if(v.blend===0){clearTimeout(tileTimer);lastPlacement=null;host.dataset.tileSet='';relief.draw(null);report('orbit')}
   const globeVisible=v.blend<1||!complete;
   canvas.style.opacity=globeVisible?'1':'0';if(globeVisible)renderer?.draw(v);
   ink.style.opacity=String(1-v.blend);
   if(v.blend<.999||!complete)instrument(ink,v,v.blend<.98?geo:null,v.level===2?cfg.city.hierarchy?.countryOutline:v.level===3?cfg.city.hierarchy?.regionOutline:null);
   else if(ink.width!==Math.round(v.w*Math.min(devicePixelRatio||1,2)))ink.width=Math.round(v.w*Math.min(devicePixelRatio||1,2));
   const city=cfg.city,p=project(city.lat,city.lon,v);
   if(v.blend>0){const a=mercator(city.lat,city.lon,v.zoom),b=mercator(v.lat,v.lon,v.zoom),world=256*2**v.zoom;const dx=a[0]-b[0];p.x=(1-v.blend)*p.x+v.blend*(v.cx+dx-Math.round(dx/world)*world);p.y=(1-v.blend)*p.y+v.blend*(v.cy+a[1]-b[1])}
   active.style.display=p.z>0&&p.x>=0&&p.x<v.w&&p.y>=0&&p.y<v.h?'grid':'none';
   active.style.left=p.x+'px';active.style.top=p.y+'px';active.classList.toggle('aw-tip-left',p.x>v.w-170);
   const value=Number.isFinite(cfg.value)?' · '+(layerNames[cfg.metric]||cfg.metric)+' '+Number(cfg.value.toFixed(1)):'';
   const windActive=cfg.metric==='wind'&&Number.isFinite(cfg.windDirection)&&Number.isFinite(cfg.value)&&cfg.value>0;
   windCue.style.display=windActive&&active.style.display==='grid'?'block':'none';
   if(windActive){
     windCue.style.left=p.x+'px';windCue.style.top=(p.y-10)+'px';
     windCue.style.transform='rotate('+screenWindAngle(city,v,cfg.windDirection)+'deg) scaleX('+Math.min(1.5,.6+cfg.value/60)+')';
   }
   name.textContent=city.name+value+(windActive?' · from '+Math.round(cfg.windDirection)+'°':'');active.title=city.name+value+' '+(cfg.unit||'')+(windActive?' · modelled wind vector at destination':'');active.setAttribute('aria-label','Active location: '+city.name);
   active.style.setProperty('--point',layerColors[cfg.metric]||'rgb('+v.accent.map(x=>Math.round(x*255)).join(',')+')');
   container.dataset.progress=String(progress);container.dataset.camera=[v.lat,v.lon,v.zoom].map(x=>x.toFixed(5)).join(',');
   if(lastProgress!==progress||lastReported!==v.level){lastProgress=progress;lastReported=v.level;cfg.onProgress?.(progress,v.level)}
   if(progress!==target||retarget||(!touched&&progress===0&&cfg.motion&&renderer?.type==='WebGL'&&!document.hidden))paintSoon();
 }
 function setProgress(p,{animate=false}={}){if(!Number.isFinite(p))return;touched=true;target=bound(p);if(!animate||!cfg.motion)progress=target;paintSoon()}
 active.onclick=()=>setProgress(stops[Math.min(5,stageAt(target)+1)],{animate:true});
 function scrub(delta){setProgress(target+delta,{animate:true})}
 host.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey)return;e.preventDefault();const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?host.clientHeight:1);scrub(dy/Math.max(1900,4*host.clientHeight))},{...events,passive:false});
 host.addEventListener('pointerdown',e=>{if(e.isPrimary===false||e.target.closest('button,a,select'))return;drag={id:e.pointerId,y:e.clientY,x:e.clientX};host.setPointerCapture(e.pointerId)},events);
 host.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const dy=drag.y-e.clientY,dx=e.clientX-drag.x;drag.y=e.clientY;drag.x=e.clientX;if(progress<.15&&Math.abs(dx)>Math.abs(dy)){touched=true;idleYaw=wrapLng(idleYaw-dx*120/Math.max(240,host.clientWidth));paintSoon();return}scrub(dy/Math.max(850,host.clientHeight*2.3))},events);
 for(const type of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(type,()=>drag=null,events);
 host.addEventListener('keydown',e=>{const level=stageAt(target);const pos={ArrowUp:stops[Math.max(0,level-1)],ArrowDown:stops[Math.min(5,level+1)],ArrowLeft:stops[Math.max(0,level-1)],ArrowRight:stops[Math.min(5,level+1)],Home:0,End:1};if(Object.hasOwn(pos,e.key)){e.preventDefault();setProgress(pos[e.key],{animate:true})}},events);
 const observer=new ResizeObserver(paintSoon);observer.observe(host);
 geoData().then(g=>{if(!dead){geo=g;paintSoon()}}).catch(()=>{});
 texture().then(img=>{
   if(dead)return;
   const fallback=()=>{const newCanvas=canvas.cloneNode(false);canvas.replaceWith(newCanvas);canvas=newCanvas;return createCanvasRenderer(canvas,img)};
   renderer=createRenderer(canvas,img,fallback);host.dataset.renderer=renderer.type;
   canvas.addEventListener('webglcontextlost',e=>{if(dead)return;e.preventDefault();renderer=fallback();host.dataset.renderer=renderer.type;paintSoon()},events);paintSoon();
 }).catch(()=>{if(!dead)caption[1].textContent='Earth imagery unavailable · geographic reference only'});
 paintSoon();
 function clean(){dead=true;controller.abort();observer.disconnect();cancelAnimationFrame(frame);clearTimeout(tileTimer);for(const t of tiles.values()){t.img.onload=t.img.onerror=null}tiles.clear();relief.destroy();renderer?.dispose();host.remove()}
 clean.setProgress=setProgress;
 clean.update=next=>{
   if(next.city!==cfg.city){
     if(lastCamera&&next.motion)retarget={pose:lastCamera,time:performance.now()};anchors=route(next.city);
   }
   cfg={...cfg,...next};if(!cfg.motion)progress=target;paintSoon();
 };
 return clean;
}
