# Phase 8 · Hydration and thirst Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement the approved plan task by task. Track work with the checkboxes below.

**Goal:** Let creatures sense freshwater, drink from shore and survive according to inherited water efficiency.

**Architecture:** Cache freshwater locations when a world is built. The worker computes local water signals and resolves drinking after movement, using the existing terrain mask.

**Tech Stack:** TypeScript, Vitest, Web Workers, React, PixiJS 8, Zod and IndexedDB via idb.

**Spec:** [Project description](../../neural-creatures-project-description.md) §§5.2, 6, 7.3, 10.3 · [Expansion roadmap](../../evoterra-expansion-roadmap.md) · [Original checklist](2026-12-26-evoterra-roadmap.md)

## Global constraints

- Apply the [shared implementation decisions](../../evoterra-expansion-roadmap.md#shared-implementation-decisions) and [repository rules](../../../AGENTS.md). Keep the worker deterministic and independent of React and PixiJS.
- **Prerequisites.** Phase 5 freshwater and Phase 6 checkpoint support. Capture an unmodified version 1 save first.
- **Existing groundwork.** Biome ID 2 already denotes impassable freshwater. The current genome has four traits and no hydration state.
- **Status.** Implemented locally on 2026-12-26. The isolated Chromium suite passed. Official npm verification remains open.

For each task, write the failing case first, confirm the expected failure, then implement and rerun the focused tests. Keep each passing task independently reviewable.

## Files and interfaces

- Create `src/simulation/creatures/hydration.ts` for water balance and `src/simulation/terrain/water.ts` for shoreline queries.
- Modify `src/simulation/core/types.ts`, `config.ts`, `createSimulation.ts` and `stepSimulation.ts` in that directory for state, settings, indexing and tick order.
- Extend `src/simulation/creatures/creature.ts`, `perception.ts`, `src/simulation/neural/genome.ts` and `network.ts` for inheritance and decisions.
- Create `tests/simulation/hydration.test.ts` for the new rules. Extend `tests/simulation/roadmap.test.ts` for session, replay and checkpoint integration.

Proposed helper `waterAfter(current: number, loss: number, efficiency: number, intake: number): number` uses normalized water and per-step amounts. A shoreline query returns the closest point on the nearest freshwater cell within vision or null. Resolve ties by row-major cell index.

## Task 1 · Prove the first rule

- [x] Add the following Vitest case to `tests/simulation/hydration.test.ts`.
- [ ] Run `npm test -- hydration`. Confirm the missing helper or incorrect result explains the failure.

```ts
import { expect, it } from 'vitest'
import { waterAfter } from '../../src/simulation/creatures/hydration.ts'

it('applies inherited efficiency and caps drinking', () => {
  expect(waterAfter(0.6, 0.2, 2, 0)).toBeCloseTo(0.5)
  expect(waterAfter(0.9, 0.1, 1, 0.4)).toBe(1)
  expect(waterAfter(0.1, 0.2, 1, 0)).toBe(0)
})
```

- [x] Implement the helper as `Math.max(0, Math.min(1, current - loss / efficiency + intake))`. Reject nonpositive efficiency in configuration and saves.
- [ ] Rerun `npm test -- hydration` and confirm this case passes before integration.

## Task 2 · Find water without crossing it

- [x] Build a 3×3 fixture with a center water cell. Test dry land, diagonal approach, equal-distance shores and no nearby water. Verify movement still rejects the water cell.
- [x] Search only cells intersecting vision. Clamp the creature position to each water rectangle to measure distance to its edge. Recheck drinking reach after movement using radius plus two world units.
- [x] Add a hydration setting to INIT in `src/shared/messages.ts` and `src/simulation/core/session.ts`. Disable it for classic or waterless worlds and explain why in `src/app/App.tsx`.

## Task 3 · Integrate inheritance and survival

- [x] Create a baseline replay fixture before changing network dimensions. Introduce the versioned layout described in the roadmap. Hydration adds four inputs and one sigmoid output for a 12–12–5 layout.
- [x] Append hydration and water proximity in [0,1] and direction X/Y in [−1,1]. Return zero proximity and direction when no source is visible. Expose the drink output in the inspector.
- [x] Start founders and newborns at 1. Inherit and mutate water efficiency within [0.5,2]. Test deep copying, bounds and both controller paths.
- [x] Use loss 0.005 per second and intake 0.25 per second at a reachable bank when drink ≥ 0.5. Multiply both by fixed dt. Remove dehydrated creatures once before reproduction and test simultaneous starvation.

## Task 4 · Make thirst observable and resumable

- [x] Extend `src/components/inspector/CreatureInspector.tsx` with a labeled water meter, efficiency, current loss and drink intent.
- [x] In a browser, confirm the meter rises only within reach.
- [x] Persist hydration, efficiency, settings, layout ID and deaths in `src/simulation/core/save.ts`. Reuse the regenerated biome grid as the water index on load. Test water outside [0,1], a mismatched layout and a baseline checkpoint.

## Exit checklist

- [x] Run a dry fixture to dehydration and an otherwise identical shoreline fixture to recovery. Record water levels and death counts.
- [x] Disable hydration and prove the original 8–12–4 replay remains identical.
- [ ] Run `npm test -- hydration roadmap session`. Require passing enabled, disabled, reset and save/resume scenarios. Compare the full resulting simulation state and RNG after 300 further ticks.
- [ ] Run the full test, typecheck, build and preview checks in the shared roadmap. Record browser and performance evidence against [the baseline](../../performance.md). Check keyboard access and a narrow viewport.
- [x] Attach results here, update the [phase index](../../evoterra-expansion-roadmap.md) and document any changed formulas, settings or versions. Keep unverified items open.


## Local verification · 2026-12-26

- A temporary V8 harness ran the eight new cases and the existing tests, 156 passing in total. Before implementation, the helper was missing and the integration cases failed on intake, inheritance and loading. The official npm commands remain unchecked because Node and npm were absent.
- With a starting level of 0.00001 and efficiency 1, one 1/30 s step raised the bank fixture to approximately 0.00817667. The dry fixture had one dehydration death and zero births. Simultaneous energy depletion counted once as starvation.
- Both classic and procedural baseline runs matched their pre-change serialized checkpoints byte for byte after 300 ticks. The version 1 fixture is in `tests/fixtures/phase7.ts`. A version 2 checkpoint replayed identically for 300 additional ticks.
- With procedural seed 20261111 and hydration enabled, the 9,000-tick run produced 44 births, 117 deaths (28 from dehydration) and 27 survivors. Creature grid size matched the live count at every tick. Reloading at ticks 3,000, 6,000 and 9,000 reproduced the original checkpoint bytes.
- The isolated browser check confirmed hydration at the bank and inland, keyboard access and narrow-screen layout. These local observations cover one seed and do not establish ecosystem balance.

See the [2026-12-26 release checks](2026-12-26-release-readiness.md) and [Chromium results](../../performance.md#browser-acceptance) for the integrated build and remaining gates.
