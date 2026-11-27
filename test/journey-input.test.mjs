import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountJourney} from '../public/journey.js';
// A deliberately small DOM for journey input tests. Layout, images, pixel drawing,
// hardware gestures and WebGL are not implemented. All event handlers are the app's.
const voidTags = new Set(['input','img','link','br','hr','meta']);
function createJourneyDOM(t, {width=960,height=540,reduced=false}={}) {
  let clock=1000, frameId=0;
  const cleanups=[];
  t.after(()=>{ for(const fn of cleanups.reverse()) fn(); });
  const frames=new Map(), observers=new Set();
  const dimensions={width,height};
  function install(name,value) {
    const previous=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});
    cleanups.push(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name]);
  }
  function simpleMatch(node, selector) {
    return selector.split(',').some(raw=>{
      const s=raw.trim();
      if(s.startsWith('.'))return node.className.split(' ').includes(s.slice(1));
      if(s.startsWith('#'))return node.id===s.slice(1);
      if(s.startsWith('[')){
        const m=/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/.exec(s);
        return m && node.attrs.has(m[1]) && (m[2]===undefined||node.attrs.get(m[1])===m[2]);
      }
      return node.tag===s.toLowerCase();
    });
  }
  class Element extends EventTarget {
    constructor(tag){
      super();this.tag=tag;this.id='';this.className='';this.attrs=new Map();this.dataset={};
      this.children=[];this.parentNode=null;this.hidden=false;this.textContent='';this.value='';
      this.style={setProperty(key,value){this[key]=value;}};
      this.classList={toggle:(key,on)=>{
        const set=new Set(this.className.split(' ').filter(Boolean));
        if(on??!set.has(key))set.add(key);else set.delete(key);
        this.className=[...set].join(' ');
      }};
    }
    get clientWidth(){return dimensions.width;}
    get clientHeight(){return dimensions.height;}
    get isConnected(){return !!this.parentNode;}
    getBoundingClientRect(){return {x:0,y:0,left:0,top:0,width:this.clientWidth,height:this.clientHeight,right:this.clientWidth,bottom:this.clientHeight};}
    setPointerCapture(){}
    releasePointerCapture(){}
    hasPointerCapture(){return true;}
    setAttribute(k,v){
      this.attrs.set(k,String(v));
      if(k==='id')this.id=v;
      if(k==='class')this.className=v;
      if(k==='hidden')this.hidden=true;
      if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(v);
    }
    getAttribute(k){return this.attrs.get(k)??null;}
    append(...nodes){for(const n of nodes){if(n instanceof Element){this.children.push(n);n.parentNode=this;}}}
    replaceChildren(...nodes){this.children.forEach(n=>n.parentNode=null);this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}}
    closest(s){return simpleMatch(this,s)?this:this.parentNode?.closest(s)??null;}
    querySelectorAll(s){return this.children.flatMap(n=>[...(simpleMatch(n,s)?[n]:[]),...n.querySelectorAll(s)]);}
    querySelector(s){return this.querySelectorAll(s)[0]??null;}
    set innerHTML(html){
      this.replaceChildren();const stack=[this];
      for(const token of html.match(/<[^>]+>|[^<]+/g)||[]){
        if(token.startsWith('</')){if(stack.length>1)stack.pop();continue;}
        if(!token.startsWith('<')){stack.at(-1).textContent+=token;continue;}
        const tag=token.match(/^<([\w-]+)/)?.[1];if(!tag)continue;
        const child=new Element(tag);
        for(const m of token.slice(tag.length+1,-1).matchAll(/([\w:-]+)(?:="([^"]*)"|='([^']*)')?/g))child.setAttribute(m[1],m[2]??m[3]??'');
        stack.at(-1).append(child);if(!voidTags.has(tag))stack.push(child);
      }
    }
    getContext(type){
      if(type!=='2d')return null;
      return new Proxy({}, {get(target,k){return target[k]??(()=>{});}});
    }
    fire(name,fields={}){
      const event=new Event(name,{cancelable:true});
      Object.assign(event,fields);
      this.dispatchEvent(event);this['on'+name]?.(event);return event;
    }
  }
  const head=new Element('head'), body=new Element('body'),host=new Element('main');body.append(host);
  const media=new EventTarget();media.matches=reduced;
  install('window',Object.assign(new EventTarget(),{devicePixelRatio:1,innerHeight:height,innerWidth:width,matchMedia:()=>media}));
  install('document',{head,body,createElement:tag=>new Element(tag),getElementById:id=>head.querySelector('#'+id)||body.querySelector('#'+id)});
  install('devicePixelRatio',1);install('matchMedia',()=>media);
  install('requestAnimationFrame',fn=>{frames.set(++frameId,fn);return frameId;});
  install('cancelAnimationFrame',id=>frames.delete(id));
  install('Image',class {set src(_){}});
  install('ResizeObserver',class {constructor(fn){this.fn=fn;}observe(){observers.add(this.fn);}disconnect(){observers.delete(this.fn);}});
  install('fetch',async()=>({ok:false,status:503}));
  t.mock.method(performance,'now',()=>clock);
  return {host,media,onCleanup:fn=>cleanups.push(fn),resize(w,h){dimensions.width=w;dimensions.height=h;for(const fn of observers)fn([]);},tick(n=1){for(let i=0;i<n;i++){clock+=16;const work=[...frames.values()];frames.clear();work.forEach(fn=>fn(clock));}},queued:()=>frames.size};
}


