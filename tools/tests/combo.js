// The stretch after lunch recess in ONE run per seed: duty teachers, seating, door lines, stalls, nods, jumps.
//   node tools/tests/combo.js <root> <seed0> <seed1>
// Simulates game minutes 696 to 822. "Minutes" are game minutes relative to the class start (negative = before the bell).
// One JSON line per seed:
//   duty    = per teacher on yard duty: [class, partner class or null, recess zone, minute back in the room or at the door,
//             ctx when the line goes in (+ '@minute' and 'in' or 'OUT' of the building)]; null minute = never seen back
//   worst   = the 4 classes whose last child sits down latest: [class, minute, name, recess zone] (99 = never sat)
//   mean    = that latest minute averaged over all classes; field = the same for the classes that had recess on the field
//   over2   = classes whose last child sits down later than start - 2; late = children not seated by the bell
//   brush   = sec: real seconds in which a walking adult is within 0.3 m of a child standing in a door line (dl 3);
//             min: the smallest such distance in m (9 = none); ex: up to 4 [minute of day, role, adult's class, ctx, child's class, m]
//   both    = partner classes whose two lines got their nod at the same moment: [class, partner, nod, nod] (information)
//   stall   = person-seconds indoors with a route but moving less than 0.05 / 0.1 / 0.2 / 0.3 m in a second (as jam.js)
//   stuckS  = person-seconds indoors with the game's own stuck timer above 0.5
//   jumps   = moves of more than 0.6 m in one step by somebody who was visible before it (watchdog jumps); jex = the 6 biggest:
//             [minute of day, role, name, class, act or ctx, m, x from, z from, level, in a scripted activity]
//   lhRoles = steps in which an adult heads for a door line node, per 'role|ctx'
// The lines after the last seed sum all of this up over the seeds.
// Exit code 1 when a check below does not hold; jumps, both, stalls and brush are for comparison only.
const lib = require('./lib');

const MAX = { dutyLate: 0, dutyMissing: 0, late: 0 };

function measure() {
  const C = CAMPUS, P = C.people, clock = P.clock, L = C.layout, nav = C.nav, dt = 0.05;
  const round = x => +x.toFixed(2);
  C.debug.setTime(696 / 60);

  // the first class after recess, per class
  const classes = L.classes.map(cl => {
    const blocks = P.blocks[cl.teacher.group];
    const i = blocks.findIndex((x, j) => j > 0 && x[1] === 'class' && blocks[j - 1][1] === 'recess');
    return { cl, i, s: blocks[i][0], out: false, arr: null, lineIn: null, nod: null };
  });
  const kids = [];
  for (const c of classes) for (const n of c.cl.students) kids.push({ n, c, seat: nav.spots['seat:' + c.cl.id][n.seatIdx], at: null });
  const adults = P.list.filter(n => n.kind !== 'student' && n.kind !== 'player');

  const lhRoles = {}, jumps = [], brush = { sec: 0, min: 9, ex: [] };
  const stall = { 0.05: 0, 0.1: 0, 0.2: 0, 0.3: 0 };
  const lastSecond = new Map(), lastStep = new Map();
  let step = 0, stuckS = 0;

  // duty teachers coming back, and the nod that sends each door line in
  function watchTeacher(e) {
    const t = e.cl.teacher;
    if (t.sup && e.arr === null) {
      const r = e.cl.room, door = nav.dline[e.cl.id].tspot;
      const inRoom = t.x > r.x0 && t.x < r.x1 && t.z > r.z0 && t.z < r.z1;
      const home = !t.hidden && t.level === r.level && (inRoom || Math.hypot(t.x - door.x, t.z - door.z) < 0.5);
      if (!home && !L.insideBuilding(t.x, t.z, t.level)) e.out = true;
      else if (home && e.out) e.arr = round(clock.t - e.s);
    }
    const line = e.cl.dl;
    if (!line || line.blk !== e.s) return;
    if (line.st >= 1 && !e.nod) e.nod = { nod: line.nod, tN: line.tN };
    if (line.st === 3 && e.lineIn === null) {
      const where = L.insideBuilding(t.x, t.z, t.level) ? 'in' : 'OUT';
      e.lineIn = t.ctx + (t.sup ? '@' + round(clock.t - e.s) + where : '');
    }
  }

  // adults walking close past children who stand in a door line
  function watchBrushing() {
    const line = kids.filter(k => !k.n.hidden && !k.n.moving && (k.n.dl === 3));
    let hit = false;
    for (const a of adults) {
      if (a.hidden) continue;
      if (a.path) {
        const node = nav.nodes[a.path[a.pi]];
        if (node && node.lh) lhRoles[a.role + '|' + a.ctx] = (lhRoles[a.role + '|' + a.ctx] || 0) + 1;
      }
      if (!a.moving) continue;
      for (const k of line) {
        if (k.n.level !== a.level) continue;
        const d = Math.hypot(a.x - k.n.x, a.z - k.n.z);
        if (d < brush.min) brush.min = round(d);
        if (d >= 0.3) continue;
        hit = true;
        if (brush.ex.length < 4) brush.ex.push([round(clock.t), a.role, a.cls && a.cls.id, a.ctx, k.n.cls.id, round(d)]);
      }
    }
    if (hit) brush.sec += dt;
  }

  // every step: watchdog jumps and the stuck timer
  function watchJumps() {
    for (const n of P.list) {
      if (n.kind === 'player') continue;
      const p = lastStep.get(n);
      if (p && !n.hidden && !p.hidden) {
        const d = Math.hypot(n.x - p.x, n.z - p.z);
        if (d > 0.6) {
          jumps.push([round(clock.t), n.role || n.kind, n.name, n.cls && n.cls.id, n.act || n.ctx, round(d), round(p.x), round(p.z), n.level, !!n.scr]);
        }
      }
      lastStep.set(n, { x: n.x, z: n.z, hidden: n.hidden });
      if (!n.hidden && n.path && n.stuck > 0.5 && L.insideBuilding(n.x, n.z, n.level)) stuckS += dt;
    }
  }

  // once per real second: who wants to walk and does not get anywhere (the same rule as jam.js)
  function watchStalls() {
    for (const n of P.list) {
      const busy = n.hidden || n.kind === 'player' || !n.path || n.wait > 0 || n.scr || n.dl === 2 || n.dl === 3 || n.lphase === 1 || n.talkUntil > clock.now;
      const p = lastSecond.get(n);
      lastSecond.set(n, busy ? null : [n.x, n.z, n.level]);
      if (busy || !p || p[2] !== n.level || !L.insideBuilding(n.x, n.z, n.level)) continue;
      const d = Math.hypot(n.x - p[0], n.z - p[1]);
      for (const m in stall) if (d < +m) stall[m]++;
    }
  }

  C.debug.simulate((822 - clock.t) / clock.minPerSec, dt, () => {
    step++;
    classes.forEach(watchTeacher);
    for (const k of kids) {
      const n = k.n;
      if (k.at === null && n.blk === k.c.i && !n.hidden && !n.path && n.dest === k.seat && n.sit > 0.5) k.at = clock.t - k.c.s;
    }
    watchBrushing();
    watchJumps();
    if (step % 20 === 0) watchStalls();
  });

  // the last child of each class
  const last = {};
  for (const k of kids) {
    const v = k.at === null ? 99 : k.at, id = k.c.cl.id;
    if (!last[id] || v > last[id][0]) last[id] = [round(v), k.n.name, k.n.recessZone];
  }
  const rows = Object.entries(last).map(([id, v]) => [id, ...v]).sort((a, b) => b[1] - a[1]);
  const average = list => round(list.reduce((a, x) => a + x[1], 0) / list.length);

  const both = [];
  for (const e of classes) {
    const partner = e.cl.hp && classes.find(o => o.cl === e.cl.hp);
    if (partner && e.nod && partner.nod && e.nod.tN === partner.nod.tN) both.push([e.cl.id, partner.cl.id, e.nod.nod, partner.nod.nod]);
  }

  return {
    worst: rows.slice(0, 4), mean: average(rows), over2: rows.filter(x => x[1] > -2).length,
    late: kids.filter(k => k.at === null || k.at > 0).length, field: average(rows.filter(x => x[3] === 'field')),
    duty: classes.filter(e => e.cl.teacher.sup).map(e => [e.cl.id, e.cl.hp && e.cl.hp.id, e.cl.students[0].recessZone, e.arr, e.lineIn]),
    brush: { sec: round(brush.sec), min: brush.min, ex: brush.ex }, both, stall, stuckS: round(stuckS),
    jumps: jumps.length, jex: jumps.slice().sort((a, b) => b[5] - a[5]).slice(0, 6), lhRoles
  };
}

