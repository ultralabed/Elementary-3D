// Talking to people (key F): the speech bubble and what is said.
//   node tools/tests/talk.js <root> [outdir for screenshots]
// Quiet playground class time and recess: F 20 times beside one person, then taking turns between two people of the same
// kind. Beside a free swing and at the slide with somebody close, the prompt says both (the play first). Every time the bubble shows; no line is the one heard just before, and nobody repeats their own last line,
// and the bubble does not cover the speaker's name tag.
// Then one child with nothing special to do in class, at lunch, at recess and at dismissal (4 or more lines each, none shared), a child on a
// swing and one in a hopscotch line (only lines about that), what B.doing says of everybody at recess, lunch and in class,
// a homeroom teacher in class, at lunch, at recess and at dismissal (4 or more of their lines, none a child's), other staff with the shared lines,
// every child's and teacher's line fits two lines on a phone, and the bubble stays whole when the speaker is at the side.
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
    const T = window.T = { C, P: C.player, people: C.people };
    r.render = s => { T.scene = s; };
    T.draw = () => { r.render = real; window.__frame(); r.render = s => { T.scene = s; }; };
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
      // the name tag (a sprite that faces the camera) over this person's head, on the screen; the bubble may only touch it when it is held at the top edge
      const cam = T.C.debug.cameraObj(), V = cam.position.constructor, up = new V().setFromMatrixColumn(cam.matrixWorld, 1);
      let tag = null;
      T.scene.traverse(o => { if (o.isSprite && o.visible && Math.hypot(o.position.x - n.x - n.rox, o.position.z - n.z - n.roz) < 0.01) tag = o; });
      const y = tag && (1 - tag.position.clone().addScaledVector(up, tag.scale.y / 2).project(cam).y) / 2 * innerHeight;
      const onTag = !tag || (r.bottom > y + 1 && r.top > 5);
      return { at, seen, onTag, text: b.textContent, own: n.lastSpeech === b.textContent };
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
      let hidden = 0, elsewhere = 0, onTag = 0;
      for (let k = 0; k < TIMES; k++) {
        const i = two ? k % 2 : 0, r = await say(i);
        if (!r.seen) hidden++;
        if (r.onTag) onTag++;
        if (!r.at || !r.own) elsewhere++;
        lines.push(r.text); mine[i].push(r.text);
      }
      const same = a => a.filter((t, k) => k && t === a[k - 1]).length;
      const res = { who: label, hidden, elsewhere, onTag, heardTwice: same(lines), saidTwice: same(mine[0]) + same(mine[1]), different: new Set(lines).size };
      console.log(JSON.stringify(res));
      check(!hidden && !elsewhere && !onTag && !res.heardTwice && !res.saidTwice && res.different >= 2, 'talking: ' + JSON.stringify(res));
    }
  }
  // beside a free swing with a child close by: the prompt says both, the swing first; after F the swing hint stays
  await pg.waitForTimeout(3600);          // the last bubble is gone (it runs on real time)
  const both = await ev(() => {
    T.C.debug.setTime(11.5);
    const talk = () => document.getElementById('talkPrompt'), swings = T.C.layout.swingList;
    for (let t = 0; t < 1200; t++) {
      T.frames(5);
      for (const sd of swings) {
        if (sd.taken) continue;
        T.C.debug.teleport(sd.x, sd.z - 0.8, 0); T.frames(5);
        const n = T.people.nearestTo(T.P.x, T.P.z, 3.2, 0);
        if (!n || T.P.seatHint !== 'Press C to swing') continue;
        T.C.debug.setYaw(Math.PI, 0.45, 6); T.frames(1);
        const m = T.people.nearestTo(T.P.x, T.P.z, 3.2, 0);
        if (m && T.P.seatHint === 'Press C to swing') return { found: true, name: m.name, shown: talk().hidden ? '' : talk().textContent };
      }
    }
    return { found: false };
  });
  console.log(JSON.stringify({ step: 'swing and somebody', ...both }));
  check(both.found && both.shown === 'C: Swing \u00b7 F: talk to ' + both.name, 'prompt beside a swing and a person: ' + JSON.stringify(both));
  if (both.found) {
    if (out) { await ev(() => T.draw()); await pg.screenshot({ path: path.join(out, 'both.png') }); }
    await pg.keyboard.press('KeyF');
    const after = await ev(() => { T.frames(1); return { bubble: !document.getElementById('bubble').hidden, shown: document.getElementById('talkPrompt').textContent }; });
    check(after.bubble && after.shown === 'Press C to swing', 'prompt while talking: ' + JSON.stringify(after));
  }
  // the same at the foot of the slide (hopscotch is in phonehop.js)
  await pg.waitForTimeout(3600);
  const slide = await ev(() => {
    T.C.debug.setTime(11.5);
    const tw = T.C.layout.play.tower;
    for (let t = 0; t < 1200; t++) {
      T.frames(5);
      T.C.debug.teleport(tw.x, tw.z - 2.3, 0); T.frames(1);
      const n = T.people.nearestTo(T.P.x, T.P.z, 3.2, 0);
      if (n && T.P.seatHint === 'Press C to slide') { T.frames(1); return { found: true, name: n.name, shown: document.getElementById('talkPrompt').textContent }; }
    }
    return { found: false };
  });
  console.log(JSON.stringify({ step: 'slide and somebody', ...slide }));
  check(slide.found && slide.shown === 'C: Slide \u00b7 F: talk to ' + slide.name, 'prompt at the slide with a person: ' + JSON.stringify(slide));
  // one child in each part of the day, F 10 times: at least 4 different lines, and no line heard in two parts of the day
  const parts = [[10, 'class'], [11.2, 'lunch'], [11.5, 'recess'], [15, 'dismiss']], heardAt = {};
  for (const [clock, act] of parts) {
    const found = await ev(([clock, act]) => {
      T.C.debug.setTime(clock); T.frames(5);
      T.free = () => [T.C.debug.npcs().filter(n => !n.hidden && !n.cull && !n.path && !n.scr && n.kind === 'student' && n.act === act && !T.C.behavior.doing(n)).find(n => T.beside(n))];
      T.who = [];          // (at lunch most children are eating or in the line: wait for one who is waiting for a place)
      for (let t = 0; t < 600 && !T.who[0]; t++, T.frames(10)) T.who = T.free();
      T.C.debug.setYaw(0, 0.3, 4);
      return !!T.who[0];
    }, [clock, act]);
    check(found, 'no child to talk to at ' + act);
    if (!found) continue;
    const lines = [];
    for (let k = 0; k < 10; k++) {
      // (a child waiting at lunch gets up for the line, or sits down among others: then on with another one who has nothing special to do)
      await ev(() => { const n = T.who[0]; if (n.path || n.scr || T.C.behavior.doing(n) || !T.beside(n)) for (let t = 0; t < 600; t++, T.frames(10)) { const a = T.free(); if (a[0]) { T.who = a; break; } } });
      const r = await say(0);
      check(r.seen && r.at && r.own, act + ': the bubble of this child did not show');
      lines.push(r.text);
    }
    heardAt[act] = new Set(lines);
    console.log(JSON.stringify({ part: act, different: heardAt[act].size }));
    check(heardAt[act].size >= 4, act + ': only ' + heardAt[act].size + ' different lines');
    for (const other in heardAt) if (other !== act) check(lines.every(t => !heardAt[other].has(t)), act + ' repeats a line of ' + other);
  }
  // a child on a swing and one in the hopscotch line say only lines about that, not the same one twice in a row
  await pg.waitForTimeout(3600);
  for (const [doing, shot] of [['swing', 'swing.png'], ['scotch', 'scotch.png']]) {
    const found = await ev(doing => {
      // stand a little way off, as a player would (a seat swings toward and away), the camera behind and to the side
      T.near = n => {
        for (const d of [2, 1.4, 2.6]) for (let k = 0; k < 8; k++) {
          const a = Math.PI / 2 + k * Math.PI / 4;
          T.C.debug.teleport(n.x + Math.sin(a) * d, n.z + Math.cos(a) * d, n.level);
          if (T.people.nearestTo(T.P.x, T.P.z, 3.2, T.P.level) !== n) continue;
          T.C.debug.setYaw(Math.atan2(n.x - T.P.x, n.z - T.P.z) + 0.3, 0.3, 4); T.frames(3);
          if (T.people.nearestTo(T.P.x, T.P.z, 3.2, T.P.level) === n) return true;
        }
        return false;
      };
      T.C.debug.setTime(11.5);
      for (let t = 0; t < 600; t++) {
        T.frames(5);
        const n = T.C.debug.npcs().find(n => !n.hidden && !n.cull && n.kind === 'student' && T.C.behavior.doing(n) === doing && (doing !== 'scotch' || !n.scr.hop && !n.moving) && T.near(n));
        if (n) { T.who = [n]; return true; }
      }
      return false;
    }, doing);
    check(found, 'no child found: ' + doing);
    if (!found) continue;
    const own = await ev(doing => T.people.lines.doing[doing], doing), lines = [];
    for (let k = 0; k < 4; k++) {
      // (the child may go on to something else: only the presses while still at it count)
      if (!await ev(doing => T.near(T.who[0]) && T.C.behavior.doing(T.who[0]) === doing, doing)) break;
      await pg.keyboard.press('KeyF');
      const r = await ev(() => { T.frames(1); const b = document.getElementById('bubble'); return { seen: !b.hidden && b.style.visibility !== 'hidden', text: b.textContent, own: T.who[0].lastSpeech }; });
      check(r.seen && r.text === r.own, doing + ': the bubble of this child did not show ' + JSON.stringify(r));
      lines.push(r.text);
      if (out && !k) { await ev(() => T.draw()); await pg.screenshot({ path: path.join(out, shot) }); }
    }
    console.log(JSON.stringify({ doing, lines }));
    check(lines.length >= 2 && lines.every((t, k) => own.includes(t) && t !== lines[k - 1]), doing + ': ' + JSON.stringify(lines));
  }
  // one homeroom teacher in each part of the day, F 10 times: at least 4 different lines, all theirs for that part, none a child's;
  // another member of the staff at arrival and dismissal says the two shared lines too
  await pg.waitForTimeout(3600);
  const theirs = await ev(() => T.people.lines.Teacher), childs = await ev(() => [].concat(...Object.values(T.people.lines.student), ...Object.values(T.people.lines.doing)));
  for (const [clock, act] of parts) {
    const found = await ev(([clock, act]) => {
      T.C.debug.setTime(clock); T.frames(5);
      T.who = [];
      for (let t = 0; t < 600 && !T.who[0]; t++, T.frames(10)) T.who = [T.C.debug.npcs().filter(n => !n.hidden && !n.cull && !n.path && !n.scr && n.role === 'Teacher' && T.C.people.activity(n.group) === act && !(act === 'lunch' && n.sup && n.ctx === 'recess')).find(n => T.beside(n))];
      T.C.debug.setYaw(0, 0.3, 4);
      return !!T.who[0];
    }, [clock, act]);
    check(found, 'no teacher to talk to at ' + act);
    if (!found) continue;
    const lines = [];
    for (let k = 0; k < 10; k++) {
      const r = await say(0);
      check(r.seen && r.at && r.own, act + ': the bubble of this teacher did not show ' + JSON.stringify(r));
      lines.push(r.text);
    }
    const n = new Set(lines).size;
    console.log(JSON.stringify({ teacher: act, different: n }));
    check(n >= 4 && lines.every(t => theirs[act].includes(t) && !childs.includes(t)), 'teacher at ' + act + ': ' + JSON.stringify(lines));
    if (out && act === 'recess') { await ev(() => T.draw()); await pg.screenshot({ path: path.join(out, 'teacher.png') }); }
  }
  for (const [clock, act] of [[7.7, 'arrive'], [15, 'dismiss']]) {
    const got = await ev(([clock, act]) => {
      T.C.debug.setTime(clock); T.frames(5);
      const n = T.C.debug.npcs().find(n => n.kind === 'staff' && n.role !== 'Teacher'), heard = new Set();
      for (let k = 0; k < 200; k++) heard.add(T.people.speak(n));
      n.talkUntil = 0;
      const own = T.people.lines[n.role], shared = T.people.lines.shared[act];
      return { role: n.role, shared: shared.filter(t => heard.has(t)).length, own: own.filter(t => heard.has(t)).length === own.length, other: [...heard].filter(t => !own.includes(t) && !shared.includes(t)) };
    }, [clock, act]);
    console.log(JSON.stringify({ staff: act, ...got }));
    check(got.shared === 2 && got.own && !got.other.length, 'staff at ' + act + ': ' + JSON.stringify(got));
  }
  // every kind of thing to be busy with turns up at recess, lunch or in class, and each has two lines or more, none used twice
  const seen = await ev(() => {
    const got = {};
    for (const [clock, rounds] of [[11.5, 120], [11.2, 120], [9.6, 1], [10.2, 1], [10, 600]]) {
      T.C.debug.setTime(clock);
      for (let t = 0; t < rounds; t++) { T.frames(10); for (const n of T.C.debug.npcs()) { const d = !n.hidden && n.kind === 'student' && T.C.behavior.doing(n); if (d) got[d] = (got[d] || 0) + 1; } }
    }
    return Object.keys(got).sort();
  });
  console.log(JSON.stringify({ step: 'busy with', seen }));
  const busy = await ev(() => T.people.lines.doing);
  check(seen.join() === Object.keys(busy).sort().join(), 'some activity never seen: ' + seen);
  // every line a child can say: five or more for each part of the day, none shared, two lines at most in the bubble on a phone
  await pg.waitForTimeout(3600);
  const pools = await ev(() => T.people.lines.student);
  const sets = ['class', 'specials', 'lunch', 'recess', 'arrive', 'dismiss'].map(k => pools[k]), all = [].concat(...sets);
  check(sets.every(a => a.length >= 5) && new Set(all).size === all.length, "children's lines: fewer than five somewhere, or one used twice");
  const adults = [].concat(...Object.values(theirs), ...Object.values(await ev(() => T.people.lines.shared)));
  check(Object.values(theirs).every(a => a.length >= 5) && new Set(all.concat(adults)).size === all.length + adults.length, "teachers' and shared lines: fewer than five somewhere, or one used twice");
  all.push(...adults);
  const doingSets = Object.values(await ev(() => T.people.lines.doing));
  all.push(...[].concat(...doingSets));
  check(doingSets.every(a => a.length >= 2) && new Set(all).size === all.length, 'activity lines: fewer than two somewhere, or one used twice');
  for (const [w, h] of [[320, 568], [390, 844]]) {
    await pg.setViewportSize({ width: w, height: h });
    const tall = await ev(all => {
      const b = document.getElementById('bubble');
      b.hidden = false; b.style.left = '50%'; b.style.top = '50%';
      b.textContent = 'a'; const one = b.offsetHeight;
      const rows = all.map(t => { b.textContent = t; return [t, 1 + Math.round((b.offsetHeight - one) / (parseFloat(getComputedStyle(b).fontSize) * 1.2))]; });
      b.hidden = true;
      return rows.filter(r => r[1] > 2);
    }, all);
    check(!tall.length, 'more than two lines at ' + w + ' wide: ' + JSON.stringify(tall));
  }
  // turning the camera so the speaker goes to the side of a narrow screen: the whole bubble stays on it
  await pg.setViewportSize({ width: 320, height: 568 });
  await ev(() => { T.C.debug.setTime(11.5); T.frames(5); T.who = [T.pick('student')]; T.beside(T.who[0]); T.frames(5); });
  await pg.keyboard.press('KeyF');
  const side = await ev(() => {
    const n = T.who[0], b = document.getElementById('bubble'), face = Math.atan2(n.x - T.P.x, n.z - T.P.z);
    let seen = 0, atEdge = 0, cut = 0;
    for (let d = -1.2; d <= 1.2; d += 0.04) {
      T.C.debug.setYaw(face + d, 0.3, 4); T.frames(2);
      const r = b.getBoundingClientRect(), at = parseFloat(b.style.left);
      if (b.hidden || b.style.visibility === 'hidden' || !(at >= 0 && at <= innerWidth)) continue;
      seen++;
      if (r.left < 0 || r.right > innerWidth) cut++; else if (r.left < 6 || r.right > innerWidth - 6) atEdge++;
    }
    return { seen, atEdge, cut };
  });
  console.log(JSON.stringify({ step: 'speaker at the side', ...side }));
  check(side.seen && side.atEdge && !side.cut, 'bubble at the side of a narrow screen: ' + JSON.stringify(side));
  await pg.setViewportSize({ width: 1280, height: 720 });
  if (out) {
    await ev(() => { T.C.debug.setTime(11.5); T.frames(5); T.who = [T.pick('student')]; const n = T.who[0]; T.beside(n); T.C.debug.setYaw(Math.atan2(n.x - T.P.x, n.z - T.P.z) + 0.6, 0.25, 3.5); T.frames(10); });
    await pg.keyboard.press('KeyF');
    await ev(() => { T.draw(); });
    await pg.screenshot({ path: path.join(out, 'bubble.png') });
  }
});
