# Phase 12 · Genetic groups and species analytics Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement the approved plan task by task. Track work with the checkboxes below.

**Goal:** Let players compare genetic similarity, population change and habitat use without affecting creature behavior.

**Architecture:** Classify living genomes at fixed simulation intervals using a bounded set of representatives. Publish summaries to React and only the overlay data requested by the map.

**Tech Stack:** TypeScript, Vitest, Web Workers, React, PixiJS 8, Zod and IndexedDB via idb.

**Spec:** [Project description](../../neural-creatures-project-description.md) §§8.3–4, 10.4 · [Expansion roadmap](../../evoterra-expansion-roadmap.md) · [Original checklist](2026-12-26-evoterra-roadmap.md)

## Global constraints

- Apply the [shared implementation decisions](../../evoterra-expansion-roadmap.md#shared-implementation-decisions) and [repository rules](../../../AGENTS.md). Keep the worker deterministic and independent of React and PixiJS.
- **Prerequisites.** Phase 11 genome layout and ancestry semantics. Grouping must work in asexual worlds as well.
- **Existing groundwork.** The worker already computes population and trait summaries. Existing color and lineage root alone do not measure genome distance.
- **Status.** Implemented locally on 2026-12-26. The isolated Chromium suite passed. Official npm verification remains open.

For each task, write the failing case first, confirm the expected failure, then implement and rerun the focused tests. Keep each passing task independently reviewable.

## Files and interfaces

- Create `src/simulation/analytics/species.ts` for distance and assignment and `src/components/SpeciesPanel.tsx` for the dashboard.
- Modify `src/simulation/core/stepSimulation.ts`, `stats.ts`, `session.ts`, `save.ts` and `src/shared/messages.ts`.
- Connect `src/app/App.tsx`, `useSimulationWorker.ts`, `src/rendering/PixiWorld.ts` and `src/components/inspector/CreatureInspector.tsx`.
- Create `tests/simulation/species.test.ts` for the new rules. Extend `tests/simulation/roadmap.test.ts` for session, replay and checkpoint integration.

Use `meanDistance(a: readonly number[], b: readonly number[]): number` on equally sized vectors normalized to [0,1]. Proposed genome distance is the average of trait distance and neural-parameter distance. Normalize traits by configured ranges and weights and biases by their signed limit.

## Task 1 · Prove the first rule

- [x] Add the following Vitest case to `tests/simulation/species.test.ts`.
- [ ] Run `npm test -- species`. Confirm the missing helper or incorrect result explains the failure.

```ts
import { expect, it } from 'vitest'
import { meanDistance } from '../../src/simulation/analytics/species.ts'

it('measures symmetric normalized distance', () => {
  expect(meanDistance([0, 1], [0, 1])).toBe(0)
  expect(meanDistance([0, 1], [1, 1])).toBe(0.5)
  expect(meanDistance([1, 1], [0, 1])).toBe(0.5)
  expect(() => meanDistance([], [])).toThrow()
})
```

- [x] Reject empty or unequal vectors. Sum `Math.abs(value - b[i])` over a and divide by its length. Keep color, age, energy and position out of the metric.
- [ ] Rerun `npm test -- species` and confirm this case passes before integration.

## Task 2 · Assign stable group IDs

- [x] Test equal genomes with different colors, equal colors with distant genomes, threshold equality and a tie between representatives. Never compare different layouts in one group.
- [x] Sample at initialization and every 150 ticks. Traverse creatures in ascending ID order. Use the nearest immutable representative within threshold 0.15 inclusive, breaking ties by lowest group ID.
- [x] Allocate monotonically increasing IDs. Cap representatives at 64 and count unmatched individuals separately once full. Use bounded representative comparisons and report overflow. Avoid pairwise population scans.
- [x] Record first and last observed ticks and mark a group absent when it disappears at a sample. Show “unobserved” for gaps. Reuse its ID on reappearance. Treat an empty group as an observed extinction only under the documented sampling definition.

## Task 3 · Summarize and compare

- [x] Aggregate count, trait means and ranges, biome occupancy, example ancestors and mean distance to representative. Test that all counts plus overflow equal the sampled population.
- [x] Keep the last 120 samples. Store representatives, threshold, next group ID and history in the versioned checkpoint. Test a save one tick before sampling and one tick after.
- [x] Expose threshold on world creation. Label the panel “Genetic groups” and explain the heuristic. Show population trends, sample tick, range and absent status. Filter by biome or group without reclassifying.
- [x] Read group membership from run-scoped snapshots. Highlight matching visible creatures with an outline and legend. Ignore stale snapshots and clear filters on reset.

## Exit checklist

- [x] Replay with analytics enabled and disabled. Compare creatures, births, deaths, food and random state at equal ticks and different UI speeds.
- [x] Profile at 100 and 1,000 founders. Confirm representative count and sample history stay bounded and record worker cost.
- [ ] Run `npm test -- species roadmap session`. Require passing enabled, disabled, reset and save/resume scenarios. Compare the full resulting simulation state and RNG after 300 further ticks.
- [ ] Run the full test, typecheck, build and preview checks in the shared roadmap. Record browser and performance evidence against [the baseline](../../performance.md). Check keyboard access and a narrow viewport.
- [x] Attach results here, update the [phase index](../../evoterra-expansion-roadmap.md) and document any changed formulas, settings or versions. Keep unverified items open.

## Local verification · 2026-12-26

The bounded representative test assigned 64 groups and counted 36 unmatched founders. The dashboard shows speed and size ranges. Membership travels as a numeric group ID on run-scoped render snapshots, avoiding repeated member-list requests. The browser suite selected and reset a group. The next ID is derived from the retained group count.

See the [shared measurements and test limitations](../../performance.md#expansion-checks). The temporary V8 harness exercised the new cases. The later Node checks used an adapter because the npm registry returned HTTP 403.

See the [2026-12-26 release checks](2026-12-26-release-readiness.md) and [Chromium results](../../performance.md#browser-acceptance) for the integrated build and remaining gates.
