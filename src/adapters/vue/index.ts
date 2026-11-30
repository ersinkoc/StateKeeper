/**
 * Vue 3 adapter for StateKeeper
 * @packageDocumentation
 */

import { computed, getCurrentScope, onScopeDispose, shallowRef, type ComputedRef } from 'vue'
import type { EntryMetadata, Kernel } from '../../types'
import { createSnapshotReader, subscribeToHistory } from '../shared'

export type { HistorySnapshot } from '../shared'

/**
 * Value returned by {@link useHistory}
 */
export interface UseHistoryReturn<T> {
  /** Current state (replaced, never mutated, on every change) */
  state: ComputedRef<T>
  canUndo: ComputedRef<boolean>
  canRedo: ComputedRef<boolean>
  position: ComputedRef<number>
  length: ComputedRef<number>
  push: (state: T, metadata?: EntryMetadata) => void
  undo: () => T | null
  redo: () => T | null
  goTo: (position: number) => T | null
  clear: () => void
  /** Stop listening to the history (called automatically when the owning scope is disposed) */
  stop: () => void
}

/**
 * Reactive bindings for a history instance.
 *
 * Inside `setup()` (or any effect scope) the subscription is removed automatically when
 * the scope is disposed; elsewhere call `stop()` yourself.
 *
 * @param history - History instance
 * @returns Read-only computed refs plus bound actions
 */
export function useHistory<T>(history: Kernel<T>): UseHistoryReturn<T> {
  const read = createSnapshotReader(history)
  const snapshot = shallowRef(read())
  const stop = subscribeToHistory(history, () => {
    snapshot.value = read()
  })

  if (getCurrentScope()) {
    onScopeDispose(stop)
  }

  return {
    state: computed(() => snapshot.value.state),
    canUndo: computed(() => snapshot.value.canUndo),
    canRedo: computed(() => snapshot.value.canRedo),
    position: computed(() => snapshot.value.position),
    length: computed(() => snapshot.value.length),
    push: (state, metadata) => history.push(state, metadata),
    undo: () => history.undo(),
    redo: () => history.redo(),
    goTo: (position) => history.goTo(position),
    clear: () => history.clear(),
    stop,
  }
}
