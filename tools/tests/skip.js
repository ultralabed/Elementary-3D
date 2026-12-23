// Drawing skips people whose figure has not changed. Does what is left in the buffers match a full rewrite?
//   node tools/tests/skip.js <root> [seed=0]
// Uses the game's own hook CAMPUS.people.verifySkip() (js/people.js). At game hours 9.5, 10.2 and 12.3 the time is set,
// 100 frames of the game's loop are run (the GPU call is left out, to save time) and the hook is called.
// diff = matrix numbers that differ (must be 0), first = the first one, skipped = people not rewritten in the last frame
// (if this were 0 the check would prove nothing). The hook leaves out balls and faces. Camera: the start position.
// Exit code 1 when a check below does not hold.
const lib = require('./lib');

const MAX_DIFF = 0, MIN_SKIPPED = 1;

lib.main(async ({ open, args }) => {
  const seed = +(args[0] || 0), pg = await open(seed);
  for (const hour of [9.5, 10.2, 12.3]) {
    const res = await pg.evaluate(hour => {
      const C = CAMPUS, r = C.debug.rendererObj(), real = r.render;
      C.debug.setTime(hour);
      r.render = () => {};
      for (let i = 0; i < 100; i++) window.__frame();
      r.render = real;
      return C.people.verifySkip();
    }, hour);
    console.log(JSON.stringify(Object.assign({ seed, hour }, res)));
    if (!res) { lib.fail('verifySkip returned nothing at hour ' + hour); continue; }
    if (res.diff > MAX_DIFF) lib.fail('diff ' + res.diff + ' > ' + MAX_DIFF + ' at hour ' + hour);
    if (!(res.skipped >= MIN_SKIPPED)) lib.fail('skipped ' + res.skipped + ' < ' + MIN_SKIPPED + ' at hour ' + hour);
  }
});
