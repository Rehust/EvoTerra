import { climateAt } from '../../simulation/terrain/climate.ts'
import type { Experiments } from '../../simulation/core/experiments.ts'
import { BIOMES } from '../../simulation/terrain/generateTerrain.ts'
import { useMemo } from 'react'
import {
  countTerrainCells,
  type CellDescription,
  type OverlayOptions,
  type OverlayToggle,
} from '../../rendering/terrainOverlay.ts'
import type { WorldEvent } from '../../shared/messages.ts'

/**
 * Terrain panel: what the ground is made of, what a clicked cell contains, and
 * which derived overlays are on. All values are derived on the main thread from
 * the WORLD event and the latest snapshot; the worker is not involved.
 */

interface TerrainPanelProps {
  readonly tick: number
  readonly climate?: Experiments
  readonly world: WorldEvent | null
  readonly totalFood: number
  readonly picked: CellDescription | null
  readonly overlays: OverlayOptions
  readonly onToggle: (key: OverlayToggle) => void
}

const TOGGLES: ReadonlyArray<readonly [OverlayToggle, string]> = [
  ['grid', 'Grid'],
  ['temperature', 'Temperature'],
  ['elevation', 'Elevation'],
  ['moisture', 'Moisture'],
  ['senseRadii', 'Sense radii'],
  ['foodHeat', 'Food heat'],
]

const format = (value: number, digits = 0): string => value.toFixed(digits)

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="inspector__row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

export function TerrainPanel({ tick, climate, world, totalFood, picked, overlays, onToggle }: TerrainPanelProps) {
  const counts = useMemo(() => world && countTerrainCells(world.terrain), [world])
  const cells = useMemo(() => {
    const totals = BIOMES.map(() => 0)
    if (world?.terrain.biomes) for (const id of world.terrain.biomes) totals[id]++
    return totals
  }, [world])
  const base = picked && world ? world.terrain.temperature?.[picked.row * world.terrain.cols + picked.col] : undefined
  const offset = picked && climate ? climateAt(climate, tick, picked.col, picked.row).offset : 0
  const biome = picked && world ? world.terrain.biomes?.[picked.row * world.terrain.cols + picked.col] : undefined

  return (
    <section className="inspector terrain" aria-label="Terrain">
      <h2>Terrain</h2>

      {counts === null ? (
        <p className="inspector__placeholder">Loading terrain…</p>
      ) : (
        <>
          <div className="terrain__legend">
            {world?.terrain.biomes ? BIOMES.map((b, i) => (
              <span key={b.name} className="terrain__chip">
                <span className="terrain__swatch" style={{ background: '#' + b.color.toString(16).padStart(6, '0') }} />
                {b.name} {cells[i]}
              </span>
            )) : <>
              <span className="terrain__chip">
                <span className="terrain__swatch terrain__swatch--grass" aria-hidden="true" />
                Grass {format(counts.passable)} cells
              </span>
              <span className="terrain__chip">
                <span className="terrain__swatch terrain__swatch--rock" aria-hidden="true" />
                Rock {format(counts.rock)} cells
              </span>
            </>}
            <span className="terrain__chip">Food {format(totalFood)} units</span>
          </div>

          <h3>Cell</h3>
          {picked === null ? (
            <p className="inspector__placeholder">Click the ground to inspect a cell.</p>
          ) : (
            <dl className="inspector__grid">
              <Row label="Cell" value={`${picked.col}, ${picked.row}`} />
              <Row
                label="Surface"
                value={biome === undefined ? (picked.passable ? 'Grass' : 'Rock') :
                  BIOMES[biome].name + (picked.passable ? ' · ' + BIOMES[biome].cost + '× cost' : ' · blocked')}
              />
              {base !== undefined && <Row label="Temperature" value={Math.max(0, Math.min(1, base + offset)).toFixed(3)} />}
              {world?.terrain.elevation && world.terrain.moisture && <>
                <Row label="Elevation" value={world.terrain.elevation[picked.row * world.terrain.cols + picked.col].toFixed(3)} />
                <Row label="Moisture" value={world.terrain.moisture[picked.row * world.terrain.cols + picked.col].toFixed(3)} />
              </>}
              <Row label="Position" value={`${format(picked.x)}, ${format(picked.y)}`} />
              <Row
                label="Food nearby"
                value={`${format(picked.foodUnits, 1)} units · ${picked.foodPatches} patches`}
              />
            </dl>
          )}
        </>
      )}

      <h3>Overlays</h3>
      {overlays.temperature && world?.terrain.temperature && <p className="thermal-scale">Cold 0 · · · · · Warm 1</p>}
      {overlays.elevation && world?.terrain.elevation && <p className="thermal-scale elevation">Low 0 · · · · · High 1</p>}
      {overlays.moisture && world?.terrain.moisture && <p className="thermal-scale moisture">Dry 0 · · · · · Wet 1</p>}
      <div className="terrain__toggles" role="group" aria-label="Terrain overlays">
        {TOGGLES.filter(([key]) => !['temperature','elevation','moisture'].includes(key) || world?.terrain.temperature).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="button button--toggle"
            aria-pressed={overlays[key]}
            onClick={() => onToggle(key)}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}
