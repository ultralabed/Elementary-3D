const lib=require('/home/user/elementary-3d/tools/tests/lib');
lib.main(async({open,args})=>{const pg=await open(+(args[0]||0));
const r=await pg.evaluate(()=>{const C=CAMPUS,P=C.people,k=P.clock,L=C.layout,dt=.05,F=x=>+x.toFixed(2),D=180/Math.PI,B=C.behavior;const c=P.cartState(),w=a=>Math.atan2(Math.sin(a),Math.cos(a));
const spots=C.nav.spots['cart:hall'].map(q=>{const p=B.cartPoseAt(q.x,q.z);return p?[F(q.x),F(q.z),F(p.h*D),p.both]:[F(q.x),F(q.z),null];});
const FOOT=[[.27,.4],[-.27,.4],[.27,-.4],[-.27,-.4],[.2,-.47],[-.2,-.47]];const pen=()=>{let m=0;const sh=Math.sin(c.ch),co=Math.cos(c.ch);for(const f of FOOT){const x=c.cx+f[0]*co+f[1]*sh,z=c.cz-f[0]*sh+f[1]*co,q=L.resolve(x,z,.01,false,0);m=Math.max(m,Math.hypot(q.x-x,q.z-z));}return m;};
const ev=[];let open=null,held=false,st='';
for(const [a,b] of [[505,880]]){C.debug.setTime(a/60);let ph=c.ch,px=c.cx,pz=c.cz;held=c.held;st=c.st;
 C.debug.simulate((b-k.t)/k.minPerSec,dt,()=>{let e=null;if(!held&&c.held)e='take';if(held&&!c.held)e='park';if(st!=='grab'&&c.st==='grab')e='grab';
  if(e){open={e,t:F(k.t),turn:0,glide:0,pen:0,maxRate:0,n:50,at:[F(c.at.x),F(c.at.z)]};ev.push(open);}
  if(open&&!isNaN(ph)){const d=Math.abs(w(c.ch-ph));open.turn+=d*D;open.maxRate=Math.max(open.maxRate,d*D/dt);open.glide+=Math.hypot(c.cx-px,c.cz-pz);if(!c.held)open.pen=Math.max(open.pen,pen());if(--open.n<=0)open=null;}
  ph=c.ch;px=c.cx;pz=c.cz;held=c.held;st=c.st;});}
return{spots,ev:ev.map(e=>[e.e,e.t,'turn',F(e.turn),'maxDeg/s',F(e.maxRate),'glide',F(e.glide),'penetration',F(e.pen),'at',e.at].join(' '))};});
console.log(JSON.stringify(r.spots));console.log(r.ev.join('\n'));});
