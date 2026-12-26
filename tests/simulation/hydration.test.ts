import { SimulationSession } from '../../src/simulation/core/session.ts'
import { DEFAULT_SIMULATION_CONFIG as defaults } from '../../src/simulation/core/config.ts'
import { createSimulation } from '../../src/simulation/core/createSimulation.ts'
import { stepSimulation } from '../../src/simulation/core/stepSimulation.ts'
import { encodeWorld, decodeWorld } from '../../src/simulation/core/save.ts'
import type { SimulationState } from '../../src/simulation/core/types.ts'
import { mutateGenome } from '../../src/simulation/neural/genome.ts'
import { tryReproduce } from '../../src/simulation/creatures/reproduction.ts'
import { checkpoint } from '../fixtures/phase7.ts'
import { expect, it } from 'vitest'
import { waterAfter } from '../../src/simulation/creatures/hydration.ts'
import { nearestWater } from '../../src/simulation/terrain/water.ts'
import { isPassableAt } from '../../src/simulation/terrain/terrain.ts'

it('applies inherited efficiency and caps drinking', () => {
  expect(waterAfter(0.6, 0.2, 2, 0)).toBeCloseTo(0.5)
  expect(waterAfter(0.9, 0.1, 1, 0.4)).toBe(1)
  expect(waterAfter(0.1, 0.2, 1, 0)).toBe(0)
})

it('measures the shore, handles corners and breaks ties in row-major order', () => {
  const terrain = {
    cellSize: 10, cols: 3, rows: 3,
    biomes: new Uint8Array(9), passable: new Uint8Array(9).fill(1),
  }
  expect(nearestWater(terrain, 5, 5, 30)).toBeNull()
  terrain.biomes[4] = 2
  terrain.passable[4] = 0
  expect(isPassableAt(terrain, 15, 15)).toBe(false)
  expect(nearestWater(terrain, 7, 6, 5)).toEqual({ dx: 3, dy: 4, distance: 5 })
  expect(nearestWater(terrain, 7, 6, 4)).toBeNull()
  expect(nearestWater(terrain, 5, 15, 5)?.dx).toBe(5)
  terrain.biomes[0] = 2
  expect(nearestWater(terrain, 5, 15, 5)?.dy).toBe(-5)
})

const config = { ...defaults, procedural: true, hydration: true, founderCount: 1 }
const step = (s: SimulationState) => stepSimulation(s, 1 / 30)

function fixture(atBank: boolean) {
  const s = createSimulation(config)
  const c = s.creatures[0]!
  s.terrain.biomes!.fill(0)
  s.terrain.passable.fill(1)
  const index = 2 * s.terrain.cols + 2
  s.terrain.biomes![index] = 2
  s.terrain.passable[index] = 0
  c.x = atBank ? 32 - c.radius - 1 : 300
  c.y = 40
  c.hydration = 0.00001
  c.genome.traits.waterEfficiency = 1
  c.genome.network.hiddenOutputWeights.fill(0)
  c.genome.network.outputBias.fill(0)
  return { s, c }
}

it('drinks on land, reports neural signals and counts dehydration before birth', () => {
  const { s, c } = fixture(true)
  step(s)
  expect(c.hydration).toBeCloseTo(0.00001 + 0.245 / 30, 8)
  expect(c.lastInputs.waterDirectionX).toBe(1)
  expect(c.lastInputs.waterProximity!).toBeGreaterThan(0)
  expect(c.lastOutputs.drink).toBe(0.5)
  expect(isPassableAt(s.terrain, c.x, c.y)).toBe(true)

  const dry = fixture(false)
  dry.c.ageSeconds = 100
  dry.c.genome.network.outputBias[3] = 4
  step(dry.s)
  expect(dry.c.lastInputs.waterProximity).toBe(0)
  expect(dry.s.creatures).toHaveLength(0)
  expect(dry.s.births).toBe(0)
  expect(dry.s.dehydrationDeaths).toBe(1)
  const both = fixture(false)
  both.c.energy = 0.00001
  step(both.s)
  expect(both.s.deaths).toBe(1)
  expect(both.s.dehydrationDeaths).toBe(0)
})

