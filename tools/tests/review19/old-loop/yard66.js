// pictures of the playground when the last duty teacher calls the children in.  node yard66.js <root> <seed> <outprefix>
const lib = require('/home/user/elementary-3d/tools/tests/lib.js');
lib.main(async ({ open, args }) => {
  const seed = +args[0], pg = await open(seed);
  await pg.setViewportSize({ width: 1280, height: 720 });
  await pg.evaluate(() => { const C = CAMPUS, r = C.debug.rendererObj(); window.__real = r.render.bind(r); window.__on = false; r.render = (s, c) => { if (window.__on) window.__real(s, c); }; C.debug.setTime(660 / 60); C.player.hideAvatar = true; });
  for (const t of [795.5, 798.5, 800.5, 802.5]) {
    const info = await pg.evaluate(t => {
      const C = CAMPUS, P = C.people, clock = P.clock, q = C.layout.zones.playground;
      C.debug.simulate((t - clock.t) / clock.minPerSec, 0.05);
      const ins = n => !n.hidden && n.level === 0 && n.x > q.x0 && n.x < q.x1 && n.z > q.z0 && n.z < q.z1;
      const kids = P.list.filter(n => n.kind === 'student' && ins(n)), ad = P.list.filter(n => n.kind !== 'student' && n.kind !== 'player' && ins(n));
      C.debug.teleport((q.x0 + q.x1) / 2, q.z1 - 2, 0); C.debug.setYaw(0, 1.15, 44);
      window.__on = true; window.__frame(); window.__on = false;
      return { t: +clock.t.toFixed(2), kidsIn: kids.length, called: kids.filter(k => k.callB).length, adultsIn: ad.map(a => [a.role, a.cls ? a.cls.id : '', a.ctx, +a.x.toFixed(0), +a.z.toFixed(0)]) };
    }, t);
    await pg.waitForTimeout(250); await pg.screenshot({ path: args[1] + t + '.png' });
    console.log(JSON.stringify(info));
  }
});
