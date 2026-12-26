// A whole swing on a phone (390 px wide, real touch events): walk to the swings with the joystick, tap Swing, swing,
// tap Stand. The prompt above the buttons is also checked: it must not cover a button or the mini-map.
// Then, on two upright phones, with the camera turned to either side: on the swing, the slide and at hopscotch the
// player's figure must stay on the screen and clear of every button.
//
//   node tools/tests/phoneswing.js <root> [outdir for screenshots]
const fs = require('fs'), path = require('path');
const lib = require('./lib');

const START_BACK = 9;        // m the walk starts in front of the swing
const NAMES = ['Ms. Christopherson', 'Alexandria'];      // long names for the "Tap Talk to talk to ..." prompt
const LONG_SIZES = [[844, 390], [932, 430], [667, 375], [568, 320], [390, 844], [360, 640]];      // for the long prompts
const SLACK = 0.5;           // px: rounding
const SIZES = [[390, 844], [360, 640]];       // upright phones for the side views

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

  // from the side: the figure (0.3 m to each side, from the feet to 1.3 m above the seat) against the button boxes
  for (const [w, h] of SIZES) {
    await pg.setViewportSize({ width: w, height: h });
    for (const ride of ['Swing', 'Slide', 'Hop']) for (const yaw of [Math.PI / 2, -Math.PI / 2]) {
      await ev(([ride, yaw]) => {
        const C = T.C, A = C.layout.play;
        const at = ride === 'Swing' ? [T.sd.x, T.sd.z - 2.3] : ride === 'Slide' ? [A.tower.x, A.tower.z - 2.3] : [A.hopscotch[0].x - 0.7, A.hopscotch[0].z];
        C.debug.setTime(10); C.debug.teleport(at[0], at[1], 0); C.debug.setYaw(yaw, 0.45, 7.5); T.frames(20);
      }, [ride, yaw]);
      const label = await ev(() => T.state().button);
      if (label !== ride) { lib.fail(ride + ' at ' + w + 'x' + h + ': the button says ' + label); continue; }
      await pg.tap('#btnSit');
      await ev(() => T.frames(40));        // the camera eases over
      const side = yaw > 0 ? 'left' : 'right';
      if (side === 'left') await shot('side-' + ride.toLowerCase() + '-' + w + '.png');
      const r = await ev(() => {
        const cam = T.C.debug.cameraObj(), V = cam.position.constructor, P = T.P, v = new V(), right = new V();
        const boxes = [...document.querySelectorAll('#touchBtns button')].map(b => b.getBoundingClientRect()).filter(b => b.width);
        let n = 0, hits = 0, off = 0, low = 0;
        for (let i = 0; i < 240 && P.ride; i++) {
          T.frames(1);
          cam.updateMatrixWorld(); right.setFromMatrixColumn(cam.matrixWorld, 0);
          let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
          for (const side of [-0.3, 0.3]) for (const up of [-0.3, 1.3]) {
            v.set(P.x + right.x * side, P.y + up, P.z + right.z * side).project(cam);
            const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight;
            x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
          }
          n++; low = Math.max(low, y1);
          if (boxes.some(b => x0 < b.right && b.left < x1 && y0 < b.bottom && b.top < y1)) hits++;
          if (x0 < 0 || x1 > innerWidth || y0 < 0 || y1 > innerHeight) off++;
        }
        return { frames: n, hits, off, low: Math.round(low), buttonsTop: Math.round(Math.min(...boxes.map(b => b.top))) };
      });
      console.log(JSON.stringify({ step: 'from the side', size: w + 'x' + h, ride, side, ...r }));
      check(r.frames > 20 && !r.hits && !r.off, ride + ' from the ' + side + ' at ' + w + 'x' + h + ': ' + JSON.stringify(r));
    }
  }
  await pg.setViewportSize({ width: 390, height: 844 });
  await ev(() => { T.C.debug.teleport(T.sd.x, T.sd.z - 1, 0); T.frames(10); });

  // the longest prompt: talking to someone with a long name, on phones held either way
  for (const [w, h] of LONG_SIZES) {
    await pg.setViewportSize({ width: w, height: h });
    await ev(() => { T.C.hud.layoutButtons(); T.frames(1); });
    for (const name of NAMES) for (const before of ['Tap Talk to talk to ', 'Swing \u00b7 Talk to ', 'Wait for your turn on the slide \u00b7 Talk to ']) {
      const lines = await ev(text => { const t = document.getElementById('talkPrompt'); t.hidden = false; t.textContent = 'a'; const one = t.offsetHeight; t.textContent = text; return 1 + Math.round((t.offsetHeight - one) / (parseFloat(getComputedStyle(t).fontSize) * 1.15)); }, before + name);
      bad = await covered();
      check(!bad.length && lines <= (w < 390 ? 3 : 2), w + 'x' + h + ': the talk prompt "' + before + name + '" has ' + lines + ' lines and covers ' + (bad.join(' ') || 'nothing'));
      if (name === NAMES[0] && w === 844) await shot(before.startsWith('Wait') ? 'talk-long-side.png' : 'talk-side.png');
    }
  }
  await pg.setViewportSize({ width: 390, height: 844 });
  await ev(() => { T.C.hud.layoutButtons(); T.frames(1); });
  for (const name of NAMES) for (const before of ['Tap Talk to talk to ', 'Swing \u00b7 Talk to ', 'Wait for your turn on the slide \u00b7 Talk to ']) {
    await ev(text => { const t = document.getElementById('talkPrompt'); t.hidden = false; t.textContent = text; }, before + name);
    bad = await covered();
    check(!bad.length, 'the talk prompt "' + before + name + '" covers ' + bad.join(' '));
    if (name === NAMES[0]) await shot(before.startsWith('Wait') ? 'talk-long.png' : 'talk.png');
  }
});