function summary(runs) {
  const sum = f => runs.reduce((s, r) => s + f(r), 0);
  const mean = k => (sum(r => r[k]) / runs.length).toFixed(3);
  const duty = [];
  for (const r of runs) for (const x of r.duty) duty.push([r.seed, ...x]);
  const back = duty.filter(x => x[4] !== null).sort((a, b) => b[4] - a[4]);
  console.log('===== summary, seeds', runs.length);
  console.log('duty late>0:', back.filter(x => x[4] > 0).length, 'of', duty.length, 'missing', duty.length - back.length,
    'latest', JSON.stringify(back.slice(0, 8)));
  console.log('OUT when line in', duty.filter(x => /OUT/.test(x[5])).length,
    'ctx recess at that time', duty.filter(x => /^recess/.test(x[5])).length);
  console.log('mean', mean('mean'), 'field', mean('field'), 'over2', sum(r => r.over2), 'late', sum(r => r.late));
  console.log('worst per seed', runs.map(r => r.seed + ':' + r.worst[0].join(' ')).join(' | '));
  console.log('brush', sum(r => r.brush.sec).toFixed(2), 'min', Math.min(...runs.map(r => r.brush.min)),
    JSON.stringify(runs.flatMap(r => r.brush.ex.map(e => [r.seed, ...e]))));
  console.log('both', JSON.stringify(runs.filter(r => r.both.length).map(r => [r.seed, r.both])));
  const stall = {};
  for (const r of runs) for (const k in r.stall) stall[k] = (stall[k] || 0) + r.stall[k];
  for (const k in stall) stall[k] = +(stall[k] / runs.length).toFixed(1);
  console.log('stall/seed', JSON.stringify(stall), 'stuckS/seed', mean('stuckS'));
  console.log('jumps', sum(r => r.jumps), JSON.stringify(runs.flatMap(r => r.jex.map(e => [r.seed, ...e])).slice(0, 8)));
  const lh = {};
  for (const r of runs) for (const k in r.lhRoles) lh[k] = (lh[k] || 0) + r.lhRoles[k];
  console.log('lh', JSON.stringify(lh));
}

lib.main(async ({ open, args }) => {
  const runs = [];
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = Object.assign({ seed }, await pg.evaluate(measure));
    runs.push(res);
    console.log(JSON.stringify(res));
    const bad = {
      dutyLate: res.duty.filter(x => x[3] !== null && x[3] > 0).length, dutyMissing: res.duty.filter(x => x[3] === null).length,
      late: res.late
    };
    for (const k in MAX) if (bad[k] > MAX[k]) lib.fail(k + ' ' + bad[k] + ' > ' + MAX[k] + ' (seed ' + seed + ')');
  }
  summary(runs);
});
