import {streets} from './sysworld-layout.js';
import {pedestrianGraph,carriagewayFree,maxLink,kerb,zebras} from './sysworld-ground.js';
import {lobbyGraph,lobbyAt,lobbyGround} from './sysworld-lobbies.js';
import {walkFree} from './sysworld-island-city-walk.js';
import {LINES,ARCH} from './sysworld-waterways.js';
import {livingPlaces,landmarkPlaces} from './sysworld-island-city-places.js';
export {livingPlaces,landmarkPlaces};
// carriagewayFree exempts every zebra corridor along a leg; a start on one zebra may therefore only take
// legs short enough to cross that single street (street band 12 m), never a long diagonal over another crossing.
const stepOff=2*streets.halfWidth;
// True when a point stands in a zebra corridor (opening wide, across the whole street band).
function onZebra(p) {
  return zebras().some(zb=>zb.axis==='x'
    ?Math.abs(p.x-zb.at)<=kerb.opening&&Math.abs(p.z-zb.line)<=streets.halfWidth
    :Math.abs(p.z-zb.at)<=kerb.opening&&Math.abs(p.x-zb.line)<=streets.halfWidth);
}

// Wander targets (streetPoints) are pavement and zebra nodes only: never a stair foot, landing or door porch.
// Residents walk the pavement graph of sysworld-ground.js plus the lobby graph of sysworld-lobbies.js (stair
// feet and landings, porches, entries, inside grid and workpoints). Every static link keeps the 0.35 m step
// rule (built once, on first use); bodies and solids filter links per revision. Inside a lobby a route links
// only to that lobby's inside nodes; outside never to an inside node, so the doors are the only way in.
export function createWayfinder(traffic, floor, catalog=null) {
  const graph=pedestrianGraph(),lobby=lobbyGraph(catalog),base=graph.nodes.length;
  const points=[...graph.nodes,...lobby.nodes].map(n=>({x:n.x,z:n.z,y:floor(n.x,n.z),heading:0,lobby:n.lobby||null,kind:n.kind,cell:n.kind==='grid'||undefined})),cache=new Map();
  // The footbridge: its two heads, each tied to the pavement nodes beside the same canal.
  const bridges=[];
  for(const line of LINES){
    const ends=[-1,1].map(side=>{const x=line+side*4.75;points.push({x,z:ARCH.z,y:floor(x,ARCH.z),heading:0,lobby:null,kind:'bridge'});return points.length-1;});
    bridges.push(ends);
    for(const end of ends)graph.nodes.forEach((n,i)=>{if(Math.abs(n.x-points[end].x)<.1&&Math.abs(n.z-ARCH.z)<20)bridges.push([end,i]);});
  }
  let fixed=null;
  function staticLinks(){
    if(fixed)return fixed;
    const length=(a,b)=>Math.hypot(points[a].x-points[b].x,points[a].z-points[b].z);
    fixed=graph.links.filter(l=>walkable(points[l.a],points[l.b])).map(l=>({a:l.a,b:l.b,length:l.length}));
    for(const [a,b]of lobby.links)if(walkable(points[base+a],points[base+b]))fixed.push({a:base+a,b:base+b,length:length(base+a,base+b)});
    for(const [a,b]of bridges)if(walkFree(points[a],points[b]))fixed.push({a,b,length:length(a,b)});
    lobby.nodes.forEach((n,k)=>{if(n.kind!=='foot')return;const f=base+k;
      for(let i=0;i<base;i++){const d=length(f,i);if(d<maxLink&&passable(points[f],points[i]))fixed.push({a:f,b:i,length:d});}});
    return fixed;
  }
  // What the city itself allows on a leg between two fixed points (water, walls, steps, carriageways) never changes
  // and is asked once; what stands in a body's way is remembered per body shape until a solid near the leg moves.
  const UID=8192,allowed=new Map();
  points.forEach((p,i)=>{p.uid=i;});
  let uids=points.length;
  function passable(a,b) {
    const key=a.uid*UID+b.uid;let free=allowed.get(key);
    if(free===undefined)allowed.set(key,free=carriagewayFree(a,b)&&walkable(a,b));
    return free;
  }
  const dry=new Map();
  function walkable(a,b) {
    const key=a.uid*UID+b.uid;let free=dry.get(key);
    if(free===undefined)dry.set(key,free=walkFree(a,b));
    return free;
  }
  // Asks all of it ahead of the first route, a few milliseconds at a time while the city loads.
  function* survey() {
    for(const l of graph.links){walkable(points[l.a],points[l.b]);yield;}
    for(const [a,b]of lobby.links){walkable(points[base+a],points[base+b]);yield;}
    for(const [k,n]of lobby.nodes.entries())if(n.kind==='foot')for(let i=0;i<base;i++){const p=points[base+k];if(Math.hypot(p.x-points[i].x,p.z-points[i].z)<maxLink){passable(p,points[i]);yield;}}
    staticLinks();yield;
    for(const grid of placeGrids())for(const u of grid)for(let i=0;i<base;i++)if(Math.hypot(u.c.x-points[i].x,u.c.z-points[i].z)<REACH){passable(u.c,points[i]);yield;}
  }
  async function prepare(alive=()=>true,slice=6) {
    let until=performance.now()+slice;
    for(const _ of survey())if(performance.now()>until){
      await new Promise(done=>setTimeout(done));
      if(!alive())return;
      until=performance.now()+slice;
    }
  }
  const PAD=1.5;   // more than any walker's reach
  function memory(body) {
    const rows=new Map();
    return {
      clear(a,b){
        const key=a.uid*UID+b.uid;let row=rows.get(key);
        if(!row)rows.set(key,row={free:traffic.clear(body,a,b,false),x0:Math.min(a.x,b.x)-PAD,z0:Math.min(a.z,b.z)-PAD,x1:Math.max(a.x,b.x)+PAD,z1:Math.max(a.z,b.z)+PAD});
        return row.free;
      },
      // True when one of the moved boxes touches anything remembered here.
      forget(boxes){
        if(!boxes){rows.clear();return true;}
        let hit=false;
        for(const [key,r]of rows)if(boxes.some(b=>b[0]<=r.x1&&b[2]>=r.x0&&b[1]<=r.z1&&b[3]>=r.z0)){rows.delete(key);hit=true;}
        return hit;
      },
    };
  }
  // Approach nodes: around every living place a 2 m cell grid (workpoints included, one level, off podiums,
  // halls and carriageways), kept only where the cells connect to the pavement graph.
  const CELL=2,REACH=22;
  let grids=null;
  function placeGrids() {
    if(grids)return grids;
    grids=livingPlaces.map(p=>{
      const cells=[];
      for(let i=-5;i<=5;i++)for(let j=-5;j<=8;j++) {
        const x=p.x+i*CELL,z=p.z+j*CELL,c={x,z,y:floor(x,z),heading:0,lobby:null,cell:true};
        if(lobbyGround(x,z)!==null||lobbyAt(x,z)||!carriagewayFree(c,c))continue;
        c.uid=uids++;cells.push({c,i,j,place:p.id});
      }
      return cells;
    });
    const all=grids.flat();
    // Neighbouring places share a path where their grids meet.
    for(const u of all){u.beside=[];for(const v of all)if(u.place<v.place){const d=Math.hypot(u.c.x-v.c.x,u.c.z-v.c.z);if(d<3)u.beside.push([v,d]);}}
    return grids;
  }
  function approach(legs,nodes,edges,index) {
    const street=[];index.forEach((n,k)=>{if(k<base)street.push(n);});
    const placed=[],free=(a,b)=>passable(a,b)&&legs.clear(a,b);
    for(const grid of placeGrids()) {
      const cells=new Map();
      for(const u of grid){u.links=[];u.index=-1;if(legs.clear(u.c,u.c))cells.set(u.i+','+u.j,u);}
      const join=(u,v)=>{if(free(u.c,v.c)){const d=Math.hypot(u.c.x-v.c.x,u.c.z-v.c.z);u.links.push([v,d]);v.links.push([u,d]);}};
      for(const u of cells.values())for(const [di,dj]of[[1,0],[0,1],[1,1],[1,-1]]){const v=cells.get((u.i+di)+','+(u.j+dj));if(v)join(u,v);}
      const exits=[];
      for(const u of cells.values())for(const n of street) {
        const d=Math.hypot(u.c.x-nodes[n].x,u.c.z-nodes[n].z);
        if(d<REACH&&free(u.c,nodes[n]))exits.push([u,n,d]);
      }
      const kept=new Set(),queue=[...new Set(exits.map(e=>e[0]))];queue.forEach(u=>kept.add(u));
      while(queue.length){const u=queue.pop();for(const [v]of u.links)if(!kept.has(v)){kept.add(v);queue.push(v);}}
      for(const u of kept){placed.push(u);u.index=nodes.length;nodes.push(u.c);edges.push([]);}
      for(const u of kept)for(const [v,d]of u.links)if(u.index<v.index)edges[u.index].push([v.index,d]),edges[v.index].push([u.index,d]);
      for(const [u,n,d]of exits){edges[u.index].push([n,d]);edges[n].push([u.index,d]);}
    }
    for(const u of placed)for(const [v,d]of u.beside)if(v.index>=0&&free(u.c,v.c)){edges[u.index].push([v.index,d]);edges[v.index].push([u.index,d]);}
  }
  // Inside nodes that the body cannot reach from any entry of their hall (a pocket between fixtures) lose their links.
  function pruneHalls(nodes,edges) {
    const seen=new Set(),queue=[];
    nodes.forEach((n,i)=>{if(n.kind==='entry'){seen.add(i);queue.push(i);}});
    while(queue.length){const u=queue.pop();for(const [v]of edges[u])if(!seen.has(v)){seen.add(v);queue.push(v);}}
    nodes.forEach((n,i)=>{if(n.lobby&&!seen.has(i)){for(const [v]of edges[i])edges[v]=edges[v].filter(e=>e[0]!==i);edges[i]=[];}});
  }
  // The pavement, hall and approach graph for one body shape, renewed when a solid near one of its legs moves.
  function graphOf(body) {
    const key=body.circles.map(c=>[c.x,c.z,c.r].join(',')).join(';')+':'+body.maxY,now=traffic.revision();
    let known=cache.get(key);
    if(!known)cache.set(key,known={legs:memory({...body,id:'',ignore:null,x:0,z:0,heading:0}),revision:now,graph:null});
    if(known.revision!==now) {
      const boxes=traffic.changes(known.revision);known.revision=now;
      if(known.legs.forget(boxes))known.graph=null;
      else if(known.graph)known.graph.ends.clear();   // legs to goals off the graph are not remembered one by one
    }
    if(known.graph)return known.graph;
    const legs=known.legs,index=new Map(),nodes=[];
    points.forEach((p,i)=>{if(legs.clear(p,p)){index.set(i,nodes.length);nodes.push(p);}});
    const edges=nodes.map(()=>[]);
    for(const l of staticLinks()) {
      const a=index.get(l.a),b=index.get(l.b);if(a===undefined||b===undefined)continue;
      if(legs.clear(nodes[a],nodes[b])){edges[a].push([b,l.length]);edges[b].push([a,l.length]);}
    }
    approach(legs,nodes,edges,index);
    pruneHalls(nodes,edges);
    return known.graph={nodes,edges,ends:new Map()};
  }
  // Links from a point off the graph to the nodes it can walk to. Only a start standing on a zebra may step off it;
  // every other link stays off carriageways and kerbs. A start standing on a carriageway may leave it; the leg is
  // checked from the start outwards. The length rules come first, the ground of the whole leg last.
  function attach(body,p,nodes,start) {
    const links=[],zebra=start&&onZebra(p);
    nodes.forEach((n,i)=>{
      const d=Math.hypot(p.x-n.x,p.z-n.z);
      if(d>=maxLink||p.lobby!==n.lobby||(n.cell&&d>=(n.lobby?4:10)))return;
      if(carriagewayFree(p,n,zebra&&d<stepOff,start)&&traffic.clear(body,p,n,false)&&walkFree(p,n))links.push([i,d]);
    });
    return links;
  }
  const goals=new Map(),departure={id:null,x:0,y:0,z:0,heading:0,revision:-1,graph:null,links:null};
  function route(body,destination) {
    const cached=graphOf(body),spot=[destination.x,destination.y,destination.z].join();
    let goal=goals.get(spot);
    if(!goal){if(goals.size>400)goals.clear();goals.set(spot,goal={...destination,heading:0,lobby:lobbyAt(destination.x,destination.z)?.id||null});}
    const from={x:body.x,y:body.y,z:body.z,heading:body.heading,lobby:lobbyAt(body.x,body.z)?.id||null};
    const nodes=[...cached.nodes,from,goal],start=nodes.length-2,end=nodes.length-1,extra=new Map();
    const link=(u,v,d)=>{for(const [p,q]of[[u,v],[v,u]]){const row=extra.get(p);if(row)row.push([q,d]);else extra.set(p,[[q,d]]);}};
    // One resident asks for several goals in a row from the same spot.
    const d=departure;
    if(d.id!==body.id||d.x!==from.x||d.y!==from.y||d.z!==from.z||d.heading!==from.heading||d.revision!==traffic.revision()||d.graph!==cached)
      Object.assign(d,from,{id:body.id,revision:traffic.revision(),graph:cached,links:attach(body,from,cached.nodes,true)});
    for(const [i,length]of d.links)link(start,i,length);
    let ends=cached.ends.get(goal);
    if(!ends)cached.ends.set(goal,ends=attach(body,goal,cached.nodes,false));
    for(const [i,length]of ends)link(end,i,length);
    if(goal.lobby===from.lobby) {
      const direct=Math.hypot(goal.x-from.x,goal.z-from.z);
      if(carriagewayFree(from,goal,false,true)&&traffic.clear(body,goal,from,false)&&walkFree(goal,from))link(end,start,direct);
    }
    // Dijkstra over a binary heap: the approach cells make the graph a few hundred nodes larger.
    const costs=nodes.map(()=>Infinity),previous=nodes.map(()=>-1),heap=[[0,start]];costs[start]=0;
    const push=e=>{let n=heap.push(e)-1;while(n>0){const p=(n-1)>>1;if(heap[p][0]<=e[0])break;heap[n]=heap[p];n=p;}heap[n]=e;};
    const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){let n=0;for(;;){let c=2*n+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++;if(heap[c][0]>=last[0])break;heap[n]=heap[c];n=c;}heap[n]=last;}return top;};
    while(heap.length) {
      const [cost,current]=pop();if(cost>costs[current])continue;if(current===end)break;
      const relax=([next,weight])=>{if(cost+weight<costs[next]){costs[next]=cost+weight;previous[next]=current;push([costs[next],next]);}};
      if(current<cached.edges.length)cached.edges[current].forEach(relax);
      extra.get(current)?.forEach(relax);
    }
    if(!Number.isFinite(costs[end]))return [];
    const result=[];for(let n=end;n!==start;n=previous[n]){if(n<0)return [];result.unshift(nodes[n]);}return result;
  }
  return {route,prepare,points,streetPoints:points.filter(p=>!p.lobby&&!['foot','landing','porch'].includes(p.kind))};
}
