import type { Genome, Traits } from '../core/types.ts'

export function crossScalars(a: readonly number[], b: readonly number[], draw: () => number) {
  if (a.length !== b.length) throw Error('Mismatched gene counts')
  return a.map((value, i) => draw() < 0.5 ? value : b[i])
}

export function crossover(a: Genome, b: Genome, draw: () => number): Genome {
  if (a.topology !== b.topology) throw Error('Mismatched layouts')
  const traits = { ...a.traits }
  const keys: (keyof Traits)[] = ['maxSpeed', 'bodySize', 'visionRange', 'metabolicEfficiency',
    'waterEfficiency', 'preferred', 'tolerance', 'strength', 'defense']
  for (const key of keys) {
    if (traits[key] !== undefined && draw() >= 0.5) traits[key] = b.traits[key]!
  }
  const cross = (key: keyof Genome['network']) => crossScalars(a.network[key], b.network[key], draw)
  return { topology: a.topology, traits, network: {
    inputHiddenWeights: cross('inputHiddenWeights'), hiddenBias: cross('hiddenBias'),
    hiddenOutputWeights: cross('hiddenOutputWeights'), outputBias: cross('outputBias'),
  } }
}
