import type {
  Kernel,
  KernelOptions,
  CreateHistoryOptions,
  Plugin,
  PluginInfo,
  Strategy,
  HistoryStack,
  HistoryEntry,
  EntryMetadata,
  EventType,
  EventHandler,
  KernelEvent,
  KernelEventOf,
  Unsubscribe,
  StrategyName,
} from '../types'
import { EventBus } from './event-bus'
import { PluginRegistry } from './plugin-registry'
import { HistoryStackManager } from './history-stack'
import { SnapshotStrategy, createSnapshotStrategy } from '../strategies/snapshot'
import { createCommandStrategy } from '../strategies/command'
import { createPatchStrategy } from '../strategies/patch'

/**
 * StateKeeper Kernel - Core history manager
 */
export class StateKeeperKernel<T, S extends Strategy<T> = Strategy<T>> implements Kernel<T, S> {
  private state: T
  private initialState: T
  /** State at position -1: the initial state, advanced past entries dropped by the limit */
  private baseState: T
  /** True after setState(): the current state is not the one recorded at the position */
  private detached = false
  private historyStack: HistoryStackManager<T>
  private strategy: Strategy<T>
  private eventBus: EventBus<T>
  private pluginRegistry: PluginRegistry<T>
  private options: KernelOptions<T>
  private destroyed = false
  /** Events waiting to be delivered; see dispatch() */
  private eventQueue: KernelEvent<T>[] = []
  private dispatching = false

  constructor(strategy: S, options: KernelOptions<T>) {
    this.initialState = options.initialState
    this.state = options.initialState
    this.baseState = options.initialState
    this.strategy = strategy
    this.options = options

    // Initialize components
    this.eventBus = new EventBus<T>()
    this.historyStack = new HistoryStackManager<T>(options.limit)
    this.pluginRegistry = new PluginRegistry<T>(this)

    // Register plugins
    if (options.plugins) {
      options.plugins.forEach((plugin) => {
        this.register(plugin)
      })
    }
  }

  // ============================================================================
  // State Management
  // ============================================================================

  getState(): T {
    this.checkDestroyed()
    return this.state
  }

  setState(state: T): void {
    this.checkDestroyed()
    const prevState = this.state
    this.state = state
    this.detached = true

    this.dispatch({
      type: 'state-change',
      state,
      prevState,
      source: 'set',
      timestamp: Date.now(),
    })

    this.pluginRegistry.executeOnStateChange(state, prevState)
  }

  getInitialState(): T {
    return this.initialState
  }

  // ============================================================================
  // History Operations
  // ============================================================================

  push(state: T, metadata?: EntryMetadata): void {
    this.checkDestroyed()

    const prevState = this.state

    // Execute beforePush hooks
    const modifiedState = this.pluginRegistry.executeBeforePush(state, prevState)
    if (modifiedState === false) {
      return // Cancelled by plugin
    }

    // Create history entry. After setState() the current state is not part of the
    // recorded history. Strategies that replay entries (patch, command) must record the
    // entry against the recorded state so that redo reproduces exactly the pushed state;
    // a command executed on the detached state is then recorded as a snapshot entry.
    const recordedPrev =
      this.detached && this.strategy.name !== 'snapshot'
        ? this.stateAt(this.historyStack.getPosition())
        : prevState
    const entry = this.strategy.createEntry(modifiedState, recordedPrev, metadata)

    // Push to stack
    const droppedEntry = this.historyStack.push(entry)
    if (droppedEntry) {
      this.rebase([droppedEntry])
    }

    // Update current state
    this.state = modifiedState
    this.detached = false

    const timestamp = Date.now()
    const events: KernelEvent<T>[] = [
      { type: 'push', entry, state: modifiedState, prevState, timestamp },
      { type: 'state-change', state: modifiedState, prevState, source: 'push', timestamp },
    ]
    if (droppedEntry) {
      events.push({
        type: 'limit-reached',
        limit: this.historyStack.getLimit(),
        droppedEntry,
        timestamp,
      })
    }
    this.dispatch(...events)

    // Execute afterPush hooks
    this.pluginRegistry.executeAfterPush(entry)

    // Execute onStateChange hooks
    this.pluginRegistry.executeOnStateChange(modifiedState, prevState)
  }

