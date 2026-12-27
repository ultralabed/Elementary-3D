// The player on the swings, the slide and the hopscotch grids, and with the ball (key C, or the touch button).
//   node tools/tests/play.js <root> [outdir for screenshots] [seed=0]
// Quiet playground (game minute 600): get on a swing, swing 6 s, get off by C and by a walk key; ride the slide; time jump and
// teleport while riding. Recess (minute 690): a seat a child is walking to or using is refused, no child takes the player's seat,
// the player waits behind a child who has just started up the ladder, and the children wait behind the player; at each
// hopscotch grid 2 to 4 children line up and hop in turn. The ball: pick up, carry, throw, bounce and stop, back in place
// after a time jump or when carried indoors; walking into it leaves it, running into it kicks it;
// at recess a child brings back a ball thrown beside them (never one the player has not touched), and lets it be when the
// player gets there first, recess ends or the time jumps. Tag: walking into a child of the game does nothing, running
// into one makes the player "it" (the children flee), touching one then passes "it" on (only that child can give it back),
// until the player leaves the arena, recess ends or the time jumps; a player who has passed "it" on and stands still is come for.
// Lunch: a tray from the counter (only at lunch time), eaten from at a table (about 20 s, then gone; kept when standing up), gone the cafeteria, when lunch is over and with a time jump.
// Lesson: on the spare chair at the back of a classroom the teacher looks over and nods, once for each sitting.
// Frames are the game's own loop (0.05 s each); the GPU call is left out except for the screenshots.
// Exit code 1 when a check below does not hold.
const lib = require('./lib');
const path = require('path'), fs = require('fs');

const MIN_AMP = 0.65, MAX_AMP = 0.85;      // radians: the children's swings are driven towards 0.8
const MIN_RISE = 0.4;                      // m the player goes up and down while swinging
const SIDE = 1.5;                          // m from the stretch the seat swings through, after getting off
const PLATFORM = [1.7, 2.3];               // highest point of the slide ride (the platform is at 1.78, the player sits a little above the board)
const REACH = 20;                          // m from the player: a ball further off is not brought back (FETCH.far in behavior.js)
const TIME_SLACK = 1.5;                    // s the player's slide ride may differ from a child's

