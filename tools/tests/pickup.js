// The afternoon pick-up: does every child who goes home by car get into a car that has stopped for them, and does every
// bus rider get on at a parked bus?
//   node tools/tests/pickup.js <root> <seed0> <seed1>
// Sets the time to 874 and simulates to game minute 935, looking at every step. One line per seed:
//   riders     = children who go home by car (not bus riders)
//   boarded    = of them, those who vanished within NEAR_M (centre to centre) of an afternoon car that stood still
//   noCar      = of them, those who vanished with no such car; noCarWho = up to 5 [name, classId, minute, m to the nearest
//                stopped car (null = none)]
//   onCampus   = children (car or bus) still visible at the end; onCampusWho = up to 5 [name, classId, x, z]
//   busByCar   = bus riders who went home by car (they missed their bus)
//   busRiders  = children who go home by bus
//   busBoarded = of them, those who vanished within BUS_M of the body (10.6 m by 2.6 m) of their own bus while it stood
//                parked; busWorstM = the largest such distance
//   elsewhere  = bus riders who vanished any other way (car riders among them are busByCar, not this);
//                elsewhereWho = up to 5 [name, classId, minute, place]
//   onBus      = riders for whom the game recorded boarding (child.bT, js/people.js), for comparison
//   worstM     = the largest distance to the car among those boarded
//   waitMean, waitMax = game minutes a car rider stood at the curb before boarding
//   cars       = afternoon cars; emptyCars = [visit id, minute it stops] of those nobody boarded
//   carCar, carBus = steps in which the bodies of two cars, or of a car and a bus, overlap
// Exit code 1 when a check below does not hold; the waits and the empty cars are for comparison only.
const lib = require('./lib');

const NEAR_M = 3;                                     // a child boards within this distance of a stopped car
const BUS_M = 3;                                      // a bus rider boards within this distance of their parked bus
const MAX = { noCar: 0, onCampus: 0, carCar: 0, carBus: 0, elsewhere: 0 };

