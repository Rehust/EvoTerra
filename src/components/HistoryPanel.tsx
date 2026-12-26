import { useState } from 'react'
import { download } from '../app/download.ts'
import type { Observation } from '../app/useSimulationWorker.ts'
import { BIOMES } from '../simulation/terrain/generateTerrain.ts'
import type { Sample } from '../simulation/core/save.ts'

export function HistoryPanel({ samples, observations, seed, groups, biomes }: {
  samples: readonly Sample[]; observations: Observation[]; seed: number; groups?: number; biomes: boolean
}) {
  const [range, setRange] = useState(120)
  const [biome, setBiome] = useState(-1)
  const [group, setGroup] = useState(-1)
  const filtered = biome >= 0 || group >= 0
  const history = (filtered ? observations.map(({ tick, cohorts }) => {
    let population = 0
    let speed = 0
    for (const row of cohorts) {
      if ((biome >= 0 && biome !== row.biome) || (group >= 0 && group !== row.group)) continue
      population += row.population
      speed += row.speedSum
    }
    return { tick, population, meanSpeedTrait: speed / Math.max(1, population) }
  }) : samples).slice(-range)
  const exportCsv = () => {
    const rows = history.map(s => [seed, s.tick, biome < 0 ? 'all' : BIOMES[biome].name,
      group < 0 ? 'all' : group, s.population, s.population ? s.meanSpeedTrait : ''].join(','))
    download('evoterra-' + seed + '.csv',
      ['seed,tick,biome,group,population,mean_speed_trait', ...rows].join('\r\n'), 'text/csv')
  }
  const latest = history.at(-1)
  if (!latest) return null
  const start = history[0].tick
  const span = Math.max(1, latest.tick - start)
  return (
    <section className="history inspector" aria-label="Recent evolution">
      <h2>Recent evolution</h2>
      <div className="lab filters">
        <label>History window<select value={range} onChange={e => setRange(Number(e.target.value))}>
          {[15, 30, 60, 120].map(n => <option key={n} value={n}>Last {n} samples</option>)}
        </select></label>
        {biomes && <label>Biome filter<select value={biome} onChange={e => setBiome(Number(e.target.value))}>
          <option value={-1}>All biomes</option>
          {BIOMES.map((b,i) => <option key={i} value={i}>{b.name}</option>)}
        </select></label>}
        {groups !== undefined && <label>Group filter<select value={group} onChange={e => setGroup(Number(e.target.value))}>
          <option value={-1}>All groups</option><option value={0}>Unassigned</option>
          {Array.from({ length: groups }, (_,i) => <option key={i} value={i+1}>G{i+1}</option>)}
        </select></label>}
        {filtered && <small>Filtered samples start when the world is opened or loaded.</small>}
      </div>
      {(['population', 'meanSpeedTrait'] as const).map(key => {
        const values = history.map(point => point[key])
        const low = Math.min(...values)
        const range = Math.max(0.00001, Math.max(...values) - low)
        const points = history.map((point, i) =>
          `${(point.tick - start) * 280 / span},${36 - 32 * (values[i] - low) / range}`,
        )
        const population = key === 'population'
        return (
          <figure key={key}>
            <figcaption>
              {population ? 'Population' : 'Mean speed trait'}
              <strong>{population ? latest.population : latest.population ? latest.meanSpeedTrait.toFixed(3) + '×' : '—'}</strong>
            </figcaption>
            {history.length > 1 && (
              <svg viewBox="0 0 280 40" role="img" aria-label={`Range ${low.toFixed(3)} to ${Math.max(...values).toFixed(3)}`}>
                <polyline fill="none" stroke={population ? 'var(--accent)' : 'var(--gen1)'}
                  strokeWidth="2" points={points.join(' ')} />
              </svg>
            )}
          </figure>
        )
      })}
      <small>{history.length > 1 ? `Ticks ${start} – ${latest.tick}` : 'Start or step to trace changes.'}</small>
      <button className="button export" onClick={exportCsv}>Export statistics · CSV</button>
    </section>
  )
}
