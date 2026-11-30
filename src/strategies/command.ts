import type { Strategy, HistoryEntry, EntryMetadata, Command } from '../types'
import { uid } from '../utils/uid'
import { deepClone } from '../utils/deep-clone'

/**
 * Command strategy options
 */
export interface CommandStrategyOptions {
  /** Store initial state for first entry (default: true) */
  storeInitialState?: boolean
}

/**
 * Command Strategy - stores commands with execute/undo functions
 */
export class CommandStrategy<T> implements Strategy<T> {
  readonly name = 'command' as const
  private commands: Map<string, Command<T, unknown>> = new Map()
  private storeInitialState: boolean
  private pending: {
    name: string
    payload: unknown
    prevState: T
    result: T
  } | null = null

  constructor(options: CommandStrategyOptions = {}) {
    this.storeInitialState = options.storeInitialState ?? true
  }

  /**
   * Register a command
   * @param command - Command to register
   */
  registerCommand<P>(command: Command<T, P>): void {
    this.commands.set(command.name, command as Command<T, unknown>)
  }

  /**
   * Get a registered command
   * @param name - Command name
   * @returns Command or undefined
   */
  getCommand(name: string): Command<T, unknown> | undefined {
    return this.commands.get(name)
  }

  /**
   * List all registered commands
   * @returns Array of command names
   */
  listCommands(): string[] {
    return Array.from(this.commands.keys())
  }

  /**
   * Execute a command against a state.
   *
   * The result is remembered: when that exact state object is then passed to
   * `history.push()`, the history entry records the command and its payload (so redo
   * replays the command) instead of a plain state snapshot.
   *
   * @param command - Command to execute
   * @param payload - Command payload
   * @param currentState - Current state
   * @returns New state
   */
  execute<P>(command: Command<T, P>, payload: P, currentState: T): T {
    const result = command.execute(currentState, payload)
    if (!this.commands.has(command.name)) {
      this.registerCommand(command)
    }
    this.pending = { name: command.name, payload, prevState: currentState, result }
    return result
  }

  /**
   * Create a history entry for a pushed state.
   *
   * If `state` is the result of the most recent `execute()` call, a command entry is
   * created. Any other state is recorded as a snapshot entry, which redo restores as-is.
   */
  createEntry(state: T, prevState: T, metadata?: EntryMetadata): HistoryEntry<T> {
    const pending = this.pending
    this.pending = null

    if (pending && pending.result === state && pending.prevState === prevState) {
      const command = this.commands.get(pending.name)
      if (command) {
        return this.createCommandEntry(command, pending.payload, state, prevState, metadata)
      }
    }

    const entry: HistoryEntry<T> = {
      id: uid(),
      timestamp: Date.now(),
      state: deepClone(state),
    }
    if (metadata) {
      entry.metadata = metadata
    }
    return entry
  }

  /**
   * Create command entry
   * This is a special method for command strategy
   */
  createCommandEntry<P>(
    command: Command<T, P>,
    payload: P,
    state: T,
    prevState: T,
    metadata?: EntryMetadata
  ): HistoryEntry<T> {
    const entry: HistoryEntry<T> = {
      id: uid(),
      timestamp: Date.now(),
      state, // Store final state for quick access
      command: {
        name: command.name,
        payload,
        previousState: this.storeInitialState ? deepClone(prevState) : undefined,
      },
    }
    if (metadata) {
      entry.metadata = metadata
    }
    return entry
  }

  applyUndo(entry: HistoryEntry<T>, currentState: T): T {
    if (!entry.command) {
      throw new Error('Entry is not a command entry')
    }

    const command = this.commands.get(entry.command.name)
    if (!command) {
      throw new Error(`Command "${entry.command.name}" is not registered`)
    }

    return command.undo(currentState, entry.command.payload, entry.command.previousState as T | undefined)
  }

  applyRedo(entry: HistoryEntry<T>, currentState: T): T {
    if (!entry.command) {
      if (entry.state === undefined) {
        throw new Error('Entry is not a command entry')
      }
      // Snapshot entry created by pushing a state that did not come from execute()
      return deepClone(entry.state)
    }

    const command = this.commands.get(entry.command.name)
    if (!command) {
      throw new Error(`Command "${entry.command.name}" is not registered`)
    }

    return command.redo
      ? command.redo(currentState, entry.command.payload)
      : command.execute(currentState, entry.command.payload)
  }

  serialize(entry: HistoryEntry<T>): string {
    return JSON.stringify({
      id: entry.id,
      timestamp: entry.timestamp,
      command: entry.command,
      // Snapshot entries have no command to replay, so their state must be kept.
      state: entry.command ? undefined : entry.state,
      metadata: entry.metadata,
    })
  }

  deserialize(data: string): HistoryEntry<T> {
    const parsed = JSON.parse(data) as {
      id: string
      timestamp: number
      command: HistoryEntry<T>['command']
      state?: T
      metadata?: EntryMetadata
    }

    const entry: HistoryEntry<T> = {
      id: parsed.id,
      timestamp: parsed.timestamp,
      state: parsed.state as T, // undefined for command entries: reconstructed by replay
    }
    if (parsed.command) {
      entry.command = parsed.command
    }
    if (parsed.metadata) {
      entry.metadata = parsed.metadata
    }
    return entry
  }
}

/**
 * Create a command strategy
 * @param options - Strategy options
 * @returns Command strategy instance
 */
export function createCommandStrategy<T>(
  options?: CommandStrategyOptions
): CommandStrategy<T> {
  return new CommandStrategy<T>(options)
}

/**
 * Helper to define a command with type safety
 * @param command - Command definition
 * @returns The command
 */
export function defineCommand<T, P = unknown>(command: Command<T, P>): Command<T, P> {
  return command
}
