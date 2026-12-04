# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- An async event handler or plugin hook (`afterPush`, `afterUndo`, `afterRedo`,
  `onStateChange`, `onClear`) whose promise rejected caused an unhandled rejection. The
  rejection is now logged with `console.error`, like an error thrown synchronously.
- `unregister()` of a plugin whose `uninstall()` throws left the plugin registered: its hooks
  kept running and no `plugin-unregistered` event was emitted. The plugin is now removed and
  the event emitted before the error is rethrown.
- `createHistoryStore()` (Svelte): a subscriber that threw stopped the remaining subscribers
  from receiving the update, so they kept showing the old state. The error is now logged and
  the other subscribers are still notified.
- `keyboardShortcuts()`: an error thrown during a shortcut's undo/redo (for example by a
  plugin's `beforeUndo` hook) escaped the `keydown` listener as an uncaught exception. It is
  now logged with `console.error`.

## [1.3.2] - 2026-12-04

### Changed

- **Class-instance state keeps its prototype**: `deepClone()`, used for snapshots and by the
  command and patch strategies, tried `structuredClone` first, which turns class instances
  into plain objects, so after undo/redo a `Point` state was no longer a `Point` (methods
  gone). It now copies objects itself and keeps their prototype (own enumerable properties
  are copied; private `#fields` are not). Dates, Maps, Sets, RegExps, arrays, typed arrays,
  cycles, errors and null-prototype objects (which `structuredClone` gave `Object.prototype`)
  are still cloned; other built-in objects such as boxed primitives or `Blob` still go
  through `structuredClone`. Large plain states clone at least as fast as before.

### Fixed

- **Keyboard shortcuts on non-Latin layouts**: `keyboardShortcuts()` (and `matchShortcut()`)
  compared only `event.key`, which is the layout's character, so with a Russian, Greek,
  Hebrew, ... layout Ctrl+Z (`key: 'я'`) and Ctrl+Y never triggered undo/redo. When the key is
  not a Latin character, the physical key (`event.code`, e.g. `KeyZ`) is used instead. Latin
  layouts still match by character, so AZERTY's Ctrl+Z is unchanged.

## [1.3.1] - 2026-12-02

## [1.3.0] - 2026-12-02

### Fixed

- **`configure({ strategy })` did not switch the strategy**: it only changed the name
  returned by `getOptions()`. It now switches the active strategy and re-records the existing
  entries with it, so undo/redo keep working; ids, timestamps, metadata and the position are
  kept. `setStrategy()` swapped the strategy without converting the entries, so undo/redo
  afterwards threw (`Entry does not have patches`) or restored wrong states; it now converts
  them too. If an entry cannot be rebuilt, the error is thrown and nothing changes. An
  unknown strategy name throws.
- **Command strategy after `setState()`**: a command executed on a state set with
  `setState()` was recorded as a command and replayed on the recorded state, so redo/goTo
  gave a different state than the one pushed (`{ count: 105 }` came back as `{ count: 6 }`).
  Such a push is now recorded as a snapshot entry, as the patch strategy already records
  against the recorded state.

## [1.2.1] - 2026-12-02

### Fixed

- **`configure({ limit })` after undo lost the current state**: lowering the limit dropped
  the oldest entries even past the current position, so the state on screen no longer
  matched the history. Undoing to the start then jumped to a different state, redo with
  the patch strategy threw (`Array index 0 out of bounds`) and later pushes corrupted the
  starting point. Only entries up to the current position are now dropped from the front;
  if that is not enough, the redo entries furthest from the current position are
  discarded.
- **Framework adapters did not update after `configure({ limit })`**: `useHistory` (React,
  Vue) and `createHistoryStore` (Svelte) kept showing the old `length`, `position`,
  `canUndo` and `canRedo`. `configure()` now emits `limit-reached` for each dropped entry
  (as `push()` already did), and the adapters refresh on it.
- **Patch strategy with a top-level `""` key**: `diff()` addressed that key as `/`, which is
  the root path here, so applying the patch replaced the whole state with the key's value
  and `push()` threw. A change of a top-level `""` key is now recorded as a replacement of
  the whole state.

## [1.2.0] - 2026-12-02

### Changed

- `typesVersions` maps `@oxog/statekeeper/plugins`, `/react`, `/vue` and `/svelte` to their
  declarations, so TypeScript with `moduleResolution: "node"` (node10) finds them too.
- `engines.node` is written `>=18` (was `>=18.0.0`; same range).

### Internal

