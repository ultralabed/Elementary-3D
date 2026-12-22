const lib=require('/home/user/elementary-3d/tools/tests/lib');
lib.main(async({open,args})=>{for(const seed of lib.seeds(args)){const pg=await open(seed);
const r=await pg.evaluate(()=>{const C=CAMPUS,P=C.people,k=P.clock,dt=.05,F=x=>+x.toFixed(1),nav=C.nav;C.debug.setTime(515/60);
const list=C.layout.classes.map(cl=>({cl,hdr:0,near:0,far:0,route:0,seatT:{},back:0,max:0}));const inR=(n,r)=>n.level===r.level&&n.x>r.x0&&n.x<r.x1&&n.z>r.z0&&n.z<r.z1;
const rem=(n,dest)=>{ // metres of route left to own classroom door
 let d=0,p=n.path;if(!p)return null;let x=n.x,z=n.z;const door=nav.hubByName(n.cls.id+':door');for(let i=n.pi;i<p.length;i++){const q=nav.nodes[p[i]];d+=Math.hypot(q.x-x,q.z-z);x=q.x;z=q.z;if(q===door)return d;}return null;};
C.debug.simulate((735-k.t)/k.minPerSec,dt,()=>{for(const e of list){const t=e.cl.teacher;if(t.ctx!=='escort:back'||!t.moving||!t.path)continue;const fx=Math.sin(t.h),fz=Math.cos(t.h),rt=rem(t);e.back+=dt;
 for(const n of e.cl.students){if(!n.path||n.hidden)continue;const al=(n.x-t.x)*fx+(n.z-t.z)*fz,lat=Math.abs((n.x-t.x)*fz-(n.z-t.z)*fx);if(n.level===t.level&&al>.5){e.hdr+=dt;if(al<5&&lat<2)e.near+=dt;else e.far+=dt;}
  if(rt!==null){const rk=rem(n);if(rk!==null&&n.act==='class'&&rk<rt-.5){e.route+=dt;e.max=Math.max(e.max,rt-rk);}}}}});
return list.map(e=>({id:e.cl.id,heading:F(e.hdr),nearHeading:F(e.near),farHeading:F(e.far),route:F(e.route),maxAheadM:F(e.max),walkS:F(e.back)}));});
const s=q=>+r.reduce((a,x)=>a+x[q],0).toFixed(1);console.log(JSON.stringify({seed,heading:s('heading'),near:s('nearHeading'),far:s('farHeading'),route:s('route'),worst:r.sort((a,b)=>b.route-a.route).slice(0,5)}));}});