const mumbai={name:'Mumbai',lat:19.076,lon:72.878,region:'Maharashtra',country:'India',hierarchy:{continent:'Asia',country:'India',region:'Maharashtra',city:'Mumbai',locality:'Bandra'}};
const london={name:'London',lat:51.507,lon:-.128,region:'England',country:'United Kingdom',hierarchy:{continent:'Europe',country:'United Kingdom',region:'England',city:'London',locality:'Westminster'}};
function mount(t,{width,height,reduced=false,progress=0}={}) {
  const dom=createJourneyDOM(t,{width,height,reduced});
  let context={city:mumbai,metric:'aqi',value:48,unit:'index',standard:'US',origin:'example',motion:!reduced,progress,status:'modelled',data:{now:{time:1770000000},timezone:'Asia/Kolkata'}};
  const changes=[],layers=[];
  const cleanup=mountJourney(dom.host,context,{progress:(p,step)=>{changes.push({p,step});},select:()=>{},environment:async()=>null,layer:v=>layers.push(v),motion:()=>{}});
  dom.onCleanup(cleanup);
  const find=s=>{const node=dom.host.querySelector(s);assert.ok(node,'Missing control '+s);return node;};
  const setSlider=value=>{const slider=find('#flight-slider');slider.value=String(value);slider.fire('input');};
  const update=patch=>{context={...context,...patch};cleanup.update(context);};
  dom.tick(2);
  return {...dom,find,setSlider,update,changes,layers,current:()=>changes.at(-1),stops:()=>dom.host.querySelectorAll('[data-stop]')};
}

