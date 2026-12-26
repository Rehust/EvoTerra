# Phase 13 · Interactive family trees Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement the approved plan task by task. Track work with the checkboxes below.

**Goal:** Explore both parental branches and descendants while keeping memory bounded after ancestors die.

**Architecture:** Maintain compact birth and death records in the worker. The inspector requests a bounded subgraph and renders an accessible tree with shared ancestors represented once.

**Tech Stack:** TypeScript, Vitest, Web Workers, React, PixiJS 8, Zod and IndexedDB via idb.

**Spec:** [Project description](../../neural-creatures-project-description.md) §§8.2–4, 10.3–4, 14 · [Expansion roadmap](../../evoterra-expansion-roadmap.md) · [Original checklist](2026-12-26-evoterra-roadmap.md)

## Global constraints

- Apply the [shared implementation decisions](../../evoterra-expansion-roadmap.md#shared-implementation-decisions) and [repository rules](../../../AGENTS.md). Keep the worker deterministic and independent of React and PixiJS.
- **Prerequisites.** Phase 11 paired ancestry. Phase 12 labels are optional and must never be required for tree navigation.
- **Existing groundwork.** The inspector shows generation, parent and root. Live creatures are removed on death, so historic links require separate records.
- **Status.** Implemented locally on 2026-12-26. The isolated Chromium suite passed. Official npm verification remains open.

For each task, write the failing case first, confirm the expected failure, then implement and rerun the focused tests. Keep each passing task independently reviewable.

## Files and interfaces

- Create `src/simulation/analytics/ancestry.ts` and `src/components/AncestryPanel.tsx`.
- Modify `src/simulation/core/createSimulation.ts`, `stepSimulation.ts`, `session.ts`, `save.ts` and `src/simulation/creatures/reproduction.ts`.
- Extend `src/shared/messages.ts`, `src/app/useSimulationWorker.ts`, `App.tsx`, `styles.css` and `src/components/inspector/CreatureInspector.tsx`.
- Create `tests/simulation/ancestry.test.ts` for the new rules. Extend `tests/simulation/roadmap.test.ts` for session, replay and checkpoint integration.

Use `parentIds(primary: number | null, secondary: number | null): number[]`. Records store ID, parent IDs, depth, birth tick and optional death tick. A tree request carries run ID, request ID, focal creature ID, direction and max depth.

## Task 1 · Prove the first rule

- [x] Add the following Vitest case to `tests/simulation/ancestry.test.ts`.
- [ ] Run `npm test -- ancestry`. Confirm the missing helper or incorrect result explains the failure.

```ts
import { expect, it } from 'vitest'
import { parentIds } from '../../src/simulation/analytics/ancestry.ts'

it('retains founder zero and both parents', () => {
  expect(parentIds(null, null)).toEqual([])
  expect(parentIds(0, null)).toEqual([0])
  expect(parentIds(0, 7)).toEqual([0, 7])
})
```

- [x] Filter only null values with a number type guard and preserve first occurrence with a Set. Reject duplicate IDs during save validation. An ID of zero is a valid founder.
- [ ] Rerun `npm test -- ancestry` and confirm this case passes before integration.

## Task 2 · Retain compact ancestry

- [x] Record founders on world creation, children after successful birth and deaths before removal. Build a reverse child index. Never retain genomes, sprites or live creature objects in the archive.
- [x] Keep all live records and up to 2,000 deceased records. Evict oldest deaths by tick then ID. Remove corresponding reverse-index entries and show an explicit unavailable-history marker for lost links.
- [x] Persist the bounded records and rebuild indexes after validation. Reject cycles, duplicate IDs, parent IDs at or above the child ID and deaths before birth. For older saves show missing history explicitly.

## Task 3 · Query a family graph

- [x] Create a fixture with two parents sharing one ancestor. Traverse breadth-first with a visited set, preserving both incoming edges. Test ancestors and descendants, extinct families, truncated branches and unknown focal IDs.
- [x] Limit each response to four generations and 64 nodes. Sort by generation then ID, report truncation and allow re-centering. Respond only to requests. Drop stale replies after selection changes or reset.

## Task 4 · Navigate the tree

- [x] Add a Family action to the inspector. Render selectable nodes with ID, depth, living status and optional group. Draw shared edges once and provide a keyboard-navigable list showing the same relationships.
- [x] Allow a living node to select its map creature. Keep historical nodes in the tree with their birth and death ticks. Test back navigation, collapsed mobile layout and focus return on close.

## Exit checklist

- [x] Open a paired grandchild, follow each parent to a common ancestor and return through descendants. Confirm identical links after saving and loading.
- [x] Simulate more than 2,000 deaths and prove the archive and reverse indexes stay bounded. Verify an evicted ancestor is distinguishable from a founder.
- [ ] Run `npm test -- ancestry roadmap session`. Require passing enabled, disabled, reset and save/resume scenarios. Compare the full resulting simulation state and RNG after 300 further ticks.
- [ ] Run the full test, typecheck, build and preview checks in the shared roadmap. Record browser and performance evidence against [the baseline](../../performance.md). Check keyboard access and a narrow viewport.
- [x] Attach results here, update the [phase index](../../evoterra-expansion-roadmap.md) and document any changed formulas, settings or versions. Keep unverified items open.

## Local verification · 2026-12-26

The reverse child index is rebuilt on demand from retained records. The harness covered shared ancestors, archive eviction, stale runs, dead records, cycles and the 64-node cap. The browser checked both branches of a common ancestor, Back, focus return and reload.

See the [shared measurements and test limitations](../../performance.md#expansion-checks). The temporary V8 harness exercised the new cases. The later Node checks used an adapter because the npm registry returned HTTP 403.

See the [2026-12-26 release checks](2026-12-26-release-readiness.md) and [Chromium results](../../performance.md#browser-acceptance) for the integrated build and remaining gates.
