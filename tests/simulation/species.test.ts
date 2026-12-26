import { encodeWorld, decodeWorld } from '../../src/simulation/core/save.ts'
import { classify } from '../../src/simulation/analytics/species.ts'
import { createSimulation } from '../../src/simulation/core/createSimulation.ts'
import { DEFAULT_SIMULATION_CONFIG as defaults } from '../../src/simulation/core/config.ts'
import { BASE_EXPERIMENTS } from '../../src/simulation/core/experiments.ts'
import { stepSimulation } from '../../src/simulation/core/stepSimulation.ts'
import { expect, it } from 'vitest'
import { meanDistance } from '../../src/simulation/analytics/species.ts'

it('measures symmetric normalized distance', () => {
  expect(meanDistance([0, 1], [0, 1])).toBe(0)
  expect(meanDistance([0, 1], [1, 1])).toBe(0.5)
  expect(meanDistance([1, 1], [0, 1])).toBe(0.5)
  expect(() => meanDistance([], [])).toThrow()
})

it('bounds representatives and leaves replay untouched', () => {
  const s = createSimulation({ ...defaults, experiments: { ...BASE_EXPERIMENTS, species: true, threshold: 0 } })
  const plain = createSimulation(defaults)
  expect(s.analysis.groups.length).toBe(64)
  expect(s.analysis.overflow).toBe(36)
  for (let i = 0; i < 300; i++) {
    stepSimulation(s, 1/30)
    stepSimulation(plain, 1/30)
  }
  expect(s.random.state).toBe(plain.random.state)
  expect(s.creatures.map(({group: _group, ...c}) => c)).toEqual(plain.creatures)
  expect(s.analysis.sampledAt).toBe(300)
  expect(s.analysis.groups.reduce((n,g) => n + g.count, s.analysis.overflow)).toBe(s.creatures.length)
  expect(s.analysis.groups[0].history.length).toBe(3)
})

it('uses genomes rather than colors and breaks threshold ties by group ID', () => {
  const state = createSimulation({ ...defaults, founderCount: 2,
    experiments: { ...BASE_EXPERIMENTS, species: true, threshold: 0 } })
  const [a, b] = state.creatures
  expect(a.group).not.toBe(b.group)
  const copy = { ...b, genome: a.genome, hue: a.hue + 1 }
  state.creatures[1] = copy
  const [first, second] = state.analysis.groups
  second.genes = first.genes.slice()
  second.traits = first.traits.slice()
  classify(state)
  expect(copy.group).toBe(first.id)
  expect(second.count).toBe(0)
  expect(first.count).toBe(2)
})

it('retains 120 samples and assigns the next ID after restoring the archive', () => {
  const s = createSimulation({ ...defaults, founderCount: 2,
    experiments: { ...BASE_EXPERIMENTS, species: true, threshold: 0 } })
  for (let i = 0; i < 125; i++) classify(s)
  const restored = decodeWorld(encodeWorld(s, 1, []), s.config).state
  expect(restored.analysis.groups[0].history).toHaveLength(120)
  restored.creatures[0].genome.network.outputBias[0] = defaults.network.weightLimit
  classify(restored)
  expect(restored.creatures[0].group).toBe(3)
  expect(restored.analysis.groups[0].history).toHaveLength(120)
})
