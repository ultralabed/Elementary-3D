// Hopscotch on a phone (portrait and landscape, real touch events): walk to the start line with the joystick, tap Hop, hop
// the whole grid there and back, then hop again and tap Stop half way. The prompt above the buttons and the Hop / Stop
// button are also checked: the prompt covers no button, box or mini-map, and a finger on the button reaches the button.
// Then at recess, with children in line: walk up, tap Hop, wait for the turn ("Wait your turn"), hop; again, and leave the
// line with Stop while waiting.  Last, the player's ball: walk up to it, tap Pick up, then Throw; carry it
// towards a hoop and, the thumb still on the joystick, tap Shoot: a goal.  And kicking it: walking into it does not; running
// into it (Run tapped, or the joystick pushed all the way) does, and it is picked up again where it stops.  At recess a ball
// thrown beside a child is brought back and picked up again.
//
// Talk is tapped with a second finger, too: the bubble shows and covers no button.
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

// the play hint alone, or (somebody is close by) its short form and then who to talk to
const says = (prompt, alone, short) => prompt === alone || prompt.startsWith(short + ' \u00b7 Talk to ');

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
    check(walk.joy && walk.secs > 0.5 && s.button === 'Hop' && s.enabled && !s.ride && says(s.prompt, 'Tap Hop', 'Hop'), 'walk to the start line: ' + JSON.stringify([walk, s]));
    let bad = await covered();
    check(!bad.length, '"Tap Hop" covers ' + bad.join(' '));
    await shot('beside');

    // the whole grid
    await tapSit();
    await ev(() => { let i = 0; while (i++ < 200) { const k = T.P.ride; if (k && k.r.scr.hop && k.r.scr.hop.k === 3 && k.r.scr.hop.air > 0.8) break; T.frames(1); } });
    s = await ev(() => T.state());
    log({ step: 'hopping', ...s });
    check(s.ride === 'hopscotch' && s.button === 'Stop' && s.enabled && says(s.prompt, 'Tap Stop to stop hopping', 'Stop'), 'hopping: ' + JSON.stringify(s));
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

    // ------------------------------------------------ recess: waiting in the children's line
    const queueUp = async () => {
      await ev(back => {
        T.C.debug.setTime(11.5); T.C.debug.teleport(8, 54, 0);
        const st = T.st = T.C.nav.act.scotch[0];
        let i = 0; while (i++ < 1200 && !(st.q.length >= 2 && st.q[0].scr.hop && st.q[0].scr.hop.k === 1)) T.C.debug.simulate(0.05, 0.05);
        T.C.debug.teleport(T.g.x - back, T.g.z, 0); T.C.debug.setYaw(-Math.PI / 2, 0.55, 6); T.frames(1);
      }, START_BACK);
      await touch('touchStart', p.thumb[0], p.thumb[1]); await touch('touchMove', p.thumb[0], p.thumb[1] - 30);
      await ev(() => { let i = 0; while (i < 100 && document.getElementById('btnSit').textContent !== 'Hop') { T.frames(1); i++; } });
      await touch('touchEnd');
      await ev(() => T.frames(2));
      const at = await ev(() => ({ ...T.state(), line: T.st.q.length }));
      check(at.button === 'Hop' && at.enabled && !at.ride && at.line >= 1, 'recess, walk to the line: ' + JSON.stringify(at));
      await tapSit();
      await ev(() => T.frames(20));
      return ev(() => ({ ...T.state(), line: T.st.q.length, place: T.P.ride ? T.st.q.indexOf(T.P.ride.r) : -1 }));
    };
    let w = await queueUp();
    log({ step: 'waiting in line', ...w });
    check(w.ride === 'hopscotch' && w.button === 'Stop' && w.enabled && says(w.prompt, 'Wait your turn', 'Wait your turn') && w.place >= 1, 'did not wait: ' + JSON.stringify(w));
    bad = await covered();
    check(!bad.length, '"' + w.prompt + '" covers ' + bad.join(' '));
    await shot('waiting');
    const turn = await ev(() => { let i = 0; while (i < 900 && T.P.ride && !T.P.ride.r.scr.hop) { T.frames(1); i++; } T.frames(12); return { secs: i * 0.05 }; });
    s = await ev(() => T.state());
    log({ step: 'own turn', ...turn, ...s });
    check(s.ride === 'hopscotch' && s.button === 'Stop' && says(s.prompt, 'Tap Stop to stop hopping', 'Stop') && s.along > -0.35, 'own turn: ' + JSON.stringify([turn, s]));
    bad = await covered();
    check(!bad.length, '"' + s.prompt + '" covers ' + bad.join(' '));
    await shot('turn');
    const end = await ev(() => { let i = 0, far = 0; while (T.P.ride && i < 400) { T.frames(1); i++; far = Math.max(far, T.P.x - T.g.x); } T.frames(20); return { secs: i * 0.05, far: +far.toFixed(2), inLine: T.st.q.filter(n => n.scr && n.scr.player).length }; });
    s = await ev(() => T.state());
    log({ step: 'turn done', ...end, ...s });
    check(end.far > 3.4 && !s.ride && !end.inLine && s.pose < 0.02 && s.button !== 'Stop', 'end of turn: ' + JSON.stringify([end, s]));

    // Stop while waiting leaves the line
    w = await queueUp();
    check(says(w.prompt, 'Wait your turn', 'Wait your turn') && w.button === 'Stop', 'did not wait the second time: ' + JSON.stringify(w));
    await tapSit();
    await ev(() => T.frames(20));
    s = await ev(() => T.state());
    const after = await ev(() => {
      const me = () => T.st.q.filter(n => n.scr && n.scr.player).length, x = T.P.x, z = T.P.z, seen = new Set();
      for (let i = 0; i < 200; i++) { T.frames(1); const h = T.st.q[0] && T.st.q[0].scr.hop; if (h) seen.add(h); }
      return { inLine: me(), hops: seen.size, moved: +Math.hypot(T.P.x - x, T.P.z - z).toFixed(2) };
    });
    log({ step: 'left the line with Stop', ...s, ...after });
    check(!s.ride && s.button !== 'Stop' && s.pose < 0.02 && !/Wait|hopping/.test(s.prompt) && !after.inLine && after.hops >= 1 && after.moved < 0.01, 'leaving the line: ' + JSON.stringify([s, after]));
    await shot('left');

    // ------------------------------------------------ the ball by the basketball court: walk up, Pick up, Throw
    await ev(back => {
      T.C.debug.setTime(10); const b = T.ball = T.C.behavior.playerBall();
      T.C.debug.teleport(b.x, b.z + back, 0); T.C.debug.setYaw(0, 0.55, 6); T.frames(10);
    }, START_BACK);
    await touch('touchStart', p.thumb[0], p.thumb[1]); await touch('touchMove', p.thumb[0], p.thumb[1] - 30);
    await ev(() => { let i = 0; while (i < 100 && document.getElementById('btnSit').textContent !== 'Pick up') { T.frames(1); i++; } });
    await touch('touchEnd');
    await ev(() => T.frames(10));
    s = await ev(() => T.state());
    log({ step: 'walked to the ball', ...s });
    check(s.button === 'Pick up' && s.enabled && says(s.prompt, 'Tap Pick up', 'Pick up'), 'walk to the ball: ' + JSON.stringify(s));
    bad = await covered();
    check(!bad.length, '"' + s.prompt + '" covers ' + bad.join(' '));
    await tapSit();
    await ev(() => T.frames(10));
    s = await ev(() => T.state());
    const held = await ev(() => T.ball.held);
    log({ step: 'picked up', held, ...s });
    check(held && s.button === 'Throw' && s.enabled && says(s.prompt, 'Tap Throw', 'Throw'), 'Pick up: ' + JSON.stringify([held, s]));
    bad = await covered();
    check(!bad.length, '"' + s.prompt + '" covers ' + bad.join(' '));
    await shot('ball-held');
    await tapSit();
    const thrown = await ev(() => { T.frames(12); return { held: T.ball.held, mov: T.ball.mov, away: +Math.hypot(T.ball.x - T.P.x, T.ball.z - T.P.z).toFixed(2) }; });
    await shot('ball-thrown');
    const rest = await ev(() => { let i = 0; while (T.ball.mov && i < 300) { T.frames(1); i++; } T.frames(10); return { mov: T.ball.mov, away: +Math.hypot(T.ball.x - T.P.x, T.ball.z - T.P.z).toFixed(2) }; });
    log({ step: 'thrown', ...thrown, rest });
    check(!thrown.held && thrown.mov && thrown.away > 1.5 && !rest.mov && rest.away > 5, 'Throw: ' + JSON.stringify([thrown, rest]));

    // ------------------------------------------------ a basket: carry the ball towards a hoop until the button says Shoot, tap it while still walking
    await ev(() => {
      const hp = T.C.layout.courtHoops[0];
      T.C.behavior.ballPick(); T.C.debug.teleport(hp.x + hp.dir * 10, hp.z + 1, 0); T.C.debug.setYaw(Math.PI / 2, 0.45, 6); T.P.heading = -Math.PI / 2; T.frames(10);
    });
    await touch('touchStart', p.thumb[0], p.thumb[1]); await touch('touchMove', p.thumb[0], p.thumb[1] - 30);
    await ev(() => { let i = 0; while (i < 100 && document.getElementById('btnSit').textContent !== 'Shoot') { T.frames(1); i++; } T.frames(8); });
    s = await ev(() => T.state());
    check(s.button === 'Shoot' && s.enabled && says(s.prompt, 'Tap Shoot', 'Shoot'), 'walk towards the hoop: ' + JSON.stringify(s));
    bad = await covered();
    check(!bad.length, '"' + s.prompt + '" covers ' + bad.join(' '));
    // the walking thumb stays down and a second finger taps Shoot
    const at = await ev(() => { const r = document.getElementById('btnSit').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, id: 2 }; });
    const thumb = { x: p.thumb[0], y: p.thumb[1] - 30, id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb, at] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const goal = await ev(() => { const t = document.getElementById('toast'); let i = 0; while (i < 60 && !T.C.behavior.goals()) { T.frames(1); i++; } return { goals: T.C.behavior.goals(), toast: t.hidden ? '' : t.textContent }; });
    log({ step: 'shot', ...goal });
    check(goal.goals === 1 && /Goal!.*Baskets: 1/.test(goal.toast), 'Shoot: ' + JSON.stringify(goal));
    await shot('ball-goal');

    // ------------------------------------------------ Talk with a second finger while the thumb is on the joystick
    const who = await ev(() => {
      T.C.debug.setTime(11.5); T.frames(5);
      for (const n of T.C.debug.npcs()) {
        if (n.hidden || n.cull || n.level || n.path || n.scr || n.kind !== 'student') continue;
        T.C.debug.teleport(n.x + 1.2, n.z, 0); T.C.debug.setYaw(Math.PI / 2, 0.45, 6); T.frames(2);
        if (!document.getElementById('btnTalk').disabled) return true;
      }
      return false;
    });
    check(who, 'nobody to talk to');
    const tk = await ev(() => { const r = document.getElementById('btnTalk').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, id: 2 }; });
    const rest0 = { x: p.thumb[0], y: p.thumb[1], id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [rest0] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [rest0, tk] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const bub = await ev(() => { T.frames(2); const b = document.getElementById('bubble'), r = b.getBoundingClientRect(); return { shown: !b.hidden && b.style.visibility !== 'hidden', text: b.textContent, on: [...document.querySelectorAll('#touchBtns button')].filter(e => { const q = e.getBoundingClientRect(); return q.width && r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom; }).map(e => e.id) }; });
    log({ step: 'Talk with a second finger', ...bub });
    check(bub.shown && bub.text && !bub.on.length, 'Talk with a second finger: ' + JSON.stringify(bub));
    await shot('talk');

    // ------------------------------------------------ kicking the ball by touch: walking into it leaves it; running into it
    // (the Run button, or the joystick pushed all the way) kicks it, and it can be walked up to and picked up again
    for (const way of ['walk', 'run-button', 'full-push']) {
      await ev(() => { T.C.debug.setTime(10); T.C.behavior.ballReset(); const b = T.ball; T.C.debug.teleport(b.x, b.z + 3, 0); T.P.heading = Math.PI; T.C.debug.setYaw(0, 0.55, 6); T.frames(10); });
      const tapRun = async () => {
        const r = await ev(() => { const r = document.getElementById('btnRun').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, e = document.elementFromPoint(x, y); return { x, y, top: !!e && e.id === 'btnRun' }; });
        check(r.top, 'something lies over the Run button');
        await touch('touchStart', r.x, r.y); await touch('touchEnd');
        return ev(() => T.P.runOn);
      };
      if (way === 'run-button') check(await tapRun(), 'Run did not switch on');
      const push = way === 'full-push' ? 70 : 30;      // px: the joystick's full travel is 55
      await touch('touchStart', p.thumb[0], p.thumb[1]); await touch('touchMove', p.thumb[0], p.thumb[1] - push);
      const go = await ev(way => {
        const b = T.ball, x = b.x, z = b.z; let i = 0, run = false;
        while (i < 60 && (way === 'walk' ? T.P.z > z - 1 : !b.mov)) { T.frames(1); i++; run = run || T.P.running; }
        return { run, past: +(z - T.P.z).toFixed(2), mov: b.mov, moved: +Math.hypot(b.x - x, b.z - z).toFixed(2), x, z };
      }, way);
      await touch('touchEnd');
      if (way === 'walk') {
        log({ step: 'walked over the ball', ...go });
        check(!go.run && go.past >= 1 && !go.mov && !go.moved, 'walking kicked the ball: ' + JSON.stringify(go));
        continue;
      }
      await ev(() => T.frames(6));
      await shot('ball-kicked-' + way);
      const rest = await ev(([x, z]) => { const b = T.ball; let i = 0; while (b.mov && i < 300) { T.frames(1); i++; } T.frames(10); return { mov: b.mov, held: b.held, ahead: +(z - b.z).toFixed(2), away: +Math.hypot(b.x - T.P.x, b.z - T.P.z).toFixed(2) }; }, [go.x, go.z]);
      log({ step: 'kicked (' + way + ')', ...go, rest });
      check(go.run && go.mov && !rest.mov && !rest.held && rest.ahead > 3 && rest.away > 2, 'kick by ' + way + ': ' + JSON.stringify([go, rest]));
      if (way === 'run-button') check(!await tapRun(), 'Run did not switch off');
      // walk up to it (the camera turned so that pushing up goes there) and pick it up
      await ev(() => { const b = T.ball; T.C.debug.setYaw(Math.atan2(T.P.x - b.x, T.P.z - b.z), 0.55, 6); T.frames(2); });
      await touch('touchStart', p.thumb[0], p.thumb[1]); await touch('touchMove', p.thumb[0], p.thumb[1] - 30);
      await ev(() => { let i = 0; while (i < 300 && document.getElementById('btnSit').textContent !== 'Pick up') { T.frames(1); i++; } });
      await touch('touchEnd');
      await ev(() => T.frames(6));
      s = await ev(() => T.state());
      check(s.button === 'Pick up' && s.enabled && says(s.prompt, 'Tap Pick up', 'Pick up'), 'walk to the kicked ball (' + way + '): ' + JSON.stringify(s));
      bad = await covered();
      check(!bad.length, '"' + s.prompt + '" covers ' + bad.join(' '));
      await tapSit();
      await ev(() => T.frames(6));
      const got = await ev(() => T.ball.held);
      log({ step: 'picked up the kicked ball (' + way + ')', held: got });
      check(got, 'the kicked ball was not picked up (' + way + ')');
    }

    // ------------------------------------------------ at recess a child brings the ball back: Pick up and Throw it to beside a
    // child at the hoops 8 m off, wait, then walk up and pick it up again, all by touch
    const kid = await ev(() => {
      T.C.debug.setTime(11.5); let kid = null, i = 0;
      const ready = () => T.C.nav.act.hoops[0].m.find(n => n && n.arrived && !n.path && !n.scr);
      while (!(kid = ready()) && i++ < 1200) T.C.debug.simulate(0.05, 0.05);
      if (!kid) return null;
      const x = kid.x, z = kid.z + (kid.z < -51 ? 8 : -8), h = Math.atan2(kid.x - x, kid.z - z), b = T.ball;
      T.C.debug.teleport(x, z, 0); T.P.heading = h; T.C.debug.setYaw(h + Math.PI, 0.55, 6);
      b.x = x + Math.sin(h) * 0.6; b.z = z + Math.cos(h) * 0.6; b.mov = false; T.frames(10);
      return kid.name;
    });
    check(kid, 'recess: no child at the hoops');
    if (kid) {
      await tapSit();
      await ev(() => T.frames(3));
      check(await ev(() => T.ball.held), 'recess: Pick up did not pick the ball up');
      await tapSit();
      const fetch = await ev(() => { let i = 0; while (i++ < 600 && !(T.ball.by && T.ball.by.scr.ph === 'aim')) T.frames(1); T.frames(8); return { secs: i * 0.05, child: T.ball.by && T.ball.by.name }; });
      await shot('ball-child');
      const back = await ev(() => { let i = 0; const b = T.ball; while (i++ < 600 && (b.by || b.mov)) T.frames(1); return { secs: i * 0.05, by: !!b.by, mov: b.mov, away: +Math.hypot(b.x - T.P.x, b.z - T.P.z).toFixed(2) }; });
      log({ step: 'a child brings the ball back', kid, fetch, back });
      check(fetch.child && !back.by && !back.mov && back.away <= 2.5, 'the ball did not come back: ' + JSON.stringify([fetch, back]));
      await ev(() => { const b = T.ball; T.C.debug.setYaw(Math.atan2(T.P.x - b.x, T.P.z - b.z), 0.55, 6); T.frames(2); });
      await touch('touchStart', p.thumb[0], p.thumb[1]); await touch('touchMove', p.thumb[0], p.thumb[1] - 30);
      await ev(() => { let i = 0; while (i < 100 && document.getElementById('btnSit').textContent !== 'Pick up') { T.frames(1); i++; } });
      await touch('touchEnd');
      await ev(() => T.frames(4));
      s = await ev(() => T.state());
      check(s.button === 'Pick up' && s.enabled && says(s.prompt, 'Tap Pick up', 'Pick up'), 'walk to the returned ball: ' + JSON.stringify(s));
      bad = await covered();
      check(!bad.length, '"' + s.prompt + '" covers ' + bad.join(' '));
      await tapSit();
      await ev(() => T.frames(4));
      check(await ev(() => T.ball.held), 'the returned ball was not picked up');
      await ev(() => T.C.behavior.ballReset());
    }
  }
});
