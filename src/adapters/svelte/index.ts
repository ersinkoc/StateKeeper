/**
 * Svelte adapter for StateKeeper
 *
 * Implements the Svelte store contract directly, so it works with `$store` syntax in
 * Svelte 3, 4 and 5 without importing `svelte/store`.
 * @packageDocumentation
 */

import type { EntryMetadata, Kernel, Unsubscribe } from '../../types'
import { createSnapshotReader, subscribeToHistory, type HistorySnapshot } from '../shared'

export type { HistorySnapshot } from '../shared'

/**
 * Readable store of a history's snapshot plus bound actions
 */
export interface HistoryStore<T> {
  subscribe(run: (value: HistorySnapshot<T>) => void): Unsubscribe
  push: (state: T, metadata?: EntryMetadata) => void
  undo: () => T | null
  redo: () => T | null
  goTo: (position: number) => T | null
  clear: () => void
}

/**
 * Create a Svelte store for a history instance.
 * The history is only listened to while the store has subscribers.
 *
 * @param history - History instance
 * @returns Store usable as `$store` with `$store.state`, `$store.canUndo`, ...
 */
export function createHistoryStore<T>(history: Kernel<T>): HistoryStore<T> {
  const read = createSnapshotReader(history)
  const subscribers = new Set<{ run: (value: HistorySnapshot<T>) => void }>()
  let stop: Unsubscribe | null = null
  let last: HistorySnapshot<T> | null = null

  const notify = () => {
    const value = read()
    if (value === last) return
    last = value
    for (const subscriber of Array.from(subscribers)) {
      if (!subscribers.has(subscriber)) continue
      // A throwing subscriber must not keep the others on a stale value
      try {
        subscriber.run(value)
      } catch (error) {
        console.error('[StateKeeper] Error in a history store subscriber:', error)
      }
    }
  }

  return {
    subscribe(run) {
      const subscriber = { run }
      subscribers.add(subscriber)
      if (stop === null) {
        stop = subscribeToHistory(history, notify)
      }
      last = read()
      run(last)

      return () => {
        subscribers.delete(subscriber)
        if (subscribers.size === 0 && stop !== null) {
          stop()
          stop = null
        }
      }
    },
    push: (state, metadata) => history.push(state, metadata),
    undo: () => history.undo(),
    redo: () => history.redo(),
    goTo: (position) => history.goTo(position),
    clear: () => history.clear(),
  }
}
