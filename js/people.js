/*
 * people.js - the (entirely fictional) students and staff, the pretend school
 * day clock, their routines, walking along the nav graph, and rendering.
 *
 * Rendering: ALL characters (and the player) are drawn with a handful of
 * InstancedMeshes, one per body part (torso, head, hair, eyes, 2 arms, 2 legs,
 * backpack).  Per-instance colour comes from setColorAt, matrices are written
 * straight into the instance buffers each frame.  Hidden characters get a
 * zero-scale matrix.  Limbs are only animated near the camera.
 */
(function () {
  'use strict';
  if (!window.THREE) return;     // engine failed to load: main.js shows a message
  var S = window.CAMPUS, L = S.layout, nav = S.nav, THREE = window.THREE;
  var P = S.people = {};
  var CFG = S.config = S.config || {}; if (!CFG.studentsPerClass) CFG.studentsPerClass = 8;
  var B = null;                 // behaviour module (behavior.js), resolved in P.init
  var U = S.world.util, C = U.C;

  // ===================================================== the pretend schedule
  // Game time is in minutes after midnight.
  var T = { ARRIVE: 440, MORNING: 480, LUNCH: 660, AFTERNOON: 815, DISMISS: 885, END: 930, RESET: 935, MORNING_RESTART: 435 };
  P.T = T;
  var clock = P.clock = { t: 7 * 60 + 38, fast: false, minPerSec: 0.3, now: 0 };   // a school day is about 28 real minutes
  P.blockName = function (t) {
    t = t === undefined ? clock.t : t;
    if (t < T.ARRIVE) return 'Before School';
    if (t < T.MORNING) return 'Arrival';
    if (t < T.LUNCH) return 'Morning Classes';
    if (t < T.AFTERNOON) return 'Lunch & Recess';
    if (t < T.DISMISS) return 'Afternoon Classes';
    if (t < T.END) return 'Dismissal';
    return 'After School';
  };
  // The line beside the clock: what the school is doing now and what comes next, as [now, next] (after school: [now]).
  // Lunch waves and recesses run side by side from 11:00 on, so they are one block here.
  var DAY = [[0, 'Before school'], [T.ARRIVE, 'Arrival'], [T.MORNING, 'Class'], [T.LUNCH, 'Lunch & Recess'], [T.AFTERNOON, 'Class'], [T.DISMISS, 'Dismissal'], [T.END, 'After school']];
  P.dayLine = function (t) {
    t = t === undefined ? clock.t : t;
    var i = DAY.length - 1; while (i > 0 && t < DAY[i][0]) i--;
    var n = DAY[i + 1];
    return n ? ['Now: ' + DAY[i][1] + ' \u00b7', 'Next: ' + n[1] + ' ' + P.fmtTime(n[0]).replace(/ .M$/, '')] : ['Now: ' + DAY[i][1]];
  };
  // Every class has its own timetable: [start minute, activity].  Five lunch waves of 25 min (a wave is a run of 4-6 classrooms in
  // building order) each followed by 30 min of recess; one 40 min specials period per class, the room taken from the classroom
  // number and the slot from the wave so that no two classes ever share a specials room.
  var WAVES = [6, 6, 6, 5, 4], LUNCH0 = 660, LUNCH_LEN = 25, RECESS_LEN = 30, SPECIAL_SLOTS = [520, 560, 600, 640, 680], SPECIAL_LEN = 40;
  P.LUNCH_END = LUNCH0 + WAVES.length * LUNCH_LEN;       // the last lunch wave is over (minute of the day)
  function waveOf(ci) { var w = 0, left = ci; while (w < WAVES.length - 1 && left >= WAVES[w]) { left -= WAVES[w]; w++; } return w; }
  P.waveOf = waveOf;
  function classSchedule(ci) {
    var sp = SPECIAL_SLOTS[Math.min(SPECIAL_SLOTS.length - 1, Math.floor(ci / 6))], lu = LUNCH0 + waveOf(ci) * LUNCH_LEN;
    return [[480, 'class'], [sp, 'specials'], [sp + SPECIAL_LEN, 'class'], [lu, 'lunch'], [lu + LUNCH_LEN, 'recess'], [lu + LUNCH_LEN + RECESS_LEN, 'class']];
  }
  var SCHED = []; for (var sci = 0; sci < 27; sci++) SCHED.push(classSchedule(sci));
  P.activity = function (group, t) {
    t = t === undefined ? clock.t : t;
    if (t < T.ARRIVE) return 'hidden';
    if (t < T.MORNING) return 'arrive';
    if (t >= T.END) return 'hidden';
    if (t >= T.DISMISS) return 'dismiss';
    var s = SCHED[group], a = 'class';
    for (var i = 0; i < s.length; i++) if (t >= s[i][0]) a = s[i][1];
    return a;
  };
  P.fmtTime = function (t) {
    t = t === undefined ? clock.t : t;
    var h = Math.floor(t / 60) % 24, m = Math.floor(t % 60), ap = h >= 12 ? 'PM' : 'AM';
    return ((h % 12) || 12) + ':' + (m < 10 ? '0' : '') + m + ' ' + ap;
  };

  // ============================================================== name lists
  var FIRST = ['Ava', 'Leo', 'Mia', 'Noah', 'Zoe', 'Max', 'Lily', 'Sam', 'Ella', 'Ben', 'Ruby', 'Jack', 'Nora', 'Theo', 'Ivy', 'Finn', 'Lucy', 'Owen', 'Maya', 'Eli',
    'Cora', 'Jude', 'Pia', 'Kai', 'Rosa', 'Dan', 'Tess', 'Gus', 'June', 'Cal', 'Wren', 'Abe', 'Luna', 'Hugo', 'Nina', 'Ravi', 'Sofia', 'Tom', 'Alma', 'Ty', 'Bea', 'Omar',
    'Daisy', 'Milo', 'Hazel', 'Jonah', 'Piper', 'Reed', 'Stella', 'Wes', 'Esme', 'Arlo', 'Tilly', 'Rex', 'Nell', 'Otis', 'Posy', 'Dean', 'Faye', 'Ivan', 'Greta', 'Basil',
    'Mabel', 'Colt', 'Lola', 'Emmett', 'Iris', 'Silas', 'Juno', 'Felix', 'Opal', 'Dex', 'Tori', 'Lars', 'Clara', 'Nico', 'Remy', 'Pearl', 'Gabe', 'Kira', 'Joel', 'Vera',
    'Cruz', 'Anya', 'Beau', 'Dina', 'Enzo', 'Fern', 'Gil', 'Hana', 'Ike', 'Jada', 'Kip', 'Lena', 'Moe', 'Neva', 'Orrin', 'Pru', 'Quin', 'Rita', 'Sven', 'Tula', 'Uma', 'Vik',
    'Wade', 'Xena', 'Yara', 'Zed'];
  var SURNAMES = ['Larkin', 'Pemberly', 'Fennimore', 'Oakhaven', 'Bellamy', 'Quimby', 'Thistlewood', 'Hargrove', 'Dunmore', 'Rosewater', 'Wickham', 'Ashgrove', 'Verity',
    'Tolliver', 'Kestrel', 'Brambles', 'Linden', 'Marlowe', 'Penhallow', 'Sutter', 'Calloway', 'Ferris', 'Hollis', 'Juniper', 'Kettle', 'Lockhart', 'Mulberry', 'Nettle',
    'Olwen', 'Prescott', 'Quill', 'Rainey', 'Sparrow', 'Tumble', 'Underhill', 'Valmont', 'Winslow', 'Yarrow', 'Zephyr', 'Alder', 'Birch', 'Clover', 'Dapple', 'Elmwood',
    'Fable', 'Gable', 'Harbor', 'Ivory', 'Jasper', 'Kimble', 'Lumen', 'Moss', 'Nimbus', 'Orchard', 'Pickett'];
  var SKINS = ['#FFDCB8', '#F1C27D', '#E0AC69', '#C68642', '#8D5524', '#5C3A21'];
  var HAIRS = ['#2B1B10', '#4B2E1A', '#8B5A2B', '#D9A441', '#B5361E', '#1B1B1B', '#6B4423', '#E8C27A', '#3A2A1E'];
  var SHIRTS = ['#FF6B6B', '#4FB0F0', '#FFD23F', '#7BD88F', '#B590F0', '#FF9F5A', '#FF9FD2', '#35B8C8', '#F2F2F2', '#E24B4B', '#5E7DB8', '#8DD65A'];
  var PANTS = ['#2F4B7C', '#3B3B4F', '#7A5C3E', '#4A6B3A', '#8A3B3B', '#2E2E2E', '#5B6B8C', '#6B4E8C'];

  // ============================================================ the roster
  var npcs = P.list = [];
  function rr(r, a) { return a[Math.floor(r() * a.length)]; }
  var rnd = L.rng(4242);
  var PLAYER_INDEX = 0;

  function makeNPC(kind, name, role) {
    var n = {
      id: npcs.length + 1, kind: kind, name: name, role: role, x: 0, y: 0, z: 0, level: 0, yo: 0, h: rnd() * 6.28, hidden: true,
      path: null, pi: 0, node: -1, wait: 0, moving: false, sit: 0, sitTarget: false, phase: rnd() * 10, speed: 1.4,
      amp: 0, runK: 0, gx: 0, gz: 0, vel: 0, gw: 0, act: '', ctx: '', dest: null, home: null, wanderAt: 0, stuck: 0, lastD: 0, leaving: false, board: false, bdAt: 0, bT: 0, bD: 0, talkUntil: 0, talkFace: null, mo: 0, sm: 0, smT: 0, oh: 0, ohUntil: 0,
      // pose (behavior.js): head yaw/pitch, absolute arm angle + blend per arm, arm splay, leg offsets, lean, hop offset, sideways sway, carried prop (1 = tray)
      hy: 0, hp: 0, aL: 0, aR: 0, wL: 0, wR: 0, zL: 0, zR: 0, lL: 0, lR: 0, ln: 0, jy: 0, sx: 0, prop: 0, scr: null, spdF: 1,
      rox: 0, roz: 0, rtx: 0, rtz: 0      // render offset (eased) and its target: only added where the body is drawn (ROFF below); the simulation never reads them
    };
    var adult = kind === 'staff' || kind === 'parent';
    n.s = adult ? 1.62 + rnd() * 0.18 : 1.12 + rnd() * 0.16;
    n.width = 0.92 + rnd() * 0.2;
    n.skin = rr(rnd, SKINS); n.hairColor = rr(rnd, HAIRS); if (adult && rnd() < 0.2) n.hairColor = '#B8B8B8';
    n.hairStyle = adult ? Math.floor(rnd() * 4) : Math.floor(rnd() * 3);
    if (adult && n.hairStyle === 3 && rnd() < 0.5) n.hairStyle = 0;
    n.shirt = rr(rnd, SHIRTS); n.pants = rr(rnd, PANTS); n.pack = rr(rnd, SHIRTS);
    n.speedMul = 0.85 + rnd() * 0.3;
    npcs.push(n); return n;
  }

  function buildRoster() {
    var gi = 0, order = {};
    // 27 classes x 8 students
    L.classes.forEach(function (cl, ci) {
      cl.index = ci; cl.group = ci; cl.wave = waveOf(ci); cl.students = [];
      for (var k = 0; k < CFG.studentsPerClass; k++) {
        var idx = ci * CFG.studentsPerClass + k, nm = FIRST[idx % FIRST.length] + ' ' + 'ABCDEFGHJKLMNPRSTW'.charAt((Math.floor(idx / FIRST.length) * 5 + idx * 7) % 18) + '.';
        var n = makeNPC('student', nm, 'Student');
        n.cls = cl; n.seatIdx = k; n.group = cl.group; n.grade = cl.grade; n.home = cl.room;
        n.busRider = (idx % 3 !== 0); n.busIdx = (ci + k) % 2;
        cl.students.push(n);
      }
    });
    // staff
    var si = 0;
    function staff(role, titleMr, extra) {
      var title = titleMr === undefined ? (rnd() < 0.5 ? 'Mr.' : 'Ms.') : titleMr, nm = title + ' ' + SURNAMES[si++ % SURNAMES.length];
      var n = makeNPC('staff', nm, role); for (var k in extra) n[k] = extra[k]; if (n.cu) custodian = n; return n;
    }
    L.classes.forEach(function (cl, ci) {
      cl.teacher = staff('Teacher', undefined, { cls: cl, group: cl.group, grade: cl.grade, home: cl.room, stroll: ['stroll:' + cl.id], sup: ci % 2 === 0 });
    });
    staff('PE Coach', 'Coach', { stroll: ['stroll:gym'], coachNo: 0, group: -1 });
    staff('PE Coach', 'Coach', { stroll: ['stroll:gym'], coachNo: 1, group: -1 });
    staff('Librarian', 'Ms.', { stroll: ['stroll:library'] });
    staff('Music Teacher', undefined, { stroll: ['stroll:music'] });
    staff('Art Teacher', undefined, { stroll: ['stroll:art'] });
    staff('STEM Teacher', undefined, { stroll: ['stroll:stem'] });
    staff('Computer Teacher', undefined, { stroll: ['stroll:computer'] });
    staff('Counselor', 'Ms.', { stroll: ['stroll:counselor'] });
    staff('Resource Teacher', undefined, { stroll: ['stroll:resource'] });
    staff('Principal', 'Ms.', { stroll: ['stroll:hall', 'stroll:lobby', 'stroll:office'], roam: true });
    staff('Assistant Principal', 'Mr.', { stroll: ['stroll:hall', 'stroll:cafe', 'stroll:lobby'], roam: true });
    staff('Secretary', 'Ms.', { stroll: ['stroll:office'] });
    staff('Secretary', 'Mr.', { stroll: ['stroll:office'] });
    staff('Nurse', 'Ms.', { stroll: ['stroll:nurse'] });
    for (var h = 0; h < 3; h++) staff('Cafeteria Helper', undefined, { stroll: ['stroll:cafe'], helper: true });
    staff('Custodian', 'Mr.', { stroll: ['stroll:hall', 'rec:yard', 'stroll:cafe', 'rec:playground'], roam: true, cu: { s: 7919, held: false, st: '', then: '', mopOn: false, sd: 0, cx: NaN, cz: 0, ch: 0, bh: 0, pk: null } });
    // shirt colours for roles
    npcs.forEach(function (n) {
      if (n.role === 'PE Coach') n.shirt = '#E24B4B'; else if (n.role === 'Nurse') n.shirt = '#7FD6C4';
      else if (n.role === 'Custodian') { n.shirt = '#5E7DB8'; n.pants = '#3B3B4F'; } else if (n.role === 'Principal') { n.shirt = '#2F4B7C'; n.pants = '#2E2E2E'; }
      else if (n.role === 'Cafeteria Helper') n.shirt = '#FFFFFF';
    });
  }

  // ============================================ late arrivals (item 45)
  // Each school day 1 to 3 driven children (not bus riders) come in a few minutes after the first class has started, each with a parent (one of three hidden adults,
  // kind 'parent').  They walk in from the drop-off sidewalk to the front office counter, stand there for a while (the secretary gives a small wave), then the child
  // walks to their own seat alone and the parent walks back out and is hidden.  Who is late and when is drawn from this small generator (lvRnd), never from the shared rnd();
  // the whole thing is decided once per day (at start and at the day rollover), never by how the clock got to this minute.  A child held for a visit is hidden until then and
  // takes no part in the ordinary arrival; the parents are hidden at every other time.  A time jump (snapAll) restarts a visit that is in its first LATE_SPAN minutes and skips one that is over.
  var LATE_MAX = 3, LATE_T0 = 483, LATE_SPREAD = 7, LATE_SPAN = 6, LATE_STAND = 10, LATE_STAND_VAR = 10, LATE_TIMEOUT = 90;
  var lv = P.late = { s: 90210, day: 0, list: [], parents: [], cand: [], sec: [] };
  function lvRnd() { lv.s = (Math.imul(lv.s, 1664525) + 1013904223) >>> 0; return lv.s / 4294967296; }
  function buildParents() {
    var keep = rnd, names = ['Mr. Hollis', 'Ms. Calloway', 'Mr. Ferris'], i, n;
    rnd = L.rng(5150);                                 // their looks come from their own stream: the shared one is left untouched
    for (i = 0; i < LATE_MAX; i++) {
      n = makeNPC('parent', names[i], 'Parent'); n.jit = 0; n.jx = 0; n.jz = 0; n.blk = -2; n.lookBlk = -1; n.group = -1; n.stroll = []; n.wanderAt = Infinity;
      lv.parents.push(n);
    }
    rnd = keep;
    npcs.forEach(function (o) { if (o.role === 'Secretary') lv.sec.push(o); });
  }
  // ======================================================= rendering parts
  var parts = {}, N = 0, custodian = null, itMark = null;
  var matPeople;
  function geoOf(fn) { var ly = new U.Layer(1e6); fn(ly); return ly.build(U.matSolid, false, false, null)[0].geometry; }
  function makeParts(scene) {
    matPeople = new THREE.MeshToonMaterial({ gradientMap: U.gradient });
    var W1 = '#FFFFFF', lite = !!S.lite;
    // [facets round, rows] of each rounded shape: [desktop, phone picture].  The phone one has about a quarter fewer triangles per person.
    var bs = lite ? 8 : 10;      // the body cylinder; the striped shirt's bands (makeFaceParts) use the same facets
    function ball(l, y, z, rx, ry, rz, full, phone) { var q = lite ? phone : full; U.sph(l, 0, y, z, rx, ry, rz, W1, null, q[0], q[1]); }
    var defs = {
      body: geoOf(function (l) { U.cyl(l, 0, 0, 0, 0.12, 0.12, 0.12, W1, bs); ball(l, 0.06, 0, 0.12, 0.12, 0.11, [8], [8, 4]); ball(l, -0.06, 0, 0.12, 0.12, 0.11, [8], [8, 4]); }),
      head: geoOf(function (l) { ball(l, 0, 0, 0.16, 0.16, 0.16, [10], [8, 6]); }),
      hair: geoOf(function (l) { ball(l, 0, 0, 0.17, 0.17, 0.17, [9], [8, 6]); }),
      eyes: geoOf(function (l) { ball(l, 0, 0, 0.022, 0.03, 0.02, [5], [4, 4]); }),
      arm: geoOf(function (l) { U.cyl(l, 0, -0.0775, 0, 0.04, 0.04, 0.155, W1, lite ? 5 : 6); }),      // upper arm: shoulder to elbow (0.12) plus 0.035 past the elbow to hide the gap of a bent elbow
      forearm: geoOf(function (l) { U.cyl(l, 0, -0.06, 0, 0.04, 0.04, 0.12, W1, lite ? 5 : 6); ball(l, -0.13, 0, 0.05, 0.05, 0.05, [6], [5, 4]); }),      // origin at the elbow, hand ball 0.13 below (it does not run past the elbow: bare skin would poke out of the back of the sleeve)
      leg: geoOf(function (l) { U.cyl(l, 0, -0.11, 0, 0.055, 0.055, 0.22, W1, lite ? 5 : 6); }),      // thigh: hip to knee (0.17) plus one radius past the knee to hide the gap of a bent knee
      shin: geoOf(function (l) { U.cyl(l, 0, -0.06, 0, 0.055, 0.055, 0.22, W1, lite ? 5 : 6); ball(l, -0.20, 0.025, 0.065, 0.045, 0.09, [6], [6, 4]); }),      // origin at the knee; runs 0.05 above it, foot blob at the ankle
      pack: geoOf(function (l) { U.box(l, 0, 0, 0, 0.22, 0.27, 0.1, W1); })
    };
    N = npcs.length;
    function mk(key, geo, count, tint) {
      var m = new THREE.InstancedMesh(geo, tint ? new THREE.MeshToonMaterial({ gradientMap: U.gradient, color: tint }) : matPeople, count);
      m.frustumCulled = false; m.castShadow = true; m.receiveShadow = false;
      var arr = m.instanceMatrix.array; for (var i = 0; i < count; i++) arr[i * 16 + 15] = 1;
      if (!tint) { for (i = 0; i < count; i++) m.setColorAt(i, C('#FFFFFF')); }
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m); parts[key] = m; return m;
    }
    mk('body', defs.body, N); mk('head', defs.head, N + 1); mk('hair', defs.hair, N); mk('eyes', defs.eyes, N * 2, C('#1F2530'));
    defs.tray = geoOf(function (l) { U.box(l, 0, 0, 0, 0.36, 0.025, 0.27, W1); U.box(l, 0, 0.02, -0.12, 0.36, 0.03, 0.025, W1); U.box(l, 0, 0.02, 0.12, 0.36, 0.03, 0.025, W1); });
    defs.ball = geoOf(function (l) { U.sph(l, 0, 0, 0, 0.12, 0.12, 0.12, W1, null, 8); });
    mk('tray', defs.tray, N, C('#E8504A')); mk('ball', defs.ball, BALLS, C('#FF8A33'));
    for (var bi = 0; bi < BALLS; bi++) wz0(parts.ball.instanceMatrix.array, bi * 16);
    // the mark over the player's head when they are "it" at tag (one more draw call, only while it shows)
    itMark = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.34, 8), new THREE.MeshBasicMaterial({ color: '#E8141C', fog: false, toneMapped: false }));
    itMark.rotation.x = Math.PI; itMark.visible = false; scene.add(itMark);
    mk('armL', defs.arm, N); mk('armR', defs.arm, N + 5); mk('legL', defs.leg, N); mk('legR', defs.leg, N); mk('shin', defs.shin, N * 2); mk('forearm', defs.forearm, N * 2); mk('pack', defs.pack, N + 2);
    npcs.forEach(function (n, i) {
      parts.body.setColorAt(i, C(n.shirt)); parts.head.setColorAt(i, C(n.skin)); parts.hair.setColorAt(i, C(n.hairColor));
      parts.armL.setColorAt(i, C(n.shirt)); parts.armR.setColorAt(i, C(n.shirt)); parts.legL.setColorAt(i, C(n.pants)); parts.legR.setColorAt(i, C(n.pants)); parts.shin.setColorAt(i * 2, C(n.pants)); parts.shin.setColorAt(i * 2 + 1, C(n.pants)); parts.forearm.setColorAt(i * 2, C(n.skin)); parts.forearm.setColorAt(i * 2 + 1, C(n.skin));
      parts.pack.setColorAt(i, C(n.pack));
    });
    // the custodian's cart is drawn with spare instances after the last character (no extra draw call): cart body and base (pack), handle bar, two posts, bucket and mop stick (right arm), mop head (head)
    parts.pack.setColorAt(N, C('#8FA6C4')); parts.pack.setColorAt(N + 1, C('#56627A'));
    ['#7C8594', '#7C8594', '#7C8594', '#FFD23F', '#B88A55'].forEach(function (c, k) { parts.armR.setColorAt(N + k, C(c)); });
    parts.head.setColorAt(N, C('#F1EEE2'));
    ['body', 'head', 'hair', 'armL', 'armR', 'legL', 'legR', 'shin', 'forearm', 'pack'].forEach(function (k) { parts[k].instanceColor.needsUpdate = true; });
    makeFaceParts();
    if (lite) makePacked();
    sig = new Float64Array(N * SG); sig.fill(NaN);
  }

  // ------------------------------------------------ phone picture: only the people in view are drawn
  // The matrices are still written to one fixed slot per character (above), but those meshes draw nothing (count 0, never
  // uploaded again). Each has a child mesh, and every frame the slots of the characters in view are copied to the front of it
  // and only that many are drawn. Zeroed slots (hidden people, no tray, no backpack) are left out too. No extra draw calls.
  var VIEW_R = 3, VIEW_FAR = 140;      // metres: margin round a person (arms, tray, a shadow reaching into the picture); beyond VIEW_FAR people indoors are left out (those outdoors stay: a whole class on the field going away at once shows)
  var packed = null, PACK_PER = { body: 1, head: 1, hair: 1, eyes: 2, armL: 1, armR: 1, legL: 1, legR: 1, shin: 2, forearm: 2, pack: 1, tray: 1, tuft: 0 };
  var frustum = null, viewM = null, viewS = null, capOwner = null, tuftN = 0, seenList = null, seen = 0;
  function makePacked() {
    frustum = new THREE.Frustum(); viewM = new THREE.Matrix4(); viewS = new THREE.Sphere(new THREE.Vector3(), VIEW_R);
    seenList = new Int32Array(N); capOwner = []; npcs.forEach(function (n) { if (n.cap >= 0) capOwner[n.cap] = n; });
    packed = Object.keys(PACK_PER).map(function (key) {
      var src = parts[key], size = src.instanceMatrix.count, m = new THREE.InstancedMesh(src.geometry, src.material, size);
      m.frustumCulled = false; m.castShadow = src.castShadow; m.receiveShadow = false;
      for (var i = 0; i < size; i++) m.instanceMatrix.array[i * 16 + 15] = 1;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (src.instanceColor) { m.setColorAt(0, C('#FFFFFF')); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      m.count = 0; src.count = 0; src.add(m);
      return { key: key, per: PACK_PER[key], src: src, out: m, from: new Int32Array(size).fill(-1) };
    });
  }
  function setView(camera) {          // false: a stand-in camera (tests that only run the simulation), so everybody counts as in view
    if (!camera.isCamera) return false;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(viewM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return true;
  }
  function inView(n, cx, cz) {
    var dx = n.x - cx, dz = n.z - cz; if (dx * dx + dz * dz > VIEW_FAR * VIEW_FAR && L.insideBuilding(n.x, n.z, n.level)) return false;
    viewS.center.set(n.x, n.y + 0.8, n.z); return frustum.intersectsSphere(viewS);
  }
  function packDraw() {
    for (var p = 0; p < packed.length; p++) {
      var q = packed[p], per = q.per, src = q.src.instanceMatrix.array, col = q.src.instanceColor, from = q.from, k = 0, v, i, e;
      if (per) {                                        // only the slots of the characters in view are looked at
        for (v = 0; v < seen; v++) {
          var c = seenList[v], still = npcs[c].wr === false;
          for (i = c * per, e = i + per; i < e; i++) {
            var o = i * 16; if (src[o] === 0 && src[o + 1] === 0 && src[o + 2] === 0) continue;
            if (still && from[k] === i) k++;            // not rewritten and already in this place: nothing to copy
            else copySlot(q, i, k++, col);
          }
        }
        for (i = N * per, e = q.src.instanceMatrix.count; i < e; i++) if (src[i * 16] !== 0 || src[i * 16 + 1] !== 0 || src[i * 16 + 2] !== 0) copySlot(q, i, k++, col);      // past the last character: the custodian's cart, always drawn
      } else {                                          // tuft: two fixed slots per cap, then the near characters' pigtails and buns; colours change in place
        for (i = 0; i < tuftN; i++) {
          if (src[i * 16] === 0 && src[i * 16 + 1] === 0 && src[i * 16 + 2] === 0) continue;
          if (i < 2 * capCount && !capOwner[i >> 1].inView) continue;
          copySlot(q, i, k++, col);
        }
      }
      for (i = k; i < q.out.count; i++) from[i] = -1;   // places that fall off the end are stale the next time they are used
      q.out.count = k;
      q.out.instanceMatrix.updateRange.count = k * 16; q.out.instanceMatrix.needsUpdate = true;
    }
  }
  function copySlot(q, i, k, col) {
    var a = q.src.instanceMatrix.array, b = q.out.instanceMatrix.array, o = i * 16, t = k * 16;      // (the other four numbers of a matrix never change: 0 0 0 1, set in makePacked)
    b[t] = a[o]; b[t + 1] = a[o + 1]; b[t + 2] = a[o + 2]; b[t + 4] = a[o + 4]; b[t + 5] = a[o + 5]; b[t + 6] = a[o + 6];
    b[t + 8] = a[o + 8]; b[t + 9] = a[o + 9]; b[t + 10] = a[o + 10]; b[t + 12] = a[o + 12]; b[t + 13] = a[o + 13]; b[t + 14] = a[o + 14];
    if (col && (q.from[k] !== i || !q.per)) {
      var c = col.array, d = q.out.instanceColor.array; d[k * 3] = c[i * 3]; d[k * 3 + 1] = c[i * 3 + 1]; d[k * 3 + 2] = c[i * 3 + 2];
      q.out.instanceColor.needsUpdate = true;
    }
    q.from[k] = i;
  }

  // ------------------------------------------------ face details and extra hair
  // Up close a face with only two dots for eyes reads as blank, so each character also gets a small smile, a white glint in
  // each eye and a little colour on the cheeks; some long-haired characters get pigtails or a ponytail and some a bun.
  // All of these are drawn only within FACE_NEAR of the camera (they are too small to see further away): each frame the
  // characters that are close enough take the first slots of these parts, and only that many are drawn.
  var FACE_NEAR = 24, HEAD_R = 0.16, faceSlot = 0, tuftSlot = 0, glassSlot = 0, stripeSlot = 0, capCount = 0;
  function onHead(g, inset) {                    // bend a flat piece of face onto the round head (the head centre is the origin)
    var p = g.attributes.position;
    for (var v = 0; v < p.count; v++) {
      var x = p.getX(v), y = p.getY(v);
      p.setZ(v, Math.sqrt(Math.max(0, HEAD_R * HEAD_R - x * x - y * y)) - inset + p.getZ(v) * 0.5);
    }
    g.computeVertexNormals(); return g;
  }
  function joinGeos(list) {                      // several small shapes into one (position, normal and index)
    var n = 0, ni = 0, i, j, g;
    for (i = 0; i < list.length; i++) { n += list[i].attributes.position.count; ni += list[i].index.count; }
    var P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), I = new Uint16Array(ni), at = 0, ai = 0;
    for (i = 0; i < list.length; i++) {
      g = list[i]; P.set(g.attributes.position.array, at * 3); Nn.set(g.attributes.normal.array, at * 3);
      for (j = 0; j < g.index.count; j++) I[ai + j] = g.index.array[j] + at;
      at += g.attributes.position.count; ai += g.index.count;
    }
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); out.setIndex(new THREE.BufferAttribute(I, 1));
    return out;
  }
  // which extra hair piece a character wears: 0 none, 1 pigtails, 2 a bun, 3 a ponytail. Taken from the character's number,
  // not from the random-number stream, so everything else about everybody stays exactly as it was.
  function hairExtra(n) {
    var h = Math.imul(n.id + 7, 2654435761) >>> 0; h = (h ^ (h >>> 15)) >>> 0; var u = (h % 1000) / 1000;
    if (n.hairStyle === 1) return u < 0.45 ? 1 : u < 0.75 ? 3 : 0;
    if (n.hairStyle === 2) return u < 0.3 ? 2 : 0;
    return 0;
  }
  // glasses, caps and striped shirts: also taken from the character's number (own salt per feature), never from rnd()
  function lookHash(n, salt) {
    var h = Math.imul(n.id * 977 + salt, 2654435761) >>> 0; h = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0; h = (h ^ (h >>> 16)) >>> 0;
    return (h % 1000) / 1000;
  }
  var CAP_COLORS = ['#E24B4B', '#2F6FD0', '#2E9E5B', '#F2B134', '#7A4FC4', '#2B3550'];
  // cap crown per hair style (y, z from the head centre; radii x, y, z): big enough to cover that hair blob from the top, ending above the eyes so the hair still shows at the back and sides
  var CAP_CROWN = [[0.11, -0.03, 0.185, 0.13, 0.2], [0.12, -0.05, 0.19, 0.15, 0.21], [0.13, -0.045, 0.205, 0.15, 0.215], [0.095, -0.01, 0.175, 0.115, 0.18]];
  function assignLooks() {
    var caps = 0;
    npcs.forEach(function (n) {
      n.gl = 0; n.cap = -1; n.stripe = 0; n.capC = null; n.capB = null; n.stripeC = null;
      if (n.id === 0) return;
      var adult = n.kind !== 'student';
      n.gl = lookHash(n, 101) < (adult ? 0.35 : 0.08) ? 1 : 0;
      if (n.role === 'PE Coach') n.hx = 0;
      if (n.hx === 0 && (n.role === 'PE Coach' || (!adult && lookHash(n, 202) < 0.215))) {
        n.cap = caps++;
        n.capC = n.role === 'PE Coach' ? C('#D83A3A') : C(CAP_COLORS[Math.floor(lookHash(n, 303) * CAP_COLORS.length)]);
        n.capB = n.capC.clone().multiplyScalar(0.8);
      }
      if (!adult && lookHash(n, 404) < 0.22) {
        n.stripe = 1; var sc = C(n.shirt);
        n.stripeC = (0.2126 * sc.r + 0.7152 * sc.g + 0.0722 * sc.b) > 0.78 ? C('#4A78C8') : sc.clone().lerp(C('#FFFFFF'), 0.75);
      }
    });
    capCount = caps;
  }
  var TUFTS = [null, [[0.185, -0.04, -0.05, 0.058], [-0.185, -0.04, -0.05, 0.058]], [[0, 0.255, -0.07, 0.07]],
    [[0, 0.05, -0.235, 0.065], [0, -0.06, -0.27, 0.05]]];   // x, y, z from the head centre, and radius
  function makeFaceParts() {
    var lite = !!S.lite, smile = new THREE.TorusGeometry(0.03, 0.0062, lite ? 3 : 4, lite ? 6 : 10, Math.PI); smile.rotateZ(Math.PI); smile.translate(0, -0.042, 0);
    var shine = joinGeos([0.06, -0.06].map(function (x) { var g = new THREE.SphereGeometry(0.0068, lite ? 4 : 6, lite ? 3 : 4); g.translate(x + 0.0075, 0.028, 0.1595); return g; }));
    var cheeks = joinGeos([1, -1].map(function (k) {
      var g = new THREE.SphereGeometry(1, lite ? 5 : 7, lite ? 3 : 4); g.scale(0.03, 0.018, 0.006); g.rotateX(0.1886); g.rotateY(k * 0.6497);
      g.translate(k * 0.0935, -0.0295, 0.1232); return g;
    }));
    var mk = function (key, geo, count, tint) {
      var m = new THREE.InstancedMesh(geo, tint ? new THREE.MeshToonMaterial({ gradientMap: U.gradient, color: tint }) : matPeople, count);
      m.frustumCulled = false; m.castShadow = key === 'tuft'; m.receiveShadow = false;
      for (var i = 0; i < count; i++) wz0(m.instanceMatrix.array, i * 16);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (!tint) { for (i = 0; i < count; i++) m.setColorAt(i, C('#FFFFFF')); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      m.count = 0;                               // (after the colours: setColorAt sizes its buffer from count)
      parts.body.parent.add(m); parts[key] = m; return m;
    };
    mk('mouth', onHead(smile, 0.001), N, C('#5A2630')); var mop = new THREE.SphereGeometry(1, lite ? 5 : 6, 4); mop.scale(0.019, 0.015, 0.006); mk('mopen', mop, N, C('#5A2630')); mk('shine', shine, N, C('#FFFFFF')); mk('cheek', cheeks, N);
    npcs.forEach(function (n) { n.hx = hairExtra(n); });
    assignLooks();
    mk('tuft', new THREE.SphereGeometry(1, 7, 5), N * 2 + 2 * capCount);
    // glasses: two thin round rims in front of the eyes (turned a little to follow the round head), a bridge and two arms back to the ears
    var gparts = [];
    [1, -1].forEach(function (k) {
      var rim = new THREE.TorusGeometry(0.04, 0.0045, 6, 16); rim.rotateY(k * 0.3); rim.translate(k * 0.06, 0.017, 0.176); gparts.push(rim);
      var ax = k * 0.0985, az = 0.166, bx = k * 0.152, bz = 0.06, len = Math.hypot(bx - ax, bz - az);
      var arm = new THREE.CylinderGeometry(0.003, 0.003, len, 5); arm.rotateX(Math.PI / 2); arm.rotateY(Math.atan2(bx - ax, bz - az)); arm.translate((ax + bx) / 2, 0.02, (az + bz) / 2); gparts.push(arm);
    });
    var bridge = new THREE.CylinderGeometry(0.0035, 0.0035, 0.05, 5); bridge.rotateZ(Math.PI / 2); bridge.translate(0, 0.03, 0.175); gparts.push(bridge);
    mk('glass', joinGeos(gparts), N, C('#2B2B33'));
    // striped shirt: three thin open bands round the torso (same facets as the body cylinder, a hair wider)
    mk('stripe', joinGeos([-0.04, 0, 0.04].map(function (y) { var g = new THREE.CylinderGeometry(0.1225, 0.1225, 0.028, lite ? 8 : 10, 1, true); g.translate(0, y, 0); return g; })), N);
    var pink = C('#F07C7C');
    npcs.forEach(function (n) {
      n.cheekC = C(n.skin).clone().lerp(pink, 0.3); n.hairC = C(n.hairColor);
      if (n.cap >= 0) { parts.tuft.setColorAt(n.cap * 2, n.capC); parts.tuft.setColorAt(n.cap * 2 + 1, n.capB); }
    });
  }
  function faceBegin() { faceSlot = 0; tuftSlot = 2 * capCount; glassSlot = 0; stripeSlot = 0; }
  function faceEnd() {
    parts.mouth.count = parts.mopen.count = parts.shine.count = parts.cheek.count = faceSlot; parts.tuft.count = tuftSlot; parts.glass.count = glassSlot; parts.stripe.count = stripeSlot;
    if (packed) { tuftN = tuftSlot; parts.tuft.count = 0; }
    parts.cheek.instanceColor.needsUpdate = true; parts.tuft.instanceColor.needsUpdate = true; parts.stripe.instanceColor.needsUpdate = true;
  }

  // write a compose(pos, quat, scale) matrix into an instance buffer
  function wm(arr, o, px, py, pz, qx, qy, qz, qw, sx, sy, sz) {
    var x2 = qx + qx, y2 = qy + qy, z2 = qz + qz, xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, wx = qw * x2, wy = qw * y2, wz = qw * z2;
    arr[o] = (1 - (yy + zz)) * sx; arr[o + 1] = (xy + wz) * sx; arr[o + 2] = (xz - wy) * sx; arr[o + 3] = 0;
    arr[o + 4] = (xy - wz) * sy; arr[o + 5] = (1 - (xx + zz)) * sy; arr[o + 6] = (yz + wx) * sy; arr[o + 7] = 0;
    arr[o + 8] = (xz + wy) * sz; arr[o + 9] = (yz - wx) * sz; arr[o + 10] = (1 - (xx + yy)) * sz; arr[o + 11] = 0;
    arr[o + 12] = px; arr[o + 13] = py; arr[o + 14] = pz; arr[o + 15] = 1;
  }
  function wz0(arr, o) { for (var k = 0; k < 15; k++) arr[o + k] = 0; arr[o + 15] = 1; }


  // ------------------------------------------- rendering (allocation-free loop)
  var HAIR_STYLE = [ // offset y,z and scale x,y,z of the hair blob relative to the head centre
    [0.05, -0.045, 1.0, 1.0, 1.0], [0.0, -0.07, 1.02, 1.38, 1.0], [0.06, -0.035, 1.14, 1.14, 1.12], null];
  var PART_KEYS = ['body', 'head', 'hair', 'armL', 'armR', 'legL', 'legR', 'pack'];
  var FACE_KEYS = ['mouth', 'mopen', 'shine', 'cheek', 'glass', 'stripe'];
  var ALL_KEYS = PART_KEYS.concat(['eyes', 'shin', 'forearm', 'tray', 'ball', 'tuft'], FACE_KEYS);
  var R = { bx: 0, by: 0, bz: 0, s: 1, ch: 1, sh: 0, hs: 0, hc: 1, ln: 0, h: 0, ox: 0, oy: 0, oz: 0 };    // per-character transform shared by put()
  // write one body part: local offset (lx,ly,lz), rotation about X (rx), about Z (rz, arm splay), extra yaw (ey, head turn),
  // scale.  R.ln leans everything that is put while it is set (about the hips).  Quaternion = Ry(h+ey) * Rz(rz) * Rx(rx).
  function put(mesh, idx, lx, ly, lz, rx, sx, sy, sz, rz, ey) {
    var s = R.s, ln = R.ln;
    if (ln !== 0) {
      var dy = ly - 0.4, cl = Math.cos(ln), sl = Math.sin(ln), ny = 0.4 + dy * cl - lz * sl; lz = dy * sl + lz * cl; ly = ny; rx += ln;
    }
    var cx = Math.sin(rx * 0.5), cw = Math.cos(rx * 0.5), qx, qy, qz, qw;
    if (!rz && !ey) { qx = R.hc * cx; qy = R.hs * cw; qz = -R.hs * cx; qw = R.hc * cw; }
    else {
      var a = rz ? Math.sin(rz * 0.5) : 0, b = rz ? Math.cos(rz * 0.5) : 1;
      var px = b * cx, py = a * cx, pz = a * cw, pw = b * cw, u = R.hs, v = R.hc;
      if (ey) { var hh = (R.h + ey) * 0.5; u = Math.sin(hh); v = Math.cos(hh); }
      qx = v * px + u * pz; qy = v * py + u * pw; qz = v * pz - u * px; qw = v * pw - u * py;
    }
    wm(mesh.instanceMatrix.array, idx * 16, R.bx + s * (lx * R.ch + lz * R.sh), R.by + s * ly, R.bz + s * (-lx * R.sh + lz * R.ch),
      qx, qy, qz, qw, sx * s, sy * s, sz * s);
  }
  // offset (ox,oy,oz) of a point on the head, turned by yaw ey and nodded by pitch ep about the head centre (0, 0.84, 0)
  function headPt(ox, oy, oz, ey, ep) {
    var ce = Math.cos(ey), se = Math.sin(ey), x = ox * ce + oz * se, z = -ox * se + oz * ce;
    var cp = Math.cos(ep), sp = Math.sin(ep), y = oy * cp - z * sp; z = oy * sp + z * cp;
    R.ox = x; R.oy = 0.84 + y; R.oz = z;
  }
  P.mouthForce = null;      // test hook: a number 0..1 overrides every near character's mouth-open amount; null = from the talking pose
  P.blinkForce = null;      // test hook: a number 0..1 overrides every near character's eye-closed amount (1 = shut); null = automatic blinking
  P.smileForce = null;      // test hook: a number 0..1 overrides every near character's wide-smile amount; null = from waving / talking
  // How wide the smile is (0 = the everyday one, 1 = the widest): grows while this person waves or talks with the player and
  // shrinks again afterwards, 0.2 s each way. Only for drawing (the simulation never reads n.sm), timed by the drawing clock.
  var SMILE_S = 0.2, SMILE_W = 0.4, SMILE_H = 0.35, SMILE_IN = 0.004;      // at 1: how much wider and deeper, and how far back so that it stays on the round head
  // n.oh: the surprised "O" (0..1), until n.ohUntil (caught at tag, a basket; set by behavior.js), twice as fast as the smile.
  // It takes the smile's place and rounds the open mouth: OH_X, OH_Y are the mopen scales of the round mouth.
  var OH_X = 1.15, OH_Y = 1.45, OH_OUT = 0.007;            // OH_OUT: how far forward, so that the whole ring clears the round head
  function smileNow(n, camT) {
    var step = (camT - n.smT) / SMILE_S, want = clock.now < n.waveUntil || clock.now < n.talkUntil ? 1 : 0;
    n.smT = camT;
    n.sm = want > n.sm ? Math.min(want, n.sm + step) : Math.max(want, n.sm - step);
    n.oh = clock.now < n.ohUntil ? Math.min(1, n.oh + 2 * step) : Math.max(0, n.oh - 2 * step);
    return P.smileForce !== null ? P.smileForce : n.sm;
  }
  var TRAY_Y = 0.79;
  // change detection: a character whose inputs are the same as when it was last written is not written again (its old matrices stay in the buffers)
  var SG = 30, sig = null, sv = new Float64Array(SG), benching = false;
  P.noSkip = false;      // test hook: true = always rewrite (old behaviour)
  // walking cycle from the real ground speed: the step rate rises gently with speed and the swing is as wide as the feet need to cover that ground (so slow steps do not glide)
  // (step rate tops out at 12 rad/s walking and 14 when running: faster legs would look frantic, so at full speed the feet still glide a little)
  function gait(n, v, dt) {
    var w = Math.min(12 + 2 * n.runK, 4 + 1.6 * v), sa = 3.1416 * v / (w * 0.74 * n.s * (1 + 0.08 * v + 0.25 * n.runK)), mx = 0.717 + 0.066 * n.runK;
    var a = Math.asin(sa > mx ? mx : sa) / 0.75;
    n.amp += (a - n.amp) * Math.min(1, dt * 8); if (v > 0.05) n.phase += dt * w;
  }
  function changed(i, n, near) {
    var o = i * SG, d = false, k;
    sv[0] = (n.hidden || n.cull) ? 0 : 1; sv[1] = near ? 1 : 0; sv[2] = n.x || 0; sv[3] = n.y || 0; sv[4] = n.z || 0; sv[5] = (n.rhOn ? n.rh : n.h) || 0; sv[6] = n.sit || 0; sv[7] = n.moving ? 1 : 0;
    sv[8] = n.amp || 0; sv[9] = n.runK || 0; sv[10] = (near && n.gw > 0) ? (n.phase || 0) : 0; sv[11] = n.jy || 0; sv[12] = n.sx || 0; sv[13] = n.ln || 0; sv[14] = n.hy || 0; sv[15] = n.hp || 0;
    sv[16] = n.aL || 0; sv[17] = n.aR || 0; sv[18] = n.wL || 0; sv[19] = n.wR || 0; sv[20] = n.zL || 0; sv[21] = n.zR || 0; sv[22] = n.lL || 0; sv[23] = n.lR || 0; sv[24] = n.kL || 0; sv[25] = n.kR || 0; sv[26] = n.prop || 0; sv[27] = n.gw || 0; sv[28] = n.rox; sv[29] = n.roz;
    for (k = 0; k < SG; k++) { if (sig[o + k] !== sv[k]) { d = true; sig[o + k] = sv[k]; } }
    return d;
  }
  function renderNPC(i, n, near, camT, face) {
    var k;
    if (face) { sig[i * SG] = NaN; n.wr = true; }
    else { var w = P.noSkip ? true : (benching ? n.wr : changed(i, n, near)); if (!benching) n.wr = w; if (!w) return; }
    if (n.hidden || n.cull) {
      for (k = 0; k < PART_KEYS.length; k++) wz0(parts[PART_KEYS[k]].instanceMatrix.array, i * 16);
      wz0(parts.eyes.instanceMatrix.array, i * 32); wz0(parts.eyes.instanceMatrix.array, i * 32 + 16); wz0(parts.shin.instanceMatrix.array, i * 32); wz0(parts.shin.instanceMatrix.array, i * 32 + 16); wz0(parts.forearm.instanceMatrix.array, i * 32); wz0(parts.forearm.instanceMatrix.array, i * 32 + 16); wz0(parts.tray.instanceMatrix.array, i * 16);
      if (n.cap >= 0) { wz0(parts.tuft.instanceMatrix.array, n.cap * 32); wz0(parts.tuft.instanceMatrix.array, n.cap * 32 + 16); }
      return;
    }
    var s = n.s, h = n.rhOn ? n.rh : n.h, legA = 0, bob = 0, kA = 0, sit = n.sit, wid = n.width;
    if (near) {
      if (n.gw > 0) { legA = Math.sin(n.phase) * 0.75 * n.amp * n.gw; bob = Math.abs(Math.sin(n.phase)) * 0.035 * n.amp * n.gw; kA = 0.9 * n.amp * n.gw * Math.cos(n.phase); }   // kA: knee bend of the left leg (the right one gets -kA); only the leg swinging forward bends
      else if (face) bob = Math.sin(camT * 2.2 + n.id) * 0.006;
    }
    var legSit = -1.5 * sit, armSit = -0.55 * sit, baseL = legA * 0.9 + armSit, baseR = -legA * 0.9 + armSit;
    var angL = baseL + (n.aL - baseL) * n.wL, angR = baseR + (n.aR - baseR) * n.wR;
    R.s = s; R.h = h; R.sh = Math.sin(h); R.ch = Math.cos(h); R.hs = Math.sin(h * 0.5); R.hc = Math.cos(h * 0.5);
    R.bx = n.x + n.rox + n.sx * R.ch * s; R.by = n.y + (bob + n.jy) * s; R.bz = n.z + n.roz - n.sx * R.sh * s;
    R.ln = n.ln;
    put(parts.body, i, 0, 0.53, 0, 0, wid, 1, wid);
    var hy = n.hy, hp = n.hp;
    if (hy === 0 && hp === 0) put(parts.head, i, 0, 0.84, 0, 0, 1, 1, 1); else put(parts.head, i, 0, 0.84, 0, hp, 1, 1, 1, 0, hy);
    var hsty = HAIR_STYLE[n.hairStyle];
    if (hsty) { headPt(0, hsty[0], hsty[1], hy, hp); put(parts.hair, i, R.ox, R.oy, R.oz, hp, hsty[2], hsty[3], hsty[4], 0, hy); } else wz0(parts.hair.instanceMatrix.array, i * 16);
    // elbow bend of the forearms (>= 0, folds forward/up): standing 0.15, walking 0.25-0.6 growing as the arm swings forward, running ~1.35, seated 0.9; posed arms ease to 0.12 so their hands stay put
    var mv = Math.min(1, n.amp * 2) * n.gw, run = n.runK * n.gw, fwL = Math.min(1, Math.max(0, -baseL + armSit) / 0.7), fwR = Math.min(1, Math.max(0, -baseR + armSit) / 0.7);
    var frL = (0.15 + (0.25 + 0.4 * fwL - 0.15) * mv) * (1 - run) + 1.35 * run, frR = (0.15 + (0.25 + 0.4 * fwR - 0.15) * mv) * (1 - run) + 1.35 * run;
    var bdL = (frL * (1 - sit) + 0.9 * sit) * (1 - n.wL) + 0.12 * n.wL, bdR = (frR * (1 - sit) + 0.9 * sit) * (1 - n.wR) + 0.12 * n.wR;
    var aX = 0.17 * wid + 0.02, cL = Math.cos(angL), cR = Math.cos(angR);
    put(parts.armL, i, aX, 0.67, 0, angL, 1, 1, 1, n.zL, 0);
    put(parts.armR, i, -aX, 0.67, 0, angR, 1, 1, 1, n.zR, 0);
    put(parts.forearm, i * 2, aX + 0.12 * cL * Math.sin(n.zL), 0.67 - 0.12 * cL * Math.cos(n.zL), -0.12 * Math.sin(angL), angL - bdL, 1, 1, 1, n.zL, 0);      // forearm hangs from the elbow, at the end of the upper arm
    put(parts.forearm, i * 2 + 1, -aX + 0.12 * cR * Math.sin(n.zR), 0.67 - 0.12 * cR * Math.cos(n.zR), -0.12 * Math.sin(angR), angR - bdR, 1, 1, 1, n.zR, 0);
    if (n.kind === 'student' || n.id === 0) put(parts.pack, i, 0, 0.55, -0.145, 0, 1, 1, 1); else wz0(parts.pack.instanceMatrix.array, i * 16);
    var blink = 0, ey = 1;                       // blink: eyes squash shut for ~0.14 s every 2.5-6 s (own period and offset per id), only drawn near
    if (face) {
      if (P.blinkForce !== null) blink = P.blinkForce;
      else { var hv = Math.sin(n.id * 12.9898) * 43758.5453, per = 2.5 + 3.5 * (hv - Math.floor(hv)), bu = (camT + n.id * 1.7) % per; if (bu < 0.14) blink = Math.sin(bu * 22.44); }
      ey = 1 - 0.88 * blink;
    }
    headPt(0.06, 0.015, 0.145, hy, hp); put(parts.eyes, i * 2, R.ox, R.oy, R.oz, hp, 1, ey, 1, 0, hy);
    headPt(-0.06, 0.015, 0.145, hy, hp); put(parts.eyes, i * 2 + 1, R.ox, R.oy, R.oz, hp, 1, ey, 1, 0, hy);
    if (face) {
      var fs = faceSlot++, tf = TUFTS[n.hx || 0];
      var sm = smileNow(n, camT), oh = n.oh, smk = 1 - oh;
      var mo = P.mouthForce !== null ? P.mouthForce : (n.mo > 0.02 ? n.mo : n.chew || 0), mox = mo > 0.02 ? 0.75 + 0.25 * mo : 0, moz = mo > 0.02 ? 1 : 0;
      headPt(0, -0.052, 0.145 + OH_OUT * oh, hy, hp); put(parts.mopen, fs, R.ox, R.oy, R.oz, hp, mox + (OH_X - mox) * oh, mo + (OH_Y - mo) * oh, oh > 0 ? 1 : moz, 0, hy);
      headPt(0, 0.042 * SMILE_H * sm, -SMILE_IN * sm, hy, hp); put(parts.mouth, fs, R.ox, R.oy, R.oz, hp, (1 + SMILE_W * sm) * smk, (1 + SMILE_H * sm) * smk, smk, 0, hy);      // (scaled about the mouth, 0.042 under the head centre, not about the head centre)
      headPt(0, 0, 0, hy, hp);
      put(parts.shine, fs, R.ox, R.oy, R.oz, hp, ey < 0.56 ? 0 : 1, ey < 0.56 ? 0 : 1, ey < 0.56 ? 0 : 1, 0, hy); put(parts.cheek, fs, R.ox, R.oy, R.oz, hp, 1, 1, 1, 0, hy);
      parts.cheek.setColorAt(fs, n.cheekC);
      for (k = 0; tf && k < tf.length; k++) {
        headPt(tf[k][0], tf[k][1], tf[k][2], hy, hp); put(parts.tuft, tuftSlot, R.ox, R.oy, R.oz, hp, tf[k][3], tf[k][3], tf[k][3], 0, hy);
        parts.tuft.setColorAt(tuftSlot++, n.hairC);
      }
      if (n.gl) { headPt(0, 0, 0, hy, hp); put(parts.glass, glassSlot++, R.ox, R.oy, R.oz, hp, 1, 1, 1, 0, hy); }
      if (n.stripe) { put(parts.stripe, stripeSlot, 0, 0.53, 0, 0, wid, 1, wid); parts.stripe.setColorAt(stripeSlot++, n.stripeC); }
    }
    if (n.cap >= 0) {                           // cap: crown and brim live in the first two tuft slots per wearer (fixed, so they never pop in), drawn at any distance
      var cw = CAP_CROWN[n.hairStyle];
      headPt(0, cw[0], cw[1], hy, hp); put(parts.tuft, n.cap * 2, R.ox, R.oy, R.oz, hp, cw[2], cw[3], cw[4], 0, hy);
      headPt(0, 0.07, 0.15, hy, hp); put(parts.tuft, n.cap * 2 + 1, R.ox, R.oy, R.oz, hp, 0.085, 0.012, 0.075, 0, hy);
    }
    R.ln = 0;
    var thL = -legA + legSit + n.lL, thR = legA + legSit + n.lR, sb = 1.5 * sit;      // thigh angles; sb: seated knee bend (thighs stay level, shins hang down)
    put(parts.legL, i, 0.065, 0.37, 0, thL, 1, 1, 1);
    put(parts.legR, i, -0.065, 0.37, 0, thR, 1, 1, 1);
    put(parts.shin, i * 2, 0.065, 0.37 - 0.17 * Math.cos(thL), -0.17 * Math.sin(thL), thL + sb + (kA > 0 ? kA : 0) + (n.kL || 0), 1, 1, 1);      // shin at the end of the thigh, folded back by the bend
    put(parts.shin, i * 2 + 1, -0.065, 0.37 - 0.17 * Math.cos(thR), -0.17 * Math.sin(thR), thR + sb + (kA < 0 ? -kA : 0) + (n.kR || 0), 1, 1, 1);
    if (n.prop === 1) {                         // lunch tray: carried in front of the body, or on the table once seated
      var seated = sit > 0.5, fz = seated ? 0.84 : (0.12 * wid + 0.03) * s + 0.135, ty = seated ? n.y + TRAY_Y : n.y + (0.60 + bob + n.jy) * s;      // seated: ~0.28 m in from the table centre, resting on the top
      wm(parts.tray.instanceMatrix.array, i * 16, n.x + n.rox + R.sh * fz, ty, n.z + n.roz + R.ch * fz, 0, R.hs, 0, R.hc, 1, 1, 1);
    } else wz0(parts.tray.instanceMatrix.array, i * 16);
  }
  // balls (props shared by games and PE): written by behavior.js
  var BALLS = 28;
  P.BALLS = BALLS;
  P.setBall = function (k, x, y, z, sc) { wm(parts.ball.instanceMatrix.array, k * 16, x, y, z, 0, 0, 0, 1, sc || 1, sc || 1, sc || 1); };
  P.hideBall = function (k) { wz0(parts.ball.instanceMatrix.array, k * 16); };

  // ---- the custodian's cart (drawing only: nobody collides with it).  Where the cart IS (held by him, or parked at the pose of its place) is worked out in behavior.js (B.cartHeld / B.cartPark);
  // the code below only moves the DRAWN cart toward that pose (c.cx, c.cz, c.ch, c.sd are drawing state that nothing else reads), at most 0.2 m per frame, and over CU_XFER seconds when it is grabbed or parked
  // Drawn with spare instances of existing parts (see makeParts), so it costs no draw call.  The cart is pushed ahead of him (his hands on the handle), stands beside him while he mops,
  // and waits at the parking pose of its place (nav.spots['cart:hall'], see behavior.js cuPoseOf) whenever he is not working with it.  Everything is written in metres; the cart frame has +z ahead and +x to its left.
  var CU_D = 0.47, CU_GL = 0.08, CU_GY = 0.50, CU_GF = 0.20;       // cart centre ahead of him = CU_GF * s + CU_D; his hands on the handle (unscaled body units): sideways, height, ahead
  P.CU = { GL: CU_GL, GY: CU_GY, GF: CU_GF, D: CU_D };
  function wy(arr, o, x, y, z, h, sx, sy, sz) { wm(arr, o, x, y, z, 0, Math.sin(h * 0.5), 0, Math.cos(h * 0.5), sx, sy, sz); }
  function wcyl(arr, o, tx, ty, tz, bx, by, bz, rad) {      // an arm-shaped cylinder from the top end (tx, ty, tz) to the bottom end (bx, by, bz)
    var dx = bx - tx, dy = by - ty, dz = bz - tz, len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; dx /= len; dy /= len; dz /= len;
    var qx = -dz, qz = dx, qw = 1 - dy, ql = Math.sqrt(qx * qx + qz * qz + qw * qw) || 1;
    wm(arr, o, tx, ty, tz, qx / ql, 0, qz / ql, qw / ql, rad / 0.04, len / 0.155, rad / 0.04);
  }
  function angDiff(a, b) { var d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); }
  var cartP = { x: 0, z: 0, h: 0 };
  var CU_XFER = 1.2;      // seconds the drawn cart takes to move to its new pose when grabbed or parked (about 1 m: a walking pace)
  var CU_TURN = 2.05;     // fastest the drawn cart turns (rad/s, about 117 degrees a second; he turns no faster than 1.8 with it)
  function drawCart(dt) {
    var n = custodian; if (!n) return;
    var pa = parts.pack.instanceMatrix.array, ra = parts.armR.instanceMatrix.array, ha = parts.head.instanceMatrix.array, i, c = n.cu;
    var pk = B ? B.cartPark(n) : null;
    if (n.hidden || !pk) { for (i = 0; i < 2; i++) wz0(pa, (N + i) * 16); for (i = 0; i < 5; i++) wz0(ra, (N + i) * 16); wz0(ha, N * 16); return; }
    var s = n.s, D = CU_GF * s + CU_D, tx, tz, th, k = Math.min(1, dt * 8), bx = n.x + n.rox, bz = n.z + n.roz, mx = 12 * dt;
    if (c.held || c.st === 'grab') {                    // pushed ahead of him, beside him while he mops, or (grabbing) pulled to his hands
      if (c.held) c.sd += ((c.mopOn ? 1 : 0) - c.sd) * Math.min(1, dt * 3); if (c.sd > 0.995) c.sd = 1; else if (c.sd < 0.005) c.sd = 0;
      B.cartHeld(n, bx, bz, c.held ? c.sd : 0, s, cartP); tx = cartP.x; tz = cartP.z; th = cartP.h;
    } else {      // parked: of the two headings along the wall, the one nearer to what is drawn now (if the footprint is clear that way round too)
      tx = pk.x; tz = pk.z; th = pk.h; if (pk.both && !isNaN(c.cx) && Math.abs(angDiff(th, c.ch)) > Math.PI / 2) th += Math.PI;
    }
    var dd = isNaN(c.cx) ? 99 : Math.hypot(tx - c.cx, tz - c.cz), st, hm = (c.held || c.st === 'grab') ? 1 : 0, ch0 = c.ch;
    if (isNaN(c.cx)) { c.cx = tx; c.cz = tz; c.ch = th; c.xm = hm; c.xu = 1; }       // (the first drawing, or a jump in time)
    else if (hm !== c.xm || c.xu < 1) {                 // hand-over (grabbed, or set down at its parking pose): from where it is drawn now to the new pose over CU_XFER s, no faster than a walk
      if (hm !== c.xm) { c.xm = hm; c.xu = 0; c.xx = c.cx; c.xz = c.cz; c.xh = c.ch; }
      c.xu = Math.min(1, c.xu + dt / CU_XFER); var xe = c.xu * c.xu * (3 - 2 * c.xu);
      var hu = c.xu / 0.65; hu = hu > 1 ? 1 : hu; hu = hu * hu * (3 - 2 * hu);
      c.cx = c.xx + (tx - c.xx) * xe; c.cz = c.xz + (tz - c.xz) * xe;
      if (!hm) c.ch = c.xh + angDiff(th, c.xh) * hu; else if (c.xu > 0.36) c.ch += angDiff(th, c.ch) * k;      // it turns late when it leaves the wall (sooner, a corner dips into the wall: 6 cm at 0.12, 0 at 0.36) and early when it comes back to it
    } else {
      var rigid = c.held && c.sd < 0.05;                // pushed: rigid in front of him (a mop just put away counts: its last 5 cm do not jump), but never faster than 12 m/s
      st = dd * (c.held ? k + (1 - k) * Math.max(0, 1 - c.sd * 4) : k); if (st > mx) st = mx;
      if (dd > 1e-6) { c.cx += (tx - c.cx) / dd * st; c.cz += (tz - c.cz) / dd * st; }
      if (rigid && dd < 0.3) c.ch = th; else c.ch += angDiff(th, c.ch) * k;
    }
    if (!isNaN(ch0)) { var mt = CU_TURN * dt * (clock.fast ? 5 : 1), dh = angDiff(c.ch, ch0); if (Math.abs(dh) > mt) c.ch = ch0 + (dh > 0 ? mt : -mt); }      // never whips round (fast time: his own turns are five times as quick)
    var cx = c.cx, cz = c.cz, ch = c.ch;
    if (c.held) { var q = L.resolve(cx, cz, 0.36, false, 0); cx = q.x; cz = q.z; }      // never drawn through a wall or a locker at a corner
    var sh = Math.sin(ch), co = Math.cos(ch), y0 = n.y;
    function X(lx, lz) { return cx + lx * co + lz * sh; }
    function Z(lx, lz) { return cz - lx * sh + lz * co; }
    wy(pa, N * 16, X(0, 0), y0 + 0.36, Z(0, 0), ch, 0.5 / 0.22, 0.44 / 0.27, 0.7 / 0.1);
    wy(pa, (N + 1) * 16, X(0, 0), y0 + 0.1, Z(0, 0), ch, 0.54 / 0.22, 0.08 / 0.27, 0.8 / 0.1);
    var hy = y0 + CU_GY * s, hz = -0.47;
    wcyl(ra, N * 16, X(0.2, hz), hy, Z(0.2, hz), X(-0.2, hz), hy, Z(-0.2, hz), 0.022);
    wcyl(ra, (N + 1) * 16, X(0.18, hz), hy, Z(0.18, hz), X(0.18, -0.34), y0 + 0.48, Z(0.18, -0.34), 0.02);
    wcyl(ra, (N + 2) * 16, X(-0.18, hz), hy, Z(-0.18, hz), X(-0.18, -0.34), y0 + 0.48, Z(-0.18, -0.34), 0.02);
    wcyl(ra, (N + 3) * 16, X(0, 0.14), y0 + 0.84, Z(0, 0.14), X(0, 0.14), y0 + 0.58, Z(0, 0.14), 0.13);
    if (c.mopOn && c.sd > 0.5) {                  // the mop in his hands: from the hands down to the floor ahead, the head swings with his turning body
      var h = n.h, fx = Math.sin(h), fz = Math.cos(h), gx = bx + fx * CU_GF * s, gz = bz + fz * CU_GF * s, gy = y0 + CU_GY * s, hx = bx + fx * 0.95, hzz = bz + fz * 0.95, hyy = y0 + 0.05;
      var vx = gx - hx, vy = gy - hyy, vz = gz - hzz, vl = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
      wcyl(ra, (N + 4) * 16, gx + vx / vl * 0.35, gy + vy / vl * 0.35, gz + vz / vl * 0.35, hx, hyy, hzz, 0.018);
      wy(ha, N * 16, hx, hyy, hzz, h, 1.06, 0.31, 0.62);
    } else {                                      // the mop stands in the bucket
      wcyl(ra, (N + 4) * 16, X(0, -0.06), y0 + 1.4, Z(0, -0.06), X(0, 0.14), y0 + 0.7, Z(0, 0.14), 0.018);
      wy(ha, N * 16, X(0, 0.14), y0 + 0.88, Z(0, 0.14), ch, 0.85, 0.4, 0.85);
    }
  }
  P.cartState = function () { return custodian ? custodian.cu : null; };

  // ============================================================ the player
  // The player is one extra instance in the same buffers.
  var player = null;
  // speed: the player's true ground speed this frame (m/s) and dt: that frame's game time step, both from player.js (the walking cycle must use the same clock the movement used)
  P.setPlayer = function (x, z, h, moving, amp, visible, phase, y, level, speed, dt, sit) {
    if (!player) return;
    player.y = y || 0; player.level = level || 0;
    var pn = performance.now(), gdt = dt > 0 ? Math.min(0.1, dt) : 0;
    player.vel = speed || 0;
    player.x = x; player.z = z; player.h = h; player.moving = moving; player.runK += ((amp > 1.1 ? 1 : 0) - player.runK) * Math.min(1, (pn - (player.rkT || pn)) * 0.008); player.rkT = pn;   // runK is eased by real time, not per call
    if (gdt > 0) { if (moving) gait(player, player.vel, gdt); player.gw += ((moving ? 1 : 0) - player.gw) * Math.min(1, gdt * 10); if (player.gw < 0.005) player.gw = 0; else if (player.gw > 0.995) player.gw = 1; }
    player.hidden = !visible; player.sit = sit || 0;
  };

  // ===================================================== routing / planning
  var STUDENT_SPD = 4.4, STAFF_SPD = 2.8, RECESS_RUSH = 1.3;
  var occ = [];                 // how many characters target each spot (recess spots spread out)
  var cand = [];
  // random spot of a list; for recess lists prefer the least occupied ones
  function pickSpot(key) {
    var l = nav.spots[key]; if (!l || !l.length) return null;
    if (key.indexOf('rec:') !== 0 && key.indexOf('post:') !== 0 && key.indexOf('stroll:') !== 0) return l[Math.floor(rnd() * l.length)];      // (recess spots, posts and staff stroll spots spread out)
    var min = 1e9, i;
    for (i = 0; i < l.length; i++) { var o = occ[l[i].i] || 0; if (o < min) min = o; }
    cand.length = 0;
    for (i = 0; i < l.length; i++) if ((occ[l[i].i] || 0) === min) cand.push(l[i]);
    return cand[Math.floor(rnd() * cand.length)];
  }
  // a spot of the list that nobody else stands on or walks to (the walker's own claim does not count); null when there is none, then the walker stays where he is
  function pickFree(key, n) {
    var l = nav.spots[key]; if (!l || !l.length) return null;
    cand.length = 0;
    for (var i = 0; i < l.length; i++) if (l[i] !== n.dest && (occ[l[i].i] || 0) === 0) cand.push(l[i]);
    return cand.length ? cand[Math.floor(rnd() * cand.length)] : null;
  }
  function setDest(n, spot) {
    if (n.resv === spot) n.resv = null; else occ[spot.i] = (occ[spot.i] || 0) + 1;
    if (n.dest && n.dest !== spot) occ[n.dest.i] = Math.max(0, (occ[n.dest.i] || 1) - 1);
    n.dest = spot;
    // outdoor recess spots get a small random offset so nobody stands exactly on someone else
    if (spot.rec) { var a = rnd() * 6.283, r = Math.sqrt(rnd()) * (spot.jr === undefined ? 0.9 : spot.jr); n.jx = Math.cos(a) * r; n.jz = Math.sin(a) * r; } else { n.jx = 0; n.jz = 0; }
  }
  // nudge a freshly arrived character off anyone standing (nearly) on the same spot
  function unstack(n) {
    for (var pass = 0; pass < 2; pass++) for (var i = 0; i < npcs.length; i++) {
      var o = npcs[i]; if (o === n || o.hidden || o.path || o === player) continue;
      var dx = n.x - o.x, dz = n.z - o.z, d2 = dx * dx + dz * dz;
      if (d2 >= 0.36 || o.level !== n.level) continue;
      var d = Math.sqrt(d2);
      if (d < 1e-3) { dx = 1; dz = 0; d = 1; }
      n.x = o.x + dx / d * 0.6; n.z = o.z + dz / d * 0.6;
      var r = L.resolve(n.x, n.z, 0.26, true, n.level); n.x = r.x; n.z = r.z;
    }
    L.surface(n); n.y += n.yo;                 // the nudge may have moved it along a stair flight
  }
  function crowdedAt(n) {                    // another visible character (walking or not) within 0.3 m on the same level
    for (var i = 0; i < npcs.length; i++) {
      var o = npcs[i]; if (o === n || o.hidden || o.level !== n.level) continue;
      var dx = n.x - o.x, dz = n.z - o.z; if (dx * dx + dz * dz < 0.09) return true;
    }
    return false;
  }
  function stoodOn(n, x, z) {                // another visible character stands (no route) within 0.45 m of the point, on the same level
    for (var i = 0; i < npcs.length; i++) {
      var o = npcs[i]; if (o === n || o.hidden || o.path || o.level !== n.level) continue;
      var dx = x - o.x, dz = z - o.z; if (dx * dx + dz * dz < 0.2025) return true;
    }
    return false;
  }
  function placeAt(n, spot) {
    setDest(n, spot);
    n.x = spot.x + n.jx; n.z = spot.z + n.jz; n.level = spot.level || 0; n.yo = spot.y || 0;
    n.y = L.surfaceY(n.x, n.z, n.level) + n.yo; if (spot.h != null) n.h = spot.h; n.sitTarget = spot.sit; n.sit = spot.sit ? 1 : 0;
    if (n.jx || n.jz) { var r = L.resolve(n.x, n.z, 0.26, true, n.level); n.x = r.x; n.z = r.z; unstack(n); }
    n.node = spot.i; n.path = null; n.moving = false; n.gx = n.x; n.gz = n.z;
  }
  function goTo(n, spot, wait, force) {
    if (!force && n.dest === spot && !n.path) return;       // (force: walk there even though the spot is the recorded destination, e.g. after a scripted game moved the child)
    var from = n.path ? n.path[Math.min(n.pi, n.path.length - 1)] : n.node;
    var route = from >= 0 ? nav.route(from, spot.i) : null;
    if (!route) { placeAt(n, spot); return; }
    setDest(n, spot); n.wait = wait || 0;
    n.path = route; n.pi = 0; n.moving = false; n.stuck = 0; n.sitTarget = false; n.leaving = false;
  }
  // length (m) of the shortest route between two nodes (cached)
  var lenCache = {};
  function routeLen(a, b) {
    var key = a * 4096 + b, v = lenCache[key];
    if (v !== undefined) return v;
    if (routeBudget <= 0) return Math.hypot(nav.nodes[a].x - nav.nodes[b].x, nav.nodes[a].z - nav.nodes[b].z);     // straight line until there is time for the real route
    routeBudget--;
    var r = nav.route(a, b), len = 0;
    if (r) for (var i = 1; i < r.length; i++) len += Math.hypot(nav.nodes[r[i]].x - nav.nodes[r[i - 1]].x, nav.nodes[r[i]].z - nav.nodes[r[i - 1]].z);
    return (lenCache[key] = len);
  }

  // ---- destination logic -----------------------------------------------
  function studentDest(n, act) {
    var cl = n.cls, nm = nav.spots;
    if (act === 'class' || act === 'arrive') return nm['seat:' + cl.id][n.seatIdx];
    if (act === 'specials') { n.spRoom = L.specialRooms[cl.index % 6]; var list = nav.spots['special:' + n.spRoom]; return list[n.specialSlot % list.length]; }
    if (act === 'lunch') { var l = nm.lunch; return l[n.lunchIdx % l.length]; }
    if (act === 'recess') return pickSpot('rec:' + n.recessZone);
    if (act === 'dismiss') return !n.busRider ? (n.pmV >= 0 ? nav.carBay[carV[n.pmV].c][carV[n.pmV].k][n.pmQ] : pickSpot('car')) : (busPk[n.busIdx] ? nav.spots['door' + n.busIdx][0] : pickSpot('bus' + n.busIdx));
    return null;
  }
  function assignSlots() {
    // lunch seats: a wave sits together in classroom order; the specials seat is simply the child's number
    var perWave = [0, 0, 0, 0, 0];
    L.classes.forEach(function (cl) {
      cl.students.forEach(function (n) {
        n.lunchIdx = perWave[cl.wave]++; n.specialSlot = n.seatIdx;
        n.recessZone = ['playground', 'field', 'court'][(cl.index + cl.wave) % 3];
      });
    });
  }

  // ============================================ parents' cars (see world.js, parents' cars)
  // Every child who is driven (not a bus rider) belongs to one car visit in the morning and one in the afternoon.  The visits (W.carVisits) are a fixed
  // timetable, so who arrives with which car never depends on how the game got to this minute: the morning child steps out beside their stopped car and walks in;
  // the afternoon child walks to the bay of their car, waits, and disappears into a car that is stopped beside them.
  var carV = [], loadV = [], slotV = [], boardV = [], waitQ = 0, bayVis = [[], []], CAR_BOARD = 0.6, CAR_STEP = 0.45, CAR_MAX = 4;          // seconds after the stop that the first child steps out / gets in; seconds between children
  function hsh(i, sd) { var x = Math.sin(i * 12.9898 + sd * 78.233) * 43758.5453; return x - Math.floor(x); }
  function carSizes(total, vs, lo, sd) {
    var sz = [], i, left, r = 0;
    lo = Math.min(lo, Math.floor(total / Math.max(1, vs.length)));
    for (i = 0; i < vs.length; i++) sz.push(lo);
    left = total - lo * vs.length;
    while (left > 0 && r < 400) { for (i = 0; i < vs.length && left > 0; i++) if (sz[i] < (vs[i].late ? 1 : 4) && hsh(i, sd + r) < 0.5) { sz[i]++; left--; } r++; }
    return sz;
  }
  function buildCarPlan() {
    var W = S.world, vs = W.carVisits, hubs = [nav.hubByName('d70'), nav.hubByName('d-36')], riders = [], i, j, k;
    if (!vs) return; carV = vs; loadV = []; slotV = []; boardV = []; waitQ = 0;
    vs.forEach(function (v) { (bayVis[v.c][v.k] = bayVis[v.c][v.k] || []).push(v); });
    npcs.forEach(function (n) {
      n.amV = -1; n.amQ = -1; n.pmV = -1; n.pmQ = -1; n.pmV0 = -1; n.pmQ0 = -1; n.pmWalk = 0; n.carB = false; n.stranded = false;
      if (n.kind !== 'student' || n.busRider) return;
      riders.push(n);
      var seat = nav.spots['seat:' + n.cls.id][n.seatIdx], r0 = nav.route(seat.i, hubs[0].i), r1 = nav.route(seat.i, hubs[1].i), l0 = 0, l1 = 0;
      for (j = 1; r0 && j < r0.length; j++) l0 += Math.hypot(nav.nodes[r0[j]].x - nav.nodes[r0[j - 1]].x, nav.nodes[r0[j]].z - nav.nodes[r0[j - 1]].z);
      for (j = 1; r1 && j < r1.length; j++) l1 += Math.hypot(nav.nodes[r1[j]].x - nav.nodes[r1[j - 1]].x, nav.nodes[r1[j]].z - nav.nodes[r1[j - 1]].z);
      n.walkE = l0; n.walkW = l1;
    });
    // morning: the visits in order of stopping; each car in turn takes the children with the longest walk in from its curb (equal walks: a fixed shuffled order), so the last cars bring those with a short way
    var am = vs.filter(function (v) { return v.am; }).sort(function (a, b) { return a.t1 - b.t1; }), pm = vs.filter(function (v) { return !v.am; }).sort(function (a, b) { return a.t1 - b.t1; });
    var order = riders.map(function (n, ix) { return [hsh(ix, 5), n]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (e) { return e[1]; }), sz = carSizes(riders.length, am, 1, 11);
    am.forEach(function (v, ix) {
      var key = v.c ? 'walkW' : 'walkE';
      order.sort(function (a, b) { return b[key] / b.speedMul - a[key] / a.speedMul; });
      for (var q = 0; q < sz[ix] && order.length; q++) { var n = order.shift(); n.amV = v.id; n.amQ = q; }
    });
    // afternoon: each car in turn takes the children who have the shortest walk to its curb, so nobody is asked to be somewhere sooner than they can get there
    var pool = riders.slice(), lastUse = {}; sz = carSizes(riders.length, pm, 1, 23);
    pm.forEach(function (v, ix) {
      var key = v.c ? 'walkW' : 'walkE', bk = v.c * 64 + v.k, ns = nav.carBay[v.c][v.k].length, lu = lastUse[bk] = lastUse[bk] || [], cost = [], ord = [], q, s, e, n;
      // the children of the cars before this one at the same bay may still be standing there: this car's children take the curb spots that the nearest cars in time used least (ties: the lower one)
      for (s = 0; s < ns; s++) { cost[s] = 0; ord.push(s); }
      for (e = 0; e < lu.length; e++) cost[lu[e][0]] += 1 / (1 + Math.max(0, v.t1 - lu[e][1]) / 6);
      ord.sort(function (a, b) { return (cost[a] - cost[b]) || (a - b); });
      ord.length = Math.min(sz[ix], ns); ord.sort(function (a, b) { return a - b; });
      pool.sort(function (a, b) { return a[key] - b[key]; });
      for (q = 0; q < sz[ix] && pool.length; q++) { n = pool.shift(); n.pmV0 = n.pmV = v.id; n.pmQ0 = n.pmQ = ord[q]; n.pmWalk = n[key]; lu.push([ord[q], v.t1]); }
    });
    P.restoreCarLoads();
    P.carPlan = { am: am, pm: pm };
    var cnt = {}; lv.cand.length = 0;                                  // late children: driven ones whose car brings at least one other child, so no car comes without a child
    riders.forEach(function (n) { if (n.amV >= 0) cnt[n.amV] = (cnt[n.amV] || 0) + 1; });
    riders.forEach(function (n) { if (n.amV >= 0 && cnt[n.amV] >= 2) lv.cand.push(n); });
  }
  // the afternoon cars' loads and slots are the plan again (re-bookings by carRetarget / carMissed last only until the next snap: setTime, day wrap); nobody has boarded yet
  P.restoreCarLoads = function () {
    var i, n; loadV.length = 0; slotV.length = 0; boardV.length = 0;
    for (i = 0; i < npcs.length; i++) { n = npcs[i]; if (n.kind !== 'student') continue; n.pmV = n.pmV0; n.pmQ = n.pmQ0; if (n.busRider || n.pmV < 0) continue; loadV[n.pmV] = (loadV[n.pmV] || 0) + 1; slotV[n.pmV] = (slotV[n.pmV] || 0) | (1 << n.pmQ); }
  };
  // seconds a child needs to get from the classroom to the curb (a little generous: the first part of the way is a class leaving together)
  function carLeadSec(n) { return n.pmWalk / (STUDENT_SPD * n.speedMul) * 1.12 + 1.5; }
  // a child wanting a car steps in when a car is stopped within 2 m at their bay (their own car, or any car at the bay once their own car's time has come)
  function carBoard(n) {
    var sp = n.dest, t = clock.t, cs = clock.minPerSec, list, i, v, q = n.pmQ > 0 ? n.pmQ : 0;
    if (!sp || sp.curb == null || n.path) return false;
    list = bayVis[sp.curb][sp.bay]; if (!list) return false;
    if (n.pmV >= 0 && t < carV[n.pmV].t1) return false;
    if (n.talkUntil > clock.now) return false;
    for (i = 0; i < list.length; i++) {
      v = list[i]; if (t < v.t1 + (CAR_BOARD + CAR_STEP * q) * cs || t > v.t2 - 0.4 * cs || (boardV[v.id] || 0) >= CAR_MAX) continue;
      if (Math.hypot(n.x - v.x, n.z - L.carCurbs.carZ) > 2.0) continue;
      n.hidden = true; n.carB = false; n.bV = v.id; n.bT = t; n.path = null; boardV[v.id] = (boardV[v.id] || 0) + 1; return true;
    }
    return false;
  }
  // a child steps out beside their stopped car (morning)
  function carArrive(n) {
    var v = carV[n.amV], pd = n.pend.dest, cs = clock.minPerSec;
    if (clock.t < v.t1 + (CAR_BOARD + CAR_STEP * n.amQ) * cs) return;
    if (clock.t > v.t2 - 0.3 * cs) { n.pend = null; n.hidden = false; n.node = -1; n.dest = null; placeAt(n, pd); n.aT = -1; return; }       // the car has gone already (a time jump, a slow machine): they are in school
    if (routeBudget <= 0 && clock.t < v.t2 - 1.5 * cs) return;      // the route budget can wait, but not until the car has gone
    routeBudget--;
    n.pend = null; n.hidden = false; n.node = -1; n.dest = null; placeAt(n, nav.carBay[v.c][v.k][n.amQ]); n.aT = clock.t; n.aV = v.id; goTo(n, pd, 0);
  }
  // a time jump into the afternoon: a child whose car has gone is not there; one whose car is about to come is at the curb; the rest are still in the classroom, about to set off
  function carDismissSnap(n, dest) {
    var v = carV[n.pmV], cs = clock.minPerSec, lead = carLeadSec(n);
    n.board = false; n.bdAt = 0; n.carB = false;
    if (clock.t >= v.t2 - 0.4 * cs) { n.hidden = true; n.node = -1; n.dest = null; n.path = null; return; }
    n.hidden = false; n.carB = true;
    if (v.t1 - clock.t <= 5.5 * cs) { placeAt(n, dest); return; }
    placeAt(n, nav.spots['seat:' + n.cls.id][n.seatIdx]); goTo(n, dest, 0); n.wait = Math.max(0, (v.t1 - 5 * cs - clock.t) / cs - lead);
    if (n.path && n.wait <= 0) carSnapWalk(n, (v.t1 - 5 * cs - clock.t) / cs);
  }
  // a child who set off for the curb already (a time jump) is partway along the route, where they would be if they were to arrive 5 s before the car: `rem` s from now
  function carSnapWalk(n, rem) {
    var p = n.path, i, seg, tot = 0, d, a, b, f, spd = STUDENT_SPD * n.speedMul;
    for (i = 1; i < p.length; i++) tot += Math.hypot(nav.nodes[p[i]].x - nav.nodes[p[i - 1]].x, nav.nodes[p[i]].z - nav.nodes[p[i - 1]].z);
    d = tot - spd * rem; if (d <= 0) return;
    for (i = 1; i < p.length; i++) {
      a = nav.nodes[p[i - 1]]; b = nav.nodes[p[i]]; seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (d >= seg) { d -= seg; continue; }
      f = seg > 0 ? d / seg : 0; n.x = a.x + (b.x - a.x) * f; n.z = a.z + (b.z - a.z) * f; n.node = a.i; n.pi = i; n.level = a.level; n.yo = a.y || 0; n.h = Math.atan2(b.x - a.x, b.z - a.z); n.moving = true; n.gx = n.x; n.gz = n.z;
      n.y = L.surfaceY(n.x, n.z, n.level) + n.yo; return;
    }
    placeAt(n, n.dest);
  }
  // a bus rider who has missed the bus walks to the west pick-up curb and goes home in a car
  function lateRider(n) {
    n.board = false; n.leaving = false; n.bdAt = 0;
    if (!carRetarget(n)) carGiveUp(n);
  }
  // a standing spot beside the bay of car v that nobody is booked on for that car and nobody else is standing on or walking to right now; failing that the least wanted unbooked one (-1: none)
  function freeSlot(v, n) {
    var row = nav.carBay[v.c][v.k], q, o, bq = -1, bo = 1e9;
    for (q = 0; q < row.length; q++) {
      if ((slotV[v.id] || 0) & (1 << q)) continue;
      o = (occ[row[q].i] || 0) - (n.dest === row[q] ? 1 : 0);
      if (o <= 0) return q;
      if (o < bo) { bo = o; bq = q; }
    }
    return bq;
  }
  // picks the afternoon car (either curb) that goes soonest of those the child can still reach (walk estimated with a safety factor), and walks to its bay
  function carRetarget(n) {
    var cs = clock.minPerSec, t = clock.t, keep = routeBudget, best = null, bs = 1e9, bq = 0, bp = null, i, v, q, sp, bt, sc, from, len;
    if (n.stranded) return false;
    from = n.path ? n.path[Math.min(n.pi, n.path.length - 1)] : (n.node >= 0 ? n.node : (n.dest ? n.dest.i : -1));
    if (from < 0) return false;
    routeBudget = 100;
    for (i = 0; i < carV.length; i++) {
      v = carV[i]; if (v.am || v.t2 - 0.4 * cs <= t || (loadV[v.id] || 0) >= CAR_MAX) continue;
      q = freeSlot(v, n); if (q < 0) continue; sp = nav.carBay[v.c][v.k][q];
      len = routeLen(from, sp.i);
      bt = Math.max(t + (len / (STUDENT_SPD * n.speedMul) * 1.05 + 0.5) * cs, v.t1 + (CAR_BOARD + CAR_STEP * q) * cs);
      if (bt >= v.t2 - 0.8 * cs) continue;
      sc = v.t2 + (loadV[v.id] || 0) * 1.5 * cs + len * 1e-5;
      if (sc < bs) { bs = sc; best = v; bq = q; bp = sp; }
    }
    routeBudget = keep;
    if (!best) return false;
    loadV[best.id] = (loadV[best.id] || 0) + 1; slotV[best.id] = (slotV[best.id] || 0) | (1 << bq);
    n.pmV = best.id; n.pmQ = bq; n.carB = true; goTo(n, bp, 0, true);
    return true;
  }
  // no car can be reached any more: wait indoors in the front lobby (hidden at the end of the day like everybody else)
  function carGiveUp(n) {
    var wl = nav.spots['wait:lobby'], sp = wl && wl.length ? wl[waitQ++ % wl.length] : pickSpot('stroll:lobby');
    n.carB = false; n.stranded = true; n.board = false; n.leaving = false; n.bdAt = 0;
    if (sp) goTo(n, sp, 0, true);
  }
  // is this curb spot booked by a car of the bay that has not left yet (its children stand there from before the car arrives)?
  function slotBooked(list, q, t, own) {
    for (var i = 0; i < list.length; i++) if (list[i].id !== own && !list[i].am && list[i].t2 > t && ((slotV[list[i].id] || 0) & (1 << q))) return true;
    return false;
  }
  // a child wanting a car whose own car has gone: stays if a later car comes to this bay, otherwise looks for another one
  function carMissed(n) {
    var sp = n.dest, cs = clock.minPerSec, t = clock.t, list, i, v;
    if (sp && sp.curb != null) { list = bayVis[sp.curb][sp.bay]; if (list) for (i = 0; i < list.length; i++) {
      v = list[i]; if (v.t2 - 1.0 * cs <= t || v.am || (loadV[v.id] || 0) >= CAR_MAX || slotBooked(list, sp.slot, t, n.pmV)) continue;
      loadV[v.id] = (loadV[v.id] || 0) + 1; slotV[v.id] = (slotV[v.id] || 0) | (1 << sp.slot); n.pmV = v.id; n.pmQ = sp.slot; return;      // a later car comes to this bay and has room: wait here for it
    } }
    if (!carRetarget(n)) carGiveUp(n);
  }

  // full block list per group, incl. arrival, dismissal and the end of the day
  var BLOCKS = P.blocks = SCHED.map(function (s) { return [[T.ARRIVE, 'arrive']].concat(s, [[T.DISMISS, 'dismiss'], [T.END, 'hidden']]); });
  // game minute at which a character will start walking to the next block (its own walk time before the block ends); used by the kitchen
  P.leaveAt = function (n) {
    var b = BLOCKS[n.group], nb = n.blk + 1;
    if (nb >= b.length) return Infinity;
    var keep = routeBudget, trip = 4; routeBudget = 1;                 // always the real route, never the straight-line stand-in
    if (n.lookBlk === nb && n.nextDest) trip = tripLead(tripMinutes(n, n.nextDest, b[nb][1]), b[n.blk] && b[n.blk][1], b[nb][1], n);
    routeBudget = keep; return b[nb][0] - trip;
  };
  function blockIndex(g, t) { var b = BLOCKS[g], ci = -1; for (var i = 0; i < b.length; i++) if (t >= b[i][0]) ci = i; return ci; }
  // nobody has to be on time for recess: after lunch a child stays at the table at least until 10 minutes before lunch ends (far recess spots would else empty the cafeteria early)
  // (after recess the class first lines up at its own door, see behavior.js doorGo: the children set off DL_EARLY game minutes sooner)
  var DL_EARLY = 1.2;
  var DL_FIELD = 0.5;      // the far field: its children set off this much sooner still after recess
  function tripLead(trip, cur, nxt, n) { return (cur === 'lunch' && nxt === 'recess' && trip > 10) ? 10 : (cur === 'recess' && nxt === 'class') ? trip + DL_EARLY + (n && n.recessZone === 'field' ? DL_FIELD : 0) : trip; }
  // game-minutes a student needs to walk from where they are to `dest`
  function tripMinutes(n, dest, act) {
    if (!n.dest || !dest) return 0;
    var spd = STUDENT_SPD * n.speedMul * (act === 'recess' ? RECESS_RUSH : 1);
    if (act === 'lunch' || act === 'specials') spd *= LINE_SPD;                  // walking in a line behind the teacher
    // a class walking together strings out into a line, so the last child needs a little longer than a lone walker would
    var len = routeLen(n.dest.i, dest.i), ni, nn, nx, d0;
    if (act === 'class' && n.act === 'recess' && n.path) {      // on the way between two recess spots: the walk really starts at the next node of that way (goTo)
      ni = n.path[Math.min(n.pi, n.path.length - 1)]; nx = nav.nodes[ni]; d0 = Math.hypot(n.x - nx.x, n.z - nx.z);
      if (lenCache[ni * 4096 + dest.i] !== undefined || routeBudget > 0) {
        len = d0 + routeLen(ni, dest.i);
        if (d0 < 3 && n.pi + 1 < n.path.length) { nn = n.path[n.pi + 1]; if (lenCache[nn * 4096 + dest.i] !== undefined || routeBudget > 0) len = Math.max(len, d0 + Math.hypot(nav.nodes[nn].x - nx.x, nav.nodes[nn].z - nx.z) + routeLen(nn, dest.i)); }
      }
    }
    return len / spd * clock.minPerSec * 1.3 + 2.0 + 0.04 * CFG.studentsPerClass + n.jit;
  }

  // Students leave early by exactly their own walking time so they arrive when the block starts.
  // route planning is spread over frames: at most this many new routes per simulation step (a class change would otherwise cost one long frame)
  var ROUTE_BUDGET = 4, routeBudget = ROUTE_BUDGET;
  // the two school buses, evaluated once per simulation step (computeTick): parked now / already gone for the morning / gone or within 20 s of going for the afternoon (a time jump there counts the riders as aboard)
  var busO = { x: 0, z: 0, rot: 0, spd: 0, hidden: true, parked: false, leaving: false };
  var busPk = [false, false], busMLeft = [false, false], busALeft = [false, false], doorNext = [0, 0], DOOR_GAP = 0.3;
  function busTick() {
    var W = S.world, sc = W.busSched, k;
    if (!W.busState || !W.buses || !sc) return;
    for (k = 0; k < 2; k++) {
      W.busState(k, clock.t, busO);
      busPk[k] = busO.parked; busMLeft[k] = clock.t >= sc[k].mLeave; busALeft[k] = clock.t >= sc[k].aLeave - 20 * clock.minPerSec;
    }
  }
  var ARRIVE_SPREAD = 45, DISMISS_SPREAD = 55;      // real seconds over which arrivals / departures are spread
  function planStudent(n, snap) {
    if (n.lv && lateHold(n, snap)) return;                 // a late child: the visit (lateTick) moves them
    if (n.pend) {                                          // waiting to get off the bus
      if (n.pend.car) { carArrive(n); return; }
      if (clock.now < n.pend.at || routeBudget <= 0) return;
      var pd = n.pend.dest, bi = n.busRider ? n.busIdx : -1, sp;
      if (bi >= 0 && !busMLeft[bi]) {                      // a bus rider steps out of the door of their own bus, one at a time
        if (!busPk[bi] || clock.now + 1e-6 < doorNext[bi]) return;
        doorNext[bi] = clock.now + DOOR_GAP; sp = nav.spots['door' + bi][0];
      } else sp = bi >= 0 ? pickSpot('drop') : pickSpot('car');
      routeBudget--;
      n.pend = null; n.hidden = false; n.node = -1; n.dest = null; placeAt(n, sp);
      if (bi < 0) for (var tries = 0; tries < 8 && crowdedAt(n); tries++) { n.node = -1; n.dest = null; placeAt(n, pickSpot('car')); }
      if (bi < 0 && crowdedAt(n)) unstack(n);
      goTo(n, pd, 0); return;
    }
    if (n.bdAt > 0) {                                      // (after a time jump) standing beside the bus until it is time to board
      if (!busPk[n.busIdx]) lateRider(n);
      else if (clock.now >= n.bdAt && routeBudget > 0) { routeBudget--; n.bdAt = 0; goTo(n, nav.spots['door' + n.busIdx][0], 0); n.board = true; n.leaving = true; }
    }
    if (n.carB && !n.hidden) { if (carBoard(n)) return; if (n.pmV >= 0 && clock.t > carV[n.pmV].t2 - 0.4 * clock.minPerSec) carMissed(n); }
    var t = clock.t, b = BLOCKS[n.group], ci = blockIndex(n.group, t), dest, act;
    if (ci < 0 || b[ci][1] === 'hidden') { n.hidden = true; n.path = null; n.blk = ci; n.act = 'hidden'; n.dest = null; n.node = -1; return; }
    if (snap) {
      act = b[ci][1]; if (B) B.onAct(n, n.act, act); n.blk = ci; n.act = act; n.lookBlk = -1; dest = studentDest(n, act);
      n.carB = false; n.stranded = false;
      if (act === 'arrive' && !n.busRider && n.amV >= 0 && dest) { n.hidden = true; n.node = -1; n.dest = null; n.path = null; n.pend = { dest: dest, at: 0, car: true }; return; }      // gets out of their car (or is in school already) within the next few steps
      if (act === 'dismiss' && !n.busRider && n.pmV >= 0 && dest) { carDismissSnap(n, dest); return; }
      n.hidden = false; n.board = false; n.bdAt = 0;
      if (act === 'dismiss' && n.busRider) {               // a bus rider: already on the bus if it has gone, else beside it and walking to the door soon
        if (busALeft[n.busIdx]) { n.hidden = true; n.dest = null; n.node = -1; return; }
        dest = pickSpot('bus' + n.busIdx); if (busPk[n.busIdx]) n.bdAt = clock.now + 0.3 + rnd() * Math.max(0, Math.min(DISMISS_SPREAD * 0.5, (S.world.busSched[n.busIdx].aLeave - clock.t) / clock.minPerSec - 12));
      }
      if (dest) { placeAt(n, dest); if (B) B.afterSnap(n, act, dest); } return;
    }
    var ti = ci, nb = ci + 1;
    if (nb < b.length && b[nb][1] !== 'dismiss' && b[nb][1] !== 'hidden' && n.blk >= 0) {
      if (n.lookBlk !== nb) {                              // first look at the coming block
        n.lookBlk = nb; n.nextDest = studentDest(n, b[nb][1]);
        if (n.nextDest && b[nb][1] === 'recess') { occ[n.nextDest.i] = (occ[n.nextDest.i] || 0) + 1; n.resv = n.nextDest; }
      }
      // re-estimated every step: a student who wandered far away at recess must leave earlier
      if (n.blk !== nb) { n.lvT = b[nb][0] - tripLead(tripMinutes(n, n.nextDest, b[nb][1]), b[ci][1], b[nb][1], n); n.lvB = nb; }       // when this child will set off (the escorting teacher goes first)
      if (n.blk === nb || t >= n.lvT || n.callB === nb) ti = nb;      // once left, stay committed (callB: called in by the teacher leaving the yard, see callIn)
    }
    if (ti === n.blk) return;
    if (routeBudget <= 0) return;                          // try again next step
    routeBudget--;
    act = b[ti][1]; var pAct = n.act; if (B) B.onAct(n, n.act, act); n.blk = ti; n.act = act;
    dest = (n.lookBlk === ti && n.nextDest && act !== 'lunch') ? n.nextDest : (act === 'lunch' && B ? B.lunchDest(n) : studentDest(n, act));
    if (!dest) return;
    if (act === 'arrive' || n.hidden) {                    // gets off a bus at some moment during the arrival period
      n.hidden = true; n.node = -1; n.dest = null; n.pend = { dest: dest, at: clock.now + rnd() * ARRIVE_SPREAD, car: !n.busRider && n.amV >= 0 && act === 'arrive' }; return;
    }
    n.rushing = (act === 'recess');
    if (dest === n.dest) return;
    if (act === 'class' && pAct === 'recess' && B && B.doorGo) { var dg = B.doorGo(n, b[ti][0]); if (dg) { goTo(n, dg, 0); return; } }      // back from recess: first to the door of the classroom, where the class lines up
    if (act === 'dismiss' && !n.busRider && n.pmV >= 0) {  // a driven child leaves the classroom so as to reach the curb just before their car stops
      goTo(n, dest, 0); n.wait = Math.max(0, (carV[n.pmV].t1 - 5 * clock.minPerSec - clock.t) / clock.minPerSec - carLeadSec(n)); n.carB = true; n.leaving = false; n.board = false; return;
    }
    goTo(n, dest, act === 'dismiss' ? rnd() * DISMISS_SPREAD : 0);
    n.board = (act === 'dismiss' && n.busRider && dest.key.charAt(0) === 'd');
    n.leaving = (act === 'dismiss' && (!n.busRider || n.board));
  }

  function hideNow(n) {
    if (n.dest) { occ[n.dest.i] = Math.max(0, (occ[n.dest.i] || 1) - 1); n.dest = null; }
    n.hidden = true; n.path = null; n.node = -1; n.pend = null; n.moving = false; n.sit = 0; n.sitTarget = false; n.leaving = false; n.board = false; n.spdF = 1; n.wait = 0; n.act = 'hidden'; n.blk = -2;
  }
  // A child held for a visit.  At the start of the arrival period everyone else's plan draws one number from the shared generator and uses one route of the budget; the held child
  // does the same here (and nothing else), so the shared random stream and the order of the others' plans stay exactly as they were.
  function lateHold(n, snap) {
    var v = n.lv, ci;
    if (v.st === 0) {
      if (!n.hidden) hideNow(n);
      if (!snap && n.blk !== (ci = blockIndex(n.group, clock.t)) && ci >= 0 && BLOCKS[n.group][ci][1] === 'arrive' && routeBudget > 0) { routeBudget--; n.blk = ci; n.act = 'arrive'; rnd(); }
    }
    return true;
  }
  function lateRoll() {
    var i, k, cnt, used = [], c = lv.cand;
    for (i = 0; i < lv.list.length; i++) { lv.list[i].k.lv = null; lv.list[i].k.tardy = false; }
    lv.list.length = 0; lv.day++;
    if (!c.length) return;
    cnt = 1 + Math.floor(lvRnd() * LATE_MAX);
    for (i = 0; i < cnt; i++) {
      do { k = c[Math.floor(lvRnd() * c.length)]; } while (used.indexOf(k) >= 0);
      used.push(k); k.tardy = true;
      lv.list.push({ k: k, p: lv.parents[i], i: i, tv: LATE_T0 + lvRnd() * LATE_SPREAD, dur: LATE_STAND + lvRnd() * LATE_STAND_VAR, st: 4, t0: 0, until: 0, waveAt: 0, waved: false });
    }
  }
  // before the plans of a snap: who is held for a visit that has not run its first LATE_SPAN minutes, and who is simply in school (or gone home)
  function lateSnapPre() {
    for (var i = 0; i < lv.list.length; i++) {
      var v = lv.list[i], held = clock.t < v.tv + LATE_SPAN;
      v.st = held ? 0 : 4; v.waved = false; v.k.lv = held ? v : null;
    }
  }
  // after them: a visit whose time has come starts at the sidewalk
  function lateSnapPost() { for (var i = 0; i < lv.list.length; i++) if (lv.list[i].st === 0 && clock.t >= lv.list[i].tv) lateStart(lv.list[i]); }
  function lateStart(v) {
    var k = v.k, p = v.p, inn = nav.spots['late:in'], dk = nav.spots['late:desk'], f;
    v.st = 1; v.t0 = clock.now; v.waved = false;
    hideNow(k); hideNow(p);
    k.hidden = false; k.act = 'class'; k.rushing = false; p.hidden = false; p.act = 'late'; p.rushing = false;
    k.spdF = (STAFF_SPD * p.speedMul) / (STUDENT_SPD * k.speedMul); p.spdF = 1;      // they walk in together at the grown-up's pace
    placeAt(p, inn[v.i * 2]); placeAt(k, inn[v.i * 2 + 1]);
    p.h = k.h = Math.atan2(8 - p.x, 50 - p.z);
    goTo(p, dk[v.i * 2], 0); goTo(k, dk[v.i * 2 + 1], 0);
  }
  function lateTick() {
    var i, v, now = clock.now, t = clock.t;
    for (i = 0; i < lv.list.length; i++) {
      v = lv.list[i];
      if (v.st === 0) { if (t >= v.tv) lateStart(v); }
      else if (v.st === 1) {
        if ((!v.k.path && !v.p.path) || now > v.t0 + LATE_TIMEOUT) {
          var dk = nav.spots['late:desk'];
          if (v.k.path || v.p.path) { placeAt(v.p, dk[v.i * 2]); placeAt(v.k, dk[v.i * 2 + 1]); }
          v.st = 2; v.until = now + v.dur; v.waveAt = now + 1;
        }
      } else if (v.st === 2) {
        if (!v.waved && now >= v.waveAt) lateWave(v);
        if (now >= v.until) {                                   // done: the child walks to their own seat, the parent back out
          var k = v.k, p = v.p;
          k.lv = null; k.spdF = 1; k.act = ''; k.blk = -2; k.rushing = false;
          p.spdF = 1; goTo(p, nav.spots['late:in'][v.i * 2], 0); p.leaving = true; v.st = 3; v.t0 = now;
        }
      } else if (v.st === 3) {
        if (v.p.hidden || now > v.t0 + LATE_TIMEOUT) { hideNow(v.p); v.st = 4; }
      }
    }
  }
  // the secretary who is standing in the office near the counter turns to the visitors and waves
  function lateWave(v) {
    var d = nav.spots['late:desk'][v.i * 2], i, s;
    for (i = 0; i < lv.sec.length; i++) {
      s = lv.sec[i];
      if (s.hidden || s.moving || s.path || s.level !== 0 || Math.abs(s.x - d.x) > 9 || Math.abs(s.z - d.z) > 9) continue;
      s.faceTo = Math.atan2(d.x - s.x, d.z - s.z); s.waveUntil = clock.now + 1.6; v.waved = true; return;
    }
  }

  // staff supervisors / coaches go a little early too
  var STAFF_LEAD = 12, tickRecess = false;
  function staffAct(g, t) { return (t >= T.MORNING && t < T.END) ? (t + STAFF_LEAD < T.DISMISS ? P.activity(g, t + STAFF_LEAD) : 'dismiss') : P.activity(g, t); }
  function computeTick() { busTick(); var t = clock.t; tickRecess = false; for (var g = 0; g < SCHED.length && !tickRecess; g++) tickRecess = staffAct(g, t) === 'recess'; }

  // Teachers walk their class to lunch and to specials: they set off a little before the students, who then string out behind them.
  var ESCORT_SPD = 1.3, LINE_SPD = 0.8, ESCORT_HEAD = 0.2;      // the teacher sets off this many game minutes before the first child
  function escortSpot(n, act) { if (act === 'door') return nav.dline[n.cls.id].tspot; var el = nav.spots['escort:cafe']; return act === 'lunch' ? el[n.cls.index % el.length] : nav.spots['stroll:' + L.specialRooms[n.cls.index % 6]][0]; }
  // On the way back from specials the teacher fetches the class: she is at the special room PICKUP_EARLY game minutes before the first child sets off,
  // sets off ESCORT_HEAD before that child and leads the class to the classroom ('escort:back'), where she stays until the children have settled.
  var PICKUP_EARLY = 1.0;
  function backCtx(n, t, b, ci) {
    var cur = b[ci], nb = ci + 1, st = n.cls.students, i, s, first = Infinity;
    if (cur[1] === 'specials' && nb < b.length && b[nb][1] === 'class') {
      if (t < cur[0] + 4.5) return null;
      for (i = 0; i < st.length; i++) { s = st[i]; if (s.lvB === nb && s.lvT < first) first = s.lvT; }
      if (first === Infinity) first = b[nb][0] - 6;
      var leave = first - ESCORT_HEAD;
      if (t >= leave || (n.ctx === 'escort:back' && t >= leave - 3)) return 'escort:back';
      if (n.ctx === 'escort:pickup') return 'escort:pickup';
      var d = escortSpot(n, 'specials'), from = nav.spots['stroll:' + n.cls.id][0];      // the route is measured from her classroom (n.dest is the special room itself right after the drop-off); a teacher whose time has come while she is still there simply stays
      var go = leave - (routeLen(from.i, d.i) / (STAFF_SPD * ESCORT_SPD * n.speedMul) * clock.minPerSec * 1.4 + PICKUP_EARLY);
      return t >= go ? 'escort:pickup' : null;
    }
    if (cur[1] === 'class' && ci > 0 && b[ci - 1][1] === 'specials' && n.ctx === 'escort:back' && t < cur[0] + 1.5) {
      if (t < cur[0]) return 'escort:back';
      for (i = 0; i < st.length; i++) if (st[i].path && !st[i].hidden) return 'escort:back';
    }
    return null;
  }
  // Back from recess the teacher is at the classroom door before the class gets there and stays until the line has gone in ('escort:door'): a teacher on yard duty
  // walks so as to be at the door DOOR_SUP game minutes before the class starts (a walk of up to 12 minutes), the others a little before their first child is due.
  var DOOR_SUP = 6.5;
  // game minutes the teacher needs to walk to her door: worked out once from fixed places (the farthest point of her patrol and her post, or her stroll place in the room), never from where she happens to be
  function doorWalk(n, cl) {
    if (n.dwalk !== undefined) return n.dwalk;
    var te = nav.dline[cl.id].tspot.i, from = [], i, len, mx = 0, pt, ln = [];
    if (n.sup) { pt = nav.act.patrol[cl.students[0].recessZone] || []; for (i = 0; i < pt.length; i++) from.push(pt[i].i); from.push(nav.spots['post:' + cl.students[0].recessZone][0].i); }
    else from.push(nav.spots['stroll:' + cl.id][0].i);
    for (i = 0; i < from.length; i++) { if (routeBudget <= 0 && lenCache[from[i] * 4096 + te] === undefined) return -1; len = routeLen(from[i], te); ln.push(len); if (len > mx) mx = len; }
    n.dwPts = from.map(function (f, k) { return [nav.nodes[f].x, nav.nodes[f].z, ln[k] / (STAFF_SPD * ESCORT_SPD * n.speedMul) * clock.minPerSec * 1.3]; });      // per patrol point: where it is and the walk from there to the door (for the walk from where she is now)
    return (n.dwalk = mx / (STAFF_SPD * ESCORT_SPD * n.speedMul) * clock.minPerSec * 1.4);
  }
  // Hand-over of the line (item 51): a yard-duty teacher whose door is close to the door of a teacher who is not on duty (same wave, same floor and hall, a few metres across the hall
  // or along it) leaves her line to that partner, who nods it from her own door, and stays on the yard until the children of her zone have gone (at the latest so as to be in her room
  // HAND_LATE game minutes after the class starts).  Worked out once for all classes: cl.hp = the partner's class (or null), the partner's teacher has tch.hfor = the classes she nods for.
  var HAND_MAX = 10.5, HAND_LATE = 1.5;
  function handPairs() {
    var cs = L.classes, i, j, a, c, q, ps = [], tk = {}, nu = {};
    if (cs.hpOk) return;
    cs.hpOk = true;
    for (i = 0; i < cs.length; i++) { cs[i].hp = null; cs[i].teacher.hfor = []; cs[i].zm = null; }
    for (i = 0; i < cs.length; i++) {
      a = cs[i]; if (!a.teacher.sup) continue;
      for (j = 0; j < cs.length; j++) {
        c = cs[j]; if (c === a || c.teacher.sup || c.wave !== a.wave || c.room.wing !== a.room.wing || c.room.level !== a.room.level) continue;
        ps.push([Math.hypot(nav.dline[a.id].tspot.x - nav.dline[c.id].tspot.x, nav.dline[a.id].tspot.z - nav.dline[c.id].tspot.z), a, c]);
      }
    }
    ps.sort(function (x, y) { return x[0] - y[0] || x[1].index - y[1].index || x[2].index - y[2].index; });
    for (i = 0; i < ps.length; i++) { q = ps[i]; if (q[0] > HAND_MAX || q[1].hp || nu[q[2].id]) continue; q[1].hp = q[2]; nu[q[2].id] = 1; }
    for (i = 0; i < ps.length; i++) { q = ps[i]; if (q[0] > HAND_MAX || q[1].hp) continue; q[1].hp = q[2]; }      // no free partner: share one
    for (i = 0; i < cs.length; i++) if (cs[i].hp) cs[i].hp.teacher.hfor.push(cs[i]);
    for (i = 0; i < cs.length; i++) { a = cs[i]; a.zm = cs.filter(function (c) { return c.wave === a.wave && c.students[0].recessZone === a.students[0].recessZone; }); }
  }
  // the children of the zone have all set off for class
  function zoneGone(cl, nb) {
    var zm = cl.zm, i, j, st;
    for (i = 0; i < zm.length; i++) { st = zm[i].students; for (j = 0; j < st.length; j++) if (st[j].blk !== nb && !st[j].hidden) return false; }
    return true;
  }
  function doorCtx(n, t, b, ci) {
    var cur = b[ci], cl = n.cls, nb = ci + 1, D, i, s, first = Infinity, go, wn, dd, gk, tr, arr = Infinity, hand, hold = false;
    if (!B || !B.doorState || !cl) return null;
    handPairs(); hand = n.sup && cl.hp;
    if (n.hfor.length && cur[1] === 'recess' && nb < b.length) for (i = 0; i < n.hfor.length; i++) if (B.doorState(n.hfor[i], b[nb][0]).st < 3) hold = true;
    if (cur[1] === 'recess' && nb < b.length && b[nb][1] === 'class') {
      D = B.doorState(cl, b[nb][0]);
      if (D.st >= 3) return (hand && (n.ctx === 'escort:door' || n.ctx === 'escort:room')) ? 'escort:room' : hold ? 'escort:door' : null;
      if (n.ctx === 'escort:door') return 'escort:door';
      var keepB = routeBudget; if (n.node < 0) routeBudget = 99; var walk = doorWalk(n, cl); routeBudget = keepB; if (walk < 0) return null;       // (not worked out yet: the routes are still being planned)
      gk = nav.dline[cl.id].gather.i;
      for (i = 0; i < cl.students.length; i++) {
        s = cl.students[i]; if (s.lvB !== nb) continue;
        if (s.lvT < first) first = s.lvT;
        if (!n.sup) {      // a room teacher goes by when the first child gets to the door (set off + trip to the line), not by when he sets off; the estimate is made before he sets off and kept
          if (s.blk !== nb && s.dest) { if (routeBudget <= 0 && lenCache[s.dest.i * 4096 + gk] === undefined) return null; s.arrT = s.lvT + (tripMinutes(s, nav.dline[cl.id].gather, 'recess') - 2.0 - 0.04 * CFG.studentsPerClass - s.jit) / 1.3; }      // (the plain walking time: tripMinutes adds the string-out margin)
          tr = s.arrT !== undefined ? s.arrT : s.lvT; if (tr < arr) arr = tr;
        }
      }
      if (first === Infinity) first = b[nb][0] - 8;
      if (arr === Infinity) arr = first;
      go = (n.sup ? b[nb][0] - DOOR_SUP - 0.5 : arr - ESCORT_HEAD - 0.45) - walk;
      if (n.sup) {      // yard duty: never leave before the first child of her class does, but still be at the door before the nod (walk from where she is now: straight to a patrol point, then its route), and never later than the staff lead
        if (go < first - ESCORT_HEAD) go = first - ESCORT_HEAD;
        wn = n.node < 0 ? walk : dutyWalkNow(n);
        go = Math.min(go, b[nb][0] - B.DL_LEAD - 0.8 - wn, b[nb][0] - STAFF_LEAD);
      }
      if (hand) {      // the partner nods her line: she stays until the zone is empty, and is in her room by HAND_LATE after the class starts
        wn = n.node < 0 ? walk : dutyWalkNow(n);
        var lim = b[nb][0] + HAND_LATE - wn;
        if (t >= lim) return 'escort:door';
        if (n.ctx === 'recess' && n.node >= 0 && !othersIn(n)) {      // the last adult in her yard: she goes only when her children are out of it (lim still holds)
          if (noneAfter(cl) && t >= b[nb][0] + HAND_LATE - walk - CALL_MAX) lastWatch(n, cl, nb, lim, b[nb][0] + HAND_LATE);
          if (!yardClear(cl)) return null;
        }
        return zoneGone(cl, nb) ? 'escort:door' : null;
      }
      return t >= go ? 'escort:door' : null;
    }
    if (cur[1] === 'class' && ci > 0 && b[ci - 1][1] === 'recess' && t < cur[0] + 1.5 && cl.dl && cl.dl.blk === cur[0] && (cl.dl.st < 3 || (n.hfor.length && n.hfor.some(function (c) { return c.dl && c.dl.blk === cur[0] && c.dl.st < 3; })))) return 'escort:door';
    if (cur[1] === 'class' && ci > 0 && b[ci - 1][1] === 'recess' && n.ctx === 'escort:room' && n.path && t < cur[0] + HAND_LATE + 4) return 'escort:room';      // a duty teacher still on her way to the room when the class starts keeps her pace (no stop, no slower walk)
    return null;
  }
  // game minutes a yard-duty teacher needs from where she is now to her door: a walk always finishes the stretch to the next node of the route she is on (goTo starts from it),
  // then the real route from that node to her door (the same target as doorWalk; the node after it too when she is within 3 m of it) when it is known or the route budget allows it,
  // else straight to the nearest point of her patrol and that point's route (n.dwPts, from doorWalk)
  function dutyWalkNow(n) {
    var k = STAFF_SPD * ESCORT_SPD * n.speedMul, ni = n.path ? n.path[Math.min(n.pi, n.path.length - 1)] : -1, nx = ni >= 0 ? nav.nodes[ni] : null, ox = nx ? nx.x : n.x, oz = nx ? nx.z : n.z, d0 = nx ? Math.hypot(n.x - ox, n.z - oz) : 0, wn = Infinity, i, dd, te, nn;
    if (nx) {
      te = nav.dline[n.cls.id].tspot.i;
      if (lenCache[ni * 4096 + te] !== undefined || routeBudget > 0) {
        wn = (d0 + routeLen(ni, te)) / k * clock.minPerSec * 1.3;
        if (d0 < 3 && n.pi + 1 < n.path.length) { nn = n.path[n.pi + 1]; if (lenCache[nn * 4096 + te] !== undefined || routeBudget > 0) wn = Math.max(wn, (d0 + Math.hypot(nav.nodes[nn].x - ox, nav.nodes[nn].z - oz) + routeLen(nn, te)) / k * clock.minPerSec * 1.3); }      // about to pass the node: the stretch after it may lead far away first
        return wn;
      }
    }
    for (i = 0; i < n.dwPts.length; i++) { dd = (d0 + Math.hypot(ox - n.dwPts[i][0], oz - n.dwPts[i][1])) / k * clock.minPerSec * 1.3 + n.dwPts[i][2]; if (dd < wn) wn = dd; }
    return wn;
  }
  // Should a yard-duty teacher who has left her class at lunch still wait before she walks out?  Yes while no child of her yard is at recess (the wave before would be) and the
  // first one of her wave cannot be there for a while: she aims to be in the yard DUTY_AHEAD game minutes before that child (both walks measured along the route to the yard's edge).
  var DUTY_AHEAD = 1.5, edgeCache = {};
  // length (m) of the route from node a to node b as far as where it crosses into the yard q; -1 when it is not known yet and the route budget is used up
  function edgeLen(a, b, q) {
    var key = a * 4096 + b, v = edgeCache[key], r, i, u, w, d, len = 0, f;
    if (v !== undefined) return v;
    if (routeBudget <= 0) return -1;
    routeBudget--;
    r = nav.route(a, b);
    if (r) for (i = 1; i < r.length; i++) {
      u = nav.nodes[r[i - 1]]; w = nav.nodes[r[i]]; d = Math.hypot(w.x - u.x, w.z - u.z);
      if (w.x > q.x0 && w.x < q.x1 && w.z > q.z0 && w.z < q.z1) {      // the stretch that goes in: only its part outside
        f = Math.max(0, u.x < q.x0 ? (q.x0 - u.x) / (w.x - u.x) : u.x > q.x1 ? (q.x1 - u.x) / (w.x - u.x) : 0, u.z < q.z0 ? (q.z0 - u.z) / (w.z - u.z) : u.z > q.z1 ? (q.z1 - u.z) / (w.z - u.z) : 0);
        len += d * f; break;
      }
      len += d;
    }
    return (edgeCache[key] = len);
  }
  function yardLater(n, t, b, nb) {
    var zone = n.cls.students[0].recessZone, q = L.zones[zone], cs = L.classes, i, j, st, s, len, at, first = Infinity;
    if (nb >= b.length || b[nb][1] !== 'recess') return false;
    handPairs();
    for (i = 0; i < cs.length; i++) { st = cs[i].students; if (st[0].recessZone !== zone) continue; for (j = 0; j < st.length; j++) if (st[j].act === 'recess' && !st[j].hidden) return false; }
    for (i = 0; i < n.cls.zm.length; i++) {
      st = n.cls.zm[i].students;
      for (j = 0; j < st.length; j++) {
        s = st[j]; if (s.lvB !== nb || !s.dest || !s.nextDest) continue;
        len = edgeLen(s.dest.i, s.nextDest.i, q); if (len < 0) return true;      // (the routes are still being planned: ask again next step)
        at = s.lvT + len / (STUDENT_SPD * s.speedMul * RECESS_RUSH) * clock.minPerSec;
        if (at < first) first = at;
      }
    }
    if (first === Infinity) return false;
    len = edgeLen(escortSpot(n, 'lunch').i, nav.spots['post:' + zone][0].i, q); if (len < 0) return true;
    return t < first - DUTY_AHEAD - len / (STAFF_SPD * ESCORT_SPD * n.speedMul) * clock.minPerSec;
  }
  function escortCtx(n, t) {
    var g = n.group, b = BLOCKS[g], ci = blockIndex(g, t); if (ci < 0 || t < T.MORNING) return null;
    var cur = b[ci];
    if ((cur[1] === 'lunch' || cur[1] === 'specials') && t < cur[0] + 4.5) return 'escort:' + cur[1];
    if (cur[1] === 'lunch' && n.sup && n.ctx !== 'recess' && yardLater(n, t, b, ci + 1)) return 'escort:lunch';      // yard duty into an empty yard: she stays with her class a little longer
    var rc = backCtx(n, t, b, ci); if (rc) return rc;
    var dc = doorCtx(n, t, b, ci); if (dc) return dc;
    var nb = ci + 1;
    if (nb < b.length && n.ctx === 'escort:' + b[nb][1]) return n.ctx;      // once sent she keeps going: from the new destination the lead looks short, and she would flip back to 'home' every step
    if (nb < b.length && (b[nb][1] === 'lunch' || b[nb][1] === 'specials') && n.dest) {
      var d = escortSpot(n, b[nb][1]);
      var lead = routeLen(n.dest.i, d.i) / (STAFF_SPD * ESCORT_SPD * n.speedMul) * clock.minPerSec * 1.4 + 2.0;
      var go = b[nb][0] - lead, st = n.cls.students, i, s;
      for (i = 0; i < st.length; i++) { s = st[i]; if (s.lvB === nb && s.lvT - ESCORT_HEAD < go) go = s.lvT - ESCORT_HEAD; }       // never later than the first child of the class
      if (t >= go) return 'escort:' + b[nb][1];
    }
    return null;
  }
  // what a teacher on yard duty is due for: the yard from the moment she has left her class at lunch (item 59: the walk out is up to 12 minutes, and the wave before her
  // leaves the yard about 15 minutes before its class starts), and through the whole recess when a partner nods her line (no early staff lead)
  function dutyAct(n, t) {
    var cur = P.activity(n.group, t);
    if (cur === 'lunch' || (n.cls.hp && cur === 'recess')) return 'recess';
    return staffAct(n.group, t);
  }
  // A yard-duty teacher who leaves (or is about to leave, see lastWatch) with no other adult in the yard calls in the children there who go back to class when she does: they set off now
  // (s.callB = the block they are called to, see planStudent).  Another duty teacher who is on her way out herself does not count as staying; one who is walking to this yard
  // and is within NEXT_NEAR m of it counts as there (she walks in before the leaving one is out: the next wave's teacher).
  var NEXT_NEAR = 10;
  function othersIn(n) {      // is another adult staying in (or about to walk into) her yard?
    var near, q = L.zones[n.cls.students[0].recessZone], i, o;
    for (i = 0; i < npcs.length; i++) {
      o = npcs[i]; if (o === n || o === player || o.kind === 'student' || o.hidden || o.level !== 0 || (o.sup && o.ctx && o.ctx.indexOf('escort:') === 0)) continue;
      near = o.sup && o.role === 'Teacher' && o.ctx === 'recess' && o.cls.students[0].recessZone === n.cls.students[0].recessZone ? NEXT_NEAR : 0;
      if (Math.hypot(Math.max(q.x0 - o.x, 0, o.x - q.x1), Math.max(q.z0 - o.z, 0, o.z - q.z1)) <= near) return true;
    }
    return false;
  }
  function callIn(n) {
    var nb = blockIndex(n.group, clock.t) + 1, i, j, st;
    if (othersIn(n)) return;
    handPairs();
    for (i = 0; i < n.cls.zm.length; i++) {
      st = n.cls.zm[i].students;
      for (j = 0; j < st.length; j++) if (st[j].act === 'recess' && !st[j].hidden) st[j].callB = nb;
    }
  }
  // The last adult who stays until her children are out (doorCtx).  When no duty teacher of a later wave is assigned to her yard she goes to her post, the side towards the
  // school (so her own time limit does not jump about with her patrol), and calls the children in as late as still lets the slowest one walk out before that limit,
  // at most CALL_MAX game minutes before it.
  var CALL_MAX = 3.5, CALL_MARGIN = 0.3, CALL_PAD = 1.15, CALL_SCR = 1.2, outCache = {};      // CALL_PAD: a line strings out; CALL_SCR: getting off a swing or the slide first
  function noneAfter(cl) {
    var zone = cl.students[0].recessZone;
    return !L.classes.some(function (c) { return c.teacher.sup && c.wave > cl.wave && c.students[0].recessZone === zone; });
  }
  function inYard(s, q) { return !s.hidden && s.level === 0 && s.x > q.x0 && s.x < q.x1 && s.z > q.z0 && s.z < q.z1; }
  function yardClear(cl) {
    var q = L.zones[cl.students[0].recessZone], i;
    for (i = 0; i < cl.zm.length; i++) if (cl.zm[i].students.some(function (s) { return inYard(s, q); })) return false;
    return true;
  }
  // length (m) of the route from node a towards node b as far as where it first leaves the yard q; -1 when it is not known yet and the route budget is used up
  function outLen(a, b, q) {
    var key = a * 4096 + b, v = outCache[key], r, i, u, w, f, len = 0;
    if (v !== undefined) return v;
    if (routeBudget <= 0) return -1;
    routeBudget--;
    r = nav.route(a, b);
    if (r) for (i = 1; i < r.length; i++) {
      u = nav.nodes[r[i - 1]]; w = nav.nodes[r[i]];
      if (!(u.x > q.x0 && u.x < q.x1 && u.z > q.z0 && u.z < q.z1)) break;
      f = Math.min(1, w.x < q.x0 ? (u.x - q.x0) / (u.x - w.x) : w.x > q.x1 ? (q.x1 - u.x) / (w.x - u.x) : 1, w.z < q.z0 ? (u.z - q.z0) / (u.z - w.z) : w.z > q.z1 ? (q.z1 - u.z) / (w.z - u.z) : 1);
      len += Math.hypot(w.x - u.x, w.z - u.z) * f; if (f < 1) break;
    }
    return (outCache[key] = len);
  }
  // game minutes the slowest child of her wave who is still at recess in the yard, and not called yet, needs to walk out of it; -1 when there is none
  function outMinutes(cl, nb) {
    var q = L.zones[cl.students[0].recessZone], i, j, st, s, ni, len, d, m, mx = -1;
    for (i = 0; i < cl.zm.length; i++) {
      st = cl.zm[i].students;
      for (j = 0; j < st.length; j++) {
        s = st[j]; if (s.act !== 'recess' || s.callB === nb || !inYard(s, q)) continue;
        ni = s.path ? s.path[Math.min(s.pi, s.path.length - 1)] : s.node;
        len = ni >= 0 && s.nextDest ? outLen(ni, s.nextDest.i, q) : -1;
        d = len < 0 ? Math.min(s.x - q.x0, q.x1 - s.x, s.z - q.z0, q.z1 - s.z) : Math.hypot(s.x - nav.nodes[ni].x, s.z - nav.nodes[ni].z) + len;      // (not known yet: straight to the nearest edge)
        m = d / (STUDENT_SPD * s.speedMul) * clock.minPerSec * CALL_PAD + (s.scr && (s.scr.type === 'swing' || s.scr.type === 'slide') ? CALL_SCR : 0);
        if (m > mx) mx = m;
      }
    }
    return mx;
  }
  function lastWatch(n, cl, nb, lim, late) {
    var post = nav.spots['post:' + cl.students[0].recessZone][0], te = nav.dline[cl.id].tspot.i, need;
    if (n.dest !== post) { goTo(n, post, 0); n.spdF = 1; }
    n.wanderAt = clock.now + 2;      // (no new patrol leg)
    if (n.path) {      // still on her way to the post: from a far corner her own limit comes minutes too soon and grows as she walks, so the children are called by the limit she will have at the post
      if (lenCache[post.i * 4096 + te] === undefined && routeBudget <= 0) return;
      lim = Math.max(lim, late - routeLen(post.i, te) / (STAFF_SPD * ESCORT_SPD * n.speedMul) * clock.minPerSec * 1.3);
    }
    if (clock.t < lim - CALL_MAX) return;
    need = outMinutes(cl, nb);
    if (need >= 0 && clock.t >= lim - Math.min(CALL_MAX, need + CALL_MARGIN)) callIn(n);
  }
  function staffDest(n, t) {
    if (n.ctx === 'escort:pickup') return escortSpot(n, 'specials');
    if (n.ctx === 'escort:back' || n.ctx === 'escort:room') return pickSpot(n.stroll[0]);
    if (n.ctx && n.ctx.indexOf('escort:') === 0) return escortSpot(n, n.ctx.substring(7));
    if (n.role === 'Teacher') {
      if (n.sup) {
        handPairs();
        var act = dutyAct(n, t);
        if (act === 'recess') return nav.spots['post:' + n.cls.students[0].recessZone][0];
        if (act === 'dismiss') return pickSpot('post:front');
      }
    } else if (n.role === 'PE Coach') {
      if (tickRecess) return nav.spots[n.coachNo ? 'post:court' : 'post:field'][0];
      if (t >= T.DISMISS && t < T.END) return pickSpot('post:front');
    } else if (n.role === 'Principal' || n.role === 'Assistant Principal') {
      if ((t >= T.ARRIVE && t < T.MORNING) || (t >= T.DISMISS && t < T.END)) return pickSpot('post:front');
    } else if (n.role === 'Cafeteria Helper') {
      if (t >= T.LUNCH && t < T.AFTERNOON + 30) return pickSpot('stroll:counter');
    }
    return pickSpot(n.stroll[Math.floor(rnd() * n.stroll.length)]);
  }
  // the "mode" of a staff member; changing it triggers a new destination
  function staffCtx(n, t) {
    if (n.role === 'Teacher') { var ec = escortCtx(n, t); if (ec) return ec; }
    if (n.role === 'Teacher' && n.sup) { var a = dutyAct(n, t); return a === 'recess' ? 'recess' : a === 'dismiss' ? 'dismiss' : 'home'; }
    if (n.role === 'PE Coach') return tickRecess ? 'recess' : (t >= T.DISMISS && t < T.END ? 'dismiss' : 'home');
    if (n.cu && B) { var cc = B.custCtx(n, t); if (cc) return cc; }
    if (n.roam) return (t >= T.ARRIVE && t < T.MORNING) ? 'arrive' : (t >= T.DISMISS && t < T.END) ? 'dismiss' : 'home';
    if (n.helper) return (t >= T.LUNCH && t < T.AFTERNOON + 30) ? 'lunch' : 'home';
    return 'home';
  }
  function planStaff(n, snap) {
    var t = clock.t, c = staffCtx(n, t);
    if (c === n.ctx && !snap) return;
    if (!snap && n.sup && n.role === 'Teacher' && n.ctx === 'recess' && (c === 'escort:door' || c === 'escort:room')) callIn(n);      // she is leaving the yard
    n.ctx = c; n.hidden = false;
    if (n.cu && B && B.custEnter(n, c, snap)) return;      // the custodian with his cart: behavior.js sends him
    var dest = staffDest(n, t); if (!dest) return;
    if (snap || n.node < 0) { placeAt(n, dest); n.wanderAt = clock.now + 6 + rnd() * 12; return; }
    var esc = c.indexOf('escort:') === 0, out = c === 'recess' && n.role === 'Teacher'; n.spdF = esc || out ? ESCORT_SPD : 1;      // (out: on her way to yard duty she walks briskly and at once, item 59)
    goTo(n, dest, esc || out ? 0 : rnd() * 4); n.wanderAt = clock.now + (esc ? 30 : 8 + rnd() * 10);
  }
  function plan(n, snap) { if (n.kind === 'student') planStudent(n, snap); else if (n.kind === 'staff') planStaff(n, snap); else if (snap) hideNow(n); }

  // ============================================================ per frame
  function stepNPC(n, dt) {
    if (n.hidden) return;
    if (n.scr) { B.script(n, dt); return; }
    n.sit += ((n.sitTarget && !n.path ? 1 : 0) - n.sit) * Math.min(1, dt * 8);
    if (n.talkUntil > clock.now) {
      n.moving = false;
      if (n.talkFace != null && n.sit < 0.5) { var dt0 = Math.atan2(Math.sin(n.talkFace - n.h), Math.cos(n.talkFace - n.h)); n.h += dt0 * Math.min(1, dt * 8); }
      return;
    }
    if (n.cu && B && B.custStep(n, dt)) return;           // the custodian at work (standing, mopping, wiping; walking is the ordinary walk below)
    if (!n.path) {
      n.moving = false;
      if (n.kind === 'student') {                           // wander between recess spots
        if (n.act === 'recess' && clock.now > n.wanderAt) {
          n.wanderAt = clock.now + 6 + rnd() * 10;
          if (!B || !B.recess(n)) { var d = pickSpot('rec:' + n.recessZone); if (d && d !== n.dest) goTo(n, d, rnd() * 2); }
        }
      } else if (clock.now > n.wanderAt) {
        n.wanderAt = clock.now + (n.roam ? 7 : 10) + rnd() * (n.roam ? 12 : 18);
        var key = (n.ctx === 'recess' || n.ctx === 'dismiss' || n.ctx === 'arrive') ? null : n.stroll[Math.floor(rnd() * n.stroll.length)];
        if (n.ctx === 'lunch') key = 'stroll:counter';
        var dd = null;
        if (B && n.role === 'Teacher') dd = B.teacherNext(n, key);            // pace the front, sometimes an aisle; patrol on yard duty
        else if (B && n.role === 'PE Coach' && n.ctx === 'recess') dd = B.dutyNext(n);
        else if (key) dd = pickFree(key, n);
        if (dd && dd !== n.dest) goTo(n, dd, 0);
      }
      if (n.faceTo != null) { var df = Math.atan2(Math.sin(n.faceTo - n.h), Math.cos(n.faceTo - n.h)); n.h += df * Math.min(1, dt * 8); }
      return;
    }
    if (n.wait > 0) { n.wait -= dt; n.moving = false; return; }
    n.sitTarget = false; n.sit = Math.max(0, n.sit - dt * 6);
    var node = nav.nodes[n.path[n.pi]], last = n.pi === n.path.length - 1, sw = false;
    var tx = last ? node.x + n.jx : node.x, tz = last ? node.z + n.jz : node.z;
    if (node.lane) {                                                    // two lanes on the stair flights: keep to the right of the direction of travel
      var ldx = 0, ldz = 0;                                              // direction of travel along this stretch (stable: from node to node)
      if (n.pi > 0) { ldx = node.x - nav.nodes[n.path[n.pi - 1]].x; ldz = node.z - nav.nodes[n.path[n.pi - 1]].z; }
      else if (n.path.length > 1) { ldx = nav.nodes[n.path[1]].x - node.x; ldz = nav.nodes[n.path[1]].z - node.z; }
      var ll = Math.hypot(ldx, ldz); if (ll > 0.01) { tx += -ldz / ll * 0.55; tz += ldx / ll * 0.55; }
    } else if (!last && n.pi > 0 && (WALK_LANE > 0 || CROWD_ARRIVE > 0) && node.qi === undefined && !node.qlane && !(node.lh && n.kind !== 'student') && n.lphase !== 1 && !n.scr) {      // (an adult walking to a door line keeps to the route: her own lane would run through the row of children)
      if (WALK_LANE > 0) {                                              // personal lane: a fixed amount to the right of the direction of travel into this node, only where one can stand
        if (n.lnP !== n.path || n.lnI !== n.pi) {
          var hp = n.lnP === n.path && n.lnI === n.pi - 1, hx = hp ? n.lnX : 0, hz = hp ? n.lnZ : 0;
          n.lnP = n.path; n.lnI = n.pi; n.lnX = 0; n.lnZ = 0;
          var pn = nav.nodes[n.path[n.pi - 1]], wx = node.x - pn.x, wz = node.z - pn.z, wl = Math.hypot(wx, wz);
          if (wl > 0.3) {
            var am0 = WALK_LANE * (0.1 + LANE_SPAN * (((n.id * 2654435761) >>> 0) / 4294967296)), am = am0, j, jn, nx, k, q, mx, mz, px = pn.x, pz = pn.z, ok;
            px += hx; pz += hz;
            wx = -wz / wl; wz = (node.x - pn.x) / wl;
            for (k = 0; k < 4; k++) {                                   // wished offset, then 2/3, 1/3, 0: the end point, the whole way there and the way on to the next node must be left in place
              am = am0 * (3 - k) / 3; if (k === 3) { am = 0; break; }
              q = L.resolve(node.x + wx * am, node.z + wz * am, 0.3, true, node.level);
              ok = Math.abs(q.x - node.x - wx * am) + Math.abs(q.z - node.z - wz * am) <= 0.03;
              for (j = 1, jn = Math.min(400, Math.ceil(Math.hypot(node.x + wx * am - px, node.z + wz * am - pz) / 0.2)); ok && j < jn; j++) { mx = px + (node.x + wx * am - px) * j / jn; mz = pz + (node.z + wz * am - pz) * j / jn; q = L.resolve(mx, mz, 0.3, true, node.level); ok = Math.abs(q.x - mx) + Math.abs(q.z - mz) <= 0.03; }
              if (ok && n.pi + 1 < n.path.length) { nx = nav.nodes[n.path[n.pi + 1]]; if (nx.level === node.level) for (j = 1, jn = Math.min(400, Math.ceil(Math.hypot(nx.x - node.x - wx * am, nx.z - node.z - wz * am) / 0.2)); ok && j <= jn; j++) { mx = node.x + wx * am + (nx.x - node.x - wx * am) * j / jn; mz = node.z + wz * am + (nx.z - node.z - wz * am) * j / jn; q = L.resolve(mx, mz, 0.3, true, node.level); ok = Math.abs(q.x - mx) + Math.abs(q.z - mz) <= 0.03; } }
              if (ok) break;
            }
            n.lnX = wx * am; n.lnZ = wz * am;
          }
        }
        var rj = n.rjP === n.path && n.rjI === n.pi, rpn = nav.nodes[n.path[n.pi - 1]], rwx, rwz, rwl, rt, rcx, rcz;
        if (!rj && n.stuck > 0.3 && rpn.level === node.level) { n.rjP = n.path; n.rjI = n.pi; n.rjA = true; rj = true; sw = true; }   // pushed off the line and wedged: rejoin the segment once per leg
        if (rj && n.rjA) {
          rwx = node.x - rpn.x; rwz = node.z - rpn.z; rwl = Math.hypot(rwx, rwz);
          if (rwl > 0.3) {
            rt = Math.max(0, Math.min(1, ((n.x - rpn.x) * rwx + (n.z - rpn.z) * rwz) / (rwl * rwl)));
            rcx = rpn.x + rwx * rt; rcz = rpn.z + rwz * rt;
            if (Math.hypot(n.x - rcx, n.z - rcz) < 0.15) { n.rjA = false; n.lnX = 0; n.lnZ = 0; sw = true; }
            else { rt = Math.min(1, rt + 0.5 / rwl); tx = rpn.x + rwx * rt; tz = rpn.z + rwz * rt; }
          } else n.rjA = false;
        }
        if (!(rj && n.rjA)) { tx += n.lnX; tz += n.lnZ; }
      }
    }
    if (node.adx && !last && n.kind !== 'student') tx += node.adx;      // (an adult passes the row of a door line on the hall side: nav.js gives the step hub this offset)
    var dx = tx - n.x, dz = tz - n.z, dist = Math.hypot(dx, dz);
    if (sw) n.lastD = dist;                                              // target switch (rejoin on/off) is not progress: keep the stuck time
    var spd = (n.kind === 'student' ? STUDENT_SPD : STAFF_SPD) * n.speedMul * (n.rushing && n.act === 'recess' ? RECESS_RUSH : 1) * n.spdF;
    if (B) spd = B.gate(n, spd);
    var step = spd * dt;
    var crowd = CROWD_ARRIVE > 0 && (!last || (CROWD_LAST && n.act === 'lunch' && !node.sit && !node.y) || (n.kind !== 'student' && node.key !== undefined && node.key.indexOf('patrol:') === 0)) && n.pushT >= sepStep - 1 && dist < (last && n.act !== 'lunch' ? PATROL_ARRIVE : CROWD_ARRIVE) && node.level === n.level && !node.lane && node.qi === undefined && !node.qlane && n.lphase !== 1 && !n.scr;
    // an adult pushed back from the end of her walk by somebody standing on it (an escorting teacher, the room's own teacher on her spot) is there: no watchdog snap onto that person
    if (!crowd && last && n.kind !== 'student' && n.pushT >= sepStep - 1 && dist < PATROL_ARRIVE && !node.sit && !node.y && node.level === n.level && !node.lane && node.qi === undefined && !node.qlane && n.lphase !== 1 && !n.scr) crowd = stoodOn(n, tx, tz);
    if (crowd || dist <= step + 0.02) {
      if (!crowd) { n.x = tx; n.z = tz; }                                // pushed in a crowd: close enough counts as arrived (no snap)
      n.node = node.i; n.pi++; n.stuck = 0; n.level = node.level;
      if (n.pi >= n.path.length) {                          // arrived
        n.path = null; n.pi = 0; n.moving = false; n.sitTarget = !!node.sit; n.yo = node.y || 0;
        n.y = L.surfaceY(n.x, n.z, n.level) + n.yo;
        n.faceTo = node.h != null ? node.h : null;
        if (n.jx || n.jz) { var r = L.resolve(n.x, n.z, 0.26, true, n.level); n.x = r.x; n.z = r.z; unstack(n); }
        if (n.leaving) {                                    // leaves: a car rider is picked up; a bus rider boards if the bus is still there, else waits beside it
          n.leaving = false;
          if (!n.board) n.hidden = true;
          else { n.board = false; if (busPk[n.busIdx]) { n.hidden = true; n.bT = clock.t; n.bD = Math.hypot(n.x - nav.spots['door' + n.busIdx][0].x, n.z - nav.spots['door' + n.busIdx][0].z); } else lateRider(n); }
        }
        return;
      }
    } else {
      n.x += dx / dist * step; n.z += dz / dist * step; n.moving = true;
      var da = Math.atan2(dx, dz) - n.h; da = Math.atan2(Math.sin(da), Math.cos(da));
      da *= Math.min(1, dt * 10);
      if (n.cu && n.cu.held) { var tl = 1.8 * dt; da = da > tl ? tl : (da < -tl ? -tl : da); }     // with his cart he turns no faster than 1.8 rad/s: the cart in front of him swings round at a walking pace
      n.h += da;
      n.runK += (((n.rushing && n.act === 'recess') || n.peOn ? 1 : 0) - n.runK) * Math.min(1, dt * 8);   // runK: 0 walking arms .. 1 pumping elbows; set by what the child does (recess rush, PE jogging), never by speed
      // stuck watchdog: no progress (under 0.2 m/s) for 2.5 s -> jump to the node; threshold is per second, independent of the frame rate
      if (Math.abs(dist - n.lastD) < 0.2 * dt && !n.gated) { n.stuck += dt; if (n.stuck > 2.5) { n.x = tx; n.z = tz; n.stuck = 0; } } else n.stuck = 0;
      n.lastD = dist;
    }
    // height: the walking surface (floor or stair flight; switches level on the stairs) plus
    // the eased offset of the spot being approached (music risers)
    if (n.path) n.yo += ((nav.nodes[n.path[Math.min(n.pi, n.path.length - 1)]].y || 0) - n.yo) * Math.min(1, dt * 6);
    L.surface(n); n.y += n.yo;
  }

  // Walking characters push away from anybody closer than 0.6 m.  A uniform grid (1.2 m cells) keeps this cheap with hundreds of
  // characters; the wall/furniture resolver only runs for the ones that were actually pushed.
  var GX0 = -150, GZ0 = -90, GW = 280, GH = 170, CELL = 1.2;
  var gHead = new Int32Array(GW * GH), gNext = new Int32Array(1024); gHead.fill(-1);
  var hSin = new Float32Array(1024), hCos = new Float32Array(1024);   // heading of every moving person, filled while the grid is built
  // side-step: a walker looks SS_LOOK m ahead (must stay <= CELL, the 3x3 cells then cover it) and eases sideways, at most SS_SPD m/s, away from somebody who
  // comes toward it or stands in the way; with nobody to the left or right it picks its own right (so two people facing each other pass on opposite sides)
  var SS_LOOK = 1.2, SS_LAT = 0.55, SS_SPD = 0.9;
  var sepStep = 0;
  // WALK_LANE: scale (0 = off) of the personal lane offset (0.1..1.2 m to the right of the direction of travel, LANE_SPAN = the hashed part) at intermediate route nodes, cut back until the point and the way to it (and on to the next node) are free
  // CROWD_ARRIVE: radius (m, 0 = off) within which a walker pushed by a neighbour counts an intermediate node as reached; CROWD_LAST (0 = off): the same for the last node of a lunch walk (the serving-line entrance, where they all converge on one point)
  var PATROL_ARRIVE = 0.6;     // a yard-duty adult pushed away from the corner of the patrol by someone standing on it (the other adult on the same yard) counts as there within this many m
  var WALK_LANE = 1, LANE_SPAN = 1.1, CROWD_ARRIVE = 0.45, CROWD_LAST = 1;
  function separate(dt) {
    var k = Math.min(1, dt * 6), i, n = npcs.length; sepStep++;
    if (gNext.length < n) { gNext = new Int32Array(n * 2); hSin = new Float32Array(n * 2); hCos = new Float32Array(n * 2); }
    gHead.fill(-1);
    for (i = 0; i < n; i++) {
      var o = npcs[i]; if (o.hidden || o.sit > 0.5) { continue; }
      var cx = ((o.x - GX0) / CELL) | 0, cz = ((o.z - GZ0) / CELL) | 0; if (cx < 0 || cz < 0 || cx >= GW || cz >= GH) continue;
      var ci = cx * GH + cz; gNext[i] = gHead[ci]; gHead[ci] = i;
      if (o.moving) { hSin[i] = Math.sin(o.h); hCos[i] = Math.cos(o.h); }
    }
    for (i = 0; i < n; i++) {
      var a = npcs[i]; if (a.hidden) continue;
      if (!a.moving) {                                    // standing: only the occasional wall check
        if (a.sit < 0.5 && !a.scr && (i + sepStep) % 8 === 0) { var r0 = L.resolve(a.x, a.z, 0.26, true, a.level); a.x = r0.x; a.z = r0.z; }
        continue;
      }
      var ax = ((a.x - GX0) / CELL) | 0, az = ((a.z - GZ0) / CELL) | 0; if (ax < 1 || az < 1 || ax >= GW - 1 || az >= GH - 1) continue;
      var pushed = false, side = 0, asx = hSin[i], acz = hCos[i], canSide = !a.scr && a.sit < 0.5 && a.lphase !== 1;
      for (var gx = ax - 1; gx <= ax + 1; gx++) for (var gz = az - 1; gz <= az + 1; gz++) {
        for (var j = gHead[gx * GH + gz]; j >= 0; j = gNext[j]) {
          if (j === i) continue; var b = npcs[j]; if (b.level !== a.level) continue;
          var dx = a.x - b.x, dz = a.z - b.z, d2 = dx * dx + dz * dz;
          if (d2 < 0.36 && d2 > 1e-6) { var d = Math.sqrt(d2), push = (0.6 - d) * 0.5 * k + (d < 0.4 && a.lphase !== 1 ? (0.4 - d) * 0.8 * k : 0); a.x += dx / d * push; a.z += dz / d * push; pushed = true; a.pushT = sepStep; }
          if (canSide && !b.scr) {                        // side-step: b ahead of a (and close sideways), coming toward a or standing in the way
            var ahead = -dx * asx - dz * acz;
            if (ahead > 0.05 && ahead < SS_LOOK) {
              var lat = dx * acz - dz * asx, al = lat < 0 ? -lat : lat;   // b's offset along a's right-hand vector (-acz, asx)
              if (al < SS_LAT && (b.moving ? (asx * hSin[j] + acz * hCos[j] < -0.5) : (ahead > 0.3 && b.lphase !== 1))) {
                var wgt = (SS_LOOK - ahead) * 3.3; if (wgt > 1) wgt = 1; var wl = (SS_LAT - al) * 4; if (wl > 1) wl = 1;
                side += (lat > 0.1 ? -1 : 1) * wgt * wl;
              }
            }
          }
        }
      }
      if (side !== 0) { if (side > 1) side = 1; else if (side < -1) side = -1; side *= SS_SPD * dt; a.x -= acz * side; a.z += asx * side; pushed = true; }
      if (pushed || !a.scr) { var r = L.resolve(a.x, a.z, 0.26, true, a.level); a.x = r.x; a.z = r.z; L.surface(a); a.y += a.yo; }       // every moving walker gets the wall check every step (keeps the height right after a push too: stairs)
    }
  }

  // --------------------------------------------------------------- tags/speech
  var tagPool = [], tagScene = null;
  function tagTexture(n) {
    if (n.tagTex) return n.tagTex;
    var name = n.name, role = n.kind === 'student' ? n.cls.room.name + ' student' : (n.role === 'Teacher' ? n.cls.room.name + ' teacher' : n.role);
    return (n.tagTex = U.canvasTex(256, 72, function (c, w, h) {
      c.fillStyle = 'rgba(255,255,255,.92)'; U.roundRect(c, 4, 4, w - 8, h - 8, 18); c.fill();
      c.strokeStyle = L.schoolColor; c.lineWidth = 4; U.roundRect(c, 4, 4, w - 8, h - 8, 18); c.stroke();
      c.fillStyle = '#222'; c.textAlign = 'center'; c.textBaseline = 'middle';
      U.fitText(c, name, w - 30, 30, '800'); c.fillText(name, w / 2, 30);
      c.fillStyle = '#7A7F8C'; U.fitText(c, role, w - 30, 20, '600'); c.fillText(role, w / 2, 54);
    }));
  }
  function makeTags(scene) {
    tagScene = scene;
    for (var i = 0; i < 6; i++) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }));
      sp.visible = false; sp.scale.set(1.5, 0.42, 1); sp.renderOrder = 20; scene.add(sp); tagPool.push(sp);
    }
  }
  var nearN = [null, null, null, null, null, null], nearD = [0, 0, 0, 0, 0, 0], nearCount = 0;
  function updateTags(px, pz, level) {
    nearCount = 0;
    for (var i = 0; i < npcs.length; i++) {
      var n = npcs[i]; if (n.hidden || n.cull || n === player || n.level !== level) continue;
      var dx = n.x - px, dz = n.z - pz; if (dx * dx + dz * dz >= 36) continue;
      var d = Math.sqrt(dx * dx + dz * dz);
      if (nearCount >= 6 && d >= nearD[5]) continue;
      var j = nearCount < 6 ? nearCount++ : 5;
      while (j > 0 && nearD[j - 1] > d) { nearD[j] = nearD[j - 1]; nearN[j] = nearN[j - 1]; j--; }
      nearD[j] = d; nearN[j] = n;
    }
    for (var k = 0; k < 6; k++) {
      var sp = tagPool[k];
      if (k < nearCount) {
        var n2 = nearN[k]; sp.visible = true;
        var tex = tagTexture(n2);
        if (sp.material.map !== tex) { var first = !sp.material.map; sp.material.map = tex; if (first) sp.material.needsUpdate = true; }  // shader only changes when a map first appears
        var ks = Math.max(0.5, Math.min(1, nearD[k] / 5)); sp.scale.set(1.35 * ks, 0.38 * ks, 1);
        sp.position.set(n2.x + n2.rox, n2.y + n2.s * 1.08 + 0.3 + 0.1 * ks, n2.z + n2.roz);
      } else sp.visible = false;
    }
  }

  // the top edge of somebody's name tag, for the speech bubble to stand on (null: no tag shown).  A tag faces the camera, so up is the camera's up
  P.tagTop = function (n) {
    for (var k = 0; k < nearCount; k++) if (nearN[k] === n) {
      var sp = tagPool[k], e = lastArgs[0].matrixWorld.elements, h = sp.scale.y / 2;
      return { x: sp.position.x + e[4] * h, y: sp.position.y + e[5] * h, z: sp.position.z + e[6] * h };
    }
    return null;
  };

  var LINES = {
    student: {
      // children: one set for each part of the day, at least five each, none shared between sets; short enough for two lines on a phone
      class: ['I love learning new things!', "We're doing math today!", 'Shh, I am reading.', 'Can I borrow a pencil?', 'I drew a dinosaur!', 'I know the answer!', 'My pencil broke again.'],
      specials: ['Today is specials, hooray!', 'I love this room!', 'Are we doing something fun today?', 'This is my favorite class!', 'Can we do this every day?'],
      lunch: ['Lunch is my favorite!', 'Want to trade snacks?', 'Yum, it is pizza day!', 'I am so hungry!', 'My milk is nice and cold.', 'Save me a seat!'],
      recess: ['Recess is the best!', 'Want to play tag?', 'I can swing so high!', 'Race you to the slide!', "You can't catch me!", 'I found a cool rock!'],
      arrive: ['Good morning!', 'My bus was so bumpy!', 'I hope we have art today.', 'I brought my library book.', 'I am still a little sleepy.'],
      dismiss: ['See you tomorrow!', 'Time to go home!', 'Bye, bye!', 'What a fun day!', 'Do not forget your backpack!'], hidden: ['Hi!']
    },
    Teacher: {
      // homeroom teachers: by what their own class is doing, none of them a child's line
      class: ['Good job, everyone!', 'Wonderful question!', 'Eyes on the board, friends.', 'Raise your hand, please.', 'Show me how you got that.', 'I like how hard you are working.'],
      specials: ['Walking feet, please.', 'Quiet voices in the hall.', 'Be kind to your next teacher.', 'Line up nicely, friends.', 'What did you learn today?'],
      lunch: ['Wash your hands first.', 'Try one bite of your veggies.', 'Use your lunch voices.', 'Clean up your spot, please.', 'Enjoy your lunch, friends!'],
      recess: ['Take turns on the swings!', 'Stay where I can see you.', 'Tie your shoes before you run.', 'Invite a friend to play.', 'Five more minutes soon!'],
      arrive: ['Good morning, class!', 'Hang up your backpack, please.', 'So happy you are here!', 'Put your folder in the basket.', 'Ready to learn today?'],
      dismiss: ['Have a great afternoon!', 'Check your cubby, please.', 'Read a little tonight!', 'Find your bus line, please.', 'I am proud of you today.']
    },
    'PE Coach': ['Let us get moving!', 'Great teamwork out there!', 'Water break, everyone!'],
    Librarian: ['Welcome to the library. Please use your quiet voice.', 'Looking for a good book?', 'Remember to return your books!'],
    'Music Teacher': ['Do, re, mi, fa, so, la, ti, do!', 'Can you clap this rhythm?', 'Music makes everything better.'],
    'Art Teacher': ['Be creative!', 'There are no mistakes in art.', 'Who wants to mix some colors?'],
    'STEM Teacher': ['Let us build something!', 'Science is everywhere.', 'What is your hypothesis?'],
    'Computer Teacher': ['Let us write some code today!', 'Remember to save your work.', 'Typing practice time!'],
    Counselor: ['My door is always open.', 'How are you feeling today?', 'Kindness counts.'],
    'Resource Teacher': ['We learn at our own pace.', 'You can do it!', 'Let us try that together.'],
    Parent: ['Sorry we are late!', 'Thank you for helping us.', 'Have a good day at school!'],
    Principal: ['Welcome to our school!', 'I am so proud of our students.', 'Have a wonderful day!'],
    'Assistant Principal': ['Please walk in the hallway.', 'Thanks for being kind.', 'Good morning, friends!'],
    Secretary: ['How can I help you?', 'Please sign in at the desk.', 'The office is happy to help.'],
    Nurse: ['Feeling better? Drink some water.', 'Wash those hands!', 'I have bandages with stickers.'],
    'Cafeteria Helper': ['Lunch is served!', 'Would you like some fruit?', 'Please use a napkin!'],
    Custodian: ['Keeping things sparkly clean!', 'Careful, the floor is wet!', 'Mind the wet floor.', 'This mop is my best friend.', 'Have a great day!']
  };

  // a child busy with one of these says a line about it (B.doing), else one for the part of the day.  Three each: after leaving out
  // the line this child said last and the one just heard, there is still one
  LINES.doing = {
    swing: ['Look how high I am!', 'Wheee, I am flying!', 'My toes can touch the sky!'],
    slide: ['Watch me go down the slide!', 'The slide is so fast!', 'I love climbing up here!'],
    scotch: ['I love hopscotch!', 'Do not step on the line!', 'One foot, then two feet!'],
    hoop: ['Watch me make a basket!', 'Pass me the ball!', 'So close to the hoop!'],
    kick: ['Kick it over here!', 'I kicked it really far!', 'My turn to kick!'],
    tag: ["I'm too fast to tag!", 'Run, run, run!', "You're it! Just kidding!"],
    eat: ['This is so yummy!', 'I saved my cookie for last.', 'Crunch, crunch, carrots!'],
    line: ['This line is so long!', 'I hope there is fruit.', 'I am holding my place.'],
    drink: ['I was so thirsty!', 'Cold water is the best!', 'Just a quick sip!']
  };

  // other staff keep their own lines, plus these while the children come in and go home
  LINES.shared = {
    arrive: ['Good morning! Come on in.', 'Ready for a great day?'],
    dismiss: ['Get home safe!', 'Have a nice evening!']
  };

  P.lines = LINES;          // test hook
  var heard = '';
  P.speak = function (n) {
    var pool;
    if (n.kind === 'student') pool = LINES.doing[B && B.doing(n)] || LINES.student[n.act === 'late' ? 'arrive' : n.act] || LINES.student.class;
    else if (n.role === 'Teacher') {
      var act = P.activity(n.group, clock.t);
      if (act === 'lunch' && n.sup && n.ctx === 'recess') act = 'recess';      // (on yard duty while her class eats)
      pool = LINES.Teacher[act] || LINES.Teacher.class;
    } else {
      pool = LINES[n.role] || LINES.Teacher.class;
      if (n.kind === 'staff') pool = pool.concat(LINES.shared[P.activity(0, clock.t)] || []);      // (arrival and dismissal are the same time for every group)
    }
    // never the line this person said last, nor the one the player heard last (from anybody)
    var fresh = pool.filter(function (s) { return s !== n.lastSpeech && s !== heard; });
    if (fresh.length) pool = fresh;
    var base = pool[Math.floor(Math.random() * pool.length)];
    n.talkUntil = clock.now + 3 * (clock.fast ? 5 : 1); n.lastSpeech = heard = base;
    return base;
  };
  // closest visible character within maxD that is not behind a wall (ray at chest height)
  P.nearestTo = function (x, z, maxD, level) {
    var best = null, bd = maxD; level = level || 0;
    for (var i = 0; i < npcs.length; i++) {
      var n = npcs[i]; if (n.hidden || n.cull || n === player || n.level !== level) continue;
      var dx = n.x - x, dz = n.z - z, d = Math.sqrt(dx * dx + dz * dz);
      if (d >= bd) continue;
      if (L.rayWall(x, 1.0, z, n.x, 1.0, n.z, 0, level) < 1) continue;
      bd = d; best = n;
    }
    return best;
  };

  // =============================================================== API
  P.init = function (scene) {
    clock.now = 0;
    buildRoster();
    assignSlots();
    // stem / computer labs use their chairs + standing spots for specials
    ['stem', 'computer', 'art'].forEach(function (id) { nav.spots['special:' + id] = nav.spots['seat:' + id].concat(nav.spots['floor:' + id]); });
    npcs.forEach(function (n) { n.blk = -2; n.lookBlk = -1; n.jit = rnd() * 1.2; n.jx = 0; n.jz = 0; });
    buildParents();
    // the player is the last instance
    player = makeNPC('player', 'You', 'Player'); player.s = 1.24; player.shirt = L.schoolColor; player.pants = '#2F4B7C'; player.skin = '#E0AC69';
    player.hairColor = '#2B1B10'; player.hairStyle = 0; player.pack = '#FFD23F'; player.hidden = false; player.id = 0;
    makeParts(scene); makeTags(scene);
    B = S.behavior; if (B) B.init(P.core);
    buildCarPlan();
    lateRoll();
    computeTick();
    P.snapAll(true);
  };
  // Teleport everybody to where they belong right now.  With `initial`, students
  // who would be arriving instead start at the buses so the first minutes look alive.
  P.snapAll = function (initial) {
    computeTick(); if (B) B.reset(); P.restoreCarLoads(); waitQ = 0; lateSnapPre();
    for (var i = 0; i < npcs.length; i++) {
      var n = npcs[i]; if (n === player) continue;
      n.act = ''; n.ctx = ''; n.node = -1; n.path = null; n.leaving = false; n.board = false; n.bdAt = 0; n.pend = null; n.blk = -2; n.lookBlk = -1; n.callB = 0; n.resv = null; n.carB = false; n.stranded = false;
      if (n.dest) { occ[n.dest.i] = Math.max(0, (occ[n.dest.i] || 1) - 1); n.dest = null; }
      if (initial && n.kind === 'student' && P.activity(n.group, clock.t) === 'arrive') { n.hidden = true; plan(n, false); } else plan(n, true);
    }
    lateSnapPost();
  };
  P.setTime = function (hours) { clock.t = hours * 60; P.snapAll(); };

  var camT = 0;
  var prof = P.prof = { step: 0, beh: 0, sep: 0 };      // accumulated milliseconds (read by the perf tests)
  // view options set by main.js: hideUpper = the second floor is hidden (player downstairs
  // inside); thirdPerson = hide anyone within 1.5 m of the camera so they do not block the view
  P.view = { hideUpper: false, thirdPerson: false };
  var lastArgs = null;
  var pIdx = -1, pSl = [0, 0, 0, 0];
  // the world moved the player after this frame's draw (a vehicle pushed him out of its way): write only his figure again at the new place
  P.movePlayer = function (x, z) {
    if (!player || pIdx < 0) return;
    var f = faceSlot, tu = tuftSlot, g = glassSlot, st = stripeSlot;
    player.x = x; player.z = z;
    faceSlot = pSl[0]; tuftSlot = pSl[1]; glassSlot = pSl[2]; stripeSlot = pSl[3];
    renderNPC(pIdx, player, true, camT, true);
    faceSlot = f; tuftSlot = tu; glassSlot = g; stripeSlot = st;
    if (packed) packDraw();
  };
  // ---- render-only separation (ROFF): people whose true centres are closer than ROFF_D are drawn a little apart (up to ROFF_MAX each); the true x/z never change
  // Worked out per person inside the drawAll loop (once per drawn frame), only for people within ROFF_NEAR of the camera, from the grid that separate() filled in the last step.
  // It eases toward its target (time constant ROFF_TAU) and is never read by the simulation.
  var ROFF_D = 0.34, ROFF_MAX = 0.1, ROFF_TAU = 0.08, ROFF_NEAR = 30;      // (aims a little past 0.3 m so that the easing lag still ends up at 0.3)
  P.roffOn = true;      // test hook: false = no render offsets (old drawing)
  P.roffMs = 0;         // unused (kept for the test scripts)
  var roffK = 0;
  function renderOffset(i, a, ex, ez) {
    var tx = 0, tz = 0, d, d2, dx, dz, p, b, j, gx, gz, ax, az;
    if (a === player || a.hidden || ex + ez >= ROFF_NEAR) { a.rox = 0; a.roz = 0; a.rtx = 0; a.rtz = 0; return; }
    if (P.roffOn && !a.cull && !a.scr && a.sit <= 0.5) {
      ax = ((a.x - GX0) / CELL) | 0; az = ((a.z - GZ0) / CELL) | 0;
      if (ax >= 1 && az >= 1 && ax < GW - 1 && az < GH - 1) {
        for (gx = ax - 1; gx <= ax + 1; gx++) for (gz = az - 1; gz <= az + 1; gz++) {
          for (j = gHead[gx * GH + gz]; j >= 0; j = gNext[j]) {
            if (j === i) continue;
            b = npcs[j]; if (b.level !== a.level) continue;
            dx = a.x - b.x; dz = a.z - b.z; d2 = dx * dx + dz * dz; if (d2 >= ROFF_D * ROFF_D) continue;
            if (d2 > 1e-6) { d = Math.sqrt(d2); dx /= d; dz /= d; } else { d = 0; dx = a.id < b.id ? 1 : -1; dz = 0; }
            p = (ROFF_D - d) * 0.5; if (p > ROFF_MAX) p = ROFF_MAX;
            tx += dx * p; tz += dz * p;
          }
        }
      }
    }
    if (tx !== 0 || tz !== 0) {
      d2 = tx * tx + tz * tz;
      if (d2 > ROFF_MAX * ROFF_MAX) { d = ROFF_MAX / Math.sqrt(d2); tx *= d; tz *= d; d2 = ROFF_MAX * ROFF_MAX; }
      if (d2 > 0.0001) { var r = L.resolve(a.x + tx, a.z + tz, 0.2, true, a.level); tx = r.x - a.x; tz = r.z - a.z; }      // never pushed into a wall or a fixture
    }
    a.rtx = tx; a.rtz = tz;
    if (tx === 0 && tz === 0 && a.rox === 0 && a.roz === 0) return;
    a.rox += (tx - a.rox) * roffK; a.roz += (tz - a.roz) * roffK;
    if (Math.abs(a.rox - tx) < 0.002) a.rox = tx; if (Math.abs(a.roz - tz) < 0.002) a.roz = tz;
  }
  function drawAll(dt, camera, px, pz, plevel) {
    var i;
    // matrices: limbs only near the camera
    var cx = camera.position.x, cy = camera.position.y, cz = camera.position.z, hideUp = P.view.hideUpper, tp = P.view.thirdPerson;
    var pl = plevel || 0, t0 = performance.now(), pOnStair = !!L.stairAt(px, pz);
    if (B) B.beginRender(px, pz, pl, camT);
    roffK = dt > 0 ? 1 - Math.exp(-dt / ROFF_TAU) : 0;
    faceBegin();
    var view = packed ? setView(camera) : false;
    seen = 0;
    for (i = 0; i < npcs.length; i++) {
      var q = npcs[i], ddx = q.x - cx, ddz = q.z - cz, ddy = q.y + 0.8 - cy;
      q.cull = q !== player && ((hideUp && q.level === 1 && !L.stairAt(q.x, q.z)) || (tp && ddx * ddx + ddz * ddz + ddy * ddy < 2.25));
      // full animation: within ~35 m of the camera and on the player's floor (stair towers count for both); everyone else is position-only
      if (B && q !== player && !q.hidden) B.pose(q, dt, ddx * ddx + ddz * ddz < 1225 && (q.level === pl || pOnStair || L.stairAt(q.x, q.z)));
      else if (q.hidden) q.rhOn = false;      // (not posed while hidden: an old drawn turn must not come back with them)
      if (q === player) { pIdx = i; pSl[0] = faceSlot; pSl[1] = tuftSlot; pSl[2] = glassSlot; pSl[3] = stripeSlot; }     // (where the player's face parts start, for P.movePlayer)
      renderOffset(i, q, Math.abs(ddx), Math.abs(ddz));
      if (packed && (q.inView = !view || q === player || inView(q, cx, cz)) && (!q.hidden && !q.cull)) seenList[seen++] = i;
      renderNPC(i, q, Math.abs(ddx) + Math.abs(ddz) < 80 || q === player, camT, (ddx * ddx + ddz * ddz < FACE_NEAR * FACE_NEAR && (!packed || q.inView)) || q === player);
    }
    drawCart(dt);
    faceEnd();
    itMark.visible = !!B && !player.hidden && B.playerIt();
    if (itMark.visible) { itMark.position.set(player.x, player.y + 1.2 * player.s + 0.22 + 0.06 * Math.sin(camT * 5), player.z); itMark.rotation.y = camT * 2; }
    if (packed) packDraw();
    P.renderMs = performance.now() - t0;
  }
  P.update = function (dt, camera, px, pz, plevel) {
    if (!player) return;
    // fast time is an exact time-lapse: the same simulation, five steps per frame
    var steps = clock.fast ? 5 : 1, i, k;
    for (var s = 0; s < steps; s++) {
      clock.now += dt; clock.t += dt * clock.minPerSec;
      if (P.stepHook) P.stepHook(dt);                 // (the swings: see world.js swingStep)
      if (clock.t >= T.RESET) { clock.t = T.MORNING_RESTART; lateRoll(); P.snapAll(); }
      computeTick();
      routeBudget = ROUTE_BUDGET;
      lateTick();
      var q0 = performance.now();
      for (i = 0; i < npcs.length; i++) { var n = npcs[i]; if (n === player) continue; plan(n, false); stepNPC(n, dt); }
      var q1 = performance.now();
      if (B) B.update(dt);
      var q2 = performance.now();
      separate(dt);
      for (i = 0; i < npcs.length; i++) {
        n = npcs[i]; if (n === player) continue;
        if (n.hidden) { n.gw = 0; n.vel = 0; n.gx = n.x; n.gz = n.z; continue; }
        var gd = Math.hypot(n.x - n.gx, n.z - n.gz); n.gx = n.x; n.gz = n.z;
        if (dt > 0) { var gs = gd / dt; if (gs <= 9) n.vel += (gs - n.vel) * Math.min(1, dt * 12); }
        if (n.moving) gait(n, n.vel, dt);
        n.gw += ((n.moving ? 1 : 0) - n.gw) * Math.min(1, dt * 10);
        if (n.gw < 0.005) n.gw = 0; else if (n.gw > 0.995) n.gw = 1;
      }
      var q3 = performance.now(); prof.step += q1 - q0; prof.beh += q2 - q1; prof.sep += q3 - q2;
    }
    if (B && B.loose) B.loose(dt * steps, px, pz, plevel || 0);
    camT += dt;
    lastArgs = [camera, px, pz, plevel];
    if (P.afterSteps) P.afterSteps();      // (the player on a swing or the slide: see player.js rideSync)
    drawAll(dt, camera, px, pz, plevel);
    for (k = 0; k < ALL_KEYS.length; k++) if (!packed || !(ALL_KEYS[k] in PACK_PER)) parts[ALL_KEYS[k]].instanceMatrix.needsUpdate = true;
    updateTags(px, pz, plevel || 0);
  };
  // timing aid: re-runs the pose update (B.pose) and the matrix writing (no simulation, camT untouched, dt = 0) and returns the average ms per run
  P.bench = function (reps) {
    if (!lastArgs || !player) return 0;
    var keep = P.renderMs, t = performance.now(), r = reps || 100;
    benching = true;
    for (var j = 0; j < r; j++) drawAll(0, lastArgs[0], lastArgs[1], lastArgs[2], lastArgs[3]);
    benching = false;
    var ms = (performance.now() - t) / r; P.renderMs = keep; return ms;
  };
  // how many visible characters were skipped (not rewritten) in the last real frame
  P.skipStats = function () { var sk = 0, tot = 0; for (var i = 0; i < npcs.length; i++) { var n = npcs[i]; if (n.hidden || n.cull) continue; tot++; if (n.wr === false) sk++; } return { skipped: sk, total: tot }; };
  // test hook: forces one full rewrite with the same inputs and compares it with what the skipping left in the buffers; diff must be 0
  P.verifySkip = function () {
    if (!lastArgs || !player) return null;
    var st = P.skipStats(), keys = [], old = {}, k, j, diff = 0, first = null, keepNS = P.noSkip, keepMs = P.renderMs;
    for (k = 0; k < ALL_KEYS.length; k++) { var key = ALL_KEYS[k]; if (key === 'ball' || FACE_KEYS.indexOf(key) >= 0) continue; keys.push(key); old[key] = new Float32Array(parts[key].instanceMatrix.array); }
    P.noSkip = true; benching = false; drawAll(0, lastArgs[0], lastArgs[1], lastArgs[2], lastArgs[3]); P.noSkip = keepNS; P.renderMs = keepMs; sig.fill(NaN);
    for (k = 0; k < keys.length; k++) {
      var a = old[keys[k]], b = parts[keys[k]].instanceMatrix.array, per = (keys[k] === 'eyes' || keys[k] === 'shin' || keys[k] === 'forearm') ? 32 : 16;
      for (j = 0; j < a.length; j++) if (a[j] !== b[j]) { diff++; if (!first) first = keys[k] + ' char ' + Math.floor(j / per); }
    }
    for (k = 0; k < ALL_KEYS.length; k++) parts[ALL_KEYS[k]].instanceMatrix.needsUpdate = true;
    return { diff: diff, first: first, skipped: st.skipped, total: npcs.length };
  };
  // stats for the debug handle
  P.visibleCount = function () { var c = 0; for (var i = 0; i < npcs.length; i++) if (!npcs[i].hidden && npcs[i] !== player) c++; return c; };
  // characters actually drawn on a given level (for tests)
  P.drawnOnLevel = function (lv) { var c = 0; for (var i = 0; i < npcs.length; i++) { var n = npcs[i]; if (!n.hidden && !n.cull && n !== player && n.level === lv) c++; } return c; };
  // people on campus: everybody but the player and the parents who are not here right now (they are hidden except during a late visit)
  P.count = function () { var c = 0; for (var i = 0; i < npcs.length; i++) if (npcs[i] !== player && !(npcs[i].kind === 'parent' && npcs[i].hidden)) c++; return c; };
  P.LINE_SPD = LINE_SPD;
  P.parts = function () { return parts; };
  P.lookStats = function () {
    var r = { glasses: { adults: 0, students: 0 }, caps: { students: 0, staff: 0 }, stripes: 0 };
    npcs.forEach(function (n) {
      if (n.gl) { if (n.kind === 'student') r.glasses.students++; else r.glasses.adults++; }
      if (n.cap >= 0) { if (n.kind === 'student') r.caps.students++; else r.caps.staff++; }
      if (n.stripe) r.stripes++;
    });
    return r;
  };
  // internals shared with behavior.js
  P.core = { npcs: npcs, nav: nav, clock: clock, goTo: goTo, placeAt: placeAt, setDest: setDest, pickSpot: pickSpot, rnd: function () { return rnd(); }, unstack: unstack, STUDENT_SPD: STUDENT_SPD, STAFF_SPD: STAFF_SPD };
  P.player = function () { return player; };
})();
