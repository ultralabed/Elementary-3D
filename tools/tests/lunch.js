// Does every lunch wave get to its cafeteria seats in time, and out again for recess?
//   node tools/tests/lunch.js <root> <seed0> <seed1>
// Simulates game minutes 645 to 802. One line per wave:
//   kids     = children in the wave
//   notSat   = not yet sitting at a cafeteria table at lunch start + 6 (waiting there without a tray counts as sitting)
//   noTray   = not yet sitting there with their tray at lunch start + 6
//   cls      = per class [latest child sitting, latest child sitting with tray], minutes relative to the lunch start
//              (null = some child of the class never did)
//   stillIn  = children inside the cafeteria when their recess is half over (start + 15), stillWho = up to 6 of them
//   teacher  = per class [teacher in, first child in, last child in, teacher out, yard duty (1 / 0)], the minutes the
//              cafeteria is first entered or left, relative to the lunch start (null = never); watched from start - 12
//              until the recess starts (start + 25)
//   noTeacher = classes whose teacher never went into the cafeteria
//   leftEarly = classes whose teacher left it before the last child was in. (A teacher on yard duty goes on to the yard
//               after that: that is fine.)
// Exit code 1 when a check below does not hold (noTeacher and leftEarly count classes). A few children get their tray
// just after start + 6 on a healthy day (0 to 4 per seed), so noTray only catches a serving line that is really stuck.
const lib = require('./lib');

const MAX = { notSat: 0, noTray: 10, stillIn: 0, noTeacher: 0, leftEarly: 0 };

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
        for (const n of cl.students) w.kids.push({ n, cl, sat: null, tray: null, in: null });
        (w.classes || (w.classes = [])).push({ cl, tIn: null, tOut: null });
      }
      const inCafe = n => !n.hidden && n.level === 0 && n.x > cafe.x0 && n.x < cafe.x1 && n.z > cafe.z0 && n.z < cafe.z1;
      // one wave, one step: who goes into the cafeteria and out again
      const watchDoor = w => {
        const t = +(clock.t - w.s).toFixed(2);
        if (t < -12 || t >= 25) return;
        for (const k of w.kids) if (k.in === null && inCafe(k.n)) k.in = t;
        for (const c of w.classes) {
          const inside = inCafe(c.cl.teacher);
          if (inside && c.tIn === null) c.tIn = t;
          if (!inside && c.tIn !== null && c.tOut === null) c.tOut = t;
        }
      }
      C.debug.simulate((802 - clock.t) / clock.minPerSec, 0.05, () => {
        for (const w of waves) {
          watchDoor(w);
          for (const k of w.kids) {
            const n = k.n;
            if (n.act !== 'lunch' || n.path || n.hidden || n.sit <= 0.5 || !table.has(n.dest)) continue;
            if (k.sat === null) k.sat = clock.t - w.s;
            if (k.tray === null && n.prop === 1) k.tray = clock.t - w.s;
          }
          if (w.mid === null && clock.t >= w.s + 25 + 15) w.mid = w.kids.filter(k => inCafe(k.n)).map(k => [k.n.name, k.cl.id]);
        }
      });
      const latest = a => a.some(x => x === null) ? null : +Math.max(...a).toFixed(2);
      return waves.map(w => {
        const cls = {};
        for (const k of w.kids) (cls[k.cl.id] || (cls[k.cl.id] = [])).push(k);
        const teacher = {}, noTeacher = [], leftEarly = [];
        for (const c of w.classes) {
          const id = c.cl.id, at = cls[id].map(k => k.in), here = at.filter(x => x !== null);
          const first = here.length ? Math.min(...here) : null, last = here.length ? Math.max(...here) : null;
          teacher[id] = [c.tIn, first, last, c.tOut, c.cl.teacher.sup ? 1 : 0];
          if (c.tIn === null) noTeacher.push(id);
          else if (c.tOut !== null && (here.length < at.length || c.tOut < last)) leftEarly.push(id);
        }
        return {
          wave: w.wave, s: w.s, kids: w.kids.length,
          notSat: w.kids.filter(k => k.sat === null || k.sat > 6).length, noTray: w.kids.filter(k => k.tray === null || k.tray > 6).length,
          cls: Object.fromEntries(Object.entries(cls).map(([id, a]) => [id, [latest(a.map(k => k.sat)), latest(a.map(k => k.tray))]])),
          stillIn: w.mid ? w.mid.length : null, stillWho: w.mid ? w.mid.slice(0, 6) : [],
          teacher, noTeacher, leftEarly
        };
      });
    });
    for (const r of res) console.log(JSON.stringify(Object.assign({ seed }, r)));
    const sum = k => res.reduce((a, r) => a + r[k], 0);
    const all = {
      seed, summary: true, kids: sum('kids'), notSat: sum('notSat'), noTray: sum('noTray'), stillIn: sum('stillIn'),
      noTeacher: [].concat(...res.map(r => r.noTeacher)), leftEarly: [].concat(...res.map(r => r.leftEarly))
    };
    console.log(JSON.stringify(all));
    for (const k in MAX) {
      const v = Array.isArray(all[k]) ? all[k].length : all[k];
      if (v > MAX[k]) lib.fail(k + ' ' + v + ' > ' + MAX[k] + ' (seed ' + seed + ')');
    }
  }
});
