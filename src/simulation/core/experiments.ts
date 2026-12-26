import { z } from 'zod'

const integer = z.number().int().nonnegative().safe()
export const eventSchema = z.object({
  type: z.enum(['drought', 'cold']),
  start: integer, end: integer, col: integer, row: integer,
  radius: integer.min(1).max(512), magnitude: z.number().min(0).max(1),
}).strict().refine(e => e.start < e.end, 'Event must end after it starts')

export const experimentSchema = z.object({
  temperature: z.boolean(), predation: z.boolean(), paired: z.boolean(),
  species: z.boolean(), ancestry: z.boolean(), migration: z.boolean(),
  pairedThreshold: z.number().min(0).max(1).optional(),
  threshold: z.number().min(0).max(1),
  seasonTicks: integer.max(1_000_000),
  events: z.array(eventSchema).max(16),
}).strict()

export type Experiments = z.infer<typeof experimentSchema>
export type ClimateEvent = z.infer<typeof eventSchema>

export const BASE_EXPERIMENTS: Experiments = {
  temperature: false, predation: false, paired: false, species: false,
  ancestry: false, migration: false, threshold: 0.15, seasonTicks: 0, events: [],
}

export function enabled(e: Experiments) {
  return e.temperature || e.predation || e.paired || e.species || e.ancestry ||
    e.migration || e.seasonTicks > 0 || e.events.length > 0
}
