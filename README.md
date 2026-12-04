# StateKeeper

> Zero-dependency undo/redo history manager with micro-kernel plugin architecture

[![npm version](https://img.shields.io/npm/v/@oxog/statekeeper.svg)](https://www.npmjs.com/package/@oxog/statekeeper)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue.svg)](https://www.typescriptlang.org/)

StateKeeper is a powerful and flexible history management library that provides undo/redo functionality for any JavaScript application. Built on a micro-kernel architecture with **zero runtime dependencies**.

## 🎯 Features

- **Zero Dependencies** - No external runtime dependencies
- **Multiple Strategies** - Choose between Snapshot, Command, or Patch strategies
- **Micro-Kernel Architecture** - Extend with plugins
- **Framework Agnostic** - Works with vanilla JS, plus small bindings for React (18+), Vue (3.2+) and Svelte
- **Full TypeScript Support** - Written in TypeScript with strict mode
- **Keyboard Shortcuts** - Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z via the `keyboardShortcuts` plugin
- **Tree-Shakeable** - Only bundle what you use

> Branching, persistence, compression and time-travel UI plugins are planned but **not
> included yet**; only `keyboardShortcuts` ships in `@oxog/statekeeper/plugins` today.

## 📦 Installation

```bash
npm install @oxog/statekeeper
```

```bash
yarn add @oxog/statekeeper
```

```bash
pnpm add @oxog/statekeeper
```

## 🚀 Quick Start

### Basic Usage

```typescript
import { createHistory } from '@oxog/statekeeper'

// Create a history manager
const history = createHistory({
  initialState: { count: 0 },
  limit: 100, // Maximum 100 history entries
})

// Make changes
history.push({ count: 1 })
history.push({ count: 2 })
history.push({ count: 3 })

console.log(history.getState()) // { count: 3 }

// Undo
history.undo()
console.log(history.getState()) // { count: 2 }

// Redo
history.redo()
console.log(history.getState()) // { count: 3 }
```

### React Integration

```tsx
import { useState } from 'react'
import { createHistory } from '@oxog/statekeeper'
import { useHistory } from '@oxog/statekeeper/react'

function Counter() {
  const [history] = useState(() => createHistory({ initialState: { count: 0 } }))
  const { state, canUndo, canRedo, push, undo, redo } = useHistory(history)

  return (
    <div>
      <h1>{state.count}</h1>
      <button onClick={() => push({ count: state.count + 1 })}>Increment</button>
      <button onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button onClick={redo} disabled={!canRedo}>
        Redo
      </button>
    </div>
  )
}
```

`useHistory` and `useHistoryState` are built on `useSyncExternalStore` (React 18+), so they
never tear in concurrent rendering, pick up changes made before the subscription, and
unsubscribe on unmount (StrictMode included). `useHistoryState(history)` returns only the
state and re-renders only when it changes.

### Vue Integration

```ts
import { createHistory } from '@oxog/statekeeper'
import { useHistory } from '@oxog/statekeeper/vue'

const history = createHistory({ initialState: { count: 0 } })

// inside setup(): unsubscribes automatically when the component is unmounted
const { state, canUndo, canRedo, push, undo, redo } = useHistory(history)
// state, canUndo, ... are read-only computed refs
```

### Svelte Integration

```svelte
<script>
  import { createHistory } from '@oxog/statekeeper'
  import { createHistoryStore } from '@oxog/statekeeper/svelte'

  const history = createHistory({ initialState: { count: 0 } })
  const store = createHistoryStore(history)
</script>

<h1>{$store.state.count}</h1>
<button on:click={() => store.push({ count: $store.state.count + 1 })}>Increment</button>
<button on:click={store.undo} disabled={!$store.canUndo}>Undo</button>
<button on:click={store.redo} disabled={!$store.canRedo}>Redo</button>
```

The store implements the Svelte store contract directly (no `svelte` import needed) and
only listens to the history while it has subscribers. A subscriber that throws on an update
is logged with `console.error` and does not keep the other subscribers on the old value.

## 📖 Strategies

StateKeeper supports three different strategies for managing history:

### Snapshot Strategy (Default)

Stores complete state copies. Simple and fast for small to medium state.

```typescript
const history = createHistory({
  initialState: { count: 0 },
  strategy: 'snapshot' // or omit (default)
})
```

**Pros:**
- Simple to understand
- Fast undo/redo
- Works with any state structure

**Cons:**
- Higher memory usage for large states

### Command Strategy

Stores executable commands with undo/redo logic. Most memory efficient.

```typescript
import { createHistory, defineCommand } from '@oxog/statekeeper'

interface CounterState {
  count: number
}

// Define commands: <state type, payload type>
const incrementCommand = defineCommand<CounterState, number>({
  name: 'increment',
  execute: (state, amount) => ({
    ...state,
    count: state.count + amount
  }),
  undo: (state, amount) => ({
    ...state,
    count: state.count - amount
  })
})

const history = createHistory<CounterState>({
  initialState: { count: 0 },
  strategy: 'command'
})

// Typed as CommandStrategy<CounterState> because strategy is 'command'
const commandStrategy = history.getStrategy()
commandStrategy.registerCommand(incrementCommand)

// Execute command, then push its result: the entry records the command and payload
const newState = commandStrategy.execute(incrementCommand, 5, history.getState())
history.push(newState)
```

Pushing a state that did not come from the latest `execute()` call is recorded as a plain
snapshot entry. Undo/redo/goTo rebuild state by replaying entries from the start, so
commands must be deterministic.

**Pros:**
- Memory efficient
- Explicit intent
- Easy to debug

**Cons:**
- Requires command definitions
- More setup code

### Patch Strategy

Stores diffs using RFC 6902 JSON Patch. Efficient for large states with small changes.

```typescript
const history = createHistory({
  initialState: { count: 0, name: 'John', items: [] },
  strategy: 'patch'
})
```

**Pros:**
- Memory efficient for large states
- Automatic diff calculation
- Small payload size

**Cons:**
- Slower than snapshot for small states
- Complex for debugging

## 🎨 API Reference

### Core API

#### `createHistory(options)`

Creates a history manager instance.

```typescript
const history = createHistory({
  initialState: T,        // Required: Initial state
  strategy?: StrategyName, // Optional: 'snapshot' | 'command' | 'patch'
  limit?: number,         // Optional: Max entries (default: 100)
  plugins?: Plugin[]      // Optional: Plugins to register
})
```

#### State Management

```typescript
history.getState()           // Get current state
history.setState(state)      // Set state directly (bypasses history)
history.getInitialState()    // Get initial state
```

`setState()` does not create an entry: undo/redo/goTo always move between recorded states,
and the next `push()` records exactly the state you pass. With the command strategy, a
command executed on a state set with `setState()` is recorded as a snapshot entry, since
replaying it on the recorded state would give a different result.

#### History Operations

```typescript
history.push(state, metadata?)  // Push new state
history.undo()                  // Undo to previous state
history.redo()                  // Redo to next state
history.canUndo()               // Check if undo is possible
history.canRedo()               // Check if redo is possible
history.clear()                 // Clear all history
history.goTo(position)          // Jump to a position (-1 = initial state); returns null for invalid positions
```

When `limit` is reached the oldest entry is dropped and becomes the new starting point:
undoing everything returns to the oldest retained state, not to `initialState`.
`getInitialState()` and `clear()` still refer to the original initial state.
Lowering the limit with `configure({ limit })` drops the oldest entries up to the current
position and then, if needed, the redo entries furthest away; the current state is kept.

With the snapshot strategy, states returned after undo/redo/goTo/clear are copies, so
mutating them cannot change recorded history. (Treat state as immutable anyway: the object
you `push()` becomes the current state as-is.)

Copies are made with `deepClone()` (also exported). It keeps prototypes, so a state that is a
class instance (or contains them) is still an instance of its class after undo/redo; its own
enumerable properties are copied, but private `#fields` and symbol-keyed properties are not.
Dates, RegExps, Maps, Sets, arrays, `ArrayBuffer`s, typed arrays, `DataView`s, errors,
null-prototype objects and cycles are cloned; other built-in objects (boxed primitives,
`Blob`, ...) are cloned with `structuredClone` when it can; functions are kept by reference.

#### Switching strategy

```typescript
history.configure({ strategy: 'patch' })   // or history.setStrategy(createPatchStrategy())
```

Switching re-records the existing entries with the new strategy: undo/redo and positions
keep working and entry ids, timestamps and metadata are kept. Each recorded state is
rebuilt with the old strategy first; if that fails (for example a command that throws), the
error is thrown and nothing changes. Entries converted to the command strategy become
snapshot entries. `configure()` with the active strategy name does nothing and an unknown
name throws. The `getStrategy()` type still reflects the strategy given to `createHistory()`.

#### History Access

```typescript
history.getHistory()     // Get complete history stack
history.getPosition()    // Get current position
history.getLength()      // Get number of entries
```

#### Events

```typescript
// Subscribe to events (the event type is inferred from its name)
const unsubscribe = history.on('state-change', (event) => {
  console.log('State changed:', event.state, 'via', event.source)
})

// Unsubscribe
unsubscribe()

// Available events:
// - 'push'
// - 'undo'
// - 'redo'
// - 'state-change'
// - 'clear'
// - 'limit-reached'
// - 'plugin-registered' / 'plugin-unregistered'
// - 'destroy'
```

Delivery rules:

- Handlers run synchronously, in subscription order.
- A handler that throws, or an async handler whose promise rejects, is logged with
  `console.error`; the other handlers still run and the operation is not rolled back.
- A handler subscribed while an event is being delivered receives only later events; a
  handler unsubscribed meanwhile is not called.
- Events caused by a handler (for example calling `push()` from a `push` handler) are
  delivered after the current operation's events, so the last `state-change` a subscriber
  sees always matches `getState()`.

#### Lifecycle

```typescript
history.destroy()         // Clean up and destroy instance
history.isDestroyed()     // Check if destroyed
```

## 🔌 Plugins

```typescript
import { createHistory } from '@oxog/statekeeper'
import { keyboardShortcuts } from '@oxog/statekeeper/plugins'

const history = createHistory({
  initialState: { count: 0 },
  plugins: [
    keyboardShortcuts({
      // defaults shown
      undo: ['ctrl+z', 'meta+z'],
      redo: ['ctrl+y', 'ctrl+shift+z', 'meta+shift+z'],
      ignoreInputs: true, // keystrokes in inputs/textareas/contenteditable are left alone
      preventDefault: true,
      // letters/digits match by character; on non-Latin layouts (e.g. Russian) by physical key
      // target: someElement  (defaults to window; without window, e.g. SSR, it does nothing)
    }),
  ],
})
```

Write your own by implementing the `Plugin<T>` interface (`name`, `version`, `type`,
`install(kernel)`, `uninstall()`, optional `hooks` such as `beforePush`, `afterUndo`,
`onStateChange`, and an optional `api` object).

Errors thrown by your plugin code: `install()`, `uninstall()` and the `before*` hooks throw
from the call that ran them (`register()`, `unregister()`, `push()`, `undo()`, `redo()`;
`unregister()` removes the plugin before rethrowing). The `after*`, `onStateChange` and `onClear`
hooks, `uninstall()` during `destroy()`, and a keyboard shortcut whose undo/redo throws are
logged with `console.error` (`[StateKeeper]` prefix), like event handlers.

Branching, persistence, compression, middleware and time-travel UI plugins are planned and
not available yet.

### JSON Patch utilities

`diff`, `applyPatch` and `createInversePatch(es)` implement RFC 6902. `applyPatch` never
modifies its input, rejects paths that walk through `__proto__`, `constructor` or
`prototype` (so untrusted patches cannot pollute prototypes) and throws on invalid or
out-of-range array indices.

## 📚 Documentation

Full documentation website coming soon at [statekeeper.oxog.dev](https://statekeeper.oxog.dev)

## 🤝 Contributing

Contributions are welcome! Please read our contributing guidelines first.

## 📄 License

MIT © 2025 Ersin KOÇ

## 🔗 Links

- [GitHub Repository](https://github.com/ersinkoc/StateKeeper)
- [NPM Package](https://www.npmjs.com/package/@oxog/statekeeper)
- [Documentation](https://statekeeper.oxog.dev) (Coming Soon)
- [Issue Tracker](https://github.com/ersinkoc/StateKeeper/issues)

---

Made with ❤️ by [Ersin KOÇ](https://github.com/ersinkoc)
