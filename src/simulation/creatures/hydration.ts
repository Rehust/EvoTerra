import { BANK_REACH, DRINK_PER_SECOND, DRINK_THRESHOLD, WATER_LOSS_PER_SECOND } from '../core/config.ts'
import type { CreatureState, Terrain } from '../core/types.ts'
import { nearestWater } from '../terrain/water.ts'

/** Both loss and intake are normalized amounts for one fixed step. */
export function waterAfter(current: number, loss: number, efficiency: number, intake: number): number {
  return Math.max(0, Math.min(1, current - loss / efficiency + intake))
}

export function waterSignals(terrain: Terrain, x: number, y: number, vision: number, hydration: number) {
  const shore = nearestWater(terrain, x, y, vision)
  return {
    hydration,
    waterProximity: shore ? 1 - shore.distance / vision : 0,
    waterDirectionX: shore?.distance ? shore.dx / shore.distance : 0,
    waterDirectionY: shore?.distance ? shore.dy / shore.distance : 0,
  }
}

export function canDrink(c: CreatureState, terrain: Terrain): boolean {
  return nearestWater(terrain, c.x, c.y, c.radius + BANK_REACH) !== null
}

export function updateWater(c: CreatureState, terrain: Terrain, dt: number): void {
  if (c.hydration === undefined) return
  const drinking = (c.lastOutputs.drink ?? 0) >= DRINK_THRESHOLD && canDrink(c, terrain)
  c.hydration = waterAfter(c.hydration, WATER_LOSS_PER_SECOND * dt,
    c.genome.traits.waterEfficiency!, drinking ? DRINK_PER_SECOND * dt : 0)
}
