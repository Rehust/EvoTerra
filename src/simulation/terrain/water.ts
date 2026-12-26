import type { Terrain } from '../core/types.ts'

/** Use the static biome grid as the water index. Include banks exactly at reach. */
export function nearestWater(terrain: Terrain, x: number, y: number, reach: number) {
  const { biomes, cellSize, cols, rows } = terrain
  if (!biomes) return null
  const left = Math.max(0, Math.ceil((x - reach) / cellSize) - 1)
  const top = Math.max(0, Math.ceil((y - reach) / cellSize) - 1)
  const right = Math.min(cols - 1, Math.floor((x + reach) / cellSize))
  const bottom = Math.min(rows - 1, Math.floor((y + reach) / cellSize))
  let best = reach * reach
  let result: { dx: number; dy: number; distance: number } | null = null
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) {
      if (biomes[row * cols + col] !== 2) continue
      const dx = Math.max(col * cellSize, Math.min(x, (col + 1) * cellSize)) - x
      const dy = Math.max(row * cellSize, Math.min(y, (row + 1) * cellSize)) - y
      const squared = dx * dx + dy * dy
      if (squared > best || (result && squared === best)) continue
      best = squared
      result = { dx, dy, distance: Math.sqrt(best) }
    }
  }
  return result
}
