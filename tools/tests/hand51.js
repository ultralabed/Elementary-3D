// Does every teacher on yard duty get back to her classroom before the class starts?
//   node tools/tests/hand51.js <root> <seed0> <seed1>
// Simulates game minutes 696 to 822. For every class whose teacher has `sup`: hp (partner class or null), s (class start),
// arr (minutes relative to s when she first stands in her own room or at her door spot, after having been out on duty;
// negative = before the bell, null = never seen arriving). One JSON line per class.
// Exit code 1 when a check below does not hold.
const lib = require('./lib');

const MAX = { missing: 0, late: 0 };

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const rows = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock;
      C.debug.setTime(696 / 60);
      const list = C.layout.classes.filter(cl => cl.teacher.sup).map(cl => {
        const b = P.blocks[cl.teacher.group], i = b.findIndex((x, k) => k > 0 && x[1] === 'class' && b[k - 1][1] === 'recess');
        return { cl, s: b[i][0], out: false, arr: null };
      });
      C.debug.simulate((822 - clock.t) / clock.minPerSec, 0.05, () => {
        for (const e of list) {
          if (e.arr !== null) continue;
          const t = e.cl.teacher, r = e.cl.room, d = C.nav.dline[e.cl.id].tspot;
          const home = !t.hidden && t.level === r.level && ((t.x > r.x0 && t.x < r.x1 && t.z > r.z0 && t.z < r.z1) || Math.hypot(t.x - d.x, t.z - d.z) < 0.5);
          if (!home && !C.layout.insideBuilding(t.x, t.z, t.level)) e.out = true;
          else if (home && e.out) e.arr = +(clock.t - e.s).toFixed(2);
        }
      });
      return list.map(e => ({ id: e.cl.id, hp: e.cl.hp ? e.cl.hp.id : null, s: e.s, arr: e.arr }));
    });
    const got = rows.filter(r => r.arr !== null).map(r => r.arr);
    for (const r of rows) console.log(JSON.stringify(Object.assign({ seed }, r)));
    const sum = { seed, summary: true, teachers: rows.length, missing: rows.length - got.length, late: got.filter(a => a > 0).length, latest: Math.max(...got) };
    console.log(JSON.stringify(sum));
    if (!rows.length) lib.fail('no teacher on yard duty (seed ' + seed + ')');
    for (const k in MAX) if (sum[k] > MAX[k]) lib.fail(k + ' ' + sum[k] + ' > ' + MAX[k] + ' (seed ' + seed + ')');
  }
});
