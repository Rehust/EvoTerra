import { Experiments } from '../components/Experiments.tsx'
import { ClimatePanel } from '../components/ClimatePanel.tsx'
import { AncestryPanel } from '../components/AncestryPanel.tsx'
import { SpeciesPanel } from '../components/SpeciesPanel.tsx'
import { HistoryPanel } from '../components/HistoryPanel.tsx'
import { useCallback, useEffect, useState } from 'react'
import { WorldViewport } from '../components/WorldViewport.tsx'
import { CreatureInspector } from '../components/inspector/CreatureInspector.tsx'
import { EvolutionPanel } from '../components/EvolutionPanel.tsx'
import { TerrainPanel } from '../components/terrain/TerrainPanel.tsx'
import {
  DEFAULT_OVERLAYS,
  describeTerrainCell,
  type OverlayOptions,
  type OverlayToggle,
} from '../rendering/terrainOverlay.ts'
import {
  FIXED_TIMESTEP_SECONDS,
  SPEED_MULTIPLIERS,
  type SpeedMultiplier,
} from '../simulation/core/config.ts'
import { useSimulationWorker } from './useSimulationWorker.ts'

const formatNumber = (value: number, digits = 0): string =>
  value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })

function App() {
  const {
    observations, family, requestFamily, history, notice, busy, checkpoint,
    status,
    error,
    stats,
    inspection,
    world,
    send,
    getSnapshot,
    getWorld,
    requestInspect,
    clearInspection,
  } = useSimulationWorker()

  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [overlays, setOverlays] = useState<OverlayOptions>(DEFAULT_OVERLAYS)
  const [picked, setPicked] = useState<{x: number; y: number} | null>(null)

  const [group, setGroup] = useState<number | null>(null)
  const [route, setRoute] = useState<number | null>(null)
  const running = status?.running ?? false
  const initialized = status !== null
  const workerState = error !== null ? 'error' : initialized ? 'ready' : 'starting'

  const handleSelect = useCallback(
    (creatureId: number | null): void => {
      setSelectedId(creatureId)
      if (creatureId === null) clearInspection()
      else requestInspect(creatureId)
    },
    [clearInspection, requestInspect],
  )

  const handlePick = useCallback(
    (creatureId: number | null, point: { x: number; y: number } | null): void => {
      handleSelect(creatureId)
      setPicked(creatureId === null ? point : null)
    },
    [handleSelect],
  )

  const handleToggleOverlay = useCallback((key: OverlayToggle): void => {
    setOverlays(current => {
      const field = key === 'temperature' || key === 'elevation' || key === 'moisture'
      return { ...current, ...(field ? { temperature: false, elevation: false, moisture: false } : {}),
        [key]: !current[key] }
    })
  }, [])

  const visionRange = inspection.status === 'found' ? inspection.details.traits.visionRange : null

  // Refresh inspected values at the statistics cadence, and ignore any late
  // response for a different selection because requestInspect replaced it.
  const statsTick = stats?.tick ?? null
  useEffect(() => {
    if (selectedId === null) return
    requestInspect(selectedId)
  }, [selectedId, statsTick, requestInspect])

  // A new run (INIT or RESET) invalidates any selected creature and picked cell.
  const runId = status?.runId ?? null
  useEffect(() => {
    setSelectedId(null)
    setGroup(null)
    setRoute(null)
    setPicked(null)
    clearInspection()
  }, [runId, clearInspection])

  const latest = picked && getSnapshot()
  const cell = picked && world && latest?.runId === world.runId
    ? describeTerrainCell(world.bounds, world.terrain, latest.food, picked.x, picked.y) : null
  const population = stats?.population ?? status?.population ?? 0
  const births = stats?.births ?? status?.births ?? 0
  const deaths = stats?.deaths ?? status?.deaths ?? 0
  const tick = stats?.tick ?? status?.tick ?? 0

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <svg className="brand__mark" viewBox="0 0 36 36" fill="none" aria-hidden="true">
            <path d="M5 28C5 10 21 17 29 4M7 32C15 20 31 26 31 8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <path d="M10 18l7 7m0-11 6 7m0-10 5 5" stroke="currentColor" strokeWidth="2" />
          </svg>
          <h1>EvoTerra</h1>
          <span className="brand__tag">Evolution observatory</span>
        </div>
        <div className="world-actions">
          <button className="button" disabled={!initialized || busy || running}
            onClick={() => send({ type: 'INIT', seed: ((status?.seed ?? 0) + 1) >>> 0, procedural: true, setup: status?.setup, hydration: status?.hydration, experiments: status?.experiments })}>
            New map
          </button>
          <button className="button" disabled={!initialized || busy || running}
            onClick={() => send({ type: 'INIT', seed: status?.seed ?? 0, setup: status?.setup, procedural: !world?.terrain.biomes })}>
            {world?.terrain.biomes ? 'Classic habitat' : 'Biome habitat'}
          </button>
          <button className="button" title="Replace the local checkpoint" disabled={!initialized || busy}
            onClick={() => checkpoint('save')}>Save</button>
          <button className="button" disabled={!initialized || busy || running}
            onClick={() => checkpoint('load')}>Load</button>
        </div>
        <p className={`worker-state worker-state--${workerState}`}>
          <span className="worker-state__dot" aria-hidden="true" />
          {workerState === 'error'
            ? 'Worker error'
            : initialized
              ? running
                ? 'Running'
                : 'Paused'
              : 'Starting worker'}
        </p>
      </header>

      {notice && <p className="notice" role="status">{notice}</p>}
      {error !== null ? (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      ) : null}

      <main className="workspace">
        <WorldViewport
          getSnapshot={getSnapshot}
          getWorld={getWorld}
          selectedId={selectedId}
          overlays={{ ...overlays, group, route, climate: status?.experiments }}
          visionRange={visionRange}
          onPick={handlePick}
        />
        <aside className="sidebar">
          {selectedId !== null && status?.experiments?.ancestry && (
            <AncestryPanel key={selectedId} selected={selectedId} graph={family} tick={tick}
              request={requestFamily} select={handleSelect} />
          )}
          {selectedId !== null && <CreatureInspector inspection={inspection} exportGenome={() =>
            send({ type: 'EXPORT_GENOME', creatureId: selectedId })} />}
          <EvolutionPanel stats={stats} />
          {status && world && <Experiments key={"setup-" + runId} terrain={world.terrain} status={status} send={send} busy={busy} />}
          {status?.experiments && <ClimatePanel settings={status.experiments} tick={tick}
            migration={stats?.migration} route={route} choose={setRoute} />}
          {stats?.classification && <SpeciesPanel key={"groups-" + runId} procedural={!!world?.terrain.biomes}
            data={stats.classification} selected={group} choose={setGroup} />}
          <TerrainPanel
            world={world}
            totalFood={stats?.totalFood ?? 0}
            picked={cell}
            climate={status?.experiments}
            tick={tick}
            overlays={overlays}
            onToggle={handleToggleOverlay}
          />
          <HistoryPanel key={"history-" + runId} samples={history} observations={observations}
            biomes={!!world?.terrain.biomes} groups={stats?.classification?.groups.length} seed={status?.seed ?? 0} />
        </aside>
      </main>

      <footer className="console">
        <div className="transport" role="group" aria-label="Simulation transport">
          <button
            type="button"
            className="button button--primary"
            onClick={() => send({ type: 'START' })}
            disabled={!initialized || running || busy}
          >
            Start
          </button>
          <button
            type="button"
            className="button"
            onClick={() => send({ type: 'PAUSE' })}
            disabled={!initialized || !running}
          >
            Pause
          </button>
          <button
            type="button"
            className="button"
            onClick={() => send({ type: 'RESET' })}
            disabled={!initialized || busy}
          >
            Reset
          </button>

          <button className="button" disabled={!initialized || running || busy}
            onClick={() => send({ type: 'STEP' })}>Step</button>
          <div className="speeds" role="group" aria-label="Simulation speed">
            {SPEED_MULTIPLIERS.map((multiplier: SpeedMultiplier) => {
              const selected = status?.speed === multiplier
              return (
                <button
                  key={multiplier}
                  type="button"
                  className="button button--speed"
                  aria-pressed={selected}
                  onClick={() => send({ type: 'SET_SPEED', speed: multiplier })}
                  disabled={!initialized || busy}
                >
                  {multiplier}×
                </button>
              )
            })}
          </div>
        </div>

        <dl className="readout" aria-label="Simulation status">
          <div>
            <dt>Tick</dt>
            <dd>{tick}</dd>
          </div>
          <div>
            <dt>Time</dt>
            <dd>{formatNumber((stats?.timeSeconds ?? 0), 1)} s</dd>
          </div>
          <div>
            <dt>Population</dt>
            <dd>{population}</dd>
          </div>
          <div>
            <dt>Births</dt>
            <dd>{births}</dd>
          </div>
          <div>
            <dt>Deaths</dt>
            <dd>{deaths}</dd>
          </div>
          <div>
            <dt>Avg energy</dt>
            <dd>{formatNumber(stats?.averageEnergy ?? 0, 1)}</dd>
          </div>
          <div>
            <dt>Food</dt>
            <dd>{formatNumber(stats?.totalFood ?? 0)}</dd>
          </div>
          <div>
            <dt>Seed</dt>
            <dd>{status !== null ? status.seed : '—'}</dd>
          </div>
          <div>
            <dt>Step</dt>
            <dd>{`1/${Math.round(1 / FIXED_TIMESTEP_SECONDS)} s`}</dd>
          </div>
        </dl>
      </footer>
    </div>
  )
}

export default App
