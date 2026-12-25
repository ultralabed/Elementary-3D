// Talking to people (key F): the speech bubble and what is said.
//   node tools/tests/talk.js <root> [outdir for screenshots]
// Quiet playground class time and recess: F 20 times beside one person, then taking turns between two people of the same
// kind. Every time the bubble shows; no line is the one heard just before, and nobody repeats their own last line.
// Exit code 1 when a check below does not hold.
const lib = require('./lib');
const path = require('path'), fs = require('fs');

const TIMES = 20;

lib.main(async ({ open, args }) => {
  const out = args[0] ? path.resolve(args[0]) : null, pg = await open(0);
  if (out) fs.mkdirSync(out, { recursive: true });
  await pg.setViewportSize({ width: 1280, height: 720 });
  await pg.evaluate(() => {
    const C = CAMPUS, r = C.debug.rendererObj(), real = r.render.bind(r);
    r.render = () => {};
    const T = window.T = { C, P: C.player, people: C.people };
    T.draw = () => { r.render = real; window.__frame(); r.render = () => {}; };
    T.frames = n => { for (let i = 0; i < n; i++) window.__frame(); };
    // stand in front of one person so that they are the nearest one; false when somebody else is always nearer
    T.beside = n => {
      for (let k = 0; k < 16; k++) {
        const a = n.h + k * Math.PI / 8;
        C.debug.teleport(n.x + Math.sin(a) * 0.8, n.z + Math.cos(a) * 0.8, n.level);
        if (T.people.nearestTo(T.P.x, T.P.z, 3.2, T.P.level) === n) return true;
      }
      return false;
    };
    T.pick = kind => {
      const a = C.debug.npcs().filter(n => !n.hidden && !n.cull && n.kind === kind && !n.path && !n.scr);
      return a.find(n => T.beside(n));
    };
  });
  const ev = (f, a) => pg.evaluate(f, a);
  const check = (ok, msg) => { if (!ok) lib.fail(msg); };
  // press F beside T.who[i]; what the bubble says and who said it
  const say = async i => {
    const at = await ev(i => T.beside(T.who[i]), i);
    await pg.keyboard.press('KeyF');
    return ev(([i, at]) => {
      T.frames(2);
      const b = document.getElementById('bubble'), r = b.getBoundingClientRect(), n = T.who[i];
      const seen = !b.hidden && b.style.visibility !== 'hidden' && r.width > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
      return { at, seen, text: b.textContent, own: n.lastSpeech === b.textContent };
    }, [i, at]);
  };

  for (const [clock, kind] of [[10, 'student'], [11.5, 'student'], [10, 'staff']]) {
    for (const two of [false, true]) {
      const found = await ev(([clock, kind, two]) => {
        T.C.debug.setTime(clock); T.frames(5);
        const a = T.C.debug.npcs().filter(n => !n.hidden && !n.cull && !n.path && !n.scr && (kind === 'student' ? n.kind === 'student' : n.kind !== 'student' && n.role === 'Teacher'));
        T.who = [a.find(n => T.beside(n))];
        if (two) T.who.push(a.find(n => n !== T.who[0] && n.act === (T.who[0] && T.who[0].act) && T.beside(n)));
        T.C.debug.setYaw(0, 0.3, 4);
        return T.who.every(Boolean);
      }, [clock, kind, two]);
      const label = kind + ' at ' + clock + (two ? ', two people' : ', one person');
      check(found, 'nobody to talk to: ' + label);
      if (!found) continue;
      const lines = [], mine = [[], []];
      let hidden = 0, elsewhere = 0;
      for (let k = 0; k < TIMES; k++) {
        const i = two ? k % 2 : 0, r = await say(i);
        if (!r.seen) hidden++;
        if (!r.at || !r.own) elsewhere++;
        lines.push(r.text); mine[i].push(r.text);
      }
      const same = a => a.filter((t, k) => k && t === a[k - 1]).length;
      const res = { who: label, hidden, elsewhere, heardTwice: same(lines), saidTwice: same(mine[0]) + same(mine[1]), different: new Set(lines).size };
      console.log(JSON.stringify(res));
      check(!hidden && !elsewhere && !res.heardTwice && !res.saidTwice && res.different >= 2, 'talking: ' + JSON.stringify(res));
    }
  }
  if (out) {
    await ev(() => { T.C.debug.setTime(11.5); T.frames(5); T.who = [T.pick('student')]; const n = T.who[0]; T.beside(n); T.C.debug.setYaw(Math.atan2(n.x - T.P.x, n.z - T.P.z) + 0.6, 0.25, 3.5); T.frames(10); });
    await pg.keyboard.press('KeyF');
    await ev(() => { T.draw(); });
    await pg.screenshot({ path: path.join(out, 'bubble.png') });
  }
});