  undo(): T | null {
    this.checkDestroyed()

    if (!this.canUndo()) {
      return null
    }

    const entry = this.historyStack.getCurrent()!
    const prevState = this.state

    // Execute beforeUndo hooks
    if (!this.pluginRegistry.executeBeforeUndo(entry)) {
      return null // Cancelled by plugin
    }

    // Compute the target state first so a failing strategy leaves history untouched
    const newState = this.stateAt(this.historyStack.getPosition() - 1)
    this.historyStack.undo()
    this.state = newState
    this.detached = false

    const timestamp = Date.now()
    this.dispatch(
      {
        type: 'undo',
        entry,
        state: newState,
        prevState,
        position: this.historyStack.getPosition(),
        timestamp,
      },
      { type: 'state-change', state: newState, prevState, source: 'undo', timestamp }
    )

    // Execute afterUndo hooks
    this.pluginRegistry.executeAfterUndo(newState, entry)

    // Execute onStateChange hooks
    this.pluginRegistry.executeOnStateChange(newState, prevState)

    return newState
  }

  redo(): T | null {
    this.checkDestroyed()

    if (!this.canRedo()) {
      return null
    }

    // Get next entry (before moving position)
    const nextEntry = this.historyStack.getAt(this.historyStack.getPosition() + 1)!
    const prevState = this.state

    // Execute beforeRedo hooks
    if (!this.pluginRegistry.executeBeforeRedo(nextEntry)) {
      return null // Cancelled by plugin
    }

    // Apply redo on top of the recorded state (not a state set with setState()), and
    // compute it before moving so a failing strategy leaves history untouched
    const base = this.detached ? this.stateAt(this.historyStack.getPosition()) : prevState
    const newState = this.strategy.applyRedo(nextEntry, base)
    this.historyStack.redo()
    this.state = newState
    this.detached = false

    const timestamp = Date.now()
    this.dispatch(
      {
        type: 'redo',
        entry: nextEntry,
        state: newState,
        prevState,
        position: this.historyStack.getPosition(),
        timestamp,
      },
      { type: 'state-change', state: newState, prevState, source: 'redo', timestamp }
    )

    // Execute afterRedo hooks
    this.pluginRegistry.executeAfterRedo(newState, nextEntry)

    // Execute onStateChange hooks
    this.pluginRegistry.executeOnStateChange(newState, prevState)

    return newState
  }

  canUndo(): boolean {
    this.checkDestroyed()
    return this.historyStack.canUndo()
  }

  canRedo(): boolean {
    this.checkDestroyed()
    return this.historyStack.canRedo()
  }

  // ============================================================================
  // History Access
  // ============================================================================

  getHistory(): HistoryStack<T> {
    this.checkDestroyed()
    return this.historyStack.getStack()
  }

  getPosition(): number {
    this.checkDestroyed()
    return this.historyStack.getPosition()
  }

  getLength(): number {
    this.checkDestroyed()
    return this.historyStack.getLength()
  }

  clear(): void {
    this.checkDestroyed()

    // Execute onClear hooks
    this.pluginRegistry.executeOnClear()

    // Clear history
    this.historyStack.clear()
    this.baseState = this.initialState

    // Reset to initial state
    const prevState = this.state
    this.state = this.stateAt(-1)
    this.detached = false

    const timestamp = Date.now()
    this.dispatch(
      { type: 'clear', timestamp },
      { type: 'state-change', state: this.state, prevState, source: 'clear', timestamp }
    )

    // Execute onStateChange hooks
    this.pluginRegistry.executeOnStateChange(this.state, prevState)
  }

