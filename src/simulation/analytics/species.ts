import type { Genome, SimulationConfig, SimulationState } from '../core/types.ts'
import { biomeAt } from '../terrain/climate.ts'
import { WATER_EFFICIENCY } from '../core/config.ts'
import type { Group } from './model.ts'

export function meanDistance(a: readonly number[], b: readonly number[]): number {
  if (!a.length || a.length !== b.length) throw Error('Incompatible vectors')
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length
}

export function fingerprint(g: Genome, config: SimulationConfig) {
  const n = g.network
  const genes = [...n.inputHiddenWeights, ...n.hiddenBias, ...n.hiddenOutputWeights, ...n.outputBias]
    .map(v => (1 + v / config.network.weightLimit) / 2)
  const ranges = { ...config.traits, waterEfficiency: WATER_EFFICIENCY,
    preferred: { min: 0, max: 1 }, tolerance: { min: 0.05, max: 0.25 },
    strength: { min: 0, max: 1 }, defense: { min: 0, max: 1 } }
  const traits: number[] = []
  for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
    const value = g.traits[key]
    if (value === undefined) continue
    const { min, max } = ranges[key]
    traits.push(max === min ? 0 : (value - min) / (max - min))
  }
  return { traits, genes }
}

// Track min, running mean and max without retaining individual trait values.
function accumulate(summary: number[], value: number, count: number) {
  summary[0] = count === 1 ? value : Math.min(summary[0], value)
  summary[1] += (value - summary[1]) / count
  summary[2] = count === 1 ? value : Math.max(summary[2], value)
}

export function classify(s: SimulationState) {
  const { groups } = s.analysis
  s.analysis.overflow = 0
  s.analysis.sampledAt = s.tick
  for (const g of groups) {
    g.count = g.distance = 0
    g.biomes.fill(0)
    g.speeds.fill(0)
    g.sizes.fill(0)
  }
  for (const c of s.creatures) {
    const v = fingerprint(c.genome, s.config)
    let best = s.config.experiments!.threshold
    let match: Group | undefined
    for (const g of groups) {
      const d = (meanDistance(v.traits, g.traits) + meanDistance(v.genes, g.genes)) / 2
      if (d < best || (d === best && !match)) { match = g; best = d }
    }
    if (!match && groups.length < 64) {
      match = { ...v, id: groups.length + 1, first: s.tick, last: s.tick,
        root: c.lineageRootId, count: 0, biomes: Array(6).fill(0),
        speeds: [0,0,0], sizes: [0,0,0], distance: 0, history: [] }
      groups.push(match)
      best = 0
    }
    c.group = match?.id ?? 0
    if (!match) { s.analysis.overflow++; continue }
    match.last = s.tick
    match.biomes[biomeAt(s.terrain, c.x, c.y)]++
    match.count++
    accumulate(match.speeds, c.genome.traits.maxSpeed, match.count)
    accumulate(match.sizes, c.genome.traits.bodySize, match.count)
    match.distance += (best - match.distance) / match.count
  }
  for (const g of groups) {
    g.history.push(g.count)
    if (g.history.length > 120) g.history.shift()
  }
}
