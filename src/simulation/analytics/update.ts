import type { SimulationState } from '../core/types.ts'
import { classify } from './species.ts'
import { updateFamily } from './ancestry.ts'
import { trackMigration } from './migration.ts'

export function updateAnalysis(s: SimulationState, changed: boolean) {
  const e = s.config.experiments
  if (e?.ancestry && changed) updateFamily(s)
  if (e?.species && s.tick % 150 === 0) classify(s)
  if (e?.migration) trackMigration(s)
}