  goTo(position: number): T | null {
    this.checkDestroyed()

    if (
      !Number.isInteger(position) ||
      position < -1 ||
      position >= this.historyStack.getLength()
    ) {
      return null
    }

    const prevState = this.state
    const newState = this.stateAt(position)
    this.historyStack.goTo(position)
    this.state = newState
    this.detached = false

    this.dispatch({
      type: 'state-change',
      state: this.state,
      prevState,
      source: 'goto',
      timestamp: Date.now(),
    })

    // Execute onStateChange hooks
    this.pluginRegistry.executeOnStateChange(this.state, prevState)

    return this.state
  }

  /**
   * Reconstruct the recorded state at a position (-1 = before the first entry).
   * Snapshot states are returned as copies so callers cannot mutate stored history.
   */
  private stateAt(position: number): T {
    const strategy = this.strategy

    if (position < 0) {
      return strategy instanceof SnapshotStrategy
        ? (strategy as SnapshotStrategy<T>).clone(this.baseState)
        : this.baseState
    }

    if (strategy.name === 'snapshot') {
      const entry = this.historyStack.getAt(position)
      return entry ? strategy.applyRedo(entry, this.baseState) : this.baseState
    }

    // For command/patch strategies, replay all entries up to position
    let state = this.baseState
    for (let i = 0; i <= position; i++) {
      const entry = this.historyStack.getAt(i)
      if (entry) {
        state = strategy.applyRedo(entry, state)
      }
    }
    return state
  }

  /**
   * Fold entries dropped from the front of the stack into the base state, so undoing
   * to the oldest retained position restores the state those entries produced.
   */
  private rebase(dropped: HistoryEntry<T>[]): void {
    for (const entry of dropped) {
      this.baseState = this.strategy.applyRedo(entry, this.baseState)
    }
  }

  // ============================================================================
  // Strategy
  // ============================================================================

  setStrategy(strategy: Strategy<T>): void {
    this.checkDestroyed()
    this.switchStrategy(strategy)
    if (isStrategyName(strategy.name)) this.options.strategy = strategy.name
  }

  /**
   * Make `next` the active strategy. Existing entries are re-recorded with it: every
   * recorded state is rebuilt with the old strategy first (so a failing replay leaves
   * the history untouched), then recorded again with the new one, keeping entry ids,
   * timestamps, metadata and the position. Undo/redo keep working across the switch;
   * entries converted to the command strategy become snapshot entries.
   */
  private switchStrategy(next: Strategy<T>): void {
    const old = this.strategy
    if (next === old) return

    const rebuilt: HistoryEntry<T>[] = []
    let prev = this.baseState
    for (const entry of this.historyStack.getEntries()) {
      const state = old.applyRedo(entry, prev)
      const converted = next.createEntry(state, prev, entry.metadata)
      converted.id = entry.id
      converted.timestamp = entry.timestamp
      rebuilt.push(converted)
      prev = state
    }

    this.historyStack.restoreStack({ ...this.historyStack.getStack(), entries: rebuilt })
    this.strategy = next
  }

  getStrategy(): S {
    this.checkDestroyed()
    return this.strategy as S
  }

  // ============================================================================
  // Plugin Management
  // ============================================================================

  register(plugin: Plugin<T>): void {
    this.checkDestroyed()
    this.pluginRegistry.register(plugin)
  }

  unregister(pluginName: string): void {
    this.checkDestroyed()
    this.pluginRegistry.unregister(pluginName)
  }

  getPlugin<P extends Plugin<T>>(name: string): P | undefined {
    this.checkDestroyed()
    return this.pluginRegistry.get<P>(name)
  }

  listPlugins(): PluginInfo[] {
    this.checkDestroyed()
    return this.pluginRegistry.list()
  }

  // ============================================================================
  // Event System
  // ============================================================================

  emit(event: KernelEvent<T>): void {
    if (this.destroyed) return
    this.dispatch(event)
  }

  on<E extends EventType>(eventType: E, handler: (event: KernelEventOf<T, E>) => void): Unsubscribe {
    this.checkDestroyed()
    return this.eventBus.on(eventType, handler as EventHandler<T>)
  }

  off<E extends EventType>(eventType: E, handler: (event: KernelEventOf<T, E>) => void): void {
    this.checkDestroyed()
    this.eventBus.off(eventType, handler as EventHandler<T>)
  }

