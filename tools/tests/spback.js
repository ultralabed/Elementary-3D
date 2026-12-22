// The walk back from specials: do the children get ahead of their teacher?
//   node tools/tests/spback.js <root> <seed0> <seed1>
// Simulates game minutes 515 (before the first specials slot, so every walk starts by itself) to 735. Per class:
//   early  = children who are inside their classroom before their teacher is
//   aheadS = child-seconds (real) walking more than 0.5 m ahead of her, measured along her heading, on the same level,
//            while she is walking with ctx 'escort:back' (no limit on how far ahead)
// tEnter = game minute the teacher enters the room, relative to the class start (null = not seen).
const lib = require('./lib');

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, dt = 0.05;
      C.debug.setTime(515 / 60);
      const inRoom = (n, r) => !n.hidden && n.level === r.level && n.x > r.x0 && n.x < r.x1 && n.z > r.z0 && n.z < r.z1;
      const list = C.layout.classes.map(cl => {
        const b = P.blocks[cl.teacher.group], i = b.findIndex((x, k) => k > 0 && x[1] === 'class' && b[k - 1][1] === 'specials');
        return { cl, i, s: b[i][0], on: false, out: false, tAt: null, kid: cl.students.map(() => null), ahead: 0 };
      });
      let step = 0;
      C.debug.simulate((735 - clock.t) / clock.minPerSec, dt, () => {
        step++;
        for (const e of list) {
          const t = e.cl.teacher, r = e.cl.room;
          if (t.ctx === 'escort:back') e.on = true;
          if (!e.on) continue;
          if (e.tAt === null) { if (!inRoom(t, r)) e.out = true; else if (e.out) e.tAt = step; }
          const walking = t.ctx === 'escort:back' && t.moving, fx = Math.sin(t.h), fz = Math.cos(t.h);
          e.cl.students.forEach((n, k) => {
            if (e.kid[k] === null && inRoom(n, r)) e.kid[k] = step;
            if (walking && n.path && !n.hidden && n.level === t.level && (n.x - t.x) * fx + (n.z - t.z) * fz > 0.5) e.ahead += dt;
          });
        }
      });
      return list.map(e => ({
        id: e.cl.id, s: e.s, early: e.kid.filter(k => k !== null && (e.tAt === null || k < e.tAt)).length, aheadS: +e.ahead.toFixed(1),
        tEnter: e.tAt === null ? null : +(515 + e.tAt * dt * clock.minPerSec - e.s).toFixed(2)
      }));
    });
    for (const r of res) console.log(JSON.stringify(Object.assign({ seed }, r)));
    console.log(JSON.stringify({
      seed, summary: true, early: res.reduce((a, r) => a + r.early, 0), aheadS: +res.reduce((a, r) => a + r.aheadS, 0).toFixed(1),
      noTeacher: res.filter(r => r.tEnter === null).length,
      worst: res.slice().sort((a, b) => b.early - a.early || b.aheadS - a.aheadS).slice(0, 3).map(r => [r.id, r.s, r.early, r.aheadS])
    }));
  }
});
