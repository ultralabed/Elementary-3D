// end of the day: does everybody leave, and how crowded is the way in during the morning?  node dismiss.js <root> [seed=0]
const lib = require('/home/user/elementary-3d/tools/tests/lib.js');
lib.main(async ({ open, args }) => {
  const seed = +(args[0] || 0);
  let pg = await open(seed);
  const pm = await pg.evaluate(() => {
    const C = CAMPUS, P = C.people, clock = P.clock;
    C.debug.setTime(878 / 60);
    C.debug.simulate((934.6 - clock.t) / clock.minPerSec, 0.05);
    const kids = P.list.filter(n => n.kind === 'student'), left = kids.filter(n => !n.hidden);
    return { t: +clock.t.toFixed(1), kids: kids.length, stillHere: left.length, who: left.slice(0, 8).map(n => [n.name, n.cls.id, n.ctx, n.busRider ? 'bus' : 'car', +n.x.toFixed(0), +n.z.toFixed(0)]) };
  });
  console.log(JSON.stringify(Object.assign({ seed, part: 'afternoon' }, pm)));
  pg = await open(seed);
  const am = await pg.evaluate(() => {
    const C = CAMPUS, P = C.people, clock = P.clock, kids = P.list.filter(n => n.kind === 'student');
    C.debug.setTime(436 / 60);
    let maxNear = 0, at = 0, crowdSec = 0, where = null;
    C.debug.simulate((482 - clock.t) / clock.minPerSec, 0.05, () => {
      const w = kids.filter(n => !n.hidden && n.moving && n.level === 0);
      let best = 0, bw = null;
      for (let i = 0; i < w.length; i += 3) { const a = w[i]; let c = 0; for (const b of w) if (Math.abs(a.x - b.x) < 2 && Math.abs(a.z - b.z) < 2) c++; if (c > best) { best = c; bw = a; } }
      if (best > maxNear) { maxNear = best; at = clock.t; where = [+bw.x.toFixed(0), +bw.z.toFixed(0), String(C.layout.placeAt(bw.x, bw.z, 0))]; }
      if (best >= 12) crowdSec += 0.05;
    });
    return { maxWalkersIn4m: maxNear, at: +at.toFixed(1), where, secWith12orMore: +crowdSec.toFixed(1) };
  });
  console.log(JSON.stringify(Object.assign({ seed, part: 'morning' }, am)));
});
