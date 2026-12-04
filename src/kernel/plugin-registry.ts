import type { Plugin, PluginInfo, Kernel, HistoryEntry } from '../types'

/**
 * Plugin registry for managing kernel plugins
 */
export class PluginRegistry<T> {
  private plugins: Map<string, Plugin<T>> = new Map()
  private kernel: Kernel<T>

  constructor(kernel: Kernel<T>) {
    this.kernel = kernel
  }

  /**
   * Register a plugin
   * @param plugin - Plugin to register
   */
  register(plugin: Plugin<T>): void {
    // Check for duplicate names
    if (this.plugins.has(plugin.name)) {
      throw new Error(`Plugin "${plugin.name}" is already registered`)
    }

    // Install the plugin
    plugin.install(this.kernel)

    // Store the plugin
    this.plugins.set(plugin.name, plugin)

    // Emit plugin-registered event
    this.kernel.emit({
      type: 'plugin-registered',
      pluginName: plugin.name,
      timestamp: Date.now(),
    })
  }

  /**
   * Unregister a plugin
   * @param name - Plugin name to unregister
   */
  unregister(name: string): void {
    const plugin = this.plugins.get(name)
    if (!plugin) {
      throw new Error(`Plugin "${name}" is not registered`)
    }

    // Uninstall the plugin. If uninstall() throws, the plugin (and its hooks) is
    // still removed; the error is rethrown once the removal is complete.
    let failure: { error: unknown } | undefined
    try {
      plugin.uninstall()
    } catch (error) {
      failure = { error }
    }

    // Remove from registry
    this.plugins.delete(name)

    // Emit plugin-unregistered event
    this.kernel.emit({
      type: 'plugin-unregistered',
      pluginName: name,
      timestamp: Date.now(),
    })

    if (failure) throw failure.error
  }

  /**
   * Get a plugin by name
   * @param name - Plugin name
   * @returns Plugin instance or undefined
   */
  get<P extends Plugin<T>>(name: string): P | undefined {
    return this.plugins.get(name) as P | undefined
  }

  /**
   * Check if a plugin is registered
   * @param name - Plugin name
   * @returns True if plugin is registered
   */
  has(name: string): boolean {
    return this.plugins.has(name)
  }

  /**
   * List all registered plugins
   * @returns Array of plugin info
   */
  list(): PluginInfo[] {
    const plugins: PluginInfo[] = []

    this.plugins.forEach((plugin) => {
      plugins.push({
        name: plugin.name,
        version: plugin.version,
        type: plugin.type,
        enabled: true,
      })
    })

    return plugins
  }

  /**
   * Execute beforePush hooks
   * @param state - New state
   * @param prevState - Previous state
   * @returns Modified state or false to cancel
   */
  executeBeforePush(state: T, prevState: T): T | false {
    let modifiedState = state

    for (const plugin of this.plugins.values()) {
      if (plugin.hooks?.beforePush) {
        const result = plugin.hooks.beforePush(modifiedState, prevState)
        if (result === false) {
          return false // Cancel the push
        }
        if (result !== undefined) {
          modifiedState = result
        }
      }
    }

    return modifiedState
  }

  /**
   * Execute afterPush hooks
   * @param entry - History entry that was pushed
   */
  executeAfterPush(entry: HistoryEntry<T>): void {
    for (const plugin of this.plugins.values()) {
      if (plugin.hooks?.afterPush) {
        this.runHook(plugin, 'afterPush', () => plugin.hooks?.afterPush?.(entry))
      }
    }
  }

  /**
   * Execute beforeUndo hooks
   * @param entry - History entry to undo
   * @returns False to cancel undo
   */
  executeBeforeUndo(entry: HistoryEntry<T>): boolean {
    for (const plugin of this.plugins.values()) {
      if (plugin.hooks?.beforeUndo) {
        const result = plugin.hooks.beforeUndo(entry)
        if (result === false) {
          return false // Cancel the undo
        }
      }
    }
    return true
  }

  /**
   * Execute afterUndo hooks
   * @param state - New state after undo
   * @param entry - History entry that was undone
   */
  executeAfterUndo(state: T, entry: HistoryEntry<T>): void {
    for (const plugin of this.plugins.values()) {
      if (plugin.hooks?.afterUndo) {
        this.runHook(plugin, 'afterUndo', () => plugin.hooks?.afterUndo?.(state, entry))
      }
    }
  }

  /**
   * Execute beforeRedo hooks
   * @param entry - History entry to redo
   * @returns False to cancel redo
   */
  executeBeforeRedo(entry: HistoryEntry<T>): boolean {
    for (const plugin of this.plugins.values()) {
      if (plugin.hooks?.beforeRedo) {
        const result = plugin.hooks.beforeRedo(entry)
        if (result === false) {
          return false // Cancel the redo
        }
      }
    }
    return true
  }

  /**
   * Execute afterRedo hooks
   * @param state - New state after redo
   * @param entry - History entry that was redone
   */
  executeAfterRedo(state: T, entry: HistoryEntry<T>): void {
    for (const plugin of this.plugins.values()) {
      if (plugin.hooks?.afterRedo) {
        this.runHook(plugin, 'afterRedo', () => plugin.hooks?.afterRedo?.(state, entry))
      }
    }
  }

  /**
   * Execute onStateChange hooks
   * @param state - New state
   * @param prevState - Previous state
   */
  executeOnStateChange(state: T, prevState: T): void {
    for (const plugin of this.plugins.values()) {
      if (plugin.hooks?.onStateChange) {
        this.runHook(plugin, 'onStateChange', () => plugin.hooks?.onStateChange?.(state, prevState))
      }
    }
  }

  /**
   * Execute onClear hooks
   */
  executeOnClear(): void {
    for (const plugin of this.plugins.values()) {
      if (plugin.hooks?.onClear) {
        this.runHook(plugin, 'onClear', () => plugin.hooks?.onClear?.())
      }
    }
  }

  /**
   * Run a hook that nobody waits for: what it throws, or a promise it returns
   * rejects with, is logged and the other plugins' hooks still run. Callers invoke
   * the hook as `plugin.hooks?.name?.(...)` so it keeps `this`.
   */
  private runHook(plugin: Plugin<T>, name: string, run: () => unknown): void {
    const report = (error: unknown) => {
      console.error(`[StateKeeper] Error in ${name} hook for ${plugin.name}:`, error)
    }
    try {
      const result = run()
      if (result instanceof Promise) void result.catch(report)
    } catch (error) {
      report(error)
    }
  }

  /**
   * Clear all plugins
   */
  clear(): void {
    // Uninstall all plugins
    // A plugin whose uninstall() throws must not stop the others from being removed
    // (destroy() relies on this to release every plugin).
    const pluginNames = Array.from(this.plugins.keys())
    for (const name of pluginNames) {
      try {
        this.unregister(name)
      } catch (error) {
        this.plugins.delete(name)
        console.error(`[StateKeeper] Error uninstalling plugin ${name}:`, error)
      }
    }
  }
}
