import type { Kernel, Unsubscribe } from '../types'

/**
 * Immutable view of a history at one point in time, shared by the framework adapters
 */
export interface HistorySnapshot<T> {
  /** Current state */
  readonly state: T
  /** Whether undo() would do something */
  readonly canUndo: boolean
  /** Whether redo() would do something */
  readonly canRedo: boolean
  /** Current position (-1 = before the first entry) */
  readonly position: number
  /** Number of entries */
  readonly length: number
}

/**
 * Create a reader that returns the same snapshot object until the history's state,
 * position or length changes (required by `useSyncExternalStore` and cheap for stores).
 * After the history is destroyed the last snapshot keeps being returned.
 */
export function createSnapshotReader<T>(history: Kernel<T>): () => HistorySnapshot<T> {
  let cached: HistorySnapshot<T> | null = null

  return () => {
    if (history.isDestroyed()) {
      if (cached) return cached
      throw new Error('Cannot read a destroyed history')
    }

    const state = history.getState()
    const position = history.getPosition()
    const length = history.getLength()
    if (
      cached &&
      cached.state === state &&
      cached.position === position &&
      cached.length === length
    ) {
      return cached
    }

    cached = {
      state,
      position,
      length,
      canUndo: history.canUndo(),
      canRedo: history.canRedo(),
    }
    return cached
  }
}

/**
 * Call `onChange` whenever the history's state changes, entries are dropped by the limit
 * (position and length change) or it is destroyed.
 * The returned function is safe to call more than once and after destroy().
 */
export function subscribeToHistory<T>(history: Kernel<T>, onChange: () => void): Unsubscribe {
  if (history.isDestroyed()) return () => {}

  const offs = [
    history.on('state-change', onChange),
    history.on('limit-reached', onChange),
    history.on('destroy', onChange),
  ]
  let active = true
  return () => {
    if (!active) return
    active = false
    // destroy() already dropped every handler
    if (!history.isDestroyed()) offs.forEach((off) => off())
  }
}
