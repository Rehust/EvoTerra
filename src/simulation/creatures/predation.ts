import type { CreatureState, SimulationState } from '../core/types.ts'
import { isPassableAt } from '../terrain/terrain.ts'

export function preyGain(remaining: number, capacity: number, yieldRatio: number) {
  return Math.min(capacity, remaining * yieldRatio)
}

// Traverse every grid crossing along the sight line, including diagonal corners.
export function clearPath(s: SimulationState, a: CreatureState, b: CreatureState) {
  const size = s.terrain.cellSize
  const dx = b.x - a.x
  const dy = b.y - a.y
  let x = Math.floor(a.x / size)
  let y = Math.floor(a.y / size)
  const endX = Math.floor(b.x / size)
  const endY = Math.floor(b.y / size)
  const open = (col: number, row: number) => isPassableAt(s.terrain, col * size, row * size)
  while (x !== endX || y !== endY) {
    const tx = x === endX ? Infinity : ((x + Number(dx > 0)) * size - a.x) / dx
    const ty = y === endY ? Infinity : ((y + Number(dy > 0)) * size - a.y) / dy
    if (tx === ty && (!open(x + Math.sign(dx), y) || !open(x, y + Math.sign(dy)))) return false
    if (tx <= ty) x += Math.sign(dx)
    if (ty <= tx) y += Math.sign(dy)
    if (!open(x, y)) return false
  }
  return true
}

export function senseTarget(s: SimulationState, c: CreatureState) {
  const range = c.genome.traits.visionRange
  let target: CreatureState | undefined
  let distance = range
  for (const other of s.creatureGrid.queryRadius(c.x, c.y, range)) {
    if (other === c || !other.alive) continue
    const d = Math.hypot(other.x - c.x, other.y - c.y)
    if (d > distance || (d === distance && target && other.id > target.id)) continue
    if (!clearPath(s, c, other)) continue
    target = other
    distance = d
  }
  c.targetId = target?.id ?? null
  return {
    targetX: target && distance ? (target.x - c.x) / distance : 0,
    targetY: target && distance ? (target.y - c.y) / distance : 0,
    targetProximity: 1 - distance / range,
    targetDefense: target?.genome.traits.defense ?? 0,
  }
}

export function resolveAttacks(s: SimulationState, dt: number) {
  const living = new Map(s.creatures.map(c => [c.id, c]))
  for (const c of s.creatures) {
    c.cooldown = Math.max(0, (c.cooldown ?? 0) - dt)
    if (!c.alive || c.cooldown > 1e-9 || c.energy <= 2 || (c.lastOutputs.attack ?? 0) < 0.8) continue
    const victim = living.get(c.targetId ?? -1)
    if (!victim?.alive || victim === c ||
        Math.hypot(victim.x - c.x, victim.y - c.y) > c.radius + victim.radius + 2 ||
        !clearPath(s, c, victim)) continue
    c.energy -= 2
    c.cooldown = 1
    s.analysis.attempts++
    c.lastAttack = 'Defended'
    if (c.genome.traits.strength! <= victim.genome.traits.defense!) continue
    c.energy += preyGain(victim.energy, s.config.creature.maxEnergy - c.energy, 0.5)
    victim.alive = false
    c.lastAttack = 'Caught prey'
    s.analysis.kills++
  }
}
