// Shared helper for the headless tests: serve a checkout, open the game, seed it, collect errors.
//
//   const lib = require('./lib');
//   lib.main(async ({ open, args }) => { const pg = await open(seed); ... });
// lib.fail('lateN 3 > 0') records a check that did not hold: it joins the ERRORS list (as "FAIL lateN 3 > 0") and the
// exit code is 1.
// The checkout root is always the first command-line argument; `args` are the rest.
//
// Seeding: the people simulation does not use Math.random. It draws from its own generator, L.rng(4242) (js/people.js).
// open(seed) replaces that one stream by L.rng(4242 + seed * 7919), so seed 0 is the game as shipped. Math.random
// (speech lines and sound only) is replaced by mulberry32 too. requestAnimationFrame is held back, so the simulation
// only advances when a test asks for it: window.__frame() runs one frame of 0.05 s.
//
// open(seed, { context, start }): `context` holds browser.newContext options (viewport, hasTouch, isMobile ...) for a device
// profile; `start: false` leaves the start card up (the test clicks the start button itself).
// `untouched: true` returns right after loading: Playwright's own evaluate() counts as a touch for the rule that a page may
// not play sound before one, so a test of that rule must not use it (soundmix.js).
//
// Needs Playwright and tools/node_modules/three (see tools/check.js).
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const THREE_MIN = process.env.THREE_MIN || path.join(__dirname, '../node_modules/three/build/three.min.js');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg' };

// checks that did not hold
const failures = [];
function fail(msg) { failures.push('FAIL ' + msg); }

function serve(root) {
  const srv = http.createServer((q, r) => {
    let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
    fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(d); } });
  });
  return new Promise(done => srv.listen(0, () => done(srv)));
}

// runs in the page before any of its scripts
function prelude(seed) {
  function mulberry32(a) {
    return function () {
      a = (a + 0x6D2B79F5) >>> 0; let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  Math.random = mulberry32(seed + 1);
  let layout, rng;
  window.__seeded = 0;
  window.CAMPUS = {};
  Object.defineProperty(window.CAMPUS, 'layout', {
    enumerable: true, get: () => layout,
    set: v => {
      layout = v;
      Object.defineProperty(v, 'rng', {
        enumerable: true, set: f => { rng = f; },
        get: () => rng && (s => { if (s === 4242) { window.__seeded++; return rng(4242 + seed * 7919); } return rng(s); })
      });
    }
  });
  let queue = [], now = 1e7;
  window.requestAnimationFrame = f => { queue.push(f); return queue.length; };
  window.__frame = () => { const q = queue; queue = []; now += 50; q.forEach(f => f(now)); };
}

async function main(body, opt = {}) {      // opt.args: more switches for the browser
  const root = process.argv[2];
  if (!root || !fs.existsSync(path.join(root, 'index.html'))) { console.error('first argument: the checkout root'); process.exit(2); }
  const errors = [];
  let srv, browser;
  try {
    srv = await serve(path.resolve(root));
    browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'].concat(opt.args || []) });
    let last = null;
    const open = async (seed = 0, opt = {}) => {
      if (last) await last.close();
      last = opt.context ? await browser.newContext(opt.context) : null;
      const pg = last ? await last.newPage() : await browser.newPage({ viewport: { width: 640, height: 360 } });
      last = last || pg;
      pg.on('console', m => { if (m.type() === 'error') errors.push('seed ' + seed + ': ' + m.text()); });
      pg.on('pageerror', e => errors.push('seed ' + seed + ': ' + e));
      await pg.addInitScript(prelude, seed);
      await pg.route('**/three.min.js', r => r.fulfill({ path: THREE_MIN }));
      await pg.goto('http://localhost:' + srv.address().port + '/index.html');
      if (opt.untouched) return pg;
      await pg.waitForFunction(() => { const b = document.querySelector('#startBtn'); return b && !b.disabled; }, null, { timeout: 180000, polling: 100 });
      await pg.evaluate(start => {
        if (window.__seeded !== 1) throw new Error('the people generator L.rng(4242) was not found: seeding does not work');
        if (start) { document.querySelector('#startBtn').click(); window.__frame(); window.__frame(); }
      }, opt.start !== false);
      return pg;
    };
    await body({ open, args: process.argv.slice(3) });
  } catch (e) { errors.push(String(e && e.stack || e).slice(0, 600)); } finally {
    if (browser) await browser.close();
    if (srv) srv.close();
  }
  const all = errors.concat(failures);
  console.log('ERRORS ' + JSON.stringify(all));
  process.exitCode = all.length ? 1 : 0;
}

// the seed0..seed1 arguments as a list
function seeds(args) {
  const a = args[0] === undefined ? 0 : +args[0], b = args[1] === undefined ? a : +args[1], l = [];
  for (let s = a; s <= b; s++) l.push(s);
  return l;
}

module.exports = { main, seeds, fail };
