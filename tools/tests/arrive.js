// The morning street: when the parents' cars stop, who gets out of them, and when each of those children sits down.
//   node tools/tests/arrive.js <root> <seed0> <seed1>
// Sets the time to 436 and lets the arrival run by itself to 505, looking at every step.
//   cars       = every morning car: [visit id, curb (0 east, 1 west), minute it stops, children who got out]
//   maxStopped = the most cars standing at the curbs at the same time
//   minCentre  = smallest centre distance between two different cars while either is moving (near the curbs and the street in front)
//   overlaps   = [minute, id, id] of the first steps in which the bodies of two cars (one of them moving) overlap; overlapSteps counts all such steps
//   busOverlap = the number of steps in which the body of a car overlaps the body of a bus
//   kids       = [classId, name, curb, minute out of the car, minute seated, minutes between the two]; (null = did not get out of a car / not seated by 505)
//                without the planned late child (child.tardy)
//   tardy      = the planned late children, in the same form (they are not checked)
//   gotOut     = how many of kids got out of a car; farFromCar = those of them more than FAR_M from their own car (centre
//   to centre) in the step they got out; worstCarM = the largest such distance in m
// Exit code 1 when a check below does not hold.
const lib = require('./lib');

const FAR_M = 3;                                      // a child gets out within this distance of their own car
const MAX = { overlapSteps: 0, busOverlap: 0, farFromCar: 0, nullKids: 0 };

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(FAR_M => {
      const C = CAMPUS, P = C.people, W = C.world, clock = P.clock, pc = W.pcar, kids = [];
      C.debug.setTime(436 / 60);
      for (const cl of C.layout.classes) for (const n of cl.students) if (!n.busRider && n.amV >= 0) kids.push({ n, cl, seat: C.nav.spots['seat:' + cl.id][n.seatIdx], out: null, at: null, carM: null });
      const am = pc.visits.filter(v => v.am), got = {}, st = am.map(() => ({ on: false, x: 0, z: 0, rot: 0, spd: 0, ph: 0, stopped: false })), bus = { x: 0, z: 0, rot: 0, spd: 0, hidden: false, parked: false, leaving: false };
      // do two boxes (centre, rotation.y, half length, half width) overlap? (separating axes; the length axis of a box is (cos, -sin) in x, z)
      const hit = (a, al, aw, b, bl, bw) => {
        const ax = [[Math.cos(a.rot), -Math.sin(a.rot)], [Math.sin(a.rot), Math.cos(a.rot)]], bx = [[Math.cos(b.rot), -Math.sin(b.rot)], [Math.sin(b.rot), Math.cos(b.rot)]], dx = b.x - a.x, dz = b.z - a.z;
        for (const u of ax.concat(bx)) {
          const r = al * Math.abs(u[0] * ax[0][0] + u[1] * ax[0][1]) + aw * Math.abs(u[0] * ax[1][0] + u[1] * ax[1][1]) + bl * Math.abs(u[0] * bx[0][0] + u[1] * bx[0][1]) + bw * Math.abs(u[0] * bx[1][0] + u[1] * bx[1][1]);
          if (Math.abs(dx * u[0] + dz * u[1]) >= r) return false;
        }
        return true;
      };
      const near = a => a.on && a.z < 96 && a.x > -110 && a.x < 130;
      let maxStopped = 0, minCentre = 1e9, overlapSteps = 0, busOverlap = 0;
      const overlaps = [];
      C.debug.simulate((505 - clock.t) / clock.minPerSec, 0.05, () => {
        const t = clock.t;
        let stopped = 0;
        for (let i = 0; i < am.length; i++) { pc.state(am[i], t, st[i]); if (st[i].on && st[i].stopped) stopped++; }
        if (stopped > maxStopped) maxStopped = stopped;
        for (let i = 0; i < am.length; i++) {
          if (!near(st[i])) continue;
          for (let j = i + 1; j < am.length; j++) {
            if (!near(st[j]) || (st[i].stopped && st[j].stopped)) continue;
            const d = Math.hypot(st[i].x - st[j].x, st[i].z - st[j].z); if (d < minCentre) minCentre = d;
            if (d < 5 && hit(st[i], pc.P.hl, pc.P.hw, st[j], pc.P.hl, pc.P.hw)) { overlapSteps++; if (overlaps.length < 8) overlaps.push([+t.toFixed(2), am[i].id, am[j].id]); }
          }
          for (let k = 0; k < 2; k++) { W.busState(k, t, bus); if (!bus.hidden && hit(st[i], pc.P.hl, pc.P.hw, bus, 5.3, 1.3)) busOverlap++; }
        }
        for (const k of kids) {
          const n = k.n;
          if (k.out === null && !n.hidden && n.aV === n.amV && n.aT > 0) {
            k.out = +n.aT.toFixed(2); got[n.amV] = (got[n.amV] || 0) + 1;
            const s = st[am.indexOf(pc.visits[n.amV])];
            k.carM = s && s.on ? Math.hypot(n.x - s.x, n.z - s.z) : Infinity;
          }
          if (k.at === null && !n.hidden && !n.path && n.dest === k.seat && n.sit > 0.5) k.at = +t.toFixed(2);
        }
      });
      const row = k => [k.cl.id, k.n.name, pc.visits[k.n.amV].c, k.out, k.at, k.out === null || k.at === null ? null : +(k.at - k.out).toFixed(2)];
      const usual = kids.filter(k => !k.n.tardy), dists = usual.filter(k => k.carM !== null).map(k => k.carM);
      return {
        gotOut: dists.length, farFromCar: dists.filter(d => d > FAR_M).length, worstCarM: dists.length ? +Math.max(...dists).toFixed(2) : null,
        cars: am.slice().sort((a, b) => a.t1 - b.t1).map(v => [v.id, v.c, +v.t1.toFixed(2), got[v.id] || 0]),
        maxStopped, minCentre: +minCentre.toFixed(2), overlapSteps, overlaps, busOverlap,
        tardy: kids.filter(k => k.n.tardy).map(row),
        kids: usual.map(row)
      };
    }, FAR_M);
    console.log(JSON.stringify(Object.assign({ seed }, res)));
    res.nullKids = res.kids.filter(k => k[5] === null).length;
    if (!res.gotOut) lib.fail('gotOut 0 (seed ' + seed + ')');
    for (const k in MAX) if (res[k] > MAX[k]) lib.fail(k + ' ' + res[k] + ' > ' + MAX[k] + ' (seed ' + seed + ')');
  }
});
