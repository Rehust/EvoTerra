import { mutateGenome } from '../../src/simulation/neural/genome.ts'
import { temperatureAt } from '../../src/simulation/creatures/temperature.ts'
import { createSimulation } from '../../src/simulation/core/createSimulation.ts'
import { DEFAULT_SIMULATION_CONFIG as defaults } from '../../src/simulation/core/config.ts'
import { BASE_EXPERIMENTS } from '../../src/simulation/core/experiments.ts'
import { stepSimulation } from '../../src/simulation/core/stepSimulation.ts'
import { computeBasalCost } from '../../src/simulation/creatures/energy.ts'
import { expect, it } from 'vitest'
import { thermalStress } from '../../src/simulation/creatures/temperature.ts'

it('charges equal stress for equal hot and cold departures', () => {
  expect(thermalStress(0.5, 0.5, 0.1)).toBe(0)
  expect(thermalStress(0.9, 0.5, 0.1)).toBeCloseTo(0.3)
  expect(thermalStress(0.1, 0.5, 0.1)).toBeCloseTo(0.3)
})

it('adds 30% basal cost only and uses the current cell for the stress signal', () => {
  const s = createSimulation({ ...defaults, procedural: true, founderCount: 1,
    experiments: { ...BASE_EXPERIMENTS, temperature: true } })
  const c = s.creatures[0]
  s.terrain.temperature!.fill(0.9)
  c.genome.traits.preferred = 0.5
  c.genome.traits.tolerance = 0.1
  c.genome.network.hiddenOutputWeights.fill(0)
  c.genome.network.outputBias.fill(0)
  const before = c.energy
  stepSimulation(s, 1/30)
  expect(c.lastInputs.stress).toBeCloseTo(0.3)
  expect(before - c.energy).toBeCloseTo(1.3 * computeBasalCost(s.config, c.genome.traits, 1/30), 7)
  expect(c.genome.network.inputHiddenWeights.length).toBe(120)
})

it('supports independent heat and hydration with bounded inherited traits', () => {
  for (const hydration of [false, true]) {
    const cfg = { ...defaults, founderCount: 1, hydration, procedural: true,
      experiments: { ...BASE_EXPERIMENTS, temperature: true } }
    const s = createSimulation(cfg)
    const c = s.creatures[0]
    c.x = 0
    c.y = 0
    c.genome.traits.preferred = 0.5
    c.genome.traits.tolerance = 0.125
    for (const local of [0.125, 0.375, 0.625, 0.875]) {
      s.terrain.temperature![0] = local
      expect(temperatureAt(s, c)?.stress).toBe(Math.max(0, Math.abs(local - 0.5) - 0.125))
    }
    const classic = createSimulation({ ...cfg, procedural: false })
    expect(temperatureAt(classic, classic.creatures[0])).toBeNull()
    expect(classic.creatures[0].genome.topology).toBe(1)
    const genome = mutateGenome(c.genome, { ...cfg, mutation: { ...cfg.mutation, probability: 1 } }, s.random)
    expect(genome.traits.tolerance!).toBeGreaterThanOrEqual(0.05)
    expect(genome.traits.tolerance!).toBeLessThanOrEqual(0.25)
  }
})

it('adds the same summer offset to cold and warm cells without changing terrain', () => {
  const s = createSimulation({ ...defaults, procedural: true, founderCount: 1,
    experiments: { ...BASE_EXPERIMENTS, temperature: true, seasonTicks: 30 } })
  const c = s.creatures[0]
  const base = s.terrain.temperature!
  base.set([0.25, 0.75])
  s.tick = 30
  c.y = 1
  c.x = 1
  expect(temperatureAt(s, c)?.local).toBeCloseTo(0.35)
  c.x += s.terrain.cellSize
  expect(temperatureAt(s, c)?.local).toBeCloseTo(0.85)
  expect(Array.from(base.slice(0, 2))).toEqual([0.25, 0.75])
})
