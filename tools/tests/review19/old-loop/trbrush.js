// trace: who is the standing line child a walking teacher brushes, and where both are.  node trbrush.js <root> <seed> <cls> <t0> <t1>
const lib = require('/home/user/elementary-3d/tools/tests/lib.js');
lib.main(async ({ open, args }) => {
  const [seed, cid, t0, t1] = [+args[0], args[1], +args[2], +args[3]];
  const pg = await open(seed);
  const out = await pg.evaluate(({ cid, t0, t1 }) => {
    const C = CAMPUS, P = C.people, clock = P.clock, N = C.nav.nodes, log = [];
    C.debug.setTime(696 / 60);
    const cl = C.layout.classes.find(q => q.id === cid), t = cl.teacher, d = C.nav.dline[cid];
    const nm = i => (N[i].name || N[i].id || ('#' + i)) + '(' + N[i].x.toFixed(1) + ',' + N[i].z.toFixed(1) + ')';
    let last = -1;
    C.debug.simulate((t1 - clock.t) / clock.minPerSec, 0.05, () => {
      if (clock.t < t0) return;
      let best = null;
      for (const k of cl.students) { if (k.hidden || k.moving || !(k.dl === 2 || k.dl === 3)) continue; const dd = Math.hypot(k.x - t.x, k.z - t.z); if (!best || dd < best.d) best = { d: dd, k }; }
      if (clock.t - last > 0.04 || (best && best.d < 0.3)) {
        last = clock.t;
        log.push([+clock.t.toFixed(2), t.ctx, t.moving ? 'walk' : 'stand', +t.x.toFixed(2), +t.z.toFixed(2), t.path ? t.path.slice(t.pi, t.pi + 4).map(nm).join(' > ') : '-', best ? [+best.d.toFixed(2), best.k.name, best.k.dl, +best.k.x.toFixed(2), +best.k.z.toFixed(2), best.k.dest ? nm(best.k.dest.i) : ''] : null, cl.dl ? cl.dl.st : null]);
      }
    });
    return { step: [d.step.x, d.step.z], tspot: [d.tspot.x, d.tspot.z], gather: [d.gather.x, d.gather.z], slot0: [d.slots[0].x, d.slots[0].z], slotN: [d.slots[d.slots.length - 1].x, d.slots[d.slots.length - 1].z], log };
  }, { cid, t0, t1 });
  console.log(JSON.stringify(Object.assign({}, out, { log: undefined })));
  for (const l of out.log) console.log(JSON.stringify(l));
});
