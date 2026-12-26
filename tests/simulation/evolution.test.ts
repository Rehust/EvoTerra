import { expect, it } from 'vitest'
import { DEFAULT_SIMULATION_CONFIG as defaults, FIXED_TIMESTEP_SECONDS } from '../../src/simulation/core/config.ts'
import { createSimulation } from '../../src/simulation/core/createSimulation.ts'
import { computeStats } from '../../src/simulation/core/stats.ts'
import { stepSimulation } from '../../src/simulation/core/stepSimulation.ts'

function replay() {
  // A replenishing patch and short maturity isolate inheritance from foraging luck.
  const state = createSimulation({
    ...defaults,
    seed: 2026,
    founderCount: 1,
    maxPopulation: 3,
    terrain: { ...defaults.terrain, rockClusterCount: 0 },
    food: { ...defaults.food, patchCount: 1, consumptionRadius: 40, regenerationPerSecond: 150 },
    reproduction: { ...defaults.reproduction, minAgeSeconds: 0.2 },
  })
  const founder = state.creatures[0]!
  founder.x = state.food[0]!.x
  founder.y = state.food[0]!.y
  const brain = founder.genome.network
  brain.hiddenOutputWeights.fill(0)
  brain.outputBias.splice(0, 4, 0, 0, 3, 3)
  const original = JSON.stringify(founder.genome)
  const records = []
  for (let i = 0; i < 30; i++) {
    const births = state.births
    stepSimulation(state, FIXED_TIMESTEP_SECONDS)
    if (births === state.births) continue
    const stats = computeStats(state)
    expect(stats.population).toBe(1 + stats.births - stats.deaths)
    records.push({ stats, genome: state.creatures.at(-1)!.genome })
  }
  expect(computeStats(state).generations).toEqual([1, 1, 1])
  expect(computeStats(state).highestLivingGeneration).toBe(2)
  expect(computeStats(state).livingLineages).toBe(1)
  const child = state.creatures[1]!
  const grandchild = state.creatures[2]!
  expect(child.parentId).toBe(founder.id)
  expect(grandchild.parentId).toBe(child.id)
  expect(state.creatures.map(c => c.generation)).toEqual([0, 1, 2])
  expect(state.creatures.map(c => c.lineageRootId)).toEqual([founder.id, founder.id, founder.id])
  expect(JSON.stringify(founder.genome)).toBe(original)
  expect(child.genome.network).not.toEqual(brain)
  return records
}

it('replays two generations with mutation and exact birth statistics', () => {
  expect(replay()).toEqual(replay())
})

it('counts only living roots and handles extinction', () => {
  const state = createSimulation(defaults)
  expect(computeStats(state).livingLineages).toBe(defaults.founderCount)
  state.creatures.length = 0
  expect(computeStats(state).livingLineages).toBe(0)
  expect(computeStats(state).highestLivingGeneration).toBe(null)
  expect(computeStats(state).generations).toEqual([0, 0, 0])
})
