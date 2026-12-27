// The sounds of the things the player plays with (audio.js, A.sfx).  The counts and volumes are read from A.state().sfx, so
// nothing has to come out of a speaker (the headless browser may not start the audio context).
//   node tools/tests/sound.js <root> [seed=0]
// Quiet playground: the player swings for 10 s with the sound on, then for 10 s with it off (N); goes down the slide once and
// hops one turn at hopscotch, each with the sound on and off, and once more walks out of a turn.  Frames are the game's own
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

  // loudness by distance, asked for directly
  const far = await ev(() => [2, 14, 24, 30].map(d => { const n = T.sound().creak.n; T.C.audio.sfx('creak', T.P.x + d, T.P.z); const c = T.sound().creak; return { d, played: c.n - n, vol: c.n > n ? c.vol : 0 }; }));
  console.log(JSON.stringify({ step: 'by distance', far }));
  check(far[0].vol > far[1].vol && far[1].vol > far[2].vol && far[2].vol > 0 && far[3].played === 0, 'volume by distance: ' + JSON.stringify(far));
});
