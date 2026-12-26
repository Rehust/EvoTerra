import type { SimulationState } from '../core/types.ts'
import type { Relative } from './model.ts'

export function parentIds(primary: number | null, secondary: number | null) {
  return [...new Set([primary, secondary].filter((x): x is number => x !== null))]
}

// Reconcile once on ticks with births or deaths. Retain no entity references.
export function updateFamily(s: SimulationState) {
  const records = s.analysis.relatives
  const alive = new Set(s.creatures.map(c => c.id))
  const known = new Set<number>()
  for (const r of records) {
    if (r.died === null && !alive.has(r.id)) r.died = s.tick
    known.add(r.id)
  }
  for (const c of s.creatures) {
    if (!known.has(c.id)) records.push({
      id: c.id, parents: parentIds(c.parentId, c.secondParentId ?? null),
      generation: c.generation, born: s.tick, died: null,
    })
  }
  if (records.length > alive.size + 2000) {
    const dead = records.filter(r => r.died !== null)
      .sort((a, b) => a.died! - b.died! || a.id - b.id)
    const evict = new Set(dead.slice(0, -2000).map(r => r.id))
    s.analysis.relatives = records.filter(r => !evict.has(r.id))
  }
}

export function familyGraph(records: Relative[], focus: number, descendants: boolean) {
  const byId = new Map(records.map(r => [r.id, r]))
  const children = new Map<number, number[]>()
  for (const r of records) for (const parent of r.parents) {
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent)!.push(r.id)
  }
  const seen = new Set([focus])
  const nodes: { id: number; level: number; record: Relative | null; links: number[] }[] = []
  let layer = [focus]
  let truncated = false
  for (let level = 0; layer.length; level++) {
    const next: number[] = []
    for (const id of layer.sort((a,b) => a-b)) {
      const record = byId.get(id) ?? null
      const links = descendants ? children.get(id) ?? [] : record?.parents ?? []
      nodes.push({ id, level, record, links: links.slice(0, 64) })
      for (const child of links) {
        if (seen.has(child)) continue
        if (level >= 4 || seen.size >= 64) { truncated = true; continue }
        seen.add(child)
        next.push(child)
      }
    }
    layer = next
  }
  return { focus, descendants, nodes, truncated, limited: records.filter(r => r.died !== null).length >= 2000 }
}
