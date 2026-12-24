// The phone picture draws only the people in view (js/people.js, packDraw): node tools/tests/packed.js <root>
// Turns the camera round at several places and times and checks, frame by frame, that everybody whose figure is on
// screen is drawn and that the drawn copies match the fixed per-character slots (matrices and colours).
const lib = require('./lib');
lib.main(async ({ open }) => {
  const pg = await open(0, { context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } });
  const scenes = [['classroom', 9.5, -35, 3.5], ['cafeteria', 11.2, -6, 26], ['playground', 11.5, -10, -55], ['front', 7.75, 2, 58], ['afternoon', 15.1, 2, 58], ['far corner', 11.5, 100, -91]];      // (far corner: classes on the big field 140 to 220 m away must not vanish)
  let allSlots = 0, frames = 0;
  for (const [name, time, x, z] of scenes) {
    const r = await pg.evaluate(([time, x, z]) => {
      const D = CAMPUS.debug, P = CAMPUS.people, out = { onScreen: 0, missing: 0, wrong: 0, drawn: 0, slots: 0, frames: 0 };
      D.setTime(time); D.teleport(x, z, 0);
      const v = new THREE.Vector3(), cam = D.cameraObj();
      for (let f = 0; f < 48; f++) {
        D.setYaw((f % 24) * Math.PI / 12 + (f > 23 ? Math.PI : 0), 0.35, f % 7 ? 7.5 : 3);
        window.__frame(); window.__frame(); out.frames++;
        cam.updateMatrixWorld();
        const npcs = P.list, parts = P.parts();
        for (const n of npcs) {
          if (n.hidden || n.cull) continue;
          v.set(n.x, n.y + 0.6, n.z); if (v.distanceTo(cam.position) > 130 && CAMPUS.layout.insideBuilding(n.x, n.z, n.level)) continue;
          v.project(cam); if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1 || v.z < -1) continue;
          out.onScreen++; if (!n.inView) out.missing++;
        }
        for (const key in parts) {
          const src = parts[key], copy = src.children[0]; if (!copy) continue;
          const a = src.instanceMatrix.array, b = copy.instanceMatrix.array, per = src.instanceMatrix.count >= 2 * npcs.length && key !== 'pack' ? 2 : 1;
          let k = 0;
          const end = key === 'tuft' ? null : src.instanceMatrix.count;
          if (end === null) { out.drawn += copy.count; continue; }      // (tuft slots are not one per character)
          for (let i = 0; i < end; i++) {
            if (!a[i * 16] && !a[i * 16 + 1] && !a[i * 16 + 2]) continue;
            const c = Math.floor(i / per); if (c < npcs.length && !npcs[c].inView) continue;
            for (let j = 0; j < 16; j++) if (a[i * 16 + j] !== b[k * 16 + j]) { out.wrong++; break; }
            if (src.instanceColor) for (let j = 0; j < 3; j++) if (src.instanceColor.array[i * 3 + j] !== copy.instanceColor.array[k * 3 + j]) { out.wrong++; break; }
            k++;
          }
          if (k !== copy.count) out.wrong++;
          out.drawn += copy.count; out.slots += src.instanceMatrix.count;
          if (src.count !== 0) out.wrong++;
        }
      }
      return out;
    }, [time, x, z]);
    console.log(JSON.stringify({ name, ...r }));
    if (!r.onScreen) lib.fail(name + ': nobody on screen, nothing was checked');
    if (r.missing) lib.fail(name + ': ' + r.missing + ' people on screen were not drawn');
    if (r.wrong) lib.fail(name + ': ' + r.wrong + ' drawn copies differ from their slots');
    if (!r.slots || r.drawn > r.slots / 2) lib.fail(name + ': more than half the slots drawn (' + r.drawn + ' of ' + r.slots + ')');
  }
});
