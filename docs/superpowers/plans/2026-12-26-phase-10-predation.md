# Phase 10 · Predators and prey Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement the approved plan task by task. Track work with the checkboxes below.

**Goal:** Allow locally perceived pursuit, defense and feeding with explicit costs and one recorded cause per death.

**Architecture:** The network controls movement and attack intent. Resolve contact in stable order against the post-movement grid, then remove victims in the existing cleanup pass.

**Tech Stack:** TypeScript, Vitest, Web Workers, React, PixiJS 8, Zod and IndexedDB via idb.

**Spec:** [Project description](../../neural-creatures-project-description.md) §§6, 7.5, 8.4 · [Expansion roadmap](../../evoterra-expansion-roadmap.md) · [Original checklist](2026-12-26-evoterra-roadmap.md)

## Global constraints

- Apply the [shared implementation decisions](../../evoterra-expansion-roadmap.md#shared-implementation-decisions) and [repository rules](../../../AGENTS.md). Keep the worker deterministic and independent of React and PixiJS.
- **Prerequisites.** Phase 9 shared cost and perception paths. Predation must operate without temperature or hydration.
- **Existing groundwork.** Nearby creatures can already be queried through the spatial grid. Energy, death counters and neural actions exist.
- **Status.** Implemented locally on 2026-12-26. The isolated Chromium suite passed. Official npm verification remains open.

For each task, write the failing case first, confirm the expected failure, then implement and rerun the focused tests. Keep each passing task independently reviewable.

## Files and interfaces

- Create `src/simulation/creatures/predation.ts` for intent resolution and accounting.
- Modify `src/simulation/creatures/perception.ts`, `src/simulation/core/stepSimulation.ts`, `types.ts`, `config.ts` and `stats.ts`.
- Extend `src/simulation/neural/network.ts`, `genome.ts`, `src/simulation/core/session.ts` and `src/shared/messages.ts`.
- Create `tests/simulation/predation.test.ts` for the new rules. Extend `tests/simulation/roadmap.test.ts` for session, replay and checkpoint integration.

Proposed pure helper `preyGain(remaining: number, capacity: number, yieldRatio: number): number` receives victim energy and the attacker’s free capacity after attack cost. Resolve each target ID at most once per tick.

## Task 1 · Prove the first rule

- [x] Add the following Vitest case to `tests/simulation/predation.test.ts`.
- [ ] Run `npm test -- predation`. Confirm the missing helper or incorrect result explains the failure.

```ts
import { expect, it } from 'vitest'
import { preyGain } from '../../src/simulation/creatures/predation.ts'

it('never credits more energy than the available yield or free capacity', () => {
  expect(preyGain(20, 30, 0.5)).toBe(10)
  expect(preyGain(20, 3, 0.5)).toBe(3)
  expect(preyGain(0, 30, 0.5)).toBe(0)
})
```

- [x] Return `Math.min(capacity, remaining * yieldRatio)` for nonnegative inputs with yieldRatio in [0,1]. Keep attack costs separate from gain.
- [ ] Rerun `npm test -- predation` and confirm this case passes before integration.

## Task 2 · Sense and choose

- [x] Add inherited attack strength and defense in [0,1] with bounded mutation. Use a fixture with two visible candidates, an occluded candidate and one outside vision.
- [x] Use local grid candidates excluding self. Reject lines crossing blocked cells, choose nearest then lowest ID and append direction X/Y [−1,1], proximity and target defense [0,1]. Zero all four when absent.
- [x] Append a sigmoid attack output. Require ≥ 0.8 to attempt contact. Leave pursuit to normal movement outputs. Add a zero attack action to the debug controller.

## Task 3 · Resolve simultaneous attempts

- [x] Test two attackers targeting one victim, reciprocal attacks, cooldown, a fleeing target and a victim that also reaches zero energy. Assert a single kill and a single transfer.
- [x] Process eligible attackers by ascending ID. Skip dead or already claimed targets. Require contact within summed radii plus two units and a clear path. Spend two energy and start a one-second cooldown on valid attempts with energy above two.
- [x] Require strength strictly above defense. Award 50% of remaining victim energy subject to capacity. Mark the victim dead, skip later actions and remove it once before reproduction. Ensure failed attacks still cost energy.
- [x] Assert that a successful attacker can cross the existing reproduction threshold and a dead victim cannot reproduce. Check population equals founders plus births minus deaths.

## Task 4 · Expose and persist outcomes

- [x] Add attacks, successful kills and cause totals to STATS. Show the selected target, cooldown and last outcome in `src/components/inspector/CreatureInspector.tsx`. Add a brief optional contact marker to `src/rendering/PixiWorld.ts` with reduced-motion support.
- [x] Extend `src/simulation/core/save.ts` for the settings, traits, cooldowns and counters. Resume during cooldown and assert the next eligible tick matches.

## Exit checklist

- [x] Confirm no attack crosses water or receives energy twice. Verify that disabling the feature removes all extra neural signals and RNG draws.
- [x] Run a mixed population for 9,000 ticks and record births, deaths by cause and grid size. Extinction is an allowed outcome.
- [ ] Run `npm test -- predation roadmap session`. Require passing enabled, disabled, reset and save/resume scenarios. Compare the full resulting simulation state and RNG after 300 further ticks.
- [ ] Run the full test, typecheck, build and preview checks in the shared roadmap. Record browser and performance evidence against [the baseline](../../performance.md). Check keyboard access and a narrow viewport.
- [x] Attach results here, update the [phase index](../../evoterra-expansion-roadmap.md) and document any changed formulas, settings or versions. Keep unverified items open.

## Local verification · 2026-12-26

The worker resolves contact in ID order. Tests cover blocked sight, nearest-ID ties, reciprocal attacks, defense, costs, cooldown restoration and a kill funding a birth. The mixed run recorded nine kills. Verify marker readability in WebGL.

See the [shared measurements and test limitations](../../performance.md#expansion-checks). The temporary V8 harness exercised the new cases. The later Node checks used an adapter because the npm registry returned HTTP 403.

See the [2026-12-26 release checks](2026-12-26-release-readiness.md) and [Chromium results](../../performance.md#browser-acceptance) for the integrated build and remaining gates.
