const rad=Math.PI/180;
export const thresholds=[0,.15,.30,.45,.60,.80];
export const stops=[0,.225,.375,.525,.70,1];
export const bound=p=>Math.max(0,Math.min(1,p));
export const stageAt=p=>Math.max(0,thresholds.filter(s=>p>=s).length-1);
export const smooth=p=>{const x=bound(p);return x*x*(3-2*x)};
export const wrapLng=lng=>((lng+180)%360+360)%360-180;
export function interpolatePlace(a,b,t){
 const delta=wrapLng(b.lon-a.lon);
 return {lat:a.lat+(b.lat-a.lat)*t,lon:wrapLng(a.lon+delta*t)};
}
export function mercator(lat,lon,z){
 const size=256*2**z,phi=Math.max(-85.05112878,Math.min(85.05112878,lat))*rad;
 return [(lon+180)/360*size,(1-Math.asinh(Math.tan(phi))/Math.PI)/2*size];
}
const point=(a,b)=>Number.isFinite(a?.lat)&&Number.isFinite(a?.lon)?a:b;
export function route(city){
 const h=city.hierarchy||{},country=point(h.countryCenter,city),region=point(h.regionCenter,city),continent=point(h.continentCenter,country);
 return [{lat:Math.max(-74,Math.min(74,city.lat*.65+10)),lon:wrapLng(city.lon-24)},continent,{...country,bounds:h.countryBounds},{...region,bounds:h.regionBounds},city,city];
}
export function cameraAt(p,anchors,w,h){
 p=bound(p);
 const i=Math.min(4,stops.findLastIndex(s=>s<=p)),t=(p-stops[i])/(stops[i+1]-stops[i]);
 const center=interpolatePlace(anchors[i],anchors[i+1],smooth(t)),cos=Math.max(.008,Math.cos(center.lat*rad));
 const fit=(anchor,fallback,min,max)=>{
   const extent=anchor.bounds;
   if(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite))return fallback;
   const [west,south,east,north]=extent;
   const width=(east>=west?east-west:east-west+360)*rad*Math.max(.08,Math.cos(anchor.lat*rad));
   const height=(north-south)*rad;
   if(width<=0||height<=0)return fallback;
   return Math.max(min,Math.min(max,.72*w/width,.74*h/height));
 };
 const side=Math.min(w,h);
 const countryRadius=fit(anchors[2],side*4.4,side*1.3,side*12);
 const regionRadius=fit(anchors[3],side*28,countryRadius*1.25,side*58);
 const radii=[Math.min(w*.38,h*.407),Math.min(w,h)*1.15,countryRadius,regionRadius,256*2**11/(2*Math.PI*cos),256*2**16/(2*Math.PI*cos)];
 const r=Math.exp(Math.log(radii[i])+(Math.log(radii[i+1])-Math.log(radii[i]))*t);
 const zoom=Math.log2(r*2*Math.PI*cos/256);
 return {...center,w,h,cx:w*.5,cy:h*.50,r,zoom,level:stageAt(p),blend:Math.abs(center.lat)>85.0511?0:smooth((zoom-4.4)/2.4)};
}