- Tooling: adopted oxog-standard (ESLint 10 flat config on the shared base with
  typescript-eslint recommended-type-checked and eslint-plugin-react-hooks 7, shared tsconfig
  base with the ES2020 target and stricter repo checks kept, managed CI for Node 18 to 26
  and Trusted Publishing release workflow, packed-archive checks with publint and Are The
  Types Wrong). The built `dist` is byte-identical.

## [1.1.0] - 2026-11-30

### Fixed

- **Command strategy was unusable through `createHistory()`**: `history.push()` threw
  "Use executeCommand to create command entries", so the README example failed. Pushing the
  result of `commandStrategy.execute()` now records a command entry (redo replays the
  command); pushing any other state records a snapshot entry.
- **Snapshot history could be corrupted through returned state**: after undo/redo/goTo the
  state returned by `getState()` was the stored snapshot itself (and undoing to the start
  returned the caller's `initialState` object), so mutating it rewrote history. These states
  are now copies.
- **Patch strategy aliasing**: recorded patches held references into pushed states, so
  mutating a state after push or after undo/redo changed what redo produced. Patch values
  are now copied.
- **History `limit` broke undo**: once old entries were dropped, undoing to the start jumped
  back to `initialState` (skipping the dropped changes), and the patch/command strategies
  replayed the remaining entries on the wrong base (e.g. `['a','b']` came back as `['b']`).
  Dropped entries are now folded into the starting point (also for `configure({ limit })`).
- **`diff()` produced wrong patches** when an array shrank by two or more items
  (`[1,2,3,4] -> [1,2]` applied as `[1,2,4]`), and reported "no change" for `Date`, `Map`,
  `Set`, `RegExp` and typed-array values, so the patch strategy silently lost those updates.
  It also treated inherited members such as `toString` as existing keys.
- **`deepEqual()`** considered a `Date`, `Map`, `Set`, `RegExp` or typed array equal to `{}`.
- **Prototype pollution in `applyPatch()`**: a patch path such as `/__proto__/polluted`
  modified `Object.prototype`. Paths through `__proto__`, `constructor` or `prototype` are
  now rejected, and a `__proto__` data key is stored as an own property.
- **`applyPatch()` / patch strategy were quadratic**: every operation deep-cloned the whole
  state; pushing a 4,000-item array took ~4 s. The state is now cloned once (~20 ms).
- **Invalid array indices** in patches (`/items/foo`) removed or replaced index 0; they now
  throw, as do out-of-range indices.
- **Event delivery**: a handler subscribed during an event received that same event (a
  handler that re-subscribed itself never stopped being called), and events from an
  operation started inside a handler arrived out of order, so the last `state-change` a
  subscriber saw could differ from `getState()`. Events are now delivered from a snapshot of
  the subscribers and queued in operation order.
- **`goTo()`** accepted `NaN`, fractions and `Infinity`, leaving the position as `NaN`
  (undo/redo then stopped working). Invalid positions now return `null`.
- **Patch strategy after `setState()`**: the next push was diffed against the unrecorded
  state, so redo did not reproduce the pushed state; redo after `setState()` also mixed the
  two. Both now use the recorded state.
- A strategy error during undo/redo/goTo (e.g. a command that throws on replay) no longer
  moves the position without changing the state.
- `destroy()` now uninstalls every plugin even when one plugin's `uninstall()` throws.
- The manual `deepClone()` fallback (used when `structuredClone` rejects a value, e.g. a state
  containing functions) copied the whole underlying buffer for typed-array and `DataView`
  views instead of the viewed range.
- Types: `history.on('state-change', e => e.state)` did not compile (handlers received the
  whole event union); `registerCommand()` rejected commands with a typed payload;
  `defineCommand` examples could not infer the state type; plugins with an `api` typed by an
  `interface` and hook-only `beforePush` observers were rejected.

### Added

- `@oxog/statekeeper/react`: `useHistory(history)` and `useHistoryState(history)`, built on
  `useSyncExternalStore` (React 18+).
- `@oxog/statekeeper/vue`: `useHistory(history)` returning computed refs and actions, cleaned
  up with the owning effect scope (Vue 3.2+).
- `@oxog/statekeeper/svelte`: `createHistoryStore(history)` implementing the Svelte store
  contract.
- `@oxog/statekeeper/plugins`: `keyboardShortcuts()` plugin (Ctrl/Cmd+Z, Ctrl+Y,
  Ctrl/Cmd+Shift+Z; ignores inputs; no-op without `window`).
  In 1.0.0 these four subpaths were exported but empty.
- `createHistory()` overloads: `getStrategy()` is typed as `CommandStrategy<T>`,
  `PatchStrategy<T>` or `SnapshotStrategy<T>` from the `strategy` option.
- `KernelEventOf<T, E>` type; `SnapshotStrategy#clone()`.
- `"./package.json"` export.

### Changed

- After undo/redo/goTo/clear with the snapshot strategy, `getState()` returns a copy, so it
  is no longer `===` to the object you pushed or to `getInitialState()`.
- When `limit` drops entries, undoing everything returns to the oldest retained state
  instead of `initialState`. `clear()` and `getInitialState()` still use `initialState`.
- `CommandStrategy#createEntry()` no longer throws; `applyRedo()` restores snapshot entries.
  `execute()` registers the command if it was not registered.
- `applyPatch()` now throws on invalid/out-of-range array indices, on `move`/`copy` without
  `from`, and on paths through `__proto__`/`constructor`/`prototype`.
- `Command` and `PluginHooks` members are declared as methods; `Plugin.api` is typed as
  `object`; `beforePush`/`beforeUndo`/`beforeRedo` may return nothing.
- Peer dependencies: `react >= 18` (was `>= 17`), `vue >= 3.2` (was `>= 3.0`), both optional;
  `svelte` is no longer a peer dependency (the store needs no Svelte import).
- Build: one tsup build with code splitting, so entry points share common code.
- README: plugin list corrected (branching, persistence, compression and time-travel UI are
  planned, not shipped); examples now compile and are run by the test suite.
- Tooling: CI on Node 18-24 (lint, typecheck incl. tests, coverage, build, packaged-archive
  check), manual-only publish workflow, `npm test` runs once, enforced coverage thresholds.

## [1.0.0] - 2025-12-28

### Added

#### Core Features
- 🎯 **Zero-dependency** history management system
- ✅ **Full TypeScript** support with strict mode
- 🔄 **Three strategies**: Snapshot, Command, and Patch
- 🏗️ **Micro-kernel architecture** with plugin system
- 📦 **Tree-shakeable** - only bundle what you use

#### Strategies
- **Snapshot Strategy**: Complete state copies for simple use cases
- **Command Strategy**: Memory-efficient command pattern with explicit undo/redo
- **Patch Strategy**: RFC 6902 JSON Patch for large states with small changes

#### Core API
- `createHistory()` - Factory function to create history instances
- `push()` - Add new state to history
- `undo()` / `redo()` - Navigate through history
- `canUndo()` / `canRedo()` - Check operation availability
- `getState()` / `setState()` - State access and manipulation
- `clear()` - Reset history
- `goTo()` - Jump to specific position
- `getHistory()` - Access complete history stack
- `destroy()` - Cleanup and destroy instance

#### Event System
- Event bus for state changes
- Support for custom event handlers
- Events: `push`, `undo`, `redo`, `state-change`, `clear`, `destroy`
- Unsubscribe mechanism for memory cleanup

#### Utilities
- `deepClone()` - Deep clone with circular reference support
- `deepEqual()` - Deep equality comparison
- `diff()` - RFC 6902 JSON Patch generation
- `applyPatch()` - Apply JSON Patch operations
- `createInversePatch()` - Generate inverse patches for undo
- `compress()` / `decompress()` - LZ-string compression
- `uid()` - Unique ID generation
- `parseShortcut()` / `matchShortcut()` - Keyboard shortcut utilities

#### Type Safety
- Full TypeScript definitions for all APIs
- Strict mode compliance
- Generic types for custom state
- Comprehensive type exports

#### Documentation
- Complete README with examples
- Detailed SPECIFICATION.md
- IMPLEMENTATION.md with architecture details
- TASKS.md with development roadmap
- Inline JSDoc documentation

### Security
- No runtime dependencies
- No external links except GitHub and documentation
- Sandboxed execution
- No eval or Function constructor usage

### Performance
- Efficient memory management with configurable limits
- Lazy evaluation where possible
- Optimized patch generation
- Minimal bundle size

---

## Roadmap (not yet implemented)

- Plugins: branching, persistence (localStorage / IndexedDB / custom storage), compression,
  middleware, time-travel UI
- Group operations (batch multiple changes)
- DevTools integration

---

[1.3.2]: https://github.com/ersinkoc/StateKeeper/releases/tag/v1.3.2
[1.3.1]: https://github.com/ersinkoc/StateKeeper/releases/tag/v1.3.1
[1.3.0]: https://github.com/ersinkoc/StateKeeper/releases/tag/v1.3.0
[1.2.1]: https://github.com/ersinkoc/StateKeeper/releases/tag/v1.2.1
[1.2.0]: https://github.com/ersinkoc/StateKeeper/releases/tag/v1.2.0
[1.1.0]: https://github.com/ersinkoc/StateKeeper/releases/tag/v1.1.0
[1.0.0]: https://github.com/ersinkoc/StateKeeper/releases/tag/v1.0.0
