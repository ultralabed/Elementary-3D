// node probe.js root s0 s1 [t0=648] [t1=822]
const lib = require('./lib');
lib.main(async ({ open, args }) => {
  const T0 = +(args[2] || 648), T1 = +(args[3] || 822);
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(({ T0, T1 }) => {
      const C = CAMPUS, P = C.people, clock = P.clock, L = C.layout, nav = C.nav, dt = 0.05, gm = dt * clock.minPerSec;
      const r2 = x => x === null ? null : +x.toFixed(2);
      C.debug.setTime(T0 / 60);
      const cafe = L.roomById.cafe, inR = (n, r) => !n.hidden && n.level === (r.level || 0) && n.x > r.x0 && n.x < r.x1 && n.z > r.z0 && n.z < r.z1;
      const cls = L.classes.map(cl => { const b = P.blocks[cl.teacher.group]; const li = b.findIndex(x => x[1] === 'lunch'); return { cl, lu: b[li][0], re: b[li + 1][0], s: b[li + 2][0], tIn: null, tOut: null, kidOut: null, first: null, last: null, in: new Set(), duty: null, zin: null, zout: null, alone: 0, early: 0, ownFirst: null, out: false, arr: null, meanLead: 0 }; });
      const flips = {}, prevCtx = new Map(), hist = new Map(), stalls = [], lastSec = new Map(), stuck = new Map(), stuckEv = [];
      const zones = ['playground', 'field', 'court'].map(id => ({ id, q: L.zones[id], gaps: [], g: null, rec: 0 }));
      const inZ = (n, q) => !n.hidden && n.level === 0 && n.x > q.x0 && n.x < q.x1 && n.z > q.z0 && n.z < q.z1;
      let step = 0;
      C.debug.simulate((T1 - clock.t) / clock.minPerSec, dt, () => {
        step++; const t = clock.t;
        for (const n of P.list) {
          if (n.kind === 'player') continue;
          if (n.kind === 'staff') {
            const p = prevCtx.get(n);
            if (p !== undefined && p !== n.ctx) {
              const h = hist.get(n) || []; const k = h.length && h[h.length - 1];
              if (k && k[1] === n.ctx && t - k[0] < 0.3) { const key = (n.cls ? n.cls.id : n.role) + ' ' + [p, n.ctx].sort().join('<>'); const f = flips[key] || (flips[key] = [r2(t), 0, 0]); f[1] = r2(t); f[2]++; }
              h.push([t, p]); hist.set(n, h);
            }
            prevCtx.set(n, n.ctx);
          }
          if (!n.hidden && n.path && n.stuck > 0.5 && L.insideBuilding(n.x, n.z, n.level)) {
            let e = stuck.get(n); if (!e || t - e.t1 > 0.03) { e = { t0: t, t1: t, d: 0, who: [n.role || n.kind, n.name, n.cls && n.cls.id, n.act || n.ctx, n.lphase || 0, n.dl || 0], at: [r2(n.x), r2(n.z), n.level], node: nav.nodes[n.path[n.pi]].name || nav.nodes[n.path[n.pi]].key, rt: null }; stuck.set(n, e); stuckEv.push(e); }
            e.t1 = t; e.d += dt;
          }
          if (step % 20 === 0) {
            const busy = n.hidden || !n.path || n.wait > 0 || n.scr || n.dl === 2 || n.dl === 3 || n.lphase === 1 || n.talkUntil > clock.now, p = lastSec.get(n);
            lastSec.set(n, busy ? null : [n.x, n.z, n.level]);
            if (!busy && p && p[2] === n.level && L.insideBuilding(n.x, n.z, n.level)) { const d = Math.hypot(n.x - p[0], n.z - p[1]); if (d < 0.2) stalls.push([r2(t), n.role || n.kind, n.cls && n.cls.id, n.act || n.ctx, r2(n.x), r2(n.z), n.level, r2(d), L.placeAt(n.x, n.z, n.level), n.gated ? 1 : 0]); }
          }
        }
        for (const e of cls) {
          const T = e.cl.teacher;
          if (t > e.lu - 12 && t < e.re) {
            const inC = inR(T, cafe);
            if (inC && e.tIn === null) e.tIn = t;
            if (e.tIn !== null && e.tOut === null && !inC) { e.tOut = t; e.kidOut = e.cl.students.filter(s => !e.in.has(s)).length; }
            for (const s of e.cl.students) if (!e.in.has(s) && inR(s, cafe)) { e.in.add(s); if (e.first === null) e.first = t; e.last = t; }
          }
          if (T.sup) {
            const z = zones.find(z => z.id === e.cl.students[0].recessZone);
            if (t > e.lu && t < e.s) {
              if (T.ctx === 'recess' && e.duty === null) e.duty = t;
              if (inZ(T, z.q)) { if (e.zin === null) e.zin = t; e.zout = t; if (!P.list.some(n => n.kind === 'student' && inZ(n, z.q))) e.alone += gm; if (t < e.re) e.early += gm; }
            }
            if (e.ownFirst === null && t > e.lu && e.cl.students.some(n => n.act === 'recess' && inZ(n, z.q))) e.ownFirst = t;
            if (t > e.re && e.arr === null) {
              const r = e.cl.room, d = nav.dline[e.cl.id].tspot, home = inR(T, r) || (T.level === r.level && Math.hypot(T.x - d.x, T.z - d.z) < 0.5);
              if (!home && !L.insideBuilding(T.x, T.z, T.level)) e.out = true; else if (home && e.out) e.arr = t - e.s;
            }
          }
        }
        for (const z of zones) {
          let rec = 0, ad = 0; for (const n of P.list) { if (n.kind === 'player' || !inZ(n, z.q)) continue; if (n.kind === 'student') { if (n.act === 'recess') rec++; } else ad++; }
          if (rec && !ad) { z.rec += gm; if (!z.g) z.gaps.push(z.g = [r2(t), 0, 0]); z.g[1] = r2(t); z.g[2] = Math.max(z.g[2], rec); } else z.g = null;
        }
      });
      return {
        flips, stalls, stuck: stuckEv.map(e => [r2(e.t0), r2(e.d), ...e.who, ...e.at, e.node]),
        lunch: cls.map(e => [e.cl.id, e.cl.teacher.sup ? 1 : 0, r2(e.tIn - e.lu), e.first && r2(e.first - e.lu), e.last && r2(e.last - e.lu), e.tOut && r2(e.tOut - e.lu), e.kidOut]),
        duty: cls.filter(e => e.cl.teacher.sup).map(e => ({ id: e.cl.id, hp: e.cl.hp && e.cl.hp.id, z: e.cl.students[0].recessZone, re: e.re, set: e.duty && r2(e.duty - e.re), zin: e.zin && r2(e.zin - e.re), own: e.ownFirst && r2(e.ownFirst - e.re), alone: r2(e.alone), early: r2(e.early), zout: e.zout && r2(e.zout - e.s), arr: r2(e.arr) })),
        zones: zones.map(z => [z.id, r2(z.rec), z.gaps.filter(g => g[1] - g[0] > 0.03)]), nodes: nav.nodes.length
      };
    }, { T0, T1 });
    console.log(JSON.stringify(Object.assign({ seed }, res)));
  }
});
