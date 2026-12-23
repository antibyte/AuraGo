// Pure navigation contract, shared by the renderer and deterministic tests.
import {interiors,stations,surfaces} from './sysworld-layout.js';
import {PODIUM,podiumAt,lobbyPassage} from './sysworld-lobbies.js';
import {walkHeight,walkFree} from './sysworld-island-city-walk.js';
export {interiors,stations,tramWaypoints,dronePad} from './sysworld-layout.js';
// Ground-level solids of the buildings are walls with door gaps (sysworld-lobbies.js) and the landmarks' feet
// (sysworld-island-city-layout.js); only the beacon's shaft is a plain circle here.
export function buildingFloor(x,z){return podiumAt(x,z)?PODIUM:0;}
function solidBuilding(x,z,districts){
  return districts.some(d=>d.id==='operations'&&Math.hypot(x-d.x,z-d.z)<3);
}
export function roomAt(x,z){return interiors.find(r=>Math.abs(x-r.x)<r.width/2&&Math.abs(z-r.z)<r.depth/2);}
// Plan height of the floor (sysworld-island-city-walk.js), pavilion rooms and station platforms included.
export function groundHeight(x,z){
  if(roomAt(x,z))return surfaces.room;
  for(const s of stations){const rotated=!!s.angle&&Math.abs(s.angle)!==Math.PI;
    if(Math.abs(x-s.platformX)<(rotated?2:4.5)&&Math.abs(z-s.platformZ)<(rotated?4.5:2))return walkHeight(x,z)+.3;}
  return walkHeight(x,z);
}
export function canWalk(x,z,from,doorOpen,districts){
  if(Math.abs(x)>84||z < -90||z > 79)return false;
  const next=roomAt(x,z),prev=roomAt(from.x,from.z);
  if(next||prev){
    const r=next||prev;
    if(next?.id!==prev?.id){
      // Only the 3.2 m door opening connects the outside and the room.
      if(Math.abs(x-r.x)>1.15||Math.abs(from.x-r.x)>1.15||Math.min((z-r.doorZ)*r.front,(from.z-r.doorZ)*r.front)<-.9||!doorOpen(r.id))return false;
    }
    if(next && (Math.abs(x-r.x)>5.55||(z-r.z)*r.front < -5.55))return false;
    return true;
  }
  // No open water, no retaining wall, no step that is too high (podium edges close everywhere but at the stairs),
  // no lobby wall, doors only when open.
  if(!walkFree(from,{x,z})||!lobbyPassage(from,{x,z},doorOpen))return false;
  return !solidBuilding(x,z,districts);
}
export function daylight(mode,date=new Date()){
  const hour=mode==='day'?12:mode==='evening'?18.5:mode==='night'?0:date.getHours()+date.getMinutes()/60;
  return {hour,amount:Math.max(0,Math.min(1,Math.sin((hour-6)/12*Math.PI)*1.5)),evening:Math.max(0,1-Math.abs(hour-18.5)/2)};
}
