// fuzz the player's rides during recess: invariants every frame. node fuzz.js <root> seed frames
const lib=require('./new/tools/tests/lib');
lib.main(async({open,args})=>{const [s0,s1,F]=args.map(Number);for(let seed=s0;seed<=s1;seed++){const pg=await open(seed);
const r=await pg.evaluate(({seed,F})=>{const C=CAMPUS,P=C.people,Pl=C.player,L=C.layout,B=C.behavior,A=C.nav.act,ck=P.clock,sw=L.swingList,me=P.player(),tw=L.play.tower,cam=C.debug.cameraObj();
 C.debug.rendererObj().render=()=>{};
 let a=seed*7+3;const rnd=()=>{a=(a*1103515245+12345)&0x7fffffff;return a/0x7fffffff;};
 const key=(c,d)=>window.dispatchEvent(new KeyboardEvent(d?'keydown':'keyup',{code:c}));
 const bad={},ex={};const B1=(k,x)=>{bad[k]=(bad[k]||0)+1;(ex[k]=ex[k]||[]).length<4&&ex[k].push(x);};
 const W=['KeyW','KeyA','KeyS','KeyD','ShiftLeft'];const held={};const st={swing:0,slide:0,wait:0,stops:0,jumps:0,C:0,fast:0};
 C.debug.setTime(690/60);C.debug.teleport(-4,-63,0);
 const kids=P.list.filter(n=>n.kind==='student');const waitS=new Map();let maxWait=0,maxCam=0,maxMove=0;let prev=null,lastEv='',lt=ck.t,ride0=null;
 for(let f=0;f<F;f++){ let warp=false; const u=rnd();
  if(u<.06){key('KeyC',1);key('KeyC',0);st.C++;lastEv='C';}
  else if(u<.11){const k=W[Math.floor(rnd()*5)];held[k]=!held[k];key(k,held[k]);lastEv=k+held[k];}
  else if(u<.13){for(const k of W){key(k,0);held[k]=false;}}
  else if(u<.136){const i=Math.floor(rnd()*9);if(i<7)C.debug.teleport(sw[i].x+rnd()-.5,sw[i].z+(rnd()<.5?-2.4:2.4),0);else C.debug.teleport(tw.x+rnd()-.5,tw.z-2.6-rnd(),0);warp=true;st.stops++;lastEv='tp';}
  else if(u<.1364){C.debug.setTime((675+rnd()*130)/60);warp=true;st.jumps++;lastEv='time';}
  else if(u<.139){C.debug.setFast(!ck.fast);st.fast++;lastEv='fast';}
  else if(u<.142){Pl.fp=!Pl.fp;warp=true;}
  if(!Pl.ride&&rnd()<.01){Pl.yaw=rnd()*6.28;warp=true}
  __frame(); const rd=Pl.ride; if(rd&&rd!==ride0)st[rd.type]++; ride0=rd;
  const ctx=()=>[f,+ck.t.toFixed(2),lastEv,rd&&rd.type,rd&&rd.r&&rd.r.scr&&rd.r.scr.ph,+Pl.x.toFixed(2),+Pl.y.toFixed(2),+Pl.z.toFixed(2)];
  const nk=kids.filter(n=>n.stT==='slide').length+(rd&&rd.type==='slide'?1:0); if(B.dbg&&B.dbg().slideN!==nk)B1('slideN',[B.dbg().slideN,nk,...ctx()]);
  sw.forEach((s,i)=>{const mine=rd&&rd.type==='swing'&&rd.r.stO===s; if(mine?s.taken!==me:s.taken===me)B1('taken',[i,...ctx()]); if(s.taken&&s.taken!==me&&s.taken.stO!==s)B1('takenStale',[i,s.taken.name,...ctx()]); const us=kids.filter(n=>n.scr&&n.scr.type==='swing'&&n.scr.sd===s).length+(mine?1:0); if(us>1)B1('twoOnSeat',[i,...ctx()]);});
  for(const n of kids){ if(n.stT==='slide'&&!n.scr&&!n.path&&n.act==='recess'){const w=(waitS.get(n)||0)+(ck.fast?.25:.05);waitS.set(n,w);maxWait=Math.max(maxWait,w);}else waitS.delete(n);}
  if(![Pl.x,Pl.y,Pl.z,Pl.heading,cam.position.x,cam.position.y].every(isFinite))B1('nan',ctx());
  if(!rd&&!Pl.seat){const q=L.resolve(Pl.x,Pl.z,.35,false,Pl.level);if(Math.hypot(q.x-Pl.x,q.z-Pl.z)>.06)B1('inSolid',[+Math.hypot(q.x-Pl.x,q.z-Pl.z).toFixed(2),...ctx()]); if(Math.abs(Pl.y-L.surfaceY(Pl.x,Pl.z,Pl.level))>1e-3)B1('offGround',ctx()); }
  if(Pl.y<-0.05)B1('below',ctx()); if(cam.position.y<.44)B1('camLow',ctx());
  if(prev&&!warp){const m=Math.hypot(Pl.x-prev[0],Pl.y-prev[1],Pl.z-prev[2]),c=Math.hypot(cam.position.x-prev[3],cam.position.y-prev[4],cam.position.z-prev[5]);const lim=ck.fast?1.5:.45; if(m>lim)B1('playerJump',[+m.toFixed(2),...ctx()]);if(c>lim)B1('camJump',[+c.toFixed(2),...ctx()]);if(!ck.fast){maxMove=Math.max(maxMove,m);maxCam=Math.max(maxCam,c);}}
  if(ck.t<lt-1&&!warp)B1('wrap',ctx());lt=ck.t;
  prev=[Pl.x,Pl.y,Pl.z,cam.position.x,cam.position.y,cam.position.z]; if(ck.t>805){C.debug.setTime(690/60);prev=null;}
 }
 if(Pl.ride){key('KeyC',1);} for(const k of W)key(k,0); C.debug.setFast(false); Pl.stopRide(); return {seed,st,bad,ex,maxWait,maxCam,maxMove};},{seed,F});
console.log(JSON.stringify(r));}});
