const DEG = Math.PI / 180;
const vertex = `attribute vec2 corner; void main(){gl_Position=vec4(corner,0.,1.);}`;
const fragment = `precision highp float;
uniform vec2 size; uniform vec2 center; uniform vec2 basis; uniform float radius; uniform vec3 accent; uniform sampler2D atlas;
const float PI=3.14159265359;
void main(){
 vec2 p=(gl_FragCoord.xy-center)/radius;
 float r=length(p);
 if(r>1.){
   float g=exp(-max(0.,r-1.)*52.)*.41+exp(-max(0.,r-1.)*13.)*.08;
   gl_FragColor=vec4(.16,.59,.91,g);return;
 }
 float z=sqrt(max(0.,1.-r*r));float cl=cos(basis.y),sl=sin(basis.y);
 float lat=asin(cl*p.y+sl*z); float lon=basis.x+atan(p.x,cl*z-sl*p.y);
 vec3 terrain=texture2D(atlas,vec2(fract(lon/(2.*PI)+.5),.5-lat/PI)).rgb;
 float light=clamp(dot(vec3(p,z),normalize(vec3(-.49,.62,.54))),-.2,1.);
 vec3 result=terrain*(.58+.61*light)+vec3(.009,.021,.024);
 float rim=pow(1.-z,3.75)*(.70+.2*light);
 result+=mix(vec3(.09,.48,.86),accent,.14)*rim;
 vec2 deg=vec2(lon,lat)*180./PI;
 vec2 rem=abs(mod(deg+7.5,15.)-7.5);
 float grid=(1.-smoothstep(.03,.15,min(rem.x,rem.y)))*.065*z;
 gl_FragColor=vec4(result+vec3(.25,.69,.84)*grid,1.);
}`;
export function project(lat, lon, view) {
  const p = lat*DEG, l = (lon-view.lon)*DEG, c = view.lat*DEG;
  const x=Math.cos(p)*Math.sin(l), y=Math.sin(p)*Math.cos(c)-Math.cos(p)*Math.cos(l)*Math.sin(c);
  const z=Math.sin(p)*Math.sin(c)+Math.cos(p)*Math.cos(l)*Math.cos(c);
  return {x:view.cx+view.r*x,y:view.cy-view.r*y,z};
}
export function createRenderer(canvas, image, fail) {
  let gl;
  try { gl=canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:false,powerPreference:'low-power'}); } catch {}
  if(!gl) return createCanvasRenderer(canvas,image);
  const shaders=[]; const program=gl.createProgram();
  try {
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);shaders.push(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error('Shader compilation failed');
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Shader link failed');
  } catch {shaders.forEach(s=>gl.deleteShader(s));gl.deleteProgram(program);return fail();}
  gl.useProgram(program);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const attr=gl.getAttribLocation(program,'corner');gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
  const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
  const u=Object.fromEntries(['size','center','basis','radius','accent'].map(key=>[key,gl.getUniformLocation(program,key)]));
  return {type:'WebGL', draw(v){
    const ratio=Math.min(window.devicePixelRatio||1,2),w=Math.round(v.w*ratio),h=Math.round(v.h*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    gl.viewport(0,0,w,h);gl.uniform2f(u.size,w,h);gl.uniform2f(u.center,v.cx*ratio,h-v.cy*ratio);gl.uniform2f(u.basis,v.lon*DEG,v.lat*DEG);
    gl.uniform1f(u.radius,v.r*ratio);gl.uniform3fv(u.accent,v.accent);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  },dispose(){gl.deleteTexture(texture);gl.deleteBuffer(buffer);gl.deleteProgram(program);shaders.forEach(s=>gl.deleteShader(s));gl.getExtension('WEBGL_lose_context')?.loseContext();}};
}
export function createCanvasRenderer(canvas,image) {
  const ctx=canvas.getContext('2d'); const ctxRead=document.createElement('canvas');ctxRead.width=1536;ctxRead.height=768;
  const source=ctxRead.getContext('2d',{willReadFrequently:true});source.drawImage(image,0,0,1536,768);const pixels=source.getImageData(0,0,1536,768).data;
  return {type:'Canvas',draw(v){
    const ratio=Math.min(1,700/v.w),w=Math.max(1,Math.round(v.w*ratio)),h=Math.max(1,Math.round(v.h*ratio));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const image=ctx.createImageData(w,h), cl=Math.cos(v.lat*DEG),sl=Math.sin(v.lat*DEG),r=v.r*ratio;
    const cx=v.cx*ratio,cy=v.cy*ratio;
    for(let y=Math.max(0,Math.floor(cy-r-2));y<Math.min(h,Math.ceil(cy+r+2));y++){
      const ny=(cy-y)/r;
      for(let x=Math.max(0,Math.floor(cx-r-2));x<Math.min(w,Math.ceil(cx+r+2));x++){
        const nx=(x-cx)/r,z2=1-nx*nx-ny*ny;if(z2<0)continue;
        const z=Math.sqrt(z2),lat=Math.asin(cl*ny+sl*z),lon=v.lon*DEG+Math.atan2(nx,cl*z-sl*ny);
        const col=((Math.floor((.5+lon/(2*Math.PI))*1536)%1536)+1536)%1536,row=Math.min(767,Math.max(0,Math.floor((.5-lat/Math.PI)*768)));
        const a=(row*1536+col)*4,b=(y*w+x)*4;
        const light=.58+.61*Math.max(-.2,Math.min(1,-.5*nx+.63*ny+.56*z)),rim=(1-z)**3.75;
        image.data[b]=pixels[a]*light+3+25*rim;image.data[b+1]=pixels[a+1]*light+5+90*rim;image.data[b+2]=pixels[a+2]*light+6+172*rim;image.data[b+3]=255;
      }
    }
    ctx.putImageData(image,0,0);
  },dispose(){}};
}
