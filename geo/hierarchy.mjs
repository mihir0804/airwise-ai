import {countryIndex,regionIndex,continentCenters} from './boundary-index.mjs';

const indexScale=10000;
const boundarySource='Natural Earth · 1:50m map units and 1:10m administrative regions (simplified)';
const localitySource='OpenStreetMap contributors via Photon';
const ringCache=new Map();

function decodeRing(encoded) {
  if(ringCache.has(encoded))return ringCache.get(encoded);
  const bytes=atob(encoded),points=[];
  let cursor=0,x=0,y=0;
  function delta(){
    let n=0,shift=0,b;
    do{b=bytes.charCodeAt(cursor++);n+=(b&127)*2**shift;shift+=7}while(b&128);
    return n&1?-(n+1)/2:n/2;
  }
  while(cursor<bytes.length){
    x+=delta();y+=delta();points.push([x/indexScale,y/indexScale]);
  }
  if(ringCache.size>=150)ringCache.delete(ringCache.keys().next().value);
  ringCache.set(encoded,points);return points;
}
function insideRing(lat,lon,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [xi,yi]=ring[i],[xj,yj]=ring[j];
    if((yi>lat)!==(yj>lat)&&lon<(xj-xi)*(lat-yi)/(yj-yi)+xi)inside=!inside;
  }
  return inside;
}
function boundaryHit(index,lat,lon,code){
  for(const record of index){
    if(code&&record[1]!==code)continue;
    for(const polygon of record.at(-1)){
      const [west,south,east,north,x,y,rings]=polygon;
      if(lon<west||lon>east||lat<south||lat>north)continue;
      if(!insideRing(lat,lon,decodeRing(rings[0]))||rings.slice(1).some(r=>insideRing(lat,lon,decodeRing(r))))continue;
      return {record,bounds:[west,south,east,north],center:{lat:y,lon:x},outline:rings.map(decodeRing)};
    }
  }
  return null;
}
export function hierarchyFromBoundaries(lat,lon){
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw RangeError('Invalid geographic coordinates');
  const country=boundaryHit(countryIndex,lat,lon),region=boundaryHit(regionIndex,lat,lon,country?.record[1]);
  const record=country?.record??(region&&countryIndex.find(f=>f[1]===region.record[1]));
  const continent=record?.[2]??null;
  // A small coastal region can be finer than the country coastline. Use the nearest
  // component of that *same verified country* for framing, without moving the target.
  let countryFrame=country;
  if(!countryFrame&&record){
    const polygons=record.at(-1);
    const nearest=polygons.reduce((best,p)=>distanceKm(lat,lon,[p[4],p[5]])<distanceKm(lat,lon,[best[4],best[5]])?p:best,polygons[0]);
    countryFrame={bounds:nearest.slice(0,4),center:{lon:nearest[4],lat:nearest[5]},outline:nearest[6].map(decodeRing)};
  }
  return {lat,lon,continent,country:record?.[0]??null,region:region?.record[0]??null,city:null,locality:null,
    continentCenter:continentCenters[continent]??null,countryCenter:countryFrame?.center??null,regionCenter:region?.center??null,
    countryBounds:countryFrame?.bounds??null,regionBounds:region?.bounds??null,countryOutline:countryFrame?.outline??[],regionOutline:region?.outline??[],
    sources:{boundaries:boundarySource,locality:null},localityStatus:'unavailable'};
}
function distanceKm(lat,lon,p){
  const rad=Math.PI/180;
  const h=Math.sin((p[1]-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(p[1]*rad)*Math.sin((p[0]-lon)*rad/2)**2;
  return 12742*Math.asin(Math.sqrt(Math.min(1,h)));
}
function geoLabel(value){return typeof value==='string'&&value.trim()?value.trim().slice(0,120):null}
export async function resolveHierarchy(lat,lon,fetcher=fetch){
  const result=hierarchyFromBoundaries(lat,lon);
  // Restrict the search radius so offshore coordinates cannot silently inherit a distant settlement.
  const url=new URL('https://photon.komoot.io/reverse');url.search=new URLSearchParams({lat:String(lat),lon:String(lon),radius:'5',lang:'en'}).toString();
  try{
    const r=await fetcher(url,{signal:AbortSignal.timeout(12000),headers:{Accept:'application/json'}});
    if(!r.ok)return result;
    const feature=(await r.json()).features?.[0],point=feature?.geometry?.coordinates;
    if(feature?.geometry?.type!=='Point'||!Array.isArray(point)||!point.every(Number.isFinite)||point.length<2||distanceKm(lat,lon,point)>5)return result;
    const p=feature.properties||{};
    result.country??=geoLabel(p.country);result.region??=geoLabel(p.state);
    result.city=geoLabel(p.city)||(p.type==='city'?geoLabel(p.name):null);
    result.locality=geoLabel(p.locality)||geoLabel(p.district);
    result.sources.locality=localitySource;result.localityStatus=result.city||result.locality?'resolved':'unavailable';
  }catch{/* Country and region containment remain usable when Photon is unavailable. */}
  return result;
}
