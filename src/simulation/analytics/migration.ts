import type { SimulationState } from '../core/types.ts'
import { biomeAt } from '../terrain/climate.ts'

export function trackMigration(s: SimulationState) {
  for (const c of s.creatures) {
    const biome = biomeAt(s.terrain, c.x, c.y)
    const stay = c.stay ??= { home: biome, pending: biome, ticks: 0 }
    if (stay.pending !== biome) {
      stay.pending = biome
      stay.ticks = 0
    }
    if (biome !== stay.home && ++stay.ticks >= 30) {
      s.analysis.crossings[stay.home * 6 + biome]++
      stay.home = biome
      stay.ticks = 0
    }
  }
  if (s.tick && s.tick % 150 === 0) {
    s.analysis.windows.push(s.analysis.crossings)
    if (s.analysis.windows.length > 120) s.analysis.windows.shift()
    s.analysis.crossings = Array(36).fill(0)
  }
}
