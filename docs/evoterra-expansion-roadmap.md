# EvoTerra expansion roadmap · Phases 8–14

These are additions to the [original seven phases](superpowers/plans/2026-12-26-evoterra-roadmap.md). Phases 8–14 are implemented locally. The isolated Chromium suite passed. The locked build and device checks are open. See [verification evidence](performance.md#browser-acceptance). The linked plans are the task checklists. Mark a phase complete here only after its exit checks pass.

| Status | Phase and plan | What a player can observe | Depends on |
| --- | --- | --- | --- |
| In review | [8 · Hydration](superpowers/plans/2026-12-26-phase-08-hydration.md) | A thirsty creature approaches a bank, drinks and recovers | Freshwater, perception, energy |
| In review | [9 · Temperature](superpowers/plans/2026-12-26-phase-09-temperature.md) | The same climate costs different creatures different amounts of energy | 8, terrain fields |
| In review | [10 · Predators and prey](superpowers/plans/2026-12-26-phase-10-predation.md) | Creatures pursue, escape or defend themselves using local signals | 8–9, spatial grid |
| In review | [11 · Sexual reproduction](superpowers/plans/2026-12-26-phase-11-crossover.md) | A child inherits traits and neural parameters from two parents | 10, existing mutation and birth rules |
| In review | [12 · Species groups](superpowers/plans/2026-12-26-phase-12-species.md) | Genetic groups appear, spread and disappear across habitats | 11, statistics and history |
| In review | [13 · Family trees](superpowers/plans/2026-12-26-phase-13-ancestry.md) | Selecting a creature reveals both parental branches and descendants | 11, optional labels from 12 |
| In review | [14 · Dynamic ecosystems](superpowers/plans/2026-12-26-phase-14-ecosystems.md) | Seasons and local shocks change resources and migration patterns | 8–9, 12, bounded history |

## Where to start

**Next release work.** Keep the open [browser and profiling checks](performance.md) visible. Verify the existing build, controls, camera, storage and replay before attributing regressions to a new feature. Capture a classic and a procedural checkpoint plus reference state for the same seed. Keep the originals untouched.

**Exercise the experiments.** Follow the [controls guide](../README.md#experiments). Compare the same seed in a baseline and an experimental run. The [five-seed comparison](performance.md#paired-births-across-seeds) explains the new 0.6 pair threshold and its survival tradeoff.

## Shared implementation decisions

These are planning defaults. Numeric costs, thresholds and retention limits in the plans are initial test values, subject to playtesting. The sources are the [project description](neural-creatures-project-description.md) §§5–10 and 14, the [technical specification](neural-creatures-tech-stack.md) and [repository rules](../AGENTS.md).

- **Replay.** Use the existing single worker, fixed 30 Hz clock, stable ID ordering and seeded RNG. Keep all new settings off by default for existing runs. Use elapsed simulation ticks for mechanics. Rendering, inspection, changing speed or opening a chart must consume no random draws.
- **Neural compatibility.** Preserve topology 1 (8–12–4) for baseline runs. For enabled experiments, define a fixed, versioned layout per supported feature combination. Append inputs in phase order and append action outputs after the four existing outputs. Keep 12 hidden units. Use a layout identifier, since two equal array lengths may represent different signals. Test dimensions, neutral outputs, initialization, mutation, inference, inspection and validation together. Never silently reshape stored weights.
- **World configuration.** Phase 8 introduces a collapsed Experiments panel in `src/app/App.tsx` and a typed settings object on INIT. Later phases extend that object. The player reviews the seed and settings before starting a new run. Reset retains both. Explain incompatible combinations in the panel before dispatch.
- **Tick order.** Compute environmental modifiers, regenerate resources, sense and decide, move, rebuild the grid, eat and drink, resolve attacks, charge survival costs, remove deaths, reproduce, then sample analytics. Use one death reason per creature. Sample analytics on fixed ticks even when the UI receives fewer updates.
- **Storage.** Extend `src/simulation/core/save.ts` with strict Zod schemas and explicit version handling. Validate into temporary state before swapping. Preserve the old baseline reader and test a real prior-format fixture. Reject unknown layouts, dimensions, settings and invalid references without altering the active world. Never overwrite the user's checkpoint during a test.
- **Interface.** Keep the map central. Reuse the inspector, terrain toggles and history panel. Pair color with text, symbols or patterns. Support keyboard operation, reduced motion and narrow screens. Request large details by ID on demand. Keep arrays of individual creatures out of React state.
- **Evidence.** Use Node matching `^22.12.0 || ^24.0.0 || >=26.0.0`, run `npm ci` once, then the plan's focused tests from the repo root. Before closing a phase run `npm test`, `npm run typecheck`, `npm run build` and `npm run preview`. Record commit, seed, settings, ticks, observed result and browser/device in the plan. Update the phase table, README and relevant protocol or save notes in AGENTS.md.

## Scope beyond Phase 14

See the [Phases 15–20 checklist](superpowers/plans/2026-12-26-phases-15-20.md) for data
validation, custom worlds, the activation viewer, genome exchange, historical filters,
rendering changes and release verification.
