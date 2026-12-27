// The sounds of the things the player plays with (audio.js, A.sfx).  The counts and volumes are read from A.state().sfx, so
// nothing has to come out of a speaker (the headless browser may not start the audio context).
//   node tools/tests/sound.js <root> [seed=0]
// Quiet playground: the player swings for 10 s with the sound on, then for 10 s with it off (N); goes down the slide once and
// hops one turn at hopscotch, each with the sound on and off, and once more walks out of a turn.  Then the player's ball:
// thrown, dropped near and far, and shot into a hoop, with the sound on and off.  Last, the children's own swings, slide,
// hopscotch and dribbling at recess, heard from near and far.  At the end a phone: opened by touch, speaker button off and on.  Frames are the game's own
// loop (0.05 s each); the GPU call is left out.  Exit code 1 when a check below does not hold.
const lib = require('./lib');

const SECONDS = 10;
const MIN_CREAKS = 4, MAX_CREAKS = 12;      // one at the front and one at the back of each swing, after it has picked up

lib.main(async ({ open, args }) => {
  const pg = await open(+(args[0] || 0));
  const ev = (f, a) => pg.evaluate(f, a);
  const check = (ok, msg) => { if (!ok) lib.fail(msg); };
  await ev(() => {
    const C = CAMPUS, r = C.debug.rendererObj(); r.render = () => {};
    window.T = { C, P: C.player, frames: n => { for (let i = 0; i < n; i++) window.__frame(); } };
    T.sound = () => { const s = C.audio.state(); return { muted: s.muted, masterGain: s.masterGain, ctx: s.ctxState, creak: s.sfx.creak || { n: 0, vol: 0 } }; };
    C.audio.setMuted(false);
    C.debug.setTime(10); const sd = C.layout.swingList[0]; C.debug.teleport(sd.x, sd.z - 2.4, 0); T.P.heading = 0; T.frames(10);
  });
  const before = await ev(() => T.sound());
  check(before.creak.n === 0, 'a creak before anybody swings: ' + JSON.stringify(before));

  // swinging with the sound on: the volume of every creak is looked at, not only the last one
  await pg.keyboard.press('KeyC');
  const swing = frames => ev(frames => {
    let n = T.sound().creak.n, lo = Infinity, hi = 0, count = 0;
    for (let i = 0; i < frames; i++) { T.frames(1); const c = T.sound().creak; if (c.n !== n) { count += c.n - n; n = c.n; lo = Math.min(lo, c.vol); hi = Math.max(hi, c.vol); } }
    const s = T.sound();
    return { ride: T.P.ride && T.P.ride.type, count, lo: count ? lo : 0, hi, muted: s.muted, masterGain: s.masterGain, ctx: s.ctx };
  }, frames);
  const on = await swing(SECONDS * 20);
  console.log(JSON.stringify({ step: 'swinging, sound on', ...on }));
  check(on.ride === 'swing' && on.count >= MIN_CREAKS && on.count <= MAX_CREAKS, 'creaks in ' + SECONDS + ' s: ' + on.count);
  check(on.lo > 0, 'a creak with no volume');

  await pg.keyboard.press('KeyN');
  const off = await swing(SECONDS * 20);
  console.log(JSON.stringify({ step: 'swinging, sound off', ...off }));
  check(off.muted && off.masterGain === 0, 'N did not turn the sound off: ' + JSON.stringify(off));
  check(off.count >= MIN_CREAKS && off.hi === 0, 'muted creaks: ' + JSON.stringify(off));

  // off the swing: no more creaks
  await pg.keyboard.press('KeyN'); await pg.keyboard.press('KeyC');
  const after = await ev(() => { let i = 0; while (T.P.ride && i < 200) { T.frames(1); i++; } const n = T.sound().creak.n; T.frames(100); return { ride: T.P.ride, more: T.sound().creak.n - n }; });
  console.log(JSON.stringify({ step: 'off the swing', ...after }));
  check(!after.ride && after.more === 0, 'creaks after getting off: ' + JSON.stringify(after));

  // the slide and a turn at hopscotch, with the sound on, then off
  const noted = name => ev(name => T.C.audio.state().sfx[name] || { n: 0, vol: 0 }, name);
  // one ride from start to end; the landings of a turn are counted from the hop itself (every hop number that got into the air)
  const ride = async (where, name) => {
    await ev(where => {
      const L = T.C.layout; T.C.debug.setTime(10);
      if (where === 'slide') T.C.debug.teleport(L.play.tower.x, L.play.tower.z - 2.3, 0); else { const g = L.play.hopscotch[0]; T.C.debug.teleport(g.x - 0.6, g.z + 0.3, 0); }
      T.frames(10);
    }, where);
    const n = (await noted(name)).n;
    await pg.keyboard.press('KeyC');
    const r = await ev(name => {
      const type = T.P.ride && T.P.ride.type, up = new Set(), n0 = (T.C.audio.state().sfx[name] || { n: 0 }).n; let i = 0, phase = null;
      while (T.P.ride && i < 600) {
        T.frames(1); i++;
        const sc = T.P.ride && T.P.ride.r && T.P.ride.r.scr;
        if (sc && sc.hop && sc.hop.air > 0) up.add(sc.hop.k);
        if (sc && phase === null && ((T.C.audio.state().sfx[name] || { n: 0 }).n > n0)) phase = sc.ph;
      }
      return { type, ended: !T.P.ride, landings: up.size, phase, secs: +(i * 0.05).toFixed(1) };
    }, name);
    const c = await noted(name);
    return { ...r, sounds: c.n - n, vol: c.n > n ? c.vol : 0 };
  };
  const hops = await ev(() => 2 * T.C.layout.play.hopRows.length + 1);
  for (const muted of [false, true]) {
    if (muted) await pg.keyboard.press('KeyN');
    const sl = await ride('slide', 'whoosh'), hp = await ride('hopscotch', 'hop');
    console.log(JSON.stringify({ step: 'slide and hopscotch, sound ' + (muted ? 'off' : 'on'), slide: sl, hopscotch: hp }));
    check(sl.type === 'slide' && sl.ended && sl.sounds === 1 && sl.phase === 3, 'one whoosh on the way down: ' + JSON.stringify(sl));
    check(hp.type === 'hopscotch' && hp.ended && hp.landings === hops && hp.sounds === hops, 'a step for each of ' + hops + ' landings: ' + JSON.stringify(hp));
    check(muted ? sl.vol === 0 && hp.vol === 0 : sl.vol > 0 && hp.vol > 0, (muted ? 'muted: ' : 'no volume: ') + JSON.stringify([sl.vol, hp.vol]));
  }
  await pg.keyboard.press('KeyN');
  // walking out of a turn: the landings so far, none after
  await ev(() => { const g = T.C.layout.play.hopscotch[0]; T.C.debug.setTime(10); T.C.debug.teleport(g.x - 0.6, g.z + 0.3, 0); T.frames(10); });
  const n0 = (await noted('hop')).n;
  await pg.keyboard.press('KeyC');
  await ev(() => T.frames(40));
  const n1 = (await noted('hop')).n;
  await pg.keyboard.down('KeyS'); await ev(() => T.frames(40)); await pg.keyboard.up('KeyS');
  const out = { before: n1 - n0, after: (await noted('hop')).n - n1, ride: await ev(() => !!T.P.ride) };
  console.log(JSON.stringify({ step: 'walking out of hopscotch', ...out }));
  check(out.before > 0 && out.before < hops && out.after === 0 && !out.ride, 'steps after walking out: ' + JSON.stringify(out));

  // the player's ball: a thrown ball is heard bouncing (not while it rolls or lies), a dropped one is louder near than far,
  // and a basket is cheered once.  Each with the sound on, then off.
  for (const muted of [false, true]) {
    if (muted) await pg.keyboard.press('KeyN');
    await ev(() => {
      T.C.debug.setTime(10); T.C.behavior.ballReset(); const b = T.ball = T.C.behavior.playerBall();
      T.C.debug.teleport(b.x, b.z + 1, 0); T.P.heading = Math.PI; T.frames(10);
      // until the ball lies still: the bounces heard, their volumes, and the shortest time between two of them
      T.follow = () => {
        const get = () => T.C.audio.state().sfx.bounce || { n: 0, vol: 0 };
        let n = get().n, i = 0, last = -99, gap = 99; const vols = [];
        while (b.mov && i < 600) { T.frames(1); i++; const c = get(); if (c.n !== n) { vols.push(c.vol); gap = Math.min(gap, (i - last) * 0.05 / (c.n - n)); last = i; n = c.n; } }
        T.frames(40);
        return { count: vols.length, vols: vols.map(v => +v.toFixed(4)), gap: +gap.toFixed(2), still: !b.mov, after: get().n - n };
      };
    });
    await pg.keyboard.press('KeyC');      // pick up
    await ev(() => T.frames(5));
    await pg.keyboard.press('KeyC');      // throw
    const thrown = await ev(() => { T.frames(1); return T.follow(); });
    // the same ball let go 2 m up, 3 m and then 15 m from the player
    const drop = d => ev(d => {
      const b = T.ball; T.C.behavior.ballReset(); const x = b.x, z = b.z; T.C.debug.teleport(x, z + d, 0); T.frames(10);
      b.y = 2; b.vx = b.vy = b.vz = 0; b.mov = true; return T.follow();
    }, d);
    const near = await drop(3), far = await drop(15);
    // on line from 4 m in front of a hoop
    await ev(() => {
      const hp = T.C.layout.courtHoops[0], x = hp.x + hp.dir * 4.45, z = hp.z;
      T.C.debug.setTime(10); T.C.behavior.ballReset(); T.C.debug.teleport(x, z, 0); T.C.behavior.ballPick(); T.P.heading = Math.atan2(-hp.dir, 0); T.frames(5);
    });
    const c0 = await noted('cheer'), g0 = await ev(() => T.C.behavior.goals());
    await pg.keyboard.press('KeyC');
    const shot = await ev(() => { T.frames(1); return T.follow(); });
    const c1 = await noted('cheer'), goal = { goals: await ev(() => T.C.behavior.goals()) - g0, cheers: c1.n - c0.n, vol: c1.n > c0.n ? c1.vol : 0, bounces: shot.count };
    console.log(JSON.stringify({ step: 'ball, sound ' + (muted ? 'off' : 'on'), thrown, near, far, goal }));
    for (const [what, r] of [['thrown', thrown], ['dropped near', near], ['dropped far', far]]) {
      check(r.count >= 1 && r.still && r.after === 0 && r.gap >= 0.15, what + ' ball, bounces: ' + JSON.stringify(r));
      check(muted ? r.vols.every(v => v === 0) : r.vols.every(v => v > 0), what + ' ball, volume: ' + JSON.stringify(r));
    }
    check(goal.goals === 1 && goal.cheers === 1, 'one cheer for one basket: ' + JSON.stringify(goal));
    if (!muted) {
      check(near.vols[0] > far.vols[0], 'a bounce is not quieter further off: ' + JSON.stringify([near.vols[0], far.vols[0]]));
      check(near.vols[0] > near.vols[near.vols.length - 1], 'a soft landing is not quieter than a hard one: ' + JSON.stringify(near.vols));
      check(goal.vol > 0, 'a cheer with no volume');
    } else check(goal.vol === 0, 'muted cheer: ' + goal.vol);
  }
  await pg.keyboard.press('KeyN');

  // the children at recess: the same sounds from where each child is, noted as 'kid:...'.  The player only stands and listens
  // beside a spot for 15 s: how many of each sound, and the loudest of them
  const listen = (x, z, secs = 15) => ev(([x, z, secs]) => {
    T.C.debug.setTime(11.5); T.C.debug.teleport(x, z, 0); T.frames(600);      // the same moment of the same recess each time
    const names = ['creak', 'whoosh', 'hop', 'bounce'], get = k => T.C.audio.state().sfx['kid:' + k] || { n: 0, vol: 0 };
    const last = {}, out = { inside: T.P.inside, riders: 0 };
    for (const k of names) { last[k] = get(k).n; out[k] = { n: 0, vol: 0 }; }
    for (let i = 0; i < secs * 20; i++) {
      T.frames(1);
      for (const k of names) { const c = get(k); if (c.n !== last[k]) { out[k].n += c.n - last[k]; out[k].vol = Math.max(out[k].vol, +c.vol.toFixed(4)); last[k] = c.n; } }
      out.riders = Math.max(out.riders, T.C.layout.swingList.filter(s => s.taken && s.taken.scr && s.taken.scr.type === 'swing' && s.taken.scr.ph === 1).length);
    }
    return out;
  }, [x, z, secs]);
  const spot = await ev(() => {
    T.C.behavior.ballReset();
    const sl = T.C.layout.swingList; return { x: sl.reduce((a, s) => a + s.x, 0) / sl.length, z: sl[0].z, seats: sl.length };
  });
  const own = await ev(() => JSON.stringify(['creak', 'whoosh', 'hop', 'cheer'].map(k => (T.C.audio.state().sfx[k] || { n: 0 }).n)));
  const beside = await listen(spot.x, spot.z - 3), away = await listen(spot.x, spot.z - 20), gone = await listen(spot.x, spot.z - 45);
  console.log(JSON.stringify({ step: 'children swinging', seats: spot.seats, beside, away, gone }));
  check(beside.riders > 0 && beside.creak.n > 0 && away.creak.n > 0, 'no creaks from the children: ' + JSON.stringify([beside, away]));
  check(beside.creak.vol > away.creak.vol && away.creak.vol > 0, 'the children are not quieter further off: ' + JSON.stringify([beside.creak, away.creak]));
  check(beside.creak.n <= 3 * 12, 'more than three swings heard: ' + beside.creak.n);      // (a swing turns about 10 times in 15 s)
  check(gone.creak.n === 0, 'creaks from 45 m off: ' + JSON.stringify(gone.creak));
  const L2 = await ev(() => ({ t: T.C.layout.play.tower, g: T.C.layout.play.hopscotch[1], h: T.C.layout.courtHoops[0] }));
  const slide = await listen(L2.t.x + 2, L2.t.z - 4, 30), grid = await listen(L2.g.x + 2, L2.g.z + 3, 30), court = await listen(L2.h.x + 6, L2.h.z + 4, 30);
  console.log(JSON.stringify({ step: 'children elsewhere', slide: slide.whoosh, grid: grid.hop, court: court.bounce }));
  check(slide.whoosh.n > 0 && slide.whoosh.vol > 0, 'no whoosh from the children: ' + JSON.stringify(slide.whoosh));
  check(grid.hop.n > 0 && grid.hop.vol > 0, 'no hopscotch steps from the children: ' + JSON.stringify(grid.hop));
  check(court.bounce.n > 0 && court.bounce.vol > 0, 'no dribbling from the children: ' + JSON.stringify(court.bounce));
  check(own === await ev(() => JSON.stringify(['creak', 'whoosh', 'hop', 'cheer'].map(k => (T.C.audio.state().sfx[k] || { n: 0 }).n))), 'a child counted as the player, or a cheer for a child');
  await pg.keyboard.press('KeyN');
  const quiet = await listen(spot.x, spot.z - 3);
  console.log(JSON.stringify({ step: 'children, sound off', quiet }));
  check(quiet.creak.n > 0 && ['creak', 'whoosh', 'hop', 'bounce'].every(k => quiet[k].vol === 0), 'muted children: ' + JSON.stringify(quiet));
  await pg.keyboard.press('KeyN');

  // loudness by distance, asked for directly
  const far = await ev(() => [2, 14, 24, 30].map(d => { const n = T.sound().creak.n; T.C.audio.sfx('creak', T.P.x + d, T.P.z); const c = T.sound().creak; return { d, played: c.n - n, vol: c.n > n ? c.vol : 0 }; }));
  console.log(JSON.stringify({ step: 'by distance', far }));
  check(far[0].vol > far[1].vol && far[1].vol > far[2].vol && far[2].vol > 0 && far[3].played === 0, 'volume by distance: ' + JSON.stringify(far));

  // on a phone: the game is opened by touch, the speaker button turns all five sounds off and on again
  const ph = await open(+(args[0] || 0), { start: false, context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } });
  const early = await ph.evaluate(() => CAMPUS.audio.state().ctxState);
  // a real finger at the middle of the button (ph.tap would wait for frames, and this test holds them back)
  const tap = async sel => { const b = await ph.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel); await ph.touchscreen.tap(b.x, b.y); };
  await tap('#startBtn');
  await ph.evaluate(() => { CAMPUS.debug.rendererObj().render = () => {}; for (let i = 0; i < 4; i++) window.__frame(); });
  // every sound once, right at the player: how often each was noted, and its volume
  const five = () => ph.evaluate(() => {
    const C = CAMPUS, out = { muted: C.audio.muted, masterGain: C.audio.state().masterGain };
    for (let i = 0; i < 10; i++) window.__frame();      // (past the gap between two bounces)
    for (const k of ['creak', 'whoosh', 'hop', 'bounce', 'cheer']) {
      const n = (C.audio.state().sfx[k] || { n: 0 }).n; C.audio.sfx(k, C.player.x, C.player.z);
      const c = C.audio.state().sfx[k]; out[k] = { played: c.n - n, vol: c.vol };
    }
    return out;
  });
  const touched = { early, on: await five() };
  await tap('#btnMute'); touched.off = await five();
  await tap('#btnMute'); touched.again = await five();
  console.log(JSON.stringify({ step: 'phone, the speaker button', ...touched }));
  const all = (r, ok) => ['creak', 'whoosh', 'hop', 'bounce', 'cheer'].every(k => r[k].played === 1 && ok(r[k].vol));
  check(early === 'none', 'sound set up before the first touch: ' + early);
  check(!touched.on.muted && all(touched.on, v => v > 0), 'phone, sound on: ' + JSON.stringify(touched.on));
  check(touched.off.muted && touched.off.masterGain === 0 && all(touched.off, v => v === 0), 'phone, speaker off: ' + JSON.stringify(touched.off));
  check(!touched.again.muted && touched.again.masterGain > 0 && all(touched.again, v => v > 0), 'phone, speaker on again: ' + JSON.stringify(touched.again));
});
