import { WorldSettings } from './WorldSettings.tsx'
import { standard } from '../simulation/core/setup.ts'
import { NEW_PAIR_OUTPUT_THRESHOLD, REPRODUCE_OUTPUT_THRESHOLD } from '../simulation/core/config.ts'
import { useState } from 'react'
import type { ClientCommand, SimulationStatus, TerrainSnapshot } from '../shared/messages.ts'
import { BASE_EXPERIMENTS, type Experiments, type ClimateEvent } from '../simulation/core/experiments.ts'

const switches = [
  ['temperature', 'Thermal stress'], ['predation', 'Hunting'], ['paired', 'Paired births'],
  ['species', 'Genetic groups'], ['ancestry', 'Family trees'], ['migration', 'Migration'],
] as const

export function Experiments({ status, terrain, send, busy }: {
  status: SimulationStatus; terrain: TerrainSnapshot; send: (command: ClientCommand) => void; busy: boolean
}) {
  const [draft, set] = useState<Experiments>(status.experiments ?? BASE_EXPERIMENTS)
  const [hydration, setHydration] = useState(status.hydration)
  const [seed, setSeed] = useState(String(status.seed))
  const [setup, setSetup] = useState(status.setup ?? standard)
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState('')
  const biome = !!terrain.biomes
  const hasWater = terrain.biomes?.includes(2)
  const active = status.experiments
  const count = switches.filter(([key]) => active?.[key]).length + Number(status.hydration)
    + Number(!!active?.events.length) + Number(!!active?.seasonTicks)
  const patch = (change: Partial<Experiments>) => set(current => ({ ...current, ...change }))
  const editEvent = (index: number, change: Partial<ClimateEvent>) =>
    patch({ events: draft.events.map((e, i) => i === index ? { ...e, ...change } : e) })
  const custom = (Object.keys(standard) as (keyof typeof standard)[]).some(k => setup[k] !== standard[k])
  const outside = draft.events.some(e => e.col >= setup.cols || e.row >= setup.rows)
  return (
    <details className="experiments">
      <summary>Experiments <span>{count ? `${count} active` : status.setup ? 'Custom' : 'Baseline'}</span></summary>
      <form onSubmit={async event => {
        event.preventDefault()
        if (status.running || busy || !seed.trim() || !Number.isSafeInteger(Number(seed))) return
        const file = (event.currentTarget.elements.namedItem('genome') as HTMLInputElement).files?.[0]
        if (reading || outside) return
        setFileError('')
        if (file && file.size > 64000) return setFileError('Choose a genome file under 64 KB.')
        setReading(true)
        try {
          const genome = file ? await file.text() : undefined
          send({ type: 'INIT', seed: Number(seed), procedural: biome, hydration, experiments: draft,
            setup: custom || file ? setup : undefined, genome })
        } catch {
          setFileError('Unable to read genome file.')
        } finally {
          setReading(false)
        }
      }}>
        <label>World seed<input type="number" required step={1} value={seed} min={0} max={4294967295}
          onChange={e => setSeed(e.target.value)} /></label>
        <WorldSettings value={setup} change={setSetup} biome={biome} />
        <div className="switches">
          <label><input type="checkbox" checked={hydration} disabled={!hasWater}
            onChange={e => setHydration(e.target.checked)} /> Hydration</label>
          {switches.map(([key, label]) => (
            <label key={key}><input type="checkbox" checked={draft[key]}
              disabled={!biome && (key === 'temperature' || key === 'migration')}
              onChange={e => patch(key === 'paired' && e.target.checked
                ? { paired: true, pairedThreshold: draft.pairedThreshold ?? NEW_PAIR_OUTPUT_THRESHOLD }
                : { [key]: e.target.checked })} /> {label}</label>
          ))}
          <label><input type="checkbox" disabled={!biome} checked={draft.seasonTicks > 0}
            onChange={e => patch({ seasonTicks: e.target.checked ? 1800 : 0 })} /> Seasons</label>
        </div>
        {!hasWater && <p>Switch to a biome habitat for water, climate and migration.</p>}
        {draft.paired && <>
          <label>Pair threshold<input type="number" required min={0} max={1} step={0.01}
            value={draft.pairedThreshold ?? REPRODUCE_OUTPUT_THRESHOLD}
            onChange={e => patch({ pairedThreshold: Number(e.target.value) })} /></label>
          <p>Both creatures must reach this neural output to mate. Lower values allow more pairs.</p>
        </>}
        {draft.species && <label>Group distance<input type="number" min={0} max={1} step={0.01}
          value={draft.threshold} onChange={e => patch({ threshold: Number(e.target.value) })} /></label>}
        {draft.seasonTicks > 0 && <label>Ticks per season<input type="number" min={1} max={1000000}
          value={draft.seasonTicks} onChange={e => patch({ seasonTicks: Math.max(1, Number(e.target.value)) })} /></label>}
        {draft.events.map((event, i) => (
          <fieldset key={i}>
            <legend>Region {i + 1}</legend>
            <label>Effect<select value={event.type} onChange={e =>
              editEvent(i, { type: e.target.value === 'cold' ? 'cold' : 'drought' })}>
              <option value="drought">Drought</option><option value="cold">Cold snap</option>
            </select></label>
            {event.type === 'cold' && !draft.temperature && <p>Enable thermal stress to affect survival.</p>}
            {([['start','Start tick',0,1e9], ['end','End tick',event.start + 1,1e9],
              ['col','Column',0,setup.cols - 1], ['row','Row',0,setup.rows - 1],
              ['radius','Radius in cells',1,512], ['magnitude','Intensity',0,1]] as const)
              .map(([key,label,min,max]) => <label key={key}>{label}
                <input type="number" required min={min} max={max} step={key === 'magnitude' ? 0.01 : 1}
                  value={event[key]} onChange={e => editEvent(i, { [key]: Number(e.target.value) })} />
              </label>)}
            <button className="button" type="button" onClick={() =>
              patch({ events: draft.events.filter((_, j) => i !== j) })}>Remove event</button>
          </fieldset>
        ))}
        {biome && <button className="button" type="button" disabled={draft.events.length >= 16}
          onClick={() => patch({ events: [...draft.events, { type: 'drought', start: 300, end: 1200,
            col: Math.floor(setup.cols / 2), row: Math.floor(setup.rows / 2), radius: 8, magnitude: 0.6 }] })}>
          + Regional event
        </button>}
        {outside && <p role="alert">Move the regional events inside the new map.</p>}
        <label className="genome-file">Import genome<input name="genome" type="file" accept=".json,application/json"
          onChange={() => setFileError('')} /></label>
        <p>Optional. Seeds founder #0 only. Match the source hydration, thermal stress and hunting settings.</p>
        {status.imported && <p>Reset retains your imported founder. For a new run, select its file again.</p>}
        {fileError && <p role="alert">{fileError}</p>}
        <p>{status.running ? 'Pause to apply changes.' : 'Replaces the current run. Save first to keep it.'}</p>
        <button className="button button--primary" disabled={status.running || busy || outside || reading}>Restart with settings</button>
      </form>
    </details>
  )
}
