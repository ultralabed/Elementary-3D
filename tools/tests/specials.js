// The walk to specials: does each teacher take the class there?
//   node tools/tests/specials.js <root> <seed0> <seed1>
// Simulates game minutes 500 (before the first child sets off for the first specials slot) to 700. Every class teacher
// walks the class there (ctx 'escort:specials', js/people.js escortCtx). Per class, the minutes the specials room
// (CAMPUS.layout.roomById.<room>) is first entered, relative to the start of the class's specials, watched from 12 before
// it to 15 after it (null = never):
//   teacher, first, last = the teacher, the first child, the last child
//   notIn    = children of the class who did not go in
// The summary line per seed:
//   noTeacher = classes whose teacher never went into the room
//   late      = classes whose teacher went in only after the start of the specials (on the healthy game every teacher is
//               in 5 to 12 minutes before it, seeds 0 and 1)
//   notIn     = children who did not go in
//   behind    = classes whose teacher went in after the first child (for comparison)
//   lastMax   = the latest child of all
// Exit code 1 when a check below does not hold (noTeacher and late count classes).
const lib = require('./lib');

const MAX = { noTeacher: 0, late: 0, notIn: 0 };

function measure() {
  const C = CAMPUS, P = C.people, clock = P.clock;
  C.debug.setTime(500 / 60);
  const inRoom = (n, r) => !n.hidden && n.level === r.level && n.x > r.x0 && n.x < r.x1 && n.z > r.z0 && n.z < r.z1;
  const list = C.layout.classes.map(cl => ({
    cl, s: P.blocks[cl.teacher.group].find(x => x[1] === 'specials')[0],
    room: C.layout.specialRooms[cl.index % 6], tIn: null, kid: cl.students.map(() => null)
  }));
  C.debug.simulate((700 - clock.t) / clock.minPerSec, 0.05, () => {
    for (const e of list) {
      const t = +(clock.t - e.s).toFixed(2);
      if (t < -12 || t >= 15) continue;
      const r = C.layout.roomById[e.room];
      if (e.tIn === null && inRoom(e.cl.teacher, r)) e.tIn = t;
      e.cl.students.forEach((n, k) => { if (e.kid[k] === null && inRoom(n, r)) e.kid[k] = t; });
    }
  });
  return list.map(e => {
    const here = e.kid.filter(x => x !== null);
    return {
      id: e.cl.id, room: e.room, s: e.s, teacher: e.tIn,
      first: here.length ? Math.min(...here) : null, last: here.length ? Math.max(...here) : null, notIn: e.kid.length - here.length
    };
  });
}

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(measure);
    for (const r of res) console.log(JSON.stringify(Object.assign({ seed }, r)));
    const all = {
      seed, summary: true, classes: res.length,
      noTeacher: res.filter(r => r.teacher === null).map(r => r.id), notIn: res.reduce((a, r) => a + r.notIn, 0),
      late: res.filter(r => r.teacher !== null && r.teacher > 0).map(r => r.id),
      behind: res.filter(r => r.teacher !== null && r.first !== null && r.teacher > r.first).map(r => r.id),
      lastMax: Math.max(...res.map(r => r.last === null ? -Infinity : r.last))
    };
    console.log(JSON.stringify(all));
    for (const k in MAX) {
      const v = Array.isArray(all[k]) ? all[k].length : all[k];
      if (v > MAX[k]) lib.fail(k + ' ' + v + ' > ' + MAX[k] + ' (seed ' + seed + ')');
    }
  }
});
