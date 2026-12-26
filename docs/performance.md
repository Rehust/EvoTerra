# Performance and stability

## Simulation measurements · 2026-12-26

A temporary V8 isolate ran the TypeScript-transpiled simulation without PixiJS, React or worker
message transport. Each row is one wall-clock measurement for 300 fixed steps, seed 2026,
procedural terrain, and a population cap twice the founder count. The machine and browser used
by a player can give very different results.

| Founders | Elapsed ms | Steps/s | Final population | Grid entries |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 146 | 2,055 | 100 | 100 |
| 250 | 237 | 1,266 | 250 | 250 |
| 500 | 470 | 638 | 500 | 500 |
| 1,000 | 1,117 | 269 | 1,000 | 1,000 |

Real-time playback needs 30 steps/s at 1× and 300 at 10×. The 1,000-founder run fell below
the latter target even before rendering. The app starts with 100 founders and caps population
at 400. These measurements do not establish browser limits.

A second run with seed 20261111 lasted 9,000 ticks. All ticks satisfied both the population
accounting equation and the live grid size check. The run ended with 46 survivors, 44 births,
98 deaths and a highest living generation of four. History is limited to 120 samples.
These checks do not measure heap retention.

## Reproduction and browser checks

1. Run `npm test -- benchmark roadmap`. The benchmark uses the same population sizes.
2. Run `npm run build` and `npm run preview`. Record browser version, OS, hardware, viewport,
   seed, population and speed. The viewport reports Pixi ticker frames and observed simulation
   ticks per wall second over 1.5-second windows. Snapshot batching can cause fluctuations.
3. Record the worker and main thread separately in the browser profiler. Check at 1× and 10×
   for at least 60 seconds each. Compare with classic habitat using the same seed.
4. Compare retained heap after collection before and after ten save, reset and load cycles.
   Inspect destroyed graphics, detached canvases, dead creatures and old history arrays.
5. Check pause, step, selection, overlays and reload. Try an invalid save in an isolated browser
   profile and verify the current world remains usable.

