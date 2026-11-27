const toolsByView={
  env:[['overview','Local conditions'],['smog','72-hour smog outlook']],
  plan:[['overview','Daily schedule'],['workout','Workout optimizer'],['advisory','Community advisories']],
  compare:[['overview','City comparison'],['commute','Commute corridors']],
  indoor:[['overview','Room simulator'],['sensors','Sensor bridge']]
};
export function resolveView(hash,views){
 const [view,tool]=hash.replace(/^#/,'').split('/');
 if(!Object.hasOwn(views,view))return {view:'earth',tool:'overview'};
 return {view,tool:toolsByView[view]?.some(([key])=>key===tool)?tool:'overview'};
}
export function mountSubnav(main,view,tool){
 const choices=toolsByView[view];if(!choices)return;
 const bar=document.createElement('nav');bar.className='workbench-nav';bar.setAttribute('aria-label','Tools in this view');
 for(const [key,title] of choices){const link=document.createElement('a');link.textContent=title;link.href='#'+view+(key==='overview'?'':'/'+key);if(key===tool)link.setAttribute('aria-current','page');bar.append(link)}
 main.prepend(bar);
}
export async function loadTool(key){
 switch(key){
 case 'workout':return (await import('./exposure-tools.js')).mountWorkout;
 case 'commute':return (await import('./exposure-tools.js')).mountCommute;
 case 'advisory':return (await import('./community.js')).mountCommunity;
 case 'smog':return (await import('./smog.js')).mountSmog;
 case 'sensors':return (await import('./sensors.js')).mountSensors;
 }
}
