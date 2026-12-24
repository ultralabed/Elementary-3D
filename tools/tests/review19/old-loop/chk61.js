// item 61 checks.  node chk61.js <root> <seed0> <seed1>
//  A: steps on which a teacher is drawn turning to a partner's line while her own line was nodded in by her less than 1.6 s ago
//  B: children sent to their seat in the middle of a slide ride: is their destination still the seat when the ride has ended?
const lib = require('/home/user/elementary-3d/tools/tests/lib.js');
lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    let pg = await open(seed);
    const a = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock;
      C.debug.setTime(696 / 60);
      let away = 0, both = 0; const who = {};
      C.debug.simulate((822 - clock.t) / clock.minPerSec, 0.05, () => {
        const now = clock.now;
        for (const cl of C.layout.classes) {
          const t = cl.teacher, D = cl.dl;
          if (!(t.waveUntil > now) || !D || !D.nod || D.st < 1 || !(now - D.tN < 1.6)) continue;
          const partnerNodNow = C.layout.classes.some(q => q.hp === cl && q.dl && q.dl.nod && q.dl.tN === now && D.tN === now);
          if (partnerNodNow) { both++; who[cl.id] = +clock.t.toFixed(2); }
          if (t.nodT === t.waveUntil) away++;
        }
      });
      return { bothNods: both, who, awaySteps: away };
    });
    pg = await open(seed);
    const b = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, done = [], sent = new Map();
      C.debug.setTime(700 / 60);
      C.debug.simulate((745 - clock.t) / clock.minPerSec, 0.05, () => {
        for (const n of P.list) {
          if (n.kind !== 'student') continue;
          if (n.scr && n.scr.type === 'slide' && !n.scr.ending && n.scr.t > 0.5 && !sent.has(n) && sent.size < 6) {
            const seat = C.nav.spots['seat:' + n.cls.id][n.seatIdx];
            P.core.goTo(n, seat, 0); sent.set(n, { seat, t: +clock.t.toFixed(2), ended: false });
          }
          const s = sent.get(n);
          if (s && !s.ended && !n.scr) { s.ended = true; done.push([n.name, n.cls.id, s.t, +clock.t.toFixed(2), n.dest === s.seat, n.dest ? (n.dest.name || n.dest.id || n.dest.i) : null]); }
        }
      });
      return { sent: sent.size, ended: done.length, keptSeat: done.filter(d => d[4]).length, rows: done };
    });
    console.log(JSON.stringify({ seed, A: a, B: b }));
  }
});
