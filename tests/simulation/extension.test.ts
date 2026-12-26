import { it, expect } from 'vitest'
import { DEFAULT_SIMULATION_CONFIG as base } from '../../src/simulation/core/config.ts'
import { BASE_EXPERIMENTS } from '../../src/simulation/core/experiments.ts'
import { SimulationSession } from '../../src/simulation/core/session.ts'
import { decodeWorld } from '../../src/simulation/core/save.ts'

const config = { ...base, procedural: true }
const experiments = { ...BASE_EXPERIMENTS, species: true, ancestry: true }
const setup = { cols: 48, rows: 40, founders: 24, patches: 80, variation: 0,
  water: 0.3, mountain: 0.7, diversity: 1.3, climate: 0.5 }

function save(s: SimulationSession) {
  const e = s.handleCommand({ type: 'SAVE', requestId: 1 })[0]
  if (e.type !== 'SAVED') throw Error('Missing save')
  return e.data
}

it('rejects impossible group and population records without replacing the run', () => {
  const s = new SimulationSession(config)
  s.handleCommand({ type: 'INIT', seed: 42, experiments })
  const initial = save(s)
  for (const issue of ['count','founder','history','mean','overflow']) {
    const data = JSON.parse(initial)
    const g = data.analysis.groups[0]
    if (issue === 'count') { g.count += 9000; g.biomes[0] += 9000 }
    if (issue === 'founder') g.root = 88888
    if (issue === 'history') data.history[0].population = 0
    if (issue === 'mean') data.history[0].meanSpeedTrait = 0
    if (issue === 'overflow') data.analysis.overflow = 3000
    expect(s.handleCommand({ type: 'LOAD', requestId: 2, data: JSON.stringify(data) })[0].type).toBe('SAVE_ERROR')
    expect(save(s)).toBe(initial)
  }
})

it('replays custom terrain, traits and experiments from a v4 checkpoint', () => {
  const s = new SimulationSession(config)
  const events = s.handleCommand({ type: 'INIT', seed: 12, experiments, setup })
  const world = events.find(e => e.type === 'WORLD')
  expect(world?.terrain.elevation?.length).toBe(1920)
  expect(world?.terrain.moisture?.length).toBe(1920)
  const first = save(s)
  expect(JSON.parse(first).version).toBe(4)
  const {state} = decodeWorld(first, config)
  expect(state.food.length).toBe(80)
  expect(state.creatures.length).toBe(24)
  expect(state.creatures[0].genome.traits).toEqual(state.creatures[1].genome.traits)
  for (let i=0;i<152;i++) s.handleCommand({type:'STEP'})
  const b = new SimulationSession(config)
  expect(b.handleCommand({type:'LOAD',requestId:3,data:save(s)}).at(-1)?.type).toBe('LOADED')
  for (const run of [s,b]) run.handleCommand({type:'STEP'})
  expect(save(b)).toBe(save(s))
  b.handleCommand({type:'RESET'})
  expect(save(b)).toBe(first)
})

it('inspects neural activity and imports a founder only into a matching world', () => {
  const s = new SimulationSession(config)
  s.handleCommand({type:'INIT',seed:8})
  s.handleCommand({type:'STEP'})
  const details = s.handleCommand({type:'INSPECT_CREATURE',creatureId:0,requestId:4})[0]
  if (details.type !== 'CREATURE_DETAILS') throw Error('No details')
  expect(details.details?.hidden?.length).toBe(12)
  expect(details.details?.biome).toBeDefined()
  const file = s.handleCommand({type:'EXPORT_GENOME',creatureId:0})[0]
  if (file.type !== 'GENOME') throw Error('No genome')
  s.handleCommand({type:'INIT',seed:9,setup,genome:file.data})
  const saved = save(s)
  expect(decodeWorld(saved,config).state.creatures[0].genome).toEqual(JSON.parse(file.data).genome)
  for (const genome of [file.data, '{']) {
    expect(() => s.handleCommand({type:'INIT',seed:10,hydration:true,setup,genome})).toThrow()
    expect(save(s)).toBe(saved)
  }
})

it('aggregates group and biome observations without omitting unmatched founders', () => {
  const session = new SimulationSession(config)
  const events = session.handleCommand({type:'INIT',seed:42,experiments:{...experiments,threshold:0}})
  const summary = events.find(e => e.type==='STATS')!
  const rows = summary.stats.cohorts
  expect(rows.reduce((n,row) => n+row.population,0)).toBe(100)
  expect(rows.filter(row => !row.group).reduce((n,row) => n+row.population,0)).toBe(36)
  expect(rows.reduce((n,row) => n+row.speedSum,0)/100).toBeCloseTo(summary.stats.meanSpeedTrait)
})

it('rejects a swapped group membership and impossible history between samples', () => {
  const s = new SimulationSession(config)
  s.handleCommand({type:'INIT',seed:42,experiments})
  const corrupted = JSON.parse(save(s))
  corrupted.creatures[0].group = 0
  expect(() => decodeWorld(JSON.stringify(corrupted),config)).toThrow()
  s.handleCommand({type:'STEP'})
  s.handleCommand({type:'STEP'})
  const earlier = JSON.parse(save(s))
  earlier.history[1].population = 210
  expect(() => decodeWorld(JSON.stringify(earlier),config)).toThrow()
})

it('bounds custom settings and restores the smallest and largest maps', () => {
  const s = new SimulationSession(config)
  const initial = save(s)
  for (const invalid of [{cols:0}, {rows:85}, {variation:9}, {patches:801}, {founders:401}, {founders:1.5}]) {
    expect(() => s.handleCommand({type:'INIT',seed:12,setup:{...setup,...invalid}})).toThrow()
    expect(save(s)).toBe(initial)
  }
  for (const [cols,rows,founders,patches] of [[32,24,1,1],[112,84,400,800]]) {
    const options = {...setup,cols,rows,founders,patches,climate:0}
    s.handleCommand({type:'INIT',seed:42,setup:options,hydration:true})
    const record = save(s)
    const restored = decodeWorld(record,config).state
    expect(restored.terrain.temperature!.every(t => t === 0.5)).toBe(true)
    expect(restored.creatures.length).toBe(founders)
    expect(restored.food.length).toBe(patches)
    expect(restored.config.setup).toEqual(options)
    const bad = JSON.parse(record)
    bad.setup.cols = 10000
    expect(() => decodeWorld(JSON.stringify(bad),config)).toThrow()
  }
})

it('preserves all optional traits in exported genomes and rejects out-of-bounds weights', () => {
  const s = new SimulationSession(config)
  const features = {...experiments,temperature:true,predation:true,paired:true,migration:true}
  const init = { type:'INIT' as const, seed:88, hydration:true, experiments:features }
  s.handleCommand(init)
  const file = s.handleCommand({type:'EXPORT_GENOME',creatureId:3})[0]
  if (file.type !== 'GENOME') throw Error('Missing export')
  s.handleCommand({...init,genome:file.data})
  const saved = save(s)
  const parsed = JSON.parse(file.data)
  expect(decodeWorld(saved,config).state.creatures[0].genome).toEqual(parsed.genome)
  parsed.genome.network.hiddenBias[2] = 50
  expect(() => s.handleCommand({...init,genome:JSON.stringify(parsed)})).toThrow()
  expect(save(s)).toBe(saved)
})
