// Do drawing and fast time leave the simulation unchanged?
//   node tools/tests/fastsame.js <root> ["<t:seconds,...>"] [seed=0]
// For each case the time is set to t (game minutes) and `seconds` of game-real time are run in steps of 0.05 s,
// each way on a freshly loaded page with the same seed:
//   A  CAMPUS.debug.simulate
//   B  the game's own frame loop (main.js frame(): same steps, drawing with the real camera); the GPU call
//      renderer.render is skipped except on every 200th frame, to save time
//   C  simulate with fast time on (5 steps per call, a fifth as many calls)
// Compares x, z, level and ctx of every person, exactly. diff = number of people who differ.
// Exit code 1 when a check below does not hold.
const lib = require('./lib');

const MAX_DIFF = 0;

lib.main(async ({ open, args }) => {
  const cases = (args[0] || '482:120,703:200,530:120,872:90,932:150').split(',').map(c => c.split(':').map(Number));
  const seed = +(args[1] || 0);
  for (const [t, secs] of cases) {
    const got = {};
    for (const way of ['A', 'B', 'C']) {
      const pg = await open(seed);
      got[way] = await pg.evaluate(({ t, secs, way }) => {
        const C = CAMPUS, P = C.people, dt = 0.05, steps = Math.round(secs / dt);
        const one = () => C.debug.simulate(dt, dt);
        C.debug.setTime(t / 60);
        const t0 = P.clock.t;
        if (way === 'A') for (let i = 0; i < steps; i++) one();
        if (way === 'B') {
          const r = C.debug.rendererObj(), real = r.render.bind(r);
          let i = 0;
          r.render = (s, c) => { if (i % 200 === 0) real(s, c); };
          for (; i < steps; i++) window.__frame();
          r.render = real;
        }
        if (way === 'C') {
          if (steps % 5) throw new Error('seconds / 0.05 must be a multiple of 5');
          C.debug.setFast(true);
          for (let i = 0; i < steps / 5; i++) one();
          C.debug.setFast(false);
        }
        return { adv: P.clock.t - t0, p: P.list.map(n => [n.x, n.z, n.level, n.ctx || ''].join(' ')) };
      }, { t, secs, way });
    }
    const cmp = w => {
      const bad = got.A.p.map((s, i) => s === got[w].p[i] ? -1 : i).filter(i => i >= 0);
      return { same: !bad.length && got.A.p.length === got[w].p.length, diff: bad.length, first: bad.length ? [bad[0], got.A.p[bad[0]], got[w].p[bad[0]]] : undefined };
    };
    const res = { seed, t, secs, minutes: +got.A.adv.toFixed(3), people: got.A.p.length, AB: cmp('B'), AC: cmp('C') };
    console.log(JSON.stringify(res));
    for (const k of ['AB', 'AC']) if (res[k].diff > MAX_DIFF || !res[k].same) lib.fail(k + ' diff ' + res[k].diff + ' > ' + MAX_DIFF + ' at t ' + t);
  }
});
