const fs=require('fs'); const f=process.argv[2]; const rs=fs.readFileSync(f,'utf8').split('\n').filter(l=>l.startsWith('{')).map(l=>JSON.parse(l));
console.log(f,'seeds',rs.length,rs.map(r=>r.seed).join(' '));
for(const z of [0,1,2]){ const s=k=>+rs.reduce((a,r)=>a+r.zones[z][k],0).toFixed(2); console.log(rs[0].zones[z].id,'any',s('any'),'rec',s('rec'),'called',s('called'),'worst any seed',Math.max(...rs.map(r=>r.zones[z].any)),'worst rec',Math.max(...rs.map(r=>r.zones[z].rec))); }
console.log('long gaps');rs.forEach(r=>r.zones.forEach(z=>z.gaps.forEach(g=>{if(g[1]-g[0]>.5)console.log(' ',r.seed,z.id,JSON.stringify(g))})));
console.log('calls');rs.forEach(r=>r.calls.forEach(c=>console.log(' ',r.seed,JSON.stringify(c))));
const cd=[].concat(...rs.map(r=>r.called)); if(cd.length)console.log('called n',cd.length,'lost mean',cd.reduce((a,c)=>a+c[2],0)/cd.length,'max',Math.max(...cd.map(c=>c[2])),'exit mean',cd.reduce((a,c)=>a+c[3],0)/cd.length,'exit max',Math.max(...cd.map(c=>c[3])),'seat latest',Math.max(...cd.map(c=>c[4]))-5,'wait max',Math.max(...cd.map(c=>c[5])),'late',rs.map(r=>r.calledLate).join(' '));
console.log('door wait max mean',rs.reduce((a,r)=>a+r.waitAll,0)/rs.length,'max',Math.max(...rs.map(r=>r.waitAll)));
const du=[].concat(...rs.map(r=>r.duty.map(d=>[r.seed,...d])));
const W=['c_0A','c_0C','c_1B']; for(const w of W){const x=du.filter(d=>d[1]===w);console.log(w,'alone min/mean/max',Math.min(...x.map(d=>d[5])),(x.reduce((a,d)=>a+d[5],0)/x.length).toFixed(2),Math.max(...x.map(d=>d[5])),'own first min',Math.min(...x.map(d=>d[6])));}
console.log('any own<0',JSON.stringify(du.filter(d=>d[6]!==null&&d[6]<0)),'other alone>0.3',JSON.stringify(du.filter(d=>!W.includes(d[1])&&d[5]>.3)));
const b=du.filter(d=>d[7]!==null).map(d=>[+(d[7]-5).toFixed(2),d[0],d[1]]).sort((a,b)=>b[0]-a[0]);console.log('back latest',JSON.stringify(b.slice(0,8)),'n',b.length,'null',du.filter(d=>d[7]===null).length);
console.log('flips',rs.map(r=>JSON.stringify(r.flips)).join(' '));
console.log('off');rs.forEach(r=>r.off.forEach(o=>console.log(' ',r.seed,JSON.stringify(o))));
console.log('ov');rs.forEach(r=>{if(Object.keys(r.ov).length)console.log(' ',r.seed,JSON.stringify(r.ov))});
const sl=[].concat(...rs.map(r=>r.slide.map(s=>[r.seed,...s])));console.log('slide mid-ride',sl.length,'wrong',sl.filter(s=>s[6]).length,JSON.stringify(sl.filter(s=>s[6]).slice(0,4)));
console.log('jumps',rs.map(r=>r.nj).join(' '));rs.forEach(r=>r.jumps.filter(j=>/Teacher|Coach|Cust|Princ/.test(j[1])).forEach(j=>console.log(' ',r.seed,JSON.stringify(j))));
