// Runs against the installed package (scripts/check-package.mjs).
const assert = require('node:assert/strict')
const { createHistory, VERSION } = require('@oxog/statekeeper')
const { keyboardShortcuts } = require('@oxog/statekeeper/plugins')
const { useHistory } = require('@oxog/statekeeper/react')
const { useHistory: useVueHistory } = require('@oxog/statekeeper/vue')
const { createHistoryStore } = require('@oxog/statekeeper/svelte')

assert.equal(VERSION, require('@oxog/statekeeper/package.json').version)

const history = createHistory({ initialState: { count: 0 }, plugins: [keyboardShortcuts()] })
history.push({ count: 1 })
history.undo()
assert.deepEqual(history.getState(), { count: 0 })
history.redo()
assert.deepEqual(history.getState(), { count: 1 })

assert.equal(typeof useHistory, 'function')
const vue = useVueHistory(history)
const store = createHistoryStore(history)
let last
const off = store.subscribe((v) => (last = v))
history.push({ count: 2 })
assert.equal(vue.state.value.count, 2)
assert.equal(last.canUndo, true)
off()
vue.stop()
console.log('CJS smoke ok')
