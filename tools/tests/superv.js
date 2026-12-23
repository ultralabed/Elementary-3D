// Is there an adult in each yard while children are in it?
//   node tools/tests/superv.js <root> <seed0> <seed1>
// Simulates game minutes 660 to 820 (all five recess waves).
// A zone's area is the rectangle the game itself names it by (CAMPUS.layout.zones.<zone>), on the ground floor.
// An adult is anybody who is not a child, so the custodian counts too.
// Per zone (all "min" are game minutes):
//   kidMin        = child-minutes spent there
//   noAdultMin    = minutes with a child but no adult in it, split into
//     recessMin   = of those, with at least one child who is at recess (act 'recess')
//     passingMin  = of those, with only children passing through
//     near8Min    = of recessMin, the minutes with an adult less than 8 m outside the zone
//   noTeacherMin  = minutes with a child but no teacher and no PE coach in it (role '... Teacher' or 'PE Coach'),
//                   and noTeacherRecessMin = those with a child at recess
// gaps = one line per interval without an adult longer than 0.15 min: [start, end, most children at recess during it,
//   most children, the nearest any adult outside came in m, and who that was with ctx and class]
// Exit code 1 when a check below does not hold, per seed (summed over the three zones).
const lib = require('./lib');

const MAX_RECESS_MIN = 1;                             // short gaps at the very end of the last recess are known (up to about 0.5)
const MAX_NO_TEACHER_RECESS_MIN = 1;

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, dt = 0.05, gm = dt * clock.minPerSec;
      const t0 = 660, t1 = 820;
      const zones = ['playground', 'field', 'court'].map(id => ({
        id, q: C.layout.zones[id], kidMin: 0, none: 0, recess: 0, near8: 0, noTeacher: 0, noTeacherRecess: 0, gap: null, gaps: []
      }));
      const close = z => {
        const g = z.gap;
        if (g && g.end - g.start > 0.15) z.gaps.push([g.start, g.end, g.recessKids, g.kids, g.near, g.who]);
        z.gap = null;
      };
      // one zone, one step: who is in it, and if no adult, who is nearest
      const look = z => {
        const q = z.q;
        let kids = 0, atRecess = 0, adults = 0, teachers = 0, near = Infinity, who = '';
        for (const n of P.list) {
          if (n.hidden || n.level !== 0 || n.kind === 'player') continue;
          const inside = n.x > q.x0 && n.z > q.z0 && n.x < q.x1 && n.z < q.z1;
          if (n.kind === 'student') {
            if (inside) { kids++; if (n.act === 'recess') atRecess++; }
            continue;
          }
          if (inside) { adults++; if (/Teacher$|^PE Coach$/.test(n.role)) teachers++; continue; }
          const d = Math.hypot(Math.max(q.x0 - n.x, 0, n.x - q.x1), Math.max(q.z0 - n.z, 0, n.z - q.z1));
          if (d < near) { near = d; who = n.role + ' ' + n.ctx + (n.cls ? ' ' + n.cls.id : ''); }
        }
        z.kidMin += kids * gm;
        if (kids && !teachers) { z.noTeacher += gm; if (atRecess) z.noTeacherRecess += gm; }
        if (!kids || adults) { close(z); return; }
        z.none += gm;
        if (atRecess) { z.recess += gm; if (near < 8) z.near8 += gm; }
        const now = +clock.t.toFixed(2);
        if (!z.gap) z.gap = { start: now, end: now, recessKids: 0, kids: 0, near: Infinity, who: '' };
        const g = z.gap;
        g.end = now; g.recessKids = Math.max(g.recessKids, atRecess); g.kids = Math.max(g.kids, kids);
        if (near < g.near) { g.near = +near.toFixed(2); g.who = who; }
      };
      C.debug.setTime(t0 / 60);
      C.debug.simulate((t1 - clock.t) / clock.minPerSec, dt, () => zones.forEach(look));
      zones.forEach(close);
      const round = x => +x.toFixed(2);
      return zones.map(z => ({
        zone: z.id, kidMin: Math.round(z.kidMin), noAdultMin: round(z.none), recessMin: round(z.recess),
        passingMin: round(z.none - z.recess), near8Min: round(z.near8), noTeacherMin: round(z.noTeacher), noTeacherRecessMin: round(z.noTeacherRecess),
        gaps: z.gaps
      }));
    });
    for (const z of res) console.log(JSON.stringify(Object.assign({ seed }, z)));
    const sum = k => +res.reduce((a, z) => a + z[k], 0).toFixed(2);
    const recess = sum('recessMin'), noTeacher = sum('noTeacherRecessMin');
    if (recess > MAX_RECESS_MIN) lib.fail('recessMin ' + recess + ' > ' + MAX_RECESS_MIN + ' (seed ' + seed + ')');
    if (noTeacher > MAX_NO_TEACHER_RECESS_MIN) lib.fail('noTeacherRecessMin ' + noTeacher + ' > ' + MAX_NO_TEACHER_RECESS_MIN + ' (seed ' + seed + ')');
  }
});
