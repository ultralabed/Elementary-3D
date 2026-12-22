// superv.js plus: intervals without an adult, kids at recess vs passing through, nearest adult; spback with sane "ahead"
const lib=require('/home/user/elementary-3d/tools/tests/lib');
lib.main(async({open,args})=>{for(const seed of lib.seeds(args)){const pg=await open(seed);
const r=await pg.evaluate(()=>{const C=CAMPUS,P=C.people,k=P.clock,dt=.05,gm=dt*k.minPerSec,F=x=>+x.toFixed(2);
C.debug.setTime(660/60);const Z=['playground','field','court'].map(id=>({id,q:C.layout.zones[id],none:0,noneR:0,near:0,iv:[],cur:null}));
C.debug.simulate((820-k.t)/k.minPerSec,dt,()=>{for(const z of Z){let kid=0,rec=0,ad=0,near=99,who='';const q=z.q;
 for(const n of P.list){if(n.hidden||n.level!==0||n.kind==='player')continue;const inn=n.x>q.x0&&n.z>q.z0&&n.x<q.x1&&n.z<q.z1;if(n.kind==='student'){if(inn){kid++;if(n.act==='recess')rec++;}}else{if(inn)ad++;const d=Math.hypot(Math.max(q.x0-n.x,0,n.x-q.x1),Math.max(q.z0-n.z,0,n.z-q.z1));if(d<near){near=d;who=n.role+' '+n.ctx+' '+(n.cls?n.cls.id:'');}}}
 if(kid&&!ad){z.none+=gm;if(rec){z.noneR+=gm;if(near<8)z.near+=gm;}if(!z.cur)z.cur={a:F(k.t),maxR:0,maxK:0,near:99};z.cur.b=F(k.t);z.cur.maxR=Math.max(z.cur.maxR,rec);z.cur.maxK=Math.max(z.cur.maxK,kid);if(near<z.cur.near){z.cur.near=F(near);z.cur.who=who;}}else if(z.cur){if(z.cur.b-z.cur.a>.15)z.iv.push(z.cur);z.cur=null;}}});
return Z.map(z=>({id:z.id,none:F(z.none),noneWithRecessKids:F(z.noneR),ofWhichAdultWithin8m:F(z.near),iv:z.iv.map(i=>[i.a,i.b,'maxRecessKids',i.maxR,'maxKids',i.maxK,'nearest',i.near,i.who].join(' '))}));});
console.log('seed',seed);for(const z of r)console.log(JSON.stringify(z,null,0));}});
