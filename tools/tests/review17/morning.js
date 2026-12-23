// crowding and congregation in the morning; node morning.js root s0 s1
const lib = require('./lib');
lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, L = C.layout, dt = 0.05, r2 = x => +x.toFixed(2);
      C.debug.setTime(436 / 60);
      const th = [8, 12, 15], sec = [0, 0, 0], where = {}; let peak = 0, pk = null, step = 0, close = 0, walkS = 0, slow = 0; const last = new Map(); const tl = {};
      const kids = P.list.filter(n => n.kind === 'student');
      C.debug.simulate((482 - clock.t) / clock.minPerSec, dt, () => {
        if (++step % 10) return; const w = kids.filter(n => !n.hidden && n.moving);
        let m = 0, mp = null;
        const g = new Map(); for (const n of w) for (const ox of [0, 1]) for (const oz of [0, 1]) { const k = n.level * 4 + ox * 2 + oz + ':' + Math.floor((n.x + ox * 2) / 4) + ':' + Math.floor((n.z + oz * 2) / 4); g.set(k, (g.get(k) || []).concat([n])); }
        for (const [k, a] of g) if (a.length > m) { m = a.length; mp = a; }
        th.forEach((q, i) => { if (m >= q) sec[i] += 0.5; });
        if (m >= 12) { const x = mp.reduce((a, n) => a + n.x, 0) / m, z = mp.reduce((a, n) => a + n.z, 0) / m, p = L.placeAt(x, z, mp[0].level) + ' ' + Math.round(x / 4) * 4 + ',' + Math.round(z / 4) * 4; where[p] = (where[p] || 0) + 0.5; const b = Math.floor(clock.t); tl[b] = (tl[b] || 0) + 0.5; }
        if (m > peak) { peak = m; pk = [r2(clock.t), r2(mp[0].x), r2(mp[0].z), mp[0].level]; }
        for (const n of w) { walkS += 0.5; if (w.some(o => o !== n && o.level === n.level && Math.hypot(o.x - n.x, o.z - n.z) < 0.4)) close += 0.5; }
        if (step % 20 === 0) for (const n of kids) { const p = last.get(n), ok = !n.hidden && n.path && !(n.wait > 0); if (ok && p && Math.hypot(n.x - p[0], n.z - p[1]) < 0.5) slow++; last.set(n, ok ? [n.x, n.z] : null); }
      });
      return { sec8_12_15: sec, peak, pk, where: Object.entries(where).sort((a, b) => b[1] - a[1]).slice(0, 8), tl, walkS: r2(walkS), closeShare: r2(close / walkS * 100), slow };
    });
    console.log(JSON.stringify(Object.assign({ seed }, res)));
  }
});
