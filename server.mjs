import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {handleApi} from './api.mjs';

import {fileSensorStore} from './sensor/local-store.mjs';
const localEnv={...process.env,sensorStore:fileSensorStore(process.env.SENSOR_STORAGE_DIR||fileURLToPath(new URL('./.airwise-sensors/',import.meta.url)))};
const root=fileURLToPath(new URL('./public/',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8','.json':'application/json','.geojson':'application/geo+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.ico':'image/x-icon'};
const server=createServer(async(req,res)=>{
  try{
    const origin='http://'+(req.headers.host||'localhost');
    const url=new URL(req.url,origin);
    if(url.pathname.startsWith('/api/')){
      const body=['GET','HEAD'].includes(req.method)?undefined:Readable.toWeb(req);
      const r=await handleApi(new Request(url,{method:req.method,headers:req.headers,...(body?{body,duplex:'half'}:{})}),localEnv,req.socket.remoteAddress);
      res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text());return;
    }
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
    const path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!path.startsWith(resolve(root)+sep)){res.writeHead(404);res.end();return;}
    const content=await readFile(path);
    res.writeHead(200,{'Content-Type':types[extname(path)]??'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'});
    res.end(req.method==='HEAD'?undefined:content);
  }catch(err){res.writeHead(['ENOENT','ENOTDIR','EISDIR'].includes(err.code)?404:400);res.end('Resource unavailable.');}
});
server.requestTimeout=30000;
server.headersTimeout=15000;
const portFlag=process.argv.indexOf('--port');
server.listen(Number(portFlag>=0?process.argv[portFlag+1]:process.env.PORT)||5173,process.env.HOST||'127.0.0.1',()=>console.log(JSON.stringify({event:'listening',address:server.address()})));
