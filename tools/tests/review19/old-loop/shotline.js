// screenshot of a class's duty teacher walking up to her door line.  node shotline.js <root> <seed> <cls> <tStop> <out.png>
const lib = require('/home/user/elementary-3d/tools/tests/lib.js');
lib.main(async ({ open, args }) => {
  const [seed, cid, tStop, out] = [+args[0], args[1], +args[2], args[3]];
  const pg = await open(seed);
  await pg.setViewportSize({ width: 1280, height: 720 });
  const info = await pg.evaluate(({ cid, tStop }) => {
    const C = CAMPUS, P = C.people, clock = P.clock, cl = C.layout.classes.find(q => q.id === cid), t = cl.teacher, d = C.nav.dline[cid];
    C.debug.setTime(696 / 60);
    C.debug.simulate((tStop - clock.t) / clock.minPerSec, 0.05);
    const mid = d.slots[Math.floor(d.slots.length / 2)];
    C.player.hideAvatar = true;
    C.debug.teleport(mid.x + d.into * 0.9, mid.z, cl.room.level);
    C.debug.setYaw(d.dir > 0 ? Math.PI : 0, 0.75, 7.5);
    return { t: +clock.t.toFixed(2), teacher: [+t.x.toFixed(2), +t.z.toFixed(2), t.ctx, t.moving], st: cl.dl ? cl.dl.st : null, mid: [mid.x, mid.z], dir: d.dir, into: d.into };
  }, { cid, tStop });
  await pg.evaluate(() => { window.__frame(); window.__frame(); });
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: out });
  console.log(JSON.stringify(info));
});
