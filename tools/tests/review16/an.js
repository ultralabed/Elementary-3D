const fs=require('fs');for(const f of process.argv.slice(2)){const R=fs.readFileSync(__dirname+'/'+f,'utf8').split('\n').filter(l=>l[0]=='{').map(JSON.parse);console.log('=====',f,'seeds',R.length);
const d=[];for(const r of R)for(const x of r.duty)d.push([r.seed,...x]);const a=d.filter(x=>x[4]!==null).sort((p,q)=>q[4]-p[4]);
console.log('duty late>0:',a.filter(x=>x[4]>0).length,'of',d.length,'missing',d.length-a.length,'latest',JSON.stringify(a.slice(0,8)));
console.log('OUT when line in',d.filter(x=>/OUT/.test(x[5])).length,'ctx recess at that time',d.filter(x=>/^recess/.test(x[5])).length);
const m=k=>(R.reduce((s,r)=>s+r[k],0)/R.length).toFixed(3);console.log('mean',m('mean'),'field',m('field'),'over2',R.reduce((s,r)=>s+r.over2,0),'late',R.reduce((s,r)=>s+r.late,0));
console.log('worst per seed',R.map(r=>r.seed+':'+r.worst[0].join(' ')).join(' | '));
console.log('brush',R.reduce((s,r)=>s+r.brush.sec,0).toFixed(2),'min',Math.min(...R.map(r=>r.brush.min)),JSON.stringify(R.flatMap(r=>r.brush.ex.map(e=>[r.seed,...e]))));
console.log('both',JSON.stringify(R.filter(r=>r.both.length).map(r=>[r.seed,r.both])));
const s={};for(const r of R)for(const k in r.stall)s[k]=(s[k]||0)+r.stall[k];for(const k in s)s[k]=+(s[k]/R.length).toFixed(1);console.log('stall/seed',JSON.stringify(s),'stuckS/seed',m('stuckS'));
console.log('jumps',R.reduce((s,r)=>s+r.jumps,0),JSON.stringify(R.flatMap(r=>r.jex.map(e=>[r.seed,...e])).slice(0,8)));
const L={};for(const r of R)for(const k in r.lhRoles)L[k]=(L[k]||0)+r.lhRoles[k];console.log('lh',JSON.stringify(L));}
