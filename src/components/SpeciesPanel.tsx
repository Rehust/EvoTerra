import { useState } from 'react'
import type { SimulationStats } from '../simulation/core/stats.ts'
import { BIOMES } from '../simulation/terrain/generateTerrain.ts'

export function SpeciesPanel({ data, selected, choose, procedural }: {
  data: NonNullable<SimulationStats['classification']>
  selected: number | null; choose: (id: number | null) => void; procedural: boolean
}) {
  const [biome, setBiome] = useState(-1)
  const group = data.groups.find(g => g.id === selected)
  return (
    <section className="inspector lab">
      <h2>Genetic groups <small>Tick {data.sampledAt}</small></h2>
      <p>Grouped by inherited traits and network similarity. These are estimates.</p>
      {procedural && <label>Habitat<select value={biome} onChange={e => {
        setBiome(Number(e.target.value)); choose(null)
      }}>
        <option value={-1}>All habitats</option>
        {BIOMES.map((b,i) => <option key={i} value={i}>{b.name}</option>)}
      </select></label>}
      <div className="groups">
        {data.groups.filter(g => biome < 0 || g.biomes[biome]).map(g =>
          <button key={g.id} className="button" aria-pressed={selected === g.id}
            onClick={() => choose(selected === g.id ? null : g.id)}>
            G{g.id} · {biome < 0 ? g.count : g.biomes[biome]}
          </button>)}
      </div>
      <p>{data.overflow} unmatched · Select a group to outline survivors.</p>
      {group && <>
        <h3>G{group.id} · {group.count ? group.count + ' observed' : 'Unobserved'}</h3>
        <svg viewBox="0 0 280 45" role="img" aria-label={`Recent counts: ${group.history.join(', ')}`}>
          {group.history.map((count, i) => {
            const height = count * 42 / Math.max(1, ...group.history)
            return <rect key={i} x={i * 280 / group.history.length} y={44-height}
              width={Math.min(12,280 / group.history.length)} height={height} fill="var(--accent)" />
          })}
        </svg>
        <p>First / last tick {group.first} / {group.last} · Founder #{group.root}</p>
        {group.count > 0 && <>
          <p>Speed × {group.speeds[1].toFixed(2)} · range {group.speeds[0].toFixed(2)}–{group.speeds[2].toFixed(2)}</p>
          <p>Size × {group.sizes[1].toFixed(2)} · range {group.sizes[0].toFixed(2)}–{group.sizes[2].toFixed(2)}</p>
          <p>Mean distance {group.distance.toFixed(3)}</p>
          <p>{group.biomes.map((n,i) => n ? BIOMES[i].name + ' ' + n : '').filter(Boolean).join(' · ')}</p>
        </>}
      </>}
    </section>
  )
}
