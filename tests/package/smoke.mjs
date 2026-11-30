// Runs against the installed package (scripts/check-package.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createHistory, defineCommand, applyPatch, diff, VERSION } from '@oxog/statekeeper'
import { keyboardShortcuts } from '@oxog/statekeeper/plugins'
import { useHistory, useHistoryState } from '@oxog/statekeeper/react'
import { useHistory as useVueHistory } from '@oxog/statekeeper/vue'
import { createHistoryStore } from '@oxog/statekeeper/svelte'

const require = createRequire(import.meta.url)
const manifest = JSON.parse(readFileSync(require.resolve('@oxog/statekeeper/package.json'), 'utf8'))
assert.equal(VERSION, manifest.version)

// README quick start
const history = createHistory({ initialState: { count: 0 }, limit: 100 })
history.push({ count: 1 })
history.push({ count: 2 })
history.push({ count: 3 })
assert.deepEqual(history.getState(), { count: 3 })
history.undo()
assert.deepEqual(history.getState(), { count: 2 })
history.redo()
assert.deepEqual(history.getState(), { count: 3 })

// README command strategy example
const incrementCommand = defineCommand({
  name: 'increment',
  execute: (state, amount) => ({ ...state, count: state.count + amount }),
  undo: (state, amount) => ({ ...state, count: state.count - amount }),
})
const commands = createHistory({ initialState: { count: 0 }, strategy: 'command' })
const commandStrategy = commands.getStrategy()
commandStrategy.registerCommand(incrementCommand)
commands.push(commandStrategy.execute(incrementCommand, 5, commands.getState()))
assert.deepEqual(commands.getState(), { count: 5 })
commands.undo()
assert.deepEqual(commands.getState(), { count: 0 })
commands.redo()
assert.deepEqual(commands.getState(), { count: 5 })

// Patch strategy round trip
const patch = createHistory({ initialState: { items: [1, 2, 3, 4] }, strategy: 'patch' })
patch.push({ items: [1] })
patch.undo()
assert.deepEqual(patch.getState(), { items: [1, 2, 3, 4] })
patch.redo()
assert.deepEqual(patch.getState(), { items: [1] })
assert.deepEqual(applyPatch([1, 2, 3, 4], diff([1, 2, 3, 4], [1, 2])), [1, 2])
assert.throws(() => applyPatch({}, [{ op: 'add', path: '/__proto__/polluted', value: 1 }]))
assert.equal({}.polluted, undefined)

// Plugin is a no-op without window (Node / SSR)
const withKeys = createHistory({ initialState: 0, plugins: [keyboardShortcuts()] })
withKeys.push(1)
withKeys.destroy()

// Adapters load; Vue and Svelte bindings work outside components
assert.equal(typeof useHistory, 'function')
assert.equal(typeof useHistoryState, 'function')
const vue = useVueHistory(history)
history.push({ count: 4 })
assert.deepEqual(vue.state.value, { count: 4 })
vue.stop()
const store = createHistoryStore(history)
const seen = []
const off = store.subscribe((v) => seen.push(v.state.count))
store.undo()
off()
assert.deepEqual(seen, [4, 3])

console.log('ESM smoke ok')