function measure({ NEAR_M, BUS_M }) {
  const C = CAMPUS, P = C.people, W = C.world, clock = P.clock, pc = W.pcar, dt = 0.05, round = x => +x.toFixed(2);
  C.debug.setTime(874 / 60);
  const pm = pc.visits.filter(v => !v.am), st = pm.map(() => ({})), bus = [{}, {}];
  const kids = P.list.filter(n => n.kind === 'student').map(n => ({ n, curbAt: null, out: null, car: null, m: null, busM: null, place: null, bT0: n.bT }));
  // do two boxes (centre, rotation.y, half length, half width) overlap? (separating axes, as in arrive.js)
  const hit = (a, al, aw, b, bl, bw) => {
    const ax = [[Math.cos(a.rot), -Math.sin(a.rot)], [Math.sin(a.rot), Math.cos(a.rot)]], bx = [[Math.cos(b.rot), -Math.sin(b.rot)], [Math.sin(b.rot), Math.cos(b.rot)]], dx = b.x - a.x, dz = b.z - a.z;
    for (const u of ax.concat(bx)) {
      const r = al * Math.abs(u[0] * ax[0][0] + u[1] * ax[0][1]) + aw * Math.abs(u[0] * ax[1][0] + u[1] * ax[1][1]) + bl * Math.abs(u[0] * bx[0][0] + u[1] * bx[0][1]) + bw * Math.abs(u[0] * bx[1][0] + u[1] * bx[1][1]);
      if (Math.abs(dx * u[0] + dz * u[1]) >= r) return false;
    }
    return true;
  };
  let carCar = 0, carBus = 0;
  C.debug.simulate((935 - clock.t) / clock.minPerSec, dt, () => {
    const t = clock.t;
    pm.forEach((v, i) => pc.state(v, t, st[i]));
    for (let k = 0; k < 2; k++) W.busState(k, t, bus[k]);
    for (let i = 0; i < pm.length; i++) {
      if (!st[i].on) continue;
      for (let j = i + 1; j < pm.length; j++) {
        if (st[j].on && Math.hypot(st[i].x - st[j].x, st[i].z - st[j].z) < 5 && hit(st[i], pc.P.hl, pc.P.hw, st[j], pc.P.hl, pc.P.hw)) carCar++;
      }
      for (let k = 0; k < 2; k++) if (!bus[k].hidden && hit(st[i], pc.P.hl, pc.P.hw, bus[k], 5.3, 1.3)) carBus++;
    }
    for (const k of kids) {
      const n = k.n;
      if (k.out !== null) continue;
      if (!n.hidden) {
        if (k.curbAt === null && n.act === 'dismiss' && !n.path && n.dest && n.dest.curb != null) k.curbAt = t;
        continue;
      }
      k.out = t;                                      // the step in which they vanish
      if (n.busRider) {
        const b = bus[n.busIdx];
        if (b.parked) {                               // distance to the bus body, a rectangle along its heading
          const dx = n.x - b.x, dz = n.z - b.z, along = dx * Math.cos(b.rot) - dz * Math.sin(b.rot), across = dx * Math.sin(b.rot) + dz * Math.cos(b.rot);
          k.busM = Math.hypot(Math.max(Math.abs(along) - 5.3, 0), Math.max(Math.abs(across) - 1.3, 0));
        }
        k.place = C.layout.placeAt(n.x, n.z, n.level);
      }
      pm.forEach((v, i) => {
        if (!st[i].on || !st[i].stopped) return;
        const d = Math.hypot(st[i].x - n.x, st[i].z - n.z);
        if (k.m === null || d < k.m) { k.m = d; k.car = v.id; }
      });
    }
  });

  const near = k => k.out !== null && k.m !== null && k.m <= NEAR_M;
  const riders = kids.filter(k => !k.n.busRider), boarded = riders.filter(near);
  const noCar = riders.filter(k => k.out !== null && !near(k)), here = kids.filter(k => !k.n.hidden);
  const waits = boarded.filter(k => k.curbAt !== null).map(k => k.out - k.curbAt);
  const used = new Set(kids.filter(near).map(k => k.car));
  const bused = kids.filter(k => k.n.busRider), atBus = k => k.busM !== null && k.busM <= BUS_M, onBus = bused.filter(atBus);
  const lost = bused.filter(k => k.out !== null && !atBus(k) && !near(k));
  return {
    riders: riders.length, boarded: boarded.length,
    noCar: noCar.length, noCarWho: noCar.slice(0, 5).map(k => [k.n.name, k.n.cls.id, round(k.out), k.m === null ? null : round(k.m)]),
    onCampus: here.length, onCampusWho: here.slice(0, 5).map(k => [k.n.name, k.n.cls.id, round(k.n.x), round(k.n.z)]),
    busByCar: bused.filter(k => !atBus(k) && near(k)).length,
    busRiders: bused.length, busBoarded: onBus.length, busWorstM: onBus.length ? round(Math.max(...onBus.map(k => k.busM))) : null,
    elsewhere: lost.length, elsewhereWho: lost.slice(0, 5).map(k => [k.n.name, k.n.cls.id, round(k.out), k.place]),
    onBus: bused.filter(k => k.n.bT !== k.bT0).length,
    worstM: boarded.length ? round(Math.max(...boarded.map(k => k.m))) : null,
    waitMean: waits.length ? round(waits.reduce((a, b) => a + b, 0) / waits.length) : null,
    waitMax: waits.length ? round(Math.max(...waits)) : null,
    cars: pm.length, emptyCars: pm.filter(v => !used.has(v.id)).map(v => [v.id, round(v.t1)]),
    carCar, carBus
  };
}

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(measure, { NEAR_M, BUS_M });
    console.log(JSON.stringify(Object.assign({ seed }, res)));
    for (const k of ['riders', 'busRiders']) if (!res[k]) lib.fail(k + ' 0 (seed ' + seed + ')');
    for (const k in MAX) if (res[k] > MAX[k]) lib.fail(k + ' ' + res[k] + ' > ' + MAX[k] + ' (seed ' + seed + ')');
  }
});
