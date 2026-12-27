// Lunch on a phone (portrait and landscape, real touch events), in one go: walk to the serving counter with the joystick,
// tap Get lunch with a second finger (the thumb still pushing), carry the tray to a free place, tap Sit the same way (the
// player stays seated although the thumb has not let go yet), eat until "Yum! All done", tap Stand.  Portrait also: in a
// lesson, walk from the classroom door to the spare chair at the back, tap Sit, the teacher nods.  The prompt covers no
// button, box or mini-map, nothing lies over the button, and the words that pop up are clear of the clock box and buttons.
//
//   node tools/tests/phonelunch.js <root> [outdir for screenshots]
const fs = require('fs'), path = require('path');
const lib = require('./lib');

const PROFILES = [
  { name: 'portrait', viewport: { width: 390, height: 844 }, thumb: [90, 610] },
  { name: 'landscape', viewport: { width: 844, height: 390 }, thumb: [110, 250] }
];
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
    const log = o => console.log(JSON.stringify({ profile: p.name, ...o }));
    const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const thumb = { x: p.thumb[0], y: p.thumb[1] - 30, id: 1 };
    const push = async () => { await send('touchStart', [{ x: p.thumb[0], y: p.thumb[1], id: 1 }]); await send('touchMove', [thumb]); };
    const lift = () => send('touchEnd', []);
    // the middle of the action button (nothing else in the page may take the tap)
    const button = async () => {
      const b = await ev(() => { const r = document.getElementById('btnSit').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, e = document.elementFromPoint(x, y); return { x, y, top: !!e && e.id === 'btnSit' }; });
      check(b.top, 'something lies over the action button');
      return { x: b.x, y: b.y, id: 2 };
    };
    const tap = async () => { const b = await button(); await send('touchStart', [b]); await lift(); };
    // a second finger on the button while the thumb stays on the joystick
    const secondTap = async () => { const b = await button(); await send('touchStart', [thumb, b]); await send('touchEnd', [b]); };

    await ev(() => {
      const C = CAMPUS, r = C.debug.rendererObj(), real = r.render.bind(r);
      r.render = () => {};
      const T = window.T = { C, P: C.player, me: C.people.player() };
      T.draw = () => { r.render = real; window.__frame(); r.render = () => {}; };
      T.frames = n => { for (let i = 0; i < n; i++) window.__frame(); };
      T.state = () => {
        const b = document.getElementById('btnSit'), t = document.getElementById('talkPrompt'), s = document.getElementById('toast');
        return { button: b.textContent, enabled: !b.disabled, prompt: t.hidden ? '' : t.textContent, toast: s.hidden ? '' : s.textContent, tray: T.P.tray, prop: T.me.prop, seated: !!T.P.seat && T.me.sit > 0.99, at: [+T.P.x.toFixed(1), +T.P.z.toFixed(1)] };
      };
      // frames with the camera turned so that pushing the joystick up goes to (x, z), until there or done()
      T.walk = (x, z, done) => {
        let i = 0;
        while (i < 300 && !done() && Math.hypot(T.P.x - x, T.P.z - z) > 0.25) { T.C.debug.setYaw(Math.atan2(T.P.x - x, T.P.z - z), 0.55, 6); T.frames(1); i++; }
        return +(i * 0.05).toFixed(2);
      };
    });
    const shot = async name => { if (!out) return; await ev(() => T.draw()); await pg.screenshot({ path: path.join(out, p.name + '-' + name + '.png') }); };
    // what the prompt and the popped-up words lie on
    const covered = id => ev(([id, slack]) => {
      const box = s => document.querySelector(s).getBoundingClientRect(), a = box(id);
      if (!a.width) return [id + ' is not shown'];
      const bad = ['#btnRun', '#btnTalk', '#btnSit', '#btnHelp', '#btnMute', '#minimap', '#hintLine', '#hud', '#talkPrompt', '#toast'].filter(s => {
        const b = box(s); return s !== id && b.width && a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack;
      });
      if (a.left < -slack || a.right > innerWidth + slack || a.top < -slack || a.bottom > innerHeight + slack) bad.push('off the screen');
      return bad;
    }, [id, SLACK]);
    const clear = async (id, what) => { const bad = await covered(id); check(!bad.length, what + ' covers ' + bad.join(' ')); };
    // the action button against the other buttons, the mini-map and the boxes
    const apart = async what => {
      const bad = await ev(slack => {
        const a = document.getElementById('btnSit').getBoundingClientRect();
        return ['#btnRun', '#btnTalk', '#btnHelp', '#btnMute', '#minimap', '#hud'].filter(s => { const b = document.querySelector(s).getBoundingClientRect(); return a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack; });
      }, SLACK);
      check(!bad.length, what + ': the button lies on ' + bad.join(' '));
    };

    // ------------------------------------------------ walk to the counter at lunch time
    await ev(() => { T.C.debug.setTime(11.3); T.C.debug.teleport(1.4, 13.2, 0); T.C.debug.setYaw(Math.PI, 0.55, 6); T.frames(10); });
    let s = await ev(() => T.state());
    check(s.button !== 'Get lunch' && !s.tray, 'start: ' + JSON.stringify(s));
    await push();
    let secs = await ev(() => T.walk(1.4, 19, () => document.getElementById('btnSit').textContent === 'Get lunch'));
    s = await ev(() => T.state());
    log({ step: 'walked to the counter', secs, ...s });
    check(secs > 0.3 && s.button === 'Get lunch' && s.enabled && says(s.prompt, 'Tap Get lunch', 'Get lunch'), 'walk to the counter: ' + JSON.stringify(s));
    await clear('#talkPrompt', '"' + s.prompt + '"');
    await apart('Get lunch');
    await secondTap();
    await ev(() => T.frames(2));
    s = await ev(() => T.state());
    log({ step: 'got a tray with a second finger', ...s });
    check(s.tray && s.prop === 1 && /your lunch/.test(s.toast), 'no tray: ' + JSON.stringify(s));
    await clear('#toast', '"' + s.toast + '"');
    await ev(() => T.C.debug.setYaw(T.P.heading - 0.9, 0.5, 3.5));      // from in front, to see the tray in the hands
    await shot('lunch-tray');

    // ------------------------------------------------ carry it to a free place (one no child is given), the thumb still down
    const seat = await ev(() => { const l = T.C.nav.spots.lunch, sp = T.seat = l[l.length - 1]; return { x: sp.x, z: sp.z, back: sp.z - Math.cos(sp.h) * 0.8 }; });
    secs = await ev(q => T.walk(1.4, q.back, () => false), seat);
    secs += await ev(q => T.walk(q.x, q.back, () => false), seat);
    // the last step towards the table, until the button offers the chair
    secs += await ev(q => T.walk(q.x, (q.z + q.back) / 2, () => false), seat);
    s = await ev(() => T.state());
    log({ step: 'carried the tray to a free place', secs: +secs.toFixed(2), ...s });
    check(s.tray && s.prop === 1 && s.button === 'Sit' && s.enabled && says(s.prompt, 'Tap Sit', 'Sit'), 'walk to a place: ' + JSON.stringify(s));
    await clear('#talkPrompt', '"' + s.prompt + '"');
    await apart('Sit with a tray');
    await secondTap();
    await ev(() => T.frames(16));      // the thumb has not let go yet
    check(await ev(() => !document.getElementById('joy').hidden), 'the thumb is no longer on the joystick');
    s = await ev(() => T.state());
    log({ step: 'sat down with a second finger', ...s });
    check(s.seated && s.tray && s.button === 'Stand' && says(s.prompt, 'Tap Stand to stand up', 'Stand'), 'Sit while walking: ' + JSON.stringify(s));
    await lift();
    await clear('#talkPrompt', '"' + s.prompt + '"');

    // ------------------------------------------------ eat
    const arm = await ev(() => { let lo = 9, hi = -9; for (let i = 0; i < 110; i++) { T.frames(1); lo = Math.min(lo, T.me.aR); hi = Math.max(hi, T.me.aR); } return { lo: +lo.toFixed(2), hi: +hi.toFixed(2) }; });
    s = await ev(() => T.state());
    log({ step: 'eating', ...arm, ...s });
    check(s.seated && s.tray && s.prop === 1 && arm.lo < -1.9 && arm.hi > -0.8, 'not eating: ' + JSON.stringify([s, arm]));
    await ev(() => { T.C.debug.setYaw(T.P.heading + 1.7, 0.6, 3.5); T.frames(30); });
    await shot('lunch-eat');
    const ate = await ev(() => { let i = 0; while (i < 500 && T.P.tray) { T.frames(1); i++; } T.frames(4); return { secs: +(i * 0.05).toFixed(2) }; });
    s = await ev(() => T.state());
    log({ step: 'all eaten', ...ate, ...s });
    check(!s.tray && !s.prop && s.seated && s.toast === 'Yum! All done', 'meal end: ' + JSON.stringify(s));
    await clear('#toast', '"' + s.toast + '"');
    await shot('lunch-done');

    // ------------------------------------------------ Stand
    check(s.button === 'Stand' && s.enabled, 'no Stand: ' + JSON.stringify(s));
    await tap();
    await ev(() => T.frames(16));
    s = await ev(() => T.state());
    log({ step: 'stood up', ...s });
    check(!s.seated && !s.tray && s.button !== 'Stand', 'Stand: ' + JSON.stringify(s));

    // the thumb let go and pushed again stands the player up, as before
    await ev(() => T.frames(10));
    await push(); await ev(() => T.frames(2));
    await secondTap(); await ev(() => T.frames(16));
    const before = await ev(() => T.state());
    await lift(); await ev(() => T.frames(2));
    await push(); await ev(() => T.frames(16));
    s = await ev(() => T.state());
    await lift();
    log({ step: 'sat again, then pushed the joystick anew', seated: before.seated, after: s.seated });
    check(before.seated && !s.seated, 'the joystick did not stand the player up: ' + JSON.stringify([before, s]));

    // ------------------------------------------------ portrait only: a lesson, walk to the yellow chair at the back, Sit, the teacher nods
    if (p.name !== 'portrait') continue;
    const room = await ev(() => {
      T.C.debug.setTime(8.6); T.frames(20);
      const L = T.C.layout, c = T.cl = L.classes.find(c => { const t = c.teacher, r = L.roomAt(t.x, t.z, c.room.level); return c.students[0].act === 'class' && !t.hidden && t.ctx === 'home' && r && r.id === c.room.id; });
      if (!c) return null;
      const cl = c.room.cl, v = cl.visitor, h = cl.heading;
      T.chair = v; T.C.debug.teleport(cl.door.x, cl.door.z, c.room.level); T.P.heading = h; T.C.debug.setYaw(h + Math.PI, 0.55, 6); T.frames(20);
      return { x: v.x + Math.sin(h) * 0.8, z: v.z + Math.cos(h) * 0.8 };      // in front of the chair
    });
    check(!!room, 'no class at a lesson');
    if (!room) continue;
    s = await ev(() => T.state());
    check(!s.seated && !(s.button === 'Sit' && s.enabled), 'at the classroom door: ' + JSON.stringify(s));
    await push();
    secs = await ev(q => T.walk(q.x, q.z, () => false), room);
    s = await ev(() => T.state());
    log({ step: 'walked to the chair at the back of a classroom', secs, ...s });
    check(secs > 0.5 && s.button === 'Sit' && s.enabled && says(s.prompt, 'Tap Sit', 'Sit'), 'walk to the chair: ' + JSON.stringify(s));
    await clear('#talkPrompt', '"' + s.prompt + '"');
    await apart('Sit in a classroom');
    await secondTap(); await ev(() => T.frames(2)); await lift();
    // how often the teacher's head went down, and how far it was from looking at the player at the deepest
    const nod = await ev(() => {
      const t = T.cl.teacher; let nods = 0, down = false, deep = 0, off = 9, i;
      for (i = 0; i < 240; i++) {
        T.frames(1);
        if (t.hp > 0.2) {
          if (!down) nods++; down = true;
          if (t.hp > deep) { deep = t.hp; const a = Math.atan2(T.P.x - t.x, T.P.z - t.z) - (t.rhOn ? t.rh : t.h) - t.hy; off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); }
        } else if (t.hp < 0.1) down = false;
        if (nods && !down) break;
      }
      return { nods, deep: +deep.toFixed(2), off: +off.toFixed(2), onChair: Math.hypot(T.P.x - T.chair.x, T.P.z - T.chair.z) < 0.05 };
    });
    s = await ev(() => T.state());
    log({ step: 'sat down in a lesson', ...nod, ...s });
    check(s.seated && nod.onChair && s.button === 'Stand' && nod.nods === 1 && nod.deep > 0.25 && nod.off < 0.4 && /nods at you/.test(s.toast), 'no nod at the player: ' + JSON.stringify([nod, s]));
    await clear('#toast', '"' + s.toast + '"');
    await clear('#talkPrompt', '"' + s.prompt + '"');
    await ev(() => { const t = T.cl.teacher; T.C.debug.setYaw(Math.atan2(t.x - T.P.x, t.z - T.P.z) + Math.PI + 0.2, 0.3, 3); T.frames(2); });
    await shot('class-nod');
  }
});