test('Drag slider across all six stages, reverse to orbit, and keep HUD and current step aligned',t=>{
  const f=mount(t);
  const cases=[[0,'Global Earth','Earth'],[225,'Continent','Asia'],[375,'Country','India'],[525,'State / Region','Maharashtra'],[700,'City','Mumbai'],[1000,'Local Area','Bandra']];
  for(const [value,stage,place] of [...cases,...cases.slice(0,-1).reverse()]){
    f.setSlider(value);f.tick(60);
    assert.equal(f.find('#flight-stage').textContent,stage);assert.equal(f.find('#flight-place').textContent,place);
    assert.equal(f.find('#flight-percent').textContent,Math.round(value/10)+'%');
    assert.equal(f.stops().filter(b=>b.getAttribute('aria-current')==='step').length,1);
    assert.equal(f.current().p,value/1000);
  }
});
test('Wheel scroll descends continuously and reversed input ascends',t=>{
  const f=mount(t,{progress:.4}),orbit=f.find('.aw-orbit');
  const wheel=dy=>orbit.fire('wheel',{deltaY:dy,deltaX:0,deltaMode:0,ctrlKey:false});
  const modified=orbit.fire('wheel',{deltaY:100,deltaMode:0,ctrlKey:true});
  assert.equal(modified.defaultPrevented,false);f.tick(10);assert.equal(f.current().p,.4);
  assert.ok(wheel(65).defaultPrevented);f.tick(1);
  const intermediate=f.current().p;f.tick(90);
  const descended=f.current().p;assert.ok(intermediate>.4&&intermediate<descended,'the camera should interpolate the wheel input');assert.ok(descended>.4&&descended<.6,'moderate wheel delta should move within the flight path');
  wheel(-26);f.tick(90);
  assert.ok(f.current().p<descended&&f.current().p>=.4,'opposite delta retraces part of the descent');
});
test('A vertical touch swipe descends and reversing the swipe ascends',t=>{
  const f=mount(t,{width:390,height:690,progress:.45}),orbit=f.find('.aw-orbit');
  function swipe(id,from,to){
    const point=y=>({pointerType:'touch',pointerId:id,clientX:135,clientY:y,isPrimary:true,button:0,buttons:1});
    orbit.fire('pointerdown',point(from));orbit.fire('pointermove',point((from+to)/2));orbit.fire('pointermove',point(to));orbit.fire('pointerup',point(to));f.tick(70);
  }
  swipe(1,450,280);const reached=f.current().p;assert.ok(reached>.45,'swiping up descends');
  swipe(2,280,400);assert.ok(f.current().p<reached,'swiping down reverses');
});
test('Reduced-motion stage buttons update accessibly and reach the final locality',t=>{
  const f=mount(t,{reduced:true});
  assert.match(f.find('.flight-hint').textContent,/choose a stage/i);
  f.stops()[5].fire('click');f.tick(1);
  assert.equal(f.current().p,1);assert.equal(f.stops()[5].getAttribute('aria-current'),'step');
  assert.match(f.find('#flight-slider').getAttribute('aria-valuetext'),/100%.*Local Area/);
  f.find('.aw-orbit').fire('keydown',{key:'ArrowLeft'});f.tick(1);
  assert.equal(f.current().step,4);assert.equal(f.find('#flight-place').textContent,'Mumbai');
  f.find('.aw-orbit').fire('keydown',{key:'Home'});f.tick(1);assert.equal(f.current().p,0);
});
test('A location, layer or data update preserves progress and updates the existing renderer and HUD',t=>{
  const f=mount(t,{progress:.7});
  const orbit=f.find('.aw-orbit'),slider=f.find('#flight-slider'),layer=f.find('#flight-layer');
  layer.value='pm25';layer.fire('change');assert.deepEqual(f.layers,['pm25']);
  f.update({city:london,metric:'pm25',unit:'µg/m³',origin:'gps',value:null,data:null,status:'loading'});f.tick(35);
  const [cameraLat,cameraLon]=f.find('#globe').dataset.camera.split(',').map(Number);
  assert.ok(Math.abs(cameraLat-london.lat)<.001 && Math.abs(cameraLon-london.lon)<.001,'camera retargets the London coordinate');
  assert.equal(f.find('.aw-orbit'),orbit);assert.equal(f.find('#flight-slider'),slider);
  assert.equal(f.current().p,.7);assert.equal(f.find('#flight-place').textContent,'London');
  assert.match(f.find('#dest-label').textContent,/device/i);assert.match(f.find('#dest-coordinates').textContent,/51\.507° N.*0\.128° W/);
  assert.match(f.find('#metric-time').textContent,/retrieving/i);assert.equal(f.find('#metric-reading').textContent,'—');
  f.update({status:'modelled',value:16,data:{now:{time:1770000000},timezone:'Europe/London'}});f.tick(2);
  assert.match(f.find('#metric-reading').textContent,/16 µg\/m³/);assert.match(f.find('#metric-time').textContent,/Open-Meteo/);assert.equal(f.current().p,.7);
});
test('ResizeObserver recomputes the overlay on mobile dimensions without changing current progress',t=>{
  const f=mount(t,{width:960,height:560,progress:.375}),ink=f.find('.aw-orbit-ink');
  assert.equal(ink.width,960);assert.equal(ink.height,560);
  f.resize(360,620);f.tick(3);
  assert.equal(ink.width,360);assert.equal(ink.height,620);assert.equal(f.current().p,.375);
  assert.equal(f.find('#flight-stage').textContent,'Country');
});
