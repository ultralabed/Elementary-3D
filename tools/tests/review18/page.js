const {chromium}=require('playwright'),fs=require('fs'); const R=__dirname;
(async()=>{ const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const f=process.argv[2],tag=process.argv[3];
 for(const [n,o] of [['desk',{viewport:{width:1280,height:720}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]){
  const c=await b.newContext(o),p=await c.newPage(),er=[];p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')er.push(m.text().slice(0,200))});p.on('pageerror',e=>er.push(String(e)));
  await p.route('**/three.min.js',r=>r.fulfill({path:R+'/new/tools/node_modules/three/build/three.min.js'}));
  await p.route('http://x.test/',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync(f)}));
  await p.goto('http://x.test/');await p.waitForFunction(()=>!document.querySelector('#startBtn').disabled,null,{timeout:120000});
  await p.screenshot({path:`${R}/shots/${tag}_${n}_start.png`});await p.click('#startBtn',{force:true});await p.waitForTimeout(3000);
  const s0=await p.evaluate(()=>CAMPUS.debug.getState()); if(n==='desk'){await p.keyboard.down('w');await p.waitForTimeout(3000);await p.keyboard.up('w');} else await p.waitForTimeout(3000);
  const s1=await p.evaluate(()=>CAMPUS.debug.getState()); await p.screenshot({path:`${R}/shots/${tag}_${n}_play.png`});
  console.log(n,JSON.stringify({mode:await p.evaluate(()=>document.compatMode),sw:await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth,document.documentElement.scrollHeight,innerHeight,getComputedStyle(document.body).fontFamily.slice(0,30)]),t:[s0.clock,s1.clock],pos:[s0.x,s0.z,s1.x,s1.z],vis:s1.visibleNpc,er})); await c.close(); }
 await b.close(); })();
