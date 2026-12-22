// Hallway stalls: people who want to walk and do not get anywhere.
//   node tools/tests/jam.js <root> <seed0> <seed1> [t0=700] [t1=820]
// Once per real second everybody is compared with where they were a second before. A person-second counts when they had a
// route at both moments, are indoors, moved less than 0.05 m, and are not waiting on purpose (door line dl 2 or 3, food
// queue lphase 1, `wait` timer, a scripted activity, being talked to).
// stallSec = total, places = top 5 by CAMPUS.layout.placeAt, longest = 5 longest single stalls
// [seconds, game minute it ended, name, class, x, z, level].
const lib = require('./lib');

lib.main(async ({ open, args }) => {
  const t0 = +(args[2] || 700), t1 = +(args[3] || 820);
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(({ t0, t1 }) => {
      const C = CAMPUS, P = C.people, clock = P.clock, L = C.layout;
      C.debug.setTime(t0 / 60);
      const prev = new Map(), run = new Map(), places = {}, longest = [];
      let step = 0, total = 0;
      const busy = n => n.hidden || n.kind === 'player' || !n.path || n.wait > 0 || n.scr || n.dl === 2 || n.dl === 3 || n.lphase === 1 || n.talkUntil > clock.now;
      const close = n => { const e = run.get(n); if (e) { longest.push(e); run.delete(n); } };
      C.debug.simulate((t1 - clock.t) / clock.minPerSec, 0.05, () => {
        if (++step % 20) return;
        for (const n of P.list) {
          const p = prev.get(n), ok = !busy(n);
          prev.set(n, ok ? [n.x, n.z, n.level] : null);
          if (ok && p && p[2] === n.level && Math.hypot(n.x - p[0], n.z - p[1]) < 0.05 && L.insideBuilding(n.x, n.z, n.level)) {
            const where = L.placeAt(n.x, n.z, n.level), e = run.get(n) || [0];
            total++; places[where] = (places[where] || 0) + 1;
            run.set(n, [e[0] + 1, +clock.t.toFixed(1), n.name, n.cls ? n.cls.id : null, +n.x.toFixed(1), +n.z.toFixed(1), n.level]);
          } else close(n);
        }
      });
      for (const n of [...run.keys()]) close(n);
      return { stallSec: total, places: Object.entries(places).sort((a, b) => b[1] - a[1]).slice(0, 5), longest: longest.sort((a, b) => b[0] - a[0]).slice(0, 5) };
    }, { t0, t1 });
    console.log(JSON.stringify(Object.assign({ seed, t0, t1 }, res)));
  }
});
