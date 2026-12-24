// item 63 checks.  node chk63.js <root> <seed0> <seed1>
//  flips: how often a teacher's ctx changes between 'escort:lunch' and 'home' (640..800), worst teacher
//  overlap: steps on which two standing adults are closer than 0.3 m (same level), 640..820, with examples
const lib = require('/home/user/elementary-3d/tools/tests/lib.js');
lib.main(async ({ open, args }) => {
  for (const seed of lib.seeds(args)) {
    const pg = await open(seed);
    const r = await pg.evaluate(() => {
      const C = CAMPUS, P = C.people, clock = P.clock, staff = P.list.filter(n => n.kind === 'staff'), teachers = staff.filter(n => n.role === 'Teacher');
      C.debug.setTime(640 / 60);
      const prev = new Map(teachers.map(t => [t, t.ctx])), flips = {}, ex = [], seen = {};
      let ovSteps = 0;
      C.debug.simulate((820 - clock.t) / clock.minPerSec, 0.05, () => {
        for (const t of teachers) {
          const a = prev.get(t), b = t.ctx;
          if (a !== b) { if ((a === 'escort:lunch' && b === 'home') || (a === 'home' && b === 'escort:lunch')) flips[t.cls.id] = (flips[t.cls.id] || 0) + 1; prev.set(t, b); }
        }
        const st = staff.filter(n => !n.hidden && !n.moving && !n.path);
        let hit = false;
        for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) {
          const a = st[i], b = st[j]; if (a.level !== b.level) continue;
          const d = Math.hypot(a.x - b.x, a.z - b.z);
          if (d < 0.3) { hit = true; const k = a.id + ':' + b.id; if (!seen[k] && ex.length < 6) { seen[k] = 1; ex.push([+clock.t.toFixed(2), a.role, a.cls ? a.cls.id : '', b.role, b.cls ? b.cls.id : '', +d.toFixed(2), +a.x.toFixed(1), +a.z.toFixed(1)]); } }
        }
        if (hit) ovSteps++;
      });
      const worst = Object.entries(flips).sort((x, y) => y[1] - x[1]).slice(0, 4);
      return { flipTotal: Object.values(flips).reduce((s, v) => s + v, 0), worst, overlapSec: +(ovSteps * 0.05).toFixed(2), ex };
    });
    console.log(JSON.stringify(Object.assign({ seed }, r)));
  }
});
