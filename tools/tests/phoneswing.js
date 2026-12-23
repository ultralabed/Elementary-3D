// A whole swing on a phone (390 px wide, real touch events): walk to the swings with the joystick, tap Swing, swing,
// tap Stand. The prompt above the buttons is also checked: it must not cover a button or the mini-map.
//
//   node tools/tests/phoneswing.js <root> [outdir for screenshots]
const fs = require('fs'), path = require('path');
const lib = require('./lib');

const START_BACK = 9;        // m the walk starts in front of the swing
const NAMES = ['Ms. Christopherson', 'Alexandria'];      // long names for the "Tap Talk to talk to ..." prompt
const SLACK = 0.5;           // px: rounding

lib.main(async ({ open, args }) => {
  const out = args[0] ? path.resolve(args[0]) : null;
  if (out) fs.mkdirSync(out, { recursive: true });
  const pg = await open(0, { context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } });
  const cdp = await pg.context().newCDPSession(pg);
  const check = (ok, msg) => { if (!ok) lib.fail(msg); };
  const ev = (f, a) => pg.evaluate(f, a);
  // real touches: the browser decides what is under the finger
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });

  await ev(back => {
    const C = CAMPUS, r = C.debug.rendererObj(), real = r.render.bind(r);
    r.render = () => {};
    const T = window.T = { C, P: C.player, sd: C.layout.swingList[0] };
    T.draw = () => { r.render = real; window.__frame(); r.render = () => {}; };
    T.frames = n => { for (let i = 0; i < n; i++) window.__frame(); };
    T.state = () => {
      const b = document.getElementById('btnSit'), t = document.getElementById('talkPrompt');
      return { ride: T.P.ride && T.P.ride.type, button: b.textContent, enabled: !b.disabled, prompt: t.hidden ? '' : t.textContent, away: +Math.hypot(T.P.x - T.sd.x, T.P.z - T.sd.z).toFixed(2) };
    };
    // the camera looks along +z, so pushing the joystick up walks to the swing
    C.debug.setTime(10); C.debug.teleport(T.sd.x, T.sd.z - back, 0); C.debug.setYaw(Math.PI, 0.45, 8); T.frames(10);
  }, START_BACK);
  const shot = async name => { if (!out) return; await ev(() => T.draw()); await pg.screenshot({ path: path.join(out, name) }); };
  const covered = () => ev(slack => {
    const box = s => document.querySelector(s).getBoundingClientRect(), p = box('#talkPrompt');
    if (!p.width) return ['the prompt is not shown'];
    const bad = ['#btnRun', '#btnTalk', '#btnSit', '#btnHelp', '#btnMute', '#minimap', '#hintLine', '#hud'].filter(s => {
      const b = box(s); return p.left < b.right - slack && b.left < p.right - slack && p.top < b.bottom - slack && b.top < p.bottom - slack;
    });
    if (p.left < -slack || p.right > innerWidth + slack) bad.push('off the screen');
    return bad;
  }, SLACK);

  const start = await ev(() => T.state());
  console.log(JSON.stringify({ step: 'start', ...start }));
  check(start.away > START_BACK - 1 && start.button !== 'Swing', 'start: ' + JSON.stringify(start));

  // walk: the thumb goes down on the left and pushes up
  await touch('touchStart', 90, 610); await touch('touchMove', 90, 580);
  const walk = await ev(() => { let i = 0; while (i < 100 && document.getElementById('btnSit').textContent !== 'Swing') { T.frames(1); i++; } return { secs: i * 0.05, joy: !document.getElementById('joy').hidden }; });
  await touch('touchEnd');
  await ev(() => T.frames(10));
  let s = await ev(() => T.state());
  console.log(JSON.stringify({ step: 'walked to the swing', ...walk, ...s }));
  check(walk.joy && walk.secs > 0.5 && s.button === 'Swing' && s.enabled && !s.ride && s.prompt === 'Tap Swing', 'walk to the swing: ' + JSON.stringify([walk, s]));
  let bad = await covered();
  check(!bad.length, '"Tap Swing" covers ' + bad.join(' '));
  await shot('beside.png');

  await pg.tap('#btnSit');
  const sw = await ev(() => {
    let lo = 0, hi = 0; T.frames(120);
    for (let i = 0; i < 60; i++) { T.frames(1); lo = Math.min(lo, T.sd.th); hi = Math.max(hi, T.sd.th); }
    return { lo: +lo.toFixed(2), hi: +hi.toFixed(2) };
  });
  s = await ev(() => T.state());
  console.log(JSON.stringify({ step: 'swinging', ...sw, ...s }));
  check(s.ride === 'swing' && s.button === 'Stand' && s.enabled && sw.hi > 0.6 && sw.lo < -0.6, 'swinging: ' + JSON.stringify([sw, s]));
  bad = await covered();
  check(!bad.length, '"' + s.prompt + '" covers ' + bad.join(' '));
  // the camera where the walk left it, behind the player; near the top of the forward arc
  await ev(() => { let i = 0, last = 0; while (i++ < 200) { T.frames(1); if (T.sd.th > 0.55 && T.sd.th < last) break; last = T.sd.th; } });
  await shot('swinging.png');

  await pg.tap('#btnSit');
  await ev(() => { let i = 0; while (T.P.ride && i < 200) { T.frames(1); i++; } T.frames(20); });
  s = await ev(() => T.state());
  console.log(JSON.stringify({ step: 'got off with Stand', ...s }));
  check(!s.ride && s.button === 'Swing' && !(await ev(() => T.sd.taken)), 'getting off: ' + JSON.stringify(s));

  // the longest prompt: talking to someone with a long name
  for (const name of NAMES) {
    await ev(name => { const t = document.getElementById('talkPrompt'); t.hidden = false; t.textContent = 'Tap Talk to talk to ' + name; }, name);
    bad = await covered();
    check(!bad.length, 'the talk prompt for ' + name + ' covers ' + bad.join(' '));
    if (name === NAMES[0]) await shot('talk.png');
  }
});
