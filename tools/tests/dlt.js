// When is every child back at their own seat after recess, compared with the class's start?
//   node tools/tests/dlt.js <root> <seed0> <seed1> [dt=0.05]
// Simulates game minutes 696 to 822. Minutes are relative to the class start (negative = before the bell).
// One JSON line per seed: lateN (seated after the bell, by start + 6), unseated (not seated by start + 6),
// worst (6 latest: [minutes, classId, name, recessZone]), cls (latest child per class), mean (of cls).
// Exit code 1 when a check below does not hold.
const lib = require('./lib');

const MAX = { lateN: 0, unseated: 0 };

lib.main(async ({ open, args }) => {
  const dt = +(args[2] || 0.05);
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(dt => {
      const C = CAMPUS, P = C.people, clock = P.clock, kids = [];
      C.debug.setTime(696 / 60);
      for (const cl of C.layout.classes) for (const n of cl.students) {
        const b = P.blocks[n.group], i = b.findIndex((x, k) => k > 0 && x[1] === 'class' && b[k - 1][1] === 'recess');
        kids.push({ n, cl, i, s: b[i][0], seat: C.nav.spots['seat:' + cl.id][n.seatIdx], at: null });
      }
      C.debug.simulate((822 - clock.t) / clock.minPerSec, dt, () => {
        for (const k of kids) {
          const n = k.n;
          if (k.at === null && n.blk === k.i && !n.hidden && !n.path && n.dest === k.seat && n.sit > 0.5) k.at = clock.t - k.s;
        }
      });
      const seated = kids.filter(k => k.at !== null && k.at <= 6), cls = {}, r = x => +x.toFixed(2);
      for (const k of seated) if (cls[k.cl.id] === undefined || k.at > cls[k.cl.id]) cls[k.cl.id] = k.at;
      const v = Object.values(cls);
      return {
        lateN: seated.filter(k => k.at > 0).length, unseated: kids.length - seated.length,
        worst: seated.sort((a, b) => b.at - a.at).slice(0, 6).map(k => [r(k.at), k.cl.id, k.n.name, k.n.recessZone]),
        cls: Object.fromEntries(Object.entries(cls).map(([k, x]) => [k, r(x)])), mean: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(3)
      };
    }, dt);
    console.log(JSON.stringify(Object.assign({ seed }, res)));
    for (const k in MAX) if (res[k] > MAX[k]) lib.fail(k + ' ' + res[k] + ' > ' + MAX[k] + ' (seed ' + seed + ')');
  }
});
