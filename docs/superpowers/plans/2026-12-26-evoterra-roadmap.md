# EvoTerra Roadmap Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to work through an approved phase. Track progress with the checkboxes below.

**Goal:** Track the seven roadmap phases from a working viewport through a tested, persistent sandbox.

**Architecture:** A dedicated worker owns the simulation and seeded random state. PixiJS draws snapshots. React manages controls, inspection and summaries.

**Tech Stack:** React, TypeScript, Vite, PixiJS 8, Web Workers and Vitest. Phase 5 introduces seeded noise and Phase 6 adds IndexedDB.

**Spec:** [Product roadmap](../../neural-creatures-project-description.md#phase-1--application-shell-and-renderer) · [Technical roadmap](../../neural-creatures-tech-stack.md#phase-1--project-foundation) · [Project rules §12](../../../AGENTS.md#12-development-workflow)

## Global constraints

- Use Node `^22.12.0 || ^24.0.0 || >=26.0.0` and `npm ci` from the repository root.
- Keep simulation logic independent of React and PixiJS. Use the seeded random source and fixed simulation steps.
- Keep saves local and deployment static. Add dependencies only when their phase needs them.
- Follow the maintainer's phase order in AGENTS.md. This tracker does not authorize feature changes.

## Expansion phases

The [expansion roadmap](../../evoterra-expansion-roadmap.md) describes seven implemented expansions awaiting release verification. The links below lead to their implementation checklists. The open release checks in Phases 1–7 still apply.

- [Phase 8 · Hydration and thirst](2026-12-26-phase-08-hydration.md)
- [Phase 9 · Temperature and climate stress](2026-12-26-phase-09-temperature.md)
- [Phase 10 · Predators and prey](2026-12-26-phase-10-predation.md)
- [Phase 11 · Sexual reproduction and crossover](2026-12-26-phase-11-crossover.md)
- [Phase 12 · Genetic groups and species analytics](2026-12-26-phase-12-species.md)
- [Phase 13 · Interactive family trees](2026-12-26-phase-13-ancestry.md)
- [Phase 14 · Seasons, regional events and migration](2026-12-26-phase-14-ecosystems.md)

## Progress · 2026-12-26

| Phase | Recorded status | Next evidence needed |
| --- | --- | --- |
| [1. Application shell](#phase-1) | Complete per repository | Repeat with Vite preview |
| [2. Worker and movement](#phase-2) | Complete per repository | Physical device performance |
| [3. Creature and resource loop](#phase-3) | Complete per repository | Repeat the regression suite when rules change |
| [4. Reproduction and evolution](#phase-4) | Implementation in place | Vitest and production build |
| [5. Terrain and biomes](#phase-5) | Seeded world and mechanics implemented | Hardware rendering |
| [6. Sandbox and persistence](#phase-6) | Step, history and checkpoint implemented | Other browser engines |
| [7. Profiling and stabilization](#phase-7) | Simulation and Chromium measured | Production build profiling |

**How to update this tracker.** A checked item records implementation found in source or tests. An open item names work or proof still needed. The baseline was commit 02f402c. See [Chromium results](../../performance.md#browser-acceptance) for the isolated browser build. Vite commands remain open.

For a change, first add the described regression case and confirm it fails for the expected reason. Make the smallest change, rerun the phase command, then run `npm test`, `npm run typecheck` and `npm run build`. Expect zero failures and successful exits. Check each finished item and append the date, commit, command or browser, and observed result beside it. Update the table and README when the phase status changes. Keep each independently tested change in a focused commit when committing is requested.

## Phase 1

**Application shell and renderer** · [Prior report](../../evoterra-overnight-shift-report.md)

- [x] Mount the React shell with start, pause and reset controls in `src/app/App.tsx`.
- [x] Initialize the PixiJS WebGL scene in `src/rendering/PixiWorld.ts` and mount it through `src/components/WorldViewport.tsx`.
- [x] Implement pan and zoom in `src/rendering/camera.ts` with Vitest coverage in `tests/rendering/camera.test.ts`.
- [ ] **Verify in browser.** Run `npm run dev`, open the displayed URL and confirm terrain and creatures appear without WebGL errors. Drag to pan and zoom at a landmark. Confirm the landmark stays under the cursor and creatures remain on the canvas.

**Exit check.** Run `npm test -- tests/rendering/camera.test.ts` and `npm run build`. Confirm the production preview renders the same scene with `npm run preview`.

## Phase 2

**Simulation worker and movement** · [Worker handoff](../../evoterra-phase2-handoff-report.md)

- [x] Route typed commands from `src/shared/messages.ts` through `src/workers/simulation.worker.ts` to `src/simulation/core/session.ts`.
- [x] Seed the initial state and advance at 30 Hz using `src/simulation/core/random.ts`, `createSimulation.ts` and `scheduler.ts` in the same directory.
- [x] Move creatures continuously and enforce boundaries and rock collisions in `src/simulation/creatures/movement.ts`.
- [x] Send compact snapshots and reject stale updates in `src/shared/snapshotOrder.ts`.
- [x] **Verify in browser.** Start a run, switch through 1×, 2×, 5× and 10×, and pan while running. Confirm ticks advance, input remains responsive, pause freezes ticks and reset restores the seeded starting population with no stale frame.

**Exit check.** Run `npm test -- session scheduler random snapshot-order step-simulation`. Confirm worker logic passes without a browser and old runs cannot replace the current view.

## Phase 3

**Creature and resource loop**

- [x] Create founders with inherited traits and bounded food patches in `src/simulation/core/createSimulation.ts` and `src/simulation/resources/createFood.ts`.
- [x] Find nearby candidates in `src/simulation/spatial/spatialGrid.ts` and normalize local inputs in `src/simulation/creatures/perception.ts`.
- [x] Convert eight inputs into four decisions through the 8–12–4 network in `src/simulation/neural/network.ts`.
- [x] Apply movement and basal energy costs, eating, starvation and food regeneration in `src/simulation/core/stepSimulation.ts`.
- [x] Use the greedy controller in `src/simulation/creatures/controller.ts` to isolate food-seeking behavior in `tests/simulation/integration.test.ts`.

**Exit check.** Run `npm test -- perception spatial-grid neural-network food ecology step-simulation integration`. Confirm the greedy creature finds food, eating restores energy, moving costs energy and depleted creatures die.

## Phase 4

**Reproduction and evolution** · Start here for the next roadmap milestone.

- [x] Enforce age, energy, cooldown, willingness, placement and population limits in `src/simulation/creatures/reproduction.ts` and the simulation step.
- [x] Transfer energy, record parent, root and generation, and prevent newborns acting on their birth tick. See `tests/simulation/reproduction.test.ts`.
- [x] Copy the genome and apply bounded seeded mutations to traits and weights. See `src/simulation/neural/genome.ts` and `tests/simulation/genome.test.ts`.
- [x] Count births and deaths and compare same-seed runs in `tests/simulation/integration.test.ts`.
- [x] **Prove a second generation.** Use `tests/simulation/evolution.test.ts` with a fixed seed, sufficient food and a finite tick budget. Require a founder, child and grandchild sharing a lineage root. Check both parent IDs and generation numbers 0, 1 and 2.
- [x] **Verify change and replay.** Record tick, population, births, deaths and an inherited trait or weight at each birth in that fixture. Check a mutation occurs, the parent genome stays unchanged and population equals founders plus births minus deaths. Repeat with identical settings and compare the records.
- [x] **Record the result.** Add the passing seed, settings, tick budget and observed generations to the [handoff](../../evoterra-phase2-handoff-report.md). Reconcile the phase status in README and AGENTS.md with the recorded results.

2026-12-26 · V8 harness, seed 2026. Births at ticks 7 and 14 matched on replay. See the handoff for the default run.

- [ ] **Verify the UI and release checks.** Run `npm test -- evolution reproduction genome integration session`, type check and build. In the browser, run at 10× until generation 2 appears, inspect a descendant and reset. Confirm the ring returns to 100 founders and the selection clears.

**Exit check.** Require the generation and replay assertions to pass. Keep species classification and broader lineage analysis separate from the original acceptance criteria.

## Phase 5

**Procedural terrain and biome mechanics**

2026-12-26 · The V8 harness ran `tests/simulation/roadmap.test.ts` for generated terrain, water,
equal-area food distribution and movement costs. Visual checks remain open.

- [x] Seed rock clusters, enforce rock passability and regenerate food within limits. See `src/simulation/terrain/terrain.ts` and `tests/simulation/terrain.test.ts`.
- [x] **Generate fields.** Add `src/simulation/terrain/generateTerrain.ts` and test it in `tests/simulation/roadmap.test.ts`. Seed simplex noise for elevation, temperature and moisture. Compare all cells for two identical runs and require a changed map for a different seed.
- [x] **Classify terrain.** Test representative field combinations for grassland, forest, freshwater, mountain, desert and tundra. Add bounded river paths and lakes. Check every cell has a valid type and waterways stay in bounds.
- [x] **Apply movement rules.** Document passability and costs in README. Test equal movement on grassland and mountains in `tests/simulation/roadmap.test.ts`. Charge the higher mountain cost in `src/simulation/creatures/movement.ts` or its energy calculation and block prohibited water crossings.
- [x] **Distribute resources.** In `src/simulation/resources/createFood.ts`, weight patches by habitat suitability. Test a fixed map in `tests/simulation/roadmap.test.ts` for fewer patches in desert than equal-area grassland, zero invalid placements and bounded regeneration.
- [x] **Display the map.** Carry biome cells through the WORLD event in `src/shared/messages.ts`. Update `src/rendering/PixiWorld.ts` and `src/components/terrain/TerrainPanel.tsx`. Compare clicked cell details and legend totals with the generated map after reset.

**Exit check.** Run `npm test -- roadmap terrain food create-simulation step-simulation integration`. Verify seeded reproduction of maps and at least two distinct biome effects.

## Phase 6

**Sandbox and persistence**

2026-12-26 · The same harness exercised step, history bounds, rejected saves and replay after
3,000 ticks. An in-memory IndexedDB substitute with idb 8.0.3 verified the store's empty,
write, read and replacement behavior. The real browser round trip remains open.

- [x] Connect speed controls and summary readouts in `src/app/App.tsx` and `src/app/useSimulationWorker.ts`.
- [x] Inspect selected creatures in `src/components/inspector/CreatureInspector.tsx` and draw grid, food and sensing overlays in `src/rendering/terrainOverlay.ts`.
- [x] **Verify inspection.** Toggle each overlay, click ground and a creature, then pan and zoom. Check cell values, selection and sensing circles stay aligned and reset clears stale details.
- [x] **Single-step.** Add a paused STEP command to `src/shared/messages.ts`, `src/simulation/core/session.ts` and the controls. In `tests/simulation/roadmap.test.ts`, require exactly one tick and a refreshed snapshot while remaining paused.
- [x] **History.** Aggregate traits in `src/simulation/core/stats.ts`. Plot bounded population and trait history in `src/app/App.tsx` at STATS cadence. Test the empty population, history limit and reset in `tests/simulation/roadmap.test.ts`.
- [x] **Round trip.** Create `src/simulation/core/save.ts` and `tests/simulation/roadmap.test.ts`. Export versioned configuration, tick, random state, terrain, creatures, genomes, resources, IDs and counters. Restore indexes and compare subsequent ticks with an uninterrupted run.
- [x] **Reject bad saves.** Test truncated records, invalid values and unsupported versions. Validate before replacing live state and surface an actionable error while retaining the current world.
- [x] **Persist locally.** Add `src/persistence/worldStore.ts` for IndexedDB and connect worker export/import through `src/app/useSimulationWorker.ts`. Save, reload the page, load and resume. Verify tick, selection reset, counters and future state. Check storage failure produces a visible error.

**Exit check.** Run `npm test -- session roadmap terrain-overlay` and repeat the browser round trip from a production preview. Confirm the dashboard refreshes less often than the viewport.

## Phase 7

**Profiling, stabilization and expansion**

- [x] Measure the simulation at four population sizes and add separate FPS and tick-rate
  readouts. See [results and browser procedure](../../performance.md).

- [x] Benchmark 100, 250, 500 and 1,000 creatures and check snapshot size and retained entities in `tests/simulation/benchmark.test.ts`.
- [x] Exercise bounded populations and long-run simulation invariants in `tests/simulation/integration.test.ts`.
- [ ] **Profile independently.** Run `npm test -- benchmark` and profile the production preview at the same population sizes. Record device, browser, seed, duration, steps per second, FPS and heap observations in a new `docs/performance.md`. Separate worker time from PixiJS frame time.
- [x] **Check retention.** Repeat run, reset and load cycles. Compare heap snapshots after collection and check dead creatures, grid entries, charts and display objects for sustained growth.
- [x] **Act on measurements.** If traces show message copies or offscreen draws dominate, tune `src/workers/simulation.worker.ts` or `src/rendering/PixiWorld.ts` respectively. Repeat identical runs and compare timings and deterministic state. Record a decision to skip optimization if unwarranted.
- [ ] **Check compatibility.** Exercise supported browsers with valid, outdated and corrupt saves. Verify visible errors and recovery. Document tested population and speed limits with device details in README.
- [x] **Isolate optional expansions.** The classic habitat switch disables procedural terrain. `tests/simulation/roadmap.test.ts` compares the restored baseline against the original simulation.

**Exit check.** Run the full suite, type check and build. Link the benchmark table, memory observations and browser results from README before marking stabilization complete.


The 2026-12-26 [release checklist](2026-12-26-release-readiness.md) tracks outstanding
locked build and cross-browser checks. The [browser suite](../../../scripts/browser-check.cjs)
covered controls, generation 2 inspection, the terrain legend, camera, overlays and storage.
See [retention and frame rates](../../performance.md#rendering-and-retention).
