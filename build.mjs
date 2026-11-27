// Produce a self-contained Worker with the same API implementation and assets as the local server.
import {readFile,readdir,mkdir,writeFile,copyFile} from 'node:fs/promises';
import path from 'node:path';
const mime={'.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.html':'text/html','.txt':'text/plain','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
async function entries(dir){const files=await readdir(dir,{withFileTypes:true});return (await Promise.all(files.map(f=>f.isDirectory()?entries(path.join(dir,f.name)):path.join(dir,f.name)))).flat()}
const assets={};
for(const file of await entries('public')){const type=mime[path.extname(file)];if(!type)throw Error('Unsupported asset '+file);assets['/'+path.relative('public',file).split(path.sep).join('/')]=[type,(await readFile(file)).toString('base64')]}
const modules=['public/sensor-schema.js','sensor/webhook.mjs','public/science.js','public/environment-data.js','geo/boundary-index.mjs','geo/hierarchy.mjs','geo/weather-flow.mjs','api.mjs'];
const source=(await Promise.all(modules.map(async file=>(await readFile(file,'utf8')).replace(/^import [^\n]+;$/gm,'').replace(/^export /gm,'')))).join('\n');
const worker=source+'\nconst assets='+JSON.stringify(assets)+';\n'+`
export default { async fetch(request,env) {
  const p=new URL(request.url).pathname;
  if(p.startsWith('/api/'))return handleApi(request,env);
  if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405});
  const entry=assets[p==='/'?'/index.html':p];
  if(!Array.isArray(entry))return new Response('Not found',{status:404});
  return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(entry[1]),c=>c.charCodeAt(0)),{headers:{'Content-Type':entry[0],'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Cache-Control':'no-cache'}});
}};`;
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});await copyFile('.openai/hosting.json','dist/.openai/hosting.json');await writeFile('dist/server/index.js',worker);
console.log('Built worker and '+Object.keys(assets).length+' public assets');
