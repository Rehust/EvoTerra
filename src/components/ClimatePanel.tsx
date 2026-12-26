import { SEASONS, seasonAt } from '../simulation/terrain/climate.ts'
import { BIOMES } from '../simulation/terrain/generateTerrain.ts'
import type { Experiments } from '../simulation/core/experiments.ts'

export function ClimatePanel({ settings, tick, migration, route, choose }: {
  settings: Experiments; tick: number; migration?: number[]; route: number | null
  choose: (route: number | null) => void
}) {
  const duration = settings.seasonTicks
  const peak = migration ? Math.max(1, ...migration) : 1
  if (!duration && !migration && !settings.events.length && !settings.temperature) return null
  return (
    <section className="inspector lab">
      <h2>{duration ? SEASONS[seasonAt(tick, duration)] : 'Environment'}
        {!!duration && <small>{duration - tick % duration} ticks left</small>}
      </h2>
      {!!duration && <progress aria-label="Season elapsed" max={duration} value={tick % duration} />}
      {settings.events.map((event, i) => (
        <p key={i}>{tick < event.start ? 'Upcoming' : tick < event.end ? 'Active' : 'Ended'}
          {' · '}{event.type} {Math.round(event.magnitude * 100)}% · ticks {event.start}–{event.end}
          {' · '}cell {event.col}, {event.row}</p>
      ))}
      {migration && <>
        <h3>Migration · {migration.reduce((a,b) => a + b, 0)} crossings</h3>
        <p>Origin ↓ · Destination → · Up to 120 windows of 150 ticks plus the current window.</p>
        <div className="matrix">
          <span />
          {BIOMES.map(b => <span key={b.name} title={b.name}>{b.name.slice(0,2)}</span>)}
          {BIOMES.map((b, i) => (
            <div key={b.name}>
              <span title={b.name}>{b.name.slice(0,2)}</span>
              {BIOMES.map((to,j) => {
                const key = i * 6 + j
                return <button key={key} disabled={i === j}
                  aria-label={`${b.name} to ${to.name}: ${migration[key]}`}
                  aria-pressed={route === key} onClick={() => choose(route === key ? null : key)}
                  style={{ background: `rgba(67, 184, 165, ${0.06 + 0.48 * migration[key] / peak})` }}>
                  {i === j ? '–' : migration[key]}
                </button>
              })}
            </div>
          ))}
        </div>
        {route !== null && <p>Gold · {BIOMES[Math.floor(route / 6)].name} → Blue · {BIOMES[route % 6].name} · {migration[route]} crossings</p>}
      </>}
    </section>
  )
}
