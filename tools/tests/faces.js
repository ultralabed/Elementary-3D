// Faces: does the smile grow when somebody waves at or talks with the player?
//   node tools/tests/faces.js <root> [outdir for screenshots] [--phone]
// --phone: the same checks as a touch phone (390 x 844, as tools/check.js), so with the phone picture's coarser mouths.
// In class time, beside a seated child. The width of each smile is read from the matrix that is drawn (the mouth instance
// at that child's head), 1 = the everyday smile. One child waves (waveUntil), another child stays as they are; then F is
// pressed beside the first child (talkUntil). Also a child too far away for a face, and that far people who sit still are not
// written again when they wave, are surprised or chew.
// Then the surprised "O": at recess the player is "it" and runs into a child of the tag game (the caught child: no smile, a
// round open mouth, back to the smile 2 s later), a basket of the children's game, and a basket of the player's.
// Then chewing, at lunch: a child who eats (the mouth opens and shuts after the hand has been there, never as wide as in
// talking; not while talking or surprised), one who waits in the line and one who sits without a tray (shut), two who sit
// together (not at the same moments), and the player who eats a tray at a table.
// With `outdir`, a close-up of the everyday smile, of the wide one (P.smileForce), of the surprised one and of chewing.
// Exit code 1 when a check below does not hold.
const lib = require('./lib');
const path = require('path'), fs = require('fs');

const PLAIN = [0.99, 1.01], WIDE = [1.3, 1.5];
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

