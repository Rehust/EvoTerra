import type { WorldSetup } from '../simulation/core/setup.ts'
import type { Experiments } from '../simulation/core/experiments.ts'
import type { familyGraph } from '../simulation/analytics/ancestry.ts'
import type { Sample } from '../simulation/core/save.ts'
import type { SpeedMultiplier } from '../simulation/core/config.ts'
import type { SimulationStats } from '../simulation/core/stats.ts'
import type {
  NeuralInputs,
  NeuralOutputs,
  Traits,
  WorldBounds,
} from '../simulation/core/types.ts'
import type { NetworkSummary } from '../simulation/neural/network.ts'
import type { SnapshotIdentity } from './snapshotOrder.ts'

export type FamilyGraph = ReturnType<typeof familyGraph>

/**
 * Typed contract between the main thread and the simulation worker.
 * Commands travel main -> worker; worker events travel worker -> main.
 * There is exactly one definition of each shape, shared by both sides.
 */

export type ClientCommand =
  | { readonly type: 'INIT'; readonly setup?: WorldSetup; readonly genome?: string; readonly seed: number; readonly procedural?: boolean; readonly hydration?: boolean; readonly experiments?: Experiments }
  | { type: 'EXPORT_GENOME'; creatureId: number }
  | { type: 'FAMILY'; runId: number; requestId: number; focus: number; descendants: boolean }
  | { readonly type: 'STEP' }
  | { readonly type: 'SAVE'; readonly requestId: number }
  | { readonly type: 'LOAD'; readonly requestId: number; readonly data: string }
  | { readonly type: 'START' }
  | { readonly type: 'PAUSE' }
  | { readonly type: 'RESET' }
  | { readonly type: 'SET_SPEED'; readonly speed: SpeedMultiplier }
  | { readonly type: 'INSPECT_CREATURE'; readonly creatureId: number; readonly requestId: number }

/** Static terrain. Sent once per run, never per snapshot. */
export interface TerrainSnapshot {
  readonly cellSize: number
  readonly cols: number
  readonly rows: number
  readonly biomes?: Uint8Array
  readonly elevation?: Float32Array
  readonly moisture?: Float32Array
  readonly temperature?: Float32Array
  readonly passable: Uint8Array
}

/** Compact per-creature render data; no genome or neural arrays. */
export interface CreatureSnapshot {
  readonly group?: number
  readonly attacking?: boolean
  readonly id: number
  readonly x: number
  readonly y: number
  readonly radius: number
  readonly hue: number
  readonly energyRatio: number
}

/** Compact per-resource render data. */
export interface FoodSnapshot {
  readonly id: number
  readonly x: number
  readonly y: number
  /** Remaining amount / capacity, 0..1. */
  readonly amountRatio: number
}

/** Worker-owned transport/summary state the UI may display. */
export interface SimulationStatus {
  readonly setup?: WorldSetup
  readonly imported?: boolean
  readonly experiments?: Experiments
  readonly hydration: boolean
  readonly running: boolean
  readonly speed: SpeedMultiplier
  readonly seed: number
  readonly tick: number
  readonly runId: number
  readonly population: number
  readonly births: number
  readonly deaths: number
}

export interface ReadyEvent {
  readonly type: 'READY'
  readonly status: SimulationStatus
}

export interface StatusEvent {
  readonly type: 'STATUS'
  readonly status: SimulationStatus
}

/** Static world payload: bounds + terrain, emitted on INIT and RESET. */
export interface WorldEvent {
  readonly type: 'WORLD'
  readonly runId: number
  readonly bounds: WorldBounds
  readonly terrain: TerrainSnapshot
}

export interface SnapshotEvent extends SnapshotIdentity {
  readonly type: 'SNAPSHOT'
  readonly tick: number
  readonly bounds: WorldBounds
  readonly creatures: readonly CreatureSnapshot[]
  readonly food: readonly FoodSnapshot[]
}

export interface StatsEvent {
  readonly type: 'STATS'
  readonly stats: SimulationStats
  readonly history: readonly Sample[]
}

/** Full selected-creature details, returned only on request. */
export interface CreatureDetails {
  readonly biome: string
  readonly hidden?: number[]
  readonly secondParentId?: number
  readonly group?: number
  readonly climate?: { local: number; stress: number; extraCost: number }
  readonly hunting?: { target: number | null; cooldown: number; outcome: string }
  readonly water?: {
    readonly level: number
    readonly lossPerSecond: number
    readonly inReach: boolean
    readonly wantsDrink: boolean
  }
  readonly creatureId: number
  readonly alive: boolean
  readonly parentId: number | null
  readonly lineageRootId: number
  readonly generation: number
  readonly x: number
  readonly y: number
  readonly energy: number
  readonly maxEnergy: number
  readonly energyRatio: number
  readonly ageSeconds: number
  readonly reproductionCooldownSeconds: number
  readonly traits: Traits
  readonly inputs: NeuralInputs
  readonly outputs: NeuralOutputs
  readonly network: NetworkSummary
}

/** `details` is null when the creature is dead or was never in this run. */
export interface CreatureDetailsEvent {
  readonly type: 'CREATURE_DETAILS'
  readonly requestId: number
  readonly details: CreatureDetails | null
}

export interface WorkerErrorEvent {
  readonly type: 'ERROR'
  readonly message: string
}

export type WorkerEvent =
  | { type: 'GENOME'; creatureId: number; data: string }
  | { type: 'FAMILY_RESULT'; runId: number; requestId: number; graph: FamilyGraph }
  | { readonly type: 'SAVED'; readonly requestId: number; readonly data: string }
  | { readonly type: 'LOADED'; readonly requestId: number }
  | { readonly type: 'SAVE_ERROR'; readonly requestId: number; readonly message: string }
  | ReadyEvent
  | StatusEvent
  | WorldEvent
  | SnapshotEvent
  | StatsEvent
  | CreatureDetailsEvent
  | WorkerErrorEvent