  /**
   * Deliver events in order. Events produced while handlers are running (for example a
   * handler that calls push()) are queued and delivered after the current ones, so
   * subscribers always see operations in the order they happened and the last
   * state-change they receive matches getState().
   */
  private dispatch(...events: KernelEvent<T>[]): void {
    for (const event of events) this.eventQueue.push(event)
    if (this.dispatching) return

    this.dispatching = true
    try {
      let event: KernelEvent<T> | undefined
      while ((event = this.eventQueue.shift()) !== undefined) {
        this.eventBus.emit(event)
      }
    } finally {
      this.dispatching = false
      this.eventQueue.length = 0
    }
  }

  // ============================================================================
  // Configuration
  // ============================================================================

  configure(options: Partial<KernelOptions<T>>): void {
    this.checkDestroyed()
    const strategyName: unknown = options.strategy
    if (strategyName !== undefined && !isStrategyName(strategyName)) {
      const shown = typeof strategyName === 'string' ? strategyName : typeof strategyName
      throw new Error(`Unknown strategy: ${shown}`)
    }

    if (options.limit !== undefined) {
      this.options.limit = options.limit
      const before = this.historyStack.getEntries()
      this.rebase(this.historyStack.setLimit(options.limit))

      // Tell subscribers (and the framework adapters) which entries the new limit dropped
      const kept = new Set(this.historyStack.getEntries())
      const timestamp = Date.now()
      const events: KernelEvent<T>[] = before
        .filter((entry) => !kept.has(entry))
        .map((droppedEntry) => ({
          type: 'limit-reached',
          limit: options.limit!,
          droppedEntry,
          timestamp,
        }))
      if (events.length > 0) this.dispatch(...events)
    }

    if (options.strategy !== undefined) {
      if (options.strategy !== this.strategy.name) {
        this.switchStrategy(createStrategy<T>(options.strategy))
      }
      this.options.strategy = options.strategy
    }

    if (options.plugins !== undefined) {
      this.options.plugins = options.plugins
    }
  }

  getOptions(): KernelOptions<T> {
    this.checkDestroyed()
    return { ...this.options }
  }

  // ============================================================================
  // Lifecycle
  // ============================================================================

  destroy(): void {
    if (this.destroyed) return

    // Emit destroy event. When destroy() runs inside an event handler, deliver it right
    // away: queued events would otherwise reach an already-cleared bus.
    const destroyEvent: KernelEvent<T> = { type: 'destroy', timestamp: Date.now() }
    if (this.dispatching) {
      this.eventBus.emit(destroyEvent)
    } else {
      this.dispatch(destroyEvent)
    }

    // Unregister all plugins
    this.pluginRegistry.clear()

    // Clear event handlers
    this.eventBus.clear()

    // Mark as destroyed
    this.destroyed = true
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  /**
   * Check if kernel is destroyed and throw error
   */
  private checkDestroyed(): void {
    if (this.destroyed) {
      throw new Error('Cannot use destroyed kernel')
    }
  }
}

function isStrategyName(name: unknown): name is StrategyName {
  return name === 'snapshot' || name === 'command' || name === 'patch'
}

function createStrategy<T>(name: StrategyName): Strategy<T> {
  switch (name) {
    case 'command':
      return createCommandStrategy<T>()
    case 'patch':
      return createPatchStrategy<T>()
    default:
      return createSnapshotStrategy<T>()
  }
}

/**
 * Create a history kernel with default options
 * @param options - Creation options
 * @returns Kernel instance
 */
export function createKernel<T>(
  strategy: Strategy<T>,
  options: CreateHistoryOptions<T>
): Kernel<T> {
  const kernelOptions: KernelOptions<T> = {
    initialState: options.initialState,
    strategy: options.strategy ?? 'snapshot',
    limit: options.limit ?? 100,
    plugins: options.plugins ?? [],
  }

  return new StateKeeperKernel<T>(strategy, kernelOptions)
}