See the [browser measurements](#browser-acceptance) for the follow-up checks.

## Expansion checks

Local checks on 2026-12-26 used an isolated V8 runtime with TypeScript transpilation,
a small assertion adapter and local source copies of the simulation dependencies.
All 180 cases passed, including 24 expansion cases. A separate compiler pass found
no diagnostics for the simulation, shared contracts and targeted tests. The UI check
used substitute library declarations and a lightweight component harness. It exercised
data binding for six panels, including the 18–12–6 inspector. These checks cannot
establish visual quality, WebGL behavior, keyboard navigation or actual browser storage.

- Save, load and resume matched across 128 combinations of hydration, temperature,
  predation, paired births, group analysis, family history and migration. Baseline
  procedural and classic checkpoint bytes matched the pre-expansion captures after
  300 ticks. A version 3 save with overlapping systems replayed 300 further ticks.
- A controlled three-founder fixture produced two paired births across successive
  generations. Each parent paid half, the newborn received the transfer once and
  both links survived a checkpoint. The unrelated mixed runs below had no births.
- The archive test supplied 2,002 deceased records plus one living founder. Only
  the newest 2,000 deaths and the living founder remained. A wide branch was limited
  to 64 nodes. A separate test rejected a cycle in a stored family record.
- The in-memory IndexedDB substitute passed the original checkpoint round trip.
  The actual browser path remains open.

### Mixed workload

Seed 20261111, all experimental systems enabled, 300 ticks per season and one
cold event at cell (30, 30) with radius 18 and magnitude 0.25 from tick 120 through
599. Timings include per-step invariant checks and exclude rendering and transport.
They are single observations in a shared execution environment.

| Founders | Steps | Elapsed ms | Alive | Kills | Dehydration | Starvation | Groups | Crossings |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 9,000 | 3,638 | 10 | 9 | 9 | 72 | 24 | 272 |
| 1,000 | 300 | 3,184 | 724 | 276 | 0 | 0 | 51 | 1,197 |

Both runs preserved grid size, birth/death accounting, water, energy and food bounds
and reproduced their checkpoint bytes. The larger stress fixture raised the population
cap for testing. Its measured throughput was about 94 steps/s, below the 300 steps/s
needed at 10×. The static 1,000-founder benchmark above also ran fewer checks, so these
results do not isolate a single cause of the difference.

### Controlled climate comparison

Each run used the same default procedural seed and 100 founders over 1,800 ticks.
Temperature and migration were on. Seasonal runs used 150 ticks per season.
The regional schedule combined drought (ticks 100–1499, magnitude 0.8) and cold
(ticks 300–1599, magnitude 0.45) at (32, 24) with radius 18. The stress column
estimates cumulative extra metabolic energy at pre-movement positions. Actual costs
use post-movement positions. Food is the final available amount after consumption.
Occupancy follows grassland, forest, freshwater, mountain, desert and tundra order.

| Modifiers | Available food | Stress estimate | Occupancy | Crossings | Alive |
| --- | ---: | ---: | --- | ---: | ---: |
| None | 2,576.61 | 383.03 | 38 / 19 / 0 / 5 / 27 / 18 | 226 | 107 |
| Seasons | 2,562.45 | 401.62 | 37 / 19 / 0 / 5 / 30 / 20 | 245 | 111 |
| Events | 2,292.76 | 461.20 | 37 / 21 / 0 / 4 / 27 / 20 | 248 | 109 |
| Both | 2,178.96 | 475.45 | 39 / 20 / 0 / 5 / 30 / 18 | 245 | 112 |

These outcomes describe one seed. The [paired comparison](#paired-births-across-seeds) samples willingness and proximity across five seeds.

## Release checks · 2026-12-26

These measurements use local changes on 02f402c. Node 26.15.1 and npm 11.21.3
ran successfully. The registry returned HTTP 403 during npm ci. The locked commands
for Vitest, typecheck, build, dev and preview could not find their executables.
The manual [release workflow](../.github/workflows/release-checks.yml) runs those
test and build checks and the browser suite against Vite preview. It has not run here.

An isolated build used esbuild 0.25.5, React 18, PixiJS 8.23.0 and source copies of
simplex-noise 4.0.3, Zod 3.22.4 and idb 8.0.3. TypeScript 7.0.2 checked the app with
React 18 declarations and the tests with temporary Vitest declarations. All 188 test
cases passed under Node's test runner via an assertion adapter. These results leave
React 19, Vite and Vitest verification open.

### Browser acceptance

The [Playwright check](../scripts/browser-check.cjs) ran in Chromium 131 headless
with SwiftShader on Linux x86-64, AMD EPYC, at 1366 × 850 and 390 × 844 CSS pixels.
It uses a fresh context and a local preview at 127.0.0.1 on port 4173. Run it with
playwright-core available to Node and a matching Chromium installed. Set CHROMIUM_PATH
to use a specific executable. Chromium 159 on this host failed Vulkan initialization
and showed the WebGL error panel. Physical phones, other browser engines and hardware
GPU performance have yet to be tested.

The run covered terrain counts, clicked temperatures, zoom, drag, overlays, unchanged
serialized state while paused, all four speeds, generation 2 inspection, reset, step,
IndexedDB reload and identical next-step saves. Missing, malformed, unsupported and
blocked storage showed errors without replacing the world. The mobile check covered
keyboard map navigation, group selection, family focus return and horizontal overflow.
The suite also exercised habitat switching, the migration matrix and both boundaries of a drought.
A controlled checkpoint exercised shared ancestry through both parents, descendants,
Back and reload. With constant drink intent and half hydration the meter rose at the
bank and fell inland. Synthetic fixtures test mechanics separately from natural runs.

### Rendering and retention

Seed 20261111, 100 founders, procedural terrain, one minute at 1× followed by one
minute at 10×. Each range covers six HUD readings at ten-second intervals. The HUD
measures Pixi ticker frames and observed worker ticks over 1.5-second windows.
Static terrain now uses one cached Pixi texture per world. The scene updates the
texture on world replacement and draws changing layers separately.

| Speed | Original FPS | Cached FPS | Original steps/s | Cached steps/s |
| --- | ---: | ---: | ---: | ---: |
| 1× | 1–6 | 2–11 | 29–31 | 29–31 |
| 10× | 0–7 | 3–13 | 287–304 | 288–304 |

A separate classic habitat run with the same seed and schedule measured 10–14 FPS
and 29–31 steps/s at 1×, then 1–11 FPS and 287–304 steps/s at 10×. The 10× window
overlapped another browser test. It finished with 38 survivors at tick 19801.

Both procedural runs reached tick 1801 with 115 alive, 18 births and 3 deaths. Other checks shared
CPU during parts of the cached run. The results support keeping the cache but do
not establish a device-independent speedup. No change to worker transport was needed.

After ten reset/load cycles, forced collection showed 324 DOM nodes and 195 listeners
at every cycle. Main-thread used heap increased from 11.83 MB to 12.25 MB. A separate
103-survivor run compared collected heap snapshots at cycles 0, 2 and 10. Each showed
one terrain cache, one pair of sprite maps, 332 graphics fill-style properties, 107
worker lastInputs properties and two creatureGrid properties. These are heap property
counts, not live entity counts. Between cycles 2 and 10 the main heap grew from
12.55 to 12.61 MB and worker heap from 1.59 to 1.68 MB. Entity retention appeared
bounded over this interval. Longer runs could still expose leaks.

### Population stress test

Seed 2026, procedural map, 10×. Temporary browser worker configurations raised the
cap to twice each founder count. Each row includes three HUD samples 2.2 seconds apart,
the last paused population and main heap after collection. The separate Node simulation
benchmark runs 300 steps without WebGL or message transport.

| Founders | Node steps/s | Browser steps/s | FPS | Final population | Main heap MB |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 2246 | 287–304 | 9–11 | 103 | 12.00 |
| 250 | 1038 | 288–304 | 7 | 249 | 13.36 |
| 500 | 548 | 265–293 | 2–5 | 544 | 16.07 |
| 1000 | 229 | 155–208 | 0–2 | 1105 | 21.12 |

### Paired births across seeds

Each procedural world ran for 9,000 ticks with 100 founders, hydration, thermal stress,
hunting, paired births and 1,800 ticks per season. Values compare 0.8 → 0.6. Willing
counts average eligible creatures meeting the neural threshold over one sample per
second after births. Nearby counts sum visible pairs within 24 units before testing
willingness at those samples. They can count a pair more than once.

| Seed | Willing | Nearby | Births | Kills | Dehydration | Starvation | Alive |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 20261111 | 1.7 → 5.3 | 421 → 304 | 1 → 6 | 10 → 9 | 10 → 11 | 73 → 79 | 8 → 7 |
| 2026 | 1.3 → 3.7 | 1018 → 1108 | 4 → 12 | 9 → 10 | 16 → 16 | 67 → 74 | 12 → 12 |
| 42 | 1.9 → 6.7 | 497 → 422 | 2 → 5 | 20 → 20 | 10 → 10 | 58 → 61 | 14 → 14 |
| 7 | 1.4 → 6.1 | 107 → 141 | 0 → 4 | 14 → 13 | 17 → 16 | 59 → 65 | 10 → 10 |
| 99 | 0.4 → 5.2 | 558 → 423 | 0 → 2 | 13 → 14 | 14 → 12 | 61 → 62 | 12 → 14 |

The new opt-in setting produced 29 births across five seeds, up from seven. Starvation
also increased and the final combined population rose by only one. The change makes
pairing easier to observe. Long-term viability remains uncertain. The same seeds
reproduced the measured outcomes with the persisted setting.

### Climate accounting

Seed 20261111, 100 founders, 1,200 ticks, thermal stress and migration enabled.
Seasons lasted 300 ticks. Both regional effects used radius 18 at (32, 24), intensity
0.5, ticks 300 through 899. Growth sums capacity-limited regeneration before feeding.
Extra energy sums post-movement basal cost multiplied by local stress. Occupancy
uses the biome order above.

| Modifiers | Growth | Extra energy | Occupancy | Crossings | Alive |
| --- | ---: | ---: | --- | ---: | ---: |
| None | 1133.66 | 254.45 | 40 / 19 / 0 / 4 / 29 / 19 | 214 | 111 |
| Seasons | 1000.24 | 260.40 | 40 / 19 / 0 / 5 / 30 / 21 | 222 | 115 |
| Events | 1039.64 | 306.00 | 41 / 23 / 0 / 3 / 25 / 21 | 234 | 113 |
| Both | 912.39 | 309.38 | 45 / 22 / 0 / 3 / 25 / 21 | 243 | 116 |

## Phases 15–20 verification · 2026-12-26

The isolated Node runner passed 195 tests in 28 suites. The application and test
compiler checks passed with the substitutions listed in the release checks above.
The new tests exercise failed loads without replacing the active session, sample
consistency, custom map limits, reset and replay, imported genomes, activations
and cohort totals. The minimum and maximum fixtures used 32 × 24 and 112 × 84
cells, 1 and 400 founders, and 1 and 800 food patches respectively.

The expanded [Chromium test](../scripts/browser-check.cjs) passed against the static
preview served at a local /EvoTerra/ path. It checked live food after a single step,
six overlays, 12 hidden activations, a genome file round trip, rejected invalid import,
a 48 × 40 world with 24 founders, v4 reload and CSV filtered by biome and group.
Repeated resets exposed duplicate sidebar elements from sibling React keys. Distinct
keys fixed the issue. The suite checks for a single settings panel. Separate width
checks from 320 to 1280 CSS pixels found no horizontal overflow.

### Idle rendering comparison

Chromium 131 with SwiftShader, 1366 × 850, procedural seed 20261111, 100 founders.
A temporary WebGL2 draw-call counter recorded three 1.7-second intervals per mode.
The zoomed run used five zoom-in clicks after the 1× window. FPS readings include
the transition into each mode. The comparison used the same browser and workload.

| Mode | Original calls | Updated calls | Original FPS | Updated FPS |
| --- | ---: | ---: | --- | --- |
| Paused | 56 | 0 | 7–15 | Idle |
| Running 1× | 54 | 64 | 7–12 | 6–13 |
| Running zoomed | 70 | 65 | 11–17 | 12–15 |

The renderer skips unchanged scenes and hides offscreen food and creature sprites.
It redraws for new snapshots, camera changes, selection, overlays and delayed heat
updates. The counter shows a clear reduction while idle. Running frame rates overlap
and draw calls increased in the 1× window. These short samples do not establish
a general speedup or hardware GPU performance.

The locked npm workflow and hosted deployment are outstanding. The local environment
returned HTTP 403 from the npm registry, and the official test, typecheck and build
scripts could not find Vitest or tsc. No remote workflow was triggered.
