// Is there an adult in each yard while children are in it?
//   node tools/tests/superv.js <root> <seed0> <seed1>
// Simulates game minutes 660 to 820 (all five recess waves).
// A zone's area is the rectangle the game itself names it by (CAMPUS.layout.zones.<zone>), on the ground floor.
// An adult is anybody who is not a child, so the custodian counts too.
// Per zone (all "min" are game minutes):
//   kidMin        = child-minutes spent there
//   anyMin        = minutes with any visible child in it, whatever the child is doing, but no adult; split into
//     recessMin   = of those, with at least one child who is at recess (act 'recess')
//     passingMin  = of those, with only children passing through
//     near8Min    = of recessMin, the minutes with an adult less than 8 m outside the zone
//   calledMin     = the part of anyMin with at least one called-in child still inside: a duty teacher who leaves calls the
//                   children in (callB, js/people.js callIn), and from that moment their act is 'class' although they
//                   still have to walk out of this yard, so recessMin does not see them
//   noTeacherMin  = minutes with a child but no teacher and no PE coach in it (role '... Teacher' or 'PE Coach'),
//                   and noTeacherRecessMin = those with a child at recess
// gaps = one line per interval of anyMin longer than 0.15 min: [start, end, most children at recess during it,
//   most children, the nearest any adult outside came in m, and who that was with ctx and class, most called children]
// Exit code 1 when a check below does not hold, per seed: anyMin for each zone, the others summed over the three zones.
const lib = require('./lib');

const MAX_ANY_MIN = 1;                                // per zone and seed (since item 66 the last adult waits for the children: 24 seeds give 0.2 at most)
const MAX_RECESS_MIN = 0.2;
const MAX_NO_TEACHER_RECESS_MIN = 1;

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, dt = 0.05, gm = dt * clock.minPerSec;
      const t0 = 660, t1 = 820;
      const zones = ['playground', 'field', 'court'].map(id => ({
        id, q: C.layout.zones[id], kidMin: 0, any: 0, called: 0, recess: 0, near8: 0, noTeacher: 0, noTeacherRecess: 0, gap: null, gaps: []
      }));
      const out = new Set();                          // called children who have left their yard
      const close = z => {
        const g = z.gap;
        if (g && g.end - g.start > 0.15) z.gaps.push([g.start, g.end, g.recessKids, g.kids, g.near, g.who, g.called]);
        z.gap = null;
      };
      // one zone, one step: who is in it, and if no adult, who is nearest
      const look = z => {
        const q = z.q;
        let kids = 0, atRecess = 0, called = 0, adults = 0, teachers = 0, near = Infinity, who = '';
        for (const n of P.list) {
          if (n.hidden || n.level !== 0 || n.kind === 'player') continue;
          const inside = n.x > q.x0 && n.z > q.z0 && n.x < q.x1 && n.z < q.z1;
          if (n.kind === 'student') {
            if (inside) { kids++; if (n.act === 'recess') atRecess++; }
            if (n.callB && n.recessZone === z.id && !out.has(n)) { if (inside) called++; else out.add(n); }
            continue;
          }
          if (inside) { adults++; if (/Teacher$|^PE Coach$/.test(n.role)) teachers++; continue; }
          const d = Math.hypot(Math.max(q.x0 - n.x, 0, n.x - q.x1), Math.max(q.z0 - n.z, 0, n.z - q.z1));
          if (d < near) { near = d; who = n.role + ' ' + n.ctx + (n.cls ? ' ' + n.cls.id : ''); }
        }
        z.kidMin += kids * gm;
        if (kids && !teachers) { z.noTeacher += gm; if (atRecess) z.noTeacherRecess += gm; }
        if (!kids || adults) { close(z); return; }
        z.any += gm;
        if (called) z.called += gm;
        if (atRecess) { z.recess += gm; if (near < 8) z.near8 += gm; }
        const now = +clock.t.toFixed(2);
        if (!z.gap) z.gap = { start: now, end: now, recessKids: 0, kids: 0, near: Infinity, who: '', called: 0 };
        const g = z.gap;
        g.end = now; g.recessKids = Math.max(g.recessKids, atRecess); g.kids = Math.max(g.kids, kids); g.called = Math.max(g.called, called);
        if (near < g.near) { g.near = +near.toFixed(2); g.who = who; }
      };
      C.debug.setTime(t0 / 60);
      C.debug.simulate((t1 - clock.t) / clock.minPerSec, dt, () => zones.forEach(look));
      zones.forEach(close);
      const round = x => +x.toFixed(2);
      return zones.map(z => ({
        zone: z.id, kidMin: Math.round(z.kidMin), anyMin: round(z.any), calledMin: round(z.called), recessMin: round(z.recess),
        passingMin: round(z.any - z.recess), near8Min: round(z.near8), noTeacherMin: round(z.noTeacher), noTeacherRecessMin: round(z.noTeacherRecess),
        gaps: z.gaps
      }));
    });
    for (const z of res) {
      console.log(JSON.stringify(Object.assign({ seed }, z)));
      if (z.anyMin > MAX_ANY_MIN) lib.fail(z.zone + ' anyMin ' + z.anyMin + ' > ' + MAX_ANY_MIN + ' (seed ' + seed + ')');
    }
    const sum = k => +res.reduce((a, z) => a + z[k], 0).toFixed(2);
    const recess = sum('recessMin'), noTeacher = sum('noTeacherRecessMin');
    if (recess > MAX_RECESS_MIN) lib.fail('recessMin ' + recess + ' > ' + MAX_RECESS_MIN + ' (seed ' + seed + ')');
    if (noTeacher > MAX_NO_TEACHER_RECESS_MIN) lib.fail('noTeacherRecessMin ' + noTeacher + ' > ' + MAX_NO_TEACHER_RECESS_MIN + ' (seed ' + seed + ')');
  }
});
