// How long is a yard-duty teacher alone in an empty yard before the first child gets there?
//   node tools/tests/alone.js <root> <seed0> <seed1>
// Simulates game minutes 655 to 800 (all five waves going out). A yard's area is CAMPUS.layout.zones.<zone>, ground floor.
// Per duty teacher (all "min" are game minutes):
//   in       = the minute she enters her yard on the way to duty (after her wave's lunch has started)
//   child    = the minute the first child of any class is in the yard from then on (in, when one is there already)
//   aloneMin = child - in
//   lateMin  = how long before "in" a child of her own wave and yard was there at recess (0 = she was there first)
//   first    = that wave's first child there at recess: [minute, class, minutes before its recess]
// Per seed: the worst and mean aloneMin of each wave, and every lateMin above 0. Exit code 1 when lateMin > 0 or a teacher never arrives.
const lib = require('./lib');

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, dt = 0.05;
      const inside = (n, q) => !n.hidden && n.level === 0 && n.x > q.x0 && n.z > q.z0 && n.x < q.x1 && n.z < q.z1;
      const kids = P.list.filter(n => n.kind === 'student');
      const duty = P.list.filter(n => n.role === 'Teacher' && n.sup).map(n => ({
        n, cls: n.cls.id, wave: n.cls.wave, zone: n.cls.students[0].recessZone, lunch: 660 + 25 * n.cls.wave, in: null, child: null, first: null
      }));
      C.debug.setTime(655 / 60);
      C.debug.simulate((800 - clock.t) / clock.minPerSec, dt, () => {
        const t = clock.t;
        for (const d of duty) {
          if (t < d.lunch) continue;
          const q = C.layout.zones[d.zone];
          if (!d.first) {
            const k = kids.find(k => k.act === 'recess' && k.cls.wave === d.wave && k.recessZone === d.zone && inside(k, q));
            if (k) d.first = [t, k.cls.id, d.lunch + 25 - t];
          }
          if (d.in === null && t > d.lunch + 4 && inside(d.n, q)) d.in = t;
          if (d.in !== null && d.child === null && kids.some(k => inside(k, q))) d.child = t;
        }
      });
      const r = x => x === null ? null : +x.toFixed(2);
      return duty.map(d => ({
        cls: d.cls, wave: d.wave, zone: d.zone, in: r(d.in), child: r(d.child), aloneMin: d.in === null || d.child === null ? null : r(d.child - d.in),
        lateMin: d.in !== null && d.first ? r(Math.max(0, d.in - d.first[0])) : 0, first: d.first && [r(d.first[0]), d.first[1], r(d.first[2])]
      })).sort((a, b) => a.wave - b.wave || (a.cls < b.cls ? -1 : 1));
    });
    for (const d of res) console.log(JSON.stringify(Object.assign({ seed }, d)));
    const waves = {};
    for (const d of res) if (d.aloneMin !== null) (waves[d.wave] = waves[d.wave] || []).push(d.aloneMin);
    console.log(JSON.stringify({ seed, waves: Object.keys(waves).map(w => ({ wave: +w, worst: Math.max(...waves[w]), mean: +(waves[w].reduce((a, x) => a + x, 0) / waves[w].length).toFixed(2) })) }));
    for (const d of res) {
      if (d.aloneMin === null) lib.fail(d.cls + ' never in the yard with a child (seed ' + seed + ')');
      if (d.lateMin > 0) lib.fail(d.cls + ' lateMin ' + d.lateMin + ' (seed ' + seed + ')');
    }
  }
});
