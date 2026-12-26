# EvoTerra

A browser-based 2D artificial-life sandbox. The long-term goal is a world where neural-network-driven
creatures perceive their environment, move, consume resources, reproduce, mutate, and evolve.

## Status

Phases 1–3 are implemented. Phases 4–7 now include evolution tracking, procedural
terrain, local checkpoints and profiling. Phases 8–14 add [optional experiments](#experiments).
[Phases 15–20](docs/superpowers/plans/2026-12-26-phases-15-20.md) add custom worlds,
neural inspection, file exchange and local release checks. See the
[controls and file guide](#custom-worlds-and-analysis).
The local browser suite passed in Chromium 131 using an isolated React 18 build.
The locked React 19 build and official Vitest checks await registry access. See the
[release checklist](docs/superpowers/plans/2026-12-26-release-readiness.md).

On the Linux AMD EPYC test host with software WebGL, the default 100 founders
sustained about 30 simulation steps/s at 1× and 288–304 at 10×. Rendering reached
2–13 FPS. A 1,000-founder stress test fell to 155–208 steps/s at 10×. The normal
population cap stays at 400.

- A React + TypeScript + Vite application shell in a dark "simulation observatory" layout.
- A PixiJS 8 WebGL world viewport: six seeded biomes with impassable water, food patches that shrink
  and fade as they are eaten, and creatures whose brightness reflects their energy.
- One dedicated simulation Web Worker owning 100 founder creatures, their genomes, a seeded random
  generator, a fixed 30 Hz clock, terrain, food, and all rules.
- In baseline worlds, each creature perceives nearby food and neighbours through eight normalised
  inputs and decides movement, eating, and reproduction through a fixed **8-12-4 neural network**
  whose weights are inherited.
- Survival and inheritance: basal and movement energy costs, starvation death, bounded food
  regeneration, asexual reproduction with an energy transfer, deep-copy inheritance, and bounded
  seeded mutation.
- Start, pause, reset, and 1×/2×/5×/10× speed controls, plus tick, time, population, births, deaths,
  average energy, food, and seed readouts.
- The population ring splits living creatures into founders, generation 1 and generation 2 or later.
  Living lineages counts distinct founding ancestors represented by survivors. The highest living
  generation can fall when creatures die.
- Click a creature to inspect its real traits, latest neural inputs, latest outputs, and a summary of
  its actual network parameters. The inspector refreshes at the statistics cadence.
- A terrain panel with a biome legend and cell counts, cell details for any clicked point of
  ground, and six overlays covering grid lines, temperature, elevation, moisture, food density and the selected creature's sensing
  radii (vision, neighbour, boundary margin). All of it is derived from `WORLD`, `SNAPSHOT`, and
  `STATS`; the worker has no terrain-UI code.
- Batched snapshots at roughly 15 Hz and statistics at roughly 1.3 Hz; stale snapshots from an older
  run are discarded.

See [measured performance and remaining browser checks](docs/performance.md).
See the [expansion checklist](docs/evoterra-expansion-roadmap.md) for implementation and verification status.

## Requirements

- Node.js `^22.12` or `^24` (or `>=26`) and npm, for development and building only. Vitest 5 requires
  Node 22.12+; `package.json` declares the same range in `engines`.
- A browser with WebGL2/WebGL1. The renderer is WebGL-only by design: if WebGL is unavailable, the app
  shows an error instead of falling back to Canvas.

## Commands

| Command | Purpose |
|---|---|
| `npm ci` | Reproducible install from `package-lock.json` |
| `npm run dev` | Start the Vite development server |
| `npm run test` | Run the Vitest suite once (no watch mode) |
| `npm run typecheck` | Type-check app, worker, and tests (`tsc -b`) |
| `npm run build` | Type-check and build the static site into `dist/` |
| `npm run preview` | Serve the built `dist/` locally for inspection |

`npm run preview` is a local inspection tool, not a production host. Deployment is static hosting of
`dist/`; the simulation always runs in the visitor's browser.

## Using the simulation

1. `npm run dev` and open the printed URL. The worker initializes with the default seed.
2. Press **Start**. Creatures move, eat, and — when they have enough energy and age — reproduce.
3. **Pause** stops tick advancement; **Reset** restores the exact seeded starting state.
4. Speed buttons run 1×/2×/5×/10× more fixed steps per wall-clock second (the step itself never changes).
5. Drag to pan, scroll to zoom at the pointer, or use **−**, **Fit** and **+** on touchscreens.
   Focus the map with Tab. Arrow keys pan, + and − zoom, Home fits the world, and
   Enter or Shift+Enter cycles through living creatures.
6. Click a creature to inspect it; click empty terrain to clear the selection and see that cell's
   coordinates, surface, and nearby food in the terrain panel.
7. Use the terrain panel toggles for grid lines, food-density heat, and the selected creature's
   sensing radii. Only the grid is on by default.
8. The readout shows tick, time, population, births, deaths, average energy, food, seed, and step length.

9. While paused, **Step** advances one tick. **New map** increments the seed and starts a fresh
   paused biome world. **Classic habitat** switches to grass and rock at the same seed. Both
   replace the active run. Save first to keep it.
10. **Save** overwrites one local checkpoint in this browser and origin. Pause before **Load**.
    Loading restores the saved speed and world in a paused state. Press **Start** to resume.
    Clearing site data removes the checkpoint. Incompatible records are rejected.
11. The recent evolution plots show up to 120 samples of population and mean inherited speed.

The population is expected to fluctuate. An initial die-off of poorly connected networks followed by a
smaller stable population is a normal outcome, not a bug; food is finite and regenerates slowly.

## Experiments

Pause a biome world, open **Experiments** in the sidebar, select the desired options and
choose **Restart with settings**. This replaces the current run. Save first to keep the old
run. Reset retains the active mode. New map advances the seed. Switching between classic
and biome habitats starts a baseline run. The classic habitat has no water or climate fields.

For a first run, enable **Genetic groups**, **Family trees** and **Migration**. These observations
leave survival and inheritance unchanged. Click a creature to inspect its family or choose
a group to outline its members. Use **Temperature** under Terrain to view the climate.

### Hydration · Phase 8

- Select a creature to see its water meter, loss rate, shore access and drink intent.
  The population panel counts dehydration deaths.
- Founders and newborns start full. Every second they lose 0.005 divided by inherited
  water efficiency (0.5–2). Drink output ≥ 0.5 restores 0.25 per second when the nearest
  freshwater edge lies within the creature's radius plus two world units after movement.
  Water stays impassable. Levels clamp to [0,1]. Starvation takes precedence when both
  energy and hydration run out on the same tick.
- The optional 12–12–5 network adds water level, shore proximity, X/Y direction and a
  drink action. The baseline keeps its 8–12–4 network and version 1 saves. Hydration
  checkpoints without other experiments use version 2.

### Thermal stress and hunting · Phases 9–10

- **Thermal stress** multiplies basal metabolism by 1 + stress. Stress is the positive
  excess of the absolute temperature difference over inherited tolerance. The inspector
  reports the local temperature, comfortable band and extra energy expenditure per second.
- **Hunting** adds local sight, a neural attack action, inherited strength and defense.
  Eligible attackers act in ID order. A target must be visible and within the combined
  radii plus two units. An attack needs output ≥ 0.8 and more than two energy. It costs
  two energy and imposes a one-second cooldown. Strength must exceed defense. The winner
  receives half the prey energy up to capacity. Deaths are counted once.
- Layouts are fixed within a world. Thermal stress appends signed temperature departure
  and stress. Hunting appends target direction, proximity and defense plus a sigmoid
  attack output. All three neural options together use an 18–12–6 network.

### Paired births and observation · Phases 11–13

- **Paired births** replaces asexual births. Both parents must be eligible, willing, within
  24 units and in sight. **Pair threshold** sets the minimum neural reproduction output
  for both mates. Newly enabled paired runs start at 0.6. Earlier checkpoints without this
  setting and the asexual baseline retain 0.8. The closest eligible mate wins, with the lowest ID breaking ties. Each
  parent transfers half the birth cost. Every gene is drawn from one parent with equal
  probability and mutated once. Depth is one above the greater parent depth. Primary
  lineage follows the lower-ID parent. Sparse populations may produce no offspring.
- **Genetic groups** samples every 150 ticks. The distance averages normalized trait
  and neural parameter differences, with equal weight for each set. Each genome joins
  the nearest fixed representative within the chosen threshold. Oldest ID wins ties.
  There are at most 64 representatives. Counts, body size, speed, occupancy and the
  last 120 samples describe a similarity heuristic. Unobserved groups may reappear.
- **Family trees** retains living records and the most recent 2,000 deaths. Select a
  creature, explore ancestors or descendants, then choose a node to change focus.
  The diagram and list show at most 64 nodes and four levels beyond the focus.
  Dashed nodes indicate missing history.

### Seasons, regional events and migration · Phase 14

- Spring, summer, autumn and winter last 1,800 ticks each by default. Growth multipliers
  are 1.25, 1, 0.85 and 0.5. Temperature offsets are 0, +0.1, 0 and −0.1.
- Schedule up to 16 circular events by cell coordinates. Drought multiplies regeneration
  by one minus intensity. A cold snap subtracts intensity from temperature. Overlapping
  modifiers apply from the start tick until the exclusive end. The base map stays intact.
  Enable thermal stress to make temperature affect survival.
- Migration counts a crossing after 30 consecutive ticks in a new biome. Select a matrix
  cell to highlight the origin and destination. The display keeps 120 completed windows
  of 150 ticks and the current partial window.

The world payload for Phase 9–14 experiments uses version 3. Loading restores the mode, schedule,
random state and retained observations. Versions 1 and 2 remain readable.

## Custom worlds and analysis

**Create a world.** Pause and open **Experiments → World settings**. Choose 32–112
columns, 24–84 rows, 1–400 founders and 1–800 food patches. Trait variation scales
the initial physical traits around their midpoints. At zero, founders still have
different neural weights. Lake level and mountain line are elevation thresholds.
Terrain frequency controls patch size. Climate variation scales temperatures
around 0.5. Regional event centers must fit the new map. Save before applying
**Restart with settings**. Reset recreates the seeded starting conditions.

**Inspect a decision.** Select a creature and step once. Its inspector shows the
current biome and 12 hidden activations computed from the last decision inputs.
The circles show magnitude. Amber indicates negative values and mint indicates
positive values. Use Temperature, Elevation or Moisture to inspect a field. Clicking
a cell shows all three values. Nearby food refreshes with the dashboard.

**Exchange genomes.** Choose **Export genome · JSON** in the inspector of a living
creature. In Experiments, select the file under **Import genome** and match the
source hydration, thermal stress and hunting switches. Restarting seeds founder #0
with those traits and neural parameters. Parents, energy and age start fresh.
A malformed file or incompatible topology leaves the current world intact.
Reset retains the imported founder. Select the file again to seed another new run.

**Compare populations.** Under **Recent evolution**, choose the last 15, 30, 60 or
120 samples and filter by biome or genetic group when available. A creature keeps
its last sampled group until the next classification. Unassigned includes newborns
awaiting classification and unmatched creatures. **Export statistics · CSV** saves
the displayed history with seed, tick, biome, group, population and mean speed trait.
Filtered observations begin when the session opens or reloads. Overall population
history remains part of the save.

**Persistence.** Custom settings or a founder import use a version 4 envelope around
the corresponding version 1–3 world. Older worlds retain their original formats.
Load validates settings, group totals, founder references and population history
before replacing the current world.

**Release.** The manual [release workflow](.github/workflows/release-checks.yml)
builds and tests the locked dependencies, checks Chromium against the Vite preview
and packages the static site as an artifact. Serve its contents over HTTPS or a
local HTTP server with JavaScript modules enabled. Use the same origin to retain
access to a local save. There is no automatic publication step.

## Architecture

| Layer | Owns |
|---|---|
| React (`src/app`, `src/components`) | Controls, layout, status text, worker lifecycle, selection, errors |
| PixiJS 8 (`src/rendering`) | Canvas, terrain/food/creature/selection layers, camera, pointer interaction |
| Simulation core (`src/simulation`) | Deterministic state, seeded RNG, fixed-step update, protocol decisions; no React, PixiJS, or DOM |
| Web Worker (`src/workers`) | The single scheduler loop, elapsed-time clock, message boundary |
| Shared contract (`src/shared`) | Discriminated command/event types, snapshot ordering rule |

Entity positions, genomes, and rules exist only in the worker. The renderer draws the newest snapshot
when the scene changes. React receives summaries and selected details. Terrain and world bounds are
sent once per run (`WORLD`), never per snapshot.

### Simulation rules in one place

Core tuning values live in `src/simulation/core/config.ts` with documented units. The fixed-step update
order in `src/simulation/core/stepSimulation.ts` is part of the determinism contract.

Regenerate food → rebuild indexes → perceive and infer → move → eat and drink → attack →
apply costs and age → remove deaths → reproduce → update analytics.

### Biome mechanics

Seeded simplex noise controls elevation, moisture and temperature. Low elevations form lakes,
and a continuous river crosses the map. Freshwater blocks movement and food placement.
Other cells weight food placement and multiply movement energy per unit of distance.

| Surface | Movement cost | Food placement weight |
| --- | ---: | ---: |
| Grassland | 1× | 1.00 |
| Forest | 1.3× | 0.90 |
| Mountain | 2× | 0.16 |
| Desert | 1.45× | 0.12 |
| Tundra | 1.2× | 0.30 |

### Optional debug controller

`config.debugController` defaults to `'neural'`. Setting it to `'greedy'` replaces the network with a
simple food-seeking baseline so simulation bugs can be told apart from unhelpful evolved networks. It
is a diagnostic tool, not the default behaviour.

## Folder structure

Only directories that contain real code are listed.

```text
EvoTerra/
├── docs/                       Specifications, plans, reports, handoff
├── public/                     Static assets (favicon)
├── src/
│   ├── app/                    App shell, styles, worker hook
│   ├── components/             WorldViewport, CreatureInspector, terrain/TerrainPanel
│   ├── persistence/            IndexedDB checkpoint storage
│   ├── rendering/              PixiWorld, camera math, terrain overlay derivation
│   ├── simulation/
│   │   ├── core/               Config, RNG, world creation, indexes, update order, scheduler, session, stats
│   │   ├── creatures/          Perception, movement, energy, reproduction, controller, creature factory
│   │   ├── neural/             Network forward pass, genome creation/clone/validate/mutate
│   │   ├── resources/          Food placement and regeneration math
│   │   ├── spatial/            Uniform spatial grid (spatial hash)
│   │   └── terrain/            Seeded biomes, classic habitat, passability checks
│   ├── shared/                 Worker message types, snapshot ordering
│   ├── workers/                simulation.worker.ts
│   └── main.tsx
├── tests/
│   ├── rendering/              Camera math, terrain overlay derivation
│   ├── shared/                 Snapshot ordering
│   └── simulation/             RNG, grid, terrain, food, network, genome, perception, movement,
│                               energy, death, reproduction, world creation, session protocol,
│                               deterministic integration, ecology, benchmarks
├── index.html
├── package.json
├── package-lock.json
├── tsconfig*.json
└── vite.config.ts
```

## Documentation

- [Expansion roadmap and individual plans for Phases 8–14](docs/evoterra-expansion-roadmap.md)
- [Original seven-phase roadmap and progress checklist](docs/superpowers/plans/2026-12-26-evoterra-roadmap.md)
- [Project description](docs/neural-creatures-project-description.md)
- [Technology stack](docs/neural-creatures-tech-stack.md)
- [Phase 2 plan](docs/evoterra-24-hour-creature-simulation-plan-phase2.md)
- [Phase 2 handoff report](docs/evoterra-phase2-handoff-report.md)
- [Plan 3: terrain layer UI](docs/evoterra-plan3-terrain-ui.md)
- [Agent rules](AGENTS.md)
- [Overnight shift plan](docs/evoterra-overnight-shift-plan.md)
- [Overnight shift report](docs/evoterra-overnight-shift-report.md)
