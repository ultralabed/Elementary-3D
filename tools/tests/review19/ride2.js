// key / camera experiments on a quiet yard and at recess
const lib=require('./new/tools/tests/lib');
lib.main(async({open,args})=>{const pg=await open(+(args[0]||0));
const r=await pg.evaluate(()=>{const C=CAMPUS,P=C.people,Pl=C.player,L=C.layout,B=C.behavior,ck=P.clock,sw=L.swingList,me=P.player(),tw=L.play.tower,cam=C.debug.cameraObj(),R=x=>typeof x==='number'?+x.toFixed(3):x;
 C.debug.rendererObj().render=()=>{};const key=(c,d)=>window.dispatchEvent(new KeyboardEvent(d?'keydown':'keyup',{code:c}));const tapC=()=>{key('KeyC',1);key('KeyC',0)};const fr=n=>{for(let i=0;i<n;i++)__frame()};
 const out={};
 const trace=(n,fn)=>{let mx=0,mm=0,ml=0,p=null,at=null,minY=9,dirMax=0,dp=null;for(let i=0;i<n;i++){fn&&fn(i);__frame();const v=new THREE.Vector3();cam.getWorldDirection(v);const q=[Pl.x,Pl.y,Pl.z,cam.position.x,cam.position.y,cam.position.z];if(p){const c=Math.hypot(q[3]-p[3],q[4]-p[4],q[5]-p[5]);if(c>mx){mx=c;at=[i,Pl.ride&&Pl.ride.type,Pl.ride&&Pl.ride.r&&Pl.ride.r.scr&&Pl.ride.r.scr.ph];}mm=Math.max(mm,Math.hypot(q[0]-p[0],q[1]-p[1],q[2]-p[2]));dirMax=Math.max(dirMax,v.angleTo(dp)*57.3);}minY=Math.min(minY,q[4]);p=q;dp=v;if(!Pl.ride&&i>5&&fn===undefined&&i>200)break;}return {cam:R(mx),at,move:R(mm),dir:R(dirMax),camYmin:R(minY)};};
 const quiet=()=>{C.debug.setTime(10);};
 // keys held while pressing C
 for(const k of ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown']){for(const side of [-1,1]){quiet();const s=sw[4];C.debug.teleport(s.x,s.z+side*2.4,0);C.debug.setYaw(side<0?Math.PI:0,.3,7);fr(10);key(k,1);fr(2);const h=Pl.seatHint;tapC();let i=0,max=0;while(Pl.ride&&i<200){fr(1);i++;max=Math.max(max,Math.abs(s.th))}key(k,0);out['hold '+k+' side'+side]={h,rideFrames:i,amp:R(max),free:!s.taken};if(Pl.ride)Pl.stopRide();}}
 // rapid C
 for(const gap of [1,2,5]){quiet();const s=sw[4];C.debug.teleport(s.x,s.z-2.4,0);fr(10);let ons=0,was=null;for(let i=0;i<300;i++){if(i%gap===0)tapC();fr(1);if(Pl.ride&&!was)ons++;was=Pl.ride;}fr(150);out['rapid'+gap]={ons,ride:Pl.ride&&Pl.ride.type,taken:sw.map(q=>!!q.taken)};Pl.stopRide();}
 // on/off from every seat & side, camera steps at several yaws
 const cs=[];for(let i=0;i<7;i++)for(const side of [-1,1])for(const yaw of [0,1.57,3.14]){quiet();const s=sw[i];C.debug.teleport(s.x,s.z+side*2.4,0);C.debug.setYaw(yaw,.3,6);fr(80);const at0=[Pl.x-s.x,Pl.z-s.z];tapC();const t1=trace(100,()=>{});tapC();const t2=trace(100,()=>{});cs.push([i,side,yaw,t1.cam,t2.cam,t1.move,t2.move,R(Math.max(t1.dir,t2.dir)),t1.camYmin,Pl.ride?1:0,R(Pl.x-s.x),R(Pl.z-s.z),R(at0[0]),R(at0[1])]);}
 out.onoff=cs;
 // slide from around the foot
 const sl=[];for(const [dx,dz] of [[0,-2.5],[1,-2.5],[-1.2,-2.5],[0,-3.7],[.9,-1.7],[-.9,-1.7]]){quiet();C.debug.teleport(tw.x+dx,tw.z+dz,0);C.debug.setYaw(0,.4,7);fr(80);const h=Pl.seatHint,x=[R(Pl.x-tw.x),R(Pl.z-tw.z)];tapC();const t=trace(160,()=>{});sl.push([h,x,t,!!Pl.ride]);}out.slide=sl;
 // low camera: pitch min, zoom out/in, during slide
 quiet();C.debug.teleport(tw.x,tw.z-2.5,0);C.debug.setYaw(-1.57,.03,3);fr(20);tapC();out.slideLowCam=trace(160,()=>{});
 // fast
 quiet();C.debug.teleport(sw[4].x,sw[4].z-2.4,0);C.debug.setYaw(1.2,.3,6);fr(20);C.debug.setFast(true);tapC();out.fastOn=trace(80,()=>{});tapC();out.fastOff=trace(60,()=>{});out.fastEnd=[!!Pl.ride,!!sw[4].taken,Pl.y];C.debug.teleport(tw.x,tw.z-2.5,0);fr(5);tapC();out.fastSlide=trace(60,()=>{});out.fastSlideEnd=[!!Pl.ride,R(Pl.y)];C.debug.setFast(false);
 // slide wait: W pressed while waiting
 // day rollover on the swing
 C.debug.setTime(23.0);out.rollT=ck.t;{C.debug.teleport(sw[4].x,sw[4].z-2.4,0);fr(10);tapC();fr(40);const on=!!Pl.ride;let i=0;C.debug.setFast(true);let was=ck.t,rolled=null;while(i<40000&&!rolled){__frame();i++;if(ck.t<was-10)rolled=[was,ck.t];was=ck.t;}fr(5);C.debug.setFast(false);out.roll={on,i,rolled,ride:Pl.ride&&Pl.ride.type,taken:!!sw[4].taken,y:Pl.y,pos:[Pl.x,Pl.z]};}
 return out;});
for(const k in r)console.log(k,JSON.stringify(r[k]));});
