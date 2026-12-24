// Does the drawn cart stay calm when the custodian takes it, grabs it or lets go of it, over the whole day?
//   node tools/tests/cart.js <root> [seed=0]
// The custodian draws his choices from his own generator (c.s, js/behavior.js), which the seeding of lib.js does not touch.
// The seed still changes who brushes past him, and so the angle at which he lets go of the cart.
// One continuous run from game minute 505 to 880 (all his cart windows), steps of 0.05 s. After each event
//   'take'  (he starts pushing the cart), 'grab' (he reaches for the parked cart), 'park' (he lets go of it)
// the drawn cart is followed for 2.5 s. One line per event: [event, game minute, turnDeg = total drawn turn,
// maxDegS = fastest turn in degrees per second, glideM = total way it moved, penM = deepest a corner of its footprint
// reaches into a wall while nobody holds it, x, z of its parking place].
// The last line: how many events, the largest numbers per kind, and noPose = places of nav.spots['cart:hall'] without a
// parking pose.
// Exit code 1 when a check below does not hold.
const lib = require('./lib');

const MIN_EVENTS = 1;                                 // a day without any cart event means the custodian never used it
const MAX_PARK_TURN_DEG = 20, MAX_PARK_PEN_M = 0;      // (healthy: seeds 0 to 5 turn 0 to 14.1 degrees, at 27 degrees a second at most)

lib.main(async ({ open, args }) => {
  const seed = args[0] === undefined ? 0 : +args[0];
  const pg = await open(seed);
  const res = await pg.evaluate(() => {
    const C = CAMPUS, P = C.people, clock = P.clock, L = C.layout, dt = 0.05, DEG = 180 / Math.PI;
    const FOOT = [[0.27, 0.4], [-0.27, 0.4], [0.27, -0.4], [-0.27, -0.4], [0.2, -0.47], [-0.2, -0.47]];
    const cart = P.cartState();
    const noPose = C.nav.spots['cart:hall'].filter(q => !C.behavior.cartPoseAt(q.x, q.z)).map(q => [q.x, q.z]);
    // how far the worst corner would have to be pushed to get out of a wall
    const penetration = () => {
      let deepest = 0;
      const s = Math.sin(cart.ch), c = Math.cos(cart.ch);
      for (const f of FOOT) {
        const x = cart.cx + f[0] * c + f[1] * s, z = cart.cz - f[0] * s + f[1] * c, q = L.resolve(x, z, 0.01, false, 0);
        deepest = Math.max(deepest, Math.hypot(q.x - x, q.z - z));
      }
      return deepest;
    };
    C.debug.setTime(505 / 60);
    const events = [];
    let open = null, held = cart.held, state = cart.st, h = cart.ch, x = cart.cx, z = cart.cz;
    C.debug.simulate((880 - clock.t) / clock.minPerSec, dt, () => {
      let kind = null;
      if (!held && cart.held) kind = 'take';
      if (held && !cart.held) kind = 'park';
      if (state !== 'grab' && cart.st === 'grab') kind = 'grab';
      if (kind) {
        open = { kind, minute: +clock.t.toFixed(2), turn: 0, rate: 0, glide: 0, pen: 0, left: 50, at: [+cart.at.x.toFixed(2), +cart.at.z.toFixed(2)] };
        events.push(open);
      }
      if (open && !isNaN(h)) {
        const turn = Math.abs(Math.atan2(Math.sin(cart.ch - h), Math.cos(cart.ch - h))) * DEG;
        open.turn += turn;
        open.rate = Math.max(open.rate, turn / dt);
        open.glide += Math.hypot(cart.cx - x, cart.cz - z);
        if (!cart.held) open.pen = Math.max(open.pen, penetration());
        if (--open.left <= 0) open = null;
      }
      held = cart.held; state = cart.st; h = cart.ch; x = cart.cx; z = cart.cz;
    });
    const list = events.map(e => [e.kind, e.minute, +e.turn.toFixed(1), Math.round(e.rate), +e.glide.toFixed(2), +e.pen.toFixed(3), ...e.at]);
    const worst = {};
    for (const [kind, , turn, rate, glide, pen] of list) {
      const w = worst[kind] = worst[kind] || { n: 0, turnDeg: 0, maxDegS: 0, glideM: 0, penM: 0 };
      w.n++; w.turnDeg = Math.max(w.turnDeg, turn); w.maxDegS = Math.max(w.maxDegS, rate);
      w.glideM = Math.max(w.glideM, glide); w.penM = Math.max(w.penM, pen);
    }
    return { list, worst, noPose };
  });
  for (const e of res.list) console.log(JSON.stringify(e));
  console.log(JSON.stringify({ seed, events: res.list.length, worst: res.worst, noPose: res.noPose }));
  if (res.list.length < MIN_EVENTS) lib.fail('cart events ' + res.list.length + ' < ' + MIN_EVENTS);
  const park = res.worst.park;
  if (park && park.turnDeg > MAX_PARK_TURN_DEG) lib.fail('park turnDeg ' + park.turnDeg + ' > ' + MAX_PARK_TURN_DEG);
  if (park && park.penM > MAX_PARK_PEN_M) lib.fail('park penM ' + park.penM + ' > ' + MAX_PARK_PEN_M);
});
