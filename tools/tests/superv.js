// Is there an adult in each yard while children are in it?
//   node tools/tests/superv.js <root> <seed0> <seed1>
// Simulates game minutes 660 to 820 (all five recess waves).
// A zone's area is the rectangle the game itself names it by (CAMPUS.layout.zones.<zone>), on the ground floor.
// Per zone: kidMin = child-minutes (game) spent there, noAdultMin = game minutes with a child but no adult in it.
const lib = require('./lib');

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, dt = 0.05, gm = dt * clock.minPerSec;
      const t0 = 660, t1 = 820;
      const zones = ['playground', 'field', 'court'].map(id => {
        const q = C.layout.zones[id];
        return { id, box: [q.x0, q.z0, q.x1, q.z1], kid: 0, none: 0 };
      });
      C.debug.setTime(t0 / 60);
      C.debug.simulate((t1 - clock.t) / clock.minPerSec, dt, () => {
        for (const z of zones) { z.k = 0; z.a = 0; }
        for (const n of P.list) {
          if (n.hidden || n.level !== 0 || n.kind === 'player') continue;
          for (const z of zones) if (n.x > z.box[0] && n.z > z.box[1] && n.x < z.box[2] && n.z < z.box[3]) { if (n.kind === 'student') z.k++; else z.a++; }
        }
        for (const z of zones) { z.kid += z.k * gm; if (z.k && !z.a) z.none += gm; }
      });
      return { from: t0, to: t1, zones: Object.fromEntries(zones.map(z => [z.id, { kidMin: Math.round(z.kid), noAdultMin: +z.none.toFixed(2), box: z.box }])) };
    });
    console.log(JSON.stringify(Object.assign({ seed }, res)));
  }
});
