// What really comes out of the speaker: the game's own audio graph (audio.js) rendered to samples and measured, because nobody can
// listen to a test.  sound.js reads what the game notes down; this one looks at the wave itself.
//   node tools/tests/soundmix.js <root> [seed=0]
// The game gets an OfflineAudioContext in place of its AudioContext.  It is stopped every 0.05 s of sound to run one frame of the game,
// so sound and game run together, as fast as the machine can, and the same way every time.  Channels: 0 and 1 the finished
// stereo mix (after the limiter), 2 the crowd recordings, 3 the play sounds, steps and bell, 4 wind and birds (2 to 4 before the master gain).
// Then, in a real AudioContext: a phone's first touch, the speaker button, going to another tab and back, an interruption, and
// how many sound nodes are left after a long time of playing.
const lib = require('./lib');

const CLIP = 1;                    // a sample at 1 or more is cut off
const PLAY_OVER_BED = 0;           // dB: at a busy recess the children's play sounds, in their loudest 0.4 s, may be this much louder than the loudest 0.4 s of crowd and wind
const HEARD = 3;                   // dB: in its best third-octave from 500 Hz up (what a phone's speaker gives), a sound of the player's is this far above the crowd
const BANDS = [500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300];
const LEFT_NODES = 60;             // sound sources still going at the end (a few loops, and what was started in the last second)
const MORE_NODES = 5;              // sound nodes more in memory after 1000 sounds than before

const db = v => v > 0 ? +(20 * Math.log10(v)).toFixed(1) : -Infinity;

