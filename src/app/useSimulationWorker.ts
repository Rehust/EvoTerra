import { download } from './download.ts'
import { worldStore } from '../persistence/worldStore.ts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_SEED } from '../simulation/core/config.ts'
import { isStaleSnapshot } from '../shared/snapshotOrder.ts'
import type {
  ClientCommand,
  FamilyGraph,
  CreatureDetails,
  SimulationStatus,
  SnapshotEvent,
  StatsEvent,
  WorldEvent,
  WorkerEvent,
} from '../shared/messages.ts'
import type { SimulationStats } from '../simulation/core/stats.ts'

/**
 * Owns the simulation worker's lifecycle and the newest accepted snapshot.
 *
 * React state is limited to small summaries, the selected-creature inspection
 * result, and error text. Per-creature and per-resource arrays stay in refs so
 * the 15 Hz snapshot stream never re-renders the app.
 */

export type InspectionState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading'; readonly creatureId: number }
  | { readonly status: 'found'; readonly details: CreatureDetails }
  | { readonly status: 'gone'; readonly creatureId: number }

export interface Observation { tick: number; cohorts: SimulationStats['cohorts'] }

export interface SimulationClient {
  readonly observations: Observation[]
  readonly family: FamilyGraph | null
  readonly requestFamily: (focus: number | null, descendants: boolean) => void
  readonly history: StatsEvent['history']
  readonly notice: string
  readonly busy: boolean
  readonly checkpoint: (action: 'save' | 'load') => void
  /** null until the worker reports that initialization completed. */
  readonly status: SimulationStatus | null
  readonly error: string | null
  readonly stats: SimulationStats | null
  readonly inspection: InspectionState
  /** Static world (bounds + terrain) for the current run. */
  readonly world: WorldEvent | null
  readonly send: (command: ClientCommand) => void
  /** Newest accepted snapshot; read by the renderer once per frame. */
  readonly getSnapshot: () => SnapshotEvent | null
  /** Newest static world (bounds + terrain); read by the renderer. */
  readonly getWorld: () => WorldEvent | null
  /** Requests full details for one creature; stale responses are ignored. */
  readonly requestInspect: (creatureId: number) => void
  readonly clearInspection: () => void
}

