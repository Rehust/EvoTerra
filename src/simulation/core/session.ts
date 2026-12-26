import { configure, standard, type WorldSetup } from './setup.ts'
import { habitatAt } from '../terrain/generateTerrain.ts'
import { hiddenActivations } from '../neural/network.ts'
import { temperatureAt } from '../creatures/temperature.ts'
import { computeBasalCost } from '../creatures/energy.ts'
import { familyGraph } from '../analytics/ancestry.ts'
import { canDrink } from '../creatures/hydration.ts'
import { readGenome, decodeWorld, encodeWorld, HISTORY_LIMIT, type Sample } from './save.ts'
import {
  DEFAULT_SPEED_MULTIPLIER,
  DRINK_THRESHOLD,
  WATER_LOSS_PER_SECOND,
  FIXED_TIMESTEP_SECONDS,
  MAX_CATCH_UP_STEPS,
  SNAPSHOT_INTERVAL_SECONDS,
  SPEED_MULTIPLIERS,
  STATS_INTERVAL_SECONDS,
  type SpeedMultiplier,
} from './config.ts'
import { createSimulation } from './createSimulation.ts'
import { advanceFixedSteps } from './scheduler.ts'
import { computeStats } from './stats.ts'
import { stepSimulation } from './stepSimulation.ts'
import { summarizeNetwork } from '../neural/network.ts'
import type { SimulationConfig, SimulationState } from './types.ts'
import type {
  ClientCommand,
  CreatureDetails,
  CreatureDetailsEvent,
  CreatureSnapshot,
  FoodSnapshot,
  SimulationStatus,
  SnapshotEvent,
  StatsEvent,
  WorldEvent,
  WorkerEvent,
} from '../../shared/messages.ts'

/**
 * One simulation run: authoritative state, RNG, running flag, speed, tick, and
 * cadences. Framework-free and clock-free; the worker supplies elapsed seconds
 * per turn, so the whole protocol is testable without a browser or timers.
 */
export class SimulationSession {
  private readonly config: SimulationConfig
  private state: SimulationState
  private history: Sample[] = []
  private running = false
  private speed: SpeedMultiplier = DEFAULT_SPEED_MULTIPLIER
  private accumulatorSeconds = 0
  private secondsSinceSnapshot = 0
  private secondsSinceStats = 0
  /** Incremented by INIT/RESET so the UI can discard snapshots from old runs. */
  private runId = 0
  private sequence = 0

  constructor(config: SimulationConfig) {
    this.config = config
    this.state = createSimulation(config)
  }

  /** Applies a command and returns the events the worker should post, in order. */
  handleCommand(command: ClientCommand): WorkerEvent[] {
    switch (command.type) {
      case 'INIT':
        return this.init(command.seed, command.procedural, command.hydration, command.experiments, command.setup, command.genome)
      case 'EXPORT_GENOME': {
        const c = this.state.creatures.find(c => c.id === command.creatureId)
        if (!c) throw Error('Select a living creature to export')
        return [{ type: 'GENOME', creatureId: c.id, data: JSON.stringify({ version: 1, genome: c.genome }) }]
      }
      case 'FAMILY':
        if (!this.state.config.experiments?.ancestry || command.runId !== this.runId) return []
        return [{ type: 'FAMILY_RESULT', runId: this.runId, requestId: command.requestId,
          graph: familyGraph(this.state.analysis.relatives, command.focus, command.descendants) }]
      case 'STEP':
        if (this.running) return []
        stepSimulation(this.state, FIXED_TIMESTEP_SECONDS)
        return [{ type: 'STATUS', status: this.status() }, this.nextSnapshot(), this.statsEvent()]
      case 'SAVE':
        return [{ type: 'SAVED', requestId: command.requestId, data: encodeWorld(this.state, this.speed, this.history) }]
      case 'LOAD': {
        try {
          const restored = decodeWorld(command.data, this.config)
          this.replaceState(restored.state)
          this.running = false
          this.speed = restored.speed
          this.history = restored.history
          return [{ type: 'STATUS', status: this.status() }, this.worldEvent(),
            this.nextSnapshot(), this.statsEvent(), { type: 'LOADED', requestId: command.requestId }]
        } catch {
          return [{ type: 'SAVE_ERROR', requestId: command.requestId, message: 'Invalid or incompatible save. The current world was kept.' }]
        }
      }
      case 'START':
        if (this.running) return []
        this.running = true
        this.accumulatorSeconds = 0
        this.secondsSinceSnapshot = SNAPSHOT_INTERVAL_SECONDS
        this.secondsSinceStats = 0
        return [{ type: 'STATUS', status: this.status() }]
      case 'PAUSE':
        if (!this.running) return []
        this.running = false
        return [{ type: 'STATUS', status: this.status() }, this.nextSnapshot(), this.statsEvent()]
      case 'RESET': {
        this.replaceState(createSimulation(this.state.config))
        return [
          { type: 'STATUS', status: this.status() },
          this.worldEvent(),
          this.nextSnapshot(),
          this.statsEvent(),
        ]
      }
      case 'SET_SPEED':
        this.speed = this.assertSupportedSpeed(command.speed)
        return [{ type: 'STATUS', status: this.status() }]
      case 'INSPECT_CREATURE':
        return [this.creatureDetails(command.creatureId, command.requestId)]
      default: {
        const exhaustive: never = command
        throw new Error(`Unhandled worker command ${JSON.stringify(exhaustive)}`)
      }
    }
  }

