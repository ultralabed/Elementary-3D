const lib=require('/home/user/elementary-3d/tools/tests/lib');
lib.main(async({open,args})=>{ const seed=+(args[0]||0); const pg=await open(seed); const r=await pg.evaluate(()=>{
 const C=CAMPUS,P=C.people,clock=P.clock,L=C.layout,out=[]; const ins=(n,q)=>!n.hidden&&n.level===0&&n.x>q.x0&&n.z>q.z0&&n.x<q.x1&&n.z<q.z1;
 const kids=P.list.filter(n=>n.kind==='student');
 const run=(from,t0,w)=>{ if(from){C.debug.setTime(from/60);C.debug.simulate(3,.05);} C.debug.setTime(t0/60);
  const D=P.list.filter(n=>n.role==='Teacher'&&n.sup&&n.cls.wave===w).map(n=>({n,q:L.zones[n.cls.students[0].recessZone],at0:n.ctx,at1:null,in:null,child:null}));
  let s=0; C.debug.simulate((660+25*w+26-clock.t)/clock.minPerSec,.05,()=>{s++; for(const d of D){ if(s===3)d.at1=d.n.ctx; if(d.in===null&&ins(d.n,d.q))d.in=clock.t; if(d.child===null&&kids.some(k=>ins(k,d.q)))d.child=clock.t; }});
  for(const d of D) out.push([from,t0,d.n.cls.id,d.at0,d.at1,+(d.in||0).toFixed(1),+(d.child||0).toFixed(1),+((d.child||0)-(d.in||0)).toFixed(2)]); };
 for(const t of [662,665,668,671,674,677]) run(0,t,0); run(800,668,0); run(673,668,0); run(0,692,1); run(0,768,4); return out; });
 r.forEach(x=>console.log(JSON.stringify(x))); });
