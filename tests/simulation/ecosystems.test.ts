import { SimulationSession } from '../../src/simulation/core/session.ts'
import { trackMigration } from '../../src/simulation/analytics/migration.ts'
import { climateAt } from '../../src/simulation/terrain/climate.ts'
import { DEFAULT_SIMULATION_CONFIG as defaults } from '../../src/simulation/core/config.ts'
import { BASE_EXPERIMENTS } from '../../src/simulation/core/experiments.ts'
import { createSimulation } from '../../src/simulation/core/createSimulation.ts'
import { stepSimulation } from '../../src/simulation/core/stepSimulation.ts'
import { decodeWorld, encodeWorld } from '../../src/simulation/core/save.ts'
import { expect, it } from 'vitest'
import { seasonAt } from '../../src/simulation/terrain/climate.ts'

it('changes season on the boundary and wraps after winter', () => {
  expect([0, 29, 30, 90, 120].map(t => seasonAt(t, 30))).toEqual([0, 0, 1, 3, 0])
  expect(() => seasonAt(0, 0)).toThrow()
})

it('restores all experiments, their observations and the next 300 ticks', () => {
  const experiments = {
    ...BASE_EXPERIMENTS, temperature: true, predation: true, paired: true, species: true,
    ancestry: true, migration: true, seasonTicks: 45,
    events: [{ type: 'cold' as const, start: 20, end: 300, row: 4, col: 10, radius: 5, magnitude: 0.3 }],
  }
  const a = createSimulation({ ...defaults, procedural: true, hydration: true, experiments })
  for (let i = 0; i < 160; i++) stepSimulation(a, 1/30)
  const data = encodeWorld(a, 5, [])
  const b = decodeWorld(data, defaults).state
  for (let i = 0; i < 300; i++) {
    stepSimulation(a, 1/30)
    stepSimulation(b, 1/30)
  }
  expect(JSON.parse(encodeWorld(a, 5, []))).toEqual(JSON.parse(encodeWorld(b, 5, [])))
  const broken = JSON.parse(data)
  broken.analysis.relatives[0].parents = [0]
  expect(() => decodeWorld(JSON.stringify(broken), defaults)).toThrow()
  broken.analysis.relatives[0].parents = []
  broken.creatures[0].genome.topology = 2
  expect(() => decodeWorld(JSON.stringify(broken), defaults)).toThrow()
})

it('limits events to their region, combines modifiers and recovers at the exclusive end', () => {
  const e = { ...BASE_EXPERIMENTS, seasonTicks: 30, events: [
    { type: 'cold' as const, start: 2, end: 15, row: 4, col: 4, radius: 2, magnitude: 0.3 },
    { type: 'drought' as const, start: 2, end: 15, row: 4, col: 4, radius: 2, magnitude: 0.6 },
  ] }
  expect(climateAt(e, 2, 4, 6)).toEqual({ offset: -0.3, rate: 0.5 })
  expect(climateAt(e, 2, 4, 7).rate).toBe(1.25)
  expect(climateAt(e, 15, 4, 4)).toEqual({ offset: 0, rate: 1.25 })
  expect(climateAt(e, 120, 4, 4)).toEqual(climateAt(e, 240, 4, 4))
})

it('requires 30 consecutive ticks in the new biome and bounds migration history', () => {
  const s = createSimulation({ ...defaults, procedural: true, founderCount: 1,
    experiments: { ...BASE_EXPERIMENTS, migration: true } })
  const c = s.creatures[0]
  const origin = c.stay!.home
  const next = origin === 0 ? 1 : 0
  s.terrain.biomes!.fill(next)
  for (let i = 0; i < 29; i++) trackMigration(s)
  s.terrain.biomes!.fill(origin)
  trackMigration(s)
  s.terrain.biomes!.fill(next)
  for (let i = 0; i < 29; i++) trackMigration(s)
  expect(s.analysis.crossings[origin * 6 + next]).toBe(0)
  trackMigration(s)
  expect(s.analysis.crossings[origin * 6 + next]).toBe(1)
  for (let i = 1; i < 140; i++) { s.tick = i * 150; trackMigration(s) }
  expect(s.analysis.windows.length).toBe(120)
})

it('keeps seasons and migration in sync at 1× and 10× through pause and reset', () => {
  const run = (speed: 1 | 10) => {
    const session = new SimulationSession({ ...defaults, founderCount: 4 })
    const experiments = { ...BASE_EXPERIMENTS, seasonTicks: 30, temperature: true, migration: true }
    session.handleCommand({ type: 'INIT', seed: 10, procedural: true, experiments })
    session.handleCommand({ type: 'SET_SPEED', speed })
    session.handleCommand({ type: 'START' })
    for (let i = 0; i < 300; i++) session.advance((1/30) / speed)
    const pause = session.handleCommand({ type: 'PAUSE' })
    const last = pause.find(e => e.type === 'STATS')
    expect(last?.type === 'STATS' && last.stats.tick).toBe(300)
    expect(session.advance(30)).toEqual([])
    const save = session.handleCommand({ type: 'SAVE', requestId: 1 })[0]
    if (save.type !== 'SAVED') throw Error('Missing checkpoint')
    const reset = session.handleCommand({ type: 'RESET' })
    const first = reset.find(e => e.type === 'STATS')
    expect(first?.type === 'STATS' && first.stats.migration?.every(n => n === 0)).toBe(true)
    const data = JSON.parse(save.data)
    // Wall-clock summary samples and selected speed intentionally differ.
    return [data.creatures, data.amounts, data.analysis, data.random]
  }
  expect(run(1)).toEqual(run(10))
})

it('keeps each previously supported layout compatible with independent experimental settings', () => {
  for (let bits = 0; bits < 128; bits++) {
    const experiments = {
      ...BASE_EXPERIMENTS, temperature: !!(bits & 1), predation: !!(bits & 2),
      paired: !!(bits & 4), species: !!(bits & 8), ancestry: !!(bits & 16), migration: !!(bits & 32),
    }
    const config = { ...defaults, founderCount: 2, procedural: true, hydration: !!(bits & 64), experiments }
    const a = createSimulation(config)
    stepSimulation(a, 1/30)
    const b = decodeWorld(encodeWorld(a, 1, []), { ...defaults, founderCount: 2 }).state
    stepSimulation(a, 1/30)
    stepSimulation(b, 1/30)
    expect(encodeWorld(a, 1, [])).toBe(encodeWorld(b, 1, []))
  }
})

it('resumes around a group sample and overlapping events without extra random draws', () => {
  const region = { row: 24, col: 32, radius: 30, magnitude: 0.5, end: 167 }
  const s = createSimulation({ ...defaults, procedural: true, founderCount: 8, experiments: {
    ...BASE_EXPERIMENTS, species: true, temperature: true, seasonTicks: 75,
    events: [{ ...region, type: 'cold', start: 140 }, { ...region, type: 'drought', start: 150 }],
  } })
  const initial = s.random.state
  for (const tick of [149, 150, 151]) {
    while (s.tick < tick) stepSimulation(s, 1/30)
    expect(s.analysis.sampledAt).toBe(tick < 150 ? 0 : 150)
    expect(s.random.state).toBe(initial)
    const save = encodeWorld(s, 1, [])
    const a = decodeWorld(save, s.config).state
    expect(encodeWorld(a, 1, [])).toBe(save)
    const b = createSimulation(s.config)
    while (a.tick < 180) stepSimulation(a, 1/30)
    while (b.tick < 180) stepSimulation(b, 1/30)
    expect(encodeWorld(a, 1, [])).toBe(encodeWorld(b, 1, []))
  }
})
