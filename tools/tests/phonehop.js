// Hopscotch on a phone (portrait and landscape, real touch events): walk to the start line with the joystick, tap Hop, hop
// the whole grid there and back, then hop again and tap Stop half way. The prompt above the buttons and the Hop / Stop
// button are also checked: the prompt covers no button, box or mini-map, and a finger on the button reaches the button.
//
//   node tools/tests/phonehop.js <root> [outdir for screenshots]
const fs = require('fs'), path = require('path');
const lib = require('./lib');

const PROFILES = [
  { name: 'portrait', viewport: { width: 390, height: 844 }, thumb: [90, 610] },
  { name: 'landscape', viewport: { width: 844, height: 390 }, thumb: [110, 250] }
];
const START_BACK = 5;        // m the walk starts in front of the start line
const SLACK = 0.5;           // px: rounding

lib.main(async ({ open, args }) => {
  const out = args[0] ? path.resolve(args[0]) : null;
  if (out) fs.mkdirSync(out, { recursive: true });

  for (const p of PROFILES) {
    const pg = await open(0, { context: { viewport: p.viewport, hasTouch: true, isMobile: true } });
    const cdp = await pg.context().newCDPSession(pg);
    const check = (ok, msg) => { if (!ok) lib.fail(p.name + ': ' + msg); };
    const ev = (f, a) => pg.evaluate(f, a);
    // real touches: the browser decides what is under the finger
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    // a finger in the middle of the Hop / Stop button (nothing else in the page may take the tap)
    const tapSit = async () => {
      const b = await ev(() => { const r = document.getElementById('btnSit').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      check(await ev(b => { const e = document.elementFromPoint(b.x, b.y); return !!e && e.id === 'btnSit'; }, b), 'something lies over the Hop button');
      await touch('touchStart', b.x, b.y); await touch('touchEnd');
    };

    await ev(back => {
      const C = CAMPUS, r = C.debug.rendererObj(), real = r.render.bind(r);
      r.render = () => {};
      const g = C.layout.play.hopscotch[0];
      const T = window.T = { C, P: C.player, g, me: C.people.player() };
      T.draw = () => { r.render = real; window.__frame(); r.render = () => {}; };
      T.frames = n => { for (let i = 0; i < n; i++) window.__frame(); };
      T.state = () => {
        const b = document.getElementById('btnSit'), t = document.getElementById('talkPrompt');
        return { ride: T.P.ride && T.P.ride.type, button: b.textContent, enabled: !b.disabled, prompt: t.hidden ? '' : t.textContent, along: +(T.P.x - g.x).toFixed(2), aside: +(T.P.z - g.z).toFixed(2), pose: +(T.me.wL + T.me.kR + T.me.jy).toFixed(3) };
      };
      // the camera looks along +x, the way the grid is hopped, so pushing the joystick up walks to the start line
      C.debug.setTime(10); C.debug.teleport(g.x - back, g.z, 0); C.debug.setYaw(-Math.PI / 2, 0.55, 6); T.frames(10);
    }, START_BACK);
    const shot = async name => { if (!out) return; await ev(() => T.draw()); await pg.screenshot({ path: path.join(out, p.name + '-' + name + '.png') }); };
    const covered = () => ev(slack => {
      const box = s => document.querySelector(s).getBoundingClientRect(), a = box('#talkPrompt');
      if (!a.width) return ['the prompt is not shown'];
      const bad = ['#btnRun', '#btnTalk', '#btnSit', '#btnHelp', '#btnMute', '#minimap', '#hintLine', '#hud'].filter(s => {
        const b = box(s); return a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack;
      });
      if (a.left < -slack || a.right > innerWidth + slack || a.top < -slack || a.bottom > innerHeight + slack) bad.push('off the screen');
      return bad;
    }, SLACK);
    const log = o => console.log(JSON.stringify({ profile: p.name, ...o }));

    // walk: the thumb goes down on the left and pushes up
    const start = await ev(() => T.state());
    check(start.button !== 'Hop', 'start: ' + JSON.stringify(start));
    await touch('touchStart', p.thumb[0], p.thumb[1]); await touch('touchMove', p.thumb[0], p.thumb[1] - 30);
    const walk = await ev(() => { let i = 0; while (i < 100 && document.getElementById('btnSit').textContent !== 'Hop') { T.frames(1); i++; } return { secs: i * 0.05, joy: !document.getElementById('joy').hidden }; });
    await touch('touchEnd');
    await ev(() => T.frames(10));
    let s = await ev(() => T.state());
    log({ step: 'walked to the start line', ...walk, ...s });
    check(walk.joy && walk.secs > 0.5 && s.button === 'Hop' && s.enabled && !s.ride && s.prompt === 'Tap Hop', 'walk to the start line: ' + JSON.stringify([walk, s]));
    let bad = await covered();
    check(!bad.length, '"Tap Hop" covers ' + bad.join(' '));
    await shot('beside');

    // the whole grid
    await tapSit();
    await ev(() => { let i = 0; while (i++ < 200) { const k = T.P.ride; if (k && k.r.scr.hop && k.r.scr.hop.k === 3 && k.r.scr.hop.air > 0.8) break; T.frames(1); } });
    s = await ev(() => T.state());
    log({ step: 'hopping', ...s });
    check(s.ride === 'hopscotch' && s.button === 'Stop' && s.enabled && s.prompt === 'Tap Stop to stop hopping', 'hopping: ' + JSON.stringify(s));
    bad = await covered();
    check(!bad.length, '"' + s.prompt + '" covers ' + bad.join(' '));
    await shot('hopping');
    const h = await ev(() => { let i = 0, far = 0; while (T.P.ride && i < 300) { T.frames(1); i++; far = Math.max(far, T.P.x - T.g.x); } T.frames(20); return { secs: i * 0.05, far: +far.toFixed(2) }; });
    s = await ev(() => T.state());
    log({ step: 'back at the start', ...h, ...s });
    check(h.far > 3.4 && !s.ride && Math.abs(s.along + 0.3) < 0.05 && s.pose < 0.02 && s.button === 'Hop' && s.enabled, 'the whole grid: ' + JSON.stringify([h, s]));

    // once more, and Stop half way
    await tapSit();
    await ev(() => { let i = 0; while (i++ < 200) { const k = T.P.ride; if (k && k.r.scr.hop && k.r.scr.hop.k === 3) break; T.frames(1); } T.frames(5); });
    const mid = await ev(() => T.state());
    await tapSit();
    await ev(() => T.frames(20));
    s = await ev(() => T.state());
    log({ step: 'stopped with Stop', at: mid.along, ...s });
    check(mid.ride === 'hopscotch' && mid.along > 0.5 && !s.ride && Math.abs(s.along - mid.along) < 0.1 && s.pose < 0.02 && s.button !== 'Stop' && !/hopping/.test(s.prompt), 'Stop: ' + JSON.stringify([mid, s]));
    await shot('stopped');
  }
});
