// Request device coordinates only from an explicit user action. The search fallback
// remains usable on browsers that deny, time out or lack device geolocation.
export function locateDevice({service,accept,manual}){
  if(!service?.getCurrentPosition){manual('Device location is unavailable. Search a city or enter coordinates.');return}
  const denied=err=>manual(err?.code===1?'Location permission was denied. Search a city or enter coordinates.':'Device location unavailable. Search a city or enter coordinates.');
  try{service.getCurrentPosition(({coords})=>{
    const {latitude:lat,longitude:lon}=coords||{};
    if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180){denied();return}
    accept({name:'Device location',lat,lon});
  },denied,{enableHighAccuracy:true,timeout:12000,maximumAge:60000})}catch{denied()}
}
