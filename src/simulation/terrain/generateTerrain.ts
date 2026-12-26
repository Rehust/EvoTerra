import { createNoise2D } from 'simplex-noise'
import type { RandomSource } from '../core/random.ts'
import type { SimulationConfig, Terrain } from '../core/types.ts'

export const BIOMES = [
  { name: 'Grassland', color: 0x204738, food: 1, cost: 1 },
  { name: 'Forest', color: 0x10332e, food: 0.9, cost: 1.3 },
  { name: 'Freshwater', color: 0x15486d, food: 0, cost: 0 },
  { name: 'Mountain', color: 0x484859, food: 0.16, cost: 2 },
  { name: 'Desert', color: 0x795539, food: 0.12, cost: 1.45 },
  { name: 'Tundra', color: 0x466377, food: 0.3, cost: 1.2 },
] as const

export function habitatAt(terrain: Terrain, x: number, y: number) {
  const i = Math.floor(y / terrain.cellSize) * terrain.cols + Math.floor(x / terrain.cellSize)
  return BIOMES[terrain.biomes?.[i] ?? 0]
}

export function generateTerrain(config: SimulationConfig, random: RandomSource): Terrain {
  const { cellSize } = config.terrain
  const cols = Math.ceil(config.world.width / cellSize)
  const rows = Math.ceil(config.world.height / cellSize)
  const size = cols * rows
  const elevation = new Float32Array(size)
  const temperature = new Float32Array(size)
  const moisture = new Float32Array(size)
  const biomes = new Uint8Array(size)
  const passable = new Uint8Array(size)
  const scale = config.setup?.diversity ?? 1
  const climate = config.setup?.climate ?? 1
  const noise = createNoise2D(random.next)
  const river = random.next() * 100
  let previous = -1
  for (let y = 0; y < rows; y++) {
    const channel = Math.floor(cols * (0.5 + 0.21 * noise(river, y / 21)))
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x
      elevation[i] = 0.5 + 0.5 * noise(x * scale / 19, y * scale / 19)
      moisture[i] = 0.5 + 0.5 * noise(x * scale / 15 + 52, y * scale / 15)
      const local = 0.25 + 0.5 * y / rows + 0.25 * noise(x * scale / 22, y * scale / 22 + 83)
      temperature[i] = climate === 1 ? local : Math.max(0, Math.min(1, 0.5 + climate * (local - 0.5)))
      const riverCell = x === channel || (previous >= 0 &&
        x >= Math.min(previous, channel) && x <= Math.max(previous, channel))
      if (riverCell || elevation[i] < (config.setup?.water ?? 0.19)) biomes[i] = 2
      else if (elevation[i] > (config.setup?.mountain ?? 0.81)) biomes[i] = 3
      else if (temperature[i] < 0.32) biomes[i] = 5
      else if (temperature[i] > 0.53 && moisture[i] < 0.4) biomes[i] = 4
      else if (moisture[i] > 0.59) biomes[i] = 1
      passable[i] = Number(biomes[i] !== 2)
    }
    previous = channel
  }
  return { cellSize, cols, rows, passable, biomes, elevation, temperature, moisture }
}
