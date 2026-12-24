// The heading a figure is DRAWN with (n.rh while n.rhOn, else n.h): does it snap or stay stale?
//   node tools/tests/heading.js <root> [seed=0]
// Some turns are only for the eye and are only made near the camera. The test drives P.update with its own camera.
// The first three results (at dt 0.05 and 1/60): 20 times, watch for 2 s from a near spot, then move the camera away
// (or to another floor) for one step.
//   turnedPeople       = samples of a visible person with a turned heading just before the camera left
//   worstStepDeg       = the biggest change of the drawn heading, over the simulated one, in that step
//   stepsOver20deg     = how many such changes were more than 20 degrees
//   stillTurnedAfter1_5s = people more than 36 m from the camera who are still turned 1.5 s later
// jump = lines for five time jumps [from hour, to hour, ...]: how many were turned before, how many are more than
//   20 degrees off right after the jump, how many are still wrong after the first frame, and the worst of those.
// Exit code 1 when a check below does not hold; the one-step snaps are for comparison only.
const lib = require('./new/tools/tests/lib');

const MAX_WRONG_IN_FIRST_FRAME = 0, MAX_STILL_TURNED = 0;

function measure() {
  const C = CAMPUS, P = C.people, DEG = 180 / Math.PI;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const round = x => +x.toFixed(1);
  const drawn = n => (n.rhOn ? n.rh : n.h);
  const off = n => Math.abs(wrap(n.rh - n.h));
  const camera = { position: { x: 0, y: 3, z: 0 } };
  const people = P.list.filter(n => n.kind !== 'player');
  const frame = ([x, z], level, dt) => { camera.position.x = x; camera.position.z = z; P.update(dt, camera, x, z, level); };
  const frames = (spot, level, dt, seconds) => { for (let i = 0; i < Math.round(seconds / dt); i++) frame(spot, level, dt); };
  const out = {};

  // [name, game hour, near spot, far spot, near level, far level]
  const moves = [
    ['recess', 11.7, [-10, -55], [80, 40], 0, 0],
    ['class', 9.5, [-20, -10], [-20, -60], 0, 0],
    ['floor change', 9.5, [-20, -10], [-20, -10], 0, 1]
  ];
  for (const [name, hour, near, far, level, farLevel] of moves) {
    for (const dt of [0.05, 1 / 60]) {
      C.debug.setTime(hour);
      for (let i = 0; i < 200; i++) frame(near, level, dt);
      let worst = 0, over = 0, turned = 0, left = 0;
      for (let pass = 0; pass < 20; pass++) {
        frames(near, level, dt, 2);
        const before = people.map(n => ({ drawn: drawn(n), h: n.h, on: n.rhOn, hidden: n.hidden }));
        turned += before.filter(b => b.on && !b.hidden).length;
        frame(far, farLevel, dt);
        people.forEach((n, i) => {
          const b = before[i];
          if (n.hidden || b.hidden || !b.on) return;
          const snap = Math.abs(wrap((drawn(n) - b.drawn) - (n.h - b.h)));
          if (snap > 0.35) { over++; (out.who=out.who||[]).push([name,dt,n.role||'child',n.cls&&n.cls.id,n.ctx||n.act,'metric',round(snap*DEG),'drawnTurn',round(wrap(drawn(n)-b.drawn)*DEG),'simTurn',round(wrap(n.h-b.h)*DEG)].join(' ')); }
          worst = Math.max(worst, snap);
        });
        frames(far, farLevel, dt, 1.5);
        left += people.filter(n => !n.hidden && n.rhOn && Math.hypot(n.x - far[0], n.z - far[1]) > 36).length;
      }
      out[name + ' dt ' + dt.toFixed(3)] = { turnedPeople: turned, worstStepDeg: round(worst * DEG), stepsOver20deg: over, stillTurnedAfter1_5s: left };
    }
  }

  const spot = [-20, -10];
  out.jump = [[9.5, 10.2], [9.5, 9.6], [11.7, 11.8], [10.2, 9.5], [11.7, 13]].map(([from, to]) => {
    C.debug.setTime(from);
    for (let i = 0; i < 300; i++) frame(spot, 0, 0.05);
    const turned = people.filter(n => n.rhOn).length;
    C.debug.setTime(to);
    const stale = people.filter(n => !n.hidden && n.rhOn && off(n) > 0.35).length;
    frame(spot, 0, 0.05);
    const wrong = people.filter(n => !n.hidden && n.rhOn && n.rfT == null && off(n) > 0.35);
    return [from, to, 'turnedBefore', turned, 'staleAfterJump', stale, 'wrongInFirstFrame', wrong.length,
      'worstDeg', round(Math.max(0, ...wrong.map(off)) * DEG)].join(' ');
  });
  return out;
}

lib.main(async ({ open, args }) => {
  const seed = +(args[0] || 0);
  const pg = await open(seed);
  const res = await pg.evaluate(measure);
  console.log(JSON.stringify(Object.assign({ seed }, res), null, 1));
  for (const k in res) {
    const left = res[k].stillTurnedAfter1_5s;
    if (left > MAX_STILL_TURNED) lib.fail(k + ': stillTurnedAfter1_5s ' + left + ' > ' + MAX_STILL_TURNED);
  }
  for (const line of res.jump) {
    const wrong = +/wrongInFirstFrame (\d+)/.exec(line)[1];
    if (wrong > MAX_WRONG_IN_FIRST_FRAME) lib.fail('wrongInFirstFrame ' + wrong + ' > ' + MAX_WRONG_IN_FIRST_FRAME + ': ' + line);
  }
});
