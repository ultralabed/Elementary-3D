// does the built single-file page boot?  node distcheck.js <dist/artifact.html> <out.png>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs');
const [file, out] = process.argv.slice(2);
const three = '/home/user/elementary-3d/tools/node_modules/three/build/three.min.js';
const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(fs.readFileSync(file)); }).listen(0, async () => {
  const errors = [];
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    pg.on('pageerror', e => errors.push(String(e)));
    await pg.route('**/three.min.js', r => r.fulfill({ path: three }));
    await pg.goto('http://localhost:' + srv.address().port + '/');
    await pg.waitForFunction(() => { const b = document.querySelector('#startBtn'); return b && !b.disabled; }, null, { timeout: 120000 });
    await pg.click('#startBtn', { force: true }); await pg.waitForTimeout(4000);
    const st = await pg.evaluate(() => { const s = CAMPUS.debug.getState(); return { place: s.place, clock: s.clock, npc: s.npcCount, calls: s.calls, doctype: document.doctype ? document.doctype.name : null, title: document.title, mode: document.compatMode }; });
    await pg.screenshot({ path: out });
    console.log(JSON.stringify(st));
  } catch (e) { errors.push(String(e).slice(0, 300)); }
  await browser.close(); srv.close();
  console.log('ERRORS ' + JSON.stringify(errors));
});
