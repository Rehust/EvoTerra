import type { Experiments } from '../core/experiments.ts'
import type { Terrain } from '../core/types.ts'

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter']
const offsets = [0, 0.1, 0, -0.1]
const growth = [1.25, 1, 0.85, 0.5]

export function seasonAt(tick: number, duration: number): number {
  if (!Number.isSafeInteger(tick) || tick < 0 || !Number.isSafeInteger(duration) || duration <= 0) {
    throw Error('Invalid season clock')
  }
  return Math.floor(tick / duration) % 4
}

export function climateAt(e: Experiments, tick: number, col: number, row: number) {
  const season = e.seasonTicks ? seasonAt(tick, e.seasonTicks) : null
  let offset = season === null ? 0 : offsets[season]
  let rate = season === null ? 1 : growth[season]
  for (const event of e.events) {
    if (tick < event.start || tick >= event.end ||
        (event.col - col) ** 2 + (event.row - row) ** 2 > event.radius ** 2) continue
    if (event.type === 'cold') offset -= event.magnitude
    else rate *= 1 - event.magnitude
  }
  return { offset, rate }
}

export function biomeAt(t: Terrain, x: number, y: number): number {
  return t.biomes?.[Math.floor(y / t.cellSize) * t.cols + Math.floor(x / t.cellSize)] ?? 0
}
