import type { SimulationStats } from '../simulation/core/stats.ts'

const groups = ['Founders', 'Generation 1', 'Generation 2+']

export function EvolutionPanel({ stats }: { stats: SimulationStats | null }) {
  if (!stats) return <section className="evolution">Loading population…</section>
  const { population, generations, highestLivingGeneration, livingLineages } = stats
  const first = population ? generations[0] / population * 100 : 0
  const second = population ? (generations[0] + generations[1]) / population * 100 : 0
  const background = population
    ? `conic-gradient(var(--gen0) ${first}%, var(--gen1) 0 ${second}%, var(--gen2) 0)`
    : 'var(--border)'

  return (
    <section className="evolution" aria-label="Evolution">
      <h2>Living population</h2>
      <div className="cohorts">
        <div className="orbit" style={{ background }}>
          <strong>{population}</strong>
          <span>Alive</span>
        </div>
        <dl>
          {groups.map((name, index) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{generations[index]}</dd>
            </div>
          ))}
        </dl>
      </div>
      <dl className="ancestry">
        <div><dt>{stats.paired ? 'Primary lineages' : 'Living lineages'}</dt><dd>{livingLineages}</dd></div>
        <div><dt>Highest living gen.</dt><dd>{highestLivingGeneration ?? '—'}</dd></div>
      </dl>
      {stats.hunts && <p className="water-count">Kills / attacks <strong>{stats.hunts.kills} / {stats.hunts.attempts}</strong></p>}
      {(stats.hunts || stats.dehydrationDeaths !== undefined) && (
        <p className="water-count">Starvation deaths <strong>{stats.deaths - (stats.hunts?.kills ?? 0) - (stats.dehydrationDeaths ?? 0)}</strong></p>
      )}
      {stats.dehydrationDeaths !== undefined && (
        <p className="water-count">Deaths from dehydration <strong>{stats.dehydrationDeaths}</strong></p>
      )}
      {!population && <p>Population extinct. Reset to restore the founders.</p>}
    </section>
  )
}
