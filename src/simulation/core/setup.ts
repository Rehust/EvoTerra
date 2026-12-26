import { z } from 'zod'
import type { SimulationConfig } from './types.ts'

export const limits = {
  cols: [32, 112, 1], rows: [24, 84, 1], founders: [1, 400, 1], patches: [1, 800, 1],
  variation: [0, 1, 0.05], water: [0, 0.4, 0.01], mountain: [0.6, 1, 0.01],
  diversity: [0.5, 2, 0.1], climate: [0, 1.5, 0.1],
} as const

const bounded = (key: keyof typeof limits) => {
  const [min, max, step] = limits[key]
  const field = z.number().min(min).max(max)
  return step === 1 ? field.int() : field
}

export const setupSchema = z.object({
  cols: bounded('cols'), rows: bounded('rows'), founders: bounded('founders'), patches: bounded('patches'),
  variation: bounded('variation'), water: bounded('water'), mountain: bounded('mountain'),
  diversity: bounded('diversity'), climate: bounded('climate'),
}).strict()

export type WorldSetup = z.infer<typeof setupSchema>
export const standard: WorldSetup = {
  cols: 64, rows: 48, founders: 100, patches: 220, variation: 1,
  water: 0.19, mountain: 0.81, diversity: 1, climate: 1,
}

export function configure(base: SimulationConfig, options: WorldSetup): SimulationConfig {
  const setup = setupSchema.parse(options)
  const cell = base.terrain.cellSize
  return {
    ...base, setup, founderCount: setup.founders,
    world: { width: setup.cols * cell, height: setup.rows * cell },
    food: { ...base.food, patchCount: setup.patches },
  }
}
