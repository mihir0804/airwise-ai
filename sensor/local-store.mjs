import {mkdir,rename,readFile,writeFile,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {sensorDevicePattern} from '../public/sensor-schema.js';
export function fileSensorStore(directory){
 let queue=Promise.resolve();
 function filename(id){if(!sensorDevicePattern.test(id))throw Error('Invalid ID');return join(directory,id+'.json')}
 async function read(id){try{return JSON.parse(await readFile(filename(id),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}}
 function put(sample){
   const task=queue.then(async()=>{
     await mkdir(directory,{recursive:true,mode:0o700});
     const current=await read(sample.device_id);
     if(current&&current.timestamp>=sample.timestamp)return;
     const dst=filename(sample.device_id),tmp=dst+'.'+randomUUID()+'.tmp';
     try{await writeFile(tmp,JSON.stringify(sample),{mode:0o600,flag:'wx'});await rename(tmp,dst)}finally{await rm(tmp,{force:true})}
   });
   queue=task.catch(()=>{});return task;
 }
 return {read,put};
}
