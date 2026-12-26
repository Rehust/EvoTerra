import { configure, setupSchema } from './setup.ts'
import { analysisSchema } from '../analytics/model.ts'
import { validateAnalysis } from '../analytics/validate.ts'
import { experimentSchema } from './experiments.ts'
import { z } from 'zod'
import { FIXED_TIMESTEP_SECONDS, SPEED_MULTIPLIERS, WATER_EFFICIENCY, type SpeedMultiplier } from './config.ts'
import { createSimulation } from './createSimulation.ts'
import { rebuildCreatureGrid } from './indexes.ts'
import { radiusForTraits, validateGenome } from '../neural/genome.ts'
import { isPassableAt } from '../terrain/terrain.ts'
import type { SimulationConfig, SimulationState } from './types.ts'

export const HISTORY_LIMIT = 120
export interface Sample { tick: number; population: number; meanSpeedTrait: number }

const scalar = z.number().finite()
const count = scalar.int().nonnegative().safe()
const unit = scalar.min(0).max(1)
const axis = scalar.min(-1).max(1)
const creature = z.object({
  id: count, parentId: count.nullable(), lineageRootId: count, generation: count,
  x: scalar, y: scalar, radius: scalar.positive(), hue: scalar.min(0).max(360),
  energy: scalar.positive(), ageSeconds: scalar.nonnegative(),
  reproductionCooldownSeconds: scalar.nonnegative(), alive: z.literal(true),
  genome: z.object({
    topology: count,
    traits: z.object({
      maxSpeed: scalar, bodySize: scalar, visionRange: scalar, metabolicEfficiency: scalar,
    }).strict(),
    network: z.object({
      inputHiddenWeights: scalar.array().length(96), hiddenBias: scalar.array().length(12),
      hiddenOutputWeights: scalar.array().length(48), outputBias: scalar.array().length(4),
    }).strict(),
  }).strict(),
  lastInputs: z.object({
    foodDirectionX: axis, foodDirectionY: axis, foodProximity: unit, localFoodDensity: unit,
    nearbyCreatureDensity: unit, energyRatio: unit, boundaryPressureX: axis, boundaryPressureY: axis,
  }).strict(),
  lastOutputs: z.object({ moveX: axis, moveY: axis, eat: unit, reproduce: unit }).strict(),
  desiredMoveX: axis, desiredMoveY: axis, wantsEat: z.boolean(), wantsReproduce: z.boolean(),
  lastMovementDistance: scalar.nonnegative(),
}).strict()

const hydratedCreature = creature.extend({
  hydration: unit.positive(),
  genome: creature.shape.genome.extend({
    topology: z.literal(2),
    traits: creature.shape.genome.shape.traits.extend({ waterEfficiency: scalar.min(WATER_EFFICIENCY.min).max(WATER_EFFICIENCY.max) }),
    network: creature.shape.genome.shape.network.extend({
      inputHiddenWeights: scalar.array().length(144),
      hiddenOutputWeights: scalar.array().length(60),
      outputBias: scalar.array().length(5),
    }),
  }),
  lastInputs: creature.shape.lastInputs.extend({
    hydration: unit, waterProximity: unit, waterDirectionX: axis, waterDirectionY: axis,
  }),
  lastOutputs: creature.shape.lastOutputs.extend({ drink: unit }),
})

const baseline = z.object({
  version: z.literal(1), simulation: z.literal(1), seed: scalar, procedural: z.boolean(),
  settings: z.string(), speed: scalar, tick: count, elapsedSeconds: scalar.nonnegative(),
  births: count, deaths: count, nextCreatureId: count, random: count.max(0xffffffff),
  creatures: creature.array(), amounts: scalar.nonnegative().array(),
  history: z.object({ tick: count, population: count, meanSpeedTrait: scalar.nonnegative() })
    .strict().array().max(HISTORY_LIMIT),
}).strict()

