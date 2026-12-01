import { Card } from '../components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs'
import { Separator } from '../components/ui/separator'

export function Docs() {
  return (
    <div className="container mx-auto px-4 py-12">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-4xl font-bold mb-4">Documentation</h1>
        <p className="text-muted-foreground mb-8">
          Complete guide to using StateKeeper in your applications
        </p>

        <Tabs defaultValue="getting-started" className="w-full">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="getting-started">Getting Started</TabsTrigger>
            <TabsTrigger value="strategies">Strategies</TabsTrigger>
            <TabsTrigger value="plugins">Plugins</TabsTrigger>
            <TabsTrigger value="frameworks">Frameworks</TabsTrigger>
          </TabsList>

          <TabsContent value="getting-started" className="mt-6">
            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">Getting Started</h2>

              <h3 className="text-xl font-semibold mb-2 mt-6">Installation</h3>
              <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                <code>npm install @oxog/statekeeper</code>
              </pre>

              <h3 className="text-xl font-semibold mb-2 mt-6">Quick Start</h3>
              <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                <code>{`import { createHistory } from '@oxog/statekeeper'

// Create a history instance
const history = createHistory({
  initialState: { count: 0 },
  strategy: 'snapshot', // 'snapshot' (default) | 'command' | 'patch'
  limit: 50 // Maximum history entries (default: 100)
})

// Record new states
history.push({ count: 1 })
history.push({ count: 2 })

// Undo/Redo return the new current state (null if there is nothing to undo/redo)
history.undo() // { count: 1 }
history.redo() // { count: 2 }

// Check capabilities
history.canUndo() // true
history.canRedo() // false

// Get current state
const current = history.getState() // { count: 2 }`}</code>
              </pre>

              <h3 className="text-xl font-semibold mb-2 mt-6">Core Concepts</h3>
              <div className="space-y-4">
                <div>
                  <h4 className="font-semibold">History Instance</h4>
                  <p className="text-muted-foreground">
                    The main object that manages your state history. Created with <code className="bg-muted px-1">createHistory()</code>.
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold">Strategy</h4>
                  <p className="text-muted-foreground">
                    How state changes are recorded. Choose between Snapshot (default), Command, or Patch strategies.
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold">Entries</h4>
                  <p className="text-muted-foreground">
                    Each <code className="bg-muted px-1">push()</code> creates a history entry. Navigate with undo/redo/goTo. When <code className="bg-muted px-1">limit</code> is reached the oldest entry is dropped and becomes the new starting point.
                  </p>
                </div>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="strategies" className="mt-6">
            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">History Strategies</h2>

              <div className="space-y-8">
                <div>
                  <h3 className="text-xl font-semibold mb-2">Snapshot Strategy</h3>
                  <p className="text-muted-foreground mb-4">
                    Stores a copy of every pushed state; undo/redo restore the stored copy. States returned after undo/redo/goTo are copies too, so mutating them cannot rewrite history. The default.
                  </p>
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                    <code>{`const history = createHistory({
  initialState: { users: [] as string[], count: 0 },
  strategy: 'snapshot',
  limit: 50
})`}</code>
                  </pre>
                  <div className="mt-4 grid grid-cols-3 gap-4">
                    <div>
                      <div className="font-semibold">Records</div>
                      <div className="text-sm text-muted-foreground">Full state copy per entry</div>
                    </div>
                    <div>
                      <div className="font-semibold">Undo/redo</div>
                      <div className="text-sm text-muted-foreground">Restores one stored copy</div>
                    </div>
                    <div>
                      <div className="font-semibold">Setup</div>
                      <div className="text-sm text-muted-foreground">None</div>
                    </div>
                  </div>
                </div>

                <Separator />

                <div>
                  <h3 className="text-xl font-semibold mb-2">Command Strategy</h3>
                  <p className="text-muted-foreground mb-4">
                    Records which command ran with which payload. Run a command with the strategy's <code className="bg-muted px-1">execute()</code> and push its result; pushing any other state records a plain snapshot entry. Undo/redo/goTo rebuild state by replaying entries from the start, so commands must be deterministic.
                  </p>
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                    <code>{`import { createHistory, defineCommand } from '@oxog/statekeeper'

interface Counter {
  count: number
}

// defineCommand<State, Payload>
const increment = defineCommand<Counter, number>({
  name: 'increment',
  execute: (state, amount) => ({ count: state.count + amount }),
  undo: (state, amount) => ({ count: state.count - amount })
})

const history = createHistory<Counter>({
  initialState: { count: 0 },
  strategy: 'command'
})

// getStrategy() is typed as CommandStrategy<Counter> because strategy is 'command'
const commands = history.getStrategy()
commands.registerCommand(increment)

// Run the command, then push its result: the entry records the command + payload
history.push(commands.execute(increment, 5, history.getState()))
history.getState() // { count: 5 }
history.getHistory().entries[0].command // { name: 'increment', payload: 5, ... }`}</code>
                  </pre>
                  <div className="mt-4 grid grid-cols-3 gap-4">
                    <div>
                      <div className="font-semibold">Records</div>
                      <div className="text-sm text-muted-foreground">Command name + payload</div>
                    </div>
                    <div>
                      <div className="font-semibold">Undo/redo</div>
                      <div className="text-sm text-muted-foreground">Replays commands from the start</div>
                    </div>
                    <div>
                      <div className="font-semibold">Setup</div>
                      <div className="text-sm text-muted-foreground">Define and register commands</div>
                    </div>
                  </div>
                </div>

                <Separator />

                <div>
                  <h3 className="text-xl font-semibold mb-2">Patch Strategy</h3>
                  <p className="text-muted-foreground mb-4">
                    Diffs every push against the previous state and records the changes as JSON Patch (RFC 6902) operations plus their inverse. Undo/redo/goTo replay the patches from the start.
                  </p>
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                    <code>{`const history = createHistory({
  initialState: { name: 'John', age: 30 },
  strategy: 'patch'
})

history.push({ name: 'John', age: 31 })

const [entry] = history.getHistory().entries
entry.patches        // [{ op: 'replace', path: '/age', value: 31 }]
entry.inversePatches // [{ op: 'replace', path: '/age', value: 30 }]`}</code>
                  </pre>
                  <div className="mt-4 grid grid-cols-3 gap-4">
                    <div>
                      <div className="font-semibold">Records</div>
                      <div className="text-sm text-muted-foreground">Patches + inverse patches</div>
                    </div>
                    <div>
                      <div className="font-semibold">Undo/redo</div>
                      <div className="text-sm text-muted-foreground">Replays patches from the start</div>
                    </div>
                    <div>
                      <div className="font-semibold">Setup</div>
                      <div className="text-sm text-muted-foreground">None</div>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="plugins" className="mt-6">
            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">Plugin System</h2>

              <p className="text-muted-foreground mb-6">
                Extend StateKeeper with plugins. A plugin implements the <code className="bg-muted px-1">Plugin&lt;T&gt;</code> interface: <code className="bg-muted px-1">install()</code> receives the history instance, and optional <code className="bg-muted px-1">hooks</code> run around history operations.
              </p>

              <h3 className="text-xl font-semibold mb-2">Creating a Plugin</h3>
              <pre className="bg-muted p-4 rounded-md overflow-x-auto mb-6">
                <code>{`import { type Plugin } from '@oxog/statekeeper'

interface Counter {
  count: number
}

const loggerPlugin: Plugin<Counter> = {
  name: 'logger',
  version: '1.0.0',
  type: 'optional',

  install(history) {
    console.log('installed, current state:', history.getState())
  },
  uninstall() {},

  hooks: {
    afterPush: (entry) => console.log('pushed:', entry.state),
    afterUndo: (state) => console.log('undone, now:', state),
    afterRedo: (state) => console.log('redone, now:', state),
    onClear: () => console.log('history cleared')
  }
}`}</code>
              </pre>

              <h3 className="text-xl font-semibold mb-2">Using Plugins</h3>
              <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                <code>{`import { createHistory } from '@oxog/statekeeper'

// Register at creation time...
const history = createHistory<Counter>({
  initialState: { count: 0 },
  plugins: [loggerPlugin]
})

// ...or later (plugin names must be unique)
// history.register(loggerPlugin)
// history.unregister('logger')

history.push({ count: 1 }) // pushed: { count: 1 }
history.undo()             // undone, now: { count: 0 }`}</code>
              </pre>

              <h3 className="text-xl font-semibold mb-2 mt-6">Built-in: keyboardShortcuts</h3>
              <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                <code>{`import { createHistory } from '@oxog/statekeeper'
import { keyboardShortcuts } from '@oxog/statekeeper/plugins'

const history = createHistory({
  initialState: { count: 0 },
  // Ctrl/Cmd+Z undo, Ctrl+Y / Ctrl/Cmd+Shift+Z redo; ignores inputs; no-op without window
  plugins: [keyboardShortcuts()]
})`}</code>
              </pre>
              <p className="text-sm text-muted-foreground mt-2">
                <code className="bg-muted px-1">keyboardShortcuts</code> is the only plugin shipped today. Branching, persistence and compression plugins are planned, not available.
              </p>

              <h3 className="text-xl font-semibold mb-2 mt-6">Available Hooks</h3>
              <div className="grid grid-cols-2 gap-4 mt-4">
                <div className="border p-4 rounded">
                  <code className="font-semibold">beforePush(state, prevState)</code>
                  <p className="text-sm text-muted-foreground mt-2">Before a push. Return a new state to replace it, or false to cancel</p>
                </div>
                <div className="border p-4 rounded">
                  <code className="font-semibold">afterPush(entry)</code>
                  <p className="text-sm text-muted-foreground mt-2">After a new entry is recorded</p>
                </div>
                <div className="border p-4 rounded">
                  <code className="font-semibold">beforeUndo(entry)</code>
                  <p className="text-sm text-muted-foreground mt-2">Before undo. Return false to cancel</p>
                </div>
                <div className="border p-4 rounded">
                  <code className="font-semibold">afterUndo(state, entry)</code>
                  <p className="text-sm text-muted-foreground mt-2">After undo is performed</p>
                </div>
                <div className="border p-4 rounded">
                  <code className="font-semibold">beforeRedo(entry)</code>
                  <p className="text-sm text-muted-foreground mt-2">Before redo. Return false to cancel</p>
                </div>
                <div className="border p-4 rounded">
                  <code className="font-semibold">afterRedo(state, entry)</code>
                  <p className="text-sm text-muted-foreground mt-2">After redo is performed</p>
                </div>
                <div className="border p-4 rounded">
                  <code className="font-semibold">onStateChange(state, prevState)</code>
                  <p className="text-sm text-muted-foreground mt-2">On every state change (push, undo, redo, goTo, setState, clear)</p>
                </div>
                <div className="border p-4 rounded">
                  <code className="font-semibold">onClear()</code>
                  <p className="text-sm text-muted-foreground mt-2">When history is cleared</p>
                </div>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="frameworks" className="mt-6">
            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">Framework Integration</h2>

              <div className="space-y-8">
                <div>
                  <h3 className="text-xl font-semibold mb-2">React</h3>
                  <p className="text-muted-foreground mb-4">
                    Built on <code className="bg-muted px-1">useSyncExternalStore</code> (React 18+). <code className="bg-muted px-1">useHistoryState(history)</code> returns only the state.
                  </p>
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                    <code>{`import { useState } from 'react'
import { createHistory } from '@oxog/statekeeper'
import { useHistory } from '@oxog/statekeeper/react'

function Counter() {
  // Create the history once per component instance (or import a shared one)
  const [history] = useState(() => createHistory({ initialState: { count: 0 } }))
  const { state, canUndo, canRedo, push, undo, redo } = useHistory(history)

  return (
    <div>
      <p>Count: {state.count}</p>
      <button onClick={() => push({ count: state.count + 1 })}>Increment</button>
      <button onClick={undo} disabled={!canUndo}>Undo</button>
      <button onClick={redo} disabled={!canRedo}>Redo</button>
    </div>
  )
}`}</code>
                  </pre>
                </div>

                <Separator />

                <div>
                  <h3 className="text-xl font-semibold mb-2">Vue</h3>
                  <p className="text-muted-foreground mb-4">
                    Vue 3.2+. Returns read-only computed refs plus actions; the subscription is removed when the owning effect scope is disposed.
                  </p>
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                    <code>{`import { defineComponent } from 'vue'
import { createHistory } from '@oxog/statekeeper'
import { useHistory } from '@oxog/statekeeper/vue'

export default defineComponent({
  setup() {
    const history = createHistory({ initialState: { count: 0 } })

    // Read-only computed refs + actions; unsubscribes when the component unmounts
    const { state, canUndo, canRedo, push, undo, redo } = useHistory(history)

    const increment = () => push({ count: state.value.count + 1 })

    return { state, canUndo, canRedo, increment, undo, redo }
  }
})`}</code>
                  </pre>
                </div>

                <Separator />

                <div>
                  <h3 className="text-xl font-semibold mb-2">Svelte</h3>
                  <p className="text-muted-foreground mb-4">
                    Implements the Svelte store contract directly (no <code className="bg-muted px-1">svelte</code> import) and only listens to the history while it has subscribers.
                  </p>
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                    <code>{`<script>
  import { createHistory } from '@oxog/statekeeper'
  import { createHistoryStore } from '@oxog/statekeeper/svelte'

  const history = createHistory({ initialState: { count: 0 } })
  const store = createHistoryStore(history)
</script>

<p>Count: {$store.state.count}</p>
<button on:click={() => store.push({ count: $store.state.count + 1 })}>
  Increment
</button>
<button on:click={store.undo} disabled={!$store.canUndo}>Undo</button>
<button on:click={store.redo} disabled={!$store.canRedo}>Redo</button>`}</code>
                  </pre>
                </div>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
