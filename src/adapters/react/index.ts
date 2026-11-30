/**
 * React adapter for StateKeeper (requires React 18+)
 * @packageDocumentation
 */

import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react'
import type { EntryMetadata, Kernel } from '../../types'
import { createSnapshotReader, subscribeToHistory, type HistorySnapshot } from '../shared'

export type { HistorySnapshot } from '../shared'

/**
 * One reader per history instance: it caches the snapshot object so
 * useSyncExternalStore receives the same reference until something changes.
 */
function useReader<T>(history: Kernel<T>): () => HistorySnapshot<T> {
  const readerRef = useRef<{ history: Kernel<T>; read: () => HistorySnapshot<T> } | null>(null)
  if (readerRef.current === null || readerRef.current.history !== history) {
    readerRef.current = { history, read: createSnapshotReader(history) }
  }
  return readerRef.current.read
}

/**
 * Value returned by {@link useHistory}
 */
export interface UseHistoryResult<T> extends HistorySnapshot<T> {
  push: (state: T, metadata?: EntryMetadata) => void
  undo: () => T | null
  redo: () => T | null
  goTo: (position: number) => T | null
  clear: () => void
}

/**
 * Subscribe a component to a history's current state.
 *
 * Uses `useSyncExternalStore`, so concurrent renders never tear and updates made between
 * render and subscription are not missed. Re-renders only when the state changes.
 *
 * @param history - History instance (keep it stable, e.g. create it outside the component
 *   or with `useState(() => createHistory(...))`)
 * @returns Current state
 */
export function useHistoryState<T>(history: Kernel<T>): T {
  const read = useReader(history)
  const subscribe = useCallback(
    (onChange: () => void) => subscribeToHistory(history, onChange),
    [history]
  )
  const getState = useCallback(() => read().state, [read])
  return useSyncExternalStore(subscribe, getState, getState)
}

/**
 * Subscribe a component to a history and get its state, undo/redo availability and
 * bound actions. Re-renders when the state, position or length changes.
 *
 * @param history - History instance
 * @returns Snapshot plus `push`, `undo`, `redo`, `goTo` and `clear`
 */
export function useHistory<T>(history: Kernel<T>): UseHistoryResult<T> {
  const read = useReader(history)

  const subscribe = useCallback(
    (onChange: () => void) => subscribeToHistory(history, onChange),
    [history]
  )
  const snapshot = useSyncExternalStore(subscribe, read, read)

  const actions = useMemo(
    () => ({
      push: (state: T, metadata?: EntryMetadata) => history.push(state, metadata),
      undo: () => history.undo(),
      redo: () => history.redo(),
      goTo: (position: number) => history.goTo(position),
      clear: () => history.clear(),
    }),
    [history]
  )

  return useMemo(() => ({ ...snapshot, ...actions }), [snapshot, actions])
}