export function useSimulationWorker(): SimulationClient {
  const [family, setFamily] = useState<FamilyGraph | null>(null)
  const familyId = useRef(0)
  const [observations, setObservations] = useState<Observation[]>([])
  const [history, setHistory] = useState<StatsEvent['history']>([])
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<SimulationStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<SimulationStats | null>(null)
  const [inspection, setInspection] = useState<InspectionState>({ status: 'idle' })
  const [world, setWorld] = useState<WorldEvent | null>(null)

  const workerRef = useRef<Worker | null>(null)
  const snapshotRef = useRef<SnapshotEvent | null>(null)
  const worldRef = useRef<WorldEvent | null>(null)
  const pendingInspectRef = useRef<{ requestId: number; creatureId: number } | null>(null)
  const checkpointId = useRef(0)
  const requestCounterRef = useRef(0)

  const getSnapshot = useCallback((): SnapshotEvent | null => snapshotRef.current, [])
  const getWorld = useCallback((): WorldEvent | null => worldRef.current, [])

  const acceptSnapshot = useCallback((snapshot: SnapshotEvent) => {
    if (isStaleSnapshot(snapshot, snapshotRef.current)) return
    snapshotRef.current = snapshot
  }, [])

  useEffect(() => {
    let worker: Worker
    try {
      worker = new Worker(new URL('../workers/simulation.worker.ts', import.meta.url), {
        type: 'module',
        name: 'evoterra-simulation',
      })
    } catch (error) {
      setError(
        `The simulation worker could not start: ${error instanceof Error ? error.message : String(error)}`,
      )
      return
    }

    workerRef.current = worker

    const onMessage = (event: MessageEvent<WorkerEvent>): void => {
      const message = event.data
      if ((message.type === 'SAVED' || message.type === 'LOADED' || message.type === 'SAVE_ERROR')
        && message.requestId !== checkpointId.current) return
      switch (message.type) {
        case 'GENOME':
          download('evoterra-genome-' + message.creatureId + '.json', message.data, 'application/json')
          return
        case 'SAVED':
          void worldStore(message.data)
            .then(() => setNotice('Saved in this browser.'))
            .catch(() => setNotice('Save failed. Check browser storage permissions and space.'))
            .finally(() => setBusy(false))
          return
        case 'SAVE_ERROR':
          setNotice(message.message)
          setBusy(false)
          return
        case 'LOADED':
          setError(null)
          setNotice('Loaded. Press Start to resume.')
          setBusy(false)
          return
        case 'READY':
          setError(null)
          setNotice('')
          setStatus(message.status)
          return
        case 'STATUS':
          setStatus(message.status)
          return
        case 'FAMILY_RESULT':
          if (message.requestId === familyId.current && message.runId === worldRef.current?.runId) {
            setFamily(message.graph)
          }
          return
        case 'WORLD':
          if (worldRef.current === null || message.runId >= worldRef.current.runId) {
            setFamily(null)
            worldRef.current = message
            setObservations([])
            setWorld(message)
          }
          return
        case 'SNAPSHOT':
          acceptSnapshot(message)
          return
        case 'STATS': {
          const statsEvent: StatsEvent = message
          setStats(statsEvent.stats)
          setHistory(statsEvent.history)
          const { tick, cohorts } = statsEvent.stats
          setObservations(rows => [...rows.filter(r => r.tick !== tick).slice(-119), { tick, cohorts }])
          return
        }
        case 'CREATURE_DETAILS': {
          const pending = pendingInspectRef.current
          if (pending === null || pending.requestId !== message.requestId) return
          pendingInspectRef.current = null
          setInspection(
            message.details === null
              ? { status: 'gone', creatureId: pending.creatureId }
              : { status: 'found', details: message.details },
          )
          return
        }
        case 'ERROR':
          setBusy(false)
          setError(`Simulation error: ${message.message}`)
          return
        default:
          setError(`Simulation worker sent an unknown message: ${JSON.stringify(message)}`)
      }
    }

    const onError = (event: ErrorEvent): void => {
      setBusy(false)
      setError(`Simulation worker failed: ${event.message || 'no details available'}`)
    }

    const onMessageError = (): void => {
      setBusy(false)
      setError('Simulation worker sent a message the page could not read.')
    }

    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
    worker.addEventListener('messageerror', onMessageError)

    const initCommand: ClientCommand = { type: 'INIT', seed: DEFAULT_SEED }
    worker.postMessage(initCommand)

    return () => {
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      worker.removeEventListener('messageerror', onMessageError)
      worker.terminate()
      workerRef.current = null
      snapshotRef.current = null
      worldRef.current = null
      setWorld(null)
      pendingInspectRef.current = null
    }
  }, [acceptSnapshot])

  const send = useCallback((command: ClientCommand): void => {
    workerRef.current?.postMessage(command)
  }, [])

  const requestFamily = useCallback((focus: number | null, descendants: boolean) => {
    const requestId = ++familyId.current
    if (focus === null) { setFamily(null); return }
    if (worldRef.current) send({ type: 'FAMILY', requestId, runId: worldRef.current.runId, focus, descendants })
  }, [send])

  const checkpoint = (action: 'save' | 'load') => {
    if (busy) return
    const requestId = ++checkpointId.current
    setBusy(true)
    if (action === 'save') {
      setNotice('Saving…')
      send({ type: 'SAVE', requestId })
      return
    }
    setNotice('Loading…')
    void worldStore().then(data => {
      if (data === undefined) {
        setBusy(false)
        setNotice('No world saved in this browser yet.')
      } else {
        send({ type: 'LOAD', requestId, data })
      }
    }).catch(() => {
      setBusy(false)
      setNotice('Load failed. Check browser storage access.')
    })
  }

  const requestInspect = useCallback(
    (creatureId: number): void => {
      requestCounterRef.current += 1
      const requestId = requestCounterRef.current
      pendingInspectRef.current = { requestId, creatureId }
      // Keep showing the last known details during a cadence refresh instead of
      // flashing the loading placeholder on every statistics tick.
      setInspection((current) =>
        current.status === 'found' && current.details.creatureId === creatureId
          ? current
          : { status: 'loading', creatureId },
      )
      workerRef.current?.postMessage({ type: 'INSPECT_CREATURE', creatureId, requestId })
    },
    [],
  )

  const clearInspection = useCallback((): void => {
    pendingInspectRef.current = null
    setInspection({ status: 'idle' })
  }, [])

  return {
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
  }
}
