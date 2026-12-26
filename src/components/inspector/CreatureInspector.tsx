import type { CreatureDetails } from '../../shared/messages.ts'
import type { InspectionState } from '../../app/useSimulationWorker.ts'

/**
 * Selected-creature inspector. Everything shown comes from the worker's
 * CREATURE_DETAILS payload: real traits, real latest inputs/outputs, and a
 * summary of the actual network parameters. No decorative values.
 */

const TRAIT_LABELS: Readonly<Record<keyof CreatureDetails['traits'], string>> = {
  preferred: 'Preferred climate', tolerance: 'Tolerance', strength: 'Attack strength', defense: 'Defense',
  waterEfficiency: 'Water efficiency ×',
  maxSpeed: 'Max speed ×',
  bodySize: 'Body size ×',
  visionRange: 'Vision (units)',
  metabolicEfficiency: 'Metabolic eff. ×',
}

const INPUT_FIELDS = [
  ['foodDirectionX', 'Food dir X'],
  ['foodDirectionY', 'Food dir Y'],
  ['foodProximity', 'Food proximity'],
  ['localFoodDensity', 'Local food'],
  ['nearbyCreatureDensity', 'Neighbors'],
  ['energyRatio', 'Energy'],
  ['boundaryPressureX', 'Edge push X'],
  ['boundaryPressureY', 'Edge push Y'],
  ['hydration', 'Hydration'],
  ['waterProximity', 'Water proximity'],
  ['waterDirectionX', 'Water dir X'],
  ['waterDirectionY', 'Water dir Y'],
  ['departure', 'Temperature gap'], ['stress', 'Stress'],
  ['targetX', 'Target X'], ['targetY', 'Target Y'],
  ['targetProximity', 'Target proximity'], ['targetDefense', 'Target defense'],
] as const satisfies ReadonlyArray<readonly [keyof CreatureDetails['inputs'], string]>

const OUTPUT_FIELDS = [
  ['moveX', 'Move X'],
  ['moveY', 'Move Y'],
  ['eat', 'Eat'],
  ['reproduce', 'Reproduce'],
  ['drink', 'Drink'], ['attack', 'Attack'],
] as const satisfies ReadonlyArray<readonly [keyof CreatureDetails['outputs'], string]>

const format = (value: number): string => (Math.round(value * 1000) / 1000).toString()

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="inspector__row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

