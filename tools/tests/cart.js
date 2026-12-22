// Does the drawn cart stay calm when the custodian lets go of it?
//   node tools/tests/cart.js <root> [seed=0]
// Draws every frame from game minute 528 to 536.  For each parking (the moment a cart stops being held) it reports, over the
// following 2 seconds, turnDeg = the total drawn turn and glideM = the total way the drawn cart moved; maxTurnDeg / maxGlideM are the largest.
const lib = require('./lib');

lib.main(async ({ open, args }) => {
  const seed = args[0] === undefined ? 0 : +args[0];
  const pg = await open(seed);
  const res = await pg.evaluate(() => {
    const C = CAMPUS, P = C.people, clock = P.clock, t0 = 528, t1 = 536, AFTER = 40;      // 40 frames of 0.05 s = 2 s
    C.debug.setTime(t0 / 60);
    window.__frame();
    const carts = P.list.filter(n => n.cu).map(n => ({ n, held: n.cu.held, x: n.cu.cx, z: n.cu.cz, h: n.cu.ch, open: null }));
    const events = [];
    let frames = 0;
    while ((clock.t < t1 || carts.some(k => k.open)) && frames < 20000) {
      window.__frame(); frames++;
      carts.forEach((k, id) => {
        const c = k.n.cu;
        if (k.held && !c.held) { k.open = { cart: id, minute: +clock.t.toFixed(2), turn: 0, glide: 0, left: AFTER }; events.push(k.open); }
        const e = k.open;
        if (e) {
          if (!isNaN(k.x) && !isNaN(c.cx)) { e.turn += Math.abs(Math.atan2(Math.sin(c.ch - k.h), Math.cos(c.ch - k.h))); e.glide += Math.hypot(c.cx - k.x, c.cz - k.z); }
          if (--e.left <= 0) k.open = null;
        }
        k.held = c.held; k.x = c.cx; k.z = c.cz; k.h = c.ch;
      });
    }
    const list = events.map(e => ({ cart: e.cart, minute: e.minute, turnDeg: +(e.turn * 180 / Math.PI).toFixed(1), glideM: +e.glide.toFixed(3), complete: e.left <= 0 }));
    return { carts: carts.length, frames, parkings: list, maxTurnDeg: Math.max(0, ...list.map(e => e.turnDeg)), maxGlideM: Math.max(0, ...list.map(e => e.glideM)) };
  });
  console.log(JSON.stringify(Object.assign({ seed }, res)));
});
