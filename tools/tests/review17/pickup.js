// afternoon pick-up detail + car overlap; node pickup.js root s0 s1
const lib = require('./lib');
lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, W = C.world, clock = P.clock, pc = W.pcar, dt = 0.05, r2 = x => +x.toFixed(2);
      C.debug.setTime(874 / 60);
      const pm = pc.visits.filter(v => !v.am), st = pm.map(() => ({})), bus = [{}, {}];
      const kids = P.list.filter(n => n.kind === 'student').map(n => ({ n, plan: n.pmV, c: -1, at: null, out: null, d: null, prev: null }));
      const hit = (a, al, aw, b, bl, bw) => { const ax = [[Math.cos(a.rot), -Math.sin(a.rot)], [Math.sin(a.rot), Math.cos(a.rot)]], bx = [[Math.cos(b.rot), -Math.sin(b.rot)], [Math.sin(b.rot), Math.cos(b.rot)]], dx = b.x - a.x, dz = b.z - a.z;
        for (const u of ax.concat(bx)) { const r = al * Math.abs(u[0] * ax[0][0] + u[1] * ax[0][1]) + aw * Math.abs(u[0] * ax[1][0] + u[1] * ax[1][1]) + bl * Math.abs(u[0] * bx[0][0] + u[1] * bx[0][1]) + bw * Math.abs(u[0] * bx[1][0] + u[1] * bx[1][1]); if (Math.abs(dx * u[0] + dz * u[1]) >= r) return false; } return true; };
      let ov = 0, busov = 0, maxLobby = 0; const ovl = [];
      C.debug.simulate((934.4 - clock.t) / clock.minPerSec, dt, () => {
        const t = clock.t;
        pm.forEach((v, i) => pc.state(v, t, st[i])); for (let k = 0; k < 2; k++) W.busState(k, t, bus[k]);
        for (let i = 0; i < pm.length; i++) { if (!st[i].on) continue;
          for (let j = i + 1; j < pm.length; j++) if (st[j].on && Math.hypot(st[i].x - st[j].x, st[i].z - st[j].z) < 5 && hit(st[i], 2.1, 1, st[j], 2.1, 1)) { ov++; if (ovl.length < 6) ovl.push([r2(t), pm[i].id, pm[j].id, r2(st[i].x), r2(st[i].z)]); }
          for (let k = 0; k < 2; k++) if (!bus[k].hidden && hit(st[i], 2.1, 1, bus[k], 5.3, 1.3)) busov++; }
        for (const k of kids) { const n = k.n;
          if (k.out !== null) continue;
          if (n.hidden && t > 885) { k.out = t; k.where = n.prev2;
            if (!n.busRider || n.bV !== undefined && n.bT > 880) { // nearest stopped car
              let b = null; pm.forEach((v, i) => { if (st[i].on && st[i].stopped) { const d = Math.hypot(st[i].x - n.x, st[i].z - n.z); if (!b || d < b[0]) b = [d, v.id]; } }); k.d = b && r2(b[0]); k.v = b && b[1]; }
            continue; }
          const sp = n.dest; if (k.at === null && sp && sp.curb != null && !n.path && n.act === 'dismiss') k.at = t; }
      });
      const cars = {}; const car = kids.filter(k => !k.n.busRider), busK = kids.filter(k => k.n.busRider);
      for (const k of kids) if (k.v !== undefined && k.d !== null) cars[k.v] = (cars[k.v] || 0) + 1;
      const w = car.filter(k => k.at !== null && k.out !== null).map(k => k.out - k.at).sort((a, b) => a - b);
      return { kids: kids.length, carKids: car.length, noOut: kids.filter(k => k.out === null).length, noOutWho: kids.filter(k => k.out === null).slice(0, 5).map(k => [k.n.name, k.n.x, k.n.z]),
        carNoStop: car.filter(k => k.out !== null && (k.d === null || k.d > 2.6)).map(k => [k.n.name, k.n.cls.id, r2(k.out), k.d]), other: car.filter(k => k.v !== k.plan).length, otherWho: car.filter(k => k.v !== k.plan).slice(0, 5).map(k => [k.n.name, k.plan, k.v, r2(k.out)]),
        wait: { n: w.length, mean: r2(w.reduce((a, b) => a + b, 0) / w.length), med: r2(w[w.length >> 1]), max: r2(w[w.length - 1]) }, emptyCars: pm.filter(v => !cars[v.id]).map(v => [v.id, v.late, r2(v.t1)]), maxLoad: Math.max(...Object.values(cars)), lastCar: r2(Math.max(...car.map(k => k.out || 0))), busOut: r2(Math.max(...busK.map(k => k.out || 0))), busByCar: busK.filter(k => k.n.bT > 880 && k.v !== undefined).length, ov, ovl, busov };
    });
    console.log(JSON.stringify(Object.assign({ seed }, res)));
  }
});
