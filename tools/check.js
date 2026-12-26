// Runs the school in a headless browser, takes screenshots and prints numbers.
//
//   node tools/check.js <outdir> [--quick] [--extra='[{"name":"swing","time":11.5,"x":-10,"z":-55,"level":0,"yaw":0,"pitch":0.3,"dist":4}]']
//   --phone: run as a touch phone (390 x 844, touch events), so the game uses its phone picture
//   (an extra scene may also carry "eval": a line of script run in the page just before its screenshot)
//
// Needs Playwright (pre-installed in cloud sessions) and a local copy of three.js r128, because the CDN is not reachable
// from the test machine:   npm install --prefix tools three@0.128.0     (or set THREE_MIN to a three.min.js file)
//
// Exit code 1 means a console error or page error was seen. The numbers to compare between runs are draw calls,
// triangles and drawMs (average milliseconds for the pose update B.pose plus writing everybody's body-part matrices).
// It is the smallest of nine samples spread over at least 2 s, because the test machine has slow spells of about half a second in
// which the same work takes up to twice as long (in every version of the game, also with rendering off): one sample, and
// even the median of nine, sometimes lands in them; the smallest does not. drawMsMedian is there to show such a spell; do not compare it.
// renderMsAvg / renderMsP90 are the same block timed on 10 live frames and swing by about 1 ms on the test machine.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const out = path.resolve(args.find(a => !a.startsWith('--')) || 'shots');
const quick = args.includes('--quick');
const phone = args.includes('--phone');
const extraArg = args.find(a => a.startsWith('--extra='));
const extra = extraArg ? JSON.parse(extraArg.slice(8)) : [];
const three = [process.env.THREE_MIN, path.join(__dirname, 'node_modules/three/build/three.min.js')].find(p => p && fs.existsSync(p));
if (!three) { console.error('three.min.js not found: run  npm install --prefix tools three@0.128.0  or set THREE_MIN'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg' };
const srv = http.createServer((q, r) => {
  let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(d); } });
}).listen(0, main);

async function main() {
  const port = srv.address().port, errors = [], res = { scenes: {} };
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  async function open(url) {
    const pg = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } });
    pg.on('console', m => { if (m.type() === 'error') errors.push(url + ': ' + m.text()); });
    pg.on('pageerror', e => errors.push(url + ': ' + e));
    await pg.route('**/three.min.js', r => r.fulfill({ path: three }));
    await pg.goto('http://localhost:' + port + url);
    await pg.waitForFunction(() => !document.querySelector('#startBtn').disabled, { timeout: 120000 });
    await pg.click('#startBtn', { force: true }); await pg.waitForTimeout(2500);
    return pg;
  }
  const stats = pg => pg.evaluate(async () => {
    const a = [];                                // 10 frames: on a slow test machine every frame can take over a second
    await new Promise(done => { (function f() { a.push(CAMPUS.people.renderMs); if (a.length < 10) requestAnimationFrame(f); else done(); })(); });
    a.sort((x, y) => x - y); const s = CAMPUS.debug.getState();
    // spread over 2 s or more: the test machine has slow spells of about half a second (see drawMs above)
    let drawMs = null, drawMsMedian = null;
    if (CAMPUS.people.bench) {
      const v = [];
      for (let k = 0; k < 9; k++) { v.push(Math.min(CAMPUS.people.bench(80), CAMPUS.people.bench(80), CAMPUS.people.bench(80))); await new Promise(done => setTimeout(done, 250)); }
      v.sort((x, y) => x - y); drawMs = +v[0].toFixed(3); drawMsMedian = +v[4].toFixed(3);
    }
    return { place: s.place, clock: s.clock, calls: s.calls, triangles: s.triangles, renderMsAvg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), renderMsP90: +a[8].toFixed(2), npc: s.npcCount, drawMs, drawMsMedian };
  });
  // one scene: jump to a time and place, look in the given direction, screenshot, read the numbers
  async function scene(pg, s) {
    await pg.evaluate(s => { if (s.time !== undefined) CAMPUS.debug.setTime(s.time); CAMPUS.debug.teleport(s.x, s.z, s.level || 0); }, s);
    await pg.waitForTimeout(s.wait || 4000);
    await pg.evaluate(s => CAMPUS.debug.setYaw(s.yaw || 0, s.pitch === undefined ? 0.52 : s.pitch, s.dist || 7.5), s);
    await pg.waitForTimeout(1200);
    if (s.eval) { await pg.evaluate(s.eval); await pg.waitForTimeout(600); }      // a scene may run a line of page script first
    await pg.screenshot({ path: path.join(out, s.name + '.png') });
    res.scenes[s.name] = await stats(pg);
  }
  try {
    const pg = await open('/index.html');
    // the fullest ground-floor classroom during a lesson
    await pg.evaluate(() => CAMPUS.debug.setTime(9.5)); await pg.waitForTimeout(2500);
    const room = await pg.evaluate(() => {
      let best = null, bn = -1;
      for (const r of CAMPUS.layout.rooms) {
        if (r.type !== 'class' || r.level !== 0) continue;
        const c = CAMPUS.people.list.filter(n => n.kind === 'student' && !n.hidden && n.level === 0 && n.x > r.x0 && n.x < r.x1 && n.z > r.z0 && n.z < r.z1).length;
        if (c > bn) { bn = c; best = r; }
      }
      return { name: best.name, students: bn, x: best.cx, z: best.cz };
    });
    res.classroom = room;
    const list = [
      { name: 'class_close', x: room.x, z: room.z, yaw: Math.PI, pitch: 0.25, dist: 3.2 },
      { name: 'class_wide', x: room.x, z: room.z, yaw: 0 },
      { name: 'cafe_close', time: 11.2, x: -6, z: 26, yaw: Math.PI, pitch: 0.22, dist: 3, wait: 6000 },
      { name: 'cafe_wide', x: -6, z: 26, yaw: 0 },
      { name: 'playground', time: 11.5, x: -10, z: -55, yaw: 0.6, pitch: 0.4, dist: 9 },
      { name: 'upper_hall', time: 10.0, x: -20, z: 10, level: 1, yaw: Math.PI / 2 },
      { name: 'front_arrival', time: 7.75, x: 2, z: 58, yaw: Math.PI, pitch: 0.35, dist: 9 }
    ].concat(extra);
    for (const s of (quick ? list.slice(0, 4).concat(extra) : list)) await scene(pg, s);
    await pg.close();
    if (!quick && fs.existsSync(path.join(root, 'dist/artifact.html'))) {      // the single-file build must start too
      const a = await open('/dist/artifact.html');
      await a.evaluate(() => { CAMPUS.debug.setTime(11.2); CAMPUS.debug.teleport(-6, 26, 0); }); await a.waitForTimeout(5000);
      await a.screenshot({ path: path.join(out, 'artifact_cafe.png') });
      res.artifact = await stats(a); await a.close();
    }
  } catch (e) { errors.push('check.js: ' + String(e).slice(0, 300)); }
  res.errors = errors;
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(res, null, 1));
  console.log(JSON.stringify(res, null, 1));
  await browser.close(); srv.close();
  process.exit(errors.length ? 1 : 0);
}
