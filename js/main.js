/*
 * main.js - bootstraps the renderer / scene / lights, owns the main loop and
 * exposes the CAMPUS.debug handle used by the automated tests.
 */
(function () {
  'use strict';
  var S = window.CAMPUS, L = S.layout, THREE = window.THREE;
  var started = false, renderer, scene, camera, sun, hemi, clockFps = 0, fpsAvg = 60, last = 0, info = { calls: 0, triangles: 0 };
  var marker = null, P, Pl, H, nearNpc = null, orbitT = 0, tmpV = null, touchTalk = null, touchSit = null, sitLabel = 'Sit';
  var SKY = 0xCFE8FA, hudInfo = {};
  var qLevels = [], qLevel = 0, qAuto = false, qCtrl = null, qToastShown = false;
  var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  if (isTouch) document.body.classList.add('touch');          // picks the touch wording, already while the school is loading
  // phone picture: everybody is drawn with fewer triangles (people.js).  On for touch devices; ?lite=1 / ?lite=0 overrides.
  var liteArg = /[?&]lite=([01])/.exec(window.location.search);
  S.lite = liteArg ? liteArg[1] === '1' : !!isTouch;

  // ---------------------------------------------------------------- automatic render quality
  // Controller without any three.js: step(frameMs) once per rendered frame, returns the level to use.
  function makeQualityController(numLevels, opt) {
    opt = opt || {};
    var o = {
      startIgnore: opt.startIgnore || 3000, settle: opt.settle || 1000, maxSample: opt.maxSample || 250, tau: opt.tau || 1000,
      downMs: opt.downMs || 28, downHold: opt.downHold || 2500, upMs: opt.upMs || 20, upBase: opt.upBase || 10000,
      upMax: opt.upMax || 80000, failWin: opt.failWin || 8000, okWin: opt.okWin || 30000, hardMax: opt.hardMax || 1000, valMax: opt.valMax || 100, lockBase: opt.lockBase || 60000, lockMax: opt.lockMax || 480000, warm: opt.warm || 600
    };
    var c = {
      level: 0, avg: 0, avgRaw: 0, warmT: 0, bigRun: 0, refLevel: -1, refAvg: 0, downLock: o.lockBase, downLockUntil: -1, changes: 0, upWait: o.upBase,
      t: 0, ignoreUntil: o.startIgnore, haveAvg: false, aboveSince: -1, belowSince: -1, lastUp: -1e9, upPending: false, lastChange: 0, lastDir: 0,
      reset: function () {
        c.t = 0; c.ignoreUntil = o.startIgnore; c.haveAvg = false; c.aboveSince = -1; c.belowSince = -1; c.lastUp = -1e9; c.upPending = false; c.refLevel = -1; c.downLockUntil = -1; c.downLock = o.lockBase;
      },
      setLevel: function (n) {
        c.level = n; c.haveAvg = false; c.aboveSince = -1; c.belowSince = -1; c.ignoreUntil = c.t + o.settle;
      },
      step: function (ms) {
        if (ms > o.maxSample) c.bigRun++; else c.bigRun = 0;
        // one huge frame is a stall (hidden tab, loading); two in a row is a really slow device.
        // A stall does not advance the controller clock, so no timer expires while nobody was looking; after a long one (over a second:
        // the tab was hidden) the holds also start again from fresh samples. A short single hitch must not restart them, or a device
        // that hitches every few seconds could never finish the hold that steps the quality back up.
        if (ms > 0 && c.bigRun === 1) { if (ms > o.hardMax) { c.aboveSince = -1; c.belowSince = -1; } return c.level; }
        c.t += ms;
        if (ms <= 0 || c.t < c.ignoreUntil) return c.level;
        if (ms > o.hardMax) ms = o.hardMax;
        var v = ms < o.valMax ? ms : o.valMax, w;
        // after a restart the average is a plain mean for the first 0.6 s (one noisy frame must not decide anything), then exponential
        if (!c.haveAvg) { c.avg = v; c.avgRaw = ms; c.haveAvg = true; c.warmT = ms; }
        else {
          w = c.warmT < o.warm ? ms / (c.warmT + ms) : 1 - Math.exp(-ms / o.tau);
          c.avg += (v - c.avg) * w; c.avgRaw += (ms - c.avgRaw) * w;
          if (c.warmT < o.warm) c.warmT += ms;
        }
        if (c.warmT < o.warm) return c.level;
        if (c.upPending && c.t - c.lastUp >= o.okWin) { c.upWait = o.upBase; c.upPending = false; }
        if (c.avg > o.downMs) {
          c.belowSince = -1;
          if (c.aboveSince < 0) c.aboveSince = c.t;
          if (c.t - c.aboveSince >= o.downHold && c.t >= c.downLockUntil) {
            // the descent so far brought nothing: go back to where it started and stop trying for a while
            if (c.refLevel >= 0 && c.level - c.refLevel >= 2) {
              if (c.avgRaw > 0.9 * c.refAvg) {
                c.setLevel(c.refLevel); c.downLockUntil = c.t + c.downLock; c.downLock = Math.min(o.lockMax, c.downLock * 2);
                c.refLevel = -1; c.changes++; c.lastDir = -1;
                return c.level;
              }
              c.refLevel = c.level; c.refAvg = c.avgRaw;
            }
            if (c.level < numLevels - 1) {
              if (c.refLevel < 0) { c.refLevel = c.level; c.refAvg = c.avgRaw; }
              if (c.t - c.lastUp <= o.failWin) c.upWait = Math.min(o.upMax, c.upWait * 2);
              c.setLevel(c.level + 1); c.changes++; c.lastDir = 1; c.upPending = false;
            }
          }
        } else {
          if (c.refLevel >= 0) { c.downLock = o.lockBase; c.refLevel = -1; }
          if (c.avg < o.upMs) {
            c.aboveSince = -1;
            if (c.belowSince < 0) c.belowSince = c.t;
            if (c.t - c.belowSince >= c.upWait && c.level > 0) {
              c.setLevel(c.level - 1); c.lastUp = c.t; c.upPending = true; c.changes++; c.lastDir = -1;
            }
          } else { c.aboveSince = -1; c.belowSince = -1; }
        }
        return c.level;
      }
    };
    return c;
  }
  // level list for a device pixel ratio; levels identical to the one before are dropped.  The phone picture (lite) never
  // asks for a shadow map above 1024 (a quarter of the desktop's 2048 pixels).
  function buildQualityLevels(dpr, lite) {
    var defs = [[2, 2048], [1.5, 2048], [1, 1024], [0.75, 1024], [0.6, 0]], out = [], i, d, pr, sh, prev;
    for (i = 0; i < defs.length; i++) {
      d = defs[i]; pr = Math.min(dpr, d[0]); sh = lite ? Math.min(d[1], 1024) : d[1];
      prev = out[out.length - 1];
      if (prev && prev.pr === pr && prev.shadow === sh) continue;
      out.push({ cap: d[0], pr: pr, shadow: sh });
    }
    return out;
  }
  function currentPR() { var q = qLevels[qLevel]; return Math.min(window.devicePixelRatio || 1, q ? q.cap : 2); }
  function applyQuality(n) {
    var q = qLevels[n]; if (!q) return;
    qLevel = n;
    renderer.setPixelRatio(currentPR());
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (q.shadow > 0) {
      if (sun.shadow.mapSize.x !== q.shadow) {
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        sun.shadow.mapSize.set(q.shadow, q.shadow);
      }
      sun.castShadow = true;
    } else sun.castShadow = false;
  }
  function qualityInfo() {
    var q = qLevels[qLevel];
    return { auto: qAuto, level: qLevel, levels: qLevels.length, pixelRatio: renderer ? renderer.getPixelRatio() : 0, shadow: q && q.shadow > 0 ? sun.shadow.mapSize.x : 0, avgMs: qCtrl ? Math.round(qCtrl.avg * 10) / 10 : 0 };
  }
  function setQuality(x) {
    if (x === 'auto') { qAuto = true; qCtrl.reset(); qCtrl.level = qLevel; return qualityInfo(); }
    var n = Math.max(0, Math.min(qLevels.length - 1, Math.round(Number(x)) || 0));
    qAuto = false; qCtrl.level = n; applyQuality(n);
    return qualityInfo();
  }

  function boot() {
    var loadMsg = document.getElementById('loadMsg'), startBtn = document.getElementById('startBtn');
    startBtn.disabled = true;
    if (!window.THREE || !S.world || !S.player || !S.people) {
      loadMsg.textContent = 'The 3D engine could not load. Check your connection and reload.'; loadMsg.style.color = '#b00010'; loadMsg.style.fontWeight = '700';
      return;
    }
    tmpV = new THREE.Vector3();
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch (e) { loadMsg.textContent = 'WebGL is not available in this browser.'; return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    qLevels = buildQualityLevels(window.devicePixelRatio || 1, S.lite);
    qCtrl = makeQualityController(qLevels.length);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.id = 'scene';
    document.body.insertBefore(renderer.domElement, document.body.firstChild);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(SKY);
    scene.fog = new THREE.Fog(SKY, 140, 720);
    camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.25, 2600);

    hemi = new THREE.HemisphereLight(0xE4EEFF, 0x9CB878, 0.55); scene.add(hemi);
    sun = new THREE.DirectionalLight(0xFFF1D0, 0.5);
    sun.castShadow = true; sun.shadow.mapSize.set(qLevels[0].shadow, qLevels[0].shadow);
    var sc = sun.shadow.camera; sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 400;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    // the phone's shadow pixels are twice as wide: with the desktop numbers, walls turned a little from the sun get stripes
    if (S.lite) { sun.shadow.bias = -0.001; sun.shadow.normalBias = 0; }
    scene.add(sun); scene.add(sun.target);
    (function () {
      var m = /[?&]q=([^&]*)/.exec(window.location.search), v = m ? decodeURIComponent(m[1]) : '';
      if (v === 'auto') qAuto = true;
      else if (/^[0-4]$/.test(v)) { qAuto = false; applyQuality(Math.min(+v, qLevels.length - 1)); qCtrl.level = qLevel; }
      else qAuto = !navigator.webdriver;
    })();

    loadMsg.textContent = 'Building the school...';
    // give the browser a moment to paint the overlay, then build the world
    setTimeout(function () {
      S.world.build(scene);
      S.nav.build();
      P = S.people; Pl = S.player; H = S.hud; P.stepHook = function (d) { S.world.swingStep(d); };
      P.afterSteps = function () { Pl.rideSync(); };
      P.init(scene);
      Pl.init(renderer.domElement);
      H.init();
      Pl.teleport(8, 54); Pl.heading = Math.PI;
      Pl.on.map = function () { H.toggleMap(); };
      Pl.on.help = function () { H.toggleHelp(); Pl.clearKeys(); };
      Pl.on.blocked = function () { return !started ? 'overlay' : (H.isHelpOpen() ? 'help' : false); };
      setupTouchButtons();
      Pl.on.mute = toggleMute;
      Pl.on.fast = function () { P.clock.fast = !P.clock.fast; H.toast(P.clock.fast ? 'Fast time x5' : 'Normal time', 1.4); };
      Pl.on.talk = talk; Pl.on.joy = H.joy;
      Pl.on.escape = function () { if (H.big) H.toggleMap(false); H.toggleHelp(false); Pl.clearKeys(); };
      startBtn.disabled = false; loadMsg.textContent = '';
      startBtn.addEventListener('click', start); startBtn.focus();
      window.addEventListener('keydown', function (e) { if (!started && (e.code === 'Enter')) start(); });
      window.addEventListener('resize', onResize);
      S.checks = { unreachable: S.nav.check().length };
      requestAnimationFrame(frame);
      document.documentElement.setAttribute('data-ready', '1');
    }, 30);
  }

  // Touch devices get two small on-screen buttons: Talk (same as F) and ? (help)
  // On-screen buttons: the speaker (mute) button is always there; Talk (same as F) and ? (help)
  // only on touch devices.  Buttons give the focus back so the keyboard keeps driving the player.
  function toggleMute() { if (!S.audio) return; var m = S.audio.toggleMute(); H.toast(m ? 'Sound off' : 'Sound on', 1.2); }
  function setupTouchButtons() {
    var mute = document.getElementById('btnMute');
    if (mute) mute.addEventListener('click', function (e) { if (S.audio) S.audio.init(); toggleMute(); if (e.detail > 0) mute.blur(); });   // keyboard activation keeps its focus ring
    var help = document.getElementById('btnHelp'); touchTalk = document.getElementById('btnTalk'); touchSit = document.getElementById('btnSit');
    if (!isTouch || !help || !touchTalk || !touchSit) { touchTalk = touchSit = null; return; }
    Pl.touch = true;          // the player's seat prompts then say "Tap Sit" instead of "Press C"
    touchTalk.hidden = false; touchSit.hidden = false; help.hidden = false;
    // Run is a switch.  It acts on pointerdown: a second finger (the first one is on the joystick) gets no click event.
    var run = document.getElementById('btnRun');
    var toggleRun = function () { Pl.runOn = !Pl.runOn; run.setAttribute('aria-pressed', String(Pl.runOn)); };
    run.hidden = false;
    run.addEventListener('pointerdown', function (e) { e.preventDefault(); toggleRun(); });
    run.addEventListener('click', function (e) { if (e.detail === 0) toggleRun(); });      // keyboard activation
    // Sit / Swing / Shoot ... act on pointerdown too: the finger on the joystick may still be down (and a tap right after it gets no click)
    var sit = function () { if (started && !touchSit.disabled && Pl.on.sit) Pl.on.sit(); touchSit.blur(); };
    touchSit.addEventListener('pointerdown', function (e) { e.preventDefault(); sit(); });
    touchSit.addEventListener('click', function (e) { if (e.detail === 0) sit(); });      // keyboard activation
    var say = function () { if (!touchTalk.disabled) talk(); touchTalk.blur(); };
    touchTalk.addEventListener('pointerdown', function (e) { e.preventDefault(); say(); });      // (as above: walking up to somebody, thumb still on the joystick)
    touchTalk.addEventListener('click', function (e) { if (e.detail === 0) say(); });      // keyboard activation
    help.addEventListener('click', function () { H.toggleHelp(); Pl.clearKeys(); });
  }
  function start() {
    if (started) return;
    if (S.audio) S.audio.init();          // we are inside a user gesture (click / key): audio may start
    if (qCtrl) qCtrl.reset();
    started = true; Pl.enabled = true; document.getElementById('overlay').hidden = true; renderer.domElement.focus();
  }
  function onResize() {
    renderer.setPixelRatio(currentPR());
    renderer.setSize(window.innerWidth, window.innerHeight); camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  }

  function talk() {
    if (!started) return;
    var n = P.nearestTo(Pl.x, Pl.z, 3.2, Pl.level);
    if (!n) { H.toast('Nobody close enough - walk up to someone and press F', 1.8); return; }
    // face the player and speak
    n.talkFace = n.sit < 0.5 ? Math.atan2(Pl.x - n.x, Pl.z - n.z) : null;     // (seated ones only turn the head)
    var line = P.speak(n);
    H.say(n, line, 3.4);
    if (S.audio) S.audio.talk(n, line);
  }

  // keep the sun's shadow box centred on the player, snapped to shadow texels
  var right = null, up = null, dir = null, tmpUp = null;
  // re-light the scene from the school clock, stepped every 0.5 game minutes so shadow edges do not crawl
  var lastLightT = -999;
  function applyDayLight() {
    var t = P.clock.t, d = t - lastLightT;
    if (d >= 0 && d < 0.5) return;
    lastLightT = t;
    var L2 = S.world.dayLight(t);
    sun.color.copy(L2.sunColor); sun.intensity = L2.sunInt; hemi.color.copy(L2.hemiSky); hemi.groundColor.copy(L2.hemiGround); hemi.intensity = L2.hemiInt;
    scene.fog.color.copy(L2.fog); scene.background.copy(L2.fog);
  }
  function updateSun(cx, cz) {
    applyDayLight();
    if (!right) { right = new THREE.Vector3(); up = new THREE.Vector3(); tmpUp = new THREE.Vector3(0, 1, 0); dir = new THREE.Vector3(); }
    dir.copy(S.world.sunDir);
    right.crossVectors(tmpUp, dir).normalize(); up.crossVectors(dir, right).normalize();
    var texel = 110 / sun.shadow.mapSize.x, t = tmpV.set(cx, 0, cz);
    var a = Math.round(t.dot(right) / texel) * texel, b = Math.round(t.dot(up) / texel) * texel, c = t.dot(dir);
    sun.target.position.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(dir, c);
    sun.position.copy(sun.target.position).addScaledVector(dir, 160);
    sun.target.updateMatrixWorld();
  }

  var pushX = 0, pushZ = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var frameMs = now - last, dt = Math.min(0.05, frameMs / 1000 || 0.016); last = now;
    if (dt > 0) fpsAvg += (1 / dt - fpsAvg) * 0.05;
    if (started) {
      Pl.update(dt);
      Pl.updateCamera(camera, dt);
    } else {
      // title screen: slow orbit around the school
      orbitT += dt * 0.07;
      var a = orbitT + 0.6, rad = 118;
      camera.position.set(10 + Math.sin(a) * rad * 0.9, 42, 14 + Math.cos(a) * rad * 0.8);
      camera.lookAt(0, 4, 6);
      S.people.setPlayer(Pl.x, Pl.z, Pl.heading, false, 0, true, 0);
    }
    // cutaway uniforms: on only in third person while playing
    var cut = S.world.cut;
    cut.uCutCam.value.copy(camera.position); cut.uCutTarget.value.set(Pl.x, Pl.y + 1.3, Pl.z); cut.uCutOn.value = (started && !Pl.fp) ? 1 : 0;
    if (marker) marker.position.set(Pl.x, Pl.y + 1.3, Pl.z);
    applyVisibility(started, dt);
    P.update(dt, camera, Pl.x, Pl.z, Pl.level);
    if (Pl.ride) { Pl.updateCamera(camera, 0); cut.uCutCam.value.copy(camera.position); cut.uCutTarget.value.set(Pl.x, Pl.y + 1.3, Pl.z); }      // the seat moved with this frame's simulation step
    pushX = Pl.x; pushZ = Pl.z;
    S.world.update(dt, camera, { x: Pl.x, z: Pl.z });
    if (started && (Pl.x !== pushX || Pl.z !== pushZ)) {
      // a bus or car pushed the player this frame: figure, camera, cut-away target and marker follow at once
      P.movePlayer(Pl.x, Pl.z); Pl.updateCamera(camera, 0);
      cut.uCutCam.value.copy(camera.position); cut.uCutTarget.value.set(Pl.x, Pl.y + 1.3, Pl.z);
      if (marker) marker.position.set(Pl.x, Pl.y + 1.3, Pl.z);
    }
    updateSun(started ? Pl.x : 8, started ? Pl.z : 10);
    // nearby character for the F prompt
    nearNpc = started ? P.nearestTo(Pl.x, Pl.z, 3.2, Pl.level) : null;
    var place = L.placeAt(Pl.x, Pl.z, Pl.level);
    if (touchTalk) touchTalk.disabled = !nearNpc;
    if (touchSit) {
      touchSit.disabled = !Pl.seatHint;
      var sl = Pl.ride && (Pl.ride.type === 'hopscotch' || Pl.ride.type === 'wait') ? 'Stop' : Pl.seat || Pl.ride ? 'Stand' : (Pl.act === 'swing' ? 'Swing' : (Pl.act === 'slide' ? 'Slide' : (Pl.act === 'hop' ? 'Hop' : (Pl.act === 'throw' ? 'Throw' : Pl.act === 'shoot' ? 'Shoot' : (Pl.act === 'pick up' ? 'Pick up' : (Pl.act === 'get lunch' ? 'Get lunch' : 'Sit'))))));
      if (sl !== sitLabel) touchSit.textContent = sitLabel = sl;
    }
    hudInfo.player = Pl; hudInfo.place = place; hudInfo.nearNpc = nearNpc; hudInfo.project = project;
    H.update(hudInfo);
    if (S.audio) S.audio.update(dt, Pl, started);
    if (qAuto && started) {
      var ql = qCtrl.step(frameMs);
      if (ql !== qLevel) {
        var wasDown = ql > qLevel;
        applyQuality(ql);
        if (wasDown && !qToastShown) { qToastShown = true; H.toast('Graphics lowered to keep things smooth', 3); }
      }
    }
    renderer.info.reset();
    renderer.render(scene, camera);
    info.calls = renderer.info.render.calls; info.triangles = renderer.info.render.triangles;
  }
  // What is shown depends on where the player is:
  //   outside            -> everything, both roofs
  //   inside, level 0    -> second floor (slab, walls, furniture, signs, people) and both roofs hidden
  //   inside, level 1    -> only the upper roof hidden (also on the upper half of a stair flight)
  // The low roofs dissolve over 0.4 s instead of popping (world.js fadeRoof).  Hidden groups stop casting shadows too.
  var roofX = 0, roofZ = 0;
  function applyVisibility(playing, dt) {
    var W = S.world, inside = playing && Pl.inside, tower = inside && !!L.stairAt(Pl.x, Pl.z), fp = Pl.fp;
    // first person keeps everything (you look up at ceilings); in a stair tower the upper floor
    // stays so nothing pops at mid-flight
    var down = inside && !fp && Pl.level === 0 && !tower;
    var roofJump = Math.abs(Pl.x - roofX) + Math.abs(Pl.z - roofZ) > 2; roofX = Pl.x; roofZ = Pl.z;       // teleports skip the fade
    var snap = !(dt > 0) || roofJump || !playing;
    W.fadeRoof(!(inside && !fp && (Pl.level === 0 || tower)), dt, snap);
    W.fadeRoofUp(!(inside && !fp), dt, snap);
    P.view.hideUpper = W.fadeUpper(!down, dt, snap) < 0.5; P.view.thirdPerson = playing && !fp;
    // draw-call savers: room contents nobody can see
    var c = camera.position, far = !playing || (!Pl.inside && (c.x < -56 || c.x > 24 || c.z < -32 || c.z > 16));
    W.upperInterior.visible = !far;                                       // upstairs furniture / desks / signs
    W.underGroup.visible = !far && !(inside && !fp && Pl.level === 1 && !tower);   // ground wing rooms are under the floor when upstairs
    W.updateCutMaterials(Pl.y, tower, Pl.level === 1 && !tower);
  }
  function project(x, y, z) {
    var v = tmpV.set(x, y, z).project(camera);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }

  // ---------------------------------------------------------------- debug
  S.debug = {
    teleport: function (x, z, level) { Pl.teleport(x, z, level); Pl.inside = L.insideBuilding(Pl.x, Pl.z, Pl.level); return { x: Pl.x, z: Pl.z, level: Pl.level, y: Pl.y }; },
    setTime: function (hours) { P.setTime(hours); if (S.audio) S.audio.syncBlock(); },
    start: start,
    setYaw: function (yaw, pitch, dist) { Pl.yaw = yaw; if (pitch !== undefined) Pl.pitch = pitch; if (dist !== undefined) { Pl.dist = dist; Pl.camDist = dist; } },
    // test hook: replace the avatar by an unlit magenta sphere at the head and count its visible pixels.
    // Returns { seen, full }: pixels with normal depth testing vs. with nothing in front.
    markerTest: function (noCut, noPeople) {
      if (!marker) { marker = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff00ff, fog: false })); scene.add(marker); }
      Pl.hideAvatar = true; marker.visible = true; marker.position.set(Pl.x, Pl.y + 1.3, Pl.z);
      Pl.update(0); Pl.updateCamera(camera, 5);
      var cut = S.world.cut; cut.uCutCam.value.copy(camera.position); cut.uCutTarget.value.set(Pl.x, Pl.y + 1.3, Pl.z); cut.uCutOn.value = (Pl.fp || noCut) ? 0 : 1;
      applyVisibility(true); P.update(0, camera, Pl.x, Pl.z, Pl.level);
      var gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, buf = new Uint8Array(w * h * 4), out = {};
      var parts = P.parts(), pk; for (pk in parts) parts[pk].visible = !noPeople;       // optionally ignore other characters as occluders
      [['seen', true], ['full', false]].forEach(function (q) {
        marker.material.depthTest = q[1]; marker.renderOrder = q[1] ? 0 : 999;
        renderer.render(scene, camera); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        var c = 0; for (var i = 0; i < buf.length; i += 4) if (buf[i] > 235 && buf[i + 1] < 25 && buf[i + 2] > 235) c++;
        out[q[0]] = c;
      });
      for (pk in parts) parts[pk].visible = true;
      marker.material.depthTest = true; marker.renderOrder = 0; marker.visible = false; Pl.hideAvatar = false;
      return out;
    },
    setHeading: function (h) { Pl.heading = h; },
    audioState: function () { return S.audio ? S.audio.state() : { ctxState: 'none', muted: false, activeVoices: 0, crowdLevel: 0, ambience: 'out', masterGain: 0 }; },
    getState: function () {
      return {
        x: Pl.x, z: Pl.z, y: Pl.y, level: Pl.level, place: L.placeAt(Pl.x, Pl.z, Pl.level), period: P.blockName(), time: P.clock.t / 60, clock: P.fmtTime(),
        inside: Pl.inside, seated: !!Pl.seat, seat: Pl.seat ? { x: Pl.seat.x, z: Pl.seat.z } : undefined, npcCount: P.count(), visibleNpc: P.visibleCount(), fps: Math.round(fpsAvg), calls: info.calls, triangles: info.triangles,
        roofVisible: S.world.roofGroup.visible, upperRoofVisible: S.world.roofUpGroup.visible, upperVisible: S.world.upperGroup.visible, upperDrawn: P.drawnOnLevel(1), programs: renderer.info.programs ? renderer.info.programs.length : 0, light: { hour: S.world.light.hour, sunEl: S.world.light.sunEl, sunInt: S.world.light.sunInt, hemiInt: S.world.light.hemiInt }, fast: P.clock.fast, quality: qualityInfo(), started: started, fp: Pl.fp, muted: !!(S.audio && S.audio.muted), camDist: Pl.camDist, zoom: Pl.dist, cutOn: S.world.cut.uCutOn.value
      };
    },
    // advance only the simulation (no rendering) - used by tests
    simulate: function (seconds, dt, cb) {
      dt = dt || 0.1; var fakeCam = { position: new THREE.Vector3(0, 0, 0) };
      for (var t = 0; t < seconds; t += dt) { S.world.update(dt, fakeCam, null); P.update(dt, fakeCam, Pl.x, Pl.z, Pl.level); if (cb) cb(t); }
    },
    balls: function () { return S.behavior.looseBalls().map(function (b) { return { x: b.x, y: b.y, z: b.z, vx: b.vx, vz: b.vz, home: { x: b.home.x, z: b.home.z } }; }); },
    kickBall: function (i, vx, vz, vy) { S.behavior.kickLoose(i, vx, vz, vy); },
    npcs: function () { return P.list.filter(function (n) { return n !== P.player(); }); },
    renderInfo: function () { return { calls: info.calls, triangles: info.triangles }; },
    setQuality: setQuality,
    quality: qualityInfo,
    makeQualityController: makeQualityController,
    buildQualityLevels: buildQualityLevels,
    setFast: function (f) { P.clock.fast = !!f; },
    cameraObj: function () { return camera; },
    rendererObj: function () { return renderer; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