lib.main(async ({ open, args }) => {
  const phone = args.includes('--phone'), dir = args.find(a => !a.startsWith('--'));
  const out = dir ? path.resolve(dir) : null, pg = await open(0, phone ? { context: PHONE } : {});
  if (out) fs.mkdirSync(out, { recursive: true });
  if (!phone) await pg.setViewportSize({ width: 1280, height: 720 });
  const size = pg.viewportSize();
  const ev = (f, a) => pg.evaluate(f, a);
  const check = (ok, msg) => { if (!ok) lib.fail(msg); };
  check(await ev(() => !!CAMPUS.lite) === phone, 'the phone picture is ' + (phone ? 'off' : 'on'));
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
  const shot = async (name, force, dist = 1.3) => {
    if (!out) return;
    await ev(([force, dist]) => {
      T.people.smileForce = force;      // (null: the game's own face; the same moment for both smiles, so only the mouth differs)
      const r = T.C.debug.rendererObj(), n = T.a, a = (n.rhOn ? n.rh : n.h) + n.hy, y = n.y + 0.8 * n.s;
      r.render = (sc, cam) => {
        cam.position.set(n.x + n.rox + Math.sin(a) * dist, y + 0.1, n.z + n.roz + Math.cos(a) * dist);
        cam.lookAt(n.x + n.rox, y, n.z + n.roz); cam.updateMatrixWorld(); T.real(sc, cam);
      };
      window.__frame(); r.render = () => {}; T.people.smileForce = null;
    }, [force, dist]);
    await pg.screenshot({ path: path.join(out, name), clip: { x: size.width / 2 - 140, y: size.height / 2 - 110, width: 280, height: 220 } });      // (the child is in the middle)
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
  // far away the three faces cost nothing: somebody who sits still is not written again because of them
  const rewrites = await ev(() => {
    const still = T.C.debug.npcs().filter(n => !n.hidden && n.sit > 0.95 && !n.path && Math.hypot(n.x - T.a.x, n.z - T.a.z) > 40);
    const written = (list, before) => { const w = new Set(); for (let i = 0; i < 16; i++) { list.forEach(before); T.frames(1); list.forEach(n => { if (n.wr !== false) w.add(n); }); } return w; };
    T.frames(40);
    const own = written(still, () => {}), quiet = still.filter(n => !own.has(n));      // (those that nothing else moves)
    const faced = written(quiet, n => { const t = T.people.clock.now; n.waveUntil = n.ohUntil = t + 1; n.chew = 0.5; });
    quiet.forEach(n => { n.waveUntil = n.ohUntil = n.chew = 0; });
    return { quiet: quiet.length, rewritten: faced.size };
  });
  console.log(JSON.stringify({ step: 'far, not written again', ...rewrites }));
  check(rewrites.quiet >= 10 && rewrites.rewritten === 0, 'far people written again for their faces: ' + JSON.stringify(rewrites));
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
    const saw = seated(g);      // (those in place at the basket: one who is still walking up may arrive while the mouths are read)
    T.frames(4);
    // one after another, the camera turned to them (a face is drawn only in view, and a phone held upright sees a narrow strip)
    return saw.map(m => { C.debug.setYaw(Math.atan2(C.player.x - m.x, C.player.z - m.z), 0.5, 7); T.frames(2); return T.mouth(m); });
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
  // ------------------------------------------------------------ chewing, at lunch
  const lunch = await ev(() => {
    const C = T.C, P = C.people; C.debug.teleport(8, 54, 0); C.debug.setTime(11.02);
    const at = n => !n.hidden && n.kind === 'student' && n.act === 'lunch' && !n.level;
    const eats = n => n.prop === 1 && n.sit > 0.95 && !n.path, near = (a, b) => a !== b && Math.hypot(a.x - b.x, a.z - b.z) < 1.3;
    // early in lunch, when there are children at every stage
    let a, b, waiting, noTray;
    for (let i = 0; i < 600 && !(a && waiting && noTray); i++) {
      C.debug.simulate(0.25, 0.05);
      const kids = C.debug.npcs().filter(at), eaters = kids.filter(eats);
      a = eaters.find(a => eaters.some(b => near(a, b))); b = a && eaters.find(b => near(a, b));
      const last = kids.filter(n => n.prop !== 1 && !n.path).sort((m, n) => n.lunchIdx - m.lunchIdx);      // (served last first: they stay without a tray longest)
      const q = C.nav.queue[0], back = n => Math.hypot(n.x - q.x, n.z - q.z);
      waiting = kids.filter(n => n.lphase === 1 && n.prop !== 1 && !n.sit && back(n) > 8).sort((m, n) => back(n) - back(m))[0];      // (far back in the line)
      noTray = last.find(n => n.sit > 0.95);
    }
    if (!a) return null;
    T.a = a; T.b = b;
    // the player stands a few metres from `n` and looks at them (packed rooms draw faces only in view)
    T.lookAt = n => {
      const cafe = C.layout.roomById.cafe;
      C.debug.teleport((cafe.x0 + cafe.x1) / 2, (cafe.z0 + cafe.z1) / 2, 0);
      C.debug.setYaw(Math.atan2(C.player.x - n.x, C.player.z - n.z), 0.6, 7); T.frames(10);
    };
    // `frames` frames of these people: how far each mouth is open (m), its width, and whether the child's hand is at the mouth
    T.watch = (who, frames) => {
      const out = who.map(() => []);
      for (let i = 0; i < frames; i++) {
        T.frames(1);
        who.forEach((n, j) => { const m = T.mouth(n); out[j].push(m && { h: m.h, w: m.w, smile: m.smile, hand: (P.clock.now + n.id * 1.37) % 5.2 < 1.25 }); });
      }
      return out;
    };
    const sum = s => s.some(m => !m) ? null : {
      max: Math.max(...s.map(m => m.h)), min: Math.min(...s.map(m => m.h)), w: Math.max(...s.map(m => m.w)),
      opens: s.filter((m, i) => i && m.h > 0.006 && s[i - 1].h <= 0.006).length, atHand: Math.max(0, ...s.filter(m => m.hand).map(m => m.h))
    };
    // those two first (the line moves on), 3 s each, for as long as they have no tray: they may chat, but never chew
    const shut = [waiting, noTray].map(n => {
      if (!n) return 'nobody';
      T.lookAt(n);
      let frames = 0, chew = 0;
      for (; frames < 60 && n.prop !== 1; frames++) { T.frames(1); if (n.prop !== 1) chew = Math.max(chew, n.chew || 0); }
      return { frames, chew };
    });
    T.lookAt(a);
    const [sa, sb] = T.watch([a, b], 104);        // (one round of eating: 5.2 s)
    const apart = sa.filter((m, i) => m && sb[i] && (m.h > 0.006) !== (sb[i].h > 0.006)).length;
    return { a: sum(sa), b: sum(sb), apart, waiting: shut[0], noTray: shut[1] };
  });
  console.log(JSON.stringify({ step: 'lunch', ...lunch }));
  const chews = m => !!m && m.max > 0.009 && m.max < 0.0155 && m.min < 0.001 && m.w < 0.036 && m.opens >= 4 && m.opens <= 9 && m.atHand < 0.001;
  check(lunch && chews(lunch.a) && chews(lunch.b), 'children who eat do not chew: ' + JSON.stringify(lunch));
  check(lunch && lunch.apart >= 10, 'two children at a table chew together: ' + (lunch && lunch.apart));
  for (const k of ['waiting', 'noTray']) check(lunch && lunch[k] !== 'nobody' && lunch[k] && lunch[k].frames >= 40 && lunch[k].chew === 0, 'mouth of a child who does not eat (' + k + '): ' + JSON.stringify(lunch && lunch[k]));
  // talking and surprise come first
  const busy = await ev(() => {
    T.lookAt(T.a);
    const n = T.a, now = () => T.people.clock.now;
    n.talkUntil = now() + 30; let talk = 0;
    for (let i = 0; i < 104; i++) { T.frames(1); talk = Math.max(talk, n.chew); }
    n.talkUntil = 0; n.ohUntil = now() + 30; T.frames(10);
    const oh = []; for (let i = 0; i < 104; i++) { T.frames(1); oh.push(T.mouth(n)); }
    n.ohUntil = 0; T.frames(10);
    return { talk, oh };
  });
  console.log(JSON.stringify({ step: 'talking and surprised while eating', talk: busy.talk, oh: busy.oh[0] }));
  check(busy.talk === 0, 'chewing while talking: ' + busy.talk);
  check(busy.oh.every(round), 'surprised while eating, the mouth is not round: ' + JSON.stringify(busy.oh.find(m => !round(m))));
  // the close-up, at the moment the mouth is widest open
  if (out) {
    await ev(() => {
      T.lookAt(T.a);
      const n = T.a;
      for (let i = 0; i < 200; i++) {
        const u = (T.people.clock.now + 0.05 + n.id * 1.37) % 5.2 - 1.3;
        if (u > 0 && u < 2 && Math.abs((u * 3) % 1 - 0.5) < 0.08) break;
        T.frames(1);
      }
    });
    await shot('chew.png', null, 1.15);
  }
  // the player eats too
  const mine = await ev(() => {
    const C = T.C, seats = C.nav.spots.lunch, sp = seats[seats.length - 1];      // (a place no child is given)
    const press = () => { dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyC' })); };
    let got = false;
    for (let x = C.layout.roomById.cafe.x0; x < C.layout.roomById.cafe.x1 && !got; x += 0.5)
      for (let z = C.layout.roomById.cafe.z0; z < C.layout.roomById.cafe.z1 && !got; z += 0.5)
        if (C.behavior.counterNear(x, z, 1.4)) { C.debug.teleport(x, z, 0); T.frames(5); press(); T.frames(5); got = !!C.player.tray; }
    if (!got) return { got };
    C.player.x = sp.x; C.player.z = sp.z - Math.cos(sp.h) * 0.8; T.frames(10); press(); T.frames(30);
    const me = C.people.player(), s = [];
    for (let i = 0; i < 104; i++) { T.frames(1); const m = T.mouth(me); s.push(m && m.h); }
    return { got, seated: me.sit > 0.99, max: Math.max(...s), min: Math.min(...s), seen: s.every(h => h !== null) };
  });
  console.log(JSON.stringify({ step: 'the player eats', ...mine }));
  check(mine.got && mine.seated && mine.seen && mine.max > 0.009 && mine.max < 0.0155 && mine.min < 0.001, 'the player does not chew: ' + JSON.stringify(mine));
});
