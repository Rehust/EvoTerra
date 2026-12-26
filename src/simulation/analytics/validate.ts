import type { SimulationState } from '../core/types.ts'
import { fingerprint } from './species.ts'
import { parentIds } from './ancestry.ts'

/** Validate cross-record relationships before replacing the active session. */
export function validateAnalysis(s: SimulationState) {
  const e = s.config.experiments!
  const a = s.analysis
  if (a.kills > a.attempts || a.kills + s.dehydrationDeaths > s.deaths ||
      (!e.predation && a.attempts) || a.sampledAt > s.tick ||
      (!e.species && a.groups.length) || (!e.ancestry && a.relatives.length) ||
      (!e.migration && (a.windows.length || a.crossings.some(Boolean)))) throw Error('Invalid analytics')
  const alive = new Map(s.creatures.map(c => [c.id, c]))
  const seen = new Set<number>()
  for (const r of a.relatives) {
    if (seen.has(r.id) || r.id >= s.nextCreatureId || r.born > s.tick ||
        new Set(r.parents).size !== r.parents.length || r.parents.some(p => p >= r.id) ||
        r.parents.length !== (r.id < s.config.founderCount ? 0 : e.paired ? 2 : 1) ||
        (r.died !== null && (r.died < r.born || r.died > s.tick)) ||
        (r.died === null) !== alive.has(r.id)) throw Error('Invalid family record')
    const c = alive.get(r.id)
    if (c && (c.generation !== r.generation ||
        r.parents.join() !== parentIds(c.parentId, c.secondParentId ?? null).join())) throw Error('Invalid parent links')
    seen.add(r.id)
  }
  if (a.relatives.length > alive.size + 2000) throw Error('Archive too large')
  const capacity = s.config.maxPopulation
  const total = a.groups.reduce((n, group) => n + group.count, a.overflow)
  if (total > capacity || (!e.species && (total || a.sampledAt)) ||
      (e.species && (a.sampledAt !== s.tick - s.tick % 150 ||
        (a.sampledAt === s.tick && total !== alive.size) ||
        (a.sampledAt === 0 && total !== s.config.founderCount)))) throw Error('Invalid sample population')
  // Members can move or die between samples. Only compare live totals on a sampling tick.
  if (e.species && a.sampledAt === s.tick) {
    const members = new Map<number, number>()
    for (const creature of s.creatures) {
      const id = creature.group ?? 0
      members.set(id, (members.get(id) ?? 0) + 1)
    }
    if ((members.get(0) ?? 0) !== a.overflow ||
        a.groups.some(g => (members.get(g.id) ?? 0) !== g.count)) throw Error('Invalid membership')
  }
  const sample = s.creatures[0] && fingerprint(s.creatures[0].genome, s.config)
  for (const [i,g] of a.groups.entries()) {
    if (g.root >= s.config.founderCount || g.history.at(-1) !== g.count ||
        g.history.some(n => n > capacity) || g.id !== i + 1 || g.first > g.last || g.last > a.sampledAt ||
        g.biomes.reduce((total, n) => total + n, 0) !== g.count ||
        (sample && (g.genes.length !== sample.genes.length || g.traits.length !== sample.traits.length))) {
      throw Error('Inconsistent genetic group')
    }
  }
  for (const c of s.creatures) {
    const paired = e.paired && c.parentId !== null
    if ((c.targetId != null && (c.targetId >= s.nextCreatureId || c.targetId === c.id)) ||
        (e.ancestry && !seen.has(c.id)) || (c.group ?? 0) > a.groups.length ||
        (!!c.stay !== e.migration) || (c.secondParentId !== undefined) !== paired ||
        (paired && (c.secondParentId! <= c.parentId! || c.secondParentId! >= c.id)) ||
        (s.config.hydration === true) !== (c.hydration !== undefined) ||
        !!s.config.hydration !== (c.lastOutputs.drink !== undefined) ||
        e.predation !== (c.lastOutputs.attack !== undefined) ||
        (!e.predation && (c.cooldown !== undefined || c.targetId !== undefined || c.lastAttack !== undefined))) {
      throw Error('Mismatched experiment state')
    }
    const input = c.lastInputs
    for (const v of [input.waterDirectionX, input.waterDirectionY, input.waterProximity, input.hydration]) {
      if ((v !== undefined) !== !!s.config.hydration) throw Error('Invalid water senses')
    }
    for (const v of [input.stress, input.departure]) {
      if ((v !== undefined) !== e.temperature) throw Error('Invalid temperature senses')
    }
    for (const v of [input.targetX, input.targetY, input.targetDefense, input.targetProximity]) {
      if ((v !== undefined) !== e.predation) throw Error('Invalid hunting senses')
    }
  }
}
