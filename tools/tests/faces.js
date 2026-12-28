// Faces: does the smile grow when somebody waves at or talks with the player?
//   node tools/tests/faces.js <root> [outdir for screenshots]
// In class time, beside a seated child. The width of each smile is read from the matrix that is drawn (the mouth instance
// at that child's head), 1 = the everyday smile. One child waves (waveUntil), another child stays as they are; then F is
// pressed beside the first child (talkUntil). Also a child too far away for a face.
// With `outdir`, a close-up of the everyday smile and of the wide one (P.smileForce).
// Exit code 1 when a check below does not hold.
const lib = require('./lib');
const path = require('path'), fs = require('fs');

const PLAIN = [0.99, 1.01], WIDE = [1.3, 1.5];

lib.main(async ({ open, args }) => {
  const out = args[0] ? path.resolve(args[0]) : null, pg = await open(0);
  if (out) fs.mkdirSync(out, { recursive: true });
  await pg.setViewportSize({ width: 1280, height: 720 });
  const ev = (f, a) => pg.evaluate(f, a);
  const check = (ok, msg) => { if (!ok) lib.fail(msg); };
  const found = await ev(() => {
    const C = CAMPUS, r = C.debug.rendererObj(), real = r.render.bind(r);
    const T = window.T = { C, people: C.people, real };
    r.render = () => {};
    T.frames = n => { for (let i = 0; i < n; i++) window.__frame(); };
    // the drawn width of this person's smile (null: no face is drawn for them)
    T.width = n => {
      const m = C.people.parts().mouth, a = m.instanceMatrix.array;
      let best = null, bd = 0.2;
      for (let i = 0; i < m.count; i++) {
        const o = i * 16, d = Math.hypot(a[o + 12] - n.x - n.rox, a[o + 14] - n.z - n.roz);
        if (d < bd && Math.abs(a[o + 13] - n.y - 0.84 * n.s) < 0.15) { bd = d; best = o; }
      }
      return best === null ? null : +(Math.hypot(a[best], a[best + 1], a[best + 2]) / n.s).toFixed(3);
    };
    C.debug.setTime(9.5); T.frames(100);
    const kids = C.debug.npcs().filter(n => n.kind === 'student' && !n.hidden && n.act === 'class' && n.level === 0 && n.sit > 0.95 && !n.path);
    for (const k of kids) {
      for (let j = 0; j < 16 * 3; j++) {
        const h = k.h + j * Math.PI / 8, far = 1 + (j >> 4) * 0.3;
        C.debug.teleport(k.x + Math.sin(h) * far, k.z + Math.cos(h) * far, 0);
        if (Math.hypot(C.player.x - k.x, C.player.z - k.z) < 0.8) continue;      // (pushed back by a wall or a desk: the close-up would be taken from inside the child)
        if (C.people.nearestTo(C.player.x, C.player.z, 3.2, 0) !== k) continue;
        T.a = k;
        T.b = kids.find(n => n !== k && Math.hypot(n.x - k.x, n.z - k.z) < 3);
        C.debug.setYaw(Math.atan2(Math.sin(h), Math.cos(h)), 0.25, 2); T.frames(5);
        T.far = C.debug.npcs().find(n => !n.hidden && Math.hypot(n.x - k.x, n.z - k.z) > 40);
        return !!(T.b && T.far);
      }
    }
    return false;
  });
  check(found, 'no child in class to stand beside');
  if (!found) return;
  const read = () => ev(() => ({ a: T.width(T.a), b: T.width(T.b) }));
  const in_ = (v, r) => v !== null && v >= r[0] && v <= r[1];

  // the close-up: the picture's camera is moved in front of the child's face (the game's own view is from behind the player)
  const shot = async (name, force) => {
    if (!out) return;
    await ev(force => {
      T.people.smileForce = force;      // (the same moment both times, so only the mouth differs)
      const r = T.C.debug.rendererObj(), n = T.a, a = (n.rhOn ? n.rh : n.h) + n.hy, y = n.y + 0.8 * n.s;
      r.render = (sc, cam) => {
        cam.position.set(n.x + n.rox + Math.sin(a) * 1.3, y + 0.1, n.z + n.roz + Math.cos(a) * 1.3);
        cam.lookAt(n.x + n.rox, y, n.z + n.roz); cam.updateMatrixWorld(); T.real(sc, cam);
      };
      window.__frame(); r.render = () => {}; T.people.smileForce = null;
    }, force);
    await pg.screenshot({ path: path.join(out, name), clip: { x: 500, y: 250, width: 280, height: 220 } });
  };
  const before = await read();
  await shot('smile_plain.png', 0);
  await shot('smile_wide.png', 1);
  // a wave: half way after 0.1 s, wide after 0.3 s, back once it is over
  await ev(() => { T.a.waveUntil = T.people.clock.now + 1.6; T.frames(2); });
  const growing = await read();
  await ev(() => T.frames(6));
  const waving = await read();
  await ev(() => T.frames(40));
  const after = await read();
  console.log(JSON.stringify({ step: 'wave', before, growing, waving, after }));
  check(in_(before.a, PLAIN) && in_(before.b, PLAIN), 'smiles before the wave: ' + JSON.stringify(before));
  check(growing.a > PLAIN[1] && growing.a < WIDE[0], 'the smile does not grow gradually: ' + growing.a);
  check(in_(waving.a, WIDE) && in_(waving.b, PLAIN), 'smiles during the wave: ' + JSON.stringify(waving));
  check(in_(after.a, PLAIN), 'smile after the wave: ' + after.a);
  // talking with the player (F), then the bubble time runs out
  await pg.keyboard.press('KeyF');
  await ev(() => T.frames(8));
  const talking = await read();
  const said = await ev(() => T.a.talkUntil > T.people.clock.now);
  await ev(() => T.frames(80));
  const done = await read();
  console.log(JSON.stringify({ step: 'talk', said, talking, done }));
  check(said && in_(talking.a, WIDE) && in_(talking.b, PLAIN), 'smiles while talking: ' + JSON.stringify({ said, talking }));
  check(in_(done.a, PLAIN), 'smile after talking: ' + done.a);
  // too far away: no face is drawn
  const far = await ev(() => { T.far.waveUntil = T.people.clock.now + 1.6; T.frames(8); return T.width(T.far); });
  console.log(JSON.stringify({ step: 'far', far }));
  check(far === null, 'a face is drawn for somebody 40 m away: ' + far);
});
