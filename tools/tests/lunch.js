// Does every lunch wave get to its cafeteria seats in time, and out again for recess?
//   node tools/tests/lunch.js <root> <seed0> <seed1>
// Simulates game minutes 645 to 802. One line per wave:
//   kids     = children in the wave
//   notSat   = not yet sitting at a cafeteria table at lunch start + 6 (waiting there without a tray counts as sitting)
//   noTray   = not yet sitting there with their tray at lunch start + 6
//   cls      = per class [latest child sitting, latest child sitting with tray], minutes relative to the lunch start
//              (null = some child of the class never did)
//   stillIn  = children inside the cafeteria when their recess is half over (start + 15), stillWho = up to 6 of them
const lib = require('./lib');

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock;
      C.debug.setTime(645 / 60);
      const cafe = C.layout.roomById.cafe, table = new Set(C.nav.spots.lunch), waves = [];
      for (const cl of C.layout.classes) {
        const b = P.blocks[cl.students[0].group], s = b.find(x => x[1] === 'lunch')[0];
        const w = waves[cl.wave] || (waves[cl.wave] = { wave: cl.wave, s, kids: [], mid: null });
        for (const n of cl.students) w.kids.push({ n, cl, sat: null, tray: null });
      }
      C.debug.simulate((802 - clock.t) / clock.minPerSec, 0.05, () => {
        for (const w of waves) {
          for (const k of w.kids) {
            const n = k.n;
            if (n.act !== 'lunch' || n.path || n.hidden || n.sit <= 0.5 || !table.has(n.dest)) continue;
            if (k.sat === null) k.sat = clock.t - w.s;
            if (k.tray === null && n.prop === 1) k.tray = clock.t - w.s;
          }
          if (w.mid === null && clock.t >= w.s + 25 + 15) w.mid = w.kids.filter(k => !k.n.hidden && k.n.level === 0 && k.n.x > cafe.x0 && k.n.x < cafe.x1 && k.n.z > cafe.z0 && k.n.z < cafe.z1).map(k => [k.n.name, k.cl.id]);
        }
      });
      const latest = a => a.some(x => x === null) ? null : +Math.max(...a).toFixed(2);
      return waves.map(w => {
        const cls = {};
        for (const k of w.kids) (cls[k.cl.id] || (cls[k.cl.id] = [])).push(k);
        return {
          wave: w.wave, s: w.s, kids: w.kids.length,
          notSat: w.kids.filter(k => k.sat === null || k.sat > 6).length, noTray: w.kids.filter(k => k.tray === null || k.tray > 6).length,
          cls: Object.fromEntries(Object.entries(cls).map(([id, a]) => [id, [latest(a.map(k => k.sat)), latest(a.map(k => k.tray))]])),
          stillIn: w.mid ? w.mid.length : null, stillWho: w.mid ? w.mid.slice(0, 6) : []
        };
      });
    });
    for (const r of res) console.log(JSON.stringify(Object.assign({ seed }, r)));
    const sum = k => res.reduce((a, r) => a + r[k], 0);
    console.log(JSON.stringify({ seed, summary: true, kids: sum('kids'), notSat: sum('notSat'), noTray: sum('noTray'), stillIn: sum('stillIn') }));
  }
});
