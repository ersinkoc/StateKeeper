import { Card } from '../components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs'

export function ApiReference() {
  return (
    <div className="container mx-auto px-4 py-12">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-4xl font-bold mb-4">API Reference</h1>
        <p className="text-muted-foreground mb-8">
          Complete API documentation for StateKeeper
        </p>

        <Tabs defaultValue="history" className="w-full">
          <TabsList>
            <TabsTrigger value="history">History</TabsTrigger>
            <TabsTrigger value="commands">Commands</TabsTrigger>
            <TabsTrigger value="plugins">Plugins</TabsTrigger>
            <TabsTrigger value="types">Types</TabsTrigger>
          </TabsList>

          <TabsContent value="history" className="mt-6 space-y-6">
            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">createHistory()</h2>
              <p className="text-muted-foreground mb-4">
                Creates a new history instance
              </p>

              <h3 className="text-lg font-semibold mb-2">Parameters</h3>
              <div className="bg-muted p-4 rounded-md space-y-2">
                <div>
                  <code className="font-semibold">initialState: T</code>
                  <p className="text-sm text-muted-foreground">Initial state object</p>
                </div>
                <div>
                  <code className="font-semibold">strategy?: 'snapshot' | 'command' | 'patch'</code>
                  <p className="text-sm text-muted-foreground">History strategy (default: 'snapshot')</p>
                </div>
                <div>
                  <code className="font-semibold">limit?: number</code>
                  <p className="text-sm text-muted-foreground">Maximum history entries (default: 100). When reached, the oldest entry is dropped and becomes the new starting point.</p>
                </div>
                <div>
                  <code className="font-semibold">plugins?: Plugin&lt;T&gt;[]</code>
                  <p className="text-sm text-muted-foreground">Array of plugins to use</p>
                </div>
              </div>

              <h3 className="text-lg font-semibold mb-2 mt-4">Returns</h3>
              <code className="bg-muted px-2 py-1 rounded">Kernel&lt;T, S&gt;</code>
              <p className="text-sm text-muted-foreground mt-2">
                <code>S</code> is <code>SnapshotStrategy&lt;T&gt;</code>, <code>CommandStrategy&lt;T&gt;</code> or <code>PatchStrategy&lt;T&gt;</code> depending on <code>strategy</code>, so <code>history.getStrategy()</code> is typed accordingly.
              </p>

              <h3 className="text-lg font-semibold mb-2 mt-4">Example</h3>
              <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                <code>{`const history = createHistory({
  initialState: { count: 0 },
  strategy: 'snapshot',
  limit: 100
})`}</code>
              </pre>
            </Card>

            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">History Methods</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-semibold">push(state: T, metadata?: EntryMetadata): void</h3>
                  <p className="text-muted-foreground">Records a new state. Entries after the current position (the redo stack) are discarded.</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`history.push({ count: 1 })
history.push({ count: 2 }, { name: 'Increment' })`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">undo(): T | null</h3>
                  <p className="text-muted-foreground">Moves one entry back. Returns the new current state, or null when there is nothing to undo (or a plugin cancelled it).</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`const previousState = history.undo()`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">redo(): T | null</h3>
                  <p className="text-muted-foreground">Moves one entry forward. Returns the new current state, or null when there is nothing to redo.</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`const nextState = history.redo()`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">canUndo(): boolean</h3>
                  <p className="text-muted-foreground">Check if undo is possible</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`if (history.canUndo()) { /* ... */ }`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">canRedo(): boolean</h3>
                  <p className="text-muted-foreground">Check if redo is possible</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`if (history.canRedo()) { /* ... */ }`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">getState(): T</h3>
                  <p className="text-muted-foreground">Get current state</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`const currentState = history.getState()`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">setState(state: T): void</h3>
                  <p className="text-muted-foreground">Replaces the current state without creating an entry. Undo/redo/goTo still move between recorded states.</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`history.setState({ count: 42 })`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">getInitialState(): T</h3>
                  <p className="text-muted-foreground">Get the initial state passed to createHistory()</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`const initial = history.getInitialState()`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">getHistory(): HistoryStack&lt;T&gt;</h3>
                  <p className="text-muted-foreground">Get the recorded entries and the current position</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`const { entries, position } = history.getHistory()`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">getPosition(): number / getLength(): number</h3>
                  <p className="text-muted-foreground">Current position (-1 = initial state) and number of entries</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`history.getPosition() // index of the current entry
history.getLength()   // number of entries`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">goTo(position: number): T | null</h3>
                  <p className="text-muted-foreground">Jump to a position (-1 = initial state). Returns null for invalid positions (out of range, NaN, fractions).</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`history.goTo(0)  // state of the 1st entry
history.goTo(-1) // initial state`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">clear(): void</h3>
                  <p className="text-muted-foreground">Remove all entries and return to the initial state</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`history.clear()`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">on(eventType, handler): Unsubscribe</h3>
                  <p className="text-muted-foreground">Subscribe to an event ('push', 'undo', 'redo', 'state-change', 'clear', 'limit-reached', 'plugin-registered', 'plugin-unregistered', 'destroy'). The event object is typed from its name. Returns an unsubscribe function; off(eventType, handler) also works.</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`const unsubscribe = history.on('state-change', (event) => {
  console.log('State changed:', event.state, 'via', event.source)
})

// Later...
unsubscribe()`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">destroy(): void / isDestroyed(): boolean</h3>
                  <p className="text-muted-foreground">Uninstall all plugins, drop all handlers and make further calls throw</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`history.destroy()`}</code>
                  </pre>
                </div>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="commands" className="mt-6 space-y-6">
            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">defineCommand()</h2>
              <p className="text-muted-foreground mb-4">
                Define a typed command for the command strategy. It returns the command unchanged.
              </p>

              <h3 className="text-lg font-semibold mb-2">Parameters</h3>
              <div className="bg-muted p-4 rounded-md space-y-2">
                <div>
                  <code className="font-semibold">name: string</code>
                  <p className="text-sm text-muted-foreground">Unique command name</p>
                </div>
                <div>
                  <code className="font-semibold">execute: (state: T, payload: P) =&gt; T</code>
                  <p className="text-sm text-muted-foreground">Apply the command and return the new state. Must be deterministic: undo/redo/goTo replay it.</p>
                </div>
                <div>
                  <code className="font-semibold">undo: (state: T, payload: P, previousState?: T) =&gt; T</code>
                  <p className="text-sm text-muted-foreground">Reverse the command (required by the interface)</p>
                </div>
                <div>
                  <code className="font-semibold">redo?: (state: T, payload: P) =&gt; T</code>
                  <p className="text-sm text-muted-foreground">Optional custom redo (defaults to execute)</p>
                </div>
              </div>

              <h3 className="text-lg font-semibold mb-2 mt-4">Example</h3>
              <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                <code>{`interface Counter {
  count: number
}

const increment = defineCommand<Counter, number>({
  name: 'increment',
  execute: (state, amount) => ({
    ...state,
    count: state.count + amount
  }),
  undo: (state, amount) => ({
    ...state,
    count: state.count - amount
  })
})`}</code>
              </pre>
            </Card>

            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">CommandStrategy Methods</h2>
              <p className="text-muted-foreground mb-6">
                Commands are managed by the strategy, not by the history instance. With <code className="bg-muted px-1">strategy: 'command'</code>, <code className="bg-muted px-1">history.getStrategy()</code> is typed as <code className="bg-muted px-1">CommandStrategy&lt;T&gt;</code>.
              </p>
              <pre className="bg-muted p-3 rounded-md mb-6">
                <code>{`const history = createHistory<Counter>({ initialState: { count: 0 }, strategy: 'command' })
const commands = history.getStrategy()`}</code>
              </pre>

              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-semibold">registerCommand(command: Command&lt;T, P&gt;): void</h3>
                  <p className="text-muted-foreground">Register a command (execute() also registers it on first use)</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`commands.registerCommand(increment)`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">execute(command: Command&lt;T, P&gt;, payload: P, currentState: T): T</h3>
                  <p className="text-muted-foreground">Run a command and return the new state. Push that exact result to record a command entry.</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`const next = commands.execute(increment, 5, history.getState())
history.push(next)`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">getCommand(name: string): Command | undefined</h3>
                  <p className="text-muted-foreground">Get a registered command by name</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`const cmd = commands.getCommand('increment')`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">listCommands(): string[]</h3>
                  <p className="text-muted-foreground">Names of all registered commands</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`commands.listCommands() // ['increment']`}</code>
                  </pre>
                </div>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="plugins" className="mt-6 space-y-6">
            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">Plugin Interface</h2>

              <div className="bg-muted p-4 rounded-md">
                <pre><code>{`interface Plugin<T = unknown> {
  readonly name: string
  readonly version: string
  readonly type: 'core' | 'optional'
  install(kernel: Kernel<T>): void
  uninstall(): void
  hooks?: PluginHooks<T>
  api?: object
}

interface PluginHooks<T> {
  beforePush?(state: T, prevState: T): T | false | void // new state, or false to cancel
  afterPush?(entry: HistoryEntry<T>): void
  beforeUndo?(entry: HistoryEntry<T>): boolean | void   // false cancels
  afterUndo?(state: T, entry: HistoryEntry<T>): void
  beforeRedo?(entry: HistoryEntry<T>): boolean | void   // false cancels
  afterRedo?(state: T, entry: HistoryEntry<T>): void
  onStateChange?(state: T, prevState: T): void
  onClear?(): void
}`}</code></pre>
              </div>

              <h3 className="text-lg font-semibold mb-2 mt-6">Example Plugin</h3>
              <pre className="bg-muted p-4 rounded-md overflow-x-auto">
                <code>{`import { type Plugin } from '@oxog/statekeeper'

interface Doc {
  title: string
}

const persistencePlugin: Plugin<Doc> = {
  name: 'persistence',
  version: '1.0.0',
  type: 'optional',
  install() {},
  uninstall() {},

  hooks: {
    onStateChange: (state) => {
      localStorage.setItem('doc', JSON.stringify(state))
    },
    onClear: () => {
      localStorage.removeItem('doc')
    }
  }
}`}</code>
              </pre>
            </Card>

            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">Plugin Methods</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-semibold">register(plugin: Plugin&lt;T&gt;): void</h3>
                  <p className="text-muted-foreground">Install a plugin (names must be unique)</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`history.register(persistencePlugin)`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">unregister(name: string): void</h3>
                  <p className="text-muted-foreground">Uninstall a plugin by name</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`history.unregister('persistence')`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">getPlugin(name: string): Plugin | undefined</h3>
                  <p className="text-muted-foreground">Get a registered plugin by name</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`const plugin = history.getPlugin('persistence')`}</code>
                  </pre>
                </div>
                <div>
                  <h3 className="text-lg font-semibold">listPlugins(): PluginInfo[]</h3>
                  <p className="text-muted-foreground">Name, version, type and enabled flag of every registered plugin</p>
                  <pre className="bg-muted p-3 rounded-md mt-2">
                    <code>{`history.listPlugins()
// [{ name: 'persistence', version: '1.0.0', type: 'optional', enabled: true }]`}</code>
                  </pre>
                </div>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="types" className="mt-6 space-y-6">
            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-4">Type Definitions</h2>

              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-semibold">HistoryEntry&lt;T&gt;</h3>
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto mt-2">
                    <code>{`interface HistoryEntry<T> {
  id: string
  timestamp: number
  state: T
  metadata?: EntryMetadata // { name?, description?, custom? }
  groupId?: string

  // For patch strategy
  patches?: Patch[]
  inversePatches?: Patch[]

  // For command strategy
  command?: {
    name: string
    payload: unknown
    previousState?: unknown
  }
}`}</code>
                  </pre>
                </div>

                <div>
                  <h3 className="text-lg font-semibold">Patch</h3>
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto mt-2">
                    <code>{`interface Patch {
  op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test'
  path: string
  value?: unknown
  from?: string // for move and copy
}`}</code>
                  </pre>
                </div>

                <div>
                  <h3 className="text-lg font-semibold">CreateHistoryOptions&lt;T&gt;</h3>
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto mt-2">
                    <code>{`interface CreateHistoryOptions<T> {
  initialState: T
  strategy?: 'snapshot' | 'command' | 'patch' // default: 'snapshot'
  limit?: number                              // default: 100
  plugins?: Plugin<T>[]
}`}</code>
                  </pre>
                </div>

                <div>
                  <h3 className="text-lg font-semibold">Command&lt;T, P&gt;</h3>
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto mt-2">
                    <code>{`interface Command<T, P = unknown> {
  name: string
  execute(state: T, payload: P): T
  undo(state: T, payload: P, previousState?: T): T
  redo?(state: T, payload: P): T
}`}</code>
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
