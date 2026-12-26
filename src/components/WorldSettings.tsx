import { limits, standard, type WorldSetup } from '../simulation/core/setup.ts'

const labels = {
  cols: 'Map columns', rows: 'Map rows', founders: 'Initial population', patches: 'Food patches',
  variation: 'Trait variation', water: 'Lake level', mountain: 'Mountain line',
  diversity: 'Terrain frequency', climate: 'Climate variation',
} as const

export function WorldSettings({ value, change, biome }: {
  value: WorldSetup; change: (value: WorldSetup) => void; biome: boolean
}) {
  return (
    <details className="world-settings">
      <summary>World settings <span>{value.cols} × {value.rows}</span></summary>
      <p>Each cell spans 16 units. The population can grow to 400.</p>
      {(Object.keys(labels) as (keyof WorldSetup)[]).map(key => {
        const [min,max,step] = limits[key]
        if (!biome && ['water', 'mountain', 'diversity', 'climate'].includes(key)) return null
        const slider = step !== 1
        return <label key={key}>{labels[key]}
          <input aria-label={labels[key]} type={slider ? 'range' : 'number'}
            min={min} max={max} step={step} required={!slider} value={!slider && value[key] === 0 ? '' : value[key]}
            onChange={event => change({ ...value, [key]: Number(event.target.value) })} />
          {slider && <output>{value[key].toFixed(2)}</output>}
        </label>
      })}
      <p>Trait variation controls how far founders can start from the midpoint of each physical trait.</p>
      {biome && <p>Higher lake levels flood more ground. Lower mountain lines create more peaks.
        Higher terrain frequency creates smaller patches of each biome.</p>}
      <button type="button" className="button" onClick={() => change(standard)}>Restore defaults</button>
    </details>
  )
}
