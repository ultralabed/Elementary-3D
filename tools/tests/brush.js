// Do walking teachers brush past children who stand in a door line?
//   node tools/tests/brush.js <root> <seed0> <seed1>
// Simulates game minutes 696 to 820. A pair counts when a moving teacher is within 0.3 m (same level) of a child who
// stands still in a door line (dl 2 or 3). lineSec = real seconds with at least one such pair, lineMin = the smallest
// moving-teacher to standing-line-child distance seen, ex = up to 5 [time, teacher class, teacher ctx, child class, m].
const lib = require('./lib');

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, dt = 0.05, ex = [], seen = {};
      C.debug.setTime(696 / 60);
      const teachers = P.list.filter(n => n.role === 'Teacher'), kids = P.list.filter(n => n.kind === 'student');
      let sec = 0, min = Infinity;
      C.debug.simulate((820 - clock.t) / clock.minPerSec, dt, () => {
        const line = kids.filter(k => !k.hidden && !k.moving && (k.dl === 2 || k.dl === 3));
        if (!line.length) return;
        let hit = false;
        for (const t of teachers) {
          if (t.hidden || !t.moving) continue;
          for (const k of line) {
            if (k.level !== t.level) continue;
            const d = Math.hypot(t.x - k.x, t.z - k.z);
            if (d < min) min = d;
            if (d >= 0.3) continue;
            hit = true;
            const key = t.id + ':' + k.id;
            if (ex.length < 5 && !seen[key]) { seen[key] = 1; ex.push([+clock.t.toFixed(2), t.cls ? t.cls.id : null, t.ctx, k.cls.id, +d.toFixed(3)]); }
          }
        }
        if (hit) sec += dt;
      });
      return { lineSec: +sec.toFixed(2), lineMin: min === Infinity ? null : +min.toFixed(3), ex };
    });
    console.log(JSON.stringify(Object.assign({ seed }, res)));
  }
});
