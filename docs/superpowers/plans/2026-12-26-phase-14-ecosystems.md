# Phase 14 · Seasons, regional events and migration Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement the approved plan task by task. Track work with the checkboxes below.

**Goal:** Run repeatable experiments in which seasons and regional events change resource availability and reveal migration between biomes.

**Architecture:** Derive seasonal effects from the simulation tick. Apply temporary local modifiers without changing base terrain. Track transitions in a bounded worker summary that can be viewed independently of climate effects.

**Tech Stack:** TypeScript, Vitest, Web Workers, React, PixiJS 8, Zod and IndexedDB via idb.

**Spec:** [Project description](../../neural-creatures-project-description.md) §§7.1, 7.6, 8.4, 9, 10.2–5 · [Expansion roadmap](../../evoterra-expansion-roadmap.md) · [Original checklist](2026-12-26-evoterra-roadmap.md)

## Global constraints

- Apply the [shared implementation decisions](../../evoterra-expansion-roadmap.md#shared-implementation-decisions) and [repository rules](../../../AGENTS.md). Keep the worker deterministic and independent of React and PixiJS.
- **Prerequisites.** Phase 9 thermal model, Phase 12 group summaries and Phase 6 history. Migration tracking works with seasons and species grouping disabled.
- **Existing groundwork.** Temperature, moisture, biome cells, fixed ticks and food regeneration already exist. Static terrain is regenerated from seed on load.
- **Status.** Implemented locally on 2026-12-26. The isolated Chromium suite passed. Official npm verification remains open.

For each task, write the failing case first, confirm the expected failure, then implement and rerun the focused tests. Keep each passing task independently reviewable.

## Files and interfaces

- Create `src/simulation/terrain/climate.ts`, `src/simulation/analytics/migration.ts` and `src/components/ClimatePanel.tsx`.
- Modify `src/simulation/core/config.ts`, `types.ts`, `stepSimulation.ts`, `stats.ts`, `session.ts`, `save.ts`, `src/simulation/resources/createFood.ts` and Phase 9 temperature lookup.
- Extend `src/shared/messages.ts`, `src/app/App.tsx`, `src/rendering/PixiWorld.ts`, `terrainOverlay.ts` and the terrain inspector.
- Create `tests/simulation/ecosystems.test.ts` for the new rules. Extend `tests/simulation/roadmap.test.ts` for session, replay and checkpoint integration.

Use `seasonAt(tick: number, duration: number): number` with zero-based spring, summer, autumn and winter. Duration is a positive integer in simulation ticks. A regional event has a type, first tick, exclusive end tick, center cell, radius and magnitude.

## Task 1 · Prove the first rule

- [x] Add the following Vitest case to `tests/simulation/ecosystems.test.ts`.
- [ ] Run `npm test -- ecosystems`. Confirm the missing helper or incorrect result explains the failure.

```ts
import { expect, it } from 'vitest'
import { seasonAt } from '../../src/simulation/terrain/climate.ts'

it('changes season on the boundary and wraps after winter', () => {
  expect([0, 29, 30, 90, 120].map(t => seasonAt(t, 30))).toEqual([0, 0, 1, 3, 0])
  expect(() => seasonAt(0, 0)).toThrow()
})
```

- [x] Validate nonnegative integer ticks and positive integer duration. Return `Math.floor(tick / duration) % 4`. Use the same tick convention in the panel and worker.
- [ ] Rerun `npm test -- ecosystems` and confirm this case passes before integration.

## Task 2 · Apply seasonal climate

- [x] Add independent season, event and migration settings. Default an enabled season to 1,800 ticks. Test disabled behavior, exact transitions, pause, step, reset and different playback speeds.
- [x] Use temperature offsets [0, 0.1, 0, −0.1] and growth factors [1.25, 1, 0.85, 0.5]. Clamp effective temperature to [0,1]. Multiply each patch’s base regeneration by the current factor and cap at capacity. Never compound modifiers across ticks.
- [x] Apply temperature effects only when thermal stress is enabled. Test a cold and warm cell under identical seasonal offsets. Confirm base fields stay unchanged.

## Task 3 · Run regional events

- [x] Start with configurable drought and cold snaps. Accept up to 16 scheduled events at world creation. Validate centers, radius, duration and magnitude [0,1]. Show the schedule and let the player disable events independently.
- [x] Within the radius and active interval, multiply growth by (1 − drought magnitude) and subtract cold magnitude before the final temperature clamp. Apply overlap in schedule order. Test a boundary cell, an outside cell and the first tick after recovery.
- [x] Save the schedule and settings. Derive active events from the restored tick. Test saves immediately before and during overlap without consuming any simulation RNG.

## Task 4 · Measure migration and show the result

- [x] Track each survivor’s last established biome. Require 30 consecutive ticks in a different biome before counting a transition. Reset pending movement on return. Exclude births, deaths and initial placement. Test jitter and sustained crossings.
- [x] Count transitions in a six-by-six origin and destination matrix. Sample every 150 ticks, retain 120 windows and persist pending dwell counters. Bound any group filters by Phase 12 limits. Clear all counters on reset.
- [x] Show the season, ticks to next change, active event boundaries and a labeled migration matrix. Allow selecting an origin and destination to highlight habitats. Provide a text summary for keyboard users.
- [x] Run the same seed with seasons only, events only, both on and both off. Record growth, thermal cost, occupancy, confirmed crossings and population without requiring a specific evolutionary outcome.

## Exit checklist

- [x] Complete two cycles in a shortened fixture. Check exact transition ticks, regional recovery, pause, save/load and replay at 1× and 10×.
- [x] Run a 9,000-tick scenario and check history size, grid counts, energy and resource bounds. Compare performance to the static world.
- [ ] Run `npm test -- ecosystems roadmap session`. Require passing enabled, disabled, reset and save/resume scenarios. Compare the full resulting simulation state and RNG after 300 further ticks.
- [ ] Run the full test, typecheck, build and preview checks in the shared roadmap. Record browser and performance evidence against [the baseline](../../performance.md). Check keyboard access and a narrow viewport.
- [x] Attach results here, update the [phase index](../../evoterra-expansion-roadmap.md) and document any changed formulas, settings or versions. Keep unverified items open.

## Local verification · 2026-12-26

Tests cover overlap, exact recovery, migration dwell, bounded history and matching 1× and 10× states. The performance report includes four same-seed climate scenarios. The browser checked a drought at ticks 0, 1 and 2 and selected a migration route.

See the [shared measurements and test limitations](../../performance.md#expansion-checks). The temporary V8 harness exercised the new cases. The later Node checks used an adapter because the npm registry returned HTTP 403.

See the [2026-12-26 release checks](2026-12-26-release-readiness.md) and [Chromium results](../../performance.md#browser-acceptance) for the integrated build and remaining gates.