it('inherits bounded water efficiency and initializes hydrated newborns', () => {
  const { s, c } = fixture(true)
  c.ageSeconds = 30
  c.energy = 90
  c.wantsReproduce = true
  const child = tryReproduce(s, c)!
  expect(child.hydration).toBe(1)
  expect(child.genome.traits).not.toBe(c.genome.traits)
  expect(child.genome.topology).toBe(2)
  expect(child.genome.network.outputBias).toHaveLength(5)
  for (const probability of [0, 1]) {
    const genome = mutateGenome(c.genome, {
      ...config, mutation: { ...config.mutation, probability },
    }, s.random)
    if (!probability) expect(genome.traits.waterEfficiency).toBe(1)
    else expect(genome.traits.waterEfficiency).not.toBe(1)
    expect(genome.traits.waterEfficiency!).toBeGreaterThanOrEqual(0.5)
    expect(genome.traits.waterEfficiency!).toBeLessThanOrEqual(2)
  }
})

it('reads a pre-hydration checkpoint and preserves its exact encoding', () => {
  const old = decodeWorld(checkpoint, { ...config, food: { ...config.food, patchCount: 1 } })
  expect(encodeWorld(old.state, old.speed, old.history)).toBe(checkpoint)
})

it('resumes a drinking world exactly and rejects mismatched saves', () => {
  const a = createSimulation(config)
  step(a)
  const data = encodeWorld(a, 2, [])
  const b = decodeWorld(data, { ...defaults, procedural: true, founderCount: 1 }).state
  for (let i = 0; i < 300; i++) { step(a); step(b) }
  expect(encodeWorld(a, 2, [])).toBe(encodeWorld(b, 2, []))
  const bad = JSON.parse(data)
  bad.creatures[0].hydration = 2
  expect(() => decodeWorld(JSON.stringify(bad), config)).toThrow()
  bad.creatures[0].hydration = 1
  bad.creatures[0].genome.topology = 1
  expect(() => decodeWorld(JSON.stringify(bad), config)).toThrow()
  bad.creatures[0].genome.topology = 2
  bad.creatures[0].genome.traits.waterEfficiency = 0
  expect(() => decodeWorld(JSON.stringify(bad), config)).toThrow()
})

it('enables hydration only on freshwater worlds and reports the active layout', () => {
  const session = new SimulationSession(defaults)
  const init = session.handleCommand({ type: 'INIT', seed: 32, procedural: true, hydration: true })
  expect(init[0].type === 'READY' && init[0].status.hydration).toBe(true)
  const inspect = () => session.handleCommand({ type: 'INSPECT_CREATURE', creatureId: 0, requestId: 1 })[0]
  const details = inspect()
  expect(details.type === 'CREATURE_DETAILS' && details.details?.network.topology).toBe('12-12-5')
  const reset = session.handleCommand({ type: 'RESET' })
  expect(reset[0].type === 'STATUS' && reset[0].status.hydration).toBe(true)
  const classic = session.handleCommand({ type: 'INIT', seed: 32, procedural: false, hydration: true })
  expect(classic[0].type === 'READY' && classic[0].status.hydration).toBe(false)
  const original = inspect()
  expect(original.type === 'CREATURE_DETAILS' && original.details?.network.topology).toBe('8-12-4')
})

it('lets the debug controller drink and checks reach after movement', () => {
  const { c, s } = fixture(true)
  c.hydration = 0.2
  c.genome.network.outputBias[4] = -3
  step(s)
  expect(c.hydration).toBeLessThan(0.2)
  const debug = { ...s, config: { ...s.config, debugController: 'greedy' as const } }
  debug.foodGrid.clear()
  step(debug)
  expect(c.lastOutputs.drink).toBe(1)
  expect(c.hydration).toBeGreaterThan(0.2)
  c.genome.network.outputBias[4] = 3
  c.genome.network.outputBias[0] = -4
  c.x = 32 - c.radius - 1.9
  const before = c.hydration
  step(s)
  expect(c.hydration).toBeLessThan(before)
})