// Network shape and enabled fields are checked against the restored layout below.
const experimentalCreature = creature.extend({
  hydration: unit.positive().optional(),
  secondParentId: count.optional(), group: count.max(64).optional(),
  targetId: count.nullable().optional(), cooldown: unit.optional(),
  lastAttack: z.enum(['Caught prey', 'Defended']).optional(),
  stay: z.object({ home: count.max(5), pending: count.max(5), ticks: count.max(29) }).strict().optional(),
  genome: creature.shape.genome.extend({
    traits: hydratedCreature.shape.genome.shape.traits.partial({ waterEfficiency: true }).extend({
      preferred: unit.optional(), tolerance: scalar.min(0.05).max(0.25).optional(),
      strength: unit.optional(), defense: unit.optional(),
    }),
    network: creature.shape.genome.shape.network.extend({
      inputHiddenWeights: scalar.array().max(216), hiddenOutputWeights: scalar.array().max(72),
      outputBias: scalar.array().max(6),
    }),
  }),
  lastInputs: creature.shape.lastInputs.extend({
    hydration: unit.optional(), waterProximity: unit.optional(), waterDirectionX: axis.optional(),
    waterDirectionY: axis.optional(), departure: axis.optional(), stress: unit.optional(),
    targetX: axis.optional(), targetY: axis.optional(), targetProximity: unit.optional(), targetDefense: unit.optional(),
  }),
  lastOutputs: creature.shape.lastOutputs.extend({ drink: unit.optional(), attack: unit.optional() }),
})

const schema = z.discriminatedUnion('version', [
  baseline,
  baseline.extend({
    version: z.literal(3), simulation: z.literal(3), experiments: experimentSchema,
    hydration: z.boolean(), dehydrationDeaths: count, analysis: analysisSchema,
    creatures: experimentalCreature.array(),
  }),
  baseline.extend({
    version: z.literal(2), simulation: z.literal(2), procedural: z.literal(true),
    hydration: z.literal(true), dehydrationDeaths: count, creatures: hydratedCreature.array(),
  }),
])

const genomeFile = z.object({
  version: z.literal(1), genome: experimentalCreature.shape.genome,
}).strict()

export function readGenome(text: string) {
  if (text.length > 64000) throw Error('Genome exceeds 64 KB')
  return genomeFile.parse(JSON.parse(text)).genome
}

// Version 4 wraps one legacy payload so all layout checks remain shared.
const custom = z.object({
  version: z.literal(4), setup: setupSchema, founderGenome: experimentalCreature.shape.genome.optional(),
  world: schema,
}).strict()

// Terrain, patch locations and capacities are immutable functions of these settings.
function settings(config: SimulationConfig) {
  return JSON.stringify({ ...config, seed: 0, procedural: false, setup: undefined, founderGenome: undefined, hydration: undefined, experiments: undefined })
}

export function encodeWorld(state: SimulationState, speed: SpeedMultiplier, history: Sample[]) {
  const { config, tick, elapsedSeconds, births, deaths, nextCreatureId, creatures } = state
  const record = {
    ...(config.experiments ? {
      version: 3, simulation: 3, experiments: config.experiments, analysis: state.analysis,
      hydration: !!config.hydration, dehydrationDeaths: state.dehydrationDeaths,
    } : config.hydration
      ? { version: 2, simulation: 2, hydration: true, dehydrationDeaths: state.dehydrationDeaths }
      : { version: 1, simulation: 1 }),
    seed: config.seed, procedural: config.procedural ?? false,
    settings: settings(config), speed, tick, elapsedSeconds, births, deaths, nextCreatureId,
    random: state.random.state, creatures, amounts: state.food.map(f => f.amount), history,
  }
  const world = config.experiments ? schema.parse(record) : record
  return JSON.stringify(config.setup
    ? { version: 4, setup: config.setup, founderGenome: config.founderGenome, world }
    : world)
}

