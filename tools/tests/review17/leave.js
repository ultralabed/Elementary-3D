const lib = require('./lib');
lib.main(async ({ open, args }) => { for (const seed of lib.seeds(args)) { const pg = await open(seed);
  const res = await pg.evaluate(() => { const C = CAMPUS, P = C.people, ck = P.clock, L = C.layout, nav = C.nav; C.debug.setTime(696 / 60); const r = x => +x.toFixed(2);
    const E = L.classes.filter(c => c.teacher.sup).map(cl => { const b = P.blocks[cl.teacher.group], i = b.findIndex((x, k) => k > 0 && x[1] === 'class' && b[k - 1][1] === 'recess'); return { cl, s: b[i][0], i, lv: null, arr: null, out: false, gone: null }; });
    const kids = P.list.filter(n => n.kind === 'student'), br = [];
    C.debug.simulate((822 - ck.t) / ck.minPerSec, 0.05, () => { const t = ck.t;
      for (const e of E) { const T = e.cl.teacher, z = e.cl.zm;
        if (z && e.gone === null && t > e.s - 25 && z.every(c => c.students.every(s => s.blk === e.i || s.hidden))) e.gone = r(t - e.s);
        if (e.lv === null && T.ctx === 'escort:door' && t > e.s - 25 && t < e.s + 3) { e.lv = r(t - e.s); e.p = [r(T.x), r(T.z)]; e.next = T.path && [r(nav.nodes[T.path[0]].x), r(nav.nodes[T.path[0]].z)]; }
        if (e.arr === null) { const m = e.cl.room, d = nav.dline[e.cl.id].tspot, h = T.level === m.level && ((T.x > m.x0 && T.x < m.x1 && T.z > m.z0 && T.z < m.z1) || Math.hypot(T.x - d.x, T.z - d.z) < 0.5); if (!h && !L.insideBuilding(T.x, T.z, T.level)) e.out = true; else if (h && e.out) e.arr = r(t - e.s); } }
      const line = kids.filter(k => !k.hidden && !k.moving && (k.dl === 2 || k.dl === 3)); if (line.length) for (const a of P.list) { if (a.kind !== 'staff' || a.hidden || !a.moving) continue; for (const k of line) if (k.level === a.level) { const d = Math.hypot(a.x - k.x, a.z - k.z); if (d < 0.36) { const D = nav.dline[k.cls.id]; br.push([r(t), a.cls && a.cls.id, a.ctx, k.cls.id, k.dl, D ? D.slots.findIndex(q => q.i === (k.dest && k.dest.i)) : -1, r(d), 'T', r(a.x), r(a.z), 'K', r(k.x), r(k.z), 'node', a.path && nav.nodes[a.path[a.pi]].name || (a.path && nav.nodes[a.path[a.pi]].key), 'pi', a.pi, a.path && a.path.length, 'stuck', r(a.stuck), 'dirX', D.into, 'wx', r(D.wx), a.path ? a.path.slice(a.pi, a.pi + 3).map(q => [nav.nodes[q].name || nav.nodes[q].key, r(nav.nodes[q].x), r(nav.nodes[q].z)]) : 0]); } } }
    });
    return { E: E.map(e => [e.cl.id, 'gone', e.gone, 'leave', e.lv, 'arr', e.arr, 'at', e.p, e.next]), br: br.slice(0, 40) }; });
  console.log(JSON.stringify(Object.assign({ seed }, res))); } });
