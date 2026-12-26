import type { SimulationConfig, Genome, NetworkParameters, NeuralInputs, NeuralOutputs } from '../core/types.ts'

/**
 * Fixed per world. Layout ID minus one encodes hydration, temperature and predation.
 * Outputs 0-1 (movement) use tanh; outputs 2 onward (actions) use sigmoid.
 *
 * No ML framework, no training. Weights are inherited and mutated.
 */

export const NETWORK_TOPOLOGY_VERSION = 1
export const HYDRATION_TOPOLOGY = 2
export const INPUT_COUNT = 8
export const HIDDEN_COUNT = 12
export const OUTPUT_COUNT = 4
export const INPUT_HIDDEN_WEIGHT_COUNT = INPUT_COUNT * HIDDEN_COUNT
export const HIDDEN_OUTPUT_WEIGHT_COUNT = HIDDEN_COUNT * OUTPUT_COUNT

export function topologyFor(config: SimulationConfig) {
  return 1 + Number(!!config.hydration) + 2 * Number(!!config.experiments?.temperature)
    + 4 * Number(!!config.experiments?.predation)
}

const layouts = Array.from({ length: 8 }, (_, bits) => {
  const hydration = !!(bits & 1)
  const temperature = !!(bits & 2)
  const predation = !!(bits & 4)
  return {
    hydration, temperature, predation,
    inputs: INPUT_COUNT + 4 * Number(hydration) + 2 * Number(temperature) + 4 * Number(predation),
    outputs: OUTPUT_COUNT + Number(hydration) + Number(predation),
  }
})

export function layout(topology: number) {
  const shape = layouts[topology - 1]
  if (!shape) throw Error('Unsupported genome topology')
  return shape
}

export const ZERO_INPUTS: Readonly<NeuralInputs> = {
  foodDirectionX: 0,
  foodDirectionY: 0,
  foodProximity: 0,
  localFoodDensity: 0,
  nearbyCreatureDensity: 0,
  energyRatio: 0,
  boundaryPressureX: 0,
  boundaryPressureY: 0,
}

/** A network with zero weights and biases: movement 0, actions 0.5. */
export const NEUTRAL_OUTPUTS: Readonly<NeuralOutputs> = {
  moveX: 0,
  moveY: 0,
  eat: 0.5,
  reproduce: 0.5,
}

/**
 * Defensive input clamp to [-1, 1]. Non-finite values map to a deterministic
 * bound so a corrupted perception input can never produce NaN outputs.
 */
const clampUnit = (value: number): number => {
  if (!Number.isFinite(value)) return value === Number.POSITIVE_INFINITY ? 1 : -1
  return Math.min(1, Math.max(-1, value))
}
const sigmoid = (value: number): number => 1 / (1 + Math.exp(-value))

/** Shape-only check; cheap enough to run on every forward pass. */
export function assertNetworkShape(network: NetworkParameters, topology = NETWORK_TOPOLOGY_VERSION): void {
  const { inputs, outputs } = layout(topology)
  if (network.inputHiddenWeights.length !== inputs * HIDDEN_COUNT) {
    throw new Error(`Network inputHiddenWeights must have ${inputs * HIDDEN_COUNT} values`)
  }
  if (network.hiddenBias.length !== HIDDEN_COUNT) {
    throw new Error(`Network hiddenBias must have ${HIDDEN_COUNT} values`)
  }
  if (network.hiddenOutputWeights.length !== HIDDEN_COUNT * outputs) {
    throw new Error(`Network hiddenOutputWeights must have ${HIDDEN_COUNT * outputs} values`)
  }
  if (network.outputBias.length !== outputs) {
    throw new Error(`Network outputBias must have ${outputs} values`)
  }
}

export function assertGenomeFinite(genome: Genome): void {
  for (const [name, value] of Object.entries(genome.traits)) {
    if (!Number.isFinite(value)) throw new Error(`Genome trait ${name} must be finite, received ${value}`)
  }
  assertNetworkShape(genome.network, genome.topology)
  const scalars = [
    ...genome.network.inputHiddenWeights,
    ...genome.network.hiddenBias,
    ...genome.network.hiddenOutputWeights,
    ...genome.network.outputBias,
  ]
  for (const value of scalars) {
    if (!Number.isFinite(value)) {
      throw new Error(`Genome network contains a non-finite parameter: ${value}`)
    }
  }
}