export function CreatureInspector({ inspection, exportGenome }: { inspection: InspectionState; exportGenome: () => void }) {
  if (inspection.status === 'idle') {
    return (
      <section className="inspector" aria-label="Creature inspector">
        <h2>Inspector</h2>
        <p className="inspector__placeholder">Click a creature in the world to inspect it.</p>
      </section>
    )
  }

  if (inspection.status === 'loading') {
    return (
      <section className="inspector" aria-label="Creature inspector">
        <h2>Inspector</h2>
        <p className="inspector__placeholder">Loading creature #{inspection.creatureId}…</p>
      </section>
    )
  }

  if (inspection.status === 'gone') {
    return (
      <section className="inspector" aria-label="Creature inspector">
        <h2>Inspector</h2>
        <p className="inspector__placeholder inspector__placeholder--warning">
          Creature #{inspection.creatureId} is no longer alive.
        </p>
      </section>
    )
  }

  const details: CreatureDetails = inspection.details
  return (
    <section className="inspector" aria-label="Creature inspector">
      <h2>
        Creature #{details.creatureId}
        {!details.alive ? <span className="inspector__dead"> · not alive</span> : null}
      </h2>

      <dl className="ancestry">
        <div><dt>Root</dt><dd>#{details.lineageRootId}</dd></div>
        <div><dt>Parent</dt><dd>{details.parentId === null ? '—' : `#${details.parentId}`}</dd></div>
        <div><dt>Generation</dt><dd>{details.generation}</dd></div>
      </dl>
      <dl className="inspector__grid">
        <Row
          label="Energy"
          value={`${format(details.energy)} / ${format(details.maxEnergy)} (${Math.round(
            details.energyRatio * 100,
          )}%)`}
        />
        {details.parentId !== null && <Row label="Birth mode" value={details.secondParentId === undefined ? 'Asexual' : 'Paired'} />}
        {details.secondParentId !== undefined && <Row label="Second parent" value={'#' + details.secondParentId} />}
        {details.group !== undefined && <Row label="Genetic group" value={details.group ? 'G' + details.group : 'Unmatched'} />}
        {details.climate && <>
          <Row label="Local temperature" value={format(details.climate.local)} />
          <Row label="Comfort range" value={`${format(Math.max(0, details.traits.preferred! - details.traits.tolerance!))}–${format(Math.min(1, details.traits.preferred! + details.traits.tolerance!))}`} />
          <Row label="Thermal stress" value={format(details.climate.stress)} />
          <Row label="Extra energy / s" value={format(details.climate.extraCost)} />
        </>}
        {details.hunting && <>
          <Row label="Target" value={details.hunting.target === null ? 'None' : '#' + details.hunting.target} />
          <Row label="Attack cooldown" value={format(details.hunting.cooldown) + ' s'} />
          <Row label="Last attack" value={details.hunting.outcome} />
        </>}
        <Row label="Biome" value={details.biome} />
        <Row label="Age" value={`${format(details.ageSeconds)} s`} />
        <Row
          label="Repro. cooldown"
          value={details.reproductionCooldownSeconds <= 0 ? 'ready' : `${format(details.reproductionCooldownSeconds)} s`}
        />
        <Row label="Position" value={`${Math.round(details.x)}, ${Math.round(details.y)}`} />
      </dl>

      {details.water && (
        <section className="water-meter" aria-label="Hydration">
          <div>Hydration <strong>{(details.water.level * 100).toFixed(1)}%</strong></div>
          <meter aria-label="Water remaining" value={details.water.level} min={0} max={1} />
          <dl className="inspector__grid">
            <Row label="Water loss" value={`${(details.water.lossPerSecond * 100).toFixed(2)}% / s`} />
            <Row label="Shore" value={details.water.inReach ? 'In reach' : 'Out of reach'} />
            <Row label="Drink intent" value={details.water.wantsDrink ? 'Yes' : 'No'} />
          </dl>
        </section>
      )}

      <h3>Traits</h3>
      <dl className="inspector__grid">
        {(Object.keys(details.traits) as Array<keyof CreatureDetails['traits']>).map((trait) => (
          <Row key={trait} label={TRAIT_LABELS[trait]} value={format(details.traits[trait]!)} />
        ))}
      </dl>

      <button className="button export" onClick={exportGenome}>Export genome · JSON</button>
      <h3>Hidden layer</h3>
      {details.hidden ? <>
        <div className="activations" aria-label="Hidden activations">
          {details.hidden.map((v, i) => (
            <div key={i} title={'Neuron ' + (i+1) + ' · ' + v.toFixed(5)}>
              <span>H{i+1}</span>
              <i style={{ background: v < 0 ? '#ffb779' : 'var(--accent)',
                transform: 'scale(' + (0.2 + 0.8 * Math.abs(v)) + ')' }} />
              <strong>{v.toFixed(2)}</strong>
            </div>
          ))}
        </div>
        <p className="activation-key">Amber −1 · Mint +1 · Latest decision</p>
      </> : <p className="activation-key">Waiting for the first neural decision.</p>}
      <h3>Neural inputs</h3>
      <dl className="inspector__grid inspector__grid--narrow">
        {INPUT_FIELDS.map(([field, label]) => {
          const value = details.inputs[field]
          return value === undefined ? null : <Row key={field} label={label} value={format(value)} />
        })}
      </dl>

      <h3>Neural outputs</h3>
      <dl className="inspector__grid inspector__grid--narrow">
        {OUTPUT_FIELDS.map(([field, label]) => {
          const value = details.outputs[field]
          return value === undefined ? null : <Row key={field} label={label} value={format(value)} />
        })}
      </dl>

      <h3>Network</h3>
      <dl className="inspector__grid">
        <Row label="Topology" value={details.network.topology} />
        <Row
          label="Weights"
          value={`${details.network.weightCount} · mean ${format(details.network.meanWeight)} · [${format(
            details.network.minWeight,
          )}, ${format(details.network.maxWeight)}]`}
        />
        <Row label="Mean bias" value={format(details.network.meanBias)} />
      </dl>
    </section>
  )
}
