// the player rides through all recesses and the ends of them; compare with a player far away. node rideday.js root mode seed
const lib=require('./new/tools/tests/lib');
lib.main(async({open,args})=>{const seed=+args[0];for(const mode of args[1].split(',')){const pg=await open(seed);
const r=await pg.evaluate(mode=>{const C=CAMPUS,P=C.people,Pl=C.player,L=C.layout,ck=P.clock,sw=L.swingList,me=P.player(),tw=L.play.tower,A=C.nav.act;C.debug.rendererObj().render=()=>{};
 const key=(c,d)=>window.dispatchEvent(new KeyboardEvent(d?'keydown':'keyup',{code:c}));const tapC=()=>{key('KeyC',1);key('KeyC',0)};
 C.debug.setTime(686/60);C.debug.teleport(8,54,0);const kids=P.list.filter(n=>n.kind==='student');
 if(mode==='swing'){C.debug.teleport(sw[4].x,sw[4].z-2.4,0);}
 let rides=0,kidSl=new Set(),maxW=0,w=new Map(),jump=0,sit=[],t0=ck.t,n0=0,gapMin=9,foul=0,near=[];const late={};
 const blk=new Set();
 while(ck.t<822){ if(mode==='slide'&&!Pl.ride){C.debug.teleport(tw.x,tw.z-2.5,0);tapC();rides++;} if(mode==='swing'&&!Pl.ride){tapC();if(Pl.ride)rides++;}
  __frame(); for(const n of kids){if(n.scr&&n.scr.type==='slide'){kidSl.add(n.scr);if(Pl.ride&&Pl.ride.type==='slide'&&Pl.ride.r.scr){const d=Math.hypot(n.x-Pl.x,n.y-Pl.y,n.z-Pl.z);if(d<.45){foul++;if(near.length<5)near.push([+ck.t.toFixed(2),n.scr.ph,Pl.ride.r.scr.ph,+d.toFixed(2)]);}}}
   if(n.stT==='slide'&&!n.scr&&!n.path&&n.act==='recess'){const q=(w.get(n)||0)+.05;w.set(n,q);maxW=Math.max(maxW,q)}else w.delete(n);}
  for(const c of L.classes){const D=c.dl;if(D&&D.st>=2&&!blk.has(c.id+D.blk)){blk.add(c.id+D.blk);late[c.id]=[+(D.tRel-D.blk).toFixed(2),D.set,c.students.length,D.nod?1:0];}
   if(D&&D.st>=2&&ck.t>D.blk&&!blk.has('s'+c.id)){blk.add('s'+c.id);const u=c.students.filter(s=>!(s.sit>.5)&&!s.hidden).length;if(u)sit.push([c.id,u]);}}
 }
 return {mode,rides,kidRides:kidSl.size,maxQueueWaitS:+maxW.toFixed(1),unseatedAtStart:sit,overlapFrames:foul,near,release:Object.values(late).reduce((a,x)=>a+x[0],0)/Object.values(late).length,noNod:Object.entries(late).filter(e=>!e[1][3]).map(e=>e[0]),notAll:Object.entries(late).filter(e=>e[1][1]<e[1][2]).map(e=>[e[0],...e[1]])};},mode);
console.log(JSON.stringify(Object.assign({seed},r)));}});
