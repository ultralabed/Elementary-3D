/*
 * behavior.js - lifelike behaviour for the (cartoon) characters.
 *
 * Everything here works on the existing per-character InstancedMesh parts: it only sets pose fields
 * on the character objects (head yaw/pitch, arm angle/splay, leg offsets, lean, hop, sway) that
 * people.js turns into per-instance matrices, moves a few scripted characters (swing, slide, tag),
 * and runs the small group games (basketball, kickball, jump rope, PE ball passing).  Two extra
 * instanced meshes exist in people.js: the lunch tray (one per character) and 28 shared balls.
 *
 * Level of detail: B.pose() is only called with full = true for characters within ~35 m of the
 * camera on the player's floor; everybody else keeps position-only (their pose is reset once).
 * Nothing in the per-frame path allocates.
 */
(function () {
  'use strict';
  if (!window.THREE) return;
  var S = window.CAMPUS, L = S.layout, nav = S.nav, P = S.people;
  var B = S.behavior = {};
  var core, npcs, clock, A, rnd;
  var PI = Math.PI;

  function hash(a, b) { var x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); }
  function wrap(a) { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ez(c, t, k) { return c + (t - c) * k; }

  // ===================================================================== setup
  var QMAX = 26, SERVE = 0.7;             // serving line slots, seconds per tray
  var rush = 1, rushT = 0;                 // kitchen speed-up factor (1 = normal), and the timer for re-working it out
  var qs = [], ov = [], serveT = 0;        // line (slot 0 = head), students waiting at their seats for room in the line
  var BALL = { hoop: 0, kick: 2, pe: 6 };  // first ball index of each game
  var LOOSE0 = 24;                          // slots 24..27 hold the four loose balls the player can kick
  var peRing = [];
  var swingN = 0;
  B.stats = { maxQueue: 0, served: 0, maxWait: 0, byWave: [0, 1, 2, 3, 4].map(function () { return { maxQueue: 0, served: 0, unserved: 0, maxWait: 0 }; }) };

  B.init = function (c) {
    core = c; npcs = c.npcs; clock = c.clock; rnd = c.rnd; A = nav.act;
    A.arenas.forEach(function (a) { a.members = []; a.it = null; a.cool = 0; a.joined = false; });
    A.hoops.forEach(function (g, gi) { g.m = [null, null, null, null]; g.ball = { st: 'hold', t: 0, holder: null, k: BALL.hoop + gi, x: 0, y: 0, z: 0 }; });
    A.kicks.forEach(function (g, gi) { g.m = [null, null, null, null, null]; g.ball = { st: 'wait', t: 0, holder: null, to: null, k: BALL.kick + gi, x: 0, y: 0, z: 0 }; });
    A.hops.forEach(function (g) { g.m = [null, null, null]; });
    ['gym-34_16', 'gym-34_24', 'gym-34_32', 'gym-34_38', 'gym-28_38', 'gym-22_38', 'gym-22_32', 'gym-22_24', 'gym-22_16', 'gym-28_16'].forEach(function (nm) {
      var h = nav.hubByName(nm); if (h) peRing.push(h);
    });
    drinkInit();
    npcs.forEach(function (n) { if (n.cu) cuPark(n); });
    B.reset();
  };
  B.reset = function () {
    if (S.player && S.player.stopRide) S.player.stopRide();       // a time jump: the player is put off the swing or slide
    qs.length = 0; ov.length = 0; serveT = 0; rush = 1; rushT = 0; pePhase = -1;
    A.arenas.forEach(function (a) { a.members.length = 0; a.it = null; a.joined = false; });
    A.hoops.forEach(function (g) { for (var i = 0; i < g.m.length; i++) g.m[i] = null; g.ball.st = 'hold'; g.ball.holder = null; P.hideBall(g.ball.k); });
    A.kicks.forEach(function (g) { for (var i = 0; i < g.m.length; i++) g.m[i] = null; g.ball.st = 'wait'; g.ball.holder = null; P.hideBall(g.ball.k); });
    A.hops.forEach(function (g) { for (var i = 0; i < g.m.length; i++) g.m[i] = null; });
    A.scotch.forEach(function (g) { for (var i = 0; i < g.m.length; i++) g.m[i] = null; g.q.length = 0; });
    if (L.swingList) L.swingList.forEach(function (s) { s.taken = null; s.target = 0.2; });
    A.bench.forEach(function (s) { s.taken = null; });
    slideN = 0; slideLast = 0;
    for (var i = 0; i < npcs.length; i++) {
      var n = npcs[i]; n.dr = null; n.scr = null; n.stT = null; n.stO = null; n.stI = -1; n.prop = 0; n.lphase = 0; n.spdF = 1; n.lineUp = false; n.mate = null; n.peOn = 0; n.curSpd = 0; n.rhOn = false; n.rfT = null; n.ownT = 0;
      if (n.kind === 'student' && n.wanderAt === Infinity) n.wanderAt = 0;      // (was at a game: else they would stand where the jump puts them and never pick again)
      n.dl = 0; n.waveUntil = 0; n.ohUntil = 0; n.waveCool = 0; n.raise = 0; n.posed = false; n.hy = n.hp = n.aL = n.aR = n.wL = n.wR = n.zL = n.zR = n.lL = n.lR = n.kL = n.kR = n.ln = n.jy = n.sx = n.mo = n.chew = 0;
    }
    for (i = 0; i < LOOSE0; i++) P.hideBall(i);
    for (i = 0; i < loose.length; i++) looseHome(loose[i]);
    B.ballReset();
    L.classes.forEach(function (cl) { cl.dl = null; });
    drinkReset(); cuReset();
  };

  // ============================================================ lunch / serving line
  // The line is a row of hubs along the counter wall.  A student who has to wait longer than the line is long
  // sits at their own seat until there is room.
  // Walk to the cafeteria door first; the line forms in the order people actually get there.
  var cafeIn = null;
  B.lunchDest = function (n) {
    cafeIn = cafeIn || nav.hubByName('cafeIn');
    n.lphase = -1; n.qT = clock.now; n.gotTray = false;       // -1: on the way to the cafeteria
    return cafeIn;
  };
  function joinLine(n) {
    n.qT = clock.now;
    if (qs.length < QMAX) { qs.push(n); n.lphase = 1; qMove(n, qs.length - 1, 0); }
    else { ov.push(n); n.lphase = 0; core.goTo(n, seatOf(n), 0); }
    rushT = 0;                                     // work out the kitchen pace again at once
    if (n.cls && (P.leaveAt(n) - clock.t) / clock.minPerSec < 2.5) {          // arrived with no time left: the tray is handed over at the door
      var k = qs.indexOf(n); if (k >= 0) { qs.splice(k, 1); for (var j = k; j < qs.length; j++) qMove(qs[j], j, 0); } else ov.splice(ov.indexOf(n), 1);
      handTray(n, 0); B.stats.late = (B.stats.late || 0) + 1;
    }
  }
  function seatOf(n) { var l = nav.spots.lunch; return l[n.lunchIdx % l.length]; }
  function qMove(n, slot, wait) {
    var to = nav.queue[slot], from = n.node >= 0 ? nav.nodes[n.node] : null;
    n.spdF = ((from && Math.hypot(from.x - to.x, from.z - to.z) < 1.2) ? 0.6 : P.LINE_SPD) * (rush > 1 ? Math.min(rush, 2) : 1);
    if (n.path || n.dest !== to) core.goTo(n, to, n.path ? 0 : wait);          // (somebody already walking is not stopped again: the staggered start is only for people who stand in the line)
  }
  function leaveLunch(n) {
    var i = qs.indexOf(n); if (i >= 0) { qs.splice(i, 1); for (var j = i; j < qs.length; j++) qMove(qs[j], j, 0); }
    i = ov.indexOf(n); if (i >= 0) ov.splice(i, 1);
    if (!n.gotTray && n.cls) { B.stats.byWave[n.cls.wave].unserved++; (B.stats.unservedLog = B.stats.unservedLog || []).push([n.name, n.cls.id, n.lphase, +n.x.toFixed(1), +n.z.toFixed(1), !!n.path, qs.length, ov.length]); }
    n.gotTray = false; n.prop = 0; n.lphase = 0; n.spdF = 1;
  }
  var STATIONS = 5;                          // trays are handed out at the first five places of the line at once (the counter is 12 m long)
  var headStuck = 0;
  // The kitchen works faster when the class would otherwise leave before everybody has a tray.
  var SERVE_EACH = 0.5, SERVE_MARGIN = 20, SERVE_MIN = 0.2;   // real seconds per tray at the normal pace, spare seconds wanted, fastest interval
  function handTray(h, s) {
    var w = clock.now - h.qT, bw = B.stats.byWave[h.cls.wave]; B.stats.served++; if (w > B.stats.maxWait) B.stats.maxWait = w; if (w > bw.maxWait) bw.maxWait = w; bw.served++;
    h.gotTray = true; h.prop = 1; h.lphase = 3; h.spdF = P.LINE_SPD; core.goTo(h, seatOf(h), s * 0.02);
  }
  function kitchenPace() {
    var i, n, need = 0, left = Infinity, mps = clock.minPerSec, w = -1, reshuffle = false;
    for (i = qs.length - 1; i >= 0; i--) {
      n = qs[i]; var sec = (P.leaveAt(n) - clock.t) / mps;
      if (sec < left) left = sec;
      if (sec < 2.5 && n.cls) { qs.splice(i, 1); handTray(n, 0); reshuffle = true; B.stats.late = (B.stats.late || 0) + 1; }      // about to walk away: hand the tray over now
    }
    for (i = ov.length - 1; i >= 0; i--) {
      n = ov[i]; var sc = (P.leaveAt(n) - clock.t) / mps;
      if (sc < left) left = sc;
      if (sc < 2.5 && n.cls) { ov.splice(i, 1); handTray(n, 0); B.stats.late = (B.stats.late || 0) + 1; }
    }
    if (reshuffle) for (i = 0; i < qs.length; i++) qMove(qs[i], i, 0);
    need = qs.length + ov.length;
    var first = qs[0] || ov[0]; w = first && first.cls ? first.cls.wave : -1;
    if (w >= 0) for (i = 0; i < npcs.length; i++) { n = npcs[i]; if (n.lphase === -1 && n.act === 'lunch' && n.cls && n.cls.wave === w) need++; }
    var avail = left - SERVE_MARGIN, pace = need * SERVE_EACH;
    rush = (need > 0 && pace > avail) ? clamp(pace / Math.max(avail, 1), 1, SERVE / SERVE_MIN) : 1;
  }
  function updateLunch(dt) {
    if (qs.length > B.stats.maxQueue) B.stats.maxQueue = qs.length;
    if (qs.length && qs[0].cls && qs.length > B.stats.byWave[qs[0].cls.wave].maxQueue) B.stats.byWave[qs[0].cls.wave].maxQueue = qs.length;
    while (qs.length < QMAX && ov.length) {                       // somebody who was waiting seated gets up for the line
      var m = ov.shift(); if (m.act !== 'lunch') continue;
      m.lphase = 1; m.qT = clock.now; qs.push(m); qMove(m, qs.length - 1, 0);
    }
    rushT -= dt; if (rushT <= 0) { rushT = 0.25; if (qs.length || ov.length) kitchenPace(); else rush = 1; }
    serveT -= dt; if (serveT > 0 || !qs.length) return;
    // a head that cannot get to its place (blocked) is put there after a few seconds
    var h0 = qs[0];
    if (h0 && (h0.path || h0.node !== nav.queue[0].i)) { headStuck += dt; if (headStuck > 6) { headStuck = 0; core.placeAt(h0, nav.queue[0]); } } else headStuck = 0;
    var served = 0;
    for (var s = 0; s < STATIONS && s < qs.length; s++) {
      var h = qs[s - served];
      if (h.path || h.node !== nav.queue[s].i) break;       // not at the counter yet
      qs.splice(s - served, 1); served++;
      handTray(h, s);
    }
    if (served) { serveT = SERVE / rush; for (var j = 0; j < qs.length; j++) qMove(qs[j], j, 0.12 + j * 0.012); }   // the line shuffles forward, front first
  }

  // within d of the places where trays are handed out (the head of the serving line)
  B.counterNear = function (x, z, d) {
    var a = nav.queue[0], b = nav.queue[STATIONS - 1];
    return Math.hypot(x - a.x, z - Math.max(a.z, Math.min(b.z, z))) < d;
  };
  B.queueInfo = function () { return { line: qs.length, waiting: ov.length, headReady: !!(qs[0] && !qs[0].path && qs[0].node === nav.queue[0].i), headPath: !!(qs[0] && qs[0].path) }; };

  // ======================================================== activity hooks from people.js
  B.onAct = function (n, old, act) {
    if (old === 'recess' && act !== 'recess') release(n);
    if (old === 'lunch' && act !== 'lunch') leaveLunch(n);
    if (old === 'specials') { n.peOn = 0; n.spdF = 1; }
    n.lineUp = (act === 'lunch' || act === 'specials' || act === 'class' || act === 'recess');
    n.spdF = (act === 'lunch' || act === 'specials') ? P.LINE_SPD : 1; n.mate = null;
  };
  B.afterSnap = function (n, act, dest) {
    n.lineUp = false;
    if (act !== 'lunch') return;
    var b = P.blocks[n.group][n.blk], el = Math.max(0, (clock.t - b[0]) / clock.minPerSec), served = Math.floor(el / SERVE) * STATIONS, rank = n.lunchIdx;
    if (rank < served) { n.prop = 1; n.lphase = 3; n.gotTray = true; }
    else if (rank < served + QMAX) {
      var slot = rank - served; core.placeAt(n, nav.queue[slot]); qs[slot] = n; n.lphase = 1; n.qT = clock.now;
    } else { n.lphase = 0; var k = 0; while (k < ov.length && ov[k].lunchIdx < rank) k++; ov.splice(k, 0, n); }
  };

  // ================================================================== recess stations
  var slideN = 0, slideLast = 0, SLIDE_GAP = 2.6;      // SLIDE_GAP: seconds between two starts up the ladder
  var ZONE_OPTS = { playground: ['swing', 'slide', 'bench', 'tag', 'swing', 'hop', 'bench', 'slide', 'scotch'], field: ['kick', 'tag', 'kick', 'hop'], court: ['hoop', 'tag', 'hoop'] };
  function arenaOf(zone) { for (var i = 0; i < A.arenas.length; i++) if (A.arenas[i].zone === zone) return A.arenas[i]; return null; }
  function claimSlot(arr, n) { for (var i = 0; i < arr.length; i++) if (!arr[i]) { arr[i] = n; return i; } return -1; }
  function members(g) { var c = 0; for (var i = 0; i < g.m.length; i++) if (g.m[i]) c++; return c; }
  // a hopscotch grid with fewer than three children: the next child of the playground looking for something to do often goes there, so there is a line
  function scotchShort(n) { return n.recessZone === 'playground' && A.scotch.some(function (g) { return members(g) < 3; }); }
  function tryClaim(n, type) {
    var zone = n.recessZone, i, g;
    if (type === 'swing') {
      var sl = L.swingList; if (!sl) return null;
      var k0 = Math.floor(rnd() * sl.length);
      for (i = 0; i < sl.length; i++) { var q = (i + k0) % sl.length; if (!sl[q].taken) { sl[q].taken = n; n.stT = 'swing'; n.stO = sl[q]; n.stI = q; return A.swing[q]; } }
    } else if (type === 'slide') {
      if (slideN >= 3) return null; slideN++; n.stT = 'slide'; n.reps = 2 + Math.floor(rnd() * 3); return A.slideFoot;
    } else if (type === 'bench') {
      var k1 = Math.floor(rnd() * A.bench.length);
      for (i = 0; i < A.bench.length; i++) { var b = A.bench[(i + k1) % A.bench.length]; if (!b.taken && (b.mate.taken || rnd() < 0.6)) { b.taken = n; n.stT = 'bench'; n.stO = b; return b; } }
    } else if (type === 'tag') {
      var a = arenaOf(zone); if (!a || a.members.length >= 6) return null; a.members.push(n); n.stT = 'tag'; n.stO = a; return a.spot;
    } else if (type === 'scotch') {
      var st = null; for (i = 0; i < A.scotch.length; i++) if (!st || members(A.scotch[i]) < members(st)) st = A.scotch[i];
      var s4 = claimSlot(st.m, n); if (s4 >= 0) { n.stT = 'scotch'; n.stO = st; n.stI = s4; return st.spot; }
    } else if (type === 'hop') {
      for (i = 0; i < A.hops.length; i++) { g = A.hops[i]; if (g.zone !== zone) continue; var s = claimSlot(g.m, n); if (s >= 0) { n.stT = 'hop'; n.stO = g; n.stI = s; return g.spots[s]; } }
    } else if (type === 'hoop') {
      for (i = 0; i < A.hoops.length; i++) { g = A.hoops[(i + (n.id & 1)) % A.hoops.length]; var s2 = claimSlot(g.m, n); if (s2 >= 0) { n.stT = 'hoop'; n.stO = g; n.stI = s2; return g.spots[s2]; } }
    } else if (type === 'kick') {
      var k2 = Math.floor(rnd() * A.kicks.length);
      for (i = 0; i < A.kicks.length; i++) { g = A.kicks[(i + k2) % A.kicks.length]; var s3 = claimSlot(g.m, n); if (s3 >= 0) { n.stT = 'kick'; n.stO = g; n.stI = s3; return g.spots[s3]; } }
    }
    return null;
  }
  function releaseRef(n) {
    var o = n.stO, i;
    switch (n.stT) {
      case 'swing': o.taken = null; o.target = 0.2; break;
      case 'slide': slideN = Math.max(0, slideN - 1); break;
      case 'bench': o.taken = null; break;
      case 'scotch': if (o.m[n.stI] === n) o.m[n.stI] = null; i = o.q.indexOf(n); if (i >= 0) o.q.splice(i, 1); break;
      case 'tag': i = o.members.indexOf(n); if (i >= 0) o.members.splice(i, 1); if (o.it === n) o.it = null; break;
      case 'hop': case 'hoop': case 'kick': if (o.m[n.stI] === n) o.m[n.stI] = null; if (o.ball && o.ball.holder === n) o.ball.holder = null; break;
    }
    n.stT = null; n.stO = null; n.stI = -1;
  }
  // End a station / script (the recess is over, or the kid moves on).  A child on the swing or the slide is not snapped
  // off: the script is told to finish (step off the swing, finish the slide run) and the walk to the next place starts afterwards.
  function release(n) {
    if (n.scr) {
      var t = n.scr.type;
      if (t === 'swing' || t === 'slide') { n.scr.ending = true; n.rEnd = 0; n.arrived = false; return; }
      if (t === 'fetch') fetchDrop(n);
      n.scr = null; n.moving = false;
    }
    if (n.stT) releaseRef(n);
    n.rEnd = 0; n.arrived = false; n.spdF = 1; n.lL = n.lR = n.kL = n.kR = 0; n.mo = 0;
  }
  // what a child is busy with, for what they say when talked to (null: nothing with lines of its own)
  B.doing = function (n) {
    var sc = n.scr ? n.scr.type : null;
    if (sc === 'swing' || sc === 'slide' || sc === 'scotch' || sc === 'tag') return sc;
    if (n.dr) return 'drink';
    if (n.act === 'lunch') return n.lphase === 1 ? 'line' : n.prop === 1 && n.sit > 0.5 ? 'eat' : null;
    if ((n.stT === 'hoop' || n.stT === 'kick') && n.act === 'recess' && n.arrived && !n.path) return n.stT;
    return null;
  };
  // called when a recess kid has been standing for a while: pick the next thing to do.  true = handled here
  B.recess = function (n) {
    if (n.stT === 'slide' && n.reps > 0) { n.reps--; n.arrived = false; core.goTo(n, A.slideFoot, 0); n.lineUp = false; n.wanderAt = Infinity; return true; }
    release(n);
    n.lineUp = false; n.mate = null;
    var opts = ZONE_OPTS[n.recessZone];
    if (opts && rnd() < 0.82) {
      var k0 = Math.floor(rnd() * opts.length);
      for (var i = scotchShort(n) && rnd() < 0.6 ? -1 : 0; i < opts.length; i++) {      // (-1: a short line comes first)
        var sp = tryClaim(n, i < 0 ? 'scotch' : opts[(i + k0) % opts.length]);
        if (sp) {
          n.arrived = false; n.wanderAt = Infinity; n.rDur = 14 + rnd() * 22;
          var far = Math.hypot(n.x - sp.x, n.z - sp.z) > 1.0;           // a finished game can leave the child away from the node they are 'at': then walk there
          if (n.dest !== sp || n.path || far) core.goTo(n, sp, rnd() * 1.5, far); else n.wanderAt = clock.now + n.rDur;
          n.arrived = n.dest === sp && !n.path; if (n.arrived) startStation(n);
          return true;
        }
      }
    }
    return false;                                                   // plain chat spot (people.js picks one)
  };
  // staff on yard duty: the next point along the edge
  B.dutyNext = function (n) {
    var zone = n.role === 'PE Coach' ? (n.coachNo ? 'court' : 'field') : (n.cls ? n.cls.students[0].recessZone : 'playground'), l = A.patrol[zone];
    if (!l) return null; n.pcur = ((n.pcur || 0) + 1) % l.length; n.spdF = 0.7; return l[n.pcur];
  };
  B.teacherNext = function (n, key) {
    if (n.ctx === 'recess') return B.dutyNext(n);
    if (n.ctx.indexOf('escort:') === 0) return null;                  // waits at the destination until the class is settled
    n.spdF = 1;
    var inClass = n.ctx === 'home' && n.cls && n.cls.students[0].act === 'class';
    if (inClass) {
      n.spdF = 0.62;                                                // unhurried pacing
      var fl = nav.spots['floor:' + n.cls.id];
      if (fl && fl.length && rnd() < 0.2) return fl[Math.floor(rnd() * fl.length)];   // sometimes down an aisle
    }
    return key ? core.pickSpot(key) : null;
  };

  // station begins once the kid is standing on its spot
  function startStation(n) {
    var o = n.stO, now = clock.now;
    n.wanderAt = now + (n.rDur || 20);
    if (n.stT === 'swing') { n.scr = { type: 'swing', ph: 0, t: 0, dur: n.rDur, sd: o }; n.wanderAt = Infinity; o.target = 0.8; }
    else if (n.stT === 'slide') { n.scr = { type: 'slide', ph: 0, t: 0 }; n.wanderAt = Infinity; slideLast = now; }
    else if (n.stT === 'tag') {
      n.scr = { type: 'tag', t: 0, vx: 0, vz: 0, until: now + n.rDur, ang: rnd() * 6.28 }; n.wanderAt = Infinity; n.moving = true;
      var an = rnd() * 6.283; n.x += Math.cos(an) * 0.2; n.z += Math.sin(an) * 0.2;      // (they all arrive at the middle: a tiny nudge, then the chase spreads them out)
    }
    else if (n.stT === 'scotch') { o.q.push(n); n.scr = { type: 'scotch', st: o, hop: null, rest: 0, round: false, until: now + n.rDur + 15 }; n.wanderAt = Infinity; }
    else if (n.stT === 'hoop' || n.stT === 'kick') { if (!o.ball.holder) o.ball.holder = n; }
  }

  // =================================================================== scripts
  var TW = L.play.tower;
  function ease3(u) { return u * u * (3 - 2 * u); }
  B.script = function (n, dt) {
    var sc = n.scr, k;
    if (sc.type === 'swing') {
      var sd = sc.sd, sp = n.from ? (sc.ph === 0 ? n.from : n.back) : A.swing[n.stI], th = sd.th; sc.t += dt;      // (n.from, n.back: the player gets on from where they stand and off outside the swing area)
      n.sit += (1 - n.sit) * Math.min(1, dt * 10); n.moving = false; n.h = 0;
      var sz = sd.z - 2.45 * Math.sin(th), sy = 3.0 - 2.45 * Math.cos(th) + 0.06 - 0.37 * n.s;
      if (sc.ph === 0) {
        k = ease3(Math.min(1, sc.t / 0.7)); n.x = sp.x + (sd.x - sp.x) * k; n.z = sp.z + (sz - sp.z) * k; n.y = (sy < 0 ? 0 : sy) * k;
        if (sc.t >= 0.7) { sc.ph = 1; sc.t = 0; }
      } else if (sc.ph === 1) {
        n.x = sd.x; n.z = sz; n.y = sy;
        if (sc.t > sc.dur || sc.ending) { sc.ph = 2; sc.t = 0; sd.target = 0.15; }
      } else if (sc.ph === 2) {
        n.x = sd.x; n.z = sz; n.y = sy;
        if (sd.amp < 0.4 || sc.t > 4) { sc.ph = 3; sc.t = 0; }
      } else {
        k = ease3(Math.min(1, sc.t / 0.6)); n.x = sd.x + (sp.x - sd.x) * k; n.z = sz + (sp.z - sz) * k; n.y = Math.max(0, sy) * (1 - k);
        if (sc.t >= 0.6) { n.scr = null; n.sit = 0; n.y = 0; releaseRef(n); n.wanderAt = clock.now + 0.5; n.rEnd = 0; }
      }
      return;
    }
    if (sc.type === 'slide') { slideScript(n, sc, dt); return; }
    if (sc.type === 'hopscotch') { hopScript(n, sc, dt); return; }
    if (sc.type === 'scotch') { queueScript(n, sc, dt); return; }
    if (sc.type === 'tag') { n.moving = true; return; }     // moved by updateArenas
    if (sc.type === 'fetch') fetchScript(n, sc, dt);
  };
  function slideScript(n, sc, dt) {
    var tx = TW.x, tz = TW.z, s = n.s; sc.t += dt;
    n.moving = false;
    switch (sc.ph) {
      case 0: {                                                    // walk from wherever we stood to the ladder (no snap to the foot)
        if (sc.d0 === undefined) { sc.sx = n.x; sc.sz = n.z; sc.d0 = Math.max(0.5, Math.hypot(tx - n.x, tz - 1.75 - n.z) / 2.6); }
        var u = Math.min(1, sc.t / sc.d0), e0 = ease3(u);
        n.x = sc.sx + (tx - sc.sx) * e0; n.z = sc.sz + (tz - 1.75 - sc.sz) * e0; n.y = 0; n.h += wrap(0 - n.h) * Math.min(1, dt * 8);
        n.moving = u < 1; n.runK = 0; n.sit += (0 - n.sit) * Math.min(1, dt * 10);
        if (sc.t >= sc.d0) { sc.ph = 1; sc.t = 0; } break; }
      case 1: {                                                    // climb
        var u1 = Math.min(1, sc.t / 2.2); n.x = tx; n.z = tz - 1.75; n.y = 1.78 * u1; n.h = 0;
        if (sc.t >= 2.2) { sc.ph = 2; sc.t = 0; } break; }
      case 2: {                                                    // across the platform to the slide
        var u2 = ease3(Math.min(1, sc.t / 1.0)); n.x = tx + 1.45 * u2; n.z = tz - 1.75 + 1.75 * u2; n.y = 1.78; n.h = u2 * PI / 2;
        if (sc.t >= 1.0) { sc.ph = 3; sc.t = 0; } break; }
      case 3: {                                                    // sit and go: the board runs from the platform edge down 2.1 m over 2.9 m
        n.sit += (1 - n.sit) * Math.min(1, dt * 12);
        var u3 = Math.min(1, sc.t / 1.25), uu = u3 * u3 * 0.6 + u3 * 0.4;
        n.x = tx + 1.45 + 3.0 * uu; n.z = tz;
        n.y = 2.107 - 2.14 * uu + 0.12 - 0.37 * s;                // board surface + hip offset (same as a chair seat)
        n.h = PI / 2; sc.yEnd = n.y;
        if (sc.t >= 1.25) { sc.ph = 4; sc.t = 0; sc.jx = n.from ? 0 : (rnd() - 0.5) * 0.6; sc.jz = n.from ? 0 : (rnd() - 0.5) * 1.2; } break; }      // (no draws for the player)
      default: {                                                   // stand up and step off
        n.sit += (0 - n.sit) * Math.min(1, dt * 8); var u4 = Math.min(1, sc.t / 0.6), e4 = ease3(u4);
        n.x = tx + 4.45 + (A.slideOut.x + sc.jx - tx - 4.45) * e4; n.z = tz + sc.jz * e4; n.y = sc.yEnd * (1 - e4) + L.surfaceY(n.x, n.z, 0) * e4; n.h = PI / 2;
        if (sc.t >= 0.6) {
          n.scr = null; n.node = A.slideOut.i; if (!n.path) n.dest = A.slideOut; n.y = L.surfaceY(n.x, n.z, 0); n.moving = false; n.sit = 0;      // (a path: the child was sent on during the ride and keeps that destination)
          n.wanderAt = clock.now + 0.3; if (sc.ending) releaseRef(n);
        }
      }
    }
  }

  // ----- hopscotch: from behind the start line square by square to the far end, a jump round, and back
  var HOP_STEP = 0.45, HOP_WALK = 0.35, HOP_BACK = 0.3;      // seconds per hop / to get behind the line; metres the start spot is behind it
  // where hop k lands (k = 0: the start spot); row -1 = the start spot
  function hopSpot(g, k) {
    var rows = L.play.hopRows.length, row = k <= rows ? k - 1 : 2 * rows - k;      // k = rows + 1 is the jump round, in place
    return { row: row, x: row < 0 ? g.x - HOP_BACK : g.x + (row + 0.5) * L.play.hopSize };
  }
  function hopScript(n, sc, dt) {
    var g = sc.g, rows = L.play.hopRows.length, total = 2 * rows + 1; sc.t += dt;
    n.moving = false; n.sit = 0;
    if (sc.k === 0) {                                              // from wherever we stood to the start spot
      var u = Math.min(1, sc.t / HOP_WALK), x0 = hopSpot(g, 0).x;
      n.x = sc.sx + (x0 - sc.sx) * u; n.z = sc.sz + (g.z - sc.sz) * u; n.h += wrap(PI / 2 - n.h) * Math.min(1, dt * 14); n.moving = u < 1;
      if (u >= 1) { sc.k = 1; sc.t = 0; }
    } else {
      var a = hopSpot(g, sc.k - 1), b = hopSpot(g, sc.k), v = Math.min(1, sc.t / HOP_STEP);
      var w = Math.min(1, v / 0.7);                                // in the air for 0.7 of a step, then a short stand
      n.x = a.x + (b.x - a.x) * w; n.z = g.z;
      n.h = sc.k < rows + 1 ? PI / 2 : (sc.k > rows + 1 ? -PI / 2 : PI / 2 + PI * w);
      sc.air = Math.sin(w * PI); sc.one = b.row >= 0 && L.play.hopRows[b.row] === 1;
      if (v >= 1) { sc.k++; sc.t = 0; sc.air = 0; if (sc.k > total) n.scr = null; }
    }
    n.y = L.surfaceY(n.x, n.z, 0);
  }
  // ----- the children's line at a grid: the first one stands on the start spot and hops, the others wait behind it toward -X.  Back from the far end the
  // child walks round beside the line to the end of it.  Walked straight (no nav): the whole line is on open ground.
  var Q_GAP = 0.7, Q_SIDE = 0.55, Q_SPD = 1.5, Q_REST = 0.8;      // m between children, m beside the line on the way back, m/s, seconds on the start spot
  var Q_OUT = 1.0;                                                 // m the player steps aside after a turn when children are waiting
  // the player just stands on the start spot (as after a hop alone): the child in front cannot get onto it, so it starts from beside the player
  var Q_NEAR = 0.6;                                                // m from the start spot
  function startBlocked(n, g) {
    var pl = S.player, x = g.x - HOP_BACK;
    return !!pl && !pl.ride && pl.level === 0 && Math.hypot(pl.x - x, pl.z - g.z) < Q_NEAR && Math.hypot(n.x - x, n.z - g.z) < Q_NEAR;
  }
  function queueScript(n, sc, dt) {
    var st = sc.st, g = st.g, i = st.q.indexOf(n);
    n.sit = 0;
    if (sc.hop) {
      hopScript(n, sc.hop, dt);
      if (!n.scr) {                                              // (hopScript ends the script it is given: the child stays in the line)
        sc.hop = null; sc.rest = 0; sc.round = true; st.q.splice(i, 1);
        if (!sc.player) { n.scr = sc; st.q.push(n); }
        else if (st.q.length) { n.scr = sc; sc.out = true; }     // the player steps off the start spot: the next one is coming
      }
      return;
    }
    if (sc.out) {
      var oz = g.z - Q_OUT - n.z, om = Math.min(Math.abs(oz), Q_SPD * dt); n.z += oz < 0 ? -om : om; n.h += wrap((oz < 0 ? PI : 0) - n.h) * Math.min(1, dt * 14); n.moving = true;
      if (Math.abs(g.z - Q_OUT - n.z) < 0.02) { n.scr = null; n.moving = false; n.stT = null; }
      n.y = L.surfaceY(n.x, n.z, 0); return;
    }
    if (clock.now > sc.until && st.q.length > 2) { n.scr = null; n.moving = false; releaseRef(n); n.wanderAt = clock.now + 0.3; return; }      // (two stay, so that there is a line)
    var tx = g.x - HOP_BACK - Q_GAP * i, tz = g.z;
    if (sc.round && n.x - tx > 0.1) { tz += Q_SIDE; tx = Math.max(tx, n.x - 0.35); }
    var dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz), blocked = i === 0 && !sc.player && d > 0.04 && startBlocked(n, g);
    if (d > 0.04 && !blocked) {
      var m = Math.min(d, Q_SPD * dt); n.x += dx / d * m; n.z += dz / d * m; n.h += wrap(Math.atan2(dx, dz) - n.h) * Math.min(1, dt * 10); n.moving = true; n.runK = 0;
    } else {
      n.moving = false; sc.round = false; n.h += wrap(PI / 2 - n.h) * Math.min(1, dt * 8);
      if (i === 0 && (sc.rest += dt) >= Q_REST) sc.hop = { type: 'hopscotch', g: g, k: blocked ? 0 : 1, t: 0, sx: n.x, sz: n.z, air: 0, one: false };
    }
    n.y = L.surfaceY(n.x, n.z, 0);
  }
  // for the sounds (audio.js), which only look: the lines at the grids and the games at the hoops
  B.scotchLines = function () { return A.scotch; };
  B.hoopGames = function () { return A.hoops; };
  // the grid whose start spot is within d of (x, z), or null
  B.hopNear = function (x, z, d) {
    var l = L.play.hopscotch;
    for (var i = 0; i < l.length; i++) if (Math.hypot(l[i].x - HOP_BACK - x, l[i].z - z) < d) return l[i];
    return null;
  };
  // the player's turn at a grid: a stand-in in the children's own line.  Alone there it hops at once, else it walks to the back and waits its turn
  B.hopStart = function (g, x, z, h) {
    var p = P.player(), st = null, i;
    for (i = 0; i < A.scotch.length; i++) if (A.scotch[i].g === g) st = A.scotch[i];
    var hop = st.q.length ? null : { type: 'hopscotch', g: g, k: 0, t: 0, sx: x, sz: z, air: 0, one: false };
    var r = { stT: 'scotch', stO: st, stI: -1, scr: { type: 'scotch', st: st, player: true, hop: hop, rest: 0, round: true, out: false, until: Infinity }, x: x, y: L.surfaceY(x, z, 0), z: z, h: h, s: p.s, sit: 0, moving: false, runK: 0, back: { x: g.x - HOP_BACK, z: g.z } };
    st.q.push(r);
    return r;
  };

  // ----- the player on a swing or the slide: a stand-in (r) is run through the children's own script, so the motion, the reservation and the release are theirs
  // the nearest free swing seat within d of (x, z), or -1; .taken = a seat that close is in use.  The player cannot walk into the area under a swing frame (layout.js, 2 m to each side),
  // so the distance is measured to the stretch the seat swings through (SWEEP to each side of its rest point), not to the rest point
  var SWEEP = 1.2, SWING_BACK = 2.4;      // SWING_BACK: where the player gets off, this far in front of / behind the rest point (just outside that area)
  B.swingNear = function (x, z, d) {
    var sl = L.swingList || [], best = -1, bd = d * d, taken = false, i, dd;
    for (i = 0; i < sl.length; i++) {
      var dz = Math.max(0, Math.abs(sl[i].z - z) - SWEEP); dd = (sl[i].x - x) * (sl[i].x - x) + dz * dz;
      if (dd >= d * d) continue;
      if (sl[i].taken) taken = true; else if (dd < bd) { bd = dd; best = i; }
    }
    return { i: best, taken: taken };
  };
  // ----- the line at the foot of the ladder.  Who waits there now is ahead of a player who asks for a turn (player.js: ride.line);
  // children who come later stand behind the player
  function slideWaits(n) { return n.stT === 'slide' && n.act === 'recess' && !n.hidden && !n.arrived && !n.path && !n.scr && !!n.dest && n.node === n.dest.i; }
  B.slideSpot = function (rank) { return { x: A.slideFoot.x + (rank % 2 ? 0.4 : -0.4), z: A.slideFoot.z - 0.8 - 0.7 * rank }; };
  B.slideLine = function () { return npcs.filter(slideWaits); };
  // drops those who have gone up the ladder (or left); returns how many are still ahead
  B.slideAhead = function (line) { for (var i = line.length - 1; i >= 0; i--) if (!slideWaits(line[i])) line.splice(i, 1); return line.length; };
  // beside the foot of the ladder, or beside the end of the line
  B.slideNear = function (x, z, d) {
    if (Math.hypot(A.slideFoot.x - x, A.slideFoot.z - z) < d) return true;
    if (Math.abs(A.slideFoot.x - x) > 3 || Math.abs(A.slideFoot.z - z) > 5) return false;
    var n = B.slideLine().length; if (!n) return false;
    var q = B.slideSpot(n); return Math.hypot(q.x - x, q.z - z) < d;
  };
  B.slideBusy = function () { return clock.now - slideLast < SLIDE_GAP; };
  function playerWaits() { var r = S.player && S.player.ride; return r && r.type === 'wait' ? r : null; }
  // i: the swing seat, or -1 for the slide
  B.rideStart = function (i, x, z, h) {
    var p = P.player(), r = { stT: 'slide', stO: null, stI: i, scr: null, x: x, y: 0, z: z, h: h, s: p.s, sit: 0, moving: false, runK: 0, from: { x: x, z: z }, path: null, node: -1, dest: null, wanderAt: 0, rEnd: 0 };
    if (i >= 0) {
      var sd = L.swingList[i]; sd.taken = p; sd.target = 0.8; r.stT = 'swing'; r.stO = sd;
      r.scr = { type: 'swing', ph: 0, t: 0, dur: Infinity, sd: sd };
      var back = L.resolve(sd.x, sd.z + (z > sd.z ? SWING_BACK : -SWING_BACK), 0.35, false, 0); r.back = { x: back.x, z: back.z };      // off on the side they got on from
    } else { slideN++; slideLast = clock.now; r.scr = { type: 'slide', ph: 0, t: 0, ending: true }; }
    return r;
  };
  // one step of the ride (dt = 0: only put the stand-in where the seat is now).  false = it is over
  B.rideStep = function (r, dt) { if (r.scr) B.script(r, clock.fast ? dt * 5 : dt); return !!r.scr; };
  // where the ride leaves somebody who is taken off it at once; the seat or the place is given back
  B.rideDrop = function (r) {
    var sp = r.back || A.slideFoot;
    if (r.stT) releaseRef(r);
    r.scr = null; return sp;
  };
  // the player's pose (B.pose leaves the player alone): the children's swing / slide pose, eased the same way; scr null = back to standing.  false = nothing left to ease
  B.ridePose = function (n, scr, dt) {
    clearT(); if (scr) ridePose(scr, clock.now);
    easePose(n, dt);
    if (scr || Math.abs(n.hp) + Math.abs(n.ln) + n.wL + n.wR + Math.abs(n.zL) + Math.abs(n.zR) + Math.abs(n.lL) + Math.abs(n.lR) + Math.abs(n.kL) + Math.abs(n.kR) > 0.01) return true;
    B.clearPose(n); return false;
  };
  B.clearPose = function (n) { n.hy = n.hp = n.aL = n.aR = n.wL = n.wR = n.zL = n.zR = n.lL = n.lR = n.kL = n.kR = n.ln = n.jy = n.sx = n.mo = n.chew = 0; };

  // ----- tag: one chaser per arena; runners flee, the chaser swaps when it touches somebody
  // The player joins by running into a child of a game (walking does not count): a.it is then S.player and that game's
  // children flee the player.  Touching one of them passes "it" to that child.  a.joined: the player is in that game until they
  // leave the arena or the children are gone (recess over, time jump); meanwhile only the child who is "it" can make them "it",
  // and that child chases the player too while the player stands inside the arena: whoever is nearest, and TAG_HUNT seconds
  // after the player passed "it" on (a.hunt), the player only.
  var TAG_TOUCH = 1.0, TAG_RUN = 5.6, TAG_LEAVE = 3;      // m; m/s (above walking pace); m outside the arena
  var TAG_HUNT = 8;                                        // s
  var OH_S = 1.5, OH_GOAL = 8;                             // s the surprised mouth lasts; m from the basket within which the children see the player's goal
  function surprise(n) { n.ohUntil = clock.now + OH_S; }   // (only drawing reads it)
  B.playerIt = function () { for (var i = 0; i < A.arenas.length; i++) if (S.player && A.arenas[i].it === S.player) return true; return false; };
  function touching(m) { var pl = S.player; return !!m.scr && m.scr.type === 'tag' && Math.hypot(m.x - pl.x, m.z - pl.z) < TAG_TOUCH; }
  function playerJoins(a, now) {
    var pl = S.player, mem = a.members;
    if (!pl || pl.level || pl.ride || pl.seat || B.playerIt()) return;
    if (a.joined ? now < a.cool : !(pl.running && pl.speed >= TAG_RUN)) return;
    for (var i = 0; i < mem.length; i++) {
      if ((a.joined && mem[i] !== a.it) || !touching(mem[i])) continue;
      a.it = pl; a.joined = true; a.cool = now + 1.4; surprise(pl); if (S.hud) S.hud.toast('You\u2019re it!', 2.4);
      return;
    }
  }
  function playerTags(a, now) {                            // the player is "it"
    var pl = S.player, mem = a.members;
    if (now < a.cool || pl.ride || pl.seat) return;
    for (var i = 0; i < mem.length; i++) {
      if (!touching(mem[i])) continue;
      a.it = mem[i]; surprise(a.it); a.cool = now + 1.4; a.hunt = now + TAG_HUNT; if (S.hud) S.hud.toast('Tagged! ' + mem[i].name.split(' ')[0] + ' is it', 2.4);
      return;
    }
  }
  function chaseable(a) {                                   // a player in the game whom the child who is "it" can run to
    var pl = S.player;
    return a.joined && !!pl && !pl.level && !pl.inside && !pl.ride && !pl.seat && pl.x > a.x0 && pl.x < a.x1 && pl.z > a.z0 && pl.z < a.z1;
  }
  function playerGone(a) {
    var pl = S.player;
    return pl.level || pl.inside || pl.x < a.x0 - TAG_LEAVE || pl.x > a.x1 + TAG_LEAVE || pl.z < a.z0 - TAG_LEAVE || pl.z > a.z1 + TAG_LEAVE;
  }
  function updateArenas(dt) {
    var now = clock.now, i, j, a, m, o;
    for (var ai = 0; ai < A.arenas.length; ai++) {
      a = A.arenas[ai]; var mem = a.members, cnt = 0;
      for (i = 0; i < mem.length; i++) if (mem[i].scr && mem[i].scr.type === 'tag') cnt++;
      var mine = !!S.player && a.it === S.player;
      if (a.joined && (!cnt || playerGone(a))) { a.joined = false; if (mine) { a.it = null; mine = false; } }
      if (!cnt) continue;
      if (mine) playerTags(a, now); else playerJoins(a, now);
      mine = !!S.player && a.it === S.player;
      if (!mine && (!a.it || a.it.stO !== a || !a.it.scr)) { a.it = null; for (i = 0; i < mem.length; i++) if (mem[i].scr) { a.it = mem[i]; break; } a.cool = now + 1.0; }
      for (i = 0; i < mem.length; i++) {
        m = mem[i]; var sc = m.scr; if (!sc || sc.type !== 'tag') continue;
        var tx = 0, tz = 0, spd = 0, dx, dz, d, after = false;      // after: chasing the player
        if (m === a.it) {
          var best = 1e9, tgt = null;
          for (j = 0; j < mem.length; j++) { o = mem[j]; if (o === m || !o.scr) continue; d = Math.hypot(o.x - m.x, o.z - m.z); if (d < best) { best = d; tgt = o; } }
          if (chaseable(a)) { d = Math.hypot(S.player.x - m.x, S.player.z - m.z); if (d < best || now >= a.hunt) { best = d; tgt = S.player; after = true; } }
          if (tgt) {
            dx = tgt.x - m.x; dz = tgt.z - m.z; d = Math.max(0.01, best); tx = dx / d; tz = dz / d; spd = now < a.cool ? 0.4 : 4.6;
            if (!after && d < 0.85 && now >= a.cool) { a.it = tgt; surprise(tgt); a.cool = now + 1.4; }      // (the player: playerJoins)
          }
        } else if (a.it) {
          dx = m.x - a.it.x; dz = m.z - a.it.z; d = Math.max(0.01, Math.hypot(dx, dz));
          sc.ang += (rnd() - 0.5) * 6 * dt;
          var fl = d < 7 ? 1 : 0.15;
          tx = dx / d * fl + Math.sin(sc.ang) * 0.9; tz = dz / d * fl + Math.cos(sc.ang) * 0.9;
          spd = d < 7 ? 4.4 : 2.2;
        }
        // keep inside the arena: steer away from the edges (not when after the player, who may stand right by one)
        var mg = after ? 0 : 1.8;
        if (m.x < a.x0 + mg) tx += (a.x0 + mg - m.x); else if (m.x > a.x1 - mg) tx -= (m.x - (a.x1 - mg));
        if (m.z < a.z0 + mg) tz += (a.z0 + mg - m.z); else if (m.z > a.z1 - mg) tz -= (m.z - (a.z1 - mg));
        for (j = 0; j < mem.length; j++) {                          // do not pile up
          o = mem[j]; if (o === m || !o.scr) continue; dx = m.x - o.x; dz = m.z - o.z; d = dx * dx + dz * dz;
          if (d < 0.64 && d > 1e-4) { d = Math.sqrt(d); tx += dx / d * (0.8 - d) * 3; tz += dz / d * (0.8 - d) * 3; }
        }
        var len = Math.hypot(tx, tz); if (len < 1e-3) { len = 1; tx = 0; tz = 0; spd = 0; }
        var want = spd * m.speedMul; sc.vx = ez(sc.vx, tx / len * want, Math.min(1, dt * 7)); sc.vz = ez(sc.vz, tz / len * want, Math.min(1, dt * 7));
        m.x = clamp(m.x + sc.vx * dt, a.x0 + 0.3, a.x1 - 0.3); m.z = clamp(m.z + sc.vz * dt, a.z0 + 0.3, a.z1 - 0.3);
        var sp = Math.hypot(sc.vx, sc.vz);
        if (sp > 0.3) { m.h += wrap(Math.atan2(sc.vx, sc.vz) - m.h) * Math.min(1, dt * 10); }
        m.runK = ez(m.runK, sp > 2.5 ? 1 : 0, Math.min(1, dt * 8)); m.moving = sp > 0.3;
        L.surface(m); m.y += m.yo;
        if (now > sc.until && !a.joined) { endTag(m); }      // (nobody drops out while the player is in the game)
      }
    }
  }
  function endTag(m) { m.scr = null; m.moving = false; m.runK = 0; releaseRef(m); m.wanderAt = clock.now + 0.2; }

  // ----- the ball games
  function ballAt(g, x, y, z) { g.ball.x = x; g.ball.y = y; g.ball.z = z; P.setBall(g.ball.k, x, y, z); }
  function updateHoops(dt) {
    for (var gi = 0; gi < A.hoops.length; gi++) {
      var g = A.hoops[gi], b = g.ball, cnt = 0, i, h = b.holder;
      for (i = 0; i < 4; i++) if (g.m[i] && g.m[i].stO === g && !g.m[i].path && !g.m[i].scr) cnt++;
      if (!cnt) { P.hideBall(b.k); b.holder = null; continue; }
      if (!h || h.stO !== g || h.path || h.scr) { b.holder = h = null; for (i = 0; i < 4; i++) if (g.m[i] && !g.m[i].path && !g.m[i].scr) { h = b.holder = g.m[i]; break; } b.st = 'hold'; b.t = 0; if (!h) continue; }
      b.t += dt;
      var r = g.rim;
      if (b.st === 'hold') {                                       // dribble beside the right hand
        var ph = (b.t % 0.56) / 0.56, hy = 0.14 + 0.72 * Math.abs(Math.sin(ph * PI)) ;
        ballAt(g, h.x + Math.sin(h.h) * 0.32 - Math.cos(h.h) * 0.2 * h.s, hy, h.z + Math.cos(h.h) * 0.32 + Math.sin(h.h) * 0.2 * h.s);
        h.dribY = hy;
        if (b.t > 3.2 + (h.id % 3)) { b.st = 'shot'; b.t = 0; b.fx = b.x; b.fy = 1.9 * h.s / 1.2; b.fz = b.z; h.faceTo = Math.atan2(r.x - h.x, r.z - h.z); }
      } else if (b.st === 'shot') {                                // a high arc into the hoop
        var u = Math.min(1, b.t / 1.25), sx = b.fx + (r.x - b.fx) * u, sz = b.fz + (r.z - b.fz) * u, sy = b.fy + (r.y - b.fy) * u + Math.sin(u * PI) * 1.6;
        ballAt(g, sx, sy, sz); h.n = h.n || 0;
        if (u >= 1) {
          b.st = 'drop'; b.t = 0;
          for (i = 0; i < 4; i++) { var w = g.m[i]; if (w && w.stO === g && w.arrived && !w.path && !w.scr) surprise(w); }      // (the basket: this game's players)
        }
      } else if (b.st === 'drop') {                                // falls through, bounces once, rolls to a team mate
        var u2 = Math.min(1, b.t / 0.55); ballAt(g, r.x, 0.14 + (r.y - 0.14) * (1 - u2 * u2), r.z);
        if (u2 >= 1) {
          var nx = null, k0 = Math.floor(rnd() * 4);
          for (i = 0; i < 4; i++) { var c = g.m[(i + k0) % 4]; if (c && c !== h && !c.path && !c.scr) { nx = c; break; } }
          b.to = nx || h; b.st = 'pass'; b.t = 0; b.fx = r.x; b.fz = r.z;
        }
      } else {                                                     // pass: a chest pass in a low arc
        var u3 = Math.min(1, b.t / 0.9), tx = b.to.x + Math.sin(b.to.h) * 0.3, tz = b.to.z + Math.cos(b.to.h) * 0.3;
        ballAt(g, b.fx + (tx - b.fx) * u3, 0.14 + (0.9 - 0.14) * u3 + Math.sin(u3 * PI) * 0.5, b.fz + (tz - b.fz) * u3);
        if (u3 >= 1) { b.holder = b.to; b.st = 'hold'; b.t = 0; }
      }
    }
  }
  function updateKicks(dt) {
    for (var gi = 0; gi < A.kicks.length; gi++) {
      var g = A.kicks[gi], b = g.ball, cnt = 0, i, h = b.holder;
      for (i = 0; i < 5; i++) if (g.m[i] && g.m[i].stO === g && !g.m[i].path && !g.m[i].scr) cnt++;
      if (cnt < 2) { P.hideBall(b.k); b.holder = null; b.st = 'wait'; continue; }
      if (!h || h.stO !== g || h.path || h.scr) { b.holder = h = null; for (i = 0; i < 5; i++) if (g.m[i] && !g.m[i].path && !g.m[i].scr) { h = b.holder = g.m[i]; break; } b.st = 'wait'; b.t = 0; if (!h) continue; }
      b.t += dt;
      if (b.st === 'wait') {
        ballAt(g, h.x + Math.sin(h.h) * 0.5, 0.12, h.z + Math.cos(h.h) * 0.5);
        if (b.t > 1.4 + (h.id % 4) * 0.2) {
          var k0 = Math.floor(rnd() * 5), nx = null;
          for (i = 0; i < 5; i++) { var c = g.m[(i + k0) % 5]; if (c && c !== h && !c.path && !c.scr && c.stO === g) { nx = c; break; } }
          if (!nx) { b.t = 0; continue; }
          b.to = nx; b.st = 'kick'; b.t = 0; b.fx = b.x; b.fz = b.z; h.kickT = 0; h.faceTo = Math.atan2(nx.x - h.x, nx.z - h.z);
          b.dur = 0.7 + Math.hypot(nx.x - h.x, nx.z - h.z) * 0.12;
        }
      } else {
        var u = Math.min(1, (b.t - 0.18) / b.dur);
        if (b.t < 0.18) { h.kickT = b.t / 0.18; ballAt(g, b.fx, 0.12, b.fz); }
        else {
          var tx = b.to.x + Math.sin(b.to.h) * 0.5, tz = b.to.z + Math.cos(b.to.h) * 0.5;
          ballAt(g, b.fx + (tx - b.fx) * u, 0.12 + Math.abs(Math.sin(u * PI * 2)) * 0.35 * (1 - u * 0.5), b.fz + (tz - b.fz) * u);
          h.kickT = Math.max(-1, 1 - (b.t - 0.18) * 4);
          if (u >= 1) { b.holder = b.to; b.st = 'wait'; b.t = 0; b.to.faceTo = Math.atan2(h.x - b.to.x, h.z - b.to.z); }
        }
      }
    }
  }

  // who faces what in the ball games.  This is simulation (the ball is placed relative to the holder's heading), so it is decided here and never while drawing:
  // the holder looks at the rim while dribbling (the shot turns him in updateHoops), everybody else watches the ball
  function faceBalls() {
    var gi, i, g, b, m, h;
    for (gi = 0; gi < A.hoops.length; gi++) {
      g = A.hoops[gi]; b = g.ball; h = b.holder; if (!h) continue;
      for (i = 0; i < 4; i++) {
        m = g.m[i]; if (!m || m.stO !== g || !m.arrived || m.path || m.scr) continue;
        if (m !== h) m.faceTo = Math.atan2(b.x - m.x, b.z - m.z);
        else if (b.st === 'hold') m.faceTo = Math.atan2(g.rim.x - m.x, g.rim.z - m.z);
        else if (b.st !== 'shot') m.faceTo = Math.atan2(b.x - m.x, b.z - m.z);
      }
    }
    for (gi = 0; gi < A.kicks.length; gi++) {
      g = A.kicks[gi]; b = g.ball; h = b.holder; if (!h) continue;
      for (i = 0; i < 5; i++) { m = g.m[i]; if (m && m !== h && m.stO === g && m.arrived && !m.path && !m.scr) m.faceTo = Math.atan2(b.x - m.x, b.z - m.z); }
    }
  }

  // ----- PE in the gym: 40 s of laps, 40 s of jumping jacks, 40 s of ball passing, repeated
  var pePhase = -1, peBalls = [];
  function updatePE(dt) {
    var ph = Math.floor((clock.now % 120) / 40), i, n;
    var gym = nav.spots['special:gym'];
    if (ph !== pePhase) {
      pePhase = ph;
      for (i = 0; i < npcs.length; i++) {
        n = npcs[i]; if (n.kind !== 'student' || n.act !== 'specials' || n.spRoom !== 'gym') continue;
        if (ph === 0) { if (!n.path && n.dest && n.dest.key === 'special:gym') { n.peHome = n.dest; n.peOn = 1; n.lap = (n.seatIdx * 3) % peRing.length; n.spdF = 0.72; n.lineUp = false; core.goTo(n, peRing[n.lap], 0.1 * (n.seatIdx % 5)); } }
        else if (n.peOn) { n.peOn = 0; n.spdF = 1; core.goTo(n, n.peHome, 0.2 * (n.seatIdx % 4)); }
      }
    }
    if (ph === 0) {
      for (i = 0; i < npcs.length; i++) {
        n = npcs[i]; if (n.peOn !== 1 || n.path || n.act !== 'specials') continue;
        n.lap = (n.lap + 1) % peRing.length; core.goTo(n, peRing[n.lap], 0);
      }
    }
  }
  var peSeq = 0;
  // balls for the PE passing phase: pairs of neighbouring spots (x, x+4)
  function updatePEBalls() {
    var gym = nav.spots['special:gym']; if (!gym) return;
    var any = false, used = 0;
    if (pePhase === 2) {
      for (var a = 0; a < 10; a++) {
        var ia = Math.floor(a / 5) * 10 + (a % 5), ib = ia + 5;       // columns (0,1) and (2,3), same row
        var pa = null, pb = null;
        for (var i = 0; i < npcs.length; i++) { var n = npcs[i]; if (n.act === 'specials' && n.spRoom === 'gym' && !n.path && !n.hidden) { if (n.dest === gym[ia]) pa = n; else if (n.dest === gym[ib]) pb = n; } }
        var k = BALL.pe + a;
        if (pa && pb) {
          var cyc = (clock.now * 0.7 + a * 0.37) % 2, u = cyc % 1, from = cyc < 1 ? pa : pb, to = cyc < 1 ? pb : pa;
          P.setBall(k, from.x + (to.x - from.x) * u, 1.0 + Math.sin(u * PI) * 0.9, from.z + (to.z - from.z) * u);
          pa.ballU = pb.ballU = u; pa.ballTo = cyc >= 1; pb.ballTo = cyc < 1; pa.ballMate = pb; pb.ballMate = pa; any = true; used++;
        } else P.hideBall(k);
      }
    } else if (peSeq) { for (var q = 0; q < 10; q++) P.hideBall(BALL.pe + q); }
    peSeq = pePhase === 2 ? 1 : 0;
  }

  // ================================================================ loose balls the player can kick
  var loose = [], LHOME = [[-70, -30], [-98, -38], [43.5, -45], [-36, -44]];
  var lpx = 0, lpz = 0, lpl = 0;
  var LR = 0.12, KICK_R2 = 0.42 * 0.42, FRIC = 4, GRAV = 9.8, LSTEP = 1 / 30;
  for (var li = 0; li < LHOME.length; li++) loose.push({ k: LOOSE0 + li, x: LHOME[li][0], y: LR, z: LHOME[li][1], vx: 0, vy: 0, vz: 0, mov: false, cool: 0, home: { x: LHOME[li][0], z: LHOME[li][1] } });
  function looseHome(b) { b.x = b.home.x; b.z = b.home.z; b.y = LR; b.vx = b.vy = b.vz = 0; b.mov = false; b.cool = 0; P.setBall(b.k, b.x, b.y, b.z); }
  function looseStep(b, h) {
    var sp, r, wb = L.worldBox, nx, nz, dn, ox = b.x, oz = b.z, st;
    if (b.y <= LR + 1e-4 && b.vy <= 0) {
      b.y = LR; b.vy = 0; sp = Math.hypot(b.vx, b.vz);
      if (sp - FRIC * h < 0.05) {
        b.vx = b.vz = 0; b.mov = false;
        if (L.stairAt(b.x, b.z)) looseHome(b);          // safety net: never rest where the player cannot kick it
        return;
      }
      sp = (sp - FRIC * h) / sp; b.vx *= sp; b.vz *= sp;
    } else {
      b.vy -= GRAV * h; b.y += b.vy * h;
      if (b.exact) b.y += 0.5 * GRAV * h * h;      // (the player's ball: a shot lands where it was aimed at any frame rate)
      if (b.y < LR) { b.y = LR; if (b.vy < -1.2) b.vy = -b.vy * 0.7; else b.vy = 0; }
    }
    b.x += b.vx * h; b.z += b.vz * h;
    r = L.resolve(b.x, b.z, LR, false, 0);
    nx = r.x - b.x; nz = r.z - b.z;
    if (nx * nx + nz * nz > 1e-8) {
      dn = Math.hypot(nx, nz); nx /= dn; nz /= dn;
      sp = b.vx * nx + b.vz * nz;
      if (sp < 0) { b.vx -= 2 * sp * nx; b.vz -= 2 * sp * nz; }
      b.vx *= 0.55; b.vz *= 0.55; b.x = r.x; b.z = r.z;
    }
    if (L.stairAt(b.x, b.z)) {          // stair footprints are solid for balls: back to where it was, bounce off the side it hit
      nx = !!L.stairAt(b.x, oz); nz = !!L.stairAt(ox, b.z);
      if (nx || !nz) b.vx = -b.vx * 0.55; else b.vx *= 0.55;
      if (nz || !nx) b.vz = -b.vz * 0.55; else b.vz *= 0.55;
      b.x = ox; b.z = oz;
    }
    if (b.x < wb.x0 + 1) { b.x = wb.x0 + 1; b.vx = Math.abs(b.vx) * 0.55; } else if (b.x > wb.x1 - 1) { b.x = wb.x1 - 1; b.vx = -Math.abs(b.vx) * 0.55; }
    if (b.z < wb.z0 + 1) { b.z = wb.z0 + 1; b.vz = Math.abs(b.vz) * 0.55; } else if (b.z > wb.z1 - 1) { b.z = wb.z1 - 1; b.vz = -Math.abs(b.vz) * 0.55; }
  }
  function looseKick(b, vx, vz, vy) { b.vx = vx; b.vz = vz; b.vy = vy; b.cool = 0.25; b.mov = true; if (vy > 0) b.y = LR + 0.01; }
  // the player runs or walks into a lying or rolling ball: off it goes.  (sdx, sdz, seg): the way the player came this frame
  function footKick(b, pl, px, pz, sdx, sdz, seg) {
    var dx = b.x - px, dz = b.z - pz, d2 = dx * dx + dz * dz, t, d, hx, hz, v;
    if (d2 >= KICK_R2 && seg > 1e-6 && seg < 9) {          // the player moved this frame: test the swept path as well, so a run cannot skip over a ball
      t = ((b.x - lpx) * sdx + (b.z - lpz) * sdz) / seg; t = t < 0 ? 0 : t > 1 ? 1 : t;
      dx = b.x - (lpx + sdx * t); dz = b.z - (lpz + sdz * t); d2 = dx * dx + dz * dz;
    }
    if (d2 >= KICK_R2 || b.y >= 0.6) return;
    hx = Math.sin(pl.heading); hz = Math.cos(pl.heading); d = Math.sqrt(d2);
    if (d > 0.02 && dx * hx + dz * hz > 0) { dx = dx / d + hx; dz = dz / d + hz; d = Math.hypot(dx, dz); }
    else { dx = hx; dz = hz; d = 1; }
    v = Math.min(14, 1 + 1.3 * pl.speed);                  // a little faster than the player, so the ball rolls ahead instead of staying under the feet
    looseKick(b, dx / d * v, dz / d * v, pl.running && pl.speed > 7 ? 2.2 : 0);
  }
  // called once per frame with the game time that passed (fast mode: five times the frame time)
  B.loose = function (dt, px, pz, plevel) {
    var pl = S.player, can = !!pl && plevel === 0 && !pl.seat && pl.moving, i, b, dx, dz, n, h, t, sp;
    var sdx = px - lpx, sdz = pz - lpz, seg = sdx * sdx + sdz * sdz; if (lpl !== plevel) seg = 0;
    for (i = 0; i < loose.length; i++) {
      b = loose[i];
      if (b.cool > 0) b.cool -= dt;
      if (can && b.cool <= 0) footKick(b, pl, px, pz, sdx, sdz, seg);
      if (b.mov) {
        sp = Math.hypot(b.vx, b.vz);
        n = Math.max(Math.ceil(dt / LSTEP), Math.ceil(sp * dt / 0.2)); if (n > 80) n = 80; h = dt / n;
        for (t = 0; t < n && b.mov; t++) looseStep(b, h);
        P.setBall(b.k, b.x, b.y, b.z);
      } else if (b.cool <= 0 && (b.x - b.home.x) * (b.x - b.home.x) + (b.z - b.home.z) * (b.z - b.home.z) > 3600) {
        dx = b.x - px; dz = b.z - pz;
        if (dx * dx + dz * dz > 1600) looseHome(b);
      }
    }
    // the player's own ball is kicked only at a run: walking up to it is for picking it up
    if (mine.cool > 0) mine.cool -= dt;
    if (can && pl.running && !mine.held && !mine.by && mine.cool <= 0) { footKick(mine, pl, px, pz, sdx, sdz, seg); if (mine.cool > 0) { mine.touched = true; mine.soft = mine.shot = false; } }
    lpx = px; lpz = pz; lpl = plevel;
    myBallStep(dt, px, pz);
    fetchSend(dt, px, pz, plevel);
  };

  // ----- the player's own ball, beside the basketball court (the children leave it alone).  It is carried, thrown,
  // kicked at a run, and bounces and rolls like the loose balls; it uses a spare slot of the shared ball mesh (no extra draw call)
  var MB_HOME = { x: 34, z: -43 }, MB_SIZE = 1.3, MB_LIFT = 0.07, PICK_R = 1.3, THROW_V = 5, THROW_UP = 3.6, BOUNCE_KEEP = 0.75;      // MB_LIFT: onto the court surface; BOUNCE_KEEP: of the ground speed at each bounce
  // Shots at the court hoops.  Holding the ball and facing a hoop from in front, the throw is a high arc; nearly on line it is
  // corrected to drop through the rim (more forgiving by touch), up to `miss` degrees further off it flies where the player faces, a
  // little long.  Facing further away from the hoop it is an ordinary throw (to a child on the court, say).
  var RIM_OUT = 0.45, RIM_Y = 2.9, RIM_R = 0.27, BOARD = { half: 0.85, y0: 2.5, y1: 3.5, th: 0.05, keep: 0.6 };
  var SHOT = { near: 0.9, far: 8.5, aim: 25, aimTouch: 35, miss: 8, keep: 0.5, from: 1.2, over: 1.0, longBy: 0.6 };      // m, degrees; over: apex above the rim; keep: of the ground speed at each bounce (falling from high up it does not run away)
  var goals = 0;
  var mine = { exact: true, k: 16, x: MB_HOME.x, y: LR, z: MB_HOME.z, vx: 0, vy: 0, vz: 0, mov: false, held: false, cool: 0, home: MB_HOME };
  function myBallDraw() { P.setBall(mine.k, mine.x, mine.y + (mine.held ? 0 : MB_LIFT), mine.z, MB_SIZE); }
  function myBallStep(dt, px, pz) {
    var n, h, t, vy;
    if (mine.by) {                                      // in a child's hands
      var c = mine.by, cf = 0.14 * c.s + 0.2;
      mine.x = c.x + Math.sin(c.h) * cf; mine.z = c.z + Math.cos(c.h) * cf; mine.y = c.y + 0.61 * c.s;
    } else if (mine.held) {                                    // in the player's hands, in front of the chest
      var p = P.player(), f = 0.14 * p.s + 0.2;
      mine.x = p.x + Math.sin(p.h) * f; mine.z = p.z + Math.cos(p.h) * f; mine.y = p.y + 0.61 * p.s + p.jy;
    } else if (mine.mov) {
      n = Math.min(80, Math.max(Math.ceil(dt / LSTEP), Math.ceil(Math.hypot(mine.vx, mine.vz) * dt / 0.2))); h = dt / n;
      for (t = 0; t < n && mine.mov; t++) {
        var ox = mine.x, oy = mine.y, oz = mine.z;
        vy = mine.vy; looseStep(mine, h); if (!mine.soft) hoopStep(ox, oy, oz);      // (a child's throw back is not a shot)
        if (vy < -1.2 && mine.vy > 0) {
          if (S.audio) S.audio.sfx('bounce', mine.x, mine.z, Math.max(0.25, Math.min(1, -vy / 7)));      // the harder it lands, the louder
          var keep = mine.shot ? SHOT.keep : BOUNCE_KEEP;
          if (mine.soft) { keep = Math.min(1, FETCH.roll / Math.max(0.1, Math.hypot(mine.vx, mine.vz))); mine.vy *= 0.5; }      // a soft pass: it stops close to where it comes down
          mine.vx *= keep; mine.vz *= keep;
        }
      }
    } else if (Math.hypot(mine.x - MB_HOME.x, mine.z - MB_HOME.z) > 60 && Math.hypot(mine.x - px, mine.z - pz) > 40) looseHome(mine);
    myBallDraw();
  }
  // the backboard sends the ball back; coming down through the rim counts
  function hoopStep(ox, oy, oz) {
    var i, hp, d, a, b, face, u, rr = LR * MB_SIZE, y = mine.y + MB_LIFT;
    for (i = 0; i < L.courtHoops.length; i++) {
      hp = L.courtHoops[i]; d = hp.dir;
      a = (ox - hp.x) * d; b = (mine.x - hp.x) * d; face = BOARD.th + rr;
      if (y > BOARD.y0 - rr && y < BOARD.y1 + rr && Math.abs(mine.z - hp.z) < BOARD.half + rr) {
        if (a >= face && b < face) { mine.x = hp.x + d * face; mine.vx *= -BOARD.keep; }
        else if (a <= -face && b > -face) { mine.x = hp.x - d * face; mine.vx *= -BOARD.keep; }
      }
      if (oy + MB_LIFT > RIM_Y && y <= RIM_Y) {
        u = (oy + MB_LIFT - RIM_Y) / (oy - mine.y);
        if (Math.hypot(ox + (mine.x - ox) * u - hp.x - d * RIM_OUT, oz + (mine.z - oz) * u - hp.z) < RIM_R) {
          goals++; mine.vx *= 0.2; mine.vz *= 0.2;              // the net takes the speed off
          if (S.hud) S.hud.toast('Goal! \uD83C\uDFC0 Baskets: ' + goals, 3);
          if (S.audio) S.audio.sfx('cheer', mine.x, mine.z);
          for (var k = 0; k < npcs.length; k++) {                // the children near enough to see it
            var c = npcs[k];
            if (c.kind === 'student' && !c.hidden && !c.level && Math.hypot(c.x - mine.x, c.z - mine.z) < OH_GOAL && L.rayWall(c.x, 0.6, c.z, mine.x, 0.6, mine.z, 0, 0) >= 1) surprise(c);
          }
        }
      }
    }
  }
  B.goals = function () { return goals; };
  // the hoop a throw from (x, z), facing h, would be a shot at (null: an ordinary throw); sure: it will be corrected to go in
  B.ballAim = function (x, z, h, touch) {
    for (var i = 0; i < L.courtHoops.length; i++) {
      var hp = L.courtHoops[i], rx = hp.x + hp.dir * RIM_OUT, dx = rx - x, dz = hp.z - z, dist = Math.hypot(dx, dz);
      if ((x - hp.x) * hp.dir < 0.3 || dist < SHOT.near || dist > SHOT.far) continue;
      var off = Math.abs(wrap(Math.atan2(dx, dz) - h)) * 180 / PI;
      var sure = touch ? SHOT.aimTouch : SHOT.aim;
      if (off < sure + SHOT.miss) return { x: rx, z: hp.z, dist: dist, sure: off < sure };
    }
    return null;
  };
  B.playerBall = function () { return mine; };
  B.ballReset = function () { mine.held = false; mine.by = null; mine.touched = mine.soft = mine.shot = false; fetcher = null; looseHome(mine); myBallDraw(); };
  // lying still within reach of (x, z), no wall between
  B.ballNear = function (x, z) {
    return !mine.held && !mine.by && !mine.mov && Math.hypot(mine.x - x, mine.z - z) < PICK_R && L.rayWall(x, 0.6, z, mine.x, 0.6, mine.z, 0, 0) >= 1;
  };
  B.ballPick = function () { mine.held = true; mine.mov = false; mine.touched = true; mine.soft = mine.shot = false; };
  // thrown the way the player faces; a running throw goes further
  B.ballThrow = function (x, z, h, speed, touch) {
    mine.touched = true; mine.soft = false;
    var shot = B.ballAim(x, z, h, touch);
    if (shot) { shoot(x, z, h, shot); return; }
    var sx = x + Math.sin(h) * 0.4, sz = z + Math.cos(h) * 0.4, v = THROW_V + 0.3 * speed;
    if (L.rayWall(x, 0.9, z, sx, 0.9, sz, 0, 0) < 1) { sx = x; sz = z; }      // (nose to a wall: not through it)
    mine.held = false; mine.x = sx; mine.z = sz; mine.y = 0.9;
    looseKick(mine, Math.sin(h) * v, Math.cos(h) * v, 0); mine.vy = THROW_UP;      // (vy 0: looseKick leaves the height alone)
    myBallDraw();
  };
  function shoot(x, z, h, s) {
    var ty = RIM_Y - MB_LIFT, apex = ty + SHOT.over, up = Math.sqrt(2 * GRAV * (apex - SHOT.from)), t = up / GRAV + Math.sqrt(2 * SHOT.over / GRAV);
    var dx = s.x - x, dz = s.z - z, d = s.dist;
    if (!s.sure) { dx = Math.sin(h); dz = Math.cos(h); d = 1; }
    var v = (s.sure ? s.dist : s.dist + SHOT.longBy) / t;
    mine.held = false; mine.x = x; mine.z = z; mine.y = SHOT.from; mine.shot = true;
    looseKick(mine, dx / d * v, dz / d * v, 0); mine.vy = up;
    myBallDraw();
  }
  // ----- a child brings the ball back.  When the player's ball (one the player has played with) lies beside a child at recess and away from the player,
  // the nearest child who is playing ball or just standing about walks over, picks it up, throws it to the player and walks back.  No random numbers are drawn
  var FETCH = { near: 6, away: 3, far: 20, reach: 0.55, rest: 0.6, pick: 0.45, aim: 0.6, hold: 0.35, short: 1.3, roll: 1.2, give: 7 };      // m and s; short: it comes down this far before the player; give: s before a child gives up a walk
  var fetcher = null, restT = 0;
  function fetching(n) { return !!n && !!n.scr && n.scr.type === 'fetch'; }
  function fetchSend(dt, px, pz, plevel) {
    if (fetcher && !fetching(fetcher)) fetcher = null;
    if (fetcher || !mine.touched || mine.held || mine.by || mine.mov) { restT = 0; return; }
    var d = Math.hypot(mine.x - px, mine.z - pz);
    if (plevel || d < FETCH.away || d > FETCH.far || L.insideBuilding(px, pz, 0) || L.insideBuilding(mine.x, mine.z, 0)) { restT = 0; return; }
    if ((restT += dt) < FETCH.rest) return;
    var best = null, bd = FETCH.near, i, n, nd;
    for (i = 0; i < npcs.length; i++) {
      n = npcs[i];
      if (n.kind !== 'student' || n.act !== 'recess' || n.hidden || n.level || n.path || n.scr || n.talkUntil > clock.now) continue;
      if (n.stT && !((n.stT === 'hoop' || n.stT === 'kick') && n.arrived)) continue;
      nd = Math.hypot(n.x - mine.x, n.z - mine.z);
      if (nd < bd && L.rayWall(n.x, 0.6, n.z, mine.x, 0.6, mine.z, 0, 0) >= 1) { bd = nd; best = n; }
    }
    if (!best) return;
    fetcher = best; best.scr = { type: 'fetch', ph: 'go', t: 0, hx: best.x, hz: best.z, face: best.faceTo };
  }
  function fetchDrop(n) { if (mine.by === n) { mine.by = null; mine.y = LR; mine.touched = false; myBallDraw(); } }
  // one step of the child's walk towards (x, z); true = there (or given up)
  function fetchWalk(n, sc, dt, x, z, reach) {
    var dx = x - n.x, dz = z - n.z, d = Math.hypot(dx, dz), step = Math.min(d, core.STUDENT_SPD * n.speedMul * dt);
    if (d <= reach || sc.t > FETCH.give) { n.moving = false; n.runK = 0; return true; }
    var r = L.resolve(n.x + dx / d * step, n.z + dz / d * step, 0.26, true, 0); n.x = r.x; n.z = r.z; L.surface(n); n.y += n.yo;
    n.h += wrap(Math.atan2(dx, dz) - n.h) * Math.min(1, dt * 10); n.moving = true; n.runK = 0;
    return false;
  }
  function fetchPhase(sc, ph) { sc.ph = ph; sc.t = 0; }
  function fetchScript(n, sc, dt) {
    var pl = S.player, ok;
    sc.t += dt; n.sit = 0;
    if ((sc.ph === 'go' || sc.ph === 'pick') && (mine.held || mine.mov)) fetchPhase(sc, 'back');      // the player got there first
    if (sc.ph === 'go') {
      if (fetchWalk(n, sc, dt, mine.x, mine.z, FETCH.reach)) fetchPhase(sc, Math.hypot(mine.x - n.x, mine.z - n.z) <= FETCH.reach ? 'pick' : 'back');
    } else if (sc.ph === 'pick') {
      n.moving = false;
      if (sc.t >= FETCH.pick) { mine.by = n; fetchPhase(sc, 'aim'); }
    } else if (sc.ph === 'aim') {
      n.moving = false; n.h += wrap(Math.atan2(pl.x - n.x, pl.z - n.z) - n.h) * Math.min(1, dt * 8);
      if (sc.t >= FETCH.aim) {
        ok = !pl.level && !pl.inside && Math.hypot(pl.x - n.x, pl.z - n.z) <= FETCH.far + FETCH.near && L.rayWall(n.x, 0.9, n.z, pl.x, 0.9, pl.z, 0, 0) >= 1;
        if (ok) { fetchThrow(n, pl.x, pl.z); fetchPhase(sc, 'throw'); }
        else { fetchDrop(n); fetchPhase(sc, 'back'); }      // the player has gone: put it down
      }
    } else if (sc.ph === 'throw') {
      n.moving = false;
      if (sc.t >= FETCH.hold) fetchPhase(sc, 'back');
    } else if (fetchWalk(n, sc, dt, sc.hx, sc.hz, 0.05)) { n.scr = null; n.faceTo = sc.face; }
  }
  // a lob that comes down just before the player
  function fetchThrow(n, px, pz) {
    var dx = px - n.x, dz = pz - n.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    var tx = px - ux * Math.min(FETCH.short, d * 0.5), tz = pz - uz * Math.min(FETCH.short, d * 0.5);
    var from = 0.9, apex = from + 0.7 + Math.min(1.5, d * 0.08), up = Math.sqrt(2 * GRAV * (apex - from)), t = up / GRAV + Math.sqrt(2 * (apex - LR) / GRAV);
    mine.by = null; mine.x = n.x; mine.z = n.z; mine.y = from; mine.touched = mine.shot = false; mine.soft = true;
    looseKick(mine, (tx - n.x) / t, (tz - n.z) / t, 0); mine.vy = up;
    myBallDraw();
  }
  B.looseBalls = function () { return loose; };
  B.kickLoose = function (i, vx, vz, vy) { var b = loose[i]; if (b) looseKick(b, vx, vz, vy || 0); };

  // ================================================================ per sim step
  var armT = 0;
  B.update = function (dt) {
    updateLunch(dt);
    // stations: start once the kid has arrived on its spot, end when the time is up
    var now = clock.now, slideRank = 0, backRank = 0;
    for (var i = 0; i < npcs.length; i++) {
      var n = npcs[i];
      if (n.lphase === -1 && n.act === 'lunch' && !n.hidden && !n.path && cafeIn && n.node === cafeIn.i) joinLine(n);
      if (n.stT && n.act === 'recess' && !n.hidden) {
        if (!n.arrived && !n.path && !n.scr && n.dest && n.node === n.dest.i) {
          var pw = n.stT === 'slide' ? playerWaits() : null, behind = !!pw && !(pw.line && pw.line.indexOf(n) >= 0);
          if (n.stT === 'slide' && (now - slideLast < SLIDE_GAP || behind)) {      // one child at a time up the ladder: the next ones queue behind the foot of it (those who came after a waiting player behind the player)
            var q = B.slideSpot(behind && pw.line ? pw.line.length + 1 + backRank++ : slideRank++), qdx = q.x - n.x, qdz = q.z - n.z, qd = Math.hypot(qdx, qdz);
            if (qd > 0.06) {                                           // walk to the place in the queue (never jump)
              var qs2 = Math.min(qd, 2.2 * dt); n.x += qdx / qd * qs2; n.z += qdz / qd * qs2; n.h += wrap(Math.atan2(qdx, qdz) - n.h) * Math.min(1, dt * 10);
              n.moving = true; n.runK = 0;
            } else { n.moving = false; n.faceTo = 0; }
          } else { n.arrived = true; startStation(n); }
        }
      }
    }
    updateArenas(dt); updateHoops(dt); updateKicks(dt); faceBalls(); updatePE(dt); drinkUpdate(dt); doorUpdate(); armT += dt;
  };

  // ================================================================ lining up at the classroom door after recess
  // Back from recess a class does not walk to its seats one by one: each child walks to the hall hub in front of the classroom door (doorGo), takes the next
  // free place of the line along the wall (nav.dline) in the order they get there, and waits.  The teacher stands in the doorway facing the line (people.js
  // 'escort:door').  When the whole class is there and the teacher is at the door, or at the latest DL_LEAD game minutes before the class starts, she nods
  // and, DL_NOD seconds later, the line goes in one child after the other (DL_GAP seconds apart) to their own seats.  A child who is late goes straight to
  // the seat.  D.st: 0 gathering, 1 nod given, 2 going in, 3 over.
  var DL_LEAD = B.DL_LEAD = 4.1, DL_NOD = 1.4, DL_GAP = 0.12, DL_SPAN = 1.5;      // DL_SPAN: the whole line is released within this many seconds (a long line gets a shorter gap)
  function dlOf(cl, startT) {
    var D = cl.dl;
    if (!D || D.blk !== startT) D = cl.dl = { blk: startT, st: 0, mem: [], set: 0, tN: 0, tR: 0, nod: false, tAll: 0, tFirst: 0 };
    return D;
  }
  B.doorState = dlOf;
  B.doorGo = function (n, startT) {
    var cl = n.cls, d = nav.dline && nav.dline[cl.id]; if (!d) return null;
    if (dlOf(cl, startT).st !== 0) return null;
    n.dl = 1; return d.gather;
  };
  function seatSpot(n) { return nav.spots['seat:' + n.cls.id][n.seatIdx]; }
  function doorUpdate() {
    var cls = L.classes, now = clock.now, t = clock.t, ci, cl, D, st, i, n, d, tch, at, k, sl, gap;
    for (ci = 0; ci < cls.length; ci++) {
      cl = cls[ci]; D = cl.dl; if (!D || D.st >= 3) continue;
      st = cl.students; d = nav.dline[cl.id];
      if (D.st === 0) {
        for (i = 0; i < st.length; i++) {
          n = st[i];
          if (n.dl === 1 && !n.hidden && !n.path && n.node === d.gather.i) { sl = D.mem.length; D.mem.push(n); n.dl = 2; n.lphase = 1; core.goTo(n, d.slots[sl], 0); if (!D.tFirst) D.tFirst = t; }
          else if (n.dl === 2 && !n.hidden && !n.path) { n.dl = 3; D.set++; if (D.set >= st.length) D.tAll = t; }
        }
        tch = cl.teacher; at = !!tch && !tch.hidden && !tch.path && tch.ctx === 'escort:door' && Math.hypot(tch.x - d.tspot.x, tch.z - d.tspot.z) < 1.0;
        if (!at && cl.hp) { tch = cl.hp.teacher; at = !tch.hidden && !tch.path && tch.ctx === 'escort:door' && Math.hypot(tch.x - nav.dline[cl.hp.id].tspot.x, tch.z - nav.dline[cl.hp.id].tspot.z) < 1.0; }      // the partner at her own door nods this line too (people.js handPairs)
        if (t >= D.blk - DL_LEAD || (D.set >= st.length && at)) { D.st = 1; D.tN = now; D.nod = at; D.tNod = t; if (at) { tch.waveUntil = now + 1.6; if (tch === cl.teacher) { tch.ownT = tch.waveUntil; tch.nodT = 0; } else if (!(tch.ownT > now)) { k = d.slots[Math.max(0, D.mem.length - 1) >> 1]; tch.nodT = tch.waveUntil; tch.nodX = k.x; tch.nodZ = k.z; } } }      // (ownT / nodT / nodX / nodZ: only for the eye, a partner turns to the line she nods in, unless she is nodding her own)
      } else if (D.st === 1) {
        if (now >= D.tN + DL_NOD) {
          D.st = 2; D.tR = now; D.tRel = t;
          gap = Math.min(DL_GAP, DL_SPAN / Math.max(1, D.mem.length));
          for (i = 0; i < D.mem.length; i++) { n = D.mem[i]; if (n.hidden) continue; n.dl = 4; n.lphase = 0; core.goTo(n, seatSpot(n), n.path ? 0 : i * gap); }
          for (i = 0; i < st.length; i++) { n = st[i]; if (n.dl === 1 && !n.hidden) { n.dl = 0; core.goTo(n, seatSpot(n), 0); } }
        }
      } else if (now >= D.tR + D.mem.length * Math.min(DL_GAP, DL_SPAN / Math.max(1, D.mem.length)) + 1.0) D.st = 3;
    }
  }

  var piT = 0;
  B.beginRender = function (px, pz, pl, camT) { B.px = px; B.pz = pz; B.pl = pl; B.camT = camT; updatePEBalls(); };

  // ================================================================ walking in lines
  // A class walking together keeps ~0.9 m between neighbours: nobody overtakes (or crowds) a classmate who is walking
  // the same way just ahead of them, so the class strings out into a loose line behind whoever leads (the teacher on escort).
  B.gate = function (n, spd) {
    var cl = n.cls;
    // Line-up gating ends at the cafeteria door: children in the serving line (1) or carrying a tray to their seat (3) are not gated.
    if (!n.lineUp || !cl || n.lphase === 1 || n.lphase === 3) { n.curSpd = spd; n.gated = false; return spd; }
    var st = cl.students, fx = Math.sin(n.h), fz = Math.cos(n.h), lim = spd, i, m, dx, dz, al, lat, gap = L.stairAt(n.x, n.z) ? 1.3 : 0.9;
    for (i = -1; i < st.length; i++) {
      m = i < 0 ? cl.teacher : st[i];
      if (i < 0 && (m.ctx === 'escort:door' || m.ctx === 'escort:room')) continue;      // a teacher on her own way back to the room after recess does not hold the children up (they may pass her); on the walk back from specials ('escort:back') they stay behind her
      if (m === n || m.hidden || !m.moving || m.level !== n.level) continue;
      dx = m.x - n.x; dz = m.z - n.z; al = dx * fx + dz * fz;
      if (al <= 0.05 || al > gap + 1.5) continue;
      lat = dx * fz - dz * fx; if (lat > 0.55 || lat < -0.55) continue;
      if (Math.sin(m.h) * fx + Math.cos(m.h) * fz < 0.6) continue;               // only people walking the same way
      var mfx = Math.sin(m.h), mfz = Math.cos(m.h), bal = -(dx * mfx + dz * mfz), blat = -(dx * mfz - dz * mfx);     // side by side, both are 'ahead' of each other: only one waits (the lower id goes on)
      if (i >= 0 && m.lineUp && m.lphase !== 1 && m.lphase !== 3 && bal > 0.05 && bal <= gap + 1.5 && blat <= 0.55 && blat >= -0.55 && n.id < m.id) continue;
      var l2 = m.curSpd + (al - gap) * 2.2; if (l2 < 0) l2 = 0; if (l2 < lim) lim = l2;
    }
    n.curSpd = lim; n.gated = lim < spd * 0.9; return lim;     // (gated waiting is not 'stuck': see the watchdog in people.js)
  };

  // ============================================================ drinks of water
  // During a lesson each class now and then sends one child to the drinking fountain in the wing hall (walk, bend over the basin for 3-5 s, walk back, sit down).
  // Own small random generator per class (an LCG seeded once, never the shared people generator), so nothing else in the day changes.
  // The trip is only a goTo to the fountain spot and a goTo back to the seat: a change of the block (people.js) simply sends the child on to the next place.
  var DRINK_MIN = 10, DRINK_SPAN = 15;                 // game minutes between two trips of one class: 10 .. 25
  var DRINK_SEC = 3, DRINK_SPAN_SEC = 2;               // time at the basin (s): 3 .. 5
  var DRINK_MARGIN = 3.0, DRINK_SETTLE = 3.0;          // game minutes that must be left before the child would leave for the next block (besides the trip itself); settle time after a block starts
  var drinkTrips = 0;
  function dkRnd(cl) { var d = cl.dk; d.s = (Math.imul(d.s, 1664525) + 1013904223) >>> 0; return d.s / 4294967296; }
  function drinkInit() { L.classes.forEach(function (cl, ci) { cl.dk = { s: (12345 + ci * 7919) >>> 0, at: 0, rearm: true, kid: null, last: null }; }); }
  function drinkReset() {
    L.classes.forEach(function (cl) { cl.dk.kid = null; cl.dk.rearm = true; });
    var l = nav.spots.fountain || []; for (var i = 0; i < l.length; i++) l[i].busy = null;
  }
  B.drinkTrips = function () { return drinkTrips; };
  function drinkEnd(cl, n) {                           // trip over (finished or given up): free the basin
    var d = n.dr, sp = d && d.sp; if (sp && sp.busy === n) sp.busy = null;
    n.dr = null; cl.dk.kid = null;
  }
  function routeLength(a, b) {
    var r = nav.route(a, b), len = 0; if (!r) return 0;
    for (var i = 1; i < r.length; i++) len += Math.hypot(nav.nodes[r[i]].x - nav.nodes[r[i - 1]].x, nav.nodes[r[i]].z - nav.nodes[r[i - 1]].z);
    return len;
  }
  function seatedNow(n, seat) { return !n.hidden && n.act === 'class' && !n.pend && !n.path && !n.scr && n.dest === seat && n.node === seat.i && n.sit > 0.95 && n.talkUntil <= clock.now; }
  function drinkUpdate(dt) {
    var list = nav.spots.fountain; if (!list || !list.length) return;
    for (var ci = 0; ci < L.classes.length; ci++) {
      var cl = L.classes[ci], dk = cl.dk, st = cl.students, i, n, d;
      n = dk.kid;
      if (n) {                                          // a trip is on
        d = n.dr;
        if (!d || n.hidden || n.act !== 'class' || n.blk !== d.blk || n.scr) { drinkEnd(cl, n); continue; }       // the block changed (people.js has already sent the child on) or they vanished
        if (d.ph !== 1 && n.talkUntil > clock.now) d.t0 += dt;     // talking pauses the 45 s safety timer in the walking phases (phase 1 has its own pause)
        var el = clock.now - d.t0;
        if (d.ph === 0) {
          if (!n.path && n.node === d.sp.i) { d.ph = 1; d.t0 = clock.now; }
          else if (el > 45) { d.ph = 2; d.t0 = clock.now; core.placeAt(n, d.seat); }       // (never stuck: after 45 s the child is simply back at their seat)
        } else if (d.ph === 1) {
          if (n.talkUntil > clock.now) d.t0 += dt;     // being talked to: the drink waits
          else if (el >= d.dur) { d.ph = 2; d.t0 = clock.now; if (d.sp.busy === n) d.sp.busy = null; core.goTo(n, d.seat, 0, true); }
        } else {
          if (!n.path && n.node === d.seat.i) { n.lineUp = true; drinkEnd(cl, n); }
          else if (el > 45) { core.placeAt(n, d.seat); n.lineUp = true; drinkEnd(cl, n); }
        }
        continue;
      }
      // no trip: is it time, and is the class settled in its own room?
      if (st[0].act !== 'class') { dk.rearm = true; continue; }
      if (dk.rearm) { dk.rearm = false; dk.at = clock.t + DRINK_MIN + DRINK_SPAN * dkRnd(cl); }
      if (clock.t < dk.at) continue;
      dk.at = clock.t + 0.5;                            // (try again soon unless a trip starts)
      var t0 = P.blocks[cl.group][st[0].blk]; if (!t0 || clock.t < t0[0] + DRINK_SETTLE) continue;
      var tc = cl.teacher; if (tc.hidden || tc.ctx !== 'home' || !inOwnRoom(tc)) continue;
      var ok = true;
      for (i = 0; i < st.length && ok; i++) ok = seatedNow(st[i], nav.spots['seat:' + cl.id][st[i].seatIdx]) && inOwnRoom(st[i]);
      if (!ok) continue;
      var sp = null, bd = 1e9;                          // the nearest free fountain of this wing / floor
      for (i = 0; i < list.length; i++) {
        var f = list[i]; if (f.busy || f.wing !== cl.room.wing || f.level !== cl.room.level) continue;
        var dd = Math.hypot(f.x - cl.room.cx, f.z - cl.room.cz); if (dd < bd) { bd = dd; sp = f; }
      }
      if (!sp) continue;
      var k = Math.floor(dkRnd(cl) * st.length); if (st[k] === dk.last) k = (k + 1) % st.length;
      n = st[k]; var seat = nav.spots['seat:' + cl.id][n.seatIdx];
      var len = routeLength(seat.i, sp.i), spd = core.STUDENT_SPD * n.speedMul;
      var need = ((2 * len / spd) * 1.4 + 2 * 1.0 + DRINK_SEC + DRINK_SPAN_SEC) * clock.minPerSec + DRINK_MARGIN;
      if (P.leaveAt(n) - clock.t < need) continue;      // not enough time before the next block
      var dur = DRINK_SEC + DRINK_SPAN_SEC * dkRnd(cl);
      n.dr = { ph: 0, blk: n.blk, sp: sp, seat: seat, t0: clock.now, dur: dur };
      sp.busy = n; dk.kid = n; dk.last = n; n.lineUp = false; drinkTrips++;
      dk.at = clock.t + DRINK_MIN + DRINK_SPAN * dkRnd(cl);
      core.goTo(n, sp, 0.4, true);
    }
  }
  // bent over the basin: the body tips forward from the hips, head down towards the spout, both hands on the rim
  function drinkPose(n, t) {
    var u = clock.now - n.dr.t0, ramp = clamp(u / 0.6, 0, 1) * clamp((n.dr.dur - u) / 0.5, 0, 1);
    T.ln = 0.8 * ramp; T.hp = 0.3 * ramp + 0.03 * Math.sin(t * 5 + n.id) * ramp;
    T.aL = T.aR = -0.55 * ramp; T.wL = T.wR = ramp; T.zL = 0.12 * ramp; T.zR = -0.12 * ramp; T.lL = T.lR = 0.0;
  }

  // ====================================================================== pose
  // Targets for the current character; the helpers below fill them in and B.pose eases the character towards them.
  var T = { hy: 0, hp: 0, ln: 0, sx: 0, aL: 0, wL: 0, zL: 0, aR: 0, wR: 0, zR: 0, lL: 0, lR: 0, jy: 0 };
  function clearT() { T.hy = T.hp = T.ln = T.sx = T.aL = T.wL = T.zL = T.aR = T.wR = T.zR = T.lL = T.lR = T.kL = T.kR = T.jy = T.mo = T.chew = 0; }
  function armsOut(l, r) { T.aL = l; T.wL = 1; T.aR = r; T.wR = 1; }

  // nearest standing character of the same kind (for pairs who talk)
  function findMate(n) {
    var best = null, bd = 2.0 * 2.0;
    for (var i = 0; i < npcs.length; i++) {
      var o = npcs[i]; if (o === n || o.hidden || o.level !== n.level || o.moving || o.path || o.scr || o.sit > 0.2 || o.kind !== n.kind || (o.mate && o.mate !== n)) continue;
      var dx = o.x - n.x, dz = o.z - n.z, d = dx * dx + dz * dz; if (d < bd && d > 0.16) { bd = d; best = o; }
    }
    return best;
  }
  function yap(t, id) { var a = Math.sin(t * 13 + id * 2.1) * Math.sin(t * 3.1 + id); return a > 0 ? Math.min(1, a * 1.6) : 0; }     // mouth flaps with little pauses, different per character
  function toward(n, x, z) { return wrap(Math.atan2(x - n.x, z - n.z) - (n.rhOn ? n.rh : n.h)); }      // (relative to the heading as drawn)

  var RH_W = 6.8;      // fastest turn of the drawn heading (rad/s: under 20 degrees in a 0.05 s frame)
  function turnDrawn(n, to, dt) { var d = wrap(to - n.rh) * Math.min(1, dt * 8), m = RH_W * dt; n.rh += d > m ? m : (d < -m ? -m : d); }
  B.pose = function (n, dt, full) {
    if (!full) {                                                    // position only: ease back to the neutral pose, then stop touching it
      if (n.rhOn) { turnDrawn(n, n.h, dt); if (Math.abs(wrap(n.h - n.rh)) < 0.02) n.rhOn = false; }      // (a turn that was only for the eye eases back: no snap at the edge of the full-pose range)
      n.chew = 0;
      if (n.posed) {
        var k0 = Math.min(1, dt * 7);
        n.hy *= 1 - k0; n.hp *= 1 - k0; n.wL *= 1 - k0; n.wR *= 1 - k0; n.zL *= 1 - k0; n.zR *= 1 - k0; n.lL *= 1 - k0; n.lR *= 1 - k0; n.kL *= 1 - k0; n.kR *= 1 - k0; n.mo *= 1 - k0; n.ln *= 1 - k0; n.sx *= 1 - k0; n.jy = 0;
        if (Math.abs(n.hy) + Math.abs(n.hp) + n.wL + n.wR + Math.abs(n.zL) + Math.abs(n.zR) + Math.abs(n.ln) + Math.abs(n.lL) + Math.abs(n.lR) + n.kL + n.kR + n.mo < 0.02) { n.posed = false; n.kL = n.kR = 0; n.mo = 0; n.hy = n.hp = n.wL = n.wR = n.zL = n.zR = n.lL = n.lR = n.ln = n.sx = 0; }
      }
      return;
    }
    n.posed = true;
    var t = clock.now, id = n.id, sit = n.sit > 0.5;
    clearT(); n.rfT = null;
    if (n.kind === 'student') studentPose(n, t, dt, sit); else staffPose(n, t, dt);
    if (look && look.n === n) lookPose(n, t);
    // a turn that is only for the eye (to a mate, to the class, to a partner): the drawn heading n.rh follows it, the simulated heading n.h is never touched here
    if (n.rfT != null) { if (!n.rhOn) { n.rhOn = true; n.rh = n.h; } turnDrawn(n, n.rfT, dt); }
    else if (n.rhOn) { turnDrawn(n, n.h, dt); if (Math.abs(wrap(n.h - n.rh)) < 0.02) n.rhOn = false; }
    if (n.talkUntil > t) { T.chew = 0; T.mo = yap(t, id); T.hy = clamp(toward(n, B.px, B.pz), -0.8, 0.8) * 0.6; T.hp = 0.03 + 0.05 * Math.sin(t * 5 + id); }     // talking to the player: face them and move the mouth
    easePose(n, dt);
  };

  function easePose(n, dt) {
    var kf = Math.min(1, dt * 18), ks = Math.min(1, dt * 7);
    n.hy = ez(n.hy, T.hy, ks); n.hp = ez(n.hp, T.hp, ks); n.ln = ez(n.ln, T.ln, ks); n.sx = ez(n.sx, T.sx, ks);
    n.wL = ez(n.wL, T.wL, kf); n.wR = ez(n.wR, T.wR, kf);
    if (T.wL > 0.01) n.aL = ez(n.aL, T.aL, kf); if (T.wR > 0.01) n.aR = ez(n.aR, T.aR, kf);
    n.zL = ez(n.zL, T.zL, kf); n.zR = ez(n.zR, T.zR, kf); n.lL = ez(n.lL, T.lL, kf); n.lR = ez(n.lR, T.lR, kf); n.kL = ez(n.kL || 0, T.kL, kf); n.kR = ez(n.kR || 0, T.kR, kf); n.mo = ez(n.mo || 0, T.mo, Math.min(1, dt * 30)); n.jy = T.jy; n.chew = T.chew;
  }

  function ridePose(scr, t) {
    var ph, cc;
    if (scr.type === 'scotch') { if (scr.hop) ridePose(scr.hop, t); }      // (the player in the line at a grid)
    else if (scr.type === 'carry') { armsOut(-1.0, -1.0); T.zL = -0.12; T.zR = 0.12; }       // both hands on the ball
    else if (scr.type === 'tray') { armsOut(-1.15, -1.15); T.hp = 0.12; }                      // (as a child walks with one)
    else if (scr.type === 'eat') eatPose(scr.t);
    else if (scr.type === 'throw') { armsOut(-2.3, -2.3); T.zL = -0.05; T.zR = 0.05; T.ln = 0.12; }
    else if (scr.type === 'swing') {                                     // hold the chains, pump the legs, lean with the swing
      var sd = scr.sd, vel = Math.cos(t * 1.9 + sd.phase) * sd.amp;
      armsOut(-2.1, -2.1); T.zL = 0.12; T.zR = -0.12; T.lL = T.lR = 0.55 * vel * (sd.amp > 0.3 ? 1 : 0.2); T.ln = -sd.th * 0.4; T.hp = -0.1;
    } else if (scr.type === 'hopscotch') {                          // arms out for balance; on a single square the right foot is held up behind
      if (scr.k > 0) { armsOut(-0.25, -0.25); T.zL = 0.55 + 0.35 * scr.air; T.zR = -T.zL; T.jy = 0.26 * scr.air; T.hp = 0.2; if (scr.one) { T.kR = 1.7; T.lR = 0.15; } else T.kL = T.kR = 0.35 * (1 - scr.air); }
    } else {
      ph = scr.ph;
      if (ph === 1) { cc = scr.t * 5.5; armsOut(-2.5 + Math.sin(cc) * 0.5, -2.5 - Math.sin(cc) * 0.5); T.lL = -Math.sin(cc) * 0.7; T.lR = Math.sin(cc) * 0.7; T.kL = 1.2 * Math.max(0, -T.lL); T.kR = 1.2 * Math.max(0, -T.lR); T.hp = -0.2; }
      else if (ph === 2) { T.ln = 0.7; armsOut(-0.6, -0.6); T.hp = 0.3; }
      else if (ph === 3) { armsOut(-2.6, -2.6); T.ln = -0.25; T.zL = 0.25; T.zR = -0.25; T.hp = -0.1; }
    }
  }

  // the hand goes to the mouth now and then, and after that the mouth chews for a while.  T.chew: how far it opens
  // (1 = as wide as in talking); only drawing reads it (n.chew, people.js).
  var CHEW_FOR = 2, CHEW_HZ = 3, CHEW_OPEN = 0.5;
  function eatPose(t) {
    var cc = t % 5.2, ef = cc < 1.3 ? Math.sin(cc / 1.3 * PI) : 0;
    if (cc >= 1.3 && cc < 1.3 + CHEW_FOR) T.chew = CHEW_OPEN * Math.abs(Math.sin((cc - 1.3) * CHEW_HZ * PI));
    T.aR = -0.55 - 1.7 * ef; T.wR = 1; T.ln = 0.06; T.hp = 0.12 + ef * 0.05;
  }

  function studentPose(n, t, dt, sit) {
    var id = n.id, act = n.act, moving = n.moving, scr = n.scr, st = n.stT, ph, g, cc, ef;
    if (scr && (scr.type === 'swing' || scr.type === 'slide')) {
      ridePose(scr, t);
    } else if (scr && scr.type === 'fetch') {                       // gone for the player's ball: bend down, hold it, throw it
      if (scr.ph === 'pick') { armsOut(-0.9, -0.9); T.ln = 0.55; T.hp = 0.25; T.kL = T.kR = 0.5; }
      else if (scr.ph === 'aim') { armsOut(-1.0, -1.0); T.zL = -0.12; T.zR = 0.12; }
      else if (scr.ph === 'throw') { armsOut(-2.3, -2.3); T.zL = -0.05; T.zR = 0.05; T.ln = 0.12; }
    } else if (scr && scr.type === 'scotch') {                      // hopping, or watching the one who hops
      if (scr.hop) ridePose(scr.hop, t);
      else if (!moving) { var hp = scr.st.q[0]; if (hp && hp !== n) T.hy = clamp(toward(n, hp.x, hp.z), -0.8, 0.8); T.hp = 0.14; T.sx = 0.02 * Math.sin(t * 1.3 + id); }
    } else if (scr && scr.type === 'tag') {
      T.ln = 0.2; T.hp = -0.05;
      if (st && n.stO.it === n && moving) armsOut(-1.6 + Math.sin(t * 9) * 0.3, -1.6 - Math.sin(t * 9) * 0.3);
    } else if (n.dr && n.dr.ph === 1 && !moving && n.talkUntil <= t) drinkPose(n, t);
    else if (act === 'class' && sit && !moving) classPose(n, t);
    else if (act === 'lunch' && sit && n.prop !== 1) {              // waiting for a place in the line: just chatting, no tray, no eating
      T.hy = 0.7 * Math.sin(t * 0.4 + id * 2.1) * Math.sin(t * 0.17 + id); T.hp = 0.04; T.sx = 0.015 * Math.sin(t * 0.6 + id);
    } else if (act === 'lunch' && sit) {
      eatPose(t + id * 1.37);
      T.hy = 0.75 * Math.sin(t * 0.35 + id * 2.3) * (Math.sin(t * 0.21 + id) > 0 ? 1 : 0.25);
    } else if (act === 'specials' && n.spRoom && !moving) specialPose(n, t, sit);
    else if (st === 'bench' && sit) {
      var mate = n.stO.mate && n.stO.mate.taken, talk = Math.sin(t * 0.8 + id * 1.9) > 0.1;
      T.hy = mate ? toward(n, mate.x, mate.z) * 0.8 : 0.3 * Math.sin(t * 0.4 + id);
      T.hp = talk ? 0.05 + 0.08 * Math.sin(t * 5 + id) : 0.1;
      if (talk) { T.mo = yap(t, id); T.aR = -0.9 + Math.sin(t * 3.1 + id) * 0.45; T.wR = 1; T.zR = -0.25; }
    } else if (st === 'hop' && n.arrived && !n.path) {
      g = n.stO;
      if (n.stI === 0) { var hp1 = (t * 1.5 + id * 0.2) % 1, hop = Math.abs(Math.sin(hp1 * PI)); T.jy = 0.2 * hop; armsOut(0, 0); T.zL = 0.5; T.zR = -0.5; T.lL = T.lR = hop * 0.3; T.hp = 0.15; }
      else { cc = t * 6.0 + (n.stI === 1 ? 0 : PI); var sw = -0.5 + Math.sin(cc) * 0.9; armsOut(sw, sw); T.zL = 0.15; T.zR = -0.15; T.hp = 0.1; n.rfT = Math.atan2(g.x - n.x, g.z - n.z); }
    } else if (st === 'hoop' && n.arrived && !n.path) hoopPose(n, t);
    else if (st === 'kick' && n.arrived && !n.path) kickPose(n, t);
    else if (!moving && !scr) idlePose(n, t, dt);
    else if (moving) {
      if (n.prop === 1) { armsOut(-1.15, -1.15); T.hp = 0.12; }
      else if (act !== 'recess') {                                  // hallway: a few kids wave when the player passes
        var pdx = n.x - B.px, pdz = n.z - B.pz;
        if (n.level === B.pl && pdx * pdx + pdz * pdz < 9 && t > n.waveCool) { n.waveCool = t + 14; if (hash(id, Math.floor(t / 9)) < 0.4) n.waveUntil = t + 1.6; }
      }
      if (n.act === 'recess' && n.rushing) T.ln = 0.12;
      T.hy = 0.25 * Math.sin(t * 0.9 + id * 1.7);
    }
    if (n.prop === 1 && sit) { T.ln = Math.max(T.ln, 0.06); }
    if (t < n.waveUntil && n.prop !== 1) {
      T.aR = -2.75; T.wR = 1; T.zR = -0.35 + Math.sin(t * 11) * 0.45; T.hy = clamp(0.6 * toward(n, B.px, B.pz), -0.9, 0.9);
    }
  }

  // ---- lessons: watch the board / teacher, write, glance at a neighbour, sway, put a hand up now and then
  function classPose(n, t) {
    var id = n.id, cyc = (t + id * 3.7) % 16, rt = (t + id * 1.7) % 20, rk = Math.floor((t + id * 1.7) / 20);
    var dur = 2 + (id % 3), rs = 1 + ((id * 7) % 13) * 1.2;           // a 2-4 s hand-raise window somewhere in each 20 s cycle
    var tc = n.cls.teacher, ty = toward(n, tc.x, tc.z), raising = rt > rs && rt < rs + dur && hash(id, rk) < 0.78;
    n.raise = raising ? 1 : 0;
    if (raising) { T.aR = -2.9; T.wR = 1; T.zR = -0.1 + Math.sin(t * 2.2 + id) * 0.08; T.hy = clamp(ty, -1, 1) * 0.8; T.hp = -0.08; }
    else if (cyc < 3.5 || cyc > 12.5) { T.hy = clamp(ty, -1.0, 1.0) * 0.85; T.hp = -0.04; }
    else if (cyc < 9.5) {                                           // writing
      T.hp = 0.5; T.ln = 0.12; T.hy = 0.12 * Math.sin(t * 0.7 + id);
      T.aR = -0.95 + 0.07 * Math.sin(t * 9 + id); T.wR = 1; T.zR = -0.1 + 0.08 * Math.sin(t * 5.3 + id * 2); T.aL = -0.7; T.wL = 1;
    } else { T.hy = ((id & 1) ? 0.7 : -0.7) * Math.sin((cyc - 9.5) / 3 * PI); T.hp = 0.05; }
    T.sx = 0.012 * Math.sin(t * 0.6 + id); T.ln += 0.02 * Math.sin(t * 0.8 + id * 1.3);
  }

  // ---- the specials rooms
  function specialPose(n, t, sit) {
    var id = n.id, r = n.spRoom, cc;
    if (r === 'gym') {
      var ph = Math.floor((clock.now % 120) / 40);
      if (ph === 0 && n.peOn === 1) { T.ln = 0.12; }
      else if (ph === 1) {                                          // jumping jacks
        cc = (t * 2.2 + (id % 3) * 0.02) % 1; var up = 0.5 - 0.5 * Math.cos(cc * 2 * PI);
        T.zL = 0.2 + 2.55 * up; T.zR = -T.zL; T.wL = T.wR = 1; T.aL = T.aR = 0; T.jy = 0.18 * Math.sin(cc * PI * 2 > 0 ? Math.abs(Math.sin(cc * PI)) : 0); T.lL = T.lR = up * 0.15;
      } else if (ph === 2 && n.ballMate) {                           // pass the ball to the partner
        T.hy = toward(n, n.ballMate.x, n.ballMate.z) * 0.9; n.rfT = Math.atan2(n.ballMate.x - n.x, n.ballMate.z - n.z);
        var u = n.ballU || 0, catching = n.ballTo ? u : 1 - u, throwing = n.ballTo ? 1 - u : u;
        T.aL = T.aR = -1.2 - 0.6 * (catching > 0.7 ? 1 : 0) - (throwing < 0.15 ? 0.5 : 0); T.wL = T.wR = 1; T.zL = 0.15; T.zR = -0.15; T.hp = -0.1;
      } else { T.sx = 0.02 * Math.sin(t * 0.9 + id); }
    } else if (r === 'music') {                                     // sway together, singing up at the teacher
      T.sx = 0.06 * Math.sin(t * 2.1 + id * 0.15); T.ln = 0.03 * Math.sin(t * 2.1 + id * 0.15); T.hp = -0.18; T.hy = 0.05 * Math.sin(t * 2.1);
      T.zL = 0.12 + 0.06 * Math.sin(t * 2.1); T.zR = -T.zL;
    } else if (r === 'library') {                                   // reading: head down, a page turn every so often
      T.hp = 0.5; T.ln = 0.1; cc = (t + id * 2.9) % 9; var pt = cc < 1.2 ? Math.sin(cc / 1.2 * PI) : 0;
      T.aL = -0.8; T.wL = 1; T.aR = -0.8 - 0.5 * pt; T.wR = 1; T.zR = -0.2 * pt; T.hy = 0.1 * Math.sin(t * 0.3 + id);
    } else if (r === 'art') {                                       // drawing: the right hand moves in small strokes, head down
      T.hp = 0.45; T.ln = 0.14; T.aR = -1.0 + 0.12 * Math.sin(t * 6 + id); T.wR = 1; T.zR = -0.1 + 0.18 * Math.sin(t * 3.4 + id * 1.3); T.aL = -0.8; T.wL = 1; T.hy = 0.15 * Math.sin(t * 0.4 + id);
    } else if (r === 'computer') {                                  // typing
      T.hp = 0.12; T.aL = -1.0 + 0.1 * Math.sin(t * 11 + id); T.aR = -1.0 + 0.1 * Math.sin(t * 9.3 + id); T.wL = T.wR = 1; T.ln = 0.05; T.hy = 0.05 * Math.sin(t * 0.5 + id);
    } else {                                                        // stem: building something with both hands
      T.hp = 0.4; T.ln = 0.12; T.aL = -1.1 + 0.2 * Math.sin(t * 4 + id); T.aR = -1.1 + 0.2 * Math.sin(t * 5.1 + id); T.wL = T.wR = 1; T.hy = 0.25 * Math.sin(t * 0.6 + id);
    }
  }

  // basketball: the holder dribbles with the right hand, then shoots; the others watch and get ready for the pass
  function hoopPose(n, t) {
    var g = n.stO, b = g.ball, holder = b.holder === n, r = g.rim;
    if (holder && b.st === 'hold') {
      var by = n.dribY || 0.5; T.aR = -0.3 - 0.9 * clamp((by - 0.14) / 0.72, 0, 1); T.wR = 1; T.ln = 0.18; T.hp = 0.25; T.aL = -0.5; T.wL = 1; T.lL = 0.1;
    } else if (holder && b.st === 'shot') {
      var u = Math.min(1, b.t / 1.25); T.aL = T.aR = -2.8 + (u > 0.2 ? 0.5 : 0); T.wL = T.wR = 1; T.hp = -0.3; T.ln = -0.1 - 0.12 * (u < 0.3 ? 1 : 0); T.jy = u < 0.35 ? 0.3 * Math.sin(u / 0.35 * PI) : 0; T.zL = 0.2; T.zR = -0.2;
    } else {
      T.hp = -0.05; T.hy = clamp(toward(n, b.x, b.z), -1, 1) * 0.9; T.ln = 0.08;
      var ready = b.st === 'pass' && b.to === n; T.aL = T.aR = ready ? -1.5 : -0.6; T.wL = T.wR = ready ? 1 : 0.7; T.zL = ready ? 0.3 : 0.1; T.zR = -T.zL;
    }
  }
  function kickPose(n, t) {
    var g = n.stO, b = g.ball;
    if (b.holder === n && n.kickT !== undefined && b.st === 'kick') {                // swing the kicking leg
      var k = n.kickT; T.lR = -1.1 * Math.sin(Math.max(0, Math.min(1, k)) * PI * 0.8) - 0.25 * (k > 0.9 ? 1 : 0); T.ln = -0.05; armsOut(0.5, -0.6); T.zL = 0.5; T.zR = -0.5;
    } else {
      T.hy = clamp(toward(n, b.x, b.z), -1.1, 1.1); T.hp = 0.15; T.ln = 0.1; T.sx = 0.02 * Math.sin(t * 1.3 + n.id);
      if (b.holder !== n && b.st === 'kick') { T.zL = 0.5; T.zR = -0.5; T.wL = T.wR = 1; T.aL = T.aR = -0.15; }
    }
  }

  // standing around: shift weight, look about, turn to chat with whoever is next to us
  function idlePose(n, t, dt) {
    var id = n.id;
    if (!n.mateT || t > n.mateT) {
      n.mateT = t + 2.5 + hash(id, Math.floor(t)) * 3;
      if (n.mate && (n.mate.hidden || n.mate.moving || n.mate.path || Math.hypot(n.mate.x - n.x, n.mate.z - n.z) > 2.6)) n.mate = null;
      if (!n.mate && n.act !== 'class' && !n.scr) { var m = findMate(n); if (m) { n.mate = m; if (!m.mate) m.mate = n; } }
    }
    var m2 = n.mate;
    T.sx = 0.022 * Math.sin(t * 0.55 + id * 1.9); T.ln = 0.02 * Math.sin(t * 0.7 + id);
    if (m2) {
      n.rfT = Math.atan2(m2.x - n.x, m2.z - n.z);
      var turn = (id < m2.id) ? 0 : 1, sp = Math.sin(t * 0.9 + (turn ? PI : 0)) > 0;      // taking turns to talk
      T.hy = clamp(toward(n, m2.x, m2.z), -0.8, 0.8) * 0.5; T.hp = sp ? 0.04 + 0.08 * Math.sin(t * 5 + id) : 0.02; if (sp) T.mo = yap(t, id);
      if (sp) { T.aR = -0.8 + 0.45 * Math.sin(t * 3.3 + id); T.wR = 1; T.zR = -0.3; if (Math.sin(t * 0.37 + id) > 0.3) { T.aL = -0.7 + 0.4 * Math.sin(t * 2.9); T.wL = 1; T.zL = 0.3; } }
    } else {
      T.hy = 0.75 * Math.sin(t * 0.45 + id * 1.7) * Math.sin(t * 0.13 + id * 0.7); T.hp = 0.05 * Math.sin(t * 0.31 + id);
    }
  }

  function staffPose(n, t, dt) {
    var id = n.id, moving = n.moving;
    if (n.cu && cuPose(n, t)) return;
    if (t < n.waveUntil && !moving) {                                // the teacher at the door nods to the line (twice) and lifts a hand
      var wu = 1 - (n.waveUntil - t) / 1.6;
      T.hp = 0.38 * Math.max(0, Math.sin(wu * PI * 2.4)); T.aR = -2.3; T.wR = 1; T.zR = -0.3 + Math.sin(t * 9) * 0.3; T.sx = 0.01 * Math.sin(t * 0.5 + id);
      if (n.nodT === n.waveUntil) n.rfT = Math.atan2(n.nodX - n.x, n.nodZ - n.z);
      return;
    }
    if (n.role === 'Teacher' && n.cls && !moving && n.ctx === 'home' && n.cls.students[0].act === 'class' && inOwnRoom(n)) {
      var cyc = (t + id * 5.1) % 17, cdir = n.cls.room ? classDir(n) : 0;
      if (cyc < 6) {                                                 // facing the class, talking with the hands
        n.rfT = cdir + PI; T.mo = yap(t, id); T.aR = -1.2 + 0.4 * Math.sin(t * 2.6); T.wR = 1; T.zR = -0.3; T.hy = 0.3 * Math.sin(t * 0.8);
        if (Math.sin(t * 0.5 + id) > 0.2) { T.aL = -0.9 + 0.3 * Math.sin(t * 2.2); T.wL = 1; T.zL = 0.35; }
      } else if (cyc < 11) {                                         // turned to the board, pointing and writing
        n.rfT = cdir; T.aR = -1.9 + 0.12 * Math.sin(t * 3.1); T.wR = 1; T.zR = -0.15; T.hp = -0.1;
      } else {                                                       // open hands to the class
        n.rfT = cdir + PI; T.aL = T.aR = -0.8 + 0.2 * Math.sin(t * 2); T.wL = T.wR = 1; T.zL = 0.55; T.zR = -0.55; T.hp = -0.03;
      }
      T.sx = 0.01 * Math.sin(t * 0.5 + id);
    } else if (!moving) {
      if (n.role === 'Cafeteria Helper' && n.act !== undefined && t > 0) { var sc = (t + id) % 3.2; if (sc < 1.4) { T.aR = -0.9 + 0.55 * Math.sin(sc / 1.4 * PI); T.wR = 1; T.hp = 0.2; } }
      T.sx = 0.02 * Math.sin(t * 0.5 + id); T.hy = 0.6 * Math.sin(t * 0.35 + id * 1.3) * Math.sin(t * 0.11 + id);
    }
  }

  // ============================================================ the custodian and his cart
  // The cart is drawn by people.js (render only, no collider, no nav block).  Here is his routine:
  //   class time, when the halls are quiet (CU_WINDOWS): he fetches the cart from where it stands, pushes it slowly (0.6 of his speed) from one place of nav.spots['cart:hall'] to the next
  //     and at some of them stops, puts the cart beside him and mops for 8..15 s (the whole body turns left and right, the mop and the arms with it);
  //   a little after the last lunch wave: he wipes the ends of the cafeteria tables one after the other (nav.spots['wipe:cafe'], about 6..10 s each, a circling arm), the cart waits where it is parked;
  //   in the last CU_STOW minutes of a window (and before the table wiping) he pushes the cart to the nearest place of that list that has a parking pose and parks it there; at every other time it stays parked, he does what he did before: arrival and dismissal posts, wandering.
  // The cart belongs to the simulation: it is held (pushed ahead of him, or beside him while mopping) or parked at the pose worked out for its place (cuPoseOf: against a wall, clear of every collider, at most 1.5 m from the place).
  // people.js only smooths the DRAWN cart toward B.cartPark / B.cartHeld and never writes anything back.
  // His own little random generator (n.cu.s) is used for all of it, never the shared one.
  var CU_SPD = 0.6, CU_MOP_TURN = 0.42, CU_MOP_W = 3.6, CU_MOP_P = 0.55;
  var CU_WINDOWS = [[516, 536], [556, 576], [596, 620], [810, 876]];      // the quiet stretches of class time (minutes of the day), each ending a few minutes before the hallways fill again
  var CU_WIPE_AFTER = 2, CU_WIPE_LEN = 22, CU_LEAD = 6, CU_STOW = 6, CU_REACH = 1.5;      // CU_LEAD: he goes to the cart this many minutes before a window opens (walking without it) and waits there until it opens
  function cuRnd(c) { c.s = (Math.imul(c.s, 1664525) + 1013904223) >>> 0; return c.s / 4294967296; }
  function cuWindow(t) {
    var e = P.LUNCH_END, i;
    if (t >= e + CU_WIPE_AFTER && t < e + CU_WIPE_AFTER + CU_WIPE_LEN) return 'wipe';
    for (i = 0; i < CU_WINDOWS.length; i++) if (t >= CU_WINDOWS[i][0] - CU_LEAD && t < CU_WINDOWS[i][1]) return 'cart';
    return null;
  }
  // The cart's footprint (cart frame, +z ahead, +x to its left): the corners, the handle bar and the bucket
  var CU_FOOT = [[0.27, 0.4], [-0.27, 0.4], [0.27, -0.4], [-0.27, -0.4], [0.2, -0.47], [-0.2, -0.47], [0, 0.27], [0.27, 0], [-0.27, 0], [0, 0.4], [0, -0.4]];
  function cuFootOk(x, z, h) {                          // no point of the footprint inside any collider (the player-only ones such as the lockers too)
    var sh = Math.sin(h), co = Math.cos(h), k, px, pz, q;
    for (k = 0; k < CU_FOOT.length; k++) {
      px = x + CU_FOOT[k][0] * co + CU_FOOT[k][1] * sh; pz = z - CU_FOOT[k][0] * sh + CU_FOOT[k][1] * co;
      q = L.resolve(px, pz, 0.01, false, 0);
      if (Math.abs(q.x - px) + Math.abs(q.z - pz) > 0.004) return false;
    }
    return true;
  }
  // a cart pose against the nearest wall: from (x, z) march up to CU_REACH metres to each side until a wall stops it, stand lengthwise along the wall at the nearest of those places where the footprint is clear;
  // null when there is none (that place is then no parking place; the march stops at CU_REACH so it can never pass through a door gap)
  function cuWallPose(x, z) {
    var r0 = L.resolve(x, z, 0.36, false, 0), bx = r0.x, bz = r0.z, dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]], cand = [], k, d, st, px, pz, q, lx, lz, steps = Math.round(CU_REACH * 10);
    for (k = 0; k < 4; k++) {
      d = dirs[k]; lx = bx; lz = bz;
      for (st = 1; st <= steps; st++) {
        px = bx + d[0] * st * 0.1; pz = bz + d[1] * st * 0.1; q = L.resolve(px, pz, 0.36, false, 0);
        if (Math.abs(q.x - px) + Math.abs(q.z - pz) > 0.02) break;
        lx = px; lz = pz;
      }
      if (st <= steps) cand.push({ x: lx, z: lz, h: d[0] ? 0 : PI / 2, d: Math.hypot(lx - x, lz - z) });
    }
    cand.sort(function (a, b) { return a.d - b.d; });
    for (k = 0; k < cand.length; k++) if (cand[k].d <= CU_REACH && cuFootOk(cand[k].x, cand[k].z, cand[k].h)) return { x: cand[k].x, z: cand[k].z, h: cand[k].h, both: cuFootOk(cand[k].x, cand[k].z, cand[k].h + PI) };      // both: the drawn cart may also stand the other way round (people.js drawCart)
    return null;
  }
  function cuPoseOf(sp) { if (sp.cp === undefined) sp.cp = cuWallPose(sp.x, sp.z); return sp.cp; }      // worked out once per place, when first needed (the walls are all there by then); null = no parking here
  function cuOpen(t) { for (var i = 0; i < CU_WINDOWS.length; i++) if (t < CU_WINDOWS[i][1]) return CU_WINDOWS[i][0]; return 0; }      // the opening minute of the window that is on (or next)
  function cuStart(c) { var l = nav.spots['cart:hall'], k; for (k = 0; k < l.length; k++) if (l[k].x === 8 && l[k].z === 10) c.at = l[k]; c.pk = null; }      // the cart starts the day against the wall of the main hall at the lobby
  function cuPark(n) { cuStart(n.cu); }
  function cuPk(c) { if (!c.pk) c.pk = cuPoseOf(c.at); return c.pk; }      // where the parked cart stands (the pose of its place)
  B.cartPark = function (n) { return cuPk(n.cu); };
  B.cartPoseAt = function (x, z) { return cuWallPose(x, z); };      // (test hook: the parking pose for a point, or null)
  // the held cart, from his position (bx, bz) and heading: pushed ahead of him, or (sd = 1) beside him while he mops; sd blends the two.  out: { x, z, h }
  B.cartHeld = function (n, bx, bz, sd, s, out) {
    var c = n.cu, D = P.CU.GF * s + P.CU.D, ph = n.h, px = bx + Math.sin(ph) * D, pz = bz + Math.cos(ph) * D, bh = c.bh, qx = bx - Math.cos(bh) * 0.95 + Math.sin(bh) * 0.25, qz = bz + Math.sin(bh) * 0.95 + Math.cos(bh) * 0.25;
    var d = bh - ph; d = Math.atan2(Math.sin(d), Math.cos(d));
    out.x = px + (qx - px) * sd; out.z = pz + (qz - pz) * sd; out.h = ph + d * sd;
  };
  function cuReset() {
    npcs.forEach(function (n) {
      if (!n.cu) return;
      var c = n.cu; c.held = false; c.st = ''; c.mopOn = false; c.wipeOn = false; c.sd = 0; c.cx = NaN; c.wi = 0; c.until = 0; c.t0 = 0; c.hb = 0; c.bh = 0; c.then = '';
      cuStart(c);
    });
  }
  // can he walk from the node `from` to the place q without leaving the building?  (every node of the route, and the middle of every leg, is inside a room or hall; cached)
  function cuFrom(n) { return n.path ? n.path[Math.min(n.pi, n.path.length - 1)] : n.node; }      // the node a new route starts from (a walker on his way first reaches the node ahead of him: see goTo)
  var cuIn = {};
  function cuIndoor(from, q) {
    var key = from * 4096 + q.i, v = cuIn[key], rt, k, a, b;
    if (from < 0) return true;
    if (v !== undefined) return v;
    rt = nav.route(from, q.i); v = !!rt;
    for (k = 0; v && k < rt.length; k++) {
      a = nav.nodes[rt[k]]; if (!L.roomAt(a.x, a.z, 0)) v = false;
      if (v && k > 0) { b = nav.nodes[rt[k - 1]]; if (!L.roomAt((a.x + b.x) / 2, (a.z + b.z) / 2, 0)) v = false; }
    }
    return (cuIn[key] = v);
  }
  var cuLen = {};
  function cuRouteLen(from, q) {
    var key = from * 4096 + q.i, v = cuLen[key], rt, k;
    if (from < 0) return Math.hypot(q.x, q.z);
    if (v !== undefined) return v;
    rt = nav.route(from, q.i); v = 0;
    if (rt) for (k = 1; k < rt.length; k++) v += Math.hypot(nav.nodes[rt[k]].x - nav.nodes[rt[k - 1]].x, nav.nodes[rt[k]].z - nav.nodes[rt[k - 1]].z); else v = 1e9;
    return (cuLen[key] = v);
  }
  // the place where he parks the cart: the nearest by walking (indoors only) of the places that have a parking pose; with `loose` the straight-line nearest of them to (x, z) whatever the route
  function cuParkSpot(n, loose) {
    var l = nav.spots['cart:hall'], k, q, d, best = null, bd = 1e9;
    for (k = 0; k < l.length; k++) {
      q = l[k]; if (!cuPoseOf(q)) continue;
      if (loose) d = Math.hypot(q.x - n.x, q.z - n.z);
      else { if (cuFrom(n) < 0 || !cuIndoor(cuFrom(n), q)) continue; d = cuRouteLen(cuFrom(n), q); }
      if (d < bd) { bd = d; best = q; }
    }
    return best || (loose ? null : cuParkSpot(n, true));
  }
  B.custCtx = function (n, t) {
    var w = cuWindow(t), i;
    if (w === 'cart') for (i = 0; i < CU_WINDOWS.length; i++) if (t >= CU_WINDOWS[i][1] - CU_STOW && t < CU_WINDOWS[i][1]) return n.cu.held ? 'stow' : null;      // the last minutes of a window: he takes the cart to a parking place (no new fetch)
    if (w) return w;
    return n.cu.held ? 'stow' : null;                   // a window is over and he still has the cart: park it, then the ordinary day goes on
  };
  function cuGo(n, key) {                               // walk to another place of the list (not the one he is at, if possible not close to it; never by a route that leaves the building)
    var c = n.cu, l = nav.spots[key], sp = null, k, q, bd = 1e9, d;
    for (k = 0; k < 6; k++) {
      q = l[Math.floor(cuRnd(c) * l.length)];
      if (q !== n.dest && (k > 4 || Math.hypot(q.x - n.x, q.z - n.z) > 7) && cuIndoor(cuFrom(n), q)) { sp = q; break; }
    }
    if (!sp) for (k = 0; k < l.length; k++) { q = l[k]; if (q !== n.dest && cuIndoor(cuFrom(n), q) && (d = cuRouteLen(cuFrom(n), q)) < bd) { bd = d; sp = q; } }
    if (sp) core.goTo(n, sp, 0);
  }
  function cuNext(n) {                                  // the next walk of the state he is in
    var c = n.cu;
    if (c.st === 'fetch') { n.spdF = 1; core.goTo(n, c.at, 0); }
    else if (c.st === 'go') { n.spdF = CU_SPD; cuGo(n, 'cart:hall'); }
    else if (c.st === 'wgo') { n.spdF = 1; core.goTo(n, nav.spots['wipe:cafe'][c.wi % nav.spots['wipe:cafe'].length], 0); }
  }
  function cuStow(n) {                                  // set the cart down at its place (c.at): it stands at that place's pose from now on
    var c = n.cu;
    c.mopOn = false; c.wipeOn = false; c.held = false; c.st = ''; n.spdF = 1; c.pk = cuPoseOf(c.at);
  }
  // returns true when it took over (cart or table work); then planStaff leaves the destination to cuNext
  B.custEnter = function (n, ctx, snap) {
    var c = n.cu, l, sp;
    c.mopOn = false; c.wipeOn = false; c.sd = 0; n.faceTo = null;
    if (ctx !== 'cart' && ctx !== 'wipe' && ctx !== 'stow') { c.st = ''; return false; }
    if (snap) {                                         // jumped in time: he is already at work
      if (ctx === 'stow') { sp = cuParkSpot(n, true) || c.at; core.placeAt(n, sp); c.at = sp; cuStow(n); c.cx = NaN; return true; }
      if (ctx === 'cart') { l = nav.spots['cart:hall']; sp = l[Math.floor(cuRnd(c) * l.length)]; core.placeAt(n, sp); c.held = true; c.st = 'pause'; c.until = clock.now + 1 + 3 * cuRnd(c); n.spdF = CU_SPD; }
      else { if (c.held) { c.at = cuParkSpot(n, true) || c.at; c.pk = cuPoseOf(c.at); } l = nav.spots['wipe:cafe']; c.wi = Math.floor(cuRnd(c) * l.length); core.placeAt(n, l[c.wi]); c.held = false; c.st = 'wipe'; c.t0 = clock.now; c.until = clock.now + 6 + 4 * cuRnd(c); c.wipeOn = true; n.spdF = 1; n.faceTo = l[c.wi].h; }
      c.cx = NaN; return true;
    }
    if (c.held && (ctx === 'stow' || ctx === 'wipe')) {      // the cart goes to a parking place first (before the table wiping too), then the ordinary day goes on / the wiping begins
      sp = cuParkSpot(n, false); c.at = sp; c.then = ctx; c.st = 'park'; n.spdF = 1; core.goTo(n, sp, 0); return true;
    }
    if (ctx === 'stow') { c.st = ''; return true; }
    if (ctx === 'cart') c.st = c.held ? 'go' : 'fetch';
    else { c.st = 'wgo'; c.wi = Math.floor(cuRnd(c) * nav.spots['wipe:cafe'].length); }
    cuNext(n); return true;
  };
  function cuFace(n, dt) { if (n.faceTo != null) n.h += wrap(n.faceTo - n.h) * Math.min(1, dt * 8); }
  // returns true when he stands and this step is his (no path); false = walk the ordinary way
  B.custStep = function (n, dt) {
    var c = n.cu, ctx = n.ctx, now = clock.now;
    if (ctx !== 'cart' && ctx !== 'wipe' && ctx !== 'stow') { c.mopOn = false; c.wipeOn = false; return false; }
    if (n.path) return false;
    n.moving = false;
    var st = c.st, there = n.dest && n.node === n.dest.i;
    if (st === 'fetch') { if (there && n.dest === c.at) { var pk = cuPk(c); c.st = 'grab'; c.until = now + 0.8; n.faceTo = Math.atan2(pk.x - n.x, pk.z - n.z); } else cuNext(n); }
    else if (st === 'grab') { cuFace(n, dt); if (now > c.until && clock.t >= cuOpen(clock.t)) { c.held = true; c.st = 'go'; cuNext(n); } }
    else if (st === 'go') {
      if (!there || !n.dest || n.dest.key !== 'cart:hall') cuNext(n);
      else if (cuRnd(c) < CU_MOP_P) { c.st = 'mop'; c.t0 = now; c.until = now + 8 + 7 * cuRnd(c); c.hb = n.h; c.bh = Math.round(n.h / (PI / 2)) * (PI / 2); c.mopOn = true; }
      else { c.st = 'pause'; c.until = now + 1.2 + 2.5 * cuRnd(c); }
    }
    else if (st === 'pause') { if (now > c.until) { c.st = 'go'; cuNext(n); } }
    else if (st === 'mop') {
      var u = now - c.t0, env = Math.min(1, u / 0.7, (c.until - now) / 0.7); if (env < 0) env = 0;
      c.hb += wrap(c.bh - c.hb) * Math.min(1, dt * 6);
      n.h = c.hb + CU_MOP_TURN * env * Math.sin(CU_MOP_W * u);
      if (now > c.until) { c.mopOn = false; c.st = 'mopend'; c.until = now + 0.6; n.faceTo = c.bh; }
    }
    else if (st === 'mopend') { cuFace(n, dt); if (now > c.until) { c.st = 'go'; cuNext(n); } }
    else if (st === 'wgo') {
      if (there && n.dest && n.dest.key === 'wipe:cafe') { c.st = 'wipe'; c.t0 = now; c.until = now + 6 + 4 * cuRnd(c); c.wipeOn = true; n.faceTo = n.dest.h; } else cuNext(n);
    }
    else if (st === 'wipe') {
      cuFace(n, dt);
      if (now > c.until) { c.wipeOn = false; c.wi = (c.wi + 1) % nav.spots['wipe:cafe'].length; c.st = 'wgo'; cuNext(n); }
    }
    else if (st === 'park') {
      if (there && n.dest === c.at) {
        cuStow(n);
        if (c.then === 'wipe') { c.st = 'wgo'; c.wi = Math.floor(cuRnd(c) * nav.spots['wipe:cafe'].length); cuNext(n); }
      } else core.goTo(n, c.at, 0);
    }
    else if (st === '') { cuFace(n, dt); }
    return true;
  };
  // arms to the hands' places (unscaled body units: sideways, height, ahead; side +1 left arm): the shoulder is where the lean puts it, the arm points at the target
  function cuArm(n, side, gx, gy, gz, ln) {
    var ax = 0.17 * n.width + 0.02, sx = side * ax, sy = 0.4 + 0.27 * Math.cos(ln), sz = 0.27 * Math.sin(ln);
    var vx = side * gx - sx, vy = gy - sy, vz = gz - sz, vl = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
    vx /= vl; vy /= vl; vz /= vl;
    var th = Math.asin(clamp(-vz, -1, 1)), ps = Math.atan2(vx, -vy);
    if (side > 0) { T.aL = th - ln; T.wL = 1; T.zL = ps; } else { T.aR = th - ln; T.wR = 1; T.zR = ps; }
  }
  function cuPose(n, t) {
    var c = n.cu, g = P.CU;
    if (n.ctx !== 'cart' && n.ctx !== 'wipe' && n.ctx !== 'stow') return false;
    if (c.wipeOn) {                                     // leaning over the table end, one hand circling on it, the other resting
      var ph = t * 7.5;
      T.ln = 0.42; T.hp = 0.3;
      cuArm(n, -1, 0.0 + 0.05 * Math.cos(ph), 0.445, 0.29 + 0.05 * Math.sin(ph), T.ln);
      cuArm(n, 1, 0.14, 0.43, 0.22, T.ln);
      return true;
    }
    if (c.mopOn) {                                      // both hands on the mop handle, the stick runs down to the floor ahead
      T.ln = 0.3; T.hp = 0.2;
      cuArm(n, 1, g.GL, g.GY, g.GF, T.ln); cuArm(n, -1, g.GL, g.GY, g.GF, T.ln);
      return true;
    }
    if (c.held && c.sd < 0.5) {                         // both hands on the handle
      T.ln = 0.12;
      cuArm(n, 1, g.GL, g.GY, g.GF, T.ln); cuArm(n, -1, g.GL, g.GY, g.GF, T.ln);
      T.sx = 0.01 * Math.sin(t * 0.5 + n.id);
      return true;
    }
    return false;
  }
  // ====================================================================== the player at a desk
  // The player has sat down at a free desk in a lesson: the teacher of that room turns their head to them and nods, once.  Only for the eye (B.pose):
  // nothing of the simulation is written and no random number is drawn.  LOOK_WAIT: a teacher who is facing the board finishes that first.
  var look = null;                  // { n: the teacher, t0: asked at, tN: the head started to turn (0 = not yet) }
  var LOOK_WAIT = 6, LOOK_LEN = 2.2, LOOK_TURN = 1.3;
  B.seatGreet = function (key) {    // true = the teacher of this desk's room is there teaching and will look
    if (!key || key.slice(0, 5) !== 'seat:') return false;
    for (var i = 0; i < L.classes.length; i++) {
      var cl = L.classes[i]; if (cl.id !== key.slice(5)) continue;
      var tc = cl.teacher;
      if (cl.students[0].act !== 'class' || tc.hidden || tc.ctx !== 'home' || !inOwnRoom(tc)) return false;
      look = { n: tc, t0: clock.now, tN: 0 }; return true;
    }
    return false;
  };
  B.seatGreetOff = function () { look = null; };
  function lookPose(n, t) {
    var a = toward(n, B.px, B.pz);
    if (!look.tN) { if (Math.abs(a) > LOOK_TURN && t - look.t0 < LOOK_WAIT) return; look.tN = t; if (S.hud) S.hud.toast(n.name + ' nods at you', 2.4); }
    var u = t - look.tN; if (u > LOOK_LEN) { look = null; return; }
    if (Math.abs(a) > LOOK_TURN && !n.moving) n.rfT = Math.atan2(B.px - n.x, B.pz - n.z);      // (still facing away after the wait: the drawn body comes round too)
    T.hy = clamp(a, -LOOK_TURN, LOOK_TURN);
    T.hp = u > 0.6 && u < 1.4 ? 0.45 * Math.sin((u - 0.6) / 0.8 * PI) : 0;
  }
  function classDir(n) { return L.classLayouts[n.cls.id].heading; }     // the direction of the room's whiteboard
  function inOwnRoom(n) { var cl = n.cls, r = cl.room; return r && n.x > r.x0 - 0.3 && n.x < r.x1 + 0.3 && n.z > r.z0 - 0.3 && n.z < r.z1 + 0.3; }
})();