lib.main(async ({ open, args }) => {
  const out = args[0] ? path.resolve(args[0]) : null, pg = await open(+(args[1] || 0));
  if (out) fs.mkdirSync(out, { recursive: true });
  await pg.setViewportSize({ width: 1280, height: 720 });
  await pg.evaluate(() => {
    const C = CAMPUS, r = C.debug.rendererObj(), real = r.render.bind(r);
    r.render = () => {};
    const T = window.T = { C, P: C.player, L: C.layout, me: C.people.player(), sw: C.layout.swingList };
    T.draw = () => { r.render = real; window.__frame(); r.render = () => {}; };
    T.frames = n => { for (let i = 0; i < n; i++) window.__frame(); };
    // horizontal distance from the player to the stretch a seat swings through
    T.side = sd => Math.hypot(T.P.x - sd.x, Math.max(0, Math.abs(T.P.z - sd.z) - 1.75));
    T.ground = () => Math.abs(T.P.y - T.L.surfaceY(T.P.x, T.P.z, 0)) < 1e-6;
    T.state = () => ({ ride: T.P.ride && T.P.ride.type, ph: T.P.ride && T.P.ride.r && T.P.ride.r.scr ? T.P.ride.r.scr.ph : null, x: +T.P.x.toFixed(2), y: +T.P.y.toFixed(2), z: +T.P.z.toFixed(2), hint: T.P.seatHint, shown: document.getElementById('talkPrompt').hidden ? '' : document.getElementById('talkPrompt').textContent });
    T.toast = () => { const t = document.getElementById('toast'); return t.hidden ? '' : t.textContent; };
    T.kids = type => C.people.list.filter(n => n !== T.me && n.scr && n.scr.type === type);
  });
  const ev = (f, a) => pg.evaluate(f, a);
  const press = async () => { await pg.keyboard.press('KeyC'); };
  const check = (ok, msg) => { if (!ok) lib.fail(msg); };
  const shot = async name => { if (!out) return; await ev(() => T.draw()); await pg.screenshot({ path: path.join(out, name) }); };
  const offSwing = () => ev(() => { let i = 0; while (T.P.ride && i < 200) { T.frames(1); i++; } return i * 0.05; });

  // ------------------------------------------------------------ swing, quiet time
  await ev(() => { T.C.debug.setTime(10); const sd = T.sw[0]; T.C.debug.teleport(sd.x, sd.z - 2.4, 0); T.P.heading = 0; T.frames(10); });
  let s = await ev(() => T.state());
  console.log(JSON.stringify({ step: 'beside the swing', ...s }));
  check(s.hint === 'Press C to swing' && s.shown === s.hint, 'swing hint: ' + JSON.stringify([s.hint, s.shown]));
  await ev(() => { T.P.touch = true; T.frames(5); });
  check((await ev(() => T.P.seatHint)) === 'Tap Swing', 'touch swing hint');
  await ev(() => { T.P.touch = false; T.frames(5); });
  await press();
  const sw = await ev(() => {
    const sd = T.sw[0], a = [];
    for (let i = 0; i < 120; i++) {
      T.frames(1);
      a.push({ y: T.P.y, th: sd.th, off: Math.hypot(T.me.x - sd.x, T.me.z - (sd.z - 2.45 * Math.sin(sd.th))), dy: Math.abs(T.me.y - (3.0 - 2.45 * Math.cos(sd.th) + 0.06 - 0.37 * T.me.s)) });
    }
    const last = a.slice(60), th = last.map(q => q.th), y = last.map(q => q.y);
    return { ride: T.P.ride && T.P.ride.type, taken: sd.taken === T.me, thMin: Math.min(...th), thMax: Math.max(...th), yMin: Math.min(...y), yMax: Math.max(...y), offSeat: Math.max(...last.map(q => Math.max(q.off, q.dy))), sit: T.me.sit, arms: T.me.wL, aL: T.me.aL, hint: T.P.seatHint };
  });
  console.log(JSON.stringify({ step: 'swinging 6 s', ...sw }));
  check(sw.ride === 'swing' && sw.taken, 'not swinging / seat not reserved');
  for (const a of [sw.thMax, -sw.thMin]) check(a >= MIN_AMP && a <= MAX_AMP, 'swing amplitude ' + a.toFixed(2));
  check(sw.yMax - sw.yMin >= MIN_RISE, 'player rises only ' + (sw.yMax - sw.yMin).toFixed(2));
  check(sw.offSeat < 1e-6, 'player off the seat by ' + sw.offSeat);
  check(sw.sit > 0.95 && sw.arms > 0.95 && sw.aL < -1.9, 'swing pose sit ' + sw.sit + ' arms ' + sw.arms + ' ' + sw.aL);
  // forward keeps swinging
  await pg.keyboard.down('KeyW'); await ev(() => T.frames(20)); await pg.keyboard.up('KeyW');
  check((await ev(() => T.P.ride && T.P.ride.r.scr.ph)) === 1, 'W ended the swing');
  // top of the arc, from the side
  await ev(() => { T.C.debug.setYaw(1.25, 0.2, 6); T.frames(40); const sd = T.sw[0]; let i = 0, last = 0; while (i++ < 200) { T.frames(1); if (sd.th > 0.6 && sd.th < last) break; last = sd.th; } });
  await shot('swing_top.png');
  await press();
  let secs = await offSwing();
  let e = await ev(() => { const sd = T.sw[0]; T.frames(20); return { ride: T.P.ride, free: !sd.taken, ground: T.ground(), side: T.side(sd), fromRest: Math.hypot(T.P.x - sd.x, T.P.z - sd.z), sit: T.me.sit, arms: T.me.wL + Math.abs(T.me.lL) + Math.abs(T.me.ln), camW: T.P.camW, target: sd.target }; });
  console.log(JSON.stringify({ step: 'got off with C', secs, ...e }));
  check(!e.ride && e.free && e.ground && e.side <= SIDE && e.sit === 0 && e.arms === 0, 'getting off the swing: ' + JSON.stringify(e));
  // a walk key gets off too
  await ev(() => T.frames(10));
  await press(); await ev(() => T.frames(60));
  check((await ev(() => T.P.ride && T.P.ride.type)) === 'swing', 'could not get on again');
  await pg.keyboard.down('KeyS'); await ev(() => T.frames(1)); await pg.keyboard.up('KeyS');
  secs = await offSwing();
  e = await ev(() => ({ ride: T.P.ride, free: !T.sw[0].taken, ground: T.ground(), side: T.side(T.sw[0]) }));
  console.log(JSON.stringify({ step: 'got off with S', secs, ...e }));
  check(!e.ride && e.free && e.ground && e.side <= SIDE, 'walk key off the swing: ' + JSON.stringify(e));

  // ------------------------------------------------------------ slide, quiet time
  await ev(() => { const tw = T.L.play.tower; T.C.debug.teleport(tw.x, tw.z - 2.3, 0); T.C.debug.setYaw(0, 0.45, 8); T.frames(10); });
  s = await ev(() => T.state());
  console.log(JSON.stringify({ step: 'foot of the ladder', ...s }));
  check(s.hint === 'Press C to slide' && s.shown === s.hint, 'slide hint: ' + JSON.stringify([s.hint, s.shown]));
  await press();
  await ev(() => { T.C.debug.setYaw(0.55, 0.3, 8); let i = 0; while (i++ < 200) { const k = T.P.ride; if (k && k.r.scr.ph === 3 && k.r.scr.t >= 0.55) break; T.frames(1); } window.T.half = { y: T.P.y, t: i }; });
  await shot('slide_half.png');
  const sl = await ev(() => {
    let i = 0, top = 0, jump = 0, last = null;
    while (T.P.ride && i < 200) { T.frames(1); i++; const p = [T.P.x, T.P.y, T.P.z]; if (last) jump = Math.max(jump, Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2])); last = p; }
    return { half: T.half.y, rest: i, jump };
  });
  // once more, the whole ride: height, time, the largest step of the player and of the camera
  const sl2 = await ev(() => {
    const tw = T.L.play.tower, cam = T.C.debug.cameraObj(); T.C.debug.teleport(tw.x, tw.z - 2.3, 0); T.C.debug.setYaw(0, 0.45, 8); T.frames(60);
    return { x: tw.x, z: tw.z, was: cam.position.toArray() };
  });
  await press();
  const ride = await ev(() => {
    const cam = T.C.debug.cameraObj(); let i = 0, top = 0, move = 0, camStep = 0, p = [T.P.x, T.P.y, T.P.z], c = cam.position.toArray();
    while (T.P.ride && i < 200) {
      T.frames(1); i++; const q = [T.P.x, T.P.y, T.P.z], d = cam.position.toArray();
      move = Math.max(move, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])); camStep = Math.max(camStep, Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2])); top = Math.max(top, q[1]); p = q; c = d;
    }
    T.frames(20);
    const o = T.C.nav.act.slideOut;
    return { secs: i * 0.05, top, move, camStep, end: Math.hypot(T.P.x - o.x, T.P.z - o.z), y: T.P.y, ground: T.ground(), sit: T.me.sit, pose: T.me.wL + Math.abs(T.me.ln) };
  });
  console.log(JSON.stringify({ step: 'slide', halfWayY: sl.half, ...ride }));
  check(ride.end < 0.05 && ride.ground && ride.sit === 0 && ride.pose === 0, 'slide end: ' + JSON.stringify(ride));
  check(ride.top >= PLATFORM[0] && ride.top <= PLATFORM[1], 'slide top ' + ride.top);
  check(ride.move < 0.3 && ride.camStep < 0.3, 'a jump in the slide ride: player ' + ride.move + ' camera ' + ride.camStep);

  // ------------------------------------------------------------ hopscotch
  for (let gi = 0; gi < 2; gi++) {
    await ev(gi => { const g = T.L.play.hopscotch[gi]; T.C.debug.teleport(g.x - 0.6, g.z + 0.3, 0); T.C.debug.setYaw(-1.2, 0.55, 5); T.frames(10); }, gi);
    s = await ev(() => T.state());
    console.log(JSON.stringify({ step: 'start of hopscotch ' + gi, ...s }));
    check(s.hint === 'Press C to hop' && s.shown === s.hint, 'hop hint: ' + JSON.stringify([s.hint, s.shown]));
    await ev(() => { T.P.touch = true; T.frames(5); });
    check((await ev(() => T.P.seatHint)) === 'Tap Hop', 'touch hop hint');
    await ev(() => { T.P.touch = false; T.frames(5); });
    await press();
    if (!gi) { await ev(() => { let i = 0; while (i++ < 200) { const k = T.P.ride; if (k && k.r.scr.hop && k.r.scr.hop.k === 2 && k.r.scr.hop.air > 0.8) break; T.frames(1); } }); await shot('hop.png'); }
    const h = await ev(gi => {
      const g = T.L.play.hopscotch[gi]; let i = 0, far = 0, side = 0, top = 0, one = 0, both = 0;
      while (T.P.ride && i < 300) { T.frames(1); i++; far = Math.max(far, T.P.x - g.x); side = Math.max(side, Math.abs(T.P.z - g.z)); top = Math.max(top, T.me.jy); if (T.me.kR > 1) one++; if (T.me.jy < 0.05 && T.me.kR < 0.6 && T.me.wL > 0.9) both++; }
      T.frames(20);
      return { secs: i * 0.05, far, side, top, one, both, end: Math.hypot(T.P.x - (g.x - 0.3), T.P.z - g.z), ground: T.ground(), pose: T.me.wL + T.me.kR + T.me.jy };
    }, gi);
    console.log(JSON.stringify({ step: 'hopped ' + gi, ...h }));
    check(h.far > 3.4 && h.top > 0.15 && h.one > 10 && h.both > 0, 'hopscotch motion: ' + JSON.stringify(h));
    check(h.end < 0.05 && h.ground && h.pose < 0.02 && h.secs < 12, 'hopscotch end: ' + JSON.stringify(h));
  }
  // a walk key stops it
  await press(); await ev(() => T.frames(30)); await pg.keyboard.down('KeyS'); await ev(() => T.frames(3)); await pg.keyboard.up('KeyS');
  e = await ev(() => { T.frames(20); return { ride: T.P.ride, ground: T.ground(), pose: T.me.wL + T.me.kR + T.me.jy }; });
  check(!e.ride && e.ground && e.pose < 0.02, 'walk key out of hopscotch: ' + JSON.stringify(e));

  // ------------------------------------------------------------ time jump and teleport while riding
  for (const how of ['setTime', 'teleport', 'slide + setTime']) {
    await ev(how => { const sd = T.sw[0], tw = T.L.play.tower; T.C.debug.setTime(10); if (how === 'slide + setTime') T.C.debug.teleport(tw.x, tw.z - 2.3, 0); else T.C.debug.teleport(sd.x, sd.z - 2.4, 0); T.frames(10); }, how);
    await press(); await ev(() => T.frames(70));
    e = await ev(how => {
      const was = T.P.ride && T.P.ride.type;
      if (how === 'teleport') T.C.debug.teleport(8, 54, 0); else T.C.debug.setTime(10.5);
      const now = { was, ride: T.P.ride, free: !T.sw[0].taken, ground: T.ground() };
      T.frames(10); now.later = !T.P.ride && T.ground() && T.me.sit === 0 && T.me.wL === 0 && !T.sw[0].taken && Math.abs(T.me.y - T.P.y) < 1e-6;
      return now;
    }, how);
    console.log(JSON.stringify({ step: how + ' while riding', ...e }));
    check(e.was && !e.ride && e.free && e.ground && e.later, how + ' while riding: ' + JSON.stringify(e));
  }

  // ------------------------------------------------------------ the player's ball by the basketball court
  await ev(() => { T.C.debug.setTime(10); const b = T.ball = T.C.behavior.playerBall(); T.home = [b.x, b.z]; T.C.debug.teleport(b.x, b.z + 1, 0); T.P.heading = Math.PI; T.C.debug.setYaw(0, 0.4, 5); T.frames(10); });
  s = await ev(() => T.state());
  console.log(JSON.stringify({ step: 'beside the ball', ...s }));
  check(s.hint === 'Press C to pick up' && s.shown === s.hint, 'ball hint: ' + JSON.stringify([s.hint, s.shown]));
  await ev(() => { T.P.touch = true; T.frames(5); });
  check((await ev(() => T.P.seatHint)) === 'Tap Pick up', 'touch pick up hint');
  await ev(() => { T.P.touch = false; T.frames(5); });
  await press(); await ev(() => T.frames(10));
  // carried along when walking
  await pg.keyboard.down('KeyW'); await ev(() => T.frames(10)); await pg.keyboard.up('KeyW');
  const c = await ev(() => { T.frames(10); const b = T.ball; return { held: b.held, from: +Math.hypot(T.P.x - T.home[0], T.P.z - T.home[1]).toFixed(2), off: +Math.hypot(b.x - T.P.x, b.z - T.P.z).toFixed(2), up: +(b.y - T.P.y).toFixed(2), arms: T.me.wL + T.me.wR, hint: T.P.seatHint }; });
  console.log(JSON.stringify({ step: 'carrying the ball', ...c }));
  check(c.held && c.from > 1.5 && c.off < 0.6 && c.up > 0.3 && c.up < 1 && c.arms > 1.9 && c.hint === 'Press C to throw', 'carrying: ' + JSON.stringify(c));
  await ev(() => { T.C.debug.setYaw(1.2, 0.2, 4); T.frames(20); }); await shot('ball_carry.png');
  await press();
  await ev(() => { T.C.debug.setYaw(1.35, 0.3, 9); T.frames(9); }); await shot('ball_fly.png');
  const f = await ev(() => {
    const b = T.ball, from = [T.P.x, T.P.z]; let i = 0, top = b.y, bounces = 0, vy = b.vy, offered = 0;
    while (b.mov && i < 300) { T.frames(1); i++; top = Math.max(top, b.y); if (vy < 0 && b.vy > 0) bounces++; vy = b.vy; if (b.mov && T.P.seatHint === 'Press C to pick up') offered++; }
    T.frames(20);
    return { secs: i * 0.05 + 0.45, far: +Math.hypot(b.x - from[0], b.z - from[1]).toFixed(2), ahead: +(from[1] - b.z).toFixed(2), top: +top.toFixed(2), bounces, y: +b.y.toFixed(2), mov: b.mov, held: b.held, arms: T.me.wL + T.me.wR, offered, hint: T.P.seatHint };
  });
  console.log(JSON.stringify({ step: 'thrown', ...f }));
  check(!f.mov && !f.held && f.ahead > 5 && f.far < 20 && f.top > 1.3 && f.bounces >= 2 && f.y < 0.13 && f.arms === 0 && !f.offered && f.secs < 8 && f.hint === '', 'throw: ' + JSON.stringify(f));
  // picked up where it stopped; a time jump puts it back
  await ev(() => { const b = T.ball; T.C.debug.teleport(b.x, b.z + 0.9, 0); T.frames(5); });
  await press();
  const again = await ev(() => { T.frames(5); const held = T.ball.held; T.C.debug.setTime(10.5); T.frames(5); return { held, after: T.ball.held, home: Math.hypot(T.ball.x - T.home[0], T.ball.z - T.home[1]), arms: T.me.wL + T.me.wR }; });
  console.log(JSON.stringify({ step: 'picked up again, time jump', ...again }));
  check(again.held && !again.after && again.home === 0 && again.arms === 0, 'ball after a time jump: ' + JSON.stringify(again));
  // it does not go indoors
  await ev(() => { T.C.debug.teleport(T.home[0], T.home[1] + 1, 0); T.frames(5); });
  await press();
  const door = await ev(() => { T.frames(5); const held = T.ball.held; T.C.debug.teleport(-35, 3.5, 0); T.frames(5); return { held, inside: T.P.inside, after: T.ball.held, home: Math.hypot(T.ball.x - T.home[0], T.ball.z - T.home[1]), toast: T.toast() }; });
  console.log(JSON.stringify({ step: 'carried indoors', ...door }));
  check(door.held && door.inside && !door.after && door.home === 0 && /ball stays outside/.test(door.toast), 'ball indoors: ' + JSON.stringify(door));

  // ------------------------------------------------------------ kicking the player's ball: walking into it does not, running does
  await ev(() => { T.C.debug.setTime(10); T.C.behavior.ballReset(); T.C.debug.teleport(T.home[0], T.home[1] + 3, 0); T.P.heading = Math.PI; T.C.debug.setYaw(0, 0.4, 7); T.frames(10); });
  await pg.keyboard.down('KeyW');
  const walked = await ev(() => { let i = 0; while (T.P.z > T.home[1] - 1 && i++ < 40) T.frames(1); return { past: +(T.home[1] - T.P.z).toFixed(2), moved: +Math.hypot(T.ball.x - T.home[0], T.ball.z - T.home[1]).toFixed(2), mov: T.ball.mov }; });
  await pg.keyboard.up('KeyW');
  console.log(JSON.stringify({ step: 'walked over the ball', ...walked }));
  check(walked.past >= 1 && !walked.moved && !walked.mov, 'walking kicked the ball: ' + JSON.stringify(walked));
  await ev(() => { T.C.debug.teleport(T.home[0], T.home[1] + 3, 0); T.P.heading = Math.PI; T.frames(10); });
  await pg.keyboard.down('ShiftLeft'); await pg.keyboard.down('KeyW');
  const hit = await ev(() => { let i = 0; while (!T.ball.mov && i++ < 30) T.frames(1); return { mov: T.ball.mov, held: T.ball.held, speed: +Math.hypot(T.ball.vx, T.ball.vz).toFixed(2), from: +(T.P.z - T.home[1]).toFixed(2) }; });
  await pg.keyboard.up('KeyW'); await pg.keyboard.up('ShiftLeft');
  await ev(() => T.frames(6)); await shot('ball_kick.png');
  const rolled = await ev(() => { const b = T.ball; let i = 0; while (b.mov && i < 300) { T.frames(1); i++; } T.frames(10); return { secs: i * 0.05, mov: b.mov, far: +Math.hypot(b.x - T.home[0], b.z - T.home[1]).toFixed(2), ahead: +(T.home[1] - b.z).toFixed(2), y: +b.y.toFixed(2), x: b.x, z: b.z }; });
  console.log(JSON.stringify({ step: 'ran into the ball', ...hit, ...rolled }));
  check(hit.mov && !hit.held && hit.speed > 8 && !rolled.mov && rolled.ahead > 3 && rolled.y < 0.13 && rolled.secs < 10, 'kick: ' + JSON.stringify([hit, rolled]));
  // it can be picked up where it stopped
  await ev(() => { const b = T.ball; T.C.debug.teleport(b.x, b.z + 0.9, 0); T.frames(5); });
  await press();
  const got = await ev(() => { T.frames(5); const held = T.ball.held; T.C.behavior.ballReset(); return held; });
  check(got, 'the kicked ball could not be picked up');

  // ------------------------------------------------------------ a child brings the ball back
  // a ball the player has not touched stays where it is, however long the player is away
  const untouched = await ev(() => {
    T.C.debug.setTime(11.5); T.C.debug.teleport(T.home[0], T.home[1] + 9, 0); let n = 0;
    for (let i = 0; i < 600; i++) { T.frames(1); n = Math.max(n, T.kids('fetch').length); }
    return { n, moved: +Math.hypot(T.ball.x - T.home[0], T.ball.z - T.home[1]).toFixed(2) };
  });
  console.log(JSON.stringify({ step: 'untouched ball, 30 s of recess', ...untouched }));
  check(!untouched.n && !untouched.moved, 'a child took a ball the player never touched: ' + JSON.stringify(untouched));
  // throw the ball to beside a child at the hoops from 8 m away: within 30 s it is back beside the player, and the child goes back
  const aim = await ev(() => {
    T.C.debug.setTime(11.5); let kid = null, i = 0;
    const ready = () => T.C.nav.act.hoops[0].m.find(n => n && n.arrived && !n.path && !n.scr);
    while (!(kid = ready()) && i++ < 1200) T.C.debug.simulate(0.05, 0.05);
    if (!kid) return { kid: null };
    const c = T.L.courtHoops[0], dx = -c.dir * 0, x = kid.x, z = kid.z + (kid.z < -51 ? 8 : -8);
    T.C.debug.teleport(x + dx, z, 0); T.C.behavior.ballPick(); T.P.heading = Math.atan2(kid.x - T.P.x, kid.z - T.P.z); T.C.debug.setYaw(T.P.heading + Math.PI, 0.45, 9); T.frames(3);
    window.T.kid = kid; return { kid: kid.name, at: [+kid.x.toFixed(2), +kid.z.toFixed(2)] };
  });
  check(aim.kid, 'no child at the hoops');
  if (aim.kid) {
    await press();
    const went = await ev(() => { let i = 0; while (i++ < 300 && !T.kids('fetch').length) T.frames(1); const k = T.kids('fetch'); window.T.f = k[0]; return { after: i * 0.05, n: k.length, from: +Math.hypot(T.ball.x - T.P.x, T.ball.z - T.P.z).toFixed(2), child: k[0] && k[0].name }; });
    const held = await ev(() => { let i = 0, most = 0; while (i++ < 200 && !(T.f && T.f.scr && T.f.scr.ph === 'aim')) { T.frames(1); most = Math.max(most, T.kids('fetch').length); } T.frames(8); return { after: i * 0.05, most }; });
    await shot('ball_child.png');
    const back = await ev(() => {
      let i = 0, most = 0; const b = T.ball, d = () => Math.hypot(b.x - T.P.x, b.z - T.P.z);
      while (i++ < 600 && !(!b.by && !b.mov && d() <= 2.5 && T.f && !T.f.scr)) { T.frames(1); most = Math.max(most, T.kids('fetch').length); }
      return { after: i * 0.05, most, dist: +d().toFixed(2), mov: b.mov, childDone: !!T.f && !T.f.scr, goals: T.C.behavior.goals() };
    });
    console.log(JSON.stringify({ step: 'a child brings the ball back', ...aim, ...went, ...back }));
    check(went.n === 1 && held.most <= 1 && back.most <= 1 && back.dist <= 2.5 && !back.mov && back.childDone && went.after + held.after + back.after <= 30, 'the ball did not come back: ' + JSON.stringify([went, held, back]));
  }
  await ev(() => T.C.behavior.ballReset());

  // ------------------------------------------------------------ the loose ends of bringing it back
  // the ball lies 3 m from a child at the hoops and the player stands 10 m off: a child sets off (T.f) and is run on to `phase`
  const send = phase => ev(phase => {
    T.C.debug.setTime(11.5); let kid = null, i = 0;
    const ready = () => T.C.nav.act.hoops[0].m.find(n => n && n.arrived && !n.path && !n.scr);
    while (!(kid = ready()) && i++ < 1200) T.C.debug.simulate(0.05, 0.05);
    if (!kid) return { kid: null };
    const side = kid.z < -51 ? 1 : -1, b = T.ball;
    T.C.debug.teleport(kid.x, kid.z + side * 10, 0); b.x = kid.x; b.z = kid.z + side * 3; b.mov = false; b.touched = true;
    for (i = 0; i < 200 && !T.kids('fetch').length; i++) T.frames(1);
    const f = window.T.f = T.kids('fetch')[0];
    for (i = 0; f && i < 300 && f.scr && f.scr.ph !== phase; i++) T.frames(1);
    return { kid: f && f.name, ph: f && f.scr && f.scr.ph, holds: !!f && b.by === f };
  }, phase);
  // the player picks it up while the child is on the way: the child goes back and never holds it
  let sent = await send('go');
  await ev(() => { T.C.debug.teleport(T.ball.x + 0.5, T.ball.z, 0); T.frames(2); });
  await press();
  let r = await ev(() => {
    let held = false, i = 0; const f = T.f;
    while (i++ < 300 && f && f.scr && f.scr.type === 'fetch') { T.frames(1); held = held || T.ball.by === f; }
    return { secs: i * 0.05, mine: T.ball.held, held, done: !!f && !(f.scr && f.scr.type === 'fetch') };
  });
  console.log(JSON.stringify({ step: 'the player gets to the ball first', ...sent, ...r }));
  check(sent.ph === 'go' && r.mine && !r.held && r.done, 'the player got there first: ' + JSON.stringify([sent, r]));
  // recess ends (the child is called in) on the way to the ball, and with the ball in their hands: the ball is left on the
  // ground where it can be picked up, and the child walks off to class
  for (const phase of ['go', 'aim']) {
    sent = await send(phase);
    r = await ev(() => {
      const f = T.f, b = T.ball; if (!f) return {};
      f.callB = f.blk + 1; let i = 0;
      while (i++ < 40 && f.act === 'recess') T.frames(1);
      const x = f.x, z = f.z; T.frames(200);
      return { act: f.act, fetching: !!f.scr && f.scr.type === 'fetch', by: b.by === f, mov: b.mov, y: +b.y.toFixed(2), walked: +Math.hypot(f.x - x, f.z - z).toFixed(2) };
    });
    console.log(JSON.stringify({ step: 'recess ends, child in phase ' + phase, ...sent, ...r }));
    check(sent.ph === phase && sent.holds === (phase === 'aim') && r.act === 'class' && !r.fetching && !r.by && !r.mov && r.y < 0.5 && r.walked > 3, 'recess ends in phase ' + phase + ': ' + JSON.stringify([sent, r]));
  }
  // a time jump while the child holds it: the ball is back in its place and nobody is fetching
  sent = await send('aim');
  r = await ev(() => { T.C.debug.setTime(10); T.frames(10); const b = T.ball; return { by: !!b.by, off: +Math.hypot(b.x - T.home[0], b.z - T.home[1]).toFixed(2), fetching: T.kids('fetch').length }; });
  console.log(JSON.stringify({ step: 'time jump with the ball in a child\'s hands', ...sent, ...r }));
  check(sent.holds && !r.by && !r.off && !r.fetching, 'time jump while a child holds the ball: ' + JSON.stringify([sent, r]));
  await ev(() => T.C.behavior.ballReset());

  // ------------------------------------------------------------ shots at the two court hoops
  // stand `dist` from the rim, `side` degrees round from straight in front, facing `off` degrees away from it, holding the ball
  await ev(() => {
    T.C.debug.setTime(10);
    T.aim = (hi, dist, side, off) => {
      const hp = T.L.courtHoops[hi], rx = hp.x + hp.dir * 0.45, a = side * Math.PI / 180;
      const x = rx + hp.dir * Math.cos(a) * dist, z = hp.z + Math.sin(a) * dist;
      T.C.debug.teleport(x, z, 0); T.C.behavior.ballPick();
      T.P.heading = Math.atan2(rx - x, hp.z - z) + off * Math.PI / 180; T.C.debug.setYaw(T.P.heading + Math.PI, 0.25, 7); T.frames(6);
    };
    T.fly = () => {      // until the ball lies still
      const b = T.ball; let i = 0, top = b.y, back = 0, vx = b.vx;
      const x0 = T.P.x;
      while (b.mov && i < 300) { T.frames(1); i++; top = Math.max(top, b.y); if (vx * b.vx < 0 && b.y > 2) back++; vx = b.vx; }
      return { goals: T.C.behavior.goals(), top: +top.toFixed(2), back, far: +Math.hypot(b.x - T.P.x, b.z - T.P.z).toFixed(2), mov: b.mov, secs: i * 0.05 };
    };
  });
  const shoot = async (hi, dist, side, off, touch) => {
    await ev(([hi, dist, side, off, touch]) => { T.P.touch = touch; T.aim(hi, dist, side, off); }, [hi, dist, side, off, !!touch]);
    const hint = await ev(() => T.P.seatHint), before = await ev(() => T.C.behavior.goals());
    await press();
    const r = await ev(() => T.fly());
    await ev(() => { T.P.touch = false; });
    return { hi, dist, side, off, touch: !!touch, hint, scored: r.goals - before, ...r };
  };
  const shots = [], base = await ev(() => T.C.behavior.goals());      // (on some seeds the throw to the child above went in)
  for (const [hi, dist, side, off] of [[0, 4.2, 0, 0], [0, 1.2, 40, -18], [0, 7.8, -50, 20], [1, 3, 60, -22], [1, 6, -30, 12], [1, 8.3, 0, 0]]) shots.push(await shoot(hi, dist, side, off));
  shots.push(await shoot(0, 5, 20, 32, true));
  console.log(JSON.stringify({ step: 'shots on line', shots }));
  check(shots.every((r, i) => r.scored === 1 && r.goals === base + i + 1 && !r.mov && r.top > 3.4 && /Shoot|shoot/.test(r.hint)), 'shots that should go in: ' + JSON.stringify(shots));
  const wide = [];
  for (const [hi, dist, side, off, touch] of [[0, 4.2, 0, 40], [1, 6, 30, -50], [1, 5, 0, 180], [0, 11, 0, 0], [0, 5, 0, 32, false], [1, 8, 0, 30], [0, 8, 0, -30]]) wide.push(await shoot(hi, dist, side, off, touch));
  console.log(JSON.stringify({ step: 'shots off line', wide }));
  check(wide.every(r => !r.scored && !r.mov && r.hint === 'Press C to throw'), 'shots that should miss: ' + JSON.stringify(wide));
  // well away from the hoop (or too far from it) it is an ordinary low throw; a near miss is a high shot that stays within a child's reach
  check(wide.every((r, i) => i < 4 ? r.top < 2 : r.top > 3.4 && r.far < REACH), 'throws and near misses: ' + JSON.stringify(wide));
  // long and a little off: off the backboard
  const bank = await shoot(0, 1.1, 0, 28);
  console.log(JSON.stringify({ step: 'off the backboard', ...bank }));
  check(!bank.scored && bank.back > 0, 'backboard: ' + JSON.stringify(bank));
  await ev(() => { T.aim(0, 4.2, 25, 0); }); await press();
  await ev(() => { const n = T.C.behavior.goals(); for (let i = 0; i < 60 && T.C.behavior.goals() === n; i++) T.frames(1); });
  const said = await ev(() => T.toast()); await shot('ball_goal.png');
  check(said === 'Goal! \u{1F3C0} Baskets: ' + (base + 8), 'goal message: ' + said);
  await ev(() => { T.fly(); T.C.behavior.ballReset(); });

  // ------------------------------------------------------------ recess
  await ev(() => { T.C.debug.setTime(11.5); T.C.debug.teleport(8, 54, 0); });
  // a seat a child is walking to, then one a child is using
  for (const using of [false, true]) {
    e = await ev(using => {
      const busy = () => T.sw.findIndex(sd => sd.taken && sd.taken !== T.me && (using ? sd.taken.scr && sd.taken.scr.ph === 1 : !sd.taken.scr));
      let i = 0; while (busy() < 0 && i++ < 3000) T.C.debug.simulate(0.1, 0.1);
      const k = busy(); if (k < 0) return { seat: k };
      const sd = T.sw[k], kid = sd.taken; T.C.debug.teleport(sd.x, sd.z - 2.4, 0); T.frames(1);
      return { seat: k, kid: kid.name, waited: i / 10, amp: +sd.amp.toFixed(2), hint: T.P.seatHint };
    }, using);
    await press();
    const r = await ev(() => { T.frames(1); return { ride: T.P.ride, toast: T.toast() }; });
    console.log(JSON.stringify({ step: 'seat of a child ' + (using ? 'swinging' : 'walking to it'), ...e, ...r }));
    check(e.seat >= 0 && !r.ride && /seat is taken/.test(r.toast) && e.hint !== 'Press C to swing', 'taken seat not refused: ' + JSON.stringify([e, r]));
  }
  // the children's lines at the two hopscotch grids
  e = await ev(() => {
    T.C.debug.setTime(11.5); T.C.debug.teleport(8, 54, 0);
    const g = T.C.nav.act.scotch, seen = new Set(), most = [0, 0], least = [9, 9], hops = [0, 0];
    // the grid and the place of its line (x0 to x1, half width 0.65 m); inGrid: distance from a point to that rectangle
    const P = T.L.play, inGrid = (h, x, z) => Math.hypot(Math.max(h.x - 2.4 - x, 0, x - h.x - P.hopRows.length * P.hopSize), Math.max(Math.abs(z - h.z) - 0.65, 0));
    const kids = []; for (const cl of T.L.classes) kids.push(...cl.students);
    // chat and stroll spots near enough for a child (up to 0.9 m off the spot) to stand on it
    const spots = T.C.nav.spots['rec:playground'].filter(q => P.hopscotch.some(h => inGrid(h, q.x, q.z) < 0.9)).length;
    let standing = 0;      // child-frames of a child who is not in a line standing there
    for (let i = 0; i < 800; i++) {             // 40 s: within the first recess wave
      T.C.debug.simulate(0.05, 0.05);
      standing += kids.filter(n => !n.hidden && n.act === 'recess' && !n.moving && !(n.scr && n.scr.type === 'scotch') && P.hopscotch.some(h => inGrid(h, n.x, n.z) === 0 && n.x > h.x)).length;      // (on the squares)
      g.forEach((s, k) => {
        most[k] = Math.max(most[k], s.q.length); if (i >= 500) least[k] = Math.min(least[k], s.q.length);
        const h = s.q[0] && s.q[0].scr.hop; if (h && !seen.has(h)) { seen.add(h); hops[k]++; }
      });
    }
    return { most, least, hops, spots, standing };
  });
  console.log(JSON.stringify({ step: 'children at hopscotch, 40 s of recess', ...e }));
  check(e.spots === 0 && e.standing === 0, 'other children on the hopscotch grids: ' + JSON.stringify(e));
  check(e.most.every(n => n >= 2 && n <= 4) && e.least.every(n => n >= 2) && e.hops.every(n => n >= 3), "children's hopscotch: " + JSON.stringify(e));
  // taking turns: C at a grid where children are in line puts the player at the back ("Wait your turn"); they wait while the player hops
  for (let gi = 0; gi < 2; gi++) {
    e = await ev(gi => {
      T.C.debug.setTime(11.5); const g = T.L.play.hopscotch[gi], st = T.C.nav.act.scotch[gi]; T.C.debug.teleport(8, 54, 0);
      let i = 0; while (i++ < 1200 && !(st.q.length >= 2 && st.q[0].scr.hop && st.q[0].scr.hop.k === 3)) T.C.debug.simulate(0.05, 0.05);
      T.C.debug.teleport(g.x - 0.6, g.z - 0.6, 0); T.C.debug.setYaw(-1.2, 0.55, 6); T.frames(1);
      return { line: st.q.length, hopping: !!(st.q[0] && st.q[0].scr.hop) };
    }, gi);
    await press();
    const w = await ev(gi => { T.frames(20); const st = T.C.nav.act.scotch[gi]; return { ride: T.P.ride && T.P.ride.type, hint: T.P.seatHint, shown: document.getElementById('talkPrompt').textContent, place: T.P.ride ? st.q.indexOf(T.P.ride.r) : -1 }; }, gi);
    if (!gi) await shot('hop_wait.png');
    const t = await ev(gi => {
      const g = T.L.play.hopscotch[gi], st = T.C.nav.act.scotch[gi], len = T.L.play.hopRows.length * T.L.play.hopSize, me = T.P.ride && T.P.ride.r;
      // anybody else on the squares (not somebody who walks across on the way in: the line empties when a class is called)
      const on = () => T.C.people.list.filter(n => n !== T.me && !n.hidden && !(n.path && n.act !== 'recess') && n.x > g.x && n.x < g.x + len && Math.abs(n.z - g.z) < 0.45).length;
      let i = 0, begun = null, behind = 0, children = 0;
      while (T.P.ride && i < 900) {
        T.frames(1); i++; const h = me && me.scr && me.scr.hop;
        if (h && !begun) begun = { after: i * 0.05, onGrid: on(), hint: T.P.seatHint };
        if (h) behind = st.q.filter(n => n !== me).length;      // children waiting when the turn ends
        if (h && st.q.some(n => n !== me && n.scr.hop)) children++;
      }
      T.frames(1);
      const end = { aside: +(g.z - T.P.z).toFixed(2), left: st.q.indexOf(me) < 0, ground: T.ground() };
      let j = 0; while (j++ < 300 && !(st.q[0] && st.q[0].scr.hop)) T.frames(1);
      return { begun, children, behind, ...end, next: j * 0.05 };
    }, gi);
    console.log(JSON.stringify({ step: 'taking turns at hopscotch ' + gi, ...e, ...w, ...t }));
    check(e.hopping && w.ride === 'hopscotch' && w.hint === 'Wait your turn' && /^Wait your turn( \u00b7 F: talk to .+)?$/.test(w.shown) && w.place >= 1, 'did not wait in line: ' + JSON.stringify([e, w]));
    check(t.begun && t.begun.onGrid === 0 && !t.children && t.left && t.ground && (t.behind ? t.aside > 0.9 : t.aside < 0.1) && t.next < 15, 'turns at hopscotch: ' + JSON.stringify(t));
  }
  // a player who only stands on the start spot (where a hop alone ends) does not stop the children's line
  e = await ev(() => {
    T.C.debug.setTime(11.5); const g = T.L.play.hopscotch[0], st = T.C.nav.act.scotch[0], seen = new Set(); T.C.debug.teleport(g.x - 0.3, g.z, 0);
    for (let i = 0; i < 800; i++) { T.frames(1); const h = st.q[0] && st.q[0].scr.hop; if (h) seen.add(h); }
    return { hops: seen.size, line: st.q.length };
  });
  console.log(JSON.stringify({ step: 'standing on the start spot for 40 s', ...e }));
  check(e.hops >= 3, 'children do not hop while the player stands on the start spot: ' + JSON.stringify(e));
  // leaving the line gives the place back
  e = await ev(() => {
    T.C.debug.setTime(11.5); const g = T.L.play.hopscotch[0], st = T.C.nav.act.scotch[0]; T.C.debug.teleport(8, 54, 0);
    let i = 0; while (i++ < 1200 && st.q.length < 2) T.C.debug.simulate(0.05, 0.05);
    T.C.debug.teleport(g.x - 0.6, g.z - 0.6, 0); T.frames(1); return { line: st.q.length };
  });
  await press(); await ev(() => T.frames(5)); await press();
  const left = await ev(() => { const st = T.C.nav.act.scotch[0]; T.frames(5); return { ride: T.P.ride, inLine: st.q.filter(n => n.scr && n.scr.player).length }; });
  check(e.line >= 2 && !left.ride && !left.inLine, 'leaving the hopscotch line: ' + JSON.stringify([e, left]));
  // the player's seat stays the player's
  e = await ev(() => {
    T.C.debug.setTime(11.5); T.C.debug.teleport(T.sw[0].x, T.sw[0].z - 2.4, 0); T.frames(2);
    // right after the time jump the children may have taken all seven seats: then wait for one to come free
    let k = -1, i = 0;
    while (i++ < 1200) {
      k = T.sw.findIndex(sd => !sd.taken);
      if (k >= 0) { const sd = T.sw[k]; T.C.debug.teleport(sd.x, sd.z - 2.4, 0); T.frames(10); if (!sd.taken) break; k = -1; }
      T.frames(1);
    }
    return { seat: k, waited: +(i * 0.05).toFixed(2), hint: T.P.seatHint };
  });
  check(e.seat >= 0, 'no free swing seat in 60 s of recess');
  if (e.seat >= 0) {
  await press();
  const own = await ev(k => {
    const sd = T.sw[k]; let lost = 0, others = 0, used = 0;
    for (let i = 0; i < 800; i++) { T.frames(1); if (sd.taken !== T.me) lost++; const kids = T.kids('swing'); if (kids.some(n => n.scr.sd === sd)) others++; used = Math.max(used, kids.length); }
    return { lost, others, childrenSwinging: used };
  }, e.seat);
  console.log(JSON.stringify({ step: 'own seat for 40 s of recess', ...e, ...own }));
  check(e.hint === 'Press C to swing' && !own.lost && !own.others, 'own seat: ' + JSON.stringify([e, own]));
  await press(); await offSwing();
  }
  // the slide at recess: wait behind a child who has just started, and children wait behind the player. A child's ride is timed here too.
  e = await ev(() => {
    T.C.debug.setTime(11.5); const tw = T.L.play.tower; T.C.debug.teleport(8, 54, 0);
    const seen = new Set(); let i = 0, kid = null;
    T.kids('slide').forEach(n => seen.add(n.scr));
    while (!kid && i++ < 3000) { T.C.debug.simulate(0.05, 0.05); kid = T.kids('slide').find(n => !seen.has(n.scr)) || null; }
    if (!kid) return { kid: null };
    T.C.debug.teleport(tw.x, tw.z - 2.3, 0);
    const scr = kid.scr; window.T.follow = { kid, scr, t0: T.C.people.clock.now };
    return { kid: kid.name, hint: T.P.seatHint };
  });
  check(e.kid, 'no child used the slide');
  if (e.kid) {
    await press();
    const q = await ev(() => {
      const C = T.C, f = T.follow, old = new Set(T.kids('slide').map(n => n.scr)), starts = [];
      let i = 0, kidDone = 0, begun = 0, me = null, hint = T.P.seatHint, first = T.P.ride && T.P.ride.type;
      while (i++ < 400) {
        T.frames(1); const now = C.people.clock.now;
        if (!begun && T.P.ride && T.P.ride.type === 'slide') begun = now;
        if (!kidDone && f.kid.scr !== f.scr) kidDone = now - f.t0;
        T.kids('slide').forEach(n => { if (!old.has(n.scr)) { old.add(n.scr); starts.push(now); } });
        if (begun && !me && !T.P.ride) me = now - begun;
      }
      return { first, hint, waited: begun - f.t0, childRide: kidDone, playerRide: me, childStartsAfter: starts.filter(t => t > begun).map(t => +(t - begun).toFixed(2)).slice(0, 4) };
    });
    console.log(JSON.stringify({ step: 'slide at recess', ...e, ...q }));
    check(q.first === 'wait' && q.waited >= 2.55, 'did not wait behind the child: ' + JSON.stringify(q));
    check(q.childStartsAfter.length && q.childStartsAfter[0] >= 2.55, 'children did not wait behind the player: ' + q.childStartsAfter);
    check(q.playerRide && Math.abs(q.playerRide - q.childRide) <= TIME_SLACK, 'ride time ' + q.playerRide + ' s, a child ' + q.childRide + ' s');
  }

  // the line: the children who wait at the foot of the ladder go up first, those who come later stand behind the player
  // (how many wait there at once depends on the seed: the ladder is held shut, a turn started and dropped every step, until two do)
  const lineUp = () => ev(() => {
    T.C.debug.setTime(11.5); const B = T.C.behavior, hold = () => B.rideDrop(B.rideStart(-1, 0, 0, 0)); T.C.debug.teleport(8, 54, 0);
    let i = 0; while (i++ < 6000 && B.slideLine().length < 2) { hold(); T.C.debug.simulate(0.05, 0.05); }
    for (let k = 0; k < 30; k++) { hold(); T.frames(1); }
    // walk-up spot: behind the last child in the line
    const q = B.slideSpot(B.slideLine().length); T.C.debug.teleport(q.x, q.z - 0.6, 0); T.P.heading = 0; hold(); T.frames(6);
    return { waiting: B.slideLine().length, hint: T.P.seatHint.split(' \u00b7 ')[0] };
  });
  e = await lineUp();
  check(e.waiting >= 2 && e.hint === 'Press C to slide', 'at the end of the slide line: ' + JSON.stringify(e));
  if (e.waiting) {
    await ev(() => { window.T.follow = { line: T.C.behavior.slideLine(), old: new Set(T.kids('slide').map(n => n.scr)) }; });
    await press(); await ev(() => T.frames(10));
    await ev(() => { T.C.debug.setYaw(-1.2, 0.45, 8); T.frames(2); }); await shot('slide_line.png');
    const w = await ev(() => {
      const C = T.C, f = T.follow, line = f.line.slice(), first = T.state(), up = [];
      let i = 0, cut = 0, late = 0, front = 0, atStart = null;
      while (i++ < 600) {
        const at = { x: T.P.x, z: T.P.z }; T.frames(1);
        T.kids('slide').forEach(n => { if (!f.old.has(n.scr)) { f.old.add(n.scr); if (line.indexOf(n) >= 0) up.push(n); else cut++; } });
        if (T.P.ride && T.P.ride.type === 'slide') { atStart = line.filter(n => up.indexOf(n) < 0 && n.stT === 'slide').length; break; }
        // a child who came after the player and now stands in the line: behind the player, once the player is in place
        const s = C.behavior.slideSpot(T.P.ride && T.P.ride.line ? T.P.ride.line.length : 0);
        if (Math.hypot(T.P.x - s.x, T.P.z - s.z) < 0.05) C.behavior.slideLine().forEach(n => { if (line.indexOf(n) < 0) { late++; if (!n.moving && n.z > at.z) front++; } });
      }
      return { first: first.ride, hint: first.hint.split(' \u00b7 ')[0], inLine: line.length, wentUp: up.length, cut, late, front, atStart, secs: +(i * 0.05).toFixed(2) };
    });
    console.log(JSON.stringify({ step: 'in the slide line', ...w }));
    check(w.first === 'wait' && w.hint === 'Wait your turn', 'no place in the slide line: ' + JSON.stringify(w));
    check(w.atStart === 0 && !w.cut && !w.front, 'the slide line was not kept: ' + JSON.stringify(w));
    await ev(() => T.frames(200));
  }
  // leaving the line
  e = await lineUp();
  if (e.waiting) {
    await press(); await ev(() => T.frames(4));
    const was = await ev(() => T.P.ride && T.P.ride.type);
    await pg.keyboard.down('KeyS'); await ev(() => T.frames(6)); await pg.keyboard.up('KeyS');
    const left = await ev(() => ({ ride: T.P.ride, hint: T.P.seatHint }));
    console.log(JSON.stringify({ step: 'left the slide line', was, ...left }));
    check(was === 'wait' && !left.ride && left.hint !== 'Wait your turn', 'leaving the slide line: ' + JSON.stringify([was, left]));
  } else check(false, 'no line at the slide the second time');

  // ------------------------------------------------------------ tag: running into a child of the game makes the player "it"
  await ev(() => {
    T.C.debug.setTime(11.5); const a = T.arena = T.C.nav.act.arenas[0];
    T.tagKids = () => a.members.filter(m => m.scr && m.scr.type === 'tag');
    for (let i = 0; i < 2400 && T.tagKids().length < 3; i++) T.C.debug.simulate(0.05, 0.05);
    const k = T.tagKids()[0]; T.C.debug.teleport(k.x, k.z + (k.z > a.cz ? -2.5 : 2.5), 0); T.frames(2);
    T.nearest = () => T.tagKids().reduce((b, m) => Math.hypot(m.x - T.P.x, m.z - T.P.z) < b.d ? { m, d: Math.hypot(m.x - T.P.x, m.z - T.P.z) } : b, { m: null, d: 1e9 });
    // run or walk at the nearest child for up to n frames, the camera turned so that forward points at them
    T.chase = (n, until) => { let i = 0, min = 1e9; while (i++ < n) { const t = T.nearest(); if (!t.m) break; T.C.debug.setYaw(Math.atan2(T.P.x - t.m.x, T.P.z - t.m.z), 0.45, 7); T.frames(1); min = Math.min(min, T.nearest().d); if (until()) break; } return { frames: i, min: +min.toFixed(2) }; };
  });
  await pg.keyboard.down('KeyW');
  const stroll = await ev(() => { const r = T.chase(100, () => T.nearest().d < 0.7); return { ...r, it: T.C.behavior.playerIt() }; });
  await pg.keyboard.up('KeyW');
  console.log(JSON.stringify({ step: 'walked into a child at tag', ...stroll }));
  check(stroll.min < 1 && !stroll.it, 'walking at tag: ' + JSON.stringify(stroll));
  await pg.keyboard.down('ShiftLeft'); await pg.keyboard.down('KeyW');
  const join = await ev(() => { const r = T.chase(200, () => T.C.behavior.playerIt()); return { ...r, it: T.C.behavior.playerIt(), mine: T.arena.it === T.P, toast: T.toast() }; });
  await pg.keyboard.up('KeyW'); await pg.keyboard.up('ShiftLeft');
  console.log(JSON.stringify({ step: 'ran into a child at tag', ...join }));
  check(join.it && join.mine && join.toast === 'You\u2019re it!', 'running at tag: ' + JSON.stringify(join));
  const fled = await ev(() => {
    // the children who are close (one far off already has nowhere to go in the small arena)
    const d = m => Math.hypot(m.x - T.P.x, m.z - T.P.z), close = T.tagKids().filter(m => d(m) < 3), mean = () => close.reduce((t, m) => t + d(m), 0) / close.length;
    const before = mean(); T.frames(24); /* within the pause before the player can tag */ return { before: +before.toFixed(2), after: +mean().toFixed(2), kids: close.length, it: T.C.behavior.playerIt() };
  });
  console.log(JSON.stringify({ step: 'the children run from the player', ...fled }));
  check(fled.it && fled.kids >= 1 && fled.after > fled.before + 1, 'children not fleeing: ' + JSON.stringify(fled));
  await ev(() => { T.C.debug.setYaw(0.6, 0.35, 5); T.frames(1); }); await shot('tag_it.png');
  // catching one passes "it" on: the mark goes, and running into the other children does not take it back
  await pg.keyboard.down('ShiftLeft'); await pg.keyboard.down('KeyW');
  const caught = await ev(() => {
    const r = T.chase(400, () => !T.C.behavior.playerIt()), a = T.arena;
    return { ...r, it: T.C.behavior.playerIt(), child: !!a.it && a.it !== T.P && a.it.scr && a.it.scr.type === 'tag', name: a.it && a.it.name, toast: T.toast() };
  });
  await pg.keyboard.up('KeyW'); await pg.keyboard.up('ShiftLeft');
  console.log(JSON.stringify({ step: 'caught a child', ...caught }));
  check(!caught.it && caught.child && caught.toast === 'Tagged! ' + String(caught.name).split(' ')[0] + ' is it', 'tagging a child: ' + JSON.stringify(caught));
  await shot('tag_passed.png');
  const at_once = await ev(() => { const a = T.arena, was = a.it; T.C.debug.teleport(was.x, was.z + 0.5, 0); T.frames(1); return { it: T.C.behavior.playerIt() }; });
  console.log(JSON.stringify({ step: 'touched again at once', ...at_once }));
  check(!at_once.it, 'tagged back with no pause');
  const runner = await ev(() => {
    const a = T.arena, was = a.it;
    T.C.debug.teleport(a.x0 - 2.5, a.cz, 0); T.frames(40);                              // (waits just outside, out of everybody's reach)
    const far = k => k !== a.it && Math.hypot(k.x - a.it.x, k.z - a.it.z) > 2.5;
    for (let i = 0; i < 200 && !T.tagKids().some(far); i++) T.frames(1);
    const m = T.tagKids().find(far); if (!m) return { none: true };
    T.C.debug.teleport(m.x, m.z + 0.5, 0); T.P.running = true; T.P.speed = 8; T.frames(1);
    return { it: T.C.behavior.playerIt(), was: was === T.P ? 'player' : 'child', touched: Math.hypot(m.x - T.P.x, m.z - T.P.z) < 1 };
  });
  console.log(JSON.stringify({ step: 'ran into a runner after tagging', ...runner }));
  check(!runner.none && runner.was === 'child' && runner.touched && !runner.it, 'a runner made the player it: ' + JSON.stringify(runner));
  // the child who is "it" can
  const back = await ev(() => { const a = T.arena, was = a.it; a.cool = 0; T.C.debug.teleport(was.x, was.z + 0.5, 0); T.frames(1); return { it: T.C.behavior.playerIt(), toast: T.toast() }; });
  console.log(JSON.stringify({ step: 'touched by the child who is it', ...back }));
  check(back.it && back.toast === 'You\u2019re it!', 'touching the child who is it: ' + JSON.stringify(back));
  const gone = await ev(() => { const a = T.arena; T.C.debug.teleport(a.x1 + 5, a.cz, 0); T.frames(30); return { it: T.C.behavior.playerIt() || a.joined, childIt: !!a.it && a.it !== T.P }; });
  console.log(JSON.stringify({ step: 'left the arena', ...gone }));
  check(!gone.it && gone.childIt, 'still it outside the arena: ' + JSON.stringify(gone));
  // it goes when recess is over (the player stays on the spot), and with a time jump
  const rejoin = async () => {
    await ev(() => { for (let i = 0; i < 2400 && T.tagKids().length < 3; i++) T.C.debug.simulate(0.05, 0.05); const k = T.tagKids()[0]; T.C.debug.teleport(k.x, k.z + (k.z > T.arena.cz ? -2.5 : 2.5), 0); T.frames(2); });
    await pg.keyboard.down('ShiftLeft'); await pg.keyboard.down('KeyW');
    const it = await ev(() => { T.chase(200, () => T.C.behavior.playerIt()); return T.C.behavior.playerIt(); });
    await pg.keyboard.up('KeyW'); await pg.keyboard.up('ShiftLeft');
    return it;
  };
  // the player stays in the game: tag a child, stand still in the corner farthest from them, and be caught again
  const joined = await rejoin();
  const hunted = await ev(() => {
    const a = T.arena; a.cool = 0; const k = T.tagKids()[0]; T.C.debug.teleport(k.x, k.z + 0.5, 0); T.frames(1);
    const was = a.it; if (was === T.P) return { passed: false };
    T.C.debug.teleport(was.x < a.cx ? a.x1 - 0.5 : a.x0 + 0.5, was.z < a.cz ? a.z1 - 0.5 : a.z0 + 0.5, 0);
    const from = Math.hypot(was.x - T.P.x, was.z - T.P.z);
    let i = 0; while (!T.C.behavior.playerIt() && i < 600) { T.frames(1); i++; }
    return { passed: true, from: +from.toFixed(1), secs: +(i * 0.05).toFixed(2), it: T.C.behavior.playerIt(), toast: T.toast() };
  });
  console.log(JSON.stringify({ step: 'stood still after tagging', ...hunted }));
  check(joined && hunted.passed && hunted.from > 3 && hunted.it && hunted.toast === 'You\u2019re it!', 'the child who is it did not come for the player: ' + JSON.stringify(hunted));
  await shot('tag_hunted.png');
  await ev(() => { const a = T.arena; T.C.debug.teleport(a.x1 + 5, a.cz, 0); T.frames(30); });
  let again2 = await rejoin();
  const over = await ev(() => { let i = 0; while (T.tagKids().length && i++ < 40000) T.C.debug.simulate(0.05, 0.05); const kids = T.tagKids().length; /* (the next class may come right after) */ T.frames(5); return { secs: i * 0.05, it: T.C.behavior.playerIt(), joined: T.arena.joined, kids, inside: T.P.inside }; });
  console.log(JSON.stringify({ step: 'recess ends while the player is it', again: again2, ...over }));
  check(again2 && !over.it && !over.joined && !over.kids, 'tag after recess: ' + JSON.stringify([again2, over]));
  await ev(() => T.C.debug.setTime(11.5));
  again2 = await rejoin();
  const jumped = await ev(() => { T.C.debug.setTime(10); T.frames(5); return T.C.behavior.playerIt() || T.arena.joined; });
  console.log(JSON.stringify({ step: 'time jump while the player is it', again: again2, it: jumped }));
  check(again2 && !jumped, 'tag after a time jump: ' + JSON.stringify([again2, jumped]));

  // ------------------------------------------------------------ lunch: a tray from the counter
  const counter = () => ev(() => { T.C.debug.teleport(1.4, 16.4, 0); T.P.heading = Math.PI / 2; T.frames(10); });
  const tray = () => ev(() => ({ tray: T.P.tray, prop: T.me.prop, hint: T.P.seatHint, arms: +T.me.wL.toFixed(2), button: document.getElementById('btnSit').textContent }));
  await ev(() => T.C.debug.setTime(10)); await counter();
  let l = await tray();
  console.log(JSON.stringify({ step: 'at the counter before lunch', ...l }));
  check(!/lunch/i.test(l.hint), 'lunch offered in the morning: ' + JSON.stringify(l));
  await ev(() => T.C.debug.setTime(11.3)); await counter();
  l = await tray();
  console.log(JSON.stringify({ step: 'at the counter at lunch', ...l }));
  check(l.hint === 'Press C to get lunch' && !l.tray, 'lunch hint: ' + JSON.stringify(l));
  await ev(() => { T.P.touch = true; T.frames(5); });
  check((await ev(() => T.P.seatHint)) === 'Tap Get lunch', 'touch lunch hint');
  await ev(() => { T.P.touch = false; T.frames(5); });
  await press(); await ev(() => T.frames(20));
  l = await tray();
  console.log(JSON.stringify({ step: 'got a tray', ...l }));
  check(l.tray && l.prop === 1 && l.arms > 0.9 && !/lunch/i.test(l.hint), 'no tray: ' + JSON.stringify(l));
  await pg.keyboard.down('KeyS'); await ev(() => T.frames(8)); await pg.keyboard.up('KeyS');
  await ev(() => { T.C.debug.setYaw(T.P.heading + 0.5, 0.3, 4); T.frames(30); });
  check((await tray()).prop === 1, 'the tray was lost while walking in the cafeteria');
  await shot('lunch_tray.png');
  // it goes outside the cafeteria, when lunch is over and with a time jump
  const lose = async (how, f) => {
    await ev(() => T.C.debug.setTime(11.3)); await counter(); await press(); await ev(() => T.frames(5));
    const had = (await tray()).tray; await ev(f); await ev(() => T.frames(30));
    const a = await tray();
    console.log(JSON.stringify({ step: how, had, ...a }));
    check(had && !a.tray && !a.prop && a.arms === 0, how + ': ' + JSON.stringify([had, a]));
  };
  await lose('left the cafeteria with the tray', () => { T.P.x = 8; T.P.z = 54; });
  await lose('lunch ended with the tray', () => { T.C.people.clock.t = T.C.people.LUNCH_END; });
  await lose('time jump with the tray', () => T.C.debug.setTime(11.4));
  // sit down with the tray at an empty place and eat it
  await ev(() => T.C.debug.setTime(11.3)); await counter(); await press(); await ev(() => T.frames(5));
  await ev(() => {
    const seats = T.C.nav.spots.lunch, sp = seats[seats.length - 1];      // (a place no child is given)
    T.lunchSeat = sp; T.P.x = sp.x; T.P.z = sp.z - Math.cos(sp.h) * 0.8; T.frames(10);
  });
  const meal = () => ev(() => ({ tray: T.P.tray, prop: T.me.prop, seated: T.P.seat === T.lunchSeat && T.me.sit > 0.99,
    toast: document.getElementById('toast').textContent }));
  // n frames; the highest and lowest the right arm got (a bite raises it)
  const eat = n => ev(n => { let lo = 0, hi = -9; for (let i = 0; i < n; i++) { T.frames(1); lo = Math.min(lo, T.me.aR); hi = Math.max(hi, T.me.aR); } return { lo: +lo.toFixed(2), hi: +hi.toFixed(2) }; }, n);
  await press(); await ev(() => T.frames(16));
  const arm = await eat(104);      // one bite and the rest of it: 5.2 s
  let m = await meal();
  console.log(JSON.stringify({ step: 'eating at a table', ...m, ...arm }));
  check(m.seated && m.tray && m.prop === 1 && arm.lo < -1.9 && arm.hi > -0.8, 'not eating: ' + JSON.stringify([m, arm]));
  await ev(() => { T.C.debug.setYaw(T.P.heading + 1.7, 0.6, 3.5); T.frames(30); });
  await shot('lunch_eat.png');
  await press(); await ev(() => T.frames(20));
  l = await tray();
  console.log(JSON.stringify({ step: 'stood up half way through', ...l }));
  check(l.tray && l.prop === 1 && l.arms > 0.9 && !(await ev(() => T.P.seat)), 'tray after standing up: ' + JSON.stringify(l));
  // the rest of the meal: what was eaten before counts
  await press();
  let n = 0; while (n < 500 && (await meal()).tray) { await ev(() => T.frames(10)); n += 10; }
  await ev(() => T.frames(20));
  m = await meal(); l = await tray();
  console.log(JSON.stringify({ step: 'all eaten', secondSitting: n * 0.05, ...m, arms: l.arms }));
  check(!m.tray && !m.prop && m.seated && /Yum/.test(m.toast) && n * 0.05 > 8 && n * 0.05 < 14 && l.arms === 0, 'meal end: ' + JSON.stringify([n, m, l]));
  // ------------------------------------------------------------ a chair in a lesson: the teacher looks over and nods, once
  const desk = hour => ev(hour => {
    T.C.debug.setTime(hour);
    T.frames(20);
    // a class that is having a lesson in its room, its teacher there; the spare chair at the back of it
    const c = T.cl = T.C.layout.classes.find(c => { const t = c.teacher, r = T.L.roomAt(t.x, t.z, c.room.level); return c.students[0].act === 'class' && !t.hidden && t.ctx === 'home' && r && r.id === c.room.id; });
    if (!c) return false;
    const v = c.room.cl.visitor, h = c.room.cl.heading; T.chair = v;
    T.C.debug.teleport(v.x + Math.sin(h) * 0.8, v.z + Math.cos(h) * 0.8, c.room.level); T.P.heading = h; T.frames(20); return true;
  }, hour);
  // n frames: how far the teacher's head got from looking at the player while nodding, how often the head went down, the deepest of it
  const watch = n => ev(n => {
    const t = T.cl.teacher; let nods = 0, down = false, deep = 0, off = 9;
    for (let i = 0; i < n; i++) {
      T.frames(1);
      if (t.hp > 0.2) {
        if (!down) nods++; down = true;
        if (t.hp > deep) { deep = t.hp; const a = Math.atan2(T.P.x - t.x, T.P.z - t.z) - (t.rhOn ? t.rh : t.h) - t.hy; off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); }
      } else if (t.hp < 0.1) down = false;
    }
    return { nods, deep: +deep.toFixed(2), off: +off.toFixed(2), seated: !!T.P.seat && T.me.sit > 0.99 && Math.hypot(T.P.x - T.chair.x, T.P.z - T.chair.z) < 0.05, act: T.cl.students[0].act, toast: T.toast() };
  }, n);
  check(await desk(8.6), 'no class at a lesson');
  let w = await watch(100);
  console.log(JSON.stringify({ step: 'standing by the chair in a lesson', ...w }));
  check(!w.nods && !w.seated, 'a nod to a standing player: ' + JSON.stringify(w));
  await press(); w = await watch(240);
  console.log(JSON.stringify({ step: 'sat down in a lesson', ...w }));
  check(w.seated && w.act === 'class' && w.nods === 1 && w.deep > 0.25 && w.off < 0.4 && /nods at you/.test(w.toast), 'no single nod at the player: ' + JSON.stringify(w));
  await ev(() => { T.C.debug.setYaw(T.P.heading + 0.35, 0.35, 3); T.frames(5); });
  w = await watch(300);
  console.log(JSON.stringify({ step: 'still seated', ...w }));
  check(w.seated && !w.nods, 'nodded again while still seated: ' + JSON.stringify(w));
  // standing up and sitting down again: once more (with a picture of it)
  await press(); await ev(() => T.frames(20)); await press();
  await ev(() => { const t = T.cl.teacher; T.C.debug.setYaw(Math.atan2(t.x - T.P.x, t.z - T.P.z) + Math.PI + 0.2, 0.3, 3); let i = 0; while (i++ < 240 && !(t.hp > 0.3)) T.frames(1); });
  await shot('class_nod.png');
});
