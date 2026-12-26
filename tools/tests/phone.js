// Instructions and layout on a phone (portrait and landscape) and on a desktop: which wording is visible, and that the
// start button, the hint line, the joystick, the buttons, the clock box and the mini-map are on screen and apart.
//
//   node tools/tests/phone.js <root> [outdir]
const fs = require('fs'), path = require('path');
const lib = require('./lib');

const PROFILES = [
  { name: 'phone-portrait', touch: true, context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, thumb: [90, 610] },
  { name: 'phone-landscape', touch: true, context: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }, thumb: [110, 250] },
  { name: 'desktop', touch: false, context: { viewport: { width: 1280, height: 720 } } }
];
const SLACK = 0.5;          // px: rounding

// runs in the page: the boxes of the shown elements among `sels`
function boxes(sels) {
  const out = {};
  sels.forEach(s => {
    const e = document.querySelector(s), r = e && e.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) out[s] = { l: r.left, t: r.top, r: r.right, b: r.bottom };
  });
  return { w: window.innerWidth, h: window.innerHeight, box: out };
}

lib.main(async ({ open, args }) => {
  const outdir = args[0] ? path.resolve(args[0]) : null;
  if (outdir) fs.mkdirSync(outdir, { recursive: true });

  for (const p of PROFILES) {
    const pg = await open(0, { context: p.context, start: false });
    const check = (ok, msg) => { if (!ok) lib.fail(p.name + ': ' + msg); };
    const shot = async name => { if (outdir) await pg.screenshot({ path: path.join(outdir, p.name + '-' + name + '.png') }); };
    const text = sel => pg.evaluate(s => document.querySelector(s).innerText, sel);
    const inside = (m, sel) => {
      const b = m.box[sel];
      check(b, sel + ' is not shown');
      if (b) check(b.l >= -SLACK && b.t >= -SLACK && b.r <= m.w + SLACK && b.b <= m.h + SLACK, sel + ' runs off the screen ' + JSON.stringify(b));
    };
    const wording = (what, t) => {
      if (p.touch) check(/thumb|joystick/i.test(t) && !/WASD|Shift/.test(t), what + ' has no touch wording: ' + t);
      else check(/W ?A ?S ?D/.test(t) && !/thumb|joystick/i.test(t), what + ' has no keyboard wording: ' + t);
    };

    // start card
    await shot('start');
    wording('start card', await text('#overlay .card'));
    const s = await pg.evaluate(boxes, ['#startBtn', '#overlay .card']);
    inside(s, '#startBtn'); inside(s, '#overlay .card');
    const btn = s.box['#startBtn'], card = s.box['#overlay .card'];
    if (btn && card) check(btn.t >= card.t && btn.b <= card.b, 'the start button is scrolled out of the card');

    if (p.touch) {
      const peek = await pg.evaluate(() => ['#btnRun', '#btnTalk', '#btnSit', '#btnHelp', '#btnMute', '#minimap'].filter(x => getComputedStyle(document.querySelector(x)).visibility !== 'hidden' && document.querySelector(x).offsetParent !== null));
      check(!peek.length, 'shown behind the start card: ' + peek.join(' '));
    }

    // in the game
    await pg.evaluate(() => { document.querySelector('#startBtn').click(); window.__frame(); window.__frame(); });
    if (p.touch) {
      await pg.evaluate(([x, y]) => {
        document.querySelector('#scene').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 11, clientX: x, clientY: y, bubbles: true }));
      }, p.thumb);
    }
    await pg.evaluate(() => { window.__frame(); window.CAMPUS.hud.layoutButtons(); });
    wording('hint line', await text('#hintLine'));
    const hint = await pg.evaluate(() => document.querySelector('#mapHint').textContent);
    check(p.touch ? /^Tap/.test(hint) : /^M:/.test(hint), 'map hint: ' + hint);
    const sels = ['#hud', '#minimap', '#hintLine', '#credit', '#btnMute'].concat(p.touch ? ['#joy', '#btnRun', '#btnTalk', '#btnSit', '#btnHelp'] : []);
    const m = await pg.evaluate(boxes, sels);
    sels.forEach(sel => inside(m, sel));
    const names = Object.keys(m.box);
    names.forEach((a, i) => names.slice(i + 1).forEach(b => {
      const A = m.box[a], B = m.box[b];
      check(!(A.l < B.r - SLACK && B.l < A.r - SLACK && A.t < B.b - SLACK && B.t < A.b - SLACK), a + ' and ' + b + ' overlap');
    }));
    await shot('game');

    // the line beside the clock, in class, at recess and just before lunch: the right words, two lines at most, on screen
    // and clear of the map and the buttons
    for (const [name, t, say] of [['class', 570, 'Now: Class \u00b7 Next: Lunch & Recess 11:00'], ['recess', 690, 'Now: Lunch & Recess \u00b7 Next: Class 1:35'],
      ['before-lunch', 659, 'Now: Class \u00b7 Next: Lunch & Recess 11:00'], ['after-school', 932, 'Now: After school']]) {
      await pg.evaluate(t => { window.CAMPUS.debug.setTime(t / 60); window.__frame(); window.__frame(); window.CAMPUS.hud.layoutButtons(); }, t);
      const got = (await text('#period')).replace(/\s+/g, ' ').trim();
      check(got === say, name + ': the clock box says "' + got + '", wanted "' + say + '"');
      const lines = await pg.evaluate(() => new Set([].map.call(document.querySelectorAll('#period span'), s => Math.round(s.getBoundingClientRect().top))).size);
      check(lines <= 2, name + ': ' + lines + ' lines');
      const d = await pg.evaluate(boxes, sels);
      inside(d, '#hud');
      const A = d.box['#hud'];
      Object.keys(d.box).filter(k => k !== '#hud').forEach(k => {
        const B = d.box[k];
        check(!(A.l < B.r - SLACK && B.l < A.r - SLACK && A.t < B.b - SLACK && B.t < A.b - SLACK), name + ': the clock box covers ' + k);
      });
      console.log(JSON.stringify({ profile: p.name, at: name, line: got, lines, hud: A }));
      await shot(name);
    }

    // the Run button, tapped while the left thumb holds the joystick part of the way
    if (p.touch) {
      const push = (type, x, y, id) => pg.evaluate(([type, x, y, id]) => {
        document.querySelector('#scene').dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: id, clientX: x, clientY: y, bubbles: true }));
      }, [type, x, y, id]);
      const walk = () => pg.evaluate(() => {
        const P = window.CAMPUS.player; P.teleport(8, 54); P.yaw = 0;
        for (let i = 0; i < 10; i++) window.__frame();
        return { dist: Math.hypot(P.x - 8, P.z - 54), running: P.running, pressed: document.querySelector('#btnRun').getAttribute('aria-pressed') };
      });
      await push('pointermove', p.thumb[0], p.thumb[1] - 30, 11);
      const slow = await walk();
      await pg.tap('#btnRun');
      const fast = await walk();
      await shot('run');
      await pg.tap('#btnRun');
      const again = await walk();
      await push('pointermove', p.thumb[0], p.thumb[1], 11);
      check(slow.dist > 0.5 && !slow.running && slow.pressed === 'false', 'walking: ' + JSON.stringify(slow));
      check(fast.dist > slow.dist * 1.8 && fast.running && fast.pressed === 'true', 'Run button on: ' + JSON.stringify([slow, fast]));
      check(again.dist < slow.dist * 1.2 && !again.running && again.pressed === 'false', 'Run button off again: ' + JSON.stringify(again));
      console.log(JSON.stringify({ profile: p.name, walk: slow.dist, run: fast.dist }));
    }

    // help panel
    await pg.evaluate(touch => {
      if (touch) {
        document.querySelector('#scene').dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 11, bubbles: true }));
        document.querySelector('#btnHelp').click();
      } else window.CAMPUS.hud.toggleHelp(true);
      window.__frame();
    }, p.touch);
    const help = await text('#help');
    if (p.touch) check(/Run button/.test(help) && /thumb/.test(help) && /With a keyboard/.test(help) && /W A S D/.test(help) && help.indexOf('thumb') < help.indexOf('W A S D'), 'help panel: ' + help);
    else check(/W A S D/.test(help) && !/thumb|joystick|With a keyboard/i.test(help), 'help panel: ' + help);
    const h = await pg.evaluate(boxes, ['#help']);
    inside(h, '#help');
    await shot('help');
    console.log(JSON.stringify({ profile: p.name, boxes: m.box }));
  }
});
