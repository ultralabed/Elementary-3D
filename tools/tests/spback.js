// The walk back from specials: do the children get ahead of their teacher?
//   node tools/tests/spback.js <root> <seed0> <seed1>
// Simulates game minutes 515 (before the first specials slot, so every walk starts by itself) to 735. Per class:
//   early     = children who are inside their classroom before their teacher is
//   aheadS    = child-seconds (real) a child is ahead of the teacher: the route left to the classroom door is shorter for the
//               child than for the teacher by more than 0.5 m (route length, so corners do not fool it). Counted while the
//               teacher is walking with ctx 'escort:back' and both of them still have the door on their route.
//   maxAheadM = the largest such lead in metres
//   tEnter    = game minute the teacher enters the room, relative to the class start (null = not seen)
// The summary line per seed has the totals and the three classes with the largest lead [id, start, early, aheadS, maxAheadM].
// Exit code 1 when a check below does not hold; early, aheadS and maxAheadM are for comparison only.
const lib = require('./lib');

const MAX_NO_TEACHER = 0;

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, dt = 0.05;
      C.debug.setTime(515 / 60);
      const inRoom = (n, r) => !n.hidden && n.level === r.level && n.x > r.x0 && n.x < r.x1 && n.z > r.z0 && n.z < r.z1;
      const list = C.layout.classes.map(cl => {
        const b = P.blocks[cl.teacher.group], i = b.findIndex((x, k) => k > 0 && x[1] === 'class' && b[k - 1][1] === 'specials');
        return { cl, i, s: b[i][0], on: false, out: false, tAt: null, kid: cl.students.map(() => null), ahead: 0, lead: 0 };
      });
      // metres of route left to the person's own classroom door (null = no route through it)
      const toDoor = n => {
        if (!n.path) return null;
        const door = C.nav.hubByName(n.cls.id + ':door');
        let d = 0, x = n.x, z = n.z;
        for (let i = n.pi; i < n.path.length; i++) {
          const q = C.nav.nodes[n.path[i]];
          d += Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z;
          if (q === door) return d;
        }
        return null;
      };
      let step = 0;
      C.debug.simulate((735 - clock.t) / clock.minPerSec, dt, () => {
        step++;
        for (const e of list) {
          const t = e.cl.teacher, r = e.cl.room;
          if (t.ctx === 'escort:back') e.on = true;
          if (!e.on) continue;
          if (e.tAt === null) { if (!inRoom(t, r)) e.out = true; else if (e.out) e.tAt = step; }
          const left = t.ctx === 'escort:back' && t.moving ? toDoor(t) : null;
          e.cl.students.forEach((n, k) => {
            if (e.kid[k] === null && inRoom(n, r)) e.kid[k] = step;
            if (left === null || n.hidden || n.act !== 'class') return;
            const own = toDoor(n);
            if (own !== null && own < left - 0.5) { e.ahead += dt; e.lead = Math.max(e.lead, left - own); }
          });
        }
      });
      return list.map(e => ({
        id: e.cl.id, s: e.s, early: e.kid.filter(k => k !== null && (e.tAt === null || k < e.tAt)).length, aheadS: +e.ahead.toFixed(1), maxAheadM: +e.lead.toFixed(1),
        tEnter: e.tAt === null ? null : +(515 + e.tAt * dt * clock.minPerSec - e.s).toFixed(2)
      }));
    });
    for (const r of res) console.log(JSON.stringify(Object.assign({ seed }, r)));
    const noTeacher = res.filter(r => r.tEnter === null).length;
    if (noTeacher > MAX_NO_TEACHER) lib.fail('noTeacher ' + noTeacher + ' > ' + MAX_NO_TEACHER + ' (seed ' + seed + ')');
    console.log(JSON.stringify({
      seed, summary: true, early: res.reduce((a, r) => a + r.early, 0), aheadS: +res.reduce((a, r) => a + r.aheadS, 0).toFixed(1),
      maxAheadM: Math.max(...res.map(r => r.maxAheadM)), noTeacher,
      worst: res.slice().sort((a, b) => b.maxAheadM - a.maxAheadM || b.aheadS - a.aheadS).slice(0, 3).map(r => [r.id, r.s, r.early, r.aheadS, r.maxAheadM])
    }));
  }
});
