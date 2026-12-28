// Faces: does the smile grow when somebody waves at or talks with the player?
//   node tools/tests/faces.js <root> [outdir for screenshots]
// In class time, beside a seated child. The width of each smile is read from the matrix that is drawn (the mouth instance
// at that child's head), 1 = the everyday smile. One child waves (waveUntil), another child stays as they are; then F is
// pressed beside the first child (talkUntil). Also a child too far away for a face.
// Then the surprised "O": at recess the player is "it" and runs into a child of the tag game (the caught child: no smile, a
// round open mouth, back to the smile 2 s later), a basket of the children's game, and a basket of the player's.
// With `outdir`, a close-up of the everyday smile, of the wide one (P.smileForce) and of the surprised one.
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
      T.people.smileForce = force;      // (null: the game's own face; the same moment for both smiles, so only the mouth differs)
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
  // ------------------------------------------------------------ surprised: caught at tag
  await ev(() => {
    const C = T.C; C.debug.setTime(11.5);
    T.P = C.player; T.me = C.people.player();
    const a = T.arena = C.nav.act.arenas[0];
    T.tagKids = () => a.members.filter(m => m.scr && m.scr.type === 'tag');
    for (let i = 0; i < 2400 && T.tagKids().length < 3; i++) C.debug.simulate(0.05, 0.05);
    const k = T.tagKids()[0]; C.debug.teleport(k.x, k.z + (k.z > a.cz ? -2.5 : 2.5), 0); T.frames(2);
    // run at the nearest child, the camera turned so that forward points at them
    T.chase = (n, until) => {
      for (let i = 0; i < n && !until(); i++) {
        const m = T.tagKids().reduce((b, k) => !b || Math.hypot(k.x - T.P.x, k.z - T.P.z) < Math.hypot(b.x - T.P.x, b.z - T.P.z) ? k : b, null);
        if (!m) break;
        C.debug.setYaw(Math.atan2(T.P.x - m.x, T.P.z - m.z), 0.45, 7); T.frames(1);
      }
      return until();
    };
    // the drawn mouth of this person: the smile's width (1 = everyday), the open mouth's width and height in m (before the person's size)
    T.mouth = n => {
      const parts = C.people.parts(), head = parts.head.instanceMatrix.array, o = C.people.list.indexOf(n) * 16;
      const at = m => {
        const a = m.instanceMatrix.array; let best = null, bd = 0.25 * n.s;
        for (let i = 0; i < m.count; i++) { const p = i * 16, d = Math.hypot(a[p + 12] - head[o + 12], a[p + 13] - head[o + 13], a[p + 14] - head[o + 14]); if (d < bd) { bd = d; best = p; } }
        return best === null ? null : [Math.hypot(a[best], a[best + 1], a[best + 2]) / n.s, Math.hypot(a[best + 4], a[best + 5], a[best + 6]) / n.s];
      };
      const sm = at(parts.mouth), op = at(parts.mopen);
      return sm && op && { smile: +sm[0].toFixed(3), w: +(0.038 * op[0]).toFixed(4), h: +(0.030 * op[1]).toFixed(4) };
    };
  });
  const round = m => !!m && m.smile < 0.05 && m.w > 0.035 && m.h > 0.035 && m.w / m.h > 0.85 && m.w / m.h < 1.18;
  const everyday = m => !!m && in_(m.smile, PLAIN) && m.h < 0.001;
  await pg.keyboard.down('ShiftLeft'); await pg.keyboard.down('KeyW');
  const joined = await ev(() => T.chase(400, () => T.C.behavior.playerIt()));
  const caught = await ev(() => {
    const ok = T.chase(600, () => !T.C.behavior.playerIt());
    T.a = T.arena.it; T.frames(4);
    return { ok, m: T.mouth(T.a) };
  });
  await pg.keyboard.up('KeyW'); await pg.keyboard.up('ShiftLeft');
  console.log(JSON.stringify({ step: 'caught at tag', joined, ...caught }));
  check(joined && caught.ok && round(caught.m), 'mouth of the caught child: ' + JSON.stringify({ joined, caught }));
  await shot('oh.png', null);
  const calm = await ev(() => { T.C.debug.teleport(8, 54, 0); T.frames(40); T.C.debug.teleport(T.a.x + 3, T.a.z, 0); T.a.waveUntil = 0; T.a.talkUntil = 0; T.frames(8); return T.mouth(T.a); });
  console.log(JSON.stringify({ step: 'two seconds later', calm }));
  check(everyday(calm), 'mouth 2 s later: ' + JSON.stringify(calm));
  // ------------------------------------------------------------ surprised: a basket, the children's and the player's
  const theirs = await ev(() => {
    const C = T.C; C.debug.setTime(11.5); C.debug.teleport(8, 54, 0);
    const games = C.behavior.hoopGames(), seated = g => g.m.filter(m => m && m.arrived && !m.path && !m.scr);
    let g = null;
    for (let i = 0; i < 6000 && !g; i++) { C.debug.simulate(0.05, 0.05); g = games.find(g => g.ball.st === 'shot' && g.ball.t > 1 && seated(g).length >= 2); }
    if (!g) return null;
    C.debug.teleport(g.rim.x, g.rim.z + 6, 0); T.game = g;
    for (let i = 0; i < 20 && g.ball.st === 'shot'; i++) T.frames(1);
    T.frames(4);
    return seated(g).map(m => T.mouth(m));
  });
  console.log(JSON.stringify({ step: 'the children score', theirs }));
  check(theirs && theirs.length >= 2 && theirs.every(round), 'mouths at the children\u2019s basket: ' + JSON.stringify(theirs));
  const ours = await ev(() => {
    const C = T.C, B = C.behavior, hp = C.layout.courtHoops[0];
    T.frames(40);                                   // (the children's "O" is over)
    const x = hp.x + hp.dir * 4.6, z = hp.z, rx = hp.x + hp.dir * 0.45, n0 = B.goals();
    C.debug.teleport(x, z, 0); B.ballPick(); B.ballThrow(x, z, Math.atan2(rx - x, 0), 0, false);
    for (let i = 0; i < 60 && B.goals() === n0; i++) T.frames(1);
    const now = C.people.clock.now, kids = C.debug.npcs().filter(n => n.kind === 'student' && !n.hidden);
    const near = kids.filter(n => !n.level && Math.hypot(n.x - rx, n.z - z) < 6), far = kids.filter(n => Math.hypot(n.x - rx, n.z - z) > 12);
    const mark = Math.max(...near.map(n => n.ohUntil));
    return { scored: B.goals() - n0, near: near.length, seen: near.filter(n => n.ohUntil > now).length, far: far.filter(n => n.ohUntil === mark).length };      // (mark: set in the frame of this goal; others have their own tag and baskets)
  });
  console.log(JSON.stringify({ step: 'the player scores', ours }));
  check(ours.scored === 1 && ours.seen >= 1 && ours.far === 0, 'who is surprised by the player\u2019s basket: ' + JSON.stringify(ours));
});
