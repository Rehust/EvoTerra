import { senseTarget } from '../../src/simulation/creatures/predation.ts'
import { rebuildCreatureGrid } from '../../src/simulation/core/indexes.ts'
import { createSimulation } from '../../src/simulation/core/createSimulation.ts'
import { DEFAULT_SIMULATION_CONFIG as defaults } from '../../src/simulation/core/config.ts'
import { BASE_EXPERIMENTS } from '../../src/simulation/core/experiments.ts'
import { stepSimulation } from '../../src/simulation/core/stepSimulation.ts'
import { decodeWorld, encodeWorld } from '../../src/simulation/core/save.ts'
import { resolveAttacks, clearPath } from '../../src/simulation/creatures/predation.ts'
import { expect, it } from 'vitest'
import { preyGain } from '../../src/simulation/creatures/predation.ts'

it('never credits more energy than the available yield or free capacity', () => {
  expect(preyGain(20, 30, 0.5)).toBe(10)
  expect(preyGain(20, 3, 0.5)).toBe(3)
  expect(preyGain(0, 30, 0.5)).toBe(0)
})

it('resolves competing and reciprocal attacks once in ID order and charges failed attacks', () => {
  const s = createSimulation({ ...defaults, founderCount: 3,
    experiments: { ...BASE_EXPERIMENTS, predation: true } })
  s.terrain.passable.fill(1)
  const [a,b,c] = s.creatures
  for (const creature of s.creatures) {
    creature.x = 100 + creature.id
    creature.y = 100
    creature.energy = 40
    creature.genome.traits.strength = 1
    creature.genome.traits.defense = 0
    creature.lastOutputs.attack = 1
    creature.targetId = creature.id === 1 ? 0 : 1
  }
  resolveAttacks(s, 1/30)
  expect(s.analysis.kills).toBe(1)
  expect(s.analysis.attempts).toBe(1)
  expect(b.alive).toBe(false)
  expect(a.energy).toBe(58)
  expect(c.energy).toBe(40)
  a.targetId = 2
  c.targetId = 0
  a.genome.traits.defense = 1
  resolveAttacks(s, 1/30)
  expect(c.energy).toBe(38)
  expect(c.lastAttack).toBe('Defended')
  expect(c.alive).toBe(true)
  expect(a.alive).toBe(true)
  c.x += 50
  a.cooldown = 0
  resolveAttacks(s, 1/30)
  expect(s.analysis.attempts).toBe(2)
  s.terrain.passable[6 * s.terrain.cols + 7] = 0
  expect(clearPath(s, a, c)).toBe(false)
})

it('removes a victim once and restores the attack cooldown', () => {
  const s = createSimulation({ ...defaults, founderCount: 2,
    terrain: { ...defaults.terrain, rockClusterCount: 0 },
    experiments: { ...BASE_EXPERIMENTS, predation: true } })
  for (const c of s.creatures) {
    c.x = 200 + c.id * 4
    c.y = 200
    c.genome.network.hiddenOutputWeights.fill(0)
    c.genome.network.outputBias.fill(0)
    c.genome.network.outputBias[4] = 4
    c.genome.traits.strength = 1
    c.genome.traits.defense = 0
  }
  stepSimulation(s, 1/30)
  expect(s.deaths).toBe(1)
  expect(s.creatureGrid.size).toBe(1)
  const loaded = decodeWorld(encodeWorld(s, 1, []), s.config).state
  expect(loaded.creatures[0].cooldown).toBe(1)
})

it('prefers the lower ID on a visibility tie and excludes targets behind walls', () => {
  const s = createSimulation({ ...defaults, founderCount: 4, experiments: { ...BASE_EXPERIMENTS, predation: true } })
  s.terrain.passable.fill(1)
  for (const c of s.creatures) {
    c.x = [104, 72, 136, 400][c.id]
    c.y = 104
  }
  rebuildCreatureGrid(s)
  const a = s.creatures[0]
  expect(senseTarget(s, a).targetX).toBe(-1)
  expect(a.targetId).toBe(1)
  s.terrain.passable[6*s.terrain.cols + 5] = 0
  expect(senseTarget(s, a).targetX).toBe(1)
  s.terrain.passable[6*s.terrain.cols + 7] = 0
  expect(senseTarget(s, a).targetProximity).toBe(0)
  expect(a.targetId).toBeNull()
})

it('can fund a birth without allowing a killed victim to reproduce', () => {
  const s = createSimulation({ ...defaults, founderCount: 2,
    terrain: { ...defaults.terrain, rockClusterCount: 0 },
    experiments: { ...BASE_EXPERIMENTS, predation: true } })
  for (const c of s.creatures) {
    c.x = 200 + c.id * 4
    c.y = 200
    c.energy = 50
    c.ageSeconds = 30
    c.genome.network.hiddenOutputWeights.fill(0)
    c.genome.network.outputBias.splice(0,5,0,0,0,4,4)
    c.genome.traits.strength = 1
    c.genome.traits.defense = 0
  }
  stepSimulation(s, 1/30)
  expect(s.births).toBe(1)
  expect(s.creatures[1].parentId).toBe(0)
  expect(s.deaths).toBe(1)
})

it('resumes defended attacks on the same first eligible tick', () => {
  const s = createSimulation({ ...defaults, founderCount: 2,
    terrain: { ...defaults.terrain, rockClusterCount: 0 },
    experiments: { ...BASE_EXPERIMENTS, predation: true } })
  for (const c of s.creatures) {
    c.x = 200 + c.id * 4
    c.y = 200
    c.genome.network.hiddenOutputWeights.fill(0)
    c.genome.network.outputBias.fill(0)
    c.genome.network.outputBias[4] = c.id ? -4 : 4
    c.genome.traits.strength = 0
    c.genome.traits.defense = 1
  }
  for (let i = 0; i < 12; i++) stepSimulation(s, 1/30)
  const loaded = decodeWorld(encodeWorld(s, 1, []), s.config).state
  for (const world of [s, loaded]) {
    while (world.tick < 30) stepSimulation(world, 1/30)
    expect(world.analysis.attempts).toBe(1)
    stepSimulation(world, 1/30)
    expect(world.analysis.attempts).toBe(2)
  }
  expect(encodeWorld(s, 1, [])).toBe(encodeWorld(loaded, 1, []))
})