/**
 * Deterministic forward pass. Inputs are clamped to [-1, 1] as a defensive
 * boundary; perception already normalizes them to their documented ranges.
 */
export function hiddenActivations(genome: Genome, inputs: NeuralInputs): number[] {
  assertNetworkShape(genome.network, genome.topology)
  const network = genome.network
  const clamped = [
    clampUnit(inputs.foodDirectionX),
    clampUnit(inputs.foodDirectionY),
    clampUnit(inputs.foodProximity),
    clampUnit(inputs.localFoodDensity),
    clampUnit(inputs.nearbyCreatureDensity),
    clampUnit(inputs.energyRatio),
    clampUnit(inputs.boundaryPressureX),
    clampUnit(inputs.boundaryPressureY),
  ]

  const shape = layout(genome.topology)
  if (shape.hydration) {
    clamped.push(clampUnit(inputs.hydration ?? 0), clampUnit(inputs.waterProximity ?? 0),
      clampUnit(inputs.waterDirectionX ?? 0), clampUnit(inputs.waterDirectionY ?? 0))
  }
  if (shape.temperature) clamped.push(clampUnit(inputs.departure ?? 0), clampUnit(inputs.stress ?? 0))
  if (shape.predation) clamped.push(clampUnit(inputs.targetX ?? 0), clampUnit(inputs.targetY ?? 0),
    clampUnit(inputs.targetProximity ?? 0), clampUnit(inputs.targetDefense ?? 0))
  const hidden = new Array<number>(HIDDEN_COUNT)
  for (let h = 0; h < HIDDEN_COUNT; h += 1) {
    let sum = network.hiddenBias[h]
    for (let i = 0; i < clamped.length; i += 1) {
      sum += clamped[i] * network.inputHiddenWeights[i * HIDDEN_COUNT + h]
    }
    hidden[h] = Math.tanh(sum)
  }

  return hidden
}

export function forward(genome: Genome, inputs: NeuralInputs): NeuralOutputs {
  const hidden = hiddenActivations(genome, inputs)
  const network = genome.network
  const shape = layout(genome.topology)
  const outputs = network.outputBias.length
  const raw = new Array<number>(outputs)
  for (let o = 0; o < outputs; o += 1) {
    let sum = network.outputBias[o]
    for (let h = 0; h < HIDDEN_COUNT; h += 1) {
      sum += hidden[h] * network.hiddenOutputWeights[h * outputs + o]
    }
    raw[o] = o < 2 ? Math.tanh(sum) : sigmoid(sum)
  }

  return {
    moveX: raw[0], moveY: raw[1], eat: raw[2], reproduce: raw[3],
    ...(shape.hydration ? { drink: raw[4] } : {}),
    ...(shape.predation ? { attack: raw[shape.outputs - 1] } : {}),
  }
}

/** Lightweight network summary for the inspector; never sent per snapshot. */
export interface NetworkSummary {
  readonly topology: string
  readonly inputCount: number
  readonly hiddenCount: number
  readonly outputCount: number
  readonly weightCount: number
  readonly biasCount: number
  readonly meanWeight: number
  readonly minWeight: number
  readonly maxWeight: number
  readonly meanBias: number
}

export function summarizeNetwork(network: NetworkParameters): NetworkSummary {
  const inputCount = network.inputHiddenWeights.length / HIDDEN_COUNT
  const outputCount = network.outputBias.length
  const weights = [...network.inputHiddenWeights, ...network.hiddenOutputWeights]
  const biases = [...network.hiddenBias, ...network.outputBias]
  const mean = (values: readonly number[]): number =>
    values.reduce((total, value) => total + value, 0) / values.length

  return {
    topology: `${inputCount}-${HIDDEN_COUNT}-${outputCount}`,
    inputCount,
    hiddenCount: HIDDEN_COUNT,
    outputCount,
    weightCount: weights.length,
    biasCount: biases.length,
    meanWeight: mean(weights),
    minWeight: Math.min(...weights),
    maxWeight: Math.max(...weights),
    meanBias: mean(biases),
  }
}
