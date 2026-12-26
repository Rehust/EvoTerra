import { createRandom } from '../../src/simulation/core/random.ts'
import { createFoodResources } from '../../src/simulation/resources/createFood.ts'
import { stepSimulation } from '../../src/simulation/core/stepSimulation.ts'
import { decodeWorld, encodeWorld, HISTORY_LIMIT } from '../../src/simulation/core/save.ts'
import { it, expect } from 'vitest'
import { DEFAULT_SIMULATION_CONFIG } from '../../src/simulation/core/config.ts'
import { createSimulation } from '../../src/simulation/core/createSimulation.ts'
import { SimulationSession } from '../../src/simulation/core/session.ts'
import { isPassableAt } from '../../src/simulation/terrain/terrain.ts'

const config = { ...DEFAULT_SIMULATION_CONFIG, procedural: true }

it('reproduces all six habitats and restricts food and water', () => {
  const { terrain, food } = createSimulation(config)
  expect(new Set(terrain.biomes).size).toBe(6)
  expect(terrain).toEqual(createSimulation(config).terrain)
  expect(terrain.biomes).not.toEqual(createSimulation({ ...config, seed: 9 }).terrain.biomes)
  expect(food.length).toBe(config.food.patchCount)
  expect(food.every(p => isPassableAt(terrain, p.x, p.y))).toBe(true)
  expect(terrain.biomes!.every((b, i) => terrain.passable[i] === Number(b !== 2))).toBe(true)
})

it('steps while paused and resumes a saved world exactly', () => {
  const a = new SimulationSession(config)
  a.handleCommand({ type: 'INIT', seed: 42 })
  const step = () => a.handleCommand({ type: 'STEP' })
  const stats = step().find(e => e.type === 'STATS')
  expect(stats?.type === 'STATS' && stats.stats.tick).toBe(1)
  const saved = a.handleCommand({ type: 'SAVE', requestId: 1 })[0]!
  if (saved.type !== 'SAVED') throw Error('Missing save')
  const expected = step()
  const b = new SimulationSession(config)
  b.handleCommand({ type: 'LOAD', requestId: 2, data: saved.data })
  expect(b.handleCommand({ type: 'STEP' }).find(e => e.type === 'STATS')).toEqual(
    expected.find(e => e.type === 'STATS'),
  )
  expect(b.handleCommand({ type: 'SAVE', requestId: 1 })).toEqual(a.handleCommand({ type: 'SAVE', requestId: 1 }))
  const before = b.handleCommand({ type: 'SAVE', requestId: 1 })
  for (const data of ['{', '{}', saved.data.replace('"version":1', '"version":2')]) {
    expect(b.handleCommand({ type: 'LOAD', requestId: 2, data })[0]?.type).toBe('SAVE_ERROR')
    expect(b.handleCommand({ type: 'SAVE', requestId: 1 })).toEqual(before)
  }
})

it('weights food toward grassland and charges more for the same mountain movement', () => {
  const grass = createSimulation(config)
  const mountain = createSimulation(config)
  const { terrain } = grass
  terrain.passable.fill(1)
  terrain.biomes!.fill(4)
  terrain.biomes!.fill(0, 0, terrain.passable.length / 2)
  const food = createFoodResources(config, terrain, createRandom(42))
  expect(food.filter(p => p.y < config.world.height / 2).length).toBeGreaterThan(food.length / 2)
  terrain.biomes!.fill(0)
  mountain.terrain.passable.fill(1)
  mountain.terrain.biomes!.fill(3)
  stepSimulation(grass, 1 / 30)
  stepSimulation(mountain, 1 / 30)
  const a = grass.creatures[0]!
  const b = mountain.creatures[0]!
  expect(a.lastMovementDistance).toBeGreaterThan(0)
  expect(b.lastMovementDistance).toBe(a.lastMovementDistance)
  expect(b.energy).toBeLessThan(a.energy)
})

it('bounds history, skips running STEP commands and clears history on reset', () => {
  const session = new SimulationSession(config)
  session.handleCommand({ type: 'INIT', seed: 123 })
  for (let i = 0; i < HISTORY_LIMIT; i++) session.handleCommand({ type: 'STEP' })
  const last = session.handleCommand({ type: 'STEP' }).find(e => e.type === 'STATS')
  expect(last?.type === 'STATS' && last.history.length).toBe(HISTORY_LIMIT)
  session.handleCommand({ type: 'START' })
  expect(session.handleCommand({ type: 'STEP' })).toEqual([])
  const reset = session.handleCommand({ type: 'RESET' }).find(e => e.type === 'STATS')
  expect(reset?.type === 'STATS' && reset.history.length).toBe(1)
})

it('restores evolved genomes, RNG and food through further simulation', () => {
  const state = createSimulation(config)
  for (let i = 0; i < 3000; i++) stepSimulation(state, 1 / 30)
  expect(state.births).toBeGreaterThan(0)
  const data = encodeWorld(state, 5, [])
  const restored = decodeWorld(data, config)
  expect(restored.speed).toBe(5)
  for (let i = 0; i < 90; i++) {
    stepSimulation(state, 1 / 30)
    stepSimulation(restored.state, 1 / 30)
  }
  expect(encodeWorld(restored.state, 5, [])).toEqual(encodeWorld(state, 5, []))
  const broken = JSON.parse(data)
  broken.creatures[0].energy = -1
  expect(() => decodeWorld(JSON.stringify(broken), config)).toThrow()
})

it('switches back to the original habitat and clears the last run on INIT', () => {
  const session = new SimulationSession(config)
  session.handleCommand({ type: 'INIT', seed: 42 })
  session.handleCommand({ type: 'STEP' })
  const events = session.handleCommand({ type: 'INIT', seed: 42, procedural: false })
  const classic = new SimulationSession(DEFAULT_SIMULATION_CONFIG)
  const baseline = classic.handleCommand({ type: 'INIT', seed: 42 })
  const world = events.find(e => e.type === 'WORLD')
  expect(world?.type === 'WORLD' && world.terrain.biomes === undefined).toBe(true)
  expect(events.find(e => e.type === 'STATS')).toEqual(baseline.find(e => e.type === 'STATS'))
  expect(session.handleCommand({ type: 'SAVE', requestId: 1 }))
    .toEqual(classic.handleCommand({ type: 'SAVE', requestId: 1 }))
})
