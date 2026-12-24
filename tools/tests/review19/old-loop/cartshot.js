// pictures of the custodian taking his cart.  node cartshot.js <root> <outprefix>
const lib = require('/home/user/elementary-3d/tools/tests/lib.js');
lib.main(async ({ open, args }) => {
  const pg = await open(0);
  await pg.setViewportSize({ width: 1100, height: 620 });
  const info = await pg.evaluate(() => {
    const C = CAMPUS, P = C.people, clock = P.clock, cart = P.cartState();
    const r = C.debug.rendererObj(); window.__real = r.render.bind(r); window.__on = false; r.render = (s, c) => { if (window.__on) window.__real(s, c); };
    C.debug.setTime(505 / 60); C.player.hideAvatar = true;
    let st = cart.st, n = 0;
    while (clock.t < 880 && n < 400000) { window.__frame(); n++; if (st !== 'grab' && cart.st === 'grab') break; st = cart.st; }
    C.debug.teleport(cart.cx, cart.cz + 0.2, 0); C.debug.setYaw(0, 0.95, 5.5);
    return { t: +clock.t.toFixed(2), cart: [+cart.cx.toFixed(2), +cart.cz.toFixed(2), +(cart.ch * 180 / Math.PI).toFixed(0)], frames: n };
  });
  console.log(JSON.stringify(info));
  for (const [k, steps] of [['a', 2], ['b', 8], ['c', 10], ['d', 14]]) {
    const s = await pg.evaluate(steps => { const C = CAMPUS, cart = C.people.cartState(); window.__on = false; for (let i = 0; i < steps - 1; i++) window.__frame(); window.__on = true; window.__frame(); return [cart.st, cart.held, +(cart.ch * 180 / Math.PI).toFixed(0), +cart.cx.toFixed(2), +cart.cz.toFixed(2)]; }, steps);
    await pg.waitForTimeout(250); await pg.screenshot({ path: args[0] + k + '.png' });
    console.log(k, JSON.stringify(s));
  }
});
