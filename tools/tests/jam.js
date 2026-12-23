// Hallway stalls: people who want to walk and do not get anywhere.
//   node tools/tests/jam.js <root> <seed0> <seed1> [t0=700] [t1=820] [m=0.2]
// Once per real second everybody is compared with where they were a second before. A person-second counts when they had a
// route at both moments, are indoors, moved less than a threshold, and are not waiting on purpose (door line dl 2 or 3,
// food queue lphase 1, `wait` timer, a scripted activity, being talked to).
// People in a jam get pushed about by a few centimetres, so a very small threshold misses them: the default is 0.2 m.
// stallSec = the person-seconds for 0.05, 0.1, 0.2, 0.3 m (and m), all from the same run. For the threshold m only:
// places = top 5 by CAMPUS.layout.placeAt, longest = 5 longest single stalls
// [seconds, game minute it ended, name, class, x, z, level].
// Over 25 seeds, game minutes 696 to 822, the mean per seed was 1.4 / 3.2 / 7.4 / 13.0 for 0.05 / 0.1 / 0.2 / 0.3 m (at t0 = 696, t1 = 822).
// The numbers are for comparison only: no threshold, the exit code is 1 only on a page error.
const lib = require('./lib');

lib.main(async ({ open, args }) => {
  const t0 = +(args[2] || 700), t1 = +(args[3] || 820), m = +(args[4] || 0.2);
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(({ t0, t1, m }) => {
      const C = CAMPUS, P = C.people, clock = P.clock, L = C.layout;
      C.debug.setTime(t0 / 60);
      const prev = new Map(), run = new Map(), places = {}, longest = [];
      const count = { 0.05: 0, 0.1: 0, 0.2: 0, 0.3: 0 };      // person-seconds per threshold
      count[m] = 0;
      let step = 0;
      const busy = n => n.hidden || n.kind === 'player' || !n.path || n.wait > 0 || n.scr || n.dl === 2 || n.dl === 3 || n.lphase === 1 || n.talkUntil > clock.now;
      const close = n => { const e = run.get(n); if (e) { longest.push(e); run.delete(n); } };
      C.debug.simulate((t1 - clock.t) / clock.minPerSec, 0.05, () => {
        if (++step % 20) return;
        for (const n of P.list) {
          const p = prev.get(n), ok = !busy(n);
          prev.set(n, ok ? [n.x, n.z, n.level] : null);
          const still = ok && p && p[2] === n.level && L.insideBuilding(n.x, n.z, n.level);
          const d = still ? Math.hypot(n.x - p[0], n.z - p[1]) : Infinity;
          for (const k in count) if (d < +k) count[k]++;
          if (d < m) {
            const where = L.placeAt(n.x, n.z, n.level), e = run.get(n) || [0];
            places[where] = (places[where] || 0) + 1;
            run.set(n, [e[0] + 1, +clock.t.toFixed(1), n.name, n.cls ? n.cls.id : null, +n.x.toFixed(1), +n.z.toFixed(1), n.level]);
          } else close(n);
        }
      });
      for (const n of [...run.keys()]) close(n);
      return { stallSec: count, places: Object.entries(places).sort((a, b) => b[1] - a[1]).slice(0, 5), longest: longest.sort((a, b) => b[0] - a[0]).slice(0, 5) };
    }, { t0, t1, m });
    console.log(JSON.stringify(Object.assign({ seed, t0, t1, m }, res)));
  }
});
