import { decode } from '@msgpack/msgpack'

export function decodeSnapshot(buffer) {
  return decode(new Uint8Array(buffer))
}

export function mergeSnapshot(state, snap) {
  for (const org of snap.organisms || []) {
    const [id, x, y, angle, energyPct, hue, radius, tribeId, speciesId,
           generation, sentience, behaviorMode, complexity, limbCount, symmetry, diet,
           isApex] = org
    state.organisms.set(id, {
      id, x, y, angle, energyPct, hue, radius, tribeId, speciesId,
      generation: generation ?? 0,
      sentience: sentience ?? 0,
      behaviorMode: behaviorMode ?? 'neutral',
      complexity: complexity ?? 0,
      limbCount: limbCount ?? 0,
      symmetry: symmetry ?? 0.5,
      diet: diet ?? 0.3,
      isApex: !!isApex,
    })
  }
  for (const id of snap.dead_ids || []) {
    state.organisms.delete(id)
  }
  if (snap.food_patches && snap.food_patches.length > 0) {
    state.foodPatches = snap.food_patches
  }
  if (snap.signal_grid && snap.signal_grid.byteLength > 0) {
    state.signalGrid = new Float16Array(snap.signal_grid.buffer || snap.signal_grid)
  }
  state.stats = snap.stats
  state.climate = snap.climate
  state.tick = snap.tick
  if (snap.events && snap.events.length > 0) state.events = snap.events
  if (snap.species && snap.species.length > 0) state.species = snap.species
  if (snap.drift_history && snap.drift_history.length > 0) state.driftHistory = snap.drift_history
  return state
}

export function emptyState() {
  return {
    tick: 0,
    organisms: new Map(),
    foodPatches: [],
    signalGrid: null,
    stats: {},
    climate: {},
    events: [],
    species: [],
  }
}
