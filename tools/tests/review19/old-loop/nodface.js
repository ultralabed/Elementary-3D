// when a partner teacher nods a neighbouring class's line in: which way is she drawn facing?  node nodface.js <root> [seed=0] [shot.png]
const lib = require('/home/user/elementary-3d/tools/tests/lib.js');
lib.main(async ({ open, args }) => {
  const seed = +(args[0] || 0), shot = args[1];
  const pg = await open(seed);
  await pg.setViewportSize({ width: 1280, height: 720 });
  await pg.evaluate(() => {
    const C = CAMPUS, r = C.debug.rendererObj();
    window.__real = r.render.bind(r); window.__draw = false;
    r.render = (s, c) => { if (window.__draw) window.__real(s, c); };
    C.debug.setTime(706 / 60); C.player.hideAvatar = true;
    C.debug.teleport(-28.5, -12, 0); C.debug.setYaw(Math.PI, 0.7, 7);
  });
  let res = null;
  for (let i = 0; i < 400 && !res; i++) {
    res = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), deg = a => +(a * 180 / Math.PI).toFixed(1);
      window.__st = window.__st || {};
      for (let f = 0; f < 40; f++) {
        window.__frame();
        for (const cl of C.layout.classes) {
          if (!cl.hp || !cl.dl) continue;
          const D = cl.dl, key = cl.id, t = cl.hp.teacher;
          if (D.st >= 1 && D.nod && window.__st[key] === undefined && t.waveUntil > P.clock.now) window.__st[key] = { n: 0, log: [] };
          const s = window.__st[key];
          if (s && s.n < 30) {
            s.n++;
            const d = C.nav.dline[cl.id], own = C.nav.dline[cl.hp.id], m = d.slots[d.slots.length >> 1], mo = own.slots[own.slots.length >> 1];
            const drawn = t.rhOn ? t.rh : t.h;
            s.log.push([+P.clock.t.toFixed(2), deg(wrap(Math.atan2(m.x - t.x, m.z - t.z) - drawn)), deg(wrap(Math.atan2(mo.x - t.x, mo.z - t.z) - drawn)), t.rhOn ? 1 : 0]);
            if (s.n === 30) return { cls: key, partner: cl.hp.id, teacher: [+t.x.toFixed(1), +t.z.toFixed(1)], log: s.log.filter((_, k) => k % 5 === 4), clock: +P.clock.t.toFixed(2) };
          }
        }
      }
      return P.clock.t > 716 ? { none: true } : null;
    });
    if (res && !res.none && shot) {
      await pg.evaluate(r => { const C = CAMPUS; C.debug.teleport(r.teacher[0] + 1.5, r.teacher[1], 0); C.debug.setYaw(-Math.PI / 2, 0.5, 5); window.__draw = true; window.__frame(); window.__frame(); }, res);
      await pg.waitForTimeout(300); await pg.screenshot({ path: shot });
    }
  }
  console.log(JSON.stringify(res));
});
