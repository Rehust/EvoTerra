import { biomeAt } from '../terrain/climate.ts'
import type { Group } from '../analytics/model.ts'
import type { SimulationState } from '../core/types.ts'

export interface Cohort { biome: number; group: number; population: number; speedSum: number }

/** Compact summary sent at the statistics cadence, never per tick. */
export interface SimulationStats {
  readonly cohorts: Cohort[]
  readonly paired?: boolean
  readonly hunts?: { attempts: number; kills: number }
  readonly classification?: {
    sampledAt: number; overflow: number
    groups: Omit<Group, 'traits' | 'genes'>[]
  }
  readonly migration?: number[]
  readonly tick: number
  readonly timeSeconds: number
  readonly population: number
  readonly births: number
  readonly deaths: number
  readonly dehydrationDeaths?: number
  readonly meanSpeedTrait: number
  readonly averageEnergy: number
  /** Living founders, children and generation 2 or later. */
  readonly generations: readonly [number, number, number]
  readonly livingLineages: number
  readonly highestLivingGeneration: number | null
  readonly totalFood: number
}

export function computeStats(state: SimulationState): SimulationStats {
  let speedTotal = 0
  let energyTotal = 0
  const generations: [number, number, number] = [0, 0, 0]
  const cohorts = new Map<number, Cohort>()
  const roots = new Set<number>()
  let highestLivingGeneration: number | null = null
  for (const creature of state.creatures) {
    const biome = biomeAt(state.terrain, creature.x, creature.y)
    const group = creature.group ?? 0
    const key = group * 6 + biome
    let row = cohorts.get(key)
    if (!row) {
      row = { biome, group, population: 0, speedSum: 0 }
      cohorts.set(key, row)
    }
    row.population++
    row.speedSum += creature.genome.traits.maxSpeed
    speedTotal += creature.genome.traits.maxSpeed
    energyTotal += creature.energy
    generations[Math.min(creature.generation, 2)]++
    roots.add(creature.lineageRootId)
    highestLivingGeneration = Math.max(highestLivingGeneration ?? 0, creature.generation)
  }
  let foodTotal = 0
  for (const food of state.food) foodTotal += food.amount

  const e = state.config.experiments
  const { groups, sampledAt, overflow, attempts, kills, crossings, windows } = state.analysis
  const migration = e?.migration ? crossings.slice() : undefined
  if (migration) for (const window of windows) window.forEach((n, i) => { migration[i] += n })
  return {
    ...(e?.paired ? { paired: true } : {}),
    ...(e?.predation ? { hunts: { attempts, kills } } : {}),
    ...(migration ? { migration } : {}),
    ...(e?.species ? { classification: {
      sampledAt, overflow,
      groups: groups.map(({ traits: _traits, genes: _genes, ...g }) => ({
        ...g, history: g.history.slice(), speeds: g.speeds.slice(), sizes: g.sizes.slice(), biomes: g.biomes.slice(),
      })),
    } } : {}),
    cohorts: [...cohorts.values()],
    tick: state.tick,
    timeSeconds: state.elapsedSeconds,
    population: state.creatures.length,
    births: state.births,
    deaths: state.deaths,
    ...(state.config.hydration ? { dehydrationDeaths: state.dehydrationDeaths } : {}),
    meanSpeedTrait: speedTotal / Math.max(1, state.creatures.length),
    averageEnergy:
      state.creatures.length === 0 ? 0 : energyTotal / state.creatures.length,
    totalFood: foodTotal,
    generations,
    livingLineages: roots.size,
    highestLivingGeneration,
  }
}
