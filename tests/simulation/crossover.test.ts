import { validateGenome } from '../../src/simulation/neural/genome.ts'
import { createSimulation } from '../../src/simulation/core/createSimulation.ts'
import { DEFAULT_SIMULATION_CONFIG as defaults } from '../../src/simulation/core/config.ts'
import { BASE_EXPERIMENTS } from '../../src/simulation/core/experiments.ts'
import { stepSimulation } from '../../src/simulation/core/stepSimulation.ts'
import { decodeWorld, encodeWorld } from '../../src/simulation/core/save.ts'
import { tryReproduce } from '../../src/simulation/creatures/reproduction.ts'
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

it('creates a two-parent child and grandchild with conserved energy and resumable ancestry', () => {
  const s = createSimulation({
    ...defaults, founderCount: 3, terrain: { ...defaults.terrain, rockClusterCount: 0 },
    mutation: { ...defaults.mutation, probability: 0 },
    experiments: { ...BASE_EXPERIMENTS, paired: true, ancestry: true },
  })
  for (const c of s.creatures) {
    c.x = [200, 190, 210][c.id]
    c.y = 200
    c.ageSeconds = 25
    c.energy = 90
    c.genome.network.hiddenOutputWeights.fill(0)
    c.genome.network.outputBias.fill(0)
    c.genome.network.outputBias[3] = 4
  }
  stepSimulation(s, 1/30)
  const [a, b, third, child] = s.creatures
  expect(s.births).toBe(1)
  expect(child.parentId).toBe(a.id)
  expect(child.secondParentId).toBe(b.id)
  expect(child.ageSeconds).toBe(0)
  expect(child.energy).toBe(30)
  expect(a.energy).toBeCloseTo(75, 1)
  expect(b.energy).toBeCloseTo(75, 1)
  const weights = child.genome.network.inputHiddenWeights
  expect(weights.some((value,i) => value === a.genome.network.inputHiddenWeights[i])).toBe(true)
  expect(weights.some((value,i) => value === b.genome.network.inputHiddenWeights[i])).toBe(true)
  child.energy = 90
  child.ageSeconds = 25
  third.x = child.x + 10
  const loaded = decodeWorld(encodeWorld(s, 1, []), s.config).state
  for (const state of [s, loaded]) stepSimulation(state, 1/30)
  expect(s.births).toBe(2)
  expect(s.creatures[4].generation).toBe(2)
  expect(s.analysis.relatives[4].parents).toEqual([2,3])
  expect(encodeWorld(s, 1, [])).toBe(encodeWorld(loaded, 1, []))
})

it('never allocates a child or draws crossover genes when placement is blocked', () => {
  const s = createSimulation({ ...defaults, founderCount: 2,
    experiments: { ...BASE_EXPERIMENTS, paired: true } })
  for (const c of s.creatures) {
    c.ageSeconds = 25
    c.wantsReproduce = true
    c.energy = 85
  }
  s.creatures[1].x = s.creatures[0].x
  s.creatures[1].y = s.creatures[0].y
  s.terrain.passable.fill(0)
  const before = s.random.state
  expect(tryReproduce(s, s.creatures[0], s.creatures[1])).toBeNull()
  expect(s.random.state).toBe(before)
  expect(s.nextCreatureId).toBe(2)
  expect(s.creatures[1].energy).toBe(85)
})

it('uses a saved willingness threshold only for paired worlds and keeps legacy defaults', () => {
  for (const [paired, pairedThreshold, expected] of [
    [true, 0.6, true], [true, undefined, false], [false, 0.6, false],
  ] as const) {
    const s = createSimulation({ ...defaults, founderCount: 1,
      experiments: { ...BASE_EXPERIMENTS, paired, pairedThreshold, ancestry: true } })
    const { network } = s.creatures[0].genome
    network.hiddenOutputWeights.fill(0)
    network.outputBias[3] = 1 // sigmoid(1) is between 0.6 and 0.8
    const loaded = decodeWorld(encodeWorld(s, 1, []), s.config).state
    stepSimulation(loaded, 1/30)
    expect(loaded.creatures[0].wantsReproduce).toBe(expected)
    expect(loaded.births).toBe(0)
  }
})

it('rejects self, distant, incompatible and exhausted mates before drawing genes', () => {
  const s = createSimulation({ ...defaults, founderCount: 2,
    terrain: { ...defaults.terrain, rockClusterCount: 0 },
    experiments: { ...BASE_EXPERIMENTS, paired: true } })
  const [a,b] = s.creatures
  for (const c of [a,b]) Object.assign(c, { x: 200, y: 200, ageSeconds: 25, energy: 90, wantsReproduce: true })
  const before = s.random.state
  expect(tryReproduce(s, a, a)).toBeNull()
  expect(tryReproduce(s, a, { ...b, energy: 1 })).toBeNull()
  expect(tryReproduce(s, a, { ...b, genome: { ...b.genome, topology: 2 } })).toBeNull()
  expect(tryReproduce(s, a, { ...b, x: 225 })).toBeNull()
  expect(s.random.state).toBe(before)
})

it('bounds full mutation of identical genomes from distinct mates', () => {
  const s = createSimulation({ ...defaults, founderCount: 2,
    terrain: { ...defaults.terrain, rockClusterCount: 0 },
    mutation: { ...defaults.mutation, probability: 1 },
    experiments: { ...BASE_EXPERIMENTS, paired: true } })
  const [a, b] = s.creatures
  a.genome.network.outputBias.fill(defaults.network.weightLimit)
  for (const c of [a, b]) Object.assign(c, {
    x: 200, y: 200, ageSeconds: 25, energy: 90, wantsReproduce: true, genome: structuredClone(a.genome),
  })
  const before = structuredClone(a.genome)
  const child = tryReproduce(s, a, b)!
  validateGenome(child.genome, s.config)
  expect(child.genome).not.toEqual(before)
  expect(a.genome).toEqual(before)
  expect(b.genome).toEqual(before)
})
