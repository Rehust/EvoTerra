import { z } from 'zod'

const id = z.number().int().nonnegative().safe()
const unit = z.number().min(0).max(1)
const vector = unit.array().max(384).min(1)
const family = z.object({
  id, parents: id.array().max(2), generation: id, born: id, died: id.nullable(),
}).strict()
const group = z.object({
  id, traits: vector, genes: vector, first: id, last: id, root: id,
  count: id, biomes: id.array().length(6), distance: unit,
  speeds: z.array(z.number().finite()).length(3),
  sizes: z.array(z.number().finite()).length(3),
  history: id.array().max(120),
}).strict()

export const analysisSchema = z.object({
  attempts: id, kills: id,
  relatives: family.array().max(10_000),
  groups: group.array().max(64), overflow: id, sampledAt: id,
  crossings: id.array().length(36),
  windows: id.array().length(36).array().max(120),
}).strict()

export type Analysis = z.infer<typeof analysisSchema>
export type Relative = z.infer<typeof family>
export type Group = z.infer<typeof group>
export function emptyAnalysis(): Analysis {
  return { attempts: 0, kills: 0, groups: [], relatives: [], overflow: 0,
    sampledAt: 0, crossings: Array(36).fill(0), windows: [] }
}
