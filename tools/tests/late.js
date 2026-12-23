// The morning: is everybody at their seat when the first class starts?
//   node tools/tests/late.js <root> <seed0> <seed1>
// Sets the time to 436 (nobody here yet), lets the arrival run by itself and goes on to 505.
//   notSeated = children not sitting at their own seat at the start of their first class, without the planned late visits
//   tardy     = the planned late visits (child.tardy), with the minute each sits down, relative to the start
//   latest    = the 6 latest of the other children: [minutes relative to the start, classId, name, 'bus' or 'car/walk']
//               (null minutes = not seated by 505)
// Exit code 1 when a check below does not hold.
const lib = require('./lib');

const MAX_NOT_SEATED = 0;

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, kids = [];
      C.debug.setTime(436 / 60);
      for (const cl of C.layout.classes) for (const n of cl.students) {
        const s = P.blocks[n.group].find(x => x[1] === 'class')[0];
        kids.push({ n, cl, s, seat: C.nav.spots['seat:' + cl.id][n.seatIdx], at: null, atBell: null });
      }
      C.debug.simulate((505 - clock.t) / clock.minPerSec, 0.05, () => {
        for (const k of kids) {
          const n = k.n, sits = !n.hidden && !n.path && n.dest === k.seat && n.sit > 0.5;
          if (sits && k.at === null) k.at = +(clock.t - k.s).toFixed(2);
          if (k.atBell === null && clock.t >= k.s) k.atBell = sits;
        }
      });
      const usual = kids.filter(k => !k.n.tardy), v = k => k.at === null ? 1e9 : k.at;
      return {
        kids: kids.length, notSeated: usual.filter(k => !k.atBell).length,
        tardy: kids.filter(k => k.n.tardy).map(k => [k.at, k.cl.id, k.n.name]),
        latest: usual.sort((a, b) => v(b) - v(a)).slice(0, 6).map(k => [k.at, k.cl.id, k.n.name, k.n.busRider ? 'bus' : 'car/walk'])
      };
    });
    console.log(JSON.stringify(Object.assign({ seed }, res)));
    if (res.notSeated > MAX_NOT_SEATED) lib.fail('notSeated ' + res.notSeated + ' > ' + MAX_NOT_SEATED + ' (seed ' + seed + ')');
  }
});
