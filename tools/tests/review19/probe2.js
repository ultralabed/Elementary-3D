const lib=require('/tmp/claude-0/s/384974663545/scratchpad/loop/r19/new/tools/tests/lib');
lib.main(async({open,args})=>{ for(const seed of lib.seeds(args)){ const pg=await open(seed); const r=await pg.evaluate(()=>{
 const C=CAMPUS,P=C.people,clock=P.clock,L=C.layout,nav=C.nav,A=nav.act,dt=.05,gm=dt*clock.minPerSec,R=x=>x==null?null:+x.toFixed(2);
 const T0=640,T1=828; C.debug.setTime(T0/60);
 const kids=P.list.filter(n=>n.kind==='student'),adults=P.list.filter(n=>n.kind!=='student'&&n.kind!=='player'),teachers=adults.filter(n=>n.role==='Teacher');
 const ins=(n,q)=>!n.hidden&&n.level===0&&n.x>q.x0&&n.z>q.z0&&n.x<q.x1&&n.z<q.z1;
 const Z=['playground','field','court'].map(id=>({id,q:L.zones[id],any:0,rec:0,called:0,gaps:[],g:null}));
 const cafe=L.roomById.cafe;
 const calls=new Map(),callEv=[]; const duty=teachers.filter(n=>n.sup).map(n=>({n,lunch:660+25*n.cls.wave,q:L.zones[n.cls.students[0].recessZone],zone:n.cls.students[0].recessZone,in:null,first:null,firstOwn:null,leftCafe:null,callT:null}));
 const flips={},pc=new Map(),off=[],ov={},ovS={v:0},slide=[],pscr=new Map(),ppath=new Map(); let blocked=0; const jumps=[]; const pxy=new Map();
 const offA=new Map(); const wait=new Map();
 C.debug.simulate((T1-clock.t)/clock.minPerSec,dt,()=>{ const t=clock.t;
  for(const z of Z){ let k=0,rc=0,cl=0,ad=0,near=1e9,who=''; for(const n of kids) if(ins(n,z.q)){k++; if(n.act==='recess')rc++; else if(calls.has(n))cl++;}
   for(const a of adults){ if(a.hidden||a.level!==0)continue; if(ins(a,z.q))ad++; else {const d=Math.hypot(Math.max(z.q.x0-a.x,0,a.x-z.q.x1),Math.max(z.q.z0-a.z,0,a.z-z.q.z1)); if(d<near){near=d;who=(a.cls?a.cls.id:a.role)+' '+a.ctx;}}}
   if(k&&!ad){ z.any+=gm; if(rc)z.rec+=gm; if(cl)z.called+=gm; if(!z.g)z.g=[R(t),0,0,0,0,1e9,'']; const g=z.g; g[1]=R(t);g[2]=Math.max(g[2],k);g[3]=Math.max(g[3],rc);g[4]=Math.max(g[4],cl); if(near<g[5]){g[5]=R(near);g[6]=who;} } else if(z.g){ if(z.g[1]-z.g[0]>.1)z.gaps.push(z.g); z.g=null; } }
  let nc=[]; for(const n of kids) if(n.callB&&!calls.has(n)){ calls.set(n,{t,lv:n.lvT,cls:n.cls.id,lost:n.lvT-t,x:n.x,z:n.z,act:n.act,out:null,sit:null}); nc.push(n);} 
  if(nc.length){ const zn=nc[0].recessZone,q=L.zones[zn]; const near=adults.filter(a=>!a.hidden&&a.level===0).map(a=>[R(Math.hypot(Math.max(q.x0-a.x,0,a.x-q.x1),Math.max(q.z0-a.z,0,a.z-q.z1))),(a.cls?a.cls.id:a.role)+' '+a.ctx]).sort((a,b)=>a[0]-b[0]).slice(0,4);
   callEv.push({t:R(t),zone:zn,n:nc.length,who:nc.map(n=>[n.cls.id,R(n.lvT-t)]),near,ret:null,z:q}); }
  for(const e of callEv) if(e.ret===null&&t>e.t+.05&&adults.some(a=>ins(a,e.z))) e.ret=R(t);
  for(const [n,c] of calls){ const q=L.zones[n.recessZone]; if(c.out===null&&!ins(n,q))c.out=t; if(c.sit===null&&!n.path&&n.act==='class'&&n.sit>.5)c.sit=t; }
  for(const n of kids) if(n.dl===3) wait.set(n,(wait.get(n)||0)+gm);
  for(const d of duty){ if(t<d.lunch)continue; if(d.firstOwn===null){const k=kids.find(k=>k.cls.wave===d.n.cls.wave&&k.act==='recess'&&k.recessZone===d.zone&&ins(k,d.q)); if(k)d.firstOwn=t;} if(d.in===null&&t>d.lunch+4&&ins(d.n,d.q))d.in=t; if(d.in!==null&&d.first===null&&kids.some(k=>ins(k,d.q)))d.first=t; if(d.leftCafe===null&&d.n.ctx==='recess')d.leftCafe=t; if(d.back==null&&d.leftCafe!==null&&t>d.lunch+35&&L.insideBuilding(d.n.x,d.n.z,d.n.level)){const r=d.n.cls.room,dd=nav.dline[d.n.cls.id].tspot; if(d.n.level===r.level&&((d.n.x>r.x0&&d.n.x<r.x1&&d.n.z>r.z0&&d.n.z<r.z1)||Math.hypot(d.n.x-dd.x,d.n.z-dd.z)<.5))d.back=t-(d.lunch+55);} }
  for(const d of duty){ const T=d.n,c=d.n.ctx; if(d.pc==='recess'&&c!=='recess'&&t>d.lunch+20){ d.lv=t-(d.lunch+55); d.kin=kids.filter(k=>ins(k,d.q)).length; d.kact=kids.filter(k=>ins(k,d.q)&&k.act==='recess').length;} d.pc=c;
   if(c==='recess'&&t>d.lunch+30&&!T.path&&!T.hidden){ if(Math.hypot(T.x-(d.sx||0),T.z-(d.sz||0))<.3){ d.st+=gm; if(d.st>(d.stM||0)){d.stM=d.st; let far=0,s=0,k=0; for(const q of kids) if(ins(q,d.q)){const e=Math.hypot(q.x-T.x,q.z-T.z); far=Math.max(far,e);s+=e;k++;} d.far=Math.max(d.far||0,far); d.mean=k?s/k:d.mean;} } else {d.st=0;d.sx=T.x;d.sz=T.z;} } else d.st=0;
   const D=d.n.cls.dl; if(D&&D.st>=2&&D.tRel&&Math.abs(D.blk-(d.lunch+55))<.1)d.rel=[D.tRel-(d.lunch+55),D.nod?1:0]; }
  for(const n of teachers){ const p=pc.get(n); if(p!==undefined&&p!==n.ctx){ flips[n.cls.id]=(flips[n.cls.id]||0)+1; } pc.set(n,n.ctx); }
  for(const a of adults){ const pp=ppath.get(a); if(pp&&!a.path&&!a.hidden&&!a.cu){ const nd=nav.nodes[pp[pp.length-1]]; const d=Math.hypot(a.x-nd.x-a.jx,a.z-nd.z-a.jz); if(a.node===nd.i&&d>.06&&!(nd.key||'').startsWith('patrol:')){ const w=P.list.filter(o=>o!==a&&!o.hidden&&o.level===a.level).map(o=>[Math.hypot(o.x-nd.x,o.z-nd.z),o]).sort((x,y)=>x[0]-y[0])[0]; const e=[R(t),(a.cls?a.cls.id:a.role),a.ctx,nd.key,R(d),R(a.x),R(a.z),a.level,w[1].role||w[1].kind,R(w[0]),0]; off.push(e); offA.set(a,e);} } if(a.path)offA.delete(a); ppath.set(a,a.path); }
  for(const [a,e] of offA) for(const k of kids) if(!k.hidden&&k.path&&k.level===a.level&&k.stuck>.5&&Math.hypot(k.x-a.x,k.z-a.z)<1)e[10]=R(e[10]+dt);
  const st=adults.filter(a=>!a.hidden&&!a.path); for(let i=0;i<st.length;i++)for(let j=i+1;j<st.length;j++){const a=st[i],b=st[j]; if(a.level===b.level&&Math.hypot(a.x-b.x,a.z-b.z)<.3){const k=(a.cls?a.cls.id:a.role)+'/'+(b.cls?b.cls.id:b.role); (ov[k]=ov[k]||[R(t),0,a.ctx+'|'+b.ctx])[1]+=dt;}}
  for(const n of kids){ const p=pscr.get(n); if(p&&!n.scr){ const last=n.path?nav.nodes[n.path[n.path.length-1]]:null; if(n.act!=='recess'||last) slide.push([R(t),n.cls.id,n.act,last?last.key||last.i:null,n.dest&&(n.dest.key||n.dest.i),!!last&&last!==n.dest]); } pscr.set(n,!!(n.scr&&n.scr.type==='slide')); }
  for(const n of P.list){ if(n.kind==='player')continue; const p=pxy.get(n); if(p&&!n.hidden&&!p[2]&&Math.hypot(n.x-p[0],n.z-p[1])>.6)jumps.push([R(t),(n.cls?n.cls.id:'')+(n.role||n.kind),n.act||n.ctx,R(Math.hypot(n.x-p[0],n.z-p[1])),R(p[0]),R(p[1])]); pxy.set(n,[n.x,n.z,n.hidden]); }
 });
 const cs=[...calls.values()];
 return {zones:Z.map(z=>({id:z.id,any:R(z.any),rec:R(z.rec),called:R(z.called),gaps:z.gaps})),
  calls:callEv.map(e=>({...e,z:undefined})), calledLate:cs.filter(c=>c.sit===null).length, called:[...calls].map(([n,c])=>[c.cls,R(c.t),R(c.lost),R(c.out-c.t),c.sit===null?null:R(c.sit-(660+25*n.cls.wave+55)),R(wait.get(n))]), waitAll:R(Math.max(...wait.values())),
  duty:duty.map(d=>[d.n.cls.id,d.zone,R(d.leftCafe-d.lunch),R(d.in-d.lunch),R(d.first-d.in),d.firstOwn===null?null:R(d.firstOwn-d.in),d.back==null?null:R(d.back),R(d.lv),d.kin,d.kact,R(d.stM),R(d.far),R(d.mean),d.rel?d.rel.map(R):null]),
  flips:Object.fromEntries(Object.entries(flips).filter(e=>e[1]>12)),off,ov,slide,jumps:jumps.filter(j=>j[1]!=='student').slice(0,12),nj:jumps.length};
 }); console.log(JSON.stringify({seed,...r})); } });
