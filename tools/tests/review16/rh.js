// (c)2: drawn-heading snap when the camera's full-pose range is left; (c)3: drawn heading after a time jump
const lib=require('/home/user/elementary-3d/tools/tests/lib');
lib.main(async({open,args})=>{const pg=await open(0);
const r=await pg.evaluate(()=>{const C=CAMPUS,P=C.people,k=P.clock,W=C.world,D=180/Math.PI,w=a=>Math.atan2(Math.sin(a),Math.cos(a)),F=x=>+x.toFixed(1);const dh=n=>n.rhOn?n.rh:n.h;const out={};
const cam={position:{x:0,y:3,z:0}};const kids=P.list.filter(n=>n.kind!=='player');
const one=(cx,cz,lv,dt)=>{cam.position.x=cx;cam.position.z=cz;P.update(dt,cam,cx,cz,lv);};
for(const [name,t,near,far,lv,lv2] of [['recess',11.7,[-10,-55],[80,40],0,0],['class',9.5,[-20,-10],[-20,-60],0,0],['floor change',9.5,[-20,-10],[-20,-10],0,1]]){
 for(const dt of [.05,1/60]){C.debug.setTime(t);for(let i=0;i<200;i++)one(near[0],near[1],lv,dt);
 let snap=0,cnt=0,on=0,left=0;for(let c=0;c<20;c++){for(let i=0;i<Math.round(2/dt);i++)one(near[0],near[1],lv,dt);
  const b=kids.map(n=>[dh(n),n.h,n.rhOn,n.hidden]);on+=b.filter(x=>x[2]&&!x[3]).length;one(far[0],far[1],lv2,dt);
  kids.forEach((n,i)=>{if(n.hidden||b[i][3]||!b[i][2])return;const j=Math.abs(w((dh(n)-b[i][0])-(n.h-b[i][1])));if(j>.35)cnt++;snap=Math.max(snap,j);});
  for(let i=0;i<Math.round(1.5/dt);i++)one(far[0],far[1],lv2,dt);left+=kids.filter(n=>!n.hidden&&n.rhOn&&Math.hypot(n.x-far[0],n.z-far[1])>36).length;}
 out[name+' dt '+dt.toFixed(3)]={turnedPeople:on,worstStepDeg:F(snap*D),stepsOver20deg:cnt,stillTurnedAfter1_5s:left};}}
 const J=[];for(const [a,b] of [[9.5,10.2],[9.5,9.6],[11.7,11.8],[10.2,9.5],[11.7,13]]){C.debug.setTime(a);for(let i=0;i<300;i++)one(-20,-10,0,.05);const on=kids.filter(n=>n.rhOn).length;C.debug.setTime(b);const imm=kids.filter(n=>!n.hidden&&n.rhOn&&Math.abs(w(n.rh-n.h))>.35).length;one(-20,-10,0,.05);
  const bad=kids.filter(n=>!n.hidden&&n.rhOn&&n.rfT==null&&Math.abs(w(n.rh-n.h))>.35);J.push([a,b,'turnedBefore',on,'staleAfterJump',imm,'wrongInFirstFrame',bad.length,'worstDeg',F(Math.max(0,...bad.map(n=>Math.abs(w(n.rh-n.h))))*D)].join(' '));}
 out.jump=J;return out;});console.log(JSON.stringify(r,null,1));});
