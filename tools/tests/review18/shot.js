const lib=require('/home/user/elementary-3d/tools/tests/lib'),fs=require('fs');
// args: seed tag start  json[[t,name,[cx,cy,cz],[tx,ty,tz],fov,level]]
lib.main(async({open,args})=>{ const seed=+args[0],tag=args[1],start=+args[2],shots=JSON.parse(args[3]); const pg=await open(seed); await pg.setViewportSize({width:1280,height:720}); await pg.evaluate(()=>{window.dispatchEvent(new Event('resize'));window.__frame();});
 await pg.evaluate(s=>CAMPUS.debug.setTime(s/60),start);
 for(const s of shots){ const r=await pg.evaluate(s=>{ const C=CAMPUS,P=C.people,D=C.debug,k=P.clock; const [t,name,c,g,fov,lv]=s;
  if(t>k.t)D.simulate((t-k.t)/k.minPerSec,.05); D.teleport(c[0],c[2]>-1e9?c[2]:0,lv||0); window.__frame();
  const parts=P.parts(); let sc=parts[Object.keys(parts)[0]]; while(sc.parent)sc=sc.parent;
  const cam=new THREE.PerspectiveCamera(fov||50,16/9,.1,600); cam.position.set(...c); cam.lookAt(...g); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const W=C.world,ov=[W.roofGroup.visible,W.roofUpGroup.visible,W.upperGroup.visible]; if(name.startsWith('cafe')){W.roofGroup.visible=W.roofUpGroup.visible=W.upperGroup.visible=false;}
  P.update(0,cam,g[0],g[2],lv||0); const rn=D.rendererObj(); rn.render(sc,cam);
  const cv=document.createElement('canvas');cv.width=1280;cv.height=720;const x=cv.getContext('2d');x.drawImage(rn.domElement,0,0,1280,720);x.font='bold 13px sans-serif';x.textAlign='center';const L=[];
  for(const n of P.list){ if(n.hidden||n.kind==='student'||n.kind==='player'||n.level!==(lv||0))continue; const v=new THREE.Vector3(n.x,n.y+1.9*1.05,n.z).project(cam); if(Math.abs(v.x)>1||Math.abs(v.y)>1||v.z>1)continue; const X=(v.x+1)*640,Y=(1-v.y)*360,tx=(n.cls?n.cls.id:n.role)+' '+n.ctx; x.fillStyle='#ff0';x.fillRect(X-x.measureText(tx).width/2-2,Y-24,x.measureText(tx).width+4,15);x.fillStyle='#000';x.fillText(tx,X,Y-12); L.push([tx,+n.x.toFixed(1),+n.z.toFixed(1),+n.h.toFixed(2)]);}
  [W.roofGroup.visible,W.roofUpGroup.visible,W.upperGroup.visible]=ov; return {t:k.t,L,u:cv.toDataURL('image/jpeg',.85)}; },s);
  fs.writeFileSync(`${__dirname}/shots/${tag}_${s[1]}.jpg`,Buffer.from(r.u.split(',')[1],'base64')); console.log(s[1],r.t.toFixed(2),JSON.stringify(r.L)); } });