  /**
   * Advances the run by `elapsedSeconds` of wall-clock time. Returns any due
   * snapshot/statistics events. Paused runs do nothing and build no backlog.
   */
  advance(elapsedSeconds: number): WorkerEvent[] {
    if (!this.running) return []

    const advance = advanceFixedSteps({
      accumulatorSeconds: this.accumulatorSeconds,
      elapsedSeconds,
      speed: this.speed,
      timestepSeconds: FIXED_TIMESTEP_SECONDS,
      maxSteps: MAX_CATCH_UP_STEPS,
    })
    this.accumulatorSeconds = advance.accumulatorSeconds
    for (let step = 0; step < advance.steps; step += 1) {
      stepSimulation(this.state, FIXED_TIMESTEP_SECONDS)
    }

    const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(elapsedSeconds, 0) : 0
    this.secondsSinceSnapshot += elapsed
    this.secondsSinceStats += elapsed
    const events: WorkerEvent[] = []

    if (this.secondsSinceSnapshot >= SNAPSHOT_INTERVAL_SECONDS) {
      this.secondsSinceSnapshot = 0
      events.push(this.nextSnapshot())
    }
    if (this.secondsSinceStats >= STATS_INTERVAL_SECONDS) {
      this.secondsSinceStats = 0
      events.push(this.statsEvent())
    }

    return events
  }

  private init(seed: number, procedural = this.config.procedural, hydration = this.config.hydration,
    experiments = this.config.experiments, setup?: WorldSetup, genome?: string): WorkerEvent[] {
    const base = setup || genome !== undefined ? configure(this.config, setup ?? standard) : this.config
    let next: SimulationState
    try {
      const founderGenome = genome === undefined ? undefined : readGenome(genome)
      next = createSimulation({ ...base, seed, procedural, hydration, experiments, founderGenome })
    } catch (error) {
      if (genome !== undefined) throw Error('Invalid genome or incompatible neural layout. Current world kept.')
      throw error
    }
    this.running = false
    this.speed = DEFAULT_SPEED_MULTIPLIER
    this.replaceState(next)
    return [
      { type: 'READY', status: this.status() },
      this.worldEvent(),
      this.nextSnapshot(),
      this.statsEvent(),
    ]
  }

  private replaceState(state: SimulationState): void {
    this.state = state
    this.history = []
    this.runId += 1
    this.sequence = 0
    this.accumulatorSeconds = 0
    this.secondsSinceSnapshot = 0
    this.secondsSinceStats = 0
  }

  private assertSupportedSpeed(candidate: number): SpeedMultiplier {
    const match = SPEED_MULTIPLIERS.find((supported) => supported === candidate)
    if (match === undefined) {
      throw new Error(`Unsupported simulation speed ${candidate}`)
    }
    return match
  }

  private status(): SimulationStatus {
    return {
      setup: this.state.config.setup,
      imported: !!this.state.config.founderGenome,
      experiments: this.state.config.experiments,
      hydration: !!this.state.config.hydration,
      running: this.running,
      speed: this.speed,
      seed: this.state.config.seed,
      tick: this.state.tick,
      runId: this.runId,
      population: this.state.creatures.length,
      births: this.state.births,
      deaths: this.state.deaths,
    }
  }

