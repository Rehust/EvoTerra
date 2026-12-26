# Phase 11 · Sexual reproduction and crossover Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement the approved plan task by task. Track work with the checkboxes below.

**Goal:** Give players a paired reproduction mode with inspectable inheritance from two parents.

**Architecture:** Use the existing reproduction stage and grid for deterministic matching. Validate the entire birth before changing either parent or appending a newborn.

**Tech Stack:** TypeScript, Vitest, Web Workers, React, PixiJS 8, Zod and IndexedDB via idb.

**Spec:** [Project description](../../neural-creatures-project-description.md) §§5.2–3, 7.4, 8.2, 14 · [Expansion roadmap](../../evoterra-expansion-roadmap.md) · [Original checklist](2026-12-26-evoterra-roadmap.md)

## Global constraints

- Apply the [shared implementation decisions](../../evoterra-expansion-roadmap.md#shared-implementation-decisions) and [repository rules](../../../AGENTS.md). Keep the worker deterministic and independent of React and PixiJS.
- **Prerequisites.** Phase 10 inherited traits and versioned neural layout. Retain the existing asexual mode as the default.
- **Existing groundwork.** The current birth path checks one parent, transfers energy, clones and mutates its genome, and records a single parent ID.
- **Status.** Implemented locally on 2026-12-26. The isolated Chromium suite passed. Official npm verification remains open.

For each task, write the failing case first, confirm the expected failure, then implement and rerun the focused tests. Keep each passing task independently reviewable.

## Files and interfaces

- Create `src/simulation/neural/crossover.ts` and `src/simulation/creatures/pairing.ts`.
- Modify `src/simulation/creatures/reproduction.ts`, `creature.ts`, `src/simulation/core/types.ts`, `config.ts`, `stepSimulation.ts` and `stats.ts`.
- Extend `src/simulation/core/save.ts`, `session.ts`, `src/shared/messages.ts` and `src/components/inspector/CreatureInspector.tsx`.
- Create `tests/simulation/crossover.test.ts` for the new rules. Extend `tests/simulation/roadmap.test.ts` for session, replay and checkpoint integration.

Use `crossScalars(a: readonly number[], b: readonly number[], draw: () => number): number[]`. Draw once per scalar in a fixed documented order. Use the worker RNG for real births and a controlled draw sequence in tests.

## Task 1 · Prove the first rule

- [x] Add the following Vitest case to `tests/simulation/crossover.test.ts`.
- [ ] Run `npm test -- crossover`. Confirm the missing helper or incorrect result explains the failure.

```ts
import { expect, it } from 'vitest'
import { crossScalars } from '../../src/simulation/neural/crossover.ts'

it('inherits from both arrays without aliasing', () => {
  const a = [1, 2]
  const b = [3, 4]
  const draws = [0.1, 0.9]
  const child = crossScalars(a, b, () => draws.shift()!)
  expect(child).toEqual([1, 4])
  child[0] = 99
  expect(a).toEqual([1, 2])
  expect(() => crossScalars(a, [], () => 0)).toThrow()
})
```

- [x] Reject mismatched lengths before drawing. Return `a.map((value, i) => draw() < 0.5 ? value : b[i])`. Build independent arrays for every child.
- [ ] Rerun `npm test -- crossover` and confirm this case passes before integration.

## Task 2 · Match eligible pairs

- [x] Add an asexual or paired setting to the new-world controls in `src/app/App.tsx`. Test isolated creatures, self-selection, mismatched layouts, exhausted mates and a three-way tie.
- [x] Require both neural reproduction intents and both existing eligibility checks. Search within 24 world units, choose nearest then lowest ID, and process initiators by ID. Reserve each parent once per successful pairing.
- [x] Check population, space and passability before consuming randomness. Use the largest possible newborn radius for the placement check and confirm a clear path between partners. Failed matches must leave energy, counters, IDs, cooldowns and RNG untouched.

## Task 3 · Commit one birth

- [x] Cross traits in declared order, then input weights, hidden biases, output weights and output biases. Run `mutateGenome` once on the crossed genome. Test mutation disabled, full mutation, clamping and identical parents with distinct IDs.
- [x] Charge each parent half of the configured offspring transfer, apply both cooldowns and credit the newborn once. Update the grid, next ID and birth count exactly once. Newborns act next tick.
- [x] Store the lower ID as primary parent and the other as second parent. Define depth as one plus the maximum parental depth. Retain the primary root for legacy summaries and label that metric “Primary lineages” for paired worlds.

## Task 4 · Make parentage inspectable

- [x] Show both parent IDs, depth and reproduction mode in inspection responses. Keep the existing single-parent view for asexual births.
- [x] Validate two distinct earlier IDs for paired births, allowing deceased parents. Read older single-parent records with a null second parent. Test a save before pairing and a save immediately after it.

## Exit checklist

- [x] Use a controlled two-parent fixture to check energy conservation, both ancestry links and a reproducible grandchild.
- [x] Compare the asexual path with a pre-phase fixture including RNG state.
- [ ] Run `npm test -- crossover roadmap session`. Require passing enabled, disabled, reset and save/resume scenarios. Compare the full resulting simulation state and RNG after 300 further ticks.
- [ ] Run the full test, typecheck, build and preview checks in the shared roadmap. Record browser and performance evidence against [the baseline](../../performance.md). Check keyboard access and a narrow viewport.
- [x] Attach results here, update the [phase index](../../evoterra-expansion-roadmap.md) and document any changed formulas, settings or versions. Keep unverified items open.

## Local verification · 2026-12-26

The controlled fixture produced a child and grandchild. Both parents, transfer, depth and continuation matched. The mixed 9,000-tick run recorded no paired births, prompting a [five-seed comparison](../../performance.md#paired-births-across-seeds). The new-world controls now offer a 0.6 threshold.

See the [shared measurements and test limitations](../../performance.md#expansion-checks). The temporary V8 harness exercised the new cases. The later Node checks used an adapter because the npm registry returned HTTP 403.

See the [2026-12-26 release checks](2026-12-26-release-readiness.md) and [Chromium results](../../performance.md#browser-acceptance) for the integrated build and remaining gates.
