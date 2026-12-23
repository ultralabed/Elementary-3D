# Headless tests

Run a test with `node tools/tests/<script>.js <root> [...]`, where `<root>` is the checkout to measure, so the same script can measure main and a work tree. The tests need Playwright and `tools/node_modules/three` (`npm install --prefix tools three@0.128.0`, or set `THREE_MIN`), and only one should run at a time. Each prints JSON lines and ends with `ERRORS [...]`, which must be `ERRORS []` (the exit code is then 0). `<seed0> <seed1>` is a range of seeds: the people simulation draws from its own random generator, and `lib.js` replaces that stream by one that depends on the seed, so seed 0 is the game as shipped and every other seed is a different but repeatable school day (`Math.random`, used for speech and sound, is seeded too). The simulation only advances when a test asks it to, so a seed gives the same numbers every time. The custodian has a separate generator that the seed does not touch.

Times are rough, on the software-rendered test machine; where a script takes a range, the time is per seed.

| Script | What it measures | What should hold | Time |
| --- | --- | --- | --- |
| `arrive.js <root> <seed0> <seed1>` | the morning street: parents' cars, who gets out, when they sit down | `overlapSteps` 0, `busOverlap` 0, no null in `kids` | 15 s |
| `late.js <root> <seed0> <seed1>` | everybody at their seat when the first class starts | `notSeated` 0 (the planned late visits are listed in `tardy`) | 15 s |
| `lunch.js <root> <seed0> <seed1>` | each lunch wave gets to its seats and out again | `notSat` 0, `noTray` 0, `stillIn` 0 | 50 s |
| `spback.js <root> <seed0> <seed1>` | the walk back from specials: children getting ahead of their teacher | `noTeacher` 0; `early`, `aheadS`, `maxAheadM` are not 0 yet: compare before and after a change | 45 s |
| `superv.js <root> <seed0> <seed1>` | an adult in each yard during the recess waves | `recessMin` 0 and `noTeacherRecessMin` 0 (short gaps with only children passing through are known) | 50 s |
| `combo.js <root> <seed0> <seed1>` | after recess in one run: duty teachers back, seating, door lines, stalls, nods, watchdog jumps; summary over all seeds | duty `late>0` 0 and `missing` 0, `late` 0, `both` empty, `jumps` 0, `brush` seconds near 0 | 35 s |
| `dlt.js <root> <seed0> <seed1> [dt]` | when each child is back at their seat after recess | `lateN` 0, `unseated` 0 | 40 s |
| `hand51.js <root> <seed0> <seed1>` | duty teachers back in their rooms before class | every `arr` negative, none null | 40 s |
| `brush.js <root> <seed0> <seed1>` | walking teachers brushing past children in a door line | `lineSec` 0 or close to it | 40 s |
| `jam.js <root> <seed0> <seed1> [t0] [t1] [m]` | person-seconds stalled in the hallways, for four thresholds | no big rise; mean over 25 seeds, 696 to 822: 1.8 / 3.7 / 8.0 / 13.8 at 0.05 / 0.1 / 0.2 / 0.3 m | 30 s |
| `tjump.js <root> [seed]` | setting the clock into the middle of the door lines (35 cases) | `unseated` 0, `wrongDest` 0, `outdoors` 0, `errors` 0; `worstJump` is large because of a known lunch queue teleport after a time jump | 7 min |
| `cart.js <root> [seed]` | the custodian's drawn cart at every take, grab and park of the day | `park`: `turnDeg` about 4 at most; `penM` 0 | 90 s |
| `heading.js <root> [seed]` | the drawn heading when the camera leaves or the time jumps | `wrongInFirstFrame` 0, `stillTurnedAfter1_5s` 0; some one-step snaps remain: compare before and after | 70 s |
| `fastsame.js <root> [cases] [seed]` | drawing and fast time leave the simulation unchanged | every `diff` 0 | 2.5 min |
| `skip.js <root> [seed]` | skipping unchanged figures gives the same buffers as a full rewrite | `diff` 0, `skipped` above 0 | 5 s |

`lib.js` is not a test: it holds the shared helper (server, seeding, error collection).
