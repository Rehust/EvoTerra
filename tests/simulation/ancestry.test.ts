import { stepSimulation } from '../../src/simulation/core/stepSimulation.ts'
import { decodeWorld, encodeWorld } from '../../src/simulation/core/save.ts'
import { SimulationSession } from '../../src/simulation/core/session.ts'
import { createSimulation } from '../../src/simulation/core/createSimulation.ts'
import { DEFAULT_SIMULATION_CONFIG as defaults } from '../../src/simulation/core/config.ts'
import { BASE_EXPERIMENTS } from '../../src/simulation/core/experiments.ts'
import { familyGraph, updateFamily } from '../../src/simulation/analytics/ancestry.ts'
import { expect, it } from 'vitest'
import { parentIds } from '../../src/simulation/analytics/ancestry.ts'

it('retains founder zero and both parents', () => {
  expect(parentIds(null, null)).toEqual([])
  expect(parentIds(0, null)).toEqual([0])
  expect(parentIds(0, 7)).toEqual([0, 7])
})

it('shows shared ancestors once, preserves edges and bounds a large branch', () => {
  const records = [[], [0], [0], [1,2]].map((parents,id) =>
    ({ id, parents, born: id, died: null, generation: id }))
  const graph = familyGraph(records, 3, false)
  expect(graph.nodes.map(n => n.id)).toEqual([3,1,2,0])
  expect(graph.nodes[2].links).toEqual([0])
  expect(familyGraph(records.slice(1), 3, false).nodes[3].record).toBeNull()
  for (let i = 4; i < 100; i++) records.push({ id:i, parents:[0], born:i, died:null, generation:1 })
  const large = familyGraph(records, 0, true)
  expect(large.truncated).toBe(true)
  expect(large.nodes.length).toBe(64)
})

it('evicts the oldest dead records while preserving living founders', () => {
  const s = createSimulation({ ...defaults, founderCount: 1,
    experiments: { ...BASE_EXPERIMENTS, ancestry: true } })
  for (let id = 1; id <= 2002; id++) {
    s.analysis.relatives.push({ id, parents:[0], generation:1, born:1, died:id+1 })
  }
  updateFamily(s)
  expect(s.analysis.relatives.length).toBe(2001)
  expect(s.analysis.relatives[0].id).toBe(0)
  expect(s.analysis.relatives[1].id).toBe(3)
})

it('answers only current family requests and keeps dead founder links on resume', () => {
  const session = new SimulationSession({ ...defaults, founderCount: 1 })
  session.handleCommand({ type: 'INIT', seed: 12, experiments: { ...BASE_EXPERIMENTS, ancestry: true } })
  const request = { type: 'FAMILY' as const, focus: 0, requestId: 8, runId: 1, descendants: false }
  const reply = session.handleCommand(request)[0]
  expect(reply.type === 'FAMILY_RESULT' && reply.graph.nodes[0].record?.id).toBe(0)
  session.handleCommand({ type: 'RESET' })
  expect(session.handleCommand(request)).toEqual([])
  const s = createSimulation({ ...defaults, founderCount: 1, experiments: { ...BASE_EXPERIMENTS, ancestry: true } })
  s.creatures[0].energy = 0.00001
  s.creatures[0].genome.network.hiddenOutputWeights.fill(0)
  s.creatures[0].genome.network.outputBias.fill(0)
  stepSimulation(s, 1/30)
  const restored = decodeWorld(encodeWorld(s, 1, []), s.config).state
  expect(restored.analysis.relatives[0].died).toBe(1)
})

it('bounds family lookup after a mass die-off and distinguishes lost history from founders', () => {
  const s = createSimulation({ ...defaults, founderCount: 2002, maxPopulation: 2002,
    experiments: { ...BASE_EXPERIMENTS, ancestry: true } })
  for (const c of s.creatures) {
    c.energy = 0.00001
    c.genome.network.hiddenOutputWeights.fill(0)
    c.genome.network.outputBias.fill(0)
  }
  stepSimulation(s, 1/30)
  expect(s.deaths).toBe(2002)
  expect(s.creatureGrid.size).toBe(0)
  const records = s.analysis.relatives
  expect(records).toHaveLength(2000)
  expect(familyGraph(records, 0, true).nodes[0].record).toBeNull()
  expect(familyGraph(records, 2, false).nodes[0].record?.parents).toEqual([])
  expect(familyGraph(records, 2, true).limited).toBe(true)
})
