// Mapzen Terrarium elevation. The canvas carries only terrain shading, never streets or measurements.
export const elevation=(r,g,b)=>r*256+g+b/256-32768;
export function tileFrame({lat,lon,zoom,width,height,cx=width/2,cy=height/2}){
  const z=Math.max(0,Math.min(12,Math.floor(zoom)-2)),count=2**z;
  const size=256*2**(zoom-z);
  const x=(lon+180)/360*count;
  const y=(1-Math.asinh(Math.tan(Math.max(-85.0511,Math.min(85.0511,lat))*Math.PI/180))/Math.PI)/2*count;
  const tiles=[];
  for(let j=Math.max(0,Math.floor(y-cy/size));j<=Math.min(count-1,Math.floor(y+(height-cy)/size));j++){
    for(let i=Math.floor(x-cx/size);i<=Math.floor(x+(width-cx)/size);i++){
      const col=((i%count)+count)%count;
      tiles.push({key:z+'/'+col+'/'+j,z,row:j,left:cx+(i-x)*size,top:cy+(j-y)*size,size});
    }
  }
  return tiles;
}
export function hillshade(bytes,width,height,spacing){
  const shades=new Uint8ClampedArray(bytes.length);
  const sample=(x,y)=>{const i=4*(y*width+x);return elevation(bytes[i],bytes[i+1],bytes[i+2])};
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const west=Math.max(x-1,0),east=Math.min(x+1,width-1),north=Math.max(0,y-1),south=Math.min(height-1,y+1);
    const dx=(sample(east,y)-sample(west,y))/(Math.max(1,east-west)*spacing);
    const dy=(sample(x,south)-sample(x,north))/(Math.max(1,south-north)*spacing);
    const slope=(dx+dy)/Math.sqrt(2+2*(dx*dx+dy*dy));
    const i=4*(y*width+x),tone=slope>0?255:0;
    shades[i]=tone;shades[i+1]=tone;shades[i+2]=tone;shades[i+3]=Math.min(140,Math.abs(slope)*180);
  }
  return shades;
}
function shadeTile(image,z,row){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=false;ctx.drawImage(image,0,0,128,128);
  const pixels=ctx.getImageData(0,0,128,128);
  const phi=Math.atan(Math.sinh(Math.PI*(1-2*(row+.5)/2**z)));
  const spacing=40075016.686*Math.cos(phi)/(128*2**z);
  pixels.data.set(hillshade(pixels.data,128,128,spacing));ctx.putImageData(pixels,0,0);return canvas;
}
export function attachRelief(host){
  const canvas=document.createElement('canvas');canvas.className='terrain-relief';canvas.setAttribute('aria-hidden','true');
  Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'3'});
  host.append(canvas);
  const ctx=canvas.getContext('2d'),cache=new Map();
  let frame,tiles=[],key='',timer,disposed=false;
  function paint(){
    if(disposed||!ctx||!frame)return;
    const w=Math.round(frame.width),h=Math.round(frame.height);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    ctx.clearRect(0,0,w,h);
    for(const tile of tiles){const shaded=cache.get(tile.key)?.shaded;if(shaded)ctx.drawImage(shaded,tile.left,tile.top,tile.size+.2,tile.size+.2)}
  }
  function fetchTiles(){
    for(const tile of tiles){
      if(cache.has(tile.key))continue;
      const image=new Image(),entry={image};cache.set(tile.key,entry);
      image.crossOrigin='anonymous';image.decoding='async';
      image.onload=()=>{if(disposed)return;try{entry.shaded=shadeTile(image,tile.z,tile.row)}catch{}entry.image=null;paint()};
      image.onerror=()=>{entry.image=null};
      image.src='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+tile.key+'.png';
    }
    if(cache.size>28){const visible=new Set(tiles.map(t=>t.key));for(const [id,e] of cache){if(cache.size<=20)break;if(!visible.has(id)&&!e.image)cache.delete(id)}}
  }
  return {draw(next){
    if(disposed)return;frame=next;
    if(!next||next.opacity<=0||next.zoom<6||Math.abs(next.lat)>85.0511){
      canvas.style.display='none';clearTimeout(timer);key='';tiles=[];return;
    }
    canvas.style.display='';canvas.style.opacity=String(next.opacity);tiles=tileFrame(next);paint();
    const signature=tiles.map(t=>t.key).join(' ');
    if(signature!==key){key=signature;clearTimeout(timer);timer=setTimeout(fetchTiles,240)}
  },destroy(){disposed=true;clearTimeout(timer);for(const e of cache.values())if(e.image){e.image.onload=e.image.onerror=null;e.image.removeAttribute('src')}cache.clear();canvas.remove()}};
}
