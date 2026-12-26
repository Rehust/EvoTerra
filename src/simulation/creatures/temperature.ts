import type { SimulationState, CreatureState } from '../core/types.ts'
import { climateAt } from '../terrain/climate.ts'

export function thermalStress(local: number, preferred: number, tolerance: number): number {
  return Math.min(1, Math.max(0, Math.abs(local - preferred) - tolerance))
}

export function temperatureAt(s: SimulationState, c: CreatureState) {
  const t = s.terrain
  const col = Math.floor(c.x / t.cellSize)
  const row = Math.floor(c.y / t.cellSize)
  const { preferred, tolerance } = c.genome.traits
  if (!t.temperature || preferred === undefined || tolerance === undefined) return null
  const { offset } = climateAt(s.config.experiments!, s.tick, col, row)
  const local = Math.min(1, Math.max(0, t.temperature[row * t.cols + col] + offset))
  return { local, departure: local - preferred, stress: thermalStress(local, preferred, tolerance) }
}
