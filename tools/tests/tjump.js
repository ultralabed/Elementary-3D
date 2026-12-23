// Time jumps around the door lines after recess: does anything break when the clock is set into the middle of them?
//   node tools/tests/tjump.js <root> [seed=0]
// For each wave (class starts 715, 740, 765, 790, 815) and offset (game minutes from that start) a fresh page is loaded,
// the time is set to start + offset and 150 real seconds are simulated (dt 0.05). One line per case:
//   jump     = the biggest move of anybody in one step, m (first step after the jump not counted), jumpWho = [name, minute]
//   unseated = children of the wave who never sat within 0.6 m of their own seat spot during the run (it ends after start + 6),
//              whatever their `dest` says
//   wrongDest = children who sit at their own seat while their `dest` is something else (wrongDestWho names the first few)
//   upAtEnd  = children who did sit down but are up again when the run ends (a trip to the water fountain, say)
//   outdoors = classes whose yard-duty teacher was outdoors at any time after start + 2.5
//   errors   = console and page errors during the run
// Exit code 1 when a check below does not hold (over all cases); jump and upAtEnd are for comparison only.
const lib = require('./lib');

const MAX = { unseated: 0, wrongDest: 0, outdoors: 0, errors: 0 };

lib.main(async ({ open, args }) => {
  const seed = +(args[0] || 0), all = { seed, summary: true, cases: 0, worstJump: 0, unseated: 0, wrongDest: 0, upAtEnd: 0, outdoors: 0, errors: 0 };
  for (const start of [715, 740, 765, 790, 815]) for (const off of [-10, -6, -4.5, -3, -1.5, -0.5, 1]) {
    const pg = await open(seed), errors = [];
    pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    pg.on('pageerror', e => errors.push(String(e)));
    const res = await pg.evaluate(({ start, off }) => {
      const C = CAMPUS, P = C.people, clock = P.clock, L = C.layout;
      C.debug.setTime((start + off) / 60);
      const classes = L.classes.filter(cl => P.blocks[cl.teacher.group].some(x => x[0] === start && x[1] === 'class'));
      const prev = new Map(), out = new Set(), sat = new Set(), wrong = new Set();
      const kids = [].concat(...classes.map(cl => cl.students.map(n => ({ n, cl, seat: C.nav.spots['seat:' + cl.id][n.seatIdx] }))));
      const atSeat = k => k.n.level === k.cl.room.level && Math.hypot(k.n.x - k.seat.x, k.n.z - k.seat.z) < 0.6;
      const sits = k => !k.n.hidden && !k.n.path && k.n.sit > 0.5 && atSeat(k);
      let step = 0, jump = 0, who = null;
      C.debug.simulate(150, 0.05, () => {
        step++;
        for (const k of kids) if (sits(k)) { sat.add(k); if (k.n.dest !== k.seat) wrong.add(k); }
        for (const n of P.list) {
          const p = prev.get(n);
          if (p && !n.hidden && step > 1) { const d = Math.hypot(n.x - p[0], n.z - p[1]); if (d > jump) { jump = d; who = [n.name, +clock.t.toFixed(2)]; } }
          prev.set(n, n.hidden ? null : [n.x, n.z]);
        }
        if (clock.t > start + 2.5) for (const cl of classes) { const t = cl.teacher; if (t.sup && !t.hidden && !L.insideBuilding(t.x, t.z, t.level)) out.add(cl.id); }
      });
      const un = kids.filter(k => !sat.has(k)), up = kids.filter(k => sat.has(k) && !sits(k));
      const names = list => list.slice(0, 4).map(k => [k.cl.id, k.n.name]);
      return {
        classes: classes.length, jump: +jump.toFixed(3), jumpWho: who, unseated: un.length, unseatedWho: names(un),
        wrongDest: wrong.size, wrongDestWho: names([...wrong]), upAtEnd: up.length, outdoors: [...out]
      };
    }, { start, off });
    console.log(JSON.stringify(Object.assign({ seed, start, off }, res, { errors })));
    all.cases++; all.worstJump = Math.max(all.worstJump, res.jump); all.unseated += res.unseated; all.wrongDest += res.wrongDest; all.upAtEnd += res.upAtEnd; all.outdoors += res.outdoors.length; all.errors += errors.length;
  }
  console.log(JSON.stringify(all));
  for (const k in MAX) if (all[k] > MAX[k]) lib.fail(k + ' ' + all[k] + ' > ' + MAX[k]);
});
