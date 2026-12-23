// One browser, several pages at once. node par.js <width> <outprefix> job...   job = script:root:s0:s1[:tag]
// scripts are the ones that use lib.main({open,args}); they are run with an open() that gives a fresh page each time.
const path = require('path'), fs = require('fs'), Module = require('module');
const src = fs.readFileSync(path.join(__dirname, 'lib.js'), 'utf8');
const { chromium } = require('playwright'); const http = require('http');
const m = new Module('x'); m.paths = module.paths; m._compile(src.replace('module.exports = {', 'module.exports = { serve, prelude, THREE_MIN,'), path.join(__dirname, 'libx.js'));
const L = m.exports;
(async () => {
  const width = +process.argv[2], jobs = [];
  for (const j of process.argv.slice(3)) { const [script, root, s0, s1, tag] = j.split(':'); for (let s = +s0; s <= +s1; s++) jobs.push({ script, root, s, tag }); }
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const srvs = {};
  const run = async job => {
    const srv = srvs[job.root] || (srvs[job.root] = await L.serve(path.resolve(job.root))); let err = [];
    let last; const open = async (seed = 0) => {
      if (last) await last.close(); const pg = last = await browser.newPage({ viewport: { width: 640, height: 360 } });
      pg.on('console', q => { if (q.type() === 'error') err.push(q.text()); }); pg.on('pageerror', e => err.push(String(e)));
      await pg.addInitScript(L.prelude, seed); await pg.route('**/three.min.js', r => r.fulfill({ path: L.THREE_MIN }));
      await pg.goto('http://localhost:' + srv.address().port + '/index.html');
      await pg.waitForFunction(() => { const b = document.querySelector('#startBtn'); return b && !b.disabled; }, null, { timeout: 180000, polling: 100 });
      await pg.evaluate(() => { if (window.__seeded !== 1) throw new Error('seed'); document.querySelector('#startBtn').click(); window.__frame(); window.__frame(); }); return pg; };
    const lines = []; const file = path.resolve(job.script); let body;
    const code = fs.readFileSync(file, 'utf8').replace("require('./lib')", '__lib').replace(/^function summary[\s\S]*?^}/m, 'function summary(){}');
    new Function('__lib', 'console', 'require', code)({ main: b => { body = b; }, seeds: a => [+a[0]] }, { log: (...a) => lines.push(a.join(' ')) }, require);
    try { await body({ open, args: [String(job.s), String(job.s)] }); } catch (e) { err.push(String(e).slice(0, 300)); }
    if (last) await last.close();
    fs.appendFileSync(job.tag, lines.join('\n') + '\n' + (err.length ? 'ERR ' + JSON.stringify(err) + '\n' : ''));
  };
  await Promise.all(Array.from({ length: width }, async () => { while (jobs.length) await run(jobs.shift()); }));
  await browser.close(); process.exit(0);
})();
