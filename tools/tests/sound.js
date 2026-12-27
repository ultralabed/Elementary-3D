// The sounds of the things the player plays with (audio.js, A.sfx).  The counts and volumes are read from A.state().sfx, so
// nothing has to come out of a speaker (the headless browser may not start the audio context).
//   node tools/tests/sound.js <root> [seed=0]
// Quiet playground: the player swings for 10 s with the sound on, then for 10 s with it off (N).  Frames are the game's own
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

  // loudness by distance, asked for directly
  const far = await ev(() => [2, 14, 24, 30].map(d => { const n = T.sound().creak.n; T.C.audio.sfx('creak', T.P.x + d, T.P.z); const c = T.sound().creak; return { d, played: c.n - n, vol: c.n > n ? c.vol : 0 }; }));
  console.log(JSON.stringify({ step: 'by distance', far }));
  check(far[0].vol > far[1].vol && far[1].vol > far[2].vol && far[2].vol > 0 && far[3].played === 0, 'volume by distance: ' + JSON.stringify(far));
});