export function decodeWorld(data: string, config: SimulationConfig) {
  if (typeof data !== 'string' || data.length > 64_000_000) throw Error('Invalid save size')
  const raw = JSON.parse(data)
  const envelope = raw?.version === 4 ? custom.parse(raw) : null
  if (envelope) config = { ...configure(config, envelope.setup), founderGenome: envelope.founderGenome }
  const record = envelope?.world ?? schema.parse(raw)
  const speed = SPEED_MULTIPLIERS.find(value => value === record.speed)
  if (!speed || record.settings !== settings(config)) throw Error('Unsupported world settings')
  const { tick, elapsedSeconds, births, deaths, nextCreatureId, creatures, history } = record
  const state = createSimulation({
    ...config, seed: record.seed, procedural: record.procedural,
    hydration: record.version === 1 ? false : record.hydration,
    experiments: record.version === 3 ? record.experiments : undefined,
  })
  if (record.version === 3) {
    if (!state.config.experiments || record.hydration !== !!state.config.hydration ||
        JSON.stringify(record.experiments) !== JSON.stringify(state.config.experiments) ||
        (!record.hydration && record.dehydrationDeaths)) throw Error('Incompatible experiments')
    state.analysis = record.analysis
    state.dehydrationDeaths = record.dehydrationDeaths
  }
  if (record.version === 2) {
    if (!state.config.hydration || record.dehydrationDeaths > deaths) throw Error('Invalid hydration state')
    state.dehydrationDeaths = record.dehydrationDeaths
  }
  if (creatures.length > config.maxPopulation || nextCreatureId !== config.founderCount + births ||
      nextCreatureId - deaths !== creatures.length || state.food.length !== record.amounts.length ||
      Math.abs(elapsedSeconds - tick * FIXED_TIMESTEP_SECONDS) > Math.max(1, elapsedSeconds) * 1e-8) {
    throw Error('Inconsistent counters')
  }
  for (const [i, c] of creatures.entries()) {
    validateGenome(c.genome, state.config)
    const founder = c.id < config.founderCount
    if (c.id >= nextCreatureId || (i && c.id <= creatures[i - 1].id) ||
        c.lineageRootId >= config.founderCount || c.generation > births ||
        (founder ? c.parentId !== null || c.generation !== 0 || c.lineageRootId !== c.id
          : c.parentId === null || c.parentId >= c.id || c.generation === 0) ||
        c.energy > config.creature.maxEnergy || c.radius !== radiusForTraits(c.genome.traits, config.creature.baseRadius) ||
        !isPassableAt(state.terrain, c.x, c.y) || c.x > config.world.width || c.y > config.world.height) {
      throw Error('Invalid creature')
    }
  }
  const mean = creatures.reduce((n, c) => n + c.genome.traits.maxSpeed, 0) / Math.max(1, creatures.length)
  // Across sparse samples the sum of observed increases cannot exceed total births.
  let previous = config.founderCount
  let increases = 0
  for (const [i, point] of history.entries()) {
    increases += Math.max(0, point.population - previous)
    previous = point.population
    if ((point.tick === tick && (point.population !== creatures.length || Math.abs(point.meanSpeedTrait - mean) > 1e-9)) ||
        (point.tick === 0 && point.population !== config.founderCount) ||
        (point.population === 0 ? point.meanSpeedTrait !== 0 : point.meanSpeedTrait < config.traits.maxSpeed.min - 1e-9)) {
      throw Error('Inconsistent history sample')
    }
    if (point.tick > tick || (i && point.tick <= history[i - 1].tick) ||
        point.population > config.maxPopulation || point.meanSpeedTrait > config.traits.maxSpeed.max + 1e-9) {
      throw Error('Invalid history')
    }
  }
  if (increases + Math.max(0, creatures.length - previous) > births) throw Error('Impossible population history')
  for (const [i, patch] of state.food.entries()) {
    if (record.amounts[i] > patch.capacity) throw Error('Invalid food amount')
    patch.amount = record.amounts[i]
  }
  Object.assign(state, { tick, elapsedSeconds, births, deaths, nextCreatureId, creatures })
  state.random.state = record.random
  if (record.version === 3) validateAnalysis(state)
  rebuildCreatureGrid(state)
  return { state, speed, history }
}
