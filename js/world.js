/*
 * world.js - procedural scenery: ground, roads, outdoors, sky, scene lights.
 *
 * Rendering strategy (keeps draw calls low):
 *   - Every static thing is baked into merged BufferGeometries with vertex
 *     colours.  A `Layer` splits geometry into spatial chunks (50 m cells) so
 *     frustum culling and the shadow camera can skip far-away chunks.
 *   - Repeated small things (desks, chairs, ...) use InstancedMesh (interior.js).
 *   - One material style everywhere: MeshToonMaterial with a 4-step gradient.
 *
 * The utilities are exported as CAMPUS.world.util for interior.js.
 */
(function () {
  'use strict';
  if (!window.THREE) return;     // engine failed to load: main.js shows a message
  var S = window.CAMPUS, L = S.layout, THREE = window.THREE;
  var W = S.world = {};
  var U = W.util = {};
  W.sunDir = new THREE.Vector3(0.45, 0.8, 0.38).normalize();

  // ------------------------------------------------------------------ colour
  var colorCache = {};
  function C(hex) { // sRGB hex -> linear Color (vertex colours are not converted by three r128)
    var c = colorCache[hex];
    if (!c) { c = new THREE.Color(hex); c.convertSRGBToLinear(); colorCache[hex] = c; }
    return c;
  }
  U.C = C;

  // ------------------------------------------------------------------- batch
  function Batch() { this.p = []; this.n = []; this.c = []; this.i = []; this.w = []; this.hasW = false; this.v = 0; }
  U.sway = 0;   // wind-sway weight stored per vertex by Batch.geo / Batch.tri (0 = rigid, 1 = canopy)
  var _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
  // add an indexed geometry transformed by matrix m, one flat colour
  Batch.prototype.geo = function (g, m, col) {
    var pos = g.attributes.position, nor = g.attributes.normal, idx = g.index, base = this.v, i;
    _nm.getNormalMatrix(m);
    for (i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(m); this.p.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize(); this.n.push(_n.x, _n.y, _n.z);
      this.c.push(col.r, col.g, col.b); this.w.push(U.sway);
    }
    if (U.sway) this.hasW = true;
    for (i = 0; i < idx.count; i++) this.i.push(base + idx.getX(i));
    this.v += pos.count;
  };
  // flat triangle; `hint` (optional [x,y,z]) = desired facing direction
  Batch.prototype.tri = function (a, b, c, col, hint) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { var t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    for (var k = 0; k < 3; k++) { this.c.push(col.r, col.g, col.b); this.w.push(U.sway); }
    if (U.sway) this.hasW = true;
    this.i.push(this.v, this.v + 1, this.v + 2); this.v += 3;
  };

  // Layer = spatial hash of batches (50 m cells)
  function Layer(cell) { this.cell = cell || 50; this.chunks = {}; }
  Layer.prototype.at = function (x, z) {
    var k = Math.floor(x / this.cell + 0.5) + ',' + Math.floor(z / this.cell + 0.5);   // cells centred on the origin: a huge cell is really one chunk
    return this.chunks[k] || (this.chunks[k] = new Batch());
  };
  Layer.prototype.build = function (material, cast, receive, group) {
    var out = [];
    for (var k in this.chunks) {
      var b = this.chunks[k]; if (!b.v) continue;
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.p), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b.n), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.c), 3));
      if (b.hasW) g.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(b.w), 1));   // only chunks that hold swaying canopy
      g.setIndex(new THREE.BufferAttribute(b.v > 65000 ? new Uint32Array(b.i) : new Uint16Array(b.i), 1));
      g.computeBoundingSphere();
      var m = new THREE.Mesh(g, material);
      m.castShadow = !!cast; m.receiveShadow = !!receive; m.matrixAutoUpdate = false; m.updateMatrix();
      if (group) group.add(m);
      out.push(m);
    }
    return out;
  };
  U.Layer = Layer;

  // ------------------------------------------------------------- primitives
  var geoCache = {};
  function G(key, make) { return geoCache[key] || (geoCache[key] = make()); }
  var unitBox = function () { return G('box', function () { return new THREE.BoxGeometry(1, 1, 1); }); };
  var _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function prim(ly, geo, x, y, z, sx, sy, sz, col, P, rx, ry, rz) {
    _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e);
    _p.set(x, y, z); _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s);
    if (P) _m.premultiply(P);
    // which layer?  A piece is either wholly cut-able (solid) or wholly never-cut (low):
    // U.force decides for multi-part furniture, otherwise the top of this primitive does.
    if (W.ctx && ly === W.ctx.solid) {
      if (U.force) { if (U.force === 'low') ly = W.ctx.low; }
      else if (U.lowSplit) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        if (_m.elements[13] + geo.boundingBox.max.y * Math.abs(_m.elements[5]) <= 0.95) ly = W.ctx.low;
      }
    }
    _m.elements[13] += U.yOff;
    var wx = _m.elements[12], wz = _m.elements[14];
    ly.at(wx, wz).geo(geo, _m, typeof col === 'string' ? C(col) : col);
  }
  // box centred at (x,y,z), size sx,sy,sz, optional yaw ry (about its own centre) and parent frame P
  function box(ly, x, y, z, sx, sy, sz, col, ry, P) { prim(ly, unitBox(), x, y, z, sx, sy, sz, col, P, 0, ry || 0, 0); }
  // box from y0 up to y1 on an x/z rectangle
  function boxR(ly, x0, z0, x1, z1, y0, y1, col) { box(ly, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col); }
  function cyl(ly, x, y, z, rt, rb, h, col, seg, P, rx, ry, rz) {
    var s = seg || 10;
    prim(ly, G('cyl' + rt / rb + '_' + s, function () { return new THREE.CylinderGeometry(rt / rb, 1, 1, s); }), x, y, z, rb, h, rb, col, P, rx, ry, rz);
  }
  function sph(ly, x, y, z, rx, ry, rz, col, P, seg, rows) {
    var s = seg || 8, r = rows || Math.max(4, s - 2);
    prim(ly, G('sph' + s + 'x' + r, function () { return new THREE.SphereGeometry(1, s, r); }), x, y, z, rx, ry, rz, col, P);
  }
  function torus(ly, x, y, z, R, r, col, P, rx, ry, rz) {
    prim(ly, G('tor', function () { return new THREE.TorusGeometry(1, 0.08, 6, 14); }), x, y, z, R, R, R, col, P, rx, ry, rz);
  }
  function yaw(x, z, ry) { var m = new THREE.Matrix4().makeRotationY(ry || 0); m.setPosition(x, 0, z); return m; }
  U.boxGeo = unitBox; U.box = box; U.boxR = boxR; U.cyl = cyl; U.sph = sph; U.prim = prim; U.torus = torus; U.yaw = yaw;

  // flat horizontal shapes (normal +Y)
  var UP = [0, 1, 0];
  function flat(ly, x0, z0, x1, z1, y, col) {
    y += U.yOff;
    var b = ly.at((x0 + x1) / 2, (z0 + z1) / 2); col = typeof col === 'string' ? C(col) : col;
    b.tri([x0, y, z0], [x1, y, z0], [x1, y, z1], col, UP); b.tri([x0, y, z0], [x1, y, z1], [x0, y, z1], col, UP);
  }
  function poly(ly, pts, y, col) { // simple polygon (ear-clipped)
    y += U.yOff;
    col = typeof col === 'string' ? C(col) : col;
    var v = pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    if (v.length > 1 && v[0].equals(v[v.length - 1])) v.pop();
    var tris = THREE.ShapeUtils.triangulateShape(v, []);
    tris.forEach(function (t) {
      var a = v[t[0]], b = v[t[1]], c = v[t[2]];
      ly.at((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3).tri([a.x, y, a.y], [b.x, y, b.y], [c.x, y, c.y], col, UP);
    });
  }
  function fan(ly, cx, cz, pts, y, col) { // convex shape as a fan
    y += U.yOff;
    col = typeof col === 'string' ? C(col) : col;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      ly.at(cx, cz).tri([cx, y, cz], [a[0], y, a[1]], [b[0], y, b[1]], col, UP);
    }
  }
  function strip(ly, outer, inner, y, col) { // quads between two point loops of equal length
    y += U.yOff;
    col = typeof col === 'string' ? C(col) : col;
    for (var i = 0; i < outer.length; i++) {
      var j = (i + 1) % outer.length, o0 = outer[i], o1 = outer[j], i0 = inner[i], i1 = inner[j];
      var b = ly.at((o0[0] + i0[0]) / 2, (o0[1] + i0[1]) / 2);
      b.tri([o0[0], y, o0[1]], [o1[0], y, o1[1]], [i1[0], y, i1[1]], col, UP);
      b.tri([o0[0], y, o0[1]], [i1[0], y, i1[1]], [i0[0], y, i0[1]], col, UP);
    }
  }
  function circlePts(cx, cz, r, n) { var a = []; for (var i = 0; i < n; i++) { var t = i / n * Math.PI * 2; a.push([cx + Math.cos(t) * r, cz + Math.sin(t) * r]); } return a; }
  function disk(ly, cx, cz, r, y, col, n) { fan(ly, cx, cz, circlePts(cx, cz, r, n || 20), y, col); }
  function ring(ly, cx, cz, rIn, rOut, y, col, n) { strip(ly, circlePts(cx, cz, rOut, n || 28), circlePts(cx, cz, rIn, n || 28), y, col); }
  function outline(ly, x0, z0, x1, z1, y, t, col) { // rectangle outline of line width t
    flat(ly, x0, z0, x1, z0 + t, y, col); flat(ly, x0, z1 - t, x1, z1, y, col);
    flat(ly, x0, z0 + t, x0 + t, z1 - t, y, col); flat(ly, x1 - t, z0 + t, x1, z1 - t, y, col);
  }
  function stadium(cx, cz, r, half, n) { // convex oval: straight sides along Z
    var pts = [], i, t;
    for (i = 0; i <= n; i++) { t = i / n * Math.PI; pts.push([cx + Math.cos(t) * r, cz + half + Math.sin(t) * r]); }
    for (i = 0; i <= n; i++) { t = Math.PI + i / n * Math.PI; pts.push([cx + Math.cos(t) * r, cz - half + Math.sin(t) * r]); }
    return pts;
  }
  U.flat = flat; U.poly = poly; U.fan = fan; U.strip = strip; U.disk = disk; U.ring = ring; U.outline = outline; U.circlePts = circlePts;

  // ---------------------------------------------------------------- canvases
  function canvasTex(w, h, draw) {
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    draw(cv.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
  }
  function fitText(ctx, text, maxW, size, weight) {
    ctx.font = (weight || '800') + ' ' + size + 'px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
    while (ctx.measureText(text).width > maxW && size > 8) { size -= 2; ctx.font = (weight || '800') + ' ' + size + 'px "Trebuchet MS", "Segoe UI", system-ui, sans-serif'; }
    return size;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  U.canvasTex = canvasTex; U.fitText = fitText; U.roundRect = roundRect;

  // ---------------------------------------------------------------- materials
  var gradient = new THREE.DataTexture(new Uint8Array([110, 175, 228, 255]), 4, 1, THREE.LuminanceFormat);
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter; gradient.generateMipmaps = false; gradient.needsUpdate = true;
  var matSolid = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient });
  var matGlass = new THREE.MeshToonMaterial({ color: C('#BFE6FF'), gradientMap: gradient, transparent: true, opacity: 0.42, depthWrite: false });
  // unpatched twin of matSolid for things that must never be cut away (ground, floors, low furniture)
  var matPlain = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient });
  U.matSolid = matSolid; U.matGlass = matGlass; U.matPlain = matPlain; U.gradient = gradient;
  W.matInstanced = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient });

  // ------------------------------------------------------------- cutaway
  // The third-person camera keeps a fixed distance, so anything solid between the
  // camera and the player is made see-through instead: fragments inside a cone
  // around the segment camera -> player head are discarded (dithered rim).  One
  // shared patch + shared uniforms; main.js updates the uniforms every frame.
  // Not applied to ground / floors / low furniture / sky / characters, and depth
  // (shadow) materials are untouched so cut walls still cast shadows.
  var cut = W.cut = { uCutCam: { value: new THREE.Vector3() }, uCutTarget: { value: new THREE.Vector3(0, 1.3, 0) }, uCutOn: { value: 0 }, uCutMinY: { value: 0.12 }, uWind: { value: 0 } };
  // tree-canopy sway (vertex part), shared by the cut patch and the far-away twin below; `transformed` is already in world space for merged chunks
  var swayDecl = '\nattribute float sway;\nuniform float uWind;';
  var swayCode = [
    'if ( sway > 0.0 ) {',     // slow sideways sway, more at the top, phase from world x/z so trees are out of step
    '  float swH = clamp( ( transformed.y - 2.2 ) / 2.8, 0.0, 1.0 );',
    '  float swA = sway * ( 0.05 + 0.10 * swH );',
    '  float swP = transformed.x * 0.071 + transformed.z * 0.093;',
    '  transformed.x += swA * sin( uWind * 1.3 + swP );',
    '  transformed.z += swA * sin( uWind * 1.1 + swP * 1.3 + 1.7 );',
    '}'].join('\n');
  function cutCompile(shader) {
    shader.uniforms.uCutCam = cut.uCutCam; shader.uniforms.uCutTarget = cut.uCutTarget; shader.uniforms.uCutOn = cut.uCutOn; shader.uniforms.uCutMinY = cut.uCutMinY; shader.uniforms.uWind = cut.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutWorld;' + swayDecl)
      .replace('#include <project_vertex>', [
        swayCode,
        '#include <project_vertex>',
        'vec4 cutW = vec4( transformed, 1.0 );',
        '#ifdef USE_INSTANCING',
        '  cutW = instanceMatrix * cutW;',
        '#endif',
        'vCutWorld = ( modelMatrix * cutW ).xyz;'].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutWorld;\nuniform vec3 uCutCam;\nuniform vec3 uCutTarget;\nuniform float uCutOn;\nuniform float uCutMinY;')
      .replace('#include <clipping_planes_fragment>', [
        '#include <clipping_planes_fragment>',
        'if ( uCutOn > 0.5 && vCutWorld.y > uCutMinY ) {',      // floor guard: the floor the player stands on is never cut
        '  vec3 cutAB = uCutTarget - uCutCam;',
        '  float cutT = dot( vCutWorld - uCutCam, cutAB ) / dot( cutAB, cutAB );',
        '  if ( cutT > -0.05 && cutT < 1.0 ) {',                       // only things nearer the camera than the player
        '    float cutD = length( vCutWorld - ( uCutCam + cutAB * cutT ) );',
        '    float cutIn = ( mix( 1.0, 2.6, cutT ) - cutD ) / 0.5;',   // 0 at the rim .. 1 half a metre inside
        '    if ( cutIn > 0.0 ) {',
        '      float cutN = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );',   // stable screen-door pattern
        '      if ( cutIn > cutN ) discard;',
        '    }',
        '  }',
        '}'].join('\n'));
  }
  function cutKey() { return 'campus-cut'; }
  // far-away twin of matSolid for tree chunks (the cut patch is only on while a chunk is near the line of sight): sway only, no cutaway
  var matSway = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient });
  matSway.onBeforeCompile = function (shader) {
    shader.uniforms.uWind = cut.uWind;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>' + swayDecl).replace('#include <project_vertex>', swayCode + '\n#include <project_vertex>');
  };
  matSway.customProgramCacheKey = function () { return 'campus-sway'; };
  U.cutPatch = function (m) { m.onBeforeCompile = cutCompile; m.customProgramCacheKey = cutKey; return m; };
  U.cutPatch(matSolid); U.cutPatch(matGlass);
  // The low roofs dissolve (dithered, same screen-door pattern) when they switch on or off instead of popping.
  // uRoofFade: 1 = solid .. 0 = gone; only the roof materials below carry it.
  var roofFade = W.roofFade = { uRoofFade: { value: 1 } };
  function fadeCompile(shader, fade) {
    shader.uniforms.uRoofFade = fade.uRoofFade;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRoofFade;')
      .replace('#include <clipping_planes_fragment>', [
        '#include <clipping_planes_fragment>',
        'if ( uRoofFade < 0.999 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) >= uRoofFade ) discard;'].join('\n'));
  }
  // fade = the uniform object this material reads (roofs, second floor and the upper roof each have their own; the program is shared through the cache key)
  function roofPatch(m, cutOn, fade) {
    fade = fade || roofFade;
    m.onBeforeCompile = function (shader) { if (cutOn) cutCompile(shader); fadeCompile(shader, fade); };
    m.customProgramCacheKey = function () { return cutOn ? 'campus-roof-cut' : 'campus-roof'; };
    return m;
  }
  U.roofPatch = function (m) { return roofPatch(m, true); };
  // twins of matSolid / matPlain for the roof meshes: [near the line of sight, far]
  var roofMats = [U.roofPatch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient })), roofPatch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient }), false)];
  // one step of a 0.4 s fade towards shown (1) / hidden (0); snap = jump straight there
  function stepFade(fade, shown, dt, snap) {
    var f = fade.uRoofFade.value, t = shown ? 1 : 0, k = dt / 0.4;
    f = snap ? t : f + Math.max(-k, Math.min(k, t - f));
    fade.uRoofFade.value = f; return f;
  }
  // shown / hidden target for the low roofs; snap = jump straight there (teleport, first frame)
  W.fadeRoof = function (shown, dt, snap) { W.roofGroup.visible = stepFade(roofFade, shown, dt, snap) > 0.001; };
  // The second floor and the roof of the two-storey block dissolve the same way, each with its own uniform and twin materials
  // (twins of matSolid / matPlainCut / matInstancedCut / matGlass that also carry the fade; same program cache keys as the roofs).
  var upFade = W.upFade = { uRoofFade: { value: 1 } }, upRoofFade = W.upRoofFade = { uRoofFade: { value: 1 } };
  function twinMats(fade) { return [roofPatch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient }), true, fade), roofPatch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient }), false, fade)]; }
  var upMats = twinMats(upFade), upRoofMats = twinMats(upRoofFade);
  var upInstCut = roofPatch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient }), true, upFade);
  var upGlass = roofPatch(new THREE.MeshToonMaterial({ color: C('#BFE6FF'), gradientMap: gradient, transparent: true, opacity: 0.42, depthWrite: false }), true, upFade);
  var upHard = W.upHard = [];              // upper extras with their own material (door signs, clock hands): cannot dissolve, shown while the fade is above 0.5
  W.fadeUpper = function (shown, dt, snap) {
    var f = stepFade(upFade, shown, dt, snap), on = f > 0.5, i;
    W.upperGroup.visible = f > 0.001;
    for (i = 0; i < upHard.length; i++) if (upHard[i].visible !== on) upHard[i].visible = on;
    return f;
  };
  W.fadeRoofUp = function (shown, dt, snap) { W.roofUpGroup.visible = stepFade(upRoofFade, shown, dt, snap) > 0.001; };
  // The second floor's own floor and low furniture must be cut-able while the player is NOT
  // upstairs (the camera may sit inside an upper room looking down at a player outside), and
  // never cut while the player is upstairs: floors use the patched twin + the uCutMinY guard,
  // upper low furniture / desks swap between patched and plain materials (see updateCutMaterials).
  var matPlainCut = U.cutPatch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient }));
  W.matInstancedCut = U.cutPatch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient }));
  // interior.js switches this on while it places furniture: pieces whose top is below
  // 0.95 m go to the un-cut `low` layer so tables/desks never vanish around the player
  U.lowSplit = false;
  U.force = null;              // 'solid' | 'low': layer for every primitive of the piece being built
  U.piece = function (layer, fn) { var old = U.force; U.force = layer; fn(); U.force = old; };
  // second floor: U.setFloor(1) redirects the layers to the upper-floor set and lifts everything by one storey
  U.yOff = 0;
  // set 0: ground floor + outdoors, 1: second floor, 2: ground-floor room contents that sit under
  // the second floor's slab (same height as set 0, but hidden while they cannot be seen)
  U.setIdx = 0;
  U.setFloor = function (idx) {
    var c = W.ctx, q = c.sets[idx], lv = idx === 1 ? 1 : 0;
    c.solid = q.solid; c.ground = q.ground; c.glass = q.glass; c.low = q.low; U.yOff = lv * L.FLOOR_H; L.curLevel = lv; U.setIdx = idx;
  };

  // ------------------------------------------------------------ small props
  // Cartoon car (nose toward +X in its own frame), baked into a layer.
  function carBody(ly, x, z, ry, color) {
    var P = yaw(x, z, ry);
    box(ly, 0, 0.66, 0, 4.2, 0.6, 1.8, color, 0, P);
    box(ly, 0, 0.36, 0, 4.1, 0.28, 1.7, '#2B2F3A', 0, P);
    sph(ly, -0.2, 1.12, 0, 1.2, 0.55, 0.84, color, P, 8);
    sph(ly, -0.2, 1.18, 0, 1.0, 0.42, 0.86, '#BFE6FF', P, 8);
    box(ly, 2.1, 0.74, 0.55, 0.12, 0.2, 0.3, '#FFF3A8', 0, P); box(ly, 2.1, 0.74, -0.55, 0.12, 0.2, 0.3, '#FFF3A8', 0, P);
    box(ly, -2.1, 0.74, 0.6, 0.1, 0.18, 0.28, '#E03030', 0, P); box(ly, -2.1, 0.74, -0.6, 0.1, 0.18, 0.28, '#E03030', 0, P);
    [[1.35, 0.9], [1.35, -0.9], [-1.35, 0.9], [-1.35, -0.9]].forEach(function (w) {
      prim(ly, G('wheel', function () { return new THREE.CylinderGeometry(1, 1, 1, 10); }), w[0], 0.36, w[1], 0.36, 0.28, 0.36, '#23262E', P, Math.PI / 2, 0, 0);
      prim(ly, G('wheel', function () { return new THREE.CylinderGeometry(1, 1, 1, 10); }), w[0], 0.36, w[1] + Math.sign(w[1]) * 0.1, 0.18, 0.1, 0.18, '#C9CED6', P, Math.PI / 2, 0, 0);
    });
  }
  U.car = carBody;

  function bus(ly, b) {
    var P = yaw(b.x, b.z, 0), Y = '#F8C61E';
    box(ly, 0, 1.6, 0, 9.4, 2.4, 2.6, Y, 0, P);                 // body
    box(ly, 5.0, 1.0, 0, 1.6, 1.2, 2.4, Y, 0, P);                // hood
    box(ly, 0, 0.55, 0, 10.4, 0.5, 2.5, '#2B2F3A', 0, P);        // chassis
    box(ly, 0, 2.95, 0, 9.0, 0.3, 2.4, '#F2BA14', 0, P);         // roof cap
    box(ly, 0, 1.25, 0, 9.5, 0.14, 2.65, '#1E1E24', 0, P);       // black stripe
    for (var i = -4; i <= 3; i++) {                              // windows both sides
      box(ly, i * 1.12 - 0.2, 2.15, 1.31, 0.9, 0.8, 0.06, '#7FB8E6', 0, P);
      box(ly, i * 1.12 - 0.2, 2.15, -1.31, 0.9, 0.8, 0.06, '#7FB8E6', 0, P);
    }
    box(ly, 3.8, 1.75, -1.31, 1.0, 1.7, 0.08, '#BFE6FF', 0, P);  // door (school side, -Z)
    box(ly, 4.5, 2.15, 0, 0.06, 0.9, 2.3, '#7FB8E6', 0, P);      // windshield
    box(ly, 5.85, 1.05, 0.8, 0.1, 0.25, 0.4, '#FFF3A8', 0, P); box(ly, 5.85, 1.05, -0.8, 0.1, 0.25, 0.4, '#FFF3A8', 0, P);
    box(ly, -4.75, 1.0, 0, 0.1, 0.3, 2.0, '#E03030', 0, P);
    box(ly, 3.4, 1.6, -1.6, 0.08, 0.7, 0.7, '#E03030', 0, P);    // folded stop sign
    [[3.4, 1.28], [3.4, -1.28], [-3.1, 1.28], [-3.1, -1.28]].forEach(function (w) {
      prim(ly, G('wheel', function () { return new THREE.CylinderGeometry(1, 1, 1, 10); }), w[0], 0.55, w[1], 0.55, 0.4, 0.55, '#23262E', P, Math.PI / 2, 0, 0);
      prim(ly, G('wheel', function () { return new THREE.CylinderGeometry(1, 1, 1, 10); }), w[0], 0.55, w[1] + Math.sign(w[1]) * 0.12, 0.28, 0.12, 0.28, '#C9CED6', P, Math.PI / 2, 0, 0);
    });
  }

  // ------------------------------------------------------------------ build
  W.build = function (scene) {
    // layer sets: [0] ground floor + outdoors, [1] second floor (hidden while the player is downstairs inside)
    var sets = [{ solid: new Layer(50), ground: new Layer(90), glass: new Layer(60), low: new Layer(1000) },
                { solid: new Layer(1000), ground: new Layer(1000), glass: new Layer(1000), low: new Layer(1000) },    // upper floor: one chunk each
                { solid: new Layer(1000), ground: new Layer(1000), glass: new Layer(1000), low: new Layer(1000) }];   // contents of the ground wings (under the slab)
    var solid = sets[0].solid, ground = sets[0].ground;
    var ctx = { sets: sets, roof: new Layer(1000), roofUp: new Layer(1000), stair: new Layer(1000), dyn: [], groups: {}, extra: [], extraUp: [], extraUnder: [] };
    W.ctx = ctx; U.setFloor(0);
    var site = S.site;

    // ---------- base grass, school lawn, sidewalks, roads (flat layers) ----------
    flat(ground, -1200, -1200, 1200, 1200, 0, '#86CE62');
    poly(ground, site.grounds, 0.03, '#9BE070');
    buildRoads(ground);
    buildPaths(ground);

    // ---------- building, interiors ----------
    S.interior.build(ctx);
    U.setFloor(0);

    // ---------- outdoor areas ----------
    buildCourtyard(ctx);
    buildPlayground(ctx);
    buildField(ground, solid);
    buildCourt(ctx);
    buildGarden(ctx);
    buildPavilion(ctx);
    buildParking(ctx);
    buildFront(ctx);
    buildTrees(solid);
    buildFence(solid);
    buildHouses(solid);
    L.fixNarrowGaps();                       // close sub-0.7 m pockets between colliders

    // ---------- turn layers into meshes ----------
    var cutMeshes = W.cutMeshes = [];        // solid chunks: patched material only near the line of sight
    var upSwap = W.upSwap = [];              // upper low furniture + upper desks/chairs
    function group(q, extra, upper) {
      var g = new THREE.Group(), inner = g;
      // upper floor: its furniture, desks and door signs live in a sub-group that is hidden
      // when nobody could see it (player outside, camera away from the building)
      if (upper) { inner = W.upperInterior = new THREE.Group(); g.add(inner); }
      q.ground.build(upper ? upMats[0] : matPlain, false, true, g);
      q.low.build(upper ? upMats[0] : matPlain, true, true, inner).forEach(function (m) { if (upper) upSwap.push(m); });
      if (upper) extra.forEach(function (m) { if (m.isInstancedMesh && !m.userData.keepMat) { m.material = upInstCut; upSwap.push(m); } else upHard.push(m); });
      q.solid.build(upper ? upMats[0] : matSolid, true, true, g).forEach(function (m) { if (upper) m.userData.mats = upMats; else if (m.geometry.attributes.sway) m.userData.mats = [matSolid, matSway]; cutMeshes.push(m); });
      q.glass.build(upper ? upGlass : matGlass, false, false, g).forEach(function (m) { m.renderOrder = 5; });
      extra.forEach(function (m) { inner.add(m); });
      scene.add(g); return g;
    }
    W.groundGroup = group(sets[0], ctx.extra);
    W.upperGroup = group(sets[1], ctx.extraUp, true);
    W.underGroup = group(sets[2], ctx.extraUnder);
    // stair flights: always cut-able; the floor guard (uCutMinY) keeps the step under the player's feet
    ctx.stair.build(matPlainCut, true, true, W.groundGroup);
    W.roofGroup = new THREE.Group();          // single-storey roofs (front row, gym, hallway ends)
    ctx.roof.build(roofMats[0], true, true, W.roofGroup).forEach(function (m) { m.userData.mats = roofMats; cutMeshes.push(m); });
    S.interior.finishRoof(ctx, W.roofGroup);
    W.roofUpGroup = new THREE.Group();        // roof of the two-storey block
    ctx.roofUp.build(upRoofMats[0], true, true, W.roofUpGroup).forEach(function (m) { m.userData.mats = upRoofMats; cutMeshes.push(m); });
    scene.add(W.roofGroup); scene.add(W.roofUpGroup);

    buildFlag(scene);
    buildSky(scene);
    buildBirds(scene);
    buildMovingCars(scene);
    buildBuses(scene);
    buildParentCars(scene);
    return W;
  };

  // Early-z friendliness: only solid chunks near the camera -> head segment keep the
  // material with the cutaway `discard`; all others use its unpatched twin (same program
  // as the ground).  Called once per frame by main.js.
  var _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  // playerY: height of the player's feet; onStairs: in a stair tower; playerUp: standing on the upper floor
  W.updateCutMaterials = function (playerY, onStairs, playerUp) {
    var on = cut.uCutOn.value > 0.5, list = W.cutMeshes, i;
    // floor guard follows the feet: nothing at or below the surface the player stands on is cut
    // (on a flight the guard clears one riser, so the step underfoot stays and higher steps are cut)
    cut.uCutMinY.value = playerY + (onStairs ? 0.32 : 0.12);
    for (i = 0; i < W.upSwap.length; i++) {
      var u = W.upSwap[i], wm = u.isInstancedMesh ? (playerUp ? W.matInstanced : upInstCut) : (playerUp ? matPlain : upMats[0]);
      if (u.material !== wm) u.material = wm;
    }
    _a.copy(cut.uCutCam.value); _b.copy(cut.uCutTarget.value).sub(_a); var l2 = _b.lengthSq() || 1;
    for (i = 0; i < list.length; i++) {
      var m = list[i], near = false;
      if (on) {
        var bs = m.geometry.boundingSphere; _c.copy(bs.center).sub(_a); if (m.userData.moves) _c.add(m.position);
        var t = _c.dot(_b) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        near = _c.addScaledVector(_b, -t).length() < 3.1 + bs.radius;
      }
      var want = m.userData.mats ? m.userData.mats[near ? 0 : 1] : near ? matSolid : matPlain;
      if (m.material !== want) m.material = want;
    }
  };

  // ---------------------------------------------------------------- courtyard
  function buildCourtyard(ctx) {
    var g = ctx.ground, ly = ctx.solid, z = L.zones.courtyard, F = L.F;
    flat(g, 8.15, z.z0, 56, 7.85, 0.05, '#E4DCCB');
    for (var x = 12; x < 56; x += 8) flat(g, x, z.z0, x + 0.15, 7.85, 0.055, '#D2C8B2');
    for (var zz = -24; zz < 8; zz += 8) flat(g, 8.15, zz, 56, zz + 0.15, 0.055, '#D2C8B2');
    flat(g, 36.4, -28, 39.6, 7.85, 0.06, '#EFEAE0');                    // walk from the hallway door to the back
    F.planters.forEach(function (p, i) {
      U.piece('solid', function () {
        box(ly, p.x, 0.3, p.z, 3.2, 0.6, 3.2, '#B5654A'); box(ly, p.x, 0.58, p.z, 2.8, 0.1, 2.8, '#5A3A22');
        cyl(ly, p.x, 1.5, p.z, 0.16, 0.22, 1.9, '#8A5A3B', 7);
        U.sway = 1;   // canopy sways like the other trees
        sph(ly, p.x, 3.1, p.z, 1.5, 1.3, 1.5, i % 2 ? '#5DBB4A' : '#6CC95A', null, 8); sph(ly, p.x + 0.7, 2.7, p.z + 0.3, 1.0, 0.9, 1.0, '#4FAE49', null, 7);
        U.sway = 0;
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c, k) { sph(ly, p.x + c[0], 0.78, p.z + c[1], 0.3, 0.26, 0.3, ['#FF6B6B', '#FFD23F', '#FF9FD2', '#FFFFFF'][k], null, 6); });
      });
      L.addBox(p.x - 1.6, p.z - 1.6, p.x + 1.6, p.z + 1.6, true);
    });
    F.courtBenches.forEach(function (b) { bench(ly, b.x, b.z, b.rot); L.addBox(b.x - 1.0, b.z - 0.4, b.x + 1.0, b.z + 0.4, false); });
    F.courtTables.forEach(function (t) { picnic(ly, t.x, t.z, 0); L.addBox(t.x - 1.2, t.z - 0.9, t.x + 1.2, t.z + 0.9, false, { navBlock: true }); });
  }
  function picnic(ly, x, z, rot) {           // low: never cut away
    var P = yaw(x, z, rot || 0);
    U.piece('low', function () {
      box(ly, 0, 0.78, 0, 2.2, 0.1, 0.9, '#C9894F', 0, P);
      box(ly, 0, 0.45, 1.0, 2.2, 0.1, 0.35, '#B7793F', 0, P); box(ly, 0, 0.45, -1.0, 2.2, 0.1, 0.35, '#B7793F', 0, P);
      box(ly, -0.8, 0.4, 0, 0.1, 0.8, 2.0, '#8A5A2E', 0, P); box(ly, 0.8, 0.4, 0, 0.1, 0.8, 2.0, '#8A5A2E', 0, P);
    });
  }

  // ------------------------------------------------------------------- roads
  function buildRoads(ly) {
    var asph = '#4B505C', line = '#F6F2E4', yel = '#F4C430';
    var x0 = -320, x1 = 320;
    // two carriageways with a grassy median between them
    [91, 103].forEach(function (z) {
      flat(ly, x0, z - 4, x1, z + 4, 0.05, asph);
      flat(ly, x0, z - 3.85, x1, z - 3.7, 0.07, line); flat(ly, x0, z + 3.7, x1, z + 3.85, 0.07, line);
      for (var x = x0; x < x1; x += 8) flat(ly, x, z - 0.08, x + 3.5, z + 0.08, 0.07, line);
    });
    flat(ly, x0, 95, x1, 99, 0.06, '#8BD468');                  // median
    flat(ly, x0, 94.8, x1, 95, 0.1, '#D9D4C7'); flat(ly, x0, 99, x1, 99.2, 0.1, '#D9D4C7');
    // sidewalk along the school front + opposite side
    flat(ly, x0, 82.8, x1, 87, 0.05, '#DAD5C8');
    flat(ly, x0, 107, x1, 110, 0.05, '#DAD5C8');
    // Star Lane
    flat(ly, -54, 99, -40, 320, 0.055, asph);
    for (var z = 108; z < 320; z += 8) flat(ly, -47.08, z, -46.92, z + 3.5, 0.075, yel);
    flat(ly, -53.9, 107, -53.75, 320, 0.075, line); flat(ly, -40.25, 107, -40.1, 320, 0.075, line);
    // drive strip + connectors + link road to the parking lot
    var d = L.driveStrip;
    flat(ly, d.x0, d.z0, d.x1, d.z1, 0.06, asph);
    flat(ly, -64, 66, -56, 87, 0.06, asph); flat(ly, 96, 66, 104, 87, 0.06, asph);
    flat(ly, 96, 7, 104, 58, 0.06, asph);
    for (var x = d.x0 + 2; x < d.x1 - 3; x += 7) flat(ly, x, 61.94, x + 3, 62.06, 0.08, yel);
    for (z = 70; z < 86; z += 4) { flat(ly, -60.06, z, -59.94, z + 2, 0.08, yel); flat(ly, 99.94, z, 100.06, z + 2, 0.08, yel); }
    for (z = 10; z < 56; z += 5) flat(ly, 99.94, z, 100.06, z + 2.5, 0.08, yel);
    // crosswalk stripes where the school walkway meets the drive
    for (var s = 0; s < 8; s++) flat(ly, 4.4 + s * 1.0, 58.4, 4.9 + s * 1.0, 65.6, 0.09, line);
    for (s = 0; s < 8; s++) flat(ly, -68 + s * 1.0, 74, -67.5 + s * 1.0, 76, 0.09, line);
    for (s = 0; s < 7; s++) flat(ly, -64 + s * 1.2, 87.4, -63.4 + s * 1.2, 90, 0.09, line);
  }

  // sidewalks / paths around the building and to the outdoor areas
  function buildPaths(ly) {
    var side = '#DDD8CB';
    // pavement hugging the building
    flat(ly, -43, 40.15, 59, 43, 0.05, side);                                  // front
    flat(ly, -43, -31, 11, -28.15, 0.05, side);                                // behind the wings
    flat(ly, -43, -31, -40.15, 1.85, 0.05, side); flat(ly, -43, 12.15, -40.15, 43, 0.05, side);
    flat(ly, -55, -1, -40.15, 1.85, 0.05, side); flat(ly, -55, -1, -52.15, 15, 0.05, side); flat(ly, -55, 12.15, -43, 15, 0.05, side);
    flat(ly, 56.15, 5, 59, 43, 0.05, side);
    // entrance plaza + walkway to the drive
    flat(ly, 1, 40, 15, 47, 0.06, '#E9E4D6'); flat(ly, 6, 47, 10, 58, 0.06, '#E9E4D6');
    flat(ly, 5.9, 46.5, 10.1, 58, 0.065, '#EFEAE0');
    // side doors to the field / parking / back
    flat(ly, -66, 8.4, -55, 11.6, 0.05, side); flat(ly, 59, 8.4, 84, 11.6, 0.05, side);
    L.wings.forEach(function (w) { if (!w.level) flat(ly, w.cx - 1.6, -45, w.cx + 1.6, -31, 0.05, side); });
    flat(ly, -46, -35, 58, -33, 0.05, side); flat(ly, 36.4, -33, 39.6, -28, 0.05, side);
    // ring links the front plaza
    flat(ly, -46, 44, 62, 46, 0.05, side);
    flat(ly, -58, 15, -55, 46, 0.05, side); flat(ly, -58, 44, -46, 46, 0.05, side); flat(ly, 59, -33, 62, 46, 0.05, side);
    flat(ly, -46, -33, -43.5, -31, 0.05, side);
    flat(ly, -2, -36, 6, -33, 0.05, side);
  }

  // -------------------------------------------------------------- playground
  function buildPlayground(ctx) {
    var ly = ctx.solid, g = ctx.ground, P = L.play, z = L.zones.playground;
    flat(g, z.x0, z.z0, z.x1, z.z1, 0.07, '#D2A878');                        // wood chips
    flat(g, z.x0, z.z0, z.x1, z.z0 + 0.3, 0.1, '#8C6B4A'); flat(g, z.x0, z.z1 - 0.3, z.x1, z.z1, 0.1, '#8C6B4A');
    flat(g, z.x0, z.z0, z.x0 + 0.3, z.z1, 0.1, '#8C6B4A'); flat(g, z.x1 - 0.3, z.z0, z.x1, z.z1, 0.1, '#8C6B4A');
    P.hopscotch.forEach(function (h) { hopscotch(g, h); });
    // slide tower: 4 posts, platform, roof, ladder, slide
    var t = P.tower, red = L.schoolColor;
    [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]].forEach(function (c) { box(ly, t.x + c[0], 1.9, t.z + c[1], 0.2, 3.8, 0.2, '#3E8EDE'); });
    box(ly, t.x, 1.7, t.z, 2.7, 0.15, 2.7, '#FFD23F');
    box(ly, t.x, 3.8, t.z, 3.0, 0.2, 3.0, red);
    box(ly, t.x, 3.95, t.z, 2.0, 0.2, 2.0, '#FF6B6B');
    box(ly, t.x, 2.35, t.z + 1.25, 2.5, 0.08, 0.08, '#3E8EDE'); box(ly, t.x - 1.25, 2.35, t.z, 0.08, 0.08, 2.5, '#3E8EDE'); box(ly, t.x, 2.35, t.z - 1.25, 2.5, 0.08, 0.08, '#3E8EDE');
    box(ly, t.x, 1.1, t.z + 1.2, 2.5, 0.1, 0.1, '#3E8EDE'); box(ly, t.x, 2.2, t.z + 1.2, 2.5, 0.1, 0.1, '#3E8EDE');
    for (var i = 0; i < 5; i++) box(ly, t.x - 1.0 + i * 0.5, 0.9 + i * 0.1, t.z - 1.45, 0.45, 0.08, 0.08, '#E8E8E8');
    box(ly, t.x - 1.0, 0.9, t.z - 1.45, 0.08, 1.8, 0.08, '#3E8EDE'); box(ly, t.x + 1.0, 0.9, t.z - 1.45, 0.08, 1.8, 0.08, '#3E8EDE');
    var sl = new THREE.Matrix4().makeRotationZ(-0.62); sl.setPosition(t.x + 3.0, 1.0, t.z);
    box(ly, 0, 0, 0, 3.6, 0.14, 0.9, '#7FDBFF', 0, sl);
    box(ly, 0, 0.18, 0.5, 3.6, 0.2, 0.1, '#3E8EDE', 0, sl); box(ly, 0, 0.18, -0.5, 3.6, 0.2, 0.1, '#3E8EDE', 0, sl);
    // swing sets (frame along X, seats hang from a bar at y=3.0 on 2.45 m chains); three sets, seven swings
    var swingMat = new THREE.Group(); swingMat.position.set(0, 0, 0); L.swingList = [];
    P.swingSets.forEach(function (sw, wi) {
      var w2 = sw.w / 2;
      box(ly, sw.x, 3.0, sw.z, sw.w + 0.4, 0.2, 0.2, '#FF8A33');
      [[-w2, -0.9], [-w2, 0.9], [w2, -0.9], [w2, 0.9]].forEach(function (c) {
        var m = new THREE.Matrix4().makeRotationX(c[1] > 0 ? -0.3 : 0.3); m.setPosition(sw.x + c[0], 1.5, sw.z + c[1] * 0.5);
        box(ly, 0, 0, 0, 0.18, 3.2, 0.18, '#FF8A33', 0, m);
      });
      sw.seats.forEach(function (dx, si) {
        var b = new Layer(1000);
        box(b, -0.25, -2.0, 0, 0.03, 2.0, 0.03, '#444'); box(b, 0.25, -2.0, 0, 0.03, 2.0, 0.03, '#444');
        box(b, 0, -2.45, 0, 0.7, 0.08, 0.3, ['#E03030', '#3E8EDE', '#4CB86B', '#FFB020'][(si + wi) % 4]);
        var ms = b.build(matSolid, true, false, null)[0];
        var pivot = new THREE.Group(); pivot.position.set(sw.x + dx, 3.0, sw.z); pivot.add(ms); ms.matrixAutoUpdate = true;
        swingMat.add(pivot);
        var sd = { x: sw.x + dx, z: sw.z, phase: wi * 0.9 + si * 1.3, amp: 0.2, target: 0.2, th: 0, node: pivot, taken: false };
        L.swingList.push(sd); ctx.dyn.push({ type: 'swing', node: pivot, sd: sd });
      });
    });
    ctx.groups.swings = swingMat; ctx.swingGroup = swingMat; ctx.extra.push(swingMat);
    // climbing dome (half sphere of bars)
    var d = P.dome;
    for (i = 0; i < 6; i++) {
      var m2 = new THREE.Matrix4().makeRotationY(i * Math.PI / 6); m2.setPosition(d.x, 0, d.z);
      prim(ly, G('torus', function () { return new THREE.TorusGeometry(1, 0.04, 5, 16, Math.PI); }), 0, 0, 0, d.r, d.r, d.r, ['#E03030', '#FFD23F', '#3E8EDE'][i % 3], m2);
    }
    for (i = 1; i <= 3; i++) {
      var rr = d.r * Math.cos(i * 0.4), yy = d.r * Math.sin(i * 0.4);
      ring(ly, d.x, d.z, rr - 0.04, rr + 0.04, yy, '#FFD23F', 16);
    }
    ring(ly, d.x, d.z, d.r - 0.05, d.r + 0.05, 0.12, '#3E8EDE', 18);
    // spring riders
    P.riders.forEach(function (r, ri) {
      var c = ['#FF6B6B', '#4FB0F0', '#7BD88F'][ri];
      cyl(ly, r.x, 0.3, r.z, 0.15, 0.15, 0.6, '#888', 6);
      sph(ly, r.x, 0.85, r.z, 0.35, 0.28, 0.6, c); sph(ly, r.x + 0.3, 1.15, r.z, 0.2, 0.2, 0.2, c);
      box(ly, r.x - 0.1, 1.15, r.z, 0.05, 0.05, 0.9, '#444');
    });
    // benches
    P.benches.forEach(function (b) { bench(ly, b.x, b.z, b.rot); });
  }
  // one hopscotch grid: coloured squares with white edges and numbers (flat ground paint, merged with the rest of the ground)
  // the numbers are read by somebody facing +X: segments in (right = +Z, up = +X), as on a seven-segment clock
  var SEG = { a: [-0.09, 0.14, 0.09, 0.19], b: [0.07, 0, 0.12, 0.17], c: [0.07, -0.17, 0.12, 0], d: [-0.09, -0.19, 0.09, -0.14], e: [-0.12, -0.17, -0.07, 0], f: [-0.12, 0, -0.07, 0.17], g: [-0.09, -0.025, 0.09, 0.025] };
  var DIGITS = ['bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg'];
  function hopscotch(g, h) {
    var P = L.play, S0 = P.hopSize, num = 0, cols = ['#E8604C', '#3E8EDE', '#4CB86B', '#F2A320'];
    P.hopRows.forEach(function (cnt, i) {
      for (var k = 0; k < cnt; k++) {
        var x0 = h.x + i * S0, z0 = h.z + (k - cnt / 2) * S0;
        flat(g, x0, z0, x0 + S0, z0 + S0, 0.105, '#FFFFFF');
        flat(g, x0 + 0.05, z0 + 0.05, x0 + S0 - 0.05, z0 + S0 - 0.05, 0.11, cols[num % 4]);
        var cx = x0 + S0 / 2, cz = z0 + S0 / 2;
        DIGITS[num].split('').forEach(function (c) { var q = SEG[c]; flat(g, cx + q[1], cz + q[0], cx + q[3], cz + q[2], 0.115, '#FFFFFF'); });
        num++;
      }
    });
    flat(g, h.x - 0.62, h.z - 0.33, h.x - 0.54, h.z + 0.33, 0.11, '#FFFFFF');      // the start line
  }
  function bench(ly, x, z, rot) {           // low: never cut away
    var P = yaw(x, z, rot || 0);
    U.piece('low', function () {
      box(ly, 0, 0.45, 0, 2.0, 0.1, 0.5, '#B7793F', 0, P); box(ly, 0, 0.8, -0.22, 2.0, 0.4, 0.08, '#B7793F', 0, P);
      box(ly, -0.85, 0.22, 0, 0.1, 0.45, 0.45, '#444', 0, P); box(ly, 0.85, 0.22, 0, 0.1, 0.45, 0.45, '#444', 0, P);
    });
  }
  U.bench = bench;

  // ------------------------------------------------------------ field / track
  function buildField(g, ly) {
    var T = L.track, n = 22;
    var outer = stadium(T.cx, T.cz, T.rOut, T.halfStraight, n), mid1 = stadium(T.cx, T.cz, T.rIn + 2, T.halfStraight, n),
      mid2 = stadium(T.cx, T.cz, T.rIn + 4, T.halfStraight, n), inner = stadium(T.cx, T.cz, T.rIn, T.halfStraight, n);
    strip(g, outer, inner, 0.06, '#E2704F');
    strip(g, outer.map(function (p, i) { return [p[0] + (T.cx - p[0]) * 0.012, p[1] + (T.cz - p[1]) * 0.0]; }), outer, 0.07, '#FFFFFF');
    strip(g, mid1.map(function (p, i) { return p; }), mid1.map(function (p) { return [p[0] + (T.cx - p[0]) * 0.01, p[1]]; }), 0.07, '#FFFFFF');
    strip(g, mid2, mid2.map(function (p) { return [p[0] + (T.cx - p[0]) * 0.01, p[1]]; }), 0.07, '#FFFFFF');
    strip(g, inner, inner.map(function (p) { return [p[0] + (T.cx - p[0]) * 0.012, p[1]]; }), 0.07, '#FFFFFF');
    fan(g, T.cx, T.cz, inner, 0.06, '#6FCB5A');
    // mowing stripes on the infield
    for (var z = T.cz - 31; z < T.cz + 31; z += 8) flat(g, T.cx - 20, z, T.cx + 20, z + 4, 0.065, '#66C152');
    // pitch markings
    outline(g, T.cx - 17, T.cz - 31, T.cx + 17, T.cz + 31, 0.08, 0.2, '#FFFFFF');
    flat(g, T.cx - 17, T.cz - 0.1, T.cx + 17, T.cz + 0.1, 0.08, '#FFFFFF'); ring(g, T.cx, T.cz, 4.4, 4.6, 0.085, '#FFFFFF', 24);
    // soccer goals
    L.goals.forEach(function (gl) {
      var P = yaw(gl.x, gl.z, 0), d = gl.dir;
      box(ly, -2.4, 1.1, 0, 0.14, 2.2, 0.14, '#FFFFFF', 0, P); box(ly, 2.4, 1.1, 0, 0.14, 2.2, 0.14, '#FFFFFF', 0, P);
      box(ly, 0, 2.2, 0, 4.9, 0.14, 0.14, '#FFFFFF', 0, P);
      box(ly, 0, 1.1, d * 1.0, 4.8, 2.1, 0.05, '#F2F2F2', 0, P);
      box(ly, -2.4, 1.0, d * 0.5, 0.05, 2.0, 1.0, '#E8E8E8', 0, P); box(ly, 2.4, 1.0, d * 0.5, 0.05, 2.0, 1.0, '#E8E8E8', 0, P);
      L.addBox(gl.x - 2.5, gl.z + (d > 0 ? -0.1 : -1.1), gl.x + 2.5, gl.z + (d > 0 ? 1.1 : 0.1), false);
    });
    // bleacher + bench by the track
    bench(ly, -52, -36, Math.PI / 2); bench(ly, -52, -30, Math.PI / 2);
  }

  // ---------------------------------------------------------------- outdoor court
  function buildCourt(ctx) {
    var g = ctx.ground, ly = ctx.solid, z = L.zones.court;
    flat(g, z.x0, z.z0, z.x1, z.z1, 0.07, '#4A78C8');
    flat(g, z.x0 + 2, z.z0 + 2, z.x1 - 2, z.z1 - 2, 0.08, '#5E8FD8');
    var x0 = z.x0 + 2, x1 = z.x1 - 2, z0 = z.z0 + 2, z1 = z.z1 - 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L2 = '#FFFFFF';
    outline(g, x0, z0, x1, z1, 0.09, 0.15, L2);
    flat(g, cx - 0.075, z0, cx + 0.075, z1, 0.09, L2); ring(g, cx, cz, 2.25, 2.4, 0.095, L2, 24);
    flat(g, x0, cz - 2.4, x0 + 4.8, cz + 2.4, 0.085, '#E2704F'); flat(g, x1 - 4.8, cz - 2.4, x1, cz + 2.4, 0.085, '#E2704F');
    outline(g, x0, cz - 2.4, x0 + 4.8, cz + 2.4, 0.095, 0.12, L2); outline(g, x1 - 4.8, cz - 2.4, x1, cz + 2.4, 0.095, 0.12, L2);
    L.courtHoops.forEach(function (h) {
      var P = yaw(h.x, h.z, 0), d = h.dir;
      box(ly, -d * 0.4, 1.7, 0, 0.14, 3.4, 0.14, '#555B66', 0, P);
      box(ly, 0, 3.0, 0, 0.1, 1.0, 1.7, '#FFFFFF', 0, P);
      box(ly, d * 0.2, 2.7, 0, 0.6, 0.06, 0.08, '#FF6B6B', 0, P);
      torus(ly, d * 0.45, 2.9, 0, 0.3, 0.08, '#FF6B6B', P, Math.PI / 2, 0, 0);
    });
    // tetherball poles
    L.tetherballs.forEach(function (t, i) {
      cyl(ly, t.x, 1.5, t.z, 0.06, 0.06, 3.0, i ? '#E03030' : '#FFFFFF', 6);
      cyl(ly, t.x, 0.15, t.z, 0.25, 0.25, 0.3, '#444', 8);
      box(ly, t.x + 0.45, 2.55, t.z, 0.9, 0.02, 0.02, '#EEE'); sph(ly, t.x + 0.9, 1.6, t.z, 0.18, 0.18, 0.18, '#FFD23F', null, 8);
      box(ly, t.x + 0.9, 2.1, t.z, 0.02, 1.0, 0.02, '#EEE');
      flat(ctx.ground, t.x - 2, t.z - 2, t.x + 2, t.z + 2, 0.07, '#9FA6B3');
      ring(ctx.ground, t.x, t.z, 1.9, 2.0, 0.085, '#FFFFFF', 20);
    });
  }

  // ------------------------------------------------------------------- garden
  function buildGarden(ctx) {
    var ly = ctx.solid, g = ctx.ground, z = L.zones.garden;
    flat(g, z.x0, z.z0, z.x1, z.z1, 0.07, '#D9C29A');
    var rng = L.rng(9), cols = ['#FF6B6B', '#FFD23F', '#FF9FD2', '#B590F0', '#FFFFFF', '#FF9F5A'];
    L.gardenBeds.forEach(function (b) {
      box(ly, b.x, 0.3, b.z, b.w, 0.6, b.d, '#9A6A3A'); box(ly, b.x, 0.58, b.z, b.w - 0.3, 0.1, b.d - 0.3, '#5A3A22');
      for (var i = 0; i < 14; i++) {
        var px = b.x + (rng() - 0.5) * (b.w - 0.8), pz = b.z + (rng() - 0.5) * (b.d - 0.7), c = cols[Math.floor(rng() * cols.length)];
        cyl(ly, px, 0.85, pz, 0.025, 0.025, 0.5, '#3E9B3E', 4);
        sph(ly, px, 1.15, pz, 0.15, 0.15, 0.15, c, null, 6);
      }
    });
    // little shed + watering can
    box(ly, z.x1 - 1.5, 1.2, z.z0 + 1.2, 2.4, 2.4, 1.8, '#C97B4A'); box(ly, z.x1 - 1.5, 2.55, z.z0 + 1.2, 2.8, 0.3, 2.2, L.schoolColor);
    L.addBox(z.x1 - 2.7, z.z0 + 0.3, z.x1 - 0.3, z.z0 + 2.1, false);
  }

  // ------------------------------------------------------------------ pavilion
  function buildPavilion(ctx) {
    var ly = ctx.solid, g = ctx.ground, z = L.zones.pavilion;
    flat(g, z.x0, z.z0, z.x1, z.z1, 0.07, '#CFC8B8');
    [[z.x0 + 0.2, z.z0 + 0.2], [z.x1 - 0.2, z.z0 + 0.2], [z.x0 + 0.2, z.z1 - 0.2], [z.x1 - 0.2, z.z1 - 0.2]].forEach(function (p) {
      box(ly, p[0], 1.6, p[1], 0.35, 3.2, 0.35, '#F2F2F2');
    });
    var cx = (z.x0 + z.x1) / 2, cz = (z.z0 + z.z1) / 2;
    box(ly, cx, 3.25, cz, z.x1 - z.x0 + 0.6, 0.25, z.z1 - z.z0 + 0.6, '#F2F2F2');
    prim(ly, G('pyr', function () { return new THREE.ConeGeometry(1, 1, 4); }), cx, 4.2, cz, (z.x1 - z.x0 + 1.2) * 0.72, 1.7, (z.z1 - z.z0 + 1.2) * 0.72, L.schoolColor, null, 0, Math.PI / 4, 0);
    L.picnicTables.forEach(function (t) { picnic(ly, t.x, t.z, t.rot || 0); });
  }

  // ------------------------------------------------------------------ parking
  function buildParking(ctx) {
    var g = ctx.ground, ly = ctx.solid, pk = L.parking;
    poly(g, L.parkingPoly, 0.05, '#5C616D');
    pk.stalls.forEach(function (s) { // paint a stall separator on the +Z edge of each stall
      flat(g, s.x0 + 0.2, s.z - 1.4, s.x0 + 5.3, s.z - 1.3, 0.08, '#F6F2E4');
    });
    var lastRow = {};
    pk.stalls.forEach(function (s) { flat(g, s.x0 + 0.2, s.z + 1.3, s.x0 + 5.3, s.z + 1.4, 0.08, '#F6F2E4'); });
    pk.cars.forEach(function (c) { carBody(ly, c.x, c.z, c.rot, c.color); });
    // lamp posts
    [[90, -50], [90, -10], [112, -50], [112, -10], [101, -25]].forEach(function (p) {
      cyl(ly, p[0], 3, p[1], 0.08, 0.08, 6, '#4A4F5B', 6); box(ly, p[0], 6.1, p[1], 0.9, 0.18, 0.4, '#FFE9A0');
      L.addCircle(p[0], p[1], 0.2, false);
    });
  }

  // ------------------------------------------------------------- front of campus
  function buildFront(ctx) {
    var ly = ctx.solid, g = ctx.ground;
    // school sign on the lawn
    var sg = L.sign;
    var tex = canvasTex(1024, 300, function (c, w, h) {
      c.fillStyle = L.schoolColor; roundRect(c, 0, 0, w, h, 36); c.fill();
      c.lineWidth = 10; c.strokeStyle = '#fff'; roundRect(c, 12, 12, w - 24, h - 24, 28); c.stroke();
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
      var s = fitText(c, 'MAPLE STAR', w - 100, 130); c.font = '800 ' + s + 'px "Trebuchet MS", system-ui, sans-serif'; c.fillText('MAPLE STAR', w / 2, h * 0.36);
      s = fitText(c, 'ELEMENTARY', w - 100, 110); c.fillText('ELEMENTARY', w / 2, h * 0.72);
    });
    var sm = U.cutPatch(new THREE.MeshBasicMaterial({ map: tex }));
    var plane = new THREE.PlaneGeometry(sg.w - 0.4, sg.h - 0.4);
    var pf = new THREE.Mesh(plane, sm); pf.position.set(sg.x, 1.9, sg.z + 0.27); ctx.extra.push(pf);
    var pb = new THREE.Mesh(plane, sm); pb.position.set(sg.x, 1.9, sg.z - 0.27); pb.rotation.y = Math.PI;
    ctx.extra.push(pb);
    box(ly, sg.x, 1.9, sg.z, sg.w, sg.h, 0.5, '#F5F0E6');
    box(ly, sg.x, 0.4, sg.z, sg.w + 0.6, 0.8, 0.9, '#B5654A');
    for (var i = 0; i < 8; i++) for (var j = 0; j < 3; j++) box(ly, sg.x - sg.w / 2 + 0.3 + i * (sg.w / 7.6), 0.15 + j * 0.28, sg.z + 0.46, 0.8, 0.02, 0.02, '#9A4F38');
    // flagpole
    var f = L.flag;
    cyl(ly, f.x, 4.6, f.z, 0.09, 0.09, 9.2, '#E8E8E8', 6); sph(ly, f.x, 9.3, f.z, 0.2, 0.2, 0.2, '#FFD23F', null, 6);
    cyl(ly, f.x, 0.1, f.z, 0.7, 0.7, 0.2, '#B8B3A6', 10);
    // bike rack, benches by walkway
    bench(ly, 2.5, 50, Math.PI / 2); bench(ly, 13.5, 50, -Math.PI / 2);
    L.addBox(1.9, 49, 3.1, 51, false); L.addBox(12.9, 49, 14.1, 51, false);
    // bushes (foundation planting + lawn)
    var greens = ['#58B848', '#4CAE44', '#66C554', '#3F9E48'];
    L.bushes.forEach(function (b) {
      var c = greens[Math.floor(b.hue * greens.length)];
      sph(ly, b.x, 0.5 * b.s, b.z, 0.8 * b.s, 0.6 * b.s, 0.8 * b.s, c, null, 7);
      sph(ly, b.x + 0.5 * b.s, 0.4 * b.s, b.z + 0.2, 0.55 * b.s, 0.45 * b.s, 0.55 * b.s, greens[(Math.floor(b.hue * 7)) % 4], null, 6);
    });
  }

  // -------------------------------------------------------------------- trees
  function buildTrees(ly) {
    var greens = ['#5DBB4A', '#4FAE49', '#6CC95A', '#47A857'], pines = ['#2F8F5B', '#37A06A'];
    L.trees.forEach(function (t) {
      var s = t.s;
      U.sway = 0; cyl(ly, t.x, 1.1 * s, t.z, 0.22 * s, 0.34 * s, 2.2 * s, '#8A5A3B', 7);
      U.sway = 1;   // canopy sways
      if (t.kind === 0) {
        var c = greens[Math.floor(t.hue * 4)];
        sph(ly, t.x, 3.4 * s, t.z, 1.9 * s, 1.6 * s, 1.9 * s, c, null, 8);
        sph(ly, t.x + 1.0 * s, 2.9 * s, t.z + 0.4 * s, 1.3 * s, 1.1 * s, 1.3 * s, greens[(Math.floor(t.hue * 9) + 1) % 4], null, 7);
        sph(ly, t.x - 0.9 * s, 3.0 * s, t.z - 0.5 * s, 1.2 * s, 1.0 * s, 1.2 * s, greens[(Math.floor(t.hue * 13) + 2) % 4], null, 7);
      } else {
        for (var i = 0; i < 3; i++) prim(ly, G('cone8', function () { return new THREE.ConeGeometry(1, 1, 8); }),
          t.x, (2.6 + i * 1.3) * s, t.z, (2.0 - i * 0.55) * s, 1.9 * s, (2.0 - i * 0.55) * s, pines[i % 2]);
      }
    });
    U.sway = 0;
  }

  // -------------------------------------------------------------------- fence
  function buildFence(ly) {
    L.fence.forEach(function (e) {
      var dx = e[2] - e[0], dz = e[3] - e[1], len = Math.hypot(dx, dz), n = Math.max(1, Math.round(len / 3)), ang = Math.atan2(dx, dz);
      for (var i = 0; i <= n; i++) {
        var x = e[0] + dx * i / n, z = e[1] + dz * i / n;
        box(ly, x, 0.7, z, 0.16, 1.4, 0.16, '#F2EFE6');
      }
      // two rails as long thin boxes along the edge
      var mx = (e[0] + e[2]) / 2, mz = (e[1] + e[3]) / 2;
      box(ly, mx, 0.5, mz, 0.07, 0.1, len, '#E5E0D3', ang); box(ly, mx, 1.1, mz, 0.07, 0.1, len, '#E5E0D3', ang);
    });
  }

  // ------------------------------------------------------------------- houses
  function buildHouses(ly) {
    var walls = ['#FFE1A8', '#FFC9C9', '#C9E8FF', '#D6F5C8', '#F5D6FF', '#FFE8D1', '#FFF3B0', '#CFE3FF'];
    var roofs = ['#C65A3C', '#7C8798', '#8E5B8A', '#4F7CB8', '#9C6B3F'];
    L.houses.forEach(function (h, hi) {
      var pts = h.pts, n = pts.length, area = 0, cx = 0, cz = 0, i;
      for (i = 0; i < n; i++) { var a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; cx += a[0]; cz += a[1]; }
      cx /= n; cz /= n; var ccw = area > 0;
      var wallH = h.height * 0.62, roofH = h.height * 0.38, wc = C(walls[hi % walls.length]), rc = C(roofs[(hi * 3) % roofs.length]);
      var bt = ly.at(cx, cz);
      for (i = 0; i < n; i++) {
        var p = pts[i], q = pts[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1];
        var nrm = ccw ? [dz, 0, -dx] : [-dz, 0, dx];
        var A = [p[0], 0, p[1]], B = [q[0], 0, q[1]], Cc = [q[0], wallH, q[1]], D = [p[0], wallH, p[1]];
        bt.tri(A, B, Cc, wc, nrm); bt.tri(A, Cc, D, wc, nrm);
      }
      // hip-ish roof: every edge rises (with a little overhang) to the centroid peak
      var over = pts.map(function (p) { var vx = p[0] - cx, vz = p[1] - cz, l = Math.hypot(vx, vz) || 1; return [p[0] + vx / l * 0.7, p[1] + vz / l * 0.7]; });
      for (i = 0; i < n; i++) {
        var o1 = over[i], o2 = over[(i + 1) % n];
        bt.tri([o1[0], wallH - 0.2, o1[1]], [o2[0], wallH - 0.2, o2[1]], [cx, wallH + roofH, cz], i % 2 ? rc : C(roofs[(hi * 3) % roofs.length]), [(o1[0] + o2[0]) / 2 - cx, 0.6, (o1[1] + o2[1]) / 2 - cz]);
      }
      // simple door + window blobs on the first edge
      var e0 = pts[0], e1 = pts[1], mx = (e0[0] + e1[0]) / 2, mz = (e0[1] + e1[1]) / 2;
      box(ly, mx, 1.0, mz, 0.1, 2.0, 1.0, '#8A5A3B', Math.atan2(e1[0] - e0[0], e1[1] - e0[1]));
    });
  }


  // ------------------------------------------------------------------- birds
  // One small InstancedMesh (one draw call, only while a flock is in the sky). Own LCG so the people simulation's random sequence is never touched.
  var birdMesh = null, birdN = 7, birdRng = 20240611, birdT = 0, birdWait = 30, birdDur = 30, birdH = 0, birdCx = 0, birdCz = 0, birdSp = 10, birdY = 45, birdOff = [];
  var _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _bp = new THREE.Vector3(), _bs = new THREE.Vector3(), _bu = new THREE.Vector3(0, 1, 0);
  function birdRand() { birdRng = (Math.imul(birdRng, 1664525) + 1013904223) >>> 0; return birdRng / 4294967296; }
  function buildBirds(scene) {
    var g = new THREE.BufferGeometry();
    // two thin swept wing triangles; the tips are raised so that scaling y flaps the V (negative = wings down)
    var v = new Float32Array([0, 0, 0.45, 0, 0, -0.25, -1.4, 0.55, -0.6,   0, 0, 0.45, 1.4, 0.55, -0.6, 0, 0, -0.25]);
    g.setAttribute('position', new THREE.BufferAttribute(v, 3));
    var m = new THREE.MeshBasicMaterial({ color: 0x23232d, fog: false, side: THREE.DoubleSide });
    birdMesh = new THREE.InstancedMesh(g, m, 9);   // room for the largest flock
    birdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    birdMesh.frustumCulled = false; birdMesh.visible = false; birdMesh.castShadow = false; birdMesh.receiveShadow = false;
    scene.add(birdMesh); W.birds = birdMesh;
    birdWait = 30 + birdRand() * 30;
  }
  function birdStart(h) {
    birdN = 5 + Math.floor(birdRand() * 5);   // 5..9
    birdH = h !== undefined ? h : birdRand() * Math.PI * 2;
    birdSp = 8 + birdRand() * 4; birdDur = 20 + birdRand() * 20; birdY = 30 + birdRand() * 30;
    var side = (birdRand() - 0.5) * 120, fx = Math.sin(birdH), fz = Math.cos(birdH), half = birdSp * birdDur / 2;
    birdCx = -fx * half + fz * side; birdCz = -fz * half - fx * side;   // start half a crossing upwind of the campus, offset sideways
    birdOff = [];
    for (var i = 0; i < 9; i++) { var r = Math.ceil(i / 2), sd = i % 2 ? 1 : -1; birdOff.push([sd * r * 3.2 + (birdRand() - 0.5) * 2, (birdRand() - 0.5) * 2.5, -r * 3.0 + (birdRand() - 0.5) * 2, birdRand() * 6.28, birdRand() * 6.28]); }
    birdMesh.count = birdN; birdT = 0; birdMesh.visible = true;
  }
  function birdUpdate(dt) {
    if (!birdMesh) return;
    if (!birdMesh.visible) { birdWait -= dt; if (birdWait <= 0) birdStart(); else return; }
    birdT += dt;
    if (birdT >= birdDur) { birdMesh.visible = false; birdWait = 60 + birdRand() * 60; return; }
    var fx = Math.sin(birdH), fz = Math.cos(birdH), d = birdSp * birdT, c = Math.cos(birdH), s = Math.sin(birdH);
    _bq.setFromAxisAngle(_bu, birdH);
    var fe = Math.min(birdT, birdDur - birdT) / 2; fe = fe >= 1 ? 1 : fe * fe * (3 - 2 * fe);   // each flock grows from nothing over its first 2 s and shrinks away over its last 2 s
    for (var i = 0; i < birdN; i++) {
      var o = birdOff[i], gl = Math.sin(birdT * 0.35 + o[4]), a = Math.min(1, Math.max(0, (0.45 - gl) * 3));   // a = 1 flapping, 0 gliding
      var fy = 0.2 + a * 0.8 * Math.sin(birdT * 7 + o[3]);
      _bp.set(birdCx + fx * d + o[0] * c + o[2] * s, birdY + o[1] + Math.sin(birdT * 0.8 + o[3]) * 0.6, birdCz + fz * d - o[0] * s + o[2] * c);
      _bs.set(1.4 * fe, fy * 1.4 * fe, 1.4 * fe);   // about 4 m wing span
      _bm.compose(_bp, _bq, _bs);
      birdMesh.setMatrixAt(i, _bm);
    }
    birdMesh.instanceMatrix.needsUpdate = true;
  }
  W.birdsStart = function (h) { if (birdMesh) birdStart(h); };   // test hook: send a flock now

  // --------------------------------------------------------------------- sky
  function buildSky(scene) {
    var g = new THREE.SphereGeometry(1500, 24, 14), cols = [], pos = g.attributes.position;
    var top = C('#4FA3F0'), hor = C('#CDEBFF'), tmp = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var t = Math.max(0, pos.getY(i) / 1500); t = Math.pow(t, 0.6);
      tmp.copy(hor).lerp(top, Math.min(1, t * 1.15)); cols.push(tmp.r, tmp.g, tmp.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    var sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky); W.sky = sky;
    // sun disc
    var sun = new THREE.Mesh(new THREE.SphereGeometry(40, 12, 8), new THREE.MeshBasicMaterial({ color: 0xFFF2B0, fog: false }));
    sun.position.copy(W.sunDir).multiplyScalar(1300); sky.add(sun); W.sunDisc = sun;
    // clouds: one merged mesh tiled three times, drifting along +X
    var ly = new Layer(100000), rng = L.rng(5);
    for (var k = 0; k < 14; k++) {
      var cx = -200 + rng() * 400, cz = -500 + rng() * 900, cy = 150 + rng() * 60, sc = 18 + rng() * 22;
      for (var j = 0; j < 5; j++) {
        sph(ly, cx + (j - 2) * sc * 0.55, cy + (j % 2) * sc * 0.15, cz + (rng() - 0.5) * sc * 0.4, sc * (0.5 + rng() * 0.3), sc * 0.35, sc * 0.5, j % 2 ? '#FFFFFF' : '#F1F7FF', null, 7);
      }
    }
    var cloudGroup = new THREE.Group();
    var base = ly.build(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), false, false, null)[0];
    for (var tt = -1; tt <= 1; tt++) { var m = base.clone(); m.position.x = tt * 400; m.matrixAutoUpdate = true; m.frustumCulled = false; cloudGroup.add(m); }
    scene.add(cloudGroup); ctx_clouds = cloudGroup; W.cloudMat = base.material;
  }

  // ---- light through the school day: sun path and colour keys, interpolated by hour
  // (the school day runs about 7:15 to 15:35 and then starts over, so the path is centred on 11:30: low sun at both ends, highest at 11:30)
  var DK = [
    [7.5, 0xFFD9A0, 0.42, 0xFFE9D2, 0xA8B078, 0.50, 0xFFE6CC, 0xF2DDC6],
    [9.0, 0xFFF1D0, 0.50, 0xE4EEFF, 0x9CB878, 0.55, 0xFFFFFF, 0xCFE8FA],
    [11.5, 0xFFF7E6, 0.56, 0xE4EEFF, 0x9CB878, 0.58, 0xFFFFFF, 0xCFE8FA],
    [14.0, 0xFFF1D0, 0.50, 0xE4EEFF, 0x9CB878, 0.55, 0xFFFFFF, 0xCFE8FA],
    [15.5, 0xFFC489, 0.44, 0xFFE0C4, 0xA8AC74, 0.50, 0xFFEAD8, 0xF4D3B4]
  ].map(function (k) { return [k[0], new THREE.Color(k[1]), k[2], new THREE.Color(k[3]), new THREE.Color(k[4]), k[5], new THREE.Color(k[6]), new THREE.Color(k[7])]; });
  var DL = W.light = { hour: 0, sunEl: 0, sunInt: 0, hemiInt: 0, sunColor: new THREE.Color(), hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), skyTint: new THREE.Color(), fog: new THREE.Color() };
  var discBase = new THREE.Color(0xFFF2B0);
  W.dayLight = function (tMin) {
    var h = Math.max(7, Math.min(16, tMin / 60)), th = (h - 11.5) / 4 * 1.4, el = 0.35 + 0.66 * Math.cos(th * 0.9), ce = Math.cos(el);
    W.sunDir.set(ce * -Math.sin(th), Math.sin(el), ce * Math.cos(th));
    var i = 0; while (i < DK.length - 2 && h > DK[i + 1][0]) i++;
    var a = DK[i], b = DK[i + 1], f = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])));
    DL.hour = h; DL.sunEl = el * 180 / Math.PI; DL.sunInt = a[2] + (b[2] - a[2]) * f; DL.hemiInt = a[5] + (b[5] - a[5]) * f;
    DL.sunColor.copy(a[1]).lerp(b[1], f); DL.hemiSky.copy(a[3]).lerp(b[3], f); DL.hemiGround.copy(a[4]).lerp(b[4], f); DL.skyTint.copy(a[6]).lerp(b[6], f); DL.fog.copy(a[7]).lerp(b[7], f);
    if (W.sky) W.sky.material.color.copy(DL.skyTint);
    if (W.sunDisc) { W.sunDisc.position.copy(W.sunDir).multiplyScalar(1300); W.sunDisc.material.color.copy(discBase).multiply(DL.skyTint); }
    if (W.cloudMat) W.cloudMat.color.copy(DL.skyTint);
    return DL;
  };
  var ctx_clouds = null;

  // ------------------------------------------------------ cars on the boulevard
  var movingCars = []; W.movingCars = movingCars;
  var CAR_COLS = ['#E24B4B', '#3E8EDE', '#F2C230', '#4CB86B', '#9A6CEA', '#FF8A33', '#FFFFFF', '#35B8C8'];
  function buildMovingCars(scene) {
    var cols = CAR_COLS;
    for (var i = 0; i < 8; i++) {
      var ly = new Layer(100000); carBody(ly, 0, 0, 0, cols[i]);
      var mesh = ly.build(matSolid, true, false, null)[0]; mesh.matrixAutoUpdate = true;
      var dir = i % 2 ? 1 : -1, lane = i % 2 ? 93 : 89, lane2 = i % 2 ? 105 : 101;
      var z = (i < 4 ? lane : lane2);
      mesh.position.set(-250 + i * 70, 0, z); mesh.rotation.y = dir > 0 ? 0 : Math.PI;
      mesh.frustumCulled = true;
      scene.add(mesh);
      movingCars.push({ mesh: mesh, dir: dir, speed: 4 + (i % 3) * 1.5, z: z, v: 4 });
    }
  }

  // ------------------------------------------------------------------ waving flag (one mesh, cloth z rewritten per frame)
  var flagRest = null;
  function buildFlag(scene) {
    var f = L.flag, SEG = 14, pos = [], col = [], idx = [], rest = [], strips = [[-0.85, -0.16, L.schoolColor], [-0.16, 0.16, '#FFFFFF'], [0.16, 0.85, L.schoolColor]];
    strips.forEach(function (st) {
      var c = C(st[2]), base = pos.length / 3, i;
      for (i = 0; i <= SEG; i++) { var x = 3.0 * i / SEG; pos.push(x, st[0], 0, x, st[1], 0); col.push(c.r, c.g, c.b, c.r, c.g, c.b); rest.push(x, 0, x, 0); }
      for (i = 0; i < SEG; i++) { var a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    });
    var wc = C('#FFFFFF'), ex = 0.6, EN = 10;
    [0.012, -0.012].forEach(function (dz) {
      var base = pos.length / 3, i;
      pos.push(ex, 0, dz); col.push(wc.r, wc.g, wc.b); rest.push(ex, dz);
      for (i = 0; i < EN; i++) { var an = i / EN * Math.PI * 2, x = ex + 0.34 * Math.cos(an); pos.push(x, 0.34 * Math.sin(an), dz); col.push(wc.r, wc.g, wc.b); rest.push(x, dz); }
      for (i = 0; i < EN; i++) idx.push(base, base + 1 + i, base + 1 + (i + 1) % EN);
    });
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    var nrm = new Float32Array(pos.length); for (var k = 2; k < nrm.length; k += 3) nrm[k] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(1.5, 0, 0), 2.5);
    var m = new THREE.Mesh(g, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient, side: THREE.DoubleSide }));
    m.position.set(f.x, 8.0, f.z); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = true;
    scene.add(m); W.flag = m; flagRest = new Float32Array(rest);
  }
  function waveFlag(t) {
    var g = W.flag.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, R = flagRest, n = P.length / 3, i, x, a, ph, ph2, dz, inv;
    for (i = 0; i < n; i++) {
      x = R[i * 2]; a = 0.05 + 0.11 * x; ph = 2.1 * x - 5.2 * t; ph2 = 1.3 * x - 3.1 * t + 1.7;
      P[i * 3 + 2] = R[i * 2 + 1] + a * Math.sin(ph) + 0.04 * x * Math.sin(ph2); dz = a * 2.1 * Math.cos(ph) + 0.11 * Math.sin(ph) + 0.04 * x * 1.3 * Math.cos(ph2) + 0.04 * Math.sin(ph2);
      inv = 1 / Math.sqrt(dz * dz + 1); N[i * 3] = -dz * inv; N[i * 3 + 1] = 0; N[i * 3 + 2] = inv;
    }
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  }


  // ------------------------------------------------------------------ school buses (drive in, park, drive away)
  // Two meshes share one geometry (the same bus() model, built once around the origin, facing +X).  Where each bus is
  // comes from busState(k, tMin) alone: no accumulated state, so time jumps, fast mode and the day wrap just work.
  // Paths: in along the street from the west, up the west connector, along the lane to the parking spot; out along the lane
  // east, down the east connector, left onto the street and away east.  The far bus (index 1) goes first in both directions
  // so the two never meet in the lane.  Speed along a path follows speed limits (street, lane, arcs) with bounded acceleration
  // and braking; the time at every 0.25 m sample is tabulated once (P.t), so the pose at a given time is a table lookup.
  var BUS_MIN_PER_SEC = 0.3, BUS_ACC = 1.6, BUS_BRAKE = 2.0, BUS_LIM_STREET = 10, BUS_LIM_LANE = 8, BUS_LIM_ARC = 4;
  var BUS_SCHED = [                                        // per bus (game minutes): parked at (morning), leaves at (morning), parked at (afternoon), leaves at (afternoon)
    { mPark: 448.6, mLeave: 478.2, aPark: 883.2, aLeave: 919.7 },
    { mPark: 447.4, mLeave: 477.0, aPark: 882.0, aLeave: 918.5 }
  ];
  var busMeshes = [], busPaths = [], busOn = [false, false], busScratch = { x: 0, z: 0, rot: 0, spd: 0, hidden: true, parked: false, leaving: false };
  var busAct = [false, false], busLeave = [false, false], busX = [0, 0], busZ = [0, 0], busRot = [0, 0], busSpd = [0, 0], busAny = false;   // moving buses, read by the street cars
  // a path of straight pieces (speed limit lims[j] each) joined by circular arcs, sampled every 0.25 m: x, z, heading (rotation.y of a model facing +X),
  // distance d, speed v and time t at each sample; v0 / v1 = speed at the start / end
  function makePath(pts, radii, lims, v0, v1, acc, brk, arcLims) {
    acc = acc || BUS_ACC; brk = brk || BUS_BRAKE;
    var P = { x: [], z: [], h: [], d: [], v: [], t: [], len: 0, T: 0 }, lm = [], cx = pts[0][0], cz = pts[0][1], dist = 0, i, n;
    function add(x, z, h, l) { P.x.push(x); P.z.push(z); P.h.push(h); P.d.push(dist); lm.push(l); }
    function line(x1, z1, l) {
      var len = Math.hypot(x1 - cx, z1 - cz), m = Math.max(1, Math.ceil(len / 0.25)), h = Math.atan2(-(z1 - cz), x1 - cx), x0 = cx, z0 = cz, j;
      if (!P.x.length) add(cx, cz, h, l);
      for (j = 1; j <= m; j++) { dist += len / m; add(x0 + (x1 - x0) * j / m, z0 + (z1 - z0) * j / m, h, l); }
      cx = x1; cz = z1;
    }
    for (i = 1; i < pts.length; i++) {
      var a = pts[i], nx = pts[i + 1];
      if (!nx) { line(a[0], a[1], lims[i - 1]); break; }
      var h1 = Math.atan2(-(a[1] - cz), a[0] - cx), h2 = Math.atan2(-(nx[1] - a[1]), nx[0] - a[0]), dh = h2 - h1, R = radii[i - 1];
      while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
      var tl = R * Math.tan(Math.abs(dh) / 2);
      line(a[0] - Math.cos(h1) * tl, a[1] + Math.sin(h1) * tl, lims[i - 1]);
      var al = R * Math.abs(dh), k = dh / al, n2 = Math.max(2, Math.ceil(al / 0.25)), x0 = cx, z0 = cz, j;
      for (j = 1; j <= n2; j++) {
        var hh = h1 + k * al * j / n2; dist += al / n2;
        add(x0 + (Math.sin(hh) - Math.sin(h1)) / k, z0 + (Math.cos(hh) - Math.cos(h1)) / k, hh, arcLims ? arcLims[i - 1] : BUS_LIM_ARC);
      }
      cx = P.x[P.x.length - 1]; cz = P.z[P.z.length - 1];
    }
    P.len = dist; n = P.x.length;
    for (i = 0; i < n; i++) P.v.push(lm[i]);
    P.v[0] = Math.min(P.v[0], v0);
    for (i = 0; i < n - 1; i++) P.v[i + 1] = Math.min(P.v[i + 1], Math.sqrt(P.v[i] * P.v[i] + 2 * acc * (P.d[i + 1] - P.d[i])));
    P.v[n - 1] = Math.min(P.v[n - 1], v1);
    for (i = n - 2; i >= 0; i--) P.v[i] = Math.min(P.v[i], Math.sqrt(P.v[i + 1] * P.v[i + 1] + 2 * brk * (P.d[i + 1] - P.d[i])));
    P.t.push(0);
    for (i = 0; i < n - 1; i++) P.t.push(P.t[i] + 2 * (P.d[i + 1] - P.d[i]) / Math.max(0.02, P.v[i] + P.v[i + 1]));
    P.T = P.t[n - 1]; return P;
  }
  function pathAt(P, sec, out) {                           // pose and speed at `sec` seconds along the path (binary search on time, linear interpolation)
    var lo = 0, hi = P.t.length - 1, f;
    if (sec <= 0) { out.x = P.x[0]; out.z = P.z[0]; out.rot = P.h[0]; out.spd = P.v[0]; return; }
    if (sec >= P.T) { out.x = P.x[hi]; out.z = P.z[hi]; out.rot = P.h[hi]; out.spd = P.v[hi]; return; }
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (P.t[mid] <= sec) lo = mid; else hi = mid; }
    f = (sec - P.t[lo]) / ((P.t[hi] - P.t[lo]) || 1);
    var dh = P.h[hi] - P.h[lo]; if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI;
    out.x = P.x[lo] + (P.x[hi] - P.x[lo]) * f; out.z = P.z[lo] + (P.z[hi] - P.z[lo]) * f; out.rot = P.h[lo] + dh * f; out.spd = P.v[lo] + (P.v[hi] - P.v[lo]) * f;
  }
  // Where bus k is at game minute tMin.  Writes into `out` (reused scratch when omitted): x, z, rot (rotation.y), spd (m/s), hidden, parked.
  W.busState = function (k, tMin, out) {
    out = out || busScratch;
    var s = BUS_SCHED[k], b = L.buses[k], pin = busPaths[k].inn, pout = busPaths[k].out, ph = pin, sec;
    out.hidden = false; out.parked = false; out.leaving = false; out.spd = 0;
    if (tMin >= s.aEnd) { out.hidden = true; return out; }
    else if (tMin >= s.aLeave) { sec = (tMin - s.aLeave) / BUS_MIN_PER_SEC; ph = pout; }
    else if (tMin >= s.aPark) out.parked = true;
    else if (tMin >= s.aIn) sec = (tMin - s.aIn) / BUS_MIN_PER_SEC;
    else if (tMin >= s.mEnd) { out.hidden = true; return out; }
    else if (tMin >= s.mLeave) { sec = (tMin - s.mLeave) / BUS_MIN_PER_SEC; ph = pout; }
    else if (tMin >= s.mPark) out.parked = true;
    else if (tMin >= s.mIn) sec = (tMin - s.mIn) / BUS_MIN_PER_SEC;
    else { out.hidden = true; return out; }
    if (out.parked) { out.x = b.x; out.z = b.z; out.rot = 0; } else { pathAt(ph, sec, out); out.leaving = (ph === pout); }
    return out;
  };
  function buildBuses(scene) {
    var ly = new Layer(100000), k, geo, m;
    bus(ly, { x: 0, z: 0 });
    geo = ly.build(matPlain, true, true, null)[0].geometry;
    for (k = 0; k < L.buses.length; k++) {
      var bx = L.buses[k].x, bz = L.buses[k].z, s = BUS_SCHED[k], pp = {
        inn: makePath([[-330, 93], [-60, 93], [-60, bz], [bx, bz]], [10, 12], [BUS_LIM_STREET, BUS_LIM_LANE, BUS_LIM_LANE], BUS_LIM_STREET, 0),
        out: makePath([[bx, bz], [100, bz], [100, 93], [330, 93]], [10, 10], [BUS_LIM_LANE, BUS_LIM_LANE, BUS_LIM_STREET], 0, BUS_LIM_STREET)
      };
      busPaths.push(pp);
      s.mIn = s.mPark - pp.inn.T * BUS_MIN_PER_SEC; s.mEnd = s.mLeave + pp.out.T * BUS_MIN_PER_SEC; s.aIn = s.aPark - pp.inn.T * BUS_MIN_PER_SEC; s.aEnd = s.aLeave + pp.out.T * BUS_MIN_PER_SEC;
      m = new THREE.Mesh(geo, matPlain); m.castShadow = true; m.receiveShadow = true; m.visible = false; m.userData.moves = true;
      m.frustumCulled = true; scene.add(m); busMeshes.push(m); W.cutMeshes.push(m);
    }
    W.buses = busMeshes; W.busSched = BUS_SCHED; W.busPaths = busPaths;
  }
  function updateBuses(player) {
    var t = S.people && S.people.clock ? S.people.clock.t : 0, k, st = busScratch, m, b, was;
    busAny = false;
    for (k = 0; k < busMeshes.length; k++) {
      m = busMeshes[k]; b = L.buses[k]; was = busOn[k];
      W.busState(k, t, st);
      busAct[k] = false;
      if (st.hidden) { if (was) { m.visible = false; busOn[k] = false; } if (b.box) b.box.lv = -1; continue; }
      if (!was) { m.visible = true; busOn[k] = true; }
      m.position.set(st.x, 0, st.z); m.rotation.y = st.rot;
      if (!st.parked) { busAct[k] = busAny = true; busX[k] = st.x; busZ[k] = st.z; busRot[k] = st.rot; busSpd[k] = st.spd; busLeave[k] = st.leaving; }
      if (b.box) {
        // blocks the player only while parked, and not while the player stands where the bus is (no sudden push)
        if (!st.parked) b.box.lv = -1;
        else if (b.box.lv !== 0 && (!player || player.x < b.box.x0 - 0.7 || player.x > b.box.x1 + 0.7 || player.z < b.box.z0 - 0.7 || player.z > b.box.z1 + 0.7)) b.box.lv = 0;
      }
    }
  }

  // ------------------------------------------------------------------ parents' cars (pick-up curbs)
  // Small cars drive in from the street in platoons, stop at bays along a curb, and leave.  Like the buses, where a car is comes from the
  // game time alone (pcState(visit, tMin)): a visit = one car of one platoon, with a start time t0, a stop time t1, a departure time t2 and an end time t3.
  // Two curbs, each a one-way loop: the east curb is reached by the east connector (right-hand lane in, left-hand lane out), the west curb by the west connector.
  // Cars run along the curb lane to the bay (the first car of a platoon takes bay `k0`, the one nearest the U-turn, the rest follow), the platoon leaves in the
  // same order, goes on to a U-turn at the far end of the curb, back along the return lane, down the connector and away.  The connector lanes lie either side of the
  // bus path, so a car and a bus never share a lane there.  Everything is drawn as ONE mesh: all the cars are baked into one buffer (a slot per active car, positions
  // rewritten on the CPU each frame), so it is one draw call, with the ordinary vertex-colour material (no new shader program), and none when no car is active.
  var PC = { Zc: L.carCurbs.carZ, Zr: L.carCurbs.retZ, XS: 200, bayGap: L.carCurbs.bayGap, hl: 2.1, hw: 1.0, dwell: 4.5, headway: 1.8, vStreet: 10, vConn: 6, vLane: 5.5, vTurn: 3.2, vArc: 4, acc: 2.6, brk: 3.4 };
  var PC_CURB = L.carCurbs.list;
  var PC_PLAT = [                                          // [curb, start (game minute), first bay, cars, late]: morning, then the afternoon; `late` ones are for children who missed the bus
    [0, 435, 0, 9], [0, 441.6, 0, 9], [0, 448.2, 0, 9], [0, 454.8, 0, 9],                      // (the last morning car stops about 470: the walk in takes up to about 11 minutes and class starts at 480)
    [1, 440.3, 0, 6], [1, 446.9, 0, 6], [1, 453.5, 0, 6], [1, 460.1, 0, 6],
    [0, 885.5, 0, 9], [0, 892.1, 0, 9], [0, 898.7, 0, 9],
    [1, 883.4, 0, 6], [1, 890, 0, 6], [1, 896.6, 0, 6], [1, 903.2, 0, 6], [1, 909.8, 0, 6], [1, 916.4, 0, 6, 1]
  ];
  var pcIn = [[], []], pcOut = [[], []], pcX = [[], []], pcVisits = [], pcMesh = null, pcNv = 0, pcNi = 0, pcSlots = 0, pcBase = null, pcBody = [], pcSlotVis = [], pcAct = [], pcN = 0, pcGate = [];
  function pcState(v, t, o) {
    o.on = false; o.stopped = false; o.spd = 0; o.ph = 0;
    if (t < v.t0 || t >= v.t3) return o;
    o.on = true;
    if (t < v.t1) { pathAt(pcIn[v.c][v.k], (t - v.t0) / BUS_MIN_PER_SEC, o); o.ph = 1; }
    else if (t < v.t2) { var P = pcIn[v.c][v.k], e = P.x.length - 1; o.x = P.x[e]; o.z = P.z[e]; o.rot = P.h[e]; o.stopped = true; o.ph = 2; }
    else { pathAt(pcOut[v.c][v.k], (t - v.t2) / BUS_MIN_PER_SEC, o); o.ph = 3; }
    return o;
  }
  function buildParentCars(scene) {
    var c, k, i, j, bx, sc = BUS_MIN_PER_SEC, cb;
    for (c = 0; c < PC_CURB.length; c++) {
      cb = PC_CURB[c];
      for (k = 0; k < cb.n; k++) {
        bx = L.carBayX(c, k); var xu = cb.bay0 + cb.d * 6.5, sx = -cb.d * PC.XS; pcX[c].push(bx);
        pcIn[c].push(makePath([[sx, cb.za], [cb.xa, cb.za], [cb.xa, PC.Zc], [bx, PC.Zc]], [4.5, 4.5], [PC.vStreet, PC.vConn, PC.vLane], PC.vStreet, 0, PC.acc, PC.brk, [PC.vArc, PC.vArc]));
        pcOut[c].push(makePath([[bx, PC.Zc], [xu, PC.Zc], [xu, PC.Zr], [cb.xb, PC.Zr], [cb.xb, cb.zo], [sx, cb.zo]], [2, 2, 3.5, 4], [PC.vLane, PC.vTurn, PC.vLane, PC.vConn, PC.vStreet], 0, PC.vStreet, PC.acc, PC.brk, [PC.vTurn, PC.vTurn, PC.vArc, PC.vArc]));
      }
    }
    PC_PLAT.forEach(function (pl, pi) {
      for (var q = 0; q < pl[3]; q++) {
        k = pl[2] + q;
        var v = { id: pcVisits.length, c: pl[0], plat: pi, k: k, q: q, x: pcX[pl[0]][k], col: (pcVisits.length * 3 + pi) % 8, am: pl[1] < 600, late: !!pl[4], t0: pl[1] + q * PC.headway * sc };
        v.t1 = v.t0 + pcIn[v.c][k].T * sc; v.t2 = v.t1 + PC.dwell * sc; v.t3 = v.t2 + pcOut[v.c][k].T * sc;
        pcVisits.push(v);
      }
    });
    // the model: the boulevard car with a body colour placeholder, plus a flat dark blob under it (the cars cast no real shadow: that would cost a second draw call)
    var ly = new Layer(100000), ph = C('#FF00FF');
    carBody(ly, 0, 0, 0, '#FF00FF'); box(ly, 0, 0.09, 0, 4.7, 0.02, 2.1, '#30333B', 0, null);
    var g = ly.build(matPlain, false, false, null)[0].geometry, bp = g.attributes.position.array, bn = g.attributes.normal.array, bc = g.attributes.color.array, bi = g.index.array;
    pcNv = g.attributes.position.count; pcNi = bi.length;
    for (i = 0; i < pcNv; i++) if (Math.abs(bc[i * 3] - ph.r) < 1e-4 && Math.abs(bc[i * 3 + 1] - ph.g) < 1e-4 && Math.abs(bc[i * 3 + 2] - ph.b) < 1e-4) pcBody.push(i);
    // slots needed = the most cars active at once
    var ev = [], cur = 0, mx = 0;
    pcVisits.forEach(function (v) { ev.push([v.t0, 1], [v.t3, -1]); });
    ev.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    ev.forEach(function (e) { cur += e[1]; if (cur > mx) mx = cur; });
    pcSlots = mx + 1;
    var pos = new Float32Array(pcSlots * pcNv * 3), nor = new Float32Array(pcSlots * pcNv * 3), col = new Float32Array(pcSlots * pcNv * 3), idx = (pcSlots * pcNv > 65000) ? new Uint32Array(pcSlots * pcNi) : new Uint16Array(pcSlots * pcNi);
    for (j = 0; j < pcSlots; j++) {
      col.set(bc, j * pcNv * 3);
      for (i = 0; i < pcNi; i++) idx[j * pcNi + i] = bi[i] + j * pcNv;
    }
    pcBase = { p: new Float32Array(bp), n: new Float32Array(bn), c: new Float32Array(bc) };
    var mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    mg.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    mg.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    mg.setIndex(new THREE.BufferAttribute(idx, 1)); mg.setDrawRange(0, 0);
    mg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 75), 235);
    pcMesh = new THREE.Mesh(mg, matPlain); pcMesh.castShadow = false; pcMesh.receiveShadow = true; pcMesh.visible = false; pcMesh.frustumCulled = true;
    scene.add(pcMesh);
    for (j = 0; j < pcSlots; j++) { pcSlotVis.push(-1); pcAct.push({ v: null, on: false, x: 0, z: 0, rot: 0, spd: 0, ph: 0, stopped: false }); }
    W.pcar = { P: PC, curbs: PC_CURB, plat: PC_PLAT, visits: pcVisits, state: pcState, bayX: pcX, inn: pcIn, out: pcOut, mesh: pcMesh, nv: pcNv, ni: pcNi, slots: pcSlots, active: pcAct };
    W.carVisits = pcVisits;
    pcGate = []; pcVisits.forEach(function (v) { var g = pcGate[v.plat]; if (!g) pcGate[v.plat] = [v.c, v.t0, v.t0]; else { if (v.t0 < g[1]) g[1] = v.t0; if (v.t0 > g[2]) g[2] = v.t0; } });
  }
  // lane 89 at the west junction: the game minutes in which a bus or a parents' car has its body across the lane near x -67 .. -52 (turning in from lane 93,
  // or turning out of the connector into the lane), read off the timetable once, as sorted blocks wbS[i] .. wbE[i]; street cars wait before such a block and go through between two of them
  var wbS = [], wbE = [], wbN = 0, wbI = 0, wbOK = false;
  function wbHit(x, z, rot, hl, hw) {
    var c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)), ex = hl * c + hw * s, ez = hl * s + hw * c;
    if (!(Math.abs(z - 89) < ez + 1.0 && x + ex > -70 && x - ex < -52)) return false;
    return !(c > 0.9 && Math.cos(rot) < 0);      // (a car driving along the lane westwards is a leader to follow, not a crossing)
  }
  function wbBuild() {
    var iv = [], o = { x: 0, z: 0, rot: 0, hidden: false }, i, k, t, v = null, a1 = 1e9, b1 = -1e9, a2 = 1e9, b2 = -1e9, a, b, sc = W.busSched, w, ws;
    wbOK = true;
    for (i = 0; i < pcVisits.length && !v; i++) if (pcVisits[i].c === 1) v = pcVisits[i];
    if (v) {      // every west visit crosses at the same moment after it starts and merges at the same moment before it ends: sample one
      for (t = v.t0; t < Math.min(v.t1, v.t0 + 10); t += 0.02) { pcState(v, t, o); if (o.ph === 1 && wbHit(o.x, o.z, o.rot, 2.1, 1.0)) { a1 = Math.min(a1, t - v.t0); b1 = Math.max(b1, t - v.t0); } }
      for (t = Math.max(v.t2, v.t3 - 10); t < v.t3; t += 0.02) { pcState(v, t, o); if (o.ph === 3 && wbHit(o.x, o.z, o.rot, 2.1, 1.0)) { a2 = Math.min(a2, t - v.t3); b2 = Math.max(b2, t - v.t3); } }
      for (i = 0; i < pcVisits.length; i++) if (pcVisits[i].c === 1) {
        if (b1 >= a1) iv.push([pcVisits[i].t0 + a1 - 0.02, pcVisits[i].t0 + b1 + 0.02]);
        if (b2 >= a2) iv.push([pcVisits[i].t3 + a2 - 0.02, pcVisits[i].t3 + b2 + 0.02]);
      }
    }
    for (k = 0; sc && k < 2; k++) for (w = 0; w < 2; w++) {
      a = 1e9; b = -1e9; ws = w ? [sc[k].aIn, sc[k].aPark] : [sc[k].mIn, sc[k].mPark];
      for (t = ws[0]; t < ws[1]; t += 0.02) { W.busState(k, t, o); if (!o.hidden && wbHit(o.x, o.z, o.rot, 5.3, 1.3)) { a = Math.min(a, t); b = Math.max(b, t); } }
      if (b >= a) iv.push([a - 0.02, b + 0.02]);
    }
    iv.sort(function (p, q) { return p[0] - q[0]; });
    wbN = 0;
    for (i = 0; i < iv.length; i++) {
      if (wbN && iv[i][0] - wbE[wbN - 1] < 1.3) wbE[wbN - 1] = Math.max(wbE[wbN - 1], iv[i][1]);      // (a street car needs about 4 s from a standing start to get through, a shorter gap is no gap)
      else { wbS[wbN] = iv[i][0]; wbE[wbN] = iv[i][1]; wbN++; }
    }
    W.westBlocks = { s: wbS, e: wbE, n: wbN };
  }
  // which cars are on the road at game minute t: fills pcAct[0..pcN-1]; returns the count
  var pcT = 0, PC_GROW = 1.2 * BUS_MIN_PER_SEC;       // game minute of the cars now collected; a car grows in / shrinks out over its first / last 1.2 real seconds (drawing only: the logic keeps the true position and size)
  function pcCollect(t) {
    var n = 0, i, v, a;
    pcT = t;
    for (i = 0; i < pcVisits.length; i++) {
      v = pcVisits[i]; if (t < v.t0 || t >= v.t3) continue;
      if (n >= pcSlots) break;
      a = pcAct[n]; pcState(v, t, a); a.v = v; n++;
    }
    pcN = n; return n;
  }
  var pcFr = new THREE.Frustum(), pcPM = new THREE.Matrix4(), pcWr = [], pcStale = true, pcDF = 0, pcDT = 0, pcSp = new THREE.Sphere(new THREE.Vector3(), 4);
  function pcDraw(cam) {
    var n = pcN, j, i, a, g = pcMesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color, bp = pcBase.p, bn = pcBase.n, nv = pcNv, dirty = false;
    if (!n) { if (pcMesh.visible) pcMesh.visible = false; pcStale = true; return; }
    var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, bs = g.boundingSphere, hx, hz;
    for (j = 0; j < n; j++) { a = pcAct[j]; if (a.x < x0) x0 = a.x; if (a.x > x1) x1 = a.x; if (a.z < z0) z0 = a.z; if (a.z > z1) z1 = a.z; }
    hx = (x1 - x0) * 0.5; hz = (z1 - z0) * 0.5; bs.center.set((x0 + x1) * 0.5, 1, (z0 + z1) * 0.5); bs.radius = Math.sqrt(hx * hx + hz * hz + 1) + 4;
    if (cam.projectionMatrix && cam.matrixWorldInverse) { cam.updateMatrixWorld(); pcPM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); pcFr.setFromProjectionMatrix(pcPM); if (pcFr.intersectsSphere(bs)) { for (j = 0, i = 0; j < n && !i; j++) { pcSp.center.set(pcAct[j].x, 1, pcAct[j].z); i = pcFr.intersectsSphere(pcSp) ? 1 : 0; } } else i = 0; if (!i) { pcMesh.visible = false; pcStale = true; return; } }
    pcMesh.visible = true;
    if (pos.updateRange.count === -1) { pcDF = 0; pcDT = 0; }
    var f0 = 1e9, f1 = -1, pa = pos.array, na = nor.array, c, s, o, k3, o3, cc, cb, sc, e;
    for (j = 0; j < n; j++) {
      a = pcAct[j];
      if (pcSlotVis[j] !== a.v.id) {
        cc = C(CAR_COLS[a.v.col]); cb = col.array; o3 = j * nv * 3;
        cb.set(pcBase.c, o3);
        for (i = 0; i < pcBody.length; i++) { cb[o3 + pcBody[i] * 3] = cc.r; cb[o3 + pcBody[i] * 3 + 1] = cc.g; cb[o3 + pcBody[i] * 3 + 2] = cc.b; }
        pcSlotVis[j] = a.v.id; dirty = true;
      }
      sc = 1; e = pcT - a.v.t0; if (e < PC_GROW) sc = e / PC_GROW; e = (a.v.t3 - pcT) / PC_GROW; if (e < sc) sc = e;
      if (sc < 1) { sc = sc > 0 ? sc * sc * (3 - 2 * sc) : 0; }
      if (a.ph === 2 && sc === 1 && !pcStale && pcWr[j] === a.v.id) continue;
      pcWr[j] = a.ph === 2 && sc === 1 ? a.v.id : -1;
      if (j < f0) f0 = j; f1 = j;
      c = Math.cos(a.rot); s = Math.sin(a.rot); o = j * nv * 3;
      for (i = 0; i < nv; i++) {
        k3 = i * 3;
        pa[o + k3] = a.x + (bp[k3] * c + bp[k3 + 2] * s) * sc; pa[o + k3 + 1] = bp[k3 + 1] * sc; pa[o + k3 + 2] = a.z + (bp[k3 + 2] * c - bp[k3] * s) * sc;
        na[o + k3] = bn[k3] * c + bn[k3 + 2] * s; na[o + k3 + 1] = bn[k3 + 1]; na[o + k3 + 2] = -bn[k3] * s + bn[k3 + 2] * c;
      }
    }
    pcStale = false;
    if (f1 >= 0) {
      f0 *= nv * 3; f1 = (f1 + 1) * nv * 3;
      if (pcDT > pcDF) { if (pcDF < f0) f0 = pcDF; if (pcDT > f1) f1 = pcDT; }
      pcDF = f0; pcDT = f1;
      pos.updateRange.offset = f0; pos.updateRange.count = f1 - f0; nor.updateRange.offset = f0; nor.updateRange.count = f1 - f0;
      pos.needsUpdate = true; nor.needsUpdate = true;
    }
    if (dirty) { col.updateRange.offset = 0; col.updateRange.count = n * nv * 3; col.needsUpdate = true; }
    g.setDrawRange(0, n * pcNi);
  }
  // a moving bus or parent's car never drives through the player (its position comes from the timetable alone, so it cannot wait):
  // ahead of it the player glides sideways out of its lane; inside its box (time jumps, turns) or against a stopped one the player is pushed out like from a wall
  function vehPush(vx, vz, rot, spd, front, rear, hw, cdt) {
    var pl = S.player, dx, dz, lim, c, s, lx, lz, ex, fr, rr, sg, alz, nx, nz, ax, az, mv = false, look, st, px, pz, r, moving = spd > 0.05;
    if (!pl || pl.level !== 0 || pl.inside || pl.seat) return;
    dx = pl.x - vx; dz = pl.z - vz; lim = front + 9; if (dx * dx + dz * dz > lim * lim) return;
    c = Math.cos(rot); s = Math.sin(rot);
    lx = dx * c - dz * s; lz = dx * s + dz * c;
    ex = hw + 0.45; fr = front + 0.35; rr = rear + 0.35; alz = Math.abs(lz); sg = lz < 0 ? -1 : 1;
    if (alz >= ex || lx <= -rr || lx >= fr + (moving ? 7 : 0)) return;
    nx = lx; nz = lz; ax = lx; az = -sg * ex;
    if (lx < fr) {
      px = Math.min(fr - lx, lx + rr); pz = ex - alz;
      if (moving ? (lx < (fr - rr) * 0.5 && lx + rr < pz) : px < pz) {
        if (!moving && fr - lx < lx + rr) { nx = fr; ax = -rr; } else { nx = -rr; ax = moving ? lx : fr; }
        az = moving ? sg * ex : lz;
      } else nz = sg * ex;
      mv = true;
    } else {
      look = Math.min(7, Math.max(1.2, spd * 0.9));
      if (fr + look > lx && cdt > 0) { st = Math.min(4.5 * cdt, ex - alz); nz = sg * (alz + st); mv = true; }
    }
    if (!mv) return;
    pl.x = vx + nx * c + nz * s; pl.z = vz - nx * s + nz * c;
    r = L.resolve(pl.x, pl.z, 0.35, false, pl.level); pl.x = r.x; pl.z = r.z;
    dx = pl.x - vx; dz = pl.z - vz; lx = dx * c - dz * s; lz = dx * s + dz * c;
    if (lx > -rr + 0.03 && lx < fr - 0.03 && Math.abs(lz) < ex - 0.03) {
      nx = vx + ax * c + az * s; nz = vz - ax * s + az * c;
      r = L.resolve(nx, nz, 0.35, false, pl.level);
      dx = r.x - vx; dz = r.z - vz; lx = dx * c - dz * s; lz = dx * s + dz * c;
      if (!(lx > -rr + 0.03 && lx < fr - 0.03 && Math.abs(lz) < ex - 0.03)) { pl.x = r.x; pl.z = r.z; }
    }
  }

  // ------------------------------------------------------------------ per-frame
  var swingT = 0, oX = [], oZ = [], oRot = [], oSpd = [], oHL = [], oHW = [], oJ = [];
  // the swings belong to the simulation (the children on them sit where the seat is): advanced once per simulation step by people.js (P.stepHook), never once per drawn frame
  var swT = 0;
  W.swingStep = function (dt) {
    swT += dt;
    W.ctx.dyn.forEach(function (d) { if (d.type === 'swing') { var sd = d.sd; sd.amp += (sd.target - sd.amp) * Math.min(1, dt * 0.8); sd.th = Math.sin(swT * 1.9 + sd.phase) * sd.amp; d.node.rotation.x = sd.th; } });
  };
  W.update = function (dt, camera, player) {
    swingT += dt;
    cut.uWind.value = swingT; birdUpdate(dt);
    var ctx = W.ctx;
    if (ctx_clouds) ctx_clouds.position.x = (swingT * 1.5) % 400;
    if (W.flag && camera.position.distanceToSquared(W.flag.position) < 25600) waveFlag(swingT);
    updateBuses(player);
    if (W.sky) W.sky.position.copy(camera.position);
    if (S.people && S.people.clock && S.interior && S.interior.updateClocks) S.interior.updateClocks(S.people.clock.t);
    if (S.people && S.people.clock && S.interior && S.interior.updateBoards) S.interior.updateBoards(S.people.clock.t);
    var cdt = dt * (S.people && S.people.clock && S.people.clock.fast ? 5 : 1), tNow = S.people && S.people.clock ? S.people.clock.t : 0, ob, on = 0;
    var tt = tNow + (player ? 0 : cdt * BUS_MIN_PER_SEC), gIn = [false, false], gOut = [false, false], pv;
    pcCollect(tt); pcDraw(camera);
    // (pushed out of one vehicle the player can end up inside the next one of a platoon: a second pass settles that; the sideways glide is applied once only)
    var pl0 = S.player, ppx = pl0 ? pl0.x : 0, ppz = pl0 ? pl0.z : 0;
    for (var vp = 0; vp < 2; vp++) {
      for (ob = 0; ob < 2; ob++) if (busAct[ob]) vehPush(busX[ob], busZ[ob], busRot[ob], busSpd[ob], 5.8, 5.2, 1.3, vp ? 0 : cdt);
      for (ob = 0; ob < pcN; ob++) vehPush(pcAct[ob].x, pcAct[ob].z, pcAct[ob].rot, pcAct[ob].spd, PC.hl, PC.hl, PC.hw, vp ? 0 : cdt);
      if (!pl0 || (pl0.x === ppx && pl0.z === ppz)) break;
      ppx = pl0.x; ppz = pl0.z;
    }
    // street cars are held back upstream while a platoon of parents' cars is entering the street (they would end up squeezed between two of them) or leaving it
    for (ob = 0; ob < pcGate.length; ob++) { pv = pcGate[ob]; if (pv && tt >= pv[1] - 2.0 && tt <= pv[2] + 0.5) gIn[pv[0]] = true; }
    for (ob = 0; ob < pcN; ob++) if (pcAct[ob].ph === 3) { if (pcAct[ob].v.c === 0 ? (pcAct[ob].x > 62 && pcAct[ob].x < 130 && pcAct[ob].z > 62 && pcAct[ob].z < 92) : (pcAct[ob].x < -35 && pcAct[ob].x > -90 && pcAct[ob].z > 62 && pcAct[ob].z < 88)) gOut[pcAct[ob].v.c] = true; }
    // everything moving that the street cars must make way for: the two buses, and the parents' cars that are on the connector or the street
    for (ob = 0; ob < 2; ob++) if (busAct[ob]) {
      oX[on] = busX[ob]; oZ[on] = busZ[ob]; oRot[on] = busRot[ob]; oSpd[on] = busSpd[ob]; oHL[on] = 5.3; oHW[on] = 1.3;
      oJ[on] = busLeave[ob] ? (busX[ob] > 86 && busX[ob] < 125 ? 1 : -1) : (busX[ob] > -105 && busX[ob] < -35 ? 0 : -1); on++;
    }
    for (ob = 0; ob < pcN; ob++) if (pcAct[ob].z > 66) {
      oX[on] = pcAct[ob].x; oZ[on] = pcAct[ob].z; oRot[on] = pcAct[ob].rot; oSpd[on] = pcAct[ob].spd; oHL[on] = PC.hl + 1.0; oHW[on] = PC.hw + 0.7;
      oJ[on] = pcAct[ob].z > 70 ? (pcAct[ob].v.c === 0 ? (pcAct[ob].ph === 3 && pcAct[ob].x > 80 && pcAct[ob].x < 125 && pcAct[ob].z < 92 ? 1 : -1) : (pcAct[ob].ph === 1 && pcAct[ob].x < -40 && pcAct[ob].x > -105 ? 0 : -1)) : -1; on++;
    }
    var wbBusy = false, wbNext = 1e9;
    if (!wbOK && pcVisits.length && W.busSched) wbBuild();
    if (wbN) {
      while (wbI > 0 && wbE[wbI - 1] > tt) wbI--;
      while (wbI < wbN && wbE[wbI] <= tt) wbI++;
      if (wbI < wbN && wbS[wbI] <= tt) { wbBusy = true; wbNext = wbI + 1 < wbN ? wbS[wbI + 1] : 1e9; } else wbNext = wbI < wbN ? wbS[wbI] : 1e9;
    }
    movingCars.forEach(function (c, ci) {
      var m = c.mesh, sp = c.speed, pbrake = false, inj = false, nudge = false;
      if (player) {
        var ax = (player.x - m.position.x) * c.dir, az = Math.abs(player.z - m.position.z);
        if (ax > 0 && ax < 10 && az < 2.5) pbrake = true;
      }
      var hd = 1e9;
      if (c.z === 89 && c.dir < 0) { if (gIn[0]) hd = Math.min(hd, m.position.x - 215); if (gOut[1]) hd = Math.min(hd, m.position.x + 5); }
      else if (c.z === 93 && c.dir > 0) { if (gIn[1]) hd = Math.min(hd, -215 - m.position.x); if (gOut[0]) hd = Math.min(hd, 60 - m.position.x); }
      if (hd >= 0 && hd < 3) sp = 0;
      if (wbN && c.dir < 0 && c.z === 89) {
        // west junction, lane 89: wait at x -51.8 unless the zone (to x -70.3) can be crossed before the next block, and is free of other street cars; once past the line, hurry out
        var wx = m.position.x;
        if (wx > -52.0) {
          var wgo = !wbBusy && tt + (wx + 70.3) / 5 * BUS_MIN_PER_SEC + 0.15 < wbNext;
          for (var wi = 0; wgo && wi < movingCars.length; wi++) { var wc = movingCars[wi]; if (wc !== c && wc.z === 89 && wc.dir < 0 && wc.mesh.position.x < wx && wc.mesh.position.x > -76.3 && wc.mesh.position.x < -51.8) wgo = false; }
          if (!wgo) sp = Math.min(sp, wx - -51.8 <= 0.3 ? 0 : (wx - -51.8) * 1.5);
        } else if (wx > -90.3 && (wbBusy || wbNext - tt < 3)) { sp = Math.max(sp, 8); inj = true; }      // hurry out only when a car line is running or about to
      }
      if (on) {
        // the junction a bus is about to use (west when arriving, east when leaving) is kept clear from shortly before it gets there until 25 m after:
        // cars outside wait at the edge, cars already inside hurry out
        // (lane 89 at the west junction is not handled here: the timetable table below keeps it clear)
        if (c.z > 85 && c.z < 95) for (var jn = 0; jn < 2; jn++) {
          if (jn === 0 && c.dir < 0 && wbN > 0) continue;
          var jx = jn ? 100 : -60, claimed = false;
          for (bk = 0; bk < on; bk++) if (oJ[bk] === jn) claimed = true;
          if (!claimed) continue;
          var jf = m.position.x + c.dir * 2.4, j0 = jx - 14, j1 = jx + 14;
          if (m.position.x > j0 && m.position.x < j1) sp = Math.max(sp, 8);
          else if ((c.dir > 0 && jf > j0 - 1.5 && jf < j1) || (c.dir < 0 && jf < j1 + 1.5 && jf > j0)) sp = 0;
        }
        // never drive through a moving bus or car: stay behind one that is ahead, get out of the way of one coming up behind (a car held up in front wins over one pushing from behind)
        var spB = -1, spA = 1e9;
        for (var pass = 0; pass < 2; pass++) for (var bk = 0; bk < on; bk++) {
          var cr = Math.cos(oRot[bk]), sr = Math.sin(oRot[bk]), ex = oHL[bk] * Math.abs(cr) + oHW[bk] * Math.abs(sr), ez = oHL[bk] * Math.abs(sr) + oHW[bk] * Math.abs(cr);
          if (Math.abs(oZ[bk] - c.z) >= 2.2 + ez) continue;
          var ah = (oX[bk] - m.position.x) * c.dir;
          if (pass === 0) {
            if (ah <= 0 && -ah < 8 + ex && cr * c.dir > 0.5) { if (oSpd[bk] > spB) spB = oSpd[bk]; if (-ah < ex + 4 && !pbrake) nudge = true; if (-ah < ex + 2.2 && !pbrake) m.position.x += c.dir * Math.min(1, ex + 3.2 + ah); }   // closing from behind: speed up first; the last resort is a push of 1 m at most (a bigger shove is only ever needed after a time jump)
          } else if (ah > 0) {
            var cd = cr * c.dir;
            if ((cd < -0.5 && Math.abs(oZ[bk] - c.z) > 2.5) || (inj && cd < 0.5)) continue;   // beside the lane and heading against it (a turning car whose box only reaches over), or crossing while the car is hurrying out past a merging car: not an obstacle
            if (ah < 9 + ex) { var fs = cd > 0.5 ? oSpd[bk] : 0; if (ah < ex + 2.7) fs = Math.max(0, fs - 1.5); if (fs < spA) spA = fs; }
            if (ah < ex + 1.7) m.position.x -= c.dir * Math.min(1, ex + 2.7 - ah);   // too close to a vehicle ahead: the car is moved back by 1 m at most
          }
        }
        if (spB >= 0) sp = Math.max(sp, nudge ? spB + 2 : spB);
        if (spA < 1e9) sp = Math.min(sp, spA);
      }
      // a faster car that closes up on a slower one in its lane trades cruising speeds with it (the one ahead pulls away, the one behind drops back), so cars never drive through each other
      for (var si = 0; si < movingCars.length; si++) {
        var sc = movingCars[si];
        if (sc === c || sc.z !== c.z || sc.dir !== c.dir || sc.speed >= c.speed) continue;
        var sd = (sc.mesh.position.x - m.position.x) * c.dir;
        if (sd < 0) sd += 660;
        if (sd >= 0 && sd < 8) { var ts = c.speed; c.speed = sc.speed; sc.speed = ts; break; }
      }
      // stop behind a car that is standing still just ahead in the same lane
      for (var oi = 0; oi < movingCars.length; oi++) {
        var oc = movingCars[oi];
        if (oc === c || oc.z !== c.z || oc.dir !== c.dir || !(oc.v < 0.5)) continue;
        var od = (oc.mesh.position.x - m.position.x) * c.dir;
        if (od < 0) od += 660;
        if (od > 0.5 && od < 7) { sp = 0; break; }
      }
      // car-following: keep 4.6 m (centre to centre) behind the nearest car ahead in the lane; never move closer than that, so no teleport is needed
      var fg = 1e9, fv = 0;
      for (var fi = 0; fi < movingCars.length; fi++) {
        var fc = movingCars[fi];
        if (fc === c || fc.z !== c.z || fc.dir !== c.dir) continue;
        var fd = (fc.mesh.position.x - m.position.x) * c.dir;
        if (fd < 0 || (fd === 0 && fi < ci)) fd += 660;
        if (fd < fg) { fg = fd; fv = fc.v; }
      }
      if (fg < 12) { var fe = fg - 4.6; sp = fe <= 0 ? 0 : Math.min(sp, fe / cdt, fv + 1.5 * fe); }
      // the player brake comes last so that nothing can override it
      if (pbrake) sp = 0;
      c.v = sp;
      m.position.x += c.dir * sp * cdt;
      if (m.position.x > 330) m.position.x = -330; else if (m.position.x < -330) m.position.x = 330;
    });
  };
})();
