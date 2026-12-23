// The "call the children in" rule: how many children does it call, and what does it cost them?
//   node tools/tests/called.js <root> <seed0> <seed1>
// A yard-duty teacher who leaves a yard with no other adult in it calls in the children there who are still at recess
// (js/people.js callIn: child.callB = the block they are called to). Sets the time to 640 and simulates to game minute
// 825, looking at every step. All "min" are game minutes. One line per seed:
//   called   = children called in
//   maxStep  = the most called in one step
//   calls    = per step with a call [minute, zone, children, classes called from (class:children)]
//   lostMean, lostMax = recess lost: the minute a child was to set off by themselves (child.lvT, the game's own estimate at
//              the moment of the call, see planStudent) minus the minute they were called
//   waitMean, waitMax = minutes a called child then stands in their door line (child.dl 3, js/behavior.js)
//   who      = one line per called child [class, minute called, min lost, min waiting in the line]
// Exit code 1 when a check below does not hold, per seed; the waits are for comparison only.
const lib = require('./lib');

// healthy game, seeds 0 to 23: see README.md
const MAX = { called: 30, lostMean: 2, lostMax: 4.5 };

function measure() {
  const C = CAMPUS, P = C.people, clock = P.clock, dt = 0.05, gm = dt * clock.minPerSec, round = x => +x.toFixed(2);
  C.debug.setTime(640 / 60);
  const kids = P.list.filter(n => n.kind === 'student'), seen = new Map(), calls = [];
  C.debug.simulate((825 - clock.t) / clock.minPerSec, dt, () => {
    const t = clock.t, now = [];
    for (const n of kids) {
      let c = seen.get(n);
      if (!c && n.callB) {
        c = { cls: n.cls.id, zone: n.recessZone, t, lost: n.lvT - t, wait: 0 };
        seen.set(n, c); now.push(c);
      }
      if (c && n.dl === 3) c.wait += gm;
    }
    for (const zone of new Set(now.map(c => c.zone))) {
      const here = now.filter(c => c.zone === zone), cls = {};
      for (const c of here) cls[c.cls] = (cls[c.cls] || 0) + 1;
      calls.push([round(t), zone, here.length, Object.entries(cls).map(e => e.join(':')).join(' ')]);
    }
  });
  const all = [...seen.values()];
  const mean = k => all.length ? round(all.reduce((a, c) => a + c[k], 0) / all.length) : 0;
  const max = k => all.length ? round(Math.max(...all.map(c => c[k]))) : 0;
  const steps = {};
  for (const c of all) steps[c.t] = (steps[c.t] || 0) + 1;
  return {
    called: all.length, maxStep: Math.max(0, ...Object.values(steps)), lostMean: mean('lost'), lostMax: max('lost'),
    waitMean: mean('wait'), waitMax: max('wait'), calls, who: all.map(c => [c.cls, round(c.t), round(c.lost), round(c.wait)])
  };
}

lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const res = await pg.evaluate(measure);
    console.log(JSON.stringify(Object.assign({ seed }, res)));
    for (const k in MAX) if (res[k] > MAX[k]) lib.fail(k + ' ' + res[k] + ' > ' + MAX[k] + ' (seed ' + seed + ')');
  }
});