lib.main(async ({ open, args }) => {
  const seed = +(args[0] || 0);
  const check = (ok, msg) => { if (!ok) lib.fail(msg); };

  // one recording: `setup` puts the player somewhere, `each` runs before every frame
  async function record(name, secs, setup, each) {
    const pg = await open(seed, { start: false });
    const r = await pg.evaluate(async ([secs, setup, each, BANDS]) => {
      const C = CAMPUS, SR = 44100, STEP = 0.05, lab = window.LAB = { t: 0, on: false, srcs: 0, ended: 0, gains: [] };
      C.debug.rendererObj().render = () => {};
      const off = new OfflineAudioContext({ numberOfChannels: 5, length: Math.round(SR * secs), sampleRate: SR });
      const real = off.destination; real.channelInterpretation = 'discrete';
      const merge = off.createChannelMerger(5), dest = off.createGain(), split = off.createChannelSplitter(2);
      dest.channelCount = 2; dest.channelCountMode = 'explicit'; dest.connect(split); split.connect(merge, 0, 0); split.connect(merge, 1, 1); merge.connect(real);
      const gain = off.createGain.bind(off);
      off.createGain = () => { const g = gain(); lab.gains.push(g); return g; };
      for (const k of ['createOscillator', 'createBufferSource']) { const f = off[k].bind(off); off[k] = () => { const s = f(); lab.srcs++; s.addEventListener('ended', () => lab.ended++); return s; }; }
      Object.defineProperty(off, 'destination', { get: () => dest });
      Object.defineProperty(off, 'state', { get: () => lab.on ? 'running' : 'suspended' });
      window.AudioContext = function () { return off; };
      performance.now = () => 1e6 + lab.t * 1000;
      C.audio.setMuted(false);
      document.querySelector('#startBtn').click();
      for (let i = 0; i < 400 && !C.audio.state().loadDone; i++) await new Promise(d => setTimeout(d, 25));
      // build(): out, master, crowdBus, sfxBus, ambBus are the first five gains
      [2, 3, 4].forEach(i => { const m = gain(); m.channelCount = 1; m.channelCountMode = 'explicit'; lab.gains[i].connect(m); m.connect(merge, 0, i); });
      const T = window.T = { C, P: C.player, L: C.layout, lab, frames: n => { for (let i = 0; i < n; i++) window.__frame(); } };
      (0, eval)('(' + setup + ')')(T); T.frames(4);
      const step = each && (0, eval)('(' + each + ')');
      const before = JSON.stringify(C.audio.state().sfx);
      lab.on = true;
      for (let k = 0; k * STEP < secs; k++) {
        const at = k * STEP;
        off.suspend(at).then(() => { lab.t = at; if (step) step(T, k); window.__frame(); OfflineAudioContext.prototype.resume.call(off); });
      }
      const buf = await off.startRendering();
      await new Promise(d => setTimeout(d, 100));
      const chan = i => buf.getChannelData(i), out = {}, skip = SR;           // (the first second: the crowd fades in)
      const stats = (chs, scale) => {
        let peak = 0, sum = 0, n = 0, clip = 0, loud = 0, w = 0, wn = 0; const W = Math.round(SR * 0.4);
        for (let i = skip; i < buf.length; i++) {
          let e = 0; for (const c of chs) { const v = Math.abs(c[i]) * scale; if (v > peak) peak = v; if (v >= 1) clip++; e += v * v / chs.length; }
          sum += e; n++; w += e; if (++wn === W) { loud = Math.max(loud, w / W); w = 0; wn = 0; }
        }
        return { peak, rms: Math.sqrt(sum / n), loud: Math.sqrt(loud), clip };      // loud: the loudest 0.4 s
      };
      const bed = new Float32Array(buf.length); for (let i = 0; i < bed.length; i++) bed[i] = chan(2)[i] + chan(4)[i];
      out.mix = stats([chan(0), chan(1)], 1); out.crowd = stats([chan(2)], 0.8); out.play = stats([chan(3)], 0.8); out.wind = stats([chan(4)], 0.8); out.bed = stats([bed], 0.8);
      // level of every band in every 0.1 s, of crowd and wind and of the play sounds
      const an = new OfflineAudioContext(2 * BANDS.length, buf.length, SR), am = an.createChannelMerger(2 * BANDS.length), two = an.createBuffer(2, buf.length, SR); am.connect(an.destination);
      two.copyToChannel(bed, 0); two.copyToChannel(chan(3), 1);
      const as = an.createBufferSource(), sp = an.createChannelSplitter(2); as.buffer = two; as.connect(sp); as.start();
      BANDS.forEach((f, b) => [0, 1].forEach(c => { let from = sp, k = 0; for (; k < 2; k++) { const q = an.createBiquadFilter(); q.type = 'bandpass'; q.frequency.value = f; q.Q.value = 4.3; from.connect(q, k ? 0 : c); from = q; } from.connect(am, 0, 2 * b + c); }));
      const ab = await an.startRendering(), W = SR / 10; out.bands = [];
      for (let c = 0; c < 2 * BANDS.length; c++) { const d = ab.getChannelData(c), l = []; for (let i = 0; i + W <= d.length; i += W) { let e = 0; for (let j = i; j < i + W; j++) e += d[j] * d[j]; l.push(e / W); } out.bands.push(l); }
      out.decoded = C.audio.state().decoded; out.srcs = lab.srcs; out.left = lab.srcs - lab.ended;
      const b0 = JSON.parse(before), s1 = C.audio.state().sfx; out.sounds = {}; for (const k in s1) out.sounds[k] = s1[k].n - (b0[k] ? b0[k].n : 0);
      return out;
    }, [secs, String(setup), each ? String(each) : null, BANDS]);
    const d = {}; for (const k of ['mix', 'crowd', 'play', 'wind', 'bed']) d[k] = { peak: +r[k].peak.toFixed(3), rmsDb: db(r[k].rms), loudDb: db(r[k].loud) };
    console.log(JSON.stringify({ step: name, secs, ...d, clipped: r.mix.clip, decoded: r.decoded, sources: r.srcs, left: r.left, sounds: r.sounds }));
    check(r.mix.peak < CLIP && r.mix.clip === 0, name + ', cut off: peak ' + r.mix.peak);
    check(r.left <= LEFT_NODES, name + ', sound sources left: ' + r.left);
    return r;
  }
  const spots = {
    'recess, by the swings': T => { T.C.debug.setTime(11.5); const s = T.L.swingList; T.C.debug.teleport(s.reduce((a, q) => a + q.x, 0) / s.length, s[0].z - 3, 0); T.frames(600); },
    'recess, by the slide': T => { T.C.debug.setTime(11.5); const s = T.L.play.tower; T.C.debug.teleport(s.x + 2, s.z - 4, 0); T.frames(600); },
    'recess, by hopscotch': T => { T.C.debug.setTime(11.5); const s = T.L.play.hopscotch[1]; T.C.debug.teleport(s.x + 2, s.z + 3, 0); T.frames(600); },
    'recess, by the court': T => { T.C.debug.setTime(11.5); const s = T.L.courtHoops[0]; T.C.debug.teleport(s.x + 6, s.z + 4, 0); T.frames(600); },
  };
  let crowd = null;
  for (const k in spots) {
    const r = await record(k, 40, spots[k]);
    check(r.decoded === 3 && r.crowd.rms > 0, k + ', no crowd to compare with');
    check(Object.keys(r.sounds).some(n => n.startsWith('kid:') && r.sounds[n] > 0), k + ', no child is heard playing');
    check(db(r.play.loud) - db(r.bed.loud) <= PLAY_OVER_BED, k + ', the play sounds cover the crowd: ' + db(r.play.loud) + ' against ' + db(r.bed.loud) + ' dB');
    crowd = crowd || r;
  }
  // each sound alone, 3 m away, against the usual level of the crowd by the swings
  const names = ['creak', 'whoosh', 'hop', 'bounce', 'cheer'];
  const one = await record('one after the other', 13, T => { T.C.debug.setTime(10); const s = T.L.swingList[0]; T.C.debug.teleport(s.x, s.z - 3, 0); T.frames(20); },
    (T, k) => { if (k % 40 === 39 && k < 201) T.C.audio.sfx(['creak', 'whoosh', 'hop', 'bounce', 'cheer'][(k - 39) / 40], T.P.x + 3, T.P.z); });
  const mid = l => l.slice(10).sort((a, b) => a - b)[(l.length - 10) >> 1], heard = {};
  names.forEach((n, i) => {
    const w = 20 * (i + 1) - 1, s = BANDS.map((f, b) => 10 * Math.log10(Math.max(1e-20, ...one.bands[2 * b + 1].slice(w, w + 14)) / mid(crowd.bands[2 * b])));
    const b = s.indexOf(Math.max(...s)); heard[n] = { hz: BANDS[b], over: +s[b].toFixed(1) };
    check(s[b] >= HEARD, n + ' is lost in the crowd on a phone speaker: ' + JSON.stringify(heard[n]));
  });
  console.log(JSON.stringify({ step: 'over the crowd at recess, 500 Hz and up, dB', ...heard }));
  // everything at once, every sound right at the player: far more than the game can do
  await record('worst case', 12, spots['recess, by the swings'],
    (T, k) => { if (k % 4 === 0) for (const s of ['creak', 'creak', 'creak', 'creak', 'whoosh', 'hop', 'hop', 'hop', 'bounce', 'bounce', 'cheer']) T.C.audio.sfx(s, T.P.x, T.P.z); });

  // ---- a real AudioContext on a phone that lets nothing sound before a touch
  const pg = await open(seed, { untouched: true, context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } });
  const cdp = await pg.context().newCDPSession(pg), wait = ms => new Promise(done => setTimeout(done, ms));
  const ev = async f => {      // (pg.evaluate would count as a touch)
    const r = await cdp.send('Runtime.evaluate', { expression: '(' + f + ')()', awaitPromise: true, returnByValue: true, userGesture: false });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value;
  };
  for (let i = 0; i < 600 && !await ev(() => { const b = document.querySelector('#startBtn'); return !!b && !b.disabled; }); i++) await wait(100);
  await ev(() => {
    const AC = window.AudioContext; window.probe = new AC();
    window.AudioContext = function () { return window.ctx = new AC(); };
    CAMPUS.debug.rendererObj().render = () => {}; setInterval(() => window.__frame(), 50);
    window.hide = h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); };
  });
  const state = () => ev(() => { const s = CAMPUS.audio.state(); return { ctx: s.ctxState, peak: +s.peak.toFixed(4), muted: s.muted }; });
  const tap = async sel => { const b = await ev(`() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }`); await pg.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
  const on = s => s.ctx === 'running' && s.peak > 0.001, off = s => s.ctx === 'running' && s.muted && s.peak < 1e-4;
  const steps = {};
  await wait(300); steps.beforeTouch = { probe: await ev(() => probe.state), ...(await state()) };
  check(steps.beforeTouch.probe === 'suspended' && steps.beforeTouch.ctx === 'none', 'this browser plays without a touch, so the start is not tested: ' + JSON.stringify(steps.beforeTouch));
  await tap('#startBtn'); await wait(2500); steps.firstTouch = await state(); check(on(steps.firstTouch), 'no sound after the first touch');
  await tap('#btnMute'); await wait(1500); steps.speakerOff = await state(); check(off(steps.speakerOff), 'still sound with the speaker off');
  await ev(() => hide(true)); await wait(400); await ev(() => hide(false)); await wait(1500); steps.offAwayAndBack = await state(); check(off(steps.offAwayAndBack), 'switched off, and sound again after another tab');
  await tap('#btnMute'); await wait(1500); steps.speakerOn = await state(); check(on(steps.speakerOn), 'no sound with the speaker on again');
  await ev(() => hide(true)); await wait(500); steps.away = await state(); check(steps.away.ctx === 'suspended', 'sound goes on in the background');
  await ev(() => hide(false)); await wait(1500); steps.back = await state(); check(on(steps.back), 'no sound back from another tab');
  await ev(() => { hide(true); hide(false); }); await wait(1500); steps.quickAwayAndBack = await state(); check(on(steps.quickAwayAndBack), 'no sound after a quick look at another tab');
  await ev(() => { hide(true); hide(false); hide(true); }); await wait(500); steps.quickAway = await state(); check(steps.quickAway.ctx === 'suspended', 'sound in the background after a quick switch');
  await ev(() => hide(false)); await wait(500);
  await ev(() => ctx.suspend()); await wait(300); steps.stoppedByThePhone = await state(); await pg.touchscreen.tap(200, 400); await wait(1500); steps.nextTouch = await state();
  check(steps.stoppedByThePhone.ctx === 'suspended' && on(steps.nextTouch), 'stopped by the phone, a touch does not start the sound again');
  console.log(JSON.stringify({ step: 'phone', ...steps }));

  // 1000 sounds in 10 s, about as many as in several minutes of recess: the nodes in memory before and after, once the garbage is collected
  const nodes = async () => {
    await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
    const p = await cdp.send('Runtime.evaluate', { expression: 'AudioNode.prototype' }), o = await cdp.send('Runtime.queryObjects', { prototypeObjectId: p.result.objectId });
    const n = await cdp.send('Runtime.callFunctionOn', { objectId: o.objects.objectId, functionDeclaration: 'function () { return this.length; }', returnByValue: true });
    await cdp.send('Runtime.releaseObject', { objectId: o.objects.objectId }); return n.result.value;
  };
  const n0 = await nodes();
  await ev(() => new Promise(done => { let i = 0; const t = setInterval(() => { for (const s of ['creak', 'whoosh', 'hop', 'cheer', 'creak']) CAMPUS.audio.sfx(s, CAMPUS.player.x, CAMPUS.player.z); if (++i === 200) { clearInterval(t); done(); } }, 50); }));
  await wait(2500);
  const n1 = await nodes(), end = await state();
  console.log(JSON.stringify({ step: 'nodes in memory', before: n0, after: n1, ...end }));
  check(n0 > 0 && n1 - n0 <= MORE_NODES, 'sound nodes pile up: ' + n0 + ' to ' + n1); check(on(end), 'no sound after a long time');
}, { args: ['--autoplay-policy=document-user-activation-required'] });