  private worldEvent(): WorldEvent {
    return {
      type: 'WORLD',
      runId: this.runId,
      bounds: this.state.bounds,
      terrain: {
        cellSize: this.state.terrain.cellSize,
        cols: this.state.terrain.cols,
        rows: this.state.terrain.rows,
        passable: this.state.terrain.passable,
        biomes: this.state.terrain.biomes,
        elevation: this.state.terrain.elevation,
        moisture: this.state.terrain.moisture,
        temperature: this.state.terrain.temperature,
      },
    }
  }

  private statsEvent(): StatsEvent {
    const stats = computeStats(this.state)
    const { tick, population, meanSpeedTrait } = stats
    if (this.history.at(-1)?.tick !== tick) {
      this.history.push({ tick, population, meanSpeedTrait })
      if (this.history.length > HISTORY_LIMIT) this.history.shift()
    }
    return { type: 'STATS', stats, history: this.history.slice() }
  }

  private nextSnapshot(): SnapshotEvent {
    this.sequence += 1
    const creatures: CreatureSnapshot[] = this.state.creatures.map((creature) => ({
      id: creature.id,
      ...(creature.group ? { group: creature.group } : {}),
      ...((creature.cooldown ?? 0) > 0.75 ? { attacking: true } : {}),
      x: creature.x,
      y: creature.y,
      radius: creature.radius,
      hue: creature.hue,
      energyRatio: creature.energy / this.state.config.creature.maxEnergy,
    }))
    const food: FoodSnapshot[] = this.state.food.map((resource) => ({
      id: resource.id,
      x: resource.x,
      y: resource.y,
      amountRatio: resource.capacity <= 0 ? 0 : resource.amount / resource.capacity,
    }))

    return {
      type: 'SNAPSHOT',
      runId: this.runId,
      sequence: this.sequence,
      tick: this.state.tick,
      bounds: this.state.bounds,
      creatures,
      food,
    }
  }

  private creatureDetails(creatureId: number, requestId: number): CreatureDetailsEvent {
    const creature = this.state.creatures.find((candidate) => candidate.id === creatureId)
    const climate = creature && temperatureAt(this.state, creature)
    const details: CreatureDetails | null =
      creature === undefined
        ? null
        : {
            creatureId: creature.id,
            biome: this.state.terrain.biomes ? habitatAt(this.state.terrain, creature.x, creature.y).name : 'Grass',
            hidden: creature.ageSeconds > 0 && this.state.config.debugController === 'neural'
              ? hiddenActivations(creature.genome, creature.lastInputs) : undefined,
            secondParentId: creature.secondParentId,
            group: creature.group,
            climate: climate ? {
              local: climate.local, stress: climate.stress,
              extraCost: climate.stress * computeBasalCost(this.state.config, creature.genome.traits, 1),
            } : undefined,
            hunting: this.state.config.experiments?.predation ? {
              target: creature.targetId ?? null, cooldown: creature.cooldown ?? 0,
              outcome: creature.lastAttack ?? 'No attempt',
            } : undefined,
            water: creature.hydration === undefined ? undefined : {
              level: creature.hydration,
              lossPerSecond: WATER_LOSS_PER_SECOND / creature.genome.traits.waterEfficiency!,
              inReach: canDrink(creature, this.state.terrain),
              wantsDrink: (creature.lastOutputs.drink ?? 0) >= DRINK_THRESHOLD,
            },
            alive: creature.alive,
            parentId: creature.parentId,
            lineageRootId: creature.lineageRootId,
            generation: creature.generation,
            x: creature.x,
            y: creature.y,
            energy: creature.energy,
            maxEnergy: this.state.config.creature.maxEnergy,
            energyRatio: creature.energy / this.state.config.creature.maxEnergy,
            ageSeconds: creature.ageSeconds,
            reproductionCooldownSeconds: creature.reproductionCooldownSeconds,
            traits: { ...creature.genome.traits },
            inputs: { ...creature.lastInputs },
            outputs: { ...creature.lastOutputs },
            network: summarizeNetwork(creature.genome.network),
          }

    return { type: 'CREATURE_DETAILS', requestId, details }
  }
}
