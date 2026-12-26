import type { SimulationState, CreatureState } from '../core/types.ts'
import { clearPath } from './predation.ts'
import { PAIR_RADIUS } from '../core/config.ts'
import { canReproduce, tryReproduce } from './reproduction.ts'

export function formPairs(s: SimulationState, parents: CreatureState[]) {
  const available = new Set(parents.filter(c => canReproduce(c, s)))
  for (const a of parents) {
    if (!available.has(a)) continue
    let partner: CreatureState | undefined
    let distance = PAIR_RADIUS
    for (const b of s.creatureGrid.queryRadius(a.x, a.y, PAIR_RADIUS)) {
      if (!available.has(b) || b === a || a.genome.topology !== b.genome.topology) continue
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (d > distance || (d === distance && partner && b.id > partner.id) || !clearPath(s, a, b)) continue
      partner = b
      distance = d
    }
    if (!partner) continue
    const [first, second] = a.id < partner.id ? [a, partner] : [partner, a]
    if (tryReproduce(s, first, second)) {
      available.delete(first)
      available.delete(second)
    }
  }
}
