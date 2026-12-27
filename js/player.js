/*
 * player.js - input, the player's movement + collision, and the follow camera.
 *
 * Look control is mouse-drag (no pointer lock needed), Q/E or arrow-left/right.
 * Move with W/A/S/D or arrow up/down (relative to the camera), Shift runs.
 * A tiny touch fallback is included: left-half joystick, right-half drag to look.
 */
(function () {
  'use strict';
  if (!window.THREE) return;     // engine failed to load: main.js shows a message
  var S = window.CAMPUS, L = S.layout, THREE = window.THREE;
  var Pl = S.player = {
    x: 8, z: 54, y: 0, level: 0, heading: Math.PI, yaw: 0, pitch: 0.52, dist: 7.5, fp: false, inside: false,
    moving: false, running: false, speed: 0, phase: 0, camDist: 7.5, hideAvatar: false, enabled: false, on: {},
    tray: false,      // carrying a lunch tray from the serving counter
    runOn: false,      // the touch Run button (main.js): walk at running speed until it is tapped again
    seat: null, seatHint: '',     // seat: the nav spot the player sits on (or is sliding to / from); seatHint: HUD prompt text
    ride: null, act: 'sit', camW: 0      // ride: on a swing or the slide ({type, r}); act: what C would start; camW: 0..1 how far the camera holds on to the swing instead of the player
  };
  var RADIUS = 0.35, WALK = 5.4, RUN = 12, STAIR_MAX = 8, EYE = 1.12;   // m/s; on a stair flight speed is capped so the climb stays smooth
  var lastWheel = -1e9, ZOOM_LEAD = 6, ZOOM_SPEED = 3;      // target may lead by 6 m; camera moves at most 3 m/s
  var ZOOM_MIN = 3, ZOOM_MAX = 16, ZOOM_NOTCH = 0.6;      // metres; one wheel notch = 0.6 m
  var keys = {}, joy = { x: 0, z: 0, id: null, ox: 0, oy: 0 }, drag = { id: null, x: 0, y: 0 };

  var MOVE_KEYS = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, KeyQ: 1, KeyE: 1, ShiftLeft: 1, ShiftRight: 1 };

  Pl.clearKeys = function () { keys = {}; joy.x = joy.z = 0; };
  Pl.init = function (canvas) {
    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var c = e.code, t = e.target;
      if (c === 'Escape') { if (Pl.on.escape) Pl.on.escape(); return; }
      var blocked = Pl.on.blocked ? Pl.on.blocked() : false;          // 'overlay' | 'help' | false
      if (c === 'KeyH') { if (Pl.enabled && Pl.on.help) Pl.on.help(); return; }
      // game keys never act on buttons / the overlay / the help panel, nor while those are open
      var inUI = t && t !== document.body && (/^(BUTTON|INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (t.closest && t.closest('#overlay, #help')));
      if (!Pl.enabled || blocked || inUI) return;
      if (MOVE_KEYS[c]) { keys[c] = true; e.preventDefault(); return; }
      if (e.repeat) return;
      if (c === 'KeyV') Pl.fp = !Pl.fp;
      else if (c === 'KeyM' && Pl.on.map) Pl.on.map();
      else if (c === 'KeyF' && Pl.on.talk) Pl.on.talk();
      else if (c === 'KeyC' && Pl.on.sit) Pl.on.sit();
      else if (c === 'KeyT' && Pl.on.fast) Pl.on.fast();
      else if (c === 'KeyN' && Pl.on.mute) Pl.on.mute();
    });
    window.addEventListener('keyup', function (e) { if (MOVE_KEYS[e.code]) { keys[e.code] = false; } });
    window.addEventListener('blur', function () { keys = {}; });
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch' && e.clientX < window.innerWidth * 0.45 && joy.id === null) {
        joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.x = joy.z = 0;
        if (Pl.on.joy) Pl.on.joy(true, e.clientX, e.clientY, 0, 0);
      } else if (drag.id === null) { drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; }
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (e.pointerId === joy.id) {
        var dx = e.clientX - joy.ox, dy = e.clientY - joy.oy, l = Math.hypot(dx, dy), m = Math.min(1, l / 55);
        joy.x = l > 4 ? dx / l * m : 0; joy.z = l > 4 ? dy / l * m : 0;
        if (Pl.on.joy) Pl.on.joy(true, joy.ox, joy.oy, joy.x, joy.z);
      } else if (e.pointerId === drag.id) {
        var ddx = e.clientX - drag.x, ddy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
        Pl.yaw += ddx * 0.0055; Pl.pitch = clamp(Pl.pitch + ddy * 0.0045, Pl.fp ? -1.3 : 0.03, Pl.fp ? 1.3 : 1.3);
      }
    });
    function up(e) {
      if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.z = 0; if (Pl.on.joy) Pl.on.joy(false); }
      if (e.pointerId === drag.id) drag.id = null;
    }
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      // Wheel input accumulates into a target distance (Pl.dist); the camera then eases to it at
      // no more than 3 m/s.  One notch (|deltaY| >= 50 px, or a line-mode tick) is 0.6 m, smaller
      // trackpad deltas count proportionally, and an isolated tiny delta (Mac mouse wheels send
      // about 4 px) still counts as a third of a notch.  The target may lead the camera by at
      // most 3 m, so a long trackpad flick cannot run through the whole range.
      var now = performance.now(), gap = now - lastWheel; lastWheel = now;
      var px = e.deltaMode === 1 ? e.deltaY * 33 : (e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY);
      var step = Math.abs(px) >= 50 ? Math.sign(px) : px / 100;
      if (gap > 150 && px !== 0 && Math.abs(px) < 30) step = Math.sign(px) * Math.max(Math.abs(step), 1 / 3);
      var lead = Pl.dist - Pl.camDist;
      if (step * lead < 0 && Math.abs(lead) > 0.05) Pl.dist = Pl.camDist;          // reversing direction: start from where the camera is
      Pl.dist = clamp(Pl.dist + step * ZOOM_NOTCH, Math.max(ZOOM_MIN, Pl.camDist - ZOOM_LEAD), Math.min(ZOOM_MAX, Pl.camDist + ZOOM_LEAD));
    }, { passive: false });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // Put the player somewhere (pushed out of anything solid).
  Pl.teleport = function (x, z, level) {
    Pl.stopRide();
    Pl.seat = null; sitU = 0; Pl.seatHint = '';          // moved from outside: never stay seated
    Pl.level = level ? 1 : 0;
    var r = L.resolve(x, z, RADIUS, false, Pl.level); Pl.x = r.x; Pl.z = r.z; L.surface(Pl);
  };

  // ---------------------------------------------------------------- sitting
  // Seats are the nav spots with sit set.  A free one within SEAT_R of the standing player is
  // looked for about five times a second (never per frame); C slides the player onto it in
  // SEAT_TIME seconds using the same seated pose the pupils use, C or a walk key slides back.
  var SEAT_R = 1.3, SEAT_TIME = 0.35, TAKEN_R = 0.45, ARRIVE_R = 1.0, EXIT_R = 0.6;
  var greeted = false;      // the teacher has been told about this sitting (behavior.js seatGreet: they look over and nod once)
  var seatNodes = null, sitU = 0, sitGoal = 0, hintT = 0, sitE = 0;
  var from = { x: 0, z: 0, y: 0, h: 0 }, to = { y: 0, dh: 0 }, lastX = 0, lastZ = 0;
  // a walk key or the joystick stands the player up; one still held from before sitting down does not count until let go
  var held = false;
  function moveInput() { return !!(keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD || keys.ArrowUp || keys.ArrowDown || Math.hypot(joy.x, joy.z) > 0.3); }
  function seatFree(sp) {
    var list = S.people.list, me = S.people.player(), i;
    for (i = 0; i < list.length; i++) {
      var o = list[i]; if (o === me || o.hidden) continue;
      if (o.dest === sp) return false;
      var dx = o.x - sp.x, dz = o.z - sp.z;
      if (dx * dx + dz * dz < TAKEN_R * TAKEN_R && o.level === sp.level) return false;
    }
    return true;
  }
  function findSeat() {
    if (!seatNodes) {
      seatNodes = S.nav.nodes.filter(function (n) { return n.sit && n.leaf; });
      // and the spare chair at the back of every homeroom: the player's own, not a place of the walking network
      L.classes.forEach(function (cl) { var c = cl.room.cl; seatNodes.push({ x: c.visitor.x, z: c.visitor.z, h: c.heading, y: 0, level: cl.room.level, key: 'seat:' + cl.id }); });
    }
    var best = null, bd = SEAT_R * SEAT_R, i;
    for (i = 0; i < seatNodes.length; i++) {
      var n = seatNodes[i]; if (n.level !== Pl.level) continue;
      var dx = n.x - Pl.x, dz = n.z - Pl.z, d = dx * dx + dz * dz;
      if (d >= bd || !seatFree(n)) continue;
      if (L.rayWall(Pl.x, 0.6, Pl.z, n.x, 0.6, n.z, 0, Pl.level) < 1) continue;
      if (n.key === 'act:bench' || n.key === 'lunch') {
        // the side a bench or lunch seat may be used from: the bench is entered from the front, the lunch seat from the aisle behind it
        var fa = n.key === 'lunch' ? n.h : L.play.benches[n.bench].rot, f = dx * Math.sin(fa) + dz * Math.cos(fa);     // dx, dz point from the player to the seat
        if (n.key === 'lunch' ? f < 0.2 : f > 0.2) continue;
      }
      bd = d; best = n;
    }
    return best;
  }
  function sitDown(sp) {
    from.x = Pl.x; from.z = Pl.z; from.y = Pl.y; from.h = Pl.heading;
    to.y = L.surfaceY(sp.x, sp.z, sp.level) + (sp.y || 0);
    to.dh = sp.h == null ? 0 : Math.atan2(Math.sin(sp.h - Pl.heading), Math.cos(sp.h - Pl.heading));
    greeted = false; S.behavior.seatGreetOff(); held = moveInput();
    Pl.seat = sp; Pl.level = sp.level; sitGoal = 1; lastX = Pl.x; lastZ = Pl.z; Pl.seatHint = Pl.touch ? 'Tap Stand to stand up' : 'Press C to stand up';
  }
  function standUp() {
    if (!Pl.seat || !sitGoal) return;
    sitGoal = 0; Pl.seatHint = ''; S.behavior.seatGreetOff();
    var sp = Pl.seat, dx = from.x - sp.x, dz = from.z - sp.z, d = Math.hypot(dx, dz);
    if (sitU >= 1 && d < EXIT_R) {                // the spot we came from is too close to the chair (someone may take it): step out further, trying the way we came, then behind and to the sides
      var a0 = d < 0.05 ? (sp.h || 0) : Math.atan2(dx, dz), k;
      for (k = 0; k < 4; k++) {
        var a = a0 + (k === 0 ? 0 : (k === 1 ? Math.PI : (k === 2 ? 1.5708 : -1.5708)));
        var r = L.resolve(sp.x + Math.sin(a) * EXIT_R, sp.z + Math.cos(a) * EXIT_R, RADIUS, false, Pl.level);
        if (Math.hypot(r.x - sp.x, r.z - sp.z) >= EXIT_R - 0.05) { from.x = r.x; from.z = r.z; break; }
      }
    }
  }
  Pl.on.sit = function () {
    if (Pl.ride) { leaveRide(); return; }
    if (Pl.seat) { standUp(); return; }
    var B = S.behavior;
    if (B.playerBall().held) { B.ballThrow(Pl.x, Pl.z, Pl.heading, Pl.speed, Pl.touch); throwT = THROW_TIME; hintT = 0; return; }
    if (!Pl.level && B.ballNear(Pl.x, Pl.z)) { B.ballPick(); hintT = 0; return; }
    if (lunchHere()) { holdTray(true); hintT = 0; if (S.hud) S.hud.toast('Here\u2019s your lunch \u2014 find a seat', 2.4); return; }
    var sp = findSeat(); if (sp) { sitDown(sp); return; }
    if (Pl.level) return;
    var sw = S.behavior.swingNear(Pl.x, Pl.z, SEAT_R);
    if (sw.i >= 0) startRide(sw.i);
    else if (S.behavior.hopNear(Pl.x, Pl.z, SEAT_R)) startHop(S.behavior.hopNear(Pl.x, Pl.z, SEAT_R));
    else if (S.behavior.slideNear(Pl.x, Pl.z, SEAT_R)) slideAsk();
    else if (sw.taken && S.hud) S.hud.toast('Oops \u2014 that seat is taken!', 2.4);
  };
  // what C would start where the player stands: the prompt text and the touch button's label
  function rideHint() {
    var act = '';
    if (S.behavior.playerBall().held) {
      var aim = !Pl.level && S.behavior.ballAim(Pl.x, Pl.z, Pl.heading, Pl.touch);
      act = aim && aim.sure ? 'shoot' : 'throw';      // "Shoot": lined up with a hoop
    }
    else if (!Pl.level && S.behavior.ballNear(Pl.x, Pl.z)) act = 'pick up';
    else if (lunchHere()) act = 'get lunch';
    else if (findSeat()) act = 'sit';
    else if (!Pl.level && S.behavior.swingNear(Pl.x, Pl.z, SEAT_R).i >= 0) act = 'swing';
    else if (!Pl.level && S.behavior.slideNear(Pl.x, Pl.z, SEAT_R)) act = 'slide';
    else if (!Pl.level && S.behavior.hopNear(Pl.x, Pl.z, SEAT_R)) act = 'hop';
    Pl.act = act || 'sit';
    Pl.seatHint = act ? (Pl.touch ? 'Tap ' + act.charAt(0).toUpperCase() + act.slice(1) : 'Press C to ' + act) : '';
  }

  // ---------------------------------------------------------------- lunch
  // At lunch time the player gets a tray at the counter (no waiting in the line) and carries it until they leave the
  // cafeteria, lunch is over, or the time jumps (stopRide).  The tray is the children's own (people.js, prop 1).
  // Sitting down with it puts it on the table and the player eats; EAT_TIME seconds of eating (standing up keeps what is left).
  function lunchTime() { var P = S.people; return P.clock.t >= P.T.LUNCH && P.clock.t < P.LUNCH_END; }
  function lunchHere() { return !Pl.tray && !Pl.level && lunchTime() && S.behavior.counterNear(Pl.x, Pl.z, COUNTER_R); }
  function holdTray(on) { Pl.tray = on; EAT.t = 0; S.people.player().prop = on ? 1 : 0; }
  var TRAY = { type: 'tray' }, EAT = { type: 'eat', t: 0 }, EAT_TIME = 20, COUNTER_R = 1.5;
  // the arms with a tray: held in front, or eating once seated (EAT.t: how long this tray has been eaten from)
  function trayArms(dt) {
    if (!(Pl.seat && sitGoal && sitU >= 1)) return TRAY;
    EAT.t += dt;
    if (EAT.t < EAT_TIME) return EAT;
    holdTray(false); if (S.hud) S.hud.toast('Yum! All done', 2.4);
    return null;
  }

  // ---------------------------------------------------------------- swing, slide and hopscotch
  // The ride itself is the children's (behavior.js rideStart / rideStep).  It is stepped here, with the player's movement.
  var posed = false, anchor = { x: 0, y: 0, z: 0 };
  var LINE_SPD = 2.2;      // m/s, moving up in the line at the slide
  var THROW_TIME = 0.35, throwT = 0, CARRY = { type: 'carry' }, THROW = { type: 'throw' };      // arm poses with the ball
  function startRide(i) {
    var r = S.behavior.rideStart(i, Pl.x, Pl.z, Pl.heading);
    Pl.ride = { type: r.stT, r: r };
    if (r.stO) { anchor.x = r.stO.x; anchor.z = r.stO.z; anchor.y = 0.61 - 0.37 * r.s; }      // the seat at rest
    Pl.seatHint = i < 0 ? '' : (Pl.touch ? 'Tap Stand to get off' : 'Press C to get off');
  }
  // the slide: behind the children who wait at the foot of the ladder, or (nobody waits) after the child who has just started, or at once
  function slideAsk() {
    var line = S.behavior.slideLine();
    if (line.length) { Pl.ride = { type: 'wait', r: null, line: line }; Pl.seatHint = 'Wait your turn'; }
    else if (S.behavior.slideBusy()) { Pl.ride = { type: 'wait', r: null }; Pl.seatHint = 'Wait for your turn on the slide'; }
    else startRide(-1);
  }
  // a step to the player's place in the line; returns the walking speed
  function lineStep(rank, dt) {
    var q = S.behavior.slideSpot(rank), dx = q.x - Pl.x, dz = q.z - Pl.z, d = Math.hypot(dx, dz), m = Math.min(d, LINE_SPD * dt), moving = d > 0.04;
    var turn = moving ? Math.atan2(dx, dz) : 0;      // (standing: facing the ladder)
    Pl.heading += Math.atan2(Math.sin(turn - Pl.heading), Math.cos(turn - Pl.heading)) * Math.min(1, dt * 10);
    if (!moving) return 0;
    var p = L.resolve(Pl.x + dx / d * m, Pl.z + dz / d * m, RADIUS, false, 0); Pl.x = p.x; Pl.z = p.z; L.surface(Pl);
    Pl.phase += dt * LINE_SPD * 2.7;
    return LINE_SPD;
  }
  function startHop(g) {
    var r = S.behavior.hopStart(g, Pl.x, Pl.z, Pl.heading);
    Pl.ride = { type: 'hopscotch', r: r };
    Pl.seatHint = hopHint(r);
  }
  function hopHint(r) { var sc = r.scr; return sc.hop ? (Pl.touch ? 'Tap Stop to stop hopping' : 'Press C to stop hopping') : (sc.out ? '' : 'Wait your turn'); }
  function leaveRide() {
    if (Pl.ride.type === 'wait') { Pl.ride = null; Pl.seatHint = ''; }
    else if (Pl.ride.type === 'hopscotch') { S.behavior.rideDrop(Pl.ride.r); Pl.ride = null; Pl.seatHint = ''; hintT = 0; }          // stops where they are, out of the line
    else if (Pl.ride.type === 'swing') { Pl.ride.r.scr.ending = true; Pl.seatHint = ''; }        // slows down, then steps off (the slide runs to its end)
  }
  // off at once (teleport, time jump): standing beside the swing / at the foot of the ladder
  Pl.stopRide = function () {
    var k = Pl.ride; Pl.ride = null; Pl.camW = 0; lift = 0; throwT = 0;
    if (Pl.tray) holdTray(false);
    if (posed) { S.behavior.clearPose(S.people.player()); posed = false; }
    if (!k) return;
    Pl.seatHint = '';
    if (!k.r) return;
    var sp = S.behavior.rideDrop(k.r); Pl.x = sp.x; Pl.z = sp.z; Pl.level = 0; L.surface(Pl);
    S.people.player().sit = 0;
  };
  // walking away ends it; forward does not (on the swing it is what one pushes to go higher)
  function walkOff() { return keys.KeyS || keys.ArrowDown || keys.KeyA || keys.KeyD || (Math.hypot(joy.x, joy.z) > 0.3 && joy.z > -Math.abs(joy.x)); }
  // false = not riding any more, walk as usual
  function rideStep(dt) {
    var k = Pl.ride, r = k.r, speed = 0;
    if (walkOff() && (k.type === 'wait' || k.type === 'hopscotch' || (k.type === 'swing' && !r.scr.ending))) leaveRide();
    if (!Pl.ride) return false;
    if (k.type === 'wait') {
      var ahead = k.line ? S.behavior.slideAhead(k.line) : 0;
      if (!ahead && !S.behavior.slideBusy()) { startRide(-1); return rideStep(dt); }
      if (k.line) speed = lineStep(ahead, dt);
    } else {
      var on = S.behavior.rideStep(r, dt);
      Pl.x = r.x; Pl.z = r.z; Pl.y = r.y; Pl.level = 0;
      Pl.heading = k.type === 'swing' ? Pl.heading + Math.atan2(Math.sin(r.h - Pl.heading), Math.cos(r.h - Pl.heading)) * Math.min(1, dt * 10) : r.h;
      if (r.moving) speed = 2.6;
      if (k.type === 'hopscotch' && on) { Pl.seatHint = hopHint(r); if (r.moving) Pl.phase += dt * speed * 2.7; }      // (walking to the line: the legs swing)
      S.behavior.ridePose(S.people.player(), r.scr, dt); posed = true;
      if (!on) { Pl.ride = null; L.surface(Pl); Pl.seatHint = ''; hintT = 0; }
    }
    Pl.moving = speed > 0; Pl.speed = speed; Pl.running = false; Pl.inside = false;
    S.people.setPlayer(Pl.x, Pl.z, Pl.heading, Pl.moving, 0.9, !(Pl.fp || Pl.hideAvatar), Pl.phase, Pl.y, Pl.level, speed, dt, r ? r.sit : 0);
    return true;
  }
  // after the simulation step (the swings have moved on, and people.js may have nudged the figure): put the player back on the seat / the path of the ride
  Pl.rideSync = function () {
    var k = Pl.ride; if (!k || !k.r) return false;
    var r = k.r, p = S.people.player();
    if (k.type === 'swing' && r.scr.ph > 0 && r.scr.ph < 3) S.behavior.rideStep(r, 0);
    p.x = Pl.x = r.x; p.z = Pl.z = r.z; p.y = Pl.y = r.y;
    return true;
  };
  function seatStep(dt) {
    var sp = Pl.seat;
    if (sitGoal && (Pl.x - lastX) * (Pl.x - lastX) + (Pl.z - lastZ) * (Pl.z - lastZ) > 0.01) { Pl.seat = null; sitU = 0; return false; }      // moved from outside
    if (held) held = moveInput();
    if (sitGoal && !held && moveInput()) standUp();
    if (sitGoal) {          // checked every frame: in fast mode the owner covers several metres between two 0.25 s checks
      var list = S.people.list, me = S.people.player(), ar = S.people.clock.fast ? ARRIVE_R * 2.5 : ARRIVE_R;
      for (var i = 0; i < list.length; i++) {
        var o = list[i]; if (o === me || o.hidden || o.level !== sp.level) continue;
        var dx = o.x - sp.x, dz = o.z - sp.z, d2 = dx * dx + dz * dz;
        if ((o.dest === sp && d2 < ar * ar) || (o.sit > 0.5 && d2 < TAKEN_R * TAKEN_R)) { standUp(); if (S.hud) S.hud.toast('Oops \u2014 that seat is taken!', 2.4); break; }
      }
    }
    sitU = clamp(sitU + (sitGoal ? dt : -dt) / SEAT_TIME, 0, 1);
    sitE = sitU * sitU * (3 - 2 * sitU);
    if (sitGoal && sitU >= 1 && !greeted) greeted = S.behavior.seatGreet(sp.key);
    Pl.x = from.x + (sp.x - from.x) * sitE; Pl.z = from.z + (sp.z - from.z) * sitE; Pl.y = from.y + (to.y - from.y) * sitE;
    Pl.heading = from.h + to.dh * sitE;
    if (!sitGoal && sitU <= 0) { Pl.seat = null; sitE = 0; Pl.x = from.x; Pl.z = from.z; L.surface(Pl); }
    return true;
  }

  Pl.update = function (dt) {
    // turning
    var turn = (keys.KeyQ || keys.ArrowLeft ? 1 : 0) - (keys.KeyE || keys.ArrowRight ? 1 : 0);
    Pl.yaw += turn * 1.9 * dt;
    // the camera eases over to the swing and back, so it does not rock with the player
    var hold = Pl.ride && Pl.ride.type === 'swing' && Pl.ride.r.scr.ph < 3 ? 1 : 0;
    Pl.camW += (hold - Pl.camW) * Math.min(1, dt * 3); if (Pl.camW < 0.002) Pl.camW = 0;
    if (Pl.ride && rideStep(dt)) return;
    if (Pl.tray && (!lunchTime() || L.placeAt(Pl.x, Pl.z, Pl.level) !== 'Cafeteria')) { holdTray(false); hintT = 0; }
    var arms = throwT > 0 ? THROW : (S.behavior.playerBall().held ? CARRY : (Pl.tray ? trayArms(dt) : null));
    if (throwT > 0) throwT -= dt;
    if (arms || posed) posed = S.behavior.ridePose(S.people.player(), arms, dt);
    if (Pl.seat && seatStep(dt)) {
      Pl.moving = false; Pl.speed = 0; Pl.running = false;
      lastX = Pl.x; lastZ = Pl.z;
      Pl.inside = L.insideBuilding(Pl.x, Pl.z, Pl.level);
      S.people.setPlayer(Pl.x, Pl.z, Pl.heading, false, 0.9, !(Pl.fp || Pl.hideAvatar), Pl.phase, Pl.y, Pl.level, 0, dt, sitE);
      return;
    }
    // movement relative to the camera
    var fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.z;
    var str = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.x;
    var fx = -Math.sin(Pl.yaw), fz = -Math.cos(Pl.yaw), rx = -fz, rz = fx;
    var mx = fx * fwd + rx * str, mz = fz * fwd + rz * str, ml = Math.hypot(mx, mz);
    Pl.running = !!(keys.ShiftLeft || keys.ShiftRight) || Math.hypot(joy.x, joy.z) > 0.9 || (Pl.runOn && ml > 0.05);
    if (ml > 0.05) {
      var spd = (Pl.running ? RUN : WALK) * Math.min(1, ml);
      if (L.stairAt(Pl.x, Pl.z)) spd = Math.min(spd, STAIR_MAX);
      mx /= ml; mz /= ml;
      var total = spd * dt, steps = Math.max(1, Math.ceil(total / 0.1)), sx = mx * total / steps, sz = mz * total / steps;
      var ox = Pl.x, oz = Pl.z;
      for (var i = 0; i < steps; i++) {
        var r = L.resolve(Pl.x + sx, Pl.z + sz, RADIUS, false, Pl.level); Pl.x = r.x; Pl.z = r.z;
        L.surface(Pl);            // floor height; on a stair flight this also switches the level at mid-height
      }
      var moved = Math.hypot(Pl.x - ox, Pl.z - oz);
      Pl.speed = moved / Math.max(dt, 1e-4); Pl.moving = Pl.speed > 0.4;
      // face the direction of travel (smoothly)
      var target = Math.atan2(mx, mz), da = Math.atan2(Math.sin(target - Pl.heading), Math.cos(target - Pl.heading));
      Pl.heading += da * Math.min(1, dt * 12);
      Pl.phase += dt * Pl.speed * 2.7;        // leg swing follows the speed (longer strides than before)
    } else { Pl.speed = 0; Pl.moving = false; }
    L.surface(Pl);
    Pl.inside = L.insideBuilding(Pl.x, Pl.z, Pl.level);
    if (Pl.inside && S.behavior.playerBall().held) {      // the ball is an outdoor ball
      S.behavior.ballReset(); hintT = 0; if (S.hud) S.hud.toast('The ball stays outside \u2014 it is back by the court', 2.6);
    }
    if ((hintT -= dt) <= 0) { hintT = 0.2; rideHint(); }
    S.people.setPlayer(Pl.x, Pl.z, Pl.heading, Pl.moving, Pl.running ? 1.2 : 0.9, !(Pl.fp || Pl.hideAvatar), Pl.phase, Pl.y, Pl.level, Pl.speed, dt, 0);
  };

  // Phone held upright: on a swing, the slide or hopscotch the touch buttons (their top is Pl.btnTop, a part of the screen
  // height, hud.js) must not lie over the player, also with the camera from the side.  The camera tilts down until the
  // player's feet show above the buttons; on the swing it also stands far enough back that the whole arc is in the picture.
  // Sideways, and with a keyboard, nothing changes.
  var lift = 0, FEET = 0.35, CLEAR = 0.02, HIGHEST = 0.3;      // the feet hang this far under Pl.y / the seat; screen parts
  var SWING_HALF = 2.4;      // m to either side of the swing's rest point that the picture must hold
  function tanHalf(camera) { return Math.tan(camera.fov * Math.PI / 360); }
  function liftCamera(camera, feetY, px, pz, dt) {
    var on = Pl.touch && camera.aspect < 1 && Pl.btnTop && Pl.ride && Pl.ride.type !== 'wait';
    lift += ((on ? 1 : 0) - lift) * Math.min(1, dt * 3); if (lift < 0.002) { lift = 0; return; }
    var cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    var down = Math.atan2(cy - tgt.y, Math.hypot(tgt.x - cx, tgt.z - cz)), feet = Math.atan2(cy - feetY + FEET, Math.hypot(px - cx, pz - cz));
    var at = Math.max(HIGHEST, Pl.btnTop - CLEAR), want = Math.atan((2 * at - 1) * tanHalf(camera));
    camera.rotateX(-Math.max(0, feet - down - want) * lift);
  }

  var tgt = new THREE.Vector3();
  // Third-person camera at a FIXED distance: walls never shorten it, tilt it or switch the
  // view.  Whatever stands between camera and player is cut away in the shaders instead
  // (see the cutaway patch in world.js).  Only the wheel changes Pl.dist; Pl.camDist eases
  // toward it over about 0.2 s.
  Pl.updateCamera = function (camera, dt) {
    var diff = Pl.dist - Pl.camDist, mv = Math.min(Math.abs(diff), Math.min(ZOOM_SPEED, Math.abs(diff) * 10 + 0.4) * dt);
    Pl.camDist += Math.sign(diff) * mv;
    if (Pl.fp) {
      var ey = Pl.y + EYE + 0.05;
      camera.position.set(Pl.x, ey, Pl.z);
      var fx = -Math.sin(Pl.yaw), fz = -Math.cos(Pl.yaw), p = clamp(Pl.pitch, -1.3, 1.3);
      camera.lookAt(Pl.x + fx * Math.cos(p), ey - Math.sin(p), Pl.z + fz * Math.cos(p));
      return;
    }
    var w = Pl.camW, px = Pl.x + (anchor.x - Pl.x) * w, pz = Pl.z + (anchor.z - Pl.z) * w;
    var head = Pl.y + (anchor.y - Pl.y) * w + 1.25, cd = Pl.camDist, pitch = clamp(Pl.pitch, 0.03, 1.3);
    if (lift) cd += Math.max(0, SWING_HALF / (tanHalf(camera) * camera.aspect) - cd) * lift * w;
    camera.position.set(px + Math.sin(Pl.yaw) * Math.cos(pitch) * cd, Math.max(0.45, head + Math.sin(pitch) * cd), pz + Math.cos(Pl.yaw) * Math.cos(pitch) * cd);
    tgt.set(px, head - 0.1, pz); camera.lookAt(tgt);
    liftCamera(camera, head - 1.25, px, pz, dt);
  };
})();
