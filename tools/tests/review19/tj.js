// jump into the last watch; simulate; any-child-no-adult afterwards
const lib=require('./new/tools/tests/lib');
lib.main(async({open,args})=>{for(const seed of [0,4]) {const pg=await open(seed);const r=await pg.evaluate(()=>{const C=CAMPUS,P=C.people,L=C.layout,ck=P.clock,q=L.zones.playground,gm=.05*ck.minPerSec;const ins=n=>!n.hidden&&n.level===0&&n.x>q.x0&&n.x<q.x1&&n.z>q.z0&&n.z<q.z1;const o=[];
 const D=L.classes.find(c=>c.id==='c_6D').teacher,kids=P.list.filter(n=>n.kind==='student'),ad=P.list.filter(n=>n.kind!=='student'&&n.kind!=='player');
 for(let T=790;T<=808;T++){C.debug.setTime(T/60);let any=0,lv=null,k0=null,called=0,st0=[D.ctx,+D.x.toFixed(1),+D.z.toFixed(1)],home=null,pc=D.ctx;const cs=new Set();
  C.debug.simulate((822-ck.t)/ck.minPerSec,.05,()=>{const k=kids.filter(ins).length;if(k0===null)k0=k;if(k&&!ad.some(ins))any+=gm;for(const n of kids)if(n.callB)cs.add(n);if(pc==='recess'&&D.ctx!=='recess'&&lv===null)lv=[+ck.t.toFixed(2),k,D.ctx];pc=D.ctx;const r=L.classes.find(c=>c.id==='c_6D').room;if(home===null&&ck.t>T+.3&&D.level===r.level&&(Math.hypot(D.x-C.nav.dline.c_6D.tspot.x,D.z-C.nav.dline.c_6D.tspot.z)<.5||(D.x>r.x0&&D.x<r.x1&&D.z>r.z0&&D.z<r.z1)))home=+(ck.t-815).toFixed(2);});
  const cls=L.classes.filter(c=>c.wave===4);const un=cls.reduce((a,c)=>a+c.students.filter(s=>!s.hidden&&!(s.sit>.5)).length,0);
  o.push([T,st0.join(),'kids0',k0,'any',+any.toFixed(2),'called',cs.size,'left',lv,'home',home,'unseated',un]);}
 return o;});console.log('seed',seed);r.forEach(x=>console.log(JSON.stringify(x)));}});
