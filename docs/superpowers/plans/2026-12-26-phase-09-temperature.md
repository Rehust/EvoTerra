# Phase 9 · Temperature and climate stress Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement the approved plan task by task. Track work with the checkboxes below.

**Goal:** Show why equally active creatures can spend different amounts of energy in the same habitat.

**Architecture:** Sample the existing temperature field by cell. A pure stress calculation scales basal metabolism while preserving the separate movement charge.

**Tech Stack:** TypeScript, Vitest, Web Workers, React, PixiJS 8, Zod and IndexedDB via idb.

**Spec:** [Project description](../../neural-creatures-project-description.md) §§4, 5.2, 7.3, 10.2–3 · [Expansion roadmap](../../evoterra-expansion-roadmap.md) · [Original checklist](2026-12-26-evoterra-roadmap.md)

## Global constraints

- Apply the [shared implementation decisions](../../evoterra-expansion-roadmap.md#shared-implementation-decisions) and [repository rules](../../../AGENTS.md). Keep the worker deterministic and independent of React and PixiJS.
- **Prerequisites.** Phase 8 layout and settings support. Temperature must also run with hydration disabled.
- **Existing groundwork.** The generator already stores normalized temperature. The worker currently sends biome IDs to the renderer and charges a biome movement multiplier.
- **Status.** Implemented locally on 2026-12-26. The isolated Chromium suite passed. Official npm verification remains open.

For each task, write the failing case first, confirm the expected failure, then implement and rerun the focused tests. Keep each passing task independently reviewable.

## Files and interfaces

- Create `src/simulation/creatures/temperature.ts` for stress and local temperature lookup.
- Modify `src/simulation/core/types.ts`, `config.ts`, `stepSimulation.ts`, `src/simulation/creatures/energy.ts` and `perception.ts`.
- Extend `src/simulation/neural/genome.ts`, `network.ts`, `src/shared/messages.ts` and `src/simulation/core/session.ts`.
- Create `tests/simulation/temperature.test.ts` for the new rules. Extend `tests/simulation/roadmap.test.ts` for session, replay and checkpoint integration.

Use `thermalStress(local: number, preferred: number, tolerance: number): number`. All values use normalized climate units. A result of zero means no additional energy expenditure.

## Task 1 · Prove the first rule

- [x] Add the following Vitest case to `tests/simulation/temperature.test.ts`.
- [ ] Run `npm test -- temperature`. Confirm the missing helper or incorrect result explains the failure.

```ts
import { expect, it } from 'vitest'
import { thermalStress } from '../../src/simulation/creatures/temperature.ts'

it('charges equal stress for equal hot and cold departures', () => {
  expect(thermalStress(0.5, 0.5, 0.1)).toBe(0)
  expect(thermalStress(0.9, 0.5, 0.1)).toBeCloseTo(0.3)
  expect(thermalStress(0.1, 0.5, 0.1)).toBeCloseTo(0.3)
})
```

- [x] Return `Math.min(1, Math.max(0, Math.abs(local - preferred) - tolerance))`. Validate all arguments against configured ranges at input boundaries.
- [ ] Rerun `npm test -- temperature` and confirm this case passes before integration.

## Task 2 · Charge the correct cost

- [x] Create tests for exact tolerance boundaries, map edges and a missing field. Disable climate stress on classic terrain. Ensure heat alone never changes the movement multiplier.
- [x] Add heritable preferred temperature [0,1] and tolerance [0.05,0.25]. Apply existing bounded mutation. Test inheritance and validate both traits on load.
- [x] Append signed local departure [−1,1] and stress [0,1] to perception. Sample before movement for decisions and after movement for costs. Use basal cost × (1 + stress) once per tick.
- [x] Run equal-distance fixtures with zero stress and stress 0.3. Compare the 30% difference in basal cost while holding all other costs constant.

## Task 3 · Explain the climate on screen

- [x] Send the static temperature grid once in WORLD. Add a toggle to `src/rendering/terrainOverlay.ts` and `src/components/terrain/TerrainPanel.tsx`. Cache a cool-to-warm layer in `src/rendering/PixiWorld.ts` and clear it on world replacement.
- [x] Label the low and high ends of the legend. Show local temperature, preferred band and extra energy per second in `src/components/inspector/CreatureInspector.tsx`. Compare clicked cells to the worker values.
- [x] Update `src/simulation/core/save.ts` for the traits and enabled layout. Reconstruct the field from the seed and verify the first resumed energy calculation.

## Exit checklist

- [x] Verify heat, cold and neutral fixtures with hydration independently on and off.
- [x] Toggle the overlay repeatedly while paused and prove the world state and RNG do not change.
- [ ] Run `npm test -- temperature roadmap session`. Require passing enabled, disabled, reset and save/resume scenarios. Compare the full resulting simulation state and RNG after 300 further ticks.
- [ ] Run the full test, typecheck, build and preview checks in the shared roadmap. Record browser and performance evidence against [the baseline](../../performance.md). Check keyboard access and a narrow viewport.
- [x] Attach results here, update the [phase index](../../evoterra-expansion-roadmap.md) and document any changed formulas, settings or versions. Keep unverified items open.

## Local verification · 2026-12-26

The temperature overlay uses the worker field and current modifiers. Tests cover heat, cold, tolerance boundaries, classic terrain and hydration combinations. A clicked cell matched the worker temperature. Paused overlay changes preserved checkpoint bytes.

See the [shared measurements and test limitations](../../performance.md#expansion-checks). The temporary V8 harness exercised the new cases. The later Node checks used an adapter because the npm registry returned HTTP 403.

See the [2026-12-26 release checks](2026-12-26-release-readiness.md) and [Chromium results](../../performance.md#browser-acceptance) for the integrated build and remaining gates.
