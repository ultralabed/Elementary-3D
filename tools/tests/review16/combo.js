// hand + dlt + brush + stalls + watchdog jumps in one run
const lib=require('/home/user/elementary-3d/tools/tests/lib');
lib.main(async({open,args})=>{for(const seed of lib.seeds(args)){const pg=await open(seed);
const r=await pg.evaluate(()=>{const C=CAMPUS,P=C.people,k=P.clock,L=C.layout,nav=C.nav,dt=.05;C.debug.setTime(696/60);
const F=x=>+x.toFixed(2);const cls=L.classes.map(cl=>{const b=P.blocks[cl.teacher.group],i=b.findIndex((x,j)=>j>0&&x[1]==='class'&&b[j-1][1]==='recess');return{cl,i,s:b[i][0],out:false,arr:null,late:null,ctx3:null,lastArr:null}});
const kids=[];for(const c of cls)for(const n of c.cl.students)kids.push({n,c,seat:nav.spots['seat:'+c.cl.id][n.seatIdx],at:null});
const lhRoles={},jumps=[],brush={sec:0,min:9,ex:[]},both=[],prev=new Map(),pv1=new Map();const st={};[.05,.1,.2,.3].forEach(t=>st[t]=0);let stuckS=0,step=0;const nodAll={};
const adults=P.list.filter(n=>n.kind!=='student'&&n.kind!=='player');
C.debug.simulate((822-k.t)/k.minPerSec,dt,()=>{step++;
 for(const e of cls){const t=e.cl.teacher;if(t.sup&&e.arr===null){const r=e.cl.room,d=nav.dline[e.cl.id].tspot;const home=!t.hidden&&t.level===r.level&&((t.x>r.x0&&t.x<r.x1&&t.z>r.z0&&t.z<r.z1)||Math.hypot(t.x-d.x,t.z-d.z)<.5);
   if(!home&&!L.insideBuilding(t.x,t.z,t.level))e.out=true;else if(home&&e.out)e.arr=F(k.t-e.s);}
  const D=e.cl.dl;if(D&&D.blk===e.s){if(D.st>=1&&!nodAll[e.cl.id]){nodAll[e.cl.id]={t:F(D.tNod-e.s),nod:D.nod,set:D.set,n:D.mem.length,tN:D.tN};const hp=e.cl.hp;}
   if(D.st===3&&e.ctx3===null)e.ctx3=t.ctx+(t.sup?'@'+F(k.t-e.s)+(L.insideBuilding(t.x,t.z,t.level)?'in':'OUT'):'');}}
 for(const q of kids){const n=q.n;if(q.at===null&&n.blk===q.c.i&&!n.hidden&&!n.path&&n.dest===q.seat&&n.sit>.5)q.at=k.t-q.c.s;}
 const line=kids.filter(q=>!q.n.hidden&&!q.n.moving&&(q.n.dl===2||q.n.dl===3));let hit=false;
 for(const a of adults){if(a.hidden)continue;if(a.path){const nd=nav.nodes[a.path[a.pi]];if(nd&&nd.lh)lhRoles[a.role+'|'+a.ctx]=(lhRoles[a.role+'|'+a.ctx]||0)+1;}
  if(a.moving)for(const q of line){if(q.n.level!==a.level)continue;const d=Math.hypot(a.x-q.n.x,a.z-q.n.z);if(d<brush.min)brush.min=F(d);if(d<.3){hit=true;if(brush.ex.length<4)brush.ex.push([F(k.t),a.role,a.cls&&a.cls.id,a.ctx,q.n.cls.id,F(d)]);}}}
 if(hit)brush.sec+=dt;
 for(const n of P.list){if(n.kind==='player')continue;const p=pv1.get(n);if(p&&!n.hidden&&!p[3]){const d=Math.hypot(n.x-p[0],n.z-p[1]);if(d>.6)jumps.push([F(k.t),n.role||n.kind,n.name,n.cls&&n.cls.id,n.act||n.ctx,F(d),F(p[0]),F(p[1]),n.level,!!n.scr]);}pv1.set(n,[n.x,n.z,n.level,n.hidden]);
  if(!n.hidden&&n.path&&n.stuck>.5&&L.insideBuilding(n.x,n.z,n.level))stuckS+=dt;}
 if(step%20===0)for(const n of P.list){const ok=!(n.hidden||n.kind==='player'||!n.path||n.wait>0||n.scr||n.dl===2||n.dl===3||n.lphase===1||n.talkUntil>k.now);const p=prev.get(n);prev.set(n,ok?[n.x,n.z,n.level]:null);if(ok&&p&&p[2]===n.level&&L.insideBuilding(n.x,n.z,n.level)){const d=Math.hypot(n.x-p[0],n.z-p[1]);for(const t in st)if(d<+t)st[t]++;}}
});
const c={};for(const q of kids){const v=q.at===null?99:q.at;const id=q.c.cl.id;if(!c[id]||v>c[id][0])c[id]=[F(v),q.n.name,q.n.recessZone];}
for(const e of cls){const hp=e.cl.hp;if(hp){const a=nodAll[e.cl.id],b=nodAll[hp.id];if(a&&b&&a.tN===b.tN)both.push([e.cl.id,hp.id,a.nod,b.nod]);}}
const w=Object.entries(c).map(([i,v])=>[i,...v]).sort((a,b)=>b[1]-a[1]);
return{worst:w.slice(0,4),mean:F(w.reduce((a,x)=>a+x[1],0)/w.length),over2:w.filter(x=>x[1]>-2).length,late:kids.filter(q=>q.at===null||q.at>0).length,field:F(w.filter(x=>x[3]==='field').reduce((a,x)=>a+x[1],0)/w.filter(x=>x[3]==='field').length),
 duty:cls.filter(e=>e.cl.teacher.sup).map(e=>[e.cl.id,e.cl.hp&&e.cl.hp.id,e.cl.students[0].recessZone,e.arr,e.ctx3]),brush:{sec:F(brush.sec),min:brush.min,ex:brush.ex},both,stall:st,stuckS:F(stuckS),jumps:jumps.length,jex:jumps.slice().sort((a,b)=>b[5]-a[5]).slice(0,6),lhRoles};});
console.log(JSON.stringify(Object.assign({seed},r)));}});
